// Items that belong together (the Set column).
import { $, el, svg } from "./util.js?v=105";
import { api } from "./api.js?v=105";
import { buildFilters, render } from "./inventory.js?v=105";
import { ico, keyFor, tint } from "./icons.js?v=105";
import { openDetail } from "./detail.js?v=105";
import { paintThumbs, thumbs } from "./photos.js?v=105";
import { photoOf, statusClass, titleOf, val } from "./data.js?v=105";
import { state } from "./state.js?v=105";

// ---------- Sets ----------
// Items with the same value in the "Set" column belong together (e.g. a PA and its cover).
export const setOf = r => val(r, "set");
export const sameSet = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const members = name => state.rows.filter(r => setOf(r) && sameSet(setOf(r), name));
export const needsAttention = list => state.roles.status != null && list.some(r => val(r, "status") && statusClass(val(r, "status")) !== "ok");
export const LINK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.500 1.500"/><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500"/></svg>`;
export function setTag(name) {
  const bad = needsAttention(members(name));
  return el("button", { type: "button", class: "settag" + (bad ? " bad" : ""),
    title: bad ? `${name}: a part needs attention` : `Show everything in ${name}`,
    onclick: e => { e.stopPropagation(); showSet(name); }, onkeydown: e => e.stopPropagation() },
    svg(LINK), name, bad ? " \u00b7 Needs attention" : "");
}
export function showSet(name) {
  state.curSet = name; state.cur.clear(); state.attnOnly = false; $("q").value = "";
  if ($("detail").open) $("detail").close();
  buildFilters(); render();
  window.scrollTo({ top: 0 });
}
export function setBar() {
  const list = members(state.curSet);
  return el("div", { class: "setbar" },
    el("span", {}, "Showing set ", el("b", {}, state.curSet), ` (${list.length})`, needsAttention(list) ? el("span", { class: "pill bad" }, "Needs attention") : null),
    el("button", { type: "button", class: "btn small", onclick: () => { state.curSet = ""; render(); } }, "Show all items"));
}
// "In this set" list in the item details.
export function setList(r) {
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
