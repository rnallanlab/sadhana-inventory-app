// Shared constants and the page's changing state.
// ---------- Config ----------
// The page only uses "Sign in with Google" (name + email). All sheet access goes
// through the Apps Script API (API_URL), which checks the sign-in against the
// sheet's Access tab and reads/writes the sheet as its owner.
export const KEYS = ["CLIENT_ID", "API_URL"];
export const LS_CFG = "inv.config", SS_TOKEN = "inv.idtoken";

export function loadConfig() {
  const base = window.APP_CONFIG || {};
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(LS_CFG) || "{}"); } catch { /* ignore */ }
  const qs = new URLSearchParams(location.search);
  const c = {};
  for (const k of KEYS) c[k] = String(qs.get(k) ?? saved[k] ?? base[k] ?? "").trim();
  return c;
}
export const cfg = loadConfig();


// Everything that changes while the page is open lives here, so any module can read and
// update it (an imported `let` can only be changed by the module that declares it).
export const state = {
  idToken: null,
  tokenExp: 0,
  gisReady: false,
  started: false,
  headers: [],
  rows: [],
  roles: {},
  canEdit: false,
  cur: new Set(),
  view: "deck", // the app always opens on Swipe; Grid and List last only for the visit
  curSet: "",
  attnOnly: false,
  tab: "inv",
  section: "inventory",
  me: "",
  people: [],
  handovers: [],
};
try { state.tab = localStorage.getItem("inv.tab") || "inv"; } catch { /* ignore */ }
