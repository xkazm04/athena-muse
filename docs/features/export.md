# Leave with your data - one portable bundle, never a secret

Built 2026-12-21. The vision: "Let users export their preferences and layouts when they leave", and
keep credentials "out of the webview, workers, logs and exports". The format is decided here (this
track had no ADR number left; one should be given at review). Daemon and command line only: no
window offers the button yet.

## What it does

`GET /export` (behind the daemon's token) answers one JSON document, offered as a file
(`athena-export-<day>.json`). From a terminal, with or without the app running:

```bash
uv run python -m athena.export <data_dir> <out.json>
```

reads the folder's database read-only, writes the bundle to a new file (an existing file is never
overwritten) and prints how many rows went and how many things were left out.

The bundle is `{manifest, settings, data}` (`ExportBundle`, schema `EXPORT_SCHEMA` = 1):

- `manifest`: `format` (`athena-export`), `schema`, the daemon `version`, when it was `exported`,
  the rows per section, and `left_out`: every thing not carried, each with why, in plain words.
- `settings`: the look (her form with it), Athena's manner, what she calls the person, memory's retention, the engine
  chosen (when one was) and the active project. Never a key.
- `data`: rows per section, JSON text read back into JSON: projects (`spaces`), `memory` (whole
  text, with provenance), conversations (`turns`), `cards`, `records`, `reports` and
  `report_pins` (the report layouts), `report_rejections` (why a composition was refused, ADR 0044), `report_shares` (which parts and fields an outside host may see), `routines` and their runs, the twins and all their parts
  (sketches, dials, examples, samples, missions...), `drafts`, `files` (names and hashes), `sites`,
  `apps`, the agents a project connected and their notes, the `ledger`, and the `receipts` of what was done for the person (ADR 0041: targets and summaries, never a body).

## Layouts only

`GET /export/layouts` is a smaller export: the look, Athena's manner and each project's report
layout with its pins and empty patterns, with no figure, record, brief, memory or conversation
([The report](report.md#keep-a-replys-part-and-take-the-layouts-along)).

## What never goes in

- The model key and any key in this computer's seal, connected accounts' tokens, apps' sealed
  tokens, this computer's identity, paired devices and their keys, replication conflicts, and the
  windows' session token: they live outside the database, and the export reads only the database.
- Leases' tokens: they live in memory only.
- In the database, by allowlist: a table or a setting the export does not name stays out and is
  listed (so a table added later, which might hold a secret, is never carried by accident). A
  carried table goes column by column, except `apps.token_sealed` and `apps.argv` (a command line
  may carry a key). Any column or nested value whose name says it is a secret (`token`, `*_token`, `secret`, `password`, `api_key`, `argv`,
  `cookie`, `credentials`, `sealed`...) is dropped and the manifest names where; a web address loses
  its user part and any query value so named.
- Left out on purpose, said in the manifest: deleted memories in the trash, the ids of memories
  deleted for good, her browser's page-read cache, a paired computer's app copies, the holds of model
  calls running when the bundle was made (the ledger carries each call once it ends), and the files
  themselves (a project's files, an old draft's folder, chores kept by an earlier version: copy those folders).

## How it works

`src/athena/export.py`: `bundle(db)` over one snapshot (the route holds the store's transaction; the
command line opens the file read-only in one read transaction), `TABLES` (the allowlist and the
columns each never carries), `KEPT_OUT`, `FILES_OUT`, `SECRET_NAME`. The route is in
`src/athena/routes_settings.py`.

## Verified

`tests/test_export.py`: a data folder seeded with a secret in every place one can live (the model key
file, a connector's seal, the session handshake, a pairing and a peer key, an app's sealed token, a
command line, a web address's password and query, an unknown settings row, card arguments, a twin
channel's body, a record's body, a table the export does not know, a live agent's and an outside
host's lease) is shown to hold them on disk, and neither the command line's bundle nor the route's
holds any; the bundle carries the projects, memory with provenance, turns, records, the report, the
twin's dials and examples, the settings; the manifest names what was left out; an empty daemon
exports its defaults; the command line refuses to overwrite and answers 2 without a database.
`tests/test_contract_parity.py` holds the bundle's shapes, as every other, the same on both sides.
`tests/test_erase_complete.py::test_every_table_is_carried_by_an_export_or_kept_out_by_name` (ADR
0058): every table in the schema is in `TABLES` or `KEPT_OUT`, so a table added later takes a side.

## Open

- No import yet: a bundle is read by a person or a future importer; ids are this computer's.
- The Settings page still says to copy the data folder; it should offer the export.
- Files (project files, and the old drafts and chores) are listed, not carried; a zip with them is the next step.
