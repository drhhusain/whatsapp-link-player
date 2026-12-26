// The panel (the extension's toolbar popup): home, history and settings.
const { toEmbed, readSettings, privateSwitchName, PROVIDERS, BRANDS, UI } = globalThis.__wlp;
const $ = (id) => document.getElementById(id);

let history = [];
let settings = readSettings({});
let filter = "all";
let view = "home";
let whatsappTab = null; // an open WhatsApp Web tab, for "Play in WhatsApp"
let undo = null; // { label, restore } for the toast's Undo
let toastTimer = 0;

// ---------- formatting ----------

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^(www|m|web)\./, "");
  } catch {
    return url;
  }
}

// "example.com/some/page" — readable, without protocol or tracking query.
function prettyUrl(url) {
  try {
    const u = new URL(url);
    let path = decodeURIComponent(u.pathname).replace(/\/$/, "");
    if (path.length > 60) path = path.slice(0, 57) + "…";
    return hostOf(url) + path;
  } catch {
    return url;
  }
}

const providerOf = (h) => h.provider || toEmbed(h.url)?.provider || null;

const startOfDay = (t) => new Date(new Date(t).toDateString()).getTime();

function dayLabel(t) {
  const today = startOfDay(Date.now());
  const day = startOfDay(t);
  if (day === today) return "Today";
  if (day === today - 864e5) return "Yesterday";
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

function timeLabel(t) {
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  return new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}

// Text with the search term highlighted.
function highlighted(text, q) {
  const frag = document.createDocumentFragment();
  if (!q) {
    frag.append(text);
    return frag;
  }
  const lower = text.toLowerCase();
  let i = 0;
  for (let j = lower.indexOf(q); j !== -1; j = lower.indexOf(q, i)) {
    frag.append(text.slice(i, j), el("mark", { textContent: text.slice(j, j + q.length) }));
    i = j + q.length;
  }
  frag.append(text.slice(i));
  return frag;
}

// ---------- history view ----------

// `video` is false for posts that turned out to have none (background.js).
const isVideo = (h) => h.video !== false && (h.played || Boolean(providerOf(h)));

const textMatch = (h, q) =>
  !q || [h.url, h.title, h.author, h.chat].some((v) => v && v.toLowerCase().includes(q));

function matches(h, q) {
  if (filter === "videos" && !isVideo(h)) return false;
  if (filter === "links" && isVideo(h)) return false;
  return textMatch(h, q);
}

function tileFor(h) {
  const brand = BRANDS[providerOf(h)];
  const tile = el("span", { className: "badge tile" });
  if (brand) tile.innerHTML = brand.svg;
  else {
    // Chrome's own favicon cache: no request leaves the computer.
    const img = el("img", { alt: "", loading: "lazy" });
    img.src = chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(h.url)}&size=32`);
    tile.append(img);
  }
  return tile;
}

function actionButton(svg, label, className, onClick) {
  const b = el("button", { type: "button", className: `icon-btn ${className}`, title: label });
  b.setAttribute("aria-label", label);
  b.innerHTML = svg;
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

// The chat comes first: it says who shared the link. The logo already tells the site.
function metaOf(h) {
  const about = h.title ? h.author || (!providerOf(h) && hostOf(h.url)) : providerOf(h);
  const parts = [h.chat, about].filter(Boolean);
  return parts.length ? parts : [hostOf(h.url)];
}

function renderItem(h, q) {
  const title = h.title || prettyUrl(h.url);
  const plays = isVideo(h) && whatsappTab && settings.enabled && settings.sites[providerOf(h)] !== false;

  const main = el("a", { className: "item-main", href: h.url, target: "_blank", rel: "noopener noreferrer" });
  main.title = [plays ? "Play in WhatsApp" : "Open in a new tab", title, metaOf(h).join(" · ")].join("\n");
  if (plays) {
    main.addEventListener("click", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return; // opens in a tab or window, as usual
      e.preventDefault();
      playInWhatsApp(h.url);
    });
  }
  const tile = tileFor(h);
  if (plays) tile.append(el("span", { className: "tile-play", innerHTML: UI.play }));

  const meta = el("div", { className: "meta" });
  metaOf(h).forEach((part, i) => {
    if (i) meta.append(el("span", { className: "dot", textContent: "·" }));
    meta.append(highlighted(part, q));
  });
  main.append(
    tile,
    el("span", { className: "text" },
      el("div", { className: "title" }, highlighted(title, q)),
      meta),
    el("span", { className: "time", textContent: timeLabel(h.at) })
  );

  const actions = el("span", { className: "actions" });
  if (plays) actions.append(actionButton(UI.external, "Open in a new tab", "open", () => chrome.tabs.create({ url: h.url })));
  actions.append(
    actionButton(UI.copy, "Copy link", "copy", () => copyLink(h.url)),
    actionButton(UI.trash, "Delete", "del", () => deleteEntry(h))
  );
  const item = el("div", { className: "item", role: "listitem" }, main, actions);
  item.style.setProperty("--actions", `${actions.children.length * 28 + 12}px`);
  return item;
}

// Rows are made as they scroll into view: hundreds of links would delay the panel.
const ROWS_AT_ONCE = 30;
let rowsLeft = [];
let lastDay = null;
function addRows() {
  const q = $("search").value.trim().toLowerCase();
  const nodes = [];
  for (const h of rowsLeft.splice(0, ROWS_AT_ONCE)) {
    const day = startOfDay(h.at);
    if (day !== lastDay) nodes.push(el("div", { className: "day", role: "presentation", textContent: dayLabel(h.at) }));
    lastDay = day;
    nodes.push(renderItem(h, q));
  }
  $("list").append(...nodes);
}
$("list").addEventListener("scroll", ({ target }) => {
  if (rowsLeft.length && target.scrollTop + target.clientHeight > target.scrollHeight - 300) addRows();
});

function renderHistory() {
  const q = $("search").value.trim().toLowerCase();
  // Filter counts follow the search, so each tab says what it would show.
  const found = history.filter((h) => textMatch(h, q));
  const videos = found.filter(isVideo).length;
  const counts = { all: found.length, videos, links: found.length - videos };
  for (const b of document.querySelectorAll(".tabs button")) {
    b.querySelector(".count").textContent = counts[b.dataset.filter];
  }

  const list = $("list");
  const before = { rows: list.querySelectorAll(".item").length, top: list.scrollTop };
  rowsLeft = history.filter((h) => matches(h, q));
  lastDay = null;
  const isEmpty = !rowsLeft.length;
  list.replaceChildren();
  do addRows(); while (rowsLeft.length && list.querySelectorAll(".item").length < before.rows);
  list.scrollTop = before.top;

  $("tools").hidden = !history.length; // nothing to search
  list.hidden = isEmpty;
  $("empty").hidden = !isEmpty;
  if (isEmpty) {
    const [icon, title, text] = !history.length
      ? [UI.link, "No links yet", "Links you open in WhatsApp Web show up here."]
      : q
        ? [UI.search, "No matches", `Nothing matches “${$("search").value.trim()}”.`]
        : [UI.link, filter === "videos" ? "No videos yet" : "No other links yet", "Try another filter."];
    $("empty").querySelector(".empty-icon").innerHTML = icon;
    $("empty").querySelector(".empty-title").textContent = title;
    $("empty").querySelector(".empty-text").textContent = text;
  }
}

const countLinks = () => `${history.length} link${history.length === 1 ? "" : "s"}`;

function render() {
  const offersWhatsApp = !history.length && !whatsappTab && settings.keepHistory;
  $("history-sub").textContent = history.length ? countLinks()
    : offersWhatsApp ? "No links yet"
    : settings.keepHistory ? "Links you open in WhatsApp Web show up here."
    : "Off. You can turn it on in Settings.";
  $("show-history").hidden = !history.length;
  $("open-whatsapp").hidden = !offersWhatsApp;

  $("total").textContent = history.length ? `${countLinks()} saved` : "No links saved";
  $("export").disabled = !history.length;
  $("clear").disabled = !history.length;

  if (view === "history") renderHistory();
}

// ---------- home: the open private windows ----------

// Rows reach from edge to edge, like everything else in the panel: their height follows from that.
// Too low, and there's another row. Too high (one or two tall videos), and the row stays short, at
// the left.
const PHOTO = { room: 324, gap: 13, lowest: 80, highest: 184, short: 120 };
const TURNS = [-1.8, 1.2, 1.8, -1.3];
const stills = new Map(); // tab id -> picture, so that it isn't asked for again

// The ratios (height / width) in rows of about the same height.
function inRows(ratios) {
  const heightOf = (row) => (PHOTO.room - PHOTO.gap * (row.length - 1)) / row.reduce((sum, ratio) => sum + 1 / ratio, 0);
  // The split into `count` rows whose lowest row is the highest.
  function split(rest, count) {
    if (count === 1) return { rows: [rest], lowest: heightOf(rest) };
    let best = null;
    for (let i = 1; i <= rest.length - count + 1; i++) {
      const after = split(rest.slice(i), count - 1);
      const lowest = Math.min(heightOf(rest.slice(0, i)), after.lowest);
      if (!best || lowest > best.lowest) best = { rows: [rest.slice(0, i), ...after.rows], lowest };
    }
    return best;
  }
  // Many windows don't get the best split, which would take long to find, but rows of four.
  if (ratios.length > 12) {
    const rows = [];
    for (let i = 0; i < ratios.length; i += 4) rows.push(ratios.slice(i, i + 4));
    return rows.map((row) => ({ row, height: Math.min(heightOf(row), heightOf(rows[0])) }));
  }
  let count = 1;
  let found = split(ratios, 1);
  while (found.lowest < PHOTO.lowest && count < ratios.length) found = split(ratios, ++count);
  return found.rows.map((row) => ({ row, height: heightOf(row) > PHOTO.highest ? PHOTO.short : heightOf(row) }));
}

async function renderOpen() {
  const list = (await chrome.runtime.sendMessage({ type: "private-list", stills: [...stills.keys()] }).catch(() => null)) || [];
  for (const w of list) if (w.still) stills.set(w.tabId, w.still);
  $("open-now").hidden = !list.length;
  $("close-all").hidden = $("show-all").hidden = list.length < 2;

  const ratios = list.map((w) => Math.min(Math.max(w.ratio || 16 / 9, 0.5), 2));
  const photos = list.map((w, i) => {
    const still = stills.get(w.tabId);
    const show = el("button", { type: "button", className: "photo-show", title: w.title }, still && el("img", { src: still, alt: "" }));
    show.setAttribute("aria-label", `Show ${w.title || "video"}`);
    show.addEventListener("click", () => showPrivate(w.tabId));
    const close = el("button", { type: "button", className: "photo-close", title: "Close", innerHTML: UI.close });
    close.setAttribute("aria-label", `Close ${w.title || "video"}`);
    const photo = el("div", { className: "photo" }, show, close);
    close.addEventListener("click", () => {
      photo.classList.add("going");
      chrome.runtime.sendMessage({ type: "private-close", tabId: w.tabId });
    });
    photo.classList.toggle("playing", Boolean(w.playing));
    photo.classList.toggle("pictured", Boolean(still || w.hasFailed));
    photo.style.setProperty("--turn", `${TURNS[i % TURNS.length] * Math.min(1, ratios[i])}deg`);
    return photo;
  });
  $("photos").replaceChildren(...(list.length ? inRows(ratios) : []).map(({ row, height }) =>
    el("div", { className: "photo-row" }, ...row.map((ratio) => {
      const photo = photos.shift();
      Object.assign(photo.style, { width: `${height / ratio}px`, height: `${height}px` });
      return photo;
    }))));
}

function showPrivate(tabId) {
  chrome.runtime.sendMessage({ type: "private-show", tabId }).then(() => window.close(), () => {});
}
$("show-all").addEventListener("click", () => showPrivate());
$("close-all").addEventListener("click", () => {
  for (const photo of document.querySelectorAll(".photo")) photo.classList.add("going");
  chrome.runtime.sendMessage({ type: "private-close" });
});

// A private window opened, closed, started or stopped while the panel is open.
let openTimer = 0;
function refreshOpen() {
  clearTimeout(openTimer);
  openTimer = setTimeout(renderOpen, 60);
}
chrome.windows.onRemoved.addListener(refreshOpen);
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "private-state" || !sender.tab) return;
  if (msg.state.still) stills.set(sender.tab.id, msg.state.still);
  refreshOpen();
});

// ---------- actions ----------

// background.js changes the list, so that a link opened at the same moment isn't lost.
const removeRows = (rows) => chrome.runtime.sendMessage({ type: "delete", rows });
const restoreRows = (rows) => chrome.runtime.sendMessage({ type: "restore", rows });

function showToast(text, undoFn) {
  clearTimeout(toastTimer);
  undo = undoFn || null;
  $("toast-text").textContent = text;
  $("toast-undo").hidden = !undoFn;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
    undo = null;
  }, undoFn ? 5000 : 1800);
}

$("toast-undo").addEventListener("click", () => {
  const fn = undo;
  $("toast").hidden = true;
  undo = null;
  fn?.();
});

async function copyLink(url) {
  try {
    await navigator.clipboard.writeText(url);
    showToast("Link copied");
  } catch {
    showToast("Couldn't copy the link");
  }
}

function deleteEntry(h) {
  removeRows([h]);
  showToast("Link deleted", () => restoreRows([h]));
}

// A video known to play only on Instagram goes straight to its private window. That one opens
// behind, because this panel closes when it loses the focus, and the window's sound needs the
// click that was made here (see private-player.js).
const PRIVATE_READY_MS = 3000;
async function playPrivately(url) {
  const src = toEmbed(url)?.src;
  if (!src) return false;
  let onReady;
  const ready = new Promise((resolve) => {
    onReady = (msg, sender) => {
      if (msg?.type === "private-ready") resolve(sender.tab?.id);
    };
    chrome.runtime.onMessage.addListener(onReady);
    setTimeout(resolve, PRIVATE_READY_MS);
  });
  const opened = await chrome.runtime.sendMessage({ type: "show-private", url, src, from: whatsappTab.id });
  if (opened?.tabId) {
    if ((await ready) === opened.tabId) chrome.tabs.sendMessage(opened.tabId, { type: "sound" }).catch(() => {});
    await chrome.runtime.sendMessage({ type: "private-show", tabId: opened.tabId });
  }
  chrome.runtime.onMessage.removeListener(onReady);
  return Boolean(opened);
}

async function playInWhatsApp(url) {
  if (!whatsappTab) return;
  try {
    if (await playPrivately(url)) return window.close();
    await chrome.runtime.sendMessage({ type: "attach" }); // in case that tab has no live player
    await chrome.tabs.sendMessage(whatsappTab.id, { type: "play", url });
    await chrome.tabs.update(whatsappTab.id, { active: true });
    await chrome.windows.update(whatsappTab.windowId, { focused: true });
    window.close();
  } catch {
    showToast("Couldn't reach WhatsApp Web");
  }
}

// Titles are written by strangers. A spreadsheet runs a cell that starts with one of these as a
// formula; the apostrophe makes it plain text.
function csvCell(v) {
  const text = String(v ?? "").replace(/^(?=[=+\-@\t\r])/, "'");
  return `"${text.replace(/"/g, '""')}"`;
}

$("export").addEventListener("click", () => {
  const lines = [["time", "site", "title", "chat", "url", "played_in_popup"].join(",")].concat(
    history.map((h) =>
      [new Date(h.at).toISOString(), providerOf(h) || hostOf(h.url), h.title, h.chat, h.url, h.played ? "yes" : "no"]
        .map(csvCell).join(",")
    )
  );
  const a = el("a", {
    href: URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv" })),
    download: `whatsapp-links-${new Date().toISOString().slice(0, 10)}.csv`,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// Clear all: confirm in place, then offer Undo.
function setConfirming(on) {
  $("history-actions").hidden = on;
  $("confirm").hidden = !on;
  if (on) {
    $("total").textContent = `Clear all ${history.length} links?`;
    $("confirm-no").focus();
  } else {
    render();
  }
}
$("clear").addEventListener("click", () => setConfirming(true));
$("confirm-no").addEventListener("click", () => {
  setConfirming(false);
  $("clear").focus();
});
$("confirm-yes").addEventListener("click", () => {
  const rows = history;
  removeRows(rows);
  setConfirming(false);
  showToast("History cleared", () => restoreRows(rows));
});

// ---------- filter and search ----------

for (const b of document.querySelectorAll(".tabs button")) {
  b.addEventListener("click", () => {
    filter = b.dataset.filter;
    for (const x of document.querySelectorAll(".tabs button")) {
      x.setAttribute("aria-selected", String(x === b));
    }
    renderAnew();
  });
}
// Another search or filter starts at the top.
function renderAnew() {
  $("list").replaceChildren();
  renderHistory();
}
$("search").addEventListener("input", renderAnew);
$("search").addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("search").value) {
    e.preventDefault();
    e.stopPropagation();
    $("search").value = "";
    renderAnew();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== $("search") && view === "history") {
    e.preventDefault();
    $("search").focus();
  }
});

// ---------- settings ----------

const saveSettings = () => chrome.storage.local.set({ settings });

// Made once: replacing a switch while it's being flipped would cut its animation short.
const siteSwitches = {}; // site -> its checkbox
for (const site of PROVIDERS) {
  const input = el("input", { type: "checkbox" });
  input.setAttribute("role", "switch");
  input.addEventListener("change", () => {
    settings.sites[site] = input.checked;
    saveSettings();
  });
  siteSwitches[site] = input;
  $("site-rows").append(
    el("label", { className: "site" },
      el("span", { className: "site-logo", innerHTML: BRANDS[site].svg }),
      el("span", { className: "row-title", textContent: site }),
      el("span", { className: "switch" }, input, el("span", { className: "track" })))
  );
}

function renderSettings() {
  $("enabled").checked = settings.enabled;
  $("enabled-sub").textContent = settings.enabled ? "Links open in a pop-up, not in a new tab" : "Videos open in new tabs";
  $("keep-history").checked = settings.keepHistory;
  $("multiple").checked = settings.multiple;

  for (const [site, input] of Object.entries(siteSwitches)) input.checked = settings.sites[site] !== false;
}

$("enabled").addEventListener("change", (e) => {
  settings.enabled = e.target.checked;
  saveSettings();
});
$("open-whatsapp").addEventListener("click", () => chrome.tabs.create({ url: "https://web.whatsapp.com/" }));
$("multiple").addEventListener("change", (e) => {
  settings.multiple = e.target.checked;
  saveSettings();
});
$("keep-history").addEventListener("change", (e) => {
  settings.keepHistory = e.target.checked;
  saveSettings();
});

// Only the user can change this one, in the browser's own settings. So it's a button that leads
// there, not a switch.
chrome.extension.isAllowedIncognitoAccess().then((allowed) => {
  const button = $("browser-settings");
  $("private-sub").textContent = allowed ? "On, for videos that sites block." : `Turn on “${privateSwitchName()}”.`;
  button.innerHTML = (allowed ? UI.check : "Turn on ") + UI.external;
  button.classList.toggle("done", allowed);
  button.title = "Browser settings";
  if (allowed) button.setAttribute("aria-label", "On. Open the browser's settings");
});
$("browser-settings").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "browser-settings" });
  window.close();
});

// The history is never the first thing to see: every time the panel opens, it's hidden again.
function showView(name) {
  const from = view;
  view = name;
  for (const id of ["home", "history", "settings"]) $(`view-${id}`).hidden = id !== name;
  if (!$("confirm").hidden) setConfirming(false);
  render();
  if (name === "history") $("search").focus();
  else if (name === "settings") $("view-settings").querySelector(".back").focus();
  else (from === "history" ? $("show-history") : $("open-settings")).focus();
}
$("open-settings").addEventListener("click", () => showView("settings"));
$("show-history").addEventListener("click", () => showView("history"));
for (const button of [$("hide-history"), ...document.querySelectorAll(".back")]) {
  button.addEventListener("click", () => showView("home"));
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || view === "home") return;
  e.preventDefault(); // it would close the panel
  showView("home");
});

// ---------- start ----------

$("open-settings").innerHTML = UI.settings;
for (const button of document.querySelectorAll(".back")) button.innerHTML = UI.back;
$("history-icon").innerHTML = UI.clock;
document.querySelector("#hide-history .btn-icon").innerHTML = UI.hide;
document.querySelector(".search-icon").innerHTML = UI.search;
$("version").textContent = `Link Player ${chrome.runtime.getManifest().version}`;
if (navigator.platform.startsWith("Mac")) $("mod").textContent = "⌘";

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.history) {
    history = changes.history.newValue || [];
    render();
  }
  if (changes.settings) {
    settings = readSettings({ settings: changes.settings.newValue });
    renderSettings();
    render();
  }
});

// Shown once it's complete, or it would grow while you look. The windows may take longer to answer
// than that is worth.
const OPEN_WAITS_MS = 150;
document.body.style.visibility = "hidden";
Promise.all([
  chrome.storage.local.get(["history", "settings", "enabled"]),
  chrome.tabs.query({ url: "https://web.whatsapp.com/*" }).catch(() => []),
  Promise.race([renderOpen(), new Promise((resolve) => setTimeout(resolve, OPEN_WAITS_MS))]),
]).then(([stored, tabs]) => {
  history = stored.history || [];
  settings = readSettings(stored);
  whatsappTab = tabs.find((tab) => !tab.incognito) || null;
  renderSettings();
  render();
}).finally(() => (document.body.style.visibility = ""));
