// Calls to the Apps Script web app.
import { cfg, state } from "./state.js?v=101";
import { expired } from "./auth.js?v=101";

// ---------- API (Apps Script web app) ----------
export class AuthError extends Error {}
export class ApiError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

export async function api(action, extra = {}) {
  if (!state.idToken || Date.now() > state.tokenExp) { expired(); throw new AuthError("Your sign-in expired. Sign in again, then retry."); }
  let r;
  try {
    // text/plain keeps this a "simple" request: Apps Script can't answer CORS preflights.
    r = await fetch(cfg.API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ idToken: state.idToken, action, ...extra }) });
  } catch {
    throw new ApiError("network", "Couldn't reach the inventory service. Check your connection. If this keeps happening, the Apps Script web app may not be deployed with access set to \u201cAnyone\u201d.");
  }
  let j;
  try { j = await r.json(); }
  catch { throw new ApiError("server", `The inventory service sent an unexpected reply (HTTP ${r.status}). Check the API URL in Settings.`); }
  if (!j.ok) {
    if (j.code === "auth") { expired(); throw new AuthError(j.error); }
    throw new ApiError(j.code || "server", j.error || "Something went wrong.");
  }
  return j;
}
