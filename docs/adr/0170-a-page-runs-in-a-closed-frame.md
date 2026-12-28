# 0170 - A page of hers runs in a closed frame

Status: accepted
Date: 2026-12-28

## Context

Athena writes a page for a project: code from a model, run inside the app the person already has open. That window holds the
key of the background service ([0121](0121-the-windows-have-a-content-policy-written-once-and-sent-in-development-too.md)), and
the code may hold what a stranger's file or web page talked her into. So every byte of it counts as a stranger's.

A content policy alone does not hold a page. In the study a looked-up name, an early connection, a video call and the frame going
elsewhere by itself passed by every policy that was tried.

## Decision

1. **A door of its own.** `src-tauri/src/pages.rs` answers the protocol `design:`. The window asks the service for a ticket
   (48 letters, once, 30 seconds) and the ticket is the name of the host: `http://design.<ticket>.localhost/` on Windows,
   `design://<ticket>/` elsewhere. The shell brings it to the service. It hands a page over only when the headers that shut it in
   are on it, only to the main window, and only for the bare address.
2. **Three walls, each of which is meant to hold alone where it can.** The frame has `sandbox="allow-scripts"` and so no origin. The policy
   starts from nothing and names each script by its hash. `Connection-Allowlist: ()` closes what a policy does not see.
3. **The window's policy gains one line**: `frame-src http://*.localhost design:`. It loses the one outside address it had. The player
   in a report is now a button that opens the person's own browser, because a page could have sent its frame to that address
   with something written in it.
   The main window has one more, in the shell (`pages::keep_in`, Windows): a request that is not for the app, its protocols or the
   service is refused before it is sent, and the browser saves only a blob the window made itself: the export, an invitation, a
   people bundle. A page has no origin, so its own blob is `blob:null/...`. A link pressed with Alt was fetched and saved by the
   browser past the other three walls, also from a frame inside the page that holds no code, where the bridge sees nothing.
4. **What the bridge takes away is a courtesy, not a wall.** An empty frame inside a page gives the browser's own functions back.
   The tries therefore leave a page all of them (`compose.KEEP_WAYS`).
5. **The page speaks on one private line** (`MessageChannel`), taken from the first door message of its own frame. What comes over it is
   read by its shape. Records, the authority of the bridge and Undo stay outside. A change counts once per press, and only when the
   browser vouches in the window that somebody pressed **and the keyboard is at the page since then**. The browser's word alone is for the
   whole window: a press on Athena's own box counted for the page until a second reader tried it. They had taken the line too: the
   bridge called a function of the browser while the event of the line was running, and her code sat in that function. Where
   the keyboard is, only the window's own `blur` and `focus` tell: `activeElement` goes on naming its field after a press on the page.
   One case is left if the line were ever taken again: within 5 s after a press on the window the page pulls the keyboard to itself.
6. **The app tries its own walls at every start**, with five ways against two ports of this computer that the shell listens at. If one
   arrives, or if it could not be tried, no page from somebody else is opened and the person is told why.
7. **A page that hangs is noticed by silence** (1.75 s) and opened again. The second time within ten minutes the version before stands. A page process over
   600 MB is ended by the shell, since the browser's own limit does not count buffers.

## Consequences

- Measured 28 Dec 2026 on Windows 11, WebView2 159, in the running app: 50 ways out, each from a fresh page with a real press behind
  it, and nothing arrived; twelve commands of the shell asked for from inside a page had no answer and no effect. An endless loop was
  noticed after 1.6 to 2.2 s (8 tries). Ten ways to take the keyboard, 240 letters, none lost. `node scripts/frame.mjs ways|hang|keyboard`.
- **A command is not answered with a refusal.** The shell's answer goes to the window, never to the page. So the script looks for
  what each command would have done, and sends one event from the window itself to show that it would have seen it.
- **What a flood still costs, measured in the running app.** Nobody can keep a frame from calling `parent.postMessage`. The window
  closes the page at the fourth such message and does not unpack any, but what is already on its way still arrives. 20,000
  small messages at a time held the window up for 1.0 s in 2 of 5 tries and not noticeably in 3; texts of 20 to 500 MB for 0.2 s at
  most. Before, both froze it for as long as the page lived. The person can open such a page again, and pays the same again.
- `Connection-Allowlist` is known to Chromium only. On macOS and Linux the walls are the sandbox and the policy, and neither
  system was tried. Nor has the shell a hold on requests there: a link pressed with Alt or Option is held by the bridge alone. There the try at every start is what decides about pages from somebody else.
- The shell's outer box is `overflow: clip`. With `hidden`, a page that scrolled inside itself moved the window by 664 px.
- `dragDropEnabled` is false, so pages may drag. `keepWindow` holds a file that is let go in the wrong place.
- Rejected: `srcdoc` (it froze the app in the study); `allow-same-origin`; a second window or webview for each page (the owner wants one
  window); a player in a webview of its own (it needs an unstable feature of Tauri that changes how the main window is made).
