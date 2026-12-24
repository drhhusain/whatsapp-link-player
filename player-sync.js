// Runs inside every embedded player in the pop-ups. With several pop-ups open, only one video
// plays at a time: content.js pauses the others, and this reports when a video starts. It also
// reports presses and Esc, which the WhatsApp page can't see while the pointer or the keyboard
// is in the player.
(() => {
  // YouTube sits directly in WhatsApp's page, the others in this extension's player page.
  const extension = new URL(chrome.runtime.getURL("")).origin;
  const parentOrigin = location.ancestorOrigins[0];
  if (!["https://web.whatsapp.com", extension].includes(parentOrigin)) return;

  const root = document.documentElement;
  const report = (type, more) => window.parent.postMessage({ type, ...more }, parentOrigin);

  // Held: another pop-up has the turn. The site's own code, or a video that was still loading
  // when it was paused, may try to start anyway, so only a click or key press here ends it.
  const isHeld = () => root.hasAttribute("data-wlp-held");
  const setHeld = (held) => root.toggleAttribute("data-wlp-held", held);

  window.addEventListener("message", (e) => {
    if (e.source !== window.parent) return;
    if (e.data === "wlp:pause") {
      setHeld(true);
      for (const video of document.querySelectorAll("video")) video.pause();
    } else if (e.data === "wlp:play") {
      setHeld(false);
      document.querySelector("video")?.play().catch(() => {});
    }
  });

  // Media events don't bubble, but they can be captured. A held video that starts is paused on
  // its first frame, silently, and not before: players that are stopped while starting take it
  // as the browser blocking them, mute themselves and ignore the next click.
  let silenced = null;
  document.addEventListener("play", ({ target: video }) => {
    if (isHeld() && !navigator.userActivation.isActive) {
      if (!video.muted) {
        video.muted = true;
        silenced = video;
      }
      return;
    }
    setHeld(false);
    report("wlp:playing", { byUser: navigator.userActivation.isActive });
  }, true);
  document.addEventListener("playing", ({ target: video }) => {
    if (isHeld()) video.pause();
    if (silenced === video) {
      video.muted = false;
      silenced = null;
    }
  }, true);

  window.addEventListener("pointerdown", () => report("wlp:press"), true);
  // Tells content.js that the keyboard can go back to the chat. Not when the click opened a menu,
  // which would close, or was on Chrome's own controls along the bottom, which have one too.
  const MENUS = '[aria-haspopup], [role^="menu"], [role="dialog"], [role="listbox"], [role="option"], select, input';
  window.addEventListener("pointerup", (e) => {
    if (document.fullscreenElement) return;
    const path = e.composedPath().filter((el) => el instanceof Element);
    if (path.some((el) => el.matches(MENUS))) return;
    if (path[0] instanceof HTMLVideoElement && path[0].controls && e.clientY > window.innerHeight - 75) return;
    setTimeout(() => document.fullscreenElement || report("wlp:clicked"), 0); // after the click itself
  }, true);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.fullscreenElement) report("wlp:escape", { all: e.shiftKey });
  }, true);

  report("wlp:ready"); // content.js answers with a pause if another pop-up has the turn
})();
