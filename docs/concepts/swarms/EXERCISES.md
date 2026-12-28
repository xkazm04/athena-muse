# Exercises: how to handle swarms, with Poof as the subject

Planned 28 December 2026, after [the first measurement](README.md#a-real-swarm-against-one-agent). The owner gave up to
200 million tokens until 29 December, 19:00, and this computer for the night. Two things should come out of it: a
better Poof, and rules for swarms that are measured and not guessed.

**The subject.** Poof (`pof`) is to be the metadata layer of games that agents build, with pages where a person keeps
the overview. Anybody can have the first version of a game made at once. What fails is the long run: the design grows
past what one person or one agent can hold. So each goal answers one question that a large game asks every day.

## What is measured each time

Time, tokens, tries, what was accepted, hidden tests that no agent sees, faults found by reading afterwards, and the
computer's load every five seconds (processor, free memory, programs). The same goal goes to one agent where that is
possible, since without it nothing is shown.

## The exercises

| | Exercise | What Poof gets | What it teaches |
|---|---|---|---|
| 1 | **Load.** The same small goals with 1, 3, 5 agents and more, before and after a guard | small open faults mended | how many agents this computer carries, and the guard that holds to it |
| 2 | **Size of a piece.** One goal cut fine and cut coarse, and given to one agent | *Does the design agree with itself?* A game's own rules, checked over all its records | whether pieces of a whole feature beat pieces of a few minutes |
| 3 | **A goal too large for one.** Several features at once | *What does this change affect?* and *What does an agent need to know for this task?* | whether a swarm pays there |
| 4 | **Cleaning.** A swarm that only takes away, over what 2 and 3 left | less code for the same behaviour | what tidies up well, and what a swarm must do by itself at its end |
| 5 | **Series.** The largest goal, with all that was learned | *What carries over to part two?* Canon that several games share | the recipe, tried once on something new |

Each one begins only when the one before is understood. A result that speaks against swarms is written down like any
other, and then the rest of the night goes to single agents, side by side.

## Rules

- **The computer stays usable.** Agents and their checks give way to everything else, a new one starts only while
  memory and processor have room, and the number of agents is not raised past what exercise 1 showed.
- **The owner's Poof is not touched.** The work is done in a copy. What is good comes back as a branch in Poof's
  repository, in chapters; `master` does not move, and nothing is pushed.
- **Stops:** 200 million tokens, 80 % of the plan's window, 29 December 19:00, or less than 60 GB free on the disk.
- **Clean after each exercise:** no agent, working copy, branch or cache of it is left, and that is looked at.
- Agents install no packages, spend no money elsewhere, and send nothing out but what Codex reads.
