// The setup dialog (Google client ID and API URL).
import { $ } from "./util.js?v=104";
import { KEYS, LS_CFG, cfg } from "./state.js?v=104";

// ---------- Settings ----------
export function openSettings() {
  const f = $("sForm");
  for (const k of KEYS) f.elements[k].value = cfg[k];
  $("settings").showModal();
}
$("sForm").addEventListener("submit", () => {
  const f = $("sForm"), out = {};
  for (const k of KEYS) out[k] = f.elements[k].value.trim();
  localStorage.setItem(LS_CFG, JSON.stringify(out));
  location.reload();
});
$("sReset").addEventListener("click", () => { localStorage.removeItem(LS_CFG); location.reload(); });
document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
