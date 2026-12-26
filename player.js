// Extension page framed by content.js for players WhatsApp's CSP blocks (everything except
// YouTube). Frames only known player URLs, so other pages cannot use it to
// frame arbitrary sites.
(() => {
  const raw = new URLSearchParams(location.search).get("src");
  let url = null;
  try {
    url = new URL(raw);
  } catch {
    // fall through to the error message
  }

  if (url && globalThis.__wlp.isPlayerUrl(url.href)) {
    const frame = document.createElement("iframe");
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.src = url.href;
    document.body.appendChild(frame);
    // Relay between content.js and the player's scripts (player-*.js).
    const FROM_PLAYER = [
      "wlp:ready", "wlp:playing", "wlp:press", "wlp:clicked", "wlp:escape", "wlp:hover", "wlp:shape", "wlp:no-video",
      "wlp:blocked", "wlp:watch-private", "wlp:browser-settings",
    ];
    const TO_PLAYER = ["wlp:pause", "wlp:play", "wlp:pointer-outside", "wlp:drag-over", "wlp:offer", "wlp:private-off"];
    window.addEventListener("message", (e) => {
      if (e.source === window.parent && TO_PLAYER.includes(e.data)) {
        frame.contentWindow.postMessage(e.data, "*"); // "*": see content.js
      } else if (e.source === frame.contentWindow && FROM_PLAYER.includes(e.data?.type)) {
        window.parent.postMessage(e.data, "https://web.whatsapp.com");
      }
    });
  } else {
    const p = document.createElement("p");
    p.textContent = "This link can't be played here.";
    document.body.appendChild(p);
  }
})();
