# 0187 - A fact is found in other words than it was said in

Status: accepted; builds on [0137](0137-what-you-told-her-once-she-holds-to.md) and
[0180](0180-once-a-day-she-tidies-her-own-memory.md)
Date: 2026-12-29

## Context

At 20,000 memories 20 of 46 needed facts were not before her, though every one of them was kept. 16 shared no word with the
request ("Write the letter to Assessor Ferri" needs "The average was 52 km/h"); 4 shared one and stood behind lines without news.
At 5,000 all four that were missing shared no word. None was a matter of another language. So a better order alone cannot reach it.

## Decision

1. **She keeps other words beside a fact.** Once a day her smaller model reads up to 240 facts of one place and gives each up to 12
   words somebody might ask for it with. They stand in a table of their own (`memory_words`), only help to find, are in no prompt,
   on no page and in no export, and go with the fact by a trigger, so no way of deleting can forget them.
2. **A call of its own,** within the same six a day, and one for a place in an evening. The answer that keeps and ends facts stays as
   it was measured. New talk comes first, then words, then talk from before.
3. **Only where it helps.** A project whose facts all fit before her needs none; from there on, once 20 wait.
4. **A fact she finds no request for steps back.** It is not deleted. The newest third of the room stays as it was; after that such a
   fact gives way to the next, and counts half in the search. An answer that names nothing for 20 facts or more is no answer.
5. **Order:** a word few facts have counts more than one most have, reckoned within what may be seen. The same words kept twice take one
   place, and `recall` answers with up to 40 facts instead of 8.
6. **What a fact was before stands under it,** with its day, marked as what does not hold, in at most 900 characters. Only where the old
   line has words the new one lacks: a time or a day alone is not shown. An exchange that says little more than an ended fact is left
   out of a turn; `recall` still finds it.
7. **She asks, once.** What is said between the two of them never ends a fact kept for every project. Both stand, and a row of two
   ids says that they do not agree. Where the next talk begins she asks at the end of her answer, with both; the answer ends one. A fact is
   asked about once and never again; code reads from her answer whether she did ask, and else it waits for the next talk. A past that was private stays in core, wherever the fact that took its place goes.
8. **What she keeps by herself holds always only with a sign of a wish** in the words, read by code. Without one it is a plain fact, so nothing is lost.

## Rejected

Figures in [proving.md](../features/proving.md#what-is-found-in-a-large-memory).

- **The order alone.** 46 of 46 at 5,000 and 34 of 46 at 20,000; of the thirty requests written before, 16 of 35 facts.
- **The words in the same answer as keep and end.** The brief proposed it. That instruction was measured on 24 people, facts from before
  have no such answer, and at 1,000 memories no words are needed at all.
- **More room for old facts, cut short.** Tried for ADR 0180: more old values beside new ones.
- **Writing what an old line was about into the new fact.** The person did not say it that way.
- **Likeness by a model on this computer.** Not tried, because the aims were reached without it. A small one for many languages would add,
  as an estimate and not measured, a few hundred MB to the download and a runtime for it, and a numeric index beside the words.
- **Ending the fact for every project by herself.** It would let out that something was said in private, or lose what holds.

## Consequences

- Each evening may use one call more for a project that outgrew the room: 18 s in the middle, 52 s at most.
- A fact kept today has no words until the evening. Until then it stands among the newest.
- The words are a model's guess. A wrong one brings a fact that is not needed; a fact wrongly called idle is found by its own words only.
- The search over all projects uses them too, inside the same walls. A database without FTS5 does not.
