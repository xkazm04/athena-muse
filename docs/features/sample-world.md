# The sample world

For developers and for trying things: one command opens the real desktop window on a complete made-up life, so
that every page has something on it. It stands beside your own Athena and never touches your data (ADR 0209).

```
pnpm app:sample            # opens it; what you did in it last time is still there
pnpm app:sample fresh      # throws it away and makes it again, counted from today
pnpm app:sample browser    # the same in a browser, at the address it prints
pnpm app:sample plan       # says what would start, and starts nothing
```

Closing the window ends its daemon and its dev server. The first start compiles the shell, which takes minutes;
filling the folder takes seconds. If ports 8861 or 5861 are taken it says so and starts nothing.

## Whose life it is

Robin has a studio, Low Tide Visuals, with Martin and Lenka. It is the made-up month of [Home](home.md) with
more in it. Everything is invented, every project's name says "(simulated)", and the chip says Simulated.

| Page | What is there |
| --- | --- |
| Home, Projects, Athena | the month: ten open projects, one need that waits, what she keeps, her days, and a talk with her outside any project |
| Music channel | records, a report, a talk with cards left to sign, routines (the computer slept through runs, and the row says so for a day), apps, a file |
| Twins | one live in Music channel, with drafts that wait and a signed limit for a week; one paused in Papertrail; one being set up in Choir bookings |
| The studio's site | a night's work to sign, versions, two swarms, notes that agents left, an agent connected |
| Papertrail | delivered: the outcome, what next, and a playbook kept from it |
| Eva's exams | a page Athena wrote herself, with its days moved to today |
| Think lab, Setup | a design with a question open, a build-up at its first question, each with three simulated opinions; a folder of old projects looked over |
| Devices, Monitoring | four paired computers and a phone, a tablet that asks to be let in; five Claude plans, ChatGPT and Muse, an Anthropic key on each of five computers and one of OpenAI; an account added there is signed in by itself after 12 seconds, and no window opens |
| People, connected apps | friends, a shared project, an invitation each way; one app signed, one waiting |

## What it is made of

- `scripts/sample_world.py` fills a new folder, opens one it filled before, and refuses any other. Two folders
  filled at one moment hold the same life. What lives only in the process (the plans' programs, the other
  computers, the mail, the agents) is put back at every start.
- `scripts/sample_twins.py` is the made-up mail and notes and the three twins, made through the page's routes.
- `scripts/sample_walls.py` keeps your keys out and everything in: no variable that names a key or an engine, no
  connection past this computer, no program but `git` and `nvidia-smi`. What it refused stands in `walls.jsonl`
  in the sample's folder; in normal use there is no such file.
- `scripts/sample_providers.py` answers for Meta, Anthropic and OpenAI when a [key](keys.md) is tried: any that looks like
  one of theirs works, such as `sk-ant-sample-0000000001`, and one with `refused` or `offline` in it does not. The panel
  says "Simulated answer".
- `apps/desktop/scripts/app.mjs` opens the window as another app (`ai.athena.sample`), with a browser profile of
  its own that resolves no name but this computer's.

The folder is `athena-sample` in the system's temporary folder. Tauri also makes an empty folder named
`ai.athena.sample` among your local app data; nothing is written there.

For a picture of one page: `node scripts/look.mjs projects --life sample`. No tablet asks there, because its notice
stands over the corner of every page; `--life asking` is the same with the tablet.

## What it cannot do

- Nothing in it runs by itself: no routine fires and no night's work starts. Run now on a routine that reads a
  site finds none, for every address in it ends in `.example`; the twin's own routine does run.
- Her replies are the scripted engine's.
- Outside agents are connected for four hours from each start, the longest a connection lasts.
- It is as old as the day it was filled. After a week or so, start it fresh.

## Verified

`tests/test_sample_world.py` fills it and asks each page's routes for rows, opens it a second time, compares two
fillings, puts keys in the shell and looks for them, and reads what the walls refused.
`apps/desktop/src/lib/dev/app.test.ts` holds what the launcher starts. On 30 December 2026 it was opened with
`pnpm app:sample` on Windows beside a running Athena: past the first meeting, chip on, nothing sent past this
computer by the window (its own network log), and no process left after closing. Not tried on macOS or Linux.
