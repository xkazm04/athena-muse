# Twins - a clone that speaks for you, set up with Athena

Built 2026-10-30 (Passport). Decisions: [ADR 0008](../../adr/0008-twins-speak-through-connected-accounts.md) (connected accounts), [ADR 0009](../../adr/0009-one-send-rule-for-every-twin-draft.md) (the send rule), [ADR 0010](../../adr/0010-one-shaping-conversation-two-rubrics.md) (one shaping conversation, two rubrics), [ADR 0035](../../adr/0035-a-twin-send-is-checked-again-at-send-time.md) (checked again at send time), [ADR 0036](../../adr/0036-auto-is-a-signed-disclosed-limit.md) (Auto is a signed, disclosed limit), [ADR 0037](../../adr/0037-a-twin-drafts-claims-are-checked-in-code.md) (a draft's claims are checked in code), [ADR 0047](../../adr/0047-a-twin-has-rules-on-who-and-what-it-handles-alone.md) (rules on who and what it handles alone). Design history, including the Mirror and Rehearsal prototypes that were not picked: `docs/concepts/twin-module/` in git history before the commit that added this page.

**Open:** the run on the owner's real Google and Notion accounts ([below](#open-the-real-account-run-owner-present)).

## What it does

A twin drafts the next message in a conversation in the person's voice and, when its channel allows,
sends it. It is set up in conversation with Athena on one page, a passport being issued:

1. Who it speaks as. 2. Gmail sign-in. 3. Voice from your sent mail. 4. Style dials. 5. Notion key and
the pages it may know. 6. Chore presets (permits). 7. What it must never do. 8. Autonomy per channel.
9. Memory. 10. The first mission, a dress rehearsal on a Notion practice page (Athena plays the other
side; each draft marked "that's me" / "not me", edits teach the voice), then go live.

Her proposals are pencil, the person's words ink, nothing already placed moves, no page scroll at
1280x800 and the layout holds at 1024x700. Plain words only: never "token", "connector", "OAuth",
"API", "prompt" or "node".

Once live, a twin takes **missions**: a goal on one Gmail conversation (or a new one, given an
address), from its document ("Give it a mission") or from a Notion **task inbox** page (one
`<who or thread>: <goal>` line each). It drafts each turn toward the goal, hands the conversation back
when unsure, and files the outcome to Notion when resolved.

## How it works

**A twin belongs to a project ([ADR 0205](../../adr/0205-twins-belong-to-projects.md)).** Athena
proposes one where the project means writing to people as the person, and one signature makes it, at
`setting_up`, in that project. Two doors: the paper of a build-up whose plan carries `twin`
([buildup.md](../buildup.md)), and `twin_add` in the project's chat (`twins/propose.py`), which always files
a card. The tool is offered only in her own turn, in an open, kept project without a twin. A project has one
twin: a second signature is set aside with a plain word. The setup begins with what was signed (`setup.begun`):
her sentence is the purpose, each channel a proposal until its account is connected, and she asks for neither
again. Tests: `tests/test_twins_propose.py`.

**The send rule (ADR 0009).** `decide(channel, draft)` is one pure function used by the interactive
path, the poller and the rehearsal. A draft sends alone only when the channel is connected and the
twin live, the level is `auto` (or the `split` level for that kind of message is) within its signed
limit (a time and a number of messages, ADR 0036), the channel's rules on who and what let it
(ADR 0047), `confidence >= bar`, and `risks` is empty. Everything else waits as a `twin_send` signature card with a reason; the person
may edit its text, and a sent edit becomes a voice example. A paused twin or channel never sends.
How a message then leaves (checked again at send time, set aside when the conversation moved on,
never sent twice when Gmail's answer is lost, Auto's limit, the line that says an assistant sent it,
a request for a human handed back, a draft's claims checked in code, a conversation that instructs
the twin held, the rules on who and what): [sending.md](sending.md).
Autonomy levels: `review`, `assist` (default), `auto`. Answering a thread the other side started is a
reply, so the first-message split applies only to cold outreach.

**Connectors (ADR 0008).** athena-portable's vault, seal, Google sign-in (the person's own Google
client, loopback with PKCE), Gmail and Notion are ported under `src/athena/connectors/`. Credentials
live under the daemon's data dir, sealed by DPAPI or the keyring, probed before they are kept. Twin
sends may go to any recipient (`send_for_twin`); every other write keeps the writes switch and the
allow-list. A window changing a twin publishes `twin_changed`.

**Outlook and Slack ([ADR 0097](../../adr/0097-twin-channels-on-the-persons-own-apps-and-whatsapp-by-export.md)).**
Each is on the person's own app, the way Gmail is on their own Google client; what each needs from
the person is on screen as the channel's guide.

| channel | what the person provides | how it connects |
|---|---|---|
| Outlook (email) | their own Microsoft app registration: a public client with the redirect `http://localhost/callback` | the client id, then Microsoft's page; reads and sends mail, never deletes or moves it |
| Slack (chat) | their own Slack app in their workspace, with user scopes, installed by them | its user token, pasted once and sealed |

`GET /connectors` lists Gmail, Notion, Outlook and Slack. A twin speaks on Outlook and Slack as on
Gmail: its samples list the person's own Sent Items and Slack messages (each `Sample` names its
`channel`), a mission names its `channel` (`NewMissionBody`, `GoalsBody`, `GET
/twins/{id}/threads?channel=`), and every draft passes the one send rule with the send safety of
[sending.md](sending.md). A channel a live twin adds has its writes switched on, as going live does.
The person adds a line themselves, connected first: `POST /twins/{id}/channels {kind}`
(`TwinChannelBody`; Gmail, Outlook or Slack) reads what they sent there before it changes anything,
inks the line's piece, opens its channel at Assist and lists those messages as samples beside the
other lines' (picks kept); posted again, it reads the line again. A line that cannot be read changes
nothing, and WhatsApp is refused there (it comes in by export).
Tested against fakes of Microsoft Graph and Slack only; the run on real accounts waits for the owner.

**WhatsApp, by export (ADR 0097).** WhatsApp has no door for a personal account: its connector routes
answer 501 and say why. The person exports a chat on their phone (Export chat, Without media) and
drops the .txt in: `POST /twins/{id}/import` (`ImportBody`, at most `IMPORT_MAX` characters) reads
it the ways iOS and Android write it and answers who is in it (`ChatImport`); once they say which
name is theirs (`me`), the twin keeps the chat's newest 200 messages on its WhatsApp channel (opened
at Assist; Review or Assist only, never Auto) and offers their own newest messages as samples. A
mission on that chat (`channel: "whatsapp"`, `thread`: the chat) drafts the next message; every draft
waits (`by_hand`) and signing it sends nothing: the person copies it and sends it themselves. A fresh
export of the same chat lands on it and runs its open missions again; what the person sent by hand
is not taken for a second turn. An unofficial WhatsApp client is never used. Tests:
`tests/test_twin_whatsapp.py`.

**The poller.** Started by the app's lifespan; it polls Gmail threads with an open mission and the
task inbox every 5 minutes while the daemon runs. Off with `ATHENA_TWIN_POLL=0` and in tests.

**Setup** runs on the drafts machinery with `TWIN_RUBRIC` (ADR 0010); readiness is derived from data.
Played as staged on the scripted engine, readiness runs 14 -> 100 and is ready at frame 9.

**Its voice from pasted messages (ADR 0111).** A twin can learn how the person writes with no account
connected. `POST /twins/{id}/paste` without a `channel` keeps a message for the voice as a whole, and
`POST /twins/{id}/samples` learns from pasted messages, alone or beside sent ones. Each line it learned
carries the few words it shows in (`Piece.shown`: at most 120 characters each, 2 from one message and 12
on a line). They are the person's own: what the model copied is looked for in the message, kept as the
message has it, and left out when it does not stand there. The words stay with the line and go with it.
Of a sent mail nothing more is kept than these words and what the slip shows of it. A message pasted
without a channel is learned from and never shown to a draft, because it may have gone to anybody. The
piece that counts such messages is no way of writing: the voice is covered, and can be previewed, from the
first line the person agrees to. One they take out again is erased (`DELETE /twins/{id}/paste/{sample}`): its text, the
words of it a line shows in, and every proposal that stood on it alone. What the person confirmed stays theirs.

Only their own words count, pasted or sent: what a mail program marks as somebody else's (a quoted answer, a
forwarded mail, the line a phone adds) is cut before anything reads it (`own_words` in `reach.py`). `GET
/sent-messages?channel=` shows what they sent last from a connected account before any of it is read: nothing is
stored, no engine sees it and no twin is made. With `facts: false`, `/samples` learns how they write and notices
nothing about them. Tests: `tests/test_twins_pasted.py`, `tests/test_twins_own_words.py`, `tests/test_twin_channels.py`.

**Code.** Daemon: `src/athena/twins/` (store, rubric, setup, voice compiler, `decide`, rehearsal,
missions, poller), `src/athena/connectors/`. Pages: the Lumen stage in `apps/desktop/src/lumen/twins/`
([Twins in Lumen](../lumen-twins.md)) at `#twins`, `#twin/<id>`, `#twin/<id>/voice`, `#twin/<id>/entry`,
`#twin/<id>/mission/<mid>`, `#twin/<id>/draft/<did>`; the old views in `apps/desktop/src/main/twins/` and
their store are retired. One twin per Project; its tables
are erased with the Project.

**Wire.** Enums `Place`, `ChannelKind`, `Autonomy`, `TwinState`, `ChannelStatus`, `ChannelHealth`,
`MissionState`, `SendDecision`, `WaitReason`, `TwinMark`, `MissionSource`; `Surface` gains `twin`;
`ActionName` gains `twin_send` and `twin_note` (gated). Field names follow
[`reference/shared/SCHEMA.md`](reference/shared/SCHEMA.md); the daemon owns every derived number.

| purpose | routes |
|---|---|
| Overview | `GET /twins` -> `TwinPage` |
| Create / one twin | `POST /twins {space_id}`, 409 with a plain word when the project is closed, not kept yet or has a twin (`""` still makes its own Project, for windows from before ADR 0205); `GET /twins/{id}`; `GET /twins/{id}/preview` |
| Setup | `POST /twins/{id}/say` (NDJSON), `/confirm`, `/drop`, `/paste`, `/samples`, `/dials`, `/pages`, `/chores`, `/autonomy`, `/rules`, `/memory`, `/channels`, `/import`; `DELETE /twins/{id}/paste/{sample}`; `GET /sent-messages?channel=` |
| Rehearsal | `POST /twins/{id}/rehearse {goal}` (one stream for the whole conversation), `/rehearse/mark` |
| Live | `POST /twins/{id}/golive`, `/pause` |
| Missions | `POST /twins/{id}/missions`, `GET /twins/{id}/missions/{mid}`, `GET /twins/{id}/threads`, `POST /twins/{id}/goals` |
| Connectors | `GET /connectors`; `POST /connectors/{kind}/connect`, `/disconnect`, `/probe`; `GET /connectors/{kind}/flow` |
| Decisions | `POST /decisions/{id} {verdict, edited?}`; the executor runs off the event loop, a failure returns the card to waiting, a draft the conversation outgrew ends `superseded`, the same approval again answers the recorded card |

## Verified

- `scripts/twin_fixture.py` generates the invented example through the daemon's own rules
  (byte-identical) into `apps/desktop/src/lumen/twins/fixture/twins.ts`; `tests/test_twin_fixture.py`
  fails when it is stale, and `lumen/twins/fixture.test.tsx` draws the overview, a live twin, a twin
  being set up and its voice from it.
- In the rehearsal, t3 is held (77 against a bar of 80, plus one risk) and t5 is sent alone (91).

Reference: the example's data, its schema and its states in [`reference/shared/`](reference/shared/). The tests read
`reference/shared/twin-data.json`; do not move it without updating `tests/twins_kit.py`.

## Known limits (v1)

- One account per service per daemon: connector routes are keyed by kind, so twins share one Gmail and one Notion account.
- The voice preview is kept in `twin_previews` and rewritten only when the compiled voice changes.

## Open: the real-account run (owner present)

Not run yet: it needs the owner's own Google client and Notion key, and it sends one real email. The
same waits for Outlook (the owner's Microsoft app), Slack (the owner's app token) and a WhatsApp export of
the owner's own chat.

1. Start the app on Claude Code (`ATHENA_ENGINE=claude_code`) with a fresh `--data` dir.
2. Twins -> New twin -> say what it is for.
   - Gmail: make your own Google client (the guide on screen walks through it) and sign in.
   - Notion: paste a key from an integration that can read one test page and a "Twin inbox" page.
3. Finish the setup and rehearse on the Notion practice page. Mark one draft "not me" and edit it.
4. Go live with Gmail first messages on Assist.
5. Give it a mission to **your own second address**, sign the first message, reply from that
   address, and watch the poller's next round (5 min) answer under the send rule.
6. Record here what was sent, what waited and why, the est. cost from the ledger, and anything that broke.
