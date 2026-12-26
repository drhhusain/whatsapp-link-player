// Runs in the private window that background.js opens for a video Instagram blocks on other
// sites, and nowhere else. The page is Instagram's own. Show only its video, with Chrome's own
// controls. player-solo.css does the hiding.
(() => {
  // background.js may add this twice while a page opens.
  if (globalThis.__wlpPrivateIsAlive?.()) return;
  globalThis.__wlpPrivateIsAlive = () => Boolean(chrome.runtime?.id);

  const root = document.documentElement;
  root.setAttribute("data-wlp-private", ""); // background.js knows its windows by this

  // When the extension restarts, Chrome cuts this copy off and background.js adds a new one.
  // Only one may act.
  const listeners = new AbortController();
  const { signal } = listeners;
  const onPage = { capture: true, signal };
  document.dispatchEvent(new CustomEvent("wlp:takeover")); // retires an earlier copy
  document.addEventListener("wlp:takeover", () => {
    listeners.abort();
    chrome.runtime?.onMessage?.removeListener(onMessage);
    observer.disconnect();
    hint.remove();
  }, { signal });

  const tookOver = root.hasAttribute("data-wlp-solo");
  if (!tookOver) root.setAttribute("data-wlp-wait", "");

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
      video.addEventListener(type, (e) => e.stopPropagation(), { signal });
    }
    video.addEventListener("volumechange", () => {
      turnSoundOn();
      showHint();
    }, { signal });
    turnSoundOn();
    showHint();
    video.addEventListener("loadedmetadata", reportShape, { signal });
    reportShape();
    video.addEventListener("loadeddata", takeFirstStill, { signal });
    video.addEventListener("timeupdate", takeFirstStill, { signal });
    video.addEventListener("pause", onPause, { signal });
    if (tookOver) takeStill();
    else takeFirstStill();
  }

  // background.js gives the window this shape.
  function reportShape() {
    if (!video.videoWidth || !chrome.runtime?.id) return;
    chrome.runtime.sendMessage({ type: "private-shape", ratio: video.videoHeight / video.videoWidth }).catch(() => {});
  }

  // Only one video plays at a time, here, in the other private windows and in the pop-ups.
  // background.js passes the turn on: it holds this one when another starts.
  const FOCUS_SETTLES_MS = 120; // "Show all" brings all windows forward, one after the other
  // Kept in the page for the next copy. "resumes": it was playing when it was held, not paused
  // by the user.
  const HELD = "data-wlp-turn";
  const isHeld = () => root.hasAttribute(HELD);
  let pressedAt = 0;
  let resumedAt = 0;

  function onMessage(msg, _sender, reply) {
    if (msg?.type === "describe") return reply({ ...describe(), ...(msg.withStill && { still }) });
    if (msg?.type === "sound") return turnSoundOn();
    if (msg?.type !== "hold") return;
    if (!isHeld()) root.setAttribute(HELD, !video || !video.paused ? "resumes" : "paused");
    video?.pause();
  }
  chrome.runtime.onMessage.addListener(onMessage);
  document.addEventListener("play", (e) => {
    if (e.target !== video) return;
    if (isHeld() && !document.hasFocus()) return video.pause(); // Instagram's own code, not the user
    root.removeAttribute(HELD);
    reportState();
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ type: "private-playing" }).catch(() => {});
  }, onPage);
  // Going to a window that was held plays it. One the user paused stays paused.
  window.addEventListener("focus", () => setTimeout(() => {
    if (signal.aborted || root.getAttribute(HELD) !== "resumes" || !document.hasFocus()) return;
    resumedAt = performance.now();
    video?.play().catch(() => {});
  }, FOCUS_SETTLES_MS), { signal });
  window.addEventListener("pointerdown", () => (pressedAt = performance.now()), onPage);

  // Browsers allow sound only after a click. The click on the pop-up's button counts: Chrome
  // passes it along with extension messages, from WhatsApp's page through background.js to here.
  // If it doesn't arrive, a click on the video does it.
  // Instagram mutes the video again while it sets up. From the first press here, sound is yours.
  let touched = tookOver; // an earlier copy already saw to it
  for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => (touched = true), onPage);
  function turnSoundOn() {
    if (touched || !video?.muted || !navigator.userActivation.hasBeenActive) return;
    video.muted = false;
    if (video.volume === 0) video.volume = 1;
    if (!isHeld()) video.play().catch(() => {});
  }
  chrome.runtime.sendMessage({ type: "private-ready" }).catch(() => {});

  // ---------- for the pile on WhatsApp ----------

  // One still when the video starts, and one each time it stops. None in between: a picture that
  // changes while you look at the pile seems broken.
  const STILL_PX = 320;
  const BLACK = 16; // of 255. Many videos fade in from black, so the first still waits for a picture,
  const LATEST_S = 2; // but not for longer than this
  const PAUSE_SETTLES_MS = 150; // turning the sound on can stop a video for a moment
  let still = "";
  let hasFailed = false; // there won't be one

  const describe = () => ({
    title: document.title,
    playing: Boolean(video && !video.paused),
    ratio: video?.videoWidth ? video.videoHeight / video.videoWidth : undefined,
    hasFailed,
  });
  function reportState(more) {
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ type: "private-state", state: { ...describe(), ...more } }).catch(() => {});
  }

  function draw(longSide) {
    const scale = longSide / Math.max(video.videoWidth, video.videoHeight);
    const canvas = Object.assign(document.createElement("canvas"), {
      width: Math.max(1, video.videoWidth * scale),
      height: Math.max(1, video.videoHeight * scale),
    });
    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return { canvas, context };
  }
  function isBlack() {
    const { canvas, context } = draw(12);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
    return sum / (data.length * 0.75) < BLACK;
  }

  function takeStill(mayWait = false) {
    if (!video.videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    try {
      if (mayWait && isBlack()) return;
      still = draw(STILL_PX).canvas.toDataURL("image/jpeg", .75);
    } catch {
      hasFailed = true; // the browser doesn't let this video be drawn
    }
    reportState({ still });
  }
  function takeFirstStill() {
    if (!still && !hasFailed) takeStill(!video.paused && video.currentTime < LATEST_S);
  }
  function onPause() {
    setTimeout(() => signal.aborted || !video.paused || takeStill(), PAUSE_SETTLES_MS);
  }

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
  }, onPage);

  function check() {
    if (video?.isConnected) return;
    const next = document.querySelector("video");
    if (next) showOnly(next);
  }
  const observer = new MutationObserver(check);
  observer.observe(root, { childList: true, subtree: true });
  check();
  setTimeout(() => {
    if (video || signal.aborted) return;
    root.removeAttribute("data-wlp-wait");
    hasFailed = true;
    reportState();
  }, GIVE_UP_MS);
})();
