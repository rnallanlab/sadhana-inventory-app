// The Summary and Handover history pages.
import { $, el } from "./util.js?v=106";
import { Who, holderOf, itemById, nameOf, sendingTo, who } from "./handover.js?v=106";
import { needsWork, titleOf, val } from "./data.js?v=106";
import { showTab, table } from "./inventory.js?v=106";
import { state } from "./state.js?v=106";

export function renderHistory() {
  const names = ids => ids.map(id => { const r = itemById(id); return r ? `${titleOf(r)} (${id})` : id; }).join(", ");
  const last = state.handovers.slice(0, 5); // newest first
  const th = t => el("th", {}, t);
  const notes = h => [h.note, h.notReceived.length ? "Not received: " + names(h.notReceived) : "", h.reply ? "Reply: " + h.reply : ""].filter(Boolean);
  $("histBody").replaceChildren(last.length ? el("div", { class: "tbl hist" }, el("table", {},
    el("thead", {}, el("tr", {}, th("Sent"), th("From"), th("To"), th("Items"), th("Status"), th("Notes"))),
    el("tbody", {}, last.map(h => el("tr", {},
      el("td", { class: "nowrap" }, ...h.sent.split(" ").flatMap((p, i) => i ? [el("br"), p] : [p.replace(/^\d{4}-/, "")])),
      el("td", {}, Who(h.from)), el("td", {}, who(h.to)),
      el("td", { title: names(h.items) }, h.items.length),
      el("td", {}, el("span", { class: "pill " + (h.status === "accepted" ? "ok" : h.status === "pending" ? "warn" : "bad") }, h.status)),
      el("td", {}, notes(h).map(n => el("div", {}, n))))))))
    : el("p", { class: "fine" }, "No handovers yet."),
    el("p", { class: "fine" }, state.handovers.length > last.length
      ? `Showing the latest ${last.length}. The Handovers tab in the sheet has every record.` : "The Handovers tab in the sheet has every record."));
}
// Summary page: the total, who holds what, and what is in flight (sent but not yet accepted).
export function renderSummary() {
  $("sTotal").textContent = state.rows.length;
  const byPerson = new Map(), at = e => { if (!byPerson.has(e)) byPerson.set(e, { own: [], out: [], inn: [] }); return byPerson.get(e); };
  const flying = [], unassigned = [];
  for (const r of state.rows) {
    const from = holderOf(r), to = sendingTo(r);
    if (to) { flying.push({ r, from, to }); at(from || "?").out.push(r); at(to).inn.push(r); }
    else if (from) at(from).own.push(r);
    else unassigned.push(r);
  }
  const name = e => e === "?" ? "Unknown" : nameOf(e);
  const th = t => el("th", {}, t), td = (t, c) => el("td", c ? { class: c } : {}, t);
  const table = (head, body) => el("div", { class: "tbl" }, el("table", {}, el("thead", {}, el("tr", {}, ...head.map(th))), el("tbody", {}, body)));
  const list = rs => rs.map(r => `${titleOf(r)} (${val(r, "id")})`).join(", ");
  const order = [...byPerson].sort((a, b) => (b[1].own.length + b[1].out.length) - (a[1].own.length + a[1].out.length));
  const blocks = [];
  if (!byPerson.size) {
    blocks.push(el("p", { class: "fine" }, "Nobody holds items yet. Use Hand over in the menu to record who has what."));
  } else {
    blocks.push(el("h3", {}, "By person"),
      table(["Person", "In possession", "Sending", "Receiving", "Attention"], order.map(([e, p]) =>
        el("tr", {}, td(name(e), "nm"), td(p.own.length), td(p.out.length), td(p.inn.length), td(p.own.concat(p.out).filter(needsWork).length || "")))),
      el("h3", {}, "In flight"),
      flying.length ? table(["Item", "From", "To"], flying.map(f => el("tr", {}, td(`${titleOf(f.r)} (${val(f.r, "id")})`), td(name(f.from || "?")), td(name(f.to)))))
        : el("p", { class: "fine" }, "Nothing in flight."),
      el("h3", {}, "In possession"),
      ...(order.some(([, p]) => p.own.length) ? order.filter(([, p]) => p.own.length).map(([e, p]) => el("div", { class: "pos" }, el("b", {}, `${name(e)} · ${p.own.length}`), el("div", { class: "fine" }, list(p.own))))
        : [el("p", { class: "fine" }, "Nothing is in anyone's hands right now.")]));
    if (unassigned.length) blocks.push(el("p", { class: "fine" }, `Not assigned to anyone yet: ${list(unassigned)}.`));
  }
  $("sumBody").replaceChildren(...blocks);
}
export function openHistory() { renderHistory(); showTab("history"); window.scrollTo({ top: 0 }); }
