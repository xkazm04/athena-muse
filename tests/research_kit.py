"""A swarm that looks something up, in the tests: `swarm_kit.SwarmWorld` on a project without a folder, with
agents that answer in claims, a web of a few pages, and a model that reads them. What is real there is real
here: the conductor and its two loops' steps, the row, the store, the records, and all of `athena.web` but
the connection itself."""

from __future__ import annotations

import json
from collections.abc import Callable, Hashable, Iterator, Sequence
from pathlib import Path
from typing import Any

import httpx
import pytest

from athena import web
from athena.contracts import RecordItem
from athena.swarm import claims, questions
from athena.swarm.hands import Order, Outcome
from athena.swarm.store import LIVE, Kept
from orders_kit import Broken
from swarm_kit import USED, Agents, Model, SwarmWorld, swarm_world

ASKED = "What do the first and the second page say, and where do they agree?"
SITE = "https://pages.example"
#: What only the pages of the first and the second question say, and what both of them take from a third.
OWN = "The answer to {name} stands here in plain words."
NUMBERED = "Reader number {n} finds one more fact on this page."
BOTH = "Both questions share this one sentence word for word."
MADE_UP = "These words were made up by the agent and stand nowhere."

Handler = Callable[[httpx.Request], httpx.Response]


def html(*words: str) -> str:
    return (
        "<html><head><title>A page</title></head><body>" + "".join(f"<p>{w}</p>" for w in words) + "</body>"
    )


def pages() -> dict[str, Handler | str]:
    own = {
        f"{SITE}/{name}": html(OWN.format(name=name), *(NUMBERED.format(n=n) for n in range(1, 9)))
        for name in ("q1", "q2", "q3", "narrow")
    }
    return {**own, f"{SITE}/both": html(BOTH)}


def serve(patch: pytest.MonkeyPatch, routes: dict[str, Handler | str]) -> list[str]:
    """A mock web: each address answers its page, anything else 404. A host with `private` in its name is
    in somebody's own network. Answers the addresses that were asked for, as they are."""
    web._ROBOTS.clear()
    web._LOOSE.clear()
    seen: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if not url.endswith("/robots.txt"):
            seen.append(url)
        found = routes.get(url)
        if callable(found):
            return found(request)
        if found is None:
            return httpx.Response(404, text="not here")
        kind = "text/plain" if url.endswith("/robots.txt") else "text/html; charset=utf-8"
        return httpx.Response(200, text=found, headers={"content-type": kind})

    patch.setattr(web, "TRANSPORT", httpx.MockTransport(answer))
    patch.setattr(web, "resolve", lambda host: ["10.1.2.3"] if "private" in host else ["93.184.216.34"])
    return seen


def claim(words: str, at: str, quote: str) -> dict[str, str]:
    return {"claim": words, "url": at if "://" in at else f"{SITE}/{at}", "quote": quote}


def answered(name: str, how: str, number: str) -> list[dict[str, str]]:
    """What an agent answers that ends as `how` says."""
    good = [
        claim(f"{name} is answered.", name, OWN.format(name=name)),
        claim(f"Reader {number} found a fact on {name}.", name, NUMBERED.format(n=number)),
        claim("Both share a sentence.", "both", BOTH),
    ]
    made_up = claim(f"{name} is known to everybody.", name, MADE_UP)
    return {
        "well": good,
        "made up": [made_up],
        "partly made up": [good[0], made_up],
        "sloppy": [claim(f"{name} is answered, sloppy.", name, OWN.format(name=name))],
        "nothing": [],
    }[how]


class Seekers(Agents):
    def outcome(self, order: Order, how: str, mark: str) -> Outcome:
        if how == "lost":
            return super().outcome(order, how, mark)
        assert order.kind == "look_up" and not order.area and not order.base
        told = {"claims": answered(order.title.partition(" ")[0], how, mark.rpartition(" ")[2])}
        return Outcome("passed", used=USED, answer=json.dumps(told))  # type: ignore[arg-type]


class Reader(Model):
    """The project's engine: it sends back what is `sloppy`, and tells what the claims say."""

    def answer(self, system: str, user: str) -> dict[str, Any]:
        if system.startswith(questions.HEADING):
            return self.plan
        if system.startswith(claims.REVIEW):
            bad = "sloppy" in user
            remarks = "It says too little." if bad else ""
            return {
                "carried": list(range(1, 13)),
                "verdict": "again" if bad else "accept",
                "remarks": remarks,
            }
        if system.startswith(claims.TELL):
            return {"sentences": [{"text": "The pages say so.", "from": [1]}]}
        return super().answer(system, user)


def asking(*chapters: Sequence[str]) -> dict[str, Any]:
    """A plan of chapters, each with the names of its questions."""
    return {
        "title": "Two pages",
        "chapters": [
            {
                "title": f"Chapter {n}",
                "what": f"What part {n} says.",
                "questions": [{"question": q, "done_when": f"a page says what {q} is"} for q in names],
            }
            for n, names in enumerate(chapters, 1)
        ],
    }


TWO = asking(["q1"], ["q2"])

# --- the rules ----------------------------------------------------------------------------------------------

REAL = "the words of every finding stand on its page"
ONCE = "a finding is written once"
AT_THE_END = "findings are written when it is handed over, and only then"
NONE_LOST = "every claim that went in is a finding of its chapter"


class ResearchWorld(SwarmWorld):
    tables = (*SwarmWorld.tables, "records")
    engine = Reader
    hands = Seekers
    ways = ()

    def __init__(self, folder: Path, patch: pytest.MonkeyPatch, **more: Any) -> None:
        self.web = pages()
        self.visited = serve(patch, self.web)
        given: dict[str, Any] = {"plan": TWO, "ends": ("well", "made up", "lost"), **more}
        super().__init__(folder, patch, **given)

    def asks(self) -> dict[str, Any]:
        self.space = self.daemon.spaces.create({"name": "Two pages"})["id"]
        return {"question": ASKED}

    def _actions(self) -> dict[str, Callable[[], None]]:
        return {name: do for name, do in super()._actions().items() if name != "start g2"}

    def findings(self) -> list[RecordItem]:
        """The first first."""
        return self.daemon.records.every(self.space, "finding")[::-1]

    # --- what must hold ------------------------------------------------------------------------------

    def check(self) -> None:
        kept = self.swarm()
        self._check_row(kept)
        self._check_findings(kept)

    def _check_findings(self, kept: Kept) -> None:
        there = self.findings()
        for one in there:
            source, quote = str(one["body"]["source"]), str(one["body"]["quote"])
            if quote not in str(self.web.get(source, "")):
                raise Broken(REAL, f"{quote!r} is not on {source}")
            if one["rev"] != 1:
                raise Broken(ONCE, f"{one['key']} has {one['rev']} revisions")
        if kept.status != "handed_over":
            if there:
                raise Broken(AT_THE_END, f"it is {kept.status} and there are {len(there)}")
            return
        ids = {one["id"]: one["body"] for one in there}
        named = {i for c in kept.body["chapters"] for i in c.get("findings", [])}
        if named != ids.keys():
            raise Broken(ONCE, f"the chapters name {len(named)} and there are {len(ids)}")
        for p in kept.pieces:
            chapter = next(c for c in kept.body["chapters"] if c["id"] == p["chapter"])
            mine = [ids[i] for i in chapter.get("findings", [])]
            for one in kept.about(p["id"]).get("claims", []):
                if (one["url"], one["quote"]) not in {(b["source"], b["quote"]) for b in mine}:
                    raise Broken(NONE_LOST, f"{one['claim']!r} of {p['title']} is not in {chapter['title']}")

    def _check_handed(self, kept: Kept) -> None:
        pass  # `_check_findings` has looked

    def shape(self) -> Hashable:
        return (super().shape(), tuple(sorted(one["key"] for one in self.findings())))


def research_world(folder: Path, patch: pytest.MonkeyPatch, **more: Any) -> Any:
    return swarm_world(folder, patch, ResearchWorld, **more)


def opener(tmp_path: Path, patch: pytest.MonkeyPatch) -> Iterator[Callable[..., ResearchWorld]]:
    """Opens worlds, and closes them all."""
    opened: list[Any] = []

    def make(*events: str, ends: Sequence[str] | None = None, **more: Any) -> ResearchWorld:
        """`ends`: how an agent may end from here on."""
        one = research_world(tmp_path / f"world{len(opened)}", patch, **more)
        opened.append(one)
        world: ResearchWorld = one.__enter__()
        world.ends = ("well", "made up", "partly made up", "sloppy", "nothing", "lost")
        for event in events:
            can = world.events()
            assert event in can, f"{event!r} cannot happen here, only {list(can)}"
            world.do(event)
            world.check()
        world.ends = ends or world.ends
        return world

    yield make
    for one in reversed(opened):
        one.__exit__(None, None, None)


def live(kept: Kept) -> bool:
    return kept.status in LIVE
