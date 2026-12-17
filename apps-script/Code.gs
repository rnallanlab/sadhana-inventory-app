/**
 * Sadhana: backend for the GitHub Pages app.
 *
 * Paste this into the sheet's Extensions → Apps Script editor and deploy it as a
 * Web app (Execute as: Me, Who has access: Anyone). See README.md for the steps.
 *
 * How access works:
 *  - The page sends a Google ID token (from "Sign in with Google") with every request.
 *  - This script checks the token with Google: it must be genuine, unexpired, issued
 *    for CLIENT_ID below, and carry a verified email.
 *  - It then looks that email up in the "Access" tab of this spreadsheet:
 *      Email                 | Role
 *      someone@gmail.com     | editor   → can view, edit and add items
 *      other@gmail.com       | viewer   → can view
 *      (not listed)                     → refused
 *  - The script reads and writes the sheet as its owner. App users don't need to be
 *    shared on the sheet, and never give the app access to their own Drive.
 *  - The page never receives the Access tab itself, only the names of the people on it.
 *    Editors can add a person, change someone's role or remove them from the page ("User management").
 *
 * Photos: one per item. Editors upload from the page; the script saves them in a
 * private Drive folder ("Sadhana Inventory Photos") and puts the photo's Drive link
 * in the item's Photos column. Viewers get the pictures through this script, so the
 * files are never shared publicly.
 *
 * Handovers: whoever has items sends them to another person on the Access tab, who then
 * accepts. The inventory tab gets "With" and "Sending to" columns, and every handover is
 * recorded in a "Handovers" tab. Viewers can send and accept their own handovers; editors
 * can also send items nobody holds yet, and cancel a pending handover.
 *
 * Permissions this script needs (see appsscript.json): this spreadsheet only, sending the
 * handover emails, calling
 * Google to verify sign-ins, and Drive access limited to the files this script
 * creates (its photo folder). It can't see anything else in your Drive.
 */

// OAuth Client ID of the web page (public, not a secret). Tokens for other apps are refused.
const CLIENT_ID = "537810623674-i4iv83vcsmmdniuvo3qs5mvg6dhbfi20.apps.googleusercontent.com";
// Inventory tab to use. Empty = the first tab that isn't the Access tab.
const SHEET_NAME = "";
// Tab listing who may use the app: column A = Email, column B = Role (editor or viewer).
const ACCESS_SHEET = "Access";
// Handover history, one row each. Created on the first handover.
const HANDOVER_SHEET = "Handovers";
const EVENTS_SHEET = "Events";   // optional tab; the Events page reads it (add it yourself, see README)
const HANDOVER_HEADERS = ["ID", "Sent", "From", "To", "Items", "Note", "Status", "Closed", "Not received", "Reply", "Received"];
const WITH_HEADERS = ["with", "heldby", "holder"];
const TO_HEADERS = ["sendingto", "pendingto"];
const STATUS_HEADERS = ["status", "condition"];
// Email the receiver when items are handed over. It is sent from the Google account that owns
// this script (it shows in that account's Sent folder); replies go to the person handing over.
const EMAIL_RECEIVER = true;
const APP_URL = "https://rnallanlab.github.io/sadhana-inventory-app/";
const HISTORY_LIMIT = 20;   // closed handovers sent to the page
const MAX_NOTE = 500;
// How long to remember the Access tab, in seconds (changes there apply after this).
const ACL_CACHE_SECONDS = 60;

const ID_HEADERS = ["itemid", "id", "assetid", "sku"]; // same rule as the page: else column A
const MAX_CELL = 50000; // Google Sheets' per-cell limit

// Photos
const PHOTO_HEADERS = ["photos", "photo", "picture", "pictures", "image", "images"];
const PHOTO_HEADER = "Photos";                  // column added on the first upload if missing
const PHOTO_FOLDER = "Sadhana Inventory Photos";
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;        // the page shrinks photos to ~200-500 KB first
const MAX_THUMB_BYTES = 300 * 1024;
const PHOTO_BATCH = 30;                         // thumbnails per request
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

// ---------- Entry points ----------

function doGet() {
  return json_({ ok: true, service: "sadhana-inventory", note: "This endpoint only answers POST requests from the inventory page." });
}

function doPost(e) {
  try {
    let req;
    try { req = JSON.parse((e && e.postData && e.postData.contents) || "{}"); }
    catch (err) { fail_("bad_request", "The request wasn't valid JSON."); }

    const user = verifyIdToken_(req.idToken);
    const role = roleFor_(user.email);
    if (!role) fail_("forbidden", "You do not have permission to view this inventory. Ask the inventory owner to add " + user.email + " to the app's access list.");

    switch (req.action) {
      case "load":   return json_(Object.assign({ ok: true, email: user.email, role: role, people: people_(role === "editor"), handovers: handovers_() }, load_()));
      case "handover": return json_(handover_(req, user, role));
      case "accept": return json_(accept_(req, user));
      case "cancel": return json_(cancel_(req, user, role));
      case "update": requireEditor_(role); return json_(update_(req));
      case "add":    requireEditor_(role); return json_(add_(req));
      case "addUser": requireEditor_(role); return json_(addUser_(req, user));
      case "removeUser": requireEditor_(role); return json_(removeUser_(req, user));
      case "setPhoto": requireEditor_(role); return json_(setPhoto_(req));
      case "photos": return json_(photos_(req));
      case "events": return json_(events_());
      case "eventAdd": requireEditor_(role); return json_(eventAdd_(req));
      case "eventUpdate": requireEditor_(role); return json_(eventUpdate_(req));
      default:       fail_("bad_request", "Unknown action.");
    }
  } catch (err) {
    if (err && err.code) return json_({ ok: false, code: err.code, error: err.message });
    console.error(err && err.stack || err);
    return json_({ ok: false, code: "server", error: "The inventory service hit an error: " + (err && err.message || err) });
  }
}

/**
 * Run once from the editor (choose "setup", click Run) to authorize the script.
 * Creates the Access tab if it doesn't exist yet, then checks the setup.
 */
function setup() {
  const ss = ss_();
  let acc = ss.getSheetByName(ACCESS_SHEET);
  if (!acc) {
    acc = ss.insertSheet(ACCESS_SHEET);
    acc.getRange(1, 1, 1, 3).setValues([["Email", "Role", "Name"]]).setFontWeight("bold");
    acc.getRange(2, 5).setValue("Add one row per person: their Google email in column A, editor or viewer in column B, and their name in column C.");
    console.log("Created the %s tab. Add your own email with role editor.", ACCESS_SHEET);
  }
  const sh = sheet_();
  const acl = readAcl_();
  const folder = photoFolder_();
  console.log("Spreadsheet: %s", ss.getName());
  console.log("Inventory tab: %s", sh.getName());
  console.log("Columns: %s", headerRow_(sh.getDataRange().getDisplayValues()).join(" | "));
  console.log("Access list: %s editor(s), %s viewer(s)", Object.keys(acl).filter(k => acl[k] === "editor").length, Object.keys(acl).filter(k => acl[k] === "viewer").length);
  console.log("Photo folder in your Drive: %s (https://drive.google.com/drive/folders/%s)", PHOTO_FOLDER, folder);
  console.log("Setup looks good.");
}

// ---------- Auth ----------

function verifyIdToken_(tok) {
  if (!tok || typeof tok !== "string" || tok.length > 4096) fail_("auth", "Please sign in.");
  const cache = CacheService.getScriptCache();
  const key = "tok:" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, tok));
  const hit = cache.get(key);
  if (hit) {
    const u = JSON.parse(hit);
    if (u.exp * 1000 > Date.now()) return u;
  }
  // Google's tokeninfo endpoint checks the signature and expiry for us.
  const r = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(tok), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) fail_("auth", "Your sign-in has expired. Please sign in again.");
  const p = JSON.parse(r.getContentText());
  if (p.aud !== CLIENT_ID) fail_("auth", "That sign-in was issued for a different app.");
  if (p.iss !== "accounts.google.com" && p.iss !== "https://accounts.google.com") fail_("auth", "That sign-in didn't come from Google.");
  if (String(p.email_verified) !== "true" || !p.email) fail_("auth", "Your Google account's email address isn't verified.");
  const u = { email: String(p.email).toLowerCase(), exp: Number(p.exp) };
  if (!(u.exp * 1000 > Date.now())) fail_("auth", "Your sign-in has expired. Please sign in again.");
  const ttl = Math.min(600, Math.floor(u.exp - Date.now() / 1000));
  if (ttl > 0) cache.put(key, JSON.stringify(u), ttl);
  return u;
}

// Which columns of the Access tab hold Email and Role: found by their headings, so the
// columns can be in any order (falls back to A and B).
function aclCols_(vals) {
  const head = (vals[0] || []).map(h => String(h).trim().toLowerCase());
  const f = (n, d) => head.indexOf(n) >= 0 ? head.indexOf(n) : d;
  return { email: f("email", 0), role: f("role", 1) };
}

function readAcl_() {
  const acc = ss_().getSheetByName(ACCESS_SHEET);
  if (!acc) fail_("server", "The spreadsheet has no \"" + ACCESS_SHEET + "\" tab. The owner needs to add one (column A: Email, column B: Role).");
  const acl = {};
  const vals = acc.getDataRange().getDisplayValues();
  const c = aclCols_(vals);
  for (let i = 1; i < vals.length; i++) {
    const email = String(vals[i][c.email] || "").trim().toLowerCase();
    const role = String(vals[i][c.role] || "").trim().toLowerCase();
    if (!email || email.indexOf("@") < 0) continue;
    if (/^(editor|edit|owner|admin|write|can edit)$/.test(role)) acl[email] = "editor";
    else if (/^(viewer|view|read|reader|read only|read-only|can view)$/.test(role) && acl[email] !== "editor") acl[email] = "viewer";
  }
  return acl;
}

function roleFor_(email) {
  const cache = CacheService.getScriptCache();
  let acl = cache.get("acl2");
  if (acl) acl = JSON.parse(acl);
  else {
    acl = readAcl_();
    cache.put("acl2", JSON.stringify(acl), ACL_CACHE_SECONDS);
  }
  return (email && Object.prototype.hasOwnProperty.call(acl, email)) ? acl[email] : null;
}

function requireEditor_(role) {
  if (role !== "editor") fail_("forbidden", "Your account can view this inventory but not edit it. Ask the sheet owner for Editor access.");
}

// ---------- Data ----------

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function sheet_() {
  const ss = ss_();
  const reserved = [ACCESS_SHEET, HANDOVER_SHEET, EVENTS_SHEET].map(n => n.toLowerCase());
  const isAccess = s => reserved.indexOf(s.getName().toLowerCase()) >= 0;
  const sh = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets().filter(s => !isAccess(s))[0];
  if (!sh) fail_("server", SHEET_NAME ? "The spreadsheet has no tab named \"" + SHEET_NAME + "\"." : "The spreadsheet has no inventory tab.");
  // Never serve or edit the access list or the handover log as inventory.
  if (isAccess(sh)) fail_("server", "SHEET_NAME points at the Access or Handovers tab. Set it to the inventory tab.");
  return sh;
}

function headerRow_(vals) {
  const h = (vals[0] || []).map(x => String(x).trim());
  while (h.length && !h[h.length - 1]) h.pop();
  return h;
}

function idCol_(headers) {
  const n = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (const name of ID_HEADERS) { const i = n.indexOf(name); if (i >= 0) return i; }
  return 0;
}

function load_() {
  const sh = sheet_();
  const vals = sh.getDataRange().getDisplayValues();
  const headers = headerRow_(vals);
  const rows = [];
  for (let i = 1; i < vals.length; i++) {
    const v = headers.map((_, j) => String(vals[i][j] == null ? "" : vals[i][j]));
    if (v.some(x => x.trim())) rows.push({ row: i + 1, v: v });
  }
  return { sheetName: sh.getName(), headers: headers, rows: rows };
}

// ---------- Events ----------
// Column names the Events tab may use (compared without case, spaces or punctuation). The page learns the
// columns from here, so this list is the only place they are defined.
const EVENT_COLS = {
  title: ["title", "event", "eventname", "name"], date: ["date", "eventdate", "day"], start: ["start", "starttime", "time", "from"],
  end: ["end", "endtime", "to", "until"], host: ["host", "hostedby", "hostdetails", "organizer", "organiser"], contact: ["contact", "hostcontact", "phone", "email"],
  address: ["address", "location", "venue", "where"], parking: ["parking", "parkinginstructions", "parkinginfo"], details: ["details", "description", "about", "notes"],
  youtube: ["youtube", "youtubelink", "video", "videos"], drive: ["drive", "googledrive", "drivelink", "folder", "pics", "photos"],
};
const EVENT_LABELS = { title: "Title", date: "Date", start: "Start", end: "End", host: "Host", contact: "Contact", address: "Address", parking: "Parking", details: "Details", youtube: "Youtube", drive: "Drive" };
const EVENT_MAX = { title: 200, details: 5000, youtube: 2000, drive: 2000 };

function eventCols_(headers) {
  const n = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const cols = {};
  Object.keys(EVENT_COLS).forEach(k => { cols[k] = -1; for (const name of EVENT_COLS[k]) { const i = n.indexOf(name); if (i >= 0) { cols[k] = i; break; } } });
  return cols;
}

// Dates and times come back in a fixed form ("2026-07-25", "18:00") so the page never has to guess how the
// sheet formatted them.
function eventCell_(c, tz) {
  if (c instanceof Date) {
    if (c.getFullYear() < 1900) return Utilities.formatDate(c, tz, "HH:mm"); // a time-only cell
    const hasTime = Utilities.formatDate(c, tz, "HHmm") !== "0000";
    return Utilities.formatDate(c, tz, hasTime ? "yyyy-MM-dd HH:mm" : "yyyy-MM-dd");
  }
  return String(c == null ? "" : c);
}

function eventsTab_() { return ss_().getSheetByName(EVENTS_SHEET); }
function readEvents_(sh) {
  const tz = ss_().getSpreadsheetTimeZone();
  const vals = sh.getDataRange().getValues();
  const headers = headerRow_(vals);
  const rows = [];
  for (let i = 1; i < vals.length; i++) {
    const v = headers.map((_, j) => eventCell_(vals[i][j], tz));
    if (v.some(x => x.trim())) rows.push({ row: i + 1, v: v });
  }
  return { headers: headers, rows: rows, cols: eventCols_(headers), lastRow: vals.length };
}

// The Events tab. A missing tab just means no events yet.
function events_() {
  const sh = eventsTab_();
  if (!sh) return { ok: true, hasTab: false, headers: [], rows: [], cols: {} };
  const e = readEvents_(sh);
  return { ok: true, hasTab: true, headers: e.headers, rows: e.rows.slice(0, 500), cols: e.cols };
}

// What an editor may send for an event: checked here, whatever the page did.
function eventFields_(f) {
  if (!f || typeof f !== "object") fail_("bad_request", "Missing event details.");
  const out = {};
  Object.keys(EVENT_COLS).forEach(k => {
    const v = String(f[k] == null ? "" : f[k]).trim();
    if (v.length > (EVENT_MAX[k] || 500)) fail_("bad_request", EVENT_LABELS[k] + " is too long.");
    out[k] = v;
  });
  if (!out.title) fail_("bad_request", "Give the event a title.");
  const d = out.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const ok = d && new Date(Date.UTC(+d[1], +d[2] - 1, +d[3])).getUTCDate() === +d[3];
  if (!ok) fail_("bad_request", "Pick a valid date.");
  ["start", "end"].forEach(k => {
    if (!out[k]) return;
    const t = out[k].match(/^(\d{1,2}):(\d{2})$/);
    if (!t || +t[1] > 23 || +t[2] > 59) fail_("bad_request", EVENT_LABELS[k] + " must be a time such as 18:00.");
    out[k] = ("0" + t[1]).slice(-2) + ":" + t[2];
  });
  ["youtube", "drive"].forEach(k => { if (out[k] && !/^https?:\/\/[^\s]+$/i.test(out[k])) fail_("bad_request", EVENT_LABELS[k] + " must be a web link starting with https://"); });
  return out;
}

function eventNeedCols_(fields, cols) {
  if (cols.title < 0 || cols.date < 0) fail_("server", "The Events tab needs Title and Date columns in its first row.");
  Object.keys(fields).forEach(k => { if (fields[k] && cols[k] < 0) fail_("bad_request", "The Events tab has no “" + EVENT_LABELS[k] + "” column. Add it to the first row, or leave that field empty."); });
}

function eventAdd_(req) {
  const fields = eventFields_(req.fields);
  return withLock_(() => {
    const sh = eventsTab_();
    if (!sh) fail_("bad_request", "There's no Events tab in the sheet yet. Add one with the column headings first.");
    const e = readEvents_(sh);
    checkHeaders_(e.headers, req.headers);
    eventNeedCols_(fields, e.cols);
    const r = Math.max(sh.getLastRow(), 1) + 1;
    Object.keys(fields).forEach(k => { if (e.cols[k] >= 0 && fields[k] !== "") writeCell_(sh.getRange(r, e.cols[k] + 1), fields[k]); });
    return { ok: true, row: r };
  });
}

function eventUpdate_(req) {
  const fields = eventFields_(req.fields);
  const row = req.row;
  if (!Number.isInteger(row) || row < 2) fail_("bad_request", "Missing event.");
  return withLock_(() => {
    const sh = eventsTab_();
    if (!sh) fail_("conflict", "The Events tab is gone. Reload.");
    const e = readEvents_(sh);
    checkHeaders_(e.headers, req.headers);
    eventNeedCols_(fields, e.cols);
    const cur = e.rows.filter(x => x.row === row)[0];
    // The row number alone could point at a different event if someone sorted the sheet meanwhile.
    const was = req.was || {};
    if (!cur || cur.v[e.cols.title].trim() !== String(was.title || "").trim() || cur.v[e.cols.date].trim() !== String(was.date || "").trim())
      fail_("conflict", "This event changed or moved in the sheet since you loaded the page. Reload and make your edit again.");
    let changed = 0;
    Object.keys(fields).forEach(k => {
      const i = e.cols[k];
      if (i < 0 || cur.v[i].trim() === fields[k]) return; // leave untouched cells (and their formats) alone
      writeCell_(sh.getRange(row, i + 1), fields[k]);
      changed++;
    });
    return { ok: true, changed: changed };
  });
}

function checkHeaders_(headers, sent) {
  if (!Array.isArray(sent) || JSON.stringify(headers) !== JSON.stringify(sent))
    fail_("conflict", "The sheet's columns changed since you loaded the page. Reload and try again.");
}

function cleanValue_(v) {
  v = String(v == null ? "" : v);
  if (v.length > MAX_CELL) fail_("bad_request", "A value is too long for a Google Sheets cell.");
  return v;
}

// Write exactly what was typed: text that Sheets would otherwise turn into a formula
// (=, +, -, @) or a number without its leading zeros (00042) is stored as plain text.
function writeCell_(range, v) {
  if (/^[=+\-@]/.test(v) || /^0\d/.test(v.trim())) range.setNumberFormat("@");
  range.setValue(v);
}

function rowsWithId_(vals, idc, id) {
  const hits = [];
  for (let i = 1; i < vals.length; i++) if (String(vals[i][idc]).trim() === id) hits.push(i);
  return hits;
}

function update_(req) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const vals = sh.getDataRange().getDisplayValues();
    const headers = headerRow_(vals);
    checkHeaders_(headers, req.headers);
    const idc = idCol_(headers);
    const id = String(req.id || "").trim();
    if (!id) fail_("bad_request", "Missing item ID.");
    // Find the row by ID now, so sorting or inserting rows in the sheet can't misdirect the save.
    const hits = rowsWithId_(vals, idc, id);
    if (hits.length !== 1) fail_("conflict", hits.length
      ? "Two rows in the sheet share the ID “" + id + "”. Fix that in the sheet first."
      : "“" + id + "” is no longer in the sheet. Reload to see the latest data.");
    const r = hits[0];
    const pc = photoCol_(headers); // photos change only through setPhoto
    const tc = findCol_(headers, TO_HEADERS); // and pending handovers only through handover actions
    const changes = (Array.isArray(req.changes) ? req.changes : [])
      .filter(c => c && Number.isInteger(c.i) && c.i >= 0 && c.i < headers.length && c.i !== idc && c.i !== pc && c.i !== tc)
      .map(c => ({ i: c.i, old: String(c.old == null ? "" : c.old), val: cleanValue_(c.val) }));
    if (!changes.length) return { ok: true, changed: 0 };
    // Refuse to overwrite a field someone else changed since the page loaded.
    const clash = changes.filter(c => String(vals[r][c.i] == null ? "" : vals[r][c.i]) !== c.old);
    if (clash.length) fail_("conflict", "Someone else changed " + clash.map(c => headers[c.i] || "a column").join(", ") +
      " since you loaded the page. Reload and make your edit again.");
    changes.forEach(c => writeCell_(sh.getRange(r + 1, c.i + 1), c.val));
    SpreadsheetApp.flush();
    return { ok: true, changed: changes.length };
  } finally {
    lock.releaseLock();
  }
}

function add_(req) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const vals = sh.getDataRange().getDisplayValues();
    const headers = headerRow_(vals);
    checkHeaders_(headers, req.headers);
    if (!Array.isArray(req.values) || req.values.length !== headers.length) fail_("bad_request", "The new item doesn't match the sheet's columns. Reload and try again.");
    const values = req.values.map(cleanValue_);
    const idc = idCol_(headers);
    const id = values[idc].trim();
    if (!id) fail_("bad_request", "Item ID is required.");
    values[idc] = id;
    const pc = photoCol_(headers);
    if (pc >= 0) values[pc] = ""; // photos are attached afterwards through setPhoto
    const tc = findCol_(headers, TO_HEADERS);
    if (tc >= 0) values[tc] = "";
    if (rowsWithId_(vals, idc, id).length) fail_("conflict", "An item with ID “" + id + "” already exists.");
    const r = sh.getLastRow() + 1;
    values.forEach((v, i) => { if (v !== "") writeCell_(sh.getRange(r, i + 1), v); });
    SpreadsheetApp.flush();
    return { ok: true, row: r };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Handovers ----------

function findCol_(headers, names) {
  const n = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (const name of names) { const i = n.indexOf(name); if (i >= 0) return i; }
  return -1;
}

// Everyone on the Access tab, with the name from its optional "Name" column.
// Roles are included only when asked for (for editors, who manage users).
function people_(withRole) {
  const vals = ss_().getSheetByName(ACCESS_SHEET).getDataRange().getDisplayValues();
  const nc = (vals[0] || []).map(h => String(h).trim().toLowerCase()).indexOf("name");
  const acl = readAcl_(), names = {}, c = aclCols_(vals);
  if (nc >= 0) for (let i = 1; i < vals.length; i++) names[String(vals[i][c.email] || "").trim().toLowerCase()] = String(vals[i][nc] || "").trim();
  return Object.keys(acl).map(email => Object.assign({ email: email, name: names[email] || email.split("@")[0] }, withRole ? { role: acl[email] } : {}));
}

// req: { email, role: "editor"|"viewer", name }. A new email is added to the Access tab; an
// email already there gets the new role (and name, if one is given). Editors can't change
// their own role, so the sheet can't be left without an editor.
function addUser_(req, user) {
  const email = String(req.email || "").trim().toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) || email.length > 254) fail_("bad_request", "That doesn't look like an email address.");
  const role = String(req.role || "").trim().toLowerCase();
  if (role !== "editor" && role !== "viewer") fail_("bad_request", "Choose Editor or Viewer.");
  const name = cleanValue_(String(req.name || "").trim());
  if (name.length > 60) fail_("bad_request", "The name is too long.");
  if (email === user.email) fail_("bad_request", "You can't change your own role. Ask another editor.");
  return withLock_(() => {
    const acc = ss_().getSheetByName(ACCESS_SHEET);
    const vals = acc.getDataRange().getDisplayValues();
    const head = (vals[0] || []).map(h => String(h).trim().toLowerCase());
    const c = aclCols_(vals);
    let nc = head.indexOf("name");
    if (nc < 0 && name) { nc = Math.max(2, head.length); acc.getRange(1, nc + 1).setValue("Name"); }
    let at = -1, last = 0;
    for (let i = 1; i < vals.length; i++) {
      const a = String(vals[i][c.email] || "").trim();
      if (a) last = i;
      if (a.toLowerCase() === email) at = i;
    }
    const added = at < 0;
    const rowNo = (added ? last + 2 : at + 1);
    if (added) acc.getRange(rowNo, c.email + 1).setValue(email);
    writeCell_(acc.getRange(rowNo, c.role + 1), role);
    if (name) writeCell_(acc.getRange(rowNo, nc + 1), name);
    CacheService.getScriptCache().remove("acl2");
    return { ok: true, added: added, people: people_() };
  });
}

// req: { email }. Takes a person off the Access tab, so they can no longer sign in to the page.
// Editors can't remove themselves, so the sheet can't be left without an editor. Items the
// person holds stay recorded against their email until someone hands them on.
function removeUser_(req, user) {
  const email = String(req.email || "").trim().toLowerCase();
  if (!email) fail_("bad_request", "Choose who to remove.");
  if (email === user.email) fail_("bad_request", "You can't remove yourself. Ask another editor.");
  return withLock_(() => {
    const acc = ss_().getSheetByName(ACCESS_SHEET);
    const vals = acc.getDataRange().getDisplayValues();
    const c = aclCols_(vals);
    const at = [];
    for (let i = 1; i < vals.length; i++) if (String(vals[i][c.email] || "").trim().toLowerCase() === email) at.push(i + 1);
    if (!at.length) fail_("not_found", "That person isn't on the Access tab.");
    at.reverse().forEach(rowNo => acc.deleteRow(rowNo)); // bottom first, so the row numbers stay right
    CacheService.getScriptCache().remove("acl2");
    return { ok: true, people: people_() };
  });
}

const lines_ = v => String(v || "").split("\n").map(x => x.trim()).filter(Boolean);

function handoverRows_() {
  const sh = ss_().getSheetByName(HANDOVER_SHEET);
  if (!sh) return [];
  return sh.getDataRange().getDisplayValues().slice(1).map((v, i) => ({
    row: i + 2, id: v[0], sent: v[1], from: String(v[2]).toLowerCase(), to: String(v[3]).toLowerCase(),
    items: lines_(v[4]), note: v[5] || "", status: v[6], closed: v[7] || "", notReceived: lines_(v[8]), reply: v[9] || "", received: lines_(v[10]),
  })).filter(h => h.id);
}

// Every pending handover plus the most recent closed ones, newest first.
function handovers_() {
  const all = handoverRows_().reverse();
  const closed = all.filter(h => h.status !== "pending").slice(0, HISTORY_LIMIT);
  const waiting = waiting_();
  return all.filter(h => h.status === "pending").concat(closed).map(h => {
    delete h.row;
    // Items still waiting for the receiver; the others were accepted in an earlier step.
    h.waiting = h.status === "pending" ? h.items.filter(id => waiting[id] === h.to) : [];
    return h;
  });
}

// itemId -> who it is waiting to be accepted by ("Sending to" column), without changing the sheet.
function waiting_() {
  const vals = sheet_().getDataRange().getDisplayValues();
  const headers = headerRow_(vals), tc = findCol_(headers, TO_HEADERS), idc = idCol_(headers), out = {};
  if (tc < 0) return out;
  for (let i = 1; i < vals.length; i++) {
    const to = String(vals[i][tc] || "").trim().toLowerCase();
    if (to) out[String(vals[i][idc] || "").trim()] = to;
  }
  return out;
}

function note_(v) {
  v = String(v == null ? "" : v).trim();
  if (v.length > MAX_NOTE) fail_("bad_request", "Keep the note under " + MAX_NOTE + " characters.");
  return v;
}

function now_() { return Utilities.formatDate(new Date(), ss_().getSpreadsheetTimeZone(), "yyyy-MM-dd HH:mm"); }

// The inventory tab with its "With" and "Sending to" columns, adding them if needed.
function holdings_() {
  const sh = sheet_();
  let vals = sh.getDataRange().getDisplayValues();
  const headers = headerRow_(vals);
  const ensure = (names, title) => {
    let c = findCol_(headers, names);
    if (c >= 0) return c;
    c = headers.length;
    const h = sh.getRange(1, c + 1);
    if (c > 0) sh.getRange(1, c).copyTo(h, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    h.setValue(title);
    headers.push(title);
    return c;
  };
  const wc = ensure(WITH_HEADERS, "With"), tc = ensure(TO_HEADERS, "Sending to");
  const idc = idCol_(headers), stc = findCol_(headers, STATUS_HEADERS);
  const get = (r, c) => String(vals[r][c] == null ? "" : vals[r][c]).trim();
  const rowOf = id => {
    const hits = rowsWithId_(vals, idc, id);
    if (hits.length !== 1) fail_("conflict", hits.length
      ? "Two rows in the sheet share the ID \u201c" + id + "\u201d. Fix that in the sheet first."
      : "\u201c" + id + "\u201d is no longer in the sheet. Reload to see the latest data.");
    return hits[0];
  };
  const set = (r, c, v) => writeCell_(sh.getRange(r + 1, c + 1), v);
  return { wc: wc, tc: tc, stc: stc, get: get, set: set, rowOf: rowOf,
    find: id => { const hits = rowsWithId_(vals, idc, id); return hits.length === 1 ? hits[0] : -1; } };
}

function itemIds_(list) {
  const out = [];
  (Array.isArray(list) ? list : []).forEach(x => { const id = String(x).trim(); if (id && out.indexOf(id) < 0) out.push(id); });
  return out;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { const out = fn(); SpreadsheetApp.flush(); return out; }
  finally { lock.releaseLock(); }
}

// req: { ids: [itemId...], to: email, note }
function handover_(req, user, role) {
  const ids = itemIds_(req.ids);
  if (!ids.length) fail_("bad_request", "Pick at least one item to hand over.");
  const to = String(req.to || "").trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(readAcl_(), to)) fail_("bad_request", "That person isn't on the access list.");
  if (to === user.email) fail_("bad_request", "Pick someone other than yourself.");
  const note = note_(req.note);
  const done = withLock_(() => {
    const inv = holdings_();
    // Check every item before changing any, so a refused handover changes nothing.
    const rows = ids.map(id => {
      const r = inv.rowOf(id), holder = inv.get(r, inv.wc).toLowerCase();
      if (inv.get(r, inv.tc)) fail_("conflict", "\u201c" + id + "\u201d is already waiting to be accepted.");
      if (holder !== user.email && !(role === "editor" && !holder))
        fail_("forbidden", "\u201c" + id + "\u201d isn't with you" + (holder ? "; it is with " + holder : "") + ". Reload to see the latest data.");
      return r;
    });
    rows.forEach(r => { inv.set(r, inv.wc, user.email); inv.set(r, inv.tc, to); });
    const ss = ss_();
    let log = ss.getSheetByName(HANDOVER_SHEET);
    if (!log) {
      log = ss.insertSheet(HANDOVER_SHEET, ss.getSheets().length);
      log.getRange(1, 1, 1, HANDOVER_HEADERS.length).setValues([HANDOVER_HEADERS]).setFontWeight("bold");
    }
    const hid = "H-" + Utilities.getUuid().slice(0, 8);
    const at = log.getLastRow() + 1;
    [hid, now_(), user.email, to, ids.join("\n"), note, "pending", "", "", ""].forEach((v, i) => {
      if (v !== "") writeCell_(log.getRange(at, i + 1), v);
    });
    return { ok: true, id: hid };
  });
  done.emailed = EMAIL_RECEIVER && emailReceiver_(user.email, to, ids, note);
  return done;
}

// Best effort: a failed email never undoes the handover. Plain text only.
function emailReceiver_(from, to, ids, note) {
  try {
    const names = {}; people_().forEach(p => { names[p.email] = p.name; });
    const who = names[from] || from, n = ids.length + (ids.length === 1 ? " item" : " items");
    MailApp.sendEmail({
      to: to, replyTo: from, name: "Sadhana",
      subject: who + " is handing you " + n,
      body: who + " is handing you " + n + ": " + ids.join(", ") + "." + (note ? "\n\nNote: " + note : "") +
        "\n\nSign in to check the items and accept them:\n" + APP_URL +
        "\n\nYou can reply to this email to reach " + who + ". You only need to accept what has actually arrived."
    });
    return true;
  } catch (err) { console.warn("Could not email %s: %s", to, err); return false; }
}

function pending_(hid) {
  const h = handoverRows_().filter(x => x.id === String(hid || ""))[0];
  if (!h || h.status !== "pending") fail_("conflict", "That handover is no longer waiting. Reload to see the latest data.");
  return h;
}

function close_(h, status, notReceived, reply) {
  const log = ss_().getSheetByName(HANDOVER_SHEET);
  const put = (col, v) => { if (v !== "") writeCell_(log.getRange(h.row, col), v); };
  put(7, status); put(8, now_()); put(9, notReceived.join("\n")); put(10, reply);
}

// Only the named receiver can accept, in one go or several. Ticked items move to the receiver.
// Unticked ones stay waiting, unless finish is true: then they go back to the sender as
// "Not received" and the handover closes. It also closes once every item is accepted.
// req: { id: handoverId, received: [itemId...], damaged: [itemId...], note, finish }
function accept_(req, user) {
  const received = itemIds_(req.received), damaged = itemIds_(req.damaged), note = note_(req.note), finish = req.finish === true;
  return withLock_(() => {
    const h = pending_(req.id);
    if (h.to !== user.email) fail_("forbidden", "Only " + h.to + " can accept this handover.");
    const inv = holdings_();
    const missing = [], got = [];
    let remaining = 0;
    h.items.forEach(id => {
      const r = inv.find(id);
      if (r < 0 || inv.get(r, inv.tc).toLowerCase() !== user.email) return; // accepted earlier, or corrected in the sheet since
      if (received.indexOf(id) >= 0) {
        inv.set(r, inv.tc, ""); inv.set(r, inv.wc, user.email); got.push(id);
        if (inv.stc < 0) return;
        if (damaged.indexOf(id) >= 0) inv.set(r, inv.stc, "Needs repair");
        else if (inv.get(r, inv.stc) === "Not received") inv.set(r, inv.stc, "Operational");
      } else if (finish) {
        inv.set(r, inv.tc, ""); missing.push(id);
        if (inv.stc >= 0) inv.set(r, inv.stc, "Not received");
      } else remaining++;
    });
    const log = ss_().getSheetByName(HANDOVER_SHEET);
    const all = h.received.concat(got);
    if (!String(log.getDataRange().getDisplayValues()[0][10] || "")) log.getRange(1, 11).setValue("Received");
    if (all.length) log.getRange(h.row, 11).setValue(all.join("\n"));
    const reply = [h.reply, note].filter(Boolean).join(" | ");
    if (!remaining) {
      close_(h, all.length ? "accepted" : "declined", missing, reply);
      return { ok: true, notReceived: missing, remaining: 0, closed: true };
    }
    if (reply !== h.reply) writeCell_(log.getRange(h.row, 10), reply);
    return { ok: true, notReceived: [], remaining: remaining, closed: false };
  });
}

// The sender, the receiver or an editor can call off a pending handover.
function cancel_(req, user, role) {
  return withLock_(() => {
    const h = pending_(req.id);
    if (role !== "editor" && h.from !== user.email && h.to !== user.email) fail_("forbidden", "Only the sender, the receiver or an editor can cancel this handover.");
    const inv = holdings_();
    h.items.forEach(id => {
      const r = inv.find(id);
      if (r >= 0 && inv.get(r, inv.tc).toLowerCase() === h.to) inv.set(r, inv.tc, "");
    });
    close_(h, "cancelled", [], "");
    return { ok: true };
  });
}

// ---------- Photos ----------

function photoCol_(headers) {
  const n = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (const name of PHOTO_HEADERS) { const i = n.indexOf(name); if (i >= 0) return i; }
  return -1;
}
function photoId_(v) { const m = String(v || "").match(/[-\w]{25,}/); return m ? m[0] : ""; }
function photoUrl_(id) { return "https://drive.google.com/file/d/" + id + "/view"; }

function drive_(method, url, payload, contentType) {
  const o = { method: method, muteHttpExceptions: true, headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() } };
  if (payload != null) { o.payload = payload; o.contentType = contentType || "application/json"; }
  return UrlFetchApp.fetch(url, o);
}
function driveJson_(r, what) {
  if (r.getResponseCode() !== 200) {
    console.error("Drive %s failed: %s %s", what, r.getResponseCode(), r.getContentText());
    fail_("server", "Google Drive refused to " + what + " (HTTP " + r.getResponseCode() + "). Try again; if it keeps failing, the owner should run setup() again.");
  }
  return JSON.parse(r.getContentText());
}

// The script's own folder. With the drive.file permission the script can only see
// files it created, so the folder's ID is remembered in the script properties.
function photoFolder_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty("photoFolder");
  if (id) {
    const r = drive_("get", DRIVE + "/" + id + "?fields=id,trashed");
    if (r.getResponseCode() === 200 && !JSON.parse(r.getContentText()).trashed) return id;
  }
  id = driveJson_(drive_("post", DRIVE + "?fields=id",
    JSON.stringify({ name: PHOTO_FOLDER, mimeType: "application/vnd.google-apps.folder" })), "create the photo folder").id;
  props.setProperty("photoFolder", id);
  return id;
}

function uploadPhoto_(folder, name, img) {
  const b = "inv" + Utilities.getUuid().replace(/-/g, "");
  const meta = JSON.stringify({ name: name, parents: [folder], mimeType: img.mime });
  const head = "--" + b + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta +
    "\r\n--" + b + "\r\nContent-Type: " + img.mime + "\r\n\r\n";
  const payload = Utilities.newBlob(head).getBytes().concat(img.bytes, Utilities.newBlob("\r\n--" + b + "--").getBytes());
  return driveJson_(drive_("post", DRIVE_UPLOAD + "?uploadType=multipart&fields=id", payload, "multipart/related; boundary=" + b), "save the photo").id;
}

// Moves a replaced photo and its thumbnail to the Drive trash (recoverable for 30 days).
function trashPhoto_(id) {
  const props = PropertiesService.getScriptProperties();
  const thumb = props.getProperty("t:" + id);
  [id, thumb].filter(Boolean).forEach(f => {
    const r = drive_("patch", DRIVE + "/" + f, JSON.stringify({ trashed: true }));
    if (r.getResponseCode() !== 200) console.warn("Couldn't trash %s: %s", f, r.getResponseCode());
  });
  if (thumb) props.deleteProperty("t:" + id);
}

function decodeImage_(p, max, what) {
  if (!p || typeof p.data !== "string") fail_("bad_request", "The " + what + " is missing.");
  const mime = String(p.mime || "");
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) fail_("bad_request", "Photos must be JPEG, PNG or WebP.");
  if (p.data.length > Math.ceil(max / 3) * 4 + 4) fail_("bad_request", "That " + what + " is too large.");
  let bytes;
  try { bytes = Utilities.base64Decode(p.data.replace(/^data:[^,]*,/, "")); } catch (e) { fail_("bad_request", "The " + what + " couldn't be read."); }
  const u = i => bytes[i] & 0xff;
  const ok = bytes.length > 12 && (
    (u(0) === 0xff && u(1) === 0xd8 && u(2) === 0xff) ||                           // JPEG
    (u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4e && u(3) === 0x47) ||          // PNG
    (u(0) === 0x52 && u(1) === 0x49 && u(8) === 0x57 && u(9) === 0x45));           // RIFF....WEBP
  if (!ok || bytes.length > max) fail_("bad_request", "That " + what + " isn't a valid image.");
  return { mime: mime, bytes: bytes };
}

// Attach, replace or remove an item's photo. req: { id, old, full, thumb } or { id, old, remove: true }
function setPhoto_(req) {
  const id = String(req.id || "").trim();
  if (!id) fail_("bad_request", "Missing item ID.");
  const remove = req.remove === true;
  const full = remove ? null : decodeImage_(req.full, MAX_PHOTO_BYTES, "photo");
  const thumb = remove ? null : decodeImage_(req.thumb, MAX_THUMB_BYTES, "thumbnail");
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = sheet_();
    const vals = sh.getDataRange().getDisplayValues();
    const headers = headerRow_(vals);
    const idc = idCol_(headers);
    const hits = rowsWithId_(vals, idc, id);
    if (hits.length !== 1) fail_("conflict", hits.length
      ? "Two rows in the sheet share the ID “" + id + "”. Fix that in the sheet first."
      : "“" + id + "” is no longer in the sheet. Reload to see the latest data.");
    const r = hits[0];
    let pc = photoCol_(headers);
    const cur = pc >= 0 ? String(vals[r][pc] == null ? "" : vals[r][pc]) : "";
    if (cur !== String(req.old == null ? "" : req.old))
      fail_("conflict", "Someone else changed this item's photo since you loaded the page. Reload and try again.");
    if (remove && !cur) return { ok: true, photo: "" };

    let value = "";
    if (!remove) {
      const folder = photoFolder_();
      const base = id.replace(/[^\w.-]+/g, "_").slice(0, 60) + "-" + Utilities.formatDate(new Date(), "UTC", "yyyyMMdd-HHmmss");
      const ext = m => m === "image/png" ? ".png" : m === "image/webp" ? ".webp" : ".jpg";
      const fid = uploadPhoto_(folder, base + ext(full.mime), full);
      const tid = uploadPhoto_(folder, base + "-thumb" + ext(thumb.mime), thumb);
      PropertiesService.getScriptProperties().setProperty("t:" + fid, tid);
      value = photoUrl_(fid);
    }
    if (pc < 0) {
      pc = headers.length;
      const h = sh.getRange(1, pc + 1);
      if (pc > 0) sh.getRange(1, pc).copyTo(h, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      h.setValue(PHOTO_HEADER);
    }
    sh.getRange(r + 1, pc + 1).setValue(value);
    SpreadsheetApp.flush();
    const oldId = photoId_(cur);
    if (oldId) trashPhoto_(oldId);
    return { ok: true, photo: value };
  } finally {
    lock.releaseLock();
  }
}

// Returns photos as data: URLs. Only photos attached to an item in the sheet are served.
// req: { ids: [driveFileId...], size: "thumb" | "full" }
function photos_(req) {
  const size = req.size === "full" ? "full" : "thumb";
  const want = (Array.isArray(req.ids) ? req.ids : []).map(String);
  if (want.length > (size === "full" ? 1 : PHOTO_BATCH)) fail_("bad_request", "Too many photos in one request.");
  const images = {};
  if (!want.length) return { ok: true, images: images };
  const vals = sheet_().getDataRange().getDisplayValues();
  const pc = photoCol_(headerRow_(vals));
  if (pc < 0) return { ok: true, images: images };
  const allowed = {};
  for (let i = 1; i < vals.length; i++) { const p = photoId_(vals[i][pc]); if (p) allowed[p] = true; }
  const props = PropertiesService.getScriptProperties().getProperties();
  const cache = CacheService.getScriptCache();
  const todo = [];
  want.forEach(id => {
    if (!allowed[id] || images[id]) return;
    const file = size === "thumb" ? (props["t:" + id] || id) : id;
    const hit = size === "thumb" ? cache.get("img:" + file) : null;
    if (hit) images[id] = hit; else todo.push({ id: id, file: file });
  });
  if (todo.length) {
    const auth = { Authorization: "Bearer " + ScriptApp.getOAuthToken() };
    const res = UrlFetchApp.fetchAll(todo.map(t => ({ url: DRIVE + "/" + t.file + "?alt=media", headers: auth, muteHttpExceptions: true })));
    res.forEach((r, k) => {
      if (r.getResponseCode() !== 200) { console.warn("Photo %s: HTTP %s", todo[k].file, r.getResponseCode()); return; }
      const blob = r.getBlob();
      const mime = String(blob.getContentType() || "").split(";")[0];
      if (!/^image\//.test(mime)) return;
      const uri = "data:" + mime + ";base64," + Utilities.base64Encode(blob.getBytes());
      images[todo[k].id] = uri;
      if (size === "thumb" && uri.length < 95000) cache.put("img:" + todo[k].file, uri, 21600);
    });
  }
  return { ok: true, images: images };
}

// ---------- Helpers ----------

function fail_(code, message) { const e = new Error(message); e.code = code; throw e; }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
