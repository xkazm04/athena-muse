# Swarms: several agents on one goal

Built 28 December 2026. The person signs one plan; several contained agents work on its pieces at once, here and on
paired computers; Athena judges, joins and replans within what was signed; the person gets chapters to sign one by one.
Why it is so, and what was turned down: [the design](../concepts/swarms/README.md), ADRs
[0195](../adr/0195-one-signed-plan-many-agents-chapters-at-the-end.md),
[0193](../adr/0193-a-paired-computer-works-only-where-it-agreed.md) and
[0194](../adr/0194-agents-work-in-a-sandbox-that-is-asked-first.md). A project without a folder
has its swarm look something up instead: [Research](#research-a-question-for-a-swarm).

Only Codex on a ChatGPT plan builds, and only on Windows, in its sandbox. Where that cannot run no swarm starts and the
window says why.

**When to use one.** Not for a goal that one agent can hold. Measured on this repository
([numbers](../concepts/swarms/README.md#a-real-swarm-against-one-agent)), one agent wrote five modules whole in 8
minutes for 1 million tokens; two swarms took 26 and 37 minutes and 8 to 9 million, and neither finished. The plan says
when one agent would do (`Swarm.alone`), and it can be signed all the same. Code says it from the plan's shape
(`plan.one_would_do`): fewer than two parts at once on the average means that most wait for another one, and then a swarm
is one agent after the other. Otherwise the planner's own word counts.

A goal that is only to be done sooner needs no swarm: several agents can stand in the one copy of an ordinary run
([ADR 0198](../adr/0198-several-agents-in-one-copy.md)). A swarm is for goals that do not touch, for several computers,
and for work the person wants to sign in parts.

## The plan and what becomes of it

What happens is decided in `athena.swarm` ([ADR 0195](../adr/0195-one-signed-plan-many-agents-chapters-at-the-end.md)).

**The plan.** From a goal of the roadmap, one call of the project's engine without tools drafts pieces, areas, an
order, two to six chapters and the way one test file is run. A file of the repository that the goal names is
read with it (three at most), so a goal too large for a line stands in a document. Rules check it: areas inside the repository, no
circle, tests before every build. What breaks a rule goes back once. A scripted engine drafts by rule and says
Simulated; such a plan cannot be signed. The person changes the plan until they sign it, or drops it (`stop`
with `hand_over` false). Each change raises `rev`, and the signature names the `rev` that was read.

**What must hold at the signature.** The project is trusted and open to agents that build, the goal is still
free, no run works in the project, a place among `runs_at_once` is free, no other swarm works, this computer can contain an agent, the engine can read, every rule of the
plan holds, and `test_with` holds a command with `{files}`. An agent names files, never commands.

**Limits.** Agents at once, tokens, minutes awake and tries. The tries are for the whole swarm: from one for each
agent the plan names, up to that number times `swarm_tries`. Before a start its share of tokens is set aside:
`swarm_try_tokens` at first, then the mean of this swarm's tries. The plan's own use is read before each start,
against `limit_stop_pct`. A limit stops new starts; a try that works may end. A try that ends before it says what it
used counts with its whole share; the window tells that apart from what was used (`used.assumed`).

**What an agent is told.** Its own piece, the person's goal, the tests it must pass or, for one that writes tests, the
piece they are for with its words and files. Nothing of what other agents said. The reader gets the same, and of tests
the whole file, and the files the goal names as they were when it was signed. The first real swarms showed why: tests
and build had chosen different names and nothing could pass, and a reader without the document called half of the tests
a guess.
It is also told which files the piece may change and what the others do (`row.beside`): five of nine mends in a real
swarm had been asked for what only another piece could touch, and changed nothing.
One that changes nothing says why, and those words are the one thing that is passed on of what an agent says: to the
next one that tries, to Athena when she thinks the piece over, and in the question to the person. There is no work they
could speak for. Who makes the checks of the whole pass may change another file when the cause lies there, such as a test
that stands for what the plan changed on purpose, and its reader looks at that change first (`judge._MENDS`). In a real
swarm of eight two agents had named such a test, had been told that nothing else would be taken, and the person was asked
a question that said neither.

**Sent back.** The reader sends work back only for a fault that must be mended before anybody relies on it, and names
all of them at once; a wish is said and accepted. The next version is read first for what was asked before. Tests go
back once (`judge.TESTS_BACK_MAX`): everything waits for them, and the build meets a wrong one. A build goes back twice at most
(`judge.SENT_BACK_MAX`; several agents at once are one time): the third version goes in when its tests hold. What the
reader still says against it is kept (`review.open`); of a build it stands on the chapter's run and on its card, as a
warning before the signature (`AgentRun.objections`). On this computer the next agent goes on with the files that were
sent back, as far as they lie in its area; on a paired one, after another plan, or where several agents try one piece,
it begins anew.

**What goes in.** A piece starts when the ones it follows are in and no agent works where it may write. What comes
back is judged without the agent's words: is every file in its area (up to 20 that nobody holds widen it; a program's own store, such as `node-compile-cache`, is no part of any work), are the
tests as they were written, do they pass on the joined tree, and what does a reader say who sees the goal and the
change. Tests of a piece must load and fail first. Of several good attempts a reader picks one, shown in an order
by chance.

**Who writes the tests.** With `swarm_tests_apart` (off, since tests by others took more tokens than the work and found no more, [measured](../concepts/swarms/EXERCISES.md)) another agent writes a piece's tests before it is built. Else each
piece is a build whose agent writes its tests with it: it must bring a test file, its tests run on the joined tree and with
all that comes after, and the reader is told whose they are. Such a piece is never sent back by the reader: it goes in, what
follows starts at once, and a piece of its own mends what was found (`row.mend_work`, once). A mend that does not come is
left out, and what is held against the work stands on the chapter's card. A plan is one or the other (`plan.apart`), also when a piece is
cut smaller. What each way cost is in `docs/concepts/swarms/EXERCISES.md`.

**Read side by side.** As many tries as there may be agents are read at once (`swarm/ahead.py`), so no agent waits for
the review of another's work. What comes of a reading is written down and joined by the one desk, a piece at a time.

**In together.** The looks go on while the desk joins, and what is ready by then goes in together
(`Conductor._together`): each piece as its own commit on the one before, and the last tried once, in one copy and with
one start of each test program. In a real swarm every join had cost a copy of all packages, some seven minutes, however
many agents worked. When those together fail, half as many go in the next time, down to one, which is told what it
broke. What did not pass is told so before anything goes in. Two tries for one piece, tests by another agent and the
tidying go by themselves.

**Red before it began.** While the first agents work, she runs the project's checks on the commit the swarm starts from. The window
names those that fail there (`red_before`): in the sandbox that can be a test that makes a link or talks to another program.
Such a check holds nothing up. What it says has failed is kept by name (`runs/output.failures`), and a name that was not there
before is the swarm's: it is mended like any other fault, and an ordinary run's card names it (`anew`). Where a program names
nothing, or not all, the check says nothing about the swarm's work; leave those tests out of the command, and it says something again.
Before the work is blamed, the check runs on the start once more: a test that goes by the date began to fail at midnight, outside
every file the swarm might change, and three agents were sent to mend it. What fails there by then is added to the names.

**Once more.** A check that failed within three minutes is run again at once (`here.AGAIN_S`), and what passes then goes on with
`second`, which the card says: a sound version went back because its test measured time while others worked.

The whole is checked while agents still work. When it names at most eight files (`judge.ALONE_MAX`) as newly failed, those run once
more by themselves; what passes then breaks nothing, and the check goes on with `second`.

**Looked for in the wrong place.** The command that runs single files may not reach all of them: a folder with a set-up of its own is
left out by the one at the top. Vitest and Jest then say that they found no test file (`runs/output.found_none`). That says nothing about the work. The plan's other ways are tried:
a check of the roadmap that runs a part's tests (`npm run check:part`, by the script it names) gives one by rule. Else
the checks agreed for the whole project stand for it, one try at a time, and at least one has to run a test. Tests that no agreed command reaches
come back with that reason. A measured swarm lost twenty tries, and with them itself, to this: name such a folder's own check in the roadmap. All ways are run in one copy, and the one that
found a piece's tests runs them from then on (`about["way"]`).

**Nobody has looked.** A contained agent cannot open a page. When such work changes files that make the screen, the card says
so before the signature (`lumen/runs/card.tsx`): in a measured run every test passed on pages that looked unfinished.

**Her freedom.** After `swarm_tries` tries she may split a piece, leave it out, add one, or have its tests written
anew by another try; each is a decision in the report, with before and after for tests. Otherwise she asks, with
three answers: try again, leave it out, hand over what is in. She thinks once about a piece, then she asks.

**One tidies up.** Who built saw only their own part. When all is in, one more agent looks after the whole (`row.tidy`, `swarm_tidy`,
on): it makes the project's checks pass, puts what is written twice in one place and takes out what nobody uses. Behaviour, names
that a document gives, limits and explanations stay, and its reader is told so. It is a chapter of its own that can be left out. There
is none after a single piece, or where the signed limits hold no room for it; one that does not come leaves everything as it was.

**The end.** The joined work is laid out in chapters: ordinary finished runs, each on the one before, each with its
own card. The full checks run once, on everything; what fails goes to who tidies, or gets a mending piece, at most two for a
chapter. On the chapters before the last only their own tests run, and each check that had to be mended; a check known only from the
whole says so (`whole`), and the signature runs it on that chapter before it goes in. A chapter that something open stands on
is checked in full at once. Chapters that do not stand alone become one with the next. Stop hands over what is in, or drops it.

**In the way.** An app that closes, a computer that sleeps or an agent that falls silent loses the try, never the
swarm. Where nothing can work, the swarm says why and tries again by itself. An agent that breaks before
it used a token is started once more on the spot (`here._agent`).

| Route | |
|---|---|
| `GET`, `POST /spaces/{id}/swarms` | the swarms of a project; a plan for `{goal}` |
| `POST /swarms/{id}` | change the plan before the signature |
| `POST /swarms/{id}/sign` | `{rev}` |
| `POST /swarms/{id}/stop` | `{hand_over}`; before the signature only `false` |
| `POST /swarms/{id}/answer` | `{question, option}` |

Only the window reaches these. No tool, MCP call or paired computer does.

**Tests.** `tests/test_swarm_orders.py` walks the orders of ends, losses, stops, restarts and crashes and plays swarms
by chance: `ATHENA_ORDERS_DEPTH` walks deeper, `ATHENA_SWARMS=150` plays more, `ATHENA_SWARM_SEED` plays one again.
`tests/test_swarm_git.py` goes from the goal to signed chapters in a real repository. The agents and the model in
them are stand-ins.

## The sandbox, and one contained try

Code: `src/athena/runs/box.py` (the sandbox), `src/athena/swarm/here.py` (this computer's hands and her
instrument), `src/athena/swarm/brief.py` (what an agent is told). Decision: ADR 0194.

**One try.** An order becomes a working copy in a place of its own (`<data>/box/01` to `60`), on no branch, at
the commit it builds on. The roadmap's setup runs, then a contained Codex works. Its test files are put back
as the order's base has them, Athena commits what is left as one commit on that base, and the order's tests run
in a new contained process without network. The copy is then moved aside (`box/gone`) and
deleted behind all other work, or like any other work once more than three wait (`box.WAITING_MAX`); the commit stays. What came of it is kept
14 days under the project's folder (`swarm/<order>.json`), so a conductor that was cut off hears it later. What it
used goes to the ledger as a run's does.

- A *yardstick* must write a test file, and its tests must fail before anything is built. Whether they fail
  for the right reason is for the reviewer.
- An agent that changes `pyproject.toml` cannot run `uv run` itself afterwards (its build tool is not in
  its own cache); her check can.
- With more than one signed way to run tests, a try is not checked here: which way fits is the conductor's.
- An order given twice starts once; one that has ended answers with its outcome again.
- Nothing starts beyond `swarm_workers`, or while the computer's own gate says there is no room
  ([How hard this computer works](devices.md#how-hard-this-computer-works)).
- A stop ends the agent and everything it started. After a crash, the next start deletes the copies.

**What an agent can reach.** Writing: its copy, a temp folder of its own, and the package store during setup.
Refused: Athena's data, the person's checkout, documents, sign-ins, keys, browsers and mail, other projects, other
programs of this computer, and the internet. The probe asks for these before anything starts and refuses the work when one answer
is wrong.

Still readable: programs and system files, the shared git folder (its settings too), `.gitconfig`, the person's part of the registry,
other drives, and the parts of AppData that `CLOSED` does not name.

**The network** is open only during setup, on a commit of the person's own branch. Other programs of this
computer can be reached then too: Codex gives the two together. An agent's commit is set up without the network and
with the store closed for writing, so a new package has to be in the person's version first. When that setup fails, it is given a copy
of the stored packages and tried once more: a changed `pyproject.toml` needs that.
Where the setup only installs packages and the agent changed nothing that names them, this second setup is left out
(`runs/packages.py`): it would make the same again, and a package that is built on this computer cannot be installed
without the network at all. A setup command that is not known as an install is always run again.

**Packages once.** What npm or yarn installed on the person's commit is kept (`box/ready`, `swarm/ready.py`) before anyone
works in the copy, and every later try and look on that commit gets a copy of it. Several installs at once took five
minutes each where one alone took 80 seconds. Three copies are made ahead while nobody waits for one, and moved into place: with
eight agents at work a copy had come to take five minutes, before every look and every join. None is made ahead with less than 40 GB free. No agent reaches the folder; it goes 20 minutes after the last use, and at a start of the app.
Other package managers are not copied: pnpm and uv link to a store and write the folder's own path.

A new source file that begins with a byte order mark loses it before she commits (`Git.stage`, for a single run too): Windows'
shell writes one, and an agent left it in 12 files.

uv looks for settings in every folder above a project and gives up at one the sandbox closed, so each place holds an
empty `uv.toml`. Node cannot start where a folder above the copy is closed as a whole, which happens when Athena's data
folder lies in a folder with more than 200 things in it, like `Temp`.

Measured on this repository in the sandbox (Windows 11 ARM, 28 December 2026): `uv sync` 5 to 9 s and
`pnpm install` 7.5 s with network, 4.7 s and 5.2 s from the store. Cargo, Go and Yarn have settings but were not run.

## Work on a paired computer

Decision: [ADR 0193](../adr/0193-a-paired-computer-works-only-where-it-agreed.md).

A second computer of the same person can work on pieces of a swarm. It needs three things:

- **The same repository**, adopted there as a project of its own. Two copies are the same when their main line
  began with the same commit; the folder's name and its remote do not count.
- **The grant `work`** from pairing. A pairing made before has none: the window says so, and pairing again gives
  it. A phone never gets it, and a friend's computer cannot have it.
- **A yes on that computer**, in its own window, for that project: which paired computers may send work and how many
  agents they may have (`GET|POST /spaces/{id}/helping`). While no agent can be contained there, the yes is
  refused, and so is work.

Taking the yes back, revoking the device, pairing it again without `work`, closing the project and erasing it each stop
the work there at once.

### What travels

`src/athena/peer/work.py` serves four calls on the peer listener, all behind `work`:

| Call | What it does |
| --- | --- |
| `GET /peer/work` | the projects it would work on for the asking computer: first commit, free places, commits it has |
| `POST /peer/work` | one order: a line of JSON, then a git bundle with the commits it lacks |
| `GET /peer/work/{job}` | where it stands |
| `GET /peer/work/{job}/result`, `POST /peer/work/{job}/stop` | the bundle with the one commit; the end of it |

An order holds words, names of files and commits, never a command: one with any other field is refused. The helper runs
its own roadmap's setup, and its own checks made to run single test files (`swarm/by_file.py`: pytest, unittest,
`node --test`, vitest, jest, and an npm or pnpm test script that is one of these). With none of them it takes no work.

A bundle is read from the file into a bare repository beside the person's (`swarm/bundle.py`). It must hold one ref, at
the commit that was named, and pass git's own check of every object. Only that commit then goes into the person's
repository. While the work lasts `refs/athena/work/help_…` holds it; branches, settings and hooks are not touched. What
comes back is read the same way and must be one commit on the order's base.

### When a computer goes away

`swarm/away.py` asks every 3 seconds. A computer that is not reached is not one that refused: it is asked again, and the
order is sent again only when it says that it knows of none. After `swarm_lost_minutes` without a word the try is
`lost`; it is then asked once a minute for a day, and a result that comes late is brought here and told to the
conductor. An answer waits on the helper until it was fetched, or 24 hours. Both sides write down what they gave and
took (`swarm_jobs`), so a restart of either finds it again.

### Tests

`tests/work_kit.py` starts two whole Athenas over real sockets on loopback, each with a copy of one repository; only the
agent and its sandbox are stood in for. `tests/test_work_away.py` has the ways it goes and the ways it is refused,
`tests/test_work_grant.py` who may ask at all. Not tried: two real computers over the private network, and a real agent on
the other one.

## Research: a question for a swarm

A project **without a folder** has nothing to build in, so its swarm takes a question. In the work view the panel
*Look something up* has the field and *Draft a plan* (in a project that was not kept from a need, the same stands
under *Runs*). Where nothing can be looked up now, the reason stands there and no button. The plan is
one to four chapters of narrower questions. It is changed, limited, signed, followed and stopped like any other
swarm, one per project at a time (`POST /spaces/{id}/swarms {question}`).

- **The agents.** Codex, contained, each in an empty folder of its own: no repository, no shell, no setup, no
  network of its own. The provider's web search is on. No paired computer takes a question.
- **The check is a rule.** An agent answers with at most 12 claims, each with an address and the exact words there.
  Athena opens the page herself through the door of every page she reads, and looks for the words. What is not
  there, is no public address, cannot be read, or is only part of a word or a figure is not kept, whoever says so.
  The try says what was left out and why, and the next agent is told.
- **The other reader** sees the claims, their quotes and the words around them, without tools, and names the claims
  its quotes carry. Only those stay. It accepts, sends the question back, or asks for narrower ones.
- **Several at one question** are united: what each found is kept, the same claim once.
- **What is kept.** When the swarm ends, each claim becomes a `finding` record with its page and its words, by
  Athena, from the web, in the one transaction that ends it. The chapter names their ids and shows them with a link
  to the page. Its text is written from them alone: a sentence that names none, or has a figure none of them has,
  is thrown away.
- **Stop and restarts.** A restart continues from the row: nothing is written twice. Stopping with handing over
  keeps what stood until then; without it, nothing is kept.
- **Off.** With *Reading public pages* off in Settings nothing starts, and the reason is shown.

Limits today: only HTML pages that need no sign-in or script; no PDF. At most `pages_read_max` pages are opened for
one answer. A look-up used about 82,000 tokens in both real tries (28 Dec 2026).

Where it is: `swarm/research.py` (its way through the conductor, `swarm/ways.py`), `swarm/claims.py` (reading,
checking, uniting, telling), `swarm/questions.py` (the plan), `web/__init__.py` (`look`),
`lumen/openwork/question.tsx`. Decision:
[ADR 0182](../adr/0182-a-claim-is-kept-when-its-words-stand-on-its-page.md).

## In the window

Everything stands in the work view of an open project (`apps/desktop/src/lumen/openwork/`), from the parts that were there.

- **On a goal.** A queued goal has "Give it to a swarm" beside "Run now". While no swarm can take it, the reason stands there and no button does; when the swarms could not be read, it says that this is not known. A goal with a swarm has "Open its swarm".
- **Above the runs** one line says where the swarm that goes stands, and opens it.
- **The plan.** Chapters with their pieces: what counts as done, which files it may change, what it waits for. A piece can be reworded or taken out; what waited for it then waits for what that one waited for. Beside it stand the four limits, each with its range, the command a test file is run with, and the paired computers, each with why it cannot help. All of it is read whole on the trusted frame and signed there by a hold. The plan is read again at that moment: if it changed since, it is not signed and is shown again.
- **While it works.** One sentence says where it stands. The tokens are shown as used, held for the tries that work now, and allowed; then the time, the tries and how many agents work at once, on which computer. Each piece has its tries folded under it, with the computer, the checks, the end of what a failed command printed, and the reviewer's remarks, set apart as the reviewer's words. Her decisions stand in order, each with its why. A question has its options as buttons. Stop asks once whether what is in is handed over.
- **Handed over.** Each chapter leads to the card of its own run, or to the project's memory for findings. What was dropped is listed with its reason, and the use is given in total and for each accepted piece; tests are not counted as accepted pieces, their use is.
- **Helping.** In How she works, opened, a person ticks which paired computers may have this one work on the project, and says how many agents may work for them. In Settings, Devices, a computer that may send work has a line with the projects where that was agreed.

What could not be read is never shown as none: the swarms, the runs a chapter leads to, the ranges of the limits, the computers and each project's agreement say so in their own place, with a way to try again where the read is theirs.

The window reads the swarms again whenever the project changes, and every five seconds while one drafts, works, asks or finishes, because tokens and minutes move without an event.

**Verified** with fixtures in the contract's shape (`openwork/swarm.fixtures.ts`), checked against the Python contract
field by field, and once in the built window with a real daemon and real agents: a plan was drafted, signed by the hold
and followed, the daemon was ended meanwhile and went on after the restart, and the swarm was stopped (28 December 2026).

