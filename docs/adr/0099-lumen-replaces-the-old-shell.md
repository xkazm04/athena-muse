# 0099 - Lumen replaces the old shell: every view has a home among Lumen's places

Status: accepted
Date: 2026-12-22

## Context

Lumen (ADRs 0085-0088) became the main window's view of a project, but the older frame (ADR 0016)
still drew every other page: a surface, the projects field, a project's level, its memory, her book,
the chores and the chore stage. Its views reached the daemon in their own way, and Lumen reached them
through a Pages popover. Two shells meant two keyboards, two looks and two ways of saying a state.
The build-up (ADRs 0080, 0091, 0092) has since taken the stage's job: a need becomes a project in one
conversation.

## Decision

1. **Lumen draws every place.** Each old view gets a home among Lumen's places, a stage registered
   like a phase (`lumen/places/register.ts`) with its panels in the same grid, layers, head, prompts and
   keys. The places are home, every project, a project's own page, memory (core or a project's), her
   book and the chores. A place's blueprint chip says nothing on it was composed for the person.
2. **The mapping.** Old hashes keep working by landing on their home:

   | Old view | Old hash | Its home in Lumen |
   | --- | --- | --- |
   | The surface | `#home`, empty | Home: what waits, the newest projects, her book, core memory, the chores, the pages still in the older frame |
   | The projects field | `#projects` | Every project, newest first, with Start a project (`#start`) and a name-only empty project; the bar's More ends with All projects |
   | A project's level | `#projects/<id>` | The project's own page, also the stepper's fourth item (Its page): name and brief, routines, memory and core's facts, sites, erasing, apps, agents |
   | Core | `#projects/core` | Memory, core |
   | A project's or core's memory | `#projects/<id\|core>/memory` | Memory: facts, exchanges, forgotten, and conflicts (core) or core's facts (a project) |
   | Her book (the open spread) | `#athena`, `#athena/<page>` | Her book: its pages (`pN` opens one), what waits, what was decided, what it cost; `costs` focuses what it cost, `waiting` opens the signing sheet, `report` opens the project's Use |
   | The chores | `#chores` | The chores: the library by area, where they stand, a chore of your own, and every project's routines |
   | A chore | `#chores/<id>` | That chore's record over the library |
   | The stage | `#stage`, `#stage/new`, `#stage/<draft>` | The build-up (`#start`); the address is rewritten in place, so Back does not return to it |
   | The Lumen preview | the bar's Lumen button | Retired with `main/lumen/` (ADR 0085 had already ended its takeover) |

3. **The older frame stays only where Lumen has no place yet.** The twins (`#twins`, `#twin/...`) and
   Settings (`#settings[/item]`, devices among them) still draw in the older frame (`main/shell/Depth`
   and `main/main.css`). Their tracks move them and retire the frame. The Pages popover lists only
   those.
4. **Every place is live on the daemon** through the routes it already serves; no contract changed.
   Each panel says when it reads, when it is empty, and a refusal in the daemon's own words with
   Try again; a refreshed read keeps the last answer on screen while it reads. Live events
   re-read what they change: `turn_done` the book and memory, `memory_changed` memory and counts,
   `app` a project's apps.
5. **The setup's ready step starts the first project in the build-up** (`#start`).

## Consequences

- The surface, the projects field and level, the memory page, her open book in the main window, the
  chores page, the stage and its views (drawing, orbit), the Lumen preview and Lumen's stand-in Use and
  planned stages are removed with their tests and preview sections. The staged conversation that drove
  the stage (`scripts/stage_fixture.py` and its test) went with it.
- Kept for others: the stage's shared parts and the report's blocks (the twins page and her window
  draw with them), the apps form (Settings' offered apps), the folded book in her window, and the
  routines fixture the daemon generates (now the project page's).
- The old frame's words are English literals; the places' words go through `t()` and mirror under
  Arabic with the rest of Lumen.
- Three browser scripts still aim at the old screens: `scripts/stage_seam.py` and
  `scripts/parity/drive.py` (the stage) and `scripts/readme_shots.py` (the README's pictures). Each is
  ported to the build-up and the places, or retired, by its owner.
- There is no route for every project's routines at once: the chores place reads each project's and
  says which could not be read.
