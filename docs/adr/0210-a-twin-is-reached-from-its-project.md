# 0210 - A twin is reached from its project

Status: accepted
Date: 2026-12-30

## Context

The window had a page for all twins (`#twins`), an address for each (`#twin/<id>`), a phase of the setup and a step of the
first meeting that made one. The owner uses twins only as part of a project (30 December 2026), and
[ADR 0207](0207-twins-belong-to-projects.md) made that the daemon's rule. This is the window's half of it.

## Decision

1. **A twin stands under its project.** Its pages are `#projects/<id>/twin` and what follows it: `/voice`, `/entry`,
   `/mission/<id>`, `/draft/<id>`. The bar stays on the project, and Back leads to the project's page. There is no page of
   all twins: what waits for the person is on Home and in the project.
2. **The project's page has a panel for it.** Without a twin it says what one is and offers to start one; a proposal of
   hers waits there for its signature; one being set up shows her open question and the way on; a live one shows each line
   with its level and what is left of its limit, what waits, and Pause. Pausing is one press, a line's limits are one. A
   closed project offers no twin, and a need has none.
3. **Addresses from before lead on.** `#twin/<id>/...` leads to the same page in that twin's project, `#twins`, `#twin/new`
   and a twin that is no longer there to the projects.
4. **The paper of a build-up says what it proposes.** Why, where the twin would write, that it writes to nobody before it
   is set up, and one control that leaves it out. Signed as it stands the request carries nothing about the twin; left out
   it carries `twin: false`.
5. **A signature opens the setup, and the window says the first word.** When the paper or a `twin_add` card made a twin, its
   setup opens and "Let's set it up" is sent to her, because the daemon asks nothing until somebody has spoken. This is one
   turn of her engine, and follows only from a signature: a twin opened later without a question offers the same words as a
   button, and nothing is sent by looking at a page.
6. **The setup and the first meeting make no twin and do not name one.** Whoever had stopped there goes on after it: the
   setup at its summary, the meeting at its own. A twin made there before is whole, in the project it was given.

This supersedes, on the window's side, **ADR 0111, 6 to 8** (the first meeting's part of learning how somebody writes),
**ADR 0090, 5** (the setup's twin) and the word "twin" in **ADR 0113, 9**.

## Consequences

- Nothing in the window sends `GET /sent-messages` or `DELETE /twins/{id}/paste/{sample}` any
  more.
- 35 of her recorded lines went with the meeting's step, in five voices (about 2.7 MB). None was recorded again.
- Somebody with several twins sees them one project at a time. The figures of a week over all twins are shown nowhere.
