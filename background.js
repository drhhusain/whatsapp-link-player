// Background service worker. It is the only writer of link history (so two WhatsApp tabs
// can't overwrite each other's entries), looks up video titles, follows Facebook short
// links to the video they point at, attaches the player to WhatsApp tabs already open, and
// lets embedded players start by themselves.
importScripts("embeds.js");

const { toEmbed, readSettings, youtubeWatchUrl } = globalThis.__wlp;
const HISTORY_LIMIT = 500;
const WHATSAPP = "https://web.whatsapp.com/*";

// ---------- attaching to open WhatsApp tabs ----------

// Chrome adds content scripts only when a page loads. A WhatsApp tab that was already open
// when the extension was installed, updated or switched back on would have none (or a dead
// copy) until reloaded, so attach to any tab where no live copy answers.
async function attachToOpenTabs() {
  const tabs = await chrome.tabs.query({ url: WHATSAPP, discarded: false });
  await Promise.all(tabs.filter((tab) => !tab.incognito).map((tab) => attachToTab(tab.id).catch(() => {})));
}

async function attachToTab(tabId) {
  const alive = await chrome.tabs.sendMessage(tabId, { type: "ping" }).catch(() => false);
  if (alive) return;
  const scripts = chrome.runtime.getManifest().content_scripts.filter((s) => s.matches.includes(WHATSAPP));
  for (const { js, world } of scripts) {
    await chrome.scripting.executeScript({ target: { tabId }, files: js, world: world || "ISOLATED" });
  }
}

// Runs every time this worker starts, which includes every install, update and restart.
const attached = attachToOpenTabs().catch(() => {});

// ---------- embed headers ----------

// Response headers dropped from embeds, only when this extension's player page is what loads
// them. The iframe's `allow` list in player.js still decides which features they get.
const DROPPED_HEADERS = [
  // These switch autoplay off for themselves.
  { header: "permissions-policy", sites: ["www.facebook.com", "www.instagram.com", "www.threads.com"] },
  // Lets every site embed it ("frame-ancestors *"), but to Chrome "*" leaves out extension pages.
  { header: "content-security-policy", sites: ["www.snapchat.com"] },
];

chrome.declarativeNetRequest.updateDynamicRules({
  removeRuleIds: DROPPED_HEADERS.map((_, i) => i + 1),
  addRules: DROPPED_HEADERS.map(({ header, sites }, i) => ({
    id: i + 1,
    condition: {
      requestDomains: sites,
      resourceTypes: ["sub_frame"],
      initiatorDomains: [chrome.runtime.id],
    },
    action: { type: "modifyHeaders", responseHeaders: [{ header, operation: "remove" }] },
  })),
}).catch((error) => console.error("Embed header rules not set:", error));

// ---------- history ----------

// Every history change runs in order, each reading the latest stored list.
let historyQueue = Promise.resolve();
function updateHistory(change) {
  historyQueue = historyQueue
    .then(async () => {
      const { history = [] } = await chrome.storage.local.get("history");
      const next = change(history);
      if (next) await chrome.storage.local.set({ history: next.slice(0, HISTORY_LIMIT) });
    })
    .catch(() => {});
  return historyQueue;
}

// The same link can come with different tracking codes, and the same video in different forms
// (youtu.be/…, youtube.com/watch?v=…).
const TRACKING = /^(utm_.+|fbclid|gclid|igshid|igsh|si)$/;
function linkKey(url) {
  try {
    const u = new URL(toEmbed(url)?.src || url);
    u.searchParams.delete("start"); // same video, from another moment
    for (const name of [...u.searchParams.keys()]) if (TRACKING.test(name)) u.searchParams.delete(name);
    return u.href;
  } catch {
    return url;
  }
}

// One row per link per day. Opening a link again moves its row to the top, with the newest time.
// If it was shared in several chats, the row names them all, the latest first.
function mergeRepeats(history) {
  const rows = new Map();
  for (const entry of history) { // newest first
    const key = `${new Date(entry.at).toDateString()} ${linkKey(entry.url)}`;
    const row = rows.get(key);
    if (!row) {
      rows.set(key, { ...entry });
      continue;
    }
    const chats = [row.chat, entry.chat].filter(Boolean).join(", ").split(", ");
    row.chat = [...new Set(chats)].join(", ");
    row.title ||= entry.title;
    row.author ||= entry.author;
    if (entry.video === false) row.video ??= false;
  }
  return [...rows.values()];
}

// Links saved by an early version, or while offline, have no title. One at a time, so that a
// site doesn't get dozens of requests at once.
async function fillTitles() {
  const { history = [], ...stored } = await chrome.storage.local.get(["history", "settings", "enabled"]);
  if (!readSettings(stored).keepHistory || !navigator.onLine) return;
  // Some videos never give a title (deleted, private): ask once more each day, not at every start.
  const isDue = (e) => !e.title && toEmbed(e.url) && !(Date.now() - e.askedAt < 864e5);
  const urls = new Set(history.filter(isDue).map((e) => e.url));
  for (const url of urls) {
    const provider = toEmbed(url).provider;
    const meta = await getMeta(url);
    await updateHistory((h) => h.map((e) => (e.url === url && !e.title ? { ...e, provider, askedAt: Date.now(), ...meta } : e)));
  }
}

// Brings history from earlier versions up to date, then again looks for titles that are missing.
const isWebLink = (e) => /^https?:/.test(e.url) && !e.url.startsWith("https://web.whatsapp.com/");
chrome.runtime.onInstalled.addListener(() =>
  updateHistory((h) => mergeRepeats(h.filter(isWebLink))).then(fillTitles));
chrome.runtime.onStartup.addListener(fillTitles);

async function logEntry(entry) {
  const settings = readSettings(await chrome.storage.local.get(["settings", "enabled"]));
  if (!settings.keepHistory) return;
  await updateHistory((h) => mergeRepeats([entry, ...h]));
  const meta = await getMeta(entry.url);
  if (meta) updateHistory((h) => h.map((e) => (e.id === entry.id ? { ...e, ...meta } : e)));
}

// A post that turned out to have no playable video: open it normally, and list it as a link.
async function openWithoutVideo({ url, certain }, sender) {
  if (!/^https?:/.test(url)) return;
  await chrome.tabs.create({
    url,
    ...(sender.tab && { windowId: sender.tab.windowId, index: sender.tab.index + 1, openerTabId: sender.tab.id }),
  });
  if (certain) await updateHistory((h) => h.map((e) => (e.url === url ? { ...e, played: false, video: false } : e)));
}

// A video that was once taken for a post without one.
const markPlayed = (url) =>
  updateHistory((h) =>
    h.some((e) => e.url === url && e.video === false) &&
    h.map((e) => (e.url === url ? { ...e, played: true, video: undefined } : e)));

// The panel's changes. They go through here too, so that they and a link opened at the same
// moment can't overwrite each other. `rows` are history entries.
const isSameRow = (a) => (b) => a.at === b.at && a.url === b.url;
const deleteRows = (rows) => updateHistory((h) => h.filter((e) => !rows.some(isSameRow(e))));
const restoreRows = (rows) =>
  updateHistory((h) =>
    mergeRepeats([...h, ...rows.filter((e) => !h.some(isSameRow(e)))].sort((a, b) => b.at - a.at)));

// ---------- titles ----------

const metaCache = new Map(); // url -> Promise<{ title, author } | null>

const LOOKUP_MS = 10000;

async function getJson(url) {
  const res = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(LOOKUP_MS) });
  return res.ok ? res.json() : null;
}

// A page's <head>, which has its title and address tags. The rest can be megabytes and take
// seconds, so it isn't downloaded.
async function getHead(url) {
  const res = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(LOOKUP_MS) });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let html = "";
  while (!html.includes("</head>")) {
    const { done, value } = await reader.read();
    if (done) break;
    html += value;
  }
  reader.cancel().catch(() => {});
  return { url: res.url, html };
}

// og:title is `Name on Instagram: "caption"`, `Name (@user) on Threads` or `Name on Snapchat`.
// Threads puts the post's text in og:description.
function describePost(html) {
  const [, author, site, caption] =
    (readTag(html, "property", "og:title") || "").match(/^(.+?) on (Instagram|Threads|Snapchat)(?::\s*([\s\S]*))?$/) || [];
  if (!author) return null;
  const text = site === "Threads" ? readTag(html, "property", "og:description") : caption;
  const title = (text || "").replace(/^["“\s]+|["”\s]+$/g, "").replace(/\s+/g, " ");
  return { title: title || `${author} on ${site}`, author_name: title ? author : null };
}

// X's oEmbed has the post's text only as HTML.
function postText(html) {
  const p = (html || "").match(/<p[^>]*>([\s\S]*?)<\/p>/);
  if (!p) return null;
  const text = decodeEntities(p[1].replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, ""));
  return text.replace(/(https?:\/\/t\.co\/|pic\.twitter\.com\/)\S+/g, "").replace(/\s+/g, " ").trim();
}

// Facebook titles look like "2.8M views · 1.3K reactions | Real title | Facebook".
const cleanFacebookTitle = (t) => {
  t = (t || "").replace(/\s*\|\s*Facebook\s*$/i, "").trim();
  const parts = t.split(" | ");
  if (parts.length > 1 && /\b(views?|reactions?|comments?|shares?|plays?)\b/i.test(parts[0])) {
    t = parts.slice(1).join(" | ").trim();
  }
  return t && !/^(facebook|log in|log into facebook)/i.test(t) ? t : null;
};

function readTag(html, attr, name) {
  const tag = html.match(new RegExp(`<meta[^>]+${attr}="${name}"[^>]*>`, "i"));
  const content = tag && tag[0].match(/content="([^"]*)"/i);
  return content ? decodeEntities(content[1]) : null;
}

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

async function fetchMeta(url) {
  let embed = toEmbed(url);
  if (embed?.needsResolve) {
    const finalUrl = await resolveShortLink(url);
    embed = finalUrl ? toEmbed(finalUrl) : null;
    url = finalUrl || url;
  }
  if (!embed) return null;
  const enc = encodeURIComponent;
  let data = null;
  if (embed.provider === "YouTube") {
    data = await getJson(`https://www.youtube.com/oembed?format=json&url=${enc(youtubeWatchUrl(embed))}`);
  } else if (embed.provider === "Vimeo") {
    data = await getJson(`https://vimeo.com/api/oembed.json?url=${enc(url)}`);
  } else if (embed.provider === "Loom") {
    data = await getJson(`https://www.loom.com/v1/oembed?url=${enc(url)}`);
  } else if (embed.provider === "X") {
    const post = await getJson(`https://publish.x.com/oembed?omit_script=1&url=${enc(url)}`);
    data = post && { title: postText(post.html) || `Post by ${post.author_name}`, author_name: post.author_name };
  } else if (embed.provider !== "Facebook") {
    // Instagram, Threads and Snapchat describe the post in the page's own tags.
    data = describePost((await getHead(url)).html);
  } else {
    // Facebook's oEmbed needs an app token; the page's own tags carry the title.
    const { html } = await getHead(new URL(embed.src).searchParams.get("href")); // without tracking codes
    data = { title: cleanFacebookTitle(readTag(html, "property", "og:title")) };
  }
  if (!data?.title) return null;
  return { title: String(data.title).slice(0, 300), author: data.author_name || null };
}

// The history remembers titles across restarts of this worker, which Chrome stops when idle.
async function findMeta(url) {
  const { history = [] } = await chrome.storage.local.get("history");
  const known = history.find((e) => e.url === url && e.title);
  return known ? { title: known.title, author: known.author } : fetchMeta(url);
}

function getMeta(url) {
  if (!metaCache.has(url)) {
    const lookup = findMeta(url).catch(() => null);
    metaCache.set(url, lookup);
    lookup.then((meta) => meta || metaCache.delete(url)); // try again next time
    if (metaCache.size > 200) metaCache.delete(metaCache.keys().next().value);
  }
  return metaCache.get(url);
}

// ---------- short links ----------

const SHORT_HOSTS = /^(fb\.watch|(www\.|m\.|web\.)?facebook\.com|(www\.)?instagram\.com|(www\.)?snapchat\.com)$/;

// fb.watch/…, facebook.com/share/…, instagram.com/share/… and snapchat.com/t/… only redirect.
// Follow them and find a playable video URL. Without your login, like the player: a video that
// needs it wouldn't play in the pop-up anyway.
async function resolveShortLink(url) {
  if (!SHORT_HOSTS.test(new URL(url).hostname)) return null;
  const { url: finalUrl, html } = await getHead(url);

  const candidates = [finalUrl];
  const next = new URL(finalUrl).searchParams.get("next"); // login wall keeps the target here
  if (next) candidates.push(next);
  for (const m of html.matchAll(/<(?:link|meta)[^>]+(?:rel="canonical"|property="og:url")[^>]*>/g)) {
    const href = m[0].match(/(?:href|content)="([^"]+)"/);
    if (href) candidates.push(href[1].replace(/&amp;/g, "&"));
  }
  return candidates.find((c) => {
    const e = toEmbed(c);
    return e && !e.needsResolve;
  }) || null;
}

// ---------- private window ----------

// Instagram lets some videos play only on Instagram. For those, the pop-up offers its page in a
// small private window. private-player.js leaves only the video.
const PRIVATE_WINDOW = { type: "popup", incognito: true, width: 420, height: 780 };
const INSTAGRAM_POST = /^https:\/\/www\.instagram\.com\/(reel|p)\/[\w-]+\//;
// The same video can be /reel/<id>, /p/<id> or /<user>/reel/<id>.
const postId = (url) => url?.match(/^https:\/\/www\.instagram\.com\/(?:[\w.]+\/)?(?:reel|p)\/([\w-]+)/)?.[1];

const WINDOW_GAP = 12; // between windows side by side
const WINDOW_STEP = 36; // between windows on top of each other

// The open ones, oldest first: { windowId, tabId, post, slot, from }, `from` being
// the WhatsApp tab. Changes run in order. Chrome forgets the list when the extension restarts
// (update, reload), but the windows stay, so then it's made again from them.
let privateQueue = Promise.resolve();
function withPrivateWindows(job) {
  const result = privateQueue.then(async () => {
    let { privateWindows } = await chrome.storage.session.get("privateWindows");
    if (!privateWindows) {
      privateWindows = await findPrivateWindows().catch(() => []);
      await chrome.storage.session.set({ privateWindows });
    }
    const { next, value } = await job(privateWindows);
    if (next) {
      await chrome.storage.session.set({ privateWindows: next });
      tellPrivateCount(next.length);
    }
    return value;
  });
  privateQueue = result.catch(() => {});
  return result;
}

// The windows an earlier run of the extension opened: private-player.js left its mark in them.
// Their copy of it is cut off from the extension, so each gets a new one.
async function findPrivateWindows() {
  if (!(await chrome.extension.isAllowedIncognitoAccess())) return [];
  const windows = await chrome.windows.getAll({ populate: true, windowTypes: ["popup"] });
  const candidates = windows.filter((w) => w.incognito && postId(w.tabs[0]?.url));
  const ours = await Promise.all(candidates.map(async (w) => {
    const tabId = w.tabs[0].id;
    const hasMark = () => document.documentElement.hasAttribute("data-wlp-private");
    const [mark] = await chrome.scripting
      .executeScript({ target: { tabId }, func: hasMark, injectImmediately: true })
      .catch(() => []);
    if (!mark?.result) return null;
    await showOnlyVideo(tabId).catch(() => {});
    return { windowId: w.id, tabId, post: postId(w.tabs[0].url), left: w.left };
  }));
  // New windows are placed from right to left.
  return ours.filter(Boolean).sort((a, b) => b.left - a.left).map(({ left, ...w }, slot) => ({ ...w, slot }));
}
withPrivateWindows(() => ({})).catch(() => {}); // right after a restart, not only when needed

// For the pile on WhatsApp Web (private-stack.js).
async function tellPrivateCount(count) {
  const tabs = await chrome.tabs.query({ url: WHATSAPP, discarded: false });
  for (const tab of tabs) chrome.tabs.sendMessage(tab.id, { type: "private-windows", count }).catch(() => {});
}

async function bringForward({ windowId }) {
  const { state } = await chrome.windows.get(windowId);
  await chrome.windows.update(windowId, { focused: true, ...(state === "minimized" && { state: "normal" }) });
}

// The one that played last ends up in front, and so goes on playing.
const bringAllForward = () =>
  withPrivateWindows(async (open) => {
    const { privateTurn } = await chrome.storage.session.get("privateTurn");
    const inOrder = [...open].sort((a, b) => (a.tabId === privateTurn) - (b.tabId === privateTurn));
    for (const entry of inOrder) await bringForward(entry).catch(() => {});
    return {};
  });

// What the pile lists, newest first.
const listPrivateWindows = () =>
  withPrivateWindows(async (open) => {
    const { history = [] } = await chrome.storage.local.get("history");
    const list = await Promise.all(open.map(async ({ tabId, post }) => {
      const about = await chrome.tabs.sendMessage(tabId, { type: "describe" }).catch(() => null);
      const title = history.find((e) => e.title && postId(toEmbed(e.url)?.src) === post)?.title;
      return { tabId, ...about, title: title || about?.title || "" };
    }));
    return { value: list.reverse() };
  });

// `tabId` is one of the pile's list; without it, all of them.
const closePrivateWindows = (tabId) =>
  withPrivateWindows(async (open) => {
    const closing = open.filter((w) => tabId === undefined || w.tabId === tabId);
    for (const w of closing) await chrome.windows.remove(w.windowId).catch(() => {});
    return { next: open.filter((w) => !closing.includes(w)) };
  });

const bringOneForward = (tabId) =>
  withPrivateWindows(async (open) => {
    const entry = open.find((w) => w.tabId === tabId);
    if (entry) await bringForward(entry).catch(() => {});
    return {};
  });

const askForClick = (tabId) =>
  withPrivateWindows((open) => {
    const from = open.find((w) => w.tabId === tabId)?.from;
    if (from) chrome.tabs.sendMessage(from, { type: "private-ready", tabId }).catch(() => {});
    return {};
  }).catch(() => {});

// One video at a time, over all private windows and pop-ups. `playing` is the private tab that
// started, or null when a pop-up did.
const passTurn = (playing) =>
  withPrivateWindows(async (open) => {
    if (playing !== null && !open.some((w) => w.tabId === playing)) return {};
    for (const w of open) if (w.tabId !== playing) chrome.tabs.sendMessage(w.tabId, { type: "hold" }).catch(() => {});
    if (playing === null) return {};
    await chrome.storage.session.set({ privateTurn: playing });
    const tabs = await chrome.tabs.query({ url: WHATSAPP, discarded: false });
    for (const tab of tabs) chrome.tabs.sendMessage(tab.id, { type: "hold" }).catch(() => {});
    return {};
  }).catch(() => {});

chrome.windows.onRemoved.addListener((windowId) =>
  withPrivateWindows((open) => {
    const left = open.filter((w) => w.windowId !== windowId);
    return { next: left.length < open.length ? left : null };
  }).catch(() => {}));

// True when the video already has a private window, which then comes to the front.
const showPrivateWindow = (url) =>
  withPrivateWindows(async (open) => {
    const same = open.find((w) => w.post === postId(url));
    if (same) await bringForward(same);
    return { value: Boolean(same) };
  });

// False when the browser doesn't let the extension into private windows.
async function watchPrivately(playerUrl, sender) {
  const url = playerUrl.match(INSTAGRAM_POST)?.[0];
  if (!url || !sender.tab || !(await chrome.extension.isAllowedIncognitoAccess())) return false;
  const { multiple } = readSettings(await chrome.storage.local.get(["settings", "enabled"]));

  return withPrivateWindows(async (open) => {
    const same = open.find((w) => w.post === postId(url));
    if (same) {
      await bringForward(same);
      return { value: true };
    }
    // As with the pop-ups: one at a time, unless the user wants several.
    if (!multiple) {
      for (const w of open) await chrome.windows.remove(w.windowId).catch(() => {});
      open = [];
    }
    const slots = open.map((w) => w.slot);
    let slot = 0;
    while (slots.includes(slot)) slot++;
    const created = await createPrivateWindow(url, slot, await chrome.windows.get(sender.tab.windowId));
    const tabId = created.tabs[0].id;
    showOnlyVideo(tabId).catch(() => {}); // fails if the page hasn't begun; see below
    return { next: [...open, { windowId: created.id, tabId, post: postId(url), slot, from: sender.tab.id }], value: true };
  });
}

// Side by side from the browser's bottom right corner, then on top of those, a step higher.
function createPrivateWindow(url, slot, browser) {
  const width = Math.min(PRIVATE_WINDOW.width, browser.width);
  const height = Math.min(PRIVATE_WINDOW.height, browser.height);
  const columns = Math.max(1, Math.floor((browser.width + WINDOW_GAP) / (width + WINDOW_GAP)));
  const layer = Math.floor(slot / columns);
  const small = { ...PRIVATE_WINDOW, url, width, height };
  const place = {
    left: browser.left + browser.width - width - (slot % columns) * (width + WINDOW_GAP),
    top: Math.max(browser.top, browser.top + browser.height - height - layer * WINDOW_STEP),
  };
  // Chrome refuses a place that is mostly off the screen. Then it may choose one itself.
  return chrome.windows.create({ ...small, ...place }).catch(() => chrome.windows.create(small));
}

async function showOnlyVideo(tabId) {
  const target = { tabId };
  await chrome.scripting.insertCSS({ target, files: ["player-solo.css"] });
  await chrome.scripting.executeScript({ target, files: ["private-player.js"], injectImmediately: true });
}

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.status !== "loading" || !tab.incognito || !postId(tab.url)) return;
  // The window may still be opening: then it's on the list once the queue is through.
  const isOurs = await withPrivateWindows((open) => ({ value: open.some((w) => w.tabId === tabId) }));
  if (isOurs) showOnlyVideo(tabId).catch(() => {});
});

// ---------- messages ----------

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === "attach") {
    attached.then(attachToOpenTabs).then(() => reply(true), () => reply(false));
    return true;
  }
  if (msg?.type === "zoom" && sender.tab) {
    chrome.tabs.getZoom(sender.tab.id).then(reply, () => reply(1));
    return true;
  }
  if ((msg?.type === "delete" || msg?.type === "restore") && Array.isArray(msg.rows)) {
    (msg.type === "delete" ? deleteRows : restoreRows)(msg.rows).then(() => reply(true));
    return true;
  }
  if (msg?.type === "private-count") {
    withPrivateWindows((open) => ({ value: open.length })).then(reply, () => reply(0));
    return true;
  }
  if (msg?.type === "private-playing" || msg?.type === "popup-playing") {
    if (sender.tab) passTurn(msg.type === "private-playing" ? sender.tab.id : null);
    return;
  }
  // Hands the user's click over to the private window, see private-player.js: the window's page is
  // there, so WhatsApp's page, where the click was, sends it a message. It loses the click if
  // anything here waits before passing it on.
  if (msg?.type === "private-ready") {
    if (sender.tab) askForClick(sender.tab.id);
    return;
  }
  if (msg?.type === "private-click" && Number.isInteger(msg.tabId)) {
    chrome.tabs.sendMessage(msg.tabId, { type: "sound" }).catch(() => {});
    return;
  }
  if (msg?.type === "private-list") {
    listPrivateWindows().then(reply, () => reply([]));
    return true;
  }
  if (msg?.type === "private-show") {
    (msg.tabId === undefined ? bringAllForward() : bringOneForward(msg.tabId)).catch(() => {});
    return;
  }
  if (msg?.type === "private-close") {
    closePrivateWindows(msg.tabId).catch(() => {});
    return;
  }
  if (msg?.type === "browser-settings") {
    chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
    return;
  }
  if (!msg || typeof msg.url !== "string") return;
  if (msg.type === "show-private") {
    showPrivateWindow(msg.url).then(reply, () => reply(false));
    return true;
  }
  if (msg.type === "watch-private") {
    watchPrivately(msg.url, sender).then(reply, () => reply(false));
    return true;
  }
  if (msg.type === "log" && msg.entry) {
    logEntry({ ...msg.entry, url: msg.url });
    return;
  }
  if (msg.type === "no-video") {
    openWithoutVideo(msg, sender).catch(() => {});
    return;
  }
  if (msg.type === "played") {
    markPlayed(msg.url);
    return;
  }
  const job = msg.type === "resolve" ? resolveShortLink(msg.url)
    : msg.type === "meta" ? getMeta(msg.url)
    : null;
  if (!job) return;
  job.then(reply, () => reply(null));
  return true; // reply comes later
});
