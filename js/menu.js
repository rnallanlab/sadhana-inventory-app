// Menu, profile and filter popovers, and the search box.
import { $ } from "./util.js?v=103";
import { state } from "./state.js?v=103";

// Phone menu: the three lines at the top right.
// The profile icon opens a second small panel the same way, on every screen size.
export const POPS = { menu: "menuBtn", profile: "profileBtn", filterPop: "filterBtn" };
export function togglePop(id, open) {
  for (const [pop, btn] of Object.entries(POPS)) {
    const on = open && pop === id;
    $(pop).hidden = !on;
    $(btn).setAttribute("aria-expanded", String(on));
  }
}
export function toggleMenu(open) {
  togglePop("menu", open);
  if (!open) return;
  $("menu").querySelectorAll("button[data-tab]").forEach(b => b.setAttribute("aria-current", String(b.dataset.tab === state.tab)));
  const attn = $("menu").querySelector('[data-run="attnBtn"]');
  attn.hidden = $("attnBtn").hidden;
  attn.textContent = `Needs attention (${$("sBad").textContent})`;
}
// Search is a small icon; tapping it shows the box. It stays open while there is text in it.
export function showSearch(open) {
  $("account").hidden = !open;
  $("qClear").hidden = !$("q").value;
  $("searchBtn").setAttribute("aria-expanded", String(open));
  if (open) $("q").focus();
}
