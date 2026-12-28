"""Composing, pins and the report's view.

The view reads the latest stored spec (or the default), passes it through the validation door and
computes every block's value from records now. A composition is one engine call (surface `report`)
whose answer passes the same door before it is stored as a new version; a failure keeps the last good
spec. The owner's pins are constraints: the composer is told about them and a pinned block it left out
is carried over by id, verbatim.

Each composition's ledger row carries a layout marker, `layout:<asked|shape>:<key>`: what started it
(the person, or a kind gaining or losing its records) and a key over what the layout depends on (the
project's name and brief, the kinds it keeps, the kinds that hold records, the pins). The key does not
change when only records change, so the ledger shows which compositions a reused layout would have
spared (`athena.replay.savings`).

A composition also keeps the design rules the model cannot change (ADR 0044): it names the one question
the report answers, and its first part answers it. An answer that is not a report, shows nothing, or
breaks a rule is refused whole and kept with its reasons (`report_rejections`), which the next
composition is told and the person can read."""

from __future__ import annotations

import hashlib
import json
import logging
import threading
import time
import weakref
from collections.abc import Callable
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any, NamedTuple

from athena import language, regions
from athena.buildup import decided as decisions
from athena.clock import mint, now_iso
from athena.codes import phrase
from athena.contracts import (
    BLOCKS_MAX,
    RECOMPOSE_MIN_S,
    REJECTIONS_KEPT,
    BlockMade,
    BlockValue,
    BlueprintPart,
    FileItem,
    Locale,
    Phrase,
    PinsBody,
    RecordKind,
    ReportEditBody,
    ReportRejection,
    ReportRejectionList,
    ReportSpec,
    ReportVersionList,
    ReportView,
)
from athena.drafts.author import call_model, first_object
from athena.engine import EngineError
from athena.errors import ApiError
from athena.records.store import ReadOnce
from athena.report import compute, tiles, versions
from athena.report.validate import OVERVIEW, Checked, answer_first, check, rules
from athena.report.vocab import composer_docs, tiles_docs
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine

log = logging.getLogger(__name__)

NO_RECORDS = "this project keeps no records"

#: Records that follow each other within this many seconds arrive together; a page waits for them, at most
#: `SETTLE_MAX_S`.
SETTLE_S, SETTLE_MAX_S = 4.0, 60.0

#: Runs a shape-triggered composition off the caller's thread. Tests swap it to run inline.
SPAWN: Callable[[Callable[[], None]], None] = lambda fn: threading.Thread(  # noqa: E731
    target=fn, name="report-compose", daemon=True
).start()

#: Per daemon store: the projects with a composition in flight, and when a shape trigger last tried one
#: (a failure included, so a flaky engine is not asked again on every write).
_composing: weakref.WeakKeyDictionary[Store, set[str]] = weakref.WeakKeyDictionary()
_attempted: weakref.WeakKeyDictionary[Store, dict[str, str]] = weakref.WeakKeyDictionary()
_lock = threading.Lock()


def kinds_of(daemon: Daemon, space_id: str) -> list[RecordKind]:
    daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
    kinds = daemon.records.kinds(space_id)
    if not kinds:
        raise ApiError("bad_request", NO_RECORDS)
    return kinds


class Stored(NamedTuple):
    raw: Any  # the spec as stored, before the door
    at: str  # when this version was saved
    version: int
    made: dict[str, BlockMade]  # by block id; empty on a version saved before ADR 0045


def _stored(daemon: Daemon, space_id: str) -> Stored | None:
    """The current version (the newest saved); None when the report was never saved."""
    rows = daemon.store.query(
        "SELECT spec, composed_at, version, made FROM reports WHERE space_id = ? "
        "ORDER BY version DESC LIMIT 1",
        (space_id,),
    )
    if not rows:
        return None
    try:
        raw = json.loads(rows[0]["spec"])
    except ValueError:
        raw = None
    return Stored(raw, rows[0]["composed_at"], rows[0]["version"], versions.made_of(rows[0]["made"]))


def pins_of(daemon: Daemon, space_id: str) -> list[str]:
    """The owner's pinned block ids, oldest pin first."""
    return _pins(daemon, space_id)


def layout_key(
    name: str,
    brief: str,
    kinds: list[RecordKind],
    counts: dict[str, int],
    pins: list[str],
    question: str | None = None,
    decided: str | None = None,
) -> str:
    """What a composition's layout depends on, hashed short: the name, the brief, the kinds kept, the
    kinds that hold records, the pins, the question the person asked when they asked one (ADR 0063:
    a new question is a new layout, not a repeat), and what the build-up decided, when it was built up.
    The number of records is left out on purpose. A composition without a question or decisions keys as
    it did before they were keyed."""
    held = sorted(k for k in kinds if counts.get(k, 0) > 0)
    inputs: list[object] = [name, brief, sorted(kinds), held, sorted(pins)]
    if question is not None:
        inputs.append(question)
    if decided is not None:
        inputs.append(["decided", decided])
    raw = json.dumps(inputs, ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()[:12]


def _pins(daemon: Daemon, space_id: str) -> list[str]:
    rows = daemon.store.query(
        "SELECT block_id FROM report_pins WHERE space_id = ? ORDER BY pinned_at, block_id", (space_id,)
    )
    return [r["block_id"] for r in rows]


def current(daemon: Daemon, space_id: str, kinds: list[RecordKind]) -> tuple[ReportSpec, bool, list[str]]:
    """(the spec on the page now, whether it is the default, the render-time drop reasons)."""
    return _current(daemon, space_id, kinds)


def _current(daemon: Daemon, space_id: str, kinds: list[RecordKind]) -> tuple[ReportSpec, bool, list[str]]:
    """(the spec on the page now, whether it is the default, the render-time drop reasons)."""
    now = _now(daemon, space_id, kinds)
    return now.spec, now.default, now.reasons


def _now(daemon: Daemon, space_id: str, kinds: list[RecordKind]) -> Checked:
    """The stored spec through the door as it stands now: a project with none has the default, and no
    reasons."""
    name = daemon.spaces.get(space_id)["name"]
    stored = _stored(daemon, space_id)
    checked = check(stored[0] if stored else None, kinds, name, tiles.ids(daemon, space_id))
    return checked._replace(default=True, reasons=[], codes=[]) if stored is None else checked


def _view(
    daemon: Daemon,
    space_id: str,
    kinds: list[RecordKind],
    reasons: list[str] | None = None,
    codes: list[Phrase] | None = None,
) -> ReportView:
    """The report as the window draws it. `reasons` (with their `codes`) are a refused composition's, shown
    in place of the door's own."""
    rev = regions.rev_of(daemon.store, space_id)  # ADR 0050: read before what it shows is
    now = _now(daemon, space_id, kinds)
    spec, default = now.spec, now.default
    if reasons is None:
        reasons, codes = now.reasons, now.codes
    if codes is None or len(codes) != len(reasons):
        codes = [phrase("common.text", text=r) for r in reasons]
    cards = [c for c in daemon.gate.list("waiting") if c["space_id"] == space_id]
    pins = set(_pins(daemon, space_id))
    files = files_of(daemon, space_id, spec["blocks"])
    records = ReadOnce(daemon.records)
    out: ReportView = {
        "spec": spec,
        "default": default,
        "rendered_at": now_iso(),
        "dropped": len(reasons),
        "reasons": reasons,
        "reasons_code": codes,
        "values": {
            b["id"]: _overview(daemon, space_id)
            if b["kind"] == OVERVIEW
            else compute.value(records, space_id, b, cards, files=files)
            for b in spec["blocks"]
        },
        "pinned": [b["id"] for b in spec["blocks"] if b["id"] in pins],  # in the report's order
        "region_rev": rev,
    }
    stored = _stored(daemon, space_id)
    if stored is not None:
        out["composed_at"] = stored.at
        out["version"] = stored.version
        # A version saved before ADR 0045 was a composition: every part of it was composed.
        out["made"] = {b["id"]: stored.made.get(b["id"], "composed") for b in spec["blocks"]}
    else:
        out["made"] = {b["id"]: "reused" for b in spec["blocks"]}  # the fixed default layout
    return out


def _overview(daemon: Daemon, space_id: str) -> BlockValue:
    """The overview a project kept from a need shows: the newest drawn on its page, as it was drawn."""
    from athena.needs import overview  # imported here: the needs package reads the report's door

    drawn = overview.latest(daemon, space_id)
    return {"overview": drawn} if drawn is not None else {}


def files_of(daemon: Daemon, space_id: str, blocks: list[Any]) -> dict[str, FileItem] | None:
    """The project's files by id when a part shows pictures (a gallery reads them); None otherwise."""
    if not any(b.get("kind") == "gallery" for b in blocks):
        return None
    return {f["id"]: f for f in daemon.files.list(space_id)}


def view(daemon: Daemon, space_id: str) -> ReportView:
    """The stored spec (or the default), validated, with every block's value computed now."""
    return _view(daemon, space_id, kinds_of(daemon, space_id))


def _counts(daemon: Daemon, space_id: str, kinds: list[RecordKind]) -> dict[str, int]:
    return {k: daemon.records.count(space_id, k) for k in kinds}


def _prompt(
    daemon: Daemon,
    space_id: str,
    kinds: list[RecordKind],
    question: str | None = None,
    decided: str | None = None,
) -> list[dict[str, Any]]:
    space = daemon.spaces.get(space_id)
    spec, default, _ = _current(daemon, space_id, kinds)
    counts = _counts(daemon, space_id, kinds)
    refused = _refused_since_stored(daemon, space_id)
    return prompt_for(
        space["name"],
        space["brief"],
        kinds,
        counts,
        spec,
        default,
        _pins(daemon, space_id),
        refused=refused["reasons"] if refused is not None else None,
        question=question,
        locale=language.of(daemon.settings),
        tiles=tiles.of(daemon, space_id),
        decided=decided,
    )


def prompt_for(
    name: str,
    brief: str,
    kinds: list[RecordKind],
    counts: dict[str, int],
    spec: ReportSpec,
    default: bool,
    pins: list[str],
    *,
    refused: list[str] | None = None,
    question: str | None = None,
    locale: Locale = "en",
    tiles: list[BlueprintPart] | None = None,
    decided: str | None = None,
) -> list[dict[str, Any]]:
    """The composer's messages for a project in this state: with the reasons its last answer was
    refused (ADR 0044) and the question the person named, when there are, its blueprint's tiles when it
    was built up with what its build-up decided, and its words in the person's language (ADR 0089).
    Pure."""
    pinned = set(pins)
    marked = dict(spec)
    marked["blocks"] = [{**b, "pinned": True} if b["id"] in pinned else dict(b) for b in spec["blocks"]]
    counted = "\n".join(f"- {k}: {counts.get(k, 0)}" for k in kinds)
    named = ", ".join(f"`{p}`" for p in sorted(pinned)) or "none"
    lines = [
        f"Project: {name}",
        f"Brief: {brief or '(none)'}",
        "",
        *([decided, ""] if decided else []),
        "How many records of each kind it keeps today. This is context for choosing blocks only; "
        "never write these numbers anywhere in your answer.",
        counted,
        "",
        f"Pinned by the owner (keep each, unchanged, with its id): {named}.",
        "",
        *([tiles_docs(tiles), ""] if tiles else ["This project has no blueprint, so no tiles to fill.", ""]),
        "The default layout, never arranged yet:" if default else "The current report:",
        json.dumps(marked, indent=2, ensure_ascii=False),
        "",
    ]
    if refused:
        lines += [
            "Your last answer was refused, for these reasons; do not repeat them:",
            *(f"- {r}" for r in refused),
            "",
        ]
    if question is not None:
        lines += [f"The owner asks: {question}", "Make that the report's question, word for word.", ""]
    lines.append("Arrange the report for where this project stands now. Answer with the JSON object only.")
    user = "\n".join(lines)
    system = composer_docs(list(kinds))
    if (words := language.json_lines(locale)) is not None:
        system += "\n\n" + words
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def _carry_pins(fresh: ReportSpec, current: ReportSpec, pinned: list[str]) -> ReportSpec:
    """Pinned blocks verbatim by id, in their old place; a fresh block that only repeats a pinned one
    goes, so respecting a pin never shows the same thing twice."""
    old = {b["id"]: (i, b) for i, b in enumerate(current["blocks"]) if b["id"] in pinned}
    if not old:
        return fresh
    kept_sigs = {versions.signature(b) for _, b in old.values()}
    held = {b["tile"] for _, b in old.values() if "tile" in b}  # a pinned part keeps the tile it fills
    blocks = [
        b
        for b in fresh["blocks"]
        if b["id"] not in old and versions.signature(b) not in kept_sigs and b.get("tile") not in held
    ]
    for i, b in sorted(old.values(), key=lambda p: p[0]):
        blocks.insert(min(i, len(blocks)), b)
    # The cap still holds; unpinned blocks give way from the tail.
    while len(blocks) > BLOCKS_MAX:
        last = max(i for i, b in enumerate(blocks) if b["id"] not in old)
        blocks.pop(last)
    out = fresh.copy()
    out["blocks"] = answer_first(blocks)  # a pinned block back in its old place never displaces the answer
    return out


def signed_question(title: str) -> str | None:
    """The question a build-up answers, when its title is one a report can hold (words, no figures)."""
    return title if title.endswith("?") and not any(c.isdigit() for c in title) else None


def _built_for(daemon: Daemon, space_id: str) -> str | None:
    """The signed question of a built-up project whose report was never arranged."""
    from athena.buildup import session  # the build-up imports this module to compose

    if _stored(daemon, space_id) is not None:
        return None
    spec = session.store(daemon).workspace(space_id)
    return signed_question(spec["title"]) if spec is not None else None


def compose(
    daemon: Daemon, engine: Engine, space_id: str, question: str | None = None, *, trigger: str = "asked"
) -> ReportView:
    """One engine call; the answer passes the validation door before it is stored (a failure keeps the
    last good spec); pinned blocks are kept by id; one ledger row, surface `report`, tagged with the
    layout marker (`trigger` is `asked` or `shape`). A `question` the person named (already in words)
    is the report's, whatever the model wrote; a real engine's first composition of a built-up project
    answers the question it was built for (a simulated one replays a report that brings its own)."""
    kinds = kinds_of(daemon, space_id)
    if question is None and not engine.simulated:
        question = _built_for(daemon, space_id)
    space = daemon.spaces.get(space_id)
    name = space["name"]
    decided = decisions.for_turn(daemon, space_id)
    messages = _prompt(daemon, space_id, kinds, question, decided)
    counts, pins = _counts(daemon, space_id, kinds), _pins(daemon, space_id)
    key = layout_key(name, space["brief"], kinds, counts, pins, question, decided)
    try:
        answer = call_model(daemon, engine, space_id, messages, "report", f"layout:{trigger}:{key}")
    except EngineError as e:
        raise ApiError("engine_unavailable", f"She could not arrange the report: {e.reason}") from e
    raw = first_object(answer, "blocks")
    if question is not None and isinstance(raw, dict):
        raw = {**raw, "question": question}  # the person's question stands
    checked = check(raw if isinstance(raw, dict) else None, kinds, name, tiles.ids(daemon, space_id))
    asked = checked.spec.get("question") if not checked.default else None
    if checked.rejected is not None:
        _reject(daemon, space_id, [f"It was not a report: {checked.rejected}."], None)
        raise ApiError(
            "engine_unavailable",
            f"She did not answer with a report ({checked.rejected}); the last one stands",
        )
    if checked.default:
        _reject(daemon, space_id, checked.reasons or ["None of its parts could be shown."], None)
        raise ApiError(
            "engine_unavailable",
            f"None of the blocks she chose could be shown ({len(checked.reasons)} dropped);"
            " the last report stands",
        )
    broken = rules(checked.spec)
    if broken:
        _reject(daemon, space_id, [*broken, *checked.reasons], asked)
        raise ApiError(
            "engine_unavailable",
            f"Her arrangement broke a design rule ({' '.join(broken)}); the last report stands",
        )
    with daemon.store.tx() as db:
        # Read-modify-write in one transaction: pins set while she was thinking still hold.
        current, _, _ = _current(daemon, space_id, kinds)
        spec = _carry_pins(checked.spec, current, _pins(daemon, space_id))
        made = versions.marks(spec, current, _made_now(daemon, space_id, current), "composed")
        versions.save(db, space_id, spec, by="athena", saved="composed", made=made)
    regions.report_arranged(daemon.events, daemon.store, space_id)
    return _view(daemon, space_id, kinds, checked.reasons, checked.codes)


def _made_now(daemon: Daemon, space_id: str, current: ReportSpec) -> dict[str, BlockMade]:
    """How each part of the report on the page now came to be there."""
    stored = _stored(daemon, space_id)
    if stored is None:
        return {b["id"]: "reused" for b in current["blocks"]}
    return {b["id"]: stored.made.get(b["id"], "composed") for b in current["blocks"]}


def _reject(daemon: Daemon, space_id: str, reasons: list[str], question: str | None) -> None:
    """Keeps one refused composition with its reasons, and only the newest REJECTIONS_KEPT."""
    with daemon.store.tx() as db:
        # The version that stood when it was refused: a later version means the refusal is history.
        version = db.execute(
            "SELECT COALESCE(MAX(version), 0) AS v FROM reports WHERE space_id = ?", (space_id,)
        ).fetchone()["v"]
        db.execute(
            "INSERT INTO report_rejections(id, space_id, at, question, reasons, after_version) "
            "VALUES (?,?,?,?,?,?)",
            (mint("rjc_"), space_id, now_iso(), question, json.dumps(reasons, ensure_ascii=False), version),
        )
        db.execute(
            "DELETE FROM report_rejections WHERE space_id = ? AND id NOT IN (SELECT id FROM "
            "report_rejections WHERE space_id = ? ORDER BY at DESC, rowid DESC LIMIT ?)",
            (space_id, space_id, REJECTIONS_KEPT),
        )


def _rejection(row: Any) -> ReportRejection:
    try:
        reasons = json.loads(row["reasons"])
    except ValueError:
        reasons = []
    out: ReportRejection = {
        "id": row["id"],
        "at": row["at"],
        "reasons": [r for r in reasons if isinstance(r, str)] if isinstance(reasons, list) else [],
    }
    if row["question"]:
        out["question"] = row["question"]
    return out


def rejections(daemon: Daemon, space_id: str) -> ReportRejectionList:
    """The refused compositions of a project that keeps records, newest first (ADR 0044)."""
    kinds_of(daemon, space_id)
    rows = daemon.store.query(
        "SELECT id, at, question, reasons FROM report_rejections WHERE space_id = ? "
        "ORDER BY at DESC, rowid DESC LIMIT ?",
        (space_id, REJECTIONS_KEPT),
    )
    return {"rejections": [_rejection(r) for r in rows]}


def _refused_since_stored(daemon: Daemon, space_id: str) -> ReportRejection | None:
    """The newest refusal when it came after the stored report (what the next composition is told)."""
    rows = daemon.store.query(
        "SELECT id, at, question, reasons FROM report_rejections r WHERE space_id = ? AND after_version >= "
        "(SELECT COALESCE(MAX(version), 0) FROM reports WHERE space_id = r.space_id) "
        "ORDER BY at DESC, rowid DESC LIMIT 1",
        (space_id,),
    )
    return _rejection(rows[0]) if rows else None


def set_pins(daemon: Daemon, space_id: str, body: PinsBody) -> ReportView:
    """Replaces the project's pins with `body.pinned`; each must be a block on the report now."""
    kinds = kinds_of(daemon, space_id)
    pinned = body.get("pinned") if isinstance(body, dict) else None
    if not isinstance(pinned, list) or not all(isinstance(p, str) for p in pinned):
        raise ApiError("bad_request", "send pinned as a list of block ids")
    spec, _, _ = _current(daemon, space_id, kinds)
    ids = {b["id"] for b in spec["blocks"]}
    missing = [p for p in pinned if p not in ids]
    if missing:
        raise ApiError("bad_request", f"there is no block “{missing[0]}” on this report")
    at = now_iso()
    with daemon.store.tx() as db:
        before = set(_pins(daemon, space_id))
        db.execute("DELETE FROM report_pins WHERE space_id = ?", (space_id,))
        db.executemany(
            "INSERT INTO report_pins(space_id, block_id, pinned_at) VALUES (?,?,?)",
            [(space_id, p, at) for p in dict.fromkeys(pinned)],
        )
        # ADR 0045: a pin saves a version, kept from pruning. The default layout needs none: it is
        # made again from the kinds kept.
        if set(pinned) - before and _stored(daemon, space_id) is not None:
            made = _made_now(daemon, space_id, spec)
            versions.save(db, space_id, spec, by="person", saved="pinned", made=made, pinned=True)
    regions.report_arranged(daemon.events, daemon.store, space_id)
    return _view(daemon, space_id, kinds)


# --- versions the person saves (ADR 0045) -------------------------------------------------------------


def version_list(daemon: Daemon, space_id: str) -> ReportVersionList:
    """Every kept version of the report, newest first."""
    kinds_of(daemon, space_id)
    return {"versions": versions.listing(daemon.store, space_id)}


def rollback(daemon: Daemon, space_id: str, version: int) -> ReportView:
    """Saves the layout of an earlier version as the newest one (history is never rewritten). Its parts
    are reused; a part that cannot be shown over the kinds kept now is dropped at render, with why."""
    kinds = kinds_of(daemon, space_id)
    name = daemon.spaces.get(space_id)["name"]
    row = versions.one(daemon.store, space_id, version)
    if row is None:
        raise ApiError(
            "unknown_ref", f"this report has no version {version} (an old one may have been pruned)"
        )
    try:
        raw = json.loads(row["spec"])
    except ValueError:
        raw = None
    checked = check(raw, kinds, name, tiles.ids(daemon, space_id))
    if checked.default:
        raise ApiError("bad_request", f"none of the parts of version {version} can be shown now")
    with daemon.store.tx() as db:
        made: dict[str, BlockMade] = {b["id"]: "reused" for b in checked.spec["blocks"]}
        versions.save(
            db,
            space_id,
            checked.spec,
            by="person",
            saved="rollback",
            made=made,
            reused={"space_id": space_id, "version": version, "fit": "exact"},
        )
    regions.report_arranged(daemon.events, daemon.store, space_id)
    return _view(daemon, space_id, kinds, checked.reasons, checked.codes)


def edit(daemon: Daemon, space_id: str, body: ReportEditBody) -> ReportView:
    """The person's own edit: the whole report as it should stand. It passes the door and the design rules
    whole (a part the door would drop refuses the edit, with every reason); the question stays when the
    edit names none. Parts it changed are marked edited."""
    kinds = kinds_of(daemon, space_id)
    name = daemon.spaces.get(space_id)["name"]
    raw = body.get("spec") if isinstance(body, dict) else None
    if not isinstance(raw, dict):
        raise ApiError("bad_request", "send the report as spec")
    current, _, _ = _current(daemon, space_id, kinds)
    if not raw.get("question") and current.get("question"):
        raw = {**raw, "question": current["question"]}
        if not raw.get("question_key") and current.get("question_key"):
            raw = {**raw, "question_key": current["question_key"]}
    checked = check(raw, kinds, name, tiles.ids(daemon, space_id))
    if checked.rejected is not None or checked.default:
        why = " ".join(checked.reasons) or checked.rejected or "none of its parts can be shown"
        raise ApiError("bad_request", f"the edit is not kept: {why}")
    broken = rules(checked.spec)
    if checked.reasons or broken:
        raise ApiError("bad_request", "the edit is not kept: " + " ".join([*broken, *checked.reasons]))
    with daemon.store.tx() as db:
        current, _, _ = _current(daemon, space_id, kinds)
        made = versions.marks(checked.spec, current, _made_now(daemon, space_id, current), "edited")
        versions.save(db, space_id, checked.spec, by="person", saved="edited", made=made)
    regions.report_arranged(daemon.events, daemon.store, space_id)
    return _view(daemon, space_id, kinds)


def _age_s(iso: str) -> float:
    try:
        then = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except ValueError:
        return float("inf")
    return (datetime.now(UTC) - then).total_seconds()


def _settled(daemon: Daemon, space_id: str) -> None:
    """Waits until the records that arrive together are there: a reply, an app and a shared project each
    write theirs one by one, and a page over the first alone would stand for `RECOMPOSE_MIN_S`."""
    until, seen = time.monotonic() + SETTLE_MAX_S, -1
    while seen != (seen := daemon.records.written(space_id)) and time.monotonic() < until:
        time.sleep(SETTLE_S)


def on_records_changed(
    daemon: Daemon, engine: Callable[[], Engine], space_id: str, kind: str, before: int, after: int
) -> bool:
    """The shape trigger: a kind going 0 -> >=1 or >=1 -> 0 recomposes, at most once per RECOMPOSE_MIN_S;
    a verdict alone never does. Runs off the caller's thread and never raises into it. `engine` is built
    only when a composition starts. Answers whether it started one."""
    try:
        if not ((before == 0 and after >= 1) or (before >= 1 and after == 0)):
            return False
        if not daemon.records.kinds(space_id) or daemon.spaces.is_need(space_id):
            return False  # a need is never composed on its own: that would spend a model call unasked
        stored = _stored(daemon, space_id)
        if stored is not None and _age_s(stored.at) < RECOMPOSE_MIN_S:
            return False
        with _lock:
            busy = _composing.setdefault(daemon.store, set())
            tried = _attempted.setdefault(daemon.store, {})
            last = tried.get(space_id)
            if space_id in busy or (last is not None and _age_s(last) < RECOMPOSE_MIN_S):
                return False
            busy.add(space_id)
            tried[space_id] = now_iso()
    except Exception:  # the trigger hangs off a records write: it never fails that write
        log.exception("report shape trigger for %s", space_id)
        return False

    def run() -> None:
        try:
            _settled(daemon, space_id)
            compose(daemon, engine(), space_id, trigger="shape")
        except Exception as e:  # off-thread: the last good report stands
            log.warning("report recompose for %s (%s changed shape): %s", space_id, kind, e)
        finally:
            with _lock:
                busy.discard(space_id)

    SPAWN(run)
    return True
