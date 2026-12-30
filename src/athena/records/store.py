"""The records table and its API: append-only revisions of a project's records, and the rights rule.

A put validates the body under its kind, computes the key, and appends revision rev+1 of that key
(1 for a new key). A body equal to the latest one appends nothing. Nothing here edits a row; rows are
deleted when a whole project is erased, one source is forgotten (ADR 0045) or the person removes a
record (`remove`, ADR 0070), which goes from every copy when the project is shared.

Every revision carries its origin (ADR 0042): the kind of source and its identity (a connector, an
app, a site's origin, a file), given by the writer or, when it names none, the person's or the model's
by who wrote it. Two rules keep one record one fact:

- **One named source per record.** A revision from a named source (connector, app, site, file) that
  differs from the latest one is refused when the record's last named source was another one: the
  same id from two sources is a collision to look at, never a silent new revision. The person and the
  model may revise any record; a body that agrees with the latest appends nothing and is no conflict.
- **No stale evidence.** A kind with an as-of field (a thread's `last_at`) refuses a revision older
  than the latest, except from the person.

A person the project is shared with (ADR 0066) is a named source, never the person: their revision is
written `by` member with origin `member` and their key's fingerprint as its ref, and a record of theirs
is keyed `<fp8>:<key>` (`key_of`). Which revision of a shared record stands is the people protocol's
merge rule (`people/items.py`), decided before it comes here (`merged`), so the two rules above are not
asked of it. A record list marks one whose author was removed or left (`removed`); their rows stay.

Every appended revision is told to the windows as `records_changed` (`space_id`, the `kinds` written,
how many `revisions`): at once for a single put, once per project at the end of a batch (`batch()`,
around a routine's run) however many it appended. A put that appends nothing tells nothing. Each telling
moves the project's revision on by one and carries it (`region_rev`, ADR 0050).
"""

from __future__ import annotations

import json
import logging
import sqlite3
import typing
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Protocol, cast

from athena import clock, copies, memory_told, regions
from athena.clock import mint, now_iso
from athena.contracts import (
    RECORDS_PAGE_MAX,
    KindsBody,
    MayRender,
    OriginKind,
    OwnBody,
    RecordBy,
    RecordItem,
    RecordKind,
    RecordOrigin,
    StoredKind,
    TickBody,
    TrackVerdict,
    TrackVerdictBody,
)
from athena.errors import ApiError
from athena.events import Events
from athena.pages import forget
from athena.records.kinds import (
    AS_OF,
    KINDS,
    NAMED_KEY,
    about,
    check_kind,
    instant,
    key_of,
    no_such_kind,
    normalise_ref,
    older_key,
    validate,
)
from athena.store import RECORD_OPEN, Store, readable

log = logging.getLogger(__name__)


class _Pending:
    """What a batch appended so far."""

    def __init__(self) -> None:
        #: Per project, how many revisions of each kind.
        self.kinds: dict[str, dict[StoredKind, int]] = {}
        #: Per project and kind, how many records there were before its first change, and are after its last.
        self.counts: dict[tuple[str, RecordKind], tuple[int, int]] = {}


#: The batch open on this call, if any: the Records it belongs to and what it holds.
_BATCH: ContextVar[tuple[Records, _Pending] | None] = ContextVar("athena_records_batch", default=None)

RECORD_PREFIX = "rec_"
_BY: tuple[RecordBy, ...] = ("person", "athena", "routine", "daemon", "member")
#: The sources that report facts, as against the person and the model who decide or write them. A
#: member (ADR 0066) is one: another person's Athena, named by their key's fingerprint.
NAMED: frozenset[OriginKind] = frozenset({"connector", "app", "site", "file", "member"})
#: The origin a revision has when its writer names none: what each writer is.
DEFAULT_ORIGIN: dict[RecordBy, OriginKind] = {"person": "person", "athena": "model", "routine": "site"}
ORIGIN_REF_MAX = 300


def origin_for(by: RecordBy, origin: RecordOrigin | None) -> RecordOrigin:
    """The revision's origin: the one given, checked, or the writer's own. The daemon names its source,
    and a member's revision names the member (ADR 0066)."""
    if origin is None:
        if by not in DEFAULT_ORIGIN:
            raise ApiError("bad_request", "a record the daemon writes names where it came from")
        return {"kind": DEFAULT_ORIGIN[by], "ref": ""}
    kinds: tuple[OriginKind, ...] = typing.get_args(OriginKind)
    if not isinstance(origin, dict) or origin.get("kind") not in kinds:
        raise ApiError("bad_request", f"a record's origin is one of {', '.join(kinds)}")
    if by == "member" and origin["kind"] != "member":
        raise ApiError("bad_request", "a member's record names the member it came from")
    ref = origin.get("ref", "")
    if not isinstance(ref, str) or len(ref) > ORIGIN_REF_MAX:
        raise ApiError(
            "bad_request", f"a record's origin names its source in at most {ORIGIN_REF_MAX} characters"
        )
    return {"kind": origin["kind"], "ref": ref.strip()}


def _said(origin: RecordOrigin) -> str:
    """An origin in the person's words. A member is not named by their key's fingerprint."""
    if origin["kind"] == "member":
        return "a person the project is shared with"
    words = {"connector": "the connected account", "app": "the app", "site": "the site", "file": "the file"}
    return f"{words.get(origin['kind'], origin['kind'])} {origin['ref']}".strip()


_VERDICTS: tuple[TrackVerdict, ...] = ("keep", "pass", "later")


def _item(r: sqlite3.Row) -> RecordItem:
    out: RecordItem = {
        "id": r["id"],
        "space_id": r["space_id"],
        "kind": r["kind"],
        "key": r["key"],
        "rev": r["rev"],
        "body": json.loads(r["body"]),
        "by": r["by"],
        "created": r["created"],
    }
    if r["origin_kind"] is not None:  # a revision written before origins were kept has none
        out["origin"] = {"kind": r["origin_kind"], "ref": r["origin_ref"] or ""}
    return out


class RecordReads(Protocol):
    """What a report's figures ask of the records: `Records` itself, or one that keeps its answers."""

    def every(
        self, space_id: str, kind: RecordKind | None = None, key: str | None = None
    ) -> list[RecordItem]: ...

    def count(self, space_id: str, kind: RecordKind) -> int: ...

    def has_origin(self, space_id: str, origin: RecordOrigin) -> bool: ...


class ReadOnce:
    """The records as one answer reads them: each question is asked of the store once and its answer kept,
    so ten figures over one kind parse it once. Make one per answer and let it go with it: it never sees
    a later revision. The items are shared between the figures, which read them and change none."""

    def __init__(self, records: RecordReads) -> None:
        self._records = records
        self._every: dict[tuple[str, RecordKind | None, str | None], list[RecordItem]] = {}
        self._count: dict[tuple[str, RecordKind], int] = {}
        self._origin: dict[tuple[str, str, str], bool] = {}

    def every(
        self, space_id: str, kind: RecordKind | None = None, key: str | None = None
    ) -> list[RecordItem]:
        asked = (space_id, kind, key)
        if asked not in self._every:
            self._every[asked] = self._records.every(space_id, kind, key)
        return list(self._every[asked])  # its own list: a caller may sort what it is given

    def count(self, space_id: str, kind: RecordKind) -> int:
        asked = (space_id, kind)
        if asked not in self._count:
            self._count[asked] = self._records.count(space_id, kind)
        return self._count[asked]

    def has_origin(self, space_id: str, origin: RecordOrigin) -> bool:
        asked = (space_id, origin["kind"], origin["ref"])
        if asked not in self._origin:
            self._origin[asked] = self._records.has_origin(space_id, origin)
        return self._origin[asked]


class Records:
    def __init__(self, store: Store, events: Events | None = None) -> None:
        self._store = store
        self._events = events
        #: Called after a put changes how many keys a kind has: (space_id, kind, before, after). The
        #: report's shape trigger hangs here (set by athena.report.routes); a verdict never changes a count.
        self.on_change: Callable[[str, RecordKind, int, int], None] | None = None
        #: Called inside the transaction that removed every revision of a record: (space_id, kind, key).
        #: A shared project's removal is written with it, so none is ever lost between the two.
        self.on_removed: Callable[[str, RecordKind, str], None] | None = None
        #: Called inside the transaction that forgot a source: (space_id, the source).
        self.on_forgotten: Callable[[str, RecordOrigin], None] | None = None

    # --- telling the windows -------------------------------------------------------------------------

    @contextmanager
    def batch(self) -> Iterator[None]:
        """Every revision appended inside tells the windows once per project when the block ends, raise
        or not (what was appended stays appended), and the report's trigger hears each kind once, so a page
        is composed over all of it and not over the first. A batch inside a batch joins the outer one."""
        open_now = _BATCH.get()
        if open_now is not None and open_now[0] is self:
            yield
            return
        pending = _Pending()
        token = _BATCH.set((self, pending))
        try:
            yield
        finally:
            _BATCH.reset(token)
            for space_id, kinds in pending.kinds.items():
                self._publish(space_id, kinds)
            for (space_id, kind), (before, after) in pending.counts.items():
                if before != after:
                    self._tell_change(space_id, kind, before, after)

    @contextmanager
    def unheard(self) -> Iterator[None]:
        """What is appended inside is told to nobody: a trial its caller takes out of the database again."""
        token = _BATCH.set((self, _Pending()))
        try:
            yield
        finally:
            _BATCH.reset(token)

    def _appended(self, space_id: str, kind: RecordKind) -> None:
        open_now = _BATCH.get()
        if open_now is not None and open_now[0] is self:
            kinds = open_now[1].kinds.setdefault(space_id, {})
            kinds[kind] = kinds.get(kind, 0) + 1
            return
        self._publish(space_id, {kind: 1})

    def _changed(self, space_id: str, kind: RecordKind, before: int, after: int) -> None:
        """A kind holds more or fewer records: told now, or once at the end of an open batch."""
        open_now = _BATCH.get()
        if open_now is not None and open_now[0] is self:
            counts = open_now[1].counts
            counts[space_id, kind] = (counts.get((space_id, kind), (before, after))[0], after)
            return
        self._tell_change(space_id, kind, before, after)

    def _tell_change(self, space_id: str, kind: RecordKind, before: int, after: int) -> None:
        if self.on_change is None:
            return
        try:
            self.on_change(space_id, kind, before, after)
        except Exception:  # the report's trigger never fails what was written
            log.exception("records.on_change failed for %s %s", space_id, kind)

    def _publish(self, space_id: str, kinds: dict[StoredKind, int]) -> None:
        if not kinds:
            return
        rev = regions.bump(self._store, space_id)  # ADR 0050: the project moves on, told or not
        if self._events is None:
            return
        self._events.publish(
            {
                "type": "records_changed",
                "space_id": space_id,
                "kinds": sorted(kinds),
                "revisions": sum(kinds.values()),
                "region": "records",
                "region_rev": rev,
            }
        )

    # --- writing ------------------------------------------------------------------------------------

    def _space(self, space_id: str) -> None:
        if not space_id or not self._store.query("SELECT 1 FROM spaces WHERE id = ?", (space_id,)):
            raise ApiError("unknown_ref", "no such project")

    def _file_row(self, space_id: str, file_id: str) -> bool:
        return bool(
            self._store.query("SELECT 1 FROM files WHERE id = ? AND space_id = ?", (file_id, space_id))
        )

    def prepare(
        self, space_id: str, kind: RecordKind, body: dict[str, Any], *, qualifier: str = ""
    ) -> tuple[str, dict[str, Any]]:
        """(key, cleaned body), or ApiError in plain words: the kind's validator, its key rule, and
        that every file id it names is one of this project's files. A NAMED_KEY kind's key (a
        thread's, a request's, a promise's) comes in `body["key"]`. `qualifier`: a member's records
        are keyed under it (`key_of`). A record kept under the older key rule that is about the same
        subject, or says the same, is the one revised (ADR NEXT-q)."""
        self._space(space_id)
        kind = check_kind(kind)
        cleaned = validate(kind, body)
        given = body.get("key") if kind in NAMED_KEY and isinstance(body, dict) else None
        keyed = {**cleaned, "key": given} if given is not None else cleaned
        key = key_of(kind, keyed, qualifier)
        older = older_key(kind, keyed, qualifier)
        if older is not None and not self.latest(space_id, kind, key):
            kept = self.latest(space_id, kind, older)
            if kept and about(kind, kept[0]["body"]) == about(kind, cleaned):
                key = older
        if "files" in cleaned:  # a file it named before that was removed since is no reason to refuse it
            gone = [f for f in cleaned["files"] if not self._file_row(space_id, f)]
            before = self.latest(space_id, kind, key)[:1] if gone else []
            dropped = {f for f in gone if before and f in before[0]["body"].get("files", ())}
            cleaned["files"] = [f for f in cleaned["files"] if f not in dropped]
            if not cleaned["files"]:
                del cleaned["files"]
        named = [cleaned.get("file_id"), cleaned.get("output_file_id"), *cleaned.get("files", [])]
        for file_id in named:
            if file_id is not None and not self._file_row(space_id, str(file_id)):
                raise ApiError(
                    "bad_request", f"a {kind} record: {file_id} is not one of this project's files"
                )
        return key, cleaned

    def put(
        self,
        space_id: str,
        kind: RecordKind,
        body: dict[str, Any],
        by: RecordBy,
        origin: RecordOrigin | None = None,
        *,
        qualifier: str = "",
        merged: bool = False,
        at: str = "",
    ) -> RecordItem:
        """Validate, then append a revision (rev+1 of its key, or 1) with its origin (`origin_for`). An
        unchanged body appends nothing and answers the latest revision. A second named source, or
        stale evidence, is refused in plain words (see the module's rules). `qualifier`: a member's
        records are keyed under it (ADR 0066). `merged`: the revision came through a shared project's
        door, which already decided that it stands; it is not sent on as this side's own. `at`: the key
        of the record this revises, where the caller holds it (ADR NEXT-q)."""
        if by not in _BY:
            raise ApiError("bad_request", f"by must be one of {', '.join(_BY)}")
        source = origin_for(by, origin)
        key, cleaned = self.prepare(space_id, kind, body, qualifier=qualifier)
        return self._append(space_id, kind, at or key, cleaned, by, source, merged=merged)

    def _append(
        self,
        space_id: str,
        kind: RecordKind,
        key: str,
        body: dict[str, Any],
        by: RecordBy,
        origin: RecordOrigin,
        *,
        merged: bool = False,
    ) -> RecordItem:
        record_id = mint(RECORD_PREFIX)
        with self._store.tx() as db:
            latest = db.execute(
                "SELECT * FROM records WHERE space_id = ? AND kind = ? AND key = ? ORDER BY rev DESC LIMIT 1",
                (space_id, kind, key),
            ).fetchone()
            if latest is not None and json.loads(latest["body"]) == body:
                return _item(latest)
            if latest is not None and not merged:
                self._admit(db, space_id, kind, key, body, json.loads(latest["body"]), origin)
            # only a new key changes how many there are, and counting them reads every one
            before = self._count(db, space_id, kind) if latest is None else 0
            db.execute(
                "INSERT INTO records(id, space_id, kind, key, rev, body, by, created, origin_kind,"
                " origin_ref, shared) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (
                    record_id,
                    space_id,
                    kind,
                    key,
                    1 if latest is None else latest["rev"] + 1,
                    json.dumps(body, ensure_ascii=False, sort_keys=True),
                    by,
                    now_iso(),
                    origin["kind"],
                    origin["ref"],
                    1 if merged else None,
                ),
            )
        self._appended(space_id, kind)
        if latest is None:
            self._changed(space_id, kind, before, before + 1)
        return self.get(record_id)

    def take_in(
        self,
        space_id: str,
        kind: RecordKind,
        key: str,
        body: dict[str, Any],
        by: Any,
        created: str,
        origin: tuple[OriginKind | None, str | None],
    ) -> None:
        """A record as it stands on another computer of the person (ADR 0206), as a new revision with who
        wrote it there, when, and where it came from. Which one stands was decided before it comes here, so
        neither of the module's two rules is asked of it. The report does not compose itself anew over it:
        that happens where the record was written."""
        self._space(space_id)
        cleaned = validate(check_kind(kind), body)
        if by not in _BY:
            raise ApiError("bad_request", f"by must be one of {', '.join(_BY)}")
        with self._store.tx() as db:
            latest = db.execute(
                "SELECT * FROM records WHERE space_id = ? AND kind = ? AND key = ? ORDER BY rev DESC LIMIT 1",
                (space_id, kind, key),
            ).fetchone()
            if latest is not None and (
                (json.loads(latest["body"]), latest["by"], latest["created"]) == (cleaned, by, created)
                and (latest["origin_kind"], latest["origin_ref"]) == origin
            ):
                return
            db.execute(
                "INSERT INTO records(id, space_id, kind, key, rev, body, by, created, origin_kind,"
                " origin_ref)"
                " VALUES (?,?,?,?,?,?,?,?,?,?)",
                (
                    mint(RECORD_PREFIX),
                    space_id,
                    kind,
                    key,
                    1 if latest is None else latest["rev"] + 1,
                    json.dumps(cleaned, ensure_ascii=False, sort_keys=True),
                    by,
                    created,
                    *origin,
                ),
            )
        self._appended(space_id, kind)

    def put_own(
        self,
        space_id: str,
        rows: Sequence[tuple[str, OwnBody]],
        *,
        by: RecordBy,
        origin: RecordOrigin,
        change: int,
        at: str,
    ) -> None:
        """Appends one revision to each of these rows of the project's own kinds ("kind:key", body), all or
        none, as a step of line `change`. What a body may hold was checked by the caller (`own/kinds.py`,
        which alone writes them). The windows hear it once; `on_change` does not, for no report counts them,
        and a shared project does not send them: they stay on this computer."""
        if not rows:
            return
        self._space(space_id)
        with self._store.tx() as db:
            for key, body in rows:
                last = db.execute(
                    "SELECT MAX(rev) FROM records WHERE space_id = ? AND kind = 'own' AND key = ?",
                    (space_id, key),
                ).fetchone()[0]
                db.execute(
                    "INSERT INTO records(id, space_id, kind, key, rev, body, by, created, origin_kind,"
                    " origin_ref, change) VALUES (?,?,'own',?,?,?,?,?,?,?,?)",
                    (
                        mint(RECORD_PREFIX),
                        space_id,
                        key,
                        (last or 0) + 1,
                        json.dumps(body, ensure_ascii=False, sort_keys=True),
                        by,
                        at,
                        origin["kind"],
                        origin["ref"],
                        change,
                    ),
                )
        open_now = _BATCH.get()
        if open_now is not None and open_now[0] is self:
            kinds = open_now[1].kinds.setdefault(space_id, {})
            kinds["own"] = kinds.get("own", 0) + len(rows)
        else:
            self._publish(space_id, {"own": len(rows)})

    def own_rows(self, space_id: str) -> list[sqlite3.Row]:
        """Every revision of every row of the project's own kinds, in the order they were written."""
        return self._store.query(
            "SELECT key, body, by, created, origin_kind, origin_ref, change FROM records"
            " WHERE space_id = ? AND kind = 'own' ORDER BY rowid",
            (space_id,),
        )

    def own_rows_of(self, spaces: list[str]) -> dict[str, list[sqlite3.Row]]:
        """`own_rows` of these projects, in one read."""
        out: dict[str, list[sqlite3.Row]] = {}
        for r in self._store.query(
            "SELECT space_id, key, body, by, created, origin_kind, origin_ref, change FROM records"
            " WHERE space_id IN (SELECT value FROM json_each(?)) AND kind = 'own' ORDER BY rowid",
            (json.dumps(spaces),),
        ):
            out.setdefault(r["space_id"], []).append(r)
        return out

    def own_items(self, space_id: str, keys: list[str]) -> list[RecordItem]:
        """The newest revision of these rows of the project's own kinds, in that order."""
        out = []
        for key in keys:
            out += self._store.query(
                "SELECT * FROM records WHERE space_id = ? AND kind = 'own' AND key = ?"
                " ORDER BY rev DESC LIMIT 1",
                (space_id, key),
            )
        return [_item(r) for r in out]

    @staticmethod
    def _admit(
        db: sqlite3.Connection,
        space_id: str,
        kind: RecordKind,
        key: str,
        body: dict[str, Any],
        latest: dict[str, Any],
        origin: RecordOrigin,
    ) -> None:
        """Refuses a revision from a second named source, or with older evidence than the latest
        (ADR 0042). The person's own revisions are never refused here."""
        if origin["kind"] == "person":
            return
        if origin["kind"] in NAMED and origin["ref"]:
            named = tuple(NAMED)
            prior = db.execute(
                "SELECT origin_kind, origin_ref FROM records WHERE space_id = ? AND kind = ? AND key = ?"
                f" AND origin_kind IN ({','.join('?' * len(named))}) AND COALESCE(origin_ref, '') != ''"
                " ORDER BY rev DESC LIMIT 1",
                (space_id, kind, key, *named),
            ).fetchone()
            if prior is not None and (prior["origin_kind"], prior["origin_ref"]) != (
                origin["kind"],
                origin["ref"],
            ):
                was: RecordOrigin = {"kind": prior["origin_kind"], "ref": prior["origin_ref"]}
                raise ApiError(
                    "bad_request",
                    f"this {kind} ({key[:80]}) came from {_said(was)}, and {_said(origin)} says otherwise; "
                    "two sources do not revise one record, so nothing changed",
                )
        field = AS_OF.get(kind)
        if field is not None:
            new, kept = body.get(field), latest.get(field)
            new_at = instant(new) if isinstance(new, str) else None
            kept_at = instant(kept) if isinstance(kept, str) else None
            if new_at is not None and kept_at is not None and new_at < kept_at:  # instants (ADR 0061)
                raise ApiError(
                    "bad_request",
                    f"this {kind} is older ({field} {new}) than the one kept ({kept}), so nothing changed",
                )

    def verdict(self, record_id: str, body: TrackVerdictBody) -> RecordItem:
        """A track's verdict, as a new revision written by the person."""
        record = self.get(record_id)
        if record["kind"] != "track":
            raise ApiError("bad_request", "only a track takes a verdict")
        if not isinstance(body, dict) or body.get("verdict") not in _VERDICTS:
            raise ApiError("bad_request", "the verdict must be keep, pass or later")
        current = self.latest(record["space_id"], "track", record["key"])[0]["body"]
        merged = {**current, "verdict": body["verdict"]}
        for field in ("genre", "note"):
            if field in body:
                merged[field] = body[field]
        cleaned = validate("track", merged)
        return self._append(
            record["space_id"], "track", record["key"], cleaned, "person", origin_for("person", None)
        )

    def tick(self, record_id: str, body: TickBody) -> RecordItem:
        """An item ticked or its tick taken back, as a new revision by the person over its latest one; the
        words stay whoever's they were, so the revision keeps their origin."""
        record = self.get(record_id)
        if record["kind"] != "item":
            raise ApiError("bad_request", "only an item is ticked")
        if not isinstance(body, dict) or not isinstance(body.get("done"), bool):
            raise ApiError("bad_request", "done must be true or false")
        latest = self.latest(record["space_id"], "item", record["key"])
        if not latest:
            raise ApiError("unknown_ref", "that item is no longer kept")
        merged = {**latest[0]["body"], "done": body["done"]}
        origin = latest[0].get("origin") or origin_for("person", None)
        return self._append(
            record["space_id"], "item", record["key"], validate("item", merged), "person", origin
        )

    # --- reading ------------------------------------------------------------------------------------

    def latest(
        self, space_id: str, kind: RecordKind | None = None, key: str | None = None
    ) -> list[RecordItem]:
        """The latest revision of every key (newest first), at most RECORDS_PAGE_MAX: one page, what a
        list on the wire answers."""
        return self._stamped(space_id, self._latest(space_id, kind, key, RECORDS_PAGE_MAX))

    def every(
        self, space_id: str, kind: RecordKind | None = None, key: str | None = None
    ) -> list[RecordItem]:
        """The latest revision of every key (newest first), however many (ADR 0061). For what the daemon
        computes over a project's records (what waits on the person, the report's figures, forgetting a
        source), never for a wire answer, which keeps its page (`latest`)."""
        return self._latest(space_id, kind, key, None)

    def _latest(
        self, space_id: str, kind: RecordKind | None, key: str | None, limit: int | None
    ) -> list[RecordItem]:
        where, params = ["space_id = ?"], [space_id]
        if kind is not None:
            where.append("kind = ?")
            params.append(check_kind(kind))
        else:  # what a project keeps of its own has its own reader (`own/kinds.py`), which sees every one
            where.append("kind != 'own'")
        if key is not None:
            where.append("key = ?")
            params.append(normalise_ref(key))
        rows = self._store.query(
            "SELECT r.* FROM records r JOIN ("
            f"  SELECT kind, key, MAX(rev) AS rev FROM records WHERE {' AND '.join(where)} GROUP BY kind, key"
            ") m ON r.kind = m.kind AND r.key = m.key AND r.rev = m.rev "
            f"WHERE {' AND '.join(f'r.{w}' for w in where)} ORDER BY r.rowid DESC LIMIT ?",
            (*params, *params, -1 if limit is None else limit),  # SQLite: a negative LIMIT is none
        )
        return [_item(r) for r in rows]

    def open_everywhere(
        self, kinds: tuple[RecordKind, ...], due_by: str = "", begins_from: str = ""
    ) -> list[RecordItem]:
        """The latest revision of every key of these kinds that is still open (its status `open`; an event's,
        not cancelled), in every project that keeps the kind, in one read (ADR 0061): what the project list
        counts as overdue, and what Home says is coming. With `due_by` (YYYY-MM-DD), without what is due or
        begins on a later day; with `begins_from`, without an event that began on an earlier one. Like
        `every`, never a wire answer. One whose row cannot be read is left out and logged."""
        marks = ",".join("?" * len(kinds))
        day = "json_extract(body, CASE kind WHEN 'event' THEN '$.starts_at' ELSE '$.due' END)"
        rows = self._store.query(
            "SELECT * FROM (SELECT * FROM records"
            f" WHERE {RECORD_OPEN} AND kind IN ({marks})"
            f" AND CASE WHEN json_valid(body) AND ? != '' THEN {day} < ? AND (kind != 'event' OR {day} >= ?)"
            f" OR {day} NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' ELSE 1 END) r"
            " WHERE NOT EXISTS (SELECT 1 FROM records n WHERE n.space_id = r.space_id AND n.kind = r.kind"
            " AND n.key = r.key AND n.rev > r.rev)"
            " AND EXISTS (SELECT 1 FROM spaces s,"
            " json_each(CASE WHEN json_valid(s.kinds) THEN s.kinds ELSE '[]' END) k"
            " WHERE s.id = r.space_id AND k.value = r.kind)",
            (
                *(check_kind(k) for k in kinds),
                due_by,
                due_by + "~",
                begins_from,
            ),  # "~": after any time of that day
        )
        return readable("a dated record", rows, _item)

    def get(self, record_id: str) -> RecordItem:
        rows = self._store.query("SELECT * FROM records WHERE id = ?", (record_id,))
        if not rows:
            raise ApiError("unknown_ref", "no such record")
        return _item(rows[0])

    def history(self, record_id: str) -> list[RecordItem]:
        """Every revision of that record's key, oldest first."""
        record = self.get(record_id)
        rows = self._store.query(
            "SELECT * FROM records WHERE space_id = ? AND kind = ? AND key = ? ORDER BY rev ASC",
            (record["space_id"], record["kind"], record["key"]),
        )
        return self._stamped(record["space_id"], [_item(r) for r in rows])

    def unshared(self, space_id: str, limit: int) -> list[RecordItem]:
        """The revisions a shared project has not considered sending yet, in the order written (ADR 0070).
        The mark is on the row itself, so a write is never missed: not by a crash after it, not by a
        project shared later, not while this side was out of the project. What is of a project's own kinds
        is left out here: it stays on this computer."""
        rows = self._store.query(
            "SELECT * FROM records WHERE space_id = ? AND shared IS NULL AND kind != 'own'"
            " ORDER BY rowid LIMIT ?",
            (space_id, limit),
        )
        return [_item(r) for r in rows]

    def considered(self, record_ids: list[str]) -> None:
        with self._store.tx() as db:
            db.executemany("UPDATE records SET shared = 1 WHERE id = ?", [(i,) for i in record_ids])

    def authors(self, space_id: str) -> dict[str, tuple[str, bool]]:
        """The people this project is shared with who may have written in it (ADR 0066), by their key's
        fingerprint (a member's origin ref): their name and whether they were removed or left."""
        rows = self._store.query(
            "SELECT m.fp, m.name, m.state FROM people_members m JOIN people_projects p "
            "ON p.share_id = m.share_id WHERE p.space_id = ?",
            (space_id,),
        )
        return {str(r["fp"]): (str(r["name"]), r["state"] in ("removed", "left")) for r in rows}

    def _stamped(self, space_id: str, items: list[RecordItem]) -> list[RecordItem]:
        """A member's record marked `removed` once its author was removed or left: the rows stay."""
        theirs = [i for i in items if i.get("origin", {}).get("kind") == "member"]
        if not theirs:
            return items
        known = self.authors(space_id)
        for item in theirs:
            if known.get(item["origin"]["ref"], ("", False))[1]:
                item["removed"] = True
        return items

    @staticmethod
    def _count(db: sqlite3.Connection, space_id: str, kind: RecordKind) -> int:
        row = db.execute(
            "SELECT COUNT(DISTINCT key) FROM records WHERE space_id = ? AND kind = ?", (space_id, kind)
        ).fetchone()
        return int(row[0])

    def count(self, space_id: str, kind: RecordKind) -> int:
        """Keys of that kind (latest revisions), for the report's shape trigger."""
        rows = self._store.query(
            "SELECT COUNT(DISTINCT key) AS n FROM records WHERE space_id = ? AND kind = ?",
            (space_id, check_kind(kind)),
        )
        return int(rows[0]["n"])

    def has_origin(self, space_id: str, origin: RecordOrigin) -> bool:
        """Whether any revision in the project came from that source."""
        return bool(
            self._store.query(
                "SELECT 1 FROM records WHERE space_id = ? AND origin_kind = ? AND origin_ref = ? LIMIT 1",
                (space_id, origin["kind"], origin["ref"]),
            )
        )

    def has_file(self, space_id: str, file_id: str) -> bool:
        return self._file_row(space_id, file_id)

    # --- the kinds a project keeps ------------------------------------------------------------------

    def kinds(self, space_id: str) -> list[RecordKind]:
        self._space(space_id)
        rows = self._store.query("SELECT kinds FROM spaces WHERE id = ?", (space_id,))
        kept: list[RecordKind] = json.loads(rows[0]["kinds"] or "[]")
        return kept

    def set_kinds(self, space_id: str, body: KindsBody) -> KindsBody:
        self._space(space_id)
        given = body.get("kinds") if isinstance(body, dict) else None
        if not isinstance(given, list):
            raise ApiError("bad_request", "send kinds as a list")
        kinds: list[RecordKind] = []
        for kind in given:
            if kind not in KINDS:
                raise ApiError("bad_request", no_such_kind(kind))
            if kind not in kinds:
                kinds.append(kind)
        self._store.run(
            "UPDATE spaces SET kinds = ?, updated = ? WHERE id = ?", (json.dumps(kinds), now_iso(), space_id)
        )
        if self._events is not None:
            self._events.publish({"type": "space_changed", "space_id": space_id})
        return {"kinds": kinds}

    def forget_source(self, space_id: str, origin: RecordOrigin, *, until: str | None = None) -> int:
        """Removes every revision that came from one source (ADR 0045), at the person's word. In a shared
        project what this side had sent of it goes from everyone's copy (ADR 0070); forgetting a person's
        words is this copy's alone, since they are theirs to remove from the others. A key whose
        revisions all came from it goes; a key another writer revised before keeps that revision as its
        latest. The windows hear it once (`records_changed`, the revisions removed), and the report's
        trigger hears each kind whose count changed. Answers how many revisions went. `until`: they forgot it
        then, on another computer of theirs (ADR 0206); what came from it since stays, and no report
        composes itself anew."""
        self._space(space_id)
        where = "space_id = ? AND origin_kind = ? AND origin_ref = ? AND created <= ?"
        params = (space_id, origin["kind"], origin["ref"], until or "~")  # "~": after any time
        with self._store.tx() as db:
            db.execute(  # the person's other computers forget it too
                "INSERT OR REPLACE INTO both_forgotten(space_id, kind, ref, at) SELECT ?, ?, ?, ?"
                " WHERE EXISTS (SELECT 1 FROM both_projects WHERE space_id = ?)",
                (*params[:3], until or clock.now_iso(), space_id),
            )
            kinds: list[StoredKind] = [
                r[0] for r in db.execute(f"SELECT DISTINCT kind FROM records WHERE {where}", params)
            ]
            shared = [k for k in kinds if k != "own"]  # nobody counts or shares a project's own kind
            before = {k: self._count(db, space_id, k) for k in shared}
            keys = [
                (cast(RecordKind, r[0]), str(r[1]))
                for r in db.execute(f"SELECT DISTINCT kind, key FROM records WHERE {where}", params)
                if r[0] != "own"
            ]
            on_page = forget.words_of(db, space_id, origin) if "own" in kinds else frozenset()
            if "own" in kinds:
                forget.fields(db, space_id, origin)
            gone = db.execute(f"DELETE FROM records WHERE {where}", params).rowcount
            forget.reach(db, space_id, on_page)
            forget.fills(db, space_id, origin)
            after = {k: self._count(db, space_id, k) for k in shared}
            for kind, key in keys if origin["kind"] != "member" else ():
                left = db.execute(
                    "UPDATE records SET shared = NULL WHERE rowid = (SELECT rowid FROM records WHERE "
                    "space_id = ? AND kind = ? AND key = ? ORDER BY rev DESC LIMIT 1) AND by != 'member'",
                    (space_id, kind, key),
                ).rowcount  # an earlier revision stands again: a shared project says so
                if not left and self.on_removed is not None:
                    self.on_removed(space_id, kind, key)
            if self.on_forgotten is not None:
                self.on_forgotten(space_id, origin)
            if gone:
                memory_told.unread(self._store, db, space_id, clock.now_iso())  # ADR 0197
            if gone:
                copies.owe(self._store.data)
        if gone:
            self._store.gone_for_good()  # the log and the copies held its words too
            rev = regions.bump(self._store, space_id)  # ADR 0050: a removal moves the project on too
            if self._events is not None:
                self._events.publish(
                    {
                        "type": "records_changed",
                        "space_id": space_id,
                        "kinds": sorted(kinds),
                        "revisions": gone,
                        "region": "records",
                        "region_rev": rev,
                    }
                )
        for kind in shared:
            if after[kind] != before[kind] and until is None:
                self._changed(space_id, kind, before[kind], after[kind])
        return gone

    def remove(self, record_id: str) -> RecordItem:
        """Removes a record at the person's word, every revision of it, and answers the one it stood as.
        In a shared project it goes from everyone's copy (ADR 0070): that is written in the same
        transaction."""
        item = self.get(record_id)
        if item["kind"] == "own":  # taken out on its page, where Undo brings it back
            raise ApiError("bad_request", "take it out on the project's page")
        self.drop(item["space_id"], item["kind"], item["key"], tell=True)
        return item

    def drop(
        self, space_id: str, kind: RecordKind, key: str, *, tell: bool = False, composed: bool = True
    ) -> bool:
        """Every revision of one record, gone; the windows hear it as a change. `tell`: it was removed
        here, so `on_removed` hears it (a removal that came from another person's copy does not). `composed`:
        False when it went on another computer of the person, where the report is composed anew over it."""
        with self._store.tx() as db:
            before = self._count(db, space_id, kind)
            gone = db.execute(
                "DELETE FROM records WHERE space_id = ? AND kind = ? AND key = ?", (space_id, kind, key)
            ).rowcount
            if gone and tell and self.on_removed is not None:
                self.on_removed(space_id, kind, key)
            if gone:  # ADR 0197: her reading of the project was given it
                memory_told.unread(self._store, db, space_id, clock.now_iso())
        if not gone:
            return False
        self._appended(space_id, kind)
        if composed:
            self._changed(space_id, kind, before, before - 1)
        return True

    def written(self, space_id: str) -> int:
        """A number that grows with every revision written to the project, also inside an open batch."""
        rows = self._store.query("SELECT MAX(rowid) AS n FROM records WHERE space_id = ?", (space_id,))
        return int(rows[0]["n"] or 0)

    def erase(self, space_id: str) -> int:
        """Removes every record of the project; answers how many rows went (spaces.erase does this too)."""
        return self._store.run("DELETE FROM records WHERE space_id = ?", (space_id,))


def may_render(records: Records, space_id: str, track_key: str) -> MayRender:
    """The rights rule (G13): kept, its creator's agreement agreed with a thread as evidence, a plan
    tier known and not free, and a file present. A function, not prose.

    Reasons come in this order. With no agreement at all, the three reasons about the agreement
    (agreed, thread, plan) are not added: "no agreement" already says it."""
    reasons: list[str] = []
    found = records.latest(space_id, "track", track_key)
    track = found[0]["body"] if found else {}
    if track.get("verdict") != "keep":
        reasons.append("not kept")
    creator_key = track.get("creator_key")
    agreements = records.latest(space_id, "agreement", creator_key) if creator_key else []
    if not agreements:
        reasons.append("no agreement")
    else:
        agreement = agreements[0]["body"]
        if agreement.get("state") != "agreed":
            reasons.append("agreement not agreed")
        thread_key = agreement.get("thread_key")
        if not thread_key or not records.latest(space_id, "thread", thread_key):
            reasons.append("no thread as evidence")
        plan = agreement.get("plan")
        if plan in (None, "unknown"):
            reasons.append("plan tier unknown")
        elif plan == "free":
            reasons.append("free plan cannot be licensed")
    file_id = track.get("file_id")
    if not file_id or not records.has_file(space_id, str(file_id)):
        reasons.append("no file")
    return {"ok": not reasons, "reasons": reasons}
