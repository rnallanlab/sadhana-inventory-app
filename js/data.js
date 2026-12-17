// Reading the sheet's columns: which column is what, and what an item's fields mean.
import { state } from "./state.js?v=103";

export const colL = i => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

// ---------- Data ----------

// Columns are dynamic: Row 1 is the header. Known names give the card its layout;
// every column is still searchable and shown in the table and detail view.
export const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
export const ROLE_NAMES = {
  id: ["itemid", "id", "assetid", "sku"], cat: ["category", "group", "type"],
  name: ["brandmodel", "name", "item", "model", "brand", "title"], sn: ["serialnumber", "serial", "sn", "serialno"],
  loc: ["location", "where"], status: ["status", "condition"],
  notes: ["keyspecificationsnotes", "notes", "specs", "keyspecifications", "description"],
  photo: ["photos", "photo", "picture", "pictures", "image", "images"],
  set: ["set", "setname", "kit", "bundle"],
  with: ["with", "heldby", "holder"], to: ["sendingto", "pendingto"],
};
export function detectRoles(h) {
  const n = h.map(norm), r = {};
  for (const [k, names] of Object.entries(ROLE_NAMES)) {
    for (const name of names) { const i = n.indexOf(name); if (i >= 0) { r[k] = i; break; } }
  }
  if (r.id == null) r.id = 0;
  return r;
}
export const val = (row, role) => state.roles[role] == null ? "" : String(row.v[state.roles[role]] ?? "").trim();
export const label = (h, i) => h || "Column " + colL(i);
export const titleOf = r => val(r, "name") || val(r, "id") || "Item";

export const photoIdOf = v => (String(v || "").match(/[-\w]{25,}/) || [""])[0];
export const photoOf = r => r && state.roles.photo != null ? photoIdOf(r.v[state.roles.photo]) : "";
// ---------- Rendering ----------
export const needsWork = r => statusClass(val(r, "status")) !== "ok";
export const statusClass = s => {
  s = s.toLowerCase();
  if (/^(operational|ok|working|good|in service|available)$/.test(s)) return "ok";
  if (/(lost|missing|broken|retired|dead|stolen|faulty|out of service)/.test(s)) return "bad";
  return "warn";
};
// Two-tone category icons on a 48px grid: outline in the category colour plus a soft
// tint of it. Colours are CSS variables (--c-mix, ...) with light and dark variants.
