// The item dialog: view, edit and add.
import { $, el } from "./util.js?v=104";
import { AuthError, api } from "./api.js?v=104";
import { acceptOne, canCart, incoming, nameOf, paintCart } from "./handover.js?v=104";
import { CART_ICON, CART_MINUS, inCart, toggleCart } from "./cart.js?v=104";
import { fullPhoto, fulls, prepPhoto, thumbs } from "./photos.js?v=104";
import { label, photoIdOf, photoOf, statusClass, titleOf, val } from "./data.js?v=104";
import { loadValues } from "./load.js?v=104";
import { setList, setOf, setTag } from "./sets.js?v=104";
import { showMsg } from "./msg.js?v=104";
import { state } from "./state.js?v=104";

// ---------- Detail / edit / add ----------
let dRow = null, dMode = "view", pending = null; // pending photo: { full, thumb } | "remove" | null

export function openDetail(r, mode = "view", keepPhoto = false) {
  dRow = r; dMode = mode;
  if (!keepPhoto) pending = null;
  const isAdd = mode === "add";
  $("dId").textContent = isAdd ? "" : val(r, "id");
  $("dTitle").textContent = isAdd ? "Add item" : (val(r, "name") || val(r, "id") || "Item");
  $("dErr").hidden = true;
  const body = $("dBody"), foot = $("dFoot");
  if (mode === "view") {
    const pid = photoOf(r);
    body.replaceChildren(pid ? viewPic(r, pid) : "", el("dl", { class: "kv" }, state.headers.flatMap((h, i) => i === state.roles.photo ? [] : [el("dt", {}, label(h, i)),
      el("dd", {}, i === state.roles.set && setOf(r) ? setTag(setOf(r))
        : i === state.roles.status && r.v[i] ? el("span", { class: "pill " + statusClass(r.v[i]) }, r.v[i])
        : (i === state.roles.with || i === state.roles.to) && r.v[i] ? nameOf(r.v[i]) : (r.v[i] || "—"))])), setList(r));
    foot.replaceChildren(
      incoming(r) ? el("button", { type: "button", class: "btn primary", onclick: e => acceptOne(r, e.target, false) }, "I received this") : "",
      incoming(r) ? el("button", { type: "button", class: "btn", onclick: e => acceptOne(r, e.target, true) }, "Received, damaged") : "",
      canCart(r) ? cartButton(val(r, "id")) : "",
      state.canEdit ? el("button", { type: "button", class: "btn", onclick: () => openDetail(r, "edit") }, "Edit") : "",
      el("button", { type: "button", class: "btn", onclick: () => $("detail").close() }, "Close"));
  } else {
    body.replaceChildren(photoField(r), ...state.headers.map((h, i) => {
      if (i === state.roles.photo || i === state.roles.to) return "";
      if (i === state.roles.with && state.people.length) {
        const curVal = r ? r.v[i] : "";
        const sel = el("select", { "data-i": i }, el("option", { value: "" }, "Nobody recorded"),
          state.people.map(p => el("option", { value: p.email }, p.name)),
          curVal && !state.people.some(p => p.email === curVal) ? el("option", { value: curVal }, curVal) : null);
        sel.value = curVal;
        return el("label", { class: "fld" }, el("span", {}, "With (for corrections; use Hand over to move items)"), sel);
      }
      if (i === state.roles.cat) {
        // A dropdown of the categories already in the sheet, plus "Stage" and "Others" (for anything new, until real categories are decided).
        const cur = r ? r.v[i].trim() : "";
        const cats = [...new Map([...state.rows.map(x => x.v[i].trim()), "Stage", "Others"].filter(Boolean).map(n => [n.toLowerCase(), n])).values()]
          .sort((x, y) => x === "Others" ? 1 : y === "Others" ? -1 : x.localeCompare(y));
        const sel = el("select", { "data-i": i, name: "c" + i }, el("option", { value: "" }, "Choose a category"),
          cats.map(n => el("option", { value: n }, n)),
          cur && !cats.some(n => n.toLowerCase() === cur.toLowerCase()) ? el("option", { value: cur }, cur) : null);
        sel.value = cats.find(n => n.toLowerCase() === cur.toLowerCase()) || cur;
        return el("label", { class: "fld" }, el("span", {}, label(h, i)), sel);
      }
      const long = i === state.roles.notes || (r && r.v[i].length > 60);
      const attrs = { name: "c" + i, autocomplete: "off", "data-i": i };
      const input = long ? el("textarea", attrs) : el("input", attrs);
      input.value = r ? r.v[i] : "";
      if (i === state.roles.id) {
        if (isAdd) input.required = true;
        else { input.readOnly = true; input.title = "The Item ID identifies the row, so it can't be changed here. Change it in the sheet if needed."; }
      }
      let options = null;
      if (i === state.roles.set) {
        input.setAttribute("list", "setNames");
        input.placeholder = "Items with the same set name belong together";
        options = el("datalist", { id: "setNames" }, [...new Map(state.rows.map(setOf).filter(Boolean).reverse().map(n => [n.toLowerCase(), n])).values()].sort().map(n => el("option", { value: n })));
      }
      return el("label", { class: "fld" }, el("span", {}, label(h, i) + (i === state.roles.id ? (isAdd ? " (required, must be unique)" : " (fixed)") : "")), input, options);
    }));
    foot.replaceChildren(
      el("button", { type: "button", class: "btn", onclick: () => isAdd ? $("detail").close() : openDetail(r) }, "Cancel"),
      el("button", { type: "button", class: "btn primary", id: "dSave", onclick: () => save(isAdd) }, isAdd ? "Add to sheet" : "Save changes"));
  }
  if (!$("detail").open) $("detail").showModal();
  if (mode !== "view") body.querySelector("input:not([readonly]),textarea")?.focus();
}

export function viewPic(r, id) {
  const img = el("img", { alt: "Photo of " + titleOf(r) }), cap = el("figcaption");
  const fig = el("figure", { class: "photo" }, img, cap);
  const set = u => { img.src = u; img.hidden = false; };
  const quick = fulls.get(id) || thumbs.get(id);
  if (quick) set(quick); else { img.hidden = true; cap.textContent = "Loading photo…"; }
  if (!fulls.get(id)) fullPhoto(id).then(u => { set(u); cap.textContent = ""; })
    .catch(e => { if (!(e instanceof AuthError)) cap.textContent = e.message; });
  return fig;
}

// Photo picker in the edit and add forms. The photo uploads when the item is saved.
export function photoField(r) {
  const id = photoOf(r);
  const prev = el("div", { class: "pprev" }), note = el("p", { class: "fine" });
  const input = el("input", { type: "file", accept: "image/*", hidden: true });
  const pick = el("button", { type: "button", class: "btn", onclick: () => input.click() }, id ? "Replace photo" : "Add photo");
  const rm = id ? el("button", { type: "button", class: "btn", onclick: () => { pending = pending === "remove" ? null : "remove"; paint(); } }) : null;
  function paint() {
    const src = pending && pending !== "remove" ? "data:image/jpeg;base64," + pending.thumb
      : pending === "remove" ? null : (fulls.get(id) || thumbs.get(id));
    prev.replaceChildren(src ? el("img", { src, alt: "" })
      : el("span", {}, pending === "remove" ? "Photo will be removed when you save." : id ? "Loading photo…" : "No photo yet."));
    note.textContent = pending && pending !== "remove" ? "New photo. It uploads when you save." : "";
    pick.textContent = pending && pending !== "remove" ? "Choose a different photo" : id ? "Replace photo" : "Add photo";
    if (rm) rm.textContent = pending === "remove" ? "Keep photo" : "Remove photo";
  }
  input.addEventListener("change", async () => {
    const f = input.files[0];
    input.value = "";
    if (!f) return;
    note.textContent = "Preparing photo…"; pick.disabled = true;
    try { pending = await prepPhoto(f); paint(); }
    catch (e) { note.textContent = e.message; }
    finally { pick.disabled = false; }
  });
  paint();
  if (id && !fulls.get(id)) fullPhoto(id).then(() => { if (prev.isConnected) paint(); })
    .catch(e => { if (prev.isConnected && !(e instanceof AuthError) && !pending) prev.replaceChildren(el("span", {}, e.message)); });
  return el("div", { class: "fld photofld" }, el("span", {}, "Photo"), prev, el("div", { class: "pbtns" }, pick, rm, input), note);
}

export async function sendPhoto(id, old, p) {
  const res = await api("setPhoto", p === "remove" ? { id, old, remove: true }
    : { id, old, full: { mime: "image/jpeg", data: p.full }, thumb: { mime: "image/jpeg", data: p.thumb } });
  const nid = photoIdOf(res.photo);
  if (nid && p !== "remove") { fulls.set(nid, "data:image/jpeg;base64," + p.full); thumbs.set(nid, "data:image/jpeg;base64," + p.thumb); }
}

export function dErr(msg) { $("dErr").textContent = msg; $("dErr").hidden = false; }

export async function save(isAdd) {
  if (!state.canEdit) return;
  const vals = state.headers.map((_, i) => { const n = $("dBody").querySelector(`[data-i="${i}"]`); return n ? String(n.value) : (!isAdd && dRow ? dRow.v[i] : ""); });
  const photo = pending;
  const btn = $("dSave"); btn.disabled = true; $("dErr").hidden = true;
  const busy = t => { if (photo) btn.textContent = t; };
  let step = "details";
  try {
    if (isAdd) {
      const id = vals[state.roles.id].trim();
      if (!id) { dErr("Item ID is required."); return; }
      vals[state.roles.id] = id;
      // The API re-checks the ID is unique and writes values exactly as typed.
      busy("Saving…");
      await api("add", { headers: state.headers, values: vals });
      if (photo && photo !== "remove") { step = "photo"; busy("Uploading photo…"); await sendPhoto(id, "", photo); }
      pending = null;
      await loadValues();
      const added = state.rows.find(r => val(r, "id") === id);
      if (added) openDetail(added); else $("detail").close();
      showMsg(`Added \u201c${id}\u201d to the sheet.`, "ok");
    } else {
      const id = val(dRow, "id");
      const changes = state.headers.map((_, i) => i).filter(i => vals[i] !== dRow.v[i]).map(i => ({ i, old: dRow.v[i], val: vals[i] }));
      if (!changes.length && !photo) { openDetail(dRow); return; }
      busy("Saving…");
      // The API finds the row by ID and refuses fields someone else changed since this page loaded.
      if (changes.length) await api("update", { headers: state.headers, id, changes });
      if (photo) { step = "photo"; busy(photo === "remove" ? "Removing photo…" : "Uploading photo…"); await sendPhoto(id, state.roles.photo == null ? "" : dRow.v[state.roles.photo], photo); }
      pending = null;
      await loadValues();
      const fresh = state.rows.find(r => val(r, "id") === id);
      if (fresh) openDetail(fresh); else $("detail").close();
      showMsg(`Saved changes to \u201c${id}\u201d.`, "ok");
    }
  } catch (e) {
    const msg = e instanceof AuthError ? "Your sign-in expired. Sign in again with the banner above, then press Save again." : (e.message || String(e));
    if (step === "photo") {
      // The details were saved; show the fresh item in edit mode with the photo still waiting.
      const id = isAdd ? vals[state.roles.id] : val(dRow, "id");
      try { await loadValues(); } catch { /* keep the old data */ }
      const fresh = state.rows.find(r => val(r, "id") === id);
      if (fresh) openDetail(fresh, "edit", true);
      dErr((isAdd ? "The item was added" : "Your other changes were saved") + ", but the photo wasn't: " + msg + " Press Save to try the photo again.");
    } else dErr(msg);
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = isAdd ? "Add to sheet" : "Save changes"; } }
}

// One item at a time into the hand-over cart (and out again).
function cartButton(id) {
  const b = el("button", { type: "button", class: "btn cartbtn" });
  const paint = () => {
    const on = inCart(id);
    b.setAttribute("aria-pressed", String(on));
    b.title = on ? "Take out of the hand-over cart" : "Add to the hand-over cart";
    b.innerHTML = on ? CART_MINUS : CART_ICON;
    b.append(on ? "Remove" : "Add to cart");
  };
  b.addEventListener("click", () => { toggleCart(id); paint(); paintCart(); });
  paint();
  return b;
}
