"""Files, records, memory and the conversation.

**A file** is a thing by its id, not by its bytes: records, answers and what was said name a file by its id,
so the id is the same on every computer. The same bytes brought in on two of them are two names of one file,
and both are kept (`Files.list` shows one); the bytes go with the last name.

**Another's words** stay another's: who wrote a record and where it came from cross with it, and what a
memory's turn had read from outside. A source the person forgot is told of by itself (`Forgotten`), so that
its words go from the past of a record on every computer, where no version of the record speaks of them.

**A card** is signed on the computer it was filed on. A turn crosses without it: her line that says what was
asked stays, and nothing there is to sign on the other one."""

from __future__ import annotations

import json
import re
import typing
from collections.abc import Iterable, Iterator
from typing import TYPE_CHECKING, Any, cast

from athena.both.parts import Body, Bytes, Part, Unfit
from athena.contracts import OriginKind, RecordKind, Role
from athena.memory import line
from athena.records.kinds import KEY_MAX

if TYPE_CHECKING:
    import sqlite3

    from athena.app import Daemon

_SHA = re.compile(r"[0-9a-f]{64}\Z")
_FILE = re.compile(r"fil_[0-9a-f]+\Z")
_TURN = re.compile(r"turn_[0-9a-f]+\Z")
_STAMP = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\Z")


def _only(row: sqlite3.Row, columns: Iterable[str]) -> Body:
    """These columns of a row, without the empty ones."""
    return {c: row[c] for c in columns if row[c] is not None}


def _stamp(value: Any) -> str:
    if not isinstance(value, str) or not _STAMP.match(value):
        raise Unfit("it does not say when it was written")
    return value


class Files(Part):
    kind = "file"
    _COLUMNS = ("name", "mime", "size", "sha256", "origin", "created")

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for r in daemon.store.query("SELECT * FROM files WHERE space_id = ? ORDER BY rowid", (space_id,)):
            yield r["id"], _only(r, self._COLUMNS)

    def read(self, daemon: Daemon, space_id: str, key: str) -> Body | None:
        rows = daemon.store.query("SELECT * FROM files WHERE space_id = ? AND id = ?", (space_id, key))
        return _only(rows[0], self._COLUMNS) if rows else None

    def bytes_of(self, body: Body) -> Bytes:
        sha, size = body.get("sha256"), body.get("size")
        if not isinstance(sha, str) or not _SHA.match(sha) or type(size) is not int or size < 0:
            raise Unfit("it does not say which bytes it is")
        return Bytes(sha, size)

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        if not _FILE.match(key) or not all(isinstance(body.get(c), str) for c in ("name", "mime", "origin")):
            raise Unfit("that is no file")
        self.bytes_of(body)
        _stamp(body.get("created"))
        daemon.files.take_in(space_id, key, body)

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        daemon.files.take_out(space_id, key)


class Records(Part):
    """The latest revision of each record. What is of a project's own kinds belongs to its page, which is made
    on each computer."""

    kind = "record"
    keeps = True
    _COLUMNS = ("by", "created", "origin_kind", "origin_ref")

    @classmethod
    def _body(cls, row: sqlite3.Row) -> Body:
        return {"body": json.loads(row["body"]), **_only(row, cls._COLUMNS)}

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for r in daemon.store.query(
            "SELECT r.* FROM records r JOIN (SELECT kind, key, MAX(rev) AS rev FROM records"
            " WHERE space_id = ? AND kind != 'own' GROUP BY kind, key) m"
            " ON r.kind = m.kind AND r.key = m.key AND r.rev = m.rev WHERE r.space_id = ? ORDER BY r.rowid",
            (space_id, space_id),
        ):
            yield f"{r['kind']}:{r['key']}", self._body(r)

    def read(self, daemon: Daemon, space_id: str, key: str) -> Body | None:
        kind, _, name = key.partition(":")
        rows = daemon.store.query(
            "SELECT * FROM records WHERE space_id = ? AND kind = ? AND key = ? ORDER BY rev DESC LIMIT 1",
            (space_id, kind, name),
        )
        return self._body(rows[0]) if rows and kind != "own" else None

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        kind, _, name = key.partition(":")
        came, ref = body.get("origin_kind"), body.get("origin_ref")
        if not name or len(name) > KEY_MAX or not isinstance(body.get("body"), dict):
            raise Unfit("that is no record")
        if (came is not None and came not in typing.get_args(OriginKind)) or not isinstance(ref, str | None):
            raise Unfit("it does not say where it came from")
        daemon.records.take_in(
            space_id,
            cast(RecordKind, kind),
            name,
            body["body"],
            body.get("by"),
            _stamp(body.get("created")),
            (came, ref),
        )

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        kind, _, name = key.partition(":")
        if kind != "own":
            daemon.records.drop(space_id, cast(RecordKind, kind), name, composed=False)

    def words(self, body: Body) -> tuple[str, str]:
        said = [str(v) for v in body.get("body", {}).values() if isinstance(v, str | int | float)]
        return (said[0] if said else ""), "\n".join(said[1:])


class Forgotten(Part):
    """That the person forgot a source, and when: what came from it until then goes on every computer."""

    kind = "forgotten"

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for r in daemon.store.query(
            "SELECT * FROM both_forgotten WHERE space_id = ? ORDER BY at, kind, ref", (space_id,)
        ):
            yield f"{r['kind']}:{r['ref']}", {"at": r["at"]}

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        kind, _, ref = key.partition(":")
        if kind not in typing.get_args(OriginKind):
            raise Unfit("that is no source")
        until = _stamp(body.get("at"))
        daemon.records.forget_source(space_id, {"kind": cast(OriginKind, kind), "ref": ref}, until=until)


class Memories(Part):
    kind = "memory"
    keeps = True

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        yield from daemon.memory.bodies(space_id)

    def read(self, daemon: Daemon, space_id: str, key: str) -> Body | None:
        return next((body for _, body in daemon.memory.bodies(space_id, key)), None)

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        daemon.memory.take_in(space_id, key, body)

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        daemon.memory.take_out(space_id, key)

    def let_go(self, daemon: Daemon, space_id: str, keys: Iterable[str]) -> Iterator[str]:
        return iter(daemon.memory.swept(keys))

    def words(self, body: Body) -> tuple[str, str]:
        return line(str(body.get("text", "")))[:80], str(body.get("text", ""))


class Turns(Part):
    """The conversation. A turn never changes but for what is taken out of it, which each computer does for
    itself when a memory goes there."""

    kind = "turn"
    once = True
    _COLUMNS = (
        "role",
        "text",
        "created",
        "cost_usd",
        "duration_ms",
        "stopped",
        "picked",
        "app",
        "answers",
        "untold",
    )
    _TEXTS = ("stopped", "app", "answers")
    _NUMBERS = ("cost_usd", "duration_ms", "picked", "untold")

    @classmethod
    def _body(cls, row: sqlite3.Row) -> Body:
        out = _only(row, cls._COLUMNS)
        if row["parts"] is not None:
            out["parts"] = cls._unsigned(json.loads(row["parts"]))
        return out

    @staticmethod
    def _unsigned(parts: Any) -> list[Any]:
        if not isinstance(parts, list) or not all(isinstance(p, dict) for p in parts):
            raise Unfit("what was said does not read")
        return [p for p in parts if p.get("kind") != "card"]

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for r in daemon.store.query(
            "SELECT t.* FROM turns t WHERE t.space_id = ? AND t.id NOT IN"
            " (SELECT key FROM both_items WHERE space_id = ? AND kind = 'turn') ORDER BY t.rowid",
            (space_id, space_id),
        ):
            yield r["id"], self._body(r)

    def read(self, daemon: Daemon, space_id: str, key: str) -> Body | None:
        rows = daemon.store.query("SELECT * FROM turns WHERE space_id = ? AND id = ?", (space_id, key))
        return self._body(rows[0]) if rows else None

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        if not _TURN.match(key) or body.get("role") not in typing.get_args(Role):
            raise Unfit("that is no turn")
        if not isinstance(body.get("text"), str) or not all(
            isinstance(body.get(f), str | None) for f in self._TEXTS
        ):
            raise Unfit("what was said does not read")
        if not all(isinstance(body.get(f), int | float | None) for f in self._NUMBERS):
            raise Unfit("what was said does not read")
        _stamp(body.get("created"))
        parts = body.get("parts")
        values = {c: body.get(c) for c in self._COLUMNS}
        values["parts"] = json.dumps(self._unsigned(parts), ensure_ascii=False) if parts is not None else None
        daemon.conversation.take_in(space_id, key, values)


PARTS: tuple[Part, ...] = (Files(), Records(), Forgotten(), Memories(), Turns())
