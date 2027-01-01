"""The page a project added from a folder has, as data: one HTML document, what it reads, and every version of
it (ADR 0240). It lies in Athena's own store, never in the project's folder, and ends with the project.

The newest row is what stands. Taking an earlier one back adds a row that names it (`same_as`), and 0 there
says that the page was taken off, so what was done is one line of events and nothing is lost by going back."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from sqlite3 import Row
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.codes import said
from athena.contracts import FRONT_BYTES_MAX, FrontFirst, FrontVersion
from athena.errors import ApiError
from athena.frontpage import declared
from athena.frontpage.declared import Wanted
from athena.openwork import store as roadmaps

if TYPE_CHECKING:
    from athena.app import Daemon

#: So many different pages of one project are kept; putting one more lets the oldest go.
KEPT_MAX = 20
#: Each script of a page is named in the headers it is sent with.
SCRIPTS_MAX = 40
_MARKUP = re.compile(r"<(?:!doctype|html|head|body|main|div|section|script|style|svg|h1|p)\b", re.IGNORECASE)


@dataclass(frozen=True)
class Page:
    """A version as it is shown: the number it stands under and the page itself."""

    n: int
    by: str
    made: str
    back_to: int | None
    html: str
    wanted: list[Wanted]

    def wire(self) -> FrontVersion:
        out: FrontVersion = {"n": self.n, "by": self.by, "made": self.made}
        if self.back_to is not None:
            out["back_to"] = self.back_to
        return out


def _rows(daemon: Daemon, space_id: str) -> list[Row]:
    """Every row, the newest first, without the pages themselves."""
    return daemon.store.query(
        "SELECT n, by, made, same_as FROM front_pages WHERE space_id = ? ORDER BY n DESC", (space_id,)
    )


def _told(row: Row) -> FrontVersion:
    out: FrontVersion = {"n": int(row["n"]), "by": row["by"], "made": row["made"]}
    if row["same_as"]:
        out["back_to"] = int(row["same_as"])
    return out


def _root(row: Row) -> int:
    """The number a page was put under first; 0 for a row that took it off."""
    return int(row["n"] if row["same_as"] is None else row["same_as"])


def page(daemon: Daemon, space_id: str, n: int) -> Page | None:
    """The version that stands under `n`; None for one that is not there or took the page off."""
    rows = daemon.store.query(
        "SELECT a.n, a.by, a.made, a.same_as, b.html, b.files FROM front_pages a JOIN front_pages b"
        " ON b.space_id = a.space_id AND b.n = COALESCE(a.same_as, a.n) WHERE a.space_id = ? AND a.n = ?",
        (space_id, n),
    )
    if not rows:
        return None
    r = rows[0]
    return Page(
        int(r["n"]), r["by"], r["made"], r["same_as"], r["html"], declared.read(json.loads(r["files"]))
    )


def standing(daemon: Daemon, space_id: str) -> Page | None:
    """The page the project has now."""
    rows = _rows(daemon, space_id)
    return page(daemon, space_id, int(rows[0]["n"])) if rows else None


def every(daemon: Daemon, space_id: str) -> list[FrontVersion]:
    """The different pages kept, the newest first."""
    return [_told(r) for r in _rows(daemon, space_id) if r["same_as"] is None]


def around(daemon: Daemon, space_id: str) -> tuple[FrontVersion | None, FrontVersion | None]:
    """The page "Take the one before" brings, and the one that was taken off last when none stands."""
    rows = _rows(daemon, space_id)
    if not rows:
        return None, None
    roots = {int(r["n"]): _told(r) for r in rows if r["same_as"] is None}
    now = _root(rows[0])
    if now == 0:
        last = next((_root(r) for r in rows if _root(r)), None)
        return None, roots.get(last) if last is not None else None
    return next((roots[n] for n in sorted(roots, reverse=True) if n < now), None), None


def first(daemon: Daemon, space_id: str) -> FrontFirst:
    rows = daemon.store.query("SELECT first FROM front_first WHERE space_id = ?", (space_id,))
    return cast("FrontFirst", rows[0]["first"]) if rows else "page"


def opens_first(daemon: Daemon, space_id: str, what: FrontFirst) -> None:
    """The person's choice which of the two this project opens on."""
    daemon.store.run(
        "INSERT INTO front_first(space_id, first) VALUES (?,?)"
        " ON CONFLICT(space_id) DO UPDATE SET first = excluded.first",
        (space_id, what),
    )


# --- putting one -------------------------------------------------------------------------------------------


def admit(daemon: Daemon, space_id: str) -> None:
    """Whether this project may have another page than it has: it is there, open, and stands on a folder."""
    daemon.spaces.get(space_id)  # unknown_ref for one that is not there
    daemon.spaces.ensure_open(space_id, "its page stays as it is")
    if roadmaps.folder_of(daemon, space_id) is None:
        raise ApiError("bad_request", said("front.no_folder"))


def _checked(html: Any) -> str:
    if not isinstance(html, str) or not html.strip():
        raise ApiError("bad_request", said("front.page.empty"))
    try:
        size = len(html.encode())
    except UnicodeEncodeError:
        raise ApiError("bad_request", said("front.page.markup")) from None
    if size > FRONT_BYTES_MAX:
        raise ApiError("bad_request", said("front.page.large", n=FRONT_BYTES_MAX // 1000))
    if _MARKUP.search(html) is None:
        raise ApiError("bad_request", said("front.page.markup"))
    if html.casefold().count("<script") > SCRIPTS_MAX:
        raise ApiError("bad_request", said("front.page.scripts", n=SCRIPTS_MAX))
    return html.replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")


def put(daemon: Daemon, space_id: str, html: Any, files: Any, *, by: str) -> tuple[FrontVersion, bool]:
    """Puts a page in the place of the one that stands; answers it, and whether it is another one than before.
    `by`: who it is from, as the person reads it. Whoever makes a page brings it in through here."""
    admit(daemon, space_id)
    code, wanted = _checked(html), json.dumps(declared.wire(declared.read(files)), ensure_ascii=False)
    with daemon.store.tx() as db:
        now = standing(daemon, space_id)
        if now is not None and (now.html, now.wanted) == (code, declared.read(json.loads(wanted))):
            return now.wire(), False
        n = _next(daemon, space_id)
        db.execute(
            "INSERT INTO front_pages(space_id, n, by, made, same_as, html, files) VALUES (?,?,?,?,NULL,?,?)",
            (space_id, n, by, clock.now_iso(), code, wanted),
        )
        _let_go(daemon, space_id)
        made = _told(_rows(daemon, space_id)[0])
    announce(daemon, space_id)
    return made, True


def _next(daemon: Daemon, space_id: str) -> int:
    rows = daemon.store.query(
        "SELECT COALESCE(MAX(n), 0) + 1 FROM front_pages WHERE space_id = ?", (space_id,)
    )
    return int(rows[0][0])


def _let_go(daemon: Daemon, space_id: str) -> None:
    """Keeps the newest `KEPT_MAX` pages, and no row that names one that is gone."""
    roots = [v["n"] for v in every(daemon, space_id)]
    if len(roots) > KEPT_MAX:
        last = roots[KEPT_MAX - 1]
        daemon.store.run(
            "DELETE FROM front_pages WHERE space_id = ?"
            " AND ((same_as IS NULL AND n < ?) OR same_as BETWEEN 1 AND ?)",
            (space_id, last, last - 1),
        )


def back(daemon: Daemon, space_id: str, n: int | None) -> FrontVersion | None:
    """Has an earlier page stand again: `n` by its number, 0 for none at all, None for the one before. Answers
    what stands then."""
    admit(daemon, space_id)
    with daemon.store.tx() as db:
        rows = _rows(daemon, space_id)
        if not rows:
            raise ApiError("bad_request", said("front.none"))
        before, _ = around(daemon, space_id)
        if n is None:
            if before is None:
                raise ApiError("bad_request", said("front.no_before"))
            n = before["n"]
        elif n != 0:
            there = next((r for r in rows if int(r["n"]) == n and _root(r)), None)
            if there is None:
                raise ApiError("unknown_ref", said("front.gone"))
            n = _root(there)
        if n != _root(rows[0]):
            named = next((v["by"] for v in every(daemon, space_id) if v["n"] == n), "")
            db.execute(
                "INSERT INTO front_pages(space_id, n, by, made, same_as, html, files)"
                " VALUES (?,?,?,?,?,'','')",
                (space_id, _next(daemon, space_id), named, clock.now_iso(), n),
            )
        now = standing(daemon, space_id)
    announce(daemon, space_id)
    return now.wire() if now is not None else None


def announce(daemon: Daemon, space_id: str) -> None:
    """The windows read the project again, its page with it."""
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
