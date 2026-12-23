// Runs inside embeds that load paused or muted: Facebook, Instagram, X, Threads and Snapchat.
// You already clicked the link, so start the video with sound. Also reports the video's shape,
// which the link doesn't tell, so the window can match it. Only acts in this extension's player
// page, never on videos embedded in other sites.
(() => {
  if (location.ancestorOrigins[0] !== new URL(chrome.runtime.getURL("")).origin) return;

  function reportShape() {
    const video = document.querySelector("video");
    if (!video?.videoWidth) return;
    const ratio = video.videoHeight / video.videoWidth;
    window.parent.postMessage({ type: "wlp:shape", ratio }, location.ancestorOrigins[0]);
  }
  // Media events don't bubble, but they can be captured.
  document.addEventListener("loadedmetadata", reportShape, true);
  reportShape();

  const TICK_MS = 150;
  let ticksLeft = 20000 / TICK_MS;
  const SETTLED_S = 0.5; // seconds played with sound before the site is done setting up

  const timer = setInterval(start, TICK_MS);
  const stop = () => clearInterval(timer);

  // Another pop-up is playing (player-sync.js). Wait for this one's turn.
  const isHeld = () => document.documentElement.hasAttribute("data-wlp-held");

  // From the first click or key press in the player, its controls are yours.
  for (const type of ["pointerdown", "keydown"]) {
    window.addEventListener(type, () => isHeld() || stop(), true);
  }
  window.addEventListener("message", (e) => {
    if (e.source === window.parent && e.data?.type === "wlp:click" && !isHeld()) stop();
  });

  // Facebook mutes the video again while it sets up, so repeat until it sticks.
  function start() {
    const video = document.querySelector("video");
    if (isHeld()) {
      if (video) video.muted = false;
      return;
    }
    if (--ticksLeft < 0) return stop();
    if (!video) return;
    if (!video.paused && !video.muted && video.currentTime > SETTLED_S) return stop();

    video.muted = false;
    if (!video.paused) return;
    video.play().catch((error) => {
      if (error.name !== "NotAllowedError") return; // still loading; the timer tries again
      // Chrome allows sound only after a click on the WhatsApp page. Play silently instead.
      stop();
      video.muted = true;
      video.play().catch(() => {});
    });
  }
})();
