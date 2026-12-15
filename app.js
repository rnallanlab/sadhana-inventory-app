(() => {
"use strict";

// ---------- Config ----------
// The page only uses "Sign in with Google" (name + email). All sheet access goes
// through the Apps Script API (API_URL), which checks the sign-in against the
// sheet's Access tab and reads/writes the sheet as its owner.
const KEYS = ["CLIENT_ID", "API_URL"];
const LS_CFG = "inv.config", LS_VIEW = "inv.view", SS_TOKEN = "inv.idtoken";

function loadConfig() {
  const base = window.APP_CONFIG || {};
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(LS_CFG) || "{}"); } catch { /* ignore */ }
  const qs = new URLSearchParams(location.search);
  const c = {};
  for (const k of KEYS) c[k] = String(qs.get(k) ?? saved[k] ?? base[k] ?? "").trim();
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
  $("msgGsi").replaceChildren();
  const b = $("msgBtn");
  if (action) { b.textContent = action.label; b.onclick = action.fn; b.hidden = false; } else b.hidden = true;
}
const hideMsg = () => { $("msg").hidden = true; $("msgGsi").replaceChildren(); };

// ---------- Auth (Google Identity Services token client) ----------
let idToken = null, tokenExp = 0, gisReady = false, started = false;

// Decode the ID token's payload for display and expiry only. The API verifies it with Google.
function claims(jwt) {
  try { return JSON.parse(decodeURIComponent(escape(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))))); }
  catch { return {}; }
}

window.onGisLoad = initGis;
function initGis() {
  if (gisReady || !window.google?.accounts?.id) return;
  if (!cfg.CLIENT_ID) { $("signinNote").textContent = "No Client ID set. Open Settings to add one."; return; }
  google.accounts.id.initialize({
    client_id: cfg.CLIENT_ID,
    callback: onCredential,
    auto_select: true,            // returning users are signed in without a click
    use_fedcm_for_prompt: true,
    itp_support: true,
    cancel_on_tap_outside: false,
  });
  gisReady = true;
  renderGsi($("gsiBtn"));
  $("signinNote").textContent = cfg.API_URL ? "" : "No API URL set yet. Open Settings to add the Apps Script web app URL.";
  if (!idToken) google.accounts.id.prompt();
}
function renderGsi(target) {
  if (!gisReady) return;
  target.replaceChildren();
  google.accounts.id.renderButton(target, { theme: "filled_blue", size: "large", shape: "pill", text: "signin_with", logo_alignment: "left" });
}

function setToken(jwt) {
  const c = claims(jwt);
  if (!c.exp || c.exp * 1000 < Date.now() + 60000) return false;
  idToken = jwt;
  tokenExp = c.exp * 1000 - 60000;
  try { sessionStorage.setItem(SS_TOKEN, jwt); } catch { /* ignore */ }
  return true;
}
function onCredential(r) {
  if (!r?.credential || !setToken(r.credential)) { showMsg("Sign-in failed. Please try again.", "err"); return; }
  hideMsg();
  if (!started) { started = true; start(); }
  else showMsg("Signed in again. You can retry what you were doing.", "ok");
}
function expired() {
  idToken = null;
  try { sessionStorage.removeItem(SS_TOKEN); } catch { /* ignore */ }
  showMsg("Your Google sign-in has expired (they last about an hour). Sign in again to continue:", "");
  renderGsi($("msgGsi"));
  if (gisReady) google.accounts.id.prompt(); // usually signs straight back in
}
function signOut() {
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  idToken = null; tokenExp = 0; started = false;
  try { sessionStorage.removeItem(SS_TOKEN); } catch { /* ignore */ }
  headers = []; rows = []; roles = {}; curSet = ""; attnOnly = false; me = ""; people = []; handovers = [];
  $("list").replaceChildren();
  for (const id of ["tabs", "account", "inv", "wiring", "historyPg", "summaryPg", "who", "addBtn", "attnBtn", "hand", "handBtn", "histBtn", "userBtn", "menuBtn", "menu", "profileBtn", "profile", "searchBtn"]) $(id).hidden = true;
  $("q").value = ""; cur.clear(); $("sumBody").replaceChildren(); $("histBody").replaceChildren(); $("sTotal").textContent = "0";
  $("signin").hidden = false;
  if ($("detail").open) $("detail").close();
  if ($("partDlg").open) $("partDlg").close();
  if ($("zoomDlg").open) $("zoomDlg").close();
  $("zoomBody").replaceChildren();
  if ($("handDlg").open) $("handDlg").close();
  $("partPics").replaceChildren(); $("handWrap").replaceChildren(); $("hBody").replaceChildren();
  showMsg("Signed out.", "");
}

// ---------- API (Apps Script web app) ----------
class AuthError extends Error {}
class ApiError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

async function api(action, extra = {}) {
  if (!idToken || Date.now() > tokenExp) { expired(); throw new AuthError("Your sign-in expired. Sign in again, then retry."); }
  let r;
  try {
    // text/plain keeps this a "simple" request: Apps Script can't answer CORS preflights.
    r = await fetch(cfg.API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ idToken, action, ...extra }) });
  } catch {
    throw new ApiError("network", "Couldn't reach the inventory service. Check your connection. If this keeps happening, the Apps Script web app may not be deployed with access set to \u201cAnyone\u201d.");
  }
  let j;
  try { j = await r.json(); }
  catch { throw new ApiError("server", `The inventory service sent an unexpected reply (HTTP ${r.status}). Check the API URL in Settings.`); }
  if (!j.ok) {
    if (j.code === "auth") { expired(); throw new AuthError(j.error); }
    throw new ApiError(j.code || "server", j.error || "Something went wrong.");
  }
  return j;
}
const colL = i => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

// ---------- Data ----------
let headers = [], rows = [], roles = {}, canEdit = false;
let cur = new Set(), view = location.hash === "#table" ? "table" : location.hash === "#cards" ? "cards" : (localStorage.getItem(LS_VIEW) || "cards");

// Columns are dynamic: Row 1 is the header. Known names give the card its layout;
// every column is still searchable and shown in the table and detail view.
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const ROLE_NAMES = {
  id: ["itemid", "id", "assetid", "sku"], cat: ["category", "group", "type"],
  name: ["brandmodel", "name", "item", "model", "brand", "title"], sn: ["serialnumber", "serial", "sn", "serialno"],
  loc: ["location", "where"], status: ["status", "condition"],
  notes: ["keyspecificationsnotes", "notes", "specs", "keyspecifications", "description"],
  photo: ["photos", "photo", "picture", "pictures", "image", "images"],
  set: ["set", "setname", "kit", "bundle"],
  with: ["with", "heldby", "holder"], to: ["sendingto", "pendingto"],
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
const titleOf = r => val(r, "name") || val(r, "id") || "Item";

// ---------- Photos ----------
// One photo per item. The sheet's Photos cell holds the Drive link; the API serves the
// picture itself, so the file stays private. Downloaded pictures are kept in memory.
const photoIdOf = v => (String(v || "").match(/[-\w]{25,}/) || [""])[0];
const photoOf = r => r && roles.photo != null ? photoIdOf(r.v[roles.photo]) : "";
const thumbs = new Map(), fulls = new Map(); // drive id -> data: URL (null = couldn't load)
let thumbBusy = false;

// ---------- Sets ----------
// Items with the same value in the "Set" column belong together (e.g. a PA and its cover).
let curSet = "", attnOnly = false;
let tab = "inv";
try { tab = localStorage.getItem("inv.tab") || "inv"; } catch { /* ignore */ }
const setOf = r => val(r, "set");
const sameSet = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const members = name => rows.filter(r => setOf(r) && sameSet(setOf(r), name));
const needsAttention = list => roles.status != null && list.some(r => val(r, "status") && statusClass(val(r, "status")) !== "ok");
const LINK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.500 1.500"/><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500"/></svg>`;
function setTag(name) {
  const bad = needsAttention(members(name));
  return el("button", { type: "button", class: "settag" + (bad ? " bad" : ""),
    title: bad ? `${name}: a part needs attention` : `Show everything in ${name}`,
    onclick: e => { e.stopPropagation(); showSet(name); }, onkeydown: e => e.stopPropagation() },
    svg(LINK), name, bad ? " \u00b7 Needs attention" : "");
}
function showSet(name) {
  curSet = name; cur.clear(); attnOnly = false; $("q").value = "";
  if ($("detail").open) $("detail").close();
  buildFilters(); render();
  window.scrollTo({ top: 0 });
}
function setBar() {
  const list = members(curSet);
  return el("div", { class: "setbar" },
    el("span", {}, "Showing set ", el("b", {}, curSet), ` (${list.length})`, needsAttention(list) ? el("span", { class: "pill bad" }, "Needs attention") : null),
    el("button", { type: "button", class: "btn small", onclick: () => { curSet = ""; render(); } }, "Show all items"));
}
// "In this set" list in the item details.
function setList(r) {
  const name = setOf(r);
  if (!name) return "";
  const all = members(name), others = all.filter(x => x !== r);
  const ids = others.map(photoOf).filter(id => id && !thumbs.has(id)).slice(0, 24);
  if (ids.length) api("photos", { ids, size: "thumb" })
    .then(res => { ids.forEach(id => thumbs.set(id, res.images?.[id] || null)); paintThumbs(); })
    .catch(() => { /* the category icon stays */ });
  const item = x => {
    const pid = photoOf(x), k = keyFor(x), pic = el("span", { class: "spic", style: tint(k) });
    if (pid && thumbs.get(pid)) pic.append(el("img", { src: thumbs.get(pid), alt: "" }));
    else { pic.append(ico(k)); if (pid && !thumbs.has(pid)) pic.dataset.ph = pid; }
    const st = val(x, "status");
    return el("li", {}, el("button", { type: "button", class: "sitem", onclick: () => { openDetail(x); $("dBody").scrollTop = 0; } },
      pic, el("span", { class: "sname" }, titleOf(x), el("small", {}, val(x, "id"))),
      st ? el("span", { class: "pill " + statusClass(st) }, st) : null));
  };
  return el("section", { class: "setsec" },
    el("h3", {}, "In this set: " + name, needsAttention(all) ? el("span", { class: "pill bad" }, "Needs attention") : null),
    others.length ? el("ul", {}, others.map(item)) : el("p", { class: "fine" }, "No other items have this set name yet."));
}

async function loadThumbs() {
  if (thumbBusy) return;
  thumbBusy = true;
  try {
    for (;;) {
      if (view !== "cards") break;
      const need = [...new Set(filtered().map(photoOf).filter(id => id && !thumbs.has(id)))].slice(0, 24);
      if (!need.length) break;
      let res;
      try { res = await api("photos", { ids: need, size: "thumb" }); }
      catch (e) { if (!(e instanceof AuthError)) need.forEach(id => thumbs.set(id, null)); break; }
      need.forEach(id => thumbs.set(id, res.images?.[id] || null));
      paintThumbs();
    }
  } finally { thumbBusy = false; paintThumbs(); }
}
function paintThumbs() {
  document.querySelectorAll("[data-ph]").forEach(n => {
    if (!thumbs.has(n.dataset.ph)) return;
    const u = thumbs.get(n.dataset.ph);
    delete n.dataset.ph;
    if (u) { n.classList.add("pic"); n.replaceChildren(el("img", { src: u, alt: "" })); }
  });
}
async function fullPhoto(id) {
  if (fulls.get(id)) return fulls.get(id);
  const res = await api("photos", { ids: [id], size: "full" });
  const u = res.images?.[id];
  if (!u) throw new Error("This photo couldn't be loaded. It may have been removed from Drive.");
  fulls.set(id, u);
  return u;
}
function showPhoto(id, title) {
  const d = $("photoDlg"), img = $("pImg"), note = $("pNote");
  d.dataset.id = id;
  $("pTitle").textContent = title;
  const quick = fulls.get(id) || thumbs.get(id);
  img.hidden = !quick; if (quick) img.src = quick;
  note.textContent = fulls.get(id) ? "" : "Loading photo…";
  if (!d.open) d.showModal();
  if (!fulls.get(id)) fullPhoto(id).then(u => { if (d.dataset.id === id) { img.src = u; img.hidden = false; note.textContent = ""; } })
    .catch(e => { if (d.dataset.id === id && !(e instanceof AuthError)) note.textContent = e.message; });
}
const photoLink = (id, title) => el("button", { type: "button", class: "lnk",
  onclick: e => { e.stopPropagation(); showPhoto(id, title); }, onkeydown: e => e.stopPropagation() }, "View photo");

// Shrink on the phone before upload: ~1600px for viewing, ~400px for cards.
function loadImg(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => res({ i, u });
    i.onerror = () => { URL.revokeObjectURL(u); rej(new Error("This photo can't be opened here. Try a JPEG or PNG (iPhone HEIC photos work when uploaded from the phone).")); };
    i.src = u;
  });
}
function shrink(img, max, q) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", q).split(",")[1];
}
async function prepPhoto(file) {
  if (file.type && !file.type.startsWith("image/")) throw new Error("That file isn't a photo.");
  const { i, u } = await loadImg(file);
  try {
    const full = shrink(i, 1600, 0.82), thumb = shrink(i, 400, 0.72);
    if (!full || full.length > 6e6) throw new Error("That photo couldn't be prepared for upload.");
    return { full, thumb };
  } finally { URL.revokeObjectURL(u); }
}

// ---------- Wiring map parts ----------
// Clicking a part of the map shows the photos of the matching inventory items, or a
// drawing while there are none. Boxes are in the map's own 1200 x 915 coordinates.
const MICS = ["Vocal 1", "Vocal 2", "Vocal 3", "Vocal 4", "Vocal 5"];
const PARTS = [
  ...MICS.map((n, i) => ({ name: n + " (Shure SM58)", box: [75 + 130 * i, 70, 110, 90], art: "vocal-mic", match: r => /sm[\s-]?58/i.test(titleOf(r)) })),
  { name: "Instrument mic (Shure SM57)", box: [725, 70, 110, 90], art: "instrument-mic", match: r => /sm[\s-]?57/i.test(titleOf(r)) },
  { name: "Yamaha MG16XU mixer", box: [280, 290, 640, 170], art: "mixer", match: r => /mg[\s-]?16/i.test(titleOf(r)) },
  ...[[40, 1], [960, 2]].map(([x, n]) => ({ name: "Bose L1 speaker " + n, box: [x, 500, 200, 130], art: "speaker", match: r => /bose/i.test(titleOf(r)) && keyFor(r) === "PA" })),
  { name: "Power strip", box: [440, 600, 320, 58], art: "power-strip", match: r => /strip|surge|power bar/i.test(titleOf(r)) },
];
function buildHotspots(box = $("mapHot")) {
  box.append(...PARTS.map(p => {
    const [x, y, w, h] = p.box;
    return el("button", { type: "button", "aria-label": "Show " + p.name, title: p.name, onclick: () => showPart(p),
      style: `left:${x / 12}%;top:${y / 9.15}%;width:${w / 12}%;height:${h / 9.15}%` });
  }));
}
// Tap a diagram to open it large in a full-screen view; close it to go back to fit-to-width.
function openZoom(imgId) {
  const src = $(imgId), map = imgId === "mapImg";
  const img = el("img", { src: src.src, alt: src.alt, width: src.getAttribute("width"), height: src.getAttribute("height") });
  const body = $("zoomBody");
  if (map) { const hot = el("div", { class: "hot zhot" }, img); buildHotspots(hot); body.replaceChildren(hot); }
  else body.replaceChildren(el("div", { class: "zhot" }, img));
  $("zoomTitle").textContent = map ? "Wiring map" : "Full diagram";
  $("zoomDlg").showModal();
  body.scrollTo(0, 0);
}
function showPart(p) {
  const d = $("partDlg"), pics = $("partPics"), note = $("partNote");
  const shots = rows.filter(r => p.match(r) && photoOf(r)).slice(0, 6);
  d.dataset.part = p.name;
  $("partTitle").textContent = p.name;
  if (shots.length) {
    note.textContent = "";
    pics.replaceChildren(...shots.map(r => {
      const id = photoOf(r), img = el("img", { alt: titleOf(r) }), cap = el("figcaption", {}, titleOf(r) + " · loading…");
      if (thumbs.get(id)) img.src = thumbs.get(id);
      fullPhoto(id).then(u => { img.src = u; cap.textContent = titleOf(r); })
        .catch(e => { if (!(e instanceof AuthError)) cap.textContent = titleOf(r) + ": " + e.message; });
      return el("figure", {}, img, cap);
    }));
  } else {
    pics.replaceChildren(el("figure", { class: "art" }, el("img", { src: `parts/${p.art}.svg`, alt: "Drawing of " + p.name })));
    note.textContent = "This is a drawing." + (canEdit ? " Add a photo to this item in the Inventory panel and it will show here instead." : "");
  }
  if (!d.open) d.showModal();
}

async function start() {
  $("signin").hidden = true;
  if (!cfg.API_URL) {
    showMsg("No API URL is set. Open Settings and paste the Apps Script web app URL.", "", { label: "Settings", fn: openSettings });
    $("signin").hidden = false;
    started = false;
    return;
  }
  for (const id of ["tabs", "searchBtn", "menuBtn", "profileBtn"]) $(id).hidden = false;
  showTab(tab);
  $("wiringImg").src = "diagram.svg"; // pictures are only fetched once signed in
  $("mapImg").src = "wiring-map.svg";
  skeleton();
  try { await loadValues(); } catch (e) { fail(e); }
}

async function loadValues() {
  const res = await api("load");
  canEdit = res.role === "editor";
  me = low(res.email);
  $("profileLetter").textContent = (res.email || "?").trim().charAt(0).toUpperCase();
  // An older Apps Script sends no list of people: then there is nothing to hand over to.
  people = res.people || []; handovers = res.handovers || [];
  $("who").replaceChildren("Signed in as ", el("b", { text: res.email || "you" }),
    el("span", { class: "role" + (canEdit ? " ed" : ""), text: canEdit ? "Can edit" : "View only" }));
  $("who").hidden = false;
  $("addBtn").hidden = !canEdit;
  headers = (res.headers || []).map(h => String(h));
  if (!headers.length) throw new Error(`Row 1 of \u201c${res.sheetName}\u201d is empty. Put column names (ItemID, Category, \u2026) in row 1.`);
  roles = detectRoles(headers);
  rows = (res.rows || []).map(r => ({ row: r.row, v: headers.map((_, j) => String(r.v[j] ?? "")) }));
  buildFilters();
  render();
  handPanel();
}

function fail(e) {
  if (e instanceof AuthError) return; // banner already shown
  $("list").replaceChildren();
  if (e instanceof ApiError && e.code === "forbidden") showMsg(e.message, "err", { label: "Sign out", fn: signOut });
  else showMsg(e.message || String(e), "err", { label: "Retry", fn: reload });
}
async function reload() { hideMsg(); try { await loadValues(); } catch (e) { fail(e); } }

// ---------- Rendering ----------
const needsWork = r => statusClass(val(r, "status")) !== "ok";
const statusClass = s => {
  s = s.toLowerCase();
  if (/^(operational|ok|working|good|in service|available)$/.test(s)) return "ok";
  if (/(lost|missing|broken|retired|dead|stolen|faulty|out of service)/.test(s)) return "bad";
  return "warn";
};
// Two-tone category icons on a 48px grid: outline in the category colour plus a soft
// tint of it. Colours are CSS variables (--c-mix, ...) with light and dark variants.
const P = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
const T = 'fill="currentColor" fill-opacity=".2"', F = 'fill="currentColor" stroke="none"';
const ICON = {
  MIX: `<svg viewBox="0 0 48 48" ${P}><rect x="4" y="11" width="40" height="27" rx="5" ${T}/><path d="M13 17v15M21 17v15M29 17v15M37 17v15"/><rect x="10" y="20" width="6" height="4" rx="1.5" ${F}/><rect x="18" y="26" width="6" height="4" rx="1.5" ${F}/><rect x="26" y="18" width="6" height="4" rx="1.5" ${F}/><rect x="34" y="24" width="6" height="4" rx="1.5" ${F}/></svg>`,
  MIC: `<svg viewBox="0 0 48 48" ${P}><circle cx="30" cy="17" r="10" ${T}/><path d="M25.5 12.5l9 9M30.5 8.5l7.5 7.5" stroke-opacity=".6"/><path d="M23 24L10 38" stroke-width="5.5"/></svg>`,
  PA: `<svg viewBox="0 0 48 48" ${P}><rect x="17" y="4" width="14" height="27" rx="4" ${T}/><circle cx="24" cy="11" r="2.2" ${F}/><circle cx="24" cy="18" r="2.2" ${F}/><circle cx="24" cy="25" r="2.2" ${F}/><rect x="11" y="31" width="26" height="13" rx="4" ${T}/><circle cx="24" cy="37.5" r="3.5"/></svg>`,
  STN: `<svg viewBox="0 0 48 48" ${P}><path d="M24 13v21M24 34l-11 10M24 34l11 10M24 34v10M24 16l12-7"/><circle cx="38.5" cy="7.5" r="3.5" ${T}/><circle cx="24" cy="34" r="2.6" ${F}/></svg>`,
  POW: `<svg viewBox="0 0 48 48" ${P}><path d="M19 5v8M29 5v8"/><path d="M14 13h20v7a10 10 0 0 1-20 0z" ${T}/><path d="M25 16.5l-3 5h4l-3 5" stroke-width="2.2"/><path d="M24 30v5a6 6 0 0 0 6 6h12"/></svg>`,
  PROT: `<svg viewBox="0 0 48 48" ${P}><path d="M18 13V9a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4"/><rect x="5" y="13" width="38" height="28" rx="5" ${T}/><path d="M5 24h38"/><rect x="12.5" y="21" width="5" height="6" rx="1.5" ${F}/><rect x="30.5" y="21" width="5" height="6" rx="1.5" ${F}/></svg>`,
  CBL: `<svg viewBox="0 0 48 48" ${P}><path d="M12 34c0-7 5-10 12-10s12-3 12-10"/><rect x="6" y="34" width="12" height="9" rx="3" ${T}/><rect x="30" y="5" width="12" height="9" rx="3" ${T}/><path d="M10 43v3M14 43v3M34 2v3M38 2v3"/></svg>`,
  ACC: `<svg viewBox="0 0 48 48" ${P}><path d="M10 17h28l-2.5 25h-23z" ${T}/><path d="M18 17v-3a6 6 0 0 1 12 0v3"/></svg>`,
  BOX: `<svg viewBox="0 0 48 48" ${P}><path d="M24 5l18 9v20l-18 9-18-9V14z" ${T}/><path d="M6 14l18 9 18-9M24 23v20"/></svg>`,
  ALL: `<svg viewBox="0 0 48 48" ${P}><rect x="6" y="6" width="15" height="15" rx="4" ${T}/><rect x="27" y="6" width="15" height="15" rx="4"/><rect x="6" y="27" width="15" height="15" rx="4"/><rect x="27" y="27" width="15" height="15" rx="4" ${T}/></svg>`,
};
// One icon per category, picked by keywords in its name (subcategory first, so
// "Cabling & Hardware / Stands" gets the stand). Unknown categories get a box.
const CAT_ICONS = [
  [/mix|console|mixer/, "MIX"], [/micro|\bmics?\b/, "MIC"], [/\bpa\b|speaker|monitor|amplif/, "PA"],
  [/stand|tripod|mount/, "STN"], [/power|plug|extension|battery|charger/, "POW"],
  [/protect|case|cover|bag/, "PROT"], [/cabl|audio|xlr|wire|lead|snake/, "CBL"], [/accessor/, "ACC"],
];
function catKey(c) {
  for (const t of [short(c), c]) {
    const l = String(t).toLowerCase();
    for (const [re, k] of CAT_ICONS) if (re.test(l)) return k;
  }
  return "BOX";
}
function keyFor(r) {
  if (val(r, "cat")) return catKey(val(r, "cat"));
  const p = val(r, "id").split("-")[0].toUpperCase();
  return ICON[p] && p !== "ALL" ? p : catKey(val(r, "name"));
}
const tint = k => `--cc:var(--c-${k.toLowerCase()})`;
function ico(k) { const e = svg(ICON[k]); e.setAttribute("class", "ci"); e.setAttribute("style", tint(k)); e.setAttribute("aria-hidden", "true"); return e; }
const catOf = r => val(r, "cat") || "Uncategorised";
const short = c => c.split(" / ").pop();

function buildFilters() {
  const cats = [...new Set(rows.map(catOf))];
  for (const c of [...cur]) if (!cats.includes(c)) cur.delete(c);
  // One Filter button with tick boxes: "All" or any mix of categories. The boxes are updated
  // in place, not rebuilt, so the panel stays open while ticking.
  const boxes = new Map();
  const sync = () => {
    allBox.checked = !cur.size;
    for (const [c, b] of boxes) b.checked = cur.has(c);
    $("filterLabel").textContent = cur.size ? `Filter \u00b7 ${cur.size}` : "Filter";
  };
  const row = (label, count, box, icon) => el("label", { class: "frow" }, box, icon || "", el("span", {}, label), el("small", {}, count));
  const allBox = el("input", { type: "checkbox" });
  allBox.addEventListener("change", () => { cur.clear(); sync(); render(); });
  $("filterPop").replaceChildren(row("All", rows.length, allBox, ico("ALL")), ...cats.map(c => {
    const b = el("input", { type: "checkbox", value: c });
    b.addEventListener("change", () => { b.checked ? cur.add(c) : cur.delete(c); sync(); render(); });
    boxes.set(c, b);
    return row(short(c), rows.filter(r => catOf(r) === c).length, b, ico(catKey(c)));
  }));
  $("filterBtn").hidden = roles.cat == null;
  sync();
  const bad = roles.status == null ? 0 : rows.filter(needsWork).length;
  if (!bad) attnOnly = false;
  $("sBad").textContent = bad;
  $("attnBtn").hidden = !bad;
  $("attnBtn").setAttribute("aria-pressed", String(attnOnly));
}

// One diagram at a time; the last one picked is remembered.
function showDiagram(name) {
  const d = name === "wiring" ? "wiring" : "map";
  try { localStorage.setItem("inv.diagram", d); } catch { /* ignore */ }
  for (const k of ["map", "wiring"]) $(k + "Box").hidden = k !== d;
  $("pick").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.d === d)));
}

// The page has two panels; the last one opened is remembered.
function showTab(name) {
  tab = name === "wiring" || name === "sum" || name === "history" ? name : "inv";
  try { localStorage.setItem("inv.tab", tab === "history" ? "inv" : tab); } catch { /* ignore */ }
  document.body.dataset.tab = tab;
  const panel = { wiring: "wiring", history: "historyPg", sum: "summaryPg" }[tab] || "inv";
  for (const id of ["inv", "wiring", "historyPg", "summaryPg"]) $(id).hidden = id !== panel;
  $("tabs").querySelectorAll("button[data-tab]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
}

function filtered() {
  const q = $("q").value.trim().toLowerCase();
  return rows.filter(r => (!cur.size || cur.has(catOf(r))) && (!curSet || sameSet(setOf(r), curSet)) && (!attnOnly || needsWork(r))
    && (!q || [...r.v, holding(r)].join(" \u0001 ").toLowerCase().includes(q)));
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
  if (curSet && !members(curSet).length) curSet = "";
  const list = filtered();
  $("none").hidden = list.length > 0 || rows.length === 0;
  // On phones the filter's own button is inside the menu, so say what is being shown.
  const attnBar = attnOnly ? el("div", { class: "setbar phone" }, el("span", {}, "Showing items that need attention"),
    el("button", { type: "button", class: "btn small", onclick: () => $("attnBtn").click() }, "Show all items")) : "";
  $("list").replaceChildren(attnBar, curSet ? setBar() : "", view === "table" ? table(list) : cards(list));
  if (!rows.length) $("list").replaceChildren(el("p", { class: "none" }, canEdit ? "The sheet has no items yet. Use “Add item” to add the first one." : "The sheet has no items yet."));
  if (view === "cards") loadThumbs();
}

// All items in one grid. Items of the same set sit side by side (where the set first
// comes up); the rest stay next to others of their category. The buttons above filter.
function ordered(list) {
  const out = [], seen = new Set();
  const byCat = [...groups(list).values()].flat();
  for (const r of byCat) {
    if (seen.has(r)) continue;
    const together = setOf(r) ? byCat.filter(x => setOf(x) && sameSet(setOf(x), setOf(r))) : [r];
    for (const x of together) { seen.add(x); out.push(x); }
  }
  return out;
}
function cards(list) {
  return el("div", { class: "grid" }, ordered(list).map(card));
}
function card(r) {
  const sc = statusClass(val(r, "status"));
  const known = new Set(Object.values(roles));
  const meta = [];
  if (roles.sn != null) meta.push(el("dt", {}, "Serial"), el("dd", {}, val(r, "sn") || "—"));
  if (roles.loc != null) meta.push(el("dt", {}, "Location"), el("dd", {}, val(r, "loc") || "—"));
  if (roles.status != null) meta.push(el("dt", {}, "Status"), el("dd", {}, el("span", { class: "pill " + sc }, val(r, "status") || "—")));
  if (holding(r)) meta.push(el("dt", {}, "Holder"), el("dd", {}, holding(r)));
  // Extra columns the card doesn't know about: show non-empty ones, capped so cards stay short.
  headers.forEach((h, i) => { if (!known.has(i) && r.v[i].trim() && meta.length < 12) meta.push(el("dt", {}, label(h, i)), el("dd", {}, r.v[i])); });
  const open = () => openDetail(r);
  return el("article", { class: "card" + (roles.status != null && sc !== "ok" ? " dim" : ""), tabindex: "0", role: "button",
    "aria-label": (val(r, "name") || val(r, "id")) + ", open details",
    onclick: open, onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } },
    cardPic(r),
    el("div", { class: "body" },
      el("div", { class: "top" }, el("span", { class: "id" }, val(r, "id")),
        roles.cat != null && val(r, "cat") ? el("span", { class: "ctag", title: val(r, "cat") }, ico(catKey(val(r, "cat"))), short(val(r, "cat"))) : null),
      el("h3", {}, val(r, "name") || val(r, "id") || "(no name)"),
      el("div", { class: "mrow" }, meta.length ? el("dl", { class: "meta" }, meta) : el("span"),
        el("span", { class: "cicon", style: tint(keyFor(r)), "aria-hidden": "true" }, ico(keyFor(r)))),
      setOf(r) ? el("div", {}, setTag(setOf(r))) : null,
      val(r, "notes") ? el("p", { class: "notes" }, val(r, "notes")) : null,
      incoming(r) ? el("button", { type: "button", class: "btn primary recv", onclick: e => { e.stopPropagation(); acceptOne(r, e.currentTarget, false); } }, "I received this") : null));
}

function cardPic(r) {
  const id = photoOf(r), u = id && thumbs.get(id);
  if (u) return el("div", { class: "ic pic" }, el("img", { src: u, alt: "" }));
  const k = keyFor(r), n = el("div", { class: "ic", style: tint(k) }); // the icon itself sits beside the details, with or without a photo
  if (id && !thumbs.has(id)) n.dataset.ph = id;
  if (!id && canEdit) n.append(quickAdd(r));
  return n;
}

// Editors: "Add photo" right on a card that has none. Uploads as soon as a photo is picked.
const CAM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
function quickAdd(r) {
  const id = val(r, "id");
  const input = el("input", { type: "file", accept: "image/*", hidden: true });
  const btn = el("button", { type: "button", class: "btn addpic", "aria-label": "Add a photo of " + titleOf(r),
    onclick: e => { e.stopPropagation(); input.click(); }, onkeydown: e => e.stopPropagation() }, svg(CAM), "Add photo");
  input.addEventListener("click", e => e.stopPropagation());
  input.addEventListener("change", async () => {
    const f = input.files[0];
    input.value = "";
    if (!f) return;
    btn.disabled = true; btn.lastChild.textContent = "Uploading…";
    try {
      const p = await prepPhoto(f);
      await sendPhoto(id, roles.photo == null ? "" : r.v[roles.photo], p);
      await loadValues();
      showMsg(`Added a photo to \u201c${id}\u201d.`, "ok");
    } catch (e) {
      if (btn.isConnected) { btn.disabled = false; btn.lastChild.textContent = "Add photo"; }
      if (!(e instanceof AuthError)) showMsg(`The photo for \u201c${id}\u201d wasn't saved: ${e.message || e}`, "err");
    }
  });
  return el("span", {}, btn, input);
}

function table(list) {
  const cols = headers.map((h, i) => i);
  const tbody = el("tbody", {}, ordered(list).map(r =>
    el("tr", { tabindex: "0", onclick: () => openDetail(r), onkeydown: e => { if (e.key === "Enter") openDetail(r); } },
      cols.map(i => {
        if (i === roles.status) return el("td", {}, el("span", { class: "pill " + statusClass(r.v[i]) }, r.v[i]));
        if (i === roles.with || i === roles.to) return el("td", {}, r.v[i].trim());
        if (i === roles.photo) { const id = photoOf(r); return el("td", {}, id ? photoLink(id, titleOf(r)) : ""); }
        if (i === roles.set) return el("td", { class: "catc" }, setOf(r) ? setTag(setOf(r)) : "");
        if (i === roles.cat && r.v[i].trim()) return el("td", { class: "catc", title: r.v[i] }, el("span", { class: "ctag" }, ico(catKey(r.v[i])), short(r.v[i])));
        return el("td", { class: i === roles.id ? "idc" : r.v[i].length > 60 ? "long" : null }, r.v[i]);
      }))));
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

// ---------- Handovers ----------
// Whoever has items sends them to someone on the Access tab, who then accepts. The
// sheet's "With" and "Sending to" columns hold email addresses; the page shows names.
let me = "", people = [], handovers = [];
const low = s => String(s || "").trim().toLowerCase();
// The open handover that is sending this item to me, if any.
const incoming = r => sendingTo(r) === me ? handovers.find(h => h.status === "pending" && h.to === me && waitingOf(h).includes(val(r, "id"))) : null;
// Accept just this one item; the rest of that handover stays waiting.
// The page updates at once and is corrected from the sheet afterwards (or undone if it fails).
async function acceptOne(r, btn, damaged) {
  const h = incoming(r); if (!h) return;
  const id = val(r, "id"), was = [...r.v], waitingWas = h.waiting, statusWas = h.status, receivedWas = h.received;
  btn.disabled = true; btn.textContent = "Accepting\u2026";
  r.v[roles.with] = me; r.v[roles.to] = "";
  h.waiting = waitingOf(h).filter(x => x !== id);
  h.received = [...(h.received || []), id];
  if (!h.waiting.length) h.status = "accepted";
  if ($("detail").open) $("detail").close();
  render(); handPanel();
  showMsg(`Accepting ${titleOf(r)}\u2026`, "");
  try {
    const res = await api("accept", { id: h.id, received: [id], damaged: damaged ? [id] : [], note: "", finish: false });
    await loadValues();
    showMsg(`You now have ${titleOf(r)}.` + (res.remaining ? ` ${itemCount(res.remaining)} still waiting for you to accept.` : ""), "ok");
  } catch (e) {
    r.v = was; h.waiting = waitingWas; h.status = statusWas; h.received = receivedWas; render(); handPanel();
    if (!(e instanceof AuthError)) showMsg(e.message || String(e), "err", { label: "Reload", fn: reload });
  }
}
const who = email => !email ? "" : low(email) === me ? "you" : (people.find(p => p.email === low(email))?.name || email);
const Who = email => { const n = who(email); return n === "you" ? "You" : n; };
const holderOf = r => low(val(r, "with"));
const sendingTo = r => low(val(r, "to"));
// Holders are shown by email (never "You"), so everyone reads the same list.
const holding = r => sendingTo(r) ? `${holderOf(r) || "Nobody recorded"} → ${sendingTo(r)}, waiting to accept`
  : holderOf(r) ? `With ${holderOf(r)}` : "";
const sendable = () => people.length ? rows.filter(r => val(r, "id") && !sendingTo(r) && (holderOf(r) === me || (!holderOf(r) && canEdit))) : [];
const itemCount = n => n === 1 ? "1 item" : n + " items";
const itemById = id => rows.find(r => val(r, "id") === id);

function whatsApp(to, n, note) {
  const mine = people.find(p => p.email === me)?.name || me;
  const text = `${mine} is handing you ${itemCount(n)} from Sadhana Inventory${note ? ` (${note})` : ""}. Please sign in and accept: ${location.origin + location.pathname}`;
  return el("a", { class: "btn", href: "https://wa.me/?text=" + encodeURIComponent(text), target: "_blank", rel: "noopener" }, "Tell them on WhatsApp");
}

// Pending handovers and who has what, above both panels.
const waitingOf = h => h.waiting || h.items; // an older script sends no "waiting" list
function handPanel() {
  const out = [];
  for (const h of handovers.filter(h => h.status === "pending")) {
    const mine = h.from === me, forMe = h.to === me;
    const n = itemCount(waitingOf(h).length), more = h.received?.length ? " more" : ""; // some may have been accepted already
    const line = forMe ? `${Who(h.from)} is sending you ${n.replace(/^(\d+)/, "$1" + more)}.`
      : mine ? `Waiting for ${who(h.to)} to accept ${n.replace(/^(\d+)/, "$1" + more)}.`
      : `${Who(h.from)} → ${who(h.to)}: ${n}${more} waiting to be accepted.`;
    out.push(el("div", { class: "hcard" + (forMe ? " forme" : "") },
      el("div", {}, el("b", {}, line), h.note ? el("div", { class: "fine" }, h.note) : null),
      el("div", { class: "hbtns" },
        forMe ? el("button", { type: "button", class: "btn primary", onclick: () => openAccept(h) }, "Check and accept") : null,
        mine ? whatsApp(h.to, waitingOf(h).length, h.note) : null,
        !forMe && (mine || canEdit) ? el("button", { type: "button", class: "btn", onclick: e => cancelHandover(h, e.target) }, "Cancel") : null)));
  }
  $("handWrap").replaceChildren(...out);
  $("hand").hidden = !out.length;
  $("handBtn").hidden = !sendable().length;
  $("histBtn").hidden = !handovers.length;
  $("userBtn").hidden = !canEdit || !people.length; // only editors; needs the newer script
  renderHistory();
  renderSummary();
}

function handDialog(title, body, foot) {
  $("hTitle").textContent = title;
  $("hBody").replaceChildren(...body.filter(Boolean));
  $("hFoot").replaceChildren(...foot.filter(Boolean));
  $("hErr").hidden = true;
  if (!$("handDlg").open) $("handDlg").showModal();
}
const closeBtn = text => el("button", { type: "button", class: "btn", onclick: () => $("handDlg").close() }, text);

// Runs one handover action, then reloads. Errors stay in the dialog (or the banner).
async function handAction(btn, action, extra, done) {
  btn.disabled = true; $("hErr").hidden = true;
  try {
    const res = await api(action, extra);
    await loadValues();
    done(res);
  } catch (e) {
    if (e instanceof AuthError) { $("handDlg").close(); return; }
    if ($("handDlg").open) { $("hErr").textContent = e.message || String(e); $("hErr").hidden = false; }
    else showMsg(e.message || String(e), "err", { label: "Reload", fn: reload });
    btn.disabled = false;
  }
}

function openSend() {
  const list = ordered(sendable());
  const to = el("select", { id: "hTo" }, el("option", { value: "" }, "Choose a person"),
    people.filter(p => p.email !== me).map(p => el("option", { value: p.email }, p.name)));
  const note = el("input", { id: "hNote", maxlength: "500", placeholder: "Performance date, place or note (optional)" });
  const boxes = [], sets = [];
  const send = el("button", { type: "button", class: "btn primary" });
  const paint = () => {
    const n = boxes.filter(b => b.checked).length;
    send.textContent = n ? "Send " + itemCount(n) : "Tick at least one item";
    send.disabled = !n || !to.value;
    for (const s of sets) { const on = s.members.filter(b => b.checked).length; s.box.checked = on === s.members.length; s.box.indeterminate = on > 0 && on < s.members.length; }
  };
  const row = r => {
    const b = el("input", { type: "checkbox", value: val(r, "id") });
    b.checked = true; b.addEventListener("change", paint); boxes.push(b);
    return { b, li: el("label", { class: "hitem" }, b, el("span", {}, titleOf(r), el("small", {}, val(r, "id")))) };
  };
  const items = [];
  for (let i = 0; i < list.length;) {
    const set = setOf(list[i]);
    let j = i + 1;
    while (set && j < list.length && sameSet(setOf(list[j]), set)) j++;
    const group = list.slice(i, j).map(row);
    if (set && group.length > 1) {
      const all = el("input", { type: "checkbox" }), s = { box: all, members: group.map(g => g.b) };
      all.addEventListener("change", () => { for (const b of s.members) b.checked = all.checked; paint(); });
      sets.push(s);
      items.push(el("div", { class: "hset" }, el("label", { class: "hitem head" }, all, el("span", {}, set)), group.map(g => g.li)));
    } else items.push(...group.map(g => g.li));
    i = j;
  }
  const setAll = on => { for (const b of boxes) b.checked = on; paint(); };
  to.addEventListener("change", paint);
  send.addEventListener("click", () => {
    const ids = boxes.filter(b => b.checked).map(b => b.value), target = to.value, text = note.value.trim();
    handAction(send, "handover", { ids, to: target, note: text }, res => handDialog("Sent to " + who(target), [
      el("p", {}, `${itemCount(ids.length)} stay with you until ${who(target)} accepts.`),
      el("p", { class: "fine" }, res.emailed ? `We emailed ${who(target)}. You can also tell them on WhatsApp.`
        : `We couldn't email ${who(target)}, so please tell them yourself, for example on WhatsApp.`)],
      [closeBtn("Done"), whatsApp(target, ids.length, text)]));
  });
  handDialog("Hand over", [
    el("label", { class: "fld" }, el("span", {}, "To"), to),
    el("label", { class: "fld" }, el("span", {}, "Note"), note),
    el("div", { class: "hbtns" },
      el("button", { type: "button", class: "btn small", onclick: () => setAll(true) }, "Select all"),
      el("button", { type: "button", class: "btn small", onclick: () => setAll(false) }, "Select none")),
    el("div", { class: "hlist" }, items)],
    [closeBtn("Cancel"), send]);
  paint();
}

// Small picture (or the category icon when there is no photo) so a receiver can tell items apart.
function hthumb(r) {
  const id = photoOf(r), u = id && thumbs.get(id);
  return u ? el("span", { class: "hthumb" }, el("img", { src: u, alt: "" }))
    : el("span", { class: "hthumb", style: tint(keyFor(r)), "aria-hidden": "true" }, ico(keyFor(r)));
}
function openAccept(h) {
  const picks = [], list = waitingOf(h);
  const accept = el("button", { type: "button", class: "btn primary" });
  const rest = el("button", { type: "button", class: "btn" });
  const paint = () => {
    const n = picks.filter(p => p.got.checked).length, left = list.length - n;
    accept.disabled = !n;
    accept.textContent = !n ? "Tick what arrived" : left ? `Accept ${itemCount(n)} now` : `Accept all ${n}`;
    rest.hidden = !left;
    rest.textContent = n ? `Accept ${n}, the rest didn't arrive` : "Nothing arrived: close it";
    for (const p of picks) { p.bad.disabled = !p.got.checked; if (!p.got.checked) p.bad.checked = false; }
  };
  const items = list.map(id => {
    const r = itemById(id), got = el("input", { type: "checkbox" }), bad = el("input", { type: "checkbox" });
    got.checked = true; got.addEventListener("change", paint);
    picks.push({ id, got, bad });
    return el("div", { class: "hrow" },
      el("label", { class: "hitem" }, got, r ? hthumb(r) : null,
        el("span", {}, r ? titleOf(r) : id, el("small", {}, [id, r && roles.sn != null && val(r, "sn") ? "Serial " + val(r, "sn") : "", r && roles.loc != null ? val(r, "loc") : ""].filter(Boolean).join(" · ")))),
      el("label", { class: "hbad" }, bad, "Damaged"));
  });
  const note = el("input", { id: "hNote", maxlength: "500", placeholder: "Anything missing or damaged? (optional)" });
  const go = (btn, finish) => {
    const received = picks.filter(p => p.got.checked).map(p => p.id), damaged = picks.filter(p => p.bad.checked).map(p => p.id);
    handAction(btn, "accept", { id: h.id, received, damaged, note: note.value.trim(), finish }, res => {
      $("handDlg").close();
      const got = received.length ? `You now have ${itemCount(received.length)}.` : "";
      showMsg(res.closed
        ? (received.length ? got + (res.notReceived.length ? ` ${itemCount(res.notReceived.length)} marked as not received.` : "")
          : "Closed. The items stay with " + who(h.from) + ".")
        : `${got} ${itemCount(res.remaining)} still waiting for you to accept.`, "ok");
    });
  };
  accept.addEventListener("click", () => go(accept, false));
  rest.addEventListener("click", () => go(rest, true));
  handDialog("From " + who(h.from), [
    el("p", {}, "Tick what has arrived. Anything unticked stays waiting, so you can come back for it."),
    h.note ? el("p", { class: "fine" }, h.note) : null,
    el("div", { class: "hlist" }, items), el("label", { class: "fld" }, el("span", {}, "Note"), note)],
    [closeBtn("Later"), rest, accept]);
  paint();
}

// Editors add people to the Access tab as Editor or Viewer (or change an existing person's role).
function openAddUser() {
  const email = el("input", { id: "uEmail", type: "email", inputmode: "email", autocomplete: "off", autocapitalize: "off", placeholder: "their Google email" });
  const name = el("input", { id: "uName", maxlength: "60", autocomplete: "off", placeholder: "Name shown in the app (optional)" });
  const role = el("select", { id: "uRole" }, el("option", { value: "viewer" }, "Viewer: can look, and hand over items"), el("option", { value: "editor" }, "Editor: can also add and edit items and people"));
  const add = el("button", { type: "button", class: "btn primary" }, "Add user");
  const paint = () => { add.disabled = !/^\S+@\S+\.\S+$/.test(email.value.trim()); };
  email.addEventListener("input", paint);
  add.addEventListener("click", () => {
    const who = email.value.trim(), r = role.value;
    handAction(add, "addUser", { email: who, name: name.value.trim(), role: r }, res => {
      $("handDlg").close();
      showMsg(`${who} ${res.added ? "added" : "updated"} as ${r}.`, "ok");
    });
  });
  handDialog("Add user", [
    el("p", { class: "fine" }, "They must sign in with this Google account. People already listed get the new role."),
    el("label", { class: "fld" }, el("span", {}, "Email"), email),
    el("label", { class: "fld" }, el("span", {}, "Name"), name),
    el("label", { class: "fld" }, el("span", {}, "Role"), role)],
    [closeBtn("Cancel"), add]);
  paint();
  email.focus();
}

function cancelHandover(h, btn) {
  if (!window.confirm(`Cancel the handover to ${who(h.to)}? The items stay with ${who(h.from)}.`)) return;
  handAction(btn, "cancel", { id: h.id }, () => showMsg("Handover cancelled.", "ok"));
}

// The history is a page of its own (opened from the menu), kept current by handPanel().
function renderHistory() {
  const names = ids => ids.map(id => { const r = itemById(id); return r ? `${titleOf(r)} (${id})` : id; }).join(", ");
  const last = handovers.slice(0, 5); // newest first
  const th = t => el("th", {}, t);
  const notes = h => [h.note, h.notReceived.length ? "Not received: " + names(h.notReceived) : "", h.reply ? "Reply: " + h.reply : ""].filter(Boolean);
  $("histBody").replaceChildren(last.length ? el("div", { class: "tbl hist" }, el("table", {},
    el("thead", {}, el("tr", {}, th("Sent"), th("From"), th("To"), th("Items"), th("Status"), th("Notes"))),
    el("tbody", {}, last.map(h => el("tr", {},
      el("td", { class: "nowrap" }, ...h.sent.split(" ").flatMap((p, i) => i ? [el("br"), p] : [p.replace(/^\d{4}-/, "")])),
      el("td", {}, Who(h.from)), el("td", {}, who(h.to)),
      el("td", { title: names(h.items) }, h.items.length),
      el("td", {}, el("span", { class: "pill " + (h.status === "accepted" ? "ok" : h.status === "pending" ? "warn" : "bad") }, h.status)),
      el("td", {}, notes(h).map(n => el("div", {}, n))))))))
    : el("p", { class: "fine" }, "No handovers yet."),
    el("p", { class: "fine" }, handovers.length > last.length
      ? `Showing the latest ${last.length}. The Handovers tab in the sheet has every record.` : "The Handovers tab in the sheet has every record."));
}
// Summary page: the total, who holds what, and what is in flight (sent but not yet accepted).
function renderSummary() {
  $("sTotal").textContent = rows.length;
  const people = new Map(), at = e => { if (!people.has(e)) people.set(e, { own: [], out: [], inn: [] }); return people.get(e); };
  const flying = [], unassigned = [];
  for (const r of rows) {
    const from = holderOf(r), to = sendingTo(r);
    if (to) { flying.push({ r, from, to }); at(from || "?").out.push(r); at(to).inn.push(r); }
    else if (from) at(from).own.push(r);
    else unassigned.push(r);
  }
  const name = e => e === "?" ? "Unknown" : e;
  const th = t => el("th", {}, t), td = (t, c) => el("td", c ? { class: c } : {}, t);
  const table = (head, body) => el("div", { class: "tbl" }, el("table", {}, el("thead", {}, el("tr", {}, ...head.map(th))), el("tbody", {}, body)));
  const list = rs => rs.map(r => `${titleOf(r)} (${val(r, "id")})`).join(", ");
  const order = [...people].sort((a, b) => (b[1].own.length + b[1].out.length) - (a[1].own.length + a[1].out.length));
  const blocks = [];
  if (!people.size) {
    blocks.push(el("p", { class: "fine" }, "Nobody holds items yet. Use Hand over in the menu to record who has what."));
  } else {
    blocks.push(el("h3", {}, "By person"),
      table(["Person", "In possession", "Sending", "Receiving", "Attention"], order.map(([e, p]) =>
        el("tr", {}, td(name(e), "nm"), td(p.own.length), td(p.out.length), td(p.inn.length), td(p.own.concat(p.out).filter(needsWork).length || "")))),
      el("h3", {}, "In flight"),
      flying.length ? table(["Item", "From", "To"], flying.map(f => el("tr", {}, td(`${titleOf(f.r)} (${val(f.r, "id")})`), td(name(f.from || "?")), td(name(f.to)))))
        : el("p", { class: "fine" }, "Nothing in flight."),
      el("h3", {}, "In possession"),
      ...(order.some(([, p]) => p.own.length) ? order.filter(([, p]) => p.own.length).map(([e, p]) => el("div", { class: "pos" }, el("b", {}, `${name(e)} · ${p.own.length}`), el("div", { class: "fine" }, list(p.own))))
        : [el("p", { class: "fine" }, "Nothing is in anyone's hands right now.")]));
    if (unassigned.length) blocks.push(el("p", { class: "fine" }, `Not assigned to anyone yet: ${list(unassigned)}.`));
  }
  $("sumBody").replaceChildren(...blocks);
}
function openHistory() { renderHistory(); showTab("history"); window.scrollTo({ top: 0 }); }

// ---------- Detail / edit / add ----------
let dRow = null, dMode = "view", pending = null; // pending photo: { full, thumb } | "remove" | null

function openDetail(r, mode = "view", keepPhoto = false) {
  dRow = r; dMode = mode;
  if (!keepPhoto) pending = null;
  const isAdd = mode === "add";
  $("dId").textContent = isAdd ? "" : val(r, "id");
  $("dTitle").textContent = isAdd ? "Add item" : (val(r, "name") || val(r, "id") || "Item");
  $("dErr").hidden = true;
  const body = $("dBody"), foot = $("dFoot");
  if (mode === "view") {
    const pid = photoOf(r);
    body.replaceChildren(pid ? viewPic(r, pid) : "", el("dl", { class: "kv" }, headers.flatMap((h, i) => i === roles.photo ? [] : [el("dt", {}, label(h, i)),
      el("dd", {}, i === roles.set && setOf(r) ? setTag(setOf(r))
        : i === roles.status && r.v[i] ? el("span", { class: "pill " + statusClass(r.v[i]) }, r.v[i])
        : (i === roles.with || i === roles.to) && r.v[i] ? r.v[i].trim() : (r.v[i] || "—"))])), setList(r));
    foot.replaceChildren(
      incoming(r) ? el("button", { type: "button", class: "btn primary", onclick: e => acceptOne(r, e.target, false) }, "I received this") : "",
      incoming(r) ? el("button", { type: "button", class: "btn", onclick: e => acceptOne(r, e.target, true) }, "Received, damaged") : "",
      canEdit ? el("button", { type: "button", class: "btn", onclick: () => openDetail(r, "edit") }, "Edit") : "",
      el("button", { type: "button", class: "btn", onclick: () => $("detail").close() }, "Close"));
  } else {
    body.replaceChildren(photoField(r), ...headers.map((h, i) => {
      if (i === roles.photo || i === roles.to) return "";
      if (i === roles.with && people.length) {
        const cur = r ? r.v[i] : "";
        const sel = el("select", { "data-i": i }, el("option", { value: "" }, "Nobody recorded"),
          people.map(p => el("option", { value: p.email }, p.name)),
          cur && !people.some(p => p.email === cur) ? el("option", { value: cur }, cur) : null);
        sel.value = cur;
        return el("label", { class: "fld" }, el("span", {}, "With (for corrections; use Hand over to move items)"), sel);
      }
      const long = i === roles.notes || (r && r.v[i].length > 60);
      const attrs = { name: "c" + i, autocomplete: "off", "data-i": i };
      const input = long ? el("textarea", attrs) : el("input", attrs);
      input.value = r ? r.v[i] : "";
      if (i === roles.id) {
        if (isAdd) input.required = true;
        else { input.readOnly = true; input.title = "The Item ID identifies the row, so it can't be changed here. Change it in the sheet if needed."; }
      }
      let options = null;
      if (i === roles.set) {
        input.setAttribute("list", "setNames");
        input.placeholder = "Items with the same set name belong together";
        options = el("datalist", { id: "setNames" }, [...new Map(rows.map(setOf).filter(Boolean).reverse().map(n => [n.toLowerCase(), n])).values()].sort().map(n => el("option", { value: n })));
      }
      return el("label", { class: "fld" }, el("span", {}, label(h, i) + (i === roles.id ? (isAdd ? " (required, must be unique)" : " (fixed)") : "")), input, options);
    }));
    foot.replaceChildren(
      el("button", { type: "button", class: "btn", onclick: () => isAdd ? $("detail").close() : openDetail(r) }, "Cancel"),
      el("button", { type: "button", class: "btn primary", id: "dSave", onclick: () => save(isAdd) }, isAdd ? "Add to sheet" : "Save changes"));
  }
  if (!$("detail").open) $("detail").showModal();
  if (mode !== "view") body.querySelector("input:not([readonly]),textarea")?.focus();
}

function viewPic(r, id) {
  const img = el("img", { alt: "Photo of " + titleOf(r) }), cap = el("figcaption");
  const fig = el("figure", { class: "photo" }, img, cap);
  const set = u => { img.src = u; img.hidden = false; };
  const quick = fulls.get(id) || thumbs.get(id);
  if (quick) set(quick); else { img.hidden = true; cap.textContent = "Loading photo…"; }
  if (!fulls.get(id)) fullPhoto(id).then(u => { set(u); cap.textContent = ""; })
    .catch(e => { if (!(e instanceof AuthError)) cap.textContent = e.message; });
  return fig;
}

// Photo picker in the edit and add forms. The photo uploads when the item is saved.
function photoField(r) {
  const id = photoOf(r);
  const prev = el("div", { class: "pprev" }), note = el("p", { class: "fine" });
  const input = el("input", { type: "file", accept: "image/*", hidden: true });
  const pick = el("button", { type: "button", class: "btn", onclick: () => input.click() }, id ? "Replace photo" : "Add photo");
  const rm = id ? el("button", { type: "button", class: "btn", onclick: () => { pending = pending === "remove" ? null : "remove"; paint(); } }) : null;
  function paint() {
    const src = pending && pending !== "remove" ? "data:image/jpeg;base64," + pending.thumb
      : pending === "remove" ? null : (fulls.get(id) || thumbs.get(id));
    prev.replaceChildren(src ? el("img", { src, alt: "" })
      : el("span", {}, pending === "remove" ? "Photo will be removed when you save." : id ? "Loading photo…" : "No photo yet."));
    note.textContent = pending && pending !== "remove" ? "New photo. It uploads when you save." : "";
    pick.textContent = pending && pending !== "remove" ? "Choose a different photo" : id ? "Replace photo" : "Add photo";
    if (rm) rm.textContent = pending === "remove" ? "Keep photo" : "Remove photo";
  }
  input.addEventListener("change", async () => {
    const f = input.files[0];
    input.value = "";
    if (!f) return;
    note.textContent = "Preparing photo…"; pick.disabled = true;
    try { pending = await prepPhoto(f); paint(); }
    catch (e) { note.textContent = e.message; }
    finally { pick.disabled = false; }
  });
  paint();
  if (id && !fulls.get(id)) fullPhoto(id).then(() => { if (prev.isConnected) paint(); })
    .catch(e => { if (prev.isConnected && !(e instanceof AuthError) && !pending) prev.replaceChildren(el("span", {}, e.message)); });
  return el("div", { class: "fld photofld" }, el("span", {}, "Photo"), prev, el("div", { class: "pbtns" }, pick, rm, input), note);
}

async function sendPhoto(id, old, p) {
  const res = await api("setPhoto", p === "remove" ? { id, old, remove: true }
    : { id, old, full: { mime: "image/jpeg", data: p.full }, thumb: { mime: "image/jpeg", data: p.thumb } });
  const nid = photoIdOf(res.photo);
  if (nid && p !== "remove") { fulls.set(nid, "data:image/jpeg;base64," + p.full); thumbs.set(nid, "data:image/jpeg;base64," + p.thumb); }
}

function dErr(msg) { $("dErr").textContent = msg; $("dErr").hidden = false; }

async function save(isAdd) {
  if (!canEdit) return;
  const vals = headers.map((_, i) => { const n = $("dBody").querySelector(`[data-i="${i}"]`); return n ? String(n.value) : (!isAdd && dRow ? dRow.v[i] : ""); });
  const photo = pending;
  const btn = $("dSave"); btn.disabled = true; $("dErr").hidden = true;
  const busy = t => { if (photo) btn.textContent = t; };
  let step = "details";
  try {
    if (isAdd) {
      const id = vals[roles.id].trim();
      if (!id) { dErr("Item ID is required."); return; }
      vals[roles.id] = id;
      // The API re-checks the ID is unique and writes values exactly as typed.
      busy("Saving…");
      await api("add", { headers, values: vals });
      if (photo && photo !== "remove") { step = "photo"; busy("Uploading photo…"); await sendPhoto(id, "", photo); }
      pending = null;
      await loadValues();
      const added = rows.find(r => val(r, "id") === id);
      if (added) openDetail(added); else $("detail").close();
      showMsg(`Added \u201c${id}\u201d to the sheet.`, "ok");
    } else {
      const id = val(dRow, "id");
      const changes = headers.map((_, i) => i).filter(i => vals[i] !== dRow.v[i]).map(i => ({ i, old: dRow.v[i], val: vals[i] }));
      if (!changes.length && !photo) { openDetail(dRow); return; }
      busy("Saving…");
      // The API finds the row by ID and refuses fields someone else changed since this page loaded.
      if (changes.length) await api("update", { headers, id, changes });
      if (photo) { step = "photo"; busy(photo === "remove" ? "Removing photo…" : "Uploading photo…"); await sendPhoto(id, roles.photo == null ? "" : dRow.v[roles.photo], photo); }
      pending = null;
      await loadValues();
      const fresh = rows.find(r => val(r, "id") === id);
      if (fresh) openDetail(fresh); else $("detail").close();
      showMsg(`Saved changes to \u201c${id}\u201d.`, "ok");
    }
  } catch (e) {
    const msg = e instanceof AuthError ? "Your sign-in expired. Sign in again with the banner above, then press Save again." : (e.message || String(e));
    if (step === "photo") {
      // The details were saved; show the fresh item in edit mode with the photo still waiting.
      const id = isAdd ? vals[roles.id] : val(dRow, "id");
      try { await loadValues(); } catch { /* keep the old data */ }
      const fresh = rows.find(r => val(r, "id") === id);
      if (fresh) openDetail(fresh, "edit", true);
      dErr((isAdd ? "The item was added" : "Your other changes were saved") + ", but the photo wasn't: " + msg + " Press Save to try the photo again.");
    } else dErr(msg);
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = isAdd ? "Add to sheet" : "Save changes"; } }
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
  localStorage.setItem(LS_CFG, JSON.stringify(out));
  location.reload();
});
$("sReset").addEventListener("click", () => { localStorage.removeItem(LS_CFG); location.reload(); });
document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));

// ---------- Wire up ----------
// Settings is a setup tool, so it's hidden unless the address has ?settings,
// or config.js is missing a value and it's the only way to fix that.
const showSettings = new URLSearchParams(location.search).has("settings") || !cfg.CLIENT_ID || !cfg.API_URL;
$("settingsBtn1").hidden = $("settingsBtn2").hidden = !showSettings;
$("signoutBtn").addEventListener("click", signOut);
$("reloadBtn").addEventListener("click", reload);
$("settingsBtn1").addEventListener("click", openSettings);
$("settingsBtn2").addEventListener("click", openSettings);
$("addBtn").addEventListener("click", () => openDetail(null, "add"));
$("handBtn").addEventListener("click", openSend);
$("histBtn").addEventListener("click", openHistory);
$("userBtn").addEventListener("click", openAddUser);
$("dClose").addEventListener("click", () => $("detail").close());
buildHotspots();
document.querySelectorAll("[data-zoom]").forEach(b => {
  b.tabIndex = 0; b.setAttribute("role", "button");
  b.setAttribute("aria-label", "Enlarge the diagram");
  b.addEventListener("click", e => { if (!e.target.closest(".hot button")) openZoom(b.dataset.zoom); });
  b.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target === b) { e.preventDefault(); openZoom(b.dataset.zoom); } });
});
$("partDlg").addEventListener("click", e => { if (e.target === $("partDlg")) $("partDlg").close(); }); // tap outside to close
$("q").addEventListener("input", () => { if (tab !== "inv") showTab("inv"); render(); });
// Phone menu: the three lines at the top right.
// The profile icon opens a second small panel the same way, on every screen size.
const POPS = { menu: "menuBtn", profile: "profileBtn", filterPop: "filterBtn" };
function togglePop(id, open) {
  for (const [pop, btn] of Object.entries(POPS)) {
    const on = open && pop === id;
    $(pop).hidden = !on;
    $(btn).setAttribute("aria-expanded", String(on));
  }
}
function toggleMenu(open) {
  togglePop("menu", open);
  if (!open) return;
  $("menu").querySelectorAll("button[data-tab]").forEach(b => b.setAttribute("aria-current", String(b.dataset.tab === tab)));
  const attn = $("menu").querySelector('[data-run="attnBtn"]');
  attn.hidden = $("attnBtn").hidden;
  attn.textContent = `Needs attention (${$("sBad").textContent})`;
}
$("menuBtn").addEventListener("click", () => toggleMenu($("menu").hidden));
$("menu").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  toggleMenu(false);
  if (b.dataset.tab) { showTab(b.dataset.tab); window.scrollTo({ top: 0 }); }
  else if (b.dataset.run) $(b.dataset.run).click();
});
$("profileBtn").addEventListener("click", () => togglePop("profile", $("profile").hidden));
document.addEventListener("click", e => { if (!e.target.closest("#menu, #menuBtn, #profile, #profileBtn, #filterPop, #filterBtn")) togglePop("menu", false); });
document.addEventListener("keydown", e => {
  const open = Object.keys(POPS).find(id => !$(id).hidden);
  if (e.key === "Escape" && open) { togglePop(open, false); $(POPS[open]).focus(); }
});
$("tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) showTab(b.dataset.tab); });
// Search is a small icon; tapping it shows the box. It stays open while there is text in it.
function showSearch(open) {
  $("account").hidden = !open;
  $("searchBtn").setAttribute("aria-expanded", String(open));
  if (open) $("q").focus();
}
$("searchBtn").addEventListener("click", () => showSearch($("account").hidden));
$("q").addEventListener("keydown", e => { if (e.key === "Escape") { $("q").value = ""; render(); showSearch(false); $("searchBtn").focus(); } });
$("q").addEventListener("blur", () => { if (!$("q").value) showSearch(false); });
// The title goes home: the inventory with no filters, scrolled to the top.
$("homeLink").addEventListener("click", e => {
  e.preventDefault();
  if (!started) return;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  togglePop(null, false);
  cur.clear(); curSet = ""; attnOnly = false; $("q").value = ""; showSearch(false);
  showTab("inv");
  buildFilters(); render();
  window.scrollTo({ top: 0 });
});
$("filterBtn").addEventListener("click", () => togglePop("filterPop", $("filterPop").hidden));
$("view").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
$("view").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === view)));
$("pick").addEventListener("click", e => { const b = e.target.closest("button"); if (b) showDiagram(b.dataset.d); });
let lastDiagram = "map";
try { lastDiagram = localStorage.getItem("inv.diagram") || "map"; } catch { /* ignore */ }
showDiagram(lastDiagram);
// Needs attention: a filter over the inventory, available from either panel.
$("attnBtn").addEventListener("click", () => {
  attnOnly = tab === "inv" ? !attnOnly : true;
  if (attnOnly) { cur.clear(); curSet = ""; $("q").value = ""; }
  if (tab !== "inv") showTab("inv");
  buildFilters(); render();
});
// Reuse this tab's sign-in after a page reload, while it's still valid.
try { const t = sessionStorage.getItem(SS_TOKEN); if (t && setToken(t)) { started = true; start(); } } catch { /* ignore */ }
if (window.google?.accounts?.id) initGis();
setTimeout(() => { if (!gisReady && cfg.CLIENT_ID) $("signinNote").textContent = "Couldn't load Google sign-in. Check your connection or ad-blocker, then reload."; }, 8000);
})();
