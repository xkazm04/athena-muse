# Asking other models

Built 2026-12-28. Decision: [ADR 0135](../adr/0135-a-consult-asks-once-on-the-persons-press-and-applies-nothing.md).
Contract: `src/athena/contracts/consult.py`. Code: `src/athena/consult/`, `src/athena/engine/strongest.py`.

## What it does

On a question of a build-up, or of [Think lab](think-lab.md), the person can ask what GPT, Claude or Muse would choose and why. Each is asked alone and once. The
question stays theirs to answer, before, during and after.

| Route | Does |
|---|---|
| `GET /consults?surface=&ref=` | who may be asked and why not, why nobody is (`off_code`), the exact words a press would send, and what was said |
| `POST /consults` `{surface, ref, question?}` | asks everybody who is on; a second press while they think answers the same one |
| `GET`, `DELETE /consults/{id}` | one of them; deletes it with what was sent |
| `POST /consults/{id}/stop` | ends the calls that run; what was said stays |
| `POST /consults/{id}/take` `{seat, took}` | keeps whether a seat's own answer was taken; it answers nothing |
| `GET /consult/makers?whole=&again=` | each maker as it stands here; `whole` with its models, `again` looks anew. No prompt is sent |
| `POST /consult/makers/{maker}` `{on?, model?, effort?}` | the person's yes or no, or another model of the same maker |

`ref` in a build-up is `<build-up id>:<question id>`, in the lab `<project id>:<ask id>`. The event is `consult_changed` with `consult_id` and `consult_state`.

## How it works

- **Who** (`seats.py`): one seat per maker. The program on the person's plan comes before their key, and a key before a program
  that says whether it is signed in only when it runs (Muse Code). At most `consult_seats` (3), those Athena does not think with
  first.
- **What leaves** (`packet.py`): written from the ids. Too long, it loses first the decisions furthest from the question, then
  what each answer would mean.
- **The call** (`run.py`): in a thread of its own, ended after `consult_wait_s` (90 seconds). The model that answered is compared
  with the one asked for.
- **The answer**: an answer's id or `none`, a reason, a warning, an answer of its own. Anything else is "could not be read".
- **Kept** in the table `consults` as long as the project's turns: erased and exported with it. One asked before a build-up is
  signed goes to its project at the signature, and away when the build-up is given up.
- **After a restart** one that was still asking says it was stopped.
- **Simulated**: while Athena herself is simulated the seats are too, and each reason says so.

## In the window

`apps/desktop/src/lumen/consult/`; the words are in `locale/{en,ar}.consult.ts`.

- **The button** (`ConsultButton`): two open rings that touch, at the end of the question's line and after its answers for the
  keyboard. `C` presses it while no field has the focus. The first press opens the sheet; once somebody is on, a press asks at
  once; once something was said, a press opens it, and "Ask again" is a press of its own there.
- **The sheet** (`Consent`): a switch per maker, what is sent, what it uses, and the exact words under "What would be sent".
  A maker that cannot be asked says what is missing and what to do in one sentence: its program is not installed, not signed in,
  or an older one (Claude Code that does not say whether it is signed in, Codex that does not list its models). Muse Code says
  neither before it runs, and its row says that. "Check again" looks anew.
- **While they think** each maker's ring is open and turns. The person can answer; then the others are stopped. Leaving the page
  stops nobody.
- **What came back** (`Voices`): the ring of whoever chose an answer stands on it, in the ink's colour and never in Athena's
  accent. One line under the question is written by code. That the maker Athena thinks with is not counted
  stands after it in a quieter ink. "Why"
  opens each reason, warning and own answer, and what was sent, beside the question
  and not over its answers. Pointing at a maker there, or reaching it with Tab, lights the answer it chose, and an answer lights
  its makers. "Put it in my own words" fills the field, which says whose proposal it is until the person changes or sends it.
  Where a question draws no list of answers (the pictures kept or left out), the line alone names the choice.
- **Off**: the button stays, dashed, and says why and where to change it.
- **Settings, Engine**, "Who else she may ask" (`WhoElse`): each maker's state, the one command that installs or signs in its
  program, a switch, its model and effort, "Check again", and how many are asked and how long they are waited for.

## In Think lab

- **What leaves**: her question, each answer with what it says and what it would add, change or take out by name, and what the
  person kept that bears on it: what an answer changes and what it is tied to, then the rest of those areas; the newest decisions
  when it touches none. A draft is not sent, since nobody decided it. Neither are the project's name, its first sentence, pages
  she read, why she asks, or what she would take. A question about a tool on this computer stays here (`consult.tool`).
- **The button** stands after the answers, on the map under the question that is open and in her panel, also while the person
  writes their own words. Folded, the panel shows no question and so no button.
- **On the map** nothing is written under the question, so the map keeps its shape: the rings stand on the answers, and the line
  and the reasons beside the question, outside of the map (`consult/Beside.tsx`), so that no key or press there is one of the
  map's. They stand on the side away from what the question hangs on. Where that side is too narrow (320 px) a press moves the
  map aside by what is missing, but never while she leads or after a wish moved it, until the person went back. With her panel
  open too they cover neither. Elsewhere they are where there is room.
- **Escape** closes the reasons, then the line, and only then what the map or the panel would close. The line comes back with the
  next asking; the button opens the reasons again.
- **An answer of theirs** opens her panel with the words in the person's own field, after what already stood there. It is not
  sent. Sent, it stands fenced in her call.
- Answered or put away, the others are stopped.

## Another surface

In the window: `<ConsultButton surface about onTake />` after the answers, `<Verdict />` under the question and
`<PickedBy option />` on each answer; `about` is the `ref` (React keeps that name). One question is open at a time, and may have
more than one button. Where the place has its own use for keys and presses, the button is `apart` and one `<Beside />` stands
outside of it.

A surface registers how its question is read: `packet.place("lab", lab)`, where the function answers an `Asked`, None when the
question is gone, or a `Said` with the reason it stays on this computer.

## How it was verified

`tests/test_consult.py` (every call an engine got is written down: none without a yes and a press),
`tests/test_consult_lab.py` (what leaves a design and what never does), `tests/test_engine_strongest.py`,
`tests/test_consult_try.py`, `apps/desktop/src/lumen/lab/voices.test.tsx`, `apps/desktop/src/lumen/consult/consult.test.tsx`. Looked at on
the seeded app: once through with the scripted seats, the other states with the daemon's answers written by hand. In English by
night at 1440x900 and 1280x720, by day at 1440x900 and by dusk at 1280x720; in Arabic by night at both; with 2, 4 and 6 answers.
The rings on the sorting, papers, lens, size, samples and curve questions were looked at by night at 1440x900, on the example
questions of the tests. What a missing, signed-out or older program says was read from a real daemon with stand-in programs. No real model has been asked: how often a second maker adds
something, how long the hardest effort takes and what it costs are not known. `scripts/consult_try.py --yes-real` measures it.

The lab was looked at over a real daemon with the scripted seats and the four designs of `scripts/lab_table.mjs`: on the map in
English by night and day at 1440x900 and 1280x720 and by dusk at 1440x900, in Arabic by night at 1280x720 and by day at 1440x900;
the list in Arabic by night at 1440x900 and in English by day at 1280x720.
