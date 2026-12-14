(() => {
"use strict";

// ---------- Config ----------
// Sheets: read + write values. drive.metadata.readonly: only used to ask Drive
// whether the signed-in user can edit the sheet (capabilities.canEdit) and who
// they are. It cannot read file contents.
const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
];
const KEYS = ["CLIENT_ID", "SPREADSHEET_ID", "SHEET_NAME"];
const LS_CFG = "inv.config", LS_VIEW = "inv.view";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets/";
const DRIVE = "https://www.googleapis.com/drive/v3/";
const NO_ACCESS = "You do not have permission to view this inventory. Ask the sheet owner to share the Google Sheet with your Google account.";

// Accept a full sheet URL as well as a bare ID.
const sheetIdFrom = s => (String(s).match(/\/spreadsheets\/d\/([\w-]+)/) || [])[1] || String(s).trim();

function loadConfig() {
  const base = window.APP_CONFIG || {};
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(LS_CFG) || "{}"); } catch { /* ignore */ }
  const qs = new URLSearchParams(location.search);
  const c = {};
  for (const k of KEYS) c[k] = String(qs.get(k) ?? saved[k] ?? base[k] ?? "").trim();
  c.SPREADSHEET_ID = sheetIdFrom(c.SPREADSHEET_ID);
  return c;
}
let cfg = loadConfig();

// ---------- Tiny DOM helpers (all sheet text goes in via textContent) ----------
const $ = id => document.getElementById(id);
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
function svg(markup) { const t = document.createElement("template"); t.innerHTML = markup; return t.content.firstChild; } // constant strings only

// ---------- Messages ----------
function showMsg(text, kind = "", action) {
  $("msgText").textContent = text;
  $("msg").className = "banner " + kind;
  $("msg").hidden = false;
  const b = $("msgBtn");
  if (action) { b.textContent = action.label; b.onclick = action.fn; b.hidden = false; } else b.hidden = true;
}
const hideMsg = () => { $("msg").hidden = true; };

// ---------- Auth (Google Identity Services token client) ----------
let tokenClient = null, token = null, tokenExp = 0, started = false;

window.onGisLoad = initGis;
function initGis() {
  if (tokenClient || !window.google?.accounts?.oauth2) return;
  if (!cfg.CLIENT_ID) { $("signinNote").textContent = "No Client ID set. Open Settings to add one."; return; }
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: cfg.CLIENT_ID,
    scope: SCOPES.join(" "),
    callback: onToken,
    error_callback: onTokenError,
  });
  $("signinBtn").disabled = false;
  $("signinNote").textContent = cfg.SPREADSHEET_ID ? "" : "No sheet set yet. Open Settings to paste the sheet link.";
}
function signIn() { if (tokenClient) tokenClient.requestAccessToken(); }

function onToken(r) {
  if (r.error) { showMsg("Sign-in failed: " + r.error, "err"); return; }
  if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES)) {
    showMsg("Both permissions are needed (Google Sheets, and Drive file info to check edit access). Please sign in again and tick both boxes.", "err",
      { label: "Sign in again", fn: signIn });
    return;
  }
  token = r.access_token;
  tokenExp = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
  hideMsg();
  if (!started) { started = true; start(); }
  else showMsg("Signed in again. You can retry what you were doing.", "ok");
}
function onTokenError(e) {
  if (e?.type === "popup_failed_to_open") showMsg("The Google sign-in popup was blocked. Allow popups for this site, then try again.", "err");
  else if (e?.type === "popup_closed") showMsg("Sign-in was closed before it finished.", "");
  else showMsg("Sign-in failed. Please try again.", "err");
}
function expired() {
  token = null;
  showMsg("Your Google session has expired (sessions last about an hour).", "", { label: "Sign in again", fn: signIn });
}
function signOut() {
  if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {});
  token = null; tokenExp = 0; started = false;
  headers = []; rows = []; roles = {};
  $("list").replaceChildren();
  for (const id of ["bar", "main", "stats", "who", "addBtn"]) $(id).hidden = true;
  $("signin").hidden = false;
  if ($("detail").open) $("detail").close();
  showMsg("Signed out.", "");
}

// ---------- API ----------
class AuthError extends Error {}
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function api(url, opts = {}) {
  if (!token || Date.now() > tokenExp) { expired(); throw new AuthError("Session expired. Sign in again, then retry."); }
  const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: "Bearer " + token } });
  if (r.status === 401) { expired(); throw new AuthError("Session expired. Sign in again, then retry."); }
  if (!r.ok) {
    let m = r.statusText;
    try { m = (await r.json()).error?.message || m; } catch { /* not JSON */ }
    throw new HttpError(r.status, m);
  }
  return r.json();
}
const jsonBody = body => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const quote = name => "'" + name.replace(/'/g, "''") + "'";
const colL = i => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const sid = () => encodeURIComponent(cfg.SPREADSHEET_ID);

// ---------- Data ----------
let headers = [], rows = [], roles = {}, sheetName = "", canEdit = false;
let cur = "All", view = location.hash === "#table" ? "table" : location.hash === "#cards" ? "cards" : (localStorage.getItem(LS_VIEW) || "cards");

// Columns are dynamic: Row 1 is the header. Known names give the card its layout;
// every column is still searchable and shown in the table and detail view.
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const ROLE_NAMES = {
  id: ["itemid", "id", "assetid", "sku"], cat: ["category", "group", "type"],
  name: ["brandmodel", "name", "item", "model", "brand", "title"], sn: ["serialnumber", "serial", "sn", "serialno"],
  loc: ["location", "where"], status: ["status", "condition"],
  notes: ["keyspecificationsnotes", "notes", "specs", "keyspecifications", "description"],
};
function detectRoles(h) {
  const n = h.map(norm), r = {};
  for (const [k, names] of Object.entries(ROLE_NAMES)) {
    for (const name of names) { const i = n.indexOf(name); if (i >= 0) { r[k] = i; break; } }
  }
  if (r.id == null) r.id = 0;
  return r;
}
const val = (row, role) => roles[role] == null ? "" : String(row.v[roles[role]] ?? "").trim();
const label = (h, i) => h || "Column " + colL(i);

async function start() {
  $("signin").hidden = true;
  if (!cfg.SPREADSHEET_ID) {
    showMsg("No Google Sheet is set. Open Settings and paste the sheet's link.", "", { label: "Settings", fn: openSettings });
    $("signin").hidden = false;
    started = false;
    return;
  }
  for (const id of ["bar", "main"]) $(id).hidden = false;
  skeleton();
  try {
    const [meta, file, about] = await Promise.all([
      api(`${SHEETS}${sid()}?fields=properties.title,sheets.properties(title)`),
      api(`${DRIVE}files/${sid()}?fields=capabilities(canEdit)&supportsAllDrives=true`).catch(e => { if (e instanceof AuthError) throw e; return null; }),
      api(`${DRIVE}about?fields=user(displayName,emailAddress)`).catch(e => { if (e instanceof AuthError) throw e; return null; }),
    ]);
    const tabs = (meta.sheets || []).map(s => s.properties.title);
    sheetName = cfg.SHEET_NAME || tabs[0];
    if (!tabs.includes(sheetName)) throw new Error(`The sheet has no tab named “${cfg.SHEET_NAME}”. Tabs: ${tabs.join(", ")}.`);
    canEdit = !!file?.capabilities?.canEdit;
    const u = about?.user;
    $("who").replaceChildren("Signed in as ", el("b", { text: u?.emailAddress || u?.displayName || "you" }),
      el("span", { class: "role" + (canEdit ? " ed" : ""), text: canEdit ? "Can edit" : "View only" }));
    $("who").hidden = false;
    $("addBtn").hidden = !canEdit;
    await loadValues();
  } catch (e) { fail(e); }
}

async function loadValues() {
  const res = await api(`${SHEETS}${sid()}/values/${encodeURIComponent(quote(sheetName))}`);
  const vals = res.values || [];
  headers = (vals[0] || []).map(h => String(h).trim());
  if (!headers.length) throw new Error(`Row 1 of “${sheetName}” is empty. Put column names (ItemID, Category, …) in row 1.`);
  roles = detectRoles(headers);
  rows = vals.slice(1)
    .map((r, i) => ({ row: i + 2, v: headers.map((_, j) => String(r[j] ?? "")) }))
    .filter(r => r.v.some(x => x.trim()));
  buildFilters();
  render();
}

function fail(e) {
  if (e instanceof AuthError) return; // banner already shown
  $("list").replaceChildren();
  if (e instanceof HttpError && (e.status === 403 || e.status === 404)) showMsg(NO_ACCESS, "err", { label: "Sign out", fn: signOut });
  else showMsg(e.message || String(e), "err", { label: "Retry", fn: reload });
}
async function reload() { hideMsg(); try { await loadValues(); } catch (e) { fail(e); } }

// ---------- Rendering ----------
const statusClass = s => {
  s = s.toLowerCase();
  if (/^(operational|ok|working|good|in service|available)$/.test(s)) return "ok";
  if (/(lost|missing|broken|retired|dead|stolen|faulty|out of service)/.test(s)) return "bad";
  return "warn";
};
const P = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
const ICON = {
  MIX: `<svg viewBox="0 0 64 64" ${P}><rect x="6" y="14" width="52" height="36" rx="3"/><path d="M16 22v20M26 22v20M36 22v20M46 22v20"/><path d="M12 32h8M22 26h8M32 36h8M42 29h8"/></svg>`,
  PA: `<svg viewBox="0 0 64 64" ${P}><rect x="26" y="4" width="12" height="38" rx="3"/><path d="M32 10v2M32 17v2M32 24v2M32 31v2"/><path d="M22 42h20v16H22z"/></svg>`,
  ACC: `<svg viewBox="0 0 64 64" ${P}><path d="M14 22h36l-3 34H17z"/><path d="M24 22v-6a8 8 0 0 1 16 0v6"/></svg>`,
  CBL: `<svg viewBox="0 0 64 64" ${P}><path d="M10 50c10 0 10-14 22-14s12-14 22-14"/><rect x="4" y="44" width="10" height="12" rx="2"/><rect x="50" y="16" width="10" height="12" rx="2"/></svg>`,
  MIC: `<svg viewBox="0 0 64 64" ${P}><circle cx="40" cy="20" r="11"/><path d="M32 28L12 52l4 4 24-20"/></svg>`,
  STN: `<svg viewBox="0 0 64 64" ${P}><path d="M32 8v42M18 58l14-8 14 8"/><circle cx="32" cy="10" r="4"/></svg>`,
};
function iconFor(r) {
  const p = val(r, "id").split("-")[0].toUpperCase();
  if (ICON[p]) return ICON[p];
  const c = (val(r, "cat") + " " + val(r, "name")).toLowerCase();
  return /mix|console/.test(c) ? ICON.MIX : /microphone|\bmic\b/.test(c) && !/stand|cable/.test(c) ? ICON.MIC
    : /stand/.test(c) ? ICON.STN : /cable|power/.test(c) ? ICON.CBL : /\bpa\b|speaker/.test(c) ? ICON.PA : ICON.ACC;
}
const catOf = r => val(r, "cat") || "Uncategorised";
const short = c => c.split(" / ").pop();
const parent = c => c.includes(" / ") ? c.split(" / ")[0] + " · " : "";

function buildFilters() {
  const cats = [...new Set(rows.map(catOf))];
  if (cur !== "All" && !cats.includes(cur)) cur = "All";
  $("chips").replaceChildren(...(roles.cat == null ? [] : ["All", ...cats].map(c =>
    el("button", { type: "button", "aria-pressed": String(c === cur), onclick: () => { cur = c; buildFilters(); render(); } }, c === "All" ? "All" : short(c)))));
  const st = $("st"), keep = st.value;
  st.hidden = roles.status == null;
  const sts = [...new Set(rows.map(r => val(r, "status")).filter(Boolean))].sort();
  st.replaceChildren(el("option", { value: "" }, "Any status"), ...sts.map(s => el("option", { value: s, selected: s === keep }, s)));
  $("stats").hidden = false;
  $("sTotal").textContent = rows.length;
  $("sOk").textContent = roles.status == null ? "–" : rows.filter(r => statusClass(val(r, "status")) === "ok").length;
  $("sBad").textContent = roles.status == null ? "–" : rows.filter(r => statusClass(val(r, "status")) !== "ok").length;
  $("sCats").textContent = roles.cat == null ? "–" : cats.length;
}

function filtered() {
  const q = $("q").value.trim().toLowerCase(), st = $("st").value;
  return rows.filter(r => (cur === "All" || catOf(r) === cur) && (!st || val(r, "status") === st)
    && (!q || r.v.join(" \u0001 ").toLowerCase().includes(q)));
}
function groups(list) {
  const out = new Map();
  for (const r of list) { const c = catOf(r); if (!out.has(c)) out.set(c, []); out.get(c).push(r); }
  return out;
}

function skeleton() {
  $("list").replaceChildren(el("div", { class: "grid" }, Array.from({ length: 8 }, () => el("div", { class: "sk" }))));
}

function render() {
  const list = filtered();
  $("none").hidden = list.length > 0 || rows.length === 0;
  $("list").replaceChildren(view === "table" ? table(list) : cards(list));
  if (!rows.length) $("list").replaceChildren(el("p", { class: "none" }, canEdit ? "The sheet has no items yet. Use “Add item” to add the first one." : "The sheet has no items yet."));
}

function cards(list) {
  const frag = document.createDocumentFragment();
  for (const [c, g] of groups(list)) {
    frag.append(el("section", { class: "grp" },
      el("h2", {}, short(c), " ", el("small", {}, parent(c) + g.length)),
      el("div", { class: "grid" }, g.map(card))));
  }
  return frag;
}
function card(r) {
  const sc = statusClass(val(r, "status"));
  const known = new Set(Object.values(roles));
  const meta = [];
  if (roles.sn != null) meta.push(el("dt", {}, "Serial"), el("dd", {}, val(r, "sn") || "—"));
  if (roles.loc != null) meta.push(el("dt", {}, "Location"), el("dd", {}, val(r, "loc") || "—"));
  if (roles.status != null) meta.push(el("dt", {}, "Status"), el("dd", {}, el("span", { class: "pill " + sc }, val(r, "status") || "—")));
  // Extra columns the card doesn't know about: show non-empty ones, capped so cards stay short.
  headers.forEach((h, i) => { if (!known.has(i) && r.v[i].trim() && meta.length < 12) meta.push(el("dt", {}, label(h, i)), el("dd", {}, r.v[i])); });
  const open = () => openDetail(r);
  return el("article", { class: "card" + (roles.status != null && sc !== "ok" ? " dim" : ""), tabindex: "0", role: "button",
    "aria-label": (val(r, "name") || val(r, "id")) + ", open details",
    onclick: open, onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } },
    el("div", { class: "ic" }, svg(iconFor(r))),
    el("div", { class: "body" },
      el("div", { class: "id" }, val(r, "id")),
      el("h3", {}, val(r, "name") || val(r, "id") || "(no name)"),
      meta.length ? el("dl", { class: "meta" }, meta) : null,
      val(r, "notes") ? el("p", { class: "notes" }, val(r, "notes")) : null));
}

function table(list) {
  const cols = headers.map((h, i) => i).filter(i => i !== roles.cat);
  const tbody = el("tbody");
  for (const [c, g] of groups(list)) {
    if (roles.cat != null) tbody.append(el("tr", { class: "grow" }, el("td", { colspan: cols.length }, short(c), el("small", {}, parent(c) + g.length))));
    for (const r of g) {
      tbody.append(el("tr", { tabindex: "0", onclick: () => openDetail(r), onkeydown: e => { if (e.key === "Enter") openDetail(r); } },
        cols.map(i => {
          if (i === roles.status) return el("td", {}, el("span", { class: "pill " + statusClass(r.v[i]) }, r.v[i]));
          return el("td", { class: i === roles.id ? "idc" : r.v[i].length > 60 ? "long" : null }, r.v[i]);
        })));
    }
  }
  return el("div", { class: "tbl" }, el("table", {},
    el("thead", {}, el("tr", {}, cols.map(i => el("th", { scope: "col" }, label(headers[i], i))))), tbody));
}

function setView(v) {
  view = v;
  try { localStorage.setItem(LS_VIEW, v); } catch { /* ignore */ }
  history.replaceState(null, "", location.search + "#" + v);
  $("view").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
  render();
}

// ---------- Detail / edit / add ----------
let dRow = null, dMode = "view";

function openDetail(r, mode = "view") {
  dRow = r; dMode = mode;
  const isAdd = mode === "add";
  $("dId").textContent = isAdd ? "" : val(r, "id");
  $("dTitle").textContent = isAdd ? "Add item" : (val(r, "name") || val(r, "id") || "Item");
  $("dErr").hidden = true;
  const body = $("dBody"), foot = $("dFoot");
  if (mode === "view") {
    body.replaceChildren(el("dl", { class: "kv" }, headers.flatMap((h, i) => [el("dt", {}, label(h, i)),
      el("dd", {}, i === roles.status && r.v[i] ? el("span", { class: "pill " + statusClass(r.v[i]) }, r.v[i]) : (r.v[i] || "—"))])));
    foot.replaceChildren(
      canEdit ? el("button", { type: "button", class: "btn primary", onclick: () => openDetail(r, "edit") }, "Edit") : null,
      el("button", { type: "button", class: "btn", onclick: () => $("detail").close() }, "Close"));
  } else {
    body.replaceChildren(...headers.map((h, i) => {
      const long = i === roles.notes || (r && r.v[i].length > 60);
      const attrs = { name: "c" + i, autocomplete: "off", "data-i": i };
      const input = long ? el("textarea", attrs) : el("input", attrs);
      input.value = r ? r.v[i] : "";
      if (i === roles.id) {
        if (isAdd) input.required = true;
        else { input.readOnly = true; input.title = "The Item ID identifies the row, so it can't be changed here. Change it in the sheet if needed."; }
      }
      return el("label", { class: "fld" }, el("span", {}, label(h, i) + (i === roles.id ? (isAdd ? " (required, must be unique)" : " (fixed)") : "")), input);
    }));
    foot.replaceChildren(
      el("button", { type: "button", class: "btn", onclick: () => isAdd ? $("detail").close() : openDetail(r) }, "Cancel"),
      el("button", { type: "button", class: "btn primary", id: "dSave", onclick: () => save(isAdd) }, isAdd ? "Add to sheet" : "Save changes"));
  }
  if (!$("detail").open) $("detail").showModal();
  if (mode !== "view") body.querySelector("input:not([readonly]),textarea")?.focus();
}

function dErr(msg) { $("dErr").textContent = msg; $("dErr").hidden = false; }

// Fetch the ID column fresh and return the sheet row numbers holding this ID.
async function rowsWithId(id) {
  const col = colL(roles.id);
  const res = await api(`${SHEETS}${sid()}/values/${encodeURIComponent(`${quote(sheetName)}!${col}:${col}`)}`);
  return (res.values || []).map((r, i) => [String(r[0] ?? "").trim(), i + 1]).filter(([v, n]) => n > 1 && v === id).map(([, n]) => n);
}

async function save(isAdd) {
  if (!canEdit) return;
  const vals = headers.map((_, i) => String($("dBody").querySelector(`[data-i="${i}"]`).value));
  const btn = $("dSave"); btn.disabled = true; $("dErr").hidden = true;
  try {
    if (isAdd) {
      const id = vals[roles.id].trim();
      if (!id) { dErr("Item ID is required."); return; }
      vals[roles.id] = id;
      if ((await rowsWithId(id)).length) { dErr(`An item with ID “${id}” already exists.`); return; }
      // RAW keeps values exactly as typed (no number/date/formula conversion, so serials keep leading zeros).
      await api(`${SHEETS}${sid()}/values/${encodeURIComponent(quote(sheetName) + "!A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        jsonBody({ values: [vals] }));
      await loadValues();
      const added = rows.find(r => val(r, "id") === id);
      if (added) openDetail(added); else $("detail").close();
      showMsg(`Added “${id}” to the sheet.`, "ok");
    } else {
      const id = val(dRow, "id");
      const changed = headers.map((_, i) => i).filter(i => vals[i] !== dRow.v[i]);
      if (!changed.length) { openDetail(dRow); return; }
      // The row may have moved since the page loaded (sorting, inserts): find it by ID right before writing.
      const found = await rowsWithId(id);
      if (found.length !== 1) { dErr(found.length ? `Two rows in the sheet share the ID “${id}”. Fix that in the sheet first.` : `“${id}” is no longer in the sheet. Reload to see the latest data.`); return; }
      const n = found[0], last = colL(headers.length - 1);
      // Refuse to overwrite a field someone else changed since this page loaded.
      const now = (await api(`${SHEETS}${sid()}/values/${encodeURIComponent(`${quote(sheetName)}!A${n}:${last}${n}`)}`)).values?.[0] || [];
      const clash = changed.filter(i => String(now[i] ?? "") !== dRow.v[i]);
      if (clash.length) { dErr(`Someone else changed ${clash.map(i => label(headers[i], i)).join(", ")} since you loaded the page. Close this, press Reload, and make your edit again.`); return; }
      await api(`${SHEETS}${sid()}/values:batchUpdate`, jsonBody({
        valueInputOption: "RAW",
        data: changed.map(i => ({ range: `${quote(sheetName)}!${colL(i)}${n}`, values: [[vals[i]]] })),
      }));
      await loadValues();
      const fresh = rows.find(r => val(r, "id") === id);
      if (fresh) openDetail(fresh); else $("detail").close();
      showMsg(`Saved changes to “${id}”.`, "ok");
    }
  } catch (e) {
    if (e instanceof HttpError && e.status === 403) dErr("Google refused the change: your account can view this sheet but not edit it.");
    else dErr(e.message || String(e));
  } finally { if (btn.isConnected) btn.disabled = false; }
}

// ---------- Settings ----------
function openSettings() {
  const f = $("sForm");
  for (const k of KEYS) f.elements[k].value = cfg[k];
  $("settings").showModal();
}
$("sForm").addEventListener("submit", () => {
  const f = $("sForm"), out = {};
  for (const k of KEYS) out[k] = f.elements[k].value.trim();
  out.SPREADSHEET_ID = out.SPREADSHEET_ID ? sheetIdFrom(out.SPREADSHEET_ID) : "";
  localStorage.setItem(LS_CFG, JSON.stringify(out));
  location.reload();
});
$("sReset").addEventListener("click", () => { localStorage.removeItem(LS_CFG); location.reload(); });
document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));

// ---------- Wire up ----------
$("signinBtn").addEventListener("click", signIn);
$("signoutBtn").addEventListener("click", signOut);
$("reloadBtn").addEventListener("click", reload);
$("settingsBtn1").addEventListener("click", openSettings);
$("settingsBtn2").addEventListener("click", openSettings);
$("addBtn").addEventListener("click", () => openDetail(null, "add"));
$("dClose").addEventListener("click", () => $("detail").close());
$("q").addEventListener("input", render);
$("st").addEventListener("change", render);
$("view").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
$("view").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === view)));
if (window.google?.accounts?.oauth2) initGis();
setTimeout(() => { if (!tokenClient && cfg.CLIENT_ID) $("signinNote").textContent = "Couldn't load Google sign-in. Check your connection or ad-blocker, then reload."; }, 8000);
})();
