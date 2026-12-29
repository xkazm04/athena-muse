# 0189 - All the person's projects come in through one list they check

Status: accepted
Date: 2026-12-29

## Context

Athena takes on one folder at a time, and only one with a history (ADR 0104 and `docs/features/open-work.md`). A
person who has worked for years has thirty or forty folders side by side: programs, books, course papers, tax years,
copies, things downloaded once. Naming each of them is an evening's work, so nobody does it, and Home never knows most
of what they do. Many of these people have never heard of git.

## Decision

1. **The person names one folder; code looks at it, no model** (`many/look.py`). One level down, and one further where
   a folder only holds others. Nothing is written there, and no link is followed.
2. **What may be read has one owner.** The documents are read by `openwork/reader.py`, by the same lists and the same
   blacking out as in one adopted folder. Of every other file only name, size and day are seen. A folder whose name
   says that it holds keys or passwords is not opened, and cannot be taken in.
3. **A folder's own settings start nothing.** git runs programs that a folder's settings name when it is asked what
   has changed. These folders were not signed one by one, so such settings are switched off for the look, and git is
   not allowed to fetch.
4. **Three groups, by rules that can be said in a sentence:** something happened in the last 45 days; nothing did; or
   a sign says it is over, in its description, the name of its last version or its newest file, and it has been quiet
   for 14 days. Only the last is a guess, and is marked as one, as is a folder joined to another by its name.
5. **Everything that is going on is ticked, nothing else.** The list is the person's: one press moves, renames, joins
   or leaves out. What they said stays when the same folder is looked at again.
6. **What is left out is said, a line for each reason,** and can be taken in.
7. **A slow folder holds up only itself.** Eight are looked at side by side; after 50 seconds the list is shown with
   what is there, and the rest is named as not looked at.
8. **The folder is shown, not described.** It is chosen in the system's dialog, let go of over the window, or the one
   the person's other projects lie in. The dialog is `tauri-plugin-dialog`, which brings `rfd` and `tauri-plugin-fs`
   with it; the window may call one command of ours that asks for a folder (`folders.rs`), and none of the plugin's
   own, which also open and save files. Dropping needs nothing new: the browser tells the shell the path of what was
   let go of, and the page is told it only for a folder. Tauri's own drop would take files away from the pages.
9. **The list stays out of the export,** and so do the rows of what she looks after: they hold folder names of this
   computer and can be made again.
10. **One signature takes in what is ticked, and agrees to reading alone.** Such a project has no `life` and no row in
    `open_projects`, so nothing that starts work, by day or by night, can see it. This is smaller than `life: "open"`
    without answers, which every runner would have had to know. When somebody first wants work in one, `POST /adopt` asks
    its questions in that same project.
11. **Each is read once, in one call, by the smaller model,** one after another, the liveliest first. The paper says
    before it what it will use. The round is a row of its own: it stops, waits for the plan, and goes on after a restart.
12. **What a model said of a folder is outside text.** It stands on the page and in what `all_projects` answers, which
    taints that turn (ADR 0064), and never in her instructions, which hold what code sees.
13. **It stays right by code.** The folders are looked at when the window comes to the front, at most every ten minutes.
    A group the person chose stands until something happens there, or until it has been quiet for the 45 days since.
14. **Undo erases,** by the one way a project is erased (`erase.py`), on the day it was signed, and leaves what was used.
15. **A name in bold is pressable when it is exactly one project's name.** It leads nowhere but to what it says, so
    a link of the model's own stays text.
16. **Its days come with it, as days and counts.** They are kept in `many_days` and not read anew by `GET /home`. A
    minute counts once, as for every other project, so a folder copied at once makes no mountain. Only the person's own
    versions count where some are theirs.
17. **What comes again is said by its month, not by a season,** which is another one in the southern half of the world.
    Its days alone show it, and its group stays "asleep".

## Rejected

- **A model that sorts the folders.** It would cost a call for each and send forty descriptions away before the
  person has agreed to anything.
- **Looking for projects over the whole computer.** Nobody asked for that, and it finds what is private.
- **Leaving out what has no history of versions.** It would leave out the book, the course and the tax year.
- **A table with columns to sort.** It is the file manager again; the question here is only what is still going on.

## Consequences

- What sleeps for a season (a garden in winter) is told as asleep, with the month it comes again where two years show
  it, and what ended without a sign as asleep too. Both are one press to put right.
- A project whose every version was made under another name than the one git knows here is taken for somebody
  else's, and left out with that reason and that name. "That was me" takes in all that was made under it.
- Where it stands is as old as the reading, and says so; it is read again only when asked.
- Dropping a folder works on Windows alone; elsewhere it is chosen or typed.
