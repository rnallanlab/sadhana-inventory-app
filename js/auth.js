// Sign in with Google and keep the token.
import { $ } from "./util.js?v=104";
import { SS_TOKEN, cfg, state } from "./state.js?v=104";
import { hideMsg, showMsg } from "./msg.js?v=104";
import { start } from "./load.js?v=104";
import { resetEvents } from "./events.js?v=104";

// ---------- Auth (Google Identity Services token client) ----------

// Decode the ID token's payload for display and expiry only. The API verifies it with Google.
export function claims(jwt) {
  try { return JSON.parse(decodeURIComponent(escape(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))))); }
  catch { return {}; }
}

window.onGisLoad = initGis;
export function initGis() {
  if (state.gisReady || !window.google?.accounts?.id) return;
  if (!cfg.CLIENT_ID) { $("signinNote").textContent = "No Client ID set. Open Settings to add one."; return; }
  google.accounts.id.initialize({
    client_id: cfg.CLIENT_ID,
    callback: onCredential,
    auto_select: true,            // returning users are signed in without a click
    use_fedcm_for_prompt: true,
    itp_support: true,
    cancel_on_tap_outside: false,
  });
  state.gisReady = true;
  renderGsi($("gsiBtn"));
  $("signinNote").textContent = cfg.API_URL ? "" : "No API URL set yet. Open Settings to add the Apps Script web app URL.";
  if (!state.idToken) google.accounts.id.prompt();
}
export function renderGsi(target) {
  if (!state.gisReady) return;
  target.replaceChildren();
  google.accounts.id.renderButton(target, { theme: "filled_blue", size: "large", shape: "pill", text: "signin_with", logo_alignment: "left" });
}

export function setToken(jwt) {
  const c = claims(jwt);
  if (!c.exp || c.exp * 1000 < Date.now() + 60000) return false;
  state.idToken = jwt;
  state.tokenExp = c.exp * 1000 - 60000;
  try { sessionStorage.setItem(SS_TOKEN, jwt); } catch { /* ignore */ }
  return true;
}
export function onCredential(r) {
  if (!r?.credential || !setToken(r.credential)) { showMsg("Sign-in failed. Please try again.", "err"); return; }
  hideMsg();
  if (!state.started) { state.started = true; start(); }
  else showMsg("Signed in again. You can retry what you were doing.", "ok");
}
export function expired() {
  state.idToken = null;
  try { sessionStorage.removeItem(SS_TOKEN); } catch { /* ignore */ }
  showMsg("Your Google sign-in has expired (they last about an hour). Sign in again to continue:", "");
  renderGsi($("msgGsi"));
  if (state.gisReady) google.accounts.id.prompt(); // usually signs straight back in
}
export function signOut() {
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  state.idToken = null; state.tokenExp = 0; state.started = false;
  try { sessionStorage.removeItem(SS_TOKEN); } catch { /* ignore */ }
  state.headers = []; state.rows = []; state.roles = {}; state.curSet = ""; state.attnOnly = false; state.me = ""; state.people = []; state.handovers = [];
  $("list").replaceChildren(); resetEvents();
  for (const id of ["tabs", "account", "inv", "wiring", "historyPg", "summaryPg", "who", "addBtn", "addMenu", "cartBtn", "attnBtn", "hand", "handBtn", "histBtn", "userBtn", "menuBtn", "menu", "profileBtn", "profile", "searchBtn", "sections", "eventsPg", "trainPg"]) $(id).hidden = true;
  for (const v of $("trainPg").querySelectorAll("video")) v.pause();
  $("q").value = ""; $("qClear").hidden = true; state.cur.clear(); $("sumBody").replaceChildren(); $("histBody").replaceChildren(); $("sTotal").textContent = "0";
  $("signin").hidden = false;
  if ($("detail").open) $("detail").close();
  if ($("partDlg").open) $("partDlg").close();
  if ($("zoomDlg").open) $("zoomDlg").close();
  $("zoomBody").replaceChildren();
  if ($("handDlg").open) $("handDlg").close();
  $("partPics").replaceChildren(); $("handWrap").replaceChildren(); $("hBody").replaceChildren();
  showMsg("Signed out.", "");
}
