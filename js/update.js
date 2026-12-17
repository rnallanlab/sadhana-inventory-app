// Notices when a newer version of the app has been published and offers a one-tap reload.
// It never reloads by itself, so nobody loses a half-finished hand over.
import { $ } from "./util.js?v=103";

const current = Number(new URL(import.meta.url).searchParams.get("v")) || 0;
const EVERY_MS = 15 * 60 * 1000;
let last = 0;

async function check() {
  if (!current || Date.now() - last < 60 * 1000) return; // at most once a minute
  last = Date.now();
  try {
    const res = await fetch(location.origin + location.pathname, { cache: "no-store" });
    if (!res.ok) return;
    const live = Number((/main\.js\?v=(\d+)/.exec(await res.text()) || [])[1]) || 0;
    if (live > current) $("update").hidden = false;
  } catch { /* offline or blocked: try again later */ }
}

export function watchForUpdates() {
  $("updateBtn").addEventListener("click", () => location.reload());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
  setInterval(() => { if (document.visibilityState === "visible") check(); }, EVERY_MS);
  setTimeout(check, 5000);
}
