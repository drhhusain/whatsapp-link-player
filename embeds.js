// Turns a shared link into an embeddable player URL, or null when the link is not a
// supported video. Loaded by content.js, background.js, popup.js, player.js and
// player-solo.js.
(() => {
  const YOUTUBE_ID = /^[\w-]{11}$/;

  // "90", "1m30s", "1h2m3s" -> seconds
  function parseStart(t) {
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t);
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  }

  function youtube(u, host, parts) {
    let id = null;
    if (host === "youtu.be") id = parts[0];
    else if (u.pathname === "/watch") id = u.searchParams.get("v");
    else if (["shorts", "live", "embed"].includes(parts[0])) id = parts[1];
    if (!id || !YOUTUBE_ID.test(id)) return null;

    // WhatsApp Web's CSP allows https://*.youtube.com frames, so this embeds directly.
    const src = new URL(`https://www.youtube.com/embed/${id}`);
    // rel=0: related videos only from the same channel; iv_load_policy=3: no annotations.
    const params = { autoplay: "1", rel: "0", iv_load_policy: "3", playsinline: "1" };
    for (const [k, v] of Object.entries(params)) src.searchParams.set(k, v);
    const start = parseStart(u.searchParams.get("t") || u.searchParams.get("start"));
    if (start) src.searchParams.set("start", String(start));
    return { provider: "YouTube", src: src.href, direct: true, vertical: parts[0] === "shorts" };
  }

  function vimeo(parts) {
    if (!/^\d+$/.test(parts[0] || "")) return null;
    const src = new URL(`https://player.vimeo.com/video/${parts[0]}`);
    if (parts[1] && /^[0-9a-f]+$/i.test(parts[1])) src.searchParams.set("h", parts[1]); // unlisted hash
    src.searchParams.set("autoplay", "1");
    return { provider: "Vimeo", src: src.href, direct: false, vertical: false };
  }

  function loom(parts) {
    if (parts[0] !== "share" || !/^[\w-]+$/.test(parts[1] || "")) return null;
    return {
      provider: "Loom",
      src: `https://www.loom.com/embed/${parts[1]}?autoplay=1`,
      direct: false,
      vertical: false,
    };
  }

  // Facebook's embeddable player takes the public video URL as `href`. WhatsApp's CSP
  // blocks facebook.com frames, so it goes through the extension's player page.
  function facebookPlayer(href, vertical) {
    const src = new URL("https://www.facebook.com/plugins/video.php");
    src.searchParams.set("href", href);
    src.searchParams.set("show_text", "false");
    src.searchParams.set("autoplay", "1");
    return { provider: "Facebook", src: src.href, direct: false, vertical };
  }

  function facebook(u, host, parts) {
    // Short links only redirect to the real video; background.js follows them.
    if (host === "fb.watch" && parts[0]) {
      return { provider: "Facebook", needsResolve: true, vertical: false };
    }
    if (parts[0] === "share" && (parts[1] === "v" || parts[1] === "r") && parts[2]) {
      return { provider: "Facebook", needsResolve: true, vertical: parts[1] === "r" };
    }

    const numeric = (s) => (/^\d{5,}$/.test(s || "") ? s : null);
    if (parts[0] === "reel" && numeric(parts[1])) {
      return facebookPlayer(`https://www.facebook.com/reel/${parts[1]}`, true);
    }
    let id = null;
    if (parts[0] === "watch" || parts[0] === "video.php") id = numeric(u.searchParams.get("v"));
    else {
      // /<page>/videos/<id>, /<page>/videos/<slug>/<id>, /videos/<id>
      const i = parts.indexOf("videos");
      if (i !== -1) id = numeric(parts[i + 2]) || numeric(parts[i + 1]);
    }
    return id ? facebookPlayer(`https://www.facebook.com/watch/?v=${id}`, false) : null;
  }

  // A post on Instagram, X, Threads or Snapchat. player-solo.js strips it down to its video.
  const post = (provider, src, vertical) => ({ provider, src, direct: false, vertical });
  const shortLink = (provider, vertical = false) => ({ provider, needsResolve: true, vertical });
  const POST_ID = /^[\w-]{6,}$/;

  function instagram(parts) {
    if (parts[0] === "share") {
      return parts[1] ? shortLink("Instagram", parts[1] === "reel") : null;
    }
    // /reel/<id>, /reels/<id>, /p/<id>, /tv/<id>, each also under /<username>/
    const i = parts.findIndex((p) => ["reel", "reels", "p", "tv"].includes(p));
    const id = parts[i + 1];
    if (i === -1 || i > 1 || !POST_ID.test(id || "")) return null;
    const reel = parts[i].startsWith("reel");
    return post("Instagram", `https://www.instagram.com/${reel ? "reel" : "p"}/${id}/embed/`, reel);
  }

  function x(parts) {
    // /<user>/status/<id>, /i/status/<id>, /i/web/status/<id>
    const id = parts[parts.indexOf("status") + 1];
    if (!parts.includes("status") || !/^\d+$/.test(id || "")) return null;
    return post("X", `https://platform.twitter.com/embed/Tweet.html?id=${id}&dnt=true&theme=dark`, false);
  }

  function threads(parts) {
    const [user, kind, id] = parts;
    if (!/^@[\w.]+$/.test(user || "") || kind !== "post" || !POST_ID.test(id || "")) return null;
    return post("Threads", `https://www.threads.com/${user}/post/${id}/embed`, true);
  }

  function snapchat(parts) {
    if (parts[0] === "t" && parts[1]) return shortLink("Snapchat", true);
    // /spotlight/<id>, /@<user>/spotlight/<id>
    const id = parts[parts.indexOf("spotlight") + 1];
    if (!parts.includes("spotlight") || !POST_ID.test(id || "")) return null;
    return post("Snapchat", `https://www.snapchat.com/spotlight/${id}/embed`, true);
  }

  function toEmbed(raw) {
    let u;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.replace(/^(www|m|music|web|mbasic)\./, "");
    const parts = u.pathname.split("/").filter(Boolean);
    if (host === "youtu.be" || host === "youtube.com") return youtube(u, host, parts);
    if (host === "vimeo.com") return vimeo(parts);
    if (host === "loom.com") return loom(parts);
    if (host === "facebook.com" || host === "fb.watch") return facebook(u, host, parts);
    if (host === "instagram.com") return instagram(parts);
    if (host === "x.com" || host === "twitter.com" || host === "mobile.twitter.com") return x(parts);
    if (host === "threads.com" || host === "threads.net") return threads(parts);
    if (host === "snapchat.com") return snapchat(parts);
    return null;
  }

  // Player URLs the extension's player page agrees to frame (see player.js).
  const PLAYER_URLS = [
    /^https:\/\/player\.vimeo\.com\/video\//,
    /^https:\/\/www\.loom\.com\/embed\//,
    /^https:\/\/www\.facebook\.com\/plugins\/video\.php\?/,
    /^https:\/\/www\.instagram\.com\/(reel|p)\/[\w-]+\/embed\/$/,
    /^https:\/\/platform\.twitter\.com\/embed\/Tweet\.html\?/,
    /^https:\/\/www\.threads\.com\/@[\w.]+\/post\/[\w-]+\/embed$/,
    /^https:\/\/www\.snapchat\.com\/spotlight\/[\w-]+\/embed$/,
  ];
  const isPlayerUrl = (href) => PLAYER_URLS.some((re) => re.test(href));

  // Sites that can open in the pop-up, in the order the settings list them.
  const PROVIDERS = ["YouTube", "Instagram", "Facebook", "X", "Threads", "Snapchat", "Vimeo", "Loom"];
  const DEFAULT_SETTINGS = {
    enabled: true, // master switch: pop-up player on/off
    sites: Object.fromEntries(PROVIDERS.map((p) => [p, true])),
    multiple: false, // each video in its own pop-up, instead of replacing the last one
    keepHistory: true,
  };

  // Settings with defaults filled in. Older versions stored only `enabled`.
  function readSettings(stored) {
    const s = stored.settings || {};
    return {
      enabled: s.enabled ?? stored.enabled ?? true,
      sites: { ...DEFAULT_SETTINGS.sites, ...(s.sites || {}) },
      multiple: s.multiple ?? false,
      keepHistory: s.keepHistory ?? true,
    };
  }

  // A plain watch URL for a YouTube embed, for oEmbed lookups.
  function youtubeWatchUrl(embed) {
    const id = new URL(embed.src).pathname.split("/").pop();
    return `https://www.youtube.com/watch?v=${id}`;
  }

  // What the browser calls the switch that lets an extension run in private windows.
  function privateSwitchName() {
    const brands = (navigator.userAgentData?.brands || []).map((b) => b.brand);
    if (brands.includes("Brave")) return "Allow in Private";
    if (brands.includes("Microsoft Edge")) return "Allow in InPrivate";
    return "Allow in Incognito";
  }

  globalThis.__wlp = Object.assign(globalThis.__wlp || {}, {
    privateSwitchName, toEmbed, isPlayerUrl, PROVIDERS, DEFAULT_SETTINGS, readSettings, youtubeWatchUrl,
  });
})();
