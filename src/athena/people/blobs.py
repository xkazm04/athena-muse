"""The bytes of a shared project's files, on their way in (ADR 0070).

An envelope names a file by its hash; the bytes come in pieces, over as many parcels as it takes, and
wait beside the project's downloads until they are whole. A piece is kept only when this copy knows of
that file and it continues what is here, so a break costs nothing but the piece it broke. Whole bytes
that are not what their name says are thrown away and asked for again.
"""

from __future__ import annotations

from pathlib import Path

from athena.browser.files import Files, hash_of, space_dir
from athena.errors import ApiError

FOLDER = "people"


def _part(files: Files, space_id: str, sha256: str) -> Path:
    folder = files.incoming(space_id) / FOLDER
    folder.mkdir(exist_ok=True)
    return folder / f"{sha256}.part"


def here(files: Files, space_id: str, sha256: str) -> int:
    """How many of its bytes arrived."""
    try:
        return _part(files, space_id, sha256).stat().st_size
    except (OSError, ApiError):
        return 0


def add(files: Files, space_id: str, sha256: str, size: int, at: int, piece: bytes) -> bool:
    """Keep the bytes of a piece that continue what is here; the rest of it is here already, or comes
    after bytes that are not. Whether any were kept."""
    part = _part(files, space_id, sha256)
    have = here(files, space_id, sha256)
    if not at <= have < at + len(piece) or at + len(piece) > size:
        return False
    with part.open("ab") as f:
        f.write(piece[have - at :])
    return True


def kept(files: Files, space_id: str, sha256: str) -> Path | None:
    """Where a file the project already keeps is on disk; None when it is not."""
    root = space_dir(files.data_dir, space_id)
    path = root / sha256 if root is not None else None
    return path if path is not None and path.exists() else None


def whole(files: Files, space_id: str, sha256: str, size: int) -> Path | None:
    """Where a file's bytes wait, once all of them are here and are what they are named; None until then."""
    if (there := kept(files, space_id, sha256)) is not None:  # the project has these bytes already
        return there
    part = _part(files, space_id, sha256)
    if here(files, space_id, sha256) < size or (size == 0 and not _touch(part)):
        return None
    if hash_of(part) != sha256:
        part.unlink(missing_ok=True)
        return None
    return part


def _touch(part: Path) -> bool:
    part.touch()
    return True


def drop(files: Files, space_id: str, sha256: str) -> None:
    _part(files, space_id, sha256).unlink(missing_ok=True)


def read(path: Path, at: int, length: int) -> bytes:
    with path.open("rb") as f:
        f.seek(at)
        return f.read(length)
