# 0039 - Memory the person can correct, and where each row came from

Status: accepted; deletion markers across devices amended by [0052](0052-forget-reaches-paired-devices-by-deletion-markers.md) (a delete or a correction of a core row withdraws the copies on paired computers)
Amended: 2026-12-21 by [0064](0064-a-fact-from-a-turn-that-read-outside-words-is-kept-only-once-signed.md): a sixth provenance column, `read` (what the turn a row came from had read from outside); a `remember` in such a turn files a card, and the signed card writes the fact with its `card_id`, so a card now writes her memory. An outside agent's lease writes `by: agent` only through that card: a `remember` no running turn of hers asks for (an agent's lease, a plain lease, a lease that outlived its turn) waits on the person's signature
Amended: 2026-12-21 by [0058](0058-forget-holds.md): an edit to the same words is a no-op and stamps no `edited`; erasing a project keeps its facts' ids in `memory_gone`, so a moved core fact erased with the project answers `local` when a paired device offers it; the sweep also runs on waking, and what it ends is overwritten in the database, its index and its log
Date: 2026-12-21

## Context

Memory could be read (`GET /spaces/{id}/memory`) and a project fact made core, but the person could
not change a word, could delete only by asking Athena in chat and signing a `forget` card (with no
way back), and no row said who wrote it, from which turn or on which computer. Exchanges were kept
for ever. The vision: "Show what Athena learned, where it came from and how to undo it." Rows are
also replicated write-once between paired computers ([ADR 0017](0017-devices-pair-over-a-private-overlay.md)),
so any change to a row has to say what happens on the other computer.

## Decision

- **Provenance on every new row**, five nullable `memory` columns (old rows read as before, each
  key omitted on the wire when unknown): `by` (`person`, `athena`, `twin`, `agent`, `device`),
  `turn_id` (the person's turn it came from: a turn's episode and anything `remember`ed in it,
  through her own rounds or her MCP lease), `card_id` (a signed card that wrote it), `device` (the
  paired device's peer id for a received row; omitted for this computer) and `edited` (when the
  person last changed its words). An outside agent's lease writes `by: agent`. No twin and no
  card writes Athena's memory today; the values are there for one that does.
- **The person's hand**, each in the space the row is kept in (core is `core` in the path):
  `POST /spaces/{id}/memory {text}` adds a fact `by: person`; `POST /spaces/{id}/memory/{mem_id}
  {text}` changes a memory's words (1 to `MEMORY_TEXT_MAX`, the FTS update trigger re-indexes it);
  `DELETE` moves it to the trash; `GET /spaces/{id}/forgotten` lists what can still be restored and
  `POST /spaces/{id}/forgotten/{mem_id}/restore` puts it back with its words, stamp, provenance and
  place in the order; `POST /spaces/core/memory/{mem_id}/move {space_id}` moves a core fact into a
  project (the reverse of make core; an exchange never moves). A signed `forget` card also goes to
  the trash.
- **The trash** (`memory_trash`, the whole row) keeps a deleted memory for `MEMORY_UNDO_S` (a day),
  out of recall at once (the delete trigger). Then it is swept for good; its id, with no words, is
  kept in `memory_gone`.
- **Retention**: `POST /settings/memory {episode_days}` (1 to `EPISODE_DAYS_MAX`, or null to keep
  every exchange; on `SettingsView.memory`) sweeps exchanges older than that. Facts are never swept.
  The sweep runs at start, once an hour while the app runs (beside the app reaper) and right after
  the setting changes. An unreadable setting keeps everything.
- **Replication stays honest; corrections are local.** An edited core row is no longer the
  write-once row a paired computer holds, so it is never served again (manifest and file). When a
  peer offers a row this computer edited, moved into a project, has in the trash or swept, or an
  exchange older than the retention setting, `receive` answers `local`: not filed, counted as
  skipped, no conflict kept. So a delete here survives even a fresh pairing's full pull. Deletion
  markers across devices are out of scope: the other computer keeps its copy until the person
  corrects it there too.
- **The index stays honest.** Edit, delete, restore and sweep all go through the triggers. A new FTS
  index made over rows already kept (FTS5 arriving after the database) is rebuilt at migration.

## Consequences

The person can see where a memory came from and undo a deletion for a day. A correction on one
computer does not reach the other. A deleted row's id is kept for good (no words). Tests:
`tests/test_memory_correct.py`, `tests/test_peer_replicate.py`
(`test_the_persons_changes_stay_local_and_are_never_a_conflict`).
