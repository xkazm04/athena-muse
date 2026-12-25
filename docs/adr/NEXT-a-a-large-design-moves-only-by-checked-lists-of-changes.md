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

## Consequences

- An answer to one question can remove another the person has not seen yet. That is meant: it was about a
  design that is gone. The model writes the next one.
- Undo of one area alone is not offered. Taking back something old means saying so, which is a new round.
- A lab's row is rewritten whole at each step. At 91 points it is 39 KB; an answer took 9 to 22 ms and an
  undo 9 to 16 ms (n = 4 each, a database on disk, 2026-12-26).
- A design's ids are made from names, and a map by id can hold a key that reads like a secret's (`p_cookie`).
  The export drops such keys everywhere else; it keeps them in the two tables of the lab.
- Rounds are kept as long as the project. Nothing trims them.
