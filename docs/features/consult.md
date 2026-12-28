# Asking other models

Built 2026-12-28. Decision: [ADR NEXT-co](../adr/NEXT-co-a-consult-asks-once-on-the-persons-press-and-applies-nothing.md).
Contract: `src/athena/contracts/consult.py`. Code: `src/athena/consult/`, `src/athena/engine/strongest.py`.

## What it does

On a question of a build-up the person can ask what GPT, Claude or Muse would choose and why. Each is asked alone and once. The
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

`ref` in a build-up is `<build-up id>:<question id>`. The event is `consult_changed` with `consult_id` and `consult_state`.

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

## Another surface

A surface registers how its question is read: `packet.place("lab", fn)`, where `fn(daemon, ref)` answers an `Asked`, None when the
question is gone, or a `Said` with the reason it stays on this computer.

## How it was verified

`tests/test_consult.py` (every call an engine got is written down: none without a yes and a press),
`tests/test_engine_strongest.py`, `tests/test_consult_try.py`. No real model has been asked: how often a second maker adds
something, how long the hardest effort takes and what it costs are not known. `scripts/consult_try.py --yes-real` measures it.
