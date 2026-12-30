"""The pictures a project keeps: which bytes are one, how large it is, and its label (athena.pictures).

`<data>/spaces/<id>/files/pictures/<picture_id>` and its `.json` beside it. A picture is a JPEG, a PNG or a
WebP, known by its first bytes and never by what somebody said it is; its id comes from its bytes, so the
same ones are the same picture."""

from __future__ import annotations

import hashlib
import json
import re
import struct
from pathlib import Path
from typing import TYPE_CHECKING, Any

from athena.browser.files import space_dir
from athena.contracts import ROUTES, PictureRef

if TYPE_CHECKING:
    from athena.app import Daemon

PICTURE_PREFIX = "pic_"
PICTURE_BYTES_MAX = 2_000_000  # of a page's own picture
ALT_MAX = 200
#: What a kept picture's own file says beside the reference the window gets.
_ASIDE = frozenset({"mime", "like"})
#: The media types kept, each known by its first bytes: never by what a site says it sent.
KINDS = ("image/jpeg", "image/png", "image/webp")
_ID = re.compile(r"pic_[0-9a-f]{16}\Z")


def kind_of(data: bytes) -> str | None:
    """The media type a picture's first bytes say it is, of the kinds kept; None for any other."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _jpeg_size(data: bytes) -> tuple[int, int] | None:
    at = 2
    while at + 9 <= len(data) and data[at] == 0xFF:
        marker = data[at + 1]
        if marker == 0xFF:  # a fill byte
            at += 1
            continue
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):  # a frame's start: its size
            height, width = struct.unpack(">HH", data[at + 5 : at + 9])
            return width, height
        at += 2 + int.from_bytes(data[at + 2 : at + 4], "big")
    return None


def _webp_size(data: bytes) -> tuple[int, int] | None:
    if len(data) < 30:
        return None
    chunk = data[12:16]
    if chunk == b"VP8X":
        return 1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little")
    if chunk == b"VP8 " and data[23:26] == b"\x9d\x01\x2a":
        return int.from_bytes(data[26:28], "little") & 0x3FFF, int.from_bytes(data[28:30], "little") & 0x3FFF
    if chunk == b"VP8L" and data[20] == 0x2F:
        bits = int.from_bytes(data[21:25], "little")
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    return None


def size_of(data: bytes) -> tuple[int, int] | None:
    """A picture's width and height in pixels, as its own header says them; None when it does not, so the
    window keeps a box of the picture's ratio while it loads only when it is known."""
    kind = kind_of(data)
    size: tuple[int, int] | None = None
    if kind == "image/png" and len(data) >= 24 and data[12:16] == b"IHDR":
        size = struct.unpack(">II", data[16:24])
    elif kind == "image/jpeg":
        size = _jpeg_size(data)
    elif kind == "image/webp":
        size = _webp_size(data)
    return size if size and size[0] > 0 and size[1] > 0 else None


def kept_at(daemon: Daemon, space_id: str) -> Path | None:
    """The folder of a project's pictures, made or not; None when there is no data folder."""
    files = space_dir(daemon.data_dir, space_id)
    return None if files is None else files / "pictures"


def keep(
    daemon: Daemon, space_id: str, data: bytes, ref: dict[str, Any], *, most: int = PICTURE_BYTES_MAX
) -> PictureRef | None:
    """Bytes kept as one of the space's pictures, labelled with where they came from (`ref`: alt, origin,
    and its site or its prompt, and `like`, the picture it began from); the same bytes again are the same
    picture. None when they are not a picture of a kind kept, are more than `most`, or there is no folder
    to keep them in."""
    folder = kept_at(daemon, space_id)
    kind = kind_of(data)
    if folder is None or kind is None or len(data) > most:
        return None
    picture_id = PICTURE_PREFIX + hashlib.sha256(data).hexdigest()[:16]
    out: dict[str, Any] = {
        "src": ROUTES["space_picture"].format(id=space_id, picture_id=picture_id),
        "alt": " ".join(str(ref.get("alt") or "").split())[:ALT_MAX],
        "origin": ref["origin"],
    }
    for field in ("site", "prompt"):
        if isinstance(ref.get(field), str) and ref[field]:
            out[field] = ref[field]
    size = size_of(data)
    if size:
        out["width"], out["height"] = size
    folder.mkdir(parents=True, exist_ok=True)
    (folder / picture_id).write_bytes(data)
    aside = {"mime": kind, **({"like": ref["like"]} if ref.get("like") else {})}
    (folder / f"{picture_id}.json").write_text(json.dumps({**out, **aside}, ensure_ascii=False), "utf-8")
    return out  # type: ignore[return-value]


def read_label(daemon: Daemon, space_id: str, picture_id: str) -> dict[str, Any] | None:
    """All that a kept picture's own file says, what is only for Athena too; None when it is not one of this
    project's."""
    folder = kept_at(daemon, space_id)
    if folder is None or not _ID.match(picture_id):
        return None
    meta = folder / f"{picture_id}.json"
    if not meta.is_file() or not (folder / picture_id).is_file():
        return None
    try:
        found = json.loads(meta.read_text("utf-8"))
    except ValueError:
        return None
    return found if isinstance(found, dict) else None


def picture(daemon: Daemon, space_id: str, picture_id: str) -> PictureRef | None:
    """One kept picture's label; None when it is not one of this space's."""
    found = read_label(daemon, space_id, picture_id)
    if found is None:
        return None
    return {k: v for k, v in found.items() if k not in _ASIDE}  # type: ignore[return-value]


def began_from(daemon: Daemon, space_id: str, picture_id: str) -> str | None:
    """The id of the kept picture this one was begun from; None when it was not, or is not kept here."""
    like = (read_label(daemon, space_id, picture_id) or {}).get("like")
    return like if isinstance(like, str) else None


def path_of(daemon: Daemon, space_id: str, picture_id: str) -> Path | None:
    """Where a kept picture of this space is on disk; None when it is not one of its pictures."""
    folder = kept_at(daemon, space_id)
    if folder is None or read_label(daemon, space_id, picture_id) is None:
        return None
    return folder / picture_id
