// Loading the sheet and showing errors.
import { $, el, low } from "./util.js?v=104";
import { ApiError, AuthError, api } from "./api.js?v=104";
import { buildFilters, render, showTab, skeleton } from "./inventory.js?v=104";
import { cfg, state } from "./state.js?v=104";
import { detectRoles } from "./data.js?v=104";
import { handPanel } from "./handover.js?v=104";
import { hideMsg, showMsg } from "./msg.js?v=104";
import { openSettings } from "./settings.js?v=104";
import { signOut } from "./auth.js?v=104";
import { showSection } from "./sections.js?v=104";
import { openEvents } from "./events.js?v=104";

export async function start() {
  $("signin").hidden = true;
  if (!cfg.API_URL) {
    showMsg("No API URL is set. Open Settings and paste the Apps Script web app URL.", "", { label: "Settings", fn: openSettings });
    $("signin").hidden = false;
    state.started = false;
    return;
  }
  for (const id of ["tabs", "searchBtn", "menuBtn", "profileBtn", "sections"]) $(id).hidden = false;
  showSection("inventory");
  $("wiringImg").src = "diagram.svg"; // pictures are only fetched once signed in
  $("mapImg").src = "wiring-map.svg";
  skeleton();
  try { await loadValues(); } catch (e) { fail(e); }
}

export async function loadValues() {
  const res = await api("load");
  state.canEdit = res.role === "editor";
  state.me = low(res.email);
  $("profileLetter").textContent = (res.email || "?").trim().charAt(0).toUpperCase();
  // An older Apps Script sends no list of people: then there is nothing to hand over to.
  state.people = res.people || []; state.handovers = res.handovers || [];
  $("who").replaceChildren("Signed in as ", el("b", { text: res.email || "you" }),
    el("span", { class: "role" + (state.canEdit ? " ed" : ""), text: state.canEdit ? "Can edit" : "View only" }));
  $("who").hidden = false;
  $("addBtn").hidden = !state.canEdit;
  $("addMenu").hidden = !state.canEdit;
  state.headers = (res.headers || []).map(h => String(h));
  if (!state.headers.length) throw new Error(`Row 1 of \u201c${res.sheetName}\u201d is empty. Put column names (ItemID, Category, \u2026) in row 1.`);
  state.roles = detectRoles(state.headers);
  state.rows = (res.rows || []).map(r => ({ row: r.row, v: state.headers.map((_, j) => String(r.v[j] ?? "")) }));
  buildFilters();
  render();
  handPanel();
  if (state.section === "events") openEvents(); // the Events page needs to know whether you can edit
}

export function fail(e) {
  if (e instanceof AuthError) return; // banner already shown
  $("list").replaceChildren();
  if (e instanceof ApiError && e.code === "forbidden") showMsg(e.message, "err", { label: "Sign out", fn: signOut });
  else showMsg(e.message || String(e), "err", { label: "Retry", fn: reload });
}
export async function reload() { hideMsg(); try { await loadValues(); if (state.section === "events") await openEvents(true); } catch (e) { fail(e); } }
