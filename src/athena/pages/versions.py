"""Every page she wrote for a project, kept with all that goes with it: its code, what it promises, its
drawings, the sheet it wears and her words on it. And the list of what was done to the page and
its records."""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from hashlib import sha256
from sqlite3 import Row
from typing import TYPE_CHECKING, Any, Never, cast

from athena import clock
from athena.contracts import (
    PAGE_BYTES_MAX,
    PageBy,
    PageChange,
    PageFinding,
    PageLine,
    PagePromise,
    PageTheme,
    PageVersion,
    PageView,
)
from athena.errors import ApiError
from athena.own import kinds, past

if TYPE_CHECKING:
    from athena.app import Daemon

#: How many lines of what was done one answer holds, the newest first.
CHANGES_SHOWN = 50


def _json(x: Any) -> str:
    return json.dumps(x, ensure_ascii=False)


def version(daemon: Daemon, space_id: str, n: int) -> PageVersion:
    return _version(_row(daemon, space_id, n))


def _row(daemon: Daemon, space_id: str, n: int) -> Row:
    rows = daemon.store.query("SELECT * FROM pages WHERE space_id = ? AND n = ?", (space_id, n))
    if not rows:
        raise ApiError("unknown_ref", "there is no such page")
    return rows[0]


def _version(r: Row) -> PageVersion:
    out: PageVersion = {
        "n": int(r["n"]),
        "kind": r["kind"] or "picture",
        "day": r["day"],
        "by": r["by"],
        "asked": r["asked"],
        "code": r["code"],
        "bytes": len(r["html"].encode()),
        "promise": json.loads(r["promise"]),
        "found": json.loads(r["found"]),
        "read": json.loads(r["read"]),
        "used": bool(r["used"]),
    }
    if r["look"]:
        out["look"] = r["look"]
    if theme := json.loads(r["theme"] or "{}"):
        out["theme"] = theme
    if json.loads(r["drawings"] or "{}"):
        out["drawn"] = True
    return out


def add(
    daemon: Daemon,
    space_id: str,
    html: str,
    promise: PagePromise,
    *,
    by: PageBy,
    asked: str,
    look: str | None = None,
    theme: PageTheme | Mapping[str, Never] | None = None,
    drawings: Mapping[str, str] | None = None,
    lines: Sequence[PageLine] | None = None,
) -> PageVersion:
    """Keeps a page as the next version, not in use yet; `asked`: the words it was written for, "" for the
    first. The sheet (`looks/<look>`), the project's own look (`{}`: none, it wears
    the window's), the drawings and her words are those of the page in use, or of the one
    before it, unless others are given: a page written anew keeps its scene."""
    if len(html.encode()) > PAGE_BYTES_MAX:
        raise ApiError("bad_request", "this page is too large")
    with daemon.store.tx() as db:
        rows = daemon.store.query(
            "SELECT * FROM pages WHERE space_id = ? AND dropped IS NULL ORDER BY used DESC, n DESC LIMIT 1",
            (space_id,),
        )
        before = rows[0] if rows else None

        def stays(new: Any, name: str) -> Any:
            return (before[name] if before else None) if new is None else _json(new)

        kept_look = (before["look"] if before else None) if look is None else look
        n = _next(daemon, space_id)
        db.execute(
            "INSERT INTO pages(space_id, n, day, by, asked, code, html, promise, found, read, used, kind,"
            " look, theme, drawings, lines, made) VALUES (?,?,?,?,?,?,?,?,'[]','[]',0,'picture',?,?,?,?,?)",
            (
                *(space_id, n, past.day_of(clock.now_iso()), by, asked),
                *(sha256(html.encode()).hexdigest(), html, _json(promise)),
                *(kept_look, stays(theme, "theme")),
                *(stays(dict(drawings) if drawings is not None else None, "drawings"), stays(lines, "lines")),
                clock.now_iso(),
            ),
        )
        return _version(_row(daemon, space_id, n))


def _next(daemon: Daemon, space_id: str) -> int:
    rows = daemon.store.query("SELECT COALESCE(MAX(n), 0) + 1 FROM pages WHERE space_id = ?", (space_id,))
    return int(rows[0][0])


def every(daemon: Daemon, space_id: str) -> list[PageVersion]:
    """All versions, the newest first, without the tries that were thrown away."""
    rows = daemon.store.query(
        "SELECT * FROM pages WHERE space_id = ? AND dropped IS NULL ORDER BY n DESC", (space_id,)
    )
    return [_version(r) for r in rows]


def used(daemon: Daemon, space_id: str) -> PageVersion | None:
    """The version that is shown; None while she has written none that is."""
    return next((v for v in every(daemon, space_id) if v["used"]), None)


def began(daemon: Daemon, space_id: str) -> str | None:
    """Day and hour of the project's first page."""
    rows = daemon.store.query("SELECT made FROM pages WHERE space_id = ? ORDER BY n LIMIT 1", (space_id,))
    return rows[0]["made"] if rows else None


def html(daemon: Daemon, space_id: str, n: int) -> str:
    """The code of version `n`, as she wrote it."""
    return str(_row(daemon, space_id, n)["html"])


def drawings(daemon: Daemon, space_id: str, n: int) -> dict[str, str]:
    """The drawings that go with version `n`: name -> `(p) => {...}`. Every version keeps those of the one
    before it; they change only when the person asks."""
    return cast(dict[str, str], json.loads(_row(daemon, space_id, n)["drawings"] or "{}"))


def dress(daemon: Daemon, space_id: str, n: int, theme: PageTheme) -> None:
    """The look that was chosen after the page was written: only where it has none yet."""
    daemon.store.run(
        "UPDATE pages SET theme = ? WHERE space_id = ? AND n = ? AND theme IS NULL",
        (_json(theme), space_id, n),
    )


def draw(daemon: Daemon, space_id: str, n: int, new: Mapping[str, str]) -> None:
    """Drawings that were done after the page: only where it has none yet."""
    daemon.store.run(
        "UPDATE pages SET drawings = ? WHERE space_id = ? AND n = ? AND COALESCE(drawings, '{}') = '{}'",
        (_json(dict(new)), space_id, n),
    )


def drop(daemon: Daemon, space_id: str, n: int) -> None:
    """Throws a try away that nobody was shown: no list has it, and its number is not given again."""
    daemon.store.run("UPDATE pages SET dropped = 1 WHERE space_id = ? AND n = ? AND used = 0", (space_id, n))


def lines(daemon: Daemon, space_id: str, n: int) -> list[PageLine]:
    """Her words on version `n`, each with what it rests on and what that was when it was written."""
    return cast(list[PageLine], json.loads(_row(daemon, space_id, n)["lines"] or "[]"))


def put_lines(daemon: Daemon, space_id: str, n: int, new: Sequence[PageLine]) -> None:
    """Her words written anew; the page's code is not touched."""
    _row(daemon, space_id, n)
    daemon.store.run("UPDATE pages SET lines = ? WHERE space_id = ? AND n = ?", (_json(new), space_id, n))


def found(daemon: Daemon, space_id: str, n: int, new: Sequence[PageFinding]) -> None:
    """What the checks found on version `n`."""
    daemon.store.run("UPDATE pages SET found = ? WHERE space_id = ? AND n = ?", (_json(new), space_id, n))


def use(daemon: Daemon, space_id: str, n: int) -> PageView:
    """Shows version `n`; an older one comes back as the next number, with its own drawings and words, and no
    record changes. It is a line of what was done, but for the first page: there is nothing before it."""
    from athena.pages import store

    with daemon.store.tx():
        was, one = used(daemon, space_id), _version(_row(daemon, space_id, n))
        if was is None or was["n"] != n:
            if was is not None:
                back = n < was["n"]
                line = store.open_change(
                    daemon, space_id, by="back" if back else one["by"], words=one["asked"]
                )
                daemon.store.run(
                    "UPDATE page_changes SET page_before = ? WHERE space_id = ? AND n = ?",
                    (was["n"], space_id, line),
                )
            shown(daemon, space_id, n)
    view = store.view(daemon, space_id)
    if was is None or was["n"] != n:
        now = view["version"]["n"]
        daemon.events.publish(
            {"type": "page_changed", "space_id": space_id, "page_state": view["state"], "page_n": now}
        )
    return view


def shown(daemon: Daemon, space_id: str, n: int) -> None:
    """Puts version `n` in use; one that is behind the page in use comes back as the next number."""
    with daemon.store.tx() as db:
        now = used(daemon, space_id)
        if now is not None and n < now["n"]:
            new = _next(daemon, space_id)
            db.execute(
                "INSERT INTO pages(space_id, n, day, by, asked, code, html, promise, found, read, used, kind,"
                " look, theme, drawings, lines, made) SELECT space_id, ?, ?, 'back', asked, code, html,"
                " promise, found, read, 0, kind, look, theme, drawings, lines, ? FROM pages"
                " WHERE space_id = ? AND n = ?",
                (new, past.day_of(clock.now_iso()), clock.now_iso(), space_id, n),
            )
            n = new
        db.execute("UPDATE pages SET used = (n = ?) WHERE space_id = ?", (n, space_id))


def touched(daemon: Daemon, space_id: str) -> dict[int, list[str]]:
    """The records each line of what was done wrote, "kind:key", as they are called now."""
    names, out = past.Names(kinds.of(daemon, space_id)), dict[int, dict[str, None]]()
    for r in daemon.records.own_rows(space_id):
        ref = names.ref(r["key"])
        if ref is not None and int(r["change"] or 0) > 0:
            out.setdefault(int(r["change"]), {})[f"{ref[0]}:{ref[1]}"] = None
    return {n: list(refs) for n, refs in out.items()}


def changes(daemon: Daemon, space_id: str, *, record: str | None = None) -> list[PageChange]:
    """What was done, the newest first, at most `CHANGES_SHOWN`; `record`: only what touched that
    "kind:key"."""
    wrote = touched(daemon, space_id)
    out: list[PageChange] = []
    for r in daemon.store.query("SELECT * FROM page_changes WHERE space_id = ? ORDER BY n DESC", (space_id,)):
        refs = wrote.get(int(r["n"]), [])
        if record is not None and record not in refs:
            continue
        one: PageChange = {
            "n": int(r["n"]),
            "day": r["day"],
            "by": r["by"],
            "words": r["words"],
            "touched": refs,
        }
        if r["of"]:
            one["of"] = json.loads(r["of"])
        if r["undone"]:
            one["undone"] = True
        out.append(one)
        if len(out) == CHANGES_SHOWN:
            break
    return out
