// "Swipe" view: one big card at a time. Swipe (or drag) it right for the next item, left for the
// previous one; the card flies off that side and the next one rises from behind.
import { el } from "./util.js?v=54";
import { state } from "./state.js?v=54";
import { ico, keyFor } from "./icons.js?v=54";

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
  function build(rise) {
    count.textContent = `${idx + 1} / ${n}`;
    const top = layer(idx, "top");
    const layers = [];
    if (n > 1) layers.push(layer(idx + 1, "nxt"));
    if (n > 2) layers.push(layer(idx - 1, "prv"));
    stage.replaceChildren(...layers, top);
    stage.dataset.n = String(n); stage.classList.remove("toprev");
    if (rise) { top.style.transition = "none"; top.style.transform = "scale(.93) translateY(10px)"; top.getBoundingClientRect(); top.style.transition = ""; top.style.transform = ""; }
    attach(top);
  }
  // The card flies off while the one behind it rises into place at the same time (no pause);
  // afterwards that same card simply becomes the top one, so nothing is rebuilt or flickers.
  function go(dir) { // dir 1 = next (card flies off right), -1 = previous (flies off left)
    if (busy || n < 2) return;
    const top = stage.querySelector(":scope > .top"), up = stage.querySelector(dir > 0 ? ".nxt" : ".prv") || stage.querySelector(".nxt");
    if (!top || !up) return;
    busy = true;
    idx = mod(idx + dir, n);
    count.textContent = `${idx + 1} / ${n}`;
    top.style.transition = "transform .55s cubic-bezier(.3,.6,.35,1), opacity .35s ease .2s";
    top.style.transform = `translateX(${dir * 125}vw) translateY(40px) rotate(${dir * 26}deg)`;
    top.style.opacity = "0";
    up.style.transition = "transform .55s cubic-bezier(.3,.6,.35,1), opacity .1s";
    up.style.opacity = "1"; up.style.transform = "scale(1) translateY(0)";
    setTimeout(() => {
      top.remove();
      stage.querySelectorAll(".nxt, .prv").forEach(c => { if (c !== up) c.remove(); });
      up.classList.remove("nxt", "prv"); up.classList.add("top");
      up.removeAttribute("style"); up.removeAttribute("aria-hidden"); up.setAttribute("role", "button"); up.tabIndex = 0;
      const layers = [];
      if (n > 1) layers.push(layer(idx + 1, "nxt"));
      if (n > 2) layers.push(layer(idx - 1, "prv"));
      stage.prepend(...layers);
      stage.classList.remove("toprev");
      attach(up);
      busy = false;
    }, 560);
  }
  function attach(top) {
    let x0 = 0, y0 = 0, dx = 0, drag = false, moved = false, id = null, t0 = 0;
    const under = () => stage.querySelector(dx >= 0 ? ".nxt" : ".prv") || stage.querySelector(".nxt");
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
      top.style.transform = `translateX(${dx}px) translateY(${Math.min(Math.abs(dx) / 10, 24)}px) rotate(${dx / 18}deg)`;
      stage.classList.toggle("toprev", dx < 0 && !!stage.querySelector(".prv"));
      const u = under(); if (u) { u.style.transition = "none"; u.style.transform = `scale(${0.93 + Math.min(Math.abs(dx) / 260, 1) * 0.07})`; }
    });
    const end = e => {
      if (!drag || e.pointerId !== id) return;
      drag = false;
      if (!moved) return;
      const fast = Math.abs(dx) / Math.max(Date.now() - t0, 1) > 0.5;
      if (n > 1 && (Math.abs(dx) > 90 || (fast && Math.abs(dx) > 30))) go(dx > 0 ? 1 : -1);
      else { const u = under(); if (u) { u.style.transition = ""; u.style.transform = ""; } stage.classList.remove("toprev"); top.style.transition = "transform .25s cubic-bezier(.3,.9,.4,1.2)"; top.style.transform = ""; }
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
  build(false);
  return wrap;
}
