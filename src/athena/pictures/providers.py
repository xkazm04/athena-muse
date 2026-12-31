"""Who draws, by the setting `pictures_generator`: Codex on the person's ChatGPT plan, OpenAI's image models
on their own key (`openai.py`), or Leonardo on theirs (`leonardo.py`). Each draws one picture a call, on the
ledger tagged `picture`, and knows what that costs: nothing on a plan, a sum held against the limits before
anything is asked for on an OpenAI key, and on a Leonardo key nobody knows until the answer says it.

`scripted` is no provider of the person's: a test or a scripted play installs it in `athena.pictures.DRAW`."""

from __future__ import annotations

import hashlib
import math
import struct
import zlib
from collections.abc import Callable, Iterator, Sequence
from contextlib import AbstractContextManager, closing, nullcontext
from dataclasses import dataclass
from typing import TYPE_CHECKING, Protocol, cast

from athena import clock
from athena import engine as engine_mod
from athena.codes import Said, said
from athena.contracts import EngineId, Surface
from athena.engine import Usage, prices
from athena.engine.codex import Given, Shape
from athena.keys import KeyStore
from athena.pictures import leonardo, openai
from athena.spend import Guess, OwnLimit, month_of
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

TAG = "picture"
#: Draws `n` pictures for a prompt: each one's bytes. What a test or a scripted play installs.
Drawer = Callable[[str, int], list[bytes]]


@dataclass(frozen=True)
class Wish:
    """One picture to draw: its words, how it stands, and the picture it begins from."""

    words: str
    shape: Shape = "wide"
    like: Given | None = None


@dataclass(frozen=True)
class Drawn:
    """A picture, and what it took as far as anybody says: dollars, or a maker's own credits. Neither on a
    plan."""

    data: bytes
    usd: float | None = None
    credits: float | None = None


class Provider(Protocol):
    #: What the ledger books it on, and for all but Leonardo the engine it draws through.
    engine: EngineId
    #: Whether it can begin from a picture and change it.
    changes: bool

    def draw(
        self, daemon: Daemon, space_id: str, wish: Wish, surface: Surface, reserved: str | None = None
    ) -> Drawn:
        """The picture, on the ledger. `reserved`: what its round holds for it."""

    def reserve(
        self, daemon: Daemon, space_id: str, wishes: Sequence[Wish], surface: Surface
    ) -> AbstractContextManager[list[str | None]]:
        """Holds what a whole round may cost, or raises SpendRefused before any of it is drawn."""

    def price(self, daemon: Daemon, n: int, characters: int, given: bool) -> float | None:
        """The most `n` pictures may cost, in US dollars (est.); None when nothing is billed, or nobody
        says."""

    def why_not(self, daemon: Daemon) -> Said | None:
        """What keeps it from drawing although its engine can run; None when nothing does."""


class Codex:
    engine: EngineId = "codex"
    changes = True

    def draw(
        self, daemon: Daemon, space_id: str, wish: Wish, surface: Surface, reserved: str | None = None
    ) -> Drawn:
        """One picture by Codex's own image tool, whatever engine the project runs on."""
        engine = engine_mod.one_of(daemon, KeyStore(daemon.data_dir), "codex")
        draw = cast("Callable[..., Iterator[bytes | Usage]]", engine.draw)  # type: ignore[attr-defined]
        plain = wish.shape == "wide" and wish.like is None
        how = {} if plain else {"shape": wish.shape, "like": wish.like}
        messages = [{"role": "user", "content": wish.words}]
        drawn = b""
        with daemon.spend.held(engine, space_id, messages, [], surface=surface, tag=TAG) as hold:
            for item in hold.watch(draw(wish.words, **how)):
                if isinstance(item, bytes):
                    drawn = item
        return Drawn(drawn)

    def reserve(
        self, daemon: Daemon, space_id: str, wishes: Sequence[Wish], surface: Surface
    ) -> AbstractContextManager[list[str | None]]:
        return nullcontext([None] * len(wishes))

    def price(self, daemon: Daemon, n: int, characters: int, given: bool) -> float | None:
        return None

    def why_not(self, daemon: Daemon) -> Said | None:
        return None


class OpenAi:
    engine: EngineId = "openai_api"
    changes = True

    def draw(
        self, daemon: Daemon, space_id: str, wish: Wish, surface: Surface, reserved: str | None = None
    ) -> Drawn:
        drawn = b""
        with closing(openai.connect(daemon, _quality(daemon))) as engine:
            answer = daemon.spend.held(
                engine,
                space_id,
                [],
                [],
                surface=surface,
                tag=TAG,
                guessed=self._guess(daemon, wish),
                limit=_month(daemon),
                reserved=reserved,
                what="This picture",
            )
            with answer as hold:

                def sent(out: bool) -> None:
                    """A request on its way may cost something from then on, also if Athena stops here."""
                    if out:
                        hold.see(None)
                    else:
                        hold.turned_away()

                for item in hold.watch(engine.draw(wish.words, shape=wish.shape, like=wish.like, sent=sent)):
                    if isinstance(item, bytes):
                        drawn = item
        return Drawn(drawn, usd=hold.cost_usd)

    def reserve(
        self, daemon: Daemon, space_id: str, wishes: Sequence[Wish], surface: Surface
    ) -> AbstractContextManager[list[str | None]]:
        what = "This picture" if len(wishes) == 1 else f"These {len(wishes)} pictures"
        engine = openai.connect(daemon, _quality(daemon))
        guesses = [self._guess(daemon, wish) for wish in wishes]
        limit = _month(daemon)
        return daemon.spend.reserve(
            engine, space_id, guesses, surface=surface, tag=TAG, limit=limit, what=what
        )

    def price(self, daemon: Daemon, n: int, characters: int, given: bool) -> float | None:
        one = openai.guess(_quality(daemon), len(openai.asked("", given)) + characters, given).cost_usd
        return _cents_up(n * one) if one is not None and n > 0 else None

    def why_not(self, daemon: Daemon) -> Said | None:
        return said("pictures.openai.never") if _month(daemon).usd <= 0 else None

    def _guess(self, daemon: Daemon, wish: Wish) -> Guess:
        given = wish.like is not None
        return openai.guess(_quality(daemon), len(openai.asked(wish.words, given)), given)


class Leonardo:
    """On the person's Leonardo key, kept beside the others (`keys.py`). No engine of hers stands behind it,
    so what keeps it from drawing is asked here."""

    engine: EngineId = "leonardo"
    changes = False

    def draw(
        self, daemon: Daemon, space_id: str, wish: Wish, surface: Surface, reserved: str | None = None
    ) -> Drawn:
        if wish.like is not None:
            raise leonardo.Stands("pictures.leonardo.no_change")
        key = KeyStore(daemon.data_dir).get("leonardo")
        if key is None or daemon.settings.local_only():  # asked again: a round takes a while
            raise leonardo.Stands(
                "pictures.leonardo.no_key" if key is None else "pictures.leonardo.local_only"
            )
        most = int(Params(daemon.settings).number("pictures_generated_bytes_max") * 1_000_000)
        drawn = b""
        with closing(leonardo.Leonardo(key, most_bytes=most)) as maker:
            with daemon.spend.held(
                maker,
                space_id,
                [],
                [],
                surface=surface,
                tag=TAG,
                guessed=leonardo.guess(),
                limit=self._month(daemon),
                what="This picture",
            ) as hold:

                def sent(out: bool) -> None:
                    if out:
                        hold.see(None)
                    else:
                        hold.turned_away()

                for item in hold.watch(maker.draw(wish.words, shape=wish.shape, sent=sent)):
                    if isinstance(item, bytes):
                        drawn = item
            return Drawn(drawn, usd=maker.cost.usd, credits=maker.cost.credits)

    def reserve(
        self, daemon: Daemon, space_id: str, wishes: Sequence[Wish], surface: Surface
    ) -> AbstractContextManager[list[str | None]]:
        return nullcontext(
            [None] * len(wishes)
        )  # nobody says what a picture will cost: each is asked by itself

    def price(self, daemon: Daemon, n: int, characters: int, given: bool) -> float | None:
        return None

    def why_not(self, daemon: Daemon) -> Said | None:
        if daemon.settings.local_only():
            return said("pictures.leonardo.local_only")
        keys = KeyStore(daemon.data_dir)
        if why := keys.locked("leonardo"):
            return said("pictures.leonardo.locked", why=why)
        if keys.source("leonardo") == "absent":
            return said("pictures.leonardo.no_key")
        limit = self._month(daemon)
        if limit.usd <= 0:
            return said("pictures.leonardo.never")
        spent = daemon.spend.on_own(self.engine, limit.models, month_of(clock.now()))
        return limit.refuse(0.0, spent) if spent >= limit.usd else None

    def _month(self, daemon: Daemon) -> OwnLimit:
        """What the person allows for pictures on their Leonardo key in a month. Nobody knows a price
        before, so the limit stops the next picture once it is reached, not the one that passes it."""
        most = Params(daemon.settings).number("pictures_leonardo_month_max")

        def refuse(cost: float, spent: float) -> Said:
            return said("pictures.leonardo.limit", limit_usd=most, spent_usd=round(spent, 4))

        return OwnLimit(most, (leonardo.MODEL,), refuse)


def _quality(daemon: Daemon) -> str:
    return str(Params(daemon.settings).get("pictures_openai_quality"))


def _cents_up(usd: float) -> float:
    """A sum said as "up to": never less than what it stands for."""
    return math.ceil(round(usd * 100, 6)) / 100


def _month(daemon: Daemon) -> OwnLimit:
    """What the person allows for pictures on their OpenAI key in a month, over every project."""
    most = Params(daemon.settings).number("pictures_openai_month_max")

    def refuse(cost: float, spent: float) -> Said:
        return said(
            "pictures.openai.limit", up_to_usd=_cents_up(cost), limit_usd=most, spent_usd=round(spent, 4)
        )

    return OwnLimit(most, tuple(prices.PICTURES), refuse)


#: The providers by the setting's name.
PROVIDERS: dict[str, Provider] = {"codex": Codex(), "openai": OpenAi(), "leonardo": Leonardo()}
#: Those that take half a minute a picture and more (24 to 83 s, measured 2026-12-25 to 28; OpenAI says up to
#: two minutes; Leonardo says nothing, and is waited for in steps). `athena.pictures.generate` never asks
#: one: what it draws goes into an answer a person waits for, several pictures at a time.
SLOW = frozenset({"codex", "openai", "leonardo"})


# --- drawn by nobody -------------------------------------------------------------------------------------


def scripted(prompt: str, n: int, shape: Shape = "wide") -> list[bytes]:
    """The scripted provider: `n` small PNGs, each a flat colour of its own, labelled in the file
    `Generated (scripted)` with what it was asked to draw. Never a photograph."""
    width, height = (48, 32) if shape == "wide" else (32, 48)
    out = []
    for k in range(n):
        shade = hashlib.sha256(f"{prompt}/{k}".encode()).digest()[:3]
        out.append(png(width, height, shade, f"Generated (scripted): {prompt}"))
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
