# Twins in Lumen - a twin's pages on the Lumen stage

Built 2026-12-22 (the port's wave 2, the twins track). Design: the Lumen prototype in
`docs/concepts/next-gen-ui/` and the twin pages it replaces ([twins](twins/README.md)). The daemon's
twin is unchanged except for one route (below); every page reads it live.

## What it does

Twins open on a stage of their own in the Lumen shell at `#twins` and `#twin/...`: a twin speaks for
the person on the lines they gave it, so it is not one project's phase. Every view has its loading,
empty, refused-with-a-retry and ready states, and the daemon's events (`twin_changed`, `card_filed`,
`card_resolved`, `space_changed`, `resync`) read again what is on screen.

- **The overview** (`#twins`): this week's figures as the daemon counts them (one it has not measured
  says "not measured yet"), each twin with its channels and level, the drafts waiting for the person
  with how sure each is against its bar, the missions, and the ledger. With no twin it offers a new one.
- **A new twin** (`#twin/new`): the person says in their own words who it speaks as; Athena's setup
  conversation starts with those words.
- **A twin being set up** (`#twin/<id>` while it is set up): her question with its suggestions, the
  document by place with its coverage (her pencil kept or dropped by the person), the slip she opened
  (lines, messages it learns from, style, pages, chores, levels, memory), and the dress rehearsal with
  each draft marked "me", "not me" or edited. Going live is signed in the trusted frame.
- **One live twin** (`#twin/<id>`): its channels, the drafts waiting, its week (median reply, est. cost
  from the ledger), and its missions. Pause, or go live again.
- **Its voice** (`#twin/<id>/voice`): how it sounds now (the daemon's preview), the traits it read with
  the messages behind each, the style dials, and the messages it learns from per line, picked again or
  read again from the line.
- **Give it a mission** (`#twin/<id>/entry`): the line, a recent conversation on it (or someone new by
  address, not on WhatsApp), her suggested goals or the person's own; Start opens the mission.
- **A mission** (`#twin/<id>/mission/<mid>`): the script (who, the goal, each beat done or not, what was
  handed back) beside the conversation, each message with its decision, how sure it was against the
  bar, why it waited and its risks. A waiting draft opens in the trusted frame. The beats, the note's
  set sentences and why a twin is paused read in the reader's language ([arabic.md](arabic.md#the-daemons-words-as-codes));
  a note the model judged, or one naming the person they write to, reads as written.
- **A draft** (`#twin/<id>/draft/<did>`): the message it answers (their words, shown as untrusted)
  beside the draft, its fields and risks. It is signed in the trusted frame, through the one send rule.

### Channels

Each twin's channels panel lists its lines; a line opens its editor and "Add ..." adds one. The
screens are plain on purpose: the owner's real-account runs come later.

- **Gmail:** the person's own Google client id and secret, then Google's sign-in.
- **Outlook:** the client id of the person's own Microsoft app, then Microsoft's sign-in (ADR 0097).
- **Slack:** the person's own app's user token, pasted and sealed in the keystore, never shown again.
- **WhatsApp:** drop the exported `.txt`, pick which name is the person's, see how many messages were
  read and kept as its voice. A fresh export of the same chat runs its open missions again. Every
  WhatsApp draft is the person's to send: the draft offers Copy, and the frame says signing sends
  nothing.
- **Per line:** the level (Review, Assist, Auto; WhatsApp at Review or Assist only, web lines fixed),
  first messages kept separate or not, the bar, and the rules (topics it may handle alone, topics that
  ask first, and on Gmail and Outlook the people it may write to alone; Slack's rules never name people).
  Auto is a signed limit (hours and sends), held in the trusted frame before the daemon is asked.
- A connected line is added to the twin with `POST /twins/{id}/channels`, which reads the person's
  sent messages there before anything changes; one that cannot be read changes nothing.

## How it works

- `apps/desktop/src/lumen/twins/`: the stage (`TwinsStage.tsx`), one file per view (`Overview.tsx`,
  `Setup.tsx`, `Twin.tsx`, `Voice.tsx`, `Entry.tsx`, `Mission.tsx`, `Draft.tsx`), the channels and their
  editor (`Channels.tsx`), the connect and import forms (`connect.tsx`), the setup's slips (`Slips.tsx`),
  her conversation and the rehearsal streamed into the dock's voice (`converse.ts`), the reads
  (`store.ts`), the trusted frame's words for a draft (`card.ts`), and the sheet (`twins.css`). Words are
  `twins.*` in `lumen/locale/en.twins.ts`, and in Arabic in `ar.twins.ts` ([Arabic](arabic.md)).
- The shell gains the `twins` stage key, and `registerCard(action, describe)` so a track can say in
  words what its card does in the trusted frame: a twin's draft shows to whom, on which line, how sure
  against its bar, why it waits and each risk, and a WhatsApp draft adds Copy.
- The old twin views (`apps/desktop/src/main/twins/*.tsx` and their sheets) are retired, and so is the
  old store (2026-12-22, the retire track); the generated fixture moved to `lumen/twins/fixture/`.

## Decisions for the Director to number

1. **A person adds a line to a twin themselves.** `POST /twins/{id}/channels {kind}` (contract
   `TwinChannelBody`): Outlook or Slack, once connected, joins the twin at Assist; the messages the
   person sent there are read first and listed for its voice (each line's picks kept), and its piece in
   the document is the person's. WhatsApp is refused (it comes in as an export), and so is a line not
   connected or not one a twin speaks on.
2. **Twins stand on a stage of their own, and the trusted frame shows a track's card in words.** The
   shell's registry describes a card per action (`registerCard`), with Copy for a message the person
   sends by hand. Going live and Auto's limit are signed in the frame like a card.

## Verified

- `lumen/twins/twins.test.tsx` (15): the overview's figures, queue, missions and a refusal read again,
  with none a new twin; the setup's question answered and her pencil kept; going live only through the
  frame; a new twin; Slack added with its token and read; a page opened from a focused panel starts
  with nothing focused; WhatsApp without Auto and Slack's rules without people; Auto through the frame;
  a WhatsApp chat dropped in; the voice; a new mission; a mission's script; a WhatsApp draft with Copy;
  the frame's words for a draft.
- `lumen/twins/fixture.test.tsx` (8): the stage over the daemon's own answers (`scripts/twin_fixture.py`'s
  fixture): the overview's three twins, what waits and every mission, each opening its page; a live twin;
  a paused one going live again with one press, its entry saying no mission starts; a twin being set up
  asking from a frame; a draft that no longer waits; its voice from the daemon's preview.
- `tests/test_twin_channels.py`: a line added to a live twin, refusals, an unreadable line.
- The stylesheet and literal gates (`lumen/gates/`), the catalogue (`lumen/locale/catalog.test.ts`).
- Walked with Playwright on a throwaway daemon seeded by `scripts/twin_fixture.py`'s own drive (scripted
  engine, the twin tests' fakes of Gmail, Notion, Outlook and Slack, an invented WhatsApp export; all
  simulated and labelled so). The twin pages (overview, new, setup, live, paused, voice, new mission, an
  open and a handed-back mission, a draft, and the setup's twin step) at 1280 × 720, 1366 × 768,
  1440 × 900 and 1920 × 1080: 44 views. The channels once at 1366 × 768: Outlook's client id, its
  sign-in played on the loopback and the line added; Slack's token and the line added; WhatsApp's
  export, the names, what was kept, its editor without Auto; Slack's rules; Auto in the frame; a draft
  held to send in the frame; the setup's accounts: 17 states. Measured in the page on every view: 0 text
  under 12 px (computed font size), 0 clipped (overflow cut without an ellipsis), 0 controls overlapping
  on the same layer, 0 page scroll, 0 console errors, 0 requests beyond loopback.

## Open

- The real-account runs (Outlook, Slack, a WhatsApp export of the owner's own) wait for the owner.
