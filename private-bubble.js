// The floating bubble on WhatsApp Web that says how many private windows are open and brings them
// back. Windows get lost behind others, unlike the pop-ups. content.js creates it.
(() => {
  const LABEL_MS = 4500; // how long it says what it is after a window opens
  const LEAVE_MS = 220;
  const BELOW_HEADER_PX = 16;

  const CSS = `
    :host { all: initial; }
    .place { position: fixed; right: 20px; z-index: 2147483000;
      animation: wlp-pop 520ms cubic-bezier(.34,1.56,.64,1), wlp-float 3.6s 520ms ease-in-out infinite alternate; }
    @keyframes wlp-float { to { transform: translateY(-6px); } }
    @keyframes wlp-pop { from { opacity: 0; transform: scale(.3); } }
    .place.leaving { animation: none; opacity: 0; transform: scale(.6); transition: opacity ${LEAVE_MS}ms, transform ${LEAVE_MS}ms ease-in; pointer-events: none; }

    .bubble {
      all: unset; box-sizing: border-box; position: relative; cursor: pointer; display: flex; align-items: center;
      height: 52px; border-radius: 26px; background: #17191c; color: #e8eaed;
      box-shadow: 0 0 0 1px rgba(255,255,255,.1), 0 8px 24px rgba(0,0,0,.35);
      font: 13px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased; user-select: none;
    }
    .bubble:active { background: #24272b; }
    .bubble:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 3px; }

    /* Two soft rings that grow from behind the round end, one after the other, then a rest. */
    .place::before, .place::after {
      content: ""; position: absolute; z-index: -1; right: 0; top: 0; width: 52px; height: 52px; border-radius: 50%;
      background: #25d366; opacity: 0; animation: wlp-ring 4.8s ease-out infinite;
    }
    .place::after { animation-delay: .7s; }
    @keyframes wlp-ring { 0% { opacity: .45; transform: scale(.9); } 45%, 100% { opacity: 0; transform: scale(1.7); } }

    .icon { position: relative; width: 52px; height: 52px; flex: none; display: grid; place-items: center; }
    .icon svg { width: 24px; height: 24px; display: block; }
    .count {
      position: absolute; right: -3px; top: -3px; box-sizing: border-box; min-width: 20px; height: 20px; padding: 0 5px;
      border-radius: 10px; background: #25d366; color: #06301a; font-size: 12px; font-weight: 700; line-height: 20px;
      text-align: center; font-variant-numeric: tabular-nums;
    }
    .bubble.changed .count { animation: wlp-bump 480ms cubic-bezier(.34,1.56,.64,1); }
    @keyframes wlp-bump { 35% { transform: scale(1.5); } }

    /* The label slides out to the left. */
    .label { display: grid; grid-template-columns: 0fr; transition: grid-template-columns 360ms cubic-bezier(.2,.9,.3,1); }
    .text { min-width: 0; overflow: hidden; white-space: nowrap; opacity: 0; transition: opacity 200ms; }
    .text span { display: block; padding-left: 20px; }
    .main { font-weight: 600; }
    .sub { color: #a9afb6; font-size: 12px; }
    .bubble:is(:hover, :focus-visible, .telling) .label { grid-template-columns: 1fr; }
    .bubble:is(:hover, :focus-visible, .telling) .text { opacity: 1; }

    .place:has(.bubble:is(:hover, :focus-visible)) { animation-play-state: paused; }
    @media (prefers-reduced-motion: reduce) {
      .place, .place::before, .place::after, .bubble.changed .count { animation: none; }
      .label, .text { transition: none; }
    }
  `;

  // A window with a play mark in it.
  const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 8.5h18"/><path fill="currentColor" d="m10.5 11.7 4 2.5-4 2.5z"/></svg>`;

  function createPrivateBubble(onClick) {
    let host = null; // in the page only while a private window is open
    let count = 0;
    let labelTimer = 0;
    const $ = (selector) => host.shadowRoot.querySelector(selector);

    function add() {
      host = document.createElement("div");
      host.className = "wlp-bubble";
      host.attachShadow({ mode: "open" }).innerHTML = `
        <style>${CSS}</style>
        <div class="place">
          <button class="bubble" type="button">
            <span class="label"><span class="text"><span class="main"></span><span class="sub"></span></span></span>
            <span class="icon">${ICON}<span class="count"></span></span>
          </button>
        </div>`;
      $(".bubble").addEventListener("pointerdown", (e) => e.preventDefault()); // typing stays in the chat
      $(".bubble").addEventListener("click", onClick);
      document.documentElement.append(host);
      place();
      window.addEventListener("resize", place);
    }

    // Under the chat's header, clear of its buttons and of the message box.
    function place() {
      const header = document.querySelector("#main header")?.getBoundingClientRect();
      $(".place").style.top = `${(header?.bottom || 60) + BELOW_HEADER_PX}px`;
    }

    function remove() {
      if (!host) return;
      const leaving = host;
      $(".place").classList.add("leaving");
      setTimeout(() => leaving.remove(), LEAVE_MS);
      window.removeEventListener("resize", place);
      clearTimeout(labelTimer);
      host = null;
      count = 0;
    }

    function setCount(next) {
      if (next === count) return;
      if (!next) return remove();
      const more = next > count;
      count = next;
      if (!host) add();
      const bubble = $(".bubble");
      $(".count").textContent = count;
      $(".main").textContent = count === 1 ? "1 private window open" : `${count} private windows open`;
      $(".sub").textContent = count === 1 ? "Click to bring it back" : "Click to bring them back";
      bubble.setAttribute("aria-label", `${$(".main").textContent}. ${$(".sub").textContent}`);
      bubble.classList.remove("changed");
      void bubble.offsetWidth; // starts the animation over
      bubble.classList.add("changed");
      if (!more) return;
      bubble.classList.add("telling");
      clearTimeout(labelTimer);
      labelTimer = setTimeout(() => bubble.classList.remove("telling"), LABEL_MS);
    }

    return { setCount, remove };
  }

  globalThis.__wlp = Object.assign(globalThis.__wlp || {}, { createPrivateBubble });
})();
