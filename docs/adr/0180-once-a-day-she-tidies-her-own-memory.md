# 0180 - Once a day she tidies her own memory

Status: accepted; builds on [0137](0137-what-you-told-her-once-she-holds-to.md), keeps the walls of
[0064](0064-a-fact-from-a-turn-that-read-outside-words-is-kept-only-once-signed.md) and
[0119](0119-outside-any-project-she-is-the-same-athena-and-says-what-each-exchange-is-about.md)
Date: 2026-12-29

## Context

She keeps a fact when she thinks of it while she answers. What a person says in passing stays in an exchange, and an
exchange is found only while its words are close to the question. In the free lane 10 of 46 needed facts at 1,000 memories
stood in an exchange alone, and at 5,000 it was 24. The owner's rule: memory gets better with what was learned and not
worse with how much there is, and she tidies by herself, with Undo.

## Decision

1. **A model proposes, code decides.** Once a day at a quiet moment her engine's smaller model reads a part of what was
   said and answers with a list: keep, end, join. Nothing of it is written before code has found it in the person's words:
   every number, day, name and address, and two thirds of the other words. A fact that takes the place of another may have the
   words and names of that one, never its numbers or days.
2. **Only the person's words are read.** Her replies are not in what the model gets, so neither they nor what a turn read
   from outside can become a fact. No taint has to be followed any further than that.
3. **One place at a time.** A project; the talk outside projects about one of them; the talk between the two of them. A fact
   stays in the place of its exchange. A core fact about one project never leaves for a paired computer: the wire cannot say
   whom it is for.
4. **One transaction for a part,** with the mark that its exchanges are gone over. A crash asks for the part again and
   doubles nothing.
5. **The line on the page holds ids, no words.** What is forgotten is gone from it too (ADR 0058).
6. **What the person forgot, corrected or took back stays away.** Exchanges not gone over yet that say it count as gone
   over, and a digest of its words is kept.
7. **A fact carries the day it was said,** not the day it was kept, and the newest are the last said. Else a year caught up
   in a week would push out what was said this week.
8. **At rest means:** five minutes without a key, a press or a scroll in a window or another request that writes, no turn, run or model call. The first such request
   stops the call that is under way. Nothing is kept awake for it. What an open window sends by itself, with nobody
   there, does not count, and is named in one place (`tidy/quiet.py`, `BY_ITSELF`).

## Rejected

- **Writing after each answer.** A second call for every message, and she would judge a talk that is not over.
- **Asking the person to confirm.** The owner chose "everything by herself". The page lists all of it with Undo.
- **Letting the model quote her replies with a mark.** A figure she made up once would come back as something she was told.
- **A short overview of older facts** in each turn. Tried in the free lane, and it found
  more only where it also put more old values beside new ones
  ([proving.md](../features/proving.md#what-she-tidies-by-herself)).

## Consequences

- A fact in other words than the person's is dropped, and so is a right conclusion ("two cats, one died").
- Someone whose engine is only simulated, or who has none, has no tidying.
- An exchange is read once. What the model missed is not found again; the exchange itself stays.
- A pinned or plain fact in core that holds for everybody is not ended by something said between the two of them.
