// Starts the app: connects buttons to the code above and restores the sign-in.
import { $ } from "./util.js?v=52";
import { POPS, showSearch, toggleMenu, togglePop } from "./menu.js?v=52";
import { SS_TOKEN, cfg, state } from "./state.js?v=52";
import { buildFilters, render, setView, showTab } from "./inventory.js?v=52";
import { buildHotspots, openZoom, showDiagram } from "./wiring.js?v=52";
import { initGis, setToken, signOut } from "./auth.js?v=52";
import { openAddUser, openSend } from "./handover.js?v=52";
import { openDetail } from "./detail.js?v=52";
import { openHistory } from "./summary.js?v=52";
import { openSettings } from "./settings.js?v=52";
import { reload, start } from "./load.js?v=52";
import { swipeToClose } from "./swipe.js?v=52";


// ---------- Wire up ----------
// Settings is a setup tool, so it's hidden unless the address has ?settings,
// or config.js is missing a value and it's the only way to fix that.
const showSettings = new URLSearchParams(location.search).has("settings") || !cfg.CLIENT_ID || !cfg.API_URL;
$("settingsBtn1").hidden = $("settingsBtn2").hidden = !showSettings;
$("signoutBtn").addEventListener("click", signOut);
$("reloadBtn").addEventListener("click", reload);
$("settingsBtn1").addEventListener("click", openSettings);
$("settingsBtn2").addEventListener("click", openSettings);
$("addBtn").addEventListener("click", () => openDetail(null, "add"));
$("handBtn").addEventListener("click", openSend);
$("histBtn").addEventListener("click", openHistory);
$("userBtn").addEventListener("click", openAddUser);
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
$("q").addEventListener("input", () => { if (state.tab !== "inv") showTab("inv"); render(); });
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
$("tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) showTab(b.dataset.tab); });
$("searchBtn").addEventListener("click", () => showSearch($("account").hidden));
$("q").addEventListener("keydown", e => { if (e.key === "Escape") { $("q").value = ""; render(); showSearch(false); $("searchBtn").focus(); } });
$("q").addEventListener("blur", () => { if (!$("q").value) showSearch(false); });
// The title goes home: the inventory with no filters, scrolled to the top.
$("homeLink").addEventListener("click", e => {
  e.preventDefault();
  if (!state.started) return;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  togglePop(null, false);
  state.cur.clear(); state.curSet = ""; state.attnOnly = false; $("q").value = ""; showSearch(false);
  showTab("inv");
  buildFilters(); render();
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
