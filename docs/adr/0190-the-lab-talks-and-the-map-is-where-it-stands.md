# 0190 - Athena thinks with the person in words, and the map is where it stands

Status: accepted for the talk, not shipped: the check below says not yet
Date: 2026-12-29

## Context

Think lab asked one prepared question at a time, each with options that already carried their changes. On four hard
problems it was held against a plain chat with the same model ([proving](../features/proving.md), simulated: one walk a
side, one main reader). The lab was quicker (119 against 203 minutes, estimated), and behind on what counts:

| Four problems together | Lab | Chat |
| --- | --- | --- |
| Facts told, of 45 | 16 | 36 |
| Assumptions named, of 20 | 6 | 13 |
| Pairs of lines that cannot both hold | 8 | 0 |
| Lines left over after a decision was overthrown | 6 | 0 |
| A day, a sum with its limit, what would prove it wrong, of 12 | 5 | 11 |
| Paper easier to act on, of 4 pairs | 0 | 4 |

A pick answers what was asked and nothing else, so nobody told her what they knew. A question with ready options has to
be general while the facts are missing. And a map of many true lines did not say what it all came to.

## Decision

1. **A turn of hers is an answer before it is a question.** The call that reads the person's words puts them on the map
   and answers: how she sees it, what does not go together, what is taken for granted, where she leans. Then one to
   four things she needs to know (`wants`), told in one go in the person's own words. There is no form with fields.
2. **What is told stands as facts**, with their figures and days, apart from what was decided. What was told with a
   number and stands nowhere is found by code and told to her at her next turn.
3. **A question with options is for a true fork**, once the facts it hangs on are there. She names it (`fork`) and it is
   written then. A clash brings its own, as before. An option can be picked and something said beside it in one go.
4. **Sums are rules over figures, worked out by code at each read.** She never works one out. Her sentence names the sum
   and code fills in the number; a word for its limit that is not so sends the answer back once.
5. **A reason is written again when what it rests on changes.** Code marks it, her next pass has to answer each.
6. **Questions kept ready stay as a setting** (`lab_asks_ready`). At 0 she talks. It is 2 until the window shows a turn.

## Rejected

- **A chat beside the map.** Two places to look, and they drift apart.
- **The chat alone.** It shows neither what rests on what nor what falls with a change, and took longer.
- **A form for the missing figures.** People tell what a field does not ask for, and that was often what mattered.
- **Asking her to add up.** A sum that is right today is wrong when a figure changes, and nobody would see it.

## Consequences

- A turn is one longer call. The person waits for it, as in a chat; a pick is still made at once.
- `Lab.turn` is the round with her last words. Windows that only know `reply` show the whole turn, since it ends with
  what she wants to know.
- The first check, on two of the four problems ([proving](../features/proving.md)): facts told 19 of 22 (7 before, the
  chat 17), nothing left over, the expert's points ahead of the chat. But 116 minutes against 94, papers more than five
  times as long, and no reader would rather have the lab's. One page at the end, fewer drafts, an answer that does not
  wait for its changes, and clashes that close when they are settled are missing. It ships when a walk with them wins.
