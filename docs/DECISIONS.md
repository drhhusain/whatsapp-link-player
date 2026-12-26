# Decisions

Why Link Player is the way it is. New decisions go at the end. A decision that no longer holds stays here, marked as replaced.

**By** says who decided: *Owner*, or *Developer* for technical choices made on the owner's behalf.

## Playing videos

### 1. Play in WhatsApp's page, through each site's own embedded player
**By:** Owner (the goal), Developer (the way). WhatsApp once played shared videos in the chat and stopped. Embeds are what the sites offer for this. Downloading videos or drawing our own player was not considered acceptable.

### 2. Load players without the user's login
**By:** Developer. WhatsApp Web sends a header that blocks ordinary embeds. A `credentialless` frame is exempt from it. The price: no YouTube Premium, and no private or age-restricted videos. ↗ opens those on their site.

### 3. No custom control bar
**By:** Owner. A bar of our own below the video was built and rejected as clutter. Each site's own controls are used.

### 4. Controls only while pointing at the video
**By:** Owner. First, YouTube's window was made taller, so that its controls sat on black bands. Since the controls hide by themselves (0.4.0), the bands were removed (0.5.0).

### 5. No recommended videos on Facebook
**By:** Developer, asked by the owner to choose between removing them and opening them in a second pop-up. A pause is for looking at the video.

### 6. Show only the video of a post
**By:** Developer. Instagram, X, Threads and Snapchat embed whole posts. The post is hidden, and Chrome's own video controls are used.

### 7. Which sites
**By:** Owner (the popular ones), Developer (what works). Left out: TikTok (blocked in India, where this is developed), Dailymotion and Reddit (refused to load, so couldn't be tested), Twitch (doesn't allow embedding in an extension page).

### 8. Remove two response headers inside the player
**By:** Developer. Facebook, Instagram and Threads forbid themselves to start on their own, and Snapchat's rule for who may embed it leaves out extensions. The headers are removed only in frames that our player page loads.

### 9. Look for a video, don't wait for one
**By:** Developer, after the review of 0.10.1. A fixed wait sent slow videos to a tab and saved them as "no video". Pages that have a video carry its address from the start.

## The window

### 10. The window always keeps the video's shape
**By:** Owner. Facebook links don't tell the shape, so the player reports it once the video loads.

### 11. Drag by the video as well as the title bar
**By:** Owner. This was the hardest part:

| Version | Approach | Result |
| --- | --- | --- |
| 0.7.0 | The player reports the pointer's position on the screen | Jitter in Brave on Windows |
| 0.8.1 | The same, sent faster | Smoother in Chrome, no change in Brave |
| 0.8.2 | Adds up movements, because Brave falsifies screen positions to prevent fingerprinting | Smooth in Brave on a Mac; still reported as jittery on Windows |
| 0.9.0 | A clear layer over the video catches the pointer | The site's controls flickered |
| 0.9.2 | Back to 0.8.2 | **Current** |

The owner found the layer not worth it. It is kept outside the main branch. Dragging by the title bar is smooth everywhere.

### 12. Several pop-ups are an option, off by default
**By:** Owner. Only one plays at a time. The owner reviewed and kept the additions: free placement, click to front, no copies, and closing all with `Shift`+`Esc`.

### 13. Chatting comes first
**By:** Developer, after the review; confirmed by the owner. Pop-ups open above the message box, typing returns to the chat, and `Esc` belongs to WhatsApp while typing (0.11.0).

## History

### 14. One row per link per day, and no count
**By:** Owner (merge repeats), Developer (no count). "Opened 3×" doesn't help to find a link and takes space from the title. Chat names are kept, because who shared a link is how people look for it.

### 15. A click on a video in the panel plays it
**By:** Developer. It used to open a tab, which is what the extension exists to avoid.

### 16. Titles without login, and only for the supported sites
**By:** Developer, after the review. Facebook titles were once looked up with the user's login. It brought nothing: videos that need it can't play here. Titles for every website would need access to every website.

### 17. The background script is the only writer of the history
**By:** Developer. The panel used to write whole lists, and Undo could delete a link opened meanwhile.

## The project

### 18. Keep WhatsApp's notice off the extension's error page
**By:** Developer, because the owner wants that page clean. Chrome blames the script that adds a frame for a harmless notice about WhatsApp's own page. `insert-node.js` and `page-hook.js` carry a different name for that reason. The price: their own errors would be hidden too, so they stay tiny.

### 19. Leave YouTube's own title alone
**By:** Developer, confirmed by the owner. It repeats ours while pointing at the video. Hiding it would alter YouTube's player and could break with any change to it.

### 20. What not to add
**By:** Developer, proposed in the review. Downloads, accounts, cloud sync, playlists and themes. They bring risk or clutter.

### 21. Nothing is pushed before the owner has tried it
**By:** Owner, after 0.9.0 went out with flickering controls.

### 22. No automated tests in this repository
**By:** Owner. A set was written and taken out again. Changes are checked by hand and with throwaway scripts during development.

### 23. Blocked Instagram videos stay in the pop-up, without playing
**By:** Owner (stay in the pop-up, never send people to Instagram), Developer (don't get around the block). Instagram leaves the video out of the embed when copyright limits it to Instagram. The form of the link makes no difference: eight were tried. Its full page refuses to load inside other pages. Playing the video anyway would mean defeating that block. A small Instagram window was built and dropped, because not everyone has an account. Decision 24 adds a way to watch them after all.

### 24. A private window for blocked Instagram videos, on request
**By:** Owner. Opening on request was replaced by decision 36. The window shows Instagram's own page, where the video is allowed to play, so nothing is bypassed. Private, so that the video stays out of the browser history and away from your own login. It opens only from a button, because a window that appears by itself is what the extension exists to avoid.

### 25. A button to the browser's settings, not a switch
**By:** Owner. Only the user can allow an extension in private windows. A switch in our panel would pretend to change it.

### 26. In private windows, nothing but that video
**By:** Developer. The permission covers every private window, but only this one is needed. The price: whoever used the player on WhatsApp Web in a private window loses it there.

### 27. A bubble that finds the private windows
**By:** Owner. Replaced by decision 32. A window gets lost behind others; a pop-up doesn't. The bubble moves slowly so that it is noticed without disturbing, and stays still for people who turned animations off in their system. It sits under the chat's header, because the message box and the pop-ups are at the bottom.

### 28. Private windows take turns with the pop-ups
**By:** Owner. Two videos sounding at once is never wanted, wherever they play. The background script passes the turn on, because the windows can't see each other.

### 29. The click on the button also allows the sound
**By:** Owner (no second click), Developer (how). Browsers start sound only after a click on the page, and the new window has had none. Chrome passes a click along with extension messages, for about five seconds. So the window reports that it's ready, and WhatsApp's page, where the click was, sends it a message through the background script.

### 30. Take private windows back after a restart, don't close them
**By:** Owner (they must not get lost), Developer (how). Chrome forgets the extension's list of windows when it restarts. Closing them would interrupt a video. Instead, the windows are recognized by a mark in their page, so nothing about them has to be stored.

### 31. Stills instead of a text list
**By:** Owner. A picture is recognized faster than a title. Each still is the frame its video is at. It's taken by the window itself and not stored on disk.

### 32. A pile of the stills instead of the bubble
**By:** Owner (the bubble no longer fitted), Developer (the pile). This replaces the bubble of decision 27. The bubble was made to carry a message; since the tray shows the videos themselves, it was a second object that said less. Now one object folds and unfolds, and the pile already shows what's in it. It lies still, because constant motion beside a chat disturbs. It moves when there is news, and when you come back to WhatsApp, which is when you may be looking for a window. Green is only for playing, so the number is dark. ✕ is on the left, because the pointer comes from the right.

### 33. Glass without edges, and a slight tilt
**By:** Owner. A black tray was heavier than what it held, and grey glass with an edge was still a box. So the glass fades out into the chat. What makes it glass is that the chat's colors come through: a tint of more than about a quarter covers them, and it turns into plain white or black. On WhatsApp's dark theme white glows, so there the glass is smoky and the photos' edges are grey. The theme is read from the color of the chat's name, which must be light to be readable on dark. The tilt keeps the look of photos from the pile. Only the still or button pointed at moves, by straightening up, so the tray stays calm.

### 34. The tray's buttons above the stills
**By:** Owner. The tray opens around the pile: down for the stills, up for the buttons. So the stills stay level with the pile, and the pile sits lower by the height of the buttons. Close all is at the far end from the pile. Side by side was tried: a little quicker, but a slip past Show all would close everything, which can't be undone. The tray's width is limited, so the far end is never far.

### 35. Private windows return to the video's shape after a resize
**By:** Owner (the shape, the memory), Developer (how). A browser window can't be held to a shape while its edge is being pulled; only the system draws it then. So it's put right a moment after the last change. Correcting it during the pull would make the edge fight the mouse.

### 36. Blocked videos open without asking
**By:** Owner. The click on the link already says that the user wants to see the video, and the browser's permission that private windows are fine. Asking once more added nothing. The button stays for browsers that don't allow it yet. A link doesn't tell that its video is blocked, so the first time a pop-up finds out. The history keeps the answer.

Sound needs the user's click, and Chrome passes one along only one step: from the chat through the background script, or from the panel to the window itself. That's why the panel stays open until the window is ready, and why a video from the list that isn't known yet starts silent.

### 37. One still at the start, one at each stop
**By:** Owner. Stills were taken whenever the pile looked, so they changed while a video played, which seemed broken. Now the window sends one when it starts and one when it stops, and the pile only asks for those it doesn't have. That's also fewer messages. A play icon on a dark card looked like an error; a shine says that something is coming.

### 38. A small home, with the history behind a click
**By:** Owner. The panel used to open with the list, so anyone looking at the screen saw every link and chat name. No setting to keep it open: one click is a small price, and a forgotten setting would undo it. It isn't a lock and doesn't claim to be.

### 39. The panel looks like the stills, without real glass
**By:** Owner (one design everywhere), Developer (the limit). The panel is a window of its own and can't see what's behind it, so a blur would have nothing to blur. Soft colors behind light cards give the same feeling.

### 40. "Turn on" in soft green, then a tick in the same button
**By:** Owner. Red or orange would make an optional permission look like a problem. Full green is for things that are on. The tick sits in the button, where the other rows have their switches, so that what's on can be read down one column.
