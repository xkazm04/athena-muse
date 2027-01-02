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

**Generated.** The provider `pictures_generator` names draws, one picture a call (`providers.py`): `codex`,
Codex's own image tool on the person's plan (engine/codex.py `draw`), `openai`, OpenAI's image models on
their own key, held against the limits before each and settled after (`openai.py`), or `leonardo`, Leonardo on
their own key, which draws new pictures and changes none (`leonardo.py`). Each call is on the ledger
tagged `picture`. `none` is the default. `draw_one` answers one picture, wide or tall, new or begun from one
kept in the project, or raises why not (`CannotDraw`); `draw_many` a round of them side by side, each as it
comes; `drawn` one without a project to keep it in; `price_of` what a round may cost; `generate` is for a
caller that goes on without. Tests and a scripted play install `scripted`, which writes a small labelled
PNG. Each is kept as generated, with the words it was asked to draw, up to `pictures_generated_bytes_max`: a
page's pictures keep the smaller limit.

**Stopping.** Whoever asks sets a Stop around it (`with call_limits(CallLimits(cancel=stop))`,
engine/cli.py) and presses it from anywhere: what is being drawn ends within a moment, what waits is not
begun, nothing is kept, and each one's `CannotDraw` has `stopped`.

**Where.** `<data>/spaces/<id>/files/pictures/<picture_id>` and its `.json` beside it (`kept.py`), inside the
project's files folder, so erasing the project takes them. A daemon with no data folder keeps none.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator, Sequence
from contextlib import nullcontext
from dataclasses import dataclass
from functools import partial
from typing import TYPE_CHECKING

from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import BaseRoute, Route

from athena import admission, web
from athena import engine as engine_mod
from athena.codes import Said, said, sentence
from athena.contracts import CORE, ROUTES, PictureRef, Surface
from athena.engine import KEYED, LABELS, NO_KEYS, CannotRun, EngineError
from athena.engine.cli import STOPPED, Ended, check_stopped
from athena.engine.codex import GIVEN_NAMES, Given, Shape
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.pictures.kept import (
    KINDS,
    PICTURE_BYTES_MAX,
    began_from,
    keep,
    kept_at,
    kind_of,
    path_of,
    picture,
    read_label,
    size_of,
)
from athena.pictures.providers import PROVIDERS, SLOW, Drawer, Drawn, Provider, Wish, png, scripted
from athena.pictures.rounds import side_by_side
from athena.spend import SpendRefused
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

__all__ = [
    "KINDS",
    "PICTURE_BYTES_MAX",
    "PROMPT_MAX",
    "PROMPT_MAX_MAKING",
    "PROVIDERS",
    "SLOW",
    "Ask",
    "CannotDraw",
    "Drawer",
    "Drawn",
    "Provider",
    "Shape",
    "began_from",
    "draw_many",
    "draw_one",
    "drawn",
    "from_page",
    "from_site",
    "generate",
    "generator",
    "keep",
    "kind_of",
    "path_of",
    "picture",
    "png",
    "price_of",
    "routes",
    "scripted",
    "size_of",
    "why_none",
]

PROMPT_MAX = 1_200  # characters one picture is asked for in
#: The same for an Athena being made, whose words name her matter to the last thread: at most 2,176 characters
#: with every choice at its longest (words.js, 16,200 ways, 2026-12-28), up to 300 of who she is
#: (MAKING_WHO_MAX) and up to 1,000 of what is to be different (MAKING_WORDS_MAX).
PROMPT_MAX_MAKING = 4_000
DRAW: Drawer | None = None  # a test or the scripted play installs `scripted`


@dataclass(frozen=True)
class Ask:
    """One picture of a round (`draw_many`), asked for as in `draw_one`."""

    prompt: str
    alt: str = ""
    shape: Shape = "wide"
    like: str | None = None


class CannotDraw(Exception):
    """No picture was drawn: `said` is why. `stands`: until somebody changes something. `stopped`: somebody
    pressed Stop, which is no failure."""

    def __init__(self, why: Said, *, stands: bool, stopped: bool = False) -> None:
        super().__init__(why.text)
        self.said = why
        self.stands = stands
        self.stopped = stopped


def from_page(daemon: Daemon, space_id: str, page: web.Page, shown: web.PagePicture) -> PictureRef | None:
    """One picture a page read shows, fetched and kept with the page's address; None when it may not be
    read, or is not a picture kept."""
    if all(p["src"] != shown["src"] for p in page["pictures"]):
        return None  # only a picture the page itself shows is the supplier's
    if admission.may_read(daemon, space_id, admission.Source("web")) is not None:
        return None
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
    if limit < 1 or not Params(daemon.settings).on("pictures_site") or kept_at(daemon, space_id) is None:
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


def generator(daemon: Daemon) -> str:
    """The generator the setting names; `scripted` while one is installed for a test or a play."""
    return "scripted" if DRAW is not None else str(Params(daemon.settings).get("pictures_generator"))


def why_none(daemon: Daemon, *, changes: bool = False, by: str | None = None) -> Said | None:
    """Why no picture is generated now, as a code, as far as this computer tells without asking a program;
    None when one can be tried. `changes`: for one who has to change a picture too, which not everybody
    can. `by`: as if this one were chosen to draw."""
    if not Params(daemon.settings).on("pictures_generate"):
        return said("pictures.generate.off")
    if DRAW is not None and by is None:
        return None
    provider = PROVIDERS.get(by or generator(daemon))
    if provider is None:
        return said("pictures.generate.none")
    if changes and not provider.changes:
        return said("pictures.leonardo.no_change")
    if provider.engine == "leonardo":  # no engine of hers: it says for itself what is missing
        return provider.why_not(daemon)
    why = engine_mod.why_not(daemon, KeyStore(daemon.data_dir), provider.engine)
    if why is None:
        return provider.why_not(daemon)
    name = LABELS[provider.engine]
    if daemon.settings.local_only():
        return said("pictures.generate.local_only", engine=name)
    if provider.engine not in KEYED:
        return said("pictures.generate.not_installed", engine=name)
    if why == NO_KEYS[provider.engine]:
        return said("pictures.generate.no_key")
    return said("pictures.generate.failed", why=sentence(why) or why)  # a key that is locked, an address


def draw_one(
    daemon: Daemon,
    space_id: str,
    prompt: str,
    *,
    alt: str = "",
    surface: Surface = "turn",
    shape: Shape = "wide",
    like: str | None = None,
    prompt_max: int = PROMPT_MAX,
) -> PictureRef:
    """One picture for `prompt`, drawn, checked and kept as generated. With `like`, the id of a picture kept
    in this project, that one is changed, and `prompt` says what is to be different. Raises CannotDraw with
    the reason."""
    ask = Ask(prompt, alt, shape, like)
    return _draw(daemon, space_id, ask, _wish(daemon, space_id, ask, prompt_max), surface)


def draw_many(
    daemon: Daemon,
    space_id: str,
    asks: Sequence[Ask],
    *,
    surface: Surface = "turn",
    prompt_max: int = PROMPT_MAX,
) -> Iterator[tuple[int, PictureRef | CannotDraw]]:
    """A round, at most `pictures_at_once` at a time: each picture as it comes, with its place in `asks`; one
    that was not drawn is its CannotDraw, and the others go on. Raises CannotDraw before the first when
    nothing can be drawn, or when the whole round may pass a limit. A reader that goes away in the middle
    closes it (`contextlib.closing`), which ends what is still being drawn."""
    if not asks:
        return
    wishes = [_wish(daemon, space_id, ask, prompt_max) for ask in asks]
    at_once = int(Params(daemon.settings).number("pictures_at_once"))

    def one(ask: Ask, wish: Wish, reserved: str | None) -> PictureRef | CannotDraw:
        try:
            return _draw(daemon, space_id, ask, wish, surface, reserved)
        except CannotDraw as e:
            return e

    try:
        if DRAW is None:
            round_ = PROVIDERS[generator(daemon)].reserve(daemon, space_id, wishes, surface)
        else:
            round_ = nullcontext([None] * len(asks))
        with round_ as reserved:
            jobs = [partial(one, a, w, r) for a, w, r in zip(asks, wishes, reserved, strict=True)]
            yield from side_by_side(jobs, at_once)
    except (EngineError, SpendRefused) as e:
        raise _why(e) from e


def price_of(
    daemon: Daemon,
    n: int,
    *,
    shape: Shape = "wide",
    like: str | None = None,
    prompt_max: int = PROMPT_MAX_MAKING,
) -> float | None:
    """The most a round of `n` pictures may cost on the person's key, in US dollars (est.), asked before it
    is drawn: words of `prompt_max` characters each, begun from a picture when `like` names one. Both shapes
    cost the same. None when nothing is billed: on a plan, or with nobody to draw."""
    provider = PROVIDERS.get(generator(daemon))
    return None if provider is None else provider.price(daemon, n, prompt_max, like is not None)


def _wish(daemon: Daemon, space_id: str, ask: Ask, prompt_max: int) -> Wish:
    """What is asked of whoever draws, once something can be drawn here; raises CannotDraw when not."""
    if (why := why_none(daemon)) is not None:
        raise CannotDraw(why, stands=True)
    if kept_at(daemon, space_id) is None:
        raise CannotDraw(said("pictures.nowhere"), stands=True)
    words = " ".join(str(ask.prompt).split())[:prompt_max]
    if ask.like is None:
        return Wish(words, ask.shape)
    where = path_of(daemon, space_id, ask.like)
    data = where.read_bytes() if where is not None else b""
    kind = kind_of(data)
    if kind not in GIVEN_NAMES:
        raise CannotDraw(said("pictures.unknown"), stands=False)
    return Wish(words, ask.shape, Given(data, kind))


def _why(e: EngineError | SpendRefused) -> CannotDraw:
    """The refusal a failed drawing is told as."""
    code = getattr(e, "code", None)
    if isinstance(e, Ended) and code is None and e.reason == STOPPED:
        return CannotDraw(said("pictures.generate.stopped"), stands=False, stopped=True)
    if isinstance(e, SpendRefused) and code is not None:  # a whole sentence of its own
        return CannotDraw(Said(e.reason, code), stands=True)
    failed = said("pictures.generate.failed", why=code or sentence(e.reason) or e.reason)
    return CannotDraw(failed, stands=isinstance(e, CannotRun))


def _draw(
    daemon: Daemon, space_id: str, ask: Ask, wish: Wish, surface: Surface, reserved: str | None = None
) -> PictureRef:
    """The picture drawn, checked and kept. Raises CannotDraw with the reason."""
    data = _drawn(daemon, space_id, wish, surface, reserved).data
    most = Params(daemon.settings).number("pictures_generated_bytes_max")
    if not admission.admitted(daemon, space_id):  # erased while it was drawn: its folder stays gone
        raise CannotDraw(said("pictures.unknown"), stands=False)
    ref = {"alt": ask.alt or wish.words, "origin": "generated", "prompt": wish.words, "like": ask.like}
    if len(data) > (limit := int(most * 1_000_000)):
        raise CannotDraw(said("pictures.generate.not_kept", most=most), stands=False)
    kept = keep(daemon, space_id, data, ref, most=limit)
    if kept is None:
        raise CannotDraw(said("pictures.generate.nothing"), stands=False)
    return kept


def _drawn(daemon: Daemon, space_id: str, wish: Wish, surface: Surface, reserved: str | None = None) -> Drawn:
    try:
        if DRAW is not None:
            drawer = partial(scripted, shape=wish.shape) if DRAW is scripted else DRAW
            return Drawn(next(iter(drawer(wish.words, 1)), b""))
        check_stopped()  # one that waited its turn in a round is not begun, nor put on the ledger
        return PROVIDERS[generator(daemon)].draw(daemon, space_id, wish, surface, reserved)
    except (EngineError, SpendRefused) as e:
        raise _why(e) from e


def drawn(daemon: Daemon, prompt: str, *, shape: Shape = "wide", surface: Surface = "turn") -> Drawn:
    """One picture that belongs to no project, booked outside them all and kept by whoever asked. Raises
    CannotDraw with the reason, also for bytes that are no picture of a kind kept, or more than allowed."""
    if (why := why_none(daemon)) is not None:
        raise CannotDraw(why, stands=True)
    got = _drawn(daemon, CORE, Wish(" ".join(prompt.split())[:PROMPT_MAX], shape), surface)
    most = Params(daemon.settings).number("pictures_generated_bytes_max")
    if len(got.data) > int(most * 1_000_000):
        raise CannotDraw(said("pictures.generate.not_kept", most=most), stands=False)
    if kind_of(got.data) is None:
        raise CannotDraw(said("pictures.generate.nothing"), stands=False)
    return got


def generate(daemon: Daemon, space_id: str, prompt: str, *, n: int) -> list[PictureRef]:
    """At most `n` realistic pictures for a general choice, drawn by the provider `pictures_generator`
    names, each kept and labelled generated with its prompt; none, with a code (`why_none`), when no
    provider is available (the default: `none`), and none from one that is SLOW. At most
    `pictures_generated_max` for one item; none while `pictures_generate` is off. Tests use a scripted
    provider that writes a small labelled picture."""
    most = min(n, int(Params(daemon.settings).number("pictures_generated_max")))
    words = " ".join(str(prompt).split())[:300]
    if most < 1 or not words or why_none(daemon) is not None or kept_at(daemon, space_id) is None:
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


def routes(daemon: Daemon) -> list[BaseRoute]:
    """GET /spaces/{id}/pictures/{picture_id}: its bytes with their media type."""

    def one(request: Request) -> Response:
        space_id, picture_id = str(request.path_params["id"]), str(request.path_params["picture_id"])
        if not daemon.spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        found = read_label(daemon, space_id, picture_id)
        where = path_of(daemon, space_id, picture_id)
        if found is None or where is None:
            raise ApiError("unknown_ref", said("pictures.unknown"))
        data = where.read_bytes()
        if kind_of(data) != found.get("mime"):
            raise ApiError("unknown_ref", said("pictures.unknown"))
        headers = {
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
            "Cache-Control": "private, max-age=86400",
        }
        return Response(data, media_type=str(found["mime"]), headers=headers)

    return [Route(ROUTES["space_picture"], one, methods=["GET"])]
