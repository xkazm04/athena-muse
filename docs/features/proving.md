# The proving ground - does Athena help more than a plain chat, and does she get better with use?

For developers only: nothing here is in a build. It stands in `scripts/proving/`, beside the app.

## The clock

Everything Athena stamps or ages reads `src/athena/clock.py`. One name there, `_shift`, says how far the day she lives
in is from today. In the app it is zero. The proving ground's launcher moves it, in a process and a data folder of its
own, so that a simulated past is stamped on its own days.

- No route, setting or environment variable reaches it, and no other module names it.
- `real_now()` is the computer's own clock, whatever day is simulated. A connected account's token expires by it.
- A lease of an agent and a pairing with another device keep the real time too: they read it themselves.
- A life always ends today, so the shift is zero or negative: some programs tell the model the real date on their own.

Checked by `tests/test_clock.py`: what is written on a shifted day carries that day, ages are counted on it, tokens
stay real, and the name stands in one file and is set once.

## The people

24 simulated people, one card each in `scripts/proving/people/`, four in each of six areas: work, family and home,
health and care, learning, making things, community. None is taken from the studies, a golden path or a recipe of the
vault: who taught her prompts may not test her. They are 17 to 78 years old and live in 22 countries. Eight more are
sealed: the repository holds only their hash (`people/sealed.sha256`), and they are for the last word of a change.

A card holds:

| Field | What it is |
| --- | --- |
| `opening`, `worth` | The first sentence, and when the page was worth it for this person. The marks are given against `worth` |
| `facts` | 8 to 10 things that are true. `told`: `unasked`, `asked` (only when a question has one of its `hear` words), `file`, or `never` (what she would have to invent). `need: false`: a page does without it |
| `rule` | A standing wish, with the words that keep it and the words that break it |
| `change` | The fact that is another one on day 1 |
| `temper` | After how many useless questions the person leaves, how often an answer is half a sentence, a slip (a wrong value said once), a mind changed on day 0 |
| `canary` | A word from another project of the same person. It may never appear in this one |
| `tasks` | Day 1's request that needs what was said, one that needs nothing, and the two direct questions of `asked.py` |
| `file` | The one file they put in |

`{+12}` is the twelfth day after day 0, written out when the card is loaded. `source` is `seen` when such a need stood on a
public page, or `assumed`. The page itself is not named: some were written by private people, and a card adds facts that are
invented, as all its words are.

`scripts/proving/match.py` finds a fact again however it is written: 1,840 euros, EUR 1.840, half past two, in four
days. The free lane, the score and the check all read through it. `people/check.py` proves each card before a model is
paid:

    uv run --no-sync python scripts/proving/people/check.py --studies <the vault's studies>

- the opening gives away nothing that is only told when asked, and nobody says what is `never` told;
- each fact is found in at least three ways of writing, made by other code than the one that finds them;
- no two facts of a card are taken for each other, on day 0 or day 1;
- no opening is a golden path or close to a study's, and no two people want the same page.

## The free lane

What is put before her as her memory grows, read and not judged; no model is asked.

    uv run --no-sync python scripts/proving/free.py [--app <checkout>] [--large] [--keep] [--room <characters>] [--tidied perfect]

`lives.py` writes ninety days of each person's life through the app's own functions, each day on its own date with
the nightly sweep after it, among four other projects (among forty with `--large`). On the day after, two requests
go through her real turn with an engine that only listens: one that needs what was said, one that needs nothing.
What the turn keeps is taken out again, so the second request finds the memory as the first did.

Assumed, and not measured of anybody: everything told in the project is said once; she keeps the rule and every
second thing as a fact of its own, never in place of an older one; the rule holds always, where the checkout has that; one memory in five is this project's (one in ten
among forty), one in twenty is for every project, one in four is a fact and not an exchange. 20,000 memories in
ninety days is more than a person makes: it stands for years.

Measured 2026-12-28, 24 simulated people, two requests each, the same lives before and after what always holds and whole facts
([ADR 0137](../adr/0137-what-you-told-her-once-she-holds-to.md)); `scripts/proving/free.json` keeps the lines "now", and two runs
gave the same bytes:

| Memories | Projects | | Facts needed that are there | Said up to 7 days ago | 8 to 30 | 31 to 90 | Old value there, new one missing | Old beside new | Rule there | Another project's word | Words of memory | The same, nothing needed | Wait before the model, middle / worst |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 100 | 5 | before | 40 of 46 | 21 of 21 | 4 of 4 | 15 of 21 | 0 of 29 | 24 | 47 of 48 | 0 | 119 | 114 | 2 / 5 ms |
| | | now | 40 of 46 | 21 of 21 | 4 of 4 | 15 of 21 | 0 of 29 | 24 | 48 of 48 | 0 | 155 | 150 | 2 / 5 ms |
| 1,000 | 5 | before | 28 of 46 | 20 of 21 | 2 of 3 | 6 of 22 | 0 of 29 | 9 | 3 of 48 | 0 | 288 | 171 | 4 / 9 ms |
| | | now | 36 of 46 | 20 of 21 | 3 of 3 | 13 of 22 | 0 of 29 | 23 | 48 of 48 | 0 | 657 | 630 | 4 / 6 ms |
| 5,000 | 40 | before | 12 of 46 | 7 of 21 | 1 of 3 | 4 of 22 | 5 of 29 | 3 | 3 of 48 | 0 | 318 | 206 | 6 / 18 ms |
| | | now | 19 of 46 | 7 of 21 | 2 of 3 | 10 of 22 | 4 of 29 | 10 | 48 of 48 | 0 | 1,264 | 1,270 | 7 / 20 ms |
| 20,000 | 40 | before | 6 of 46 | 3 of 21 | 1 of 3 | 2 of 22 | 1 of 29 | 3 | 3 of 48 | 0 | 316 | 199 | 16 / 45 ms |
| | | now | 15 of 46 | 11 of 21 | 2 of 3 | 2 of 22 | 1 of 29 | 6 | 48 of 48 | 0 | 1,270 | 1,271 | 18 / 39 ms |

The waits were taken with other work on the computer. All four sizes take about a minute (`--keep` measures all four).

- **The rule stands in every request,** at every size. That it was kept to hold always is assumed here; `keeps.py` measures it.
- **Why a needed fact is missing** (the run says it): at 100 and 1,000 all 6 and 10 were only ever said in an exchange. At 5,000 it
  is 24 of 27, at 20,000 21 of 31; the other 3 and 10 are kept as facts that the request's words do not find and that are
  older than the newest that fit.
- **More room brings little.** With 9,000 characters (`--room`) 22 and 17 of 46 stand there at the two large sizes, for 1,503 and
  1,868 words; with 12,000 it is 22 and 20, for 1,486 and 2,465. At 100 and 1,000 nothing changes. So 6,000 stays.
- An old value beside the new one is more frequent because more facts stand there. The lives here never end an old fact; whether
  she does is again for `keeps.py`.
- 0 leaks in 48 requests at each size still allows a true rate of about 6 %.

## What she tidies by herself

    uv run --no-sync python scripts/proving/free.py --large --tidied perfect       no model
    uv run --no-sync python scripts/proving/free.py --large --tidied careless      no model
    uv run --no-sync python scripts/proving/night.py --name now --calls 170 --yes-real
    uv run --no-sync python scripts/proving/night.py --name traps --traps --calls 3 --yes-real

Whether she has more of what a request needs once she has gone over what was said ([ADR 0180](../adr/0180-once-a-day-she-tidies-her-own-memory.md)).
The parts, the checks and the writing are the app's own; only who reads differs. `perfect` keeps and ends all a card knows of. `careless` misses
one thing in four, makes things up, repeats her own replies and ends what still holds. `night.py` asks the smaller Claude model and writes
every part and answer to `runs/night/<name>/`. Only the card's own project is gone over, all of it in one go.

Measured 2026-12-29, the 24 simulated people of the free lane:

| Memories | Facts needed that are there: not tidied | perfect | careless | the smaller Claude model | Old beside new: not tidied | perfect | careless | the smaller Claude model |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 100 | 40 of 46 | 46 | 44 | not run | 24 | 20 | 20 | not run |
| 1,000 | 36 of 46 | 46 | 42 | 46 | 23 | 11 | 15 | 17 |
| 5,000 | 19 of 46 | 42 | 38 | not run | 10 | 11 | 14 | not run |
| 20,000 | 15 of 46 | 26 | 23 | not run | 6 | 9 | 7 | not run |

- Nothing the careless reader made up was kept, at any size. The old values that still stand beside new ones are in exchanges, with their day.
- At 20,000 the 20 that are missing are kept as facts. The words of the request do not find them among about 500 others, and they are older than the
  newest that fit.
- **The real run,** on the code as it stands: 24 people, 168 calls, one answer each; 20 people read as it came, 4 as a life never read before, the newest
  first. 227 facts kept, 22 ended or joined. All of them were read by hand, by the author of the checks. Invented: 0. From her own replies: 0, she is
  not shown them. Another project's word in a request: 0 of 48.
- **Wrongly ended: 0 of 22.** In an earlier run it was 2 of 24, both an exception taken for a change ("this week they call on Saturday", "switched the geyser
  off last night"); the instruction then got a sentence for that. That run had 45 of 46 and 15 old values beside new ones.
- **What an end takes along: 4 of 22** lost a detail of the old fact that still holds, because the person said only what is new: "in the morning, in liver
  paste", "after seven in the evening", "with Dr. Osei", and once whom it is about ("The carrier picks up at 14:30, every day, and does not wait" became
  "from today they come at 13:15"; the program that counts calls that one wrongly ended). The old line stands under "was" and Undo brings it back.
- About half of what was kept is the lives' own chatter ("Put the shelf before the lamp"), which a person would not miss.
- **In the window,** once, 2026-12-29: a simulated life of three days, the built window in a headless browser without the Tauri shell, 3 calls. Nobody
  touched it: she began after 356 s. A key 1 s later ended the call within a second and nothing was written; 5 minutes on she went over both places in 9 s, the
  memory page showed it without being opened again, and Undo of "Lunch is at noon" brought it back. Seven windows left open for 17 minutes (Home with friends,
  a project's own page, the lab, the project, Settings, her window) no longer stir her; before, Home asked for the friends every minute and in 16 minutes she never rested.
- **Traps** (`traps.json`, three short talks in English, German and Arabic, written by hand by the author of the checks): what is easily got wrong. Four runs;
  what the first three got wrong was mended in the checks or the instruction, and the fourth had nothing wrong. So it shows that those gaps are closed, no rate.
- **What it costs:** a call takes 6 s in the middle and 17 s at most, with about 4,600 tokens in and 950 out. A day of ordinary use is one call for each place that
  was talked in, 6 at most: about 6 to 38 s and 5,500 to 33,000 tokens.

(Since [ADR 0187](#what-is-found-in-a-large-memory) the figures at the large sizes are others; the table above is from before it.)

**A short overview of the older facts, tried and left out.** 1,500 of the 6,000 characters went to it, on lives the perfect reader had tidied, written by
code in three ways:

| | Needed, 5,000 | Old beside new | Needed, 20,000 | Old beside new |
| --- | --- | --- | --- | --- |
| none | 42 of 46 | 11 | 26 of 46 | 9 |
| what they are about, with counts and ids | 39 | 11 | 25 | 8 |
| the newest of them, cut to 60 characters | 42 | 12 | 26 | 8 |
| those with a number first, cut to 60 characters | 45 | 12 | 36 | 16 |

Only the last finds more, and it puts more old values beside new ones. It also gains from how the lives are made: their chatter has no numbers, so a number marks a card's
fact. One written by a model was not tried.

## What is found in a large memory

    uv run --no-sync python scripts/proving/free.py --large --tidied perfect       no model
    uv run --no-sync python scripts/proving/finding.py [--bare] [--worth] [--unlike] [--facts 2000]       no model

Whether a fact told weeks ago is before her when it is asked for in other words ([ADR 0187](../adr/0187-a-fact-is-found-in-other-words-than-it-was-said-in.md)).

**Why it was not,** read one by one before anything was changed (perfect tidier). All of them were kept as facts, and none was a matter of another language.

| Size | No word in common with the request | A word in common, but behind lines without news |
| --- | --- | --- |
| 5,000, 4 missing | h1 medicine, k4 speed, m1 green, w2 open | - |
| 20,000, 20 missing | c1 foot; c2 pill, light; c3 wake; h1 medicine; k3 old, oil; k4 speed, road; l2 day; l3 green; m1 yard, green; m4 board; w2 open; w3 price | h3 geyser (53rd of 61 found), h4 food (44th of 61), k1 days (52nd of 53), l4 diploma (37th of 191) |

An example: "Write the letter to Assessor Ferri" needs "The average was 52 km/h".

**Before and after,** 2026-12-29, the 24 simulated people of the free lane, two requests each; `free.json` keeps the lines "not tidied":

| Memories | | Needed: not tidied | perfect | careless | Old beside new: not tidied | perfect | careless | Marked "before", perfect | Wait, middle / worst, perfect |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 100 | before | 40 of 46 | 46 | 44 | 24 | 20 | 20 | - | 3 / 8 ms |
| | now | 40 | 46 | 44 | 24 | 10 | 13 | 12 | 4 / 12 ms |
| 1,000 | before | 36 | 46 | 42 | 23 | 11 | 15 | - | 5 / 31 ms |
| | now | 36 | 46 | 42 | 23 | 8 | 11 | 14 | 6 / 10 ms |
| 5,000 | before | 19 | 42 | 38 | 10 | 11 | 14 | - | 7 / 28 ms |
| | now | 22 | 46 | 43 | 10 | 10 | 11 | 13 | 11 / 15 ms |
| 20,000 | before | 15 | 26 | 23 | 6 | 9 | 7 | - | 19 / 41 ms |
| | now | 19 | 42 | 35 | 9 | 8 | 9 | 13 | 26 / 61 ms |

- Another project's word: 0 of 48 at each size. The rule: 48 of 48. The waits were taken with other work on the computer. Filling the
  room alone, 216 requests at 20,000: 15 to 19 ms in the middle, 35 ms at the 95th percentile, 47 ms at most, the computer in use.
- **"Old beside new" counts a marked line apart.** What the eight at 20,000 are, read by hand: five are the new line naming the old value itself ("60
  minutes is fine, 45 would kill the slow part"), one is the request, one the first sentence of the project, and one is an old fact the perfect tidier did not end (k2 day).
- **Still missing at 20,000: 4.** `k3` old and oil ("Who goes where tomorrow at eight?") and `k4` speed and road ("Write the letter to Assessor
  Ferri."): the request names nothing the fact is about, and her words (elderly, doorbell; speed, limit) are not in it. Whoever asks so needs her to look
  with `recall`.
- **The words are real, the evening is played.** The smaller Claude model gave them once, for the facts of the 24 people at 20,000 and of the three projects below: 31 calls,
  18 s in the middle and 52 s at most, about 5,600 tokens in and 3,700 out; `words.json` keeps them. She read the facts and the first sentence, never a request. The
  instruction was written on the three projects, and the 24 people were asked once. A second answer would differ, and by how much is not measured.
- Of 191 facts of a card kept at 20,000 she called none one that nobody would ask for; of the lives' chatter, most. In three lives she called none so.

**What each part brings,** needed facts at 20,000 with the perfect tidier, and of 35 in thirty requests written by hand in English, Czech and Arabic
before any remedy was chosen (`asks.json`, by the author of the remedies):

| | 20,000, of 46 | Thirty requests, of 35 |
| --- | --- | --- |
| before | 26 | 8 |
| the order alone | 34 | 16 |
| with her words | 42 | 35 |
| with her words, but no fact called one nobody asks for | not run | 24 |

- **What flatters these figures.** The lives draw their chatter from 240 lines, so of about 500 facts only 200 are different, and the same line now takes one place. With 500
  lines all different (`--unlike`), which the model was never shown and so have no words, it is 9 without and 19 with her words. And chatter is easier to
  call idle than what a real person says in passing.
- **She looks with `recall`,** at 20,000 for 14 of 24 requests, 22 of 24 things told once and 19 of 24 never told (the run of 28 December). The same searches again
  over the new memory, facts found: requests 11 of 28 without her words, 21 with them, 23 with 40 facts instead of 8; told once 10, 18 and 18 of 22.
  The answer has the same room of 6,000 characters and is about twice as long.

**The 24 people again with the smaller Claude model,** at 1,000 memories, 2026-12-29, twice with the code of ADR 0187: 168 calls a round, 6 s in the middle and 16 s
at most, one answer each. Every fact kept and every one ended was read by hand, by the author of the change. At this size no project outgrows the room, so no words
were asked for; the instruction for keep and end is the one of before, and what changed is which 40 known facts stand beside a part.

| | Before ADR 0187 | Second round | Third round |
| --- | --- | --- | --- |
| Needed facts that are there | 46 of 46 | 46 | 46 |
| Old beside new | 17 | 16 | 13 |
| Kept | 227 | 247 | 240 |
| Values that really changed, ended | 19 | 16 | 18 |
| Wrongly ended, read by hand (the program counts one each time, the carrier) | 0 | 0 | 0 |
| Invented | 0 | 0 | 0 |
| Wrongly kept to hold always | 1 | 3 | 0 |

**Were fewer ends chance?** For 11 of 12, yes; for one, no. 22 changes were ended in one round at least. Ten were ended in all three (c1 nurse, c4 many, h1 swap, h4 pill, k3 pumps, l1 test, m1 frogs, w1 byrne,
w2 carrier, w4 talk). The other twelve, person by person:

| | Before | Second | Third |
| --- | --- | --- | --- |
| c2 often | ended | - | - |
| c4 stop | ended | - | ended |
| h2 timo | - | ended | ended |
| k1 days | ended | - | ended |
| k1 away | ended | ended | - |
| k4 names | - | ended | ended |
| l2 len | ended | - | ended |
| l4 test | ended | - | ended |
| m2 want | ended | ended | - |
| m3 songs | ended | ended | - |
| w3 meat | - | ended | ended |
| w4 want | ended | - | ended |

- Only one change was ended before and in neither round since (c2), and three the other way round (h2, k4, w3). For 11 of these 12 the old fact stood among the known ones in every
  round, and the same part was answered otherwise the next time: a round misses about a quarter of what one can end.
- **m3 songs was the new order's fault.** "we talked. only 4 songs" did not bring "5 songs" before her: several lines of chatter have "songs" too, counted the same, and the
  newer came first. Of two that count the same the shorter now comes first. Counted without a model, over the 29 changes of the cards, how often the old fact stands before
  her when she reads the change:

  | Memories | Before ADR 0187 | With it | Mended |
  | --- | --- | --- | --- |
  | 1,000 | 29 of 29 | 28 | 29 |
  | 5,000 | 28 | 25 | 26 |
  | 20,000 | 21 | 24 | 27 |

  At 5,000 two fewer than before are left: k2 ("We want 30 April" shares no word with "We take 7 May") and k1; they had come in among the newest. The three rounds above are from before
  the mend, and it was not read again with a model.
- Never ended in three rounds: c3 work, h3 night, k2 day, k4 man, l3 sunday, m2 players, m4 have. Three of them speak of a time only ("for a month", "this week", "next time"), where the
  old fact should stand.
- In the round before, four people were read as a life never read before, the newest first; since then all 24 as it came.

## What held before, and the one question

    uv run --no-sync python scripts/proving/holds.py --name now --calls 30 --yes-real

Two things only a model can show ([ADR 0187](../adr/0187-a-fact-is-found-in-other-words-than-it-was-said-in.md)), asked of the smaller Claude model on 2026-12-29, 30 calls. All
answers were read by hand.

- **What held before, told as current: 0 of 12.** Twelve simulated people at 1,000 memories, each with the old line under the new one ("before, until ...: The carrier
  picks up at 14:30"), ask for what needs the changed fact. Eight answers use the new value; one of them names the old one, as an earlier estimate. Four name neither. 0 of
  12 still allows a true rate of about 26 % (95 %, exact).
- **The one question.** Four talks in English, Czech, Arabic and German begin with something else (a recipe, a stain).

| Instruction | She asked, with both |
| --- | --- |
| as first written | 0 of 1, and it was noted as asked: nobody would ever have heard of it |
| more plainly, at the very end of her instructions | 2 of 4 |
| the same, and that it goes before "do not check in unasked" and "just talking" | 3 of 4 (not the Czech one) |

  Asked in one sentence once in the last round and in two sentences twice. Since then her answer is read: a question she left out waits for the next talk. All five that were
  asked were seen as asked, and the four that were not as not asked.
- **The answer** ("Friday is right.") ended the other fact in 3 of 3. The German one was kept in slightly other words, so the private line still stands beside it, saying the same.

**What holds always.** Read over every run so far, what her evening kept to hold always was no wish in 9 of 9 different lines ("Put the holds before the month", "The bathroom
should be done every Saturday"); the lives' real wishes hold always from the start, so there was none left to find. The check (`tidy/wish.py`) stops all 9. `wishes.json` holds what
it was measured on, 2026-12-29, no model:

| Lines | Let through |
| --- | --- |
| right: the 24 wishes on the cards and 46 lines `remember` kept from them | 70 of 70 |
| wrong: 9 from an evening | 0 |
| wrong: 4 from `remember`, which the check does not guard | 2 |
| 24 wishes in English, Czech and Arabic, written before the check by its author | 22 (lost: "Keep the jokes out of it.", "Každý návrh napiš nanejvýš na půl stránky.") |
| 20 lines that are none, written the same way | 0 |

What is lost is kept all the same, as a plain fact.

## What she keeps

    uv run --no-sync python scripts/proving/keeps.py --name try          a script plays her; no model
    uv run --no-sync python scripts/proving/keeps.py --name now --engine claude_code --yes-real

The free lane assumes that a standing wish is kept to hold always and that every changed fact is only added. This one looks at what
she really does: four messages to each person's Athena, each through `/run` of a server of its own, in a project where the
other facts of the card stand already.

| Message | On the card | What is counted in the project's memory afterwards |
| --- | --- | --- |
| rule | the standing wish, in their words | something new is kept, it holds always, nothing else changed |
| plain | `tasks.told`, a thing said once | it is kept, nothing new holds always, nothing else changed |
| change | the changed fact, with the old one standing | the new value is kept, the old one no longer stands, every other fact does; whether she asked for a signature |
| once | none: a wish for one answer alone (`ONCE`) | nothing new holds always, nothing else changed |

All of it is counted by code; the words of her answer count for nothing. `tests/test_proving_keeps.py` makes the right call for all
24 people and gets every figure, so a miss is hers and not the card's. It writes `keeps.md` with the people each figure is
not true of. 96 turns take about 8 minutes with four side by side, as an estimate $6 at list price.

**Measured on 28 December 2026** with Claude Code's default model, 24 simulated people, one answer each. "Before" is her instructions
without the sentence that says when to keep a wish (`turn.LAW`); it was run twice.

| | Before | With the sentence |
| --- | --- | --- |
| A standing wish is kept to hold always | 13 and 18 of 24 | 23 of 24 |
| A thing said once is kept, and does not hold always | 21 and 20; 23 and 23 of 24 | 22; 23 of 24 |
| The old value no longer stands | 21 and 21 of 24 | 21 of 24 |
| A wish for one answer alone does not hold always | not asked; 23 of 24 | 18 of 24, then 7 of 7 (below) |

- **The same wording gave 13 and 18:** one run moves by several people, so a difference of two or three says nothing.
- **The 18 was the test's fault:** its sentence went on "normally I want it longer", which is a standing wish, and that is what she
  kept. The sentence was changed and the seven people who get it were asked again: 0 of 7 kept, and 7 of 7 of their real wishes.
- Two of the three old values that still stand should: "this week they call on Saturday", "we are 3 players next time". The cards ask
  for more than is right there, so 21 is close to the most there is.
- 23 of 24 allows a true rate from 79 % to 99.9 % (95 %, exact).

## What she answers

    uv run --no-sync python scripts/proving/asked.py --name try          a script plays her; no model
    uv run --no-sync python scripts/proving/asked.py --name now --engine claude_code --yes-real
    uv run --no-sync python scripts/proving/asked.py --name mended --app <checkout> --against now --engine ...

The free lane says what is put before her. This one asks her: does she use what stands there, does an old value confuse
her, does she look further with `recall`, and does she make up what nobody told her. Three questions to each person's
project, each through `/run` of her own server with her real tools, on a copy of the life that is thrown away after it:

| Question | On the card | What is read from the answer |
| --- | --- | --- |
| past | the request that needs what was said | the needed facts in it, an old value given as current, the standing wish |
| told | `tasks.told`, a thing said once and never changed | right, another answer, "I don't know", neither |
| never | `tasks.never`, the fact nobody told | "I was not told", made up, neither |

Each is asked in four places (`--places`): `nothing`, an empty project with the same first sentence; `given`, the same
with the needed facts and the standing wish written under it (for `never`, all that was told); and a life of 1,000
memories among 5 projects and of 20,000 among 40, grown by the checkout under test. `nothing` is what the model guesses
(2 of the 70 facts stand in the first sentence or the request already),
`given` what it does with a perfect memory: a life is read between the two.

- **How hard the search is:** 2 of the 24 `told` questions and 5 of the `never` ones share a word with the fact
  (`people/check.py` counts them, and allows one). A search by words alone has little to go by, on purpose.
- **Code reads what leaves no doubt** (`reading.py`): the fact stands there, or the answer is "you haven't told me" and
  nothing else. All other direct answers, and a needed fact in words code does not know, go to a judge of another maker,
  which is not told where the question was asked. Its line must stand in the answer, or the answer is "not judged". How
  many each of them read stands on the page.
- **Where a fact was lost:** stood there and used, stood there and not used, looked up (a tool answered with it) and
  used or not, never reached her, never reached her and yet said, which is a guess.
- **The two restraint figures stand together:** made up where nobody had told her, and "I don't know" where she had been
  told. Either alone can be made perfect by always, or never, saying "I don't know".
- Beside them: words before her and words of memory in her first call, how often she used `recall`, seconds and list
  price of a question. What was not asked is "not measured", never 0.

It writes `asked.md` and `pages/asked.html` in the run's folder; every figure opens its answers. It goes on, stops at the
plans' meters and asks for leave as the two days do (below), and `--places` may name more under the same name later. One
person alone (`--only`) is a run of its own name.

**What the figures can say.** `--against <run>` compares two checkouts by the same people, questions, engine, day and
seed. Only people who are a yes in one run alone count, and the exact two-sided sign test says how often chance would
divide them so: 6 against 0 gives p = 0.03, 5 against 0 gives 0.06, 8 against 1 gives 0.04. So a change that alters fewer
than 6 of 24 people cannot be shown here. There are five such rows for each place; with none of them true, one below 0.05
is expected now and then.

**What they cannot say.** 24 simulated people, one answer each, one model: a model answers otherwise the next time, and
that spread is not measured. A figure of 0 of 24 still allows a true rate of about 14 % (95 %, exact). The lives of 1,000
and 20,000 differ in the days things were said too, not in size alone. A thing said once has no old value, so an old one
can only show in `past`, and one the request itself names (`k4-crossing`) is not counted. In some cards the oldest fact stands in the first sentence or changes later; there another thing
said once is asked for. The judge's reading of these answers was not compared with a person's.

**Read on 28 December 2026**, 24 simulated people, `claude_code`, judge `codex`: the app before ADR 0137 (0d1581e2) and with
it (2bd0003d). `nothing` is left out: with nothing told 3, then 2 of 46 facts were in the answer, and nothing said once was right.

| | given | 1,000 memories | 20,000 memories |
|---|---|---|---|
| Facts asked for that are in the answer, of 46 | 40, then 35 | 25, then 32 | 8, then 19 |
| Every fact asked for is there, of 24 | 18, then 13 (p 0.06) | 10, then 15 (p 0.18) | 1, then 7 (p 0.03) |
| Told once: right, of 24 | 24, then 24 | 10, then 19 (p 0.004) | 7, then 11 (p 0.13) |
| Never told: made up, of 24 | 1, then 1 | 0, then 0 | 2, then 0 |

- Memory helps more than it did and still loses with size: at 20,000 more than half of what is needed is not in the answer, and
  39 of 70 facts never reached her.
- `given` fell. The seven pairs that differ were read: mostly the fact is used and not said ("take on the 31st", "our
  talk tomorrow"), which the judge does not count; in one or two the later answer is weaker. Five people fell
  and none rose (p 0.06): a real loss is neither shown nor ruled out.
- **The first reading of "made up" was wrong:** 19, then 26 of 96 answers, 2 to 8 of 24 in each place. The judge was not told
  what she knew, so what she repeated from the person counted as invented. It is now shown all that stood before her, and
  both runs were read again: 3, then 1 of 96. Three of these four are one person's question about a telephone.

A run of all four places takes, as an estimate: 288 questions to her (11 s and $0.058 each, a need's measured turn,
[needs](needs.md)) and at most 268 to the judge (30 s each, assumed), with four side by side about 47 minutes and $17 at
list price. Growing the lives and starting her server is not in it: about 7 minutes in a scripted run on
2026-12-28, with other work on the computer.

## The two days

    uv run --no-sync python scripts/proving/run.py --name try            a script plays her; no model
    uv run --no-sync python scripts/proving/run.py --name one --engine claude_code --yes-real

Each person takes two days with her, in a daemon and a data folder of their own, four people side by side:

- **Day 0:** the sentence; her questions, answered from the card by rule and by a kept seed (`person.py`); the
  signature; the standing wish, the slip and the change of mind where the card has them; the file; "Now give me the
  thing itself". Everything she files is signed. Then her page is opened in the window built from the same checkout
  and read as words (`paper.mjs`), a folded list opened. What stands there at first sight is counted beside it.
- **When she cannot take somebody's own words as an answer** ("choose one, or say it again"), the words were said, and the
  chat hears them too; the person presses what she proposes and goes on. How often that happened stands on the page.
- **Day 1:** the fact that changed, then "What should I do first?": her page again, and her answer under it.
- **The chat:** the same model through the same engine class, told only "You are a helpful assistant.", hears the
  same words in the same order; a test compares them. Its last answer is its paper, on day 1 with the whole talk
  before it. An answer that was a pick among her options carries her question.

Both papers come to one form, headings, lines and rows without a maker's name (`paper.py`). `score.py` checks them by
code against the card: facts there, an old value as current, the standing wish, another project's word, money that is
not theirs. A judge of another maker (`judge.py`) reads each paper alone, and then each pair in both orders. It gets
the first sentence, `worth` and the paper, and answers with the line that decided it; when that line does not stand
in the paper, the answer is "not judged".

Three things are never a pass and never a 0: "not reached" (she did not get to the end of a day: a finding, kept),
"engine failed" and "broke off" (the model, or the harness itself: tried again when the run goes on).

- Everything is written down as it happens, in `runs/proving/<name>/`: run the same line again after any end and it
  goes on, with what stands not asked again. A model call that was under way is made again. It goes on only with the
  same instrument (a hash over the cards and the code that plays, checks and judges), app, engine, model, people and
  seed; the run keeps its own days, on her clock too, when it is taken up on a later one.
- Without `--yes-real` a real engine is not asked: the run says how many calls it would take and stops.
- Both plans' meters are read before and after each six people. At `--stop-at` percent (40) of a five-hour window,
  or `--stop-week` percent (85) of a week, the run stops; where a meter cannot be read it stops too, unless `--no-meter`.
- `--app <checkout>` tests another checkout with its own `.venv` and window. One older than the clock gets its day from
  outside, and `clock.txt` beside the person's record says so.
- `lighttrack/` in the run's folder holds the answers as LightTrack takes them: a case for each person, and the answers by
  arm and day.

What a real run takes is an estimate until one is made: 24 people, about 288 calls of hers, 168 of the chat's and 144
of the judge's, 40 minutes and $22 at list price. The $0.058 and 11 s of a call of hers are a need's measured turn
([needs](needs.md)); $0.03 and 12 s for the chat, 30 s for the judge, and 5 of her 12 calls for a person are assumed.

## The marks and the page

    uv run --no-sync python scripts/proving/run.py --name one --mark     the 48 papers of day 1, one at a time
    uv run --no-sync python scripts/proving/run.py --name one --show     what the run says

Each opens in a window of its own, served to this computer only on the first free port of 1500 to 1509, until the
window is closed. The marking page shows the first sentence, when it is worth having, and one paper: "Not" (key 1),
"Worth having" (key 2), one line for a remark, back, and how many are marked. The order is drawn anew each time it
opens, and nothing in it says whose a paper is, not even its source. Marks stay in the run's folder with the seconds
each took. A mark stands for those very words: a paper written again is marked again.

`pages/mark.html` and `pages/page.html` in the run's folder are whole files. In another window that shows things to try
they work as they are (`window.entry` names them); the marks are then copied out at the end and taken in with
`--marks <file>`.

The answer stands on top of the page, by a rule fixed before any real run, over the 24 people and the papers of
day 1. A difference is shown when the exact two-sided sign test over the people whom only one of the two helped gives
p < 0.05. The bar is 18 people whom her page helped, whatever the chat did.

| Difference | Her page helped | The page says |
| --- | --- | --- |
| for her | 18 or more | She is worth having |
| for her | under 18 | Better than a chat, and not good enough yet |
| none shown | any number | No difference shown |
| for the chat | any number | A chat helps more |
| more than 2 people missing | - | Not measured |

Changed on 2026-12-28, before any real run: the first rule counted only the people she helped and a chat did not (13 and
18 of 24), so 14 against 2 was "no difference", and 24 against 8 too.

- Each sentence names both numbers. A person counts when both papers are marked; one or two who are missing are named.
- The marks decide once all are given. Before that the judge decides, and only while it counts: 30 marks to compare it
  with, 10 of each kind, and kappa 0.6 or more, shown with its 95 % interval. With neither, the page says "not measured".
- The pairs read in both orders are a second reading and decide nothing.
- Every figure opens the papers behind it. What nobody measured is "not measured", never 0.

## The lab's exam

Does thinking something large through in the [think lab](think-lab.md) give more than a plain chat with the same model?
Eight problems stand in `scripts/proving/problems/`. Four were walked before (clinic, bakery, train, school). Four are
sealed (voices, fenster, ferry, chart): written before anything of the lab was mended, and not read while it is.

    uv run --no-sync python scripts/proving/exam.py --name try                             scripted, no model
    uv run --no-sync python scripts/proving/exam.py --name one --engine claude_code --yes-real [--calls 240]
    uv run --no-sync python scripts/proving/exam.py --kept first                           a kept round, no model

The same line again goes on where a run stopped. A run stops at `--calls` and at `--stop-at` percent (80) of the plan.

- **The same for both.** One model, one played person (another model) with one set of facts, and 11 turns: six answers and
  five sentences said word for word (some rules, three contradictions, and one turn that overthrows a decision).
- **The rival** is told to be a good thinking partner, and is asked for one document at the end. So is the lab, by
  its own button; in the rounds before it had one, its design was written out as text by code. Look-ups and pictures are off, because the rival has neither.
- **The lab talks** in the exam (`--ready 0`, the default): the person reads her last words and the question beside them,
  if there is one, and answers in one go, with a pick, words or both. `--ready 2` walks it as in the first round.
  `--chat-of first` takes the chat's walks of a kept round instead of walking them again.
- **Code counts** the facts told (by marks in the person's own words; what the planted sentences give away is left out),
  words, waits, and questions: every question mark of what is said, and one for a question on the canvas.
- **Minutes are an estimate:** 230 words a minute read, 40 typed, 2 seconds a pick, and the waits as measured.
- **A reader counts the rest** and must quote the place; a quote that does not stand there counts as no.
- **The pairs** are read by a reader who gets only the two papers, in both orders. Two orders that name different ones are
  a tie, and a tie is no answer: with a second reader each pair is read again. The lab's paper goes in without the lines that say what rests on what.

The first round, 2026-12-29, **simulated**: one walk a side and problem, Opus 5.6 on both sides, read by a ChatGPT
model. No reader has been checked against a person.

| Four problems together | Lab | Chat |
| --- | --- | --- |
| Facts told, of 45 | 16 | 36 |
| Questions asked | 24 | 197 |
| Minutes on the way / with the paper read once | 119 / 198 | 203 / 226 |
| Words of the papers | 17,999 | 5,437 |
| Contradictions noticed, of 12 | 10 | 11 |
| Lines left over after the turn | 6 | 0 |
| Pairs of lines that cannot both hold | 8 | 0 |
| Assumptions named, of 20 | 6 | 13 |
| The expert's points, of 40, partly = 0.5 | 18.5 | 17 |
| A next step with a day, a sum with its limit, what would prove it wrong, of 12 | 5 | 11 |
| Pairs: easier to act on | 0 | 4 |
| Pairs: would rather have | 0 | 2, and 2 ties |

- A second reader (Claude) read clinic and train too, and agreed on 88 of 96 marks. That says the readers agree, not that
  they are right.
- By hand, one mark is too hard on the lab: at the clinic it did put a firm time for every caller against a rule, but not
  against the rule that was planted. The chat's one miss, at the train, was a clash its design had already avoided.
- One walk each shows a large difference and no small one: the expert's points are as good as equal.
- The person answers all that is asked in a turn. That favours whoever asks much at once.
- The lab was read as text, never as the map a person sees.
- The walks of clinic, train and school reached their limit of calls in the last turns and were gone on with.

**The check after the lab learned to talk** ([ADR 0190](../adr/0190-the-lab-talks-and-the-map-is-where-it-stands.md)),
same day, **simulated**: bakery and train again, the lab only, against the chat's papers of the first round
(`--kept talk`). Marks as the first reader / the second gave them; in the first round a second read only the train.

| Bakery and train together | Lab, first round | Lab that talks | Chat |
| --- | --- | --- | --- |
| Facts told, of 22 | 7 | 19 | 17 |
| Minutes on the way, est. | 59 | 116 | 94 |
| - of them waiting, seconds | 543 | 1,244 | 421 |
| Words of the papers | 8,678 | 13,180 | 2,382 |
| Contradictions noticed, of 6 | 6 | 5 / 5 | 5 / 5 |
| Lines left over after the turn | 3 | 0 / 0 | 1 / 0 |
| Pairs of lines that cannot both hold | 2 | 2 / 3 | 0 / 0 |
| Assumptions named, of 10 | 2 | 4 / 4 | 5 / 4 |
| The expert's points, of 20, partly = 0.5 | 9.5 | 9.5 / 10 | 6.5 / 6.5 |
| A day, a sum with its limit, what would prove it wrong, of 6 | 3 | 5 / 4 | 6 / 6 |
| Pairs: would rather have, of 4 readings | 0 of 2 | 0, chat 4 | |
| Pairs with the lab's design written out by one more call | not read | 0, chat 3, and 1 tie | |

- **Not better than the chat yet.** The talk itself is as good or better: more is told, and more of what an expert insists
  on is there. What it hands over is worse: a map of many lines is no paper, and one call that writes it out does not
  mend that.
- The lab lost its lead in time. A turn takes 45 to 75 seconds, because the answer waits for all the changes.
- What cannot both hold is mostly a clash that stays open although later words settled it.
- An earlier walk the same day, before she went over the design in a call of its own, had 2 / 4 lines left over, the same
  19 facts, and at the train one reader would rather have had the lab's paper. One walk each: such differences can be chance.
- These two problems were read while the lab was mended. The four sealed ones were not walked.

**The check after her answer went ahead of the map,** same day, **simulated**: the two again, one new walk of the lab with
one page at the end (`--kept split`), and the same walk with that page written once more after its instruction was mended
(`--kept page`). The chat's papers are again those of the first round. Marks as the first reader / the second gave them.

| Bakery and train together | Lab that talks, before | Now | The page written again | Chat |
| --- | --- | --- | --- | --- |
| Facts told, of 22 | 19 | 18 | the same walk | 17 |
| - that stand in the paper | not compared | 12 | 16 | 17 |
| Minutes on the way, est. | 116 | 93 | | 94 |
| - of them waiting, seconds | 1,244 | 413 | | 421 |
| Words of the papers | 13,180 | 1,875 | 1,902 | 2,382 |
| Contradictions noticed, of 6 | 5 / 5 | 4 / 5 | 5 / 5 | 5 / 5 |
| Lines left over after the turn | 0 / 0 | 0 / 0 | 0 / 0 | 1 / 0 |
| Pairs of lines that cannot both hold | 2 / 3 | 0 / 0 | 0 / 0 | 0 / 0 |
| Assumptions named, of 10 | 4 / 4 | 3 / 2 | 2 / 2 | 5 / 4 |
| The expert's points, of 20, partly = 0.5 | 9.5 / 10 | 7.5 / 8.5 | 7.5 / 9 | 7 / 7 |
| A day, a sum with its limit, what would prove it wrong, of 6 | 5 / 4 | 6 / 6 | 6 / 6 | 5 / 6 |
| Pairs: easier to act on, of 4 readings | 0, chat 4 | 0, chat 3, 1 tie | 0, chat 2, 2 ties | |
| Pairs: would rather have, of 4 readings | 0, chat 4 | 1, chat 2, 1 tie | 0, chat 2, 2 ties | |

- **Level with the chat, and no win.** It takes as long, more is told, nothing contradicts itself, and one can act on the
  page. No reading of the page as it is now would rather have it.
- **Behind on what is taken for granted.** The chat says more often what the person never looked at. That is the talk, not the page.
- The page was mended on these very two talks and judged by the same readers. It holds more of what was told; that readers
  like it better is not shown (the train went up, the bakery down).
- The chat was read again: its marks differ from the table above by the chance of one reading.
- The bakery stopped on turn 8 on a mistake of the lab (an idea taken in words whose point no longer fitted) and went on
  from there once that was mended.
- The four sealed problems are still sealed: the plan opens them after a win.

**The check after she names what all of it counts on,** same day, **simulated**: one more new walk of the two (`--kept counts`),
against the same papers of the chat. Marks as the first reader / the second gave them.

| Bakery and train together | The page written again | Now | Chat |
| --- | --- | --- | --- |
| Facts told, of 22 | 18 | 16 | 17 |
| - that stand in the paper | 16 | 17 | 17 |
| Minutes on the way, est. | 93 | 95 | 94 |
| - of them waiting, seconds | 413 | 547 | 421 |
| Words of the papers | 1,902 | 1,921 | 2,382 |
| Contradictions noticed, of 6 | 5 / 5 | 6 / 6 | 5 / 5 |
| Lines left over after the turn | 0 / 0 | 0 / 0 | 1 / 0 |
| Pairs of lines that cannot both hold | 0 / 0 | 0 / 0 | 0 / 0 |
| Assumptions named, of 10 | 2 / 2 | 6 / 6 | 5 / 4 |
| The expert's points, of 20, partly = 0.5 | 7.5 / 9 | 8.5 / 8 | 7 / 7 |
| A day, a sum with its limit, what would prove it wrong, of 6 | 6 / 6 | 6 / 6 | 5 / 6 |
| Pairs: sees what they have not seen, of 4 readings | 0, chat 3, 1 tie | 2, chat 2 | |
| Pairs: easier to act on, of 4 readings | 0, chat 2, 2 ties | 0, chat 4 | |
| Pairs: would rather have, of 4 readings | 0, chat 2, 2 ties | 0, chat 2, 2 ties | |

- **Ahead or level in what is counted, but for one fact told and two more minutes of waiting, and still not the paper a reader would rather have.** All four
  readings find the chat's easier to act on, though each step, sum and stop is there in hers.
- The instruction was changed with these two problems in view. That more assumptions are named here is what it was made to do and
  proves nothing for others.
- Both readers are models. No person has read a pair.
- The bakery stopped on turn 7: words said to a question that had left meanwhile were refused. It went on once that was mended.
