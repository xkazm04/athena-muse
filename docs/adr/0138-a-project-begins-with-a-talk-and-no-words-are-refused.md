# 0138 - A project begins with a talk, and no words are refused in it

Status: accepted
Date: 2026-12-28

## Context

The build-up ([0091](0091-the-build-up-engine-asks-locks-and-prunes-by-rule.md)) asked questions with options and
drew a blueprint beside them. Measured on 2026-12-28 with the real model on 24 invented people (simulated), it did not hold
what people do: 22 of 36 answers in their own words were refused because they picked no option, two people never began because
the plan broke its schema twice, and 6 of 113 facts they told stood on their page on the first day.

## Decision

- **Words that pick nothing are an answer.** What they tell is kept as facts, each with the words it came from, wherever in
  the talk it belongs. She says what she took and goes on. Only an engine that fails is an error. A folder's onboarding is
  the exception: there a choice says what a program may do, and it is not guessed.
- **She asks for what only the person knows.** Questions of the kind `words` ask for days, amounts and names, at least two
  in a talk, never three in a row. At most two ask what a page hangs on and nobody thinks to say.
- **The form of a plan is put right by code before it is judged** (`buildup/mend.py`). A suggestion nobody may take gives way
  to the next one, a word on no list falls back to the plainest, a question that cannot be asked is left out. The repair
  round stays for what only she can write: a title, what the person gets, the questions for figures.
- **One thing at a time, and beside it only what changed.** The talk stands alone in the window. Beside the question stand the
  page's title and what the last answer changed there, large enough to read in passing; everything else is one press
  deeper, as a view of its own. How the room is laid out stands in one file (`lumen/interview/Room.tsx`).
- **The slow reading is done behind the talk.** One call reads it as somebody of the trade while the person answers, one
  writes down how the page counts once all is answered. If either fails, the paper goes without it and says nothing of it.
- **What is usual is never a fact.** It stands on the paper as usual in the trade, not as told; what nobody can know stands as
  not counted. Nothing is guessed about health, rights or a number in a law.
- **The project is there from the first sentence, and in no list.** `POST /buildups` makes its space; what leaves a need out
  leaves it out too, except the sweep, which never takes it. The one signature keeps it; giving the talk up erases it.

Rejected: matching words to the nearest option (it answers something the person did not say); a second repair round (a person
waits another half a minute for a comma); a drawing of the page beside each question (small copies nobody can read).

## Consequences

- **What it costs:** five to seven calls for a talk instead of one or two, and 110 to 150 seconds of her time in all. The
  first question came after 18 and 22 seconds in two talks by hand, and writing down how the page counts took 90
  seconds, for which the signature waits.
- **Known gaps:** questions with something to touch, and work in a folder, keep the older stage. What drawing a page may cost is
  not on the paper until something draws one.
