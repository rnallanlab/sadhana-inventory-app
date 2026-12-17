// "Swipe" view: one big card at a time. Swipe (or drag) left for the next item, right for the
// previous one; the card slides out and the new one slides in from the other side.
import { el } from "./util.js?v=104";
import { state } from "./state.js?v=104";
import { ico, keyFor } from "./icons.js?v=104";

let idx = 0, cleanup = null;
export const restartDeck = () => { idx = 0; };
const mod = (a, n) => ((a % n) + n) % n;

export function deck(items, mkCard) {
  cleanup?.(); cleanup = null;
  const n = items.length;
  if (!n) return el("div");
  idx = mod(Math.min(idx, n - 1), n);
  const stage = el("div", { class: "deckstage" });
  const count = el("span", { class: "deckcount", "aria-live": "polite" });
  const wrap = el("div", { class: "deck" }, stage,
    el("div", { class: "deckbar" },
      el("button", { type: "button", class: "btn", "aria-label": "Previous item", onclick: () => go(-1) }, "‹ Previous"),
      count,
      el("button", { type: "button", class: "btn", "aria-label": "Next item", onclick: () => go(1) }, "Next ›")));

  let busy = false;
  const layer = (i, cls) => { const r = items[mod(i, n)], c = mkCard(r); c.classList.add("dk", cls);
    const pic = c.querySelector(".ic:not(.pic)"); if (pic) pic.append(el("span", { class: "bigico", "aria-hidden": "true" }, ico(keyFor(r)))); if (cls !== "top") { c.tabIndex = -1; c.setAttribute("aria-hidden", "true"); c.removeAttribute("role"); } return c; };
  function build() {
    count.textContent = `${idx + 1} / ${n}`;
    const top = layer(idx, "top");
    const layers = [];
    if (n > 1) layers.push(layer(idx + 1, "nxt"));
    if (n > 2) layers.push(layer(idx - 1, "prv"));
    stage.replaceChildren(...layers, top);
    stage.dataset.n = String(n);
    attach(top);
  }
  // Like turning pages: the card slides out one side while the new one slides in from the other
  // (swipe left, or Next: the next card comes in from the right; swipe right, or Previous: the previous one from the left).
  // Afterwards that same incoming card simply becomes the top one, so nothing is rebuilt.
  const W = () => stage.clientWidth + 24;
  const incoming = dir => stage.querySelector(dir > 0 ? ".nxt" : ".prv") || stage.querySelector(".nxt");
  const EASE = "transform .5s cubic-bezier(.3,.6,.35,1)";
  function go(dir, dragged) { // dir 1 = next, -1 = previous
    if (busy || n < 2) return;
    const top = stage.querySelector(":scope > .top"), up = incoming(dir);
    if (!top || !up) return;
    busy = true;
    if (!dragged) { up.style.transition = "none"; up.style.visibility = "visible"; up.style.transform = `translateX(${dir * W()}px)`; up.getBoundingClientRect(); }
    idx = mod(idx + dir, n);
    count.textContent = `${idx + 1} / ${n}`;
    top.style.transition = EASE; top.style.transform = `translateX(${-dir * W()}px)`;
    up.style.transition = EASE; up.style.transform = "translateX(0)";
    setTimeout(() => {
      top.remove();
      stage.querySelectorAll(".nxt, .prv").forEach(c => { if (c !== up) c.remove(); });
      up.classList.remove("nxt", "prv"); up.classList.add("top");
      up.removeAttribute("style"); up.removeAttribute("aria-hidden"); up.setAttribute("role", "button"); up.tabIndex = 0;
      const layers = [];
      if (n > 1) layers.push(layer(idx + 1, "nxt"));
      if (n > 2) layers.push(layer(idx - 1, "prv"));
      stage.prepend(...layers);
      attach(up);
      busy = false;
    }, 520);
  }
  function attach(top) {
    let x0 = 0, y0 = 0, dx = 0, drag = false, moved = false, id = null, t0 = 0;
    const rest = () => stage.querySelectorAll(".nxt, .prv").forEach(c => { c.style.transition = ""; c.style.visibility = ""; c.style.transform = ""; });
    top.addEventListener("pointerdown", e => {
      if (busy || e.target.closest("button, a, input")) return;
      drag = true; moved = false; x0 = e.clientX; y0 = e.clientY; dx = 0; id = e.pointerId; t0 = Date.now();
    });
    top.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== id) return;
      dx = e.clientX - x0;
      const dy = e.clientY - y0;
      if (!moved) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag = false; return; } // a vertical scroll, not a swipe
        if (Math.abs(dx) < 8) return;
        moved = true; top.setPointerCapture?.(id); top.style.transition = "none";
      }
      top.style.transform = `translateX(${dx}px)`;
      const dir = dx < 0 ? 1 : -1, u = incoming(dir); // dragging left shows the next card
      stage.querySelectorAll(".nxt, .prv").forEach(c => { if (c !== u) { c.style.visibility = ""; c.style.transform = ""; } });
      if (u) { u.style.transition = "none"; u.style.visibility = "visible"; u.style.transform = `translateX(${dx + dir * W()}px)`; }
    });
    const end = e => {
      if (!drag || e.pointerId !== id) return;
      drag = false;
      if (!moved) return;
      const fast = Math.abs(dx) / Math.max(Date.now() - t0, 1) > 0.5;
      if (n > 1 && (Math.abs(dx) > 90 || (fast && Math.abs(dx) > 30))) go(dx < 0 ? 1 : -1, true);
      else {
        top.style.transition = "transform .25s cubic-bezier(.3,.9,.4,1.2)"; top.style.transform = "";
        const u = incoming(dx < 0 ? 1 : -1);
        if (u) { u.style.transition = "transform .25s ease"; u.style.transform = `translateX(${(dx > 0 ? -1 : 1) * W()}px)`; setTimeout(rest, 260); }
      }
    };
    top.addEventListener("pointerup", end);
    top.addEventListener("pointercancel", end);
    // A drag must not count as a tap on the card.
    top.addEventListener("click", e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  }
  const key = e => {
    if (state.view !== "deck" || document.querySelector("dialog[open]") || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1);
  };
  document.addEventListener("keydown", key);
  cleanup = () => document.removeEventListener("keydown", key);
  build();
  return wrap;
}
