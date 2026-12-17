// The app's top-level sections, shown in the bar at the bottom of the screen.
// Each section owns its own pages and menu entries; adding one means adding a row to SECTIONS,
// a button in index.html, and the panels it shows.
import { $ } from "./util.js?v=100";
import { state } from "./state.js?v=100";
import { showTab } from "./inventory.js?v=100";
import { showSearch, togglePop } from "./menu.js?v=100";
import { openEvents } from "./events.js?v=100";

export const SECTIONS = ["inventory", "events"];

export function showSection(name) {
  state.section = SECTIONS.includes(name) ? name : "inventory";
  document.body.dataset.section = state.section;
  for (const b of $("sections").querySelectorAll("button[data-section]")) b.setAttribute("aria-pressed", String(b.dataset.section === state.section));
  $("eventsPg").hidden = state.section !== "events";
  togglePop(null, false);
  if (state.section === "events") { showSearch(false); openEvents(); }
  else showTab(state.tab); // the inventory panel last used (CSS hides the inventory panels while in another section)
  window.scrollTo({ top: 0 });
}
