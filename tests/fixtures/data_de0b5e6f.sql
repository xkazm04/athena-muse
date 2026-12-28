-- The database an Athena of de0b5e6f left (28 Dec 2026) after two projects, three turns on the scripted
-- engine and three facts, one of them deleted. Invented, and by hand only the deleted one's undo window: no
-- test runs into it. The recall index is made again from its rows.
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE spaces (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, brief TEXT NOT NULL, apps TEXT NOT NULL,
  hue INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL, kinds TEXT, core_recall INTEGER, phase TEXT, life TEXT, engine TEXT, model TEXT, expires TEXT, kept_turn TEXT, spend_month_usd REAL, spend_turn_usd REAL, replay_hold INTEGER, replay_bar INTEGER, seen_at TEXT, rev INTEGER, character TEXT);
CREATE TABLE memory (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, space_id TEXT NOT NULL, created TEXT NOT NULL,
  by TEXT, turn_id TEXT, card_id TEXT, device TEXT, edited TEXT, read TEXT);
CREATE TABLE memory_trash (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, space_id TEXT NOT NULL, created TEXT NOT NULL,
  by TEXT, turn_id TEXT, card_id TEXT, device TEXT, edited TEXT, at INTEGER NOT NULL, deleted TEXT NOT NULL,
  until TEXT NOT NULL, read TEXT);
CREATE TABLE memory_gone (id TEXT PRIMARY KEY, gone TEXT NOT NULL);
CREATE TABLE memory_marks (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, created TEXT NOT NULL, sha256 TEXT NOT NULL, why TEXT NOT NULL,
  at TEXT NOT NULL, device TEXT, noted TEXT NOT NULL, restored TEXT);
CREATE TABLE turns (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL,
  created TEXT NOT NULL, cost_usd REAL, card_id TEXT, parts TEXT, duration_ms INTEGER, stopped TEXT, picked INTEGER, answers TEXT, app TEXT);
CREATE TABLE cards (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, action TEXT NOT NULL, label TEXT NOT NULL,
  args TEXT NOT NULL, state TEXT NOT NULL, created TEXT NOT NULL, resolved TEXT, outcome TEXT, label_code TEXT, clean INTEGER);
CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, surface TEXT NOT NULL, space_id TEXT NOT NULL,
  engine TEXT NOT NULL, model TEXT NOT NULL, input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL,
  cost_estimated INTEGER NOT NULL, latency_ms INTEGER NOT NULL, ok INTEGER NOT NULL, error TEXT, tag TEXT);
CREATE TABLE spend_holds (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, usd REAL NOT NULL, surface TEXT NOT NULL, engine TEXT NOT NULL,
  model TEXT NOT NULL, tag TEXT, created TEXT NOT NULL, reached TEXT);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE page_reads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, space_id TEXT NOT NULL, created TEXT NOT NULL,
  app TEXT NOT NULL, tool TEXT NOT NULL, args TEXT NOT NULL, answer TEXT NOT NULL);
CREATE TABLE drafts (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, step TEXT NOT NULL, need TEXT NOT NULL, sketch TEXT NOT NULL,
  coverage TEXT NOT NULL, skipped TEXT NOT NULL DEFAULT '[]', asked TEXT NOT NULL DEFAULT '{}', chore_id TEXT,
  key TEXT, bench TEXT, verdict TEXT, note TEXT, created TEXT NOT NULL, updated TEXT NOT NULL, expected TEXT,
  views TEXT, ask TEXT, practice TEXT, sites TEXT, job TEXT, notes TEXT, rubbed TEXT);
CREATE TABLE twins (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, state TEXT NOT NULL, need TEXT NOT NULL,
  sketch TEXT NOT NULL, asked TEXT NOT NULL, ask TEXT, since TEXT, paused_because TEXT,
  created TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE files (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
  sha256 TEXT NOT NULL, origin TEXT NOT NULL, created TEXT NOT NULL, shared INTEGER);
CREATE TABLE sites (
  space_id TEXT NOT NULL, origin TEXT NOT NULL, label TEXT NOT NULL, probe_url TEXT NOT NULL,
  access TEXT NOT NULL, blocks TEXT NOT NULL, checked_at TEXT, reason TEXT, created TEXT NOT NULL, for_schedule INTEGER,
  PRIMARY KEY (space_id, origin));
CREATE TABLE records (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, rev INTEGER NOT NULL,
  body TEXT NOT NULL, by TEXT NOT NULL, created TEXT NOT NULL, origin_kind TEXT, origin_ref TEXT, shared INTEGER, UNIQUE (space_id, kind, key, rev));
CREATE TABLE reports (
  space_id TEXT NOT NULL, version INTEGER NOT NULL, spec TEXT NOT NULL, composed_at TEXT NOT NULL,
  by TEXT NOT NULL, question TEXT, kinds TEXT, made TEXT, saved TEXT, pinned INTEGER, reused TEXT, PRIMARY KEY (space_id, version));
CREATE TABLE item_details (
  space_id TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, composed TEXT NOT NULL,
  PRIMARY KEY (space_id, key));
CREATE TABLE report_pins (
  space_id TEXT NOT NULL, block_id TEXT NOT NULL, pinned_at TEXT NOT NULL, PRIMARY KEY (space_id, block_id));
CREATE TABLE report_rejections (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, at TEXT NOT NULL, question TEXT, reasons TEXT NOT NULL,
  after_version INTEGER NOT NULL);
CREATE TABLE report_shares (
  space_id TEXT PRIMARY KEY, blocks TEXT NOT NULL, fields TEXT NOT NULL, updated TEXT NOT NULL, meaning TEXT);
CREATE TABLE routines (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
  cadence_s INTEGER NOT NULL, ceiling_usd REAL NOT NULL, state TEXT NOT NULL, url TEXT,
  created TEXT NOT NULL, can_wait INTEGER, ask TEXT, at_time TEXT);
CREATE TABLE standing_found (
  space_id TEXT NOT NULL, digest TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (space_id, digest));
CREATE TABLE usage_sources (
  id TEXT PRIMARY KEY, last_ok TEXT, last_error TEXT, error_kind TEXT, checked TEXT, body TEXT);
CREATE TABLE usage_readings (
  id TEXT PRIMARY KEY, source TEXT NOT NULL, window TEXT NOT NULL, label TEXT NOT NULL,
  used_pct REAL NOT NULL, resets_at TEXT, length_s INTEGER, at TEXT NOT NULL);
CREATE TABLE usage_accounts (
  id TEXT PRIMARY KEY, label TEXT NOT NULL, folder TEXT NOT NULL, own_folder INTEGER NOT NULL,
  state TEXT NOT NULL,
  email TEXT, plan TEXT, active INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE usage_costs (
  provider TEXT NOT NULL, day TEXT NOT NULL, usd REAL NOT NULL, refreshed TEXT NOT NULL,
  PRIMARY KEY (provider, day));
CREATE TABLE usage_notices (key TEXT PRIMARY KEY, at TEXT NOT NULL);
CREATE TABLE routine_runs (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, routine_id TEXT NOT NULL, started TEXT NOT NULL, ended TEXT,
  outcome TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE apps (
  app_id TEXT PRIMARY KEY, space_id TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL,
  slug TEXT NOT NULL, address TEXT NOT NULL, argv TEXT, token_sealed TEXT, offered INTEGER NOT NULL DEFAULT 0,
  output_dir TEXT, tools TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL, checked_at TEXT, reason TEXT,
  created TEXT NOT NULL);
CREATE TABLE app_remotes (
  space_id TEXT NOT NULL, app_id TEXT NOT NULL, peer_id TEXT NOT NULL, device TEXT NOT NULL,
  remote_app_id TEXT NOT NULL, status TEXT NOT NULL, tools TEXT NOT NULL DEFAULT '[]', checked_at TEXT,
  reason TEXT, created TEXT NOT NULL, PRIMARY KEY (app_id, peer_id));
CREATE TABLE agent_leases (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, label TEXT NOT NULL, client TEXT, tools TEXT NOT NULL,
  ceiling_json TEXT, card_id TEXT, created TEXT NOT NULL, expires TEXT NOT NULL, revoked TEXT);
CREATE TABLE agent_notes (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, lease_id TEXT NOT NULL, label TEXT NOT NULL,
  text TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE links (
  id TEXT PRIMARY KEY, label TEXT NOT NULL, tools TEXT NOT NULL, space_ids TEXT, token_sha256 TEXT NOT NULL,
  card_id TEXT, created TEXT NOT NULL, signed TEXT, last_used TEXT, client TEXT, revoked TEXT);
CREATE TABLE link_uses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, link_id TEXT NOT NULL, space_id TEXT NOT NULL, what TEXT NOT NULL,
  card_id TEXT, made TEXT, at TEXT NOT NULL);
CREATE TABLE receipts (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, at TEXT NOT NULL, version INTEGER NOT NULL,
  actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, summary TEXT NOT NULL,
  idem_key TEXT NOT NULL, outcome TEXT NOT NULL, reason TEXT, card_id TEXT, lease_id TEXT);
CREATE TABLE operations (
  key TEXT PRIMARY KEY, space_id TEXT NOT NULL, action TEXT NOT NULL, actor TEXT NOT NULL, card_id TEXT,
  grant_id TEXT, digest TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE TABLE examples (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, source TEXT NOT NULL,
  verdict TEXT NOT NULL, created TEXT NOT NULL, judged TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE example_drafts (
  ref TEXT PRIMARY KEY, space_id TEXT NOT NULL, source TEXT NOT NULL, created TEXT NOT NULL,
  body TEXT NOT NULL);
CREATE TABLE replay_runs (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, state TEXT NOT NULL, started TEXT NOT NULL, ended TEXT,
  body TEXT NOT NULL);
CREATE TABLE composer_drafts (
  space_id TEXT PRIMARY KEY, text TEXT NOT NULL, selection TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE asleep (
  id TEXT PRIMARY KEY, since TEXT NOT NULL, until TEXT NOT NULL, why TEXT NOT NULL, missed TEXT NOT NULL,
  created TEXT NOT NULL);
CREATE TABLE people_projects (
  space_id TEXT PRIMARY KEY, share_id TEXT NOT NULL UNIQUE, owner_fp TEXT NOT NULL, owner_name TEXT NOT NULL,
  role_of_me TEXT NOT NULL, created TEXT NOT NULL, told TEXT, closed INTEGER NOT NULL DEFAULT 0,
  reported INTEGER NOT NULL DEFAULT 0);
CREATE TABLE people_members (
  share_id TEXT NOT NULL, fp TEXT NOT NULL, name TEXT NOT NULL, pub TEXT NOT NULL, role TEXT NOT NULL,
  state TEXT NOT NULL, added TEXT NOT NULL, removed TEXT, reach TEXT, rank INTEGER NOT NULL DEFAULT 0,
  invite_id TEXT, PRIMARY KEY (share_id, fp));
CREATE TABLE people_invites (
  invite_id TEXT PRIMARY KEY, share_id TEXT NOT NULL, role TEXT NOT NULL, expires TEXT NOT NULL, used TEXT,
  created TEXT NOT NULL, reach TEXT);
CREATE TABLE people_offers (
  invite_id TEXT PRIMARY KEY, share_id TEXT NOT NULL, owner_fp TEXT NOT NULL, envelope TEXT NOT NULL,
  created TEXT NOT NULL, answered TEXT, declined TEXT);
CREATE TABLE people_log (
  envelope_id TEXT PRIMARY KEY, share_id TEXT NOT NULL, author_fp TEXT NOT NULL, seq INTEGER NOT NULL,
  type TEXT NOT NULL, state TEXT NOT NULL, turn INTEGER, item TEXT, envelope TEXT NOT NULL,
  received TEXT NOT NULL);
CREATE TABLE people_heads (
  share_id TEXT NOT NULL, author_fp TEXT NOT NULL, top INTEGER NOT NULL, ids TEXT NOT NULL,
  PRIMARY KEY (share_id, author_fp));
CREATE TABLE people_items (
  share_id TEXT NOT NULL, item TEXT NOT NULL, kind TEXT NOT NULL, local_key TEXT NOT NULL,
  of_fp TEXT NOT NULL, wire_key TEXT NOT NULL, clock INTEGER NOT NULL, author_fp TEXT NOT NULL,
  envelope_id TEXT NOT NULL, gone INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (share_id, item));
CREATE TABLE people_links (
  share_id TEXT NOT NULL, fp TEXT NOT NULL, heard TEXT, tried TEXT, tries INTEGER NOT NULL DEFAULT 0,
  next_at TEXT, why TEXT, refused INTEGER NOT NULL DEFAULT 0, notice TEXT,
  notice_out INTEGER NOT NULL DEFAULT 0, accept TEXT, accept_out INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (share_id, fp));
CREATE TABLE people_seen (
  share_id TEXT NOT NULL, peer_fp TEXT NOT NULL, author_fp TEXT NOT NULL, top INTEGER NOT NULL,
  sent INTEGER NOT NULL, fork INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (share_id, peer_fp, author_fp));
CREATE TABLE people_owed (
  share_id TEXT NOT NULL, peer_fp TEXT NOT NULL, envelope_id TEXT NOT NULL,
  PRIMARY KEY (share_id, peer_fp, envelope_id));
CREATE TABLE people_due (
  share_id TEXT NOT NULL, peer_fp TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL,
  at INTEGER NOT NULL, PRIMARY KEY (share_id, peer_fp, sha256));
CREATE TABLE people_wants (
  share_id TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, name TEXT NOT NULL,
  author_fp TEXT NOT NULL, PRIMARY KEY (share_id, sha256));
CREATE TABLE people_reports (
  share_id TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, blocks TEXT NOT NULL,
  received TEXT NOT NULL, PRIMARY KEY (share_id, version));
CREATE TABLE buildups (
  id TEXT PRIMARY KEY, space_id TEXT, state TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE TABLE workspaces (
  space_id TEXT PRIMARY KEY, buildup_id TEXT NOT NULL, spec TEXT NOT NULL, signed TEXT NOT NULL);
CREATE TABLE develop_state (
  space_id TEXT PRIMARY KEY, body TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE open_projects (
  space_id TEXT PRIMARY KEY, folder TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE TABLE reuse_playbooks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, made TEXT NOT NULL, body TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0);
CREATE TABLE agent_runs (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, status TEXT NOT NULL, started TEXT NOT NULL,
  night TEXT, body TEXT NOT NULL, place TEXT NOT NULL);
CREATE TABLE labs (
  space_id TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
  updated TEXT NOT NULL);
CREATE TABLE lab_rounds (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL, n INTEGER NOT NULL, rev INTEGER NOT NULL,
  source TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE twin_channels (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_dials (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_samples (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_pages (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_chores (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_memory (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_examples (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_missions (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_turns (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
CREATE TABLE twin_previews (
  owner TEXT NOT NULL, space_id TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY (owner, id));
INSERT INTO meta VALUES('schema_version','1');
INSERT INTO spaces VALUES('spc_3e454800065c','Garden (simulated)','Keep the beds watered','[]',120,'2026-12-28T11:30:43Z','2026-12-28T11:30:43Z',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
INSERT INTO spaces VALUES('spc_8b06f5affcdb','Choir (simulated)','Plan the spring concert','[]',30,'2026-12-28T11:30:43Z','2026-12-28T11:30:43Z',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
INSERT INTO memory VALUES('mem_fab53928daa6','episode','Person: The beans go in the east bed.
Athena: (Simulated reply, no Meta key yet.) You said: The beans go in the east bed.','spc_3e454800065c','2026-12-28T11:30:43Z','athena','turn_325628861493',NULL,NULL,NULL,NULL);
INSERT INTO memory VALUES('mem_c228d082703d','episode','Person: The concert is on May 3.
Athena: (Simulated reply, no Meta key yet.) You said: The concert is on May 3.','spc_8b06f5affcdb','2026-12-28T11:30:43Z','athena','turn_0c4b632eca27',NULL,NULL,NULL,NULL);
INSERT INTO memory VALUES('mem_43d35383b65b','episode','Person: I drink tea in the morning.
Athena: (Simulated reply, no Meta key yet.) You said: I drink tea in the morning.','','2026-12-28T11:30:43Z','athena','turn_d86cd172ad27',NULL,NULL,NULL,NULL);
INSERT INTO memory VALUES('mem_78bff602891e','fact','The tap is behind the shed','spc_3e454800065c','2026-12-28T11:30:44Z','person',NULL,NULL,NULL,NULL,NULL);
INSERT INTO memory VALUES('mem_bc0e60b24228','fact','The hall holds 80 people','spc_8b06f5affcdb','2026-12-28T11:30:44Z','person',NULL,NULL,NULL,NULL,NULL);
INSERT INTO memory_trash VALUES('mem_b9ce2a6aada6','fact','The hose leaks','spc_3e454800065c','2026-12-28T11:30:44Z','person',NULL,NULL,NULL,NULL,6,'2026-12-28T11:30:44Z','2099-01-01T00:00:00Z',NULL);
INSERT INTO turns VALUES('turn_325628861493','spc_3e454800065c','person','The beans go in the east bed.','2026-12-28T11:30:43Z',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
INSERT INTO turns VALUES('turn_5079f7969937','spc_3e454800065c','athena','(Simulated reply, no Meta key yet.) You said: The beans go in the east bed.','2026-12-28T11:30:43Z',NULL,NULL,'[{"kind": "text", "text": "(Simulated reply, no Meta key yet.) You said: The beans go in the east bed.", "at_ms": 8}]',11,NULL,NULL,'turn_325628861493',NULL);
INSERT INTO turns VALUES('turn_0c4b632eca27','spc_8b06f5affcdb','person','The concert is on May 3.','2026-12-28T11:30:43Z',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
INSERT INTO turns VALUES('turn_ecccef8b2c58','spc_8b06f5affcdb','athena','(Simulated reply, no Meta key yet.) You said: The concert is on May 3.','2026-12-28T11:30:43Z',NULL,NULL,'[{"kind": "text", "text": "(Simulated reply, no Meta key yet.) You said: The concert is on May 3.", "at_ms": 10}]',13,NULL,NULL,'turn_0c4b632eca27',NULL);
INSERT INTO turns VALUES('turn_d86cd172ad27','','person','I drink tea in the morning.','2026-12-28T11:30:43Z',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
INSERT INTO turns VALUES('turn_582eb8ac81af','','athena','(Simulated reply, no Meta key yet.) You said: I drink tea in the morning.','2026-12-28T11:30:43Z',NULL,NULL,'[{"kind": "text", "text": "(Simulated reply, no Meta key yet.) You said: I drink tea in the morning.", "at_ms": 49}]',52,NULL,NULL,'turn_d86cd172ad27',NULL);
INSERT INTO ledger VALUES(1,'2026-12-28T11:30:43Z','turn','spc_3e454800065c','scripted','scripted',186,15,NULL,0,0,1,NULL,NULL);
INSERT INTO ledger VALUES(2,'2026-12-28T11:30:43Z','turn','spc_8b06f5affcdb','scripted','scripted',185,14,NULL,0,0,1,NULL,NULL);
INSERT INTO ledger VALUES(3,'2026-12-28T11:30:43Z','turn','','scripted','scripted',177,14,NULL,0,0,1,NULL,NULL);
INSERT INTO settings VALUES('theme','dark');
INSERT INTO settings VALUES('locale','ar');
INSERT INTO settings VALUES('active_space_id','spc_3e454800065c');
CREATE INDEX memory_space ON memory (space_id, kind);
CREATE INDEX memory_trash_space ON memory_trash (space_id, until);
CREATE INDEX memory_marks_noted ON memory_marks (noted, id);
CREATE INDEX turns_space ON turns (space_id);
CREATE INDEX cards_space ON cards (space_id);
CREATE INDEX cards_waiting ON cards (space_id) WHERE state = 'waiting';
CREATE INDEX ledger_space ON ledger (space_id, ts);
CREATE INDEX spend_holds_space ON spend_holds (space_id);
CREATE INDEX page_reads_space ON page_reads (space_id);
CREATE INDEX drafts_space ON drafts (space_id);
CREATE INDEX twins_space ON twins (space_id);
CREATE INDEX files_space ON files (space_id, sha256);
CREATE INDEX records_latest ON records (space_id, kind, key, rev DESC);
CREATE INDEX report_rejections_space ON report_rejections (space_id, at);
CREATE INDEX routines_space ON routines (space_id);
CREATE INDEX usage_readings_window ON usage_readings (source, window, at);
CREATE INDEX routine_runs_routine ON routine_runs (routine_id, started DESC);
CREATE INDEX apps_space ON apps (space_id);
CREATE INDEX app_remotes_space ON app_remotes (space_id);
CREATE INDEX agent_leases_space ON agent_leases (space_id);
CREATE INDEX agent_notes_space ON agent_notes (space_id);
CREATE INDEX link_uses_link ON link_uses (link_id, what, at);
CREATE INDEX link_uses_card ON link_uses (card_id);
CREATE INDEX receipts_space ON receipts (space_id);
CREATE INDEX receipts_key ON receipts (idem_key);
CREATE INDEX receipts_unknown ON receipts (space_id, idem_key) WHERE outcome = 'unknown';
CREATE INDEX operations_state ON operations (state);
CREATE INDEX operations_space ON operations (space_id);
CREATE INDEX examples_space ON examples (space_id, judged);
CREATE INDEX example_drafts_space ON example_drafts (space_id);
CREATE INDEX replay_runs_space ON replay_runs (space_id, started);
CREATE INDEX people_invites_share ON people_invites (share_id);
CREATE INDEX people_offers_share ON people_offers (share_id);
CREATE INDEX people_log_author ON people_log (share_id, author_fp, seq);
CREATE UNIQUE INDEX people_log_turn ON people_log (share_id, turn) WHERE turn IS NOT NULL;
CREATE INDEX people_log_held ON people_log (share_id, author_fp, seq) WHERE turn IS NULL;
CREATE INDEX people_log_item ON people_log (share_id, item) WHERE item IS NOT NULL;
CREATE INDEX people_items_key ON people_items (share_id, kind, local_key);
CREATE INDEX buildups_space ON buildups (space_id);
CREATE INDEX agent_runs_space ON agent_runs (space_id, started);
CREATE UNIQUE INDEX lab_rounds_n ON lab_rounds (space_id, n);
CREATE INDEX twin_channels_space ON twin_channels (space_id);
CREATE INDEX twin_dials_space ON twin_dials (space_id);
CREATE INDEX twin_samples_space ON twin_samples (space_id);
CREATE INDEX twin_pages_space ON twin_pages (space_id);
CREATE INDEX twin_chores_space ON twin_chores (space_id);
CREATE INDEX twin_memory_space ON twin_memory (space_id);
CREATE INDEX twin_examples_space ON twin_examples (space_id);
CREATE INDEX twin_missions_space ON twin_missions (space_id);
CREATE INDEX twin_turns_space ON twin_turns (space_id);
CREATE INDEX twin_previews_space ON twin_previews (space_id);
CREATE INDEX records_unshared ON records (space_id) WHERE shared IS NULL;
CREATE INDEX files_unshared ON files (space_id) WHERE shared IS NULL;
CREATE VIRTUAL TABLE memory_fts USING fts5(text, content='memory', content_rowid='rowid');
INSERT INTO memory_fts(memory_fts) VALUES('rebuild');
INSERT INTO memory_fts(memory_fts, rank) VALUES('secure-delete', 1);
CREATE TRIGGER memory_ai AFTER INSERT ON memory BEGIN
  INSERT INTO memory_fts(rowid, text) VALUES (new.rowid, new.text);
END;
CREATE TRIGGER memory_ad AFTER DELETE ON memory BEGIN
  INSERT INTO memory_fts(memory_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
END;
CREATE TRIGGER memory_au AFTER UPDATE OF text ON memory BEGIN
  INSERT INTO memory_fts(memory_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
  INSERT INTO memory_fts(rowid, text) VALUES (new.rowid, new.text);
END;
