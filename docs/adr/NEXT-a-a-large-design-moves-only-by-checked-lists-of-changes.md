# NEXT-a - A large design moves only by checked lists of changes

Status: proposed
Date: 2026-12-26

## Context

Think lab is for something too large for a need's page or a build-up: a game, a business, designed from an
empty page over weeks. The person answers one question at a time and must see what an answer does at once.
A model writes the questions, and one call took 8.1 to 22.5 seconds (measured 2026-12-25 on an invented
game: four kinds of call on two engines, n = 1 each). Whatever a model writes is sometimes wrong: it names a point
that is not there, or was written before the person's last answer. And a design that grows for weeks is lost
if one wrong step cannot be taken back.

## Decision

1. **An option already holds its changes.** A design is areas that hold points, and it moves only by a short
   list of changes (add, change, move, take out, link, clash, order, look). An option of a question, an idea,
   a draft and a way out of a clash carry the same list. So a pick, an idea taken and an undo are rules over
   what is stored, and no model is waited for. Only the person's own words need one.
2. **One door.** `lab/changes.py` checks each change on its own against the design as it stands. One that does
   not fit is left out with its reason and counted on the round; the others stand. Nothing is deleted: what
   is taken out keeps its row and says why.
3. **A lab is a project.** It is made at the start, so engine, limits, export, closing and erasing are the
   project's own and nothing new has to be learned or guarded. Its design is one row with a revision; its
   rounds are appended beside it.
4. **Taking back is linear.** An undo takes the person's newest round that stands and every round after it,
   newest first, each by what its rows held before. That gives exactly the design there was, because nothing
   that came later is left standing on it. The undo is a round too; the rounds it took are marked, not
   removed. There is no redo: the question comes back, and answering it again is the redo.
5. **The questions ready always fit the design as it stands.** They were written for a revision. After each
   round a question leaves when a point it would change has changed since, or when fewer than two of its
   options would still do something. What left is kept with the round, so taking the round back gives it
   back without a model.
6. **Putting a question away is a round that changes nothing.** The wire answers every move with its round, a
   round is only true if it is in the list, and a question put away by mistake then comes back the way
   everything else does.
7. **A clash asks before anything else.** When the change that opened it brought two ways out that stand, the
   daemon makes the question itself, at once.
8. **She prepares beside the person, never in their way.** At most one call of each kind (questions, drafts,
   words) runs for a lab, none holds the project busy, and what runs is known in memory alone: a restart ends it
   and nothing is lost. A call that ends looks at the lab once more, so a step taken while it ran is never
   missed.
9. **A late answer is checked twice.** Every change carries the revision it was written for, and each row knows
   when it last changed, so an older list never goes over a newer row. An undo gives rows back with the
   revision they had, so a call also remembers the newest undo there was: what was written before an undo and
   lands after it is dropped whole.
10. **Their words overtake what no rule can see.** A waiting question may only add, and still make no sense once
    the person said "nobody pays anything" (met on a real walk). So the call that reads their words also names
    the waiting questions they settled, and what was being written without having heard them begins again.
11. **She judges, numbers do not.** When to propose an order, when to ask about the look, how much to draft and
    when nothing is missing are hers to judge. The numbers are the person's settings: how many questions wait, and
    whether and how far she drafts ahead. One thing is by rule, because judgement alone never brought it (18).

12. **A written-ahead question may be overtaken, and the next call says so.** Questions are written before the ones in
    front are answered, and two that only add cannot be told apart by a rule. The call that writes the next ones names
    those a later step settled. No call is made for that alone.
13. **Only a query leaves, and only drafts come back.** What is looked up is written from the general subject, never the
    person's idea, their name or the project's, and the daemon takes out what it can recognise. The call that reads the
    pages has no tool and can name no search; it adds draft points and touches nothing that is there. Each names a page
    by number and the daemon writes the address it fetched. Until the person keeps such a point, a call that may name a
    search knows its name alone, so a page cannot write the next query.
14. **Pictures stand beside the design.** They change nothing, so they make no round, and an undo or a new look never
    leaves an empty place: what was drawn is kept by its scene and its look. They come last, one at a time. An area
    opened while nothing could draw has no scene; saying one is a call of its own, made only when nothing else is
    due, or a tool connected in the middle of a design would draw nothing.
15. **Who thinks, who searches and who draws are three choices.** Codex and Claude Code can search and Codex can draw on a
    plan the person already has, whatever engine the project thinks with. Each runs with that one tool on and every
    other off, and a run that does anything else is ended.
16. **A tool that is missing is said, never hidden.** `tools` gives the reason and the setting. She may ask once in a
    design's life whether to connect it; the daemon counts, not the model.
17. **What a person wants to choose from is something to pick.** Asked for ideas or for directions, a model writes a
    good list into its reply, and nothing of it can be taken (met twice on a real walk). So the answer to their words
    may carry ideas, with their changes, or name what they want to decide, and that question is written next and
    asked before all but a clash: they wait for it. The three wishes (a change, ideas, a question) are told apart by the model alone.
    An idea that waits can be taken or refused in words too. The model names it by its key and never writes its changes
    again: the daemon has them, checked, and makes them first, so what the person said beside it wins.
18. **An idea is due, not hoped for.** Told that ideas are rare, she brought none in 35 rounds and in no earlier walk.
    Now the daemon counts the person's steps and says when one is due, less often after two refusals, and says nothing
    of ideas otherwise. She may still have none.
19. **What a model writes is shown as plain text.** The calls say so, and the daemon takes off the marks that come all the
    same, in one place, before anything is read. It takes only what surrounds words or begins a line, since a star or
    an underscore can belong to a word.

## Consequences

- An answer to one question can remove another the person has not seen yet. That is meant: it was about a
  design that is gone. The model writes the next one.
- Undo of one area alone is not offered. Taking back something old means saying so, which is a new round.
- A lab's row is rewritten whole at each step. At 91 points it is 39 KB; an answer took 9 to 22 ms and an
  undo 9 to 16 ms (n = 4 each, a database on disk, 2026-12-26).
- A design's ids are made from names, and a map by id can hold a key that reads like a secret's (`p_cookie`).
  The export drops such keys everywhere else; it keeps them in the two tables of the lab.
- Questions are written before the ones in front of them are answered. That is the price of never waiting: a
  question is told what waits before it and must hold whatever is answered there, and it leaves when it does not
  fit any more.
- Preparing uses the plan while the person reads. Each step of theirs costs about one call for questions and one
  for drafts; it stops when they stop, and is held back when the plan or the budget is nearly used up.
- Rounds are kept as long as the project. Nothing trims them. Nor pictures drawn for an older look: about 2.5 MB each,
  at most `lab_pictures_max` for a design, until the project is erased.
- A person's name in a query is told to the model and checked by nothing.
- A pattern cannot know every mark: `~~this~~` or a list numbered inside one line stays as written.
- Whether words ask for an idea or for a change is the model's reading. Taken wrongly, one step back undoes it.
- Codex gives no size to choose: pictures come 3:2 or 16:9, and a card has to cut them.
- Only pages in HTML are read. Much of what is worth knowing about rules and prices is in PDFs, which are left out.
