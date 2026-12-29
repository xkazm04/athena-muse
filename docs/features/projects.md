# Projects - a project's life: delivered, grown, closed

Built 2026-12-21. Walls and erase: [ADR 0003](../adr/0003-projects-are-walled-spaces.md). The
phases below are decided here (this track had no ADR number left; one should be given when the
design is reviewed). What a close stops and states: [ADR 0049](../adr/0049-closing-a-project-states-what-it-keeps-and-stops-what-it-ran.md).
Daemon only: no window draws the phase yet.

Many projects at once, from the folder they lie in: [open work](open-work.md#all-the-projects-at-once).

## What it does

The vision: "Treat delivery as a phase, not an ending... offer three ways on: grow, reuse or close",
and "closing revokes access". A project (`space`) has a `phase`:

| Phase | Means | Next |
|---|---|---|
| `active` (default) | the work is going on | `delivered` |
| `delivered` | the outcome is handed over; everything still reads and runs | `active` (grow), `closed` |
| `closed` | finished: kept to read, nothing new starts | none; only erase removes it |

A project is closed after its delivery (active to closed is refused with "Deliver the project
first"). Asking for the phase it is already in changes nothing.

**A closed project refuses**, with the error word `space_closed` (409) and a plain reason naming
what was refused:

- a new turn of any kind (chat, a twin's setup turn):
  `turn.validate`;
- a signed card filed there (a twin's send included): `turn.execute`; the card can still be
  declined;
- a twin's mission, new or worked (`twins/missions.create`, `missions.run`), so its twin sends
  nothing alone either;
- a routine run: a tick passes the project by without writing a run; the person's Run now is
  refused (`routines/host.py`); no default routines are added;
- an agent connecting (`agents/store.connect`) or an outside host's lease (`POST /mcp/lease`);
- ([ADR 0060](../adr/0060-a-project-admits-work-only-while-it-is-open-and-a-share-holds-its-meaning.md)) every MCP tool call, checked again at dispatch with its lease (`mcp.call_tool`); a
  twin's rehearsal, its going live and every model call its routes make (`twins/rehearse.py`,
  `twins/routes.py`); a report's composition, asked for or set off by a change in its records
  (`report/routes.py`). A project that is not there is refused `unknown_ref` by the same check
  (`src/athena/admission.py`).

**Closing ends the access it had given and what it ran** (ADR 0049): every live agent is revoked
(token dropped, unattended calls stopped, row marked revoked) and every other lease on the project
ends; each routine that is on is paused (its runs stay); a live twin is paused ("The project is
closed."). Closing is refused while Athena works there (`space_busy`), like erase. The cleanup
stops only what still runs, so it runs on every close, a repeated one included, and at startup for
every closed project (`retention.finish_closes`, ADR 0060). A close cut off before it finished is
finished by the next close or the next start. A repeated close that stopped something answers
`retention` with it; one that found nothing left answers the summary alone.

**Closing states what is kept.** The answer to closing is the `SpaceSummary` with `retention`: each
kind of row the project holds (facts, exchanges, deleted memories, messages, cards, record revisions,
files, drafts, receipts, routine runs, agents' notes, its twin), how many and how long each stays,
what this close stopped, what of it is on paired devices (nothing: only core's memory replicates) and
what erasing does: it removes all of it at once, but for what its model calls cost (they stay on the
costs page, under no project, without their tag or error) and the ids of its facts, without their
words, so a paired computer cannot bring one back (ADR 0058). No row keeps the project's id. `GET /spaces/{id}/retention` reads it again; in a closed project `stopped` says
what stands stopped, in an open one it is `[]`. Nothing is deleted on close.

Everything else still reads (the conversation, memory, records, the report), and the person can
still tidy it (name, brief, memory corrections) before erasing it.

## Cards waiting when a project closes (ADR NEXT-O)

Closing withdraws the cards waiting in the project, the outcome saying "The project was closed." (and that it may already have happened, for one tried before). The close states how many, and reopening brings none back. A card being signed at that moment is left to its run.

Each ends the way its owner understands: most are set aside; a run's merge and a person waiting to join are declined, so the run's branch is kept and the person is told; a twin's draft is set aside and its mission handed back as after a decline, without counting as a "no" for what the twin learns. One stays: a twin's send that may already have gone, because its card is how Athena still looks for the message.

ADR NEXT-O: a closed project has nothing waiting that can run, so nothing should count as waiting in it.

## How it works

- `spaces.phase` (column, NULL = active; a value that does not read is active), `Spaces.phase`,
  `Spaces.ensure_open(space, doing)` and `Spaces.set_phase` (`PHASE_NEXT`) in `src/athena/spaces.py`.
- `POST /spaces/{id}/phase {phase}` answers the `PhaseAnswer` (the `SpaceSummary`, whose `phase` is
  omitted while active). On closing, `retention.close` (`src/athena/retention.py`) runs
  `Agents.close_space` (which revokes the agents, and `Leases.drop_space` ends every lease of the
  project), pauses the routines and the twin; `retention.statement` counts what it keeps.
- Wire: `SpacePhase`, `PhaseBody`, `PhaseAnswer`, `Retention`, `RetentionLine`,
  `SpaceSummary.phase`, the error word `space_closed`.

## Verified

`tests/test_space_phase.py`: every transition and refusal, the same phase again, closing waiting
for a turn, a project stored before phases reads as active, a delivered project still takes a
turn, a closed one refuses turns (also over `/run`), signed cards (and still declines them), a
twin's mission and send, routine ticks (writing nothing) and Run now, agents and outside leases,
and closing revokes a live agent's and an outside host's token. `tests/test_space_retention.py`:
the statement from counts (none listed at 0, an exchange's days), what a close did in words, and a
close over a project with routines, a live twin, an agent, memory and messages: each stopped as said,
the statement read again, closing again stating nothing, erase still removing it.
`tests/test_space_admission.py`: after a close, a twin neither rehearses (no Notion call) nor goes
live (the writes stay off), a report is neither composed nor recomposed while it still reads, and a
tool call whose project was closed or erased, or whose lease was revoked, after the door checked it
runs nothing. A close cut off between the routines and the twin is finished by closing again
(which states the twin it paused) and by a restart.

`tests/test_erase_complete.py` (ADR 0058): erasing leaves the project's id in no row of any table with
a `space_id` (read from the schema; another project's rows stay), the ledger keeps the cost under no
project, the statement says what erasing keeps, and every table is carried by an export or kept out
by name.

## The review at delivery: what it keeps

Once a project is delivered (and still once it is closed), `GET /spaces/{id}/review` answers
`KeepReview`: its facts (newest first, at most 200) then its 20 newest exchanges, each a `KeepItem
{memory, suggest, reason}`, the twin's keep-or-drop slip for a project. The memory carries where it
came from (ADR 0039). `suggest` is code, not a model (`delivery.suggest`, pure): a fact is suggested
kept (an outside agent's with "check it"), an exchange dropped from her recall (the conversation
itself stays readable). The counts say how many of each it keeps in all, and `episode_days` how
long an exchange stays.

The window draws the exchanges as one switch and says how many the project has, not how many are
listed. Switched off, it sends `drop_exchanges`, that number: every exchange of the project goes, the
unlisted ones too, and another number now is `review_stale`.

`POST /spaces/{id}/review {drop?, core?, revs?, drop_exchanges?}` applies the person's calls: `drop` goes to the
trash (restorable for a day), `core` moves facts to core (ADR 0038: an exchange never goes there), the
rest is kept. Every id is checked first (this project's own; not in both lists), so a call that does
not read changes nothing. It answers `KeepApplied {dropped, made_core, review}`. An active project
(or one grown again) answers "deliver the project first".

**A call applies to the words reviewed** (ADR 0058). Each `KeepItem` carries `rev`, the revision of
its words as listed; `revs` names the revision of each id dropped or made core. A call whose words
changed since, or that names none (an older window), refuses the whole decision with 409
`review_stale`: a `KeepStale` with the `stale` ids and the review as it stands now. The decision is
checked and applied in one transaction: it lands whole, or nothing changes.

**The decisions it carries.** The review also lists `decisions`, each a `KeepDecision` worded as a
decision: the answers of the project's signed build-up in the plan's order ("Goal: A letter that asks
for it back", the question's short name or the question itself, then the options chosen as they read,
with who made it: the person, Athena when she decided the rest, assumed, or carried from the last
round); then the 20 newest cards signed or declined; then the rules its signed plan keeps (its locks,
then its gates). An answer is the person's to forget: `drop` names it (`answer:<question>`) with its
`rev`, the same way an exchange is dropped, and it is then asked afresh when the project grows and is
no default in its playbook. A card and a rule are fixed (`fixed: true`): a signature stays on record and
a rule holds whatever she remembers, so dropping one is refused (400), and nothing names a decision in
`core`. What was forgotten is kept per signed build-up in the project's develop state, so a project
grown and signed again starts its new answers afresh; a forgotten answer stays listed, marked
`forgotten`. Code: `src/athena/develop/decisions.py`.

Code: `src/athena/delivery.py`. Tests: `tests/test_delivery_review.py`, with the revisions: an item's
revision follows its words and not its stamp; an edit after the review refuses the decision with the
current review and changes nothing, not even the call that was current (before the fix the edited
words went to core); a call with no revision is refused the same way; revisions that do not read; a
decision cut off after its drops leaves every row where it was (before the fix the drops stayed).
`tests/test_develop_decisions.py`: the decisions listed in order and worded (an answer's options in the
options' order, the question when it has no short name, who made it), the cards newest first, the rules;
a project not built up lists only its signed cards; forgetting an answer refused with no revision, a
card or a rule refused, an unknown one and a decision in `core` refused, nothing changed, then forgotten
and still forgotten on the next read; a forgotten answer asked again when the project grows (before the
fix it carried as remembered); the signature at `/develop` forgetting an answer that the playbook then
leaves out.

## The rules that hold, shown before they bite

`GET /spaces/{id}/rules` (`core` for core) answers `SpaceRules`: one generated list of every rule that
holds in the project, each a `SpaceRule {source, covers, rule, reason, ref?}` in plain words. Code:
`src/athena/rulebook.py`: `gather` reads the daemon's state into a snapshot, `build` (pure) turns it
into rules. Nothing is invented: a source with nothing set adds nothing. The sources, in order:

| `source` | What it lists | Read from |
|---|---|---|
| `phase` | delivered or closed, and what that means | the project's phase |
| `catalog` | every action that waits for a signature, with why | `CATALOG` (gated) |
| `twin` | the twin paused or being set up; each channel's level (each side of a split), its bar and signed limit; its rules on who and what (ADR 0047); its never lines | the twin's channels and sketch |
| `agent` | each agent connected or waiting: when its access ends, its limits without asking (signed or not), its file cap | the agent leases |
| `spend` | the monthly and per-turn limits (est.) | ADR 0043 caps |
| `local_only` | only engines on this computer run | Settings (ADR 0034) |
| `core_recall` | whether core's facts and core's conversations about it come in; what is personal never does | ADR 0038, ADR 0119 |

Tests: `tests/test_space_rules.py` (every signature has its words; a project with nothing set lists
the signatures and its memory rule only; each source appears when set and goes when cleared; the
twin's levels, limit, rules and never lines; an agent's time and its limits before and after they
are signed).

## Results land in place; a draft per project

Decision: [ADR 0050](../adr/0050-late-results-are-refused-and-a-draft-is-kept-per-project.md).

- **A turn's events are numbered.** Every event of a chat, design or setup turn carries its `turn_id` and `seq` (1 for `start`). A window drawing a turn drops an event of another turn, or one at or below the last `seq` it applied.
- **A project has one revision** (`spaces.rev`). It grows by one at every `records_changed` telling and every arrangement of the report (a compose, a pin change).
  - `records_changed` and `report` carry `region` (`records`, `report`) and `region_rev`, the revision after the change.
  - `GET /spaces/{id}/records` and `GET /spaces/{id}/report` carry `region_rev`, read before the rows.
  - Report parts in a reply (`blocks`) carry the records revision their figures were counted at. They are never refused; a newer revision means their figures have aged.
- **The window's rule.** Per project and region, keep the revision drawn last and refuse a result older than it; the same revision again may be drawn. `regions.late` and `regions.turn_late` in Python; `isLate` and `isTurnLate` in `apps/desktop/src/lib/regions.ts`.
- **The composer's draft per project.** `GET /spaces/{id}/draft` answers `ComposerDraft`: the words, the selection (references the window made, opaque to the daemon) and when it changed. Core's is under `core`.
  - `POST` replaces what it names and keeps the rest. No words and nothing selected clears it.
  - Refused in plain words, never cut: more than `TEXT_MAX` characters, more than `SELECTION_MAX` references, a reference longer than `SELECTION_REF_MAX`, a field it does not know.
  - A closed project keeps no new draft (`space_closed`), but its draft can still be read and cleared.
  - Erased with the project; carried in an export (`composer_drafts`).
- **Code.** `src/athena/regions.py`, `src/athena/composer.py`, the stamp in `turn.run_turn` and `peer/setup.run_setup_turn`, `Records._publish`, `report/compose._arranged` and `_view`, `report/chat.act`.
- **Tests.** `tests/test_regions.py`: numbered events over `/run`, a stream left early lets go of its project, the window's rules, revisions across records and the report and per project, parts in a reply, a restart, an older database, and the draft per project, its bounds, a closed project, erase and export. `apps/desktop/src/lib/regions.test.ts` checks the mirrored rules.

## What waits on you when you come back

The vision: "Resume each with its own goals, permissions and pending decisions." `GET /spaces/{id}/pending` (core's under `core`) answers `PendingView`: what waits on the person in that project, one plain line and a reference each, the most urgent kind first and the oldest first within it (at most `PENDING_MAX`; the counts count them all).

| Kind | What it is | Reference |
|---|---|---|
| `twin_draft` | a twin's message, web message or note held for a signature; one whose send went unconfirmed says it may have gone already | the card |
| `card` | any other card waiting for a signature | the card |
| `unknown` | an action that may have happened (receipt `unknown`, ADR 0041) that nothing settled since | the receipt |
| `overdue_commitment`, `overdue_request` | a promise or a request still open past its due time | the record's revision |
| `routine_failing` | an open project's routine, on, whose newest completed run failed; it stays until a run works | the routine |
| `routine_blocked` | one only the person can end, with its `reason`: signed out, her browser closed, no engine, a budget reached | the routine |
| `routine_missed` | a routine that missed runs while the daemon was asleep (ADR 0051), for a day; told, never counted | the routine |

- **The latest outcome per key decides** ([ADR 0061](../adr/0061-complete-records-and-fast-lists.md)). A key is one action's attempts. It may have happened while its newest `unknown` receipt has no `ok` after it: an `ok` settles it (it went), and a `failed` attempt ends only itself, so a refused re-send never settles the try before it and a failure before an uncertain try never hides it. A key is one line, its newest `unknown` receipt. A waiting card that carries it says it instead (a signed send that went unconfirmed: "may have gone already"); once the person declines that card, the receipt is listed again, since the first try may still have gone. A twin's automatic send is listed while a mission keeps its key pending (its reconcile found it in Sent mail, or let it go when the conversation moved on).
- **Only what the person can act on is counted** (ADR NEXT-t, below).
- **A line never holds a message's body**: it names a recipient, a page, a title.
- **On the summary.** `GET /spaces` and `GET /spaces/{id}` carry `pending` (`PendingCounts`: total, cards, drafts, unknown, overdue, routines), omitted when nothing waits. Other answers that return a summary leave it out.
- **How it stands** ([ADR 0106](../adr/0106-how-a-project-stands-is-read-from-what-is-in-it.md)). Every summary carries `empty` while nothing is in the project (no record, file, site, app or twin, and, where no build-up made it, no word said or kept) and, for an open-ended one, `goals` (`{done, of}`, dropped ones left out). Both come out of the one grouped read that marks the list. `tests/test_space_stands.py`; the words, `lumen/shell/stands.test.tsx`.
- **The list costs the same at any size** ([ADR 0061](../adr/0061-complete-records-and-fast-lists.md)). `GET /spaces` counts what waits in every project at once (`pending.counts_all`, one `now` for the request) and reads the summaries in three grouped reads: 8 SELECTs at 5 projects as at 200, where it was 551 for 50 empty projects and 3,201 for 200 busy ones (measured: in-memory store, median 209 ms before and 10.3 ms after at 200 projects). The partial indexes `cards_waiting` and `receipts_unknown` serve it. A project's own summary and `/pending` still read its full view, and the counts equal it.
- **Code.** `src/athena/pending.py`: `gather` reads one project, `build` is pure over what it read and the time; `counts_all` counts every project in grouped reads, and `everywhere` reads the same of them all for [Home](home.md). `Receipts.unknown`, `Records.open_everywhere`, `Routines.last_outcomes`, `wake.missed_now`, and `Spaces.list` (grouped memory counts and drafts). The routes are in `routes_state.py`.
- **Tests.** `tests/test_pending.py`: every kind in order with its line and reference, settled receipts left out, the bound, an empty list, a project over the routes with its counts on the summary, core and a closed project, and a twin's automatic send that waits only while its mission keeps it pending. `tests/test_pending_outcomes.py`: the latest outcome per key in every order of `ok`, `failed` and `unknown`, another key never settling this one, and a signed send whose re-send was refused: its card is the one line while it waits, and its receipt is listed once it is declined. `tests/test_spaces_list_cost.py`: the list's SELECTs counted at 5 and at 200 busy projects (the same, at most 12), the partial indexes in the plans, and the list's counts equal to each project's view on a seeded fixture.

### What counts as waiting

**ADR NEXT-t.** A count is a request for the person's time, so it holds only what they can act on.

- **Missed runs** are told for a day and are in no total. The line says it caught up only when a run finished after waking. A routine that cannot run at all yet (no page set, a site not trusted) has no such line.
- **Blocked** is one line per routine while its newest run that says something of it was skipped `signed_out`, `no_browser`, `no_engine` or `budget_reached`. A skip as `running`, `live_turn`, `paused` or `plan_low` says nothing of it (`plan_low` ends by itself). A run that got further, or found nothing to do, ends the block.
- **Failing** holds from a failed run until one runs or ends partial. A skip after it does not hide it. While the routine is blocked too, its one line says both.
- **One rule.** `Routines.standing` reads it for one project and for all, so `/pending` and the list's counts agree; a routine keeps its newest completed run however many skips follow.
- **The window** says where to end a block: the project's Sites panel, Settings' engine or costs. A closed browser is the desktop app's to open. A run that meets a sign-in page tells the project's site, so the Sites panel says signed out too, and signed in again when a later read gets through.
- **Code.** `src/athena/pending.py`, `src/athena/routines/store.py` (`standing`), `routines/context.py` (`_tell_site`), `apps/desktop/src/lumen/use/promises.tsx`, `places/project/routineWords.ts` (`endOf`).
- **Tests.** `tests/test_pending.py` (every history, listed and counted alike), `tests/test_routines_context.py`, `lumen/use/promises.test.tsx`, `lumen/places/project/routines.test.tsx`.

## After delivery: the outcome, then grow, reuse or close

Decisions: [ADR 0081](../adr/0081-after-delivery-an-outcome-with-receipts-and-one-signed-path.md) (the
routes), [ADR 0094](../adr/0094-after-delivery-is-computed-from-what-the-project-holds.md) (how each is
computed). Shown by Lumen's Develop stage (`apps/desktop/src/lumen/develop/`): the outcome as a band of
facts with its receipts at L1 and one receipt at L2; the three paths with the suggestion marked, the grow
timeline, the playbook with its run bars (est. hatched) and the saved playbooks, what closing keeps,
removes and revokes; What I'll remember, her decisions first, with a switch each; one signature on the
trusted frame. A grown
project's next build-up is started there and shown as planned while build-ups answer 501; a closed
project shows its archive as signed; the "four weeks later" jump plays only where the engine is scripted.

- **The outcome** (`GET /spaces/{id}/outcome`, delivered or closed): facts counted from what
  the project holds (its report's first figure, receipts by outcome, signed and declined cards, the time
  from start to last receipt, the ledger's calls and cost, its records), each with its `basis` and
  the receipts behind it. The band shows four, the cost always among them when there was any ([billed, plan
  use and unpriced apart](spend.md#what-it-came-to-told-truthfully)); the rest are in the opened view. `missing` says what it could not count; a scripted engine marks it `simulated`.
  A built-up project's answer is its signed blueprint's panels, so while its report is still the default
  layout the outcome does not lead with that layout's generic counts: it says its panels have read
  nothing yet (the golden walks of 22 Dec 2026, [golden-walks.md](golden-walks.md)).
- **The develop view** (`GET /spaces/{id}/develop`): the suggestion from the build-up's answer (`basis:
  "buildup"`) or the project's history (`"history"`), unless something still waits on the person; the
  grow timeline and what carries over; the playbook's kit, what it leaves out and the run bars (this run
  measured, the next est.); what closing keeps, removes and revokes with the retention statement; a
  signature per path, titled by what it does ("Grow this project", "Save as a playbook and archive",
  "Archive this project"), the project named among its fields; What I'll remember (the review above);
  `rev`.
- **One signature** (`POST /spaces/{id}/develop {path, rev, drop?, core?, revs?}`): checked and applied in
  one transaction, 409 `review_stale` when what it showed changed. Grow reopens the project; close and
  reuse close it, remove the record copies from outside, the pages read, the twin's example drafts and
  previews and her browser's sites, then end what ran and remove its apps; reuse first saves the
  playbook. A receipt of the signature is kept; a closed project keeps its outcome as signed.
- **Reuse playbooks** (`GET /reuse`, `GET`/`DELETE /reuse/{id}`, `POST /buildups {sentence, reuses}`):
  the shape (sources, panels, gates, questions, answers as values, record kinds, limits), never a record,
  file, memory or receipt. Its words were written from the person's own sentence, so every one is listed
  by role before the signature (`ReusePreview.words`), each theirs to change (`DevelopBody.words`); ids are
  renumbered and the dates and places of `layout.at` are dropped. "Start the next run" asks what the run is
  for and opens a build-up with the earlier parts and questions, the answers filled in as remembered and
  open to change. Signed, the new project gets the playbook's record kinds and limits and keeps which
  playbook it came from; no access, file, record, fact or schedule of the old one. Playbooks outlive the
  project they came from; erase takes its `develop_state`.
  A playbook has its own name (its title, given when it is saved): erasing the project leaves it and
  `made_from` as they were (the owner's decision of 22 Dec 2026, for now).

- **In the reader's words.** Every line the daemon writes here carries its code beside it (`headline_code`,
  `because_code`, `checks_code`, ...; [arabic.md, Decisions](arabic.md#decisions)), and Develop words it
  through the catalog, so the outcome, the paths, the timeline, the kit, the run bars, closing's lists,
  the retention statement and the three signatures read Arabic under Arabic. A day travels as an ISO date,
  a span and a count as phrases of their own; a report part's title, a project's or playbook's name, a
  receipt's summary and the build-up's own lines are data and read as written.

### Decisions

- **Her lens while she presents the outcome** (the differences track, 22 December 2026; the owner
  approved the parity walk's difference). It stood right of the panel's name, over the first letters of
  its subtitle ("OUTCOME ⊙hat came of it"), and in Arabic past the name at the panel's edge. It now stands
  at the end of the headline, as in the prototype: 16 px past its last letter, in the headline's own
  direction, at the upper part of its last shown line (a two-line clamp's hidden line does not count).
  Where that point would leave the panel (an English headline on an Arabic page ends at the panel's
  edge), it stands at the line's other end, where the page reads on.
- **What I'll remember lists her decisions, each with a switch** (the differences track, 22 December
  2026; the owner approved the parity walk's difference). The prototype lists decisions with switches;
  the app listed exchanges ("Person: … Athena: …"). Now it reads "Your decisions" first: each answer of
  the signed build-up worded as a decision ("Goal: A letter that asks for it back"; a question with no
  short name reads as the question, then the choice; how it was made at L1), each with a switch; then the cards signed and declined and the rules that hold, each with a
  lock where a switch would stand (forgetting never unlocks anything, and a signature stays on record);
  then the facts, each with its switch; then the conversation as one row with one switch, for all its
  exchanges together (Athena's suggestion stays: let go). Switching an answer off goes the way an
  exchange goes, in the same signature (`drop` with its revision). The words before it (the heading,
  the counts, the facts' lines) are unchanged; the new words are added beside them.

Code: `src/athena/develop/`. Tests: `tests/test_develop.py` (the outcome's facts and their receipts, a
partial outcome, an estimate, the suggestion from history and from a build-up, a stale signature that
changes nothing, grow, close keeping decisions and removing copies and access, a playbook holding
nothing of the person, playbooks listed and deleted, erase), `tests/test_contract_develop.py`,
`tests/test_develop_reads_the_buildup.py` (a built-up project's suggestion, and its outcome not led by
the default layout's counts), `tests/test_codes.py` (each line's code words its English, with its values).

Verified in the differences walk (22 December 2026, Chromium on the showcase daemon, Papertrail):
while she presents the outcome the lens stands 16 px past the headline's last letter at 1280 × 720,
1366 × 768 and 1920 × 1080 (before: at 1366 × 768 it stood at x 131 over the subtitle's first letters
while the headline spans x 43 to 498; after: at x 443, its last letter at 427), and in Arabic at
1366 × 768 at the English headline's left end, inside the panel (before: at x 1345, the panel's edge).
What I'll remember: the window's test (`apps/desktop/src/lumen/develop/develop.test.tsx`, her decisions
first, a switch for each answer, none for a forgotten one, a lock for a card and a rule, the conversation
as one switch, the signature dropping the answer switched off with its revision).

## Open

- **Pending, in the windows.** Lumen shows the list (the Use stage's "wait on you" drawer) and the counts beside each project in the bar ([lumen-use.md](lumen-use.md)); the older pages show neither.
- **An `unknown` cannot be marked checked.** It stays on the list until an `ok` with its key, and a declined card's send is not looked for again on waking (ADR 0061).
- **The list at scale.** Its cost is measured at 200 projects on an in-memory store; 500 projects with years of history, a store on disk and peak memory are not measured yet.
- **Results in place, in the windows.** The desktop's stores keep one draft and do not apply the rule yet. A card filed or decided does not move the revision.
- **Deleting on close** is built for the develop signature only: closing through `POST
  /spaces/{id}/phase` keeps all its rows until it is erased (the statement says so), and a paired
  device's app the project used stays wired until then.
- **A playbook is saved only by closing its project**, and the saved ones are one list, not paged.
- **A repeated build-up on a real model is not tried**; the simulated engine writes a plan of its own and
  carries no earlier answer.
- Lumen's Use stage marks a project delivered from the dock ("It's delivered. What next?") and opens
  Develop, which shows the three ways on and the review at delivery; the Use stage shows the rules list
  (its Rules drawer) ([lumen-use.md](lumen-use.md)).
- The review covers the project's memory only: its records, files and twin's facts are not in it.
- The rules list leaves out what is not set per project: the engine a project runs on, the sites
  her browser trusts (ADR 0014) and a record kind's card floor are not listed yet.

**ADR NEXT-af: a playbook repeats through a build-up, and shows every word it keeps** (24 December 2026;
amends ADR 0094). Starting a playbook made an empty project under the old name, though the preview
promised its questions with the person's answers, and the old project was closed for good. It also kept
part labels, question texts, options and rules the model wrote from the person's sentence while the
signature said it held nothing of theirs. Stripping the words automatically was the other way: nothing can
tell a name from a shape, so the person reads them and decides. Tests: `tests/test_buildup_repeats.py`.

## Erasing always finishes

**Erase never stops at a held file (ADR NEXT-ag).** On Windows a file another program holds open cannot
be deleted, and that used to end the erase after the rows were gone: the request failed, the project's
leases and runs were not ended, and a second try found no project. Now the rows, leases, runs, sealed
tokens, log checkpoint and event all happen, and the answer is 200 with `left: true` while a file
remains; the window says that what is left goes when Athena next starts, and both windows read the
cards and the active project again at once. The removal is written down under `<data_dir>/erased/`
before the rows go (the project's id and its drafts', no words), and each start carries out what is
still owed (`src/athena/leftovers.py`), an abandoned draft's folder too. Only an order removes
anything, never a folder for merely having no row, so a data folder whose database was lost or
replaced keeps its files; it removes only `spaces/<id>` and `drafts/<id>` inside the data folder, for
an id no row holds, reached through no link, and a link inside such a folder goes as a link. Folders
an older version left behind have no order and are not looked for. Code: `leftovers.py`, `Spaces.erase`
and `settle`. Tests: `tests/test_erase_finishes.py` (a real file held open on Windows, a fake of the
delete elsewhere), `apps/desktop/src/main/store.test.ts`. Not tried: a file held by a real outside
program on a running app.

## The projects you use come first

**Use orders them, and only open ones count (ADR NEXT-ag).** A project says when it was last used
(`used`: its last turn, or its last change if later; one grouped read for the whole list), so talking
in it moves it, and Home and the bar go by that, in both windows as a turn ends. Projects shows
it as the brightness of a star; with more projects than Home lists it has a box that finds one
by name or brief, ignoring case, accents and the written variants of Arabic letters. Closed projects
are out of Home's and the bar's places, faint on Projects, and still found. The
limit counts open projects only and is the usage setting `projects_max` (500 by default, 10 to 2,000),
changed in Settings under Your data or by asking; a delivered project counts, since it can grow again.
A project that came in from [the one list of folders](open-work.md#all-the-projects-at-once) says where it stands in place of
its brief, goes by when something last happened in its folder until it is used here, and begins no work by itself.
A refused "Work here" says why beside the button. A core fact is not accepted into a closed project.
Code: `Spaces.stamp_used` and `full`, `places/projects/`, `interview/Others.tsx`, `shell/Bar.tsx`, `settings/data.tsx`. Tests:
`tests/test_projects_used.py`, `places/projects/*.test.ts*`, `interview/others.test.tsx`, `shell/shell.test.tsx`, `settings/data.test.tsx`.
Not tried: a running app with a person's own hundreds; with 500 made ones, [scale.md](scale.md). Open: the memory place still offers a closed
project as a destination, which the daemon then refuses.
