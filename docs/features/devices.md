# Devices - pair a phone or another computer with this one

Built 2026-11-01. Decision: [ADR 0017](../adr/0017-devices-pair-over-a-private-overlay.md). The daemon side (identity, pairing, grants, presence, the event stream) lives in `src/athena/peer/`; ported from Athena Portable's Devices level.

## What it does

The page is `#devices` ([the places](lumen-places.md)), the only one for devices since [ADR 0214](../adr/0214-home-is-two-pages-and-the-bar-lists-by-name.md); `#settings/devices` leads there. A device that is pressed has the page to itself: what it may do, room for work with the figures behind it, and what can be done with it. *Write to her there* writes to Athena on another computer, *The apps I offer* says what other computers may use of this one. A read that failed says so, never "nothing paired".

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
- **Components.** The page is `lumen/places/devices/`. What it shares with the cards on every page is in `lumen/settings/devices/`: `pairing.ts` (the times and codes of the steps), `parts.tsx` (the card of a waiting request), `apps.tsx` (offered apps), `vitals.ts` (the figures), `MessageBox.tsx`, `work.tsx`, `QrSvg.tsx` with the in-tree encoder `qr.ts`, `words.ts`, `devices.css` (tokens only); words in `lumen/locale/en.settings.devices.ts` and `en.devices.ts`.

## Connect two of your own computers

One request connects two computers that are signed in to the same Tailscale account, without a code: `POST /devices/connect` on one, one approval on each. ADR 0201 (a knock by account); an app may ask to connect and never approve (ADR 0202). Tried on two real computers on 30 December 2026: connected, and the check's first four lines work.

- **Asking.** `src/athena/peer/connect.py` picks the one other computer of the account that is online and not connected, or answers `choose_computer` with the choices. It then knocks on `POST /peer/knock` every beat (2 s) until that computer has the request or `knock_wait_min` (30) is over, so Athena may be opened there later. Where it stands is `connect` on `GET /devices`: `asking`, `waiting_there`, `waiting_here`, then `connected`, `declined`, `expired` or `wire_mismatch` with which of the two is `older`. It asks for all five permissions; the approval can narrow them.
- **Whose computer.** What stands in for the code is the account. Before the body is judged, `peer/account.py` asks the Tailscale client on this computer whose the caller's address is. Another account, a computer that was shared in or tagged, no answer or a late one reads the same bodiless 403 as an address off the network. A yes is kept for 30 s, a no never, and one caller is looked up at a time. Until the approval the answer names neither this computer nor its id.
- **Being found.** With `devices_findable` on (the default) a running Athena listens on the private network whenever Tailscale is up, also with nothing paired; a daemon that is only built does not. Off, a knock reads the 403, and she listens only for the reasons there were before. Of two Athenas on one computer the second waits until the port is free.
- **One card.** A knock is an ordinary waiting request (`knock: true`). One waits per computer and three in all (`knock_full`); a declined computer is not shown again for `knock_again_min` (10), unless this computer's own person asks for it. The same nonce is the same request, and a computer that was started again takes its waiting card over, its words unchanged. When both ask at once, the card each shows is the answer to both, so there is one approval on each side in any order.
- **Connected is asked, not assumed.** The hello to a computer says `holds`, the fingerprint of the key it has for the asker. Two are connected once each holds the key the other gave, so a pairing that works one way only (a revoke, an approval lost with a restart) can be asked for again. A key whose answer was lost on the way is never given twice: the request is made again, and the person there approves once more.
- **Builds.** `GET /peer/hello` says `wire`, a number that goes up when an older build could no longer follow, and `build` (the version, with the commit in a source checkout). Presence keeps them per computer and `GET /devices` shows them; an absent `wire` is an older build.

Tests: `tests/test_peer_connect.py` (every order of events over two loopback hosts, and what a caller may not do), `tests/test_peer_account.py`.

- **In the window.** Connect your other computer comes first on the Devices page: one button, each state in its own words, *Stop asking* while it asks, the steps with a code folded below. A waiting request is told by a [notice](lumen.md#notifications) that stays on every page, the first meeting too, unless the page shows it itself, and answered in it ([ADR 0233](../adr/0233-what-is-asked-is-answered-where-it-is-told.md)): who, from where, what it may do, Approve and Decline. Approve wakes 1.5 s after the notice appears or moves, or the person comes back to the window. While they are away, Windows tells each request once, by name only, if `notices` is on. *Check the connection* says line by line what works.
- **From Claude Code.** The skill `/connect`, the command `athena-devices` and five tools for connected apps ask, wait and check, and never approve ([Connected apps](connected-apps.md), [ADR 0202](../adr/0202-an-app-may-ask-to-connect-and-never-approve.md)).

## Verified

- `scripts/devices_seam.py`: two real daemons over the real Tailscale client on one computer, driven by the command line and the window's own routes: connect and check, both asking at once, the other one ended while its card waits, a decline. 2026-12-30: 10 of 10; both see each other 5.9 s after asking, with nobody slow.

- `lumen/settings/devices/store.test.ts`: the arm delay, grants narrowing, nothing-ticked refused, `stampSeen`, `sentenceOf`, request ordering (revoke then read; a stale read dropped), `pair.opened`.
- `lumen/places/devices/place.test.tsx`: the page alone, with devices and while one is added; what stands in place of the facts (the check, writing to her there, the apps). `pairing.test.ts`, `vitals.test.ts`. `qr.test.ts`: the encoder against matrices pinned from two independent encoders. `apps.test.tsx`, `work.test.tsx`, `conversation.test.ts`.
- Driven in Chromium against a scripted daemon at four sizes in Lumen and Pearl (this computer alone; see [lumen-settings.md](lumen-settings.md)). Pairing a second device was not walked.

## Memory

A computer you share `memory` with is pulled every minute and whenever a device changes: its core episodes and facts (never a project's) arrive under their own ids, once. The details' "Memory" line and the screen-reader list say how many came across, when, and any conflicts kept aside (same id, different words: yours stays, theirs is saved under `<data>/peer/conflicts/` while yours is kept here; once yours is swept or erased, theirs goes too, ADR 0058). `not shared`, `removed there` and `could not reach it` are plain words. Nothing shows before the first pull. Tests: `tests/test_peer_replicate.py`, `devices.test.tsx` (memory lines). See ADR 0017 "Memory replication".

**Forget reaches the other computers** (ADR 0052). Deleting or correcting a core memory writes a deletion marker (no words) that travels beside the memories under the same `memory` grant (`GET /peer/brain/marks`); a computer holding those words moves its copy to its trash, keeps the marker so no later copy brings it back, and passes it on. `GET /devices/memory/conflicts` lists what was kept aside, theirs and ours on one line each, newest first (`MemoryConflicts`). Tests: `tests/test_peer_forget.py`. Open: no window shows the conflicts yet, and there is no "keep theirs" or "keep mine" action.

## Vitals

Each computer shows how much room it has: the gate's word under its name ("Online - room ok", "tight", "full") and, in its details, the room with its task slots, CPU and RAM meters, GPU, power and disk. When work has to wait the details say why in the gate's own sentence (memory at the line set for it, the processors at theirs three readings running, battery under 30 %, less than 1 GB free on the data folder). Unknown is never zero: a figure that could not be measured reads "unknown" with no bar, and a computer not heard from in 90 s says "Not heard lately". A phone is not measured. Tests: `tests/test_vitals_probe.py`, `tests/test_vitals_gate.py`, `tests/test_vitals_service.py` (hello, presence, `GET /devices`), `devices/vitals.test.tsx`. See ADR 0017 "Vitals".

### How hard this computer works

[ADR 0217](../adr/0217-one-gate-and-a-ceiling-for-what-works.md). With another device or without, Athena reads this computer every 5 s while she is open.

- **Before an agent begins** (a run, a try of a swarm, help for a paired computer) `daemon.room.held()` (`vitals/room.py`) says why it has to wait, or nothing. *Begin nothing new while memory is this full* (`room_ram_pct`, 92) and *while the processors are this busy* (`room_cpu_pct`, 90) are the person's; it goes on a little below them, and a change counts at once. An agent that has just begun counts with what one like it took before, until the reading shows it. What works is never paused or ended for room.
- **While agents work**, *Give agents and their tests at most this much of the processors, all together* (`work_cpu_pct`) is a hard limit, on Windows only; elsewhere it does nothing. 100 is no limit. A change counts for what works already.
- **The record.** One row a minute for 14 days, figures only: `GET /load?hours=24`, up to 168; more than 24 hours in points of ten minutes. A minute when the computer slept or Athena was closed is missing, and a figure that could not be read is left out. `uv run python scripts/load_report.py --data <the app's data folder>` prints a day on one screen: how full memory was, how busy the processors, runs at once, how long work waited, and what each project got done.
- **Memory under 60 % is no fault.** The lines say when to begin nothing more; nothing is begun to reach them. More of it is used by more projects at once (`runs_at_once`) or several agents on one goal (`run_hands`). Agents that wait for their model need little of either.

Tests: `tests/test_vitals_room.py`, `tests/test_work_ceiling.py` (real programs, and Codex's sandbox where it is installed).

## Messages and the phone page

A paired computer's details have a box: type a message and that computer's Athena runs it as a turn in her own core conversation, with her own approvals there; her words, the tools she used and a card waiting for approval come back under the box. A computer that did not answer is named plainly; one that is busy says so. A phone paired with `chat` gets the page at `http://<overlay-address>:<peer-port>/m/` (the beacon switch): it chats the same way and, with `approve`, signs the gate's waiting cards from the phone. The page is hand-written HTML, CSS and ES modules in `src/athena/peer/mobile/`; it needs the Tailscale app on the phone, and Athena running on the computer. The page wears the same Loop Tide look as her window (cobalt glass with the loop's arc, the book's cards, the person's pink on Sign only; its tokens are copied from `theme/tokens.css` and a test holds them equal) and follows the computer's Settings look (theme, text size, calm motion), which `GET /peer/hello` carries as `look`; with the theme on auto it follows the phone's own light or dark. Tests: `tests/test_peer_remote.py`, `tests/test_peer_phone.py` (which also runs `tests/peer_phone/*.test.mjs` under node; by hand `node --test tests/peer_phone/*.test.mjs`), `devices/conversation.test.ts`, `devices/messagebox.test.tsx`. See ADR 0017 "Remote composer and the phone page".

**A refusal reaches the device that asked** (fixed 21 Dec). The listener answered a refusal (no token, a grant missing, an unknown route, a page from another site) before reading the request's body; a socket closed with bytes unread sends a reset, and Windows then drops the reply unread, so a computer or phone asking without the grant sometimes read a dropped connection, and the asking computer said the other "did not answer". Every refusal now reads the body first, bounded as any body is. Measured on one Windows computer under a synthetic shell, with other test suites running: 200 runs of each of the three peer tests that had flaked failed 8, 7 and 5 times before, every failure a refusal read as an aborted connection; after, 600 of 600 passed, and so did 60 runs in fresh processes and 13 random orders of `test_peer_remote.py`, `test_peer_apps.py` and `test_peer.py`. Test: `test_a_refusal_reads_the_body_it_was_sent_before_it_answers` in `tests/test_peer_remote.py`. A socket test there that fails names the engine the receiving daemon chose, the listener, the threads the test started and the event types it saw, never a message's words; its teardown waits for each remote turn's worker before the stores close, and fails if a thread outlives it.

## Set up with Athena

On the [Devices page](lumen-places.md) she sets a phone or a computer up: a conversation in place there (`places/devices/adding.ts`) in which she speaks first, says what it found (is Tailscale installed and signed in, this computer's address, the other devices), explains what Tailscale is before it proposes installing it, and walks the steps. Every step that changes this computer (install Tailscale, sign in to it, the firewall rule for the peer port, opening a pairing window) is a card you sign; nothing runs before. While the conversation is open the peer listener stays up for 30 minutes so the other computer finds Athena, and `GET /peer/hello` reports `setup_phase`. The conversation has its own history under the space id `setup` and no project, memory or page context. Tests: `tests/test_peer_setup.py`, `lib/setup.test.ts`, `places/devices/adding.test.ts`. See ADR 0017 "Setup conversation".

## Apps

A fourth permission, **use the apps this computer offers** (`apps`), lets a paired computer use the programs this one offers in Settings > Devices > Apps this computer offers; a phone never asks for it. A computer paired before it existed is paired again to give it. See [Apps](apps.md) and ADR 0026.

## Work

A computer paired with the grant `work` may have pieces of a swarm done here, and only for a project where that was agreed
on this computer ([Swarms](swarms.md#work-on-a-paired-computer), ADR 0193). A pairing made before the grant was there
has to be made again. A phone and a friend's computer never get it.

## Projects on both

One project on several of your computers ([ADR 0206](../adr/0206-one-project-on-both-computers.md)). Each has a whole copy
and works alone; code travels by git.

- **In the project's own settings**, any kind of project: *Also on your other computers*. One button puts it on a connected
  computer, or says why not. Then each computer says how it stands, when both last had
  the same (while they may not have it now), and who does the nights and routines. *Take over here* asks first. Schedules
  and a live twin do not cross: they work only while the computer they were made on is in charge. While the other one is
  away, both may do the same work until it is reached. *Keep it only here* is
  asked once, and both keep their copy.
- **The offer** is a notice like a device's request, answered in it. It says which folder a yes means and whether the commands were
  agreed to. Unfolded, it names the folders here that began with the same first version, takes a typed path, or none for now, and
  shows how runs work there, each command whole. *Work here in the same way* is off until you tick it: the tick signs the
  commands that were read. Runs without a sandbox are agreed to in the project itself.
- **With a folder there and none here** the work view asks for it where the versions would stand.
- **Runs made on the other computer** stand among this one's by day, with its name, to read only. A goal such a run holds
  says so and offers nothing here.
- **Earlier versions**: when the same thing was changed on two computers the later change stands, and the earlier is listed to
  read and copy. A copy that was kept apart and is taken again gives way to the computer it is taken from; its own words
  are kept here.

The window reads again at `both_changed` and after missed events. Setting:
`both_look_s`, how often the other computers are looked at. Tests: `lumen/both/both.test.tsx`, `offers.test.tsx`,
`work.test.tsx`. Not tried on two real computers.

How it is kept in step (`src/athena/both/`): `parts.py`, `project.py`, `road.py` and `things.py` say what a project consists of,
`versions.py` which version of each thing stands, `sync.py` who has it, the offer, the pulls and who is in charge. Nothing that writes to a
project tells of it: what differs from its last digest is a change. What stays on each computer: the folder, commands, sign-ins, cards, limits,
its phase, pages, reports, twins, schedules and the project's own kinds. Tests: `test_both_simulator.py` (two or three computers played by
dice; `ATHENA_BOTH_SEEDS=5000:5200` plays others), `test_both_planted.py` (eleven faults it must notice), `test_both_parts.py`,
`test_both_acts.py`, `test_both_sync.py` (two Athenas over sockets) and `scripts/both_seam.py` (two processes over the real private network).
