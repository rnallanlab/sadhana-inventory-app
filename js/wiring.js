// The connection diagrams and their clickable parts.
import { $, el } from "./util.js?v=105";
import { AuthError } from "./api.js?v=105";
import { fullPhoto, thumbs } from "./photos.js?v=105";
import { keyFor } from "./icons.js?v=105";
import { photoOf, titleOf } from "./data.js?v=105";
import { state } from "./state.js?v=105";

// ---------- Wiring map parts ----------
// Clicking a part of the map shows the photos of the matching inventory items, or a
// drawing while there are none. Boxes are in the map's own 1200 x 915 coordinates.
export const MICS = ["Vocal 1", "Vocal 2", "Vocal 3", "Vocal 4", "Vocal 5"];
export const PARTS = [
  ...MICS.map((n, i) => ({ name: n + " (Shure SM58)", box: [75 + 130 * i, 70, 110, 90], art: "vocal-mic", match: r => /sm[\s-]?58/i.test(titleOf(r)) })),
  { name: "Instrument mic (Shure SM57)", box: [725, 70, 110, 90], art: "instrument-mic", match: r => /sm[\s-]?57/i.test(titleOf(r)) },
  { name: "Yamaha MG16XU mixer", box: [280, 290, 640, 170], art: "mixer", match: r => /mg[\s-]?16/i.test(titleOf(r)) },
  ...[[40, 1], [960, 2]].map(([x, n]) => ({ name: "Bose L1 speaker " + n, box: [x, 500, 200, 130], art: "speaker", match: r => /bose/i.test(titleOf(r)) && keyFor(r) === "PA" })),
  { name: "Power strip", box: [440, 600, 320, 58], art: "power-strip", match: r => /strip|surge|power bar/i.test(titleOf(r)) },
];
export function buildHotspots(box = $("mapHot")) {
  box.append(...PARTS.map(p => {
    const [x, y, w, h] = p.box;
    return el("button", { type: "button", "aria-label": "Show " + p.name, title: p.name, onclick: () => showPart(p),
      style: `left:${x / 12}%;top:${y / 9.15}%;width:${w / 12}%;height:${h / 9.15}%` });
  }));
}
// Tap a diagram to open it large in a full-screen view; close it to go back to fit-to-width.
export function openZoom(imgId) {
  const src = $(imgId), map = imgId === "mapImg";
  const img = el("img", { src: src.src, alt: src.alt, width: src.getAttribute("width"), height: src.getAttribute("height") });
  const body = $("zoomBody");
  if (map) { const hot = el("div", { class: "hot zhot" }, img); buildHotspots(hot); body.replaceChildren(hot); }
  else body.replaceChildren(el("div", { class: "zhot" }, img));
  $("zoomTitle").textContent = map ? "Wiring map" : "Full diagram";
  $("zoomDlg").showModal();
  body.scrollTo(0, 0);
}
export function showPart(p) {
  const d = $("partDlg"), pics = $("partPics"), note = $("partNote");
  const shots = state.rows.filter(r => p.match(r) && photoOf(r)).slice(0, 6);
  d.dataset.part = p.name;
  $("partTitle").textContent = p.name;
  if (shots.length) {
    note.textContent = "";
    pics.replaceChildren(...shots.map(r => {
      const id = photoOf(r), img = el("img", { alt: titleOf(r) }), cap = el("figcaption", {}, titleOf(r) + " · loading…");
      if (thumbs.get(id)) img.src = thumbs.get(id);
      fullPhoto(id).then(u => { img.src = u; cap.textContent = titleOf(r); })
        .catch(e => { if (!(e instanceof AuthError)) cap.textContent = titleOf(r) + ": " + e.message; });
      return el("figure", {}, img, cap);
    }));
  } else {
    pics.replaceChildren(el("figure", { class: "art" }, el("img", { src: `parts/${p.art}.svg`, alt: "Drawing of " + p.name })));
    note.textContent = "This is a drawing." + (state.canEdit ? " Add a photo to this item in the Inventory panel and it will show here instead." : "");
  }
  if (!d.open) d.showModal();
}

// One diagram at a time; the last one picked is remembered.
export function showDiagram(name) {
  const d = name === "wiring" ? "wiring" : "map";
  try { localStorage.setItem("inv.diagram", d); } catch { /* ignore */ }
  for (const k of ["map", "wiring"]) $(k + "Box").hidden = k !== d;
  $("pick").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.d === d)));
}
