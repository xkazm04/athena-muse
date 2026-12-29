"""A person who presses anything at any time (ADR 0192): a walk over every route of a making, with a model
that answers well, badly or not at all, a drawer that fails now and then, work that ends whenever it likes and
an app that is closed in the middle. The walks by number are the same every time, and one is new in each run;
when it fails it says its number, and `ATHENA_WALK=<number>` walks it again."""

from __future__ import annotations

import json
import os
import random
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

import athenas_kit
from athena.app import Daemon
from athena.contracts import Making, MakingWhyNot
from athena.engine import CannotRun, EngineError
from athena.engine.cli import check_stopped
from athena.makings import desk
from athena.makings.state import id_of
from athena.recipes.format import FIELDS, FIXED, NEVER_BOTH
from makings_kit import (
    Drawer,
    Hand,
    Held,
    Model,
    Refused,
    at_once,
    drawer,
    hand,
    held,
    her,
    model,
    own,
    step_of,
)

__all__ = ["drawer", "hand", "held", "model"]

STEPS = 60
SEEDS = [int(os.environ["ATHENA_WALK"])] if "ATHENA_WALK" in os.environ else [*range(6), None]
WHY = MakingWhyNot.__args__  # type: ignore[attr-defined]
#: What work that ends later may still change in a state that a step taken back gives again.
READ = {"chosen", "who", "said", "ask", "step"}


class Walk:
    def __init__(self, hand: Hand, held: Held, model: Model, drawer: Drawer, folder: Path, seed: int) -> None:
        self.hand, self.held, self.model, self.drawer, self.folder = hand, held, model, drawer, folder
        self.rng = random.Random(seed)
        self.trail: list[str] = []
        self.seen = seed
        #: Every step that can be taken back: the state before it, and what may have changed in it since.
        self.steps: list[tuple[dict[str, Any], set[str]]] = []
        hand.daemon.usage.params.set("making_pictures_max", self.rng.choice([6, 24, 100]))
        hand.daemon.usage.params.set("pictures_at_once", 1)
        drawer.during = lambda _n: check_stopped()  # as a real one does

    # --- what a person may do ----------------------------------------------------------------------------

    def picture(self) -> Any:
        return self.rng.choice([*self.hand.pictures(), "pic_0000000000000000"])

    def words(self) -> str:
        return self.rng.choice(
            ["an old owl", "you decide", "صقر هادئ", "ať kouká nahoru", "x" * 1000, "", "no"]
        )

    def presses(self) -> dict[str, tuple[int, Callable[[], object]]]:
        rng, do = self.rng, self.hand.do
        field = rng.choice([*FIELDS, "who"])
        value = rng.choice([*FIELDS.get(field, ()), "any", "smoke"])
        some = {"like": self.picture()} if rng.random() < 0.4 else {}
        wish = {"wish": self.words()} if rng.random() < 0.4 else {}
        fits = rng.random() < 0.5
        why = {} if fits or rng.random() < 0.3 else {"why_not": rng.choice(WHY)}
        return {
            "say": (6, lambda: do("say", words=self.words())),
            "choose": (6, lambda: do("choose", field=field, value=value)),
            "draw": (6, lambda: do("draw", **some, **wish)),
            "looked": (6, lambda: do("looked", picture_id=self.picture(), fits=fits, **why)),
            "keep": (8, lambda: do("keep", picture_id=self.picture())),
            "bring": (2, lambda: self.hand.bring(own(rng.randrange(99)))),
            "lids": (3, lambda: self.hand.bring(own(rng.randrange(99)), lids=True)),
            "alive": (6, lambda: self.hand.alive(self.package())),
            "day": (3, lambda: do("day", want=rng.random() < 0.5)),
            "finish": (4, lambda: do("finish", name=rng.choice(["Mira", "", "ليلى"]), wear=fits)),
            "undo": (7, lambda: do("undo")),
            "stop": (3, lambda: do("stop")),
            "go": (14, self.go),
            "close": (1, self.close),
        }

    def package(self) -> bytes:
        return her(self.hand.now, seed=self.rng.randrange(9)) if self.rng.random() < 0.9 else b"PK nothing"

    def close(self) -> None:
        self.held.works.clear()
        self.hand.daemon.store.close()
        self.hand.daemon = Daemon.open(self.folder)
        self.hand.client = athenas_kit.client_of(self.hand.daemon)
        self.hand.see()

    def go(self) -> None:
        """One piece of work comes to its end, well or not."""
        if not self.held.works:
            return
        rng = self.rng
        self.model.next["talk"], self.model.next["look"] = [self.heard()], []
        if rng.random() < 0.15:
            self.model.next["look"] = [
                rng.choice(["Sure!", {"who": "known", "wish": "fine", "words": ""}])
            ] * 2
        self.drawer.fails = {
            self.drawer.n + k for k in range(8) if rng.random() < rng.choice([0.0, 0.2, 1.0])
        }
        at_once(self.held.works.pop(rng.randrange(len(self.held.works))))
        self.hand.see()

    def heard(self) -> Any:
        rng = self.rng
        if rng.random() < 0.2:
            return rng.choice(
                [EngineError("It broke."), CannotRun("Nobody is signed in"), "Hm.", {"reply": 1}]
            )
        out: dict[str, Any] = {"reply": "I see."}
        if rng.random() < 0.5:
            field = rng.choice(list(FIELDS))
            out["chosen"] = {field: rng.choice([*FIELDS[field], None, "smoke"])}
        if rng.random() < 0.3:
            out |= rng.choice([{"who": ""}, {"who": "an owl", "look": "An owl."}])
        if rng.random() < 0.3:
            out |= {"draw": True, "from": rng.choice([0, 1, 9]), "wish": rng.choice(["", "older"])}
        if rng.random() < 0.3:
            out["ask"] = rng.choice([*FIELDS, "who", "password"])
        return out

    # --- what holds whatever was pressed -----------------------------------------------------------------

    def step(self) -> None:
        presses = self.presses()
        name = self.rng.choices(list(presses), [w for w, _ in presses.values()])[0]
        self.trail.append(name)
        before, steps = self.hand.see(), self.known()
        busy = {w.what for w in desk.of(self.hand.daemon).all(self.hand.id)}
        try:
            presses[name][1]()
        except Refused as no:
            assert 400 <= no.status < 500 and no.code, f"refused without a sentence: {no}"
            assert self.hand.see() == before, f"{name} was refused and changed something"
            assert self.known() == steps
            return
        self.held_to()
        self.remember(name, before, steps, busy)

    def known(self) -> list[int]:
        """The steps that can be taken back, by number: what the database has, not what a window reads."""
        rows = self.hand.daemon.store.query(
            "SELECT n, body FROM making_steps WHERE space_id = ? AND who = 'you' ORDER BY n", (self.hand.id,)
        )
        return [r["n"] for r in rows if not json.loads(r["body"]).get("back")]

    def remember(self, name: str, before: Making, steps: list[int], busy: set[str]) -> None:
        now = self.known()
        if name == "undo":
            was, loose = self.steps.pop()
            assert now == steps[:-1]
            got = step_of(self.hand.now)
            for key in (was.keys() | got.keys()) - loose:
                assert got.get(key) == was.get(key), f"undo did not give {key} again"
            return
        if len(now) > len(steps):
            assert now[:-1] == steps, "one press was two steps"
            self.steps.append((step_of(before), set()))
        while len(self.steps) > len(now):  # a round of which nothing came was taken back by itself
            self.steps.pop()
        ended = busy - {w.what for w in desk.of(self.hand.daemon).all(self.hand.id)}
        if ended or name in ("go", "close", "looked"):
            for _, loose in self.steps:
                loose |= READ | {"kept"}

    def held_to(self) -> None:
        now, daemon = self.hand.see(), self.hand.daemon
        works = {w.slot: w for w in desk.of(daemon).all(self.hand.id)}
        assert ("talk" in works) == now.get("reading", False), "she reads, or does not, and says otherwise"
        doing = now.get("doing")
        what = works["draw"].what if "draw" in works else "talk" if "talk" in works else None
        assert (doing["what"] if doing else None) == what
        assert len([w for w in self.held.works]) >= len(works)
        assert now["can_undo"] == bool(self.known())
        rows = {id_of(p["picture"]): p for r in now["rounds"] for p in r["pictures"]}  # type: ignore[arg-type]
        hers = now.get("kept")
        if hers is not None and now["step"] == "alive":
            assert rows[hers["picture_id"]].get("fits") is not False, "one that cannot come alive is kept"
        if now["step"] in ("alive", "day", "finish", "done"):
            assert hers is not None or "card" in now, f"{now['step']} with nobody there"
        if now["step"] in ("day", "finish", "done"):
            assert "card" in now
        if "ask" not in now:
            assert now["step"] == "done" or (what == "pictures" and not rows), "she asks nothing"
        if now["step"] == "rounds":
            assert rows or what == "pictures", "a round to choose from with no picture in it"
        for made in (now["chosen"], *(p["chosen"] for p in rows.values())):
            both = [f for f, v in NEVER_BOTH.items() if made.get(f) == v]
            assert len(both) < 2, "a head alone with a light in its chest"
        most = daemon.usage.params.number("making_pictures_max")
        assert self.drawer.made <= most, "more was drawn than may be"
        assert now["draws"]["pictures"] < max(1, now["draws"]["left"]), "none is left for the second picture"

    # --- the way out -------------------------------------------------------------------------------------

    def out(self) -> None:
        """From wherever it stands to an Athena with a name, by what a window offers, and nothing refused."""
        hand = self.hand
        hand.do("stop")
        self.held.works.clear()
        self.drawer.fails, self.model.next = set(), {"talk": [], "look": []}
        hand.see()
        if hand.now["step"] not in ("day", "finish", "done"):
            self.live()
        hand.do("day", want=True)
        hand.do("finish", name="Mira", wear=True)
        assert hand.now["step"] == "done" and hand.now["card"]["name"] == "Mira"
        assert hand.daemon.settings.look()["form"] == hand.now["card"]["id"]
        while hand.now["can_undo"]:
            hand.do("undo")
        assert hand.now["step"] == "talk" and hand.now["chosen"] == FIXED and "kept" not in hand.now
        assert "card" not in hand.now and hand.daemon.settings.look()["form"] != hand.now["space_id"]

    def live(self) -> None:
        """A picture she can come alive from, its second one, and herself."""
        hand = self.hand
        fit = [p for r in hand.now["rounds"] for p in r["pictures"] if p.get("fits") is not False]
        if not fit:
            hand.bring(own(500))
            fit = hand.now["rounds"][-1]["pictures"]
        hand.do("keep", picture_id=id_of(fit[-1]["picture"]))  # type: ignore[arg-type]
        self.held.go()
        if "lids" not in hand.see()["kept"]:
            hand.bring(own(600), lids=True)
        hand.alive()


@pytest.mark.parametrize("seed", SEEDS)
def test_whatever_is_pressed_it_holds_and_can_be_left(
    hand: Hand, held: Held, model: Model, drawer: Drawer, tmp_path: Path, seed: int | None
) -> None:
    number = random.SystemRandom().randrange(10**9) if seed is None else seed
    walk = Walk(hand, held, model, drawer, tmp_path / "data", number)
    try:
        for _ in range(STEPS):
            walk.step()
        walk.out()
    except Exception as e:
        raise AssertionError(f"walk {number} after {' '.join(walk.trail)}: {e}") from e
    finally:
        walk.hand.daemon.store.close()


def test_pressed_at_the_same_moment_only_one_is_begun(
    hand: Hand, drawer: Drawer, monkeypatch: pytest.MonkeyPatch
) -> None:
    """With threads as they really are: eight presses on draw, and the round is drawn once."""
    done = threading.Event()
    ran: list[threading.Thread] = []

    def run(work: Callable[[], None]) -> None:
        ran.append(threading.Thread(target=work))
        ran[-1].start()

    monkeypatch.setattr(desk, "RUNNER", run)
    drawer.during = lambda _n: done.wait(10)
    got: list[str] = []
    gate = threading.Barrier(8)

    def press() -> None:
        client = athenas_kit.client_of(hand.daemon)
        gate.wait()
        answer = client.post(f"/makings/{hand.id}/draw", json={})
        got.append("yes" if answer.status_code == 200 else answer.json()["reason_code"]["code"])

    presses = [threading.Thread(target=press) for _ in range(8)]
    for p in presses:
        p.start()
    for p in presses:
        p.join()
    done.set()
    for thread in ran:
        thread.join()
    assert sorted(got) == ["makings.busy.pictures"] * 7 + ["yes"]
    assert len(hand.see()["rounds"]) == 1 and len(hand.pictures()) == 4
