# Devices - pair a phone or another computer with this one

Built 2026-11-01. Decision: [ADR 0017](../adr/0017-devices-pair-over-a-private-overlay.md). The daemon side (identity, pairing, grants, presence, the event stream) lives in `src/athena/peer/`; ported from Athena Portable's Devices level.

## What it does

`#settings/devices` is the Devices setting in Lumen's Settings ([lumen-settings.md](lumen-settings.md); the old shell's constellation is retired, 2026-12-22). Its panel words itself from one read of `GET /devices`: this computer's name and room, a mark per paired device and per waiting request, *Only this computer so far*, *N paired*, *N waiting for you*, or *Not read yet* when the daemon did not answer (never "nothing paired" for a failed read).

Opened, it is one list and the steps to add a device:

- **Waiting for you** comes first. **Approve** is armed 1.5 s after the card is first shown, so a click already on its way cannot approve it; the store enforces the delay as well as the button. The grants can only be unticked, never added to; approving with none ticked is refused; **Decline** acts at once. A request that would replace a paired device says so.
- **Your devices**: this computer first (the private network's state, where it listens, its name to rename, the switch that lets a paired phone reach Athena here), then the paired devices in pairing order, each saying how it stands now (online, asleep, out of reach, removed there, waiting for its key; a phone is never probed), then this computer's own join requests. A row opens its details: kind, standing, last seen, what it may do, its room, the message box where a `send` act exists, and **Revoke** (asked once; at once; pair it again to undo).
- **Add a device**, phone or computer, as steps inside the page (Escape or Back folds them):
  - *Phone*: a QR of the pairing address with the code beside it and the five-minute window running down, then Approve, then Done. The address is a claim credential: drawn in the QR and printed once with a Copy button, never in a title or an accessible name, and nothing of it is drawn once the window has expired. Where the encoder cannot hold it the code alone is shown.
  - *Computer*: either show a code for the other PC to type, or type the other PC's address (picked from the private network's online computers, or typed) and its code to join; the computer joined asks back, and that too is approved here.
- **Apps this computer offers** to paired computers, and **Set up with Athena**.

A refused act is shown under the control that made it, in the daemon's words.

## How it works

- **Store.** `apps/desktop/src/lumen/settings/devices/store.ts` mirrors `GET /devices` and nothing more; every act (rename, beacon, pairing window, join, answer, revoke) is a request after which the list is read again, through the shared read discipline in `lib/mirror.ts` (one read at a time, an act's read supersedes the one out, an answer older than a newer read is dropped). It keeps when each request was first shown (`seenAt`) and which grants were unticked.
- **Wire.** `lib/fleet.ts` has the shapes and the event follower; `lib/api.ts` the routes. The follower is an `EventSource` on `/devices/events` (not `/events`), shared by every holder; `pair.requested`, `peer.changed` and `pair.opened` nudge a read, and `pair.opened` also hands over the code and the phone's address, which the list never carries. The daemon ends a quiet stream every 15 s and the browser reconnects.
- **What a hello says.** Paired computers look at each other every half a minute (`src/athena/peer/presence.py`). To a computer, never to a phone, the hello also carries what other parts put on it (`PeerHost.hello_to_pc`): the ways its Athena can think ([Plans and budgets](usage.md)) and the key it is known by to people. Its answer is handed to the parts that asked for it (`PresenceProbe.readers`), and each types it again.
- **Components.** `lumen/settings/devices/`: `item.tsx` (the panel, the list and its rows), `pairing.tsx` (the steps; the step is read from the mirror every render, so a pending request for its own window *is* the Approve step and its leaving the list *is* Done), `apps.tsx` (offered apps), `vitals.tsx`, `MessageBox.tsx`, `SetupSection.tsx`, `QrSvg.tsx` with the in-tree encoder `qr.ts`, `words.ts`, `devices.css` (tokens only); words in `lumen/locale/en.settings.devices.ts`.

## Verified

- `lumen/settings/devices/store.test.ts`: the arm delay, grants narrowing, nothing-ticked refused, `stampSeen`, `sentenceOf`, request ordering (revoke then read; a stale read dropped), `pair.opened`.
- `lumen/settings/devices/devices.test.tsx`: the panel's standing and words, every state of the list, the details and both pairing paths from fixtures, the driven flows (approve to Done, a refused rename or join keeping what was typed, Escape folding the steps, then leaving the setting), no claim in any title or label, and that the dropped parts are absent. `qr.test.ts`: the encoder against matrices pinned from two independent encoders. `apps.test.tsx`, `vitals.test.tsx`, `messagebox.test.tsx`, `setup.test.tsx`, `conversation.test.ts`.
- Driven in Chromium against a scripted daemon at four sizes in Lumen and Pearl (this computer alone; see [lumen-settings.md](lumen-settings.md)). Pairing a second device was not walked.

## Memory

A computer you share `memory` with is pulled every minute and whenever a device changes: its core episodes and facts (never a project's) arrive under their own ids, once. The details' "Memory" line and the screen-reader list say how many came across, when, and any conflicts kept aside (same id, different words: yours stays, theirs is saved under `<data>/peer/conflicts/` while yours is kept here; once yours is swept or erased, theirs goes too, ADR 0058). `not shared`, `removed there` and `could not reach it` are plain words. Nothing shows before the first pull. Tests: `tests/test_peer_replicate.py`, `devices.test.tsx` (memory lines). See ADR 0017 "Memory replication".

**Forget reaches the other computers** (ADR 0052). Deleting or correcting a core memory writes a deletion marker (no words) that travels beside the memories under the same `memory` grant (`GET /peer/brain/marks`); a computer holding those words moves its copy to its trash, keeps the marker so no later copy brings it back, and passes it on. `GET /devices/memory/conflicts` lists what was kept aside, theirs and ours on one line each, newest first (`MemoryConflicts`). Tests: `tests/test_peer_forget.py`. Open: no window shows the conflicts yet, and there is no "keep theirs" or "keep mine" action.

## Vitals

Each computer shows how much room it has: the gate's word under its name ("Online - room ok", "tight", "full") and, in its details, the room with its task slots, CPU and RAM meters, GPU, power and disk. When work has to wait the details say why in the gate's own sentence (RAM at 92 %, CPU high three readings running, battery under 30 %, less than 1 GB free on the data folder). Unknown is never zero: a figure that could not be measured reads "unknown" with no bar, and a computer not heard from in 90 s says "Not heard lately". A phone is not measured. Tests: `tests/test_vitals_probe.py`, `tests/test_vitals_gate.py`, `tests/test_vitals_service.py` (hello, presence, `GET /devices`), `devices/vitals.test.tsx`. See ADR 0017 "Vitals".

## Messages and the phone page

A paired computer's details have a box: type a message and that computer's Athena runs it as a turn in her own core conversation, with her own approvals there; her words, the tools she used and a card waiting for approval come back under the box. A computer that did not answer is named plainly; one that is busy says so. A phone paired with `chat` gets the page at `http://<overlay-address>:<peer-port>/m/` (the beacon switch): it chats the same way and, with `approve`, signs the gate's waiting cards from the phone. The page is hand-written HTML, CSS and ES modules in `src/athena/peer/mobile/`; it needs the Tailscale app on the phone, and Athena running on the computer. The page wears the same Loop Tide look as her window (cobalt glass with the loop's arc, the book's cards, the person's pink on Sign only; its tokens are copied from `theme/tokens.css` and a test holds them equal) and follows the computer's Settings look (theme, text size, calm motion), which `GET /peer/hello` carries as `look`; with the theme on auto it follows the phone's own light or dark. Tests: `tests/test_peer_remote.py`, `tests/test_peer_phone.py` (which also runs `tests/peer_phone/*.test.mjs` under node; by hand `node --test tests/peer_phone/*.test.mjs`), `devices/conversation.test.ts`, `devices/messagebox.test.tsx`. See ADR 0017 "Remote composer and the phone page".

**A refusal reaches the device that asked** (fixed 21 Dec). The listener answered a refusal (no token, a grant missing, an unknown route, a page from another site) before reading the request's body; a socket closed with bytes unread sends a reset, and Windows then drops the reply unread, so a computer or phone asking without the grant sometimes read a dropped connection, and the asking computer said the other "did not answer". Every refusal now reads the body first, bounded as any body is. Measured on one Windows computer under a synthetic shell, with other test suites running: 200 runs of each of the three peer tests that had flaked failed 8, 7 and 5 times before, every failure a refusal read as an aborted connection; after, 600 of 600 passed, and so did 60 runs in fresh processes and 13 random orders of `test_peer_remote.py`, `test_peer_apps.py` and `test_peer.py`. Test: `test_a_refusal_reads_the_body_it_was_sent_before_it_answers` in `tests/test_peer_remote.py`. A socket test there that fails names the engine the receiving daemon chose, the listener, the threads the test started and the event types it saw, never a message's words; its teardown waits for each remote turn's worker before the stores close, and fails if a thread outlives it.

## Set up with Athena

The bottom of the Devices level has one button. It opens a conversation in her window that speaks first, says what it found (is Tailscale installed and signed in, this computer's address, the other devices), explains what Tailscale is before it proposes installing it, and walks the steps. Every step that changes this computer (install Tailscale, sign in to it, the firewall rule for the peer port, opening a pairing window) is a card you sign; nothing runs before. While the conversation is open the peer listener stays up for 30 minutes so the other computer finds Athena, and `GET /peer/hello` reports `setup_phase`. The conversation has its own history under the space id `setup` and no project, memory or page context. Tests: `tests/test_peer_setup.py`, `lib/setup.test.ts`, `athena/setup.test.tsx`, `devices/setup.test.tsx`. See ADR 0017 "Setup conversation".

## Apps

A fourth permission, **use the apps this computer offers** (`apps`), lets a paired computer use the programs this one offers in Settings > Devices > Apps this computer offers; a phone never asks for it. A computer paired before it existed is paired again to give it. See [Apps](apps.md) and ADR 0026.

## Work

A computer paired with the grant `work` may have pieces of a swarm done here, and only for a project where that was agreed
on this computer ([Swarms](swarms.md#work-on-a-paired-computer), ADR NEXT-sw-b). A pairing made before the grant was there
has to be made again. A phone and a friend's computer never get it.
