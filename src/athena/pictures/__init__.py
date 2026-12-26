"""Pictures for a decision (COMPOSITION.md 2, 4; the owner, 23 Dec): a specific supplier's own pictures,
read from its website, and realistic generated pictures for a general choice (a cake's size and type), by
situation. Every picture says where it came from: the page's address, or generated with what it was asked
to draw. Each is kept under its space and served by GET /spaces/{id}/pictures/{picture_id}.

**From a site.** `from_site` reads the supplier's page through `web.read` (so robots.txt, the public-host
rule and `pages_read_max` hold) and keeps the pictures the page itself shows: its `og:image` first, then
its images with their alt text. Each is fetched through `web.fetch` (robots.txt and public hosts again)
and kept only when its bytes are a JPEG, a PNG or a WebP of at most PICTURE_BYTES_MAX, whatever type the
site claimed: never an SVG, which can carry script. It keeps the page's address, which the window shows
on it as its host. A picture is never shown as a supplier's unless it came from that supplier's page.

**Generated.** The provider `pictures_generator` names draws, one picture a call. `codex` is the one built:
Codex's own image tool on the person's plan, half a minute a picture (engine/codex.py `draw`), each call on
the ledger tagged `picture`. `none` is the default, and `openai` finds no provider (no image key is set and
nothing may be spent on one). `draw_one` answers one picture or raises why not (`CannotDraw`); `generate` is
for a caller that goes on without. Tests and a scripted play install `scripted`, which writes a small
labelled PNG. Each is kept as generated, with the words it was asked to draw, up to
`pictures_generated_bytes_max`: a page's pictures keep the smaller limit.

**Where.** `<data>/spaces/<id>/files/pictures/<picture_id>` and its `.json` beside it, inside the
project's files folder, so erasing the project takes them. A daemon with no data folder keeps none.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import struct
import zlib
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import BaseRoute, Route

from athena import admission, web
from athena import engine as engine_mod
from athena.browser.files import space_dir
from athena.codes import Said, said, sentence
from athena.contracts import ROUTES, PictureRef, Surface
from athena.engine import LABELS, CannotRun, EngineError, Usage
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.spend import SpendRefused
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

PICTURE_PREFIX = "pic_"
PICTURE_BYTES_MAX = 2_000_000  # of a page's own picture
ALT_MAX = 200
PROMPT_MAX = 1_200  # characters one picture is asked for in
#: The media types kept, each known by its first bytes: never by what a site says it sent.
KINDS = ("image/jpeg", "image/png", "image/webp")
_ID = re.compile(r"pic_[0-9a-f]{16}\Z")

#: Draws `n` pictures for a prompt: each one's bytes. What a test or a scripted play installs.
Drawer = Callable[[str, int], list[bytes]]
#: Draws one picture for a prompt, for a project, on the ledger as that surface's: its bytes.
Provider = Callable[["Daemon", str, str, Surface], bytes]


class CannotDraw(Exception):
    """No picture was drawn: `said` is why. `stands`: until somebody changes something."""

    def __init__(self, why: Said, *, stands: bool) -> None:
        super().__init__(why.text)
        self.said = why
        self.stands = stands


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


def _folder(daemon: Daemon, space_id: str) -> Path | None:
    files = space_dir(daemon.data_dir, space_id)
    return None if files is None else files / "pictures"


def keep(
    daemon: Daemon, space_id: str, data: bytes, ref: dict[str, Any], *, most: int = PICTURE_BYTES_MAX
) -> PictureRef | None:
    """Bytes kept as one of the space's pictures, labelled with where they came from (`ref`: alt, origin,
    and its site or its prompt); the same bytes again are the same picture. None when they are not a
    picture of a kind kept, are more than `most`, or there is no folder to keep them in."""
    folder = _folder(daemon, space_id)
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
    (folder / f"{picture_id}.json").write_text(json.dumps({**out, "mime": kind}, ensure_ascii=False), "utf-8")
    return out  # type: ignore[return-value]


def _kept(daemon: Daemon, space_id: str, picture_id: str) -> dict[str, Any] | None:
    folder = _folder(daemon, space_id)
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
    found = _kept(daemon, space_id, picture_id)
    if found is None:
        return None
    return {k: v for k, v in found.items() if k != "mime"}  # type: ignore[return-value]


def from_page(daemon: Daemon, space_id: str, page: web.Page, shown: web.PagePicture) -> PictureRef | None:
    """One picture a page read shows, fetched and kept with the page's address; None when it may not be
    read, or is not a picture kept."""
    if all(p["src"] != shown["src"] for p in page["pictures"]):
        return None  # only a picture the page itself shows is the supplier's
    try:
        _, _, data = web.fetch(shown["src"], "image/jpeg,image/png,image/webp;q=0.9", PICTURE_BYTES_MAX)
    except web.Refused as e:
        log.info("pictures: %s not kept: %s", shown["src"], e)
        return None
    kept = keep(daemon, space_id, data, {"alt": shown["alt"], "origin": "site", "site": page["url"]})
    if kept is None:
        log.info(
            "pictures: %s is not a JPEG, PNG or WebP of at most %d bytes", shown["src"], PICTURE_BYTES_MAX
        )
    return kept


def from_site(daemon: Daemon, space_id: str, url: str, *, limit: int) -> list[PictureRef]:
    """At most `limit` of the pictures on a site's page, read through `web.read` (so robots.txt and
    `pages_read_max` hold), each kept and labelled with the page's address. None while `read_sites` or
    `pictures_site` is off."""
    if limit < 1 or not Params(daemon.settings).on("pictures_site") or _folder(daemon, space_id) is None:
        return []
    page = web.read(daemon, space_id, url)
    if page is None:
        return []
    out: list[PictureRef] = []
    for shown in page["pictures"]:
        if len(out) >= limit:
            break
        kept = from_page(daemon, space_id, page, shown)
        if kept is not None and all(k["src"] != kept["src"] for k in out):
            out.append(kept)
    return out


# --- generated -----------------------------------------------------------------------------------------


def scripted(prompt: str, n: int) -> list[bytes]:
    """The scripted provider: `n` small PNGs, each a flat colour of its own, labelled in the file
    `Generated (scripted)` with what it was asked to draw. Never a photograph."""
    out = []
    for k in range(n):
        shade = hashlib.sha256(f"{prompt}/{k}".encode()).digest()[:3]
        out.append(png(48, 32, shade, f"Generated (scripted): {prompt}"))
    return out


def png(width: int, height: int, rgb: bytes, label: str) -> bytes:
    """A flat PNG with a text chunk naming it."""

    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    rows = b"".join(b"\x00" + rgb * width for _ in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"tEXt", b"Comment\x00" + label.encode("latin-1", "replace")[:200])
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )


def _codex(daemon: Daemon, space_id: str, prompt: str, surface: Surface) -> bytes:
    """One picture by Codex's own image tool, whatever engine the project runs on."""
    engine = engine_mod.one_of(daemon, KeyStore(daemon.data_dir), "codex")
    draw = cast("Callable[[str], Iterator[bytes | Usage]]", engine.draw)  # type: ignore[attr-defined]
    messages = [{"role": "user", "content": prompt}]
    drawn = b""
    with daemon.spend.held(engine, space_id, messages, [], surface=surface, tag="picture") as hold:
        for item in hold.watch(draw(prompt)):
            if isinstance(item, bytes):
                drawn = item
    return drawn


#: The providers by the setting's name. None is built for `openai`: no image key is set, and nothing may
#: be spent on one. A test or the scripted play installs `scripted` in `DRAW`.
PROVIDERS: dict[str, Provider] = {"codex": _codex}
#: Those that take about half a minute a picture (28 and 38 s, measured 2026-12-25 and 26). `generate` never
#: asks one: what it draws goes into an answer a person waits for, several pictures at a time.
SLOW = frozenset({"codex"})
DRAW: Drawer | None = None


def generator(daemon: Daemon) -> str:
    """The generator the setting names; `scripted` while one is installed for a test or a play."""
    return "scripted" if DRAW is not None else str(Params(daemon.settings).get("pictures_generator"))


def why_none(daemon: Daemon) -> Said | None:
    """Why no picture is generated now, as a code, as far as this computer tells without asking a program;
    None when one can be tried."""
    if not Params(daemon.settings).on("pictures_generate"):
        return said("pictures.generate.off")
    if DRAW is not None:
        return None
    name = generator(daemon)
    if name not in PROVIDERS:
        return said("pictures.generate.none", provider=name)
    if engine_mod.why_not(daemon, KeyStore(daemon.data_dir), "codex") is None:
        return None
    if daemon.settings.local_only():
        return said("pictures.generate.local_only", engine=LABELS["codex"])
    return said("pictures.generate.not_installed", engine=LABELS["codex"])


def draw_one(
    daemon: Daemon, space_id: str, prompt: str, *, alt: str = "", surface: Surface = "turn"
) -> PictureRef:
    """One picture for `prompt`, drawn, checked and kept as generated. Raises CannotDraw with the reason."""
    words = " ".join(str(prompt).split())[:PROMPT_MAX]
    if (why := why_none(daemon)) is not None:
        raise CannotDraw(why, stands=True)
    if _folder(daemon, space_id) is None:
        raise CannotDraw(said("pictures.nowhere"), stands=True)
    try:
        if DRAW is not None:
            data = next(iter(DRAW(words, 1)), b"")
        else:
            data = PROVIDERS[generator(daemon)](daemon, space_id, words, surface)
    except (EngineError, SpendRefused) as e:
        failed = said("pictures.generate.failed", why=sentence(e.reason) or e.reason)
        raise CannotDraw(failed, stands=isinstance(e, CannotRun)) from e
    most = Params(daemon.settings).number("pictures_generated_bytes_max")
    if not admission.admitted(daemon, space_id):  # erased while it was drawn: its folder stays gone
        raise CannotDraw(said("pictures.unknown"), stands=False)
    ref = {"alt": alt or words, "origin": "generated", "prompt": words}
    kept = keep(daemon, space_id, data, ref, most=int(most * 1_000_000))
    if kept is None:
        raise CannotDraw(said("pictures.generate.not_kept", most=most), stands=False)
    return kept


def generate(daemon: Daemon, space_id: str, prompt: str, *, n: int) -> list[PictureRef]:
    """At most `n` realistic pictures for a general choice, drawn by the provider `pictures_generator`
    names, each kept and labelled generated with its prompt; none, with a code (`why_none`), when no
    provider is available (the default: `none`), and none from one that is SLOW. At most
    `pictures_generated_max` for one item; none while `pictures_generate` is off. Tests use a scripted
    provider that writes a small labelled picture."""
    most = min(n, int(Params(daemon.settings).number("pictures_generated_max")))
    words = " ".join(str(prompt).split())[:300]
    if most < 1 or not words or why_none(daemon) is not None or _folder(daemon, space_id) is None:
        return []
    if (name := generator(daemon)) in SLOW:
        log.info("pictures: %s draws too slowly for an answer somebody waits for", name)
        return []
    out: list[PictureRef] = []
    try:
        if DRAW is not None:
            limit = int(Params(daemon.settings).number("pictures_generated_bytes_max") * 1_000_000)
            ref = {"alt": words, "origin": "generated", "prompt": words}
            made = [keep(daemon, space_id, data, ref, most=limit) for data in DRAW(words, most)[:most]]
        else:
            made = [draw_one(daemon, space_id, words) for _ in range(most)]
    except Exception as e:  # a provider that fails draws nothing; the decision stands without pictures
        log.info("pictures: the generator drew nothing: %s", e)
        return []
    for kept in made:
        if kept is not None and all(k["src"] != kept["src"] for k in out):
            out.append(kept)
    return out


def path_of(daemon: Daemon, space_id: str, picture_id: str) -> Path | None:
    """Where a kept picture of this space is on disk; None when it is not one of its pictures."""
    folder = _folder(daemon, space_id)
    if folder is None or _kept(daemon, space_id, picture_id) is None:
        return None
    return folder / picture_id


def routes(daemon: Daemon) -> list[BaseRoute]:
    """GET /spaces/{id}/pictures/{picture_id}: its bytes with their media type."""

    async def one(request: Request) -> Response:
        space_id, picture_id = str(request.path_params["id"]), str(request.path_params["picture_id"])
        if not daemon.spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        found = _kept(daemon, space_id, picture_id)
        where = path_of(daemon, space_id, picture_id)
        if found is None or where is None:
            raise ApiError("unknown_ref", said("pictures.unknown"))
        data = await run_in_threadpool(where.read_bytes)
        if kind_of(data) != found.get("mime"):
            raise ApiError("unknown_ref", said("pictures.unknown"))
        headers = {
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
            "Cache-Control": "private, max-age=86400",
        }
        return Response(data, media_type=str(found["mime"]), headers=headers)

    return [Route(ROUTES["space_picture"], one, methods=["GET"])]
