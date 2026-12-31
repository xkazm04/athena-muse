# 0058 - Forget holds: what the person removes stays removed

Status: accepted; amends [0039](0039-memory-the-person-can-correct-and-where-it-came-from.md), [0049](0049-closing-a-project-states-what-it-keeps-and-stops-what-it-ran.md) and [0052](0052-forget-reaches-paired-devices-by-deletion-markers.md); superseded in part by ADR NEXT-us (the review is asked at `/develop`, its own route is gone)
Date: 2026-12-21

## Context

The council review of the overnight backend (21 Dec) found that what the person removes did not always stay removed:

- **An edit to the same words lost the deletion marker.** `Memory.edit` wrote a `corrected` marker
  only when the words changed, but stamped `edited` every time. `_mark` skipped any edited row, on
  the reasoning that it "was marked when it was edited". So add, save unchanged, delete wrote no
  marker, and the paired devices kept the words the person deleted. Reproduced: 0 markers for the
  row, against 1 for add then delete.
- **A core fact moved into a project and erased with it came back.** Moving a core fact into a
  project leaves the copies on paired devices alone (ADR 0039). Erasing the project deleted the row
  and kept nothing, so the next pull found an id this computer had never seen and filed the paired
  device's copy back into core (`receive` answered `added`). The words of a project the person erased
  were back in core recall.
- **Deleted words stayed on disk.** The sweep deleted the trash past its undo window, but SQLite
  leaves deleted content in the page it was in and in pages it frees, FTS5 keeps an index entry until
  a later merge, and the write-ahead log keeps every page it wrote until a checkpoint. A replication
  conflict file holds the peer's copy with its words, and nothing removed it. Reproduced: a token
  written, deleted, past the undo window and swept was still in `athena.db-wal` and in the conflict
  file, and in `athena.db` once the daemon closed. With the core `secure_delete` on but FTS5's
  option off, the token was still in `athena.db` (the index).
- **Waking did not sweep.** The sweep ran at start, on an hourly timer while the app runs
  (`server.sweep_memory`, ADR 0039) and after a retention change, but not on waking from sleep, so a
  computer that slept through the undo window kept the words until the next hour. (The review's
  claim that a daemon that stays up never sweeps was not reproduced: the hourly timer runs.)
- **The delivery review applied to words nobody reviewed.** `POST /spaces/{id}/review` took ids
  only. A fact edited after the person read the review went to core with its new words, unseen.
  Reproduced: the reviewed line was "Mastering at -14 LUFS"; the fact edited to an address after the
  review was made core by the old decision. The checks and the changes ran in separate
  transactions, so a failure halfway left the drops applied and the moves not (reproduced: the
  dropped row was in the trash after a failure in the move).
- **Erasing left the project's id on the ledger.** `ledger` was the one table with a `space_id`
  that erasing did not touch, while the retention statement said erasing removes all of it. Nothing
  checked that a table added later is erased with its project, or that it is named by the export.

## Decision

- **An edit to the same words is a no-op.** Nothing is written and `edited` is not stamped: the row
  is still the write-once row a paired device holds, and it keeps replicating.
- **A marker is written whenever no live marker is held for the row.** Deleting or correcting a core
  episode or fact writes a marker unless the row was edited and a marker that is not `restored` is
  already held for it (that marker withdrew the words a paired device holds). An edited row without
  one (stamped by an unchanged edit before this decision) is marked by its words now.
- **Erasing a project keeps its facts' ids.** In the erase's own transaction, the id of every fact
  the project holds, kept or in its trash, goes to `memory_gone` with when: no words, no project, no
  kind (`memory.keep_gone`). `receive` already answers `local` for an id there, so no paired device
  can offer one back. An exchange never leaves the space it was said in, so no exchange id is kept.
- **The move stays as it was.** Moving a core fact into a project writes no marker; the copies on
  paired devices stay in their core until the person deletes them there.
- **A delete overwrites what it removes.** The store turns on `PRAGMA secure_delete` for its
  connection, and FTS5's persistent `secure-delete` option on the memory index when SQLite is 3.42.0
  or later (`FTS_SECURE_DELETE`): an index with the option set cannot be read by an older FTS5 once
  a row was deleted, so an older SQLite keeps the index as it was.
- **A sweep that ended anything empties the log.** `Memory.sweep` checkpoints the write-ahead log
  with `TRUNCATE` after it removed a row (`Store.checkpoint`, never inside a transaction), and so does
  erasing a project.
- **A conflict goes with its id.** A conflict file is about a memory this computer holds. Once the
  memory is held nowhere here (not kept, not in the trash), its files go: the peer's copy, a
  withdrawal of other words, and a temporary file a crash left (`peer.replicate.drop_conflicts`).
  Erasing a project drops them at once; the routine host drops them on every tick (30 s), whichever
  sweep ended the memory: at start, on the hourly timer or after a retention change.
- **Waking sweeps.** The routine host's waking (ADR 0051) runs the whole sweep (`routines.host.sweep`:
  the memory sweep, then the conflicts), after it has looked for unconfirmed sends.
- **A review decision is bound to the words reviewed.** Each `KeepItem` carries `rev`, the first 16
  hex characters of the sha256 of the memory's words as listed. `KeepBody.revs` names the revision of
  each id in `drop` or `core`. If one names no revision (an older window) or words changed since, the
  whole decision is refused with 409 `review_stale` and a `KeepStale` body: `stale` (those ids) and
  the review as it stands now. Nothing changes. Equal words give an equal revision, so an unchanged
  save does not make a decision stale. An id no longer in the project still answers 404.
- **A decision lands whole.** The checks and every drop and move run in one transaction; a failure
  halfway rolls all of it back. The review itself is read in one snapshot, so a line and its
  revision always describe the same words.
- **Erasing takes the project's id off every row.** A table with a `space_id` loses the project's
  rows, or names why it keeps them. `ledger` keeps them: what each model call cost stays true on the
  costs page (the money was spent), filed under `ERASED_SPACE` (`"erased"`, never a project's id,
  never core's `""`), with its `tag` and `error` cleared. The desktop already names a ledger row of a
  project it does not know "A project that is gone".
- **The retention statement says what erasing keeps** (amends ADR 0049, whose `erase` line said
  erasing removes all of it): the costs on the costs page, under no project, and the ids of its
  facts without their words.
- **Completeness guards.** `tests/test_erase_complete.py` reads every table with a `space_id` from
  the schema, files a row of each in two projects, erases one and requires that no row anywhere
  carries its id, that the other project's rows stay, and that only a table named in
  `KEPT_ON_ERASE` (with its reason) keeps the row. A second test requires every table to be in the
  export's `TABLES` or `KEPT_OUT`.

## Consequences

- Every resurrection case in `tests/test_forget_holds.py` failed before this and passes after.
- An unchanged save no longer shows as edited.
- `memory_gone` grows by the facts of each erased project. These are random ids and stamps, kept for
  good like the ids of swept memories.
- A row whose words were changed before ADR 0052 (no marker then) is marked by its current words
  when it is deleted. A paired device holding the older words sees other words under that id and
  keeps the conflict aside for the person (`differs`).
- `tests/test_forget_bytes.py` scans every file under the data folder for a unique word after a
  delete, the undo window and a sweep (direct, on the hourly timer then the next tick, and on
  waking), after an exchange passes retention and after an erase: the word is in none of them.
- Write cost of secure delete, measured on this computer (Windows on ARM64, SQLite 3.53.1, WAL, one
  committed transaction per delete of a memory-shaped row with its index entry, 1000 deletes, median
  of 5 runs): 1.57 ms per delete with both options, 1.45 ms without. The runs spread from 0.99 to
  2.53 ms, so the difference is within their noise.
- Words deleted before this change may still sit in free pages and old index segments until SQLite
  reuses them; nothing rewrites the file to clear them (a `VACUUM` would).
- An edit's old words leave the log at the next checkpoint (the next sweep that ends a row, an erase,
  or SQLite's own at 1000 pages), not at once.
- A database whose index has the FTS5 option set needs SQLite 3.42.0 or later once a row was deleted;
  the runtime here bundles 3.53.1 (measured).
- A wire change in both contracts: `KeepItem.rev`, `KeepBody.revs`, `KeepStale` and the error word
  `review_stale`. No window sends the review yet, so no window had to change.
- A window must send the revisions it read. A stale click now costs a second look instead of
  sharing words the person never saw.
- The costs page keeps counting an erased project's calls; filtering the ledger by `erased` lists
  them. A project's spend limits went with the project, as before.
- A table added later (an operations table, durable reservations) fails both guards until it takes
  a side: erased with its project or named with its reason, carried by an export or kept out by name.
