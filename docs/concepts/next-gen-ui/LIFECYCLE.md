# Need lifecycle

How a need starts in Athena, how it stays, and how it grows. **Built on `port/integration`** (22 Dec 2026), walked end to
end with a scripted engine and fake agents; no chat engine of a real model has played it yet. Section 8 is
design only. The owner's decisions are of 22 Dec 2026. [FRAMEWORK.md](FRAMEWORK.md) still describes the build-up's questions and blueprint; this
page changes when they are asked.

## 1. Three ways a need lives

| Life | What it is | Between visits | How it ends |
|---|---|---|---|
| **Once** | A request answered on a page composed for it | Nothing runs | Forgotten after a while, or kept |
| **Static** | A project that waits: know-how, structure, an overview | Only what was scheduled, such as fetching offers | Closed by the person |
| **Open-ended** | A project with more work than time: software, games, research, business | Goals are worked on within the plan's limits | Closed by the person |

Every need starts as **once**. The person turns it into a project; Athena may offer to.

## 2. Answer first

- No questions to get through and no signature before the first answer.
- Her words, the plan of the page and its parts come at once, three threads: each part stands outlined in
  its place and fills in as it is built (ADR NEXT-e).
- The depth follows the question. A short question gets a short answer; a detailed one gets figures and
  panels. Drawing nothing but words is a valid result.
- While the answer is on screen, Athena thinks about what would shape it and asks beside it, up to three at a
  time. Each reply redraws the page. Skipping them is always possible.
- Where data is missing she answers anyway: assumed and simulated values are marked, and each gap offers a
  way to fill it (a file, pasted text, a connected source).
- A signature is asked only when she would read something that needs a grant, or act outside this computer.

## 3. The offer to keep

At most one offer under an answer: keep this as a static or an open-ended project, with the reason. Her
default reading: a one-off of hours gets no offer; an ongoing need of months is offered as open-ended;
anything else that will come back is offered as static. A model may judge otherwise. The person decides, and
can keep any need from the quiet list without an offer.

## 4. Forgetting

A need left alone sits in a quiet list, resumable, for a number of days the person sets (7 by default).
Nothing from it is written to Athena's memory. Then it is erased with its conversation, records and files;
"Forget now" does the same at once. What a paid key cost stays in the ledger.

## 5. Static projects

- **What wakes one:** the person, a schedule, a date that comes due.
- **A schedule** fetches from sites the person trusted, keeps what it found as records, and sends nothing.
- **The resting view** says what changed since the person was last here and what is due, above the project's
  overview.
- **With the window closed**, Athena stays in the tray and keeps her schedules. The first time a schedule is
  set she says so, and offers a Windows Task Scheduler entry as a backstop for when she has been quit. The
  entry goes with the schedule.

## 6. Open-ended projects

### Starting from a repository

The person points at a folder. Athena reads it (within a size limit, skipping files that hold secrets) and
asks: what it is for, which features are critical, how the work should be approached, which commands check
it, how much she may decide alone, which of the person's agents to use, and how runs are contained. The
answers make the first roadmap.

### Roadmap

Priorities in an order the person sets; under them, goals with a "done when". Athena holds the one true copy.
A readable copy sits in her data folder under the project. **Nothing is written into the codebase.**

### How much she decides

Agreed per project during onboarding:

| Level | At night she… |
|---|---|
| Priorities | picks goals from the top and runs them |
| Approval | proposes tonight's goals and waits |
| Written | runs only what the person queued |

### A run

One goal, one branch, in a working copy of its own in Athena's data folder. She runs the person's Claude Code
or Codex there, then the project's checks, commits on the branch and reports: what changed, what passed, what
it used. She never pushes. A merge is a card the person signs. A run can be stopped at once.

The run's brief holds only what the person and Athena wrote and what is in the repository; nothing fetched
from outside goes into it.

### Containment

A switch per project: **none** or **sandbox**. Runs start with none (the owner's choice, until the sandbox
path is measured). The person turns unsandboxed runs on once per project, and every run is labelled. Without
a sandbox a command, including the project's own tests, runs with the person's full rights and can reach
files outside the project. On native Windows Claude Code has no command sandbox; Codex has one, not yet tried
here.

### Limits

Runs read what is left of the person's plans. Near the line (a setting) she pauses; the person can choose
instead to switch agent, or to run essential goals only. Night hours, runs per night and minutes per run are
settings too.

## 7. Surfaces

No new page. A need, a resting project and a project's work view are compositions on the existing stage, from
the same report parts. What the person arranged stays where they put it.

## 8. Several computers (design only)

A run would name the computer it runs on. A paired computer would offer itself with its own limits and load;
the roadmap would stay on the person's main one. Not built in this round.

## 9. How we know it works

- Each kept [golden path](golden/index.html) states the offer expected of it.
- A few plain asks expect no offer and no panels, so drawing something is never free.
- This repository is adopted as an open-ended project and improved through Athena.

## Not in this round

The design-and-research starter for new apps and games, several computers, and messaging connectors.
