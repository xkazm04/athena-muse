# The conversation outside any project

The person talks with Athena all day in one place that belongs to no project: small talk, one project,
all of them, or something new. It is the core conversation (space `""`), with the same turn, manner and
memory as any other. Decision: ADR NEXT-pa. Code: `src/athena/partner/`; `talk.py` is the one door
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

What she may read of each project from outside it, and how a signed task goes into one.

## First word

The day's opening, the few times she speaks first, and when she does not.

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

## Verified

- `tests/test_partner_memory.py`: every kind of row against every viewer, where the check, the query, `seen`
  and `recall` agree; a personal fact in no project's prompt, lease, `recall` or peer page; `remember` in
  each form, its card and its signing; the erase.
- `tests/test_partner_focus.py`: the mark on both turns, how long it holds, the correction both ways, every
  refusal, the day so far.
- `tests/test_partner_voice.py`: the mark in every split of the text, beside the spoken line and after a tool;
  the instructions' size and limits of care.
- `scripts/partner_focus.py --engine <id>` measures 24 sentences, awkward ones included, on a real engine:
  what each was marked as, and that no mark is seen. Not run on a real engine yet.
