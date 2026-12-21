# 0052 - Forget reaches paired devices by deletion markers

Status: accepted; amends [0039](0039-memory-the-person-can-correct-and-where-it-came-from.md) ("Deletion markers across devices are out of scope") and the memory replication of [0017](0017-devices-pair-over-a-private-overlay.md)
Amended: 2026-12-21 by [0058](0058-forget-holds.md): a row is marked whenever no live marker is held for it, not only as it was written; an edit to the same words changes nothing; a conflict file goes once its memory is held nowhere here
Date: 2026-12-21

## Context

Core episodes and facts replicate write-once between paired computers (ADR 0017). ADR 0039 made the
person's corrections local: a row edited, moved or deleted on one computer is not filed again there,
but the other computer keeps its copy "until the person corrects it there too". So a memory the
person told Athena to forget lived on in the other computer's recall, and could come back to a third
computer that paired later. A copy with other words under the same id was saved to a file nobody
reads. The vision: "Sync the work, flag conflicts: deletion markers; a conflict screen."

## Decision

- **A marker, never the words.** When the person deletes a core episode or fact (the route or a
  signed `forget` card) or changes its words, this computer writes a deletion marker in
  `memory_marks`: the id, kind, stamp, `why` (`deleted` or `corrected`) and the sha256 of the words
  withdrawn. Only a row as it was written is marked (an edited one was marked when it was edited; an
  edit to the same words marks nothing). A project's memory is never marked (it never travels), nor
  a move into a project, nor an exchange past the retention setting (each computer keeps its own).
- **Served beside the manifest, under the same grant.** `GET /peer/brain/marks?since=&after=` (grant
  `memory`) pages the markers by when they were noted on the serving computer, then id, with the
  manifest's shape. A computer serves its own markers and those it took from a peer, so a marker
  reaches a computer paired only through another. A device without the route (older) answers 404,
  read as no markers. A peer is pulled only when this computer granted it `memory` (ADR 0017).
- **Applied before the rows, by `Memory.withdraw`.** The copy here, in core, as written, with the
  same words (by digest): moved to this computer's trash, restorable for a day like a delete here
  (`withdrawn`). Never here, or already deleted: the marker is kept (`absent`). Edited or moved into
  a project here, or restored here after a marker: the person's change on this computer stands
  (`local`). Other words under the same id: the copy stays and the conflict is kept (`differs`). The
  marker is kept in every case but `differs`, and `receive` refuses a row with a marker, so no later
  copy from any computer brings it back.
- **A restore is the person's word on that computer.** Restoring a row marks the marker for those
  words `restored`: it is no longer served, and a marker offered again is not applied. A restore on
  the computer that forgot does not reach a computer that already applied the marker; that computer
  has the row in its trash for a day.
- **Corrections withdraw the old words only.** The new words stay on the computer they were written
  on, as ADR 0039 says; the other computer loses its stale copy instead of keeping wrong words.
- **Conflicts through a route.** `GET /devices/memory/conflicts` (loopback, the daemon's bearer)
  answers `MemoryConflicts`: each kept-aside copy (`theirs`) or withdrawal of other words
  (`withdrawn`), with the words kept here (`ours`) while they are as written, newest first, at most
  `CONFLICTS_LISTED`. The files under `<data>/peer/conflicts/` stay the record.
- **Kept out of an export**, like `memory_gone`: markers are about this computer's pairings.

## Consequences

A memory forgotten on one computer leaves the others at their next pull and never returns from a
copy. Markers are kept for good (ids and digests, no words), as `memory_gone` is. A paired device's
withdrawal can be undone there for a day. The corrected words still do not travel, and there is no
resolve action for a conflict yet. Tests: `tests/test_peer_forget.py` (two and three real peer
listeners), `tests/test_peer_replicate.py` unchanged.
