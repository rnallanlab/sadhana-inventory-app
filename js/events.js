// Events: a month calendar with the chosen event's details above it. Read-only for now:
// events come from an "Events" tab in the Google Sheet (see README).
import { $, el } from "./util.js?v=103";
import { api } from "./api.js?v=103";
import { state } from "./state.js?v=103";

const pad = n => String(n).padStart(2, "0");
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOf = key => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };

// The sheet sends 2026-07-25; typed text such as 7/25/2026 or "Jul 25, 2026" is read too.
export function parseDay(s) {
  s = String(s || "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${pad(m[1])}-${pad(m[2])}`;
  const t = Date.parse(s);
  return s && !Number.isNaN(t) ? keyOf(new Date(t)) : "";
}
export function fmtTime(s) {
  s = String(s || "").trim();
  const m = s.match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m || /[ap]m/i.test(s)) return s;
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}
const timeOnly = s => String(s || "").replace(/^\d{4}-\d{2}-\d{2}\s+/, "");

// `cols` says which sheet column holds each field (the script decides; -1 = no such column).
export function parseEvents(rows, cols) {
  const list = []; let skipped = 0;
  for (const r of rows) {
    const g = k => (cols[k] >= 0 ? String(r.v[cols[k]] || "").trim() : "");
    const day = parseDay(g("date"));
    if (!day) { skipped++; continue; }
    list.push({ row: r.row, raw: { title: g("title"), date: g("date") }, day, title: g("title") || "Event", start: timeOnly(g("start")), end: timeOnly(g("end")),
      host: g("host"), contact: g("contact"), address: g("address"), parking: g("parking"), details: g("details"), youtube: g("youtube"), drive: g("drive") });
  }
  list.sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));
  return { list, skipped };
}

const ev = { list: [], headers: [], cols: {}, skipped: 0, hasTab: false, at: 0, loading: false, error: "", month: null, day: "", sel: null };
const today = () => keyOf(new Date());
const eventsOn = key => ev.list.filter(e => e.day === key);
const nextEvent = () => ev.list.find(e => e.day >= today()) || null;

function choose(e) {
  ev.sel = e; ev.day = e ? e.day : today();
  const d = dayOf(ev.day); ev.month = new Date(d.getFullYear(), d.getMonth(), 1);
}
export function resetEvents() { Object.assign(ev, { list: [], headers: [], cols: {}, skipped: 0, hasTab: false, at: 0, loading: false, error: "", month: null, day: "", sel: null }); $("evBody").replaceChildren(); if ($("calDlg").open) $("calDlg").close(); }

export async function openEvents(force = false, focus = null) {
  if (ev.loading) return;
  if (!force && ev.at && Date.now() - ev.at < 30000) { paint(); return; }
  ev.loading = true; ev.error = "";
  if (!ev.at) $("evBody").replaceChildren(el("p", { class: "fine" }, "Loading events…"));
  try {
    const r = await api("events");
    const p = parseEvents(r.rows || [], r.cols || {});
    const want = focus || ev.sel;
    const keep = want && p.list.find(e => e.day === want.day && e.title === want.title);
    Object.assign(ev, { list: p.list, headers: r.headers || [], cols: r.cols || {}, skipped: p.skipped, hasTab: r.hasTab, at: Date.now() });
    if (!ev.month || !keep) choose(keep || nextEvent() || p.list[p.list.length - 1] || null); else choose(keep);
  } catch (e) { ev.error = e.message || "Couldn't load the events."; }
  ev.loading = false;
  paint();
}

const dateText = e => dayOf(e.day).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const timeText = e => [fmtTime(e.start), fmtTime(e.end)].filter(Boolean).join(" \u2013 ");
function badge(e) {
  const days = Math.round((dayOf(e.day) - dayOf(today())) / 86400000);
  const [txt, cls] = days === 0 ? ["Today", "now"] : days > 0 ? [days === 1 ? "Tomorrow" : `In ${days} days`, "soon"] : ["Past", "past"];
  return el("span", { class: "evbadge " + cls }, txt);
}
// Sheet text only becomes a link when it is a plain web address.
const safeUrl = u => { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : ""; } catch { return ""; } };
const ext = (href, text) => el("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
const row = (label, ...kids) => el("div", { class: "evrow" }, el("span", { class: "evl" }, label), el("div", { class: "evv" }, ...kids));
function contactNode(c) {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) return el("a", { href: "mailto:" + c }, c);
  const digits = c.replace(/[^\d+]/g, "");
  if (digits.replace(/\D/g, "").length >= 7 && /^[\d\s()+.\-]+$/.test(c)) return el("a", { href: "tel:" + digits }, c);
  return c;
}

function details() {
  const box = el("section", { class: "evdetail", "aria-live": "polite" });
  if (ev.error) return box.append(el("p", { class: "ferr" }, ev.error), el("button", { type: "button", class: "btn", onclick: () => openEvents(true) }, "Try again")), box;
  if (!ev.list.length) {
    box.append(el("div", { class: "soon" }, el("p", {}, el("b", {}, "No events yet.")),
      state.canEdit ? el("p", { class: "fine" }, `To add events, add a tab named "Events" to the Google Sheet with the columns Title, Date, Start, End, Host, Contact, Address, Parking and Details, then reload.${ev.hasTab ? "" : " The tab isn't there yet."}`)
        : el("p", { class: "fine" }, "Upcoming events will show up here.")));
    return box;
  }
  const here = eventsOn(ev.day);
  if (here.length > 1) box.append(el("div", { class: "evpick", role: "group", "aria-label": "Events on this day" }, here.map(e =>
    el("button", { type: "button", class: "btn small", "aria-pressed": String(e === ev.sel), onclick: () => { ev.sel = e; paint(); } }, [fmtTime(e.start), e.title].filter(Boolean).join(" · ")))));
  const e = ev.sel;
  if (!e) {
    const nx = nextEvent();
    box.append(el("h3", {}, dayOf(ev.day).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })), el("p", { class: "fine" }, "No events on this day."),
      nx ? el("button", { type: "button", class: "btn", onclick: () => { choose(nx); paint(); } }, "Go to the next event") : null);
    return box;
  }
  box.append(el("div", { class: "evtop" }, badge(e), el("h3", {}, e.title)), );
  box.append(row("Date", dateText(e)));
  if (timeText(e)) box.append(row("Time", timeText(e)));
  if (e.host || e.contact) box.append(row("Host", e.host, e.host && e.contact ? el("br") : null, e.contact ? contactNode(e.contact) : null));
  if (e.address) box.append(row("Address", el("a", { href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(e.address), target: "_blank", rel: "noopener" }, e.address)));
  if (e.parking) box.append(row("Parking", e.parking));
  const yt = safeUrl(e.youtube), dr = safeUrl(e.drive);
  if (yt) box.append(row("YouTube", ext(yt, "Watch the videos")));
  if (dr) box.append(row("Drive", ext(dr, "Open the photos")));
  if (e.details) box.append(el("p", { class: "evtext" }, e.details));
  if (state.canEdit) box.append(el("div", { class: "evedit" }, el("button", { type: "button", class: "btn", onclick: () => openForm(e) }, "Edit event")));
  return box;
}

function calendar() {
  const m = ev.month || new Date(); const first = new Date(m.getFullYear(), m.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - first.getDay());
  const have = new Set(ev.list.map(e => e.day)); const t = today();
  const go = n => { ev.month = new Date(first.getFullYear(), first.getMonth() + n, 1); paint(); };
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const k = keyOf(d); const n = eventsOn(k).length;
    if (i >= 35 && d.getMonth() !== first.getMonth()) break;
    cells.push(el("button", {
      type: "button", class: "evday" + (d.getMonth() !== first.getMonth() ? " out" : "") + (k === t ? " today" : "") + (have.has(k) ? " has" : "") + (k === ev.day ? " sel" : ""),
      "aria-label": d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) + (n ? `, ${n} event${n > 1 ? "s" : ""}` : ""), "aria-pressed": String(k === ev.day),
      onclick: () => { ev.day = k; ev.sel = eventsOn(k)[0] || null; ev.month = new Date(d.getFullYear(), d.getMonth(), 1); $("calDlg").close(); paint(); },
    }, el("span", {}, String(d.getDate())), have.has(k) ? el("i", { class: n > 1 ? "two" : "" }) : null));
  }
  const cal = el("section", { class: "evcal", "aria-label": "Calendar" },
    el("div", { class: "evnav" },
      el("button", { type: "button", class: "btn iconbtn", "aria-label": "Previous month", onclick: () => go(-1) }, "‹"),
      el("h3", {}, first.toLocaleDateString(undefined, { month: "long", year: "numeric" })),
      el("button", { type: "button", class: "btn iconbtn", "aria-label": "Next month", onclick: () => go(1) }, "›"),
      el("button", { type: "button", class: "btn small", onclick: () => { ev.day = t; ev.sel = eventsOn(t)[0] || null; ev.month = new Date(new Date().getFullYear(), new Date().getMonth(), 1); $("calDlg").close(); paint(); } }, "Today")),
    el("div", { class: "evwk", "aria-hidden": "true" }, ["S", "M", "T", "W", "T", "F", "S"].map(x => el("span", {}, x))),
    el("div", { class: "evgrid" }, cells));
  let x0 = null;
  cal.addEventListener("touchstart", e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  cal.addEventListener("touchend", e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); });
  return cal;
}

// The calendar lives in a small pop-up so the event's details get the whole page.
function paintCal() { $("calBody").replaceChildren(calendar()); }
// ----- Editors: add and change events -----
const to24 = s => {
  const m = String(s || "").trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?$/i);
  if (!m) return "";
  let h = Number(m[1]); const pm = (m[3] || "").toLowerCase();
  if (pm === "pm" && h < 12) h += 12; if (pm === "am" && h === 12) h = 0;
  return h > 23 ? "" : `${pad(h)}:${m[2]}`;
};
let editing = null; // the event being changed, or null when adding
function openForm(e) {
  editing = e || null;
  const f = $("evForm");
  $("evdTitle").textContent = e ? "Edit event" : "Add event";
  const v = e ? { ...e, title: e.raw.title, date: e.day, start: to24(e.start), end: to24(e.end) } : { title: "", date: ev.day || today() };
  for (const inp of f.elements) if (inp.name) { inp.value = v[inp.name] || ""; inp.closest("label").hidden = ["youtube", "drive", "host", "contact", "address", "parking", "details", "start", "end"].includes(inp.name) && ev.cols[inp.name] < 0; }
  $("evErr").hidden = true; $("evSave").disabled = false; $("evSave").textContent = "Save";
  $("evDlg").showModal();
  f.elements.title.focus();
}
$("evAdd").addEventListener("click", () => openForm(null));
$("evForm").addEventListener("submit", async submit => {
  submit.preventDefault();
  const f = $("evForm"); const fields = {};
  for (const inp of f.elements) if (inp.name) fields[inp.name] = inp.value.trim();
  const fail = msg => { $("evErr").textContent = msg; $("evErr").hidden = false; };
  if (!fields.title) return fail("Give the event a title.");
  if (!fields.date) return fail("Pick a date.");
  $("evSave").disabled = true; $("evSave").textContent = "Saving…"; $("evErr").hidden = true;
  try {
    await api(editing ? "eventUpdate" : "eventAdd", { headers: ev.headers, fields, ...(editing ? { row: editing.row, was: editing.raw } : {}) });
    $("evDlg").close();
    await openEvents(true, { day: fields.date, title: fields.title });
  } catch (e) { fail(e.message || "Couldn't save the event."); $("evSave").disabled = false; $("evSave").textContent = "Save"; }
});
$("evOpenCal").addEventListener("click", () => { paintCal(); $("calDlg").showModal(); });
$("calDlg").addEventListener("click", e => { if (e.target === $("calDlg")) $("calDlg").close(); });
// Previous / next event, in date order. From a day with no event, they jump to the nearest one either side.
function stepper() {
  const i = ev.sel ? ev.list.indexOf(ev.sel) : -1;
  const prev = i >= 0 ? ev.list[i - 1] : [...ev.list].reverse().find(e => e.day < ev.day);
  const next = i >= 0 ? ev.list[i + 1] : ev.list.find(e => e.day > ev.day);
  const go = e => () => { choose(e); paint(); window.scrollTo({ top: 0 }); };
  return el("div", { class: "evstep" },
    el("button", { type: "button", class: "btn", disabled: !prev, onclick: prev && go(prev) }, "\u2039 Previous"),
    el("span", { class: "evcount", "aria-live": "polite" }, i >= 0 ? `${i + 1} / ${ev.list.length}` : `${ev.list.length} events`),
    el("button", { type: "button", class: "btn", disabled: !next, onclick: next && go(next) }, "Next \u203a"));
}
function paint() {
  const body = $("evBody");
  const kids = [details()];
  if (ev.list.length && !ev.error) kids.unshift(stepper());
  $("evOpenCal").hidden = !!ev.error;
  $("evAdd").hidden = !(state.canEdit && ev.hasTab && !ev.error);
  if ($("calDlg").open) paintCal();
  if (state.canEdit && ev.skipped) kids.push(el("p", { class: "fine" }, `${ev.skipped} row${ev.skipped > 1 ? "s" : ""} in the Events tab ${ev.skipped > 1 ? "have" : "has"} no readable date and ${ev.skipped > 1 ? "are" : "is"} not shown.`));
  body.replaceChildren(...kids);
}
