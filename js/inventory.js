// The inventory itself: filters, grid and list.
import { $, el, svg } from "./util.js?v=100";
import { AuthError } from "./api.js?v=100";
import { state } from "./state.js?v=100";
import { acceptOne, canCart, holding, incoming } from "./handover.js?v=100";
import { CART_ON, inCart } from "./cart.js?v=100";
import { catKey, catOf, ico, keyFor, short, tint } from "./icons.js?v=100";
import { label, needsWork, photoOf, statusClass, titleOf, val } from "./data.js?v=100";
import { loadThumbs, photoLink, prepPhoto, thumbs } from "./photos.js?v=100";
import { loadValues } from "./load.js?v=100";
import { members, sameSet, setBar, setOf, setTag } from "./sets.js?v=100";
import { openDetail, sendPhoto } from "./detail.js?v=100";
import { showMsg } from "./msg.js?v=100";
import { deck, restartDeck } from "./deck.js?v=100";

export function buildFilters() {
  const cats = [...new Set(state.rows.map(catOf))];
  for (const c of [...state.cur]) if (!cats.includes(c)) state.cur.delete(c);
  // One Filter button with tick boxes: "All" or any mix of categories. The boxes are updated
  // in place, not rebuilt, so the panel stays open while ticking.
  const boxes = new Map();
  const sync = () => {
    allBox.checked = !state.cur.size;
    for (const [c, b] of boxes) b.checked = state.cur.has(c);
    $("filterLabel").textContent = state.cur.size ? `Filter \u00b7 ${state.cur.size}` : "Filter";
  };
  const row = (label, count, box, icon) => el("label", { class: "frow" }, box, icon || "", el("span", {}, label), el("small", {}, count));
  const allBox = el("input", { type: "checkbox" });
  allBox.addEventListener("change", () => { state.cur.clear(); sync(); render(); });
  $("filterPop").replaceChildren(row("All", state.rows.length, allBox, ico("ALL")), ...cats.map(c => {
    const b = el("input", { type: "checkbox", value: c });
    b.addEventListener("change", () => { b.checked ? state.cur.add(c) : state.cur.delete(c); sync(); render(); });
    boxes.set(c, b);
    return row(short(c), state.rows.filter(r => catOf(r) === c).length, b, ico(catKey(c)));
  }));
  $("filterBtn").hidden = state.roles.cat == null;
  sync();
  const bad = state.roles.status == null ? 0 : state.rows.filter(needsWork).length;
  if (!bad) state.attnOnly = false;
  $("sBad").textContent = bad;
  $("attnBtn").hidden = !bad;
  $("attnBtn").setAttribute("aria-pressed", String(state.attnOnly));
}

// The page has two panels; the last one opened is remembered.
export function showTab(name) {
  state.tab = name === "wiring" || name === "sum" || name === "history" ? name : "inv";
  try { localStorage.setItem("inv.tab", state.tab === "history" ? "inv" : state.tab); } catch { /* ignore */ }
  document.body.dataset.tab = state.tab;
  const panel = { wiring: "wiring", history: "historyPg", sum: "summaryPg" }[state.tab] || "inv";
  for (const id of ["inv", "wiring", "historyPg", "summaryPg"]) $(id).hidden = id !== panel;
  $("tabs").querySelectorAll("button[data-tab]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === state.tab)));
}

export function filtered() {
  const q = $("q").value.trim().toLowerCase();
  return state.rows.filter(r => (!state.cur.size || state.cur.has(catOf(r))) && (!state.curSet || sameSet(setOf(r), state.curSet)) && (!state.attnOnly || needsWork(r))
    && (!q || [...r.v, holding(r)].join(" \u0001 ").toLowerCase().includes(q)));
}
export function groups(list) {
  const out = new Map();
  for (const r of list) { const c = catOf(r); if (!out.has(c)) out.set(c, []); out.get(c).push(r); }
  return out;
}

export function skeleton() {
  $("list").replaceChildren(el("div", { class: "grid" }, Array.from({ length: 8 }, () => el("div", { class: "sk" }))));
}

export function render() {
  if (state.curSet && !members(state.curSet).length) state.curSet = "";
  const list = filtered();
  $("qClear").hidden = !$("q").value;
  $("none").hidden = list.length > 0 || state.rows.length === 0;
  // On phones the filter's own button is inside the menu, so say what is being shown.
  const attnBar = state.attnOnly ? el("div", { class: "setbar phone" }, el("span", {}, "Showing items that need attention"),
    el("button", { type: "button", class: "btn small", onclick: () => $("attnBtn").click() }, "Show all items")) : "";
  $("list").replaceChildren(attnBar, state.curSet ? setBar() : "", state.view === "table" ? table(list) : state.view === "deck" ? deck(ordered(list), card) : cards(list));
  if (!state.rows.length) $("list").replaceChildren(el("p", { class: "none" }, state.canEdit ? "The sheet has no items yet. Use “Add item” to add the first one." : "The sheet has no items yet."));
  if (state.view !== "table") loadThumbs();
}

// All items in one grid. Items of the same set sit side by side (where the set first
// comes up); the rest stay next to others of their category. The buttons above filter.
export function ordered(list) {
  const out = [], seen = new Set();
  const byCat = [...groups(list).values()].flat();
  for (const r of byCat) {
    if (seen.has(r)) continue;
    const together = setOf(r) ? byCat.filter(x => setOf(x) && sameSet(setOf(x), setOf(r))) : [r];
    for (const x of together) { seen.add(x); out.push(x); }
  }
  return out;
}
export function cards(list) {
  return el("div", { class: "grid" }, ordered(list).map(card));
}
export function card(r) {
  const sc = statusClass(val(r, "status"));
  const known = new Set(Object.values(state.roles));
  const meta = [];
  if (state.roles.sn != null) meta.push(el("dt", {}, "Serial"), el("dd", {}, val(r, "sn") || "—"));
  if (state.roles.loc != null) meta.push(el("dt", {}, "Location"), el("dd", {}, val(r, "loc") || "—"));
  if (state.roles.status != null) meta.push(el("dt", {}, "Status"), el("dd", {}, el("span", { class: "pill " + sc }, val(r, "status") || "—")));
  if (holding(r)) meta.push(el("dt", {}, "Holder"), el("dd", {}, holding(r)));
  // Extra columns the card doesn't know about: show non-empty ones, capped so cards stay short.
  state.headers.forEach((h, i) => { if (!known.has(i) && r.v[i].trim() && meta.length < 12) meta.push(el("dt", {}, label(h, i)), el("dd", {}, r.v[i])); });
  const open = () => openDetail(r);
  const badge = el("span", { class: "cartmark", title: "In your hand-over cart" }); badge.innerHTML = CART_ON;
  return el("article", { class: "card" + (state.roles.status != null && sc !== "ok" ? " dim" : "") + (canCart(r) && inCart(val(r, "id")) ? " incart" : ""), "data-id": val(r, "id"), tabindex: "0", role: "button",
    "aria-label": (val(r, "name") || val(r, "id")) + ", open details",
    onclick: open, onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } },
    cardPic(r),
    el("div", { class: "body" },
      el("div", { class: "top" }, el("span", { class: "id" }, val(r, "id")),
        state.roles.cat != null && val(r, "cat") ? el("span", { class: "ctag", title: val(r, "cat") }, ico(catKey(val(r, "cat"))), short(val(r, "cat"))) : null),
      el("h3", {}, val(r, "name") || val(r, "id") || "(no name)"),
      el("div", { class: "mrow" }, meta.length ? el("dl", { class: "meta" }, meta) : el("span"),
        el("div", { class: "cside" }, el("span", { class: "cicon", style: tint(keyFor(r)), "aria-hidden": "true" }, ico(keyFor(r))), badge)),
      setOf(r) ? el("div", {}, setTag(setOf(r))) : null,
      incoming(r) ? el("button", { type: "button", class: "btn primary recv", onclick: e => { e.stopPropagation(); acceptOne(r, e.currentTarget, false); } }, "I received this") : null));
}

export function cardPic(r) {
  const id = photoOf(r), u = id && thumbs.get(id);
  if (u) return el("div", { class: "ic pic" }, el("img", { src: u, alt: "" }));
  const k = keyFor(r), n = el("div", { class: "ic", style: tint(k) }); // the icon itself sits beside the details, with or without a photo
  if (id && !thumbs.has(id)) n.dataset.ph = id;
  if (!id && state.canEdit) n.append(quickAdd(r));
  return n;
}

// Editors: "Add photo" right on a card that has none. Uploads as soon as a photo is picked.
export const CAM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
export function quickAdd(r) {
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
      await sendPhoto(id, state.roles.photo == null ? "" : r.v[state.roles.photo], p);
      await loadValues();
      showMsg(`Added a photo to \u201c${id}\u201d.`, "ok");
    } catch (e) {
      if (btn.isConnected) { btn.disabled = false; btn.lastChild.textContent = "Add photo"; }
      if (!(e instanceof AuthError)) showMsg(`The photo for \u201c${id}\u201d wasn't saved: ${e.message || e}`, "err");
    }
  });
  return el("span", {}, btn, input);
}

export function table(list) {
  const cols = state.headers.map((h, i) => i);
  const tbody = el("tbody", {}, ordered(list).map(r =>
    el("tr", { tabindex: "0", onclick: () => openDetail(r), onkeydown: e => { if (e.key === "Enter") openDetail(r); } },
      cols.map(i => {
        if (i === state.roles.status) return el("td", {}, el("span", { class: "pill " + statusClass(r.v[i]) }, r.v[i]));
        if (i === state.roles.with || i === state.roles.to) return el("td", {}, r.v[i].trim());
        if (i === state.roles.photo) { const id = photoOf(r); return el("td", {}, id ? photoLink(id, titleOf(r)) : ""); }
        if (i === state.roles.set) return el("td", { class: "catc" }, setOf(r) ? setTag(setOf(r)) : "");
        if (i === state.roles.cat && r.v[i].trim()) return el("td", { class: "catc", title: r.v[i] }, el("span", { class: "ctag" }, ico(catKey(r.v[i])), short(r.v[i])));
        return el("td", { class: i === state.roles.id ? "idc" : r.v[i].length > 60 ? "long" : null }, r.v[i]);
      }))));
  return el("div", { class: "tbl" }, el("table", {},
    el("thead", {}, el("tr", {}, cols.map(i => el("th", { scope: "col" }, label(state.headers[i], i))))), tbody));
}

export function setView(v) {
  state.view = v;
  if (v === "deck") restartDeck(); // choosing Swipe always starts at the first card
  $("view").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
  render();
}
