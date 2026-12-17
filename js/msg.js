// The banner at the top of the page.
import { $ } from "./util.js?v=101";

// ---------- Messages ----------
export function showMsg(text, kind = "", action) {
  $("msgText").textContent = text;
  $("msg").className = "banner " + kind;
  $("msg").hidden = false;
  $("msgGsi").replaceChildren();
  const b = $("msgBtn");
  if (action) { b.textContent = action.label; b.onclick = action.fn; b.hidden = false; } else b.hidden = true;
}
export const hideMsg = () => { $("msg").hidden = true; $("msgGsi").replaceChildren(); };
