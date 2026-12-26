// The open private windows, on WhatsApp Web. Windows get lost behind others, unlike the pop-ups.
// A small pile of stills shows that they are there. Pointing at it spreads the same stills out
// into a tray, to go to a window or close it. content.js creates it.
(() => {
  const PILE = { width: 56, height: 60 }; // the room its top still may take
  // How the first ones lie in the pile. The rest are hidden under them.
  const LIES = [{ x: 0, y: 0, turn: 0 }, { x: -6, y: 1, turn: -8 }, { x: 6, y: 2, turn: 7 }];
  // In the tray they lie a little askew too, wide ones less, as their ends would stick out.
  const TILTS = [1.8, -2, 1.3, -1.5, 2.1, -1.2];
  const TILT_WIDTH = 100;
  const STILL_HEIGHTS = [148, 120, 96, 72, 56]; // the largest that fits the screen
  const TRAY_WIDTH = 440;
  const EDGE = 14; // from the tray's edge to the stills
  const GAP = 12;
  const HAZE = 22; // how far the tray's background reaches past it, fading
  const BUTTONS_HEIGHT = 42; // the strip above the stills. The tray grows up by this, not only down
  const RIGHT_PX = 20;
  const BELOW_HEADER_PX = 16;
  const ABOVE_MESSAGE_BOX_PX = 90;

  const OPENS_MS = 90; // passing over it isn't pointing at it
  const CLOSES_MS = 300; // a slip off the edge isn't leaving
  const LEAVE_MS = 220;
  const NUDGE_EVERY_MS = 10000;

  const CSS = `
    :host { all: initial; }
    .place {
      position: fixed; right: ${RIGHT_PX}px; z-index: 2147483000; width: 0; height: 0;
      font: 13px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #e8eaed; -webkit-font-smoothing: antialiased; user-select: none;
      --spring: cubic-bezier(.25,1.25,.4,1); --settle: cubic-bezier(.3,.8,.3,1);
      --tint: rgba(255,255,255,.14); --shine: rgba(255,255,255,.42); --glass: blur(15px) saturate(1.9) brightness(.97);
      --paper: #fff; --shade: rgba(0,0,0,.35); --shade-open: rgba(0,0,0,.22);
      --blank: linear-gradient(160deg, #e3e7ea, #cfd5da); --gleam: rgba(255,255,255,.75);
      --badge: #17191c; --badge-text: #fff; --button: rgba(66,70,77,.8); --button-hover: rgba(48,51,57,.95);
    }
    /* On a dark chat light would glow, so the glass darkens it instead, and the photos' edges are
       the grey of WhatsApp's own bubbles. */
    .place.dark {
      --tint: rgba(20,30,37,.18); --shine: rgba(255,255,255,.11); --glass: blur(15px) saturate(1.8) brightness(.92);
      --paper: #3a474f; --shade: rgba(0,0,0,.6); --shade-open: rgba(0,0,0,.5);
      --blank: linear-gradient(160deg, #2b3840, #202b32); --gleam: rgba(255,255,255,.13);
      --badge: #e9edef; --badge-text: #111b21; --button: #2a373f; --button-hover: #3a4850;
    }
    .place.leaving { opacity: 0; transition: opacity ${LEAVE_MS}ms; pointer-events: none; }
    button { all: unset; box-sizing: border-box; cursor: pointer; }
    button:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 2px; }

    /* ---------- the pile ---------- */
    .pile { position: absolute; right: 0; top: 0; width: ${PILE.width}px; height: ${PILE.height}px; border-radius: 10px; z-index: 30; }
    .place.open .pile { pointer-events: none; }
    .count {
      position: absolute; right: -7px; top: -7px; box-sizing: border-box; min-width: 20px; height: 20px; padding: 0 6px;
      border-radius: 10px; background: var(--badge); color: var(--badge-text); box-shadow: 0 0 0 2px var(--paper); font-size: 11px; font-weight: 700;
      line-height: 20px; text-align: center; font-variant-numeric: tabular-nums; transition: opacity 120ms, transform 200ms var(--spring);
    }
    .place.open .count, .count.single { opacity: 0; transform: scale(.4); }

    /* It moves only when there's a reason: once when a window opens, and once when you come back
       to WhatsApp, which is when you may be looking for it. */
    .place.nudged:not(.open) { animation: wlp-nudge 700ms ease-in-out; }
    @keyframes wlp-nudge { 25% { transform: translateY(-5px) rotate(-2deg); } 55% { transform: translateY(1px) rotate(1.5deg); } 80% { transform: translateY(-1px); } }
    .ring { position: absolute; right: 0; top: 0; width: ${PILE.width}px; height: ${PILE.height}px; border-radius: 14px; background: #25d366; opacity: 0; pointer-events: none; }
    .place.arrived:not(.open) .ring { animation: wlp-ring 900ms ease-out 160ms; }
    @keyframes wlp-ring { 0% { opacity: .5; transform: scale(.9); } 100% { opacity: 0; transform: scale(1.6); } }

    /* ---------- the stills, in the pile and in the tray ---------- */
    .item {
      position: absolute; right: 0; top: 0; pointer-events: none; will-change: transform;
      transform: translate(var(--x), var(--y)) rotate(var(--turn)) scale(var(--scale));
      transition: transform 300ms var(--settle), opacity 200ms;
    }
    .place.open .item { pointer-events: auto; transition: transform 440ms var(--spring) calc(var(--i) * 22ms), opacity 160ms; }
    .item.under { opacity: 0; }
    .item.going, .place.open .item.going { opacity: 0; scale: .7; pointer-events: none; transition: opacity 160ms, scale 160ms; }
    .item.new { animation: wlp-drop 460ms var(--spring); }
    @keyframes wlp-drop { from { opacity: 0; scale: 1.7; } }
    .show {
      position: relative; display: grid; place-items: center; width: 100%; height: 100%; overflow: hidden; background: var(--blank);
      border-radius: calc(7px / var(--scale)); box-shadow: 0 0 0 calc(2px / var(--scale)) var(--paper), 0 calc(4px / var(--scale)) calc(14px / var(--scale)) var(--shade);
      transition: border-radius 300ms, box-shadow 200ms;
    }
    .place.open .show { border-radius: 10px; box-shadow: 0 0 0 2px var(--paper), 0 3px 10px var(--shade-open); }
    /* The one pointed at straightens up. */
    .place.open .item:is(:hover, :focus-within) { --turn: 0deg !important; transition: transform 220ms var(--settle); }
    .show img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: transform 240ms var(--settle), opacity 260ms; }
    .show:hover img { transform: scale(1.06); }
    /* Until its picture is there: quiet glass, with light passing over it now and then. */
    .show::before {
      content: ""; position: absolute; inset: 0; transform: translateX(-100%); animation: wlp-shine 2s ease-in-out infinite;
      background: linear-gradient(105deg, transparent 30%, var(--gleam) 50%, transparent 70%);
    }
    @keyframes wlp-shine { 60%, 100% { transform: translateX(100%); } }
    .item:is(.pictured, .failed) .show::before { animation: none; }
    .show img { opacity: 0; }
    .item.pictured .show img { opacity: 1; }
    .show::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }
    /* Green means playing, here and in the pile. */
    .item.playing .show { box-shadow: 0 0 0 calc(2px / var(--scale)) #25d366, 0 calc(4px / var(--scale)) calc(14px / var(--scale)) var(--shade); }
    .place.open .item.playing .show { box-shadow: 0 0 0 2.5px #25d366, 0 3px 10px var(--shade-open); }
    .title {
      position: absolute; inset: auto 0 0; padding: 22px 8px 7px; background: linear-gradient(transparent, rgba(0,0,0,.85));
      color: #fff; font-size: 11px; line-height: 14px; opacity: 0; transition: opacity 140ms;
    }
    .title span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
    .place.open .show:is(:hover, :focus-visible) .title { opacity: 1; }
    /* On the left: the pointer comes from the pile, at the right, and must not land on it. */
    .close {
      position: absolute; left: 5px; top: 5px; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center;
      background: rgba(0,0,0,.6); color: #fff; opacity: 0; transition: background-color 120ms, opacity 160ms;
    }
    .place.open .close { opacity: 1; transition-delay: 0ms, 160ms; }
    .close:hover { background: #c5221f; }
    .close svg { width: 12px; height: 12px; }

    /* ---------- the tray behind them ---------- */
    .tray {
      position: absolute; right: 0; top: var(--up); transform-origin: calc(100% - 28px) calc(30px - var(--up));
      transition: transform 380ms var(--spring), width 260ms var(--settle), height 260ms var(--settle), top 260ms var(--settle), visibility 0s;
    }
    .place:not(.open) .tray { transform: scale(.25); visibility: hidden; pointer-events: none; transition: transform 260ms var(--settle), visibility 0s 260ms; }
    /* Glass that lifts the stills off the chat: the chat's colors come through, so the tint must
       stay thin, with light falling on it from above. It has no edge: it reaches past the tray and
       fades out, except at the right, where the window ends. It appears by its own opacity, as the
       tray's would switch the blur off. */
    .tray::before {
      content: ""; position: absolute; inset: -${HAZE}px -${RIGHT_PX}px -${HAZE}px -${HAZE}px; pointer-events: none;
      background: linear-gradient(160deg, var(--shine), transparent 45%), var(--tint); backdrop-filter: var(--glass);
      --fade: transparent, rgba(0,0,0,.12) ${HAZE * 0.4}px, rgba(0,0,0,.5) ${HAZE * 0.9}px, rgba(0,0,0,.88) ${HAZE * 1.4}px, #000 ${HAZE * 1.8}px;
      mask: linear-gradient(to right, var(--fade)), linear-gradient(to bottom, var(--fade)), linear-gradient(to top, var(--fade));
      mask-composite: intersect; transition: opacity 140ms;
    }
    .place:not(.open) .tray::before, .place:not(.open) .all { opacity: 0; }
    .all { position: absolute; inset: ${EDGE}px ${EDGE}px auto; display: flex; flex-direction: row-reverse; justify-content: space-between; transition: opacity 140ms; }
    .all[hidden] { display: none; }
    .all button { height: 28px; padding: 0 12px; border-radius: 14px; line-height: 28px; font-weight: 600; font-size: 12px; background: var(--button); color: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.16); transition: background-color 140ms, transform 220ms var(--settle); }
    /* The pointer comes from the pile, at the right, so closing everything is at the left. */
    .all .show-all { transform: rotate(2deg); }
    .all .close-all { transform: rotate(-2deg); }
    .all button:is(:hover, :focus-visible) { transform: none; background: var(--button-hover); }
    .all .close-all:hover { background: #c5221f; }

    @media (prefers-reduced-motion: reduce) {
      .place, .ring, .item, .show::before { animation: none !important; }
      .item, .place.open .item, .tray, .place:not(.open) .tray, .tray::before, .show, .show img, .count { transition: opacity 120ms; }
    }
  `;

  const { UI } = globalThis.__wlp;

  // `ask` sends a message to background.js and gives its answer.
  function createPrivateStack(ask) {
    let host = null; // in the page only while a private window is open
    let count = 0;
    let timer = 0;
    let nudgedAt = 0;
    let shapes = []; // of the listed windows, newest first: { item, ratio }
    const items = new Map(); // tab id -> its element
    const states = new Map(); // tab id -> { title, playing, ratio, still, hasFailed }, as last reported
    const $ = (selector) => host.shadowRoot.querySelector(selector);
    const isOpen = () => $(".place").classList.contains("open");

    function add() {
      host = document.createElement("div");
      host.className = "wlp-private";
      host.attachShadow({ mode: "open" }).innerHTML = `
        <style>${CSS}</style>
        <div class="place">
          <div class="ring"></div>
          <div class="tray"><div class="all">
            <button class="show-all" type="button">Show all</button>
            <button class="close-all" type="button">Close all</button>
          </div></div>
          <div class="items" role="group" aria-label="Private windows"></div>
          <button class="pile" type="button" aria-expanded="false"><span class="count"></span></button>
        </div>`;
      const wrap = $(".place");
      wrap.addEventListener("pointerdown", (e) => e.preventDefault()); // typing stays in the chat
      wrap.addEventListener("pointerover", () => setOpen(true, OPENS_MS));
      wrap.addEventListener("pointerleave", () => setOpen(false, CLOSES_MS));
      wrap.addEventListener("focusin", (e) => e.target.matches(":focus-visible") && setOpen(true));
      wrap.addEventListener("focusout", (e) => wrap.contains(e.relatedTarget) || setOpen(false, CLOSES_MS));
      wrap.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || !isOpen()) return;
        e.stopPropagation();
        setOpen(false);
      });
      // One window: there's nothing to choose.
      $(".pile").addEventListener("click", () => (count === 1 ? show() : setOpen(true)));
      $(".show-all").addEventListener("click", () => show());
      $(".close-all").addEventListener("click", () => {
        for (const item of items.values()) item.classList.add("going");
        ask({ type: "private-close" });
      });
      document.documentElement.append(host);
      layOut();
      window.addEventListener("resize", layOut);
      window.addEventListener("focus", onReturn);
    }

    function remove() {
      if (!host) return;
      const leaving = host;
      $(".place").classList.add("leaving");
      setTimeout(() => leaving.remove(), LEAVE_MS);
      window.removeEventListener("resize", layOut);
      window.removeEventListener("focus", onReturn);
      clearTimeout(timer);
      items.clear();
      states.clear();
      shapes = [];
      host = null;
      count = 0;
    }

    function setOpen(open, delay = 0) {
      clearTimeout(timer);
      if (!host || isOpen() === open) return;
      if (delay) {
        timer = setTimeout(() => setOpen(open), delay);
        return;
      }
      $(".place").classList.toggle("open", open);
      $(".pile").setAttribute("aria-expanded", String(open));
      layOut();
    }

    // Plays an animation once.
    function once(name) {
      const { classList } = $(".place");
      classList.remove(name);
      void $(".place").offsetWidth;
      classList.add(name);
    }

    function onReturn() {
      if (Date.now() - nudgedAt < NUDGE_EVERY_MS) return;
      nudgedAt = Date.now();
      once("nudged");
    }

    // One window, or all of them. They cover the tray, which would still be open on return.
    function show(tabId) {
      setOpen(false);
      ask({ type: "private-show", tabId });
    }

    // ---------- where everything goes ----------

    // WhatsApp has its own theme setting, so the system's doesn't tell. The chat's name does: it's
    // light on the dark theme. Backgrounds don't, as they can be transparent.
    function isDark() {
      const name = document.querySelector('#main header span[dir="auto"], #side span[dir="auto"]');
      const rgb = name && getComputedStyle(name).color.match(/^rgba?\((\d+), (\d+), (\d+)/);
      if (!rgb) return document.body.classList.contains("dark");
      return 0.3 * rgb[1] + 0.6 * rgb[2] + 0.1 * rgb[3] > 128;
    }

    // Rows from the right, so that the pile's top still hardly moves.
    function inRows(height, room) {
      let x = 0;
      let y = 0;
      let width = 0;
      const spots = shapes.map(({ ratio }) => {
        const w = Math.round(height / ratio);
        if (x && x + w > room) {
          x = 0;
          y += height + GAP;
        }
        const spot = { x, y, w };
        x += w + GAP;
        width = Math.max(width, x - GAP);
        return spot;
      });
      return { spots, width, height: y + height, still: height };
    }

    function layOut() {
      if (!host) return;
      // Under the chat's header, clear of its buttons and of the message box, with room above
      // the pile for the tray's buttons. Also with one window, or the pile would jump at the second.
      const header = document.querySelector("#main header")?.getBoundingClientRect();
      const top = (header?.bottom || 60) + BELOW_HEADER_PX + BUTTONS_HEIGHT;
      $(".place").style.top = `${top}px`;
      $(".place").classList.toggle("dark", isDark());
      const buttons = shapes.length > 1 ? BUTTONS_HEIGHT : 0;
      const room = {
        width: Math.min(TRAY_WIDTH, window.innerWidth - 2 * RIGHT_PX) - 2 * EDGE,
        height: window.innerHeight - top - ABOVE_MESSAGE_BOX_PX - 2 * EDGE,
      };
      const tries = STILL_HEIGHTS.map((h) => inRows(h, room.width));
      const rows = tries.find((r) => r.height <= room.height) || tries.at(-1);

      $(".all").hidden = !buttons;
      // Never narrower than its two buttons.
      const inner = Math.max(rows.width, buttons ? 174 : 0);
      $(".tray").style.setProperty("--up", `${-buttons}px`);
      $(".tray").style.width = `${inner + 2 * EDGE}px`;
      $(".tray").style.height = `${rows.height + buttons + 2 * EDGE}px`;

      const open = isOpen();
      shapes.forEach(({ item }, i) => {
        const { x, y, w } = rows.spots[i];
        const h = rows.still;
        const lie = LIES[i] || LIES[0];
        const scale = open ? 1 : Math.min(PILE.width / w, PILE.height / h);
        const at = open
          ? { x: -EDGE - x, y: EDGE + y, turn: TILTS[i % TILTS.length] * Math.min(1, TILT_WIDTH / w) }
          : { x: (w - PILE.width) / 2 + lie.x, y: (PILE.height - h) / 2 + lie.y, turn: lie.turn };
        Object.assign(item.style, { width: `${w}px`, height: `${h}px`, zIndex: 20 - Math.min(i, 19) });
        item.style.setProperty("--x", `${at.x}px`);
        item.style.setProperty("--y", `${at.y}px`);
        item.style.setProperty("--turn", `${at.turn}deg`);
        item.style.setProperty("--scale", scale);
        item.style.setProperty("--i", i);
        item.classList.toggle("under", !open && i >= LIES.length);
      });
    }

    // ---------- what's in it ----------

    async function refresh() {
      if (!host) return;
      const stills = [...states].filter(([, state]) => state.still).map(([tabId]) => tabId);
      const list = await ask({ type: "private-list", stills });
      if (!host || !list) return;
      for (const [tabId, item] of items) {
        if (list.some((w) => w.tabId === tabId)) continue;
        item.remove();
        items.delete(tabId);
        states.delete(tabId);
      }
      list.forEach(({ tabId, ...state }, i) => {
        if (!items.has(tabId)) items.set(tabId, createItem(tabId));
        const there = $(".items").children[i]; // Tab goes through them in the order they're seen
        if (there !== items.get(tabId)) $(".items").insertBefore(items.get(tabId), there || null);
        setState(tabId, { ...state, ...states.get(tabId) }); // what a window reported meanwhile is newer
      });
      shapes = list.map(({ tabId }) => items.get(tabId)).map((item) => ({ item, ratio: item.ratio || 16 / 9 }));
      layOut();
    }

    // A window reports this by itself, maybe before the list has it.
    function setState(tabId, state) {
      if (!host) return;
      const before = states.get(tabId);
      states.set(tabId, { ...before, ...state });
      const item = items.get(tabId);
      if (!item) return;
      const { title, playing, ratio, still, hasFailed } = states.get(tabId);
      item.classList.toggle("playing", Boolean(playing));
      item.classList.toggle("failed", Boolean(hasFailed && !still));
      item.querySelector(".title span").textContent = title;
      item.querySelector(".show").setAttribute("aria-label", `Show ${title || "video"}`);
      if (still && item.still !== still) showStill(item, still);
      const shape = shapes.find((s) => s.item === item);
      if (ratio) item.ratio = Math.min(Math.max(ratio, 0.5), 2);
      if (!shape || !item.ratio || shape.ratio === item.ratio) return;
      shape.ratio = item.ratio;
      layOut();
    }

    // Only once it's decoded, or there'd be a blank moment between two pictures.
    async function showStill(item, still) {
      item.still = still;
      const img = item.querySelector("img");
      const next = Object.assign(new Image(), { src: still, alt: "" });
      await next.decode().catch(() => {});
      if (item.still !== still) return;
      img.src = still;
      item.classList.add("pictured");
    }

    function createItem(tabId) {
      const item = document.createElement("div");
      item.className = "item new";
      item.innerHTML = `
        <button class="show" type="button"><img alt=""><span class="title"><span></span></span></button>
        <button class="close" type="button" aria-label="Close this window" title="Close">${UI.close}</button>`;
      item.addEventListener("animationend", () => item.classList.remove("new"));
      item.querySelector(".show").addEventListener("click", () => show(tabId));
      item.querySelector(".close").addEventListener("click", () => {
        item.classList.add("going");
        ask({ type: "private-close", tabId });
      });
      return item;
    }

    function setCount(next) {
      if (next === count) return;
      if (!next) return remove();
      const more = next > count;
      count = next;
      if (!host) add();
      const text = count === 1 ? "1 private window open" : `${count} private windows open`;
      $(".count").textContent = count;
      $(".count").classList.toggle("single", count === 1);
      $(".pile").setAttribute("aria-label", text);
      refresh();
      if (more) once("arrived");
    }

    return { setCount, setState, remove };
  }

  globalThis.__wlp = Object.assign(globalThis.__wlp || {}, { createPrivateStack });
})();
