// Swipe a popup down or to the left to close it (phones). Only popups that are for looking:
// a popup with a form in it (editing an item) never closes by swipe, so nothing typed is lost.
const scrollable = (n, root, axis) => {
  for (; n && n !== root; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (axis === "y" ? /(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight && n.scrollTop > 0
      : /(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth) return true;
  }
  return false;
};

export function swipeToClose(dlg) {
  let t0 = null;
  dlg.addEventListener("touchstart", e => {
    const t = e.touches[0];
    t0 = e.touches.length === 1 && !dlg.querySelector("input, textarea, select") ? { x: t.clientX, y: t.clientY, tg: e.target } : null;
  }, { passive: true });
  dlg.addEventListener("touchend", e => {
    if (!t0) return;
    const t = e.changedTouches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y, tg = t0.tg;
    t0 = null;
    const down = dy > 90 && Math.abs(dx) < dy * 0.6 && !scrollable(tg, dlg, "y");
    const left = dx < -90 && Math.abs(dy) < -dx * 0.6 && !scrollable(tg, dlg, "x");
    if (down || left) dlg.close();
  }, { passive: true });
  dlg.addEventListener("touchcancel", () => { t0 = null; }, { passive: true });
}
