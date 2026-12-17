// Photos: thumbnails, full pictures, and preparing uploads.
import { $, el } from "./util.js?v=104";
import { AuthError, api } from "./api.js?v=104";
import { filtered } from "./inventory.js?v=104";
import { photoOf } from "./data.js?v=104";
import { state } from "./state.js?v=104";

// ---------- Photos ----------
// One photo per item. The sheet's Photos cell holds the Drive link; the API serves the
// picture itself, so the file stays private. Downloaded pictures are kept in memory.
export const thumbs = new Map(), fulls = new Map(); // drive id -> data: URL (null = couldn't load)
let thumbBusy = false;

export async function loadThumbs() {
  if (thumbBusy) return;
  thumbBusy = true;
  try {
    for (;;) {
      if (state.view === "table") break;
      const need = [...new Set(filtered().map(photoOf).filter(id => id && !thumbs.has(id)))].slice(0, 24);
      if (!need.length) break;
      let res;
      try { res = await api("photos", { ids: need, size: "thumb" }); }
      catch (e) { if (!(e instanceof AuthError)) need.forEach(id => thumbs.set(id, null)); break; }
      need.forEach(id => thumbs.set(id, res.images?.[id] || null));
      paintThumbs();
    }
  } finally { thumbBusy = false; paintThumbs(); }
}
export function paintThumbs() {
  document.querySelectorAll("[data-ph]").forEach(n => {
    if (!thumbs.has(n.dataset.ph)) return;
    const u = thumbs.get(n.dataset.ph);
    delete n.dataset.ph;
    if (u) { n.classList.add("pic"); n.replaceChildren(el("img", { src: u, alt: "" })); }
  });
}
export async function fullPhoto(id) {
  if (fulls.get(id)) return fulls.get(id);
  const res = await api("photos", { ids: [id], size: "full" });
  const u = res.images?.[id];
  if (!u) throw new Error("This photo couldn't be loaded. It may have been removed from Drive.");
  fulls.set(id, u);
  return u;
}
export function showPhoto(id, title) {
  const d = $("photoDlg"), img = $("pImg"), note = $("pNote");
  d.dataset.id = id;
  $("pTitle").textContent = title;
  const quick = fulls.get(id) || thumbs.get(id);
  img.hidden = !quick; if (quick) img.src = quick;
  note.textContent = fulls.get(id) ? "" : "Loading photo…";
  if (!d.open) d.showModal();
  if (!fulls.get(id)) fullPhoto(id).then(u => { if (d.dataset.id === id) { img.src = u; img.hidden = false; note.textContent = ""; } })
    .catch(e => { if (d.dataset.id === id && !(e instanceof AuthError)) note.textContent = e.message; });
}
export const photoLink = (id, title) => el("button", { type: "button", class: "lnk",
  onclick: e => { e.stopPropagation(); showPhoto(id, title); }, onkeydown: e => e.stopPropagation() }, "View photo");

// Shrink on the phone before upload: ~1600px for viewing, ~400px for cards.
export function loadImg(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => res({ i, u });
    i.onerror = () => { URL.revokeObjectURL(u); rej(new Error("This photo can't be opened here. Try a JPEG or PNG (iPhone HEIC photos work when uploaded from the phone).")); };
    i.src = u;
  });
}
export function shrink(img, max, q) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", q).split(",")[1];
}
export async function prepPhoto(file) {
  if (file.type && !file.type.startsWith("image/")) throw new Error("That file isn't a photo.");
  const { i, u } = await loadImg(file);
  try {
    const full = shrink(i, 1600, 0.82), thumb = shrink(i, 400, 0.72);
    if (!full || full.length > 6e6) throw new Error("That photo couldn't be prepared for upload.");
    return { full, thumb };
  } finally { URL.revokeObjectURL(u); }
}
