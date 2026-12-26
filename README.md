# Link Player for WhatsApp Web

A Chrome extension for WhatsApp Web. It plays shared videos in a floating window inside WhatsApp, instead of opening a new tab, and keeps a searchable history of the links you open.

- **Videos play in place:** YouTube (videos, Shorts, live, `t=` start times), Instagram (Reels and video posts), Facebook (videos, Reels, short links), X, Threads, Snapchat Spotlight, Vimeo and Loom.
- **Posts without a playable video** (a text post on X, a photo on Instagram) open in a new tab by themselves after a second or two.
- **Instagram videos that Instagram blocks on other sites** open in a small private window by themselves, once your browser allows it. See [Blocked Instagram videos](#blocked-instagram-videos).
- **Other links** open in a new tab, as usual.
- **History:** links you click are saved with the chat they came from and the time, and videos with their title. Click the toolbar icon, then **Show**, to see the list.

## Install

![Animated guide: download the ZIP from GitHub, unzip it, open chrome://extensions, turn on Developer mode, click Load unpacked and select the folder, then click a video link in WhatsApp Web](docs/install.gif)

You need Chrome on a computer. It takes about a minute.

1. **Download:** on this page, click the green **Code** button, then **Download ZIP**.
2. **Unzip:** double-click the ZIP. On Windows, right-click it and choose **Extract All**. Move the folder somewhere you'll keep it, because Chrome runs the extension from there.
3. **Open the extensions page:** copy this, paste it into Chrome's address bar and press Enter.

   ```text
   chrome://extensions
   ```

4. **Turn on Developer mode** with the switch at the top right.
5. **Click Load unpacked** and select the folder that has `manifest.json` directly inside it.

   > **On Windows**, unzipping usually makes a folder inside a folder with the same name. Select the **inner** one:
   >
   > ```text
   > whatsapp-link-player-main        ← not this one
   > └── whatsapp-link-player-main    ← select this one
   >     ├── manifest.json
   >     └── …
   > ```

6. **Try it:** open [WhatsApp Web](https://web.whatsapp.com) and click a video link in a chat.

To see your link history and the settings, click the puzzle icon in Chrome's toolbar, then **Link Player**. Click the pin next to it to keep it in the toolbar.

It's tested in Chrome and Brave. Edge, Opera and other Chromium browsers should work the same way. Firefox and Safari aren't supported.

### Update

Download the ZIP again and replace the files in your folder. Then click the reload icon on the Link Player card in `chrome://extensions`. WhatsApp tabs that are already open pick up the new version by themselves.

### If something doesn't work

| Problem | Fix |
| --- | --- |
| "Manifest file is missing or unreadable" | You selected the outer folder. Click **Retry** or **Load unpacked**, open `whatsapp-link-player-main`, and select the `whatsapp-link-player-main` folder inside it. |
| The extension vanished or stopped loading | The folder was moved or deleted. Put it back, or click **Load unpacked** again. |
| Links still open in a tab | Click the toolbar icon and check that **Play videos in WhatsApp** is on, and that the site is on in Settings. |
| The private window shows Instagram's whole page or a login | Instagram sometimes asks for a login, or changed its page. Close the window and try again later. |
| A video says it's unavailable | Its owner may not allow embedding, or it needs you to be signed in. Click ↗ to open it on its own site. |

## Uninstall

Click **Remove** on the Link Player card in `chrome://extensions`. This also deletes your link history.

## The player window

- The title bar shows the site's logo and the video's real title.
- **Move:** drag the video itself, anywhere except its progress bar, or the title bar. A click without moving still plays or pauses.
- **Resize:** drag any edge or corner. The window keeps its shape, so the video always fits. The smallest size is 160×90, or 90×160 for tall videos. Size and position are remembered, separately for wide, square and tall videos. The window takes each video's own shape once it loads.
- **Enlarge:** click ⤢ in the title bar, or double-click the bar. The same restores it. Narrow windows have only the double-click.
- **Plays at once, with sound**, on every site.
- **Stays out of the way:** it opens above the message box, and after you click a video, typing goes on in the chat.
- **Close:** ✕, or `Esc`. While you're typing or searching in WhatsApp, `Esc` belongs to WhatsApp, unless you're pointing at the pop-up. The ↗ button opens the video on its own site.
- `Ctrl`-click or `⌘`-click a link to open it in a tab without the player. Links opened this way aren't saved in the history.

While a video plays you see only the video. The title bar shows while the pointer is over the window, and the video's controls show while it is over the player. Both go as soon as the pointer leaves, even when the video is paused. Facebook's recommended videos are removed.

### Multiple pop-ups

Off by default: a new video replaces the last one. Turn on **Keep several videos open** in Settings to open each video in its own pop-up.

- **One plays at a time.** Opening or starting a video pauses the others where they are. Click a paused one to carry on; that pauses the rest.
- **Placement:** a new pop-up takes a free spot, a little smaller if needed. When the screen is full, they stack.
- **Click a pop-up** to bring it to the front.
- **The same link again** brings its open pop-up forward and plays it, instead of opening a copy.
- **Close:** ✕ closes that one, `Esc` the front one, and `Shift`+`Esc` or `Shift`-click on ✕ all of them.

## The panel

Click the extension's toolbar icon.

- **Play videos in WhatsApp** turns the player on or off. When it's off, links open in tabs and are still recorded.
- **Open now** shows your open private windows as pictures: click one to go to its window, or ✕ to close it. It's there only while a window is open.
- **History** says how many links are saved. Click **Show** for the list. It's hidden again every time you open the panel, so that nobody sees it by accident. It isn't locked: anyone using your computer can show it.

**The history:**

- **Click a video** to play it in your WhatsApp Web tab. Any other link opens in a new tab, and so do videos when no WhatsApp Web tab is open or the player is off.
- **Point at a row** for **Open in a new tab**, **Copy link** and **Delete**. Deleting can be undone from the message that appears.
- **Opening a link again** the same day moves its row to the top instead of adding another. If it came from several chats, the row names them all.
- **Search** titles, chats and links. `Esc` clears the search, and pressed again goes back.
- **Filter:** All, Videos, or Other links. The counts follow your search.

**Settings** (the sliders icon):

- **Keep several videos open:** see [Multiple pop-ups](#multiple-pop-ups).
- **Private windows:** shows whether the browser allows them, and leads to the browser's page where you can change it. See [Blocked Instagram videos](#blocked-instagram-videos).
- **Sites that play in WhatsApp:** switch each site on or off.
- **History:** stop saving links, export all of them as CSV (time, site, title, chat, URL), or clear them. Clearing can be undone.
- **Good to know:** a short list of what you can do with the player.

## Blocked Instagram videos

Instagram lets some videos, often ones with licensed music, play only on Instagram. They open on Instagram's own page, in a small private window that shows only the video. The first time, a pop-up shows for a moment, until Instagram says that the video is blocked. After that the extension knows, and the window opens straight away, from the chat and from the panel's list. You need no account, and the page isn't saved in your browser history. The link itself stays in this extension's list, like any other. The video starts with sound. If your connection is slow it may start silent, and so may a video you open from the list for the first time; then click it once.

While such windows are open, a small **pile of stills** lies at the top right of the chat, with their number if there are several. Point at it to spread them out, each at the frame where you left it (the one that plays shows a frame from its start):

- **Click a still** to go to its window, or ✕ to close it.
- **Show all** brings them all to the front, and **Close all** closes them.
- A **green edge** marks the video that plays.

With **Keep several videos open** on, each blocked video gets its own window; otherwise the next one replaces the last. Clicking the link of a video that already has a window brings that window forward.

**Resize** a window as you like: when you let go, it takes the video's shape again, so there are no black bars. The next video of that kind (tall, wide or square) opens at the same size.

The windows stay open when the extension is reloaded or updated, and the pile shows them again.

Only one video plays at a time, over the private windows and the pop-ups together. Going to a private window plays its video and pauses the others. A video you paused yourself stays paused.

Your browser has to allow this once. Until then, the pop-up shows the video's cover and a **Watch in a private window** button that leads you there:

1. In the pop-up or in Settings, click the button that opens the browser's settings.
2. Turn on **Allow in Incognito** (Brave: **Allow in Private**, Edge: **Allow in InPrivate**).
3. Click the link in the chat again.

In private windows the extension acts only in the one it opened for a video. It doesn't run on WhatsApp Web there.

## Permissions

| Permission | Why |
| --- | --- |
| `web.whatsapp.com` | Runs the player on WhatsApp Web, and lets the panel find that tab to play a video in it. |
| `instagram.com`, `threads.com`, `threads.net`, `snapchat.com` | Reads video titles and follows Instagram and Snapchat short links. On Instagram, also shows only the video in the private window. The other sites offer titles to anyone, so they need no permission. |
| `facebook.com`, `fb.watch` | Reads video titles and follows Facebook short links to the video. |
| Running inside the video players | In every site's embedded player: starts the video with sound, hides the controls when you point elsewhere, and shows only the video of a post. |
| `declarativeNetRequestWithHostAccess` | Removes two headers, only inside this extension's player window: the one that stops Facebook, Instagram and Threads from starting by themselves, and the one that stops Snapchat's embed from loading in an extension page. |
| `favicon` | Shows site icons in the history from Chrome's own icon cache. No request leaves your computer. |
| `scripting` | Attaches the player to WhatsApp Web tabs that were already open when the extension was installed, updated or switched on. |
| **Allow in Incognito** (optional, off until you turn it on) | Plays [blocked Instagram videos](#blocked-instagram-videos) in a private window. Used for nothing else. |
| `storage` | Keeps settings and history on this computer (up to 500 links). |

## Privacy

- **Your history stays on this computer.** The list of links, chat names and times isn't sent anywhere.
- **Titles come from the video's own site.** To show a title, the extension asks YouTube, Facebook or whichever site the video is on about that link, without your login. That also happens for videos already in the list that have no title yet, but not while **Save the links I open** is off.
- **Playing a video loads it from its site**, also without your login.
- **The private window** opens Instagram's own page. It doesn't use the Instagram login of your normal windows.

## How it works

| File | Role |
| --- | --- |
| `embeds.js` | Turns a shared link into a player URL; holds the settings model. Shared by every script. |
| `icons.js` | Site logos (official marks from [Simple Icons](https://simpleicons.org), CC0) and UI icons. |
| `content.js` | On WhatsApp Web: catches link clicks, reports them for the history, and draws the player window (in a shadow root, so WhatsApp's styles can't leak in). |
| `page-hook.js` | Runs in WhatsApp's own page and wraps `window.open`, for links WhatsApp opens from code (for example, link preview cards). |
| `background.js` | Writes history (one writer, so two WhatsApp tabs can't overwrite each other), fetches titles, follows short links, attaches the player to WhatsApp tabs that are already open, opens posts without a video in a tab, opens and tracks the private windows, and sets the header rules above. |
| `player.html` / `player.js` | Hosts every player except YouTube. WhatsApp's Content Security Policy allows only `*.youtube.com` frames, so the others go through this extension page. It frames only known player URLs. |
| `player-start.js` | Runs inside Facebook, Instagram, X, Threads and Snapchat embeds: starts the video with sound and reports its shape. Leaves the controls alone once you use them. |
| `player-solo.js` / `.css` | Runs inside Instagram, X, Threads and Snapchat embeds: shows only the post's video, with Chrome's own controls, or reports that there is none. For a blocked video it shows the cover and the button. |
| `private-stack.js` | On WhatsApp Web: the pile of stills for the private windows, and its tray to show or close them. |
| `private-player.js` | Runs only in the private window opened for a blocked Instagram video: shows only the video, with its sound on. |
| `insert-node.js` | Adds the player window to the page, without WhatsApp's policy notice landing on this extension's error page. |
| `player-sync.js` | Runs inside every embed: lets only one pop-up play at a time, and reports clicks and `Esc` made inside the player. |
| `player-drag.js` | Runs inside every embed: lets you move the pop-up by dragging the video. |
| `player-hover.js` / `.css` | Runs inside every embed except Vimeo and Loom: hides the controls unless the pointer is over the player. Also removes Facebook's recommended videos. |
| `popup.*` | The panel: home, history and settings. Follows the system's light or dark theme. |

WhatsApp Web sends `Cross-Origin-Embedder-Policy: require-corp`, which blocks embedded players unless they load without cookies. The player therefore uses a `credentialless` iframe, so it isn't signed in to YouTube, Facebook or Vimeo.

More about the project: [what it must do](docs/SPEC.md), [why it is this way](docs/DECISIONS.md) and [what changed when](CHANGELOG.md).

## Known limits

- Because the player isn't signed in: YouTube Premium doesn't apply (ads may show), and age-restricted, private and friends-only videos don't play. Use ↗ for those.
- Videos whose owners turned off embedding show an error in the player. Use ↗.
- Pop-ups live inside the WhatsApp Web tab. They don't stay on top when you switch to another tab or app.
- In Brave on Windows, dragging by the video has been seen to jitter. Dragging by the title bar is smooth.
- Some Instagram videos (often ones with licensed music) only play on Instagram. Those need the [private window](#blocked-instagram-videos). Instagram may ask for a login there after all; the window then shows its normal page.
- TikTok, Dailymotion, Reddit and Twitch links open in a tab. TikTok is blocked in India, Dailymotion and Reddit refused to load in testing, and Twitch doesn't allow embedding in an extension page.
- The chat name comes from WhatsApp's page layout (`#main header`). If WhatsApp changes that layout, the name may come out blank while the rest keeps working.
