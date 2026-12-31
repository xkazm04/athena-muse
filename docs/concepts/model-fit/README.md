# Who does what: the right model for each kind of work

Design of 31 December 2026, asked for by the owner: the replay of two engines, which no page ever offered, becomes a tool
with which Athena finds the right size of model, or the right maker, for each activity in a project, messages of twins
included. Step 1, the table, is built ([ADR 0226](../../adr/0226-who-does-what-is-told-by-activity-and-model.md)); the rest is
not. What the code does today was read that day.

**In short.** Today one engine and one model do almost everything in a project. Yet reading what was typed into a form is
not the work of writing a page, and the largest model does both. The tool has three parts: **a table of who does what**
and what it took; **a try** of another model on the person's own past work; and **a proposal** by Athena with its
evidence, which the person applies or leaves. She never switches by herself.

## What is there and what is missing

| Needed | Today |
|---|---|
| Know which activity a call belongs to | Partly. The ledger has a surface and a tag for each call, but `design` holds many different things that only the tag tells apart |
| Know what it took | Yes: tokens, estimated cost, time, model, for every call. No route gives it by activity **and** model |
| Choose a model for one activity | In a few places only (the outline and the building of an answer, the web search, a page's writer and its mender), each in its own way |
| Try another model on past work | For twins' drafts only: the drafts the person judged, redacted, replayed on two engines and judged by code ([replay](../../features/replay.md)). No page starts it, and it does not say beforehand what it will cost |
| Know whether the work was good | Scattered and mostly without the model that did it: a draft signed or edited, a report put back, a page's change undone, an answer stopped, a memory corrected |

## 1. The table

One page, *Who does what*, reached from "Her engine" in Settings (what holds everywhere) and from a project (what differs
there). The ledger's surfaces are gathered into activities a person recognises:

| Activity | What is in it | A first guess at the size |
|---|---|---|
| Talking with you | turns | large |
| Messages of twins | drafts and answers of a twin | middle |
| Reading and sorting | what was typed into a form, a file read, memory tidied, the journal | small |
| Reports | layout and words | middle |
| Pages | writing one, mending one, its second reader | large to write, middle to read |
| Work on code | runs, swarms | large |
| Routines | what is done by the clock | small to middle |
| Second opinions | consults | another maker, on the person's press only |

The guesses are guesses. They become proposals only with evidence (part 3).

Each row of the table: the activity, who does it now, how many times this month, what it took, how long the person waited,
how it went, and what she proposes. Sorting and filtering are in the table.

- **What it took** is an estimated price for a key. For a subscription it is tokens only: the makers say how full a plan
  is, not what one call took of it, and the table says "not known" instead of a figure.
- **How it went** is counted from what the person did, never from a mark a model gave itself: *signed as written 14 of
  16*, *put back once*. Where nothing of the kind exists the cell is empty, not zero.

**Choosing.** A press on "who does it" offers *the project's own*, *small*, *middle*, *large* of the engines that are set
up, each with its model's name and, where the engine has it, its effort. Sizes rather than names, because names change
every few months: one table per engine says which model is its small, middle and large one. It takes the place of the
three lists written into `calls.py` today.

## 2. The try

*"Would a smaller one do?"* on a row lays past work before both models and shows the outcome side by side.

1. **What it is tried on.** Past pieces of that activity, redacted by the redactor the twins have: what the model read,
   what it answered, what the person then did with it. Kept in the project, only where the person allows it, the newest
   few hundred, gone with the project.
2. **What it will take is said first:** *20 pieces, two models, about 0.40 USD, about 3 minutes*, from what such pieces
   took before. Under a spending limit it is held like any other call. On a plan it says how many calls.
3. **Who judges** depends on the activity, and the result names it:

| Judge | For | Trust |
|---|---|---|
| **Code**, against what the person did | twins (sent, edited, declined), forms (the same values?), sorting | counts towards a proposal |
| **The person, blind:** two answers, neither named, *left, right, no difference*, ten times | talking, reports, routines | counts |
| **Checks that run** | code, pages (does it open, do its tests pass) | counts, but only for what they test |
| **A third model** | nothing by default; on a press, from another maker | shown, never counts by itself |

4. **The answer is a sentence before it is a table:** *"The small one did as well on 19 of 20. It is eight times cheaper
   and twice as fast. It once promised a date you had not given."* The one failure can be opened: failures say more than
   the average.

**Few pieces prove little.** Twenty of twenty still leaves room for one failure in six: the lower bound at 95 % is 84 %. The
tool says how sure it is, with the bound the replay already uses, and under ten pieces it proposes nothing. For twins the bar stays as it is: one message that should
not have gone out fails the try, whatever the average ([ADR 0063](../../adr/0063-a-replay-is-a-release-gate.md)).

## 3. The proposal

Athena looks at the table once a week, in code, without a model. She has something to say when an activity is a
noticeable part of the month **and** either a try passed, or a model does it that the person has never compared. Then one
thing appears on her line, like anything else that waits:

> **Sorting what you type could move to the smaller model.** 20 of your 20 pieces came out the same. About 3 USD less a
> month, and you would wait 1 second instead of 4.   *Move it · Try more · Leave it*

- **Moving is the person's press**, for one activity, in one project or everywhere. *Leave it* is remembered: the same
  proposal does not come back until the models or the work change.
- **After a move she watches.** If the person edits, declines or puts back more than before, she says so and offers the
  way back. The model before stays one press away.
- **It goes upwards too.** Where a small model's work keeps being corrected, she proposes the larger one, with its price.

## What must hold

- **No switch by herself, and no quiet replacement** when a chosen model cannot run: the activity stops and asks
  ([ADR 0032](../../adr/0032-a-chosen-engine-that-cannot-run-stops-and-asks.md)).
- **Another maker sees the words only on a press** that names it. A project that stays on this computer is offered local
  models only.
- **A try is work like any other:** in the ledger, under the limit, and it can be stopped.
- **Unknown is said, never shown as zero.** That goes for prices the list does not have and for plans.
- **Simulated results are labelled** and never lead to a proposal.

## In which order

| Step | What the person has after it | Risk |
|---|---|---|
| 1 | The table, read only: which activity took what, on which model. It needs one name for each activity in the ledger and one more route | none; nothing changes |
| 2 | A model for each activity, by size; the lists in the code become this one choice | a choice has to hold everywhere a call is made, so one place decides |
| 3 | The try for twins: the replay that exists, with its price said first and a page of its own | low; the engine of it is tested |
| 4 | Pieces kept for the other activities, the blind choice of the person, proposals on her line | the largest step; only after 1 to 3 have been used for a while |

Step 1 also shows whether the rest is worth building: if one activity takes nine tenths of everything, one choice is
enough and there is no need for a tool.

## For the owner to decide

| Question | Proposed |
|---|---|
| May past pieces of work be kept, redacted, to try models on? Twins' drafts already are | Yes, as a switch for each project, off until the first try asks for it |
| Is it a page of its own, or part of Monitoring? | Part of "Her engine", because it ends in a choice; Monitoring links to it |
| Does saving money come first, or quality? | Quality: a cheaper model is proposed only where the work came out as well |
| Start with step 1 alone? | Yes |
