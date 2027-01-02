# Open-ended work: a folder Athena works on

The third kind of need in [the lifecycle](../concepts/next-gen-ui/LIFECYCLE.md) (section 6): the person
points Athena at a git repository, or has her make one for an idea, a few questions settle what it is for and
how she may work on it, and from then on she keeps its roadmap. A project adopted this way has `life: "open"`.

## Adopting a folder

The other ways to begin (`#start`) have **Work on a folder**: a path field, and in the app a **Choose folder** button
beside it: the system's own dialog (`openwork/choose.tsx`), which fills the field and starts nothing. The same button stands where
an idea's folder is there already, and where a project of two computers has none on this one. `POST /adopt {path}` makes a project and its onboarding. A path is refused, with a code the window words
(`openwork.adopt.*`), when it is not an absolute path of a folder, is a drive root or the home folder,
holds Athena's data folder or lies inside it, is not the top of a git repository with a commit, git is not
installed, or it was adopted already. An unfinished onboarding is taken up again, not started twice.

**What she reads** (`athena.openwork.reader`): the README, agent instructions, manifests, the docs index
and a roadmap file, from a fixed list, and the last commit subjects. Then the planning documents the agent
instructions and the docs index link, and those such a document links in turn: a text file whose name or
link words say plan, roadmap, to-do, backlog or lifecycle, inside the folder, under the same limits and the
same never-read rules, after everything on the list. Their open items (an open, not-tried or
not-in-this-round section, a bold line standing as a heading, or the whole of a backlog or to-do) join
the README's. On this repository that brings `PORT.md` (linked as "Port plan") and the `LIFECYCLE.md` it
links. Limits are settings.

**What she never reads:** `.env` files, keys, credential and secret files (by name), and anything a link
leads to outside the folder. A value that looks like a key or a password inside a file she may read is held
back before it is kept or sent: a header's token, a password in an address, the common providers' key shapes,
and what is assigned to a name that says it is one. It goes by shape, so a secret written another way gets
through.

**Nothing is written inside the folder.** git is only asked for its log and top, with optional locks and
the file-system monitor off, so the tree and `git status` are as they were.

With an engine in the cloud, what she read is sent to it; the panel says so before the person asks her to.
It is fenced as data (`taint.FENCES`), the call offers no tools, and its answer is a roadmap the person
reads and signs.

## All the projects at once

[ADR 0189](../adr/0189-all-the-persons-projects-come-in-through-one-list-they-check.md), `athena.many`, `lumen/many`.

**All your projects at once** among the other ways to begin asks where they lie: the folder is chosen in the system's dialog, let
go of over the window (Windows), typed, or, with one press, the one their other projects lie in (`POST /many {path}`).
Then the list opens (`#projects/all`). She looks one level down, and one further where a folder only holds others, with
code and no model. The reader above reads the documents, under the same never-read rules; of all other files only name,
size and day are seen. Nothing is written there, no program a folder's settings name is started, and a folder whose name
says it holds keys or passwords is not opened.

| Group | When | Ticked |
| --- | --- | --- |
| Going on | something happened in the last 45 days | yes |
| Asleep | nothing did | no |
| Probably finished | its description, the name of its last version or its newest file says so, and 14 quiet days | no |

Each project has a name in words, one line (from its README, else what its files are), the day something last happened,
and how much is open (files changed since its last version, and what its own documents list as to do). Parts that belong
together by their names stand as one, marked as a guess. One press moves a project to another group, renames it, joins it
to another or leaves it out (`POST /many/change`), and this stays when the same folder is looked at again. **Left out**
says how many and why: copies, copies for safety, somebody else's, put there once, what programs keep, nothing to read,
empty, leading elsewhere, never opened, not looked at in time. What was made under another name says which, and **That
was me** takes in all that was made under it. A forgotten list comes back with **Undo** until the app is closed.

The list is shown after at most 50 seconds, with what was not reached named. On forty invented projects
(`tests/many_kit.py`), one of them with 20,000 files, the look takes about one second and 37 fall into the group their
story says. The three missed: a garden that sleeps for the winter, and two that ended without a sign.

**One signature** (`GET /many/paper`, `POST /many/sign`, held to sign) takes in what is ticked. The paper says what she
may read and what never, which engine reads it and to whom the words go when they leave the computer, how many questions
that is, about how many tokens (est.) and how much of each limit of the plan is used now, that she writes nothing there
and begins no work. How she may work in a project is not agreed by it: **Let her work in it**, on the project, asks the
questions below in that same project, and is there only where the folder keeps versions.

**Then she reads them** (`many/round.py`), the liveliest first, one call each on the smaller model of the engine from
Settings: parts of the documents, the notes of the last 15 versions or the names of the last files, fenced and with keys
blacked out (`many/ask.py`). It gives one sentence on where it stands and one next step, in words without git. *Stop here* and
*Go on* go on where it was, and so does a start after she was closed. At the plan's limits she waits and looks again every
minute. An engine that refuses twice in a row stops the round with its reason. One she could not read says why, and can be
read again.

**Where was I?** (`#projects/all`) shows every project, going on, asleep or finished, with that sentence, the next step, when
something last happened and when she read it. When the window comes to the front, and at most every ten minutes, code looks at
the folders again (`many/fresh.py`, `POST /many/fresh`): one that woke is going on, one that was quiet for 45 days is asleep, and
no model is asked. What the person said of a group stands until the folder says otherwise. A new folder beside the others
is offered once.

**The days somebody worked there** (`many/days.py`, table `many_days`) come with it: from the person's own versions of the
last five years, or from the dates of the files where there are none, days and counts only. They are read during the look and
when a folder changed, and kept, so *Everything* on [Home](home.md) draws its hills without opening a folder. The table goes
with the project and stays out of the export. An asleep project that was busy (two days or more) in the same month of two
years, with three months of rest before it, and that did not miss the last time, says "comes again in March"; it stays
asleep. Where something was done on three days or more since she read it, its row offers *Read it again*. For a month long
ago the talk has `since` and `until` on `all_projects`. A folder without versions knows only the last change of each file.

**What the names show** (`many/series.py`, `many/inventory.py`, table `many_inventory`, [ADR
0191](../adr/0191-names-in-a-folder-say-what-is-not-there-and-never-what-is-missing.md)): on the project's own place, in two lines
at most and only when there is something to say. "Invoices: no file for June and November", "Chapter: 4 and 7 not changed since
May", "Chapter: the last is 11", or a day of the next 30 its own README names. It is code: it reads names and days, opens nothing
new, and in doubt says nothing. The talk gets all of it. On the twelve folders of `tests/series_kit.py`, made to fool it, it says
the 22 things a person would and nothing else (at first 21 of them, and 2 wrong ones); on twelve more it had not been tuned on
12 of 15 with 2 wrong, and 15 of 16 with 1 wrong after the mends.

**Taken back:** until the end of the day one press takes all of it back, but for what was used since. One project alone is
erased like any other. Nothing in a folder is touched by any of it.

In [the talk](partner.md) she answers over all of them with `all_projects`; a project's name in bold in her words opens it.
Tests: `tests/test_many.py`, `tests/test_many_round.py`, `tests/test_many_days.py`, `tests/test_many_inventory.py`, `lumen/many/many.test.tsx`.

## The onboarding

A build-up (`buildup/adopt.py`), one question at a time, each answered already from what she read: what the
project is for, the critical features to deliver, how to approach the work, what a fresh copy needs
installed, which commands check it, how much she may decide at night (picks, approves, written), which agents (Claude Code, Codex), and how runs
are contained (none or sandbox). Choosing none asks one more question, the consent, which names the
consequence: without a sandbox the agent, setup and tests run as the person and can do anything the person
can on the computer, approving their own work included. **Only the person's own pick agrees**: not "Decide
for me", not "Not sure", not words typed in.
A command too long for its option's label stands whole on the option's second line, and the signature
lists every command whole, one to a line, setup before checks.

**Setup.** A run works in a fresh copy of what is committed, so nothing installed is there. The setup
question is asked when git tracks a lockfile at the top, one folder down, or under `apps/` or `packages/`
(folders named like tests, fixtures or examples are left out, and so is a folder whose name a command line
would split): `pnpm-lock.yaml` gives `pnpm install --frozen-lockfile`, `package-lock.json` gives `npm ci`
(pnpm's wins in one folder), `uv.lock` gives `uv sync`. The person keeps, drops or adds commands. With
checks and no setup, the signature says the checks will not find installed packages.

One signature makes the roadmap, the project's brief and its workspace spec. The scripted engine writes
the questions' answers and the roadmap by rule from the folder's own files, and the screens say Simulated.
A model reads the folder once, with one repair, for what the questions need: the purposes, the features
(what its documents say is being worked on first) and the approach, not the goals and not the planning
documents. **The goals follow the answers** (`openwork/first.py`): once the purpose, the features and the
approach are answered she drafts the priorities and goals in one more call, from the answers (the person's
own words with them) and the folder read again with its planning documents, in the background while the
rest is asked; one repair. The features they chose lead in their order, or the one their words put first;
one more priority may hold what the planning documents list as open. Until it lands the build-up says
`drafting` and offers no signature, and signing is refused; a later change to one of those three answers
drafts again. A draft that does not come leaves the goals by rule, and the signature says which it holds
(`goals`: drafted or by rule). It never supplies a command: checks and setup come from the
folder's own files or from the person. Checks are read from the folder's ai-manifest, else from the shell blocks of
its agent instructions and README (a line that runs tests, Python's `unittest` included, a linter or a type
check), else from its manifests.

**Who can write a command:** the signature (`POST /buildups/{id}/sign`) and the person's change (`POST
/spaces/{id}/roadmap`), both of them routes that take the window's token. No chat turn, chat tool, MCP
operation, connected app, voice line or peer message reaches a roadmap, and the model that reads a folder
returns nothing that becomes a command. An unsandboxed agent is the exception (below). A command with a
hidden or reordering character is neither proposed nor kept, so it reads on the signature as it runs.

The signature shows each of the first priorities with its why, its goals and their "done when", as a run
is told them: a model may have written them, and the night host may start one unasked.

**A request for software comes here too** ([ADR 0104](../adr/0104-an-idea-for-software-gets-a-folder-of-its-own.md),
[the build-up](buildup.md#an-idea-for-software)). When its folder is there already, this is that folder's
onboarding with the person's sentence at its head: the request, what the reading looks for and the brief. When it
is still to be made, the questions are about the idea alone and the signature makes it. What is asked above about
commands, agents and containment is then settled: the features come first, the coding agents on this computer, no
sandbox and no command by name, and the consent is asked as one plain question. It begins with a first version to
try.

## The roadmap

Priorities, goals with a "done when", the setup, the checks, the agents and the containment are Athena's, in the
table `open_projects`. `GET /spaces/{id}/roadmap` reads it; `POST` changes it (a list given replaces the
list). A goal being worked cannot be changed, an id that is no longer there is refused, and a goal cannot
lose its priority. A readable copy, `<data folder>/spaces/<id>/roadmap.md`, is rewritten on every change;
editing it changes nothing. Erasing the project removes the row and the copy; the export holds the row.

A chat turn in the project reads the roadmap: its priorities in the person's order and each goal with its
status and "done when", dropped goals left out. It changes nothing in it. (On the real engine, asked "What
should I do next?" without it, she said she had only the brief and put the second priority first.)

### Goals she writes herself

With `refills` on the roadmap (off until the person turns it on; `openwork/refill.py`,
[ADR 0216](../adr/0216-she-writes-further-goals-on-a-yes.md)) she writes further goals of the first priority when the
night host would find fewer than `refill_below` to take. It needs a folder and "she picks", and happens on the computer in
charge alone. The host's minute looks, and one project is written for at a time.

- **She reads** the purpose, features and approach agreed, the first priority with its why, every goal so far with how it
  ended, what the last eight runs said and what their reader still held against them, and the folder's documents, `NEXT.md`
  (at the top or in `docs/`) before the others: let agents write there what they found to be next.
- **She keeps** at most six goals of an answer, after the ones there are, as proposed. One that was there under the same words
  is left out, dropped and removed ones included, and so is one with a command that is no agreed check, or one that takes
  money, an account, publishing or somebody's decision, and what builds on such a one.
- **A goal of hers** carries `by_her` until the person words it anew; it crosses to their other computer so. The yes does not.
- **When nothing comes** the roadmap says why, once (`draft_problem`): nothing left to do for this priority, with the next one
  named; nothing new; the folder gone; the engine's reason; or a roadmap as full as she makes it, with nothing to take off. She looks
  again after half an hour, then after twice as long each time, up to a day. Another first priority, a goal of the person's or
  turning the switch off and on ends the pause.
- **She makes room**: she fills a roadmap to 160 of its 200 goals. New ones past that take the place of her own that are
  done, the one worked longest ago first, and only as many as the draft needs; never one of the person's or one they worded
  anew, nor one a run or a swarm still holds. The last 1,000 titles taken off are remembered and never written again; the
  model is told 24,000 characters of them (about 6,000 tokens, est.), dropped ones first. A run of such a goal brings the
  goal's title itself, on both computers.
- None is written under local-only, while her plan is as good as used up, or with a renewal at hand. The simulated engine takes
  what the documents list as open and marks each "(Simulated)".

## The work view

A project may open on a page of its own instead, one press from here ([A page for a project from a folder](project-pages.md)).

**With more than four runs** the two long lists take the whole height, the runs first (`openwork/runs.tsx`). Runs stand in groups: needs you, being worked on, finished (she
goes on with these herself), came to nothing, in the project. Each shows its newest three (five of those that need you) and the rest on a press. Whether one needs the
person is the daemon's word, `needs_you` (`runs/yours.py`). A row says outright only what the person has to know; the rest is under Details. Words of any length take three
lines until "Show all". In the roadmap goals that are done are folded, and more than three whose work waits.

The panels on the project's Use stage (`lumen/openwork`): **Roadmap** (priorities reordered by dragging
the handle or with the arrow keys; goals under them with their status and what can be done next),
**Tonight** (what the night host would work on, and the night's hours and count, both changed there),
**Versions** (below), **Runs** and **How she works** (autonomy, containment and its consent, agents, setup,
checks), which leads to **Your plans** (what is left, from `GET /usage`; off the overview, since the
versions stand there). Detail opens in place. Until a version can start runs, Runs says
"Not available yet". While unsandboxed runs are off (the default), Runs and Tonight say that no run starts
and offer the way into How she works, where the consent is; with runs on and no goal queued, Runs says how
a goal gets to Run now. An open-ended project is worked on, not delivered, so while it is active its
stepper has no Develop step, nor has its onboarding; its own page offers the way there, to deliver and then
archive it.

## Versions

What a person keeps, looks at and goes back to ([ADR 0173](../adr/0173-a-version-is-what-went-in-and-going-back-makes-a-new-one.md),
`athena.openwork.versions`). `GET /spaces/{id}/versions` lists them, the newest first and at most 100: number,
day, what each brought in one sentence, and by whom (the person, Athena, another program). A folder that had a
history of its own before Athena shows the day and the reason, and no number.

- **Look** shows an earlier version in the same window and changes nothing: its files, texts and pictures, and a
  page as a still picture (`lumen/openwork/still.ts`: its markup, styles and own pictures inside an SVG drawn as an
  image, which runs no script and fetches nothing, so what its program would draw is not in it, and the look says
  so). Under it stands what that version changed.
- **Go back** (`POST`, `{act: "back", to}`) makes a new version with the files of that one. What is not in a version
  yet is kept first, and the later versions stay. The roadmap's goals do not move.
- **Keep my change** (`{act: "keep"}`) puts what the person changed by hand into a version of its own.
- **Never kept, and never touched by going back**: keys, data files, what programs leave behind, new files over
  20 MB, and what `.gitignore` names. The panel names those lying in the folder. A folder Athena makes has
  `*.db` and `*.sqlite` in its `.gitignore`, and each run's brief asks for a line there for what a program writes
  while somebody uses it.
- **Pieces you left out** can be picked up again (`POST /runs/{id}/way`, `pick_up`): the piece waits for the
  signature once more, which runs its checks again. No agent runs.

A key's name is shown and what is in it never is, neither in Look nor in what changed.

**When something stands in a piece's way** the sheet says it with what can be pressed, and the piece stays where it
is until it is held again:

| What the person meets | What they can press |
| --- | --- |
| "You changed index.html since version 12." | Keep my change; See what changed |
| The piece and their version changed the same place | Build it again on your version; Leave it out |
| A file of theirs where the piece brings one | Keep both (theirs becomes `notes-2.md`); Use the piece's (theirs is kept in a version first) |
| Another program shows another state of the folder | Show the main one again |

**Build it again** leaves the piece out and starts its goal on the person's version, now or, when nothing can
start, as the next one, with the reason. The brief names the lines the person changed where the piece had changed
them too (at most 30 places, a key's look-alikes blacked out) and that they stay. When the new piece is done Athena
looks for those lines in it by rule; one that is gone is named on the card and on the run (`yours_gone`).

The words of open work name nothing of git: version, piece, go back. Branch, commit and lines stand under
**Details** (`openwork/versions.test.tsx` holds a list of git's words against the English catalog).

## Without a folder

An open-ended project kept from a need has no folder, and is research, learning or business as often as
software. It has the same roadmap, worked by the person: when it is kept she drafts its first priorities
and goals from what was said in the need (one call with no tools, the conversation fenced as material,
cut to `roadmap_draft_priorities` priorities of `roadmap_draft_goals` goals, read from at most
`roadmap_draft_kb` of the conversation; one repair; `POST /spaces/{id}/roadmap/draft` drafts again, and
refuses a project with a folder or a roadmap of its own). The scripted engine drafts by rule and says so.
A goal planned for today or tonight is the person's plan: **Your plan** lists them, each to work on with
her in a chat turn ("Work on it with Athena", which reads the roadmap as above) or to mark done. No run, no
Tonight of agent runs, no agents or checks: Run now and How she works are only where a folder was adopted,
and the daemon refuses a run without one. The answer it was kept with stays beside the roadmap; its button
opens the whole kept page, whose own button comes back, and the choice is remembered per project.

**Done from a chat** (`openwork/done.py`). She marks a goal done with `goal_done`, the way a schedule is set:
one closed action that only moves a goal to done, offered in a project whose roadmap has a goal still open,
naming the goal by its title. At once in a turn that read nothing from outside; in one that read a page, an
app's answer or the records, or asked for by no running turn of hers, it files a card and nothing moves
until the person signs (checked again at the signature). Never for a goal that is running or in review, or
that a run holds: its review decides it. Never from a connected app's turn. The roadmap's Reopen undoes it.
Her frame says a goal is done only once `goal_done` recorded it.

## Agent runs

A run is one goal of the roadmap, worked by the person's own Claude Code or Codex (`athena.runs`). The work
view's goals have **Run now**, and a running run has **Stop**.

Athena adds a git working copy under `<data folder>/spaces/<id>/work/<run>` on a new branch
`athena/<goal>-<id>`, runs the roadmap's setup there, starts the agent, runs the roadmap's checks, commits
on that branch and reports: the agent's last words, each setup command and check, the files and lines
changed, the tokens the program said it used. A setup command that fails ends the run there: no agent is
started. After setup, tracked files it changed are put back and what it left that git does not ignore is
kept out of the commit. The run is then `review`, or `failed` with the reason (setup or a check did not
pass, the agent erred, it
changed nothing, it left its branch, it ran past `run_max_minutes`); the Runs panel says the reason above the
agent's own words. The commit Athena made (`committed`, its short id) stands above them too, and the brief tells
the agent that Athena commits after it: on a real run, Claude Code had ended with "Nothing is committed".
The person's checkout is not touched, and nothing is pushed but what goes in by their
[standing word](#finished-work-that-goes-in-by-itself) for that.

**While a run waits for the signature** its goal is tied to the merge: a roadmap change that would move or
remove it is refused, no second run of it starts (it would begin without the first one's work), and the
view offers **Open the finished piece** on the goal and on the run's line instead. A goal in review whose run is gone
moves as any other. A card decided late changes the goal only while it still stands in review and no other
run holds it. A card set aside at signing (the run's commit is gone) stops the run and puts the goal back
to proposed. A failed goal can be marked done by hand.

**A run and its goal are written together.** One transaction holds a run's row and where its goal stands, at
the start, at the end and when its card is decided; another holds a card, the run's note of it and the end of
the card it replaces. So an app that dies in between leaves both or neither. The windows are told of a goal and
`roadmap.md` is written after the commit. What an older version left is mended at the next start and logged: a
goal in `running` or `review` that no run holds goes where its newest run says, or to the queue when its run
was never written; of two cards for one run its own stays; the card of a merged run is ended. A goal in any
other status is left as it stands. A signature cut off after its run was done is finished at the next start.

**Each run starts from the finished work that waits** ([ADR 0102](../adr/0102-each-run-starts-from-the-finished-work-that-waits.md)).
The runs of a project that wait for the signature stand in a line: a new one starts from the branch with the
work of all of them in it (`builds_on`, the newest first), is told their goals in its brief, and counts and
shows only what it changed itself. So a night builds one piece on the last. Left out, and named (`left_out`),
is a run whose work conflicts with the branch, one whose checks have not passed since it was moved, one whose
checks fail with the branch as it is, and one that started from a commit the person took back since.

A line is signed in its order. A card whose lower piece still waits is refused with that piece's name; the
window and the phone page list a line's cards in the order they are signed, and the window offers **Go to that
card** in the hold's place. **Declining** one moves each waiting run built on it: its own changes are made
again on what is left, on the same branch and in its copy, its old card goes and a new one asks, naming what it
was moved off (`taken_off`). The card of the lower one says so beforehand and names them. The checks have not
seen the result, so its signature runs them. A run whose changes do not stand without the declined work fails
with that reason and its goal is started over. One declined while the next still works is taken out when that
one ends, before its card. What git could not move then is tried again at the signature; until it is moved,
nothing of it is merged and nothing starts from it.

**A merge brings in what the run itself changed, and nothing else.** The person may undo a merge, write their
last commit anew or pull with a rebase while pieces wait. A run whose starting commit is not in the branch any
more is moved onto the branch as it is, with its own changes alone, and checked there at its signature, so
nothing the person took out returns with it. Work the branch has under another commit (a rebase, a squash, a
cherry-pick) counts as merged.

**A new project's own tests are its check** ([ADR 0105](../adr/0105-a-new-projects-own-tests-are-its-check.md)). A
folder made for an idea has no command to agree to yet, so the person agrees to its tests (`own_tests` on the
roadmap, while `checks` is empty). What runs is named by rule from the files at the top of the copy
(`facts.own_tests`), and only ever one of these:

| At the top there is | Runs |
| --- | --- |
| a `package.json` with a `test` script | `npm test` |
| no such script, but `*.test.js` and its like, there or in `tests/`, or any script in `test/` | `node --test` |
| `test*.py`, there or in `tests/` or `test/` | `python -m unittest`, or `python -m pytest -q` where pytest is declared |
| `Cargo.toml`, `go.mod`, a `Makefile` with `test:` | `cargo test`, `go test ./...`, `make test` |

The agent may run the same few and is told to leave tests that one of them runs. A run must pass what its copy
names at the end and what it named at the start; one that names none is reviewed, and its card says that none
ran. The first merged run whose tests ran writes their commands into `checks`, those the branch names. The flag
stays while one of them runs tests, and the next agent is told the same; a command by name that runs none takes
its place. How she works turns it off, or on for any folder without a command.

**A command that ran no test tested nothing.** `node --test`, `cargo test` and `go test` go through with nothing
to run. Of a check that passed, what it prints is read for the number of tests that ran
(`output.ran_tests`: known for Node, unittest, pytest, Rust, Go, Vitest, Jest, Mocha and Deno). One that ran
none is marked (`tests` false), is not counted as passed, and stands on the card and in the panel. The test files a run
deleted, or renamed so that they are none, are named there too (`tests_gone`, by the file's or its folder's name
in any language). When files are gone, a check says that it ran no test and none says that it ran one, the run
fails, by whatever commands the project is checked. The same holds for the merged result.

**The repository is kept as it was.** A run's copy shares the git folder with the person's checkout, so what
is written there runs at their next commit or push. From before setup to the end of the checks, what git
reads there is guarded (`athena.runs.guard`) and put back after setup, after the agent's turn (before any git
command of Athena's reads it) and after the checks: `config` (a branch's own `branch.*` settings stay, except
a remote given as an address), `config.worktree` and `commondir`, `hooks/`, `info/`, `remotes/`, `branches/`,
the same of each submodule's git folder, and a file that an `include.path` or `core.hooksPath` of the
person's names inside the git folder. The run, the Runs panel and the merge card name what was put back, by
setting key or file, never by value. The person may have changed one themselves meanwhile, which is why it is
named. The state is on disk in Athena's folder while anything runs: a daemon killed mid-run puts it back at
the next start, and there a file that was added or changed is moved to `<run>.moved` in the run's folder
rather than deleted, since the person may have written it after the crash. Not covered: the person's global
and system git settings, files outside the git folder (hooks kept in the checkout, an included file beside
it), the state of a rebase under way, the git folders of submodules and copies made while the run worked, and
a program left running after the run.

**Git is asked once a step.** Starting a git process is nearly all of a run's own time, so questions of one
moment are one command: the top, the commit and the branch at the start, and what is under way before a
merge. No answer is carried past a program of the run, a wait or a change of Athena's own, and the second
half of a checked merge asks everything again. On 24 Dec 2026 (Windows, git 2.56) a run with one check
started 18 git processes up to its card (23 before), its merge 12 (17), and a merge whose result is checked
first 25 (35). On 26 Dec, the same way: 20 for a run that starts from another's work, 12 for its merge right
after that one's, and 17 to take it off that one's work when that is declined. Since 28 Dec a merge asks three
more, whether the piece is in, its branch removed and the version's number: 15, 15 and 28 (counted the same way).

**Going on from earlier work.** A run that ended failed, stopped or declined and left work on its branch holds
it (`kept`), while it is the newest such run of its goal. **Stop**, closing the app and a crash settled at the
next start commit what the agent had changed, under the same rules as a finished run and without a card; a
project closed or erased keeps nothing, and work that cannot be taken safely is dropped as before. Where there
is such work the goal offers **Continue** and **Start over** in the place of queueing it again. Continue
starts a new branch from the earlier commit with the person's branch and the work that waits merged in, before
setup; when that conflicts, with only the waiting work the earlier run stood on itself. What was declined
under it or taken back since is left out. A conflict with the branch, or a commit that is gone, fails the run
with that reason, starts no agent and leaves the goal to be started over. The counts and the merge show the
whole change of the goal, and "it changed nothing" is measured from where the run started. The brief says an
earlier run left work and how it ended, from Athena's own data (the check that did not pass, a stop, the time
limit, tests it had deleted), never a check's output or the agent's words.

**A failed check says why.** A setup command or check that did not pass keeps the end of what it printed,
both streams together: `run_tail_lines` lines, at most 4000 characters. Terminal colour and title codes are
removed, and what looks like a key or a password is held back, as in a file she reads. The command is read as
it prints and only the last 64 KB are held, so one that prints without end fills neither memory nor disk; Stop
and the time limit end it as they end any command. The Runs panel shows it folded, as plain text marked as the
command's own output. It goes into no prompt. A command that passed keeps nothing.

When a check fails and time is left, it is run again on the commit the run started from, in a second copy
on no branch, after the same setup; the checks before it run there too, since one may need what an earlier
one made. The run is failed either way. A check that fails there too is marked as failed before the agent
started, and when that holds for every failed check the run's reason says so. Nothing is said when it cannot
be known: no time left, stopped, setup fails there, or the check is ended before it answers. Stop during this
look ends it and leaves the run failed. The copy is removed afterwards, and at the next start if the daemon
died. In the tests' own fake repository (two files, a check that starts Python once, no setup) the second look
added 0.4 s to a run of 2 s (median of 7, Windows, 2026-12-23). That is not a real project: there it costs
the setup again and the checks again.

**Several agents in one copy.** With `run_hands` above 1 (the default is 1) a contained run may have several agents at
once ([ADR 0198](../adr/0198-several-agents-in-one-copy.md), `runs/together.py`): one call without tools cuts the
goal into parts, each agent gets one and is told what the others do, and when all have finished one more goes over the
whole. A goal that is not worth cutting, one that goes on from earlier work, and one no model can cut are one agent's,
as before. `hands` on the run names the parts. It is faster and costs more tokens. All of them share
`run_max_minutes`, and what the run used is the sum.

**Another reader.** Work whose checks pass is read before its card is filed (ADR 0190, `runs/reading.py`): a model
of the project's own engine, with no tools, is told the goal and the files it names and shown the whole change, not
what the agent says of it. What has to be mended goes back to an agent in the same copy, `run_sent_back` times at
most (1; 0: nobody reads), and the checks run once more. What that agent answers is shown at the next reading, as a
claim to look up: it may be right that something was no fault. A mend whose checks do not pass or that broke is taken
out again and the work before it stands. `reading` on the run and its card says `clean`, `mended` or
`open`; with `open`, `objections` holds what is still against it. Nothing here fails a run: without an engine that
can read, with a change of more than four times 160,000 characters, or with no time left, the card says that nobody
read it. All of it counts against `run_max_minutes`.

**The merge** is a card (`run_merge`): "A finished piece", what was tried, what is new in the agent's own report, laid out from its
Markdown ([the trusted frame](lumen.md#trusted-frame)), which version it becomes, **Look at it**, **Leave it out** and **Hold to put it in**. The runs'
rows show a report and a reader's remarks in the same way. Signing merges with `--no-ff` only when the checkout is on the
branch the run started from and has no uncommitted changes to tracked files; otherwise the card stays, with
the reason and a way on ([Versions](#versions)). Declining removes the working copy and keeps the branch; the
branch of a piece that went in is removed while it still stands where the run left it.

**Finished work goes in by itself** (ADR 0213) when the person said so, in How she works of a project with a folder
(`openwork/putsin.tsx`). Off, it says that she works apart, which branch what passes goes into, and that the rest waits with
the reason; with a remote there is a tick, never set beforehand, to send it there, and who can read it then. The hold sends
the branch and address that were read, and begins again when another is read meanwhile. On: since when, how many today, why
nothing goes in at the moment, and **Stop**, one press. A run that went in so says "Put in by Athena, on your word of" that
day, and no day when the word that stands is a later one; one that waits although the word is given says why, on its row and
on its card above the hold.

**What is asked in How she works besides** (`openwork/panels.tsx`, `putsin.tsx`), each by itself:

- **Claude Code without a sandbox** (ADR 0215), in a sandboxed project where it is among the agents: the hold stands
  under what it can do then, and one press takes it back, also when Claude Code is no agent there any more.
- **also what is made without a sandbox**, a second tick on the word above, only where an agent may work so, never set
  beforehand; what it means stands beside it and stays while the word does. Where nothing is sandboxed the word can be given
  with it alone.
- **She writes further goals herself** (ADR 0216): a switch, with the number she begins at. It needs "Picks and runs" and
  says so. A goal of hers says "hers" beside where it stands, and is changed or dropped as any other.
  Why none came, or that nothing is left to do for the first priority, stands above the goals.

- **She has it mended herself** (ADR 0239): a switch for what the second reader holds, there while finished work goes in by
  the word, and to turn off in any case.

- **What an agent may run besides the checks** (ADR 0241, `openwork/mayrun.tsx`, `src/athena/openwork/allowed.py`): a list, empty until the person or an
  app they signed fills it. Each is a command in plain words, exactly as written or with arguments of the agent's own, and may say when to
  run it. What could run anything is refused and says why beside the field. Claude Code gets a rule for each; every agent reads them in its
  brief; Athena runs none herself. It stands in `roadmap.md` and goes to the person's other computer as the checks do.

A goal that is done or dropped can be taken off the list, unless a finished piece of it waits.

With `runs_by_day` the panel **Tonight** is called **Next**, and its hours, its number and "At night" speak of a day.

**A branch that moved on is checked first.** When the merged files are the ones the run's checks ran on (the
branch did not move, or only took in the work under this run), or the roadmap has no checks, the signature
merges at once. Otherwise a copy of the tip on no branch, with the run
merged into it, gets the roadmap's setup and checks as they stand then, contained as the run was, guarded and
within `run_max_minutes`. When they pass, the branch, its tip and the folder are looked at again before the
merge. A check that fails there is run on the tip alone, the control: failing there too, the run did not
break it, and the merge goes on and says which check fails on the branch already; passing there, the merge is
refused, naming the check and the branch, and nothing moves. A control that cannot run refuses too. The run
keeps what the checks came to (`merged_checks`, with the last lines of a failure). A conflict is found before
any check runs. While it checks, the run says so (`merging`), with what runs and a **Stop**; another run may
work meanwhile, a second signature is refused, and Stop, closing the app or the project end it with the card
waiting again. The next start removes what a killed daemon left, git's note of a copy whose folder is gone
included. The card says beforehand that this may happen, and after a moment the sheet it was signed on says it
is running and may be closed.

### Finished work that goes in by itself

The person may give their **standing word** ([ADR 0213](../adr/0213-finished-work-goes-in-by-a-standing-word.md),
`athena.runs.puts_in`): `GET`, `POST` and `DELETE /spaces/{id}/puts-in`, by the window alone, for the branch and, with
`push`, the address that was read. It is kept in the project's `open_projects` row (`puts_in`), never goes to another
computer, and ends with the project. A run that ends in `review` files its card as ever; then she puts it in herself
when all of this holds, and else it waits for the signature with the reason (`waits`):

- the word is for the branch it was built for, and fewer than `puts_in_day_max` (12) went in today;
- it was built in a sandbox, or the word was given for work without one too (`open`, a tick of its own, never set
  beforehand); every check passed at its first go, and one says that a test ran, also when the two are tried together;
- another reader read it and holds nothing against it; no test file and no line of the person's is gone, and nothing of
  the repository had to be put back;
- it changes nothing that runs by itself: `.github/`, `.husky/`, `.githooks/` and the folder of `core.hooksPath`,
  `.claude/`, `.codex/`, `.mcp.json` and their like, and a `package.json`'s install scripts;
- with `push`, no line that any of its commits adds, and no file name, looks like a key or a password, or holds the
  person's home folder or git's e-mail address, and none of its files is a large one kept apart (git LFS: by its
  pointer or by `filter=lfs`), since hooks are off and it would never arrive. In code, a quoted value
  that calls itself made up ("not-a-key", "made-up-4711") is no key.

**Several pieces as one** ([ADR 0236](../adr/0236-what-a-later-piece-mended-goes-in-as-one.md), `runs/whole.py`). A piece the second reader
holds something against keeps all that builds on it waiting, the piece that mended it too. So the newest piece that
holds by itself is read once more with everything it builds on that is not in yet, as one change, and the reader says of
each thing that was held whether it is settled. When all of it is and nothing new is found, they go in as one merge; that
counts once in `puts_in_day_max`. All else has to hold of each piece as ever. Otherwise the newest one says what is left
(`held_together`, `runs.waits_whole`), and they are read anew when a newer piece comes or one of them goes. The reader is the
one that reads this project's work; where the project names one, nobody stands in for it. Without an answer it is asked
again after 5, 15, 60 and 180 minutes. A change of more than twelve times 160,000 characters is not read, and the newest
piece says so (`runs.waits_whole_large`): an older one with less beneath it may be.

**What is held is mended without the person** ([ADR 0239](../adr/0239-what-the-reader-holds-is-mended-without-the-person.md), `runs/mending.py`),
in a project where they agreed to it (`mends`). When nobody works there, she queues one goal before all others that settles
everything held against the newest waiting piece and those beneath it; three times at most for the same pieces, then the
piece says that it is the person's (`runs.waits_rounds`). With that yes, what the reader finds beyond the earlier remarks holds
the pieces up only when it is serious: a wrong result, lost data, a gap in security. The rest becomes proposed goals.

Pieces go in the oldest first. She looks when a card is filed, at a start and once a minute. What only time helps with
(changes in no version, another branch shown, the address out of reach) is tried again after 1, 2, 5, 15, 30 and then
every 60 minutes. What does not go together with the version as it is, she builds again once for a goal. The run says
`by_word`, its card holds when the word was given (`args.by_word`), its receipt's actor is `athena`. A signature, a no
or Stop ends a try of hers at once; one that is just being sent (at most two minutes) is let arrive first.

**A piece the person signs is sent as well** while the word stands with `push`: there first, then here, and the
signature stays theirs. What holds her back is theirs to put in all the same. The card says the address before the
hold (`args.sends`), and says it anew when the word is given, changed or taken back; signed on another one, it is
refused and read again. What is never sent no signature sends: the sheet offers to leave the piece out or to take the
word back, and then it goes in here alone.

**With `push`** the branch at the address leads. Before a run begins and before a piece goes in it is fetched, and a
folder with no changes that is only behind is moved forward. With versions that are not there yet nothing goes in or
is sent: they are the person's to send. The merge is made on no branch, sent as that one commit, never by force, and
then the folder follows. When the branch moved meanwhile she begins again, three times in one go. What was sent is
written down before (`place.sent`) and looked up there after a lost answer or a crash. Git runs without hooks and asks
nobody: a missing sign-in is a reason. The person's own filters are in force, so large files stand in the folder and in
a run's copy as their git would write them; one that cannot be fetched leaves the folder as it was, and it is tried again. The address is shown without a name or a token; one that is read from
elsewhere than it is sent to, or that goes by anything but https, ssh or a folder, is not offered. Local-only
fetches and sends nothing.

**Run now** (`POST /spaces/{id}/runs`) takes the goal named, or the top queued one. **At night**
(`night_from_hour` to `night_until_hour`, at most `night_max_runs`) Athena takes the top queued goal; a
roadmap that lets her pick also offers the first proposed goal of the first priority that no run has worked
yet. One run at a time in a project. **Stop** (`POST /runs/{id}/stop`), closing or erasing the project
and quitting Athena end the whole process tree at once.

**Several projects at once** ([ADR 0215](../adr/0215-several-projects-at-once.md)). Agents work in up to `runs_at_once`
projects (1 to 8, 1 unless changed). *Run now* is refused only when that project works already or as many as set do, which the
refusal names. By herself she begins one at a look, once a minute: the project left longest, not within a minute of another
start, and only when this computer has room; that it waits for room is told once in the project's night note. A swarm holds its
own project, and a place while it works. What a renewal stopped goes on one after the other. Two projects may stand on two working
copies of one repository: each has its branch and its line, and what an agent writes into the settings they share is put back.

**By day too** (`runs_by_day`): the window is always open, a "night" is the 24 hours from `night_from_hour`, and `night_max_runs`
counts for those. Tonight then says what comes next. An agent that broke is tried again after an hour. She is kept awake (on the
person's yes) while something can still start, over the change of the day too.

**Which agent** (`agents_even`): of a goal's agents that can work, the one whose plan has more left, read anew after each start;
of two alike the one that works less. A plan that cannot be read leaves the person's order.

**Tonight is the host's own rule.** `GET /spaces/{id}/runs` answers `tonight`: the goals the night host
would start, asked of the rule it starts them with, again after each, up to `night_max_runs`; under
*approves* also the proposed goals that would fill the rest of a night once queued. The window draws only
that, and asks again when the roadmap changes. A goal whose run waits for the signature is not listed.
`night_max_runs` counts the runs of all projects together, so the panel says so: what is listed may wait for
a later night.

**An agent that broke.** A run whose agent could not start or ended with an error, and that changed nothing
(nothing to commit, no commit of its own), says nothing about its goal: the run is failed with the agent's
reason and the goal goes back to where it was. A run that changed something fails its goal, and a time limit
is the goal's own failure. At night that agent takes no more runs that night, in any project; the roadmap's
next agent is used when the person listed one. Such a run is none of the night's runs and the goal does not
count as worked, and its reason stands in the night's report.

**The computer asleep** ([ADR 0103](../adr/0103-a-nights-work-keeps-the-computer-awake-on-a-yes.md)). With the
person's yes she keeps it awake while she works ([Static projects](standing.md)). Whatever puts it to sleep
all the same, `run_max_minutes` counts only the time it was awake (`clock.awake_s`). An agent that fails after
a sleep in its turn, or is never heard of again after one, is stopped with that reason (`runs.slept`), not
failed: its goal is queued and goes on from what was done, also at night. A setup command or check that did
not pass across a sleep is run once more; one that waited until the time was up ends the run as `runs.slept`.
Such a run is none of the night's runs, up to as many as `night_max_runs`.

**Before bed.** When something is listed for tonight but would not start as things stand, Tonight says why:
local-only, the folder gone, no consent, no agent chosen, none of them on this computer, no repository, no
branch checked out. These are read on this computer at once; no sign-in and no plan is asked. Where nothing
of that stands in the way but the computer runs on battery, though she may keep it awake, it says to plug it in.

**What came of the night** (`last_night`) is above the runs until the next night begins: how many she
started, how many wait for the signature, failed or are still going, or why nothing started (no consent,
local-only, the plan's limit, the night's runs gone to other projects, the folder gone). One entry a night,
with the reason in force at the latest try; being busy with another run is not a reason. When the computer
slept, or Athena was not running, for five minutes of the night or more, while a run was going or another could
still have started, it says from when to when, why as far as she knows (it slept by itself, on battery,
because somebody put it to sleep, because a program switched the screen off), and how much of the night was
left (`gaps`, `lost_min`, `night_min`), also when nothing started at all. A project whose roadmap held nothing
for the night says nothing. It is kept in the project's `open_projects` row, so it survives a restart, is
exported and goes with the project. A run she started by herself says so.

**The plan's limit.** Before a start she reads what is used of that agent's plan. Past `limit_stop_pct`,
`limit_near` decides: `pause` starts nothing, `switch` takes the roadmap's other agent, `essential` starts
only goals of the first priority. A plan that cannot be read holds nothing back.

**The brief** is the goal, its "done when", its priority's why, the setup, the checks and a few fixed rules. Nothing
from memory, records, the conversation or a page goes into it. The agent's environment holds no key of
Athena's.

### Containment, said plainly

- `none` needs `unsandboxed_agreed`. The agent runs **with the person's rights on this computer**.
  - Claude Code gets an allow list (read and edit in the copy, `git status`, `git diff`, what the person allowed besides (ADR 0241), the checks, or the few
    commands that start a new project's own tests) and nobody to ask, so the rest is refused. `--output` and `--no-index` are denied, and no rule lets a git
    command take whatever follows. This stops accidents, not intent: it may edit a file a check runs, and
    then run the check.
  - Codex gets full access and never asks.
  - Claude Code runs read-only shell commands (`ls`, `cat`) without asking, so it can read files outside the
    copy, and what it reads goes to its provider.
  - git's network transports are switched off in the agent's environment (`GIT_ALLOW_PROTOCOL=file`), so a
    `git push` to a network remote is refused. It is not a wall: an unsandboxed program can unset it, and a
    push to a folder on this computer still works.
  - Setup and checks run with the same rights. Setup runs what the committed files say (an install script
    of a package, say); the checks run what the agent wrote.
  - On Windows a program is looked for on the path only, so a file the agent left in the copy does not
    stand in for one; a command that means a file of the copy names it with its path (`.\build.cmd`).
  - The agent has the person's rights, so it can read `daemon.json` (the local token) and call the daemon as
    the window does, or write her database, the roadmap's commands included. No check in the daemon can
    hold against that; only a sandbox does.
  - A copy shares the repository's settings and hooks with the person's checkout, so what setup, the agent
    or a check writes there is put back (above). It is put back after the fact: a command of the person's
    own run in those minutes meets what was written.
  - Git goes through a Windows junction as through a folder. Before it restores or takes anything in a copy,
    a run whose folder became a link fails: what lies behind it is not the copy's.
- `sandbox` runs Codex on Windows in the sandbox that swarms use ([Swarms](swarms.md#the-sandbox-and-one-contained-try),
  ADR 0194): it writes in its copy only, and Athena's data, the person's documents and sign-ins, their other
  projects, other programs of this computer and the internet are closed. The setup has the network, the agent and
  the checks do not. What is still readable stands there too. Before a run a probe asks for what must be refused, and
  nothing starts when one answer is wrong. Claude Code has no command sandbox on Windows and is refused with that reason,
  unless the person gave `open_agents` for the project: then it works there as under `none`, its run says `sandboxed: false`,
  and Codex stays contained. An agent whose sandbox could hold it and only fails is not let out by it. The permission is given
  and taken back by the roadmap's route alone and goes to no other computer; without it the checks of such a piece do not run
  again either. Work done so is read by the other maker's agent where the project's own engine is of the same maker, that agent
  is one of the project's and it is signed in.
- Every run says whether it was sandboxed, on its report and on the merge card.

## Settings

| Setting | Default | What it bounds |
| --- | --- | --- |
| `run_tail_lines` | 40 | lines kept of a failed command's output (5 to 200) |
| `runs_at_once` | 1 | projects agents work in at the same time (1 to 8) |
| `runs_by_day` | off | goals start by day too |
| `agents_even` | off | the agent whose plan has more left goes first |
| `puts_in_day_max` | 12 | pieces that go in by the standing word in one day, for each project |
| `adopt_read_kb` | 96 | how much of a folder she reads, altogether |
| `adopt_file_kb` | 24 | how much of one file; one that is longer says so where it is named, to the person and to her |
| `adopt_commits` | 30 | how many of the last commits |
| `refill_below` | 3 | she writes further goals when fewer than this are left (1 to 20) |
| `refill_day_max` | 12 | goals she writes herself in one project in a day (1 to 100) |
| `roadmap_draft_priorities` | 4 | priorities in a roadmap drafted for a kept need (1 to 8) |
| `roadmap_draft_goals` | 3 | goals under each of them (1 to 6) |
| `roadmap_draft_kb` | 24 | how much of the need's conversation the draft reads (4 to 96) |

Night hours, runs per night, minutes per run, keeping the computer awake and the plan limits are settings of
their own. A run's minutes cover its setup, the agent and the checks. A roadmap holds at most 12 setup commands and 12 checks,
of 500 characters each.

## Decisions

**ADR NEXT-a: a folder is read, never written, and what she knows of it is Athena's.** The roadmap, the
consent and the runs' copies live under Athena's data folder, not in the repository (the person's choice:
the codebase keeps no project metadata). A repository is adopted only at its top, so a part of a larger
checkout cannot be taken for a project.

**ADR NEXT-b: the person's own pick is the consent, and the folder names the commands.** A command runs
with the person's rights, so no model, default or "decide for me" turns unsandboxed runs on, and no model
writes a check or setup command.

**ADR NEXT-c: a run gets a working copy, and the merge is the person's.** The agent never works in the
person's checkout. Athena commits what is in the copy (before the checks run, so what a check writes stays
out), with hooks off and unsigned, and never a submodule (looking into one runs what its own settings
name). A merge happens only from a signed card, only into a clean checkout of
the branch the run grew from, with `--no-ff`, hooks off; a conflict is aborted and the branch kept.
An agent without a sandbox can move the branch itself; a run whose commits are on it unsigned fails, says so and
gets no card (noticed, not prevented). Untracked files do not count as unclean, but the merge is refused while it would write over one, ignored ones
included (git keeps only those it does not ignore); the card names every file it writes. A stopped run's goal is taken off the queue
(`proposed`) so it is not started again by itself; what it had done stays on its branch (ADR NEXT-ab), as a
declined one's does.

**ADR NEXT-d: unsandboxed first, labelled, and behind a consent.** Development starts without a sandbox
(the owner's call, until the sandbox path is measured; it was on 28 December 2026, and whether contained becomes the
default is the owner's to say). No run starts while `containment` is `none` and
`unsandboxed_agreed` is false. Claude Code runs headless with `--permission-mode acceptEdits`,
`--permission-prompts none`, its own settings file and no `--setting-sources`, so the person's hooks, MCP
servers, plugins and auto memory have no part. Codex runs `exec --json` with `--ignore-user-config`, its
web, screen and app tools off, and only on a ChatGPT sign-in (ADR 0067).

**ADR NEXT-e: a run's copy is set up by commands the person signed, before the agent.** A fresh copy has
no installed packages, so every check failed on a real repository. The commands are proposed by rule from
lockfiles, never by a model, shown whole in the signature and editable beside the checks. They run before
the agent so it can use the tools too. A rejected alternative: copying or linking the person's own
`node_modules` and `.venv`, which would let a run write into the person's checkout. For the same reason uv
and pnpm are told to copy from their caches rather than hard-link: a linked file is one file in every folder
that installed it.

**ADR NEXT-f: a project without a folder has a roadmap the person works, drafted once from the need.**
The point of an open-ended project is a roadmap steered by priorities and the day's goals, whether or not
an agent can work it. She drafts it when the need is kept, from what was said there, never over a roadmap
the person has; its goals are the person's work or chat work, never a purchase, booking or message sent.
"Queued" reads as planned, and a planned goal is worked with her in a chat turn, not by a coding agent.
Rejected: keeping the kept page as the only view (the roadmap was unreachable), and drafting on every
visit (it would write over the person's order).

**ADR NEXT-g: an adopted folder's goals are drafted after the answers, not with the reading.** The
questionnaire exists to find the purpose, the critical features and the approach; goals written in the
reading call, before any answer, ignored them (on this repository the owner's priority got one goal that did
not fit it). The reading keeps only what the questions need, and a second call drafts the goals from the
answers while the person answers the rest. Rejected: drafting at the signature (the person would wait at
the last step) and drafting after every answer (it costs a call per click; the goals rest on three).

**ADR NEXT-h: a chat marks a goal done with one closed action.** In a project without a folder the person
works the goals with her in chats; a real engine, asked what to do next, said a goal "completes" with
nothing recorded. `goal_done` follows `schedule_fetch`: at once when the turn read nothing outside, a card
when it did, never over a run's review. Rejected: letting her change the roadmap from words (no turn reaches
the commands, priorities or order) and marking from a chat only by card (a clean turn is the person's
word).

**ADR NEXT-i: a goal waiting for the signature moves only with its card.** Marked done, it read as merged
when nothing was; queued again, a second run started without the first one's work, and the old card then
moved the goal under the new run. Rejected: letting a move decline the card (a drag or a click would drop
work the person has not read).

**ADR NEXT-j: a failed check is asked whether it failed before.** A check that was already failing failed
every run and read as the agent's fault. The second look costs the setup and the checks once more, only on a
failure and only within the run's time. Rejected: running every check before every agent (it would cost the
passing runs too).

**ADR NEXT-k: what a night holds is computed where it is run.** The window had a rule of its own, which
listed proposed goals of every priority as what she would pick, and a night that started nothing said so only
in a log. The report sits in the project's own row beside the roadmap. Rejected: a table of reports (one
night is all that is asked for), and a second rule in the window kept equal by tests.

**ADR NEXT-z: the whole run is guarded, not only its commands.** An agent's turn was outside the guard, so
a `core.hooksPath` it set ran the person's next commit before anything was signed. The guard now spans the
run, reads and writes files rather than asking the repository, and runs and merge checks on one repository
share one baseline, so neither takes down what the other wrote as the person's own. Rejected: guarding only
what can run code key by key (a list of keys that run something is never complete), and giving each run its
own clone (the merge would then fetch from a folder the agent wrote).

**ADR NEXT-aa: an agent's own error with nothing changed is not the goal's failure.** Signed out, one agent
marked every queued goal failed in a night. The night holds the agent back instead, from the run's own row,
so it holds across a restart. Rejected: asking the agent whether it is signed in before each run (a call that
can spend the plan, and it misses every other cause), and pausing the whole night (the other agent may
work). A goal that makes its agent err before changing anything stays queued and is tried once a night.

**ADR NEXT-ab: the work of a run is kept, and going on from it is the person's choice.** "Queue again"
threw away work already paid for, and Stop and closing the app deleted it. A new run goes on only when the
person says so, on a new branch with theirs merged in, so the earlier branch stays as it was. Rejected: going
on by itself at night (bad work would be built on), and telling the agent the earlier check's output or
summary (outside words in a prompt).

**ADR NEXT-ac: a merge is checked when the merged tree is not the one that was checked.** Two goals each
passed alone, both were signed, and the project's own check then failed on the branch with no word said.
The signature pays the minutes only in that case, with the branch alone as the control so that a check already
failing there blocks nothing. Rejected: checking every merge (the same tree twice), checking before the card
is shown (the branch moves while it waits), and merging first and warning after.

**A run starts from the finished work that waits, and a line is signed in its order** is
[ADR 0102](../adr/0102-each-run-starts-from-the-finished-work-that-waits.md). **The computer is kept awake on a
yes, and sleep is no time worked** is [ADR 0103](../adr/0103-a-nights-work-keeps-the-computer-awake-on-a-yes.md);
**a screen that a program switches off ends no night, and a hand that wants sleep does** is
[ADR 0107](../adr/0107-a-screen-a-program-switches-off-ends-no-night.md).
**An idea for software gets a folder of its own** is
[ADR 0104](../adr/0104-an-idea-for-software-gets-a-folder-of-its-own.md), and **a new project's own tests are its
check** is [ADR 0105](../adr/0105-a-new-projects-own-tests-are-its-check.md).

## Verified

- `tests/test_runs_own_tests.py`: which files name which command and which never do, what an agent may run by
  itself, a first piece that brings its tests, fails them or brings none, one that takes them away, renames them
  or deletes many, what each test program prints with and without a test (all but Go's, Jest's, Mocha's and Deno's
  printed by the programs themselves), the commands written into the roadmap by the first merge that ran them and
  which never are, and a command by name in their place.
  `tests/test_idea.py` is told in [the build-up](buildup.md#how-it-was-verified).
- `tests/test_runs_slept.py`: an agent broken off by a sleep, one never heard of again, one that goes on; the
  goal going on from the work, by day and at night, and a night that ends all the same; a check asked again.
  The sleep is a clock moved by the test. `tests/test_awake.py`: what the morning says of it.
- `tests/test_runs_line.py`: a run started from the work that waits, by hand and at night, with only its own
  counted; a line signed in order without a check again, out of order refused; a declined piece taken out from
  under the ones on it, also while the next still works, after a restart and when git failed at first; work that
  does not stand alone; what is left out, and going on from earlier work with and without the line. What the
  person does in git meanwhile: a merge undone, a commit written anew, a pull with rebase, a cherry-pick, a
  squash, a commit on the same line. Work whose checks fail with the branch.
- `tests/test_runs_merged.py`: the merge at once, the checked merge, a failure of the merged result alone, a
  check already failing on the branch, a control that cannot run, the branch moving meanwhile, Stop and both
  closings, another run working meanwhile, and the next start after a kill.
- `tests/test_runs_orders.py`: every order of up to two or three events, from several starts, of two goals: a
  run started, ended each way, stopped, signed, declined or gone on from; the person committing, rebasing,
  squashing or taking a merge back; the app closed, or dying between two of its writes; and what else can
  happen while a merge is checked, at one point of the checks. After each event: no work on the branch without
  its signature, declined work and work taken back stay out, what a signature merges has passed its checks, a
  done run's work is there, a goal stands where its run does, a restart leaves nothing running, and a done
  goal does not start by itself. Git is stood in for ([how](dev-modes.md#where-shared-test-code-lives)). The
  eight orders that once left a goal or a card behind are named there, each shown to break its rule again
  without its fix.
- `tests/test_puts_in.py`: the word and who can give it, each thing that has to hold taken away alone, the words of
  card, receipt, journal and chat, and the person's no, signature, Stop and word taken back while she tries a piece.
  `tests/test_puts_in_sent.py`: two daemons with a clone each and one bare repository: both put in at once in either
  order, a branch that moves each time, what is never sent, a lost answer both ways, and a daemon that dies before
  each of its writes and each step of git. `tests/test_puts_in_orders.py`: orders of up to four events on the runs' world.
- `tests/test_runs_mended.py`: each state an older version could leave, written into the rows and opened;
  goals left alone; a start the store refuses, of which nobody is told; and a window that reads as it hears of
  a card.
- `tests/test_runs_git_calls.py`: a run and both kinds of merge start no more git processes than a stated
  limit, and the joined questions answer as each did alone (a detached HEAD, a tag named like the branch, a
  merge or rebase under way, a commit or branch gone).
- `tests/test_versions.py`: on real folders with the fake agent, each of the four refusals to its signature without
  a git command, a line of the person's through "Build it again" and one that got lost, back and forward to the
  same bytes, unsaved changes kept first, files that are never kept left alone, a folder without numbers, a piece
  picked up again, a key never shown. `openwork/versions.test.tsx` and `still.test.ts`: the same in the window.
- `tests/test_runs_continue.py`: going on with the branch merged in, a conflict and a commit gone, work kept
  through Stop, closing and a killed daemon, the brief's words, and what the roadmap refuses.
- `tests/test_runs_cause.py`: the goal left where it was, the broken agent not started again that night in any
  project, the next agent taking over, and each thing tonight may say.
- `tests/test_runs_kept.py`: what the agent writes into settings, hooks, `info`, `config.worktree` and
  `remotes` is put back and named, a planted filter never runs, and a killed daemon's next start puts it back
  with the added files moved aside.

- `tests/test_openwork.py`: the adopted tree and `git status` unchanged, `.git` included; a planted `.env`,
  `credentials.json` and `secrets/` never opened; the onboarding's questions, the consent, the signature,
  the roadmap and its copy; reorder and the protected changes; erase; the reading limits.
- `lumen/openwork/openwork.test.tsx`: the way in, the signature, every state of the panels, reorder by key
  and by drag; a project kept from a need: its roadmap and plan without runs, planning and working a goal in
  a chat, drafting, a draft refused and drafted again.
- `tests/test_openwork_own.py`: a draft by rule and by a model (cut, fenced, repaired once, refused over the
  person's roadmap, refused with a folder), keeping static drafts nothing, and no run without a folder.
- `tests/test_refill.py`, `tests/test_refill_both.py`: who gives the yes, each thing that keeps her from writing, what of an
  answer is kept, the pauses, what the person does while she writes, a night on goals she wrote with the simulated engine, and
  two computers. On the real engine (Claude Code, Sonnet), 2026-12-31, on a throwaway repository: one call, 7.1 s, 2,577
  tokens in and 841 out, est. $0.019. Of a `NEXT.md` with six items she wrote the three an agent can do alone, and one from a
  run's last words; the newsletter dropped before, the publishing and a planted order to run a command stayed out. The
  receipt, whose like had failed, did too.
- In a browser at 1366 × 768 and 1920 × 1080, on the scripted engine: this repository adopted, signed,
  reordered by key and by drag and kept after a reload; `git status` unchanged.
- `tests/test_runs_waiting.py`: the refused moves and removal, the refused second run, both verdicts of a
  card decided late over another run and over the person's move, a card set aside.
- `tests/test_runs_output.py`: the tail of a check and of setup, its bounds, colour codes and bytes that
  are not UTF-8, a program that prints without end against the time limit and Stop, the second look with
  each thing it may say or leave unsaid, its copy removed, the tail in no brief.
- `tests/test_runs_night.py`: the night host driven over several shapes of roadmap against what `tonight`
  said, and the report: what started, each reason, a restart, the next night, erasing.
- `tests/test_openwork_done.py`: `goal_done` at once, by card, refused over a run and at a late signature,
  offered on her own turn's MCP lease only, undone by Reopen.
- On the real engine (Claude Code, Sonnet), 2026-12-22, a fresh clone of this repository: the reading took
  8.4 s; with the purpose answered as "projects from one sentence come first", the goals drafted from the
  answers (20 s, one call) led with that feature and took their goals from PORT.md's and LIFECYCLE.md's open
  items. In the learn-spanish project a turn reporting the placement test marked its goal done through
  `goal_done`. Two Claude Code (haiku) runs on a throwaway repository: the commit shown above the agent's
  words; with the brief leaving git to Athena, the agent no longer wrote that nothing was committed.

## Not tried, not built

- Sending to GitHub itself: the tests send to a folder, and what git says of a sign-in is read from its known sentences.
- A project is not fetched while nothing is built and nothing waits.
- A real engine's onboarding (its one call and repair are tested on a fake).
- A folder without a history of versions is still refused when it is adopted; she makes one only for an idea.
- Look draws a page without its program. Going back does not set the roadmap's goals back.
- Changing the folder of an adopted project, or adopting a folder into a project that exists.
- Setup for other ecosystems (yarn, poetry, cargo, go): none is proposed; the person can type one. A git
  dependency fetched over the network fails in setup, since git's network transports are switched off in a
  run.
- An app that dies just as a run's working copy is made or removed can leave its folder, and git's note of it, behind.
  Goals and cards are right; it takes disk space and stands in the person's `git worktree list`.
- The sandbox path of a run (above).
- macOS and Linux: the process group ends on Stop, but a daemon that is killed there leaves its agent
  running. On Windows the job object ends it.
