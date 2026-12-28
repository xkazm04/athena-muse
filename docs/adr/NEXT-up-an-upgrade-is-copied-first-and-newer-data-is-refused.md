# NEXT-up - An upgrade copies the data first, and newer data is refused

Status: accepted; amends [0058](0058-forget-holds.md)
Date: 2026-12-28

## Context

The database had one version, 1, and `migrate()` added at every start what was missing. Nothing was copied before, each
statement stood for itself, and an older Athena opened newer data without a word: it wrote its own version over the
newer one, and erasing a project there would have left the rows of every table it did not know. The app is used every
day on real data while it is built, by several branches that each bring tables.

## Decision

1. **Steps are numbered, additions are not.** `store.STEPS` holds one function for each version, its docstring the
   sentence that says what it does; the version is their count, kept in SQLite's `user_version`. Step 1 is the old "add
   what is missing", and it also runs whenever a table, column or index of `_TABLES`, `_ADDED` or `_LATE` is missing. So a
   branch adds a table by its line alone, and two branches merge without agreeing on a number.
2. **The data remembers the names** of the tables and added columns of the Athena that used it last (`meta.names`).
   Data is newer when its version is higher, or when at the same version it has a name this Athena does not know. A
   table is therefore taken out only by a step: without one, its name would read as a newer Athena's.
3. **A copy first.** SQLite's own backup, taken while the upgrade's transaction holds the write lock, read again
   (`integrity_check`, the rows of every table counted) and only then named `copies/athena-v<n>-<day>.db`. No room or a copy
   that does not hold: no upgrade. Data from before the counting is `v0`.
4. **All steps run in one transaction.** One that fails leaves the data as it was, says its number and names the copy.
5. **One copy is kept,** for 20 good starts and 30 days, whichever is later. It goes at once when words are erased for good:
   a project or a need erased, a source forgotten, a deleted memory past its undo window, an exchange past the days the person keeps them.
   What cannot be deleted is owed and tried at each start, as with an erased project's folder.
6. **Newer data is refused before anything is written,** by the store and by its read-only door. The service ends with one
   line holding a code, and the window words it on its starting screen.
7. **The way back** is `python -m athena.store restore <data folder>`. It says what it would do, asks for `--yes`, refuses
   while Athena is open and keeps what it replaces beside the copy.

## Rejected

- **Copying the file.** The write-ahead log beside it can hold more than the file.
- **Steps back down.** Each would have to invent what the older version never had, and would be run only on the day it
  is needed. The copy is what was there.
- **A copy at every start.** It costs seconds and the size of the data each time, and it multiplies the places erased words
  have to leave.
- **A number raised by hand for each table.** Two branches would take the same one, and a forgotten one is silent.
- **Erasing inside the copy.** It has the older version's tables, which the code that erases no longer knows.

## Consequences

- An erase takes the way back with it. A person who deleted a memory the day before an upgrade loses the copy within a
  day; the promise that erased words are in no file is the stronger one.
- An Athena from before this decision refuses nothing and deletes no copy. Going back to one ends both promises until a
  newer one runs again.
- Two branches of the same version that each brought a table refuse each other's data. That is meant: neither would erase
  the other's rows.
- The copy is the database. Files of projects, keys and the voice's downloads are not in it.
