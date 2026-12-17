// The hand-over cart: items picked one at a time (from an item's popup) to hand over together.
// It is kept on this device, separately for each signed-in person.
import { state } from "./state.js?v=104";

const ids = new Set();
let loadedFor = null;
const key = () => "inv.cart." + state.me;
function ensure() {
  if (loadedFor === state.me) return;
  loadedFor = state.me; ids.clear();
  try { for (const id of JSON.parse(localStorage.getItem(key()) || "[]")) ids.add(String(id)); } catch { /* ignore */ }
}
const save = () => { try { localStorage.setItem(key(), JSON.stringify([...ids])); } catch { /* ignore */ } };

export const inCart = id => { ensure(); return ids.has(id); };
export function toggleCart(id) { ensure(); if (!ids.delete(id)) ids.add(id); save(); return ids.has(id); }
export function clearCart() { ensure(); ids.clear(); save(); }
export function removeFromCart(list) { ensure(); for (const id of list) ids.delete(id); save(); }
// Only items that can still be handed over count (they may have been sent on by now).
export function cartIds(canSend, itemById) {
  ensure();
  const keep = [...ids].filter(id => { const r = itemById(id); return r && canSend(r); });
  if (keep.length !== ids.size) { ids.clear(); keep.forEach(id => ids.add(id)); save(); }
  return keep;
}

// A hand-over glyph with a small plus.
export const CART_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="translate(0 4) scale(.86)"><circle cx="5" cy="8" r="2.200"/><path d="M1.500 19c0-3.200 1.500-5.200 3.500-5.200s3.500 2 3.500 5.200"/><circle cx="19" cy="8" r="2.200"/><path d="M15.500 19c0-3.200 1.500-5.200 3.500-5.200s3.500 2 3.500 5.200"/><rect x="8.500" y="9.500" width="7" height="3" rx="1.500" fill="currentColor"/></g><path d="M18.500 1.500v6M15.500 4.500h6"/></svg>`;
export const CART_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="translate(0 4) scale(.86)"><circle cx="5" cy="8" r="2.200"/><path d="M1.500 19c0-3.200 1.500-5.200 3.500-5.200s3.500 2 3.500 5.200"/><circle cx="19" cy="8" r="2.200"/><path d="M15.500 19c0-3.200 1.500-5.200 3.500-5.200s3.500 2 3.500 5.200"/><rect x="8.500" y="9.500" width="7" height="3" rx="1.500" fill="currentColor"/></g><path d="M15.500 4.500l2.200 2.200 4-4.400"/></svg>`;
export const CART_MINUS = CART_ICON.replace('<path d="M18.500 1.500v6M15.500 4.500h6"/>', '<path d="M15.500 4.500h6"/>');
