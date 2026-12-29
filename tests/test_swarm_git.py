"""A swarm in a real repository, through the window's routes, with its loops running: the agents are fakes
that make real commits (`swarm_kit.Agents`), the chapters are signed by the runs' own service."""

from __future__ import annotations

import inspect
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

import athena
from athena import mcp
from athena.contracts import ROUTES, Swarm, SwarmAnswer, Swarms
from athena.openwork import store as openwork
from athena.server import create_app
from athena.swarm import conductor
from athena.swarm.conductor import Tools
from runs_kit import Kit, branches, git, kit, real_roadmap, until  # noqa: F401
from runs_orders_kit import BOTH
from shape_kit import conforms
from swarm_kit import PLAN, WAY, Agents, Bench, Model, committing, files_at, piece, planned

TOKEN = "t"


class Office:
    """A project in a real repository, its window, and the agents of its swarm."""

    def __init__(self, kit: Kit, patch: pytest.MonkeyPatch) -> None:  # noqa: F811
        real_roadmap(kit, patch)
        kit.daemon.usage.params.set("swarm_tidy", False)
        (kit.repo / BOTH).write_text("top\nend\n", encoding="utf-8", newline="\n")
        git(kit.repo, "add", BOTH)
        git(kit.repo, "commit", "-q", "-m", "both")
        self.kit, self.patch = kit, patch
        run = kit.daemon.runs.git()
        self.bench = Bench(files_at(run, kit.repo))
        self.agents = Agents(committing(run, kit.repo), self.bench)
        self.model = Model(PLAN)
        patch.setattr(conductor, "engine_for", lambda *_: self.model)
        patch.setattr(conductor, "RUNNER", lambda work: work())
        patch.setattr(
            conductor, "hands_of", lambda _: Tools(self.agents, self.bench, lambda peer: self.agents)
        )
        self.window = self._window()

    def _window(self) -> TestClient:
        app = create_app(self.kit.daemon, token=TOKEN)
        return TestClient(app, headers={"Authorization": f"Bearer {TOKEN}"})

    def reopen(self) -> None:
        self.kit.daemon.swarms.shutdown()
        self.kit.daemon.runs.shutdown()
        self.kit.reopen()
        self.agents.live.clear()
        self.window = self._window()

    def post(self, route: str, ident: str, body: Any = None, expect: int = 200) -> Any:
        answer = self.window.post(ROUTES[route].format(id=ident), json=body if body is not None else {})
        assert answer.status_code == expect, answer.text
        if expect == 200:
            conforms(answer.json(), SwarmAnswer)
            return answer.json()["swarm"]
        return answer.json()

    def signed(self) -> Swarm:
        drafted = self.post("space_swarms", self.kit.space, {"goal": "g1"})
        self.post("swarm_sign", drafted["id"], {}, expect=400)
        rev = self.post("swarm", drafted["id"], {"test_with": [WAY]})["rev"]
        signed: Swarm = self.post("swarm_sign", drafted["id"], {"rev": rev})
        return signed

    def now(self) -> Swarm:
        answer = self.window.get(ROUTES["space_swarms"].format(id=self.kit.space))
        conforms(answer.json(), Swarms)
        found: Swarm = answer.json()["swarms"][0]
        return found

    def works(self, title: str) -> str:
        """Waits until an agent works at a piece; its try."""
        until(lambda: any(o.title == title for o in self.agents.live.values()))
        return next(o.id for o in self.agents.live.values() if o.title == title)

    def plays(self, *titles: str) -> None:
        for title in titles:
            self.agents.end(self.works(title), mark=title)

    def ended(self) -> Swarm:
        until(lambda: self.now()["status"] in ("handed_over", "stopped", "failed"))
        until(lambda: all("card" in r for r in _chapters(self)))  # filed once the rows are there
        return self.now()

    def goal(self) -> str:
        road = openwork.roadmap(self.kit.daemon, self.kit.space)
        return next(g["status"] for g in road["goals"] if g["id"] == "g1")


@pytest.fixture
def office(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> Iterator[Office]:  # noqa: F811
    made = Office(kit, monkeypatch)
    try:
        yield made
    finally:
        kit.daemon.swarms.shutdown()


def _chapters(office: Office) -> list[Any]:
    runs = office.kit.daemon.runs.view(office.kit.space)["runs"]
    return [r for r in reversed(runs) if "swarm" in r]


def _decide(office: Office, run: Any, how: str) -> None:
    listed = next(r for r in office.kit.daemon.runs.view(office.kit.space)["runs"] if r["id"] == run["id"])
    office.kit.daemon.gate.resolve(listed["card"], how)


def test_from_a_goal_to_signed_chapters_in_a_real_repository(office: Office) -> None:
    repo, before = office.kit.repo, git(office.kit.repo, "rev-parse", "main")
    signed = office.signed()
    assert signed["status"] == "working" and office.goal() == "running"
    office.plays("t1", "t2", "b1", "b2")
    over = office.ended()
    assert over["status"] == "handed_over" and office.goal() == "review"
    assert git(repo, "rev-parse", "main") == before and git(repo, "status", "--porcelain") == ""
    one, two = _chapters(office)
    assert one["sandboxed"] and two["builds_on"] == [one["id"]] and over["chapters"][1]["run"] == two["id"]
    tree = git(repo, "rev-parse", f"{two['branch']}^{{tree}}")
    kept = office.kit.daemon.swarms.get(over["id"])
    assert tree == git(repo, "rev-parse", f"{kept.place['head']}^{{tree}}")
    assert git(repo, "rev-parse", f"{two['branch']}^") == git(repo, "rev-parse", one["branch"])
    _decide(office, one, "approve")
    assert office.goal() == "review" and (repo / "src" / "b1.txt").exists()
    assert not (repo / "src" / "b2.txt").exists()
    _decide(office, two, "approve")
    assert office.goal() == "done" and (repo / "src" / "b2.txt").exists()
    assert not [b for b in branches(office.kit) if "swarm" in b]


def test_who_tidies_hands_over_a_chapter_of_its_own_that_can_be_left_out(office: Office) -> None:
    office.kit.daemon.usage.params.set("swarm_tidy", True)
    office.signed()
    office.plays("t1", "t2", "b1", "b2", "Tidy up")
    assert office.ended()["status"] == "handed_over"
    one, two, tidy = _chapters(office)
    assert tidy["title"] == "Tidy up" and tidy["builds_on"] == [two["id"], one["id"]]
    _decide(office, one, "approve")
    _decide(office, two, "approve")
    _decide(office, tidy, "decline")
    built = (office.kit.repo / "src" / "b2.txt").read_text("utf-8")
    assert office.goal() == "done" and "done b2" in built and "tidied" not in built


def test_what_the_reader_still_says_stands_on_the_card_that_is_signed(office: Office) -> None:
    office.signed()
    office.plays("t1", "t2")
    for _ in range(3):  # sent back twice, in the third time with what is still said of it
        office.agents.end(office.works("b1"), "sloppy", mark="b1")
    office.plays("b2")
    assert office.ended()["status"] == "handed_over"
    one, two = _chapters(office)
    assert one["objections"] == ["b1: Tidy it up."] and "objections" not in two
    cards = {c["id"]: c["args"] for c in office.kit.daemon.gate.waiting()}
    assert cards[one["card"]]["objections"] == ["b1: Tidy it up."]
    assert "objections" not in cards[two["card"]]


def test_a_declined_chapter_is_taken_out_from_under_the_next(office: Office) -> None:
    office.model.plan = planned(piece("t1", 1), piece("b1", 1, "t1"), piece("t2", 2), piece("b2", 2, "t2"))
    office.signed()
    office.plays("t1", "t2", "b1", "b2")
    office.ended()
    one, two = _chapters(office)
    _decide(office, one, "decline")
    assert office.goal() == "review"
    repo = office.kit.repo
    held = git(repo, "ls-tree", "-r", "--name-only", two["branch"]).splitlines()
    assert "src/b2.txt" in held and "src/b1.txt" not in held
    _decide(office, two, "approve")
    assert office.goal() == "done" and not (repo / "src" / "b1.txt").exists()


def test_a_chapter_that_does_not_stand_without_the_declined_one_says_so(office: Office) -> None:
    office.signed()  # both chapters write at the same place of one file
    office.plays("t1", "t2", "b1", "b2")
    office.ended()
    one, two = _chapters(office)
    _decide(office, one, "decline")
    gone = next(r for r in _chapters(office) if r["id"] == two["id"])
    assert gone["status"] == "failed" and gone["reason_code"]["code"] == "runs.base_declined"
    assert office.goal() == "failed"


def test_a_closed_app_goes_on_where_it_was(office: Office) -> None:
    office.signed()
    office.plays("t1")
    office.works("t2")
    office.works("b1")
    until(lambda: next(p for p in office.now()["pieces"] if p["title"] == "t1")["status"] == "joined")
    office.reopen()
    office.plays("t2", "b1", "b2")
    over = office.ended()
    assert over["status"] == "handed_over"
    tries = {p["title"]: [t["status"] for t in p["tries"]] for p in over["pieces"]}
    assert tries == {"t1": ["passed"], "b1": ["lost", "passed"], "t2": ["lost", "passed"], "b2": ["passed"]}


def test_a_stop_through_the_window_ends_the_agents_and_drops_the_branch(office: Office) -> None:
    swarm = office.signed()
    office.plays("t1")
    office.works("t2")
    office.post("swarm_stop", swarm["id"], {}, expect=400)
    stopped = office.post("swarm_stop", swarm["id"], {"hand_over": False})
    assert stopped["status"] == "stopped" and office.agents.live == {} and office.goal() == "queued"
    assert not [b for b in branches(office.kit) if "athena/" in b]


def test_the_plans_use_is_read_from_the_real_reading(office: Office) -> None:
    """The kit's Codex says how much is used; past the line nothing starts, and she says so."""
    office.kit.plans.codex = 95.0
    office.signed()
    until(lambda: office.now()["status"] in ("paused", "failed", "handed_over"))
    assert office.agents.orders == []


# --- who may sign -------------------------------------------------------------------------------------------

_ROUTES = ("space_swarms", "swarm", "swarm_sign", "swarm_stop", "swarm_answer")


def test_only_the_window_reaches_a_swarm(office: Office) -> None:
    swarm = office.post("space_swarms", office.kit.space, {"goal": "g1"})
    stranger = TestClient(create_app(office.kit.daemon, token=TOKEN))
    for route in _ROUTES:
        path = ROUTES[route].format(id=swarm["id"])
        assert stranger.post(path, json={}).status_code == 401, route
    assert office.now()["status"] == "to_sign"


def test_no_tool_no_lease_and_no_paired_computer_names_a_swarm(office: Office) -> None:
    """What can sign, change, stop or answer is the conductor; nothing but the window's routes, the end of a
    project and the daemon's own life calls it."""
    root = Path(athena.__file__).parent
    calls = ("swarms.draft(", "swarms.sign(", "swarms.change(", "swarms.stop(", "swarms.answer(")
    named = {
        path.relative_to(root).as_posix()
        for path in root.rglob("*.py")
        if any(call in path.read_text(encoding="utf-8") for call in calls)
    }
    assert named == {"swarm/routes.py"}
    assert "swarm" not in inspect.getsource(mcp)
    peers = "".join(p.read_text(encoding="utf-8") for p in (root / "peer").rglob("*.py"))
    assert not any(call in peers for call in calls)


def test_a_signature_is_no_part_of_the_chat(office: Office) -> None:
    """The gate signs what she proposes; a plan is not among it."""
    office.post("space_swarms", office.kit.space, {"goal": "g1"})
    assert office.kit.daemon.gate.list("waiting", office.kit.space) == []


@pytest.mark.parametrize("body", [{"nothing": 1}, [], "x", {"goal": "g9"}, {"question": "why?"}])
def test_a_body_that_is_none_is_refused_in_words(office: Office, body: Any) -> None:
    answer = office.window.post(ROUTES["space_swarms"].format(id=office.kit.space), json=body)
    assert answer.status_code in (400, 404) and answer.json()["reason"]
