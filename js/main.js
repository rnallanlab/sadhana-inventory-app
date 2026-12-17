// Starts the app: connects buttons to the code above and restores the sign-in.
import { $ } from "./util.js?v=104";
import { POPS, showSearch, toggleMenu, togglePop } from "./menu.js?v=104";
import { SS_TOKEN, cfg, state } from "./state.js?v=104";
import { buildFilters, render, setView, showTab } from "./inventory.js?v=104";
import { buildHotspots, openZoom, showDiagram } from "./wiring.js?v=104";
import { initGis, setToken, signOut } from "./auth.js?v=104";
import { openCart, openSend, openUsers } from "./handover.js?v=104";
import { openDetail } from "./detail.js?v=104";
import { openHistory } from "./summary.js?v=104";
import { openSettings } from "./settings.js?v=104";
import { reload, start } from "./load.js?v=104";
import { swipeToClose } from "./swipe.js?v=104";
import { showSection } from "./sections.js?v=104";
import { watchForUpdates } from "./update.js?v=104";


watchForUpdates();

// ---------- Wire up ----------
// Settings is a setup tool, so it's hidden unless the address has ?settings,
// or config.js is missing a value and it's the only way to fix that.
const showSettings = new URLSearchParams(location.search).has("settings") || !cfg.CLIENT_ID || !cfg.API_URL;
$("settingsBtn1").hidden = $("settingsBtn2").hidden = !showSettings;
$("signoutBtn").addEventListener("click", signOut);
$("reloadBtn").addEventListener("click", reload);
$("settingsBtn1").addEventListener("click", openSettings);
$("settingsBtn2").addEventListener("click", openSettings);
$("cartBtn").addEventListener("click", openCart);
$("addBtn").addEventListener("click", () => openDetail(null, "add"));
$("handBtn").addEventListener("click", openSend);
$("histBtn").addEventListener("click", openHistory);
$("userBtn").addEventListener("click", () => openUsers());
$("dClose").addEventListener("click", () => $("detail").close());
buildHotspots();
document.querySelectorAll("[data-zoom]").forEach(b => {
  b.tabIndex = 0; b.setAttribute("role", "button");
  b.setAttribute("aria-label", "Enlarge the diagram");
  b.addEventListener("click", e => { if (!e.target.closest(".hot button")) openZoom(b.dataset.zoom); });
  b.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target === b) { e.preventDefault(); openZoom(b.dataset.zoom); } });
});
["detail", "photoDlg", "partDlg"].forEach(id => swipeToClose($(id)));
$("partDlg").addEventListener("click", e => { if (e.target === $("partDlg")) $("partDlg").close(); }); // tap outside to close
const syncClear = () => { $("qClear").hidden = !$("q").value; };
$("q").addEventListener("input", () => { syncClear(); if (state.tab !== "inv") showTab("inv"); render(); });
$("qClear").addEventListener("mousedown", e => e.preventDefault()); // keep the cursor in the box
$("qClear").addEventListener("click", () => { $("q").value = ""; syncClear(); render(); $("q").focus(); });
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
// Only one training video plays at a time.
$("trainPg").addEventListener("play", e => { for (const v of $("trainPg").querySelectorAll("video")) if (v !== e.target) v.pause(); }, true);
$("sections").addEventListener("click", e => { const b = e.target.closest("button[data-section]"); if (b) showSection(b.dataset.section); });
$("tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) showTab(b.dataset.tab); });
// Tapping the icon again hides the box (and clears it, so no hidden filter is left on). The box was open
// before the tap even if the tap just made it lose focus, so remember that at the start of the tap.
let searchWasOpen = false;
$("searchBtn").addEventListener("pointerdown", () => { searchWasOpen = !$("account").hidden; });
$("searchBtn").addEventListener("click", () => {
  if (searchWasOpen) { $("q").value = ""; syncClear(); render(); showSearch(false); } else showSearch(true);
  searchWasOpen = false;
});
$("q").addEventListener("keydown", e => { if (e.key === "Escape") { $("q").value = ""; syncClear(); render(); showSearch(false); $("searchBtn").focus(); } });
$("q").addEventListener("blur", () => { if (!$("q").value) showSearch(false); });
// The title goes home: Swipe with no filters, scrolled to the top.
$("homeLink").addEventListener("click", e => {
  e.preventDefault();
  if (!state.started) return;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  togglePop(null, false);
  state.cur.clear(); state.curSet = ""; state.attnOnly = false; $("q").value = ""; showSearch(false);
  showSection("inventory"); showTab("inv");
  buildFilters(); setView("deck"); // home is the Swipe view, from its first card
  window.scrollTo({ top: 0 });
});
$("filterBtn").addEventListener("click", () => togglePop("filterPop", $("filterPop").hidden));
$("view").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
$("view").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === state.view)));
$("pick").addEventListener("click", e => { const b = e.target.closest("button"); if (b) showDiagram(b.dataset.d); });
let lastDiagram = "map";
try { lastDiagram = localStorage.getItem("inv.diagram") || "map"; } catch { /* ignore */ }
showDiagram(lastDiagram);
// Needs attention: a filter over the inventory, available from either panel.
$("attnBtn").addEventListener("click", () => {
  state.attnOnly = state.tab === "inv" ? !state.attnOnly : true;
  if (state.attnOnly) { state.cur.clear(); state.curSet = ""; $("q").value = ""; }
  if (state.tab !== "inv") showTab("inv");
  buildFilters(); render();
});
// Reuse this tab's sign-in after a page reload, while it's still valid.
try { const t = sessionStorage.getItem(SS_TOKEN); if (t && setToken(t)) { state.started = true; start(); } } catch { /* ignore */ }
if (window.google?.accounts?.id) initGis();
setTimeout(() => { if (!state.gisReady && cfg.CLIENT_ID) $("signinNote").textContent = "Couldn't load Google sign-in. Check your connection or ad-blocker, then reload."; }, 8000);
