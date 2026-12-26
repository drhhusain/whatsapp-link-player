// Content script on web.whatsapp.com: records the links you open and plays supported
// videos in floating, movable, resizable windows instead of new tabs.
(() => {
  // Allowed in private windows, the extension only opens blocked videos there (background.js).
  if (chrome.extension.inIncognitoContext) return;

  const { toEmbed, readSettings, insertNode, createPrivateStack, BRANDS, UI } = globalThis.__wlp;
  const DEDUPE_MS = 1500;

  let settings = readSettings({});
  let lastLogged = { url: "", at: 0 };

  // ---------- one live copy per page ----------

  // When the extension restarts (update, reload, off and on), Chrome cuts this copy off
  // from it, and background.js attaches a new copy to the same page. Only one may act.
  const listeners = new AbortController();

  function detach() {
    listeners.abort();
    closeAll();
    privateStack.remove();
    if (!chrome.runtime?.id) return; // cut off: Chrome already dropped the ones below
    chrome.storage.onChanged.removeListener(onStorageChanged);
    chrome.runtime.onMessage.removeListener(onMessage);
  }

  // False once this copy is cut off. It then steps aside, so links open normally.
  function isAttached() {
    if (chrome.runtime?.id) return true;
    detach();
    return false;
  }

  document.dispatchEvent(new CustomEvent("wlp:takeover")); // retires an earlier copy
  document.addEventListener("wlp:takeover", detach, { signal: listeners.signal });

  // ---------- settings ----------

  const loadSettings = () =>
    chrome.storage.local.get(["settings", "enabled"], (stored) => {
      settings = readSettings(stored);
    });
  function onStorageChanged(changes, area) {
    if (area === "local" && (changes.settings || changes.enabled)) loadSettings();
  }
  loadSettings();
  chrome.storage.onChanged.addListener(onStorageChanged);

  // The pop-up plays this link, if it's a supported video and that site is switched on.
  function playable(url) {
    if (!settings.enabled) return null;
    const embed = toEmbed(url);
    return embed && settings.sites[embed.provider] !== false ? embed : null;
  }

  // ---------- history ----------

  function currentChatName() {
    const el = document.querySelector('#main header span[dir="auto"]');
    return el ? el.textContent.trim().slice(0, 120) : "";
  }

  function logLink(url, played, provider) {
    const now = Date.now();
    // An <a> click and WhatsApp's window.open can both report the same link.
    if (lastLogged.url === url && now - lastLogged.at < DEDUPE_MS) return;
    lastLogged = { url, at: now };
    if (!settings.keepHistory) return;

    // background.js stores it and adds the video title once it has it.
    const entry = { id: `${now}-${Math.random().toString(36).slice(2, 8)}`, chat: currentChatName(), at: now, played };
    entry.provider = provider || toEmbed(url)?.provider || null;
    chrome.runtime.sendMessage({ type: "log", url, entry }).catch(() => {});
  }

  // ---------- link interception ----------

  // Links to other websites. Not WhatsApp's own windows (calls, for example) or blank pages.
  function isWebLink(href) {
    try {
      const { protocol, origin } = new URL(href, location.href);
      return /^https?:$/.test(protocol) && origin !== location.origin;
    } catch {
      return false;
    }
  }

  // Capture phase on window runs before WhatsApp's own click handlers.
  window.addEventListener(
    "click",
    (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!a) return;
      if (!isWebLink(a.href) || !isAttached()) return;

      const embed = playable(a.href);
      logLink(a.href, Boolean(embed));
      if (embed) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openPlayer(embed, a.href);
      }
    },
    { capture: true, signal: listeners.signal }
  );

  // Links WhatsApp opens through window.open (reported by page-hook.js).
  document.addEventListener("wlp:open", (e) => {
    let detail;
    try {
      detail = JSON.parse(e.detail);
    } catch {
      return;
    }
    if (!isWebLink(detail.url) || !isAttached()) return;
    const embed = playable(detail.url);
    logLink(detail.url, Boolean(embed));
    if (embed) {
      e.preventDefault(); // tells page-hook.js the link is handled
      openPlayer(embed, detail.url);
    }
  }, { signal: listeners.signal });

  function onMessage(msg, _sender, reply) {
    if (msg?.type === "ping") reply(true); // background.js checks this copy is alive
    if (msg?.type === "private-ready" && navigator.userActivation.isActive) {
      chrome.runtime.sendMessage({ type: "private-click", tabId: msg.tabId }).catch(() => {});
    }
    if (msg?.type === "hold") holdAll(); // a video in a private window started
    if (msg?.type === "private-state") privateStack.setState(msg.tabId, msg.state);
    if (msg?.type === "private-windows") privateStack.setCount(msg.count);
    // "Play" from the history panel.
    if (msg?.type !== "play" || typeof msg.url !== "string") return;
    const embed = toEmbed(msg.url);
    if (embed) openPlayer(embed, msg.url);
  }
  chrome.runtime.onMessage.addListener(onMessage);

  // ---------- private windows ----------

  const privateStack = createPrivateStack(async (message) => {
    if (isAttached()) return chrome.runtime.sendMessage(message).catch(() => null);
  });
  chrome.runtime.sendMessage({ type: "private-count" }, (count) => {
    if (!chrome.runtime.lastError && !listeners.signal.aborted) privateStack.setCount(count);
  });

  // ---------- pop-ups ----------

  const BAR_HEIGHT = 40;
  const MIN_SHORT_SIDE = 90; // smallest picture: 160x90, or 90x160 for tall videos
  const MARGIN = 8;
  const GAP = 12; // between pop-ups placed side by side
  const STEP = 32; // between stacked pop-ups, enough to see and grab the one behind

  const PLAYER_CSS = `
    :host { all: initial; }
    .win {
      position: fixed; left: 0; top: 0; will-change: translate; display: flex; flex-direction: column;
      border-radius: 12px; box-shadow: var(--shadow);
      --shadow: 0 0 0 1px rgba(255,255,255,.08), 0 2px 6px rgba(0,0,0,.25), 0 24px 56px -8px rgba(0,0,0,.55);
      font: 13px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #e8eaed; -webkit-font-smoothing: antialiased;
      animation: wlp-in 160ms cubic-bezier(.2,.8,.2,1);
    }
    @keyframes wlp-in { from { opacity: 0; transform: translateY(8px) scale(.98); } }
    @media (prefers-reduced-motion: reduce) { .win { animation: none; } }

    .bar {
      box-sizing: border-box; height: ${BAR_HEIGHT}px; flex: none; display: flex; align-items: center; gap: 10px;
      padding: 0 6px 0 12px; background: #17191c; border-bottom: 1px solid rgba(255,255,255,.06);
      cursor: grab; user-select: none; touch-action: none;
      border-radius: 12px 12px 0 0;
    }
    .win.dragging .bar { cursor: grabbing; }
    .win.flash::after {
      content: ""; position: absolute; inset: -3px; border-radius: 15px; pointer-events: none;
      box-shadow: 0 0 0 3px #25d366; animation: wlp-flash 700ms ease-out forwards;
    }
    @keyframes wlp-flash { 40% { opacity: 1; } to { opacity: 0; } }
    /* Once the video is up, the title bar shows only while you're over the window. Without
       it, the picture alone is the window. */
    @media (hover: hover) {
      .win.playing:not(:hover, .hovered, :has(.btn:focus-visible), .dragging, .moving, .resizing) { box-shadow: none; }
      .win.playing:not(:hover, .hovered, :has(.btn:focus-visible), .dragging, .moving, .resizing) .bar { opacity: 0; }
      .win.playing:not(:hover, .hovered, :has(.btn:focus-visible), .dragging, .moving, .resizing) .stage { border-radius: 12px; box-shadow: var(--shadow); }
    }
    .logo { width: 18px; height: 18px; flex: none; display: grid; place-items: center; }
    .logo svg { width: 18px; height: 18px; display: block; }
    .title {
      flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
      font-weight: 600; letter-spacing: -.005em;
    }
    /* The title is on its way. The logo already says which site it is. */
    .title.loading::before {
      content: ""; display: block; width: min(60%, 180px); height: 10px; border-radius: 5px;
      background: rgba(255,255,255,.12); animation: wlp-pulse 1s ease-in-out infinite alternate;
    }
    @keyframes wlp-pulse { to { opacity: .4; } }
    /* Small windows keep the title as long as a few words of it fit. */
    .win { container-type: inline-size; }
    @container (max-width: 330px) { .btn.size { display: none; } }
    @container (max-width: 200px) { .btn.open { display: none; } .bar { gap: 8px; } }
    @container (max-width: 125px) { .title { visibility: hidden; } }
    .title .sub { font-weight: 400; color: #9aa0a6; margin-left: 6px; }
    .btn {
      all: unset; box-sizing: border-box; cursor: pointer; width: 30px; height: 30px; border-radius: 8px;
      display: grid; place-items: center; color: #b4b9bf; flex: none;
      transition: background-color 120ms, color 120ms;
    }
    .btn + .btn { margin-left: -8px; }
    .btn svg { width: 16px; height: 16px; }
    .btn:hover { background: rgba(255,255,255,.08); color: #fff; }
    .btn:active { background: rgba(255,255,255,.14); }
    .btn:focus-visible { outline: 2px solid #8ab4f8; outline-offset: -2px; }

    .stage { position: relative; flex: 1; min-height: 0; background: #000; overflow: hidden; border-radius: 0 0 12px 12px; }
    iframe { position: absolute; left: 0; top: 0; width: 100%; height: 100%; transform-origin: 0 0; border: 0; display: block; }
    .win.dragging iframe, .win.resizing iframe { pointer-events: none; }

    .spinner {
      position: absolute; left: 50%; top: 50%; width: 28px; height: 28px; margin: -14px 0 0 -14px;
      border-radius: 50%; border: 2.5px solid rgba(255,255,255,.15); border-top-color: rgba(255,255,255,.8);
      animation: wlp-spin .8s linear infinite;
    }
    .loaded .spinner { display: none; }
    @keyframes wlp-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } }

    /* Resize from any edge or corner. The window keeps its shape, so the picture always fits.
       The strips sit mostly outside the window, clear of the video's own controls. */
    .grip { position: absolute; z-index: 1; touch-action: none; }
    .grip.n, .grip.s { left: 0; right: 0; height: 10px; cursor: ns-resize; }
    .grip.w, .grip.e { top: 0; bottom: 0; width: 10px; cursor: ew-resize; }
    .grip.n { top: -7px; } .grip.s { bottom: -7px; } .grip.w { left: -7px; } .grip.e { right: -7px; }
    .grip.nw, .grip.ne, .grip.sw, .grip.se { width: 16px; height: 16px; }
    .grip.nw { left: -8px; top: -8px; cursor: nwse-resize; }
    .grip.ne { right: -8px; top: -8px; cursor: nesw-resize; }
    .grip.sw { left: -8px; bottom: -8px; cursor: nesw-resize; }
    .grip.se { right: -8px; bottom: -8px; cursor: nwse-resize; }
  `;

  // `ratio` is the picture's height / width. Sizes are remembered per kind of shape.
  function layoutFor(ratio) {
    const shape = ratio > 1.1 ? "v" : ratio < 0.9 ? "h" : "s";
    return {
      ratio,
      defaultWidth: Math.round(Math.min(560, 462 / ratio)), // 560 wide, or 260 for 9:16
      key: `window:plain:${shape}`,
    };
  }

  const heightFor = (layout, width) => Math.round(width * layout.ratio + BAR_HEIGHT);

  // Largest allowed width that still fits the viewport at this layout's shape.
  function maxWidth(layout) {
    return Math.min(
      window.innerWidth - 2 * MARGIN,
      (window.innerHeight - 2 * MARGIN - BAR_HEIGHT) / layout.ratio
    );
  }
  function fitWidth(layout, width) {
    const max = maxWidth(layout);
    const min = MIN_SHORT_SIDE / Math.min(layout.ratio, 1);
    return Math.round(Math.max(Math.min(width, max), Math.min(min, max)));
  }

  // The nearest allowed size and position.
  function fit(layout, r) {
    const width = fitWidth(layout, r.width);
    const height = heightFor(layout, width);
    return {
      width,
      left: Math.min(Math.max(r.left, MARGIN), window.innerWidth - width - MARGIN),
      top: Math.min(Math.max(r.top, MARGIN), window.innerHeight - height - MARGIN),
    };
  }

  // WhatsApp's message box and Send button, or null when no chat is open.
  function messageBar() {
    const r = document.querySelector("#main footer")?.getBoundingClientRect();
    return r?.height && r.top > window.innerHeight / 2 ? r : null;
  }

  // Moves a window that would open over the message bar up, and makes it smaller if it must.
  function aboveMessageBar(rect, layout) {
    const bar = messageBar();
    const covers = (r) => bar && r.top + heightFor(layout, r.width) > bar.top && r.left + r.width > bar.left && r.left < bar.right;
    if (!covers(rect)) return rect;
    const room = bar.top - GAP - MARGIN;
    const width = fitWidth(layout, Math.min(rect.width, (room - BAR_HEIGHT) / layout.ratio));
    return {
      width,
      left: rect.left + (rect.width - width), // the right edge stays
      top: Math.max(MARGIN, Math.min(rect.top, bar.top - GAP - heightFor(layout, width))),
    };
  }

  function defaultRect(layout) {
    const width = fitWidth(layout, layout.defaultWidth);
    return aboveMessageBar({
      width,
      left: window.innerWidth - width - 24,
      top: window.innerHeight - heightFor(layout, width) - 24,
    }, layout);
  }

  // Where a new pop-up goes: as near to `rect` as it can without covering another one, smaller
  // if that's what it takes, or stepped off the front one when the screen is full.
  function freeSpot(rect, layout, others) {
    rect = aboveMessageBar(rect, layout);
    if (!others.length) return rect;
    const boxes = others.map((p) => p.box());
    const bar = messageBar();
    if (bar) boxes.unshift({ left: bar.left, top: bar.top - GAP, right: bar.right, bottom: bar.bottom });
    for (const scale of [1, 0.8, 0.6]) {
      const spot = freeSpotOfWidth(fitWidth(layout, rect.width * scale), rect, layout, boxes);
      if (spot) return spot;
    }
    const front = boxes.at(-1);
    const stepped = { width: rect.width, left: front.left - STEP, top: front.top - STEP };
    return stepped.left >= MARGIN && stepped.top >= MARGIN ? stepped : defaultRect(layout);
  }

  function freeSpotOfWidth(width, rect, layout, boxes) {
    const height = heightFor(layout, width);
    const maxX = window.innerWidth - width - MARGIN;
    const maxY = window.innerHeight - height - MARGIN;
    // The nearest free spot always touches the preferred position, a screen edge or a pop-up.
    const xs = [rect.left, MARGIN, maxX, ...boxes.flatMap((b) => [b.left - width - GAP, b.right + GAP, b.left])];
    const ys = [rect.top, MARGIN, maxY, ...boxes.flatMap((b) => [b.top - height - GAP, b.bottom + GAP, b.bottom - height])];
    const isFree = ([x, y]) =>
      x >= MARGIN && x <= maxX && y >= MARGIN && y <= maxY &&
      boxes.every((b) => x >= b.right || x + width <= b.left || y >= b.bottom || y + height <= b.top);
    const distance = ([x, y]) => Math.hypot(x - rect.left, y - rect.top);
    const [spot] = xs.flatMap((x) => ys.map((y) => [x, y])).filter(isFree).sort((a, b) => distance(a) - distance(b));
    return spot && { width, left: spot[0], top: spot[1] };
  }

  // Large size for double-clicking the title bar: most of the screen, centred.
  function largeRect(layout) {
    const width = fitWidth(layout, Math.min(maxWidth(layout), window.innerWidth * 0.8));
    return {
      width,
      left: (window.innerWidth - width) / 2,
      top: (window.innerHeight - heightFor(layout, width)) / 2,
    };
  }

  // WhatsApp's CSP blocks Facebook, Vimeo and Loom frames, but not the extension's pages.
  function playerFrameSrc(embed) {
    if (embed.direct) return embed.src;
    return chrome.runtime.getURL("player.html") + "?src=" + encodeURIComponent(embed.src);
  }

  // Open pop-ups, back to front. Without the "Open several videos at once" setting there's at most one.
  const popups = [];
  let turn = null; // the pop-up whose video may play
  let topZIndex = 2147000000;

  function raise(popup) {
    if (popups.at(-1) === popup) return;
    popups.splice(popups.indexOf(popup), 1);
    popups.push(popup);
    popup.setZIndex(++topZIndex); // moving it in the page instead would reload its video
  }

  function giveTurn(popup) {
    turn = popup;
    for (const other of popups) if (other !== popup) other.send("wlp:pause");
  }

  function closePopup(popup) {
    const i = popups.indexOf(popup);
    if (i === -1) return;
    popups.splice(i, 1);
    popup.host.remove();
    if (turn === popup) turn = null;
  }
  function closeAll() {
    for (const popup of [...popups]) closePopup(popup);
  }
  const closeFront = (all) => (all ? closeAll() : closePopup(popups.at(-1)));

  const isTextField = (el) => Boolean(el?.isContentEditable || el?.matches?.("input, textarea"));

  // Clicking a video moves the keyboard into its player: the rest of your message would go
  // there, where letters are shortcuts. Give it back to the field you were typing in.
  let typingIn = null;
  document.addEventListener("focusout", (e) => {
    const intoPopup = !e.relatedTarget || popups.some((p) => p.host === e.relatedTarget);
    typingIn = isTextField(e.target) && intoPopup ? e.target : null;
  }, { capture: true, signal: listeners.signal });
  document.addEventListener("focusin", (e) => {
    if (!popups.some((p) => p.host === e.target)) typingIn = null;
  }, { capture: true, signal: listeners.signal });
  function backToTyping() {
    if (typingIn?.isConnected && popups.some((p) => p.host === document.activeElement)) typingIn.focus();
  }

  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || !popups.length) return;
    // While you're typing or searching, Esc is WhatsApp's, unless you're pointing at a pop-up.
    if (!e.shiftKey && isTextField(document.activeElement) && !popups.some((p) => p.isPointedAt())) return;
    // Otherwise the same key press would also close the WhatsApp chat.
    e.preventDefault();
    e.stopImmediatePropagation();
    closeFront(e.shiftKey);
  }, { capture: true, signal: listeners.signal });

  // The page gets no pointer events while the pointer is over a video's frame, so any move here
  // means it is outside. player-hover.js then hides the site's controls.
  window.addEventListener("pointermove", (e) => {
    for (const popup of popups) {
      // Chrome may give this page the pointer in the middle of a drag that began in the player.
      if (popup.isVideoDragged()) popup.onPageDragMove(e);
      else if (!e.buttons && popup.isPointerInside()) popup.send("wlp:pointer-outside");
    }
  }, { capture: true, passive: true, signal: listeners.signal });
  window.addEventListener("pointerup", () => {
    for (const popup of popups) if (popup.isVideoDragged()) popup.send("wlp:drag-over");
  }, { capture: true, signal: listeners.signal });

  window.addEventListener("message", (e) => {
    // The player is the pop-up's frame, or the frame inside that one (player.html).
    if (e.source) popups.find((p) => [e.source, e.source.parent].includes(p.frameWindow()))?.onPlayerMessage(e.data);
  }, { signal: listeners.signal });

  window.addEventListener("resize", () => {
    for (const popup of popups) popup.refit();
    readPageZoom(); // zooming the page also lands here
  }, { signal: listeners.signal });

  // Browser zoom, to turn distances on the screen into distances on the page.
  let pageZoom = 1;
  function readPageZoom() {
    if (!chrome.runtime?.id) return;
    chrome.runtime.sendMessage({ type: "zoom" }).then((zoom) => { pageZoom = zoom || 1; }, () => {});
  }

  // A video known to play only on Instagram goes straight to its private window. Any other opens
  // in a pop-up, where it may turn out to be one ("wlp:blocked").
  function openPlayer(embed, url) {
    whenNotPrivate(embed, url, () => openPopup(embed, url));
  }
  function whenNotPrivate(embed, url, open, shown) {
    if (!embed.src || embed.provider !== "Instagram") return open();
    chrome.runtime.sendMessage({ type: "show-private", url, src: embed.src }, (isShown) => {
      if (chrome.runtime.lastError || !isShown) open();
      else shown?.();
    });
  }

  function openPopup(embed, url) {
    if (settings.multiple) {
      const open = popups.find((p) => p.url === url || (embed.src && p.src === embed.src));
      if (open) return showAgain(open);
    } else {
      closeAll();
    }
    readPageZoom();
    const popup = createPopup(embed, url);
    popups.push(popup);
    popup.setZIndex(++topZIndex);
    giveTurn(popup);
    if (!embed.needsResolve) return popup.load(embed);

    // Short link (fb.watch, instagram.com/share/…): the window is up; ask background.js where
    // the link leads.
    chrome.runtime.sendMessage({ type: "resolve", url }, (finalUrl) => {
      void chrome.runtime.lastError;
      if (!popups.includes(popup)) return;
      const resolved = finalUrl ? toEmbed(finalUrl) : null;
      if (!resolved || resolved.needsResolve) return openInTab(popup, false);
      const same = popups.find((p) => p.src === resolved.src);
      if (!same) return whenNotPrivate(resolved, url, () => popup.load(resolved), () => closePopup(popup));
      closePopup(popup);
      showAgain(same);
    });
  }

  function holdAll() {
    turn = null;
    for (const popup of popups) popup.send("wlp:pause");
  }

  // The link is already open in a pop-up: bring that one forward and play it.
  function showAgain(popup) {
    raise(popup);
    giveTurn(popup);
    popup.send("wlp:play");
    popup.flash();
  }

  // The link turned out to have no video the pop-up can play: do what WhatsApp would have done.
  // `certain` is false when it only took too long: the list then keeps it as a video.
  function openInTab(popup, certain) {
    closePopup(popup);
    if (isAttached()) chrome.runtime.sendMessage({ type: "no-video", url: popup.url, certain }).catch(() => {});
  }

  // The video turned out to play only on Instagram. If it can't open there now, the pop-up shows
  // its cover and a button.
  function openBlocked(popup, ratio) {
    if (!isAttached()) return popup.send("wlp:offer");
    chrome.runtime.sendMessage({ type: "blocked", url: popup.url, src: popup.src, ratio }, (opened) => {
      if (!chrome.runtime.lastError && opened) closePopup(popup);
      else popup.send("wlp:offer");
    });
  }

  // A blocked video's button. Without the browser's permission, the pop-up asks for it instead.
  function watchPrivately(popup, ratio) {
    if (!isAttached()) return;
    chrome.runtime.sendMessage({ type: "watch-private", url: popup.src, ratio }, (opened) => {
      if (chrome.runtime.lastError) return;
      if (opened) closePopup(popup);
      else popup.send("wlp:private-off");
    });
  }

  function createPopup(embed, url) {
    let layout = layoutFor(embed.vertical ? 16 / 9 : 9 / 16);
    const brand = BRANDS[embed.provider];

    const host = document.createElement("div");
    host.className = "wlp-player";
    const root = host.attachShadow({ mode: "open" });
    // The iframe is `credentialless`: WhatsApp Web sends
    // Cross-Origin-Embedder-Policy: require-corp, which makes Chrome refuse any framed page
    // that doesn't opt in (YouTube's embed doesn't). A credentialless iframe loads without
    // cookies and is exempt from that check.
    root.innerHTML = `
      <style>${PLAYER_CSS}</style>
      <div class="win" role="dialog" aria-label="${embed.provider} video">
        <div class="bar">
          <span class="logo">${brand ? brand.svg : UI.play}</span>
          <span class="title"></span>
          <a class="btn open" target="_blank" rel="noopener noreferrer" title="Open on ${embed.provider}" aria-label="Open on ${embed.provider}">${UI.external}</a>
          <button class="btn size"></button>
          <button class="btn close" title="Close (Esc) · Shift-click closes all" aria-label="Close player">${UI.close}</button>
        </div>
        <div class="stage">
          <div class="spinner" role="progressbar" aria-label="Loading"></div>
          <iframe title="${embed.provider} video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  referrerpolicy="strict-origin-when-cross-origin" credentialless></iframe>
        </div>
        ${["n", "s", "w", "e", "nw", "ne", "sw", "se"].map((g) => `<div class="grip ${g}"></div>`).join("")}
      </div>`;

    const win = root.querySelector(".win");
    const bar = root.querySelector(".bar");
    const stage = root.querySelector(".stage");
    const iframe = root.querySelector("iframe");
    const titleEl = root.querySelector(".title");
    titleEl.classList.add("loading");

    const openLink = root.querySelector(".open");
    openLink.href = url;
    openLink.addEventListener("click", () => closePopup(popup));
    root.querySelector(".close").addEventListener("click", (e) => (e.shiftKey ? closeAll() : closePopup(popup)));
    win.addEventListener("pointerdown", () => raise(popup), true);
    win.addEventListener("mousedown", (e) => e.preventDefault()); // keeps the keyboard in the chat

    const popup = {
      host,
      url,
      src: null, // set once the link is known to be a video
      load(video) {
        popup.src = video.src;
        useLayout(layoutFor(video.vertical ? 16 / 9 : 9 / 16));
        iframe.addEventListener("load", () => {
          stage.classList.add("loaded");
          win.classList.add("playing");
        }, { once: true });
        iframe.src = playerFrameSrc(video);
      },
      // "*" because naming the site logs an error while the frame is still loading, and these
      // messages have nothing private in them.
      send: (message) => popup.src && iframe.contentWindow.postMessage(message, "*"),
      frameWindow: () => iframe.contentWindow,
      setZIndex: (z) => { win.style.zIndex = z; },
      isPointedAt: () => win.matches(":hover") || win.classList.contains("hovered"),
      isPointerInside: () => win.classList.contains("hovered"),
      isVideoDragged: () => videoDrag !== null,
      onPageDragMove,
      box: () => ({
        left: rect.left, top: rect.top,
        right: rect.left + rect.width, bottom: rect.top + heightFor(layout, rect.width),
      }),
      refit: () => moveTo(rect),
      flash() {
        win.classList.remove("flash");
        void win.offsetWidth; // restarts the animation if it's still running
        win.classList.add("flash");
      },
      onPlayerMessage,
    };

    // Real video title, when the site shares it.
    chrome.runtime.sendMessage({ type: "meta", url }, (meta) => {
      void chrome.runtime.lastError;
      if (!host.isConnected) return;
      titleEl.classList.remove("loading");
      titleEl.textContent = meta?.title || embed.provider;
      if (!meta?.title) return;
      if (meta.author) {
        const sub = document.createElement("span");
        sub.className = "sub";
        sub.textContent = meta.author;
        titleEl.append(sub);
      }
      titleEl.title = meta.author ? `${meta.title} — ${meta.author}` : meta.title;
      win.setAttribute("aria-label", `${embed.provider} video: ${meta.title}`);
    });

    // ---- position and size ----

    let rect;
    let drawing = 0;

    // The window follows `rect`, at most once per screen refresh.
    function moveTo(r) {
      rect = fit(layout, r);
      if (!drawing) drawing = requestAnimationFrame(draw);
    }
    function draw() {
      cancelAnimationFrame(drawing);
      drawing = 0;
      const dpr = window.devicePixelRatio;
      const snap = (v) => Math.round(v * dpr) / dpr; // whole pixels, or the picture shimmers
      win.style.translate = `${snap(rect.left)}px ${snap(rect.top)}px`;
      win.style.width = rect.width + "px";
      win.style.height = heightFor(layout, rect.width) + "px";
      if (resizedFrom) iframe.style.scale = rect.width / resizedFrom;
    }

    // While you resize, the video keeps its size and is only scaled, which is cheap. The site's
    // player lays itself out for the new size once, at the end.
    let resizedFrom = 0; // the width when resizing began
    function holdVideoSize() {
      resizedFrom = rect.width;
      Object.assign(iframe.style, { width: rect.width + "px", height: heightFor(layout, rect.width) - BAR_HEIGHT + "px" });
    }
    function releaseVideoSize() {
      draw();
      resizedFrom = 0;
      Object.assign(iframe.style, { width: "", height: "", scale: "" });
    }

    let restoreRect = null; // set while enlarged by double-click
    let wasPlacedByHand = false;
    let hasPlayed = false;
    function useLayout(next) {
      layout = next;
      restoreRect = null;
      const others = popups.filter((p) => p !== popup);
      const put = (r) => {
        if (wasPlacedByHand) r = { width: r.width, left: rect.left, top: rect.top };
        rect = fit(layout, freeSpot(r, layout, wasPlacedByHand ? [] : others));
        draw(); // at once: a new pop-up must not show up in the corner first
      };
      put(defaultRect(layout));
      if (!chrome.runtime?.id) return; // the extension restarted: no saved size to read
      chrome.storage.local.get(next.key, (s) => {
        if (s[next.key] && layout === next && host.isConnected) put(s[next.key]);
      });
    }
    useLayout(layout);

    // What the scripts inside the player (player-*.js) report.
    function onPlayerMessage(message) {
      switch (message?.type) {
        case "wlp:ready":
          if (turn !== popup) popup.send("wlp:pause");
          return;
        case "wlp:playing":
          // It started by itself before the message to wait arrived: another one was opened since.
          if (turn && turn !== popup && message.byUser !== true) return popup.send("wlp:pause");
          if (!hasPlayed && isAttached()) chrome.runtime.sendMessage({ type: "played", url }).catch(() => {});
          hasPlayed = true;
          if (isAttached()) chrome.runtime.sendMessage({ type: "popup-playing" }).catch(() => {});
          return giveTurn(popup);
        case "wlp:clicked":
          return backToTyping();
        case "wlp:press":
          return raise(popup);
        case "wlp:escape":
          return closeFront(message.all === true);
        case "wlp:hover":
          win.classList.toggle("hovered", message.inside === true);
          return;
        case "wlp:drag":
          return onVideoDrag(message);
        case "wlp:blocked":
          return openBlocked(popup, message.ratio);
        case "wlp:watch-private":
          return watchPrivately(popup, message.ratio);
        case "wlp:browser-settings":
          if (isAttached()) chrome.runtime.sendMessage({ type: "browser-settings" }).catch(() => {});
          return;
        case "wlp:no-video":
          return openInTab(popup, message.certain === true);
        case "wlp:shape": {
          const ratio = Number(message.ratio);
          if (ratio > 0.3 && ratio < 3 && Math.abs(ratio - layout.ratio) >= 0.01) useLayout(layoutFor(ratio));
        }
      }
    }
    const save = () => {
      restoreRect = null;
      showSizeButton();
      wasPlacedByHand = true;
      if (!isAttached()) return;
      chrome.storage.local.set({ [layout.key]: rect });
    };

    const sizeButton = root.querySelector(".size");
    function showSizeButton() {
      sizeButton.innerHTML = restoreRect ? UI.restore : UI.enlarge;
      sizeButton.title = `${restoreRect ? "Restore" : "Enlarge"} (double-click the title bar)`;
      sizeButton.setAttribute("aria-label", restoreRect ? "Restore size" : "Enlarge");
    }
    showSizeButton();
    function toggleLarge() {
      const back = restoreRect;
      restoreRect = back ? null : rect;
      moveTo(back ?? largeRect(layout));
      showSizeButton();
    }
    sizeButton.addEventListener("click", toggleLarge);
    bar.addEventListener("dblclick", (e) => {
      if (!e.target.closest(".btn")) toggleLarge();
    });

    // Drag by the title bar.
    bar.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest(".btn")) return;
      const start = { ...rect, x: e.clientX, y: e.clientY };
      let moved = false;
      bar.setPointerCapture(e.pointerId);
      const move = (ev) => {
        if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 3) return;
        moved = true;
        win.classList.add("dragging");
        moveTo({
          ...start,
          left: start.left + ev.clientX - start.x,
          top: start.top + ev.clientY - start.y,
        });
      };
      const up = () => {
        win.classList.remove("dragging");
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", up);
        bar.removeEventListener("pointercancel", up);
        if (moved) save();
      };
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", up);
      bar.addEventListener("pointercancel", up);
    });

    // Drag by the video itself. player-drag.js reports how far the pointer has gone.
    let videoDrag = null; // { left, top, page } where the drag began; for `page` see onPageDragMove
    function onVideoDrag({ phase, x, y, dx, dy }) {
      if (phase === "start") {
        videoDrag = { left: rect.left, top: rect.top, page: null };
        win.classList.add("moving");
      }
      if (!videoDrag || ![x, y, dx, dy].every(Number.isFinite)) return;
      videoDrag.page = null;
      moveTo({ width: rect.width, left: videoDrag.left + x + dx / pageZoom, top: videoDrag.top + y + dy / pageZoom });
      if (phase !== "end") return;
      videoDrag = null;
      win.classList.remove("moving");
      save();
    }
    // A fast pointer can leave the player and come to this page for a moment. Follow it from
    // there. The player's next report covers this stretch too, so it replaces what is done here.
    function onPageDragMove(e) {
      if (e.buttons) {
        const from = (videoDrag.page ??= { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top });
        return moveTo({ width: rect.width, left: from.left + e.clientX - from.x, top: from.top + e.clientY - from.y });
      }
      // Moving the window makes Chrome send this page moves with no button in them, although one
      // is down. Only a real move with the button up means the release was missed.
      if (e.movementX || e.movementY) popup.send("wlp:drag-over");
    }

    // Resize from an edge or corner; the opposite one stays put.
    for (const grip of root.querySelectorAll(".grip")) {
      grip.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        const side = grip.classList[1];
        const [north, south, west, east] = ["n", "s", "w", "e"].map((d) => side.includes(d));
        const start = { ...rect, height: heightFor(layout, rect.width), x: e.clientX, y: e.clientY };
        grip.setPointerCapture(e.pointerId);
        win.classList.add("resizing");
        holdVideoSize();
        const move = (ev) => {
          const dx = (ev.clientX - start.x) * (east - west);
          const dy = (ev.clientY - start.y) * (south - north);
          // Follow whichever direction the pointer moved more, in width terms.
          const dw = Math.abs(dx) > Math.abs(dy / layout.ratio) ? dx : dy / layout.ratio;
          const width = fitWidth(layout, start.width + dw);
          const height = heightFor(layout, width);
          moveTo({
            width,
            left: west ? start.left + start.width - width : start.left,
            top: north ? start.top + start.height - height : start.top,
          });
        };
        const up = () => {
          win.classList.remove("resizing");
          releaseVideoSize();
          grip.removeEventListener("pointermove", move);
          grip.removeEventListener("pointerup", up);
          grip.removeEventListener("pointercancel", up);
          save();
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", up);
        grip.addEventListener("pointercancel", up);
      });
    }

    insertNode(document.documentElement, host);
    return popup;
  }
})();
