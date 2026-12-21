# 0058 - Forget holds: what the person removes stays removed

Status: accepted; amends [0039](0039-memory-the-person-can-correct-and-where-it-came-from.md) and [0052](0052-forget-reaches-paired-devices-by-deletion-markers.md)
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

## Consequences

- Every resurrection case in `tests/test_forget_holds.py` failed before this and passes after.
- An unchanged save no longer shows as edited.
- `memory_gone` grows by the facts of each erased project. These are random ids and stamps, kept for
  good like the ids of swept memories.
- A row whose words were changed before ADR 0052 (no marker then) is marked by its current words
  when it is deleted. A paired device holding the older words sees other words under that id and
  keeps the conflict aside for the person (`differs`).
