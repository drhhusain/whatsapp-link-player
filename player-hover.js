// Runs inside the embedded players in the pop-up. The sites show their controls when a video
// starts, for seconds after the pointer leaves, and the whole time it's paused. Here they show
// only while the pointer is over the player. player-hover.css and player-solo.css do the hiding.
(() => {
  // YouTube sits directly in WhatsApp's page, the others in this extension's player page.
  const extension = new URL(chrome.runtime.getURL("")).origin;
  if (!["https://web.whatsapp.com", extension].includes(location.ancestorOrigins[0])) return;

  const NOT_STARTED_MS = 5000;

  const root = document.documentElement;
  root.toggleAttribute("data-wlp", true);
  function setPlain(plain) {
    if (root.hasAttribute("data-wlp-plain") === plain) return;
    root.toggleAttribute("data-wlp-plain", plain);
    // content.js shows the pop-up's title bar along with the controls.
    window.parent.postMessage({ type: "wlp:hover", inside: !plain }, location.ancestorOrigins[0]);
  }
  setPlain(true);

  const inside = (e) =>
    e.clientX >= 0 && e.clientY >= 0 && e.clientX < window.innerWidth && e.clientY < window.innerHeight;

  // Dragging the progress bar past the edge keeps the controls until the button is released.
  const onPointer = (e) => setPlain(!inside(e) && !e.buttons);
  window.addEventListener("pointerup", onPointer, true);
  window.addEventListener("pointermove", (e) => {
    // Chrome also reports a move when the player appears under a pointer that is still.
    if (e.movementX || e.movementY) onPointer(e);
  }, true);
  root.addEventListener("pointerleave", (e) => {
    if (!e.buttons) setPlain(true);
  });

  // The pointer is usually on the surface over the picture (see player-surface.js), where only
  // content.js sees it.
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent) return;
    if (e.data === "wlp:pointer-outside") setPlain(true);
    if (e.data?.type === "wlp:point") setPlain(false);
  });

  // Tabbing to a control has to show it.
  window.addEventListener("keydown", (e) => {
    if (e.key === "Tab") setPlain(false);
  }, true);
  window.addEventListener("blur", () => setPlain(true));

  // If the video didn't start by itself, show the site's play button.
  setTimeout(() => {
    const video = document.querySelector("video");
    if (video && video.paused && video.currentTime === 0) setPlain(false);
  }, NOT_STARTED_MS);
})();
