"""One SQLite file (WAL) is the truth for spaces, memory, conversations, ledger, cards, settings, drafts,
twins, files, sites, apps, the outside agents a project connected, the apps connected to Athena, the
receipts of what was done and the drafts the person judged, the composer's draft in each project, and
the spans the daemon could not run its checks in.

A new table goes into `_TABLES`, a new column of a table that has shipped into `_ADDED`: no number changes.
Anything else (rows rewritten, a table or column taken out of those lists) is a new function in `STEPS`."""

from __future__ import annotations

import json
import logging
import re
import sqlite3
import threading
from collections.abc import Callable, Iterable, Iterator
from contextlib import closing, contextmanager
from pathlib import Path
from typing import Any

from athena import copies
from athena.codes import said

log = logging.getLogger(__name__)

#: Said the same way in an index below and in the read it serves, or SQLite does not use it.
RUN_ENDED = "COALESCE(ended, started)"
# An index over a body reads it on every write and when the index is made, so a body that is no JSON must
# answer nothing there: it would otherwise refuse the write, or the opening of the whole store.
RUN_NEWS = (
    "CASE WHEN json_valid(body) THEN"
    " COALESCE(json_extract(body, '$.new'), 0) + COALESCE(json_extract(body, '$.changed'), 0) ELSE 0 END"
)
# what cannot be read counts as open, so that whoever reads it can say so
RECORD_OPEN = (
    "CASE WHEN json_valid(body) THEN json_extract(body, '$.status') = 'open' OR (kind = 'event' AND"
    " COALESCE(json_extract(body, '$.status'), '') != 'cancelled') ELSE 1 END"
)

_TABLES = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, brief TEXT NOT NULL, apps TEXT NOT NULL,
  hue INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memory (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, space_id TEXT NOT NULL, created TEXT NOT NULL,
  by TEXT, turn_id TEXT, card_id TEXT, device TEXT, edited TEXT);
CREATE INDEX IF NOT EXISTS memory_space ON memory (space_id, kind);
CREATE TABLE IF NOT EXISTS memory_trash (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, space_id TEXT NOT NULL, created TEXT NOT NULL,
  by TEXT, turn_id TEXT, card_id TEXT, device TEXT, edited TEXT, at INTEGER NOT NULL, deleted TEXT NOT NULL,
  until TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS memory_trash_space ON memory_trash (space_id, until);
CREATE TABLE IF NOT EXISTS memory_was (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, space_id TEXT NOT NULL, created TEXT NOT NULL,
  by TEXT, turn_id TEXT, card_id TEXT, device TEXT, edited TEXT, read TEXT, personal INTEGER, about TEXT,
  always INTEGER, at INTEGER NOT NULL, now_id TEXT NOT NULL, ended TEXT NOT NULL, ended_by TEXT NOT NULL,
  ended_turn TEXT, did TEXT);
CREATE INDEX IF NOT EXISTS memory_was_now ON memory_was (now_id);
CREATE INDEX IF NOT EXISTS memory_was_space ON memory_was (space_id);
CREATE TABLE IF NOT EXISTS memory_words (
  n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, words TEXT NOT NULL, hers INTEGER);
CREATE TABLE IF NOT EXISTS memory_differ (
  core_id TEXT PRIMARY KEY, own_id TEXT NOT NULL, at TEXT NOT NULL, asked TEXT);
CREATE TABLE IF NOT EXISTS tidy_lines (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, about TEXT, day TEXT NOT NULL, at TEXT NOT NULL,
  what TEXT NOT NULL, fact_id TEXT, was_id TEXT, from_id TEXT, undone TEXT);
CREATE INDEX IF NOT EXISTS tidy_lines_space ON tidy_lines (space_id, day);
CREATE INDEX IF NOT EXISTS tidy_lines_was ON tidy_lines (was_id);
CREATE TABLE IF NOT EXISTS tidy_never (
  space_id TEXT NOT NULL, about TEXT NOT NULL, sha256 TEXT NOT NULL, at TEXT NOT NULL,
  PRIMARY KEY (space_id, about, sha256));
CREATE TABLE IF NOT EXISTS memory_gone (id TEXT PRIMARY KEY, gone TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memory_marks (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, created TEXT NOT NULL, sha256 TEXT NOT NULL, why TEXT NOT NULL,
  at TEXT NOT NULL, device TEXT, noted TEXT NOT NULL, restored TEXT);
CREATE INDEX IF NOT EXISTS memory_marks_noted ON memory_marks (noted, id);
CREATE TABLE IF NOT EXISTS turns (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL,
  created TEXT NOT NULL, cost_usd REAL, card_id TEXT);
CREATE INDEX IF NOT EXISTS turns_last ON turns (space_id, created);
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, action TEXT NOT NULL, label TEXT NOT NULL,
  args TEXT NOT NULL, state TEXT NOT NULL, created TEXT NOT NULL, resolved TEXT);
CREATE INDEX IF NOT EXISTS cards_space ON cards (space_id);
CREATE INDEX IF NOT EXISTS cards_waiting ON cards (space_id) WHERE state = 'waiting';
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, surface TEXT NOT NULL, space_id TEXT NOT NULL,
  engine TEXT NOT NULL, model TEXT NOT NULL, input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL,
  cost_estimated INTEGER NOT NULL, latency_ms INTEGER NOT NULL, ok INTEGER NOT NULL, error TEXT);
CREATE INDEX IF NOT EXISTS ledger_space ON ledger (space_id, ts);
CREATE TABLE IF NOT EXISTS spend_holds (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, usd REAL NOT NULL, surface TEXT NOT NULL, engine TEXT NOT NULL,
  model TEXT NOT NULL, tag TEXT, created TEXT NOT NULL, reached TEXT);
CREATE INDEX IF NOT EXISTS spend_holds_space ON spend_holds (space_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS page_reads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, space_id TEXT NOT NULL, created TEXT NOT NULL,
  app TEXT NOT NULL, tool TEXT NOT NULL, args TEXT NOT NULL, answer TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS page_reads_space ON page_reads (space_id);
CREATE TABLE IF NOT EXISTS drafts (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, step TEXT NOT NULL, need TEXT NOT NULL, sketch TEXT NOT NULL,
  coverage TEXT NOT NULL, skipped TEXT NOT NULL DEFAULT '[]', asked TEXT NOT NULL DEFAULT '{}', chore_id TEXT,
  key TEXT, bench TEXT, verdict TEXT, note TEXT, created TEXT NOT NULL, updated TEXT NOT NULL, expected TEXT,
  views TEXT, ask TEXT, practice TEXT);
CREATE INDEX IF NOT EXISTS drafts_space ON drafts (space_id);
CREATE TABLE IF NOT EXISTS twins (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, state TEXT NOT NULL, need TEXT NOT NULL,
  sketch TEXT NOT NULL, asked TEXT NOT NULL, ask TEXT, since TEXT, paused_because TEXT,
  created TEXT NOT NULL, updated TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS twins_space ON twins (space_id);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
  sha256 TEXT NOT NULL, origin TEXT NOT NULL, created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS files_space ON files (space_id, sha256);
CREATE TABLE IF NOT EXISTS sites (
  space_id TEXT NOT NULL, origin TEXT NOT NULL, label TEXT NOT NULL, probe_url TEXT NOT NULL,
  access TEXT NOT NULL, blocks TEXT NOT NULL, checked_at TEXT, reason TEXT, created TEXT NOT NULL,
  PRIMARY KEY (space_id, origin));
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, rev INTEGER NOT NULL,
  body TEXT NOT NULL, by TEXT NOT NULL, created TEXT NOT NULL, UNIQUE (space_id, kind, key, rev));
CREATE INDEX IF NOT EXISTS records_latest ON records (space_id, kind, key, rev DESC);
CREATE TABLE IF NOT EXISTS reports (
  space_id TEXT NOT NULL, version INTEGER NOT NULL, spec TEXT NOT NULL, composed_at TEXT NOT NULL,
  by TEXT NOT NULL, PRIMARY KEY (space_id, version));
CREATE TABLE IF NOT EXISTS item_details (
  space_id TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, composed TEXT NOT NULL,
  PRIMARY KEY (space_id, key));
CREATE TABLE IF NOT EXISTS report_pins (
  space_id TEXT NOT NULL, block_id TEXT NOT NULL, pinned_at TEXT NOT NULL, PRIMARY KEY (space_id, block_id));
CREATE TABLE IF NOT EXISTS report_rejections (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, at TEXT NOT NULL, question TEXT, reasons TEXT NOT NULL,
  after_version INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS report_rejections_space ON report_rejections (space_id, at);
CREATE TABLE IF NOT EXISTS report_shares (
  space_id TEXT PRIMARY KEY, blocks TEXT NOT NULL, fields TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS routines (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
  cadence_s INTEGER NOT NULL, ceiling_usd REAL NOT NULL, state TEXT NOT NULL, url TEXT,
  created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS routines_space ON routines (space_id);
CREATE TABLE IF NOT EXISTS standing_found (
  space_id TEXT NOT NULL, digest TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (space_id, digest));
CREATE TABLE IF NOT EXISTS usage_sources (
  id TEXT PRIMARY KEY, last_ok TEXT, last_error TEXT, error_kind TEXT, checked TEXT, body TEXT);
CREATE TABLE IF NOT EXISTS usage_readings (
  id TEXT PRIMARY KEY, source TEXT NOT NULL, window TEXT NOT NULL, label TEXT NOT NULL,
  used_pct REAL NOT NULL, resets_at TEXT, length_s INTEGER, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS usage_readings_window ON usage_readings (source, window, at);
CREATE TABLE IF NOT EXISTS usage_accounts (
  id TEXT PRIMARY KEY, label TEXT NOT NULL, folder TEXT NOT NULL, own_folder INTEGER NOT NULL,
  state TEXT NOT NULL,
  email TEXT, plan TEXT, active INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usage_costs (
  provider TEXT NOT NULL, day TEXT NOT NULL, usd REAL NOT NULL, refreshed TEXT NOT NULL,
  PRIMARY KEY (provider, day));
CREATE TABLE IF NOT EXISTS usage_notices (key TEXT PRIMARY KEY, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS routine_runs (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, routine_id TEXT NOT NULL, started TEXT NOT NULL, ended TEXT,
  outcome TEXT NOT NULL, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS routine_runs_routine ON routine_runs (routine_id, started DESC);
CREATE TABLE IF NOT EXISTS apps (
  app_id TEXT PRIMARY KEY, space_id TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL,
  slug TEXT NOT NULL, address TEXT NOT NULL, argv TEXT, token_sealed TEXT, offered INTEGER NOT NULL DEFAULT 0,
  output_dir TEXT, tools TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL, checked_at TEXT, reason TEXT,
  created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS apps_space ON apps (space_id);
CREATE TABLE IF NOT EXISTS app_remotes (
  space_id TEXT NOT NULL, app_id TEXT NOT NULL, peer_id TEXT NOT NULL, device TEXT NOT NULL,
  remote_app_id TEXT NOT NULL, status TEXT NOT NULL, tools TEXT NOT NULL DEFAULT '[]', checked_at TEXT,
  reason TEXT, created TEXT NOT NULL, PRIMARY KEY (app_id, peer_id));
CREATE INDEX IF NOT EXISTS app_remotes_space ON app_remotes (space_id);
CREATE TABLE IF NOT EXISTS agent_leases (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, label TEXT NOT NULL, client TEXT, tools TEXT NOT NULL,
  ceiling_json TEXT, card_id TEXT, created TEXT NOT NULL, expires TEXT NOT NULL, revoked TEXT);
CREATE INDEX IF NOT EXISTS agent_leases_space ON agent_leases (space_id);
CREATE TABLE IF NOT EXISTS agent_notes (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, lease_id TEXT NOT NULL, label TEXT NOT NULL,
  text TEXT NOT NULL, created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS agent_notes_space ON agent_notes (space_id);
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY, label TEXT NOT NULL, tools TEXT NOT NULL, space_ids TEXT, token_sha256 TEXT NOT NULL,
  card_id TEXT, created TEXT NOT NULL, signed TEXT, last_used TEXT, client TEXT, revoked TEXT);
CREATE TABLE IF NOT EXISTS link_uses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, link_id TEXT NOT NULL, space_id TEXT NOT NULL, what TEXT NOT NULL,
  card_id TEXT, made TEXT, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS link_uses_link ON link_uses (link_id, what, at);
CREATE INDEX IF NOT EXISTS link_uses_card ON link_uses (card_id);
CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, at TEXT NOT NULL, version INTEGER NOT NULL,
  actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, summary TEXT NOT NULL,
  idem_key TEXT NOT NULL, outcome TEXT NOT NULL, reason TEXT, card_id TEXT, lease_id TEXT);
CREATE INDEX IF NOT EXISTS receipts_space ON receipts (space_id);
CREATE INDEX IF NOT EXISTS receipts_card ON receipts (card_id) WHERE card_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS receipts_key ON receipts (idem_key);
CREATE INDEX IF NOT EXISTS receipts_unknown ON receipts (space_id, idem_key) WHERE outcome = 'unknown';
CREATE INDEX IF NOT EXISTS receipts_at ON receipts (at, outcome, actor, space_id);
CREATE TABLE IF NOT EXISTS operations (
  key TEXT PRIMARY KEY, space_id TEXT NOT NULL, action TEXT NOT NULL, actor TEXT NOT NULL, card_id TEXT,
  grant_id TEXT, digest TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS operations_state ON operations (state);
CREATE INDEX IF NOT EXISTS operations_space ON operations (space_id);
CREATE TABLE IF NOT EXISTS examples (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, source TEXT NOT NULL,
  verdict TEXT NOT NULL, created TEXT NOT NULL, judged TEXT NOT NULL, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS examples_space ON examples (space_id, judged);
CREATE TABLE IF NOT EXISTS example_drafts (
  ref TEXT PRIMARY KEY, space_id TEXT NOT NULL, source TEXT NOT NULL, created TEXT NOT NULL,
  body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS example_drafts_space ON example_drafts (space_id);
CREATE TABLE IF NOT EXISTS replay_runs (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, state TEXT NOT NULL, started TEXT NOT NULL, ended TEXT,
  body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS replay_runs_space ON replay_runs (space_id, started);
CREATE TABLE IF NOT EXISTS composer_drafts (
  space_id TEXT PRIMARY KEY, text TEXT NOT NULL, selection TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS asleep (
  id TEXT PRIMARY KEY, since TEXT NOT NULL, until TEXT NOT NULL, why TEXT NOT NULL, missed TEXT NOT NULL,
  created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS people_projects (
  space_id TEXT PRIMARY KEY, share_id TEXT NOT NULL UNIQUE, owner_fp TEXT NOT NULL, owner_name TEXT NOT NULL,
  role_of_me TEXT NOT NULL, created TEXT NOT NULL, told TEXT, closed INTEGER NOT NULL DEFAULT 0,
  reported INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS people_members (
  share_id TEXT NOT NULL, fp TEXT NOT NULL, name TEXT NOT NULL, pub TEXT NOT NULL, role TEXT NOT NULL,
  state TEXT NOT NULL, added TEXT NOT NULL, removed TEXT, reach TEXT, rank INTEGER NOT NULL DEFAULT 0,
  invite_id TEXT, PRIMARY KEY (share_id, fp));
CREATE TABLE IF NOT EXISTS people_invites (
  invite_id TEXT PRIMARY KEY, share_id TEXT NOT NULL, role TEXT NOT NULL, expires TEXT NOT NULL, used TEXT,
  created TEXT NOT NULL, reach TEXT);
CREATE INDEX IF NOT EXISTS people_invites_share ON people_invites (share_id);
CREATE TABLE IF NOT EXISTS people_offers (
  invite_id TEXT PRIMARY KEY, share_id TEXT NOT NULL, owner_fp TEXT NOT NULL, envelope TEXT NOT NULL,
  created TEXT NOT NULL, answered TEXT, declined TEXT);
CREATE INDEX IF NOT EXISTS people_offers_share ON people_offers (share_id);
CREATE TABLE IF NOT EXISTS people_log (
  envelope_id TEXT PRIMARY KEY, share_id TEXT NOT NULL, author_fp TEXT NOT NULL, seq INTEGER NOT NULL,
  type TEXT NOT NULL, state TEXT NOT NULL, turn INTEGER, item TEXT, envelope TEXT NOT NULL,
  received TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS people_log_author ON people_log (share_id, author_fp, seq);
CREATE UNIQUE INDEX IF NOT EXISTS people_log_turn ON people_log (share_id, turn) WHERE turn IS NOT NULL;
CREATE INDEX IF NOT EXISTS people_log_held ON people_log (share_id, author_fp, seq) WHERE turn IS NULL;
CREATE INDEX IF NOT EXISTS people_log_item ON people_log (share_id, item) WHERE item IS NOT NULL;
CREATE TABLE IF NOT EXISTS people_heads (
  share_id TEXT NOT NULL, author_fp TEXT NOT NULL, top INTEGER NOT NULL, ids TEXT NOT NULL,
  PRIMARY KEY (share_id, author_fp));
CREATE TABLE IF NOT EXISTS people_items (
  share_id TEXT NOT NULL, item TEXT NOT NULL, kind TEXT NOT NULL, local_key TEXT NOT NULL,
  of_fp TEXT NOT NULL, wire_key TEXT NOT NULL, clock INTEGER NOT NULL, author_fp TEXT NOT NULL,
  envelope_id TEXT NOT NULL, gone INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (share_id, item));
CREATE INDEX IF NOT EXISTS people_items_key ON people_items (share_id, kind, local_key);
CREATE TABLE IF NOT EXISTS people_links (
  share_id TEXT NOT NULL, fp TEXT NOT NULL, heard TEXT, tried TEXT, tries INTEGER NOT NULL DEFAULT 0,
  next_at TEXT, why TEXT, refused INTEGER NOT NULL DEFAULT 0, notice TEXT,
  notice_out INTEGER NOT NULL DEFAULT 0, accept TEXT, accept_out INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (share_id, fp));
CREATE TABLE IF NOT EXISTS people_seen (
  share_id TEXT NOT NULL, peer_fp TEXT NOT NULL, author_fp TEXT NOT NULL, top INTEGER NOT NULL,
  sent INTEGER NOT NULL, fork INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (share_id, peer_fp, author_fp));
CREATE TABLE IF NOT EXISTS people_owed (
  share_id TEXT NOT NULL, peer_fp TEXT NOT NULL, envelope_id TEXT NOT NULL,
  PRIMARY KEY (share_id, peer_fp, envelope_id));
CREATE TABLE IF NOT EXISTS people_due (
  share_id TEXT NOT NULL, peer_fp TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL,
  at INTEGER NOT NULL, PRIMARY KEY (share_id, peer_fp, sha256));
CREATE TABLE IF NOT EXISTS people_wants (
  share_id TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, name TEXT NOT NULL,
  author_fp TEXT NOT NULL, PRIMARY KEY (share_id, sha256));
CREATE TABLE IF NOT EXISTS people_reports (
  share_id TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, blocks TEXT NOT NULL,
  received TEXT NOT NULL, PRIMARY KEY (share_id, version));
CREATE TABLE IF NOT EXISTS buildups (
  id TEXT PRIMARY KEY, space_id TEXT, state TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS buildups_space ON buildups (space_id);
CREATE TABLE IF NOT EXISTS space_reads (
  space_id TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, label TEXT NOT NULL, signed TEXT NOT NULL,
  gone TEXT, PRIMARY KEY (space_id, kind, ref));
CREATE TABLE IF NOT EXISTS workspaces (
  space_id TEXT PRIMARY KEY, buildup_id TEXT NOT NULL, spec TEXT NOT NULL, signed TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS develop_state (
  space_id TEXT PRIMARY KEY, body TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS open_projects (
  space_id TEXT PRIMARY KEY, folder TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS many (
  id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS many_round (
  id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS many_projects (
  space_id TEXT PRIMARY KEY, folder TEXT NOT NULL, body TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS many_days (
  space_id TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (space_id, day)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS many_days_day ON many_days (day, space_id, n);
CREATE TABLE IF NOT EXISTS many_inventory (
  space_id TEXT PRIMARY KEY, body TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reuse_playbooks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, made TEXT NOT NULL, body TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, status TEXT NOT NULL, started TEXT NOT NULL,
  night TEXT, body TEXT NOT NULL, place TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS agent_runs_space ON agent_runs (space_id, started);
CREATE INDEX IF NOT EXISTS agent_runs_working ON agent_runs (id) WHERE status = 'running';
CREATE TABLE IF NOT EXISTS work_load (
  at TEXT PRIMARY KEY, ram REAL, cpu REAL, runs INTEGER NOT NULL, agents INTEGER NOT NULL,
  agents_mb INTEGER, waited INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS project_readings (
  space_id TEXT PRIMARY KEY, body TEXT NOT NULL, at TEXT NOT NULL, own TEXT);
CREATE TABLE IF NOT EXISTS journal (
  day TEXT PRIMARY KEY, page TEXT NOT NULL, projects TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS labs (
  space_id TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lab_rounds (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, n INTEGER NOT NULL, rev INTEGER NOT NULL,
  source TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS lab_rounds_worked ON lab_rounds (space_id, created)
  WHERE source NOT IN ('draft', 'page');
CREATE UNIQUE INDEX IF NOT EXISTS lab_rounds_n ON lab_rounds (space_id, n);
CREATE INDEX IF NOT EXISTS lab_rounds_created ON lab_rounds (created, space_id, source);
CREATE TABLE IF NOT EXISTS swarms (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL,
  body TEXT NOT NULL, place TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS swarms_space ON swarms (space_id, created);
CREATE TABLE IF NOT EXISTS swarm_jobs (
  job TEXT NOT NULL, peer_id TEXT NOT NULL, space_id TEXT NOT NULL, status TEXT NOT NULL,
  created TEXT NOT NULL, body TEXT NOT NULL, place TEXT NOT NULL, PRIMARY KEY (peer_id, job));
CREATE INDEX IF NOT EXISTS swarm_jobs_space ON swarm_jobs (space_id);
CREATE TABLE IF NOT EXISTS swarm_helping (space_id TEXT PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS both_projects (
  space_id TEXT PRIMARY KEY, charge TEXT NOT NULL, served INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS both_devices (
  space_id TEXT NOT NULL, device TEXT NOT NULL, state TEXT NOT NULL, cursor INTEGER NOT NULL DEFAULT 0,
  heard TEXT, PRIMARY KEY (space_id, device));
CREATE TABLE IF NOT EXISTS both_items (
  space_id TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, stamp INTEGER NOT NULL, device TEXT NOT NULL,
  seen TEXT NOT NULL, was INTEGER NOT NULL, sha TEXT NOT NULL, gone INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL, PRIMARY KEY (space_id, kind, key));
CREATE UNIQUE INDEX IF NOT EXISTS both_items_seq ON both_items (space_id, seq);
CREATE TABLE IF NOT EXISTS both_kept (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL,
  device TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS both_kept_space ON both_kept (space_id, at);
CREATE TABLE IF NOT EXISTS both_runs (
  space_id TEXT NOT NULL, id TEXT NOT NULL, device TEXT NOT NULL, status TEXT NOT NULL, started TEXT NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (space_id, id));
CREATE TABLE IF NOT EXISTS both_forgotten (
  space_id TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, at TEXT NOT NULL,
  PRIMARY KEY (space_id, kind, ref));
CREATE TABLE IF NOT EXISTS consults (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, surface TEXT NOT NULL, ref TEXT NOT NULL,
  body TEXT NOT NULL, state TEXT NOT NULL, started TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS consults_ref ON consults (surface, ref, started);
CREATE TABLE IF NOT EXISTS own_sets (
  space_id TEXT PRIMARY KEY, rev INTEGER NOT NULL, language TEXT NOT NULL, region TEXT,
  readings TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS own_kinds (
  space_id TEXT NOT NULL, key TEXT NOT NULL, spec TEXT NOT NULL, since TEXT NOT NULL, retired TEXT,
  PRIMARY KEY (space_id, key));
CREATE TABLE IF NOT EXISTS own_values (
  space_id TEXT NOT NULL, key TEXT NOT NULL, spec TEXT NOT NULL, PRIMARY KEY (space_id, key));
CREATE TABLE IF NOT EXISTS own_figures (
  space_id TEXT NOT NULL, key TEXT NOT NULL, spec TEXT NOT NULL, signed TEXT, PRIMARY KEY (space_id, key));
CREATE TABLE IF NOT EXISTS own_lists (
  space_id TEXT NOT NULL, key TEXT NOT NULL, spec TEXT NOT NULL, PRIMARY KEY (space_id, key));
CREATE TABLE IF NOT EXISTS pages (
  space_id TEXT NOT NULL, n INTEGER NOT NULL, day TEXT NOT NULL, by TEXT NOT NULL, asked TEXT NOT NULL,
  code TEXT NOT NULL, html TEXT NOT NULL, promise TEXT NOT NULL, found TEXT NOT NULL, read TEXT NOT NULL,
  used INTEGER NOT NULL, PRIMARY KEY (space_id, n));
CREATE TABLE IF NOT EXISTS page_changes (
  space_id TEXT NOT NULL, n INTEGER NOT NULL, by TEXT NOT NULL, words TEXT NOT NULL, before TEXT,
  page_before INTEGER, touched TEXT NOT NULL, of TEXT, day TEXT NOT NULL, undone TEXT,
  PRIMARY KEY (space_id, n));
CREATE TABLE IF NOT EXISTS page_visits (
  space_id TEXT PRIMARY KEY, seen TEXT NOT NULL, turn INTEGER NOT NULL, before_day TEXT NOT NULL,
  before_turn INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS page_runs (
  space_id TEXT PRIMARY KEY, state TEXT NOT NULL, body TEXT NOT NULL, started TEXT NOT NULL, ended TEXT);
CREATE TABLE IF NOT EXISTS page_boxes (
  space_id TEXT PRIMARY KEY, mode TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS front_pages (
  space_id TEXT NOT NULL, n INTEGER NOT NULL, by TEXT NOT NULL, made TEXT NOT NULL, same_as INTEGER,
  html TEXT NOT NULL, files TEXT NOT NULL, PRIMARY KEY (space_id, n));
CREATE TABLE IF NOT EXISTS front_first (space_id TEXT PRIMARY KEY, first TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fills (
  space_id TEXT PRIMARY KEY, state TEXT NOT NULL, body TEXT NOT NULL, change INTEGER, started TEXT NOT NULL,
  ended TEXT);
CREATE TABLE IF NOT EXISTS makings (
  space_id TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS making_steps (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, n INTEGER NOT NULL, rev INTEGER NOT NULL,
  who TEXT NOT NULL, what TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS making_steps_n ON making_steps (space_id, n);
""" + "".join(
    # A twin's parts, one table each: `owner` is the twin (a turn's is its mission), `body` the row's JSON;
    # a preview's id is the hash of the voice it was written for.
    f"""CREATE TABLE IF NOT EXISTS {t} (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE INDEX IF NOT EXISTS {t}_space ON {t} (space_id);
"""
    for t in (
        "twin_channels",
        "twin_dials",
        "twin_samples",
        "twin_pages",
        "twin_chores",
        "twin_memory",
        "twin_examples",
        "twin_missions",
        "twin_turns",
        "twin_previews",
    )
)

#: A project's records and its report (business Phase 1), each with `space_id`: erased with the space.
#: The report's refused compositions (ADR 0044) and what an outside host may see of it go with it.
RECORD_TABLES = (
    "records",
    "reports",
    "report_pins",
    "report_rejections",
    "report_shares",
    "routines",
    "routine_runs",
    "standing_found",  # what a schedule found before, as digests (standing, LIFECYCLE.md)
    "item_details",  # the layer under a checklist line, by the line's key (COMPOSITION.md 4, 6)
)

#: A project's process apps and their instances on paired devices (ADR 0025, 0026): erased with the space.
APP_TABLES = ("apps", "app_remotes")

#: The outside agents a project connected and the notes they left (spark agent-leases): erased with
#: the space. Only the rows are kept; a token lives in memory and ends with the daemon.
AGENT_TABLES = ("agent_leases", "agent_notes")

#: What connected apps did in a project (an ask, a routine run, a card they caused): erased with the
#: space. The apps themselves (`links`) belong to no project; an erased one is taken off the projects
#: each names (`athena.links.store.unname`).
LINK_TABLES = ("link_uses",)

#: The action receipts of a project (ADR 0041) and the operations they settle (ADR 0056): erased with the
#: space, like its cards.
AUDIT_TABLES = ("receipts", "operations")

#: What she kept, ended and joined by herself (ADR 0180), one row for each line, with ids and no words; and
#: the digests of facts the person forgot or took back, which she never keeps by herself again. Erased with
#: the space.
TIDY_TABLES = ("tidy_lines", "tidy_never")

#: What the person signed that Athena may read in a project, one row for each source, and when they took it
#: back (ADR 0139): erased with the space.
READ_TABLES = ("space_reads",)

#: The space a `ledger` row is filed under once its project is erased (ADR 0058): each model call stays,
#: so what was spent stays true, under no project and without its tag or error. Never a project's id.
ERASED_SPACE = "erased"

#: A project's model calls running now, each holding its estimate against the project's limits
#: (ADR 0062): erased with the space, whose limits go with it. A call still running then files its
#: ledger row under `ERASED_SPACE` when it ends.
SPEND_TABLES = ("spend_holds",)

#: A project's judged examples, the raw context of drafts still waiting for a judgement (ADR 0053) and
#: its replays (ADR 0054): erased with the space.
REPLAY_TABLES = ("examples", "example_drafts", "replay_runs")

#: A shared project's people (ADR 0066, ADR 0070), each keyed by its `share_id`: erasing the project ends
#: every membership, its invitations, the offer that brought it here, every envelope, where each person's
#: copy stands and the owner's report versions it was sent (spaces.erase). `people_projects`, which links
#: the share to the project, goes by `space_id`.
PEOPLE_TABLES = (
    "people_members",
    "people_invites",
    "people_offers",
    "people_log",
    "people_heads",
    "people_items",
    "people_links",
    "people_seen",
    "people_owed",
    "people_due",
    "people_wants",
    "people_reports",
)

#: An open-ended project's folder, roadmap and how it is worked (LIFECYCLE.md, 6), by `space_id`: erased
#: with the space, its readable copy with it.
OPEN_TABLES = ("open_projects",)

#: The folder a project stands for that she looks after and works nothing in, how it stands, and the days
#: somebody worked there (ADR 0189) and what code finds in it (ADR 0191).
MANY_TABLES = ("many_projects", "many_days", "many_inventory")

#: A project's build-ups (ADR 0080, 0091): the one that grows it or made it, and the workspace spec its
#: signature built. A build-up not yet signed for a new project has no `space_id` until it is.
BUILDUP_TABLES = ("buildups", "workspaces")
#: After delivery (ADR 0094): the path a project signed, its outcome as it stood then and the playbook it
#: started from, by `space_id`: erased with the space. Reuse playbooks (`reuse_playbooks`) hold no project's
#: id and outlive the project they were made from.
DEVELOP_TABLES = ("develop_state",)
#: What coding agents did in a project (LIFECYCLE.md, 6): each run's report, and in `place` the folders and
#: commits on this computer; `night` is the night it was started by itself. Erased with the space.
#: So are its swarms, what this computer did in it for a paired one, and which of them may ask.
RUN_TABLES = ("agent_runs", "swarms", "swarm_jobs", "swarm_helping")
#: One project on several computers of one person (ADR 0206): that it is, with which computers, the version
#: of each thing in it, what gave way to a later change, the runs made elsewhere, and who does what nobody
#: asked for. Erased with the space; the other computers keep their copies.
BOTH_TABLES = (
    "both_projects",
    "both_devices",
    "both_items",
    "both_kept",
    "both_runs",
    "both_forgotten",  # the sources the person forgot in it, which the other computers forget too
)
#: A design worked on in Think lab and every round of it (ADR 0101), by `space_id`: erased with the space.
LAB_TABLES = ("labs", "lab_rounds")
#: How a project stands in her reading, and the person's word on it (ADR 0197): erased with the space.
READING_TABLES = ("project_readings",)
#: The questions the person put to other makers' models, and what they said (ADR 0135): erased with the
#: space. One asked in a build-up that is not signed yet has no project ("") until it is.
CONSULT_TABLES = ("consults",)

#: A page of her own: what the project keeps that is its own (`own_sets` holds the set's revision, language,
#: region and readings; the four after it one row for each kind, value, figure and list), the page's versions
#: with their code (`pages.html`; `code` is its sha256), every change to the page or its records with what
#: stood before it (`before`: JSON by "kind:key"; NULL once a forgotten source took it), what is being put
#: in, when they were last on it (`page_visits`), how far the writing of it came (`page_runs`), and the box
#: under it (`page_boxes`): how she changes it, what waits for a yes there and what was said last.
#: All by `space_id`: erased with the space. The records themselves are rows of `records`, kind `own`.
PAGE_TABLES = (
    "own_sets",
    "own_kinds",
    "own_values",
    "own_figures",
    "own_lists",
    "pages",
    "page_changes",
    "fills",
    "page_visits",
    "page_runs",
    "page_boxes",
)

#: The page of a project added from a folder (ADR 0240), by `space_id`: erased with the space. `front_pages`
#: holds every version, the newest standing (`same_as`: it is that earlier one again, whose code is not kept
#: twice; 0: the page was taken off), and `front_first` which of page and work view the person opens first.
FRONT_TABLES = ("front_pages", "front_first")

#: For a count of `records`: a row that stands for something kept. A value told for the whole project is no
#: record, and nor is one of the project's own that was taken out.
COUNTED = (
    "(records.kind != 'own' OR (records.key NOT LIKE 'value:%' AND NOT EXISTS (SELECT 1 FROM records r"
    " WHERE r.space_id = records.space_id AND r.kind = 'own' AND r.key = records.key AND r.rev = (SELECT"
    " MAX(m.rev) FROM records m WHERE m.space_id = r.space_id AND m.kind = 'own' AND m.key = r.key)"
    " AND json_extract(r.body, '$.gone'))))"
)
#: An Athena being made and every step of it (ADR 0192), by `space_id`: erased with the space.
MAKING_TABLES = ("makings", "making_steps")

#: Every table a twin keeps, each with `space_id`: erasing a space empties them (spaces.erase).
TWIN_TABLES = (
    "twins",
    "twin_channels",
    "twin_dials",
    "twin_samples",
    "twin_pages",
    "twin_chores",
    "twin_memory",
    "twin_examples",
    "twin_missions",
    "twin_turns",
    "twin_previews",
)

# Columns added after a table first shipped: (table, column, type). `CREATE TABLE IF NOT EXISTS` leaves
# an older table as it was, so migrate() adds each one that is missing.
_ADDED = (
    ("files", "reading", "TEXT"),  # ADR 0139: how far she has read it; NULL when nobody asked her to
    ("files", "unread", "TEXT"),  # what she could not read of it, as phrases
    ("files", "ask", "TEXT"),  # the card that asks whether an engine may look at its pictures
    ("files", "days", "TEXT"),  # how its days with slashes are read (`FileDays`)
    ("drafts", "expected", "TEXT"),
    ("drafts", "views", "TEXT"),
    ("drafts", "ask", "TEXT"),
    ("drafts", "practice", "TEXT"),
    ("drafts", "sites", "TEXT"),
    ("drafts", "job", "TEXT"),  # ADR 0020: the last background job (write, preview, test run)
    ("drafts", "notes", "TEXT"),  # what the person said while she worked (pre-fills the key)
    ("drafts", "rubbed", "TEXT"),  # her guesses the person rubbed out (labels)
    ("cards", "outcome", "TEXT"),
    ("cards", "label_code", "TEXT"),  # the label's code and values, JSON (arabic.md, Decisions); NULL none
    ("cards", "clean", "INTEGER"),  # 1: filed by a turn that had read nothing from outside (ADR NEXT-w)
    ("spaces", "kinds", "TEXT"),  # business Phase 1: the record kinds a project keeps, JSON list
    ("spaces", "core_recall", "INTEGER"),  # ADR 0038: 0 keeps core's facts out; NULL or 1 lets them in
    ("spaces", "phase", "TEXT"),  # delivered or closed; NULL = active (projects.md)
    ("spaces", "life", "TEXT"),  # LIFECYCLE.md: once or open; NULL = static
    ("spaces", "engine", "TEXT"),  # ADR 0032 as amended: the project's own engine; empty follows Settings
    ("spaces", "model", "TEXT"),  # the model for that engine; empty is the engine's default
    ("spaces", "life", "TEXT"),  # LIFECYCLE.md: once or open; NULL is static, the default
    ("spaces", "expires", "TEXT"),  # a once-need only: when it is forgotten
    ("spaces", "kept_turn", "TEXT"),  # kept from a need: the answer it was kept with; "" for none
    ("turns", "parts", "TEXT"),  # an Athena turn's parts in emitted order, JSON list (her window)
    ("turns", "duration_ms", "INTEGER"),  # ADR 0024: how long an Athena turn took, start to stored
    ("turns", "stopped", "TEXT"),  # ADR 0024: why the engine stopped the turn, in plain words
    ("turns", "picked", "INTEGER"),  # ADR 0028: 1 on a person's turn that picked her suggestion
    ("turns", "answers", "TEXT"),  # the question a reply answers, by its turn id
    ("turns", "app", "TEXT"),  # the connected app that asked, on its question and on her answer; NULL none
    # ADR 0039: where a memory came from, NULL on a row stored before it was kept
    ("memory", "by", "TEXT"),  # person, athena, twin, agent or device
    ("memory", "turn_id", "TEXT"),  # the person's turn it came from
    ("memory", "card_id", "TEXT"),  # the signed card that wrote it
    ("memory", "device", "TEXT"),  # the paired device it was received from; NULL = this computer
    ("memory", "edited", "TEXT"),  # when the person last changed its words
    # ADR 0064: what the turn it came from had read from outside (a page, an app, the records); NULL none
    ("memory", "read", "TEXT"),
    ("memory_trash", "read", "TEXT"),  # a deleted row keeps every column (memory._COLUMNS)
    ("records", "origin_kind", "TEXT"),  # ADR 0042: where a revision came from (OriginKind)
    ("records", "origin_ref", "TEXT"),  # ADR 0042: that source's identity; "" when not named
    # a row of kind `own`: the line of `page_changes` it was written under; -n: line n was taken back
    ("records", "change", "INTEGER"),
    ("spaces", "spend_month_usd", "REAL"),  # ADR 0043: the project's monthly limit; NULL is none
    ("spaces", "spend_turn_usd", "REAL"),  # ADR 0043: its limit for one turn; NULL is none
    ("spaces", "replay_hold", "INTEGER"),  # ADR 0055: 1 replays before switching; NULL or 0 does not
    ("spaces", "replay_bar", "INTEGER"),  # ADR 0055: the agreement it asks of a replay; NULL is the default
    ("ledger", "tag", "TEXT"),  # what a call was for within its surface (a report's layout marker); NULL none
    ("ledger", "effort", "TEXT"),  # how hard a program was asked to think (ADR 0135); NULL its default
    # ADR 0197: the Claude account a call ran on; NULL on another engine and on a call from before this
    ("ledger", "account", "TEXT"),
    # ADR 0045: a report version's question and bound kinds (the layout catalogue's key), how each part
    # came to be there, why it was saved, whether a pin saved it, and the layout it reused; NULL on a
    # version saved before (a composition, every part composed).
    ("reports", "question", "TEXT"),
    ("reports", "kinds", "TEXT"),
    ("reports", "made", "TEXT"),
    ("reports", "saved", "TEXT"),
    ("reports", "pinned", "INTEGER"),
    ("reports", "reused", "TEXT"),
    # ADR 0060: what each shared part meant when it was chosen (its kind, binding and settings), JSON by
    # block id; NULL on a share kept before, which withholds every part until chosen again.
    ("report_shares", "meaning", "TEXT"),
    ("routines", "can_wait", "INTEGER"),  # ADR 0072: 1 is held while a plan is low; NULL or 0 never waits
    ("routines", "ask", "TEXT"),  # LIFECYCLE.md, 5: what a `fetch` keeps from its page
    ("routines", "at_time", "TEXT"),  # HH:MM for a `fetch` set for one time of day; NULL: every cadence_s
    ("spaces", "seen_at", "TEXT"),  # LIFECYCLE.md, 5: when the person last looked at what changed
    ("spaces", "rev", "INTEGER"),  # ADR 0050: the project's revision its regions carry; NULL is 0
    # ADR 0070: NULL until a shared project considered sending this row to the people it is shared with
    ("records", "shared", "INTEGER"),
    ("files", "shared", "INTEGER"),
    ("sites", "for_schedule", "INTEGER"),  # 1: trusted only for a schedule, and goes with the last one
    # ADR 0119: what an exchange outside any project was about, on both its turns; NULL when unsure
    ("turns", "focus", "TEXT"),
    ("turns", "focus_space", "TEXT"),
    ("memory", "personal", "INTEGER"),  # 1: between her and the person, in no project; NULL is not
    ("memory", "about", "TEXT"),  # the project a core exchange was about, which recalls it
    ("memory_trash", "personal", "INTEGER"),
    ("memory_trash", "about", "TEXT"),
    # ADR 0137: 1 on a fact that is before her in every turn it reaches; NULL is not
    ("memory", "always", "INTEGER"),
    ("memory_trash", "always", "INTEGER"),
    ("memory_trash", "now_id", "TEXT"),  # the fact that took the place of a wrong one; NULL: it was deleted
    ("memory_trash", "did", "TEXT"),  # as `memory_was.did` (memory_past.py), or `memory_told.CLEARED`
    # ADR 0180: 1 on an exchange she has gone over for what it leaves to keep; NULL is not yet
    ("memory", "tidied", "INTEGER"),
    ("memory_trash", "tidied", "INTEGER"),
    ("memory_was", "tidied", "INTEGER"),
    ("pages", "kind", "TEXT"),  # ADR 0177: what sort of page; NULL is "picture"
    ("pages", "look", "TEXT"),  # the folder under pages/looks whose sheet it wears; NULL: the frame's alone
    ("pages", "theme", "TEXT"),  # its own look (`PageTheme`), JSON; NULL or {}: the window's
    ("pages", "drawings", "TEXT"),  # name -> code, JSON
    ("pages", "lines", "TEXT"),  # her words on it, each with what it rests on (`PageLine`), JSON
    ("pages", "made", "TEXT"),  # day and hour
    ("pages", "dropped", "INTEGER"),  # 1: a try that did not open or a mend that made it worse; never shown
    ("spaces", "partner_sight", "INTEGER"),  # 0 closed to it, 1 opened by the person; NULL by its engine
    ("spaces", "character", "TEXT"),  # ADR NEXT-a (lumen.md): how its page wears Lumen, JSON; NULL is none
    # ADR 0197 (memory_told.py): the ids of the memories and exchanges she wrote it out of
    ("journal", "given", "TEXT NOT NULL DEFAULT '[]'"),
    ("project_readings", "given", "TEXT NOT NULL DEFAULT '[]'"),
    ("project_readings", "lost", "TEXT"),  # when her half went with one of them; NULL once she read it again
    ("turns", "untold", "INTEGER"),  # 1: a memory of it was forgotten, so she writes nothing out of it
    ("spaces", "making", "INTEGER NOT NULL DEFAULT 0"),  # ADR 0192: 1 for an Athena being made
)

#: Indexes over columns `_ADDED` brings: what a shared project has not considered yet, in order written; and
#: with `receipts_at` and `lab_rounds_created`, all that says on which days something was done (`home.DAYS`),
#: so that no row is read for it (docs/features/home.md has what they save and what they cost).
_LATE = (
    "DROP INDEX IF EXISTS turns_space",  # `turns_last` answers everything it did
    # decided cards, in the order they were decided: they only ever grow, and a window shows the last ones
    "CREATE INDEX IF NOT EXISTS cards_decided ON cards (COALESCE(resolved, created))"
    " WHERE state != 'waiting'",
    # the runs that found something, which are few beside those that found nothing
    f"CREATE INDEX IF NOT EXISTS routine_runs_news ON routine_runs (space_id, {RUN_ENDED})"
    f" WHERE {RUN_NEWS} > 0",
    # what is still open, which is little beside what was ever asked or promised
    f"CREATE INDEX IF NOT EXISTS records_open ON records (space_id, kind, key, rev) WHERE {RECORD_OPEN}",
    "CREATE INDEX IF NOT EXISTS records_unshared ON records (space_id) WHERE shared IS NULL",
    "CREATE INDEX IF NOT EXISTS files_unshared ON files (space_id) WHERE shared IS NULL",
    # the few facts every turn is given whole
    "CREATE INDEX IF NOT EXISTS memory_always ON memory (space_id) WHERE always = 1",
    # the newest facts of a space, by the day they were said
    "CREATE INDEX IF NOT EXISTS memory_newest ON memory (space_id, kind, created)",
    # and of every space together: what was kept, or said, on a day
    "CREATE INDEX IF NOT EXISTS memory_day ON memory (kind, created)",
    # what she tidied on a day, in every place
    "CREATE INDEX IF NOT EXISTS tidy_lines_day ON tidy_lines (day)",
    # the exchanges she has not gone over yet
    "CREATE INDEX IF NOT EXISTS memory_unread ON memory (space_id, created)"
    " WHERE kind = 'episode' AND tidied IS NULL",
    "CREATE INDEX IF NOT EXISTS turns_created ON turns (created, space_id, app)",
    "CREATE INDEX IF NOT EXISTS records_created ON records (created, space_id, by, origin_ref)",
)

#: The first people tables (wire 1) are told by this one, which wire 2 does not have. No release carried
#: them, and an envelope of wire 1 cannot be verified under wire 2, so they are dropped, not read
#: (ADR 0070). Every project and record stays; only the link to the people it was shared with ends.
_PEOPLE_V1 = "people_outbox"

# External-content index over memory.text, kept current by triggers so a delete anywhere stays honest. One
# statement each: `executescript` would end the transaction an upgrade runs in.
_FTS = (
    "CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(text, content='memory', content_rowid='rowid')",
    """CREATE TRIGGER IF NOT EXISTS memory_ai AFTER INSERT ON memory BEGIN
  INSERT INTO memory_fts(rowid, text) VALUES (new.rowid, new.text);
END""",
    """CREATE TRIGGER IF NOT EXISTS memory_ad AFTER DELETE ON memory BEGIN
  INSERT INTO memory_fts(memory_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
END""",
    """CREATE TRIGGER IF NOT EXISTS memory_au AFTER UPDATE OF text ON memory BEGIN
  INSERT INTO memory_fts(memory_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
  INSERT INTO memory_fts(rowid, text) VALUES (new.rowid, new.text);
END""",
)

# The words a fact may be asked for with (ADR 0187) are of these very words of it: they go when it goes, is
# ended or is corrected, wherever that is written.
_WORDS_GO = (
    """CREATE TRIGGER IF NOT EXISTS memory_words_gone AFTER DELETE ON memory BEGIN
  DELETE FROM memory_words WHERE id = old.id;
END""",
    """CREATE TRIGGER IF NOT EXISTS memory_words_old AFTER UPDATE OF text ON memory BEGIN
  DELETE FROM memory_words WHERE id = old.id;
END""",
)
_WORDS_FTS = (
    "CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts_words"
    " USING fts5(words, content='memory_words', content_rowid='n')",
    """CREATE TRIGGER IF NOT EXISTS memory_words_ai AFTER INSERT ON memory_words BEGIN
  INSERT INTO memory_fts_words(rowid, words) VALUES (new.n, new.words);
END""",
    """CREATE TRIGGER IF NOT EXISTS memory_words_ad AFTER DELETE ON memory_words BEGIN
  INSERT INTO memory_fts_words(memory_fts_words, rowid, words) VALUES ('delete', old.n, old.words);
END""",
)

#: The first SQLite whose FTS5 takes the persistent `secure-delete` option (ADR 0058): a delete removes
#: its words from the index's pages instead of leaving them until a merge. An index with it set is not
#: readable by an older FTS5 once a row was deleted, so it is set only from this version on.
FTS_SECURE_DELETE = (3, 42, 0)


#: The pages the connection keeps in memory: SQLite's own 2 MB is less than one read of a project list of
#: hundreds goes through.
CACHE_KB = 16_000


_MAKES = re.compile(r"CREATE (UNIQUE INDEX|INDEX|TABLE) IF NOT EXISTS (\w+)")
_MADE = [(m[1], m[2]) for m in _MAKES.finditer(_TABLES + ";".join(_LATE))]
#: Every table, and every column added to one, that this Athena keeps something in. The data remembers the
#: names of the Athena that used it last; one that is not here was made by a newer one.
NAMES = frozenset({name for kind, name in _MADE if kind == "TABLE"} | {f"{t}.{c}" for t, c, _ in _ADDED})


def _missing(db: sqlite3.Connection) -> bool:
    """Whether the database lacks a table, a column or an index of this Athena's."""
    have = {str(r[0]) for r in db.execute("SELECT name FROM sqlite_master")}
    if _PEOPLE_V1 in have or not have.issuperset(name for _, name in _MADE):
        return True
    columns = {t: {r[1] for r in db.execute(f"PRAGMA table_info({t})")} for t in {t for t, _, _ in _ADDED}}
    return any(column not in columns[table] for table, column, _ in _ADDED)


def _add_what_is_missing(db: sqlite3.Connection) -> None:
    """Adds each table, column and index the data does not have yet."""
    names = {str(r[0]) for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    if _PEOPLE_V1 in names:
        for name in names:
            if name.startswith("people_"):
                db.execute(f"DROP TABLE {name}")
    for stmt in _TABLES.split(";"):
        if stmt.strip():
            db.execute(stmt)
    for table, column, kind in _ADDED:
        if column not in {r[1] for r in db.execute(f"PRAGMA table_info({table})")}:
            db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
    for stmt in _LATE:
        db.execute(stmt)


#: What brings data from one version to the next, in order: the first takes it to 1, and its docstring says
#: what it does. A step is only ever added at the end, and runs once, in the transaction of the whole upgrade.
#: The first also runs whenever something is missing, whatever the version.
STEPS: tuple[Callable[[sqlite3.Connection], None], ...] = (_add_what_is_missing,)
SCHEMA_VERSION = len(STEPS)


def _used_by(db: sqlite3.Connection) -> tuple[int, frozenset[str]]:
    """The version of the data, and the names of the Athena that used it last: 0 and none before this was
    kept. The version is `user_version`: an Athena from before that writes 1 over `meta.schema_version`."""
    version = int(db.execute("PRAGMA user_version").fetchone()[0])
    if version == 0:
        return 0, frozenset()
    row = db.execute("SELECT value FROM meta WHERE key = 'names'").fetchone()
    return version, frozenset(json.loads(row[0])) if row else frozenset()


def _refuse_newer(db: sqlite3.Connection, data: Path) -> None:
    """Raises `copies.Unopened` for data a newer Athena used last. Names this one does not know say so only at
    its own version: in older data they are what a step since then took out."""
    version, names = _used_by(db)
    if version > SCHEMA_VERSION or (version == SCHEMA_VERSION and not names <= NAMES):
        raise copies.newer(data, f"{version}.{len(names)}")


def _look(path: Path) -> sqlite3.Connection:
    """A connection that only reads. While the app has the file open (its write-ahead log is beside it) it
    reads through the log, so it sees the app's last writes. Otherwise it reads the file as it is and creates
    nothing beside it (`immutable`)."""
    live = path.with_name(path.name + "-wal").exists()
    return sqlite3.connect(
        f"{path.resolve().as_uri()}?mode=ro{'' if live else '&immutable=1'}",
        uri=True,
        check_same_thread=False,
        isolation_level=None,
    )


def readable[R, T](what: str, rows: Iterable[R], read: Callable[[R], T | None]) -> list[T]:
    """What `read` makes of each row, without those it makes nothing of. One it cannot read is left out too,
    and the kind of its error logged, never its words: for a read over every project, which one broken row
    must not take down."""
    out: list[T] = []
    for r in rows:
        try:
            made = read(r)
        except Exception as e:
            log.warning("%s could not be read and was left out (%s)", what, type(e).__name__)
        else:
            if made is not None:
                out.append(made)
    return out


class Store:
    """One connection, serialised by a lock; the daemon is the only writer. A read that takes seconds has a
    connection of its own (`snapshot`)."""

    def __init__(self, path: Path | str) -> None:
        self._lock = threading.RLock()
        self._depth = 0
        self._logged = str(path) != ":memory:"  # a file keeps a write-ahead log; memory keeps none
        self.data = Path(path).parent if self._logged else None  # the data folder, where its copies lie
        if self.data is not None and Path(path).is_file() and Path(path).stat().st_size:
            with closing(_look(Path(path))) as db:  # before anything is written, the log's file included
                _refuse_newer(db, self.data)
        self._db = sqlite3.connect(str(path), check_same_thread=False, isolation_level=None)
        self._db.row_factory = sqlite3.Row
        self._path = Path(path) if self._logged else None
        self._reads = 0  # snapshots open now
        self._owed = False  # a checkpoint they put off
        self._news: set[tuple[str, str]] = set()
        self.heard: Callable[[set[tuple[str, str]]], None] | None = None  # what `tell` names, once written
        if self._logged:
            self._db.execute("PRAGMA journal_mode=WAL")
            self._db.execute(f"PRAGMA cache_size=-{CACHE_KB}")
        self._db.execute("PRAGMA foreign_keys=ON")
        # ADR 0058: a delete overwrites what it removed, in its page and in a page it frees, so deleted
        # words are not left in the file. It costs some write speed (measured in the ADR).
        self._db.execute("PRAGMA secure_delete=ON")
        self.fts = False  # set by migrate(): whether FTS5 is compiled in
        self.read_only = False  # True only for `reading`: a part's start-up write is skipped
        try:
            self.migrate()
        except BaseException:
            self._db.close()
            raise

    @classmethod
    def reading(cls, path: Path) -> Store:
        """The store opened only to read (ADR 0063): no migration, no change of journal, and any write
        raises. Data a newer Athena used last is refused here too."""
        path = Path(path)
        found = cls.__new__(cls)
        found._lock = threading.RLock()
        found._depth = 0
        found.data = path.parent
        found._db = _look(path)
        try:
            _refuse_newer(found._db, path.parent)
        except BaseException:
            found._db.close()
            raise
        found._db.row_factory = sqlite3.Row
        found._logged = False  # it writes nothing, so it has nothing to checkpoint
        found._path = None
        found._reads = 0
        found._owed = False
        found._news, found.heard = set(), None
        found.read_only = True
        found._db.execute("PRAGMA query_only=ON")
        try:  # whether recall has its index here, as `migrate` would have found it
            found._db.execute("SELECT rowid FROM memory_fts LIMIT 0")
            found._db.execute("SELECT rowid FROM memory_fts_words LIMIT 0")
            found.fts = True
        except sqlite3.OperationalError:
            found.fts = False
        return found

    @property
    def db(self) -> sqlite3.Connection:
        return self._db

    @contextmanager
    def tx(self) -> Iterator[sqlite3.Connection]:
        """Holds the lock and one transaction; a nested `tx` joins the outer one."""
        news: set[tuple[str, str]] = set()
        with self._lock:
            outer = self._depth == 0
            if outer:
                self._db.execute("BEGIN IMMEDIATE")
            self._depth += 1
            try:
                yield self._db
            except BaseException:
                self._depth -= 1
                if outer:
                    self._news = set()
                if outer and self._db.in_transaction:  # SQLite ends it itself on a full disk
                    self._db.execute("ROLLBACK")
                raise
            self._depth -= 1
            if outer:
                news, self._news = self._news, set()
                self._db.execute("COMMIT")
        if news and self.heard is not None:
            self.heard(news)

    def tell(self, *what: tuple[str, str]) -> None:
        """In a transaction: `heard` is told this once all of it is written, each thing once, and nothing when
        it is not."""
        with self.tx():
            self._news.update(what)

    @contextmanager
    def snapshot(self) -> Iterator[sqlite3.Connection]:
        """A connection of its own that only reads, over the store as it stands now, for a read of seconds
        (ADR 0124): it holds no lock, so everyone else reads and writes meanwhile, and none of what they
        write shows in it. In memory there is one connection only, so there it is a transaction."""
        if self._path is None:
            with self.tx() as db:
                yield db
            return
        db = sqlite3.connect(
            f"{self._path.resolve().as_uri()}?mode=ro",
            uri=True,
            check_same_thread=False,
            isolation_level=None,
        )
        with self._lock:
            self._reads += 1
        try:
            db.row_factory = sqlite3.Row
            db.execute("BEGIN")
            db.execute("SELECT 1 FROM sqlite_master LIMIT 1").fetchone()  # the first read is what fixes it
            yield db
        finally:
            db.close()
            with self._lock:
                self._reads -= 1
                if self._owed:  # words deleted meanwhile are still in the log (ADR 0058)
                    self.checkpoint()

    @contextmanager
    def still(self) -> Iterator[None]:
        """Holds the lock over several reads, so that they are of one moment: nothing the daemon writes falls
        between them. No transaction, and no other lock taken inside; only short reads, since a turn that is
        running waits to write."""
        with self._lock:
            yield

    def query(self, sql: str, params: tuple[Any, ...] = ()) -> list[sqlite3.Row]:
        with self._lock:
            return self._db.execute(sql, params).fetchall()

    def run(self, sql: str, params: tuple[Any, ...] = ()) -> int:
        """One write statement in its own transaction (or the open one); answers rowcount."""
        with self.tx() as db:
            return db.execute(sql, params).rowcount

    def written(self) -> int:
        """A number that is another one after every write of this Athena's."""
        with self._lock:
            return self._db.total_changes

    def gone_for_good(self) -> None:
        """Words were deleted for good and the delete is committed: takes the copies made before an
        upgrade (ADR 0174) and the log (ADR 0058), which held them too. Inside a transaction it does
        nothing: a delete that could still be undone costs no copy, and whoever commits calls it."""
        with self._lock:
            if not self._depth:
                copies.drop(self.data)
                self.checkpoint()

    def checkpoint(self) -> bool:
        """Copies the write-ahead log into the database file and empties the log (ADR 0058), so the
        words a delete removed are in neither. Only outside a transaction; False when it did not run
        to the end (inside one, an in-memory store, or a reader holding the log). While a snapshot is
        read it is put off to its end: SQLite would wait seconds for the reader, and everyone with it."""
        with self._lock:
            if self._depth or not self._logged:
                return False
            self._owed = self._reads > 0
            if self._owed:
                return False
            busy = self._db.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0]
            return bool(busy == 0)

    def migrate(self) -> None:
        """Brings the data to this Athena's version: a copy first (`copies.make`), then every step it has not
        had, all in one transaction. Raises `copies.Unopened`, the data as it was, when either fails."""
        with self._lock:
            version, names = _used_by(self._db)
            missing = _missing(self._db)
            due = [n for n in range(1, SCHEMA_VERSION + 1) if n > version or (n == 1 and missing)]
            if not due and names == NAMES:
                self._index()
                return
            fresh = self._db.execute("SELECT 1 FROM sqlite_master LIMIT 1").fetchone() is None
            copy: Path | None = None
            with self.tx() as db:  # nothing else writes between the copy and the steps
                if due and not fresh and self.data is not None:
                    copy = copies.make(db, self.data, version)
                for n in due:
                    self._step(db, n, copy)
                self._index()
                db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
                kept = {"schema_version": str(SCHEMA_VERSION), "names": json.dumps(sorted(NAMES))}
                db.executemany("INSERT OR REPLACE INTO meta(key, value) VALUES (?, ?)", kept.items())
                if copy is not None:  # its starts and days are counted anew
                    db.execute("DELETE FROM meta WHERE key = ?", (copies.COUNT,))
            if copy is not None:
                copies.keep_only(copy)

    def _step(self, db: sqlite3.Connection, n: int, copy: Path | None) -> None:
        step = STEPS[n - 1]
        try:
            step(db)
        except Exception as e:
            log.error("step %d of the upgrade did not go through (%s): %s", n, step.__doc__, e)
            if copy is None:  # a new folder: there is nothing to keep
                raise
            raise copies.Unopened(said("data.step", step=n, copy=copy.name)) from e

    def _index(self) -> None:
        """The recall indexes, made when not there. FTS5 not compiled in: recall falls back to LIKE."""
        db = self._db
        for stmt in _WORDS_GO:
            db.execute(stmt)
        indexes = (("memory_fts", _FTS), ("memory_fts_words", _WORDS_FTS))
        try:
            for name, made in indexes:
                had = db.execute("SELECT 1 FROM sqlite_master WHERE name = ?", (name,)).fetchone()
                for stmt in made:
                    db.execute(stmt)
                if had is None:  # a new index over rows already kept (FTS5 arrived later): fill it
                    db.execute(f"INSERT INTO {name}({name}) VALUES ('rebuild')")
            self.fts = True
        except sqlite3.OperationalError:
            self.fts = False
        if self.fts and sqlite3.sqlite_version_info >= FTS_SECURE_DELETE:  # kept by the index itself
            for name, _ in indexes:
                db.execute(f"INSERT INTO {name}({name}, rank) VALUES ('secure-delete', 1)")

    def good_start(self) -> None:
        """The daemon is up on this data: counted while a copy from before an upgrade is kept."""
        if self.data is not None and (self.data / copies.FOLDER).is_dir():
            with self.tx() as db:
                copies.count_start(db, self.data)

    def close(self) -> None:
        with self._lock:
            self._db.close()


if __name__ == "__main__":  # python -m athena.store restore <data folder>
    raise SystemExit(copies.main())
