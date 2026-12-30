"""The Athenas on this computer: `<data>/athenas/<id>/`, one folder each, holding exactly the files of her
package, the films the window made of her, and `kept.json`: how she came, when, and which project she was
made in. That is known here only and never travels.

**One rename.** She is written whole into `aside/new-...` and appears under her id by one rename. When
another version of her is there, that one goes to `aside/was-...` first; ended between the two renames, the
next start finds her missing and puts the old one back. So at every moment there is one whole version of her
or none, and never half of one. One taken away waits in `aside/gone-...` until Athena closes. Whatever is
left in `aside` when Athena starts again is deleted (`sweep`).

**Nothing on the disk is believed.** Her folder goes through the rules a package from outside goes through
(`package.of_files`, the signature included), and has to be the version that was taken (`Kept.digest`). That
is done again whenever one of her files has another size or time, and each file given out is hashed once more
as it goes: one that changed is not given out, and she is `broken` from then on.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import re
import secrets
import stat
import time
from collections.abc import Collection, Mapping
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import NotRequired, TypedDict, cast

from athena.athenas import films, trust
from athena.athenas.manifest import is_id
from athena.athenas.package import LOOK, MANIFEST, Package, of_files
from athena.athenas.refused import Refused
from athena.athenas.strict import json_of, keys_of, text_of
from athena.codes import said
from athena.contracts import ATHENA_NAME_MAX, AthenaCame, AthenaManifest, AthenaTrust
from athena.errors import ApiError
from athena.runs.git import delete_tree

log = logging.getLogger(__name__)

KEPT, ASIDE = "kept.json", "aside"
_KEPT_MAX = 4096
_KEPT_FORMAT = "athena-kept/1"
_CAME: tuple[AthenaCame, ...] = ("made_here", "catalogue", "file")
_ASIDE = re.compile(r"(new|was|gone)-(x-[0-9a-f]{12})-[0-9a-f]{8}")
#: How often a rename is tried while a scanner holds a file just written, in seconds between.
_AGAIN = (0.1, 0.3, 0.6, 1.0)


class Kept(TypedDict):
    """`kept.json`."""

    format: str
    came: AthenaCame
    at: str  # ISO 8601 UTC, when she first came
    digest: str
    name: str  # so that a broken one can still be named
    space_id: NotRequired[str]
    withdrawn: NotRequired[bool]


@dataclass(frozen=True)
class Shelved:
    """One Athena as her folder has her now."""

    id: str
    kept: Kept
    trust: AthenaTrust = "pictures"  # of a broken one the least there is: nothing vouches for her
    manifest: AthenaManifest | None = None  # None while she is broken
    hashes: Mapping[str, str] = field(default_factory=dict)
    bytes: int = 0
    type: str = ""  # of her picture
    broken: str | None = None  # the end of its code


def _plain(path: Path) -> bool:
    """A file of its own: no link and nothing else."""
    try:
        return stat.S_ISREG(path.lstat().st_mode)
    except OSError:
        return False


def _is_link(path: Path) -> bool:
    return path.is_symlink() or os.path.isjunction(path)


def _write(path: Path, data: bytes) -> None:
    with path.open("xb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


def _move(source: Path, target: Path) -> None:
    for wait in _AGAIN:
        try:
            os.replace(source, target)
            return
        except PermissionError:
            time.sleep(wait)
    os.replace(source, target)


class Store:
    """Over one folder; the caller holds the lock (`shelf.Shelf`). Nothing is read or made before the first
    question."""

    def __init__(self, root: Path, pinned: Collection[str]) -> None:
        self.root = root
        self._aside = root / ASIDE
        self._pinned = pinned
        #: By folder: what her files looked like and which version she was said to be, and what that came to.
        self._seen: dict[str, tuple[tuple[str, list[tuple[str, int, int]]], Shelved]] = {}
        self._gone: list[tuple[str, Path]] = []  # those taken away, the last one last

    # --- what is there --------------------------------------------------------------------------------

    def ids(self) -> list[str]:
        """Those here, the newest last."""
        try:
            found = [e.name for e in os.scandir(self.root) if is_id(e.name) and e.is_dir()]
        except OSError:  # there is none yet, or nobody may look into it
            return []
        return sorted(found, key=lambda i: (self._kept(self.root / i)["at"], i))

    def get(self, id: str) -> Shelved | None:
        folder = self.root / id
        return self._look(id, folder) if is_id(id) and folder.is_dir() else None

    def _look(self, id: str, folder: Path) -> Shelved:
        kept = self._kept(folder)
        if _is_link(folder):
            return Shelved(id, kept, broken="changed")
        try:
            files = self._files(folder)
            known, looks = self._seen.get(str(folder)), (kept["digest"], files)
            if known is not None and known[0] == looks:
                return replace(known[1], kept=kept)
            found = self._check(id, folder, kept, [n for n, _, _ in files])
        except OSError:  # held by another program: looked at again next time
            return Shelved(id, kept, broken="unread")
        self._seen[str(folder)] = (looks, found)
        return found

    def _files(self, folder: Path) -> list[tuple[str, int, int]]:
        """Her files with size and time, and a link in place of a folder, which `_check` refuses."""
        out = []
        for at, folders, names in os.walk(folder):
            for name in [*names, *(f for f in folders if _is_link(Path(at, f)))]:
                path = Path(at, name)
                rel = path.relative_to(folder).as_posix()
                if rel != KEPT and rel not in films.FILES.values():
                    held = path.lstat()
                    out.append((rel, held.st_size, held.st_mtime_ns))
        return sorted(out)

    def _check(self, id: str, folder: Path, kept: Kept, names: list[str]) -> Shelved:
        broken = Shelved(id, kept, broken="changed")
        if not all(_plain(folder / n) for n in names):
            return broken
        try:
            package = of_files({n: (folder / n).read_bytes() for n in names}, pinned=self._pinned)
        except Refused as e:
            return replace(broken, broken="signer") if e.kind == "signer" else broken
        if package.id != id or package.digest != kept["digest"]:
            return broken
        return Shelved(
            id, kept, package.trust, package.manifest, package.hashes, package.bytes, package.look.type
        )

    def _kept(self, folder: Path) -> Kept:
        """What is known about her beside the package. Nothing readable there: she came as a file at no
        known time, in no version anybody took, so she is broken."""
        try:
            value = keys_of(
                json_of((folder / KEPT).read_bytes(), _KEPT_MAX),
                ("format", "came", "at", "digest", "name"),
                ("space_id", "withdrawn"),
            )
            came = next(c for c in _CAME if c == value["came"])
            out: Kept = {
                "format": _KEPT_FORMAT,
                "came": came,
                "at": text_of(value["at"], 40),
                "digest": text_of(value["digest"], 64),
                "name": text_of(value["name"], ATHENA_NAME_MAX),
            }
            if "space_id" in value:
                out["space_id"] = text_of(value["space_id"], 64)
            if value.get("withdrawn") is True:
                out["withdrawn"] = True
        except (OSError, Refused, StopIteration):
            return {"format": _KEPT_FORMAT, "came": "file", "at": "", "digest": "", "name": ""}
        return out

    def filmed(self, id: str) -> list[films.Light]:
        """The lights the window has made a film of her for."""
        return [light for light, name in films.FILES.items() if _plain(self.root / id / name)]

    def read(self, one: Shelved, name: str) -> bytes | None:
        """One of her files, hashed as it goes; None when it is not as it was taken."""
        folder = self.root / one.id
        try:
            data = (folder / name).read_bytes()
        except OSError:
            data = b""
        if trust.sha256(data) == one.hashes[name]:
            return data
        known = self._seen.get(str(folder))
        if known is not None:  # even where its size and time say nothing changed
            self._seen[str(folder)] = (known[0], Shelved(one.id, one.kept, broken="changed"))
        return None

    def files(self, one: Shelved) -> dict[str, bytes] | None:
        """All of her files in their order, the signature included; None when one is not as it was taken."""
        out: dict[str, bytes] = {}
        for name in one.hashes:
            data = self.read(one, name)
            if data is None:
                return None
            out[name] = data
        if one.trust == "signed":
            try:
                out[trust.SIGNATURE] = (self.root / one.id / trust.SIGNATURE).read_bytes()
            except OSError:
                return None
        return out

    # --- coming and going -----------------------------------------------------------------------------

    def put(self, package: Package, kept: Kept) -> None:
        """Puts her there, over another version of her when there is one."""
        folder = self.root / package.id
        work, was = self._place("new", package.id), self._place("was", package.id)
        aside = False
        try:
            work.mkdir(parents=True)
            for name, data in package.files.items():
                (work / name).parent.mkdir(parents=True, exist_ok=True)
                _write(work / name, data)
            _write(work / KEPT, _text(kept))
            if folder.exists():
                _move(folder, was)
                aside = True
            _move(work, folder)
        except OSError as e:
            log.warning("an Athena was not kept: %s", type(e).__name__)
            if aside:
                with contextlib.suppress(OSError):  # else the next start puts her back
                    _move(was, folder)
            self._drop(work)
            raise ApiError("bad_request", said("athenas.not_kept")) from None
        self._seen.pop(str(folder), None)
        self._drop(was)

    def take_away(self, id: str) -> None:
        aside = self._place("gone", id)
        try:
            self._aside.mkdir(parents=True, exist_ok=True)
            _move(self.root / id, aside)
        except OSError:
            raise ApiError("bad_request", said("athenas.not_removed")) from None
        self._seen.pop(str(self.root / id), None)
        self._gone.append((id, aside))

    def gone(self) -> list[Shelved]:
        """Those that can be had back, each once, the one taken away last at the end."""
        last = dict(self._gone)
        return [self._look(id, path) for id, path in last.items() if path.is_dir()]

    def bring_back(self, id: str) -> bool:
        """The one taken away last by this id; False when there is none. One that is here by now changes
        places with her, so that neither is lost."""
        at = next((i for i in reversed(range(len(self._gone))) if self._gone[i][0] == id), None)
        if at is None or not self._gone[at][1].is_dir():
            return False
        _, path = self._gone.pop(at)
        swapped = False
        try:
            if (self.root / id).exists():
                self.take_away(id)
                swapped = True
            _move(path, self.root / id)
        except (OSError, ApiError):
            if swapped:
                with contextlib.suppress(OSError):  # else both wait, and either can be had back
                    _move(self._gone[-1][1], self.root / id)
                    self._gone.pop()
            self._gone.append((id, path))
            raise ApiError("bad_request", said("athenas.not_back")) from None
        self._seen.pop(str(path), None)
        return True

    def film(self, id: str, light: films.Light, data: bytes) -> None:
        work = self._place("new", id)
        try:
            self._aside.mkdir(parents=True, exist_ok=True)
            _write(work, data)
            _move(work, self.root / id / films.FILES[light])
        except OSError:
            self._drop(work)
            raise ApiError("bad_request", said("athenas.not_kept")) from None

    def mark(self, withdrawn: Collection[str], *, clear: bool) -> bool:
        """Writes beside each one here whether the catalogue took her back; True when that changed for one.
        `clear` off only adds: the list is not known, and not knowing takes nothing back."""
        moved = False
        for id in self.ids():
            kept = self._kept(self.root / id)
            is_, was = id in withdrawn, kept.get("withdrawn", False)
            if is_ == was or not kept["digest"] or (was and not clear):
                continue
            kept.pop("withdrawn", None)
            if is_:
                kept["withdrawn"] = True
            work = self._place("new", id)
            try:
                self._aside.mkdir(parents=True, exist_ok=True)
                _write(work, _text(kept))
                _move(work, self.root / id / KEPT)
                moved = True
            except OSError:
                self._drop(work)
                log.warning("an Athena could not be marked as withdrawn")
        return moved

    # --- leftovers ------------------------------------------------------------------------------------

    def _place(self, why: str, id: str) -> Path:
        return self._aside / f"{why}-{id}-{secrets.token_hex(4)}"

    def _drop(self, path: Path) -> None:
        """Tried once; what is still held goes at the next start."""
        try:
            if _plain(path):  # a film, or a record of her being written
                path.unlink()
            else:
                delete_tree(path)
        except OSError:
            log.info("a leftover of an Athena stays until the next start")

    def sweep(self) -> None:
        """At the first use after a start: what an end in the middle left behind. An old version whose new
        one never came goes back to its place first."""
        try:
            left = sorted(self._aside.iterdir(), key=_written_at, reverse=True)
        except OSError:  # there is none, or nobody may look
            return
        for path in left:
            found = _ASIDE.fullmatch(path.name)
            if found and found[1] == "was" and not (self.root / found[2]).exists():
                try:
                    _move(path, self.root / found[2])
                    continue
                except OSError:
                    log.warning("an Athena could not be put back in her place yet")
                    continue
            self._drop(path)

    def close(self) -> None:
        """Those taken away go for good."""
        gone, self._gone = self._gone, []
        for _, path in gone:
            self._drop(path)


def _written_at(folder: Path) -> int:
    """When she was put there: of two old versions the newer goes back."""
    try:
        return (folder / KEPT).stat().st_mtime_ns
    except OSError:
        return 0


def _text(kept: Kept) -> bytes:
    return json.dumps(cast("dict[str, object]", kept), ensure_ascii=False, sort_keys=True).encode("utf-8")


__all__ = ["LOOK", "MANIFEST", "Kept", "Shelved", "Store"]
