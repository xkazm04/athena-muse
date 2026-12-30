"""Every order of what can happen to a renewal, on the daemon's side (`orders_kit`): versions that appear,
looks, work that begins and ends, time that passes, the person's word given and taken back, a crash at any
moment, and whatever the helper comes to. The folder is a small one of its own; the helper's side is walked in
`scripts/renew.test.mjs`."""

from __future__ import annotations

import copy
import shutil
from collections.abc import Hashable, Iterable, Sequence
from typing import Any

import pytest

from athena.codes import said
from athena.renewal import order as orders
from athena.renewal import part
from athena.renewal.checkout import Newer
from athena.renewal.trial import Failed, Later
from orders_kit import Broken, explore, held
from renewal_kit import Kit, outside, renews

__all__ = ["outside", "renews"]

ONE, TWO, THREE = "1" * 40, "2" * 40, "3" * 40
#: What each version is like: 2 passes its try, 3 does not.
VERSIONS = [ONE, TWO, THREE]


class Stood:
    """The folder and the address, in memory: git is asked nothing."""

    def __init__(self) -> None:
        self.at, self.newest, self.dirty = ONE, ONE, False

    def why_not(self) -> None:
        return None

    def address(self) -> str:
        return "https://example.invalid/a"

    def head(self) -> str:
        return self.at

    def fetch(self, _: str) -> str:
        return self.newest

    def look(self, commit: str) -> Newer | None:
        if commit <= self.at:
            return None
        way = said("renewal.own_changes", files=["a"]) if self.dirty else None
        return Newer(commit, 1, ("x",), way)

    def whole(self, _: str) -> bool:
        return False


class World:
    def __init__(self, kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
        self.kit, self.folder = kit, Stood()
        self.works = False
        self.agreed = False
        self.tries: list[str] = []
        self.switched: list[str] = []
        self.failed: set[str] = set()
        self.minutes_waited = 0
        self.went_on = 0
        self.runs_cut = False
        monkeypatch.setattr(part.Renewal, "_checkout", lambda _: self.folder)
        monkeypatch.setattr(part.Renewal, "_works", lambda _: self.works)
        monkeypatch.setattr(part.Renewal, "_live", lambda _: False)
        self.patch = monkeypatch
        kit.renewal.root = kit.folder.here
        (kit.folder.here / "scripts").mkdir(exist_ok=True)
        self.settle()

    def settle(self) -> None:
        daemon, world = self.kit.daemon, self

        def renew() -> None:
            world.runs_cut = True

        def go_on() -> None:
            if world.runs_cut:
                world.went_on += 1
            world.runs_cut = False

        self.patch.setattr(daemon.renewal, "_trial", lambda: self)
        self.patch.setattr(daemon.runs, "renew", renew)
        self.patch.setattr(daemon.runs, "go_on", go_on)

    def run(self, commit: str) -> None:
        """The try."""
        if not self.agreed:
            raise Broken("nothing is fetched or run without a yes", commit)
        if commit in self.failed:
            raise Broken("a version that failed is never tried again", commit)
        self.tries.append(commit)
        if commit == THREE:
            self.failed.add(commit)
            raise Failed(said("renewal.try_answer"))
        if self.folder.dirty:
            raise Later(said("renewal.no_packages"))

    # --- what can happen --------------------------------------------------------------------------------

    def events(self) -> Sequence[str]:
        order = self.kit.desk.read()
        if order and not order.get("ended") and self.kit.outside.working:
            return ["helper: done", "helper: failed", "helper: refused", "helper: dies"]
        out = ["a look", "she crashes", "half an hour", "taken back" if self.agreed else "agreed"]
        out += [
            "work ends" if self.works else "work begins",
            "clean" if self.folder.dirty else "a change of mine",
        ]
        if self.folder.newest != THREE:
            out.append("a newer version")
        return out

    def do(self, event: str) -> None:
        kit = self.kit
        if event == "a look":
            launched = kit.outside.launched
            if kit.renewal._agreed():
                kit.renewal.answer({"now": True})
            kit.renewal.tick()
            if kit.outside.launched > launched:
                self._switches()
        elif event == "she crashes":
            self._reopen()
        elif event == "half an hour":
            launched, waiting = kit.outside.launched, kit.renewal._phase == "waiting"
            kit.outside.minutes += 30
            if waiting and self.works:
                self.minutes_waited += 30
            kit.renewal.tick()
            if kit.outside.launched > launched:
                self._switches()
        elif event == "agreed":
            kit.renewal.answer({"on": True, "origin": self.folder.address()})
            self.agreed = True
        elif event == "taken back":
            kit.renewal.answer({"on": False})
            self.agreed = False
            if kit.renewal._phase is not None:
                raise Broken("a yes taken back ends the wait at once")
        elif event in ("work begins", "work ends"):
            self.works = event == "work begins"
        elif event in ("a change of mine", "clean"):
            self.folder.dirty = event == "a change of mine"
        elif event == "a newer version":
            self.folder.newest = VERSIONS[VERSIONS.index(self.folder.newest) + 1]
        else:
            self._helper(event.removeprefix("helper: "))

    def _switches(self) -> None:
        order = self.kit.desk.read()
        if order is None or order["step"] != "ending" or order.get("begun"):
            return
        if not self.agreed:
            raise Broken("nothing is switched without a yes")
        if self.folder.dirty:
            raise Broken("nothing is switched over what the person changed")
        if order["to"] not in self.tries:
            raise Broken("only what stood in its try is switched to", order["to"])
        if self.works and self.minutes_waited < 45:
            raise Broken("work gets its time", str(self.minutes_waited))
        self.switched.append(order["to"])
        self.minutes_waited, self.works = 0, False

    def _helper(self, how: str) -> None:
        desk = self.kit.desk
        order = desk.read()
        assert order is not None
        self.kit.outside.working = False
        if how == "dies":
            self.folder.at = order["to"]
            self._write({**order, "step": "starting", "begun": int(order.get("begun", 0)) + 1})
        else:
            self.folder.at = order["to"] if how == "done" else order["from"]
            if how == "failed":
                self.failed.add(order["to"])
            self._write({**order, "ended": how, "why": "refused" if how == "refused" else "start"})
        self._reopen()

    def _write(self, order: dict[str, Any]) -> None:
        orders._write(self.kit.desk.file("order.json"), order)

    def _reopen(self) -> None:
        self.kit.reopen()
        self.minutes_waited = 0
        self.settle()

    # --- what always holds ------------------------------------------------------------------------------

    def check(self) -> None:
        kit = self.kit
        view = kit.view()
        order = kit.desk.read()
        if (view["state"] == "switching") != (order is not None):
            raise Broken("what is shown is what is under way", str(view))
        if kit.desk.file("hold").exists() and order is None:
            raise Broken("the shell is not held for nothing")
        if view["on"] != self.agreed:
            raise Broken("the word is the person's", str(view))
        if kit.renewal.holds() and order is None and not (self.agreed and kit.renewal._phase == "waiting"):
            raise Broken("work is held back only for a renewal that comes", str(view))
        if self.minutes_waited > 60:
            raise Broken("work puts it off no longer than its time", str(self.minutes_waited))
        if order is None and self.runs_cut:
            raise Broken("what was stopped goes on")

    def key(self) -> Hashable:
        kit, order = self.kit, self.kit.desk.read()
        kept = kit.renewal._row(part.KEPT)
        since = kept.get("since")
        return (
            self.folder.at, self.folder.newest, self.folder.dirty, self.works, self.agreed,
            kit.renewal._phase,
            self.minutes_waited, self.runs_cut, kit.outside.working,
            tuple(sorted(self.failed)),
            order and (order["to"], order["step"], order.get("ended"), order.get("begun")),
            kept.get("commit"), kept.get("ready"), kept.get("failed"),
            str(kept.get("tried")), kept.get("refused"), kept.get("stuck"),
            str(kept.get("code")), bool(since), kit.renewal._pressed,
        )  # fmt: skip

    def save(self) -> Any:
        """The data and the folder's few files, and what is only in memory."""
        kit = self.kit
        rows = [tuple(r) for r in kit.daemon.store.query("SELECT key, value FROM settings")]
        files = {}
        if kit.desk.at.is_dir():
            files = {p.name: p.read_bytes() for p in kit.desk.at.iterdir() if p.is_file()}
        renewal = {k: v for k, v in vars(kit.renewal).items() if k in _HELD}
        mine = (self.works, self.agreed, list(self.tries), list(self.switched), set(self.failed))
        mine += (self.minutes_waited, self.went_on, self.runs_cut)
        return copy.deepcopy(
            (rows, files, renewal, mine, vars(self.folder), kit.outside.working, kit.outside.minutes)
        )

    def load(self, saved: Any) -> None:
        rows, files, renewal, mine, folder, working, minutes = copy.deepcopy(saved)
        kit = self.kit
        with kit.daemon.store.tx() as db:
            db.execute("DELETE FROM settings")
            db.executemany("INSERT INTO settings(key, value) VALUES (?, ?)", rows)
        shutil.rmtree(kit.desk.at, ignore_errors=True)
        kit.desk.at.mkdir(parents=True)
        for name, text in files.items():
            kit.desk.file(name).write_bytes(text)
        vars(kit.renewal).update(renewal)
        (self.works, self.agreed, self.tries, self.switched, self.failed, *rest) = mine
        self.minutes_waited, self.went_on, self.runs_cut = rest
        vars(self.folder).update(folder)
        kit.outside.working, kit.outside.minutes = working, minutes
        self.settle()

    def met(self) -> Iterable[str]:
        if self.kit.renewal._phase == "waiting":
            yield "she waits"
        if self.kit.desk.read() is not None:
            yield "under way"
        if self.folder.at == TWO:
            yield "renewed"
        if self.failed:
            yield "failed"
        if self.went_on:
            yield "went on"


#: What a `Renewal` holds in memory alone.
_HELD = ("_phase", "_until", "_not_before", "_wire_after", "_pressed", "_closing", "_after", "_version")


@pytest.mark.parametrize("begins", [(), ("agreed", "a newer version")])
def test_no_order_of_events_breaks_a_rule(
    renews: Kit, monkeypatch: pytest.MonkeyPatch, begins: tuple[str, ...]
) -> None:
    world = World(renews, monkeypatch)
    for event in begins:
        world.do(event)
    found = explore(world, depth=7, most=400)
    if begins:
        held(found, "she waits", "under way", "renewed", "failed", "went on")
    else:
        held(found)
    assert found.states > 100
