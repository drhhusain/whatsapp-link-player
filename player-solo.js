// Runs inside Instagram, X, Threads and Snapchat embeds in the pop-up. These embeds are whole
// posts (author, text, likes, buttons) with a video somewhere in them. Show only the video,
// with Chrome's own controls, and report posts that have none so the link opens in a tab.
// A video that Instagram blocks outside Instagram shows its cover and the reason instead.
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

  // Instagram leaves the video out of the embed when copyright limits it to Instagram itself.
  // The page data says so, and the cover picture is still there.
  function blockedCover() {
    if (location.hostname !== "www.instagram.com" || document.readyState === "loading") return null;
    const page = document.documentElement.innerHTML;
    if (!/copyright_blocked\\*":\s*true/.test(page) || page.includes(".mp4")) return null;
    return document.querySelector("img.EmbeddedMediaImage");
  }

  const root = document.documentElement;
  const startedAt = Date.now();
  let changedAt = startedAt;
  let video = null;
  root.setAttribute("data-wlp-wait", ""); // nothing shows until it's known what the post has

  // Fills the window with this one element of the post.
  function fillWith(element) {
    for (const el of document.querySelectorAll("[data-wlp-around]")) el.removeAttribute("data-wlp-around");
    for (let el = element.parentElement; el && el !== root; el = el.parentElement) {
      el.setAttribute("data-wlp-around", "");
    }
    element.setAttribute("data-wlp-video", "");
    root.removeAttribute("data-wlp-wait");
    root.setAttribute("data-wlp-solo", "");
  }

  const report = (message) => window.parent.postMessage(message, location.ancestorOrigins[0]);
  // The video's height / width. The page data has it before any picture has loaded.
  function ratioOf(cover) {
    const [, height, width] = root.innerHTML.match(/dimensions\\*":\{\\*"height\\*":(\d+),\\*"width\\*":(\d+)/) || [];
    if (width > 0) return height / width;
    return cover.naturalWidth ? cover.naturalHeight / cover.naturalWidth : 0;
  }

  // content.js opens the video in a private window and closes this pop-up. If it can't, it asks
  // for the cover with the button.
  const OFFER_ANYWAY_MS = 4000;
  function reportBlocked(cover) {
    let isShown = false;
    const show = () => {
      if (!isShown) showBlocked(cover);
      isShown = true;
    };
    window.addEventListener("message", (e) => {
      if (e.source === window.parent && e.data === "wlp:offer") show();
    });
    setTimeout(show, OFFER_ANYWAY_MS);
    report({ type: "wlp:blocked", ratio: ratioOf(cover) });
  }

  function showBlocked(cover) {
    fillWith(cover);
    const notice = document.createElement("div");
    notice.setAttribute("data-wlp-notice", "");
    document.body.append(notice);

    let onButton = null;
    function say(text, button, hint, action) {
      const parts = [["p", text], ["button", button], ["small", hint]].map(([tag, textContent]) =>
        Object.assign(document.createElement(tag), { textContent }));
      notice.replaceChildren(...parts);
      onButton = action;
    }
    say("Instagram doesn't let this video play on other sites.", "Watch in a private window",
      "No account needed. Not saved in your browser history.", () =>
        report({ type: "wlp:watch-private", ratio: ratioOf(cover) }));
    // content.js answers this when the browser doesn't let the extension into private windows.
    window.addEventListener("message", (e) => {
      if (e.source !== window.parent || e.data !== "wlp:private-off") return;
      say(`To watch it here, turn on “${globalThis.__wlp.privateSwitchName()}” for Link Player. You do this only once.`,
        "Open browser settings", "Then click the link in the chat again.",
        () => report({ type: "wlp:browser-settings" }));
    });
    // The cover is a link to Instagram, so only the button does something.
    window.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.isTrusted && e.target.closest?.("[data-wlp-notice] button")) onButton();
    }, true);
    const reportShape = () => ratioOf(cover) && report({ type: "wlp:shape", ratio: ratioOf(cover) });
    cover.addEventListener("load", reportShape);
    reportShape();
  }

  function showOnly(next) {
    video = next;
    fillWith(video);
    video.controls = true;
    video.preload = "auto"; // a video waiting for its turn still shows its first frame and shape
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
    const cover = blockedCover();
    if (cover) {
      clearInterval(timer);
      return reportBlocked(cover);
    }
    const now = Date.now();
    const loaded = document.readyState === "complete" && document.body.innerText.trim() && now - changedAt > QUIET_MS;
    const certain = loaded && !mayHaveVideo();
    if (!certain && now - startedAt < GIVE_UP_MS) return;
    clearInterval(timer);
    window.parent.postMessage({ type: "wlp:no-video", certain: Boolean(certain) }, location.ancestorOrigins[0]);
  }, 200);
})();
