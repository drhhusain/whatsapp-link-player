// Runs inside every embedded player in the pop-ups. While you point at the picture, content.js
// keeps a clear layer (the surface) over it, so that WhatsApp's page itself gets the mouse and
// can move the pop-up smoothly. This script is the player's side of that layer: it tells where
// the buttons and sliders are, so that the layer lets the mouse through there, passes hovering
// on to the site's player, and plays or pauses when the picture is clicked.
(() => {
  // YouTube sits directly in WhatsApp's page, the others in this extension's player page.
  const extension = new URL(chrome.runtime.getURL("")).origin;
  const parentOrigin = location.ancestorOrigins[0];
  if (!["https://web.whatsapp.com", extension].includes(parentOrigin)) return;

  const SLIDERS = '[role="slider"], input[type="range"]';
  const CONTROLS =
    `${SLIDERS}, button, a[href], input, select, [role="button"], [role^="menu"], [role="dialog"], [role="listbox"], [role="option"], [role="switch"]`;

  const root = document.documentElement;
  const report = (message) => window.parent.postMessage({ type: "wlp:surface", ...message }, parentOrigin);

  function elementAt(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }

  const contains = (r, x, y, margin = 0) =>
    x >= r.left && x <= r.right && y >= r.top - margin && y <= r.bottom + margin;

  // The big play button in the middle, or a button as large as the picture, counts as picture.
  function isPicture(el) {
    const r = el.getBoundingClientRect();
    const large = r.width * r.height > window.innerWidth * window.innerHeight * 0.4;
    return large || contains(r, window.innerWidth / 2, window.innerHeight / 2);
  }

  // Chrome's own video controls are closed to scripts: a progress bar along the bottom, buttons
  // above it.
  const nativeControlsTop = () => window.innerHeight - (window.innerHeight > 200 ? 75 : 40);

  // The button or slider at this point, or null for the picture. `true` means Chrome's own.
  function controlAt(x, y) {
    const el = elementAt(x, y);
    if (!el) return null;
    if (el instanceof HTMLVideoElement && el.controls) {
      return y > nativeControlsTop() || null;
    }
    for (let e = el; e; e = e.parentElement ?? e.getRootNode().host) {
      if (e.matches(CONTROLS)) return isPicture(e) ? null : e;
    }
    // A slider's touch area can be a separate element laid over it.
    return [...document.querySelectorAll(SLIDERS)].find((s) => {
      const r = s.getBoundingClientRect();
      return r.width && contains(r, x, y, 6);
    }) ?? null;
  }

  function controlsIn(tree) {
    return [...tree.querySelectorAll("*")].flatMap((el) => [
      ...(el.matches(CONTROLS) ? [el] : []),
      ...(el.shadowRoot ? controlsIn(el.shadowRoot) : []),
    ]);
  }
  // Where the controls are, as [left, top, right, bottom]. Known before the pointer gets there,
  // so a quick press on one isn't taken for a press on the picture.
  let lastAreas = "";
  function reportAreas() {
    const areas = document.querySelector("video")?.controls
      ? [[0, nativeControlsTop(), window.innerWidth, window.innerHeight]]
      : controlsIn(document)
        .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !isPicture(el))
        .map((el) => [el.getBoundingClientRect(), el.matches(SLIDERS) ? 6 : 0])
        .filter(([r]) => r.width && r.height)
        .map(([r, margin]) => [r.left, r.top - margin, r.right, r.bottom + margin].map(Math.round));
    const now = JSON.stringify(areas);
    if (now !== lastAreas) report({ areas });
    lastAreas = now;
  }
  let areasTimer = 0;
  function updateAreas() {
    areasTimer ||= setTimeout(() => {
      areasTimer = 0;
      reportAreas();
    }, 100);
  }

  // The site's player doesn't see the mouse through the surface, so tell it, or it wouldn't show
  // its controls. Players ignore moves that go nowhere, hence the position and distance.
  let pointer = { el: null, x: 0, y: 0 };
  function pretend(types, el, x, y) {
    for (const type of types) {
      const Type = type.startsWith("pointer") ? PointerEvent : MouseEvent;
      el.dispatchEvent(new Type(type, {
        bubbles: !/enter|leave/.test(type), composed: true, cancelable: true,
        clientX: x, clientY: y, screenX: x, screenY: y,
        movementX: Math.round(x - pointer.x) || 1, movementY: Math.round(y - pointer.y),
        ...(Type === PointerEvent && { pointerId: 1, pointerType: "mouse", isPrimary: true }),
      }));
    }
  }
  function pretendMove(x, y) {
    const el = elementAt(x, y);
    if (!el) return;
    if (el !== pointer.el) pretend(["pointerover", "pointerenter", "mouseover", "mouseenter"], el, x, y);
    pretend(["pointermove", "mousemove"], el, x, y);
    pointer = { el, x, y };
  }
  function pretendLeave() {
    if (pointer.el) pretend(["pointerout", "pointerleave", "mouseout", "mouseleave"], pointer.el, -1, -1);
    pointer.el = null;
  }

  function click(x, y) {
    const control = controlAt(x, y);
    if (control instanceof Element) return control.click();
    const video = document.querySelector("video");
    if (!video?.currentSrc) return elementAt(x, y)?.click(); // not started: the site's play button
    if (!video.paused) return video.pause();
    root.removeAttribute("data-wlp-held"); // this pop-up's turn (player-sync.js)
    video.play().catch(() => {});
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window.parent) return;
    if (e.data === "wlp:pointer-outside") return pretendLeave();
    const { type, x, y } = e.data ?? {};
    if (type === "wlp:click") click(x, y);
    if (type !== "wlp:point") return;
    pretendMove(x, y);
    updateAreas();
    if (controlAt(x, y)) report({ open: true });
  });

  // Real events arrive only while the surface is open.
  window.addEventListener("pointermove", (e) => {
    if (!e.isTrusted || e.buttons || document.fullscreenElement) return;
    updateAreas();
    if (!controlAt(e.clientX, e.clientY)) report({ open: false });
  }, true);
})();
