"""Rules shown before they bite (`GET /spaces/{id}/rules`): one generated list of every rule that holds
in a project. Each source appears when its state is set and adds nothing when it is not (nothing is
invented): the phase, the action catalogue's signatures, the twin (its state, each channel's level and
limit, its rules on who and what, its never lines), an outside agent and its signed limits, the
spending limits, local-only and core's memory."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from agents_kit import connect, project
from apps_fake import HttpApp
from athena import rulebook
from athena.app import Daemon
from athena.contracts import CATALOG, ROUTES, SpaceRule
from athena.rulebook import Held, TwinHeld, build
from missions_kit import THREAD, MissionEngine, MissionWorld, live_twin, use

GATED = {name for name, kind in CATALOG.items() if kind == "gated"}


def listed(client: TestClient, space_id: str) -> list[SpaceRule]:
    got = client.get(ROUTES["space_rules"].format(id=space_id))
    assert got.status_code == 200, got.text
    body = got.json()
    assert body["space_id"] == ("" if space_id == "core" else space_id)
    return body["rules"]  # type: ignore[no-any-return]


def of(rules: list[SpaceRule], source: str) -> list[SpaceRule]:
    return [r for r in rules if r["source"] == source]


# --- the pure builder ---------------------------------------------------------------------------------


def test_every_signature_of_the_catalogue_has_its_words_and_nothing_else_does() -> None:
    assert set(rulebook.SIGNED) == GATED


def test_a_project_with_nothing_set_holds_the_signatures_and_its_memory_rule_only() -> None:
    rules = build(Held(space_id="sp_1"))
    assert [r["source"] for r in rules] == ["catalog"] * len(GATED) + ["core_recall"]
    assert {r["ref"] for r in of(rules, "catalog")} == GATED
    assert all(r["rule"] == "Waits for your signature." for r in of(rules, "catalog"))
    assert all(r["covers"] and r["rule"] and r["reason"] for r in rules)
    assert of(rules, "core_recall")[0]["ref"] == "on"


def test_core_holds_its_own_memory_rule() -> None:
    (memory,) = of(build(Held(space_id="")), "core_recall")
    assert memory["ref"] == "core" and "nothing of a project" in memory["rule"]


def test_the_builder_reads_only_its_snapshot() -> None:
    twin = TwinHeld(
        name="Ada", state="paused", channels=[], nevers=["Never quote a price"], paused_because=""
    )
    held = Held(
        space_id="sp_1",
        phase="closed",
        core_recall=False,
        local_only=True,
        caps={"month_usd": 20.0, "turn_usd": 0.5},
        twin=twin,
    )
    rules = build(held)
    assert build(held) == rules  # the same snapshot, the same list
    sources = [r["source"] for r in rules]
    assert sources[0] == "phase" and sources[-1] == "core_recall"
    assert [r["ref"] for r in of(rules, "spend")] == ["month_usd", "turn_usd"]
    assert "$20.00" in of(rules, "spend")[0]["rule"] and "$0.50" in of(rules, "spend")[1]["rule"]
    assert [r["rule"] for r in of(rules, "twin")] == ["Sends nothing on its own.", "Never quote a price"]
    assert of(rules, "local_only")[0]["ref"] == "local_only"
    assert of(rules, "core_recall")[0]["ref"] == "off"


# --- through the daemon -------------------------------------------------------------------------------


def test_a_fresh_project_lists_what_holds_and_invents_nothing(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Mix"})["id"]
    rules = listed(client, space)
    assert {r["source"] for r in rules} == {"catalog", "core_recall"}
    assert len(of(rules, "catalog")) == len(GATED)


def test_core_and_an_unknown_project(client: TestClient) -> None:
    rules = listed(client, "core")
    assert {r["source"] for r in rules} == {"catalog", "core_recall"}
    missing = client.get(ROUTES["space_rules"].format(id="sp_000000000000"))
    assert missing.status_code == 404 and missing.json()["error"] == "unknown_ref"


def test_the_phase_spend_local_only_and_core_recall_appear_when_set_and_go_when_cleared(
    client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "Mix"})["id"]
    client.post(f"/spaces/{space}/phase", json={"phase": "delivered"})
    client.post(f"/spaces/{space}/spend", json={"month_usd": 12.5})
    assert client.post("/settings/local-only", json={"local_only": True}).status_code == 200
    client.post(f"/spaces/{space}/core-recall", json={"on": False})
    rules = listed(client, space)
    assert [r["ref"] for r in of(rules, "phase")] == ["delivered"]
    assert [r["ref"] for r in of(rules, "spend")] == ["month_usd"]
    assert "$12.50" in of(rules, "spend")[0]["rule"]
    assert len(of(rules, "local_only")) == 1
    assert [r["ref"] for r in of(rules, "core_recall")] == ["off"]

    client.post(f"/spaces/{space}/spend", json={"month_usd": None})
    assert client.post("/settings/local-only", json={"local_only": False}).status_code == 200
    client.post(f"/spaces/{space}/core-recall", json={"on": True})
    client.post(f"/spaces/{space}/phase", json={"phase": "closed"})
    rules = listed(client, space)
    assert [r["ref"] for r in of(rules, "phase")] == ["closed"]
    assert not of(rules, "spend") and not of(rules, "local_only")
    assert [r["ref"] for r in of(rules, "core_recall")] == ["on"]


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def test_the_twins_levels_limits_rules_and_never_lines_appear(
    world: MissionWorld, engine: MissionEngine
) -> None:
    twin_id = live_twin(world, engine)  # Gmail: first messages Assist, replies Auto at 80; Notion Auto at 60
    world.post(twin_id, "twin_rules", {"channel": "gmail", "to": ["@vale.example"], "ask": ["money"]})
    world.post(twin_id, "twin_rules", {"channel": "gmail", "thread": THREAD, "topics": ["feature"]})
    detail = world.get(twin_id)
    space = detail["space_id"]
    rules = of(listed(world.client, space), "twin")
    by_ref = {r["ref"]: r for r in rules if r["ref"] != "never"}

    assert by_ref["gmail:first_message"]["rule"] == "You sign every message."
    replies = by_ref["gmail:reply"]["rule"]
    grant = next(c for c in detail["channels"] if c["kind"] == "gmail")["grant"]
    assert "at least 80% sure" in replies and f"{grant['left']} of {grant['sends']}" in replies
    assert "at least 60% sure" in by_ref["notion"]["rule"]
    assert by_ref["gmail:rule:*:to"]["rule"] == "Writes alone only to @vale.example."
    assert by_ref["gmail:rule:*:ask"]["rule"] == "Always brings to you: money."
    assert by_ref[f"gmail:rule:{THREAD}:topics"]["covers"] == f"Gmail, conversation {THREAD}"
    assert "state" not in by_ref  # it is live: nothing says it sends nothing

    nevers = [n["label"] for n in world.daemon.twins.sketch(twin_id)["nodes"] if n["slot"] == "never"]
    assert nevers and [r["rule"] for r in rules if r["ref"] == "never"] == nevers

    world.post(twin_id, "twin_pause")
    paused = of(listed(world.client, space), "twin")
    assert paused[0]["ref"] == "state" and paused[0]["rule"] == "Sends nothing on its own."
    assert paused[0]["reason"] == "It is paused: you paused it."


@pytest.fixture
def app() -> Iterator[HttpApp]:
    with HttpApp() as served:
        yield served


def test_an_agent_its_time_and_its_signed_limits_appear(
    client: TestClient, daemon: Daemon, app: HttpApp
) -> None:
    space = project(daemon, app.url)
    plain = connect(client, space, label="Reader")["lease"]
    limited = connect(
        client, space, label="Claude", ceiling={"tools": ["queue__erase"], "max_calls": 2, "minutes": 30}
    )["lease"]

    def agent_rules() -> dict[str, list[str]]:
        found: dict[str, list[str]] = {}
        for r in of(listed(client, space), "agent"):
            found.setdefault(r["ref"], []).append(r["rule"])
        return found

    rules = agent_rules()
    assert set(rules) == {plain["id"], limited["id"]}
    assert rules[plain["id"]][0].startswith("Its access ends at ")
    assert rules[plain["id"]][1] == "Every act that changes something waits for your signature."
    assert rules[limited["id"]][1] == "Every act that changes something waits for your signature."  # unsigned

    card = daemon.gate.get(limited["ceiling"]["card_id"])
    assert client.post(f"/decisions/{card['id']}", json={"verdict": "approve"}).status_code == 200
    signed = agent_rules()[limited["id"]][1]
    assert signed.startswith("Without asking: up to 2 calls of queue__erase until ") and "0 used" in signed

    client.delete(f"/spaces/{space}/agents/{plain['id']}")  # ended: its rules go
    assert set(agent_rules()) == {limited["id"]}


def body_keys(rule: dict[str, Any]) -> set[str]:
    return set(rule)


def test_every_rule_carries_its_source_covers_rule_and_reason(
    world: MissionWorld, engine: MissionEngine
) -> None:
    twin_id = live_twin(world, engine)
    space = world.get(twin_id)["space_id"]
    for rule in listed(world.client, space):
        assert (
            {"source", "covers", "rule", "reason"}
            <= body_keys(dict(rule))
            <= {
                "source",
                "covers",
                "rule",
                "reason",
                "ref",
            }
        )
        assert all(isinstance(rule[k], str) and rule[k] for k in ("covers", "rule", "reason"))  # type: ignore[literal-required]


def test_keeping_a_record_that_waits_for_a_signature_is_listed() -> None:
    def records(*kinds: Any) -> list[SpaceRule]:
        return [r for r in build(Held(space_id="sp_1", kinds=list(kinds))) if r.get("ref") == "record_put"]

    (rule,) = records("request", "creator", "stat")
    assert rule["covers"] == "Keeping a record Athena proposes"
    assert rule["rule"] == (
        "Waits for your signature. A creator she finds is kept at once, and a routine also keeps readings."
    )
    assert records("request")[0]["rule"] == "Waits for your signature."
    assert records() == [] and records("creator", "track") == []


def test_the_projects_kinds_reach_the_rules(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Desk"})["id"]
    daemon.records.set_kinds(space, {"kinds": ["request"]})
    assert [r for r in listed(client, space) if r.get("ref") == "record_put"]
