# 0203 - Athena thinks with the person in words, and the map is where it stands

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
6. **Her answer does not wait for the map.** One call answers; what was said goes on the map in a second one, as a step
   that is taken back with the words. Of the first way's minute, most was spent on the changes before a word was there.
7. **At the end there is one page,** written when the person asks for it: what was decided and why, the sums, what
   nobody has checked, steps with a day, when to stop. The map stays the place to think, the page is what is taken away.
8. **Few drafts of hers.** While she talks at most two after a step (`lab_drafts_step`): what she sees she says.
9. **Questions kept ready stay as a setting** (`lab_asks_ready`). At 0 she talks. It is 2 until the window shows a turn.

## Rejected

- **A chat beside the map.** Two places to look, and they drift apart.
- **The chat alone.** It shows neither what rests on what nor what falls with a change, and took longer.
- **A form for the missing figures.** People tell what a field does not ask for, and that was often what mattered.
- **Asking her to add up.** A sum that is right today is wrong when a figure changes, and nobody would see it.

## Consequences

- The person waits for her answer as in a chat (13 seconds in single trials), and the map follows about half a minute
  later. A pick is still made at once. A turn costs two calls instead of one.
- `Lab.turn` is the round with her last words. Windows that only know `reply` show the whole turn, since it ends with
  what she wants to know.
- The first check, on two of the four problems ([proving](../features/proving.md)): facts told 19 of 22 (7 before, the
  chat 17), nothing left over, the expert's points ahead of the chat. But 116 minutes against 94, papers more than five
  times as long, and no reader would rather have the lab's. One page at the end, fewer drafts, an answer that does not
  wait for its changes, and clashes that close when they are settled are missing. It ships when a walk with them wins.
- The second check, with all of that: level with the chat and no win. 93 minutes against 94, 18 facts told against 17, no
  line against another, a page of about 950 words. Of four readings none would rather have the page as it is now, two
  the chat's, two were ties. She names fewer things that are taken for granted (2 of 10, the chat 4 to 5).
- The third check, since each answer names one more thing all of it counts on: ahead or level in what is counted but for one
  fact told and two more minutes of waiting (assumptions 6 of 10, the chat 4 to 5). Of four readings none would rather have her page, two the chat's, two
  were ties. The change was made for these very two problems.
