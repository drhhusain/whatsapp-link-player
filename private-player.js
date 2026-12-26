// Runs in the private window that background.js opens for a video Instagram blocks on other
// sites, and nowhere else. The page is Instagram's own. Show only its video, with Chrome's own
// controls. player-solo.css does the hiding.
(() => {
  const root = document.documentElement;
  if (root.hasAttribute("data-wlp-private")) return;
  root.setAttribute("data-wlp-private", "");
  root.setAttribute("data-wlp-wait", "");

  // No video by then: Instagram wants a login, or the post is gone. Show its page as it is.
  const GIVE_UP_MS = 12000;
  const CONTROLS_PX = 75; // Chrome's controls along the bottom

  const hint = document.createElement("div");
  hint.setAttribute("data-wlp-hint", "");
  hint.textContent = "Click for sound";

  let video = null;
  function showOnly(next) {
    video = next;
    for (const el of document.querySelectorAll("[data-wlp-around]")) el.removeAttribute("data-wlp-around");
    for (let el = video.parentElement; el && el !== root; el = el.parentElement) {
      el.setAttribute("data-wlp-around", "");
    }
    video.setAttribute("data-wlp-video", "");
    video.controls = true;
    root.removeAttribute("data-wlp-wait");
    root.setAttribute("data-wlp-solo", "");
    // Chrome's controls handle these. Instagram's own handlers would undo them.
    for (const type of ["click", "dblclick", "pointerdown", "pointerup", "mousedown", "mouseup", "keydown"]) {
      video.addEventListener(type, (e) => e.stopPropagation());
    }
    video.addEventListener("volumechange", () => {
      turnSoundOn();
      showHint();
    });
    turnSoundOn();
    showHint();
  }

  // Only one video plays at a time, here, in the other private windows and in the pop-ups.
  // background.js passes the turn on: it holds this one when another starts.
  const FOCUS_SETTLES_MS = 120; // the bubble brings all windows forward, one after the other
  let held = false;
  let resumes = false; // it was playing when it was held, not paused by the user
  let pressedAt = 0;
  let resumedAt = 0;

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "sound") return turnSoundOn();
    if (msg?.type !== "hold") return;
    if (!held) resumes = !video || !video.paused;
    held = true;
    video?.pause();
  });
  document.addEventListener("play", (e) => {
    if (e.target !== video) return;
    if (held && !document.hasFocus()) return video.pause(); // Instagram's own code, not the user
    held = false;
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ type: "private-playing" }).catch(() => {});
  }, true);
  // Going to a window that was held plays it. One the user paused stays paused.
  window.addEventListener("focus", () => setTimeout(() => {
    if (!held || !resumes || !document.hasFocus()) return;
    resumedAt = performance.now();
    video?.play().catch(() => {});
  }, FOCUS_SETTLES_MS));
  window.addEventListener("pointerdown", () => (pressedAt = performance.now()), true);

  // Browsers allow sound only after a click. The click on the pop-up's button counts: Chrome
  // passes it along with extension messages, from WhatsApp's page through background.js to here.
  // If it doesn't arrive, a click on the video does it.
  // Instagram mutes the video again while it sets up. From the first press here, sound is yours.
  let touched = false;
  for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => (touched = true), true);
  function turnSoundOn() {
    if (touched || !video?.muted || !navigator.userActivation.hasBeenActive) return;
    video.muted = false;
    if (video.volume === 0) video.volume = 1;
    if (!held) video.play().catch(() => {});
  }
  chrome.runtime.sendMessage({ type: "private-ready" }).catch(() => {});

  function showHint() {
    if (video.muted) document.body.append(hint);
    else hint.remove();
  }
  window.addEventListener("click", (e) => {
    if (e.target !== video || e.clientY > window.innerHeight - CONTROLS_PX) return;
    // The click that brought the window forward has already made it play.
    const resumed = pressedAt < resumedAt;
    if (!video.muted && !resumed) return;
    e.preventDefault(); // it doesn't also pause
    e.stopImmediatePropagation();
    video.muted = false;
    if (video.volume === 0) video.volume = 1;
    video.play().catch(() => {});
  }, true);

  function check() {
    if (video?.isConnected) return;
    const next = document.querySelector("video");
    if (next) showOnly(next);
  }
  new MutationObserver(check).observe(root, { childList: true, subtree: true });
  check();
  setTimeout(() => video || root.removeAttribute("data-wlp-wait"), GIVE_UP_MS);
})();
