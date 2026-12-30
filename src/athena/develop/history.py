"""What a delivered project holds, read once from the store (ADR 0094), so the outcome, the previews and the
playbook are pure functions of it.

Nothing here is invented: every field is a row, a count or a sum the daemon keeps. The develop routes'
own receipts (`OWN_ACTIONS`) are read apart, so the outcome counts the work and not the signature that
ended it.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import TYPE_CHECKING, Any, cast

from athena import clock, delivery, pending, retention
from athena.contracts import (
    BuildUp,
    KeepReview,
    OriginKind,
    Outcome,
    PendingCounts,
    Receipt,
    RecordKind,
    ReportView,
    SpacePhase,
    SpaceSummary,
    SpendCaps,
    WorkspaceSpec,
)
from athena.develop import workspace
from athena.errors import ApiError
from athena.ledger import money_columns, totals_of
from athena.own import words
from athena.store import COUNTED

if TYPE_CHECKING:
    from athena.app import Daemon

#: The develop signature's own receipts: the audit keeps them, the outcome leaves them out.
OWN_ACTIONS = ("develop_grow", "develop_reuse", "develop_close")
#: Record origins that are copies of something kept elsewhere (ADR 0042): a connected account, an app, a
#: web page. The person's words, the model's, a shared project's members and the project's own files are not.
OUTSIDE: tuple[OriginKind, ...] = ("connector", "app", "site")
#: The newest receipts read for the outcome; the counts cover every one.
RECEIPTS_READ = 500


@dataclass(frozen=True)
class Copies:
    """Record revisions that came from one outside source (ADR 0042)."""

    kind: OriginKind
    ref: str
    revisions: int


@dataclass(frozen=True)
class Access:
    """Something that reaches outside for the project: a site her browser may open, an app, an outside
    agent's access, a routine on, the twin live, or a read-only grant of the signed build-up."""

    kind: str  # site | app | agent | routine | twin | grant
    label: str
    ref: str = ""


@dataclass(frozen=True)
class Ledger:
    """The project's model calls (ADR 0043): how many, how long they took (measured), what they cost,
    money billed apart from plan use (`ledger.money_columns`)."""

    calls: int = 0
    ms: int = 0
    cost_usd: float = 0.0
    cost_estimated: bool = False
    unpriced: int = 0
    plan_calls: int = 0
    plan_usd: float = 0.0
    free_calls: int = 0  # calls no account paid for, the simulated ones among them
    gift_calls: int = 0  # calls on the free trial
    gift_usd: float = 0.0
    scripted: int = 0  # calls answered by the scripted engine (simulated)


@dataclass(frozen=True)
class History:
    space: SpaceSummary
    phase: SpacePhase
    now: datetime
    created: datetime
    receipts: list[Receipt]  # the work's, newest first, at most RECEIPTS_READ
    receipts_total: int  # the work's, every one
    receipts_ok: int
    receipts_failed: int
    receipts_unknown: int
    first: First | None  # the work's oldest receipt
    signed: int  # cards the person signed
    declined: int
    signed_cards: frozenset[str]
    records: int  # revisions, every one
    record_count: int  # records, as they stand
    kinds: list[RecordKind]  # the shared kinds it keeps
    own: words.Held | None  # what it keeps that is its own, with its figures and lists today
    copies: list[Copies]  # revisions copied from outside, by source
    report: ReportView | None
    ledger: Ledger
    held: retention.Held
    caches: dict[str, int]  # what closing deletes besides the copies, by what it is
    access: list[Access]
    routines: int  # every routine, on or paused
    caps: SpendCaps
    waiting: PendingCounts
    review: KeepReview | None
    spec: WorkspaceSpec | None
    buildup: BuildUp | None
    reuses: dict[str, str] | None  # {id, title} of the playbook this project started from
    archive: dict[str, Any] | None  # {path, signed, outcome, close, playbook?} once a path archived it
    files: int = 0
    turns: int = 0
    report_versions: int = 0
    gates: list[str] = field(default_factory=list)  # the actions that waited for the person's signature here

    @property
    def outside(self) -> int:
        """Record revisions copied from outside sources."""
        return sum(c.revisions for c in self.copies)

    @property
    def archived_outcome(self) -> Outcome | None:
        if self.archive is None or not isinstance(self.archive.get("outcome"), dict):
            return None
        return cast("Outcome", self.archive["outcome"])


def _one(daemon: Daemon, sql: str, params: tuple[Any, ...]) -> Any:
    return daemon.store.query(sql, params)[0][0]


def _not_own(alias: str = "") -> str:
    marks = ",".join(f"'{a}'" for a in OWN_ACTIONS)  # constants, never the person's words
    return f"{alias}action NOT IN ({marks})"


def state(daemon: Daemon, space_id: str) -> dict[str, Any]:
    """The project's develop state (`develop_state`): {} before any."""
    rows = daemon.store.query("SELECT body FROM develop_state WHERE space_id = ?", (space_id,))
    if not rows:
        return {}
    body = json.loads(rows[0]["body"])
    return body if isinstance(body, dict) else {}


def put_state(daemon: Daemon, space_id: str, body: dict[str, Any]) -> None:
    daemon.store.run(
        "INSERT INTO develop_state(space_id, body, updated) VALUES (?,?,?) ON CONFLICT(space_id) DO UPDATE"
        " SET body = excluded.body, updated = excluded.updated",
        (space_id, json.dumps(body), clock.now_iso()),
    )


@dataclass(frozen=True)
class First:
    """The work's oldest receipt: when the first thing was done for the person, and what."""

    id: str
    at: datetime
    summary: str


def _receipts(daemon: Daemon, space_id: str) -> tuple[list[Receipt], dict[str, int], First | None]:
    work = [
        r for r in daemon.receipts.page(space_id, RECEIPTS_READ)["receipts"] if r["action"] not in OWN_ACTIONS
    ]
    counted = {
        str(r["outcome"]): int(r["n"])
        for r in daemon.store.query(
            "SELECT outcome, COUNT(*) AS n FROM receipts WHERE space_id = ?"
            f" AND {_not_own()} GROUP BY outcome",
            (space_id,),
        )
    }
    oldest = daemon.store.query(
        f"SELECT id, at, summary FROM receipts WHERE space_id = ? AND {_not_own()} ORDER BY rowid LIMIT 1",
        (space_id,),
    )
    when = clock.parse_iso(str(oldest[0]["at"])) if oldest else None
    first = First(str(oldest[0]["id"]), when, str(oldest[0]["summary"])) if oldest and when else None
    return work, counted, first


def _access(daemon: Daemon, space_id: str, spec: WorkspaceSpec | None, now: str) -> list[Access]:
    out = [Access("site", s["label"] or s["origin"], s["origin"]) for s in daemon.sites.list(space_id)]
    out += [Access("app", a["label"], a["app_id"]) for a in daemon.apps.views(space_id)]
    out += [
        Access("agent", str(r["label"]), str(r["id"]))
        for r in daemon.store.query(
            "SELECT id, label FROM agent_leases WHERE space_id = ? AND revoked IS NULL AND expires > ?"
            " ORDER BY created",
            (space_id, now),
        )
    ]
    out += [
        Access("routine", r["name"], r["id"])
        for r in daemon.routines.of_space(space_id)
        if r["state"] == "on"
    ]
    twin_id = daemon.twins.of_space(space_id)
    if twin_id is not None and daemon.twins.row(twin_id)["state"] == "live":
        out.append(Access("twin", "its twin", twin_id))
    if spec is not None:
        seen = {a.label for a in out}
        out += [Access("grant", g["label"], g["part"]) for g in spec["grants"] if g["label"] not in seen]
    return out


def _report(daemon: Daemon, space_id: str, kinds: list[RecordKind]) -> ReportView | None:
    if not kinds:
        return None
    from athena.report import compose  # the report reads this package's callers; imported when needed

    try:
        return compose.view(daemon, space_id)
    except ApiError:
        return None


def gather(daemon: Daemon, space_id: str, now: datetime | None = None) -> History:
    """Everything the develop routes read of one project, in plain reads. ApiError("unknown_ref") for a
    project not on record, ("bad_request") for core."""
    if space_id == "":
        raise ApiError("bad_request", "core is never delivered; a project is")
    space = daemon.spaces.get(space_id)  # unknown_ref first
    at = now or clock.now()
    phase = space.get("phase", "active")
    work, counted, first = _receipts(daemon, space_id)
    cards = {
        str(r["state"]): int(r["n"])
        for r in daemon.store.query(
            "SELECT state, COUNT(*) AS n FROM cards WHERE space_id = ?"
            " AND CASE WHEN json_valid(args) THEN json_extract(args, '$.by_word') END IS NULL GROUP BY state",
            (space_id,),
        )
    }
    signed_cards = frozenset(
        str(r["id"])
        for r in daemon.store.query(
            "SELECT id FROM cards WHERE space_id = ? AND state = 'approved'"
            " AND CASE WHEN json_valid(args) THEN json_extract(args, '$.by_word') END IS NULL",
            (space_id,),
        )
    )
    gates = sorted(
        str(r["action"])
        for r in daemon.store.query("SELECT DISTINCT action FROM cards WHERE space_id = ?", (space_id,))
    )
    copies = [
        Copies(cast("OriginKind", r["origin_kind"]), str(r["origin_ref"] or ""), int(r["n"]))
        for r in daemon.store.query(
            "SELECT origin_kind, origin_ref, COUNT(*) AS n FROM records WHERE space_id = ? AND origin_kind IN"
            f" ({','.join('?' * len(OUTSIDE))}) AND {COUNTED}"
            " GROUP BY origin_kind, origin_ref ORDER BY n DESC, origin_ref",
            (space_id, *OUTSIDE),
        )
    ]
    kinds = daemon.records.kinds(space_id)
    led = daemon.store.query(
        f"SELECT {money_columns()}, COALESCE(SUM(latency_ms), 0) AS ms,"
        " COALESCE(SUM(engine = 'scripted'), 0) AS scripted FROM ledger WHERE space_id = ?",
        (space_id,),
    )[0]
    caches = {
        "page_reads": int(_one(daemon, "SELECT COUNT(*) FROM page_reads WHERE space_id = ?", (space_id,))),
        "example_drafts": int(
            _one(daemon, "SELECT COUNT(*) FROM example_drafts WHERE space_id = ?", (space_id,))
        ),
        "twin_previews": int(
            _one(daemon, "SELECT COUNT(*) FROM twin_previews WHERE space_id = ?", (space_id,))
        ),
    }
    spec = workspace.spec(daemon, space_id)
    built = workspace.buildup(daemon, spec["buildup_id"]) if spec is not None else None
    kept = state(daemon, space_id)
    created = clock.parse_iso(space["created"]) or at
    return History(
        space=space,
        phase=phase,
        now=at,
        created=created,
        receipts=work,
        receipts_total=sum(counted.values()),
        receipts_ok=counted.get("ok", 0),
        receipts_failed=counted.get("failed", 0),
        receipts_unknown=counted.get("unknown", 0),
        first=first,
        signed=cards.get("approved", 0),
        declined=cards.get("declined", 0),
        signed_cards=signed_cards,
        records=int(
            _one(daemon, f"SELECT COUNT(*) FROM records WHERE space_id = ? AND {COUNTED}", (space_id,))
        ),
        record_count=int(
            _one(
                daemon,
                "SELECT COUNT(*) FROM (SELECT DISTINCT kind, key FROM records WHERE space_id = ?"
                f" AND {COUNTED})",
                (space_id,),
            )
        ),
        kinds=kinds,
        own=words.held(daemon, space_id),
        copies=copies,
        report=_report(daemon, space_id, kinds),
        ledger=Ledger(ms=int(led["ms"]), scripted=int(led["scripted"]), **totals_of(led)),
        held=retention.gather(daemon, space_id),
        caches=caches,
        access=_access(daemon, space_id, spec, clock.iso(at)),
        routines=len(daemon.routines.of_space(space_id)),
        caps=daemon.spend.caps(space_id),
        waiting=pending.view(daemon, space_id, at)["counts"],
        review=delivery.review(daemon, space_id) if phase != "active" else None,
        spec=spec,
        buildup=built,
        reuses=kept.get("reuses") if isinstance(kept.get("reuses"), dict) else None,
        archive=kept.get("archive") if isinstance(kept.get("archive"), dict) else None,
        files=int(_one(daemon, "SELECT COUNT(*) FROM files WHERE space_id = ?", (space_id,))),
        turns=int(_one(daemon, "SELECT COUNT(*) FROM turns WHERE space_id = ?", (space_id,))),
        report_versions=int(_one(daemon, "SELECT COUNT(*) FROM reports WHERE space_id = ?", (space_id,))),
        gates=gates,
    )
