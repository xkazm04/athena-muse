# 0121 - The windows have a content policy, written once and sent in development too

Status: accepted; point 2 (the player's address) replaced by [NEXT-fr](NEXT-fr-a-page-runs-in-a-closed-frame.md)
Date: 2026-12-28

## Context

Both windows ran with `"csp": null`. Any script in them can ask the shell for the background service's address and key
(`daemon_info`), and with that key do what the window can do, signatures included. Nothing in the window kept a stranger's
script out, or kept the key from being sent away. The windows show words from websites, mail and other people. They are drawn
as text, so no way in is known, but one mistake there would have been enough.

Tauri sends a policy only with the pages of a built app. In development the page comes from the dev server, without one.

## Decision

1. **The policy starts from nothing.** Scripts, styles, fonts and workers come from the app itself; pictures also from data
   and blobs, sound from blobs. The window reaches the app, the shell and 127.0.0.1. No text is run as code.
2. **One outside address:** `https://www.youtube-nocookie.com`, for the player in a report, in a frame.
3. **It is written once**, in `src-tauri/tauri.conf.json`. `apps/desktop/scripts/policy.mjs` gives the same policy to the dev server
   and to the test stage, so `scripts/look.mjs` reports what it refuses as an error of the page. The dev server adds a nonce for
   its own scripts.
4. **The two microphone helpers are files.** They were put together as text and run from a blob, which would have needed
   `blob:` among the scripts. The recorder would have hidden the refusal: it falls back to an older way without a word.
5. **A wider policy is a decision.** `src/lumen/gates/policy.test.ts` holds each directive, and the sources to what it refuses.

## Consequences

- **It keeps strange code out; it does not hold code that is in.** A script that came with the app, a look of hers among them, still
  has the key, and can still send the window to another page or open an address in the browser. A look from anybody else needs a
  sealed frame first.
- Tauri sends the policy with pages only. A worker of ours runs without one, as before.
- Measured 27 Dec 2026 on Windows ARM64. The built window in headless Edge: eleven attacks, none succeeded and nothing reached the
  stranger's server; with the policy switched off they did. The first meeting there with a fake microphone: her form, the quick
  voice and both parts of her ears ran, nothing refused. The real app: both windows drew, the shell answered, nothing on the
  console. Thirteen places on the dev server: nothing on the console.
- Not tried: macOS and Linux, whose windows are other browsers; a real microphone; a video that plays in the frame.
- Rejected: `'unsafe-inline'` for styles (nothing needs it); a policy for the build alone (it would break where nobody looks).
