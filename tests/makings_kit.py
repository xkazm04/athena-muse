"""An Athena being made, for the tests (ADR 0192): a model that answers what a test says, a drawer that
writes down what it was asked for, and one hand that goes through the routes and holds every answer to the
contract. The pictures are flat and tiny, labelled as scripted; nothing here is drawn or read by anybody."""

from __future__ import annotations

import json
import struct
import threading
from collections.abc import Callable, Iterator
from typing import Any

import pytest

import athenas_kit
from athena import engine as engine_mod
from athena import pictures
from athena.app import Daemon
from athena.contracts import ROUTES, Making
from athena.engine import EngineError, TextDelta, Usage
from athena.makings import desk, prompts
from athena.makings.state import id_of
from shape_kit import conforms

KINDS = {prompts.TALK_HEADING: "talk", prompts.LOOK_HEADING: "look"}
OWL: dict[str, Any] = {"reply": "An old owl, then.", "who": "an old owl", "look": "A round old owl."}


class Model:
    """Answers each kind of call with what stands next for it; nothing in particular when nothing does. An
    exception is raised, a text is answered as it is. `during`: done once, while it writes."""

    id = "scripted"
    model = "played"
    simulated = True
    cost_estimated = False

    def __init__(self) -> None:
        self.next: dict[str, list[Any]] = {"talk": [], "look": []}
        self.during: Callable[[], object] | None = None
        self.calls: list[tuple[str, list[dict[str, Any]]]] = []

    def told(self, kind: str) -> list[str]:
        """The last message of each call of that kind."""
        return [str(messages[-1]["content"]) for k, messages in self.calls if k == kind]

    @property
    def everything(self) -> str:
        return "\n".join(str(m["content"]) for _, messages in self.calls for m in messages)

    def complete(self, messages: list[dict[str, Any]], _tools: Any) -> Iterator[TextDelta | Usage]:
        kind = KINDS[messages[0]["content"].splitlines()[0]]
        self.calls.append((kind, messages))
        made = self.next[kind].pop(0) if self.next[kind] else self.plain(kind, str(messages[-1]["content"]))
        if (during := self.during) is not None:
            self.during = None
            during()
        if isinstance(made, Exception):
            raise made
        yield TextDelta(made if isinstance(made, str) else json.dumps(made))

    @staticmethod
    def plain(kind: str, told: str) -> Any:
        if kind == "talk":
            return {"reply": "I see."}
        words = json.loads(told.rpartition("THE WORDS: ")[2])
        return {"who": "fine", "wish": "fine", "words": words.get("wish", "")}

    def probe(self) -> Any:
        raise NotImplementedError


class Drawer:
    """The scripted drawer, with what it was asked for. `fails`: the places in a round that come to nothing;
    `during`: done before each picture, with its number since the start."""

    def __init__(self) -> None:
        self.asks: list[pictures.Ask] = []
        self.fails: set[int] = set()
        self.during: Callable[[int], object] = lambda _n: None
        self.n = self.made = 0  # begun, and come to a picture
        self._lock = threading.Lock()

    def __call__(self, prompt: str, n: int) -> list[bytes]:
        with self._lock:
            at, self.n = self.n, self.n + 1
        self.during(at)
        if at in self.fails:
            raise EngineError("It broke.")
        self.made += 1
        return pictures.scripted(prompt, n, "tall")


def at_once(work: Callable[[], None]) -> None:
    """On a thread of its own, as it really runs (a call's Stop is its thread's), and waited for."""
    thread = threading.Thread(target=work)
    thread.start()
    thread.join()


class Held:
    """Work that waits until the test lets it go."""

    def __init__(self) -> None:
        self.works: list[Callable[[], None]] = []

    def __call__(self, work: Callable[[], None]) -> None:
        self.works.append(work)

    def go(self) -> None:
        while self.works:
            at_once(self.works.pop(0))


class Refused(Exception):
    def __init__(self, status: int, body: dict[str, Any]) -> None:
        super().__init__(f"{status} {body}")
        self.status, self.body = status, body

    @property
    def code(self) -> str:
        return str(self.body.get("reason_code", {}).get("code", ""))


class Hand:
    """One making through the routes alone. Every answer is a `Making`, and its revision never goes back."""

    def __init__(self, daemon: Daemon, **new: Any) -> None:
        self.daemon = daemon
        self.client = athenas_kit.client_of(daemon)
        answer = self.client.post(ROUTES["makings"], json={"recipe": "athena", **new})
        if answer.status_code != 201:
            raise Refused(answer.status_code, answer.json())
        self.now: Making = answer.json()
        self._held()

    @property
    def id(self) -> str:
        return self.now["space_id"]

    def _held(self) -> Making:
        conforms(self.now, Making)
        json.dumps(self.now, allow_nan=False)
        return self.now

    def _take(self, answer: Any) -> Making:
        body = answer.json()
        if answer.status_code != 200:
            raise Refused(answer.status_code, body)
        assert body["rev"] >= self.now["rev"], "a revision went back"
        self.now = body
        return self._held()

    def see(self) -> Making:
        return self._take(self.client.get(ROUTES["making"].format(id=self.id)))

    def do(self, name: str, /, **body: Any) -> Making:
        return self._take(self.client.post(ROUTES[f"making_{name}"].format(id=self.id), json=body))

    def bring(self, data: bytes, lids: bool = False) -> Making:
        where = ROUTES["making_picture"].format(id=self.id) + ("?as=lids" if lids else "")
        return self._take(self.client.post(where, content=data))

    def alive(self, raw: bytes | None = None) -> Making:
        where = ROUTES["making_alive"].format(id=self.id)
        return self._take(self.client.post(where, content=her(self.now) if raw is None else raw))

    # the usual way

    def say(self, words: str) -> Making:
        self.do("say", words=words)
        return self.see()

    def drawn(self, **body: Any) -> Making:
        self.do("draw", **body)
        return self.see()

    def kept(self, n: int = 0) -> Making:
        self.do("keep", picture_id=self.pictures()[n])
        return self.see()

    def named(self, name: str = "Mira", **more: Any) -> Making:
        """All the way from nothing."""
        self.drawn()
        self.kept()
        self.alive()
        self.do("day", want=False)
        return self.do("finish", name=name, **more)

    def pictures(self) -> list[str]:
        return [id_of(p["picture"]) for r in self.now["rounds"] for p in r["pictures"]]  # type: ignore[arg-type]

    @property
    def asks(self) -> str:
        return self.now["ask"]["id"] if "ask" in self.now else ""

    @property
    def lines(self) -> list[str]:
        """What was said, by its code when it was said by rule."""
        return [s["text_code"]["code"] if "text_code" in s else s["text"] for s in self.now["said"]]


def her(now: Making, seed: int = 1, **said: Any) -> bytes:
    """What a window makes of the two pictures: a package that has no name yet."""
    kept = now.get("kept", {}).get("picture_id")
    rows = [p for r in now["rounds"] for p in r["pictures"] if id_of(p["picture"]) == kept]  # type: ignore[arg-type]
    matter = (rows[0]["chosen"] if rows else {}).get("matter") or now["chosen"].get("matter", "embers")
    about = athenas_kit.about(**{"matter": matter, "made": None, "name": "", "line": "", **said})
    return athenas_kit.packed(about, athenas_kit.webp(seed=seed))


def step_of(now: Making) -> dict[str, Any]:
    """What a step taken back has to give again: everything but her pictures, which stay, what they cost and
    what was learned from them."""
    gone = {"rev", "rounds", "draws", "words", "words_lids", "can_undo", "trouble", "doing", "reading"}
    out: dict[str, Any] = {k: v for k, v in now.items() if k not in gone}
    if "card" in out:
        out["card"] = {k: v for k, v in out["card"].items() if k != "films"}
    return out


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> Model:
    made = Model()
    monkeypatch.setattr(engine_mod, "for_daemon", lambda *_, **__: made)
    monkeypatch.setattr(desk, "RUNNER", at_once)
    return made


@pytest.fixture
def drawer(monkeypatch: pytest.MonkeyPatch) -> Drawer:
    made = Drawer()
    many, one = pictures.draw_many, pictures.draw_one

    def round_(daemon: Daemon, space: str, asks: list[pictures.Ask], **how: Any) -> Any:
        made.asks += asks
        return many(daemon, space, asks, **how)

    def single(daemon: Daemon, space: str, prompt: str, **how: Any) -> Any:
        made.asks.append(pictures.Ask(prompt, how["alt"], how["shape"], how["like"]))
        return one(daemon, space, prompt, **how)

    monkeypatch.setattr(pictures, "DRAW", made)
    monkeypatch.setattr(pictures, "draw_many", round_)
    monkeypatch.setattr(pictures, "draw_one", single)
    return made


@pytest.fixture
def held(monkeypatch: pytest.MonkeyPatch, model: Model) -> Held:
    made = Held()
    monkeypatch.setattr(desk, "RUNNER", made)
    return made


@pytest.fixture
def hand(disk: Daemon, model: Model, drawer: Drawer) -> Hand:
    return Hand(disk)


def on_a_key(monkeypatch: pytest.MonkeyPatch, each: float = 0.25) -> None:
    """Every picture costs something. Nothing is billed to anybody: only the price is said."""
    monkeypatch.setattr(pictures, "price_of", lambda _daemon, n, **_: round(n * each, 2))


def own(seed: int = 9) -> bytes:
    """A picture somebody brings; another seed is another picture, by a part that stays."""
    return athenas_kit.png(300, 400, athenas_kit.png_box(b"pHYs", struct.pack(">LLB", seed, seed, 0)))
