// Handing items over, accepting them, and who holds what.
import { $, el, itemCount, low } from "./util.js?v=105";
import { AuthError, api } from "./api.js?v=105";
import { ico, keyFor, tint } from "./icons.js?v=105";
import { loadValues, reload } from "./load.js?v=105";
import { ordered, render } from "./inventory.js?v=105";
import { photoOf, titleOf, val } from "./data.js?v=105";
import { renderHistory, renderSummary } from "./summary.js?v=105";
import { sameSet, setOf } from "./sets.js?v=105";
import { showMsg } from "./msg.js?v=105";
import { state } from "./state.js?v=105";
import { thumbs } from "./photos.js?v=105";
import { cartIds, clearCart, removeFromCart } from "./cart.js?v=105";

// ---------- Handovers ----------
// Whoever has items sends them to someone on the Access tab, who then accepts. The
// sheet's "With" and "Sending to" columns hold email addresses; the page shows names.
// The open handover that is sending this item to me, if any.
export const incoming = r => sendingTo(r) === state.me ? state.handovers.find(h => h.status === "pending" && h.to === state.me && waitingOf(h).includes(val(r, "id"))) : null;
// Accept just this one item; the rest of that handover stays waiting.
// The page updates at once and is corrected from the sheet afterwards (or undone if it fails).
export async function acceptOne(r, btn, damaged) {
  const h = incoming(r); if (!h) return;
  const id = val(r, "id"), was = [...r.v], waitingWas = h.waiting, statusWas = h.status, receivedWas = h.received;
  btn.disabled = true; btn.textContent = "Accepting\u2026";
  r.v[state.roles.with] = state.me; r.v[state.roles.to] = "";
  h.waiting = waitingOf(h).filter(x => x !== id);
  h.received = [...(h.received || []), id];
  if (!h.waiting.length) h.status = "accepted";
  if ($("detail").open) $("detail").close();
  render(); handPanel();
  showMsg(`Accepting ${titleOf(r)}\u2026`, "");
  try {
    const res = await api("accept", { id: h.id, received: [id], damaged: damaged ? [id] : [], note: "", finish: false });
    await loadValues();
    showMsg(`You now have ${titleOf(r)}.` + (res.remaining ? ` ${itemCount(res.remaining)} still waiting for you to accept.` : ""), "ok");
  } catch (e) {
    r.v = was; h.waiting = waitingWas; h.status = statusWas; h.received = receivedWas; render(); handPanel();
    if (!(e instanceof AuthError)) showMsg(e.message || String(e), "err", { label: "Reload", fn: reload });
  }
}
export const who = email => !email ? "" : low(email) === state.me ? "you" : (state.people.find(p => p.email === low(email))?.name || email);
export const Who = email => { const n = who(email); return n === "you" ? "You" : n; };
export const holderOf = r => low(val(r, "with"));
export const sendingTo = r => low(val(r, "to"));
// Holders are shown by the Name from the Access tab (never "You"), so everyone reads the same list.
// With no Name filled in, the email is shown.
export const nameOf = email => {
  const e = low(email), n = state.people.find(p => p.email === e)?.name;
  return n && n.toLowerCase() !== e.split("@")[0] ? n : e;
};
export const holding = r => sendingTo(r) ? `${holderOf(r) ? nameOf(holderOf(r)) : "Nobody recorded"} → ${nameOf(sendingTo(r))}, waiting to accept`
  : holderOf(r) ? `With ${nameOf(holderOf(r))}` : "";
export const canSend = r => !!state.people.length && !!val(r, "id") && !sendingTo(r) && (holderOf(r) === state.me || (!holderOf(r) && state.canEdit));
export const sendable = () => state.rows.filter(canSend);
// The cart is for editors, and only for items they hold (or that nobody holds yet).
export const canCart = r => state.canEdit && canSend(r);
export const itemById = id => state.rows.find(r => val(r, "id") === id);
export const cartList = () => cartIds(canCart, itemById);
// The number of items in the cart, shown on the menu's Hand over entry.
export function paintCart() {
  const n = cartList().length;
  for (const id of ["cartN", "cartTop"]) { const b = $(id); b.textContent = String(n); b.hidden = !n; }
  $("cartBtn").hidden = !(state.canEdit && sendable().length);
  const have = new Set(cartList());
  document.querySelectorAll(".card[data-id]").forEach(c => c.classList.toggle("incart", have.has(c.dataset.id)));
}

export function whatsApp(to, n, note) {
  const mine = state.people.find(p => p.email === state.me)?.name || state.me;
  const text = `${mine} is handing you ${itemCount(n)} from Sadhana${note ? ` (${note})` : ""}. Please sign in and accept: ${location.origin + location.pathname}`;
  return el("a", { class: "btn", href: "https://wa.me/?text=" + encodeURIComponent(text), target: "_blank", rel: "noopener" }, "Tell them on WhatsApp");
}

// Pending handovers and who has what, above both panels.
export const waitingOf = h => h.waiting || h.items; // an older script sends no "waiting" list
export function handPanel() {
  const out = [];
  for (const h of state.handovers.filter(h => h.status === "pending")) {
    const mine = h.from === state.me, forMe = h.to === state.me;
    const n = itemCount(waitingOf(h).length), more = h.received?.length ? " more" : ""; // some may have been accepted already
    const line = forMe ? `${Who(h.from)} is sending you ${n.replace(/^(\d+)/, "$1" + more)}.`
      : mine ? `Waiting for ${who(h.to)} to accept ${n.replace(/^(\d+)/, "$1" + more)}.`
      : `${Who(h.from)} → ${who(h.to)}: ${n}${more} waiting to be accepted.`;
    out.push(el("div", { class: "hcard" + (forMe ? " forme" : "") },
      el("div", {}, el("b", {}, line), h.note ? el("div", { class: "fine" }, h.note) : null),
      el("div", { class: "hbtns" },
        forMe ? el("button", { type: "button", class: "btn primary", onclick: () => openAccept(h) }, "Check and accept") : null,
        mine ? whatsApp(h.to, waitingOf(h).length, h.note) : null,
        !forMe && (mine || state.canEdit) ? el("button", { type: "button", class: "btn", onclick: e => cancelHandover(h, e.target) }, "Cancel") : null)));
  }
  $("handWrap").replaceChildren(...out);
  $("hand").hidden = !out.length;
  $("handBtn").hidden = !sendable().length;
  paintCart();
  $("histBtn").hidden = !state.handovers.length;
  $("userBtn").hidden = !state.canEdit || !state.people.length; // only editors; needs the newer script
  renderHistory();
  renderSummary();
}

export function handDialog(title, body, foot) {
  $("hTitle").textContent = title;
  $("hBody").replaceChildren(...body.filter(Boolean));
  $("hFoot").replaceChildren(...foot.filter(Boolean));
  $("hErr").hidden = true;
  if (!$("handDlg").open) $("handDlg").showModal();
}
export const closeBtn = text => el("button", { type: "button", class: "btn", onclick: () => $("handDlg").close() }, text);

// Runs one handover action, then reloads. Errors stay in the dialog (or the banner).
export async function handAction(btn, action, extra, done) {
  btn.disabled = true; $("hErr").hidden = true;
  try {
    const res = await api(action, extra);
    await loadValues();
    done(res);
  } catch (e) {
    if (e instanceof AuthError) { $("handDlg").close(); return; }
    if ($("handDlg").open) { $("hErr").textContent = e.message || String(e); $("hErr").hidden = false; }
    else showMsg(e.message || String(e), "err", { label: "Reload", fn: reload });
    btn.disabled = false;
  }
}

export function openSend() {
  const list = ordered(sendable());
  const to = el("select", { id: "hTo" }, el("option", { value: "" }, "Choose a person"),
    state.people.filter(p => p.email !== state.me).map(p => el("option", { value: p.email }, p.name)));
  const note = el("input", { id: "hNote", maxlength: "500", placeholder: "Performance date, place or note (optional)" });
  const boxes = [], sets = [];
  const inCartNow = new Set(cartList());
  const send = el("button", { type: "button", class: "btn primary" });
  const paint = () => {
    const n = boxes.filter(b => b.checked).length;
    send.textContent = n ? "Send " + itemCount(n) : "Tick at least one item";
    send.disabled = !n || !to.value;
    for (const s of sets) { const on = s.members.filter(b => b.checked).length; s.box.checked = on === s.members.length; s.box.indeterminate = on > 0 && on < s.members.length; }
  };
  const row = r => {
    const b = el("input", { type: "checkbox", value: val(r, "id") });
    b.checked = true; b.addEventListener("change", () => { mark(null); paint(); }); boxes.push(b);
    return { b, li: el("label", { class: "hitem" }, b, el("span", {}, titleOf(r), el("small", {}, val(r, "id")))) };
  };
  const items = [];
  for (let i = 0; i < list.length;) {
    const set = setOf(list[i]);
    let j = i + 1;
    while (set && j < list.length && sameSet(setOf(list[j]), set)) j++;
    const group = list.slice(i, j).map(row);
    if (set && group.length > 1) {
      const all = el("input", { type: "checkbox" }), s = { box: all, members: group.map(g => g.b) };
      all.addEventListener("change", () => { for (const b of s.members) b.checked = all.checked; mark(null); paint(); });
      sets.push(s);
      items.push(el("div", { class: "hset" }, el("label", { class: "hitem head" }, all, el("span", {}, set)), group.map(g => g.li)));
    } else items.push(...group.map(g => g.li));
    i = j;
  }
  // None / All / Cart: which items are ticked.
  const picks = {};
  const mark = m => { for (const k in picks) picks[k].setAttribute("aria-pressed", String(k === m)); };
  const choose = m => { for (const b of boxes) b.checked = m === "all" || (m === "cart" && inCartNow.has(b.value)); mark(m); paint(); };
  const pick = (m, text) => (picks[m] = el("button", { type: "button", "aria-pressed": "false", onclick: () => choose(m) }, text));
  const picker = el("div", { class: "seg hpick", role: "group", "aria-label": "Which items to tick" },
    pick("none", "None"), pick("all", "All"), pick("cart", `Cart (${inCartNow.size})`));
  if (!inCartNow.size) picks.cart.disabled = true;
  to.addEventListener("change", paint);
  send.addEventListener("click", () => {
    const ids = boxes.filter(b => b.checked).map(b => b.value), target = to.value, text = note.value.trim();
    handAction(send, "handover", { ids, to: target, note: text }, res => { removeFromCart(ids); paintCart(); handDialog("Sent to " + who(target), [
      el("p", {}, `${itemCount(ids.length)} stay with you until ${who(target)} accepts.`),
      el("p", { class: "fine" }, res.emailed ? `We emailed ${who(target)}. You can also tell them on WhatsApp.`
        : `We couldn't email ${who(target)}, so please tell them yourself, for example on WhatsApp.`)],
      [closeBtn("Done"), whatsApp(target, ids.length, text)]); });
  });
  handDialog("Hand over", [
    el("label", { class: "fld" }, el("span", {}, "To"), to),
    el("label", { class: "fld" }, el("span", {}, "Note"), note),
    el("div", { class: "fld" }, el("span", {}, "Items"), picker),
    el("div", { class: "hlist" }, items)],
    [closeBtn("Cancel"), send]);
  choose(inCartNow.size ? "cart" : "all"); // opens on the cart when something is in it
}

// Small picture (or the category icon when there is no photo) so a receiver can tell items apart.
export function hthumb(r) {
  const id = photoOf(r), u = id && thumbs.get(id);
  return u ? el("span", { class: "hthumb" }, el("img", { src: u, alt: "" }))
    : el("span", { class: "hthumb", style: tint(keyFor(r)), "aria-hidden": "true" }, ico(keyFor(r)));
}
export function openAccept(h) {
  const picks = [], list = waitingOf(h);
  const accept = el("button", { type: "button", class: "btn primary" });
  const rest = el("button", { type: "button", class: "btn" });
  const paint = () => {
    const n = picks.filter(p => p.got.checked).length, left = list.length - n;
    accept.disabled = !n;
    accept.textContent = !n ? "Tick what arrived" : left ? `Accept ${itemCount(n)} now` : `Accept all ${n}`;
    rest.hidden = !left;
    rest.textContent = n ? `Accept ${n}, the rest didn't arrive` : "Nothing arrived: close it";
    for (const p of picks) { p.bad.disabled = !p.got.checked; if (!p.got.checked) p.bad.checked = false; }
  };
  const items = list.map(id => {
    const r = itemById(id), got = el("input", { type: "checkbox" }), bad = el("input", { type: "checkbox" });
    got.checked = true; got.addEventListener("change", paint);
    picks.push({ id, got, bad });
    return el("div", { class: "hrow" },
      el("label", { class: "hitem" }, got, r ? hthumb(r) : null,
        el("span", {}, r ? titleOf(r) : id, el("small", {}, [id, r && state.roles.sn != null && val(r, "sn") ? "Serial " + val(r, "sn") : "", r && state.roles.loc != null ? val(r, "loc") : ""].filter(Boolean).join(" · ")))),
      el("label", { class: "hbad" }, bad, "Damaged"));
  });
  const note = el("input", { id: "hNote", maxlength: "500", placeholder: "Anything missing or damaged? (optional)" });
  const go = (btn, finish) => {
    const received = picks.filter(p => p.got.checked).map(p => p.id), damaged = picks.filter(p => p.bad.checked).map(p => p.id);
    handAction(btn, "accept", { id: h.id, received, damaged, note: note.value.trim(), finish }, res => {
      $("handDlg").close();
      const got = received.length ? `You now have ${itemCount(received.length)}.` : "";
      showMsg(res.closed
        ? (received.length ? got + (res.notReceived.length ? ` ${itemCount(res.notReceived.length)} marked as not received.` : "")
          : "Closed. The items stay with " + who(h.from) + ".")
        : `${got} ${itemCount(res.remaining)} still waiting for you to accept.`, "ok");
    });
  };
  accept.addEventListener("click", () => go(accept, false));
  rest.addEventListener("click", () => go(rest, true));
  handDialog("From " + who(h.from), [
    el("p", {}, "Tick what has arrived. Anything unticked stays waiting, so you can come back for it."),
    h.note ? el("p", { class: "fine" }, h.note) : null,
    el("div", { class: "hlist" }, items), el("label", { class: "fld" }, el("span", {}, "Note"), note)],
    [closeBtn("Later"), rest, accept]);
  paint();
}

// User management (editors): list people by role, add them (or change a role), or remove them.
export function openUsers(mode = "list") {
  const seg = el("div", { class: "seg hpick", role: "group", "aria-label": "What to do" },
    ...[["list", "List"], ["add", "Add"], ["remove", "Remove"]].map(([m, t]) => el("button", { type: "button", "aria-pressed": String(m === mode), onclick: () => m !== mode && openUsers(m) }, t)));
  if (mode === "list") return openUserList(seg);
  if (mode === "remove") return openRemoveUser(seg);
  const email = el("input", { id: "uEmail", type: "email", inputmode: "email", autocomplete: "off", autocapitalize: "off", placeholder: "their Google email" });
  const name = el("input", { id: "uName", maxlength: "60", autocomplete: "off", placeholder: "Name shown in the app (optional)" });
  const role = el("select", { id: "uRole" }, el("option", { value: "viewer" }, "Viewer: can look, and hand over items"), el("option", { value: "editor" }, "Editor: can also add and edit items and people"));
  const add = el("button", { type: "button", class: "btn primary" }, "Add user");
  const paint = () => { add.disabled = !/^\S+@\S+\.\S+$/.test(email.value.trim()); };
  email.addEventListener("input", paint);
  add.addEventListener("click", () => {
    const who = email.value.trim(), r = role.value;
    handAction(add, "addUser", { email: who, name: name.value.trim(), role: r }, res => {
      $("handDlg").close();
      showMsg(`${who} ${res.added ? "added" : "updated"} as ${r}.`, "ok");
    });
  });
  handDialog("User management", [seg,
    el("p", { class: "fine" }, "They must sign in with this Google account. People already listed get the new role."),
    el("label", { class: "fld" }, el("span", {}, "Email"), email),
    el("label", { class: "fld" }, el("span", {}, "Name"), name),
    el("label", { class: "fld" }, el("span", {}, "Role"), role)],
    [closeBtn("Cancel"), add]);
  paint();
  email.focus();
}

// Everyone on the Access tab, grouped by role.
function openUserList(seg) {
  const byName = (a, b) => a.name.localeCompare(b.name);
  const group = (role, title) => {
    const list = state.people.filter(p => p.role === role).sort(byName);
    return list.length ? el("div", { class: "ugroup" }, el("h3", {}, `${title} (${list.length})`),
      el("ul", {}, list.map(p => el("li", {}, el("b", {}, p.name + (p.email === state.me ? " (you)" : "")), el("small", {}, p.email))))) : null;
  };
  // An older Apps Script sends no roles.
  const body = state.people.some(p => p.role) ? [group("editor", "Editors"), group("viewer", "Viewers")]
    : [el("p", {}, "Roles aren't available yet. Redeploy the Apps Script (New version), then reload.")];
  handDialog("User management", [seg, ...body], [closeBtn("Close")]);
}

// Takes someone off the Access tab. You can't remove yourself, so an editor is always left.
function openRemoveUser(seg) {
  const others = state.people.filter(p => p.email !== state.me);
  const pick = el("select", { id: "uPick" }, el("option", { value: "" }, "Choose a person"),
    others.map(p => el("option", { value: p.email }, p.name && p.name !== p.email.split("@")[0] ? `${p.name} (${p.email})` : p.email)));
  const warn = el("p", { class: "fine" });
  const rm = el("button", { type: "button", class: "btn primary", disabled: true }, "Remove user");
  // Items they hold, or are sending, stay recorded against them until someone hands them on.
  const heldBy = e => state.rows.filter(r => holderOf(r) === e || sendingTo(r) === e).length;
  pick.addEventListener("change", () => {
    rm.disabled = !pick.value;
    const n = pick.value ? heldBy(pick.value) : 0;
    warn.textContent = n ? `${nameOf(pick.value)} is still recorded as holding or receiving ${itemCount(n)}. Those items keep their name until someone hands them on.` : "";
  });
  rm.addEventListener("click", () => {
    const e = pick.value, label = nameOf(e);
    if (!window.confirm(`Remove ${label}? They will no longer be able to sign in to this page.`)) return;
    handAction(rm, "removeUser", { email: e }, () => { $("handDlg").close(); showMsg(`${label} removed.`, "ok"); });
  });
  handDialog("User management", [seg,
    el("p", { class: "fine" }, others.length ? "The person is taken off the Access tab and can no longer sign in. You can add them again later." : "There is nobody else to remove."),
    el("label", { class: "fld" }, el("span", {}, "Person"), pick), warn],
    [closeBtn("Cancel"), rm]);
}

export function cancelHandover(h, btn) {
  if (!window.confirm(`Cancel the handover to ${who(h.to)}? The items stay with ${who(h.from)}.`)) return;
  handAction(btn, "cancel", { id: h.id }, () => showMsg("Handover cancelled.", "ok"));
}

// The history is a page of its own (opened from the menu), kept current by handPanel().

// The cart icon: what is in the hand-over cart, with a way to take items out or hand them over.
export function openCart() {
  const list = cartList().map(itemById);
  const body = list.length ? [el("div", { class: "hlist" }, list.map(r => el("div", { class: "hrow" },
      el("div", { class: "hitem" }, hthumb(r), el("span", {}, titleOf(r), el("small", {}, val(r, "id")))),
      el("button", { type: "button", class: "btn small", "aria-label": "Take " + titleOf(r) + " out of the cart",
        onclick: () => { removeFromCart([val(r, "id")]); paintCart(); openCart(); } }, "Remove"))))]
    : [el("p", {}, "There is nothing in the cart."), el("p", { class: "fine" }, "To hand an item over to another person, open the item by tapping its card, then press Add to cart. Add as many items as you like, then come back here to hand them over together.")];
  handDialog("Hand-over cart", body, [closeBtn("Close"),
    list.length ? el("button", { type: "button", class: "btn", onclick: () => { clearCart(); paintCart(); openCart(); } }, "Remove all") : null,
    list.length ? el("button", { type: "button", class: "btn primary", onclick: () => openSend() }, "Hand over " + itemCount(list.length)) : null]);
}
