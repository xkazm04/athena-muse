"""Two whole Athenas of one person with one project on both, and everything in it carried between them by the
real versions (`Versions.page` and `take`), without a network: for what a project consists of
(`test_both_parts`) and who acts in it (`test_both_acts`)."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from athena.app import Daemon
from athena.both.versions import Versions, item_of
from athena.contracts import AgentRun
from athena.openwork import store as openwork
from athena.runs.store import Run, RunTable

COMMIT = "a" * 40


def join(daemon: Daemon, me: str, others: dict[str, str]) -> None:
    """Makes this daemon the computer `me` of the person, connected with `others` (id: name)."""
    own = SimpleNamespace(identity=SimpleNamespace(device_id=me, name=me))
    rows = [SimpleNamespace(peer_id=i, name=n, kind="pc", grants=["memory"]) for i, n in others.items()]
    host = SimpleNamespace(identity=own, registry=SimpleNamespace(rows=lambda: rows))
    daemon.both._daemon, daemon.both._host = daemon, host  # type: ignore[assignment]
    daemon.both._versions = Versions(daemon, me)
    daemon.peers = host  # type: ignore[assignment]


def put_on(daemon: Daemon, space_id: str, charge: str, others: list[str], state: str = "in_step") -> None:
    """The project is on these other computers too, and each was looked at since the start."""
    daemon.store.run(
        "INSERT OR REPLACE INTO both_projects(space_id, charge, created) VALUES (?,?,'')", (space_id, charge)
    )
    for other in others:
        daemon.store.run(
            "INSERT OR REPLACE INTO both_devices(space_id, device, state) VALUES (?,?,?)",
            (space_id, other, state),
        )
        daemon.both._settled.add((space_id, other))


def run_there(
    daemon: Daemon, space_id: str, goal: str, status: str, device: str = "bee", n: int = 1, **more: Any
) -> str:
    """A run another computer made, as it arrives here."""
    run_id = f"agrun_{n:012x}"
    body = {
        "id": run_id,
        "goal": goal,
        "agent": "claude_code",
        "sandboxed": False,
        "branch": "athena/x",
        "started": f"2026-12-30T10:00:{n:02d}Z",
        "status": status,
        "checks": [],
        **more,
    }
    assert daemon.both._versions is not None
    daemon.both._versions.parts["run"].write(daemon, space_id, run_id, body, device)
    return run_id


class Computer:
    def __init__(self, root: Path, me: str, other: str) -> None:
        self.me, self.other = me, other
        self.daemon = Daemon.open(root / me)
        join(self.daemon, me, {other: other})
        assert self.daemon.both._versions is not None
        self.versions = self.daemon.both._versions
        self.since = 0  # how far this one read the other


class Pair:
    """`ann` made the project; `bee` took it."""

    def __init__(self, root: Path) -> None:
        self.ann, self.bee = Computer(root, "ann", "bee"), Computer(root, "bee", "ann")
        self.space = self.ann.daemon.spaces.create({"name": "Shop", "brief": "A small shop"})["id"]
        self.ann.daemon.store.run("UPDATE spaces SET life = 'open' WHERE id = ?", (self.space,))
        put_on(self.ann.daemon, self.space, "ann", ["bee"])

    def take(self) -> None:
        """The person's yes on the other computer."""
        self.ann.versions.scan(self.space)
        space = self.ann.daemon.spaces.get(self.space)
        self.bee.daemon.spaces.receive(self.space, space["name"], space["brief"], open_ended=True)
        put_on(self.bee.daemon, self.space, "ann", ["ann"])
        self.settle()

    def pull(self, to: Computer, frm: Computer) -> int:
        """One pass, as `Both._read` makes it; how much came."""
        taken = 0
        while True:
            page = json.loads(json.dumps(frm.versions.page(self.space, to.since)))
            for raw in page["items"]:
                item = item_of(raw)
                part = to.versions.parts[item.kind]
                if item.body is not None and (needs := part.bytes_of(item.body)) is not None:
                    source = frm.daemon.data_dir / "spaces" / self.space / "files" / needs.sha256  # type: ignore[operator]
                    target = to.daemon.files.incoming(self.space).parent / needs.sha256
                    if source.exists() and not target.exists():
                        target.write_bytes(source.read_bytes())
                taken += to.versions.take(self.space, item)
            to.since = page["next"]
            if not page["more"]:
                break
        if taken:
            to.daemon.events.publish({"type": "space_changed", "space_id": self.space})
        return taken

    def settle(self) -> int:
        """Passes both ways until neither brings anything; how many brought something. The copies are then the
        same."""
        for n in range(8):
            if not self.pull(self.bee, self.ann) + self.pull(self.ann, self.bee):
                self.same()
                return n
        raise AssertionError("the copies never came to rest")

    def holds(self, one: Computer) -> dict[str, Any]:
        """Everything in this copy, by kind and key."""
        return {
            f"{r['kind']}|{r['key']}": one.versions.parts[r["kind"]].read(one.daemon, self.space, r["key"])
            for r in one.daemon.store.query(
                "SELECT kind, key FROM both_items WHERE space_id = ?", (self.space,)
            )
        }

    def same(self) -> None:
        for one in (self.ann, self.bee):
            assert one.versions.scan(self.space) == 0, "what arrived was taken for a change of its own"
        assert self.holds(self.ann) == self.holds(self.bee)
        assert self.ann.versions.digest(self.space) == self.bee.versions.digest(self.space)

    def settle_all_but(self, let_go: str) -> None:
        """The same, where one computer alone let go of one memory: the other still has it."""
        for _ in range(8):
            if not self.pull(self.bee, self.ann) + self.pull(self.ann, self.bee):
                break
        ann, bee = self.holds(self.ann), self.holds(self.bee)
        assert {k for k in ann if ann[k] != bee[k]} == {f"memory|{let_go}"}
        assert self.ann.versions.digest(self.space) == self.bee.versions.digest(self.space)

    # --- what a person does --------------------------------------------------------------------------

    def road(self, one: Computer) -> Any:
        return openwork.roadmap(one.daemon, self.space)

    def titles(self, one: Computer) -> list[str]:
        return [g["title"] for g in self.road(one)["goals"]]

    def plan(self, one: Computer, *titles: str) -> None:
        """A first priority with these goals."""
        made = openwork.change(one.daemon, self.space, {"priorities": [{"id": "", "title": "First"}]})
        self.add(one, *titles, priority=made["priorities"][0]["id"])

    def add(self, one: Computer, *titles: str, priority: str = "", first: bool = False) -> None:
        road = self.road(one)
        new = [
            {
                "id": "",
                "priority": priority or road["priorities"][0]["id"],
                "title": t,
                "done_when": "it is there",
                "status": "proposed",
            }
            for t in titles
        ]
        goals = [*new, *road["goals"]] if first else [*road["goals"], *new]
        openwork.change(one.daemon, self.space, {"goals": goals})

    def change(self, one: Computer, called: str, **new: Any) -> None:
        goals = [{**g, **new} if g["title"] == called else g for g in self.road(one)["goals"]]
        openwork.change(one.daemon, self.space, {"goals": goals})

    def goal(self, one: Computer, title: str) -> Any:
        return next(g for g in self.road(one)["goals"] if g["title"] == title)

    def run(self, one: Computer, title: str, status: str, n: int = 1) -> Run:
        """A run this computer made of a goal, with its goal where such a run has it."""
        goal = self.goal(one, title)["id"]
        body = {
            "goal": goal,
            "title": title,
            "agent": "claude_code",
            "sandboxed": False,
            "branch": "athena/x",
            "checks": [{"command": "npm test", "ok": True}],
            "card": "card_1",
        }
        place = {"repo": "R", "work": "W", "base": "b", "base_branch": "main", "was": "proposed"}
        run = Run(f"agrun_{n:012x}", self.space, status, f"2026-12-30T10:00:{n:02d}Z", None, body, place)  # type: ignore[arg-type]
        with one.daemon.store.tx():
            RunTable(one.daemon.store).insert(run)
            if status in ("running", "review", "done"):
                openwork.move_goal(one.daemon, self.space, goal, status)  # type: ignore[arg-type]
        return run

    def runs(self, one: Computer) -> list[AgentRun]:
        return [e["run"] for e in one.daemon.runs.view(self.space).get("elsewhere", [])]


@pytest.fixture
def pair(tmp_path: Path) -> Iterator[Pair]:
    made = Pair(tmp_path)
    yield made
    for one in (made.ann, made.bee):
        one.daemon.store.close()
