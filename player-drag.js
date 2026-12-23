// Runs inside every embedded player in the pop-up. Dragging anywhere on the video moves the
// pop-up: this reports the drag and content.js moves the window. A press that doesn't move is
// still a normal click, and dragging a slider still seeks or sets the volume.
(() => {
  // YouTube sits directly in WhatsApp's page, the others in this extension's player page.
  const extension = new URL(chrome.runtime.getURL("")).origin;
  const parentOrigin = location.ancestorOrigins[0];
  if (!["https://web.whatsapp.com", extension].includes(parentOrigin)) return;

  const DRAG_FROM_PX = 5;
  const SLIDERS = '[role="slider"], input[type="range"]';

  let press = null; // { id, x, y, dx, dy } from pointerdown to pointerup
  let dragging = false;

  // Screen coordinates, because the page under the pointer moves along with the drag.
  const report = (phase) =>
    window.parent.postMessage({ type: "wlp:drag", phase, dx: press.dx, dy: press.dy }, parentOrigin);

  function onSlider(e) {
    if (e.composedPath().some((el) => el instanceof Element && el.matches(SLIDERS))) return true;
    // A slider's touch area can be a separate element laid over it.
    for (const el of document.querySelectorAll(SLIDERS)) {
      const r = el.getBoundingClientRect();
      if (r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - 6 && e.clientY <= r.bottom + 6) return true;
    }
    // Chrome's own controls are closed to scripts. Their progress bar runs along the bottom,
    // with the volume slider in the row above it.
    const controls = e.target instanceof HTMLVideoElement && e.target.controls;
    return controls && e.clientY > window.innerHeight - (window.innerHeight > 200 ? 75 : 32);
  }

  window.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !e.isPrimary || document.fullscreenElement || onSlider(e)) return;
    press = { id: e.pointerId, x: e.screenX, y: e.screenY, dx: 0, dy: 0 };
  }, true);

  window.addEventListener("pointermove", (e) => {
    if (!press || e.pointerId !== press.id) return;
    if (!e.buttons) return finish(); // the release happened where this page couldn't see it
    press.dx = e.screenX - press.x;
    press.dy = e.screenY - press.y;
    if (!dragging) {
      if (Math.hypot(press.dx, press.dy) < DRAG_FROM_PX) return;
      dragging = true;
      report("start");
    }
    report("move");
  }, true);

  function finish() {
    if (!press) return;
    if (dragging) {
      report("end");
      // The browser sends a click after the release. It would pause the video.
      const swallow = (click) => {
        click.preventDefault();
        click.stopImmediatePropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    }
    press = null;
    dragging = false;
  }
  window.addEventListener("pointerup", finish, true);
  window.addEventListener("pointercancel", finish, true);

  // content.js sees the pointer moving elsewhere with no button down: same missed release.
  window.addEventListener("message", (e) => {
    if (e.source === window.parent && e.data === "wlp:pointer-outside") finish();
  });

  // Links, images and text would start a drag or selection of their own.
  for (const type of ["dragstart", "selectstart"]) {
    window.addEventListener(type, (e) => press && e.preventDefault(), true);
  }
})();
