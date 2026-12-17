// Events: a month calendar with the chosen event's details above it. Read-only for now:
// events come from an "Events" tab in the Google Sheet (see README).
import { $, el } from "./util.js?v=85";
import { api } from "./api.js?v=85";
import { state } from "./state.js?v=85";

// Header names the Events tab may use, compared without case, spaces or punctuation.
const COLS = {
  title: ["title", "event", "eventname", "name"], date: ["date", "eventdate", "day"], start: ["start", "starttime", "time", "from"],
  end: ["end", "endtime", "to", "until"], host: ["host", "hostedby", "hostdetails", "organizer", "organiser"], contact: ["contact", "hostcontact", "phone", "email"],
  address: ["address", "location", "venue", "where"], parking: ["parking", "parkinginstructions", "parkinginfo"], details: ["details", "description", "about", "notes"],
};
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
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

export function parseEvents(headers, rows) {
  const idx = {};
  const h = headers.map(norm);
  for (const [k, names] of Object.entries(COLS)) idx[k] = names.map(n => h.indexOf(n)).find(i => i >= 0) ?? -1;
  const list = []; let skipped = 0;
  for (const r of rows) {
    const g = k => (idx[k] >= 0 ? String(r.v[idx[k]] || "").trim() : "");
    const day = parseDay(g("date"));
    if (!day) { skipped++; continue; }
    list.push({ day, title: g("title") || "Event", start: timeOnly(g("start")), end: timeOnly(g("end")), host: g("host"), contact: g("contact"), address: g("address"), parking: g("parking"), details: g("details") });
  }
  list.sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));
  return { list, skipped, found: Object.values(idx).filter(i => i >= 0).length };
}

const ev = { list: [], skipped: 0, hasTab: false, at: 0, loading: false, error: "", month: null, day: "", sel: null };
const today = () => keyOf(new Date());
const eventsOn = key => ev.list.filter(e => e.day === key);
const nextEvent = () => ev.list.find(e => e.day >= today()) || null;

function choose(e) {
  ev.sel = e; ev.day = e ? e.day : today();
  const d = dayOf(ev.day); ev.month = new Date(d.getFullYear(), d.getMonth(), 1);
}
export function resetEvents() { Object.assign(ev, { list: [], skipped: 0, hasTab: false, at: 0, loading: false, error: "", month: null, day: "", sel: null }); $("evBody").replaceChildren(); if ($("calDlg").open) $("calDlg").close(); }

export async function openEvents(force = false) {
  if (ev.loading) return;
  if (!force && ev.at && Date.now() - ev.at < 30000) { paint(); return; }
  ev.loading = true; ev.error = "";
  if (!ev.at) $("evBody").replaceChildren(el("p", { class: "fine" }, "Loading events…"));
  try {
    const r = await api("events");
    const p = parseEvents(r.headers || [], r.rows || []);
    const keep = ev.sel && p.list.find(e => e.day === ev.sel.day && e.title === ev.sel.title);
    Object.assign(ev, { list: p.list, skipped: p.skipped, hasTab: r.hasTab, at: Date.now() });
    if (!ev.month || !keep) choose(keep || nextEvent() || p.list[p.list.length - 1] || null); else ev.sel = keep;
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
  if (e.details) box.append(el("p", { class: "evtext" }, e.details));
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
$("evOpenCal").addEventListener("click", () => { paintCal(); $("calDlg").showModal(); });
$("calDlg").addEventListener("click", e => { if (e.target === $("calDlg")) $("calDlg").close(); });
function paint() {
  const body = $("evBody");
  const kids = [details()];
  $("evOpenCal").hidden = !!ev.error;
  if ($("calDlg").open) paintCal();
  if (state.canEdit && ev.skipped) kids.push(el("p", { class: "fine" }, `${ev.skipped} row${ev.skipped > 1 ? "s" : ""} in the Events tab ${ev.skipped > 1 ? "have" : "has"} no readable date and ${ev.skipped > 1 ? "are" : "is"} not shown.`));
  body.replaceChildren(...kids);
}
