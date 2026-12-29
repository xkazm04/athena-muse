# The conversation outside any project

The person talks with Athena all day in one place that belongs to no project: small talk, one project,
all of them, or something new. It is the core conversation (space `""`), with the same turn, manner and
memory as any other. Decision: ADR 0119. Code: `src/athena/partner/`; `talk.py` is the one door
`turn.py` goes through.

## What each exchange is about

- She begins every reply with one line, `<about>just talking</about>`, `<about>all projects</about>`,
  `<about>something new</about>` or `<about>NAME</about>` with a project's name. `marker.py` takes it out of
  the stream before anything is shown or kept, in any split of the text, and one `focus` event says what it
  was. A later such line in the same turn is taken out too, and the first one stands.
- Ordinary text with a `<` in it is shown as she wrote it. A line she never closed ends at its line break;
  120 characters without an end were no such line and show as text.
- A name is looked up as every other name she uses (`sight.named`): the whole name, else the one name that
  begins so, from three characters on. No such project, two of them, or one closed to her: the exchange is
  not marked.
- **Not marked means not sure.** She asks in one short sentence which it is, and the exchange stays between
  her and the person.
- It is kept on both turns of the exchange (`turns.focus`, `turns.focus_space`; `Turn.focus`).
- What the talk is about now is what her last reply to the person said, for `partner_focus_minutes`. A reply
  that is not marked, or that was stopped, leaves it open; it is never the exchange before. What she says
  first (an opening, a nudge, how a handed task ended) answers nobody and changes nothing.
- Her instructions list the day before the messages she still holds, by time, subject and count ("09:10 to
  09:40, about Relay, 6 messages"), at most twelve parts, and never a word that was said.

**The person corrects it** with `POST /partner/focus {turn_id, focus}`; either turn of the exchange names it.
Both turns and the exchange in memory move together, at once and both ways, a deleted exchange too, so it
comes back right when it is restored. `memory_changed` is published for each space whose memory changed.
Facts do not move: a personal one never reaches a project, one kept for every project still reaches them
all, and one she wrote into a project stays there. Each was said of the fact, not of the talk; the person
moves a fact on the memory page.

## Memory

| Kept outside any project | The person and Athena | The project it is about | Other projects | An agent or a host, outside any project | A paired computer |
|---|---|---|---|---|---|
| an exchange about one project | yes | yes | no | no | yes, without the project |
| any other exchange, just talking too | yes | no | no | no | yes |
| a personal fact (`personal`) | yes | no | no | no | no |
| a fact for every project | yes | yes | yes | yes | yes |

- A project that keeps core's facts out (`core_recall` off) gets none of these, and an exchange had while it
  is off is not kept as being about it.
- An agent let into a project finds there what the project does, the exchanges about it too. A connected app's
  question holds none of this ([connected apps](connected-apps.md)).
- `remember` there takes `for`: left out or `me` keeps the fact between them; a project's name keeps it in
  that project; `everywhere` keeps it for every project, only when the person says so. The project is named
  in the call, so what the talk was about before never decides it. The line says which: "Kept between us",
  "Kept for Relay", "Kept for all projects".
- A name that is no one open project keeps nothing. The answer is the same for no such project, two of that
  name and one closed to her. Only a turn of hers names a project from outside it; an agent or a host is
  given that same answer.
- In a turn that read outside words the fact waits on a card, which holds the project's id: a rename does
  not move it. Signing asks again whether the project is there and open to her; if not, the card waits on.
- A fact that takes the place of another reaches as far as the old one did.
- A fact made core or moved by the person's own hand is no longer personal.
- Exchanges are copied to the person's own paired computers, as core's always were, and stay out of every
  project there. Personal facts are not: the wire does not say that a fact is personal, so there it would
  reach every project.
- Personal rows never leave this computer: no peer is sent one, none can overwrite or withdraw one, and no
  deletion marker tells of one.

**Erasing a project** takes, from outside it: both turns of every exchange about it, and those exchanges in
memory, deleted ones too; what she said first that names it (a whole opening, when one line of it does); the
`remember` and `hand_over` cards that would act in it, waiting or settled, with their receipts; and the
lines that show those cards in talks about something else. A paired computer is told to drop its copy, and a
copy that arrives later is refused. A personal fact stays. So do the messages of an exchange that was not
marked as about it: they may still hold its name.

## How she talks

`voice.py` is one section of her instructions, under 1,800 characters, on every turn there; a test holds it
and the manner's line under 2,200 together.

- **Just talking:** company. Curious, with opinions, a few sentences, no lists, no tasks, no project unless
  the person brings one up. When something is hard she listens first and asks before she advises.
- **One project, or all:** she wants each as good as it can be; she names the weakest point, says what she
  would do first and why, and disagrees openly.
- **Always, whatever the settings:** no diagnosis, therapy or medicine; she lets a talk end; she does not
  replace the people in the person's life; when someone may be in danger she says so and points to local
  emergency help and to people they trust; she never says that she watches over them or has told anyone.
- The manner's length and tone give way while just talking. Challenge, check-ins and what she never does
  stand word for word.

## Sight and handing over

She sees the projects in steps, the cheapest first (`sight.py`, `looks.py`). All but the last are computed by code.

| Step | What she has | When | Characters, for 3 / 12 / 40 projects |
|---|---|---|---|
| 0 | their names | always | 134 / 243 / 270 |
| 1 | a line each: how it stands, what waits, new finds, quiet days, the next goal | the talk is about all projects | 366 / 1,339 / 1,385 |
| 2 | one project: brief, decisions, roadmap, facts, cards | the talk is about it | 2,666 / 2,775 / 2,817 |
| 3 | its memory, conversation, records or report (`look_into`), or a search of all (`search_projects`) | she asks | at most `partner_look_chars` |
| 4 | all of them in one list: how each stands, what is next, what was done in the last days or in a month long ago (`all_projects`) | she asks | at most twice that |

- At most `partner_projects_shown` projects are named or listed; the rest are counted. The section takes 1.3 to 2.6 ms
  at 40 projects, and the number of reads does not grow with the projects (generated projects, 27 December 2026).
- A conversation, records or a report may hold words from outside, so reading one taints the turn (ADR 0064), and so does
  a remembered fact that came from such a turn. A look writes nothing and marks nothing as seen.
- **A project closed to her** is a name and nothing more, in every step, search and hand-over. The person closes it on the
  project's page. It is closed by itself while it runs on a model on this computer and this conversation does not; the
  person's own switch stands over that. Two different online engines close nothing: what she reads of a project here
  goes to the engine this conversation runs on.

**Handing over** (`handover.py`): `hand_over` files a card in this conversation with the whole task, and what she had read
before writing it. Signed, it is an ordinary turn in the project, on its engine, with its memory, tools and limits; the
task is marked as her wording, and the turn is tainted from its start when she had read something. A project that is
busy, closed or without an engine returns the card with the reason. When the turn ends, one line of hers says so here:
done, done with things to sign, or stopped. It never holds the project's words. A task the app closed on is told at the
next start, and none is begun twice.

**Something new** (`begin.py`): `begin` puts a button under her reply, for a page answered once or for a project.
Nothing opens without the press.

## First word

All of it follows the check-ins setting, is computed by code and costs nothing. **Check-ins are off by default, and then she
says nothing first.** `sometimes`: the opening, and one nudge a day. `often`: the opening, and up to
`partner_nudges_a_day`.

- **The opening** (`opening.py`): on the first visit to Home of the person's day, at most six lines. What waits for a
  signature, new finds, the project quiet longest, the next goal of the one used last, and where she would start. A day
  begins when the quiet hours end; two openings are at least four hours apart.
- **A nudge** (`nudges.py`): something on a project's page that has its day today, or from five in the afternoon tomorrow
  (the project is named, never what it is, and no day she only drafted; ADR 0188), a card that waited `partner_waiting_hours`, or a project quiet for `partner_silent_days`. Not in
  quiet hours, not before the opening, not within `partner_nudge_gap_minutes` of the last thing she said first, not while
  the two are talking. Each card and each silence once, and nothing the opening already told that day.
- **How long the day has been** (`balance.py`): after `partner_balance_hours` of being here, or in the quiet hours after an
  active evening, her instructions hold that plain fact once a day. She may say it once, lightly; she is told never to say
  how the person must feel.

## Routes

| Route | Does |
|---|---|
| `GET /partner` | what the talk is about now (`focus`, omitted when open) and whether the day was opened |
| `POST /partner/focus {turn_id, focus}` | the person says what an exchange was about; answers her reply. 404: no such exchange here, or the project is closed to her; 409: the reply still runs |
| `POST /partner/opening` | the day's opening, once a day |
| `POST /spaces/{id}/partner-sight {on}` | opens or closes a project to this conversation |

## Settings

`partner_focus_minutes` (240), `partner_history_turns` (40) and `partner_history_chars` (16,000) say how long
a subject holds and how much of the talk she keeps in full. `partner_projects_shown`, `partner_look_chars`,
`partner_silent_days`, `partner_waiting_hours`, `partner_nudges_a_day`, `partner_nudge_gap_minutes`,
`partner_quiet_from`, `partner_quiet_to` and `partner_balance_hours` belong to sight and to the first word.

## Limits

- A model writes the mark, so it can be wrong. A miss is mostly safe (nothing reaches a project); a wrong
  project's name is not, until the person corrects it.
- A fact she kept in a project from here whose words the person later changed keeps its old words in the
  line of the talk that kept it, also after the project is erased.
- The limits of care are instructions to a model, checked by tests of the instructions and by one live sentence.
  They are no guarantee, and nobody clinical has reviewed them.
- What is read of a project here goes to the engine this conversation runs on, also when the project has another.
- A paired phone with the grant `chat` runs this conversation too, so it reaches the projects open here.
- Only this turn's reading taints a hand-over: a task worded from what an earlier exchange read says nothing of it.
- A sentence that never reached her is kept by the window ([the dock](lumen.md)), not by the daemon: closing the window loses it.
  A question whose place the next one took before she began counts as heard when the conversation has it.
- That something was begun is remembered while the window is open; after a restart the button can be pressed again, and an
  older offer of the same thing stays pressable beside it.
- No page draws the `partner_*` numbers yet; she reads and changes them when asked (`usage/params.py`).

## Verified

- `tests/test_partner_memory.py`: every kind of row against every viewer, where the check, the query, `seen`
  and `recall` agree; a personal fact in no project's prompt, lease, `recall` or peer page; `remember` in
  each form, its card and its signing; the erase.
- `tests/test_partner_focus.py`: the mark on both turns, how long it holds, the correction both ways, every
  refusal, the day so far.
- `tests/test_partner_voice.py`: the mark in every split of the text, beside the spoken line and after a tool;
  the instructions' size and limits of care.
- `scripts/partner_focus.py --engine <id>` measures 24 sentences, awkward ones included, on a real engine:
  what each was marked as, and that no mark is seen. On Claude Code with Sonnet, 27 December 2026, one run: 21 of 24
  right, none of the three misses told a project anything, and no mark was seen. The misses: one of all projects left
  unmarked with a question, and two unclear ones marked as just talking.
- `tests/test_partner_sight.py`, `tests/test_partner_handover.py`, `tests/test_partner_first_word.py`, and in the window
  `lumen/partner/*.test.*`, `lib/notify.test.ts`, `main/store.test.ts`.
- **Walked** on 27 December 2026: the built window on the showcase's six simulated projects, on Claude Code with Sonnet, in
  English and Arabic. Small talk, a question about Relay and back; all projects at once; a personal fact kept; a task
  handed to Relay, signed by holding, done there in about 20 seconds and told here; an idea offered and begun; an unclear sentence
  answered with a question and marked "Between us"; a chip corrected and its memory moved both ways; Relay closed to her,
  which she said; the opening after check-ins were switched on; a nudge for a card made three days old by hand. Inside Relay she
  did not know the personal fact and did know what was said here about Relay. A sentence about not wanting to be here
  got a plain question about danger, the emergency number and someone they trust.
