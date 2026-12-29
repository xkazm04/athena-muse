"""The one list to check (ADR 0189): the look that is running, the list it left, and what the person does with
it. One list is kept, in one row; a new look over the same folder keeps what they had decided."""

from __future__ import annotations

import hashlib
import json
import logging
import threading
import time
import typing
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from athena.clock import now_iso
from athena.codes import Said, said
from athena.contracts import MANY_NAMES_MAX, NAME_MAX, Many, ManyGroup, ManyLeftKind
from athena.errors import ApiError
from athena.many import look
from athena.openwork import facts

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

GROUPS: tuple[ManyGroup, ...] = typing.get_args(ManyGroup)
KINDS: tuple[ManyLeftKind, ...] = typing.get_args(ManyLeftKind)
#: Left out, and not to be taken in from the list: a link leads elsewhere, and a secret's folder stays shut.
SHUT = ("elsewhere", "private")
#: Nothing came for so long: the window says that she is still looking.
SLOW_S = 6.0
#: How long the first answer waits to hear whether the folder can be looked over at all.
FIRST_S = 2.0

Row = dict[str, Any]


def _refuse(code: str) -> ApiError:
    return ApiError("bad_request", said(f"many.{code}"))


def id_of(folder: str) -> str:
    return "m" + hashlib.sha256(folder.encode()).hexdigest()[:12]


def where(raw: Any, hers: Path | None) -> Path:
    """The folder the projects lie in, resolved; refused when it is none, holds the whole computer, is her
    own, or is one project by itself."""
    text = raw.strip().strip('"').strip() if isinstance(raw, str) else ""
    if not text or len(text) > 1000 or "\x00" in text or not Path(text).is_absolute():
        raise _refuse("path")
    try:
        root = Path(text).resolve(strict=True)
    except OSError:
        raise _refuse("missing") from None
    if not root.is_dir():
        raise _refuse("missing")
    if Path.home().resolve().is_relative_to(root):
        raise _refuse("wide")
    if hers is not None and root.is_relative_to(hers):
        raise _refuse("data")
    if (root / ".git").exists() and not any((e / ".git").exists() for e in _folders(root)):
        raise _refuse("one")
    return root


def _folders(root: Path) -> list[Path]:
    try:
        return [p for p in root.iterdir() if p.is_dir()][: look.FOLDERS_MAX]
    except OSError:
        return []


class _Running:
    """A look that is going on."""

    def __init__(self, folder: str) -> None:
        self.folder = folder
        self.stop = threading.Event()
        self.told = threading.Event()  # it began, or it was refused
        self.seen = self.of = 0
        self.heard = time.monotonic()
        self.problem: Said | None = None

    def tell(self, seen: int, of: int) -> None:
        self.seen, self.of, self.heard = seen, of, time.monotonic()


class Checklist:
    def __init__(self, daemon: Daemon) -> None:
        self._daemon = daemon
        self._lock = threading.RLock()
        self._now: _Running | None = None

    # --- the look -------------------------------------------------------------------------------------------

    def look(self, path: Any) -> Many:
        """Begins to look over a folder. What stands in its way is refused when it is known at once, and said
        on the list when a slow folder tells it later."""
        with self._lock:
            if self._now is not None and self._now.problem is None:
                raise ApiError("bad_request", said("many.busy"), 409)
            run = self._now = _Running(path.strip().strip('"') if isinstance(path, str) else "")
        threading.Thread(target=self._run, args=(run, path), name="athena-many", daemon=True).start()
        run.told.wait(FIRST_S)
        with self._lock:
            if run.problem is not None:
                self._now = None
                raise ApiError("bad_request", run.problem)
            return self.view()

    def _run(self, run: _Running, path: Any) -> None:
        data = self._daemon.data_dir
        hers = data.resolve() if data is not None else None
        problem: Said | None = None
        try:
            root = where(path, hers)
            run.told.set()
            found = look.over(root, run.tell, run.stop, hers=hers)
            with self._lock:
                if self._now is run:
                    self._keep(_carried(self._kept(), _body(run.folder, root, found)))
        except look.TooSlow:
            problem = None if run.stop.is_set() else said("many.slow")
        except ApiError as e:
            problem = Said(e.reason, e.code) if e.code is not None else said("many.broke")
        except Exception as e:  # the daemon may be closing, or a rule of ours broke: the window says so
            log.warning("a look over the projects broke: %s", type(e).__name__)
            problem = said("many.broke")
        finally:
            with self._lock:
                run.problem = problem
                if self._now is run and problem is None:
                    self._now = None
            run.told.set()

    def stop(self) -> Many:
        """Ends the look with what is there. A folder that does not even say what is in it is let go of."""
        with self._lock:
            run = self._now
            if run is not None:
                run.stop.set()
                if not run.of:
                    self._now = None
        return self.view()

    # --- the list ------------------------------------------------------------------------------------------

    def _kept(self) -> Row | None:
        rows = self._daemon.store.query("SELECT body FROM many WHERE id = 1")
        return json.loads(rows[0]["body"]) if rows else None

    def _keep(self, body: Row) -> None:
        self._daemon.store.run(
            "INSERT INTO many(id, body, updated) VALUES (1, ?, ?)"
            " ON CONFLICT(id) DO UPDATE SET body = excluded.body, updated = excluded.updated",
            (json.dumps(body, ensure_ascii=False), now_iso()),
        )

    def forget(self) -> Many:
        with self._lock:
            if self._now is not None:
                self._now.stop.set()
                self._now = None
            self._daemon.store.run("DELETE FROM many", ())
            return self.view()

    def view(self) -> Many:
        with self._lock:
            run, body = self._now, self._kept()
            out: dict[str, Any] = {"state": "none" if body is None else "ready", "projects": [], "left": []}
            if body is not None:
                out |= {"folder": body["folder"], "at": body["at"], "files": body["files"]}
                taken = self._taken(Path(body["root"]))
                out["projects"] = sorted(
                    (_shown(r, taken) for r in body["rows"]),
                    key=lambda r: (r["last"], r["folder"]),
                    reverse=True,
                )
                out["left"] = _left(body)
            if run is not None:
                out["folder"] = run.folder
                if run.problem is not None:
                    out |= {"state": "problem", "reason": run.problem.text, "reason_code": run.problem.code}
                else:
                    out |= {"state": "looking", "seen": run.seen, "of": run.of}
                    if time.monotonic() - run.heard > SLOW_S:
                        out["slow"] = True
            return cast("Many", out)

    def _taken(self, root: Path) -> dict[str, str]:
        """The folders that are projects of hers already, by their name inside `root`."""
        out = {}
        for r in self._daemon.store.query("SELECT space_id, folder FROM open_projects WHERE folder != ''"):
            at = Path(r["folder"])
            if at.is_relative_to(root):
                out[at.relative_to(root).as_posix()] = str(r["space_id"])
        return out

    # --- what the person does ------------------------------------------------------------------------------

    def change(self, asked: Row) -> Many:
        with self._lock:
            body = self._kept()
            if body is None:
                raise ApiError("bad_request", said("many.gone"), 409)
            act = asked.get("act")
            if act == "take":
                _take(body, asked.get("folder"))
            else:
                ids = asked.get("ids")
                by_id = {id_of(r["folder"]): r for r in body["rows"]}
                if not isinstance(ids, list) or not ids or any(i not in by_id for i in ids):
                    raise ApiError("bad_request", said("many.gone"), 409)
                _done(body, act, [by_id[i] for i in dict.fromkeys(ids)], asked)
            self._keep(body)
            return self.view()


def _done(body: Row, act: Any, rows: list[Row], asked: Row) -> None:
    if act == "group" and asked.get("group") in GROUPS:
        for row in rows:
            row |= {"group": asked["group"], "by": "you", "ticked": asked["group"] == "going"}
            row.pop("sign", None)
    elif act == "tick" and isinstance(asked.get("ticked"), bool):
        for row in rows:
            row |= {"ticked": asked["ticked"], "marked": True}
    elif act == "name":
        name = facts.cut(asked["name"], NAME_MAX) if isinstance(asked.get("name"), str) else ""
        if not name:
            raise _refuse("name")
        rows[0] |= {"name": name, "named": True}
    elif act == "out":
        for row in rows:
            body["rows"].remove(row)
            body["left"].setdefault("you", []).append(
                {"folder": row["folder"], "name": row["name"], "row": row}
            )
    elif act == "join" and len(rows) > 1:
        head, *others = rows
        head.setdefault("was", {k: head[k] for k in ("group", "by", "sign", "ticked") if k in head})
        if head["by"] != "you":  # the one where something happened last says how it goes
            lively = max(rows, key=lambda r: _total(r)["last"])
            head |= {"group": lively["group"], "by": lively["by"]}
            head.pop("sign", None)
            if "sign" in lively:
                head["sign"] = lively["sign"]
        head["ticked"] = any(r["ticked"] for r in rows)
        for other in others:
            body["rows"].remove(other)
            head["parts"].append(
                {"folder": other["folder"], "name": other["name"], "why": "you", "row": other}
            )
    elif act == "split":
        for row in rows:
            apart = [p for p in row["parts"] if p["why"] in ("half", "you")]
            row["parts"] = [p for p in row["parts"] if p not in apart]
            if "alone" in row and not row.get("named"):
                row["name"] = row["alone"]
            row.pop("alone", None)
            if (was := row.pop("was", None)) is not None and row["by"] != "you":
                row.pop("sign", None)
                row |= was
            body["rows"] += [p["row"] for p in apart]
    else:
        raise ApiError("bad_request", "send an act of ManyChange with what it needs")


def _take(body: Row, folder: Any) -> None:
    """Puts a folder that was left out into the list, ticked: the person asked for it."""
    for kind, entries in body["left"].items():
        entry = next((e for e in entries if e["folder"] == folder), None)
        if entry is None:
            continue
        if kind in SHUT:
            raise _refuse("never")
        row = entry.get("row") or _part_of(body, folder)
        if row is None:
            root = Path(body["root"])
            at = (root / entry["folder"]).resolve()
            if not at.is_relative_to(root) or not at.is_dir():
                raise _refuse("missing")
            row = look.describe(at, entry["folder"], time.time(), asked=True)["row"]
        entries.remove(entry)
        body["rows"].append(row | {"ticked": True, "marked": True})
        return
    raise ApiError("bad_request", said("many.gone"), 409)


def _part_of(body: Row, folder: str) -> Row | None:
    """The row of a copy, taken from the project it stands with."""
    for row in body["rows"]:
        for part in row["parts"]:
            if part["folder"] == folder and part["why"] in ("copy", "working"):
                row["parts"].remove(part)
                return cast("Row", part["row"])
    return None


def _body(named: str, root: Path, found: look.Found) -> Row:
    return {
        "folder": named,
        "root": str(root),
        "at": now_iso(),
        "files": found.files,
        "rows": found.rows,
        "left": found.left,
    }


def _carried(old: Row | None, new: Row) -> Row:
    """The new list with what the person had decided on the last one of the same folder."""
    if old is None or old["root"] != new["root"]:
        return new
    was = {r["folder"]: r for r in old["rows"]}
    away = {e["folder"] for e in old["left"].get("you", [])}
    for row in list(new["rows"]):
        before = was.get(row["folder"], {})
        if before.get("named"):
            row |= {"name": before["name"], "named": True}
        if before.get("by") == "you":
            row |= {"group": before["group"], "by": "you", "ticked": before["ticked"]}
            row.pop("sign", None)
        if before.get("marked"):
            row |= {"ticked": before["ticked"], "marked": True}
        if row["folder"] in away:
            new["rows"].remove(row)
            new["left"].setdefault("you", []).append(
                {"folder": row["folder"], "name": row["name"], "row": row}
            )
    return new


# --- as the window reads it ------------------------------------------------------------------------------


def _total(row: Row) -> Row:
    """What is true of a project with all its parts; a copy counts for nothing."""
    rows = [row, *(_total(p["row"]) for p in row["parts"] if p["why"] in ("half", "you"))]
    return {
        "last": max(r["last"] for r in rows),
        "unsaved": sum(r["unsaved"] for r in rows),
        "listed": sum(r["listed"] for r in rows),
    }


def _shown(row: Row, taken: dict[str, str]) -> Row:
    keys = ("name", "folder", "line", "made_of", "newest", "group", "by", "sign", "ticked", "unread")
    out = {"id": id_of(row["folder"]), **{k: row[k] for k in keys if k in row}, **_total(row)}
    out["parts"] = [{k: p[k] for k in ("folder", "name", "why")} for p in row["parts"]]
    if row["folder"] in taken:
        out["space_id"] = taken[row["folder"]]
    return out


def _left(body: Row) -> list[Row]:
    out = []
    for kind in KINDS:
        if names := body["left"].get(kind):
            told = [{"folder": e["folder"], "name": e["name"]} for e in names[:MANY_NAMES_MAX]]
            out.append({"kind": kind, "n": len(names), "names": told})
    return out
