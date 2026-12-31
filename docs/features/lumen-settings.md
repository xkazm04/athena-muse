# Settings in Lumen - every setting, live on Athena

Built 2026-12-22 (the port's wave 2, the pages track). It replaces the old shell's Settings page
(`main/settings/Settings.tsx`), which is removed. Design: the Lumen prototype's layers and panels
(`docs/concepts/next-gen-ui/DESIGN.md`); the first run's controls are reused from [the setup](lumen-setup.md).
Decisions needing an ADR number are listed under [Decisions](#decisions).

## What it does

`#settings` asks what should change ([ADR 0197](../adr/0197-the-pages-beside-home-show-one-thing-first.md)). What is
typed is looked for among everything that can be changed, in the person's words, without a model, and the answer is the
control itself, changed where it stands. Under the question stands what needs the person or was changed lately, and
everything there is by name: six cards, a bead for what stands together (one card in a low window). A bead that glows waits for the person, a lit
ring is not as she came. A press opens a group with the window to itself: its parts by name, one of them open.
`#settings/<item>` opens the part that item is in, the old addresses (`engine`, `look`, `accounts`, `data`)
too; `#settings/devices` leads to [Devices](devices.md). What was spent and the monthly cap are on [Monitoring](lumen-places.md); `#settings/costs` and `#settings/spend`
lead there.

| Setting | What it does here | On the daemon |
|---|---|---|
| Engine | Every engine with its readiness, its plan's sign-in and the daemon's reason; choose one (a switch a project holds can be made anyway); try one first: its models, then what a try would send, with nothing sent, then the real try with its cost stated before it goes; use the model that was tried; each provider's key (where it rests, add, replace, remove: never shown back); keep everything on this computer | `GET /settings`, `POST /settings/engine`, `GET /engines/{id}/models`, `POST /engines/{id}/probe` (`preview` first), `POST DELETE /engine/key`, `POST /settings/local-only` |
| Who does what | One table: which model did which activity in the last 30 days or a month, in one project or all, with calls, tokens, what was billed and how long one call takes; it only tells ([ADR 0226](../adr/0226-who-does-what-is-told-by-activity-and-model.md)) | `GET /ledger/activities` |
| Look and language | The palette (Lumen, Pearl, Dune) or "By my clock", her form (all fourteen, in the row the first meeting has, and a link to [her page](lumen.md#her-page)), the person's own colour (eight hues, or without a choice what her form brings or the palette has; one is shown while the hand is on it), the language (English; Arabic with the locale's own draft sentence `locale.ar.draft` under it, as the bar's Look menu says it), where her replies appear (Floating, Header, Corner: the bar's Replies chip, kept on this computer), and the text size and motion | `POST /settings/look`, `POST /settings/locale`; the reply placement stays local (`lumen/prefs.ts`) |
| Manner | One row that leads to [Athena's page](lumen-places.md) (`#athena/us`), where alone these are changed: what she calls the person, her style (three ready ones or four dials, with a sample; kept as soon as it is chosen) and whether she speaks first | there: `POST /settings/person`, `POST /settings/tone`, `POST /settings/manner` |
| Voice | Reading her out and hearing you, each off, on this computer or on the ChatGPT plan; a download's size shown before it starts, its progress, stop and remove; the voice files of [the welcome](first-meeting.md), deleted after asking once more; the voice, the pace, what she reads out and how; the hold-to-talk key; a sample | `GET /voice`, `POST /settings/voice`, `POST DELETE /voice/install`, `POST /voice/say`, `POST /settings/tone` |
| Accounts | Gmail and Outlook (sign in with the person's own client), Notion and Slack (a pasted key): connect, check, disconnect, for which account and when last checked; WhatsApp's reason, in the daemon's words, for having nothing to connect. The form is the one a twin's setup draws (`settings/connect.tsx`) | `GET /connectors`, `POST /connectors/{kind}/connect`, `GET .../flow`, `POST .../probe`, `POST .../disconnect` |
| Connected apps | Claude Desktop or ChatGPT: name it, tick what it may do, every project or some, then sign its card in the trusted frame; what to paste into the app, copied; revoke | `GET POST /links`, `DELETE /links/{id}`, `GET /links/{id}/config` |
| Devices | This computer first, then the paired devices with their standing and room, then what waits for you; pairing a phone (a QR) or a computer (a code shown or typed) as steps inside the page; approvals armed after a pause, grants only narrowed; rename, the phone switch, revoke (asked once), messages, the apps this computer offers ([devices](devices.md)) | `GET /devices` and `/devices/events`, `PUT /devices/self`, `PUT /devices/beacon`, `POST /devices/pairing`, `POST /devices/pending/{id}`, `DELETE /devices/{id}`, `POST /devices/join`, `GET /devices/overlay`, device apps |
| People | This person's code to read aloud; invitations they were given (read from a file, say yes with a name, decline); share a project and invite a person (viewer or contributor, up to 7 days), the invitation saved as a file; every shared project and unused invitation, the people of each, removing one saying what they keep, leaving; where each person's copy stands and how much is still to go, files still arriving or left out; a bundle saved and one read in ([people](people.md)) | `GET /people/self`, `GET /people/projects`, `GET /people/invites`, `GET /people/offers`, `POST /people/offers/import`, `POST /people/offers/{id}/accept`, `DELETE /people/offers/{id}`, `POST /people/projects/{space_id}/share`, `POST /people/invites`, `DELETE /people/invites/{id}`, `GET /people/projects/{share_id}/members`, `DELETE .../members/{fp}`, `POST .../leave`, `POST /people/bundles/export`, `POST /people/bundles/import` |
| Your data | The folder it lives in; an export saved as `athena-export-<day>.json`, with what it left out and why; how long conversations are kept; erasing a project, held to confirm | `GET /export`, `POST /settings/memory`, `DELETE /spaces/{id}` |
| Version | The version that runs; what the last look for a newer one said and when; Look now; the switch; a newer version's page, opened in the browser. A copy that runs from its source, the switch off and Local-only each say that nobody is asked | `GET /updates`, `POST /updates/check`, `POST /usage/settings` |
| Athena renews herself | Beside the version, on a page of its own (below). Three limits of it: how often she looks, how seldom she starts again, how long work may go on before | `GET /renewal`, `POST /renewal`, `POST /usage/settings` |

Every setting says when it is reading, when it could not be read (with Try again), when it is shown but a
later read failed, and when it is empty. A refusal is shown beside the control that made it, in the
daemon's words, and the control shows the kept value again. A key, a token, a client secret or a pairing
secret is never shown back: only whether one is kept and where it rests.

**Working on several projects**, under what she does alone, has the settings of ADRs 0215, 0216 and 0217 on one
card: how many projects at once, by day too, which agent first, the goals she writes, and from how much memory and
processors on nothing new begins. The figures behind them are on [Monitoring](lumen-places.md).

The overview's prompts: show the welcome again ([the first meeting](first-meeting.md), nothing changed), open her window, and twins
and channels, which leads to the projects (a twin stands in one). *Her small window* opens the shortcut that calls it: the keys, others by pressing them, none, and
that another program has them, which also stands among what needs the person ([her small window](her-window.md)).

## Athena renews herself

ADR 0212. Off, it says what a yes means in four lines, that it lets code from one address run on this computer as the
person, and that address. The yes is a hold and sends the address that was read; when another one is read meanwhile the hold
begins again. On, each state is a sentence, with the daemon's reason where something stands in the way; the version that
runs, the one before it and what the newer one brings, whose titles are others' words and shown as text alone; **Look now**
where a look can change something; and the way to end it, one press, in every state. `lumen/renewal/`:

- `RenewalLine.tsx`, in the bar: while she waits, by when the newer one starts, the whole sentence as its name and title and,
  from 2100 px of bar, on the screen; once after a renewal "Athena renewed herself", gone after 20 seconds in a window that
  is seen, kept by the start it is about (`since`) so that it does not come again. Neither is announced.
- `read.ts` holds the one reading, follows the event `renewal`, and knows that she is starting again: she said `switching`,
  or said that something moved while she waited and was gone before it could be read. The line in the place of
  "Reconnecting" (`service/ServiceLine.tsx`) then says that she renews herself, for five minutes at most, without Try again,
  which would start the version from before in her way.
- A daemon without the route (404) shows none of it.

## How it works

- `apps/desktop/src/lumen/settings/`: `ask/` (the page: the question, everything by name, a group open; `find.ts` finds,
  `controls.tsx` has every single thing that can be changed), `items.ts`,
  one module per setting returning an `ItemDef` (`types.ts`), `reads.ts` (a read that keeps the last
  answer and why a later one failed; writes that keep each refusal beside its control), `parts.tsx`
  (options, switches, fields, the refusal, a meter, copy, a file saved from the window), `events.ts` (what
  it follows on `/events`: `voice`, `links`, `spend_changed`, `turn_done`, `settings`, `usage`, `resync`),
  `settings.css`; Voice reads and writes the window's one voice store (`lumen/voice/status.ts`), the one
  the dock's hold to talk, her reply read out and the setup read, so a choice here is what they know; `devices/` and `people/` hold those two pages.
- `stages.tsx` registers the `settings` stage; `LumenShell` opens it for `{view: "settings"}` with the
  item as its step; `main/App.tsx` renders the Lumen shell for it.
- Words: `lumen/locale/en.settings.ts`, `en.settings.devices.ts`, `en.settings.people.ts`.
- `lumen/prefs.ts` `choosePref`: a palette or language chosen here is painted at once, then the daemon's
  answer is awaited, so a refusal can be shown and the kept choice shown again.

## Decisions

These need an ADR number from the Director:

1. **Settings is a Lumen place**, in the person's palette, at `#settings/<item>`, the old item names kept.
2. **A try is shown before it is sent.** The engine's try asks the daemon for a preview first (nothing
   leaves), shows what would be sent and what a real try costs (billed to a key, counted against a plan,
   or nothing), and sends only on a second press.
3. **No "erase everything" button.** The daemon has no route for it; a project is erased on its own,
   held to confirm, and erasing everything is said in words: close Athena and delete the folder.
4. **People lists what the daemon lists.** Shares, their statuses and unused invitations come from
   `GET /people/projects` and `GET /people/invites`; the window remembers none of them. The overview's
   panel never reads `/people/self`, whose first read makes this computer's signing key; the code shows
   once the page is opened.
5. **The voice sample is said in the tone's delivery** (voicelines), as her voice lines are: plain, friendly
   or warm words, whole whatever the detail, in English as before ([voice](voice.md#decisions)).
6. Owner decisions recorded here: her replies keep all three placements, switchable in Settings as in the
   bar, a local preference; Arabic ships as a labelled draft with no native review this session.

## Verified

- `lumen/settings/settings.test.tsx` (19): the routes, every setting on the overview with its standing, an
  item opened from its address and Escape back, an unknown setting; an engine that cannot be chosen and a
  plan's sign-in, a try previewed with nothing sent and its cost stated, then sent; Switch anyway on a held
  switch; a key saved and never shown, a removal asked first; the cap set and refused beside it; a palette
  refused and settling back; Arabic as a draft and the reply placement shared with the bar; a style kept
  only when asked; a download's size before it starts; the voice events; one voice read for the whole
  window (the dock's read is the one Voice shows, and a choice in Voice is what the dock knows); WhatsApp's reason; an app added
  as waiting with its card; the ledger with estimates marked; a failed read and its retry; an export and
  what it left out; an erase asked first.
- `lumen/settings/devices/*.test.*` and `lumen/settings/people/people.test.tsx` (17): see
  [devices](devices.md) and [people](people.md). `lumen/gates/`: the sheets and the words of every file here.
- Driven in Chromium against a scripted daemon (the business fixture's simulated music channel project, a
  scripted try and turn in the ledger, a link waiting) at 1280 × 720, 1366 × 768, 1440 × 900 and
  1920 × 1080, in Lumen and Pearl: the overview and every setting opened, 96 screens. No text under
  12 px, nothing clipped, no panel overlapping another or spilling, nothing wider than the window, no
  request beyond loopback; one console error a page, WhatsApp's planned 501. At 1280 × 720: reading and
  could-not-read with Try again, a refusal beside the cap, Tab to a setting, Enter, Tab inside, Escape
  back; the simulated engine previewed then tried; a key field a password; Arabic mirrored and back; the
  reply placement moved from Settings; an app added and its card in the trusted frame; a voice side on
  this computer with its download size; an erase asked.

## Open

- Words for Arabic: Settings, devices and people read Arabic, as a labelled draft ([Arabic](arabic.md)).
  The daemon's own words read Arabic where it sends them as codes (an engine's missing key or program,
  a plan's sign-in, a connected account's sign-in, a refusal in one of its set sentences); the rest
  stays English, in its own direction.
- Not tried: a real try on a key or a plan (billed), a connector signed in, a download, a second device
  or person, an erase held to the end.
- People: no screen for a request to the others or for the reports you were sent ([people](people.md#open)).
