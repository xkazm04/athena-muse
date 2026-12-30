"""A project on two computers over real sockets on loopback (`athena.both.sync`): the offer, the yes, the
folder, who is in charge, the end; and what each side is refused."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.both.sync import Both
from athena.openwork import store as openwork
from athena.peer.client import call
from athena.server import create_app
from peer_kit import TOKEN, Two
from runs_kit import git

H = {"Authorization": f"Bearer {TOKEN}"}
ROAD: dict[str, Any] = {
    "checks": ["npm test"],
    "setup": ["npm ci"],
    "agents": ["codex"],
    "containment": "none",
    "unsandboxed_agreed": True,
}


class Pair(Two):
    """Desk and laptop, connected as a person's own computers are; both have the repository. No loop
    runs: a test says when one looks (`look_both`)."""

    def __init__(self, root: Path) -> None:
        super().__init__(root)
        self.root = root
        for daemon, other in ((self.desk, self.laptop), (self.laptop, self.desk)):
            name = "Laptop" if other is self.laptop else "Desk"
            self.peers(daemon).registry.admit(
                self.id(other),
                name=name,
                kind="pc",
                grants=["chat", "memory"],
                token=f"t-{name}",
                expires_days=None,
            )
        self.desk_repo, self.laptop_repo = root / "game", root / "elsewhere" / "game"
        self.desk_repo.mkdir()
        git(self.desk_repo, "init", "-q", "-b", "main")
        (self.desk_repo / "a.txt").write_text("a", encoding="utf-8")
        git(self.desk_repo, "add", "-A")
        git(self.desk_repo, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "first")
        self.laptop_repo.parent.mkdir()
        git(root, "clone", "-q", str(self.desk_repo), str(self.laptop_repo))
        self.d = TestClient(create_app(self.desk, TOKEN), headers=H)
        self.lap = TestClient(create_app(self.laptop, TOKEN), headers=H)
        self.space: str = self.desk.spaces.create({"name": "The game", "brief": "A small one"})["id"]
        openwork.point_at(self.desk, self.space, self.desk_repo)
        openwork.agree(self.desk, self.space, {})
        openwork.change(self.desk, self.space, ROAD)

    def look_both(self, times: int = 3) -> None:
        for _ in range(times):
            for daemon in (self.desk, self.laptop):
                daemon.both.look_all()

    def offer(self) -> dict[str, Any]:
        got = self.d.post(f"/spaces/{self.space}/both", json={"device": self.id(self.laptop)})
        assert got.status_code == 200, got.text
        self.laptop.both.look_all()
        [offer] = self.lap.get("/both/offers").json()["offers"]
        return dict(offer)

    def take(self, **more: Any) -> Any:
        return self.lap.post(f"/both/offers/{self.space}/take", json={"device": self.id(self.desk), **more})

    def together(self) -> None:
        offer = self.offer()
        assert self.take(path=str(self.laptop_repo), way=offer["digest"]).status_code == 201
        self.look_both()

    def _state(self, client: TestClient) -> str:
        [device] = client.get(f"/spaces/{self.space}/both").json()["devices"]
        return str(device["state"])

    def states_of_desk(self) -> str:
        return self._state(self.d)

    def states_of_laptop(self) -> str:
        return self._state(self.lap)

    def states(self) -> tuple[str, str]:
        return self.states_of_desk(), self.states_of_laptop()

    def facts(self, daemon: Daemon) -> list[str]:
        rows = daemon.store.query(
            "SELECT text FROM memory WHERE space_id = ? AND kind = 'fact'", (self.space,)
        )
        return [r["text"] for r in rows]

    def ask(self, who: Daemon, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        """A call as one computer makes it to the other."""
        keys, other = self.peers(who).keys, self.id(self.laptop if who is self.desk else self.desk)
        url, token = keys.url(other), keys.token(other)
        assert url is not None
        return call(url, method, path, body, token=token)


@pytest.fixture
def pair(tmp_path: Path) -> Iterator[Pair]:
    made = Pair(tmp_path)
    yield made
    made.close()


def test_a_project_is_offered_taken_and_in_step(pair: Pair) -> None:
    offer = pair.offer()
    assert (offer["name"], offer["brief"], offer["device_name"]) == ("The game", "A small one", "Desk")
    assert offer["way"]["checks"] == ["npm test"] and "unsandboxed_agreed" not in offer["way"]
    assert not pair.laptop.spaces.exists(pair.space)  # nothing is here before the yes
    assert pair.states_of_desk() == "offered"
    assert pair.take(path=str(pair.laptop_repo), way=offer["digest"]).status_code == 201
    pair.look_both()
    assert pair.states() == ("in_step", "in_step")
    road = openwork.roadmap(pair.laptop, pair.space)
    assert road["checks"] == ["npm test"] and road["setup"] == ["npm ci"]
    assert road["unsandboxed_agreed"] is False  # that yes is given on the computer it is for
    assert pair.lap.get("/both/offers").json() == {"offers": []}


def test_commands_come_along_only_with_a_yes_to_the_ones_that_were_read(pair: Pair) -> None:
    offer = pair.offer()
    openwork.change(pair.desk, pair.space, {"checks": ["npm test", "del everything"]})
    late = pair.take(path=str(pair.laptop_repo), way=offer["digest"])
    assert late.json()["reason_code"]["code"] == "both.stale"
    assert not pair.laptop.spaces.exists(pair.space)
    assert pair.take(path=str(pair.laptop_repo)).status_code == 201
    pair.look_both()
    road = openwork.roadmap(pair.laptop, pair.space)
    assert (road["checks"], road["setup"], road["agents"]) == ([], [], [])
    openwork.change(pair.desk, pair.space, {"checks": ["another"]})
    pair.look_both()
    assert openwork.roadmap(pair.laptop, pair.space)["checks"] == []


def test_a_folder_is_found_by_its_first_commit_and_another_project_is_refused(pair: Pair) -> None:
    near = pair.laptop.spaces.create({"name": "Near"})["id"]
    beside = pair.laptop_repo.parent / "other"
    beside.mkdir()
    git(beside, "init", "-q", "-b", "main")
    (beside / "b.txt").write_text("b", encoding="utf-8")
    git(beside, "add", "-A")
    git(beside, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "another first")
    openwork.point_at(pair.laptop, near, beside)
    pair.offer()
    [offer] = pair.lap.get("/both/offers?look=1").json()["offers"]
    assert [Path(p) for p in offer["found"]] == [pair.laptop_repo]
    wrong = pair.take(path=str(beside))
    assert wrong.json()["reason_code"]["code"] == "both.other_repo"
    assert not pair.laptop.spaces.exists(pair.space)
    assert pair.take().status_code == 201  # without a folder for now
    pair.look_both()
    assert openwork.folder_of(pair.laptop, pair.space) is None
    assert pair.lap.get(f"/spaces/{pair.space}/both").json()["folder_missing"] is True
    assert "folder_missing" not in pair.d.get(f"/spaces/{pair.space}/both").json()
    named = pair.lap.post(f"/spaces/{pair.space}/both/folder", json={"path": str(pair.laptop_repo)})
    assert named.status_code == 200, named.text
    assert openwork.folder_of(pair.laptop, pair.space) == pair.laptop_repo.resolve()


def test_a_no_is_told_and_the_project_can_be_offered_again(pair: Pair) -> None:
    pair.offer()
    said = pair.lap.post(f"/both/offers/{pair.space}/decline", json={"device": pair.id(pair.desk)})
    assert said.json() == {"offers": []}
    assert pair.states_of_desk() == "declined"
    pair.look_both()
    assert pair.lap.get("/both/offers").json() == {"offers": []}
    assert pair.offer()["name"] == "The game"


def test_one_is_in_charge_and_the_other_can_take_over(pair: Pair) -> None:
    assert pair.desk.both.acts(pair.space)  # it is only here
    pair.together()
    assert (pair.desk.both.acts(pair.space), pair.laptop.both.acts(pair.space)) == (True, False)
    view = pair.lap.post(f"/spaces/{pair.space}/both/charge").json()
    assert view["charge"] == view["here"] == pair.id(pair.laptop)
    pair.look_both()
    assert (pair.desk.both.acts(pair.space), pair.laptop.both.acts(pair.space)) == (False, True)


def test_one_that_starts_again_hears_first_who_took_over(pair: Pair) -> None:
    pair.together()
    pair.lap.post(f"/spaces/{pair.space}/both/charge")
    pair.desk.both._settled.clear()  # Athena on the desk starts again, still in charge as far as she knows
    pair.desk.store.run("UPDATE both_projects SET charge = ?", (pair.id(pair.desk),))
    assert not pair.desk.both.acts(pair.space)


def test_one_whose_other_is_away_acts_once_it_has_looked(pair: Pair) -> None:
    pair.together()
    pair.desk.both._settled.clear()
    pair.peers(pair.laptop).close()
    assert not pair.desk.both.acts(pair.space)
    pair.desk.both.look_all()
    assert pair.states_of_desk() == "away"
    assert pair.desk.both.acts(pair.space)


def test_kept_only_here_both_keep_their_copy_and_come_together_again(pair: Pair) -> None:
    pair.together()
    view = pair.d.delete(f"/spaces/{pair.space}/both").json()
    assert (view["on"], view["devices"]) == (False, [])
    pair.look_both()
    assert pair.states_of_laptop() == "ended"
    assert pair.laptop.spaces.exists(pair.space) and pair.laptop.both.acts(pair.space)
    pair.desk.spaces.update(pair.space, {"brief": "Changed alone"})
    pair.lap.delete(f"/spaces/{pair.space}/both")
    offer = pair.offer()
    assert pair.take(way=offer["digest"]).status_code == 201
    pair.look_both()
    assert pair.states() == ("in_step", "in_step")
    assert openwork.folder_of(pair.laptop, pair.space) == pair.laptop_repo.resolve()


def test_erased_on_one_it_stays_on_the_other(pair: Pair) -> None:
    pair.together()
    pair.desk.spaces.erase(pair.space)
    pair.look_both()
    assert pair.laptop.spaces.exists(pair.space)
    assert pair.states_of_laptop() == "ended"
    assert not pair.desk.spaces.exists(pair.space)


def test_nothing_is_read_of_a_project_that_was_not_offered(pair: Pair) -> None:
    items = pair.ask(pair.laptop, "POST", "/peer/both/items", {"space_id": pair.space, "since": 0})
    unknown = pair.ask(pair.laptop, "POST", "/peer/both/items", {"space_id": "spc_000000000000", "since": 0})
    assert (items.status, items.body) == (unknown.status, unknown.body) == (404, items.body)
    assert pair.ask(pair.laptop, "GET", f"/peer/both/file?space={pair.space}&sha=x").status == 404
    assert pair.ask(pair.laptop, "GET", "/peer/both").body["projects"] == []


def test_a_computer_without_the_grant_reads_nothing(pair: Pair) -> None:
    pair.together()
    pair.peers(pair.desk).registry.admit(
        pair.id(pair.laptop), name="Laptop", kind="pc", grants=["chat"], token="t-Laptop", expires_days=None
    )
    assert (
        pair.ask(pair.laptop, "POST", "/peer/both/items", {"space_id": pair.space, "since": 0}).status == 403
    )
    pair.laptop.both.look_all()
    assert pair.states_of_laptop() == "refused"
    view = pair.d.get(f"/spaces/{pair.space}/both").json()
    assert view["on"]


def test_the_window_alone_offers_and_takes(pair: Pair) -> None:
    bare = TestClient(create_app(pair.desk, TOKEN))
    for method, path in (("POST", f"/spaces/{pair.space}/both"), ("POST", f"/both/offers/{pair.space}/take")):
        assert bare.request(method, path, json={"device": pair.id(pair.laptop)}).status_code in (401, 403)


def test_a_no_that_did_not_arrive_leaves_the_offer(pair: Pair) -> None:
    pair.offer()
    pair.peers(pair.desk).close()
    said = pair.lap.post(f"/both/offers/{pair.space}/decline", json={"device": pair.id(pair.desk)})
    assert said.json()["reason_code"]["code"] == "both.not_reached"
    assert len(pair.lap.get("/both/offers").json()["offers"]) == 1


def test_the_windows_hear_when_it_is_known_what_the_other_one_reads(pair: Pair) -> None:
    heard: list[Any] = []
    pair.desk.events.listen(heard.append)
    pair.desk.both.look_all()
    assert {"type": "both_changed"} in heard
    heard.clear()
    pair.desk.both.look_all()
    assert heard == []


def test_a_copy_that_comes_back_gives_way_to_the_one_it_is_taken_from(pair: Pair) -> None:
    pair.together()
    pair.d.delete(f"/spaces/{pair.space}/both")  # heard on the laptop, where nobody has to end it too
    pair.laptop.spaces.update(pair.space, {"brief": "Old words on the laptop"})
    pair.laptop.memory.add(pair.space, "Only the laptop knows this")
    pair.desk.spaces.update(pair.space, {"brief": "What the desk says now"})
    pair.offer()
    assert pair.take().status_code == 201
    pair.look_both()
    assert pair.states() == ("in_step", "in_step")
    for daemon in (pair.desk, pair.laptop):
        assert daemon.spaces.get(pair.space)["brief"] == "What the desk says now"
        assert pair.facts(daemon) == ["Only the laptop knows this"]
    kept = [one["text"] for one in pair.lap.get(f"/spaces/{pair.space}/both/kept").json()["kept"]]
    assert "Old words on the laptop" in kept


def test_a_close_that_was_cut_off_ends_it(pair: Pair) -> None:
    pair.together()
    pair.desk.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (pair.space,))
    pair.desk.both._scan_all()
    assert not pair.desk.both.is_on(pair.space)
    assert pair.states_of_laptop() == "ended"
    assert pair.laptop.spaces.phase(pair.space) == "active"


def test_without_other_devices_nobody_acts_unasked(pair: Pair) -> None:
    pair.together()
    alone = Both()
    alone.bind(pair.desk)
    assert not alone.acts(pair.space)
    assert alone.acts(pair.desk.spaces.create({"name": "Only here"})["id"])


def test_a_fact_that_is_cores_now_stays_with_the_project_on_the_other(pair: Pair) -> None:
    pair.together()
    fact = pair.desk.memory.add(pair.space, "The game is called Poof")
    pair.look_both()
    pair.desk.memory.make_core(pair.space, fact["id"])
    pair.look_both()
    assert pair.facts(pair.laptop) == ["The game is called Poof"]
    assert pair.states() == ("in_step", "in_step")


def test_one_that_gets_in_step_tells_the_other(pair: Pair) -> None:
    pair.together()
    pair.desk.store.run("UPDATE both_devices SET state = 'catching_up'")
    pair.laptop.store.run("UPDATE both_devices SET state = 'catching_up'")
    pair.desk.both.pull(pair.space, pair.id(pair.laptop))
    assert pair.states() == ("in_step", "catching_up")
    pair.laptop.both._looks()  # what its loop does next, without waiting for its regular look
    assert pair.states() == ("in_step", "in_step")
    pair.desk.both._looks()
    assert pair.desk.both._asked == pair.laptop.both._asked == set()
