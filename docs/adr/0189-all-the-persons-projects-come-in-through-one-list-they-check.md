# 0189 - All the person's projects come in through one list they check

Status: accepted for the look and the list; what follows the list is still to be built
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
8. **The list stays out of the export.** It holds folder names of this computer and can be made again.

## Rejected

- **A model that sorts the folders.** It would cost a call for each and send forty descriptions away before the
  person has agreed to anything.
- **Looking for projects over the whole computer.** Nobody asked for that, and it finds what is private.
- **Leaving out what has no history of versions.** It would leave out the book, the course and the tax year.
- **A table with columns to sort.** It is the file manager again; the question here is only what is still going on.

## Consequences

- What sleeps for a season (a garden in winter) is told as asleep, and what ended without a sign as asleep too. Both
  are one press to put right.
- A project whose every version was made under another name than the one git knows here is taken for somebody
  else's, and left out with that reason.
- The window has a field for the path. A folder picker needs a new part in the shell.
