// Runs in WhatsApp's own page world. Some links (link preview cards, for example) are
// opened by WhatsApp calling window.open instead of through a plain <a> click, which the
// content script cannot see. This wraps window.open and offers every call to content.js.
(() => {
  // The extension can attach to the same page again (see background.js); wrap only once.
  if (window.__wlpHooked) return;
  window.__wlpHooked = true;

  const originalOpen = window.open;

  window.open = function (url, ...rest) {
    try {
      const href = new URL(String(url), location.href).href;
      // content.js cancels the event when it plays the link. If it isn't there to answer,
      // the link opens normally instead of disappearing.
      // A string detail crosses from the page world to the content-script world reliably.
      const event = new CustomEvent("wlp:open", {
        cancelable: true,
        detail: JSON.stringify({ url: href }),
      });
      if (!document.dispatchEvent(event)) return null;
    } catch {
      // Never break WhatsApp's own link opening.
    }
    return originalOpen.call(this, url, ...rest);
  };
})();
// Every window WhatsApp opens passes through here, so Chrome lists WhatsApp's own policy notices
// under this extension. This name keeps them off its error page (see insert-node.js).
//# sourceURL=link-player-page-hook
