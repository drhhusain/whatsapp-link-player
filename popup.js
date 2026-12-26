// History panel and settings (the extension's toolbar popup).
const { toEmbed, readSettings, privateSwitchName, PROVIDERS, BRANDS, UI } = globalThis.__wlp;
const $ = (id) => document.getElementById(id);

let history = [];
let settings = readSettings({});
let filter = "all";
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
  const tile = el("span", { className: "tile" });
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

  const meta = el("span", { className: "meta" });
  metaOf(h).forEach((part, i) => {
    if (i) meta.append(el("span", { className: "dot", textContent: "·" }));
    meta.append(highlighted(part, q));
  });
  main.append(
    tile,
    el("span", { className: "text" },
      el("span", { className: "title" }, highlighted(title, q)),
      el("span", { className: "sub" }, meta, el("span", { className: "time", textContent: timeLabel(h.at) })))
  );

  const actions = el("span", { className: "actions" });
  if (plays) actions.append(actionButton(UI.external, "Open in a new tab", "open", () => chrome.tabs.create({ url: h.url })));
  actions.append(
    actionButton(UI.copy, "Copy link", "copy", () => copyLink(h.url)),
    actionButton(UI.trash, "Delete", "del", () => deleteEntry(h))
  );
  return el("div", { className: "item", role: "listitem" }, main, actions);
}

function render() {
  const q = $("search").value.trim().toLowerCase();
  const rows = history.filter((h) => matches(h, q));

  // Filter counts follow the search, so each tab says what it would show.
  const found = history.filter((h) => textMatch(h, q));
  const videos = found.filter(isVideo).length;
  const counts = { all: found.length, videos, links: found.length - videos };
  for (const b of document.querySelectorAll(".segmented button")) {
    b.querySelector(".count").textContent = counts[b.dataset.filter];
  }

  const list = $("list");
  const nodes = [];
  let lastDay = null;
  for (const h of rows) {
    const day = startOfDay(h.at);
    if (day !== lastDay) {
      nodes.push(el("div", { className: "day", role: "presentation", textContent: dayLabel(h.at) }));
      lastDay = day;
    }
    nodes.push(renderItem(h, q));
  }
  list.replaceChildren(...nodes);

  const empty = !rows.length;
  $("tools").hidden = !history.length; // nothing to search yet
  $("open-whatsapp").hidden = Boolean(history.length || whatsappTab);
  list.hidden = empty;
  $("empty").hidden = !empty;
  if (empty) {
    const [icon, title, text] = !history.length
      ? [UI.link, settings.keepHistory ? "No links yet" : "History is off",
         settings.keepHistory ? "Click a link in a WhatsApp Web chat. Videos play in a pop-up, and every link you open is listed here." : "Turn on “Save links I open” in Settings to keep a list of the links you open."]
      : q
        ? [UI.search, "No matches", `Nothing matches “${$("search").value.trim()}”.`]
        : [UI.link, filter === "videos" ? "No videos yet" : "No other links yet", "Try another filter."];
    $("empty").querySelector(".empty-icon").innerHTML = icon;
    $("empty").querySelector(".empty-title").textContent = title;
    $("empty").querySelector(".empty-text").textContent = text;
  }

  $("total").textContent = history.length ? `${history.length} link${history.length === 1 ? "" : "s"} saved` : "No links saved";
  $("export").disabled = !history.length;
  $("clear").disabled = !history.length;
}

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

for (const b of document.querySelectorAll(".segmented button")) {
  b.addEventListener("click", () => {
    filter = b.dataset.filter;
    for (const x of document.querySelectorAll(".segmented button")) {
      x.setAttribute("aria-selected", String(x === b));
    }
    render();
  });
}
$("search").addEventListener("input", render);
$("search").addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("search").value) {
    e.preventDefault();
    $("search").value = "";
    render();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== $("search") && !$("view-history").hidden) {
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
  $("off-banner").hidden = settings.enabled;
  $("keep-history").checked = settings.keepHistory;
  $("multiple").checked = settings.multiple;

  for (const [site, input] of Object.entries(siteSwitches)) input.checked = settings.sites[site] !== false;
}

$("enabled").addEventListener("change", (e) => {
  settings.enabled = e.target.checked;
  saveSettings();
});
$("turn-on").addEventListener("click", () => {
  settings.enabled = true;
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

// Only the user can change this one, in the browser's own settings.
$("browser-settings").insertAdjacentHTML("beforeend", UI.external);
$("browser-settings").title = "Opens your browser's page for this extension";
$("browser-settings").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "browser-settings" });
  window.close();
});
chrome.extension.isAllowedIncognitoAccess().then((allowed) => {
  $("private-status").textContent = `“${privateSwitchName()}” is ${allowed ? "on" : "off"}.`;
});

function showView(name) {
  $("view-history").hidden = name !== "history";
  $("view-settings").hidden = name !== "settings";
  if (!$("confirm").hidden) setConfirming(false);
  (name === "settings" ? $("close-settings") : $("open-settings")).focus();
}
$("open-settings").addEventListener("click", () => showView("settings"));
$("close-settings").addEventListener("click", () => showView("history"));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("view-settings").hidden) {
    e.preventDefault();
    showView("history");
  }
});

// ---------- start ----------

$("open-settings").innerHTML = UI.settings;
$("close-settings").innerHTML = UI.back;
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

Promise.all([
  chrome.storage.local.get(["history", "settings", "enabled"]),
  chrome.tabs.query({ url: "https://web.whatsapp.com/*" }).catch(() => []),
]).then(([stored, tabs]) => {
  history = stored.history || [];
  settings = readSettings(stored);
  whatsappTab = tabs.find((tab) => !tab.incognito) || null;
  renderSettings();
  render();
});
