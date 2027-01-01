"""Leave with your data: one portable JSON bundle of what the person made here.

The bundle is `{manifest, settings, data}`. `data` holds the rows of the tables named in `TABLES`,
newest schema as stored, with JSON text columns read back into JSON. It is built by allowlist: a
table or a setting this module does not name stays out, and the manifest says so, so a table added
later (which may hold a secret) is never carried by accident. A carried table's columns go whole,
except the ones `TABLES` names and any column or nested value named as a secret (`SECRET_NAME`).

Never in a bundle: the model key and any key in the system's seal, connected accounts' tokens,
apps' sealed tokens, this computer's identity, its paired devices and their keys, the windows'
session token, a lease's token (those live in memory only) and any command line (it may carry a
key). Every nested value whose name says it is a secret (`SECRET_NAME`) is dropped, and a web
address loses its user part and any query value so named. The manifest lists each thing left out
and why, in plain words.

    uv run python -m athena.export <data_dir> <out.json>

reads `<data_dir>/athena.db` read-only and writes the bundle; `GET /export` answers it.
"""

from __future__ import annotations

import json
import re
import sqlite3
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from athena import memory_past, memory_told, person
from athena.athenas.manifest import is_id
from athena.contracts import (
    EPISODE_DAYS_MAX,
    EXPORT_SCHEMA,
    VERSION,
    EngineId,
    ExportBundle,
    ExportLeftOut,
    ExportSettings,
    Look,
    Manner,
    MemorySettings,
)
from athena.manner import DEFAULT_MANNER
from athena.settings import (
    ACTIVE_SPACE_KEY,
    DEFAULT_LOOK,
    ENGINE_IDS,
    ENGINE_KEY,
    ENGINE_MODEL_KEY,
    EPISODE_DAYS_KEY,
    FORM_KEY,
    LOOK_ROWS,
    MANNER_ROWS,
    PERSON_NAME_KEY,
)
from athena.store import PAGE_TABLES, TWIN_TABLES

GIVEN = "which memories it was made of, to hide it when one is forgotten: ids, no words"

#: The tables a bundle carries, each with the columns it never carries and why.
TABLES: dict[str, dict[str, str]] = {
    "spaces": {},
    "memory": {},
    "memory_was": {},  # what held before a kept fact, and until when
    "turns": {"untold": "a mark on what was said around something you had her forget"},
    "cards": {},
    "records": {},
    "item_details": {},  # the layer under a checklist line: its options, the one chosen, a plan, a letter
    "reports": {},
    "report_pins": {},
    "report_rejections": {},  # why a composition was refused (ADR 0044): plain reasons, never a figure
    "routines": {},
    "routine_runs": {},
    **{t: {} for t in TWIN_TABLES},
    "drafts": {},
    "files": {},
    "sites": {},
    "space_reads": {},  # what she may read in a project, by a signed card: names of sources
    "apps": {
        "token_sealed": "an app's sealed token: connect the app again on the new computer",
        "argv": "the command that starts a tool, which may carry a key",
    },
    "agent_leases": {},
    "agent_notes": {},
    "ledger": {},
    "receipts": {},  # what was done for the person (ADR 0041): targets and summaries, never a body
    "examples": {},  # the drafts the person judged (ADR 0053), redacted
    "replay_runs": {},  # replays of those examples on two engines (ADR 0054): redacted drafts and figures
    "composer_drafts": {},  # what the person was writing in each project, and what they selected (ADR 0050)
    # Who a project is shared with (ADR 0066): names, roles, dates and public keys, none of it secret.
    # It is the person's own record of whom they shared with; on another computer it lets nobody in,
    # since the signing key never leaves this one.
    "people_projects": {},
    "people_members": {
        "invite_id": "the invitation someone came in on: it was used, and names nothing",
        "reach": "another person's network address: it serves this computer's delivery and is learned again",
    },
    # The report versions a shared project's owner sent (ADR 0066): what the person was shown, read-only,
    # like the records the people they share with sent, which `records` carries.
    "people_reports": {},
    # A project's build-ups and the workspace its signature built (ADR 0091): the sentence, the plan, the
    # person's answers and notes, which are the person's own record of how the project was made.
    "buildups": {},
    "workspaces": {},
    # An open-ended project's roadmap and how it is worked (LIFECYCLE.md, 6): the person's own.
    "open_projects": {"folder": "where the folder is on this computer: point her at it on the new one"},
    # After delivery (ADR 0094): the path a project signed and its outcome then; the Reuse playbooks, which
    # keep a project's shape and nothing of the person's.
    "develop_state": {},
    "reuse_playbooks": {},
    # What coding agents did in a project (LIFECYCLE.md, 6): the goal, the branch, the report.
    "agent_runs": {"place": "folders and commits on this computer"},
    # A swarm's plan, tries and decisions (docs/concepts/swarms), and the work done for a paired computer.
    "swarms": {"place": "folders and commits on this computer"},
    "swarm_jobs": {"place": "folders and commits on this computer"},
    "swarm_helping": {},  # which paired computers may have this one work on the project
    # What gave way when the same thing was changed on two computers, and the runs made on the other (ADR
    # 0206).
    "both_kept": {},
    "both_runs": {},
    # A design in Think lab and every round of it (ADR 0101): the person's sentence, answers and points.
    "labs": {},
    "lab_rounds": {},
    # How she read each project with the person's word on it, and her journal (ADR 0197).
    "project_readings": {"given": GIVEN, "lost": GIVEN},
    "journal": {"given": GIVEN},
    # The questions put to other makers' models (ADR 0135): what was sent, and what each said.
    "consults": {},
    # A page of her own: what the project keeps, the page's code in every version, and what was changed on it.
    "own_sets": {},
    "own_kinds": {},
    "own_values": {},
    "own_figures": {},
    "own_lists": {},
    "pages": {},
    "page_changes": {},
    "page_visits": {},
    "page_runs": {},
    "page_boxes": {},
    "fills": {},
    # The page of a project added from a folder, in every version kept (ADR 0240).
    "front_pages": {},
    "front_first": {},
    # An Athena being made and every step of it (ADR 0192): what the person said, decided and had drawn.
    "makings": {},
    "making_steps": {},
}

#: The rows of a table that are taken along, where that is not all of them: the past of a deleted memory is
#: left out with it, and so is a page of her journal that was made of one.
ONLY = {
    "memory_was": f"id IN ({memory_past.KEPT})",
    "journal": f"day NOT IN ({memory_told.HIDDEN_PAGES})",
}

#: Tables kept out on purpose, and why.
KEPT_OUT: dict[str, str] = {
    "memory_trash": "deleted memories waiting to be swept: what was deleted is not taken along",
    "memory_gone": "the ids of memories deleted for good (no words)",
    "memory_marks": "deletion markers paired computers trade (ADR 0052): ids and digests, no words",
    "memory_words": "words Athena finds a fact by beside its own (ADR 0187): hers, not yours, and given anew",
    "memory_differ": "which two facts Athena has to ask you about (ADR 0187), as ids: the facts are here",
    "page_reads": "what her browser read on practice pages, a cache of an older version",
    "report_shares": "which parts of a report a connected app might see, a choice of an older version",
    "both_projects": "that a project is on another computer too: pairing belongs to this computer",
    "both_devices": "which paired computers have a copy: as `both_projects`",
    "both_forgotten": "the sources forgotten in such a project: what was forgotten is not taken along",
    "both_items": "the version of each thing in such a project: ids and digests, no words",
    "app_remotes": "a paired computer's copy of an app: pairing belongs to this computer",
    "links": "the apps connected to Athena on this computer: connect them again on the new computer",
    "link_uses": "how often each connected app asked, to hold its limits: the conversation has its questions",
    "meta": "the database's own version (the manifest carries it)",
    "example_drafts": (
        "what a twin's draft read before the person judged it, not yet redacted: only the judged, "
        "redacted examples are taken along"
    ),
    "many": "which folders lie on this computer and how each stood (ADR 0189): look again on the new one",
    "many_projects": "which folder here each project she looks after stands for (ADR 0189): as `many`",
    "many_days": "on which days somebody worked in those folders: read from them again",
    "many_inventory": "what code finds in those folders by their names: read from them again",
    "many_round": "how far she was with reading those folders",
    "standing_found": "digests of what schedules and routines found, read or still owe: no words",
    "tidy_lines": "what Athena tidied by herself and on which day, as ids: the memories themselves are here",
    "tidy_never": "digests of facts you forgot, so that they are not kept again: no words",
    "work_load": "how hard this computer worked, a row a minute (ADR 0217): about this computer",
    "asleep": "when this computer's daemon could not run its checks: about this computer, not your work",
    "operations": "what Athena was in the middle of doing (ADR 0056): the receipts carry what came of it",
    "spend_holds": "the model calls running when the bundle was made (ADR 0062): the ledger carries each one",
    "people_heads": "how far each person's envelopes came to this computer (ADR 0070): it goes with them",
    "people_items": "which version of each shared item stands here (ADR 0070): it goes with the envelopes",
    "people_links": "when each person was last reached from this computer (ADR 0070)",
    "people_seen": "what each person said they have (ADR 0070): they say it again",
    "people_owed": "envelopes another person turned out to lack (ADR 0070), until they are sent",
    "people_due": "how far a file's bytes went to another person (ADR 0070)",
    "people_wants": "files another person shared that did not arrive whole (ADR 0070)",
    "usage_sources": "when each provider plan on this computer was last read (ADR 0071)",
    "usage_readings": "how much of each provider plan was used: about your plans, not your work (ADR 0071)",
    "usage_accounts": "where this computer keeps each Claude account's folder (ADR 0072)",
    "usage_costs": "what a provider said your organisation spent (ADR 0071): the provider has it",
    "usage_notices": "which usage notices were already shown on this computer",
    "people_log": "every envelope of a shared project, verbatim (ADR 0066): it belongs to the share",
    "people_invites": "open invitations to a shared project (ADR 0066): each lets someone in, so none leaves",
    "people_offers": "invitations you were given (ADR 0066): each one lets you in, so none leaves",
}
#: Tables of the store's machinery, left out without a line.
_MACHINERY = re.compile(r"^(sqlite_|memory_fts)")

#: Files beside the database that never go in a bundle.
FILES_OUT: tuple[ExportLeftOut, ...] = (
    {
        "what": "the model key, and any key kept in this computer's seal",
        "why": "keys never leave; add the key again on the new computer",
    },
    {
        "what": "connected accounts (Gmail, Notion) and their tokens",
        "why": "sign in again on the new computer",
    },
    {
        "what": "this computer's identity, its paired devices, their keys and replication conflicts",
        "why": "pairing belongs to one computer; pair the new computer instead",
    },
    {"what": "the windows' session token", "why": "it opens this computer's daemon only"},
    {
        "what": "the contents of a project's files, and the folders an older version kept drafts in",
        "why": "files are listed by name and hash; copy the folders from the data folder to keep them",
    },
)

#: A value named like this is a secret wherever it sits; `input_tokens` (a count) is not.
SECRET_NAME = re.compile(
    r"(^|_)(token|secret|password|passphrase|api_?key|access_key|private_key|authorization|bearer|"
    r"cookie|credentials?|sealed)$|^(token|secret|sealed)_|^argv$",
    re.IGNORECASE,
)
#: The tables whose rows hold maps by an id made from a name the person reads. There `p_cookie` is a point of
#: their design (a link is `p_cookie>p_oven`), never a field that holds a secret.
_BY_ID = frozenset({"labs", "lab_rounds"})
#: Where the names of fields are the person's own words: a baker keeps cookies, a club its members' tokens.
#: Nothing there is a secret of Athena's, so no name decides (`own`: a record of such a kind).
_OWN = frozenset({*PAGE_TABLES, "own"})
_LAB_ID = re.compile(r"^[ap]_[a-z0-9_]+(>p_[a-z0-9_]+)?$")
_URL = re.compile(r"^https?://", re.IGNORECASE)


def _clean_url(text: str) -> str:
    """A web address without its user part or any query value named as a secret."""
    try:
        parts = urlsplit(text)
    except ValueError:
        return text
    netloc = parts.netloc.rsplit("@", 1)[-1]
    query = parts.query
    if query:
        query = urlencode(
            [(k, v) for k, v in parse_qsl(query, keep_blank_values=True) if not SECRET_NAME.search(k)]
        )
    return urlunsplit((parts.scheme, netloc, parts.path, query, parts.fragment))


class _Scrub:
    """Walks one row's values, dropping what is named as a secret; remembers what it dropped."""

    def __init__(self) -> None:
        self.dropped: set[str] = set()

    def value(self, v: Any, where: str) -> Any:
        if isinstance(v, dict):
            out: dict[str, Any] = {}
            for k, inner in v.items():
                an_id = where in _BY_ID and isinstance(k, str) and _LAB_ID.match(k)
                if isinstance(k, str) and SECRET_NAME.search(k) and not an_id and where not in _OWN:
                    self.dropped.add(f"{where}.{k}")
                    continue
                out[k] = self.value(inner, where)
            return out
        if isinstance(v, list):
            return [self.value(inner, where) for inner in v]
        if isinstance(v, str) and _URL.match(v):
            return _clean_url(v)
        return v


def _read(raw: Any) -> Any:
    """A column's value: JSON text read back into JSON, anything else as stored."""
    if isinstance(raw, bytes):
        return None  # no table here keeps bytes; never carry an opaque blob
    if isinstance(raw, str) and raw[:1] in ("{", "["):
        try:
            return json.loads(raw)
        except ValueError:
            return raw
    return raw


def _settings(db: sqlite3.Connection, left_out: list[ExportLeftOut]) -> ExportSettings:
    """The person's preferences, read as Settings reads them (an unknown value is its default). A
    settings row this module does not know stays out, named."""
    raw = {str(r[0]): str(r[1]) for r in db.execute("SELECT key, value FROM settings")}

    def pick(rows: dict[str, tuple[str, tuple[str, ...]]], default: Any) -> dict[str, str]:
        return {
            wire: raw[key] if raw.get(key) in allowed else str(default[wire])
            for wire, (key, allowed) in rows.items()
        }

    out: ExportSettings = {
        "look": cast("Look", pick(LOOK_ROWS, DEFAULT_LOOK)),
        "person": person.read(raw.get(PERSON_NAME_KEY, "")),
        "manner": cast("Manner", pick(MANNER_ROWS, DEFAULT_MANNER)),
        "memory": _memory(raw.get(EPISODE_DAYS_KEY, "")),
        "active_space_id": raw.get(ACTIVE_SPACE_KEY, ""),
    }
    if is_id(raw.get(FORM_KEY)):  # a package (ADR 0192): her id, as Settings reads it
        out["look"]["form"] = raw[FORM_KEY]
    if raw.get(ENGINE_KEY) in ENGINE_IDS:
        out["engine"] = cast("EngineId", raw[ENGINE_KEY])
        if raw.get(ENGINE_MODEL_KEY, "").strip():
            out["engine_model"] = raw[ENGINE_MODEL_KEY].strip()
    known = {ACTIVE_SPACE_KEY, ENGINE_KEY, ENGINE_MODEL_KEY, EPISODE_DAYS_KEY, PERSON_NAME_KEY}
    known |= {key for key, _ in LOOK_ROWS.values()} | {key for key, _ in MANNER_ROWS.values()}
    for key in sorted(set(raw) - known):
        left_out.append(
            {"what": f"the setting {key}", "why": "not known to this export, so left out to be safe"}
        )
    return out


def _memory(raw: str) -> MemorySettings:
    days = int(raw) if raw.isdigit() else 0
    return {"episode_days": days} if 1 <= days <= EPISODE_DAYS_MAX else {}


def bundle(db: sqlite3.Connection, *, now: datetime | None = None) -> ExportBundle:
    """The whole bundle from one database connection, read in one snapshot by the caller."""
    left_out: list[ExportLeftOut] = []
    present = [
        str(r[0])
        for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        if not _MACHINERY.match(str(r[0]))
    ]
    scrub = _Scrub()
    data: dict[str, list[dict[str, Any]]] = {}
    for table in present:
        if table not in TABLES:
            if table != "settings":
                why = KEPT_OUT.get(table, "not known to this export, so left out to be safe")
                left_out.append({"what": f"the table {table}", "why": why})
            continue
        drop = TABLES[table]
        only = f" WHERE {ONLY[table]}" if table in ONLY else ""
        hidden = _unshown(db) if table == "project_readings" else frozenset()
        cursor = db.execute(f"SELECT * FROM {table}{only} ORDER BY rowid")  # a name from TABLES
        names = [d[0] for d in cursor.description]
        for column in names:
            if column in drop:
                left_out.append({"what": f"{table}.{column}", "why": drop[column]})
        rows: list[dict[str, Any]] = []
        for raw in cursor:
            row = {n: _read(v) for n, v in zip(names, raw, strict=True) if n not in drop}
            if row.get("space_id") in hidden:  # hers goes, the person's word on the project stays
                row |= {"body": {}, "at": ""}
            rows.append(scrub.value(row, "own" if table == "records" and row["kind"] == "own" else table))
        data[table] = rows
    settings = _settings(db, left_out) if "settings" in present else _settings_empty()
    for where in sorted(scrub.dropped):
        left_out.append({"what": f"values named {where}", "why": "the name says it is a secret"})
    left_out.extend(FILES_OUT)
    stamp = (now or datetime.now(UTC)).astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")
    return {
        "manifest": {
            "format": "athena-export",
            "schema": EXPORT_SCHEMA,
            "version": VERSION,
            "exported": stamp,
            "sections": {table: len(rows) for table, rows in data.items()},
            "left_out": left_out,
        },
        "settings": settings,
        "data": data,
    }


def _unshown(db: sqlite3.Connection) -> frozenset[str]:
    """The projects whose reading was made of something that lies in the trash."""
    return frozenset(str(r[0]) for r in db.execute(memory_told.HIDDEN_READINGS))


def _settings_empty() -> ExportSettings:
    return {
        "look": {**DEFAULT_LOOK},
        "person": {"name": ""},
        "manner": {**DEFAULT_MANNER},
        "memory": {},
        "active_space_id": "",
    }


def read_only(path: Path) -> sqlite3.Connection:
    """The database opened so nothing can be written (a running daemon keeps writing beside it)."""
    return sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)


def from_folder(data_dir: Path) -> ExportBundle:
    """The bundle of a data folder, read in one snapshot. FileNotFoundError when it has no database."""
    path = data_dir / "athena.db"
    if not path.is_file():
        raise FileNotFoundError(f"no Athena database in {data_dir}")
    db = read_only(path)
    try:
        db.execute("BEGIN")
        return bundle(db)
    finally:
        db.close()


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 2:
        print("usage: python -m athena.export <data_dir> <out.json>", file=sys.stderr)
        return 2
    data_dir, out = Path(args[0]), Path(args[1])
    if out.exists():
        print(f"{out.name} already exists; choose a new file name", file=sys.stderr)
        return 2
    try:
        made = from_folder(data_dir)
    except (FileNotFoundError, sqlite3.Error) as e:
        print(f"nothing exported: {e}", file=sys.stderr)
        return 2
    out.write_text(json.dumps(made, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    sections = made["manifest"]["sections"]
    print(f"exported {sum(sections.values())} rows in {len(sections)} sections to {out.name}")
    print(f"left out: {len(made['manifest']['left_out'])} things, each named in the manifest")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
