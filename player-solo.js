// Runs inside Instagram, X, Threads and Snapchat embeds in the pop-up. These embeds are whole
// posts (author, text, likes, buttons) with a video somewhere in them. Show only the video,
// with Chrome's own controls, and report posts that have none so the link opens in a tab.
(() => {
  if (location.ancestorOrigins[0] !== new URL(chrome.runtime.getURL("")).origin) return;

  const QUIET_MS = 900; // the post counts as loaded when nothing has changed for this long
  const GIVE_UP_MS = 20000;

  // Whether a post that is loaded but shows no video may still get one. Instagram and Threads
  // have the video's address in the page from the start. X adds the whole post at once.
  function mayHaveVideo() {
    if (location.hostname === "platform.twitter.com") return !document.querySelector("article");
    if (location.hostname === "www.snapchat.com") return true; // Spotlight is only videos
    return document.documentElement.innerHTML.includes(".mp4");
  }

  const root = document.documentElement;
  const startedAt = Date.now();
  let changedAt = startedAt;
  let video = null;
  root.setAttribute("data-wlp-wait", ""); // nothing shows until it's known what the post has

  function showOnly(next) {
    video = next;
    for (const el of document.querySelectorAll("[data-wlp-around]")) el.removeAttribute("data-wlp-around");
    for (let el = video.parentElement; el && el !== root; el = el.parentElement) {
      el.setAttribute("data-wlp-around", "");
    }
    video.setAttribute("data-wlp-video", "");
    video.controls = true;
    video.preload = "auto"; // a video waiting for its turn still shows its first frame and shape
    root.removeAttribute("data-wlp-wait");
    root.setAttribute("data-wlp-solo", "");
    // Chrome's controls handle the click. The post's own handler would undo it.
    for (const type of ["click", "dblclick", "pointerdown", "pointerup", "mousedown", "mouseup", "keydown"]) {
      video.addEventListener(type, (e) => e.stopPropagation());
    }
    // Chrome's controls ignore clicks on the picture while nothing of the video has loaded.
    video.addEventListener("click", ({ currentTarget: v }) => {
      if (v.paused && v.readyState === HTMLMediaElement.HAVE_NOTHING) v.play().catch(() => {});
    });
  }

  // The post may replace its video element, so keep looking after the first one.
  function check() {
    if (video?.isConnected) return;
    const next = document.querySelector("video");
    if (next) showOnly(next);
  }

  new MutationObserver(() => {
    changedAt = Date.now();
    check();
  }).observe(root, { childList: true, subtree: true });
  check();

  const timer = setInterval(() => {
    if (video) return clearInterval(timer);
    const now = Date.now();
    const loaded = document.readyState === "complete" && document.body.innerText.trim() && now - changedAt > QUIET_MS;
    const certain = loaded && !mayHaveVideo();
    if (!certain && now - startedAt < GIVE_UP_MS) return;
    clearInterval(timer);
    window.parent.postMessage({ type: "wlp:no-video", certain: Boolean(certain) }, location.ancestorOrigins[0]);
  }, 200);
})();
