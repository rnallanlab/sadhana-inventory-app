// Category icons and colours.
import { svg } from "./util.js?v=106";
import { val } from "./data.js?v=106";

export const P = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
export const T = 'fill="currentColor" fill-opacity=".2"', F = 'fill="currentColor" stroke="none"';
export const ICON = {
  MIX: `<svg viewBox="0 0 48 48" ${P}><rect x="4" y="11" width="40" height="27" rx="5" ${T}/><path d="M13 17v15M21 17v15M29 17v15M37 17v15"/><rect x="10" y="20" width="6" height="4" rx="1.5" ${F}/><rect x="18" y="26" width="6" height="4" rx="1.5" ${F}/><rect x="26" y="18" width="6" height="4" rx="1.5" ${F}/><rect x="34" y="24" width="6" height="4" rx="1.5" ${F}/></svg>`,
  MIC: `<svg viewBox="0 0 48 48" ${P}><circle cx="30" cy="17" r="10" ${T}/><path d="M25.5 12.5l9 9M30.5 8.5l7.5 7.5" stroke-opacity=".6"/><path d="M23 24L10 38" stroke-width="5.5"/></svg>`,
  PA: `<svg viewBox="0 0 48 48" ${P}><rect x="17" y="4" width="14" height="27" rx="4" ${T}/><circle cx="24" cy="11" r="2.2" ${F}/><circle cx="24" cy="18" r="2.2" ${F}/><circle cx="24" cy="25" r="2.2" ${F}/><rect x="11" y="31" width="26" height="13" rx="4" ${T}/><circle cx="24" cy="37.5" r="3.5"/></svg>`,
  STN: `<svg viewBox="0 0 48 48" ${P}><path d="M24 13v21M24 34l-11 10M24 34l11 10M24 34v10M24 16l12-7"/><circle cx="38.5" cy="7.5" r="3.5" ${T}/><circle cx="24" cy="34" r="2.6" ${F}/></svg>`,
  POW: `<svg viewBox="0 0 48 48" ${P}><path d="M19 5v8M29 5v8"/><path d="M14 13h20v7a10 10 0 0 1-20 0z" ${T}/><path d="M25 16.5l-3 5h4l-3 5" stroke-width="2.2"/><path d="M24 30v5a6 6 0 0 0 6 6h12"/></svg>`,
  PROT: `<svg viewBox="0 0 48 48" ${P}><path d="M18 13V9a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4"/><rect x="5" y="13" width="38" height="28" rx="5" ${T}/><path d="M5 24h38"/><rect x="12.5" y="21" width="5" height="6" rx="1.5" ${F}/><rect x="30.5" y="21" width="5" height="6" rx="1.5" ${F}/></svg>`,
  CBL: `<svg viewBox="0 0 48 48" ${P}><path d="M12 34c0-7 5-10 12-10s12-3 12-10"/><rect x="6" y="34" width="12" height="9" rx="3" ${T}/><rect x="30" y="5" width="12" height="9" rx="3" ${T}/><path d="M10 43v3M14 43v3M34 2v3M38 2v3"/></svg>`,
  ACC: `<svg viewBox="0 0 48 48" ${P}><path d="M10 17h28l-2.5 25h-23z" ${T}/><path d="M18 17v-3a6 6 0 0 1 12 0v3"/></svg>`,
  BOX: `<svg viewBox="0 0 48 48" ${P}><path d="M24 5l18 9v20l-18 9-18-9V14z" ${T}/><path d="M6 14l18 9 18-9M24 23v20"/></svg>`,
  ALL: `<svg viewBox="0 0 48 48" ${P}><rect x="6" y="6" width="15" height="15" rx="4" ${T}/><rect x="27" y="6" width="15" height="15" rx="4"/><rect x="6" y="27" width="15" height="15" rx="4"/><rect x="27" y="27" width="15" height="15" rx="4" ${T}/></svg>`,
};
// One icon per category, picked by keywords in its name (subcategory first, so
// "Cabling & Hardware / Stands" gets the stand). Unknown categories get a box.
export const CAT_ICONS = [
  [/mix|console|mixer/, "MIX"], [/micro|\bmics?\b/, "MIC"], [/\bpa\b|speaker|monitor|amplif/, "PA"],
  [/stand|tripod|mount/, "STN"], [/power|plug|extension|battery|charger/, "POW"],
  [/protect|case|cover|bag/, "PROT"], [/cabl|audio|xlr|wire|lead|snake/, "CBL"], [/accessor/, "ACC"],
];
export function catKey(c) {
  for (const t of [short(c), c]) {
    const l = String(t).toLowerCase();
    for (const [re, k] of CAT_ICONS) if (re.test(l)) return k;
  }
  return "BOX";
}
export function keyFor(r) {
  if (val(r, "cat")) return catKey(val(r, "cat"));
  const p = val(r, "id").split("-")[0].toUpperCase();
  return ICON[p] && p !== "ALL" ? p : catKey(val(r, "name"));
}
export const tint = k => `--cc:var(--c-${k.toLowerCase()})`;
export function ico(k) { const e = svg(ICON[k]); e.setAttribute("class", "ci"); e.setAttribute("style", tint(k)); e.setAttribute("aria-hidden", "true"); return e; }
export const catOf = r => val(r, "cat") || "Uncategorised";
export const short = c => c.split(" / ").pop();
