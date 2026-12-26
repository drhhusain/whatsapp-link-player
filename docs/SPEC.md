# Specification

What Link Player must do, as of version 0.15.0. The [README](../README.md) explains how to use it, [DECISIONS.md](DECISIONS.md) why it is this way.

**Goal:** watch videos shared in WhatsApp Web without leaving the chat, and find links again later.

**Principles**

1. It never gets in the way of chatting.
2. A link always leads somewhere. If the pop-up can't play it, it opens in a tab, or the pop-up says why.
3. It shows the video and nothing else, until you point at it.
4. The history stays on the user's computer.
5. It asks for the least access that works.

## Playing

| ID | Requirement |
| --- | --- |
| P1 | A click on a video link from a supported site opens a pop-up in the WhatsApp page. `Ctrl`, `⌘`, `Shift` or `Alt` with the click leaves the link to the browser. |
| P2 | Supported: YouTube, Instagram, Facebook, X, Threads, Snapchat Spotlight, Vimeo, Loom. |
| P3 | The video starts by itself, with sound, on every site. |
| P4 | A post without a playable video opens in a tab. The page's content decides, not a timer. After 20 seconds without an answer it opens in a tab too, but the history keeps it as a video. |
| P4a | A video that Instagram blocks on other sites opens in a small private window by itself, if the browser allows the extension there. The first time, the pop-up finds out and then closes. The history marks the video, and from then on the window opens without a pop-up, from the chat and from the panel's list. |
| P4b | The private window shows nothing but the video. It starts with sound; if the browser refuses, the first click there turns it on. The next blocked video takes that window's place, or gets its own when several videos may be open. |
| P4c | If the browser doesn't allow the extension in private windows, the pop-up shows the video's cover, the reason and a button that asks for it and leads to the browser's settings. The panel's Settings show the state and lead there too, with a button, not a switch. |
| P4d | In private windows the extension acts only in the one it opened. |
| P4e | While private windows are open, a pile of their stills lies on WhatsApp Web, the newest on top, with their number from two on. It goes when the last one closes. It moves only when a window opens, and once when the user comes back to WhatsApp. |
| P4f | Private windows and pop-ups share one turn: when a video starts in one, all others pause. Going to a private window plays its video, unless the user had paused it. |
| P4g | A link whose video already has a private window brings that window forward, without a pop-up. |
| P4h | When the extension restarts, open private windows stay and are taken back: the pile shows them and they take turns as before. Private windows the user opened are left alone. |
| P4i | Pointing at the pile spreads the same stills into a tray, each in its video's shape. Stills get smaller if there are many. A click on a still goes to its window, ✕ closes it. With two or more there are buttons to show all (also minimized ones) or close all, above the stills: the tray grows up as well as down, so the stills open level with the pile. Close all is at the left, away from where the pointer comes in. The tray is at most 440 pixels wide. A green edge marks the playing one. Each still is taken once when the video starts, at its first frame that isn't black, and once each time it stops, never in between. Until the first one, light passes over an empty card. Titles show only while pointing at a still. The tray's background is glass that fades out into the chat: the chat's colors show through it, blurred. It suits WhatsApp's light and dark theme, and so do the stills' edges, the number and the buttons; stills and buttons lie slightly askew, and the one pointed at straightens. |
| P4j | A private window and its card in the pile have the video's shape from the start: Instagram's page data tells it along with the block, and the history keeps it. After the user resizes it, it goes back to that shape, no larger than the browser's window unless the user made it so. The side pulled further decides, and the edges not pulled stay. The longer side is remembered for tall, wide and square videos. New windows open in the first free spot from the right. |
| P5 | Controls and title bar show while the pointer is over the pop-up, and go when it leaves, also while paused. |
| P6 | A click on the picture plays or pauses. |

## The window

| ID | Requirement |
| --- | --- |
| W1 | It opens clear of WhatsApp's message box and Send button, smaller if needed. |
| W2 | It has the video's own shape and keeps it. The smallest picture is 160×90, or 90×160 when tall. |
| W3 | It moves by the title bar or the video, and resizes from every edge and corner. |
| W4 | Size and position are remembered, separately for wide, square and tall videos. |
| W5 | After a click on a video, typing goes on in the field where it was. |
| W6 | `Esc` closes the front pop-up. While the user types in WhatsApp it is left to WhatsApp, unless the pointer is on a pop-up. `Shift`+`Esc` closes all. |

## Several pop-ups (off by default)

| ID | Requirement |
| --- | --- |
| M1 | Off: a new video replaces the open one. On: each gets its own pop-up, without a limit. |
| M2 | Only one video plays at a time. The latest one opened or started pauses the others. |
| M3 | A new pop-up takes a free spot, down to 60% of its size, before pop-ups stack. |
| M4 | A link that is already open comes to the front and plays. No copy opens. |

## History

| ID | Requirement |
| --- | --- |
| H1 | Links clicked in WhatsApp Web are saved with chat, time and site, and videos with their title. At most 500. |
| H2 | WhatsApp's own windows and blank pages are not saved. |
| H3 | One row per link per day. Opening it again moves the row to the top. The row names every chat the link came from. |
| H4 | Tracking codes and different addresses of one video count as the same link. |
| H5 | Delete and Clear all can be undone. Undo never removes a link that was opened meanwhile. |
| H6 | A click on a video in the panel plays it in WhatsApp. |
| H7 | Exported cells can't run as spreadsheet formulas. |
| H8 | The panel opens to its home, which shows nothing from the saved links but their number. The list shows only after a click on **Show**, and is hidden again each time the panel opens. |
| H9 | The panel opens equally fast with 0 or 500 links: rows are made only when the list is shown, and as they scroll into view. |

## The panel

| ID | Requirement |
| --- | --- |
| E1 | Home: the player's switch, the open private windows as pictures (only while there are any), and the history's line. The pictures fill their rows from edge to edge, in rows of about the same height; one or two tall ones would get too big, so they stay small, at the left. |
| E2 | The same look as the stills on WhatsApp: soft cards, round buttons, photo edges. Green means on, or playing. Only pictures are tilted. It follows the system's light or dark theme. |
| E3 | Settings show whether private windows are allowed: a tick, or a button **Turn on**. Both lead to the browser's settings. |
| E4 | Texts say what the user gets, not how it's built. They name no site for blocked videos, as others may block them too. "Pop-up" is only the pop-up on WhatsApp's page, "private window" only the incognito one. |

## Privacy

| ID | Requirement |
| --- | --- |
| S1 | The history is stored only in `chrome.storage.local`. |
| S2 | Titles are asked from the video's own site, without the user's login. |
| S3 | While history is off, no titles are looked up for the saved list. |
| S4 | Headers are changed only in frames that this extension's player page loads. |

## Quality

- All text has a contrast of at least 4.5:1, in the light and dark theme.
- The extension's error page in Chrome stays empty in normal use.
- WhatsApp tabs that are already open pick up a new version without a reload.

## How it fits together

```text
WhatsApp page                          Extension                    Video site
content.js ── click ──► pop-up ──────► player.html ──► iframe ────► embed page
    ▲                     (YouTube goes straight in the iframe)        │
    │                                                    player-*.js runs in it
    └────────────── messages: ready, playing, shape, hover, drag ◄─────┘
    │
    └── runtime messages ──► background.js ──► history, titles, short links
                                  ▲
popup.html (the panel) ───────────┘ delete, restore
```

- `background.js` is the only writer of the history. Everything else asks it.
- The README lists what each file does.

**History row:** `{ id, url, chat, at, provider, title, author, played, video, blocked, askedAt }`. `blocked` is the post's id, for a video that plays only on Instagram, and `ratio` its height / width. `video` is `false` only for a post known to have none. `askedAt` is when a title was last looked for without success.

**Private windows:** `privateSizes: { v, h, s }` is the longer side of the picture per shape, `privateFrame` what the browser adds around it.

**Settings:** `{ enabled, multiple, keepHistory, sites: { <site>: boolean } }`. Missing values take the defaults in `embeds.js`.

## What it depends on

These belong to others and can change without notice.

| Depends on | If it changes |
| --- | --- |
| WhatsApp's `#main header` and `#main footer` | Chat names go blank; pop-ups open over the message box |
| The color of the chat's name in WhatsApp's `#main header` | The tray may have the wrong theme's colors |
| `.mp4` addresses in Instagram and Threads pages | Slow videos open in a tab |
| `copyright_blocked` and `EmbeddedMediaImage` in Instagram pages | Blocked videos open in a tab |
| `dimensions` in Instagram pages | A blocked video's window and card start tall and change when it loads |
| Chrome passing a click along with extension messages | The private window starts silent |
| Class names in YouTube's and Facebook's players | Their controls no longer hide |
| English `og:title` texts on Instagram, Threads and Snapchat | Titles go missing |

## Not done yet

In the order suggested by the review of version 0.10.1:

1. A clear screen when a video fails or the browser is offline.
2. A play icon on paused videos.
3. The same link again carries on, instead of starting over (with several pop-ups off).
4. A hint for first-time users.
5. A "Pop out" button that floats the video over other tabs and apps. To be tried first.
6. A visible "Close all" when several pop-ups are open.
7. History that deletes itself after a while.
8. A license.
