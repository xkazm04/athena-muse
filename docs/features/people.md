# People - share a project with another person's Athena

Built 2026-12-21, in two phases. Decisions: [ADR 0066](../adr/0066-people-are-not-devices.md) (people are not devices) and [ADR 0070](../adr/0070-two-copies-say-what-they-have.md) (what crosses, and how two copies come to agree); who of them is there since 2026-12-27, [ADR 0118](../adr/0118-the-bar-at-home-says-what-is-left-which-computers-are-on-and-which-friends-are-there.md). The daemon side lives in `src/athena/people/`; Settings' People page in Lumen ([lumen-settings.md](lumen-settings.md), 2026-12-22) uses it, beside the loopback routes and the `athena-people` command line.

## What it does

- **Share a project, invite one person at a time.** The owner makes a single-use invitation for one role: a *viewer* reads; a *contributor* also adds, changes and removes. The invitation is a file that travels by any channel and lasts 1 to 7 days.
- **Two yeses and a code read aloud.** The invited person reads the invitation in their own Athena and says yes with the name they want to be known by. The owner gets a card with the person, the role, the project and a short code. The two read the code to each other; nothing of the project leaves the owner's computer before the owner signs. A person has one card at a time: a newer yes takes the place of the card that waited.
- **Each person keeps their own whole copy**, and works in it offline. When two people's Athenas meet, or one reads a bundle from the other, both copies take what they lack.
- **What crosses, with no card per item:** records the person or Athena wrote, every file of the project, the owner's report versions to read, and the project's name, kinds and whether it is closed.
- **What stays home:** anything read from a site or a connected account, `thread` records, memory, drafts, twins, apps, spend and keys.
- **Remove once, gone for everyone.** Any contributor or the owner removes any record or file, and it goes from every copy.
- **A calendar and notes.** `event`, `rsvp` and `note` ([Records](records.md#a-calendar-and-notes)). Each person answers an event for themselves, and anyone changes the event itself.
- **Another person's words are outside words.** What a member writes enters Athena's turns fenced and tainted: she never keeps a fact or signs a card because of it. She is told that a project is shared and with how many, never with whom.
- **Who is there.** While Home is open it says how many friends' Athenas are online, and who. A friend is anyone this Athena exchanges parcels with directly. Nothing says what they do.
- **Leaving, removing, coming back.** Removal stops sending at once and tells the owner, in counts, what the person already holds. A new invitation lets someone back in and catches them up. A removal the owner forgot with a restored backup wins once anyone brings it back, also over a later yes: it is said again to everyone, the one removed too.
- **Its key is never replaced.** The others know this Athena by one key, which opens only on the computer and in the account it was made in. When the data folder is somewhere else, sharing is off and every page of it says why, the key stays as it is, and the rest of Athena works. Back in its place, sharing goes on with the same key, and what was removed or declined meanwhile is said to the others ([ADR 0185](../adr/0185-a-key-that-does-not-open-is-never-replaced.md), `tests/test_people_unopened.py`).

## How it works

| File | What it is |
| --- | --- |
| `wire.py` | Every shape and bound, once: envelopes, parcels, answers |
| `keys.py`, `envelope.py` | One Ed25519 key per install; an envelope signed, and checked for shape and bounds before anything is read |
| `parcel.py` | What one Athena hands another: signed inside, sealed to its reader; a bundle is a file of them |
| `log.py` | Every envelope once, in the order it took effect here, and each author's head (highest number, digest) |
| `items.py`, `write.py` | What a record or file is on every copy, which version stands, and writing it here |
| `streams.py` | What this side wrote, made into envelopes when something is about to go out |
| `inbound.py`, `apply.py` | The one door for whatever arrives, and what each envelope does |
| `roster.py`, `members.py` | Who is in; the invitation, the yes, the card, removal |
| `links.py`, `sync.py` | What each person has; the next parcel for them; where their copy stands |
| `blobs.py` | A file's bytes in pieces, resumed, checked by hash, kept once |
| `delivery.py`, `routes.py`, `cli.py` | Straight over the overlay; the loopback routes; the command line |
| `friends.py` | Whose Athena is there, from the parcels that go to and fro |

- **Writing a record costs nothing extra.** A put marks the row; it becomes an envelope when a parcel is made.
- **Nothing is judged too early.** A change to the record of someone the owner has not heard of (a restored owner can hear it before the welcome that names them) waits for that welcome, and its author's later words with it; nobody else's do. Members take the owner's verdict as it is.
- **Bundles.** `export` writes what each person lacks past earlier bundles, up to 64 MB a file (`more` says there is another). `--again` starts over after a lost file. Order does not matter, and reading one twice does nothing. An envelope that waits for a missing one is shown to its author; if a restored backup cost them the missing one, their Athena puts an empty one under its number, and what waited takes effect. The same parcel coming as a file and straight in one moment is taken once: one project, one card.
- **Straight.** When two computers share an overlay (Tailscale), one route on the peer listener, `POST /people/inbox`, takes a parcel and answers with one, up to 4 MB each. Someone who does not answer is tried again after 1 minute, then 2, up to an hour apart, and at once when they reach this side. An address is learnt again from each parcel.
- **Who is there** (`GET /people/friends`). One person over every project shared with them, with one of four states: `online` (their Athena answered a parcel or brought one within two rounds), `away`, `by_file` (they gave no address, so it cannot be known) and `refused`, which silence does not take back: it stands until their Athena is heard again. `POST /people/friends/ask` asks each of them first, all at once, 4 s at most, and nobody twice in a round. A round is a minute (the setting `friends_ask_min`, 1 to 30), and only a window that shows friends asks. The question is a parcel like any other, so what is new goes along with it; an unanswered one does not move the delivery's next try. The `friends` event says somebody came or went. The person's own other computers are left out: each names its key with the hello between them. When somebody was there is kept in memory only; when their words last came stands in `people_links`.
- **Status** (`GET /people/projects`) says for each person: `up_to_date`, `waiting`, `handed_over` (in a bundle, not confirmed yet), `unreachable`, `refused` or `never`, with how much is still to go. `waiting` also covers something that waits here for an envelope not come yet, even with nothing to go. It names the files that wait for bytes.
- **Routes.** Every answer is typed in `people/wire.py`, named in `contracts/reach.py` and generated into `contract.ts`.

  | Route | What it does |
  | --- | --- |
  | `GET /people/self` | This computer's code and fingerprint |
  | `POST /people/projects/{space_id}/share` | Share a project |
  | `GET /people/projects` | Every shared project and where each person's copy stands |
  | `GET /people/friends`, `POST /people/friends/ask` | Who is there, as the last exchanges showed; ask them first |
  | `POST /people/projects/{share_id}/requests` | Leave a request for the others |
  | `GET /people/projects/{share_id}/reports` | The owner's reports you were sent |
  | `GET /people/reports` | Every version you were sent, over all projects, newest first |
  | `GET /people/projects/{share_id}/reports/{version}` | One version, with figures worked out here, now |
  | `GET`, `POST /people/invites`, `DELETE /people/invites/{invite_id}` | Invitations: unused ones, a new one, withdraw one |
  | `GET /people/offers`, `POST /people/offers/import`, `POST /people/offers/{invite_id}/accept`, `DELETE /people/offers/{invite_id}` | Invitations you were given: list, read, accept, decline |
  | `GET /people/projects/{share_id}/members`, `DELETE /people/projects/{share_id}/members/{fp}`, `POST /people/projects/{share_id}/leave` | Who is in; remove; leave |
  | `POST /people/bundles/export`, `POST /people/bundles/import` | Bundles |

- **The command line.** `athena-people --data <folder>` with `self`, `share`, `invite`, `invites`, `offers`, `import`, `accept`, `decline`, `export`, `status`, `members`, `leave`, `list`, `note`, `event`, `rsvp`, `ask`, `delete`, `reports`. Exit 0 done, 1 refused, 2 the app could not be reached.

## Verified

- **A simulator** (`tests/test_people_simulator.py`, its worlds in `people_world_kit.py`): an owner and two to four others, 250 random acts a world (writing, removing, files, lost and repeated messages, bundles read in any order, the same parcel by two ways at once, crashes midway, backups restored, leaving and coming back). It must hold that every copy ends equal and agrees on who is in, nothing waits for ever, a copy that waits for an envelope does not say it is up to date, what came early takes effect once the gap is closed, nothing written after a removal is sent to the removed person, only a signed card lets them back in, and nothing a site said crosses. 12 worlds run with the suite; `ATHENA_PEOPLE_SEEDS=first:last` picks others. A seed is one story, keys and ids included.
- **What the worlds met:** each counts 20 named situations where they took effect, and each situation is one default seed's to meet (`MEETS`), so a case no world comes to any more fails that seed's test by name.
- **Would it notice** (`test_people_planted.py`): eleven bugs planted on purpose, among them those this protocol had (around a restored backup: someone removed let back in, a removal nobody is told of, a change refused before the welcome that names whose record it is, an envelope that waits for a lost one, a status that says up to date meanwhile; and the same parcel by two ways at once), each caught by the rule meant for it. Two were caught only after the simulator learnt to look: a record dropped instead of held, which the next exchange mends so that the copies still end equal, and the removed person let back in, which no default world came to.
- **Hostile input** (`tests/test_people_envelope.py`): 10,000 mutated envelopes and 3,000 hostile parcels, none of which raises.
- **Membership and streams** (`test_people_members.py`, `test_people_streams.py`, `test_people_sync.py`): each defect of the first phase by name, the merge rule, removal, files, quotas, backups.
- **Routes** (`test_people_routes.py`): whole daemons over real loopback sockets and by bundle, the inbox, the status and the command line. `test_contract_people.py` holds the two sides of the wire together.
- **Who is there** (`test_people_friends.py`): two and three whole daemons over loopback with the clock moved by hand: coming, going, silence, refusing, no address, two projects with one person, a third person's project, and the person's own laptop.
- **By hand, 2026-12-21:** two daemon processes driven only by the command line and bundle files, one of them killed and started again midway. No word of the project could be found in a bundle.
- **Measured** (Windows ARM64, one run, on disk, 2,000 records and five people):

  | | Phase 1 | Now | Budget |
  | --- | --- | --- | --- |
  | Put a record, against unshared | 1.8 times | 1.0 times | 1.3 times |
  | Import, an envelope | 4.2 ms | 0.48 ms | 1 ms |
  | Database, against 1.6 MB unshared | 11.5 MB | 4.5 MB | see below |
  | 24 MB of files, database growth | 193 MB | 0.1 MB | files kept once |

  The database budget was 1.2 times the text shared (1.2 MB of envelopes). The growth is 2.9 MB, 2.4 times, and **misses it**: these records are short, and each carries its proof, its place in the log and its indexes. It no longer grows with the number of people.

## Open

- **Not tried between two real computers.** Everything above ran on one.
- **The Settings page hears of no delivery on its own:** no event tells of one, so statuses are read
  when the page is opened and after an act on it.
- **No screen yet for a request to the others;** the command line has it (`ask`). The reports you were sent open over
  the page (`lumen/sent`, ADR 0221); where they stand is still being tried in three places.
- After you leave a project, `GET /people/projects` keeps answering `waiting` for its owner, even once
  they heard: it counts what they never sent you. The Settings page shows no status after leaving.
- **No route for a person to put a file into a project:** files come from Athena's browser and her kits.
- A member is not told that the owner's Athena refused one of their records (one written as the project closed); the status alone shows it.
- Two people who change one item at the same time: one version stands and the other is only in the log. Nobody is told.
- An owner put back from a backup may have to let someone in again who was removed before the backup and let back in after it. The owner's numbers start again from the backup, so whoever goes by a forgotten word with a later number than the one that they are out is not told: their copy says they are in until then.
- A change to the record of someone nobody will ever name, which only a broken or hostile copy writes, keeps its own author's later words waiting at the owner for good; the owner's status says waiting, and at most 1,000 are kept.
- Bytes that only a lost disk held never arrive; the status keeps naming the file.
- Forgetting a person as a source clears their words from your copy only; what you forget of your own goes from everyone.
- Two overlay accounts are not joined by the app: bundles carry those. A relay is the later answer; it could read nothing.
- One person's own computers are each their own member, so a friend with two is two friends.
- Who may see that this Athena is there cannot be chosen: a friend who is asked sees it too.
