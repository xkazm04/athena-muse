"""A project's files (ADR 0013): what her browser downloaded, kept by content under the data folder.

A file lives at `<data>/spaces/<space_id>/files/<sha256>` and is named to the model only by its id
(`fil_...`), never by a path. One row per (space, sha256): the same bytes downloaded twice are one
file. Erasing a project removes its rows and its folder. Phase 1's records adopt this table as the
`file` kind.
"""

from __future__ import annotations

import hashlib
import json
import logging
import mimetypes
import shutil
import unicodedata
from collections.abc import Callable
from pathlib import Path
from typing import Any

from athena.clock import mint, now_iso
from athena.codes import english
from athena.contracts import FileItem
from athena.errors import ApiError
from athena.store import Store

NAME_MAX = 120
#: Media types a platform's table may not know (Windows' has no .webp), read before it.
KNOWN_MIME = {".webp": "image/webp", ".avif": "image/avif"}

#: A file's row, and the card that asks about its pictures while it still waits.
_ROWS = (
    "SELECT files.*, (SELECT id FROM cards WHERE cards.id = files.ask AND cards.state = 'waiting') AS asking "
    "FROM files "
)

log = logging.getLogger(__name__)


def space_dir(data_dir: Path | None, space_id: str) -> Path | None:
    if data_dir is None or not space_id:
        return None
    return data_dir / "spaces" / space_id / "files"


def _item(r: object) -> FileItem:
    row = dict(r)  # type: ignore[call-overload]
    item: FileItem = {
        "id": row["id"],
        "space_id": row["space_id"],
        "name": row["name"],
        "mime": row["mime"],
        "size": row["size"],
        "sha256": row["sha256"],
        "origin": row["origin"],
        "created": row["created"],
    }
    if row["reading"]:
        item["reading"] = row["reading"]
    if row["unread"]:
        item["unread_code"] = json.loads(row["unread"])
        item["unread"] = " ".join(english(p) for p in item["unread_code"])
    if row["asking"]:
        item["ask"] = row["asking"]
    if row["days"]:
        item["days"] = json.loads(row["days"])
    return item


def hash_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def _clean_name(name: str) -> str:
    # a mark that sits on a letter (the shadda of Arabic, a caron as a Mac writes it) belongs to the name
    whole = unicodedata.normalize("NFC", name)
    ok = (c if c.isalnum() or c in ".-_ ()" or unicodedata.category(c) == "Mn" else "_" for c in whole)
    kept = "".join(ok).strip()
    return kept[:NAME_MAX] or "file"


class Files:
    def __init__(self, store: Store, data_dir: Path | None) -> None:
        self._store = store
        self.data_dir = data_dir
        #: Called with each file kept anew (not the same bytes again), once its row is written. Sending a
        #: shared project's files to the people it is shared with hangs here (athena.people.streams).
        self.on_ingest: Callable[[FileItem], None] | None = None
        #: Called inside the transaction that removed a file's row: (space_id, sha256).
        self.on_removed: Callable[[str, str], None] | None = None

    def incoming(self, space_id: str) -> Path:
        """Where her browser puts a download before it is kept."""
        root = space_dir(self.data_dir, space_id)
        if root is None:
            raise ApiError("bad_request", "files need a project and a data folder")
        path = root / "incoming"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def ingest(self, space_id: str, source: Path, name: str, origin: str) -> FileItem:
        """Hash `source`, move it to its place, and keep one row for it (an existing one when the
        same bytes are already kept). A new row is told to `on_ingest`."""
        if space_dir(self.data_dir, space_id) is None:
            raise ApiError("bad_request", "files need a project and a data folder")
        return self.keep(space_id, source, hash_of(source), name, origin)

    def keep(
        self, space_id: str, source: Path, sha: str, name: str, origin: str, *, shared: bool = False
    ) -> FileItem:
        """Move `source`, whose hash is `sha`, to its place and keep one row for it. `shared`: another
        person sent it (ADR 0066), so it is not told to `on_ingest` and not sent on as this side's own."""
        root = space_dir(self.data_dir, space_id)
        if root is None:
            raise ApiError("bad_request", "files need a project and a data folder")
        size = source.stat().st_size
        target = root / sha
        if source == target:
            pass
        elif target.exists():
            source.unlink(missing_ok=True)
        else:
            root.mkdir(parents=True, exist_ok=True)
            shutil.move(str(source), target)
        found = self._store.query(_ROWS + "WHERE space_id = ? AND sha256 = ?", (space_id, sha))
        if found:
            return _item(found[0])
        clean = _clean_name(name)
        mime = (
            KNOWN_MIME.get(Path(clean).suffix.lower())
            or mimetypes.guess_type(clean)[0]
            or "application/octet-stream"
        )
        file_id = mint("fil_")
        self._store.run(
            "INSERT INTO files(id, space_id, name, mime, size, sha256, origin, created, shared) "
            "VALUES (?,?,?,?,?,?,?,?,?)",
            (file_id, space_id, clean, mime, size, sha, origin, now_iso(), 1 if shared else None),
        )
        item = self.get(space_id, file_id)
        if not shared and self.on_ingest is not None:
            try:
                self.on_ingest(item)
            except Exception:  # sending it on never fails keeping it
                log.exception("files.on_ingest failed for %s", file_id)
        return item

    def take_in(self, space_id: str, file_id: str, body: dict[str, Any]) -> None:
        """A file as another computer of the person has it, under the id it has there (ADR 0206); its bytes
        are here already. The same bytes may be here under another id, which stays: something names it."""
        root = space_dir(self.data_dir, space_id)
        if root is None or not (root / body["sha256"]).is_file():
            raise ApiError("bad_request", "the bytes of that file are not here")
        with self._store.tx() as db:
            had = db.execute("SELECT space_id, sha256 FROM files WHERE id = ?", (file_id,)).fetchone()
            if had is not None and (had["space_id"], had["sha256"]) != (space_id, body["sha256"]):
                raise ApiError("bad_request", "that id names another file here")
            db.execute(
                "INSERT INTO files(id, space_id, name, mime, size, sha256, origin, created)"
                " VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name = excluded.name,"
                " mime = excluded.mime, origin = excluded.origin, created = excluded.created",
                (
                    file_id,
                    space_id,
                    _clean_name(body["name"]),
                    body["mime"],
                    body["size"],
                    body["sha256"],
                    body["origin"],
                    body["created"],
                ),
            )

    def take_out(self, space_id: str, file_id: str) -> None:
        """One name of a file goes, because it went on another computer; with the last one its bytes, and what
        was read of it."""
        root = space_dir(self.data_dir, space_id)
        with self._store.tx() as db:
            row = db.execute(
                "SELECT sha256 FROM files WHERE id = ? AND space_id = ?", (file_id, space_id)
            ).fetchone()
            if row is None:
                return
            db.execute("DELETE FROM files WHERE id = ?", (file_id,))
            other = db.execute(
                "SELECT 1 FROM files WHERE space_id = ? AND sha256 = ?", (space_id, row["sha256"])
            ).fetchone()
        if root is None:
            return
        (root / "read" / f"{file_id}.jsonl").unlink(missing_ok=True)
        if other is None:
            (root / row["sha256"]).unlink(missing_ok=True)

    def get(self, space_id: str, file_id: str) -> FileItem:
        rows = self._store.query(_ROWS + "WHERE id = ? AND space_id = ?", (file_id, space_id))
        if not rows:
            raise ApiError("unknown_ref", "there is no such file in this project")
        return _item(rows[0])

    def unshared(self, space_id: str) -> list[FileItem]:
        """The files a shared project has not considered sending yet, in the order kept (ADR 0070)."""
        rows = self._store.query(_ROWS + "WHERE space_id = ? AND shared IS NULL ORDER BY rowid", (space_id,))
        return [_item(r) for r in rows]

    def considered(self, file_id: str) -> None:
        self._store.run("UPDATE files SET shared = 1 WHERE id = ?", (file_id,))

    def path(self, item: FileItem) -> Path:
        root = space_dir(self.data_dir, item["space_id"])
        if root is None:
            raise ApiError("bad_request", "files need a data folder")
        return root / item["sha256"]

    def list(self, space_id: str) -> list[FileItem]:
        """The newest first. The same bytes are one file, also where two computers of the person each brought
        them in and it has two names (`take_in`)."""
        rows = self._store.query(
            _ROWS + "WHERE space_id = ? AND rowid IN (SELECT MIN(rowid) FROM files WHERE space_id = ?"
            " GROUP BY sha256) ORDER BY rowid DESC",
            (space_id, space_id),
        )
        return [_item(r) for r in rows]

    def remove(self, space_id: str, file_id: str) -> FileItem:
        """Removes a file at the person's word: its row, then its bytes. In a shared project it goes from
        everyone's copy (ADR 0070). A record that names it stays, and names a file that is not there."""
        item = self.get(space_id, file_id)
        bytes_at = self.drop(space_id, item["sha256"], tell=True)
        if bytes_at is not None:
            bytes_at.unlink(missing_ok=True)
        return item

    def drop(self, space_id: str, sha: str, *, tell: bool = False) -> Path | None:
        """One file's row gone, by its bytes, and where those bytes still are, for the caller to delete
        once that is committed; None when there was no such file. `tell`: it was removed here, so
        `on_removed` hears it."""
        with self._store.tx() as db:
            named = db.execute("SELECT id FROM files WHERE space_id = ? AND sha256 = ?", (space_id, sha))
            ids = [r["id"] for r in named.fetchall()]
            gone = db.execute("DELETE FROM files WHERE space_id = ? AND sha256 = ?", (space_id, sha)).rowcount
            if gone and tell and self.on_removed is not None:
                self.on_removed(space_id, sha)
        root = space_dir(self.data_dir, space_id)
        if root is None or not gone:
            return None
        for file_id in ids:  # what was read of it goes with it (ADR 0139)
            (root / "read" / f"{file_id}.jsonl").unlink(missing_ok=True)
        return root / sha
