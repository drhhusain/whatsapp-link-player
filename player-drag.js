// Runs inside every embedded player in the pop-up. Dragging anywhere on the video moves the
// pop-up: this reports the drag and content.js moves the window. A press that doesn't move is
// still a normal click, and dragging a slider still seeks or sets the volume.
(() => {
  // YouTube sits directly in WhatsApp's page, the others in this extension's player page.
  const extension = new URL(chrome.runtime.getURL("")).origin;
  if (!["https://web.whatsapp.com", extension].includes(location.ancestorOrigins[0])) return;

  const DRAG_FROM_PX = 5;
  const SLIDERS = '[role="slider"], input[type="range"]';

  // How far the pointer has gone, in two parts. Until the drag starts the window stands still, so
  // the pointer's position in this page is exact (x, y in page pixels). From then on this page
  // moves along with the drag, so it's the sum of every event's movementX/Y (dx, dy in screen
  // pixels). screenX would be simpler, but Brave replaces it with clientX to prevent
  // fingerprinting, and the window would jump back and forth.
  let press = null; // { id, target, fromX, fromY, x, y, dx, dy } from pointerdown to pointerup
  let dragging = false;

  // Straight to WhatsApp's page, past this extension's player page, to save time.
  const report = (phase) => {
    const { x, y, dx, dy } = press;
    window.top.postMessage({ type: "wlp:drag", phase, x, y, dx, dy }, "https://web.whatsapp.com");
  };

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
    press = { id: e.pointerId, target: e.composedPath()[0], fromX: e.clientX, fromY: e.clientY, x: 0, y: 0, dx: 0, dy: 0 };
  }, true);

  function onMove(e) {
    if (!press || e.pointerId !== press.id) return;
    if (!e.buttons) return finish(); // the release happened where this page couldn't see it
    if (dragging) {
      press.dx += e.movementX;
      press.dy += e.movementY;
    } else {
      press.x = e.clientX - press.fromX;
      press.y = e.clientY - press.fromY;
      if (Math.hypot(press.x, press.y) < DRAG_FROM_PX) return;
      dragging = true;
      report("start");
      // Vimeo plays at double speed while the video is held down. This isn't a hold.
      press.target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, composed: true }));
    }
    report("move");
  }
  // Raw updates come as the mouse sends them. pointermove waits for this page's next frame, and
  // the pop-up would then move a frame late, unevenly. Only one of them: both carry the same
  // movement.
  window.addEventListener("onpointerrawupdate" in window ? "pointerrawupdate" : "pointermove", onMove, true);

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

  // content.js saw the release, or the pointer moving elsewhere with no button down.
  window.addEventListener("message", (e) => {
    if (e.source === window.parent && e.data === "wlp:drag-over") finish();
  });

  // Links, images and text would start a drag or selection of their own.
  for (const type of ["dragstart", "selectstart"]) {
    window.addEventListener(type, (e) => press && e.preventDefault(), true);
  }
})();
