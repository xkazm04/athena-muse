# Exercises: how to handle swarms, with Poof as the subject

Planned 28 December 2026, after [the first measurement](README.md#a-real-swarm-against-one-agent). The owner gave up to
200 million tokens until 29 December, 19:00, and this computer for the night. Two things should come out of it: a
better Poof, and rules for swarms that are measured and not guessed.

A second night followed on 29 December (sections 6 to 8), under the same rules and until 30 December, 19:00.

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

## 1. Load: how much this computer carries

28 December 2026, 20 cores, 64 GB. Each "agent" here is only its checks, one after another without a pause: the type
check and a slice of Poof's tests. A real agent thinks most of the time, so this is the worst case. Each row ran 45
seconds; "a start" is how long a small program of the person's own takes to start and end, measured twice a second.

| Agents' checks at once | Guard | Processor | Checks ended | A start, middle | one in twenty over | slowest |
|---|---|---|---|---|---|---|
| 1 | none | 46 % | 15 | 34 ms | 61 ms | 78 ms |
| 3 | none | 87 % | 26 | 69 ms | 232 ms | 416 ms |
| 5 | none | 92 % | 27 | 116 ms | 367 ms | 698 ms |
| 8 | none | 90 % | 23 | 228 ms | 475 ms | 616 ms |
| 5 | **gives way** | 92 % | **28** | **47 ms** | **162 ms** | 656 ms |
| 3 | gives way, 8 cores each, 4 kept free | 64 % | 19 | 41 ms | 298 ms | 2,561 ms |
| 5 | gives way, 8 cores each, 4 kept free | 77 % | 21 | 46 ms | 481 ms | 3,076 ms |
| 8 | gives way, 8 cores each, 4 kept free | 71 % | 12 | 52 ms | 2,390 ms | 3,528 ms |
| 5 | gives way, 4 cores each, 4 kept free | 68 % | 21 | 41 ms | 442 ms | 1,876 ms |

The deciding rows were run again, 40 seconds each: gives way 26 ended and 46, 168, 533 ms; no guard 25 and 109, 314, 469 ms;
cores alone 20 and 48, 645, 1,814 ms; both 17 and 47, 763, 4,586 ms.

- **Giving way costs nothing and halves the wait.** Everything an agent starts now runs below the person's programs
  (`Program(background=True)`), inside the sandbox too.
- **Setting cores aside looked right and was wrong.** It left the processor idle, ended a quarter fewer checks, and
  now and then held one start for seconds. It was built, measured and taken out again.
- **More than three to five at once bring nothing here** while they all check: the work done no longer grows, and at eight
  it falls. Memory was never the limit: 31 GB stayed free.

## 2. Size of a piece: the same goal, one agent and swarms

Night to 29 December. The goal: a game's own design rules, checked over all its records (a pure checker, storage, routes, agent
tools, pages; about 1,500 lines in 25 files). 40 hidden tests; 6 probes written after reading the first result.

| Who | Time | Tokens | Hidden | Probes | Beside it |
|---|---|---|---|---|---|
| **One agent** | **41 min** | **11.4 M** | 40 of 40 | 5 of 6 | a check of circles that never ended |
| One agent, read by another, sent back once | + 30 min | + 9.5 M | 40 of 40 | **6 of 6** | the fault mended in a way of its own |
| Swarm, tests written by others | 182 min | 43.0 M | 40 of 40 | 5 of 6 | the same endless check; 534 files of Node's cache; one test of Poof's own red |
| Swarm, each part with its own tests | 130 min | 28.4 M | 40 of 40 | 6 of 6 | **no pages:** built once for 13.3 M, sent back when no try was left, and dropped |

- **The parts were a row.** Core, storage, routes, tools and pages each need the one before. The planner called them parts, and they
  were agents one after the other, each reading the project anew.
- **Tests by others cost more than the work.** 14 of the first 18 million tokens. Everything waits for them, and the reader sent each back.
- **A reader is worth its price; one round of it.** 56,000 tokens found the endless check in four of four readings, which 40 hidden tests
  had missed. Asked again it finds something again, rarer each time: it never says that it is done.
- **The swarm had the reader too, and kept the fault.** It said so on the card as an open objection.

What was built from it: the reader for ordinary runs ([ADR 0190](../../adr/0190-work-is-read-before-it-is-signed.md)); tests by who builds (`swarm_tests_apart`); work
goes in at once and is mended beside what follows, and is not lost with the last try; a program's cache is no part of any work. Who builds writes the tests is
the default now.

## 3. A goal too large for one

The game net: what a change affects, what may be out of date, what an agent needs to know for a task. 63 files, some 1,500 lines, 23 hidden tests.

| Who | Time | Tokens | Hidden | Beside it |
|---|---|---|---|---|
| **One agent** | **44 min** | 24.5 M | 23 of 23 | 13 remarks of a reader, most of them right |
| The same, read and sent back once | + 20 min | + 5.0 M | 23 of 23 | all of Poof's tests pass |
| Swarm, each part with its own tests | stopped after 32 min | 5.3 M | | one part of six was in, and a mend of it |

**It was not too large.** One agent held it. The swarm's plan was a row of five with two at its end, so it was stopped when it had shown
that. What it did show: a mend beside the next part works. The remarks were done while the second part was being built, and nothing waited.

**Two more plans were drawn for the largest goal there was** (*what carries over to part two*), and not run: six parts, five of them in a
row, both times. Layers of one feature are always a row. So Athena now says it from the plan's shape
(`plan.one_would_do`), before anybody signs.

**What follows for exercise 5.** The largest goal is work for one agent. What is left to try for a swarm is several goals that do not
touch: four pages, each with its own folder, on a ground that was laid first.

## 4. Cleaning after a swarm

One agent, after the four pages of section 5 were in: make the whole of one piece, with nothing added.

| | |
|---|---|
| Time, tokens | 24 min and 5 min of checks, 7.3 M |
| Lines, without the file map | 173 added, 266 removed |
| Checks of the repository | all green, two were red before |
| Pages | headings, switches and focus alike on all four; the rule that guards the pages now covers them |
| Lost | **a function that a document names, and a comment that explained why a thing is so** |
| Seen only in the browser | two blemishes: a table with words cut on a phone, a row off its edge |

- **Cleaning pays.** It is what nobody in a swarm does by itself, and it took away a hundred lines more than it added.
- **It needs a reader more than building does.** The two losses came from a limit of 400 lines to a file: the agent met it by taking out
  what no test missed. Every check was green.

**What was built from sections 4 and 5:** who tidies is now the last piece of a swarm, with a reader who is told what tidying may not
do, and a chapter that can be left out. The whole checks run once, on everything. A fault that is new in a check that was
red already is known by its name, and mended. The plan lays the ground first where parts share something. (`docs/features/swarms.md`.)

## 5. Four goals that do not touch

Four pages for a game that grows: the design as one book, loose ends, the balance of its numbers, and what changed since. The ground was laid first,
by hand: what they all read, one route, one frame, one agent's tool, and an empty folder with a document of its own for each. 25 hidden tests. One run of each kind.

| Who | All pages in | Handed over | Tokens | Hidden | Beside it |
|---|---|---|---|---|---|
| One agent, one page after the other | | 32 min | 7.8 M | 25 of 25 | nobody read it; all rules of the repository kept; plain headings |
| **Swarm of four** | **18 min** | 49 min | 12.5 M | 25 of 25 | read, three pages mended; **two rules of the repository broken** |

Each side first failed one hidden test. Both tests asked for more than the documents say, so the tests were wrong and were corrected.

- **Here four agents did work side by side.** Every part went in at the first try, and three mends ran beside each other.
- **The time was lost at the end.** 22 of the 49 minutes went into the checks of four chapters, one after another, each with the whole test suite.
- **It cost 60 % more tokens**, and the second reader is in that. The single agent had none.
- **The pages are better to look at.** Seen in the browser with the same small game: proper headings, and the balance opens on a collection that has something to say.
- **Nobody minded the whole.** Each agent ran the tests of its own part. The context map and the rule on titles were left red. The test
  suite had been red before the swarm (a file of the ground was 7 lines too long), so Athena put the whole command down as
  *red before*, and what the swarm broke in it was mended by nobody. It stood on the chapters' cards.
- **The computer:** 46 % of the processor while four agents worked, over 90 % for a quarter of that time; never less than 30 GB of memory free.

**When a swarm, then:** several goals that do not touch, a ground that is there already, checks that are green before it starts, and somebody who waits for it.
Otherwise one agent, and a reader.

## 6. Many small faults that do not touch

29 December 2026. Poof was read for faults in 35 areas, four readers at once, 38 minutes. Each fault came with a test that fails today. A second
reader, who did not know which were planted, confirmed all 69 and refuted 6 of 6 made-up ones. They were split into three groups of 23, alike in kind and
size **but not the same faults**, which went to:

| Who | Time | Tokens | Mended | |
|---|---|---|---|---|
| **One agent, then a reader** | **20 min** | **11.4 M** | 23 of 23 | all checks green; one objection of the reader left, one export nobody uses |
| Swarm of four, first try | 94 min | 66.4 M | **nothing handed over** | see below |
| Swarm of four, after three repairs | 186 min | 76.0 M | 23 of 23 | stopped with a question for the person, see below |
| Swarm of eight, ready work joined together | 244 min, about 55 of them in the dark | 67.3 M | 23 of 23 | stopped with a question for the person, see below |

- **The swarm did not fail on its work.** Its 14 first pieces were one for each part. All five in the main folder were in at the first try. Each of
  the 20 tries in two other folders came back with "its tests do not pass": the one command for single test files does not look there, and said so
  ("No test files found"). No agent could have mended that, and 45 M tokens went into it.
- **A slow computer looked like a broken build.** The whole was checked beside four agents, and up to seven tests that measure time failed only then.
- **It filled the disk.** Finished copies were deleted behind all other work, so never: 33 of 1.2 GB each stood there at the end.
- **It starts slowly.** The first agent worked after five minutes: a cold install, then a copy of the packages for each, one after another.

**The second try, on other 23 faults**, mended all of them and still took nine times as long as one agent and nearly seven times the tokens:

- **Joining was the bottleneck.** One piece at a time, each with a fresh copy of all packages and every test so far: one every seven to eight
  minutes, however many agents worked. The twelve main pieces were in after 102 minutes.
- **The reader did not know whose work was whose.** Five of nine follow-up pieces changed nothing: they were to delete old tests that a later piece
  deletes. About 8 M tokens.
- **Midnight passed.** An older test of Poof itself, tied to a date, began to fail for everyone. It lay outside every file the swarm might change. Three
  agents were sent to mend it, 7 M tokens, and then she asked. The person was asleep; two hours went by.

**The swarm of eight, on a third 23**, had all of ready work joined at once (up to four pieces, each its own commit, tried once):

- **Joining was no bottleneck any more.** Eight pieces were in after 43 minutes, four of them in one go; the swarm of four had needed 102 for twelve.
- **Eight agents fill twenty cores.** In the first hour the processor ran at its limit 63 percent of the time, with 23 GB of memory left at the least.
- **A dark screen slowed it to a third.** At 06:27 the screen went dark: 4,000 tests took over 12 minutes instead of 85 seconds, and for an hour nothing went in. The
  computer had not slept, it only worked slowly ([ADR 0107](../../adr/0107-a-screen-a-program-switches-off-ends-no-night.md)).
- **It broke something and could not mend it.** One repair asks for a mark that an older test did not know. Two agents named that test and said it lay outside
  the files they may change; they changed nothing, and their words were thrown away. The third began anew, and the person got a question that said neither.
- **Its end took as long as an agent's whole work.** After the last piece every chapter is tried once more by itself with all checks.

**What was built from all three:** another way of the plan, or the whole project's checks, stand for tests the first command does not find; what the whole names as
newly failed runs once more by itself; copies that pile up are deleted at once;
what is ready goes in together; copies of the packages are made ahead; a test that fails by the date is nobody's fault; who changes nothing is heard, and who
mends the whole may mend the cause wherever it lies. (`docs/features/swarms.md`.)

**What it says about swarms.** Small faults in one repository are one agent's work: 20 minutes and 11 M tokens against three to four hours and 67 to 76 M. An agent that
knows the project already starts the next fault at once; each agent of a swarm reads itself in anew, and each joining proves the whole anew.

## 7. A game's design that grows: plain files or Poof

The question behind Poof: does an agent keep a large design in one piece better with it? Sixteen wishes of an owner, one after another, each for a fresh agent
that knows nothing of the others: a name that changes everywhere, a price that follows a rule, a figure taken out, a new quest that has to fit. An examiner by rule
compares every record afterwards. The same design lay in a folder of JSON files or in Poof.

| | Plain files | Poof |
|---|---|---|
| 372 records | 0 faults, 5.4 M tokens, 26 min | 0 faults, 13.7 M, 33 min, 12,058 calls |
| 4,972 records | 0 faults, 7.8 M, 33 min | 0 faults, 31.9 M, 52 min |
| 4,972 records, ten wishes **at once** | 0 faults, 4.7 M, **2.5 min** | **64 wrong places**, 51.0 M, 15 min |
| the same, a copy for each and joined by git | 0 faults, 8.3 M, 14.5 min, 12 of them joining | |

- **A strong agent does not lose the thread at 5,000 records.** That part of the idea was not confirmed: neither side made a fault, one wish at a time.
- **Poof was the slower place, for one reason:** no search over words, and whole records only one by one. An agent that cannot search follows links,
  and what is only mentioned in passing it never sees. That is where most of the 64 were.
- **Ten at once in one shared place beat a copy each by six times**, as long as each writes only what it means to change.
- **After that Poof was mended** (one agent, 40 minutes, 14.5 M tokens): a search over words, a read of many records at once, a change of many places in one
  call that touches only what it names. The same ten wishes at once: 0 wrong, 13.0 M tokens, 3.6 minutes. Better by all three, and still not cheaper than the folder.

**The scattered game.** In real games the design is not neat records. The same world was laid out as a game that grew: quests and weapons in code, a table for the
balancing, a scene file for each place, dialogue, letters, texts, a walkthrough and a bestiary, with many facts said twice. 65 files, 720 kB.

- **One wish at a time, nothing broke here either:** 16 wishes, 7.9 M tokens, 33 minutes. The agents read all 65 files anew each time, compared the doubles with
  scripts, and wrote down in the README what they had decided.
- **One thing stayed open, and they said so in every report:** "Mistress Venn at the harbour office" stands in 55 places. There are three harbour masters called Venn,
  and nothing in the texts says which is meant. In records with links that is written down.
- **Ten wishes at once in one shared folder:** 0 faults, 4.6 M tokens, 2.8 minutes. With a copy each, joined by git: 0 real faults, 7.6 M, 14.6 minutes.
- **The examiner was wrong more often than the agents.** Its first count was 149 faults. Looked at one by one, none was a clear fault: "4 units of bog ore", a README that tells
  what was, people who stand in the place before the fire and in its ruins, and 43 lines about a quest that had been dropped.

**What that says about Poof.** An agent of today does not need it to keep a design whole, neither at 5,000 records nor in 65 scattered files. What the
folder does not have is what a person needs: an overview, rules that are checked, proof of what is done, links that say who is meant, and a place where many may write
at once. That is where Poof has its worth, and it should be judged by that.

## 8. Several agents in one copy

Sections 6 and 7 say the same: the joining of copies is what makes a swarm slow. So four contained agents were put into **one** working copy, each with a part of
its own and the parts of the others named, told to read a file again right before they change it and to leave alone what somebody else is in the
middle of. When all have finished, a fifth minds the whole.

| Goal | Who | Time | Tokens | |
|---|---|---|---|---|
| 23 small faults (the third group) | swarm of eight, a copy each | 244 min | 67.3 M | 23 of 23, ended with a question |
| | **four in one copy, then one** | **12 min** | 14.5 M | 23 of 23, all checks green |
| the first group, alike | one agent | 20 min | 11.4 M | 23 of 23 |
| Series, a feature of 2,000 to 2,800 lines whose parts need each other | one agent | 42 min | 16.6 M | all checks green, both in the browser; a reader named about ten faults |
| | **four in one copy, then one** | **29 min** | 29.2 M | the same; the clearer page, and no click with which the owner accepts a proposal |

- **It buys time, not quality, and time costs tokens:** one and a half times as fast as one agent, for a quarter to three quarters more tokens.
- **Nobody overwrote anybody**, in either run. What one had not written yet, the others took by the name the document gives it.
- **The one who minds the whole is half of the work.** In Series that turn took 13 of the 29 minutes and 9.3 M tokens, and it is where the parts were made to fit.
- **A reader finds as much in both.** Three readings of each version named about ten points each, mostly others.

**From inside Athena.** Both runs above were driven by hand. The arrangement then became a setting (`run_hands`, off by default, [ADR 0198](../../adr/0198-several-agents-in-one-copy.md)) and a
third run used it from there: to mend 21 points in Series, 33 minutes, 23.4 M tokens, all five checks green, four remarks of the reader left. It has nothing to be
compared with.

- **What the reader left open went to the person, not to a third round.** Read by hand: one was a real fault (a question that could never be accepted), one is an
  answer that loads more than it shows, two are visible to the owner anyway.

**What the three nights say together.** One agent is the default. Several in one copy, when somebody waits for the result and the goal has parts. A copy each only for goals
that do not touch and are signed one by one. The knowledge without this computer's details is in the organization's registry, as `swarm-development`.
