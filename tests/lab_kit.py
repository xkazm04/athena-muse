"""A design in the think lab: its changes and questions, and a model that proposes them."""

from __future__ import annotations

import json
import random
import re
import threading
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from athena import pictures, web
from athena.app import Daemon
from athena.codes import said
from athena.contracts import Lab
from athena.engine import EngineError, TextDelta, Usage
from athena.lab import calls, prompts, session, think
from athena.lab import changes as lab
from athena.lab.store import Labs

SENTENCE = "A bakery that bakes at night. People find it warm in the morning."


Change = dict[str, Any]


def area(key: str, name: str) -> Change:
    return {"do": "area_add", "id": key, "name": name, "about": f"about {name.lower()}"}


def point(key: str, name: str, where: str = "a_oven") -> Change:
    return {"do": "point_add", "id": key, "area": where, "name": name, "text": f"{name}, decided."}


def reword(key: str, text: str) -> Change:
    return {"do": "point_change", "id": key, "text": text}


def out(key: str) -> Change:
    return {"do": "point_out", "id": key, "why": "not wanted"}


def option(key: str, *changes: Change) -> dict[str, Any]:
    return {"id": key, "label": f"Take {key}", "says": f"It means {key}.", "changes": list(changes)}


def ask(words: str, *options: dict[str, Any], **more: Any) -> dict[str, Any]:
    return {"kind": "choice", "ask": words, "why": "It decides a lot.", "options": list(options), **more}


OVEN = [area("a_oven", "The oven"), point("p_bread", "Bread at five"), point("p_rolls", "Rolls at six")]


FIRST = ask("What is baked?", option("both", *OVEN), option("bread", *OVEN[:2]))


def design(daemon: Daemon, space: str) -> lab.Design:
    made: lab.Design = Labs(daemon.store).get(space)["design"]
    return made


def text(daemon: Daemon, space: str) -> str:
    """The design as it is kept, to the letter: every row, its place and its revisions."""
    return json.dumps(design(daemon, space))


def bring(daemon: Daemon, space: str, *asks: dict[str, Any]) -> list[str]:
    """Athena's questions for the design as it stands."""
    return session.ready(daemon, space, asks, Labs(daemon.store).get(space)["rev"])


def begun(daemon: Daemon, sentence: str = SENTENCE) -> str:
    """A lab with one area and two points, by its first answer."""
    space = session.start(daemon, sentence)["space_id"]
    (first,) = bring(daemon, space, FIRST)
    session.answer(daemon, space, first, "both")
    return space


def asked(now: Lab) -> list[str]:
    return [a["ask"] for a in now["asks"]]


def clashing(**more: Any) -> Change:
    ways = [option("drop", out("p_rolls")), option("later", reword("p_rolls", "Rolls at noon."))]
    return {
        "do": "clash",
        "a": "p_bread",
        "b": "p_rolls",
        "why": "One oven is not enough.",
        "ways": ways,
        **more,
    }


KINDS = {
    prompts.ASKS_HEADING: "asks",
    prompts.DRAFTS_HEADING: "drafts",
    prompts.WORDS_HEADING: "words",
    prompts.TALK_HEADING: "talk",
    prompts.ONTO_HEADING: "onto",
    prompts.SHEET_HEADING: "sheet",
    prompts.BESIDE_HEADING: "beside",
    prompts.REACH_HEADING: "reach",
    prompts.PAGES_HEADING: "pages",
    prompts.SCENES_HEADING: "scenes",
}


NOTHING = {"changes": [], "ideas": []}


PAGE = {
    "first": "You bake at night.",
    "parts": [
        {"kind": kind, "name": kind, "lines": [f"A line about {kind}."]}
        for kind in ("decided", "sums", "checks", "steps", "wrong")
    ],
}


class Model:
    """Answers each kind of call with what stands next for it, in turn; a question of its own when nothing
    does. An exception is raised, a text is answered as it is."""

    id = "scripted"
    model = "played"
    simulated = True
    cost_estimated = False

    def __init__(self) -> None:
        self.next: dict[str, list[Any]] = {kind: [] for kind in KINDS.values()}
        self.during: dict[str, Callable[[], object]] = {}  # done once, while it writes
        self.calls: list[tuple[str, list[dict[str, Any]]]] = []

    def told(self, kind: str) -> list[str]:
        """What it was told in each call of that kind, the last message of each."""
        return [str(messages[-1]["content"]) for k, messages in self.calls if k == kind]

    def complete(self, messages: list[dict[str, Any]], _tools: Any) -> Iterator[TextDelta | Usage]:
        kind = KINDS[messages[0]["content"].splitlines()[0]]
        self.calls.append((kind, messages))
        n = len(self.calls)
        made = (
            self.next[kind].pop(0) if self.next[kind] else self.plain(kind, n, str(messages[-1]["content"]))
        )
        self.during.pop(kind, lambda: None)()
        if isinstance(made, Exception):
            raise made
        yield TextDelta(made if isinstance(made, str) else json.dumps(made))

    @staticmethod
    def plain(kind: str, n: int, told: str) -> Any:
        if kind == "asks":
            wanted = 2 if "Write the 2 questions" in told else 1
            return {"asks": [choice(f"Question {n}.{k}?", n * 10 + k) for k in range(wanted)]}
        if kind == "scenes":
            return {"draw": {}}
        if kind == "drafts":  # every reason it is asked about still holds
            return {**NOTHING, "holds": re.findall(r"^(p_\S+>p_\S+|c_\d+(?=: .* AGAINST )): ", told, re.M)}
        if kind == "sheet":
            return PAGE
        if kind == "reach":
            return {"says": "It touches nothing.", "ask": "", "hits": [], "new": []}
        if kind == "onto":
            return {"changes": OVEN if "This is the beginning" in told else []}
        if "This is the beginning" in told:
            return {"said": "A bakery at night.", "wants": ["What does it cost?"]}
        return {"said": "I see.", "changes": []}

    def probe(self) -> Any:
        raise NotImplementedError


def choice(words: str, n: int) -> dict[str, Any]:
    """A question that always fits: each option opens a section of its own."""
    return ask(words, *(option(k, area(f"a_{k}{n}", f"Section {k}{n}")) for k in ("one", "two")))


def at_once(work: Callable[[], None]) -> None:
    """On a thread of its own, as it really runs (a call's Stop is its thread's), and waited for."""
    thread = threading.Thread(target=work)
    thread.start()
    thread.join()


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> Model:
    made = Model()
    monkeypatch.setattr(calls, "engine_for", lambda _daemon, _space_id: made)
    monkeypatch.setattr(think, "RUNNER", at_once)
    return made


def lab_of(daemon: Daemon) -> str:
    """A lab where one question waits behind the one that is read, so two in all."""
    setting(daemon, "lab_asks_ready", 1)
    return session.start(daemon, SENTENCE)["space_id"]


def grown(daemon: Daemon) -> str:
    """One area and two points, kept, with nothing asked for yet."""
    space = lab_of(daemon)
    (first,) = bring(daemon, space, FIRST)
    session.answer(daemon, space, first, "both")
    return space


def see(daemon: Daemon, space: str) -> Lab:
    return session.view(daemon, space)


def pick(daemon: Daemon, space: str, n: int = 0) -> None:
    """The first question answered, as the route does it."""
    first = see(daemon, space)["asks"][0]
    session.answer(daemon, space, first["id"], first["options"][n]["id"])
    think.after(daemon, space)


def setting(daemon: Daemon, key: str, value: Any) -> None:
    daemon.usage.params.set(key, value)


class Restless(Model):
    """Writes what a model may write, much of it wrong, while the person does whatever they like."""

    def __init__(self, seed: int) -> None:
        super().__init__()
        self.dice = random.Random(seed)
        self.tools = seed % 2 == 0  # a searcher and a drawer are there, and fail now and then
        self.meanwhile: Callable[[], None] = lambda: None
        self.n = 0

    def complete(self, messages: list[dict[str, Any]], tools: Any) -> Iterator[TextDelta | Usage]:
        kind = KINDS[messages[0]["content"].splitlines()[0]]
        self.next[kind] = [self.written(kind)]
        self.during[kind] = self.meanwhile
        yield from super().complete(messages, tools)

    def change(self) -> Change:
        """One change, on names that may be gone or were never there."""
        self.n += 1
        key, other = (f"p_x{self.dice.randrange(1, self.n + 2)}" for _ in range(2))
        where = f"a_x{self.dice.randrange(1, self.n + 2)}"
        clash = {"do": "clash", "a": key, "b": other, "why": "Not both."}
        ways = [{"id": k, "label": k, "says": "", "changes": [out(k)]} for k in (key, other)]
        return self.dice.choice(
            [
                area(f"a_x{self.n}", f"Section {self.dice.randrange(1, self.n + 1)}"),
                point(f"p_x{self.n}", f"Point {self.n}", where),
                point(f"p_x{self.n}", f"Point {self.n}", "a_oven"),
                reword(key, f"Words {self.n}."),
                {"do": "point_change", "id": key, "figures": [{"key": "cost", "n": self.n}], "fact": True},
                {"do": "point_change", "id": key, "sum": {"rule": f"{other}.cost * 2 + 1", "most": "9"}},
                {"do": "point_change", "id": key, "text": f"It is {{{other}}} and {{{other}.cost}}."},
                {"do": "point_change", "id": key, "text": f"Anew {self.n}.", "follows": other},
                out(key),
                {"do": "link", "point": key, "on": other, "why": "It needs it."},
                clash,
                {**clash, "ways": ways},
                {"do": "clash_over", "id": f"c_{self.dice.randrange(1, 9)}", "why": "It was settled."},
            ]
        )

    def written(self, kind: str) -> Any:
        some = [self.change() for _ in range(self.dice.randrange(5))]
        if self.dice.random() < 0.1:
            return self.dice.choice(["Hm.", EngineError("It failed."), "{}"])
        wanted = {"query": f"oven rule number {self.n}", "for": f"a_x{self.dice.randrange(1, self.n + 2)}"}
        if kind == "pages":
            return {"said": "Found.", "changes": [{**c, "pages": [self.dice.randrange(3)]} for c in some]}
        if kind == "asks":
            sets = [[[self.change() for _ in range(3)] for _ in range(3)] for _ in range(2)]
            return {
                "over": [self.dice.randrange(1, 4)],
                "asks": [
                    ask(
                        f"Question {self.n}.{k}?",
                        *(option(f"o{n}", *c) for n, c in enumerate(options)),
                        clash="c_1",
                    )
                    for k, options in enumerate(sets)
                ],
            }
        idea = {"name": f"Idea {self.n}", "text": "Something else.", "changes": [self.change()]}
        ideas = [idea][: self.dice.randrange(2)]
        draws = {f"a_x{n}": f"Scene {n}" for n in range(self.n) if self.dice.random() < 0.5}
        if kind == "scenes":
            return {"draw": draws}
        if kind == "drafts":
            return {"changes": some, "ideas": ideas, "look_up": [wanted], "draw": draws}
        more: dict[str, Any] = {"ideas": ideas, "over": [self.dice.randrange(1, 5)]}
        for said_ in ("took", "refused"):  # one that waits, one that is gone, one that never was
            if self.dice.random() < 0.4:
                more[said_] = [f"i_{self.dice.randrange(1, 9)}" for _ in range(2)]
        if self.dice.random() < 0.4:
            more["decide"] = f"matter {self.n}"
        if self.dice.random() < 0.3:
            more["look_up"] = wanted
        if self.dice.random() < 0.3:
            more["fork"] = f"one or the other {self.n}"
        more["wants"] = [f"What is {self.n}?", 7, ""][: self.dice.randrange(4)]
        said = self.dice.choice(["Done.", f"It is {{p_x{self.dice.randrange(1, self.n + 2)}.left}}."])
        if kind == "sheet":
            return PAGE
        if kind == "onto":
            return {"changes": some, "ideas": ideas}
        if kind == "talk":
            more |= {"ideas": self.dice.randrange(3), "nothing": self.dice.random() < 0.3}
            return {"said": f"{said} Or {{=2 * {self.n}}}.", **more}
        return {"said": said, "changes": some[: self.dice.randrange(5)], **more}

    def search(self, *_: Any, **__: Any) -> list[Any]:
        self.meanwhile()
        if self.dice.random() < 0.2:
            raise web.CannotSearch(said("search.failed", why="It broke."), stands=self.dice.random() < 0.2)
        return [{"url": f"https://a.example/{n}", "title": ""} for n in range(self.dice.randrange(4))]

    def read(self, _daemon: Any, _space: str, url: str) -> Any:
        page = {"url": url, "title": "A page", "text": "Words.", "pictures": [], "read_at": ""}
        return page if self.dice.random() < 0.7 else None

    def draw(self, prompt: str, n: int) -> list[bytes]:
        self.meanwhile()
        if self.dice.random() < 0.2:
            raise EngineError("It broke.")
        return pictures.scripted(prompt, n)
