// Tiny helpers: DOM building and text formatting.
// ---------- Tiny DOM helpers (all sheet text goes in via textContent) ----------
export const $ = id => document.getElementById(id);
export function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
export function svg(markup) { const t = document.createElement("template"); t.innerHTML = markup; return t.content.firstChild; } // constant strings only


export const low = s => String(s || "").trim().toLowerCase();
export const itemCount = n => n === 1 ? "1 item" : n + " items";
