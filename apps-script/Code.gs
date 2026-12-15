/**
 * Sadhana Inventory: backend for the GitHub Pages app.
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
 *  - The Access tab itself is never sent to the page or writable from it.
 *
 * Permissions this script needs (see appsscript.json): this spreadsheet only, and
 * calling Google to verify sign-ins. No Google Drive access.
 */

// OAuth Client ID of the web page (public, not a secret). Tokens for other apps are refused.
const CLIENT_ID = "537810623674-i4iv83vcsmmdniuvo3qs5mvg6dhbfi20.apps.googleusercontent.com";
// Inventory tab to use. Empty = the first tab that isn't the Access tab.
const SHEET_NAME = "";
// Tab listing who may use the app: column A = Email, column B = Role (editor or viewer).
const ACCESS_SHEET = "Access";
// How long to remember the Access tab, in seconds (changes there apply after this).
const ACL_CACHE_SECONDS = 60;

const ID_HEADERS = ["itemid", "id", "assetid", "sku"]; // same rule as the page: else column A
const MAX_CELL = 50000; // Google Sheets' per-cell limit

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
      case "load":   return json_(Object.assign({ ok: true, email: user.email, role: role }, load_()));
      case "update": requireEditor_(role); return json_(update_(req));
      case "add":    requireEditor_(role); return json_(add_(req));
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
    acc.getRange(1, 1, 1, 2).setValues([["Email", "Role"]]).setFontWeight("bold");
    acc.getRange(2, 3).setValue("Add one row per person: their Google email in column A, and editor or viewer in column B.");
    console.log("Created the %s tab. Add your own email with role editor.", ACCESS_SHEET);
  }
  const sh = sheet_();
  const acl = readAcl_();
  console.log("Spreadsheet: %s", ss.getName());
  console.log("Inventory tab: %s", sh.getName());
  console.log("Columns: %s", headerRow_(sh.getDataRange().getDisplayValues()).join(" | "));
  console.log("Access list: %s editor(s), %s viewer(s)", Object.keys(acl).filter(k => acl[k] === "editor").length, Object.keys(acl).filter(k => acl[k] === "viewer").length);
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

function readAcl_() {
  const acc = ss_().getSheetByName(ACCESS_SHEET);
  if (!acc) fail_("server", "The spreadsheet has no \"" + ACCESS_SHEET + "\" tab. The owner needs to add one (column A: Email, column B: Role).");
  const acl = {};
  const vals = acc.getDataRange().getDisplayValues();
  for (let i = 1; i < vals.length; i++) {
    const email = String(vals[i][0] || "").trim().toLowerCase();
    const role = String(vals[i][1] || "").trim().toLowerCase();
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
  const isAccess = s => s.getName().toLowerCase() === ACCESS_SHEET.toLowerCase();
  const sh = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets().filter(s => !isAccess(s))[0];
  if (!sh) fail_("server", SHEET_NAME ? "The spreadsheet has no tab named \"" + SHEET_NAME + "\"." : "The spreadsheet has no inventory tab.");
  // Never serve or edit the access list through the app.
  if (isAccess(sh)) fail_("server", "SHEET_NAME points at the Access tab. Set it to the inventory tab.");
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
    const changes = (Array.isArray(req.changes) ? req.changes : [])
      .filter(c => c && Number.isInteger(c.i) && c.i >= 0 && c.i < headers.length && c.i !== idc)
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
    if (rowsWithId_(vals, idc, id).length) fail_("conflict", "An item with ID “" + id + "” already exists.");
    const r = sh.getLastRow() + 1;
    values.forEach((v, i) => { if (v !== "") writeCell_(sh.getRange(r, i + 1), v); });
    SpreadsheetApp.flush();
    return { ok: true, row: r };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Helpers ----------

function fail_(code, message) { const e = new Error(message); e.code = code; throw e; }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
