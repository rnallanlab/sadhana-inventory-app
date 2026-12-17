// The app's top-level sections, shown in the bar at the bottom of the screen.
// Each section owns its own pages and menu entries; adding one means adding a row to SECTIONS,
// a button in index.html, and the panels it shows.
import { $ } from "./util.js?v=101";
import { state } from "./state.js?v=101";
import { showTab } from "./inventory.js?v=101";
import { showSearch, togglePop } from "./menu.js?v=101";
import { openEvents } from "./events.js?v=101";

export const SECTIONS = ["inventory", "events", "training"];

export function showSection(name) {
  state.section = SECTIONS.includes(name) ? name : "inventory";
  document.body.dataset.section = state.section;
  for (const b of $("sections").querySelectorAll("button[data-section]")) b.setAttribute("aria-pressed", String(b.dataset.section === state.section));
  $("eventsPg").hidden = state.section !== "events";
  $("trainPg").hidden = state.section !== "training";
  const vid = $("trainVid");
  if (state.section === "training") { // the video is fetched only when someone opens Training
    if (!vid.getAttribute("src")) { vid.poster = vid.dataset.poster; vid.src = vid.dataset.src; }
  } else if (!vid.paused) vid.pause();
  togglePop(null, false);
  if (state.section === "events") { showSearch(false); openEvents(); }
  else if (state.section === "training") showSearch(false);
  else showTab(state.tab); // the inventory panel last used (CSS hides the inventory panels while in another section)
  window.scrollTo({ top: 0 });
}
