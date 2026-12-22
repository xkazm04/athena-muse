# People - share a project with another person's Athena

Built 2026-12-21. Decision: [ADR 0066](../adr/0066-people-are-not-devices.md). The daemon side lives in `src/athena/people/`; Settings' People page in Lumen ([lumen-settings.md](lumen-settings.md), 2026-12-22) uses it, beside the loopback routes and the `athena-people` command line.

## What it does

- **Share a project, invite one person at a time.** The owner shares a project and makes a single-use invitation for one role: a *viewer* sees its records, files and report; a *contributor* also adds records and files. The invitation is a file that travels by any channel (mail, chat, a USB stick) and lasts 1 to 7 days.
- **Two yeses and a code read aloud.** The invited person reads the invitation in their own Athena (nothing happens yet) and says yes with the name they want to be known by. Their yes comes back to the owner, whose Athena files a card naming the person, the role, the project and a short code. The two read the code aloud together; only when the owner signs the card does anything of the project leave the owner's computer.
- **Each person keeps their own copy.** The newcomer's Athena makes the project and receives its history: the records that travel (never a thread or anything from a connected account), the files up to 700 KB, the owner's report versions to read. From then on what a contributor adds reaches everyone, stamped with its author; the owner's report reaches members read-only.
- **Another person's words are outside words.** What a member writes enters Athena's turns fenced and tainted, as words from that person: she never keeps a fact or signs a card because of them, and a member's note is a request record, never an instruction. Core memory, a project's memory, drafts, twins, apps, spend and keys never cross.
- **Two ways across.** A bundle file, exported and imported, works between any two people. When the two computers already share a private overlay network (Tailscale), envelopes go directly too, as soon as they are filed.
- **Removing someone** stops delivery to them at once and tells the owner, in counts, what they already hold (removal cannot take that back); their own rows stay, marked removed, and anything they send later is refused. A member can leave; the owner erases the project instead.

## How it works

- **Identity, envelopes and the log** (WP1). One Ed25519 key per install (`keys.py`), sealed like a device token and never shown; a person is the SHA-256 fingerprint of its public key, read aloud as eight groups of two characters. Everything that crosses is a signed envelope (`envelope.py`). `people_log` keeps every envelope of a shared project verbatim, applied in each author's numbering, holding a later one until the gap fills (`log.py`).
- **Membership** (WP2, `members.py`) and **the streams and the one door** (WP3, `streams.py`, `inbound.py`, `apply.py`): see ADR 0066. The owner is the hub: a member sends only to the owner, who passes the envelope on, still signed by its author.
- **Loopback routes** (`people/routes.py`, behind the daemon's bearer). Every answer is typed in `people/wire.py` and named in `contracts.py` and `contract.ts`:

  | Route | Answer |
  | --- | --- |
  | `GET /people/self` | `SelfView` (fingerprint, code, public key, the name last given) |
  | `POST /people/projects/{space_id}/share {name}` | `ShareAnswer` |
  | `POST /people/invites {share_id, role, days?}` | `InviteAnswer`, the invitation envelope to send as it is |
  | `DELETE /people/invites/{invite_id}` | `OkAnswer` (an unused invitation withdrawn) |
  | `GET /people/offers` | `OffersAnswer` (the invitations you were given) |
  | `POST /people/offers/import {envelope}` | `OfferItem` |
  | `POST /people/offers/{invite_id}/accept {name}` | `OkAnswer` |
  | `DELETE /people/offers/{invite_id}` | `OkAnswer` (declined) |
  | `GET /people/projects/{share_id}/members` | `MembersAnswer` |
  | `DELETE /people/projects/{share_id}/members/{fp}` | `RemoveAnswer`, with what they hold |
  | `POST /people/projects/{share_id}/leave` | `OkAnswer` |
  | `GET /people/outbox` | `OutboxAnswer` |
  | `POST /people/bundles/export {to_fp?, again?}` | `BundleAnswer` with `bundle_b64` and `more` |
  | `POST /people/bundles/import {bundle_b64}` | `BundleAnswer`, refusals listed |

  A refused message from another person (a forged or expired invitation) answers the `Refusal` (`{ok: false, error, reason, detail?}`) with a status by its error: 400 not whole or not proven, 403 not allowed or not a member, 409 another project, already here or closed, 410 run out, 413 too large. Every other failure is the daemon's usual `{error, reason}`. The share and the invitation are read, made and withdrawn; nothing is updated in place in v1 (a role is fixed by the invitation).
- **Bundles** (`bundle.py`, `outbox.take`). An export takes what waits, for one person or everyone, in the order filed, once each. Handing a bundle out is the disclosure, so each row it carries counts as delivered, and the counts a removal reports include them. A bundle over 64 MB is split: the answer carries the first part and `more: true`, and the next call takes the next part. `again: true` is for a bundle that was lost: it marks what was handed over to go again, once, at the start of the series, so calling again (with or without `again`) takes the next part rather than starting over; the far side skips what it already has, by id. Nothing goes again to someone removed or gone, except the word that they were removed. An import reads each envelope through the one door in order and lists the refusals.
- **The outbox answer** says where each envelope filed for someone stands: `waiting` (never tried, or no address: it goes by bundle), `delivered`, `unreachable` (still waiting: the last direct try found nobody; a bundle still carries it, and it is tried again), or `refused` (their Athena said no; the refusal's word is kept with the row). So "could not reach" is never shown as "refused". `too_large` names the shared projects' files that stay here, each over 700 KB.
- **Direct delivery over the overlay** (`people/delivery.py`):
  - *The inbox*: one route on the peer listener, `POST /people/inbox`, registered through `peer/wiring.py`. It is address-gated like every peer route but needs no device token and no device grant (a person is not a device): the envelope's signature is the authentication, checked by the one door. The body is read before any answer, up to 1 MB (`ENVELOPE_MAX_BYTES`, the route's own bound, `PeerRoute.max_body`); a larger body is read and dropped (bounded) and answered `too_large`, so the refusal reaches the sender. It answers `InboxAnswer` (`{ok: true, result}`: `accepted`, `held` or `skipped`) or the `Refusal`. An invitation pushed to it is refused (invitations are read in the app, from a file), and a computer that shares nothing refuses every envelope alike without asking for its key.
  - *The address*: an invitation and a yes carry the sender's overlay address and listener port (`reach`) when the overlay is up; without one, envelopes for that person go by bundle only.
  - *The deliverer*: every 60 s, and at once whenever something is filed, it posts each waiting envelope in filing order to its person's address, only when that address is on the overlay, with a 5 s timeout. An answer of 200 marks it delivered, a refusal marks it refused; no answer leaves it waiting and reads unreachable, and holds back the rest for that person so their door never sees a later envelope first. It starts and stops with the peer host, and never in a daemon without a data folder.
  - *The listener stays up* (`PeerHost.wanted`, one condition: `listen_for_people`) while this computer waits on someone over the overlay: an invitation out and unused, a yes waiting for its welcome, or a shared project it is still in with someone else who gave an address. With nothing shared it never asks for the key.
- **The command line** (`athena-people`, `people/cli.py`): `self`, `share`, `invite --out`, `offers`, `import`, `accept`, `export [--to] [--again] --out`, `outbox`, each over the loopback routes of the running app, found by the `daemon.json` the daemon writes for its windows in the data folder (`--data`). The token is never printed. An invitation is written as a bundle holding it; `import` takes a bundle or a bare invitation. Exit 0 done, 1 refused or a file that could not be used, 2 the app could not be reached.

## Verified

- `tests/test_people_routes.py` (two whole daemons, each over its own data folder, through their routes):
  - over real loopback sockets, the overlay stand-in of `tests/test_peer.py`: share, invite, import, accept (the yes delivered directly), the owner's card signed through `/decisions`, the welcome and the history delivered directly, records both ways, the members list, removal with the counts of what the member holds, the removal reaching them, their own writes staying home after it, and a later envelope from them refused at the inbox with nothing logged or kept; the listener down while nothing is shared and up while an invitation or a yes waits;
  - the same flow by bundle files only across two data folders, the invitation as a bundle, a history split into parts and read in order, a file read twice adding nothing, a lost bundle made again in parts and skipped whole, removal counting what bundles handed over, nothing re-sent to someone removed but the removal, and a later envelope refused in an import;
  - the inbox with no paired device and no grant: a member's envelope accepted (then skipped when sent again), a forged, an unsigned and a stranger's refused, an invitation pushed to it refused with no offer kept, and a body over 1 MB answered `too_large` to the caller;
  - the outbox telling a person nobody answers for (`unreachable`, still carried by a bundle) from one whose Athena refused (`refused`, its word kept);
  - the command line's `self`, `share`, `invite`, `import`, `accept`, `export`, `outbox` through each daemon's routes (Starlette's test client standing in for the loopback connection), a forged invitation refused in the daemon's words, and the handshake read from `daemon.json` without printing the token;
  - only overlay addresses are ever called; a daemon without a data folder starts no deliverer; nothing shared keeps the listener down and mints no key.
- `tests/test_contract_people.py`: every people route has its answer type, and every answer, request body, enum and cap is the same in `contracts.py` and `contract.ts`.
- `tests/test_people_envelope.py`, `tests/test_people_members.py`, `tests/test_people_streams.py`: the envelope, the log, the outbox states, membership and the streams between in-process daemons (WP1 to WP3).

## Open

- **The page lists only what one window knows.** This base has no route listing shares or unused invitations (people phase 2 adds `GET /people/projects` and `GET /people/invites`), so Settings' People page lists the shares this window made or joined and the invitations it made, and says so. It has no events of its own: it reads again when a card changes or the window resyncs. Untried against two real computers.
- Members are not told that a project closed.
- A declined admit card leaves the person pending.
- Names and project names are another person's words: capped to a short line, not tainted.
- Forgetting a source (`forget_source`) does not travel: its deletions stay on the computer that made them.
- Report parts in a reply name "this project's records", not whose words they are.
- Files over 700 KB do not travel (no chunking yet); the outbox answer names them.
- Reaching another person's computer across two overlay accounts is not set up by the app: bundles are the v1 transport, and direct delivery works only where the two computers already share an overlay.
- Own-device project sync does not exist: each computer of one person is its own member.
- An unused invitation cannot be listed (withdrawing one needs the id its answer gave).
- The outbox answer lists every row, with no paging, and does not show why a row was refused (the word is kept in the database).
- An unreachable person is tried every minute for as long as they keep an address, with no back-off; an address is the one given with the invitation or the yes, and is not learnt again if it changes.
- The listener is kept up for any open invitation, even one sent with no address.
