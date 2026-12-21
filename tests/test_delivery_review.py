"""The review at delivery (`GET/POST /spaces/{id}/review`): what a delivered project would keep, each
memory with where it came from and a suggestion, the twin's keep-or-drop pattern; applying drops the
chosen rows into the trash, moves chosen facts to core (never an exchange, ADR 0038) and keeps the
rest. Every id is checked before anything changes. A call names the revision of the words reviewed
(ADR 0058): words changed since, or no revision, are refused with the current review, and the whole
decision applies in one transaction."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import REVIEW_EPISODES, ROUTES, MemoryRow
from athena.delivery import EPISODE_REASON, FACT_REASONS, FACT_UNKNOWN, suggest
from athena.memory import Source

URL = ROUTES["space_review"]


def row(kind: str, by: str | None = None) -> MemoryRow:
    out: dict[str, Any] = {
        "id": "mem_000000000001",
        "kind": kind,
        "line": "x",
        "created": "",
        "space_id": "s",
    }
    if by is not None:
        out["by"] = by
    return out  # type: ignore[return-value]


SUGGESTED: list[tuple[MemoryRow, str, str]] = [
    (row("fact", "person"), "keep", FACT_REASONS["person"]),
    (row("fact", "athena"), "keep", FACT_REASONS["athena"]),
    (row("fact", "agent"), "keep", FACT_REASONS["agent"]),
    (row("fact", "device"), "keep", FACT_REASONS["device"]),
    (row("fact", "twin"), "keep", FACT_REASONS["twin"]),
    (row("fact"), "keep", FACT_UNKNOWN),  # stored before provenance was kept
    (row("episode", "athena"), "drop", EPISODE_REASON),
    (row("episode"), "drop", EPISODE_REASON),
]


@pytest.mark.parametrize(("memory", "said", "why"), SUGGESTED)
def test_a_fact_is_suggested_kept_and_an_exchange_dropped(memory: MemoryRow, said: str, why: str) -> None:
    assert suggest(memory) == (said, why)


def delivered(daemon: Daemon, client: TestClient) -> str:
    space = str(daemon.spaces.create({"name": "Album"})["id"])
    assert client.post(f"/spaces/{space}/phase", json={"phase": "delivered"}).status_code == 200
    return space


def reviewed(client: TestClient, space: str) -> dict[str, str]:
    """Each listed memory's revision, as the person's window holds it after reading the review."""
    items = client.get(URL.format(id=space)).json()["items"]
    return {i["memory"]["id"]: i["rev"] for i in items}


def test_the_review_waits_for_the_delivery(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Album"})["id"]
    for method in ("get", "post"):
        refused = getattr(client, method)(URL.format(id=space), **({"json": {}} if method == "post" else {}))
        assert refused.status_code == 400 and "deliver the project first" in refused.json()["reason"]
    assert client.get(URL.format(id="core")).status_code == 400
    assert client.get(URL.format(id="spc_000000000000")).status_code == 404


def test_the_review_lists_the_facts_then_the_newest_exchanges_with_where_they_came_from(
    client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "Album"})["id"]
    mine = daemon.memory.add(space, "The master goes to Lumen by Friday")
    noted = daemon.memory.write_fact(space, "Lumen prefers WAV", source=Source(by="athena", turn_id="turn_1"))
    said = [
        daemon.memory.append_episode(space, f"Person: take {n}\nAthena: ok")
        for n in range(REVIEW_EPISODES + 3)
    ]
    daemon.memory.add("", "A core fact is not this project's")
    client.post(f"/spaces/{space}/phase", json={"phase": "delivered"})
    client.post("/settings/memory", json={"episode_days": 90})

    got = client.get(URL.format(id=space)).json()
    assert (got["space_id"], got["facts"], got["episodes"], got["episode_days"]) == (
        space,
        2,
        REVIEW_EPISODES + 3,
        90,
    )
    ids = [i["memory"]["id"] for i in got["items"]]
    newest = [e["id"] for e in reversed(said)][:REVIEW_EPISODES]
    assert ids == [noted["id"], mine["id"], *newest]
    first = got["items"][0]
    assert first["memory"]["by"] == "athena" and first["memory"]["turn_id"] == "turn_1"
    assert (first["suggest"], first["reason"]) == ("keep", FACT_REASONS["athena"])
    assert {i["suggest"] for i in got["items"][2:]} == {"drop"}
    client.post("/settings/memory", json={"episode_days": None})
    assert "episode_days" not in client.get(URL.format(id=space)).json()


def test_applying_drops_the_chosen_moves_facts_to_core_and_keeps_the_rest(
    client: TestClient, daemon: Daemon
) -> None:
    space = delivered(daemon, client)
    keep = daemon.memory.add(space, "Mastering at -14 LUFS")
    general = daemon.memory.add(space, "The person signs contracts on paper")
    gone = daemon.memory.add(space, "The draft fee was 400")
    talk = daemon.memory.append_episode(space, "Person: the fee?\nAthena: 400")

    revs = reviewed(client, space)
    r = client.post(
        URL.format(id=space), json={"drop": [gone["id"], talk["id"]], "core": [general["id"]], "revs": revs}
    )
    assert r.status_code == 200, r.text
    applied = r.json()
    assert applied["dropped"] == [gone["id"], talk["id"]] and applied["made_core"] == [general["id"]]
    assert [i["memory"]["id"] for i in applied["review"]["items"]] == [keep["id"]]
    assert daemon.memory.get(general["id"])["space_id"] == ""  # in core now
    assert daemon.memory.get(keep["id"])["space_id"] == space
    # dropped into the trash: restorable for a day (ADR 0039)
    forgotten = client.get(f"/spaces/{space}/forgotten").json()
    assert {f["id"] for f in (forgotten if isinstance(forgotten, list) else forgotten["rows"])} == {
        gone["id"],
        talk["id"],
    }
    assert client.post(f"/spaces/{space}/forgotten/{gone['id']}/restore").status_code == 200


BAD: list[tuple[str, int, str]] = [
    ("both", 400, "not both"),
    ("episode to core", 400, "only a fact goes to core"),
    ("another project's", 404, "no such memory in this project"),
    ("a core fact", 404, "no such memory in this project"),
    ("unknown", 404, "no such memory in this project"),
    ("not a list", 400, "list of memory ids"),
]


@pytest.mark.parametrize(("case", "status", "said"), BAD)
def test_a_call_that_does_not_read_changes_nothing(
    client: TestClient, daemon: Daemon, case: str, status: int, said: str
) -> None:
    space = delivered(daemon, client)
    other = daemon.spaces.create({"name": "Other"})["id"]
    fact = daemon.memory.add(space, "Keep me")
    talk = daemon.memory.append_episode(space, "Person: hi\nAthena: hello")
    theirs = daemon.memory.add(other, "Not yours")
    core = daemon.memory.add("", "Core's own")
    bodies: dict[str, dict[str, Any]] = {
        "both": {"drop": [fact["id"]], "core": [fact["id"]]},
        "episode to core": {"drop": [fact["id"]], "core": [talk["id"]]},
        "another project's": {"drop": [fact["id"], theirs["id"]]},
        "a core fact": {"drop": [fact["id"]], "core": [core["id"]]},
        "unknown": {"drop": [fact["id"], "mem_000000000000"]},
        "not a list": {"drop": fact["id"]},
    }
    refused = client.post(URL.format(id=space), json=bodies[case])
    assert refused.status_code == status and said in refused.json()["reason"]
    assert daemon.memory.get(fact["id"])["space_id"] == space  # nothing was dropped first
    assert daemon.memory.get(talk["id"])["space_id"] == space
    assert daemon.memory.get(theirs["id"])["space_id"] == other


def test_a_closed_project_can_still_be_reviewed_and_a_grown_one_cannot(
    client: TestClient, daemon: Daemon
) -> None:
    space = delivered(daemon, client)
    fact = daemon.memory.add(space, "Keep me")
    assert client.post(f"/spaces/{space}/phase", json={"phase": "closed"}).status_code == 200
    revs = reviewed(client, space)
    assert client.post(URL.format(id=space), json={"core": [fact["id"]], "revs": revs}).status_code == 200
    grown = delivered(daemon, client)
    client.post(f"/spaces/{grown}/phase", json={"phase": "active"})
    assert client.get(URL.format(id=grown)).status_code == 400


def test_each_item_carries_the_revision_of_its_words(client: TestClient, daemon: Daemon) -> None:
    space = delivered(daemon, client)
    fact = daemon.memory.add(space, "Mastering at -14 LUFS")
    first = reviewed(client, space)[fact["id"]]
    assert len(first) == 16 and int(first, 16) >= 0
    daemon.memory.edit(space, fact["id"], "Mastering at -14 LUFS")  # the same words: nothing changed
    assert reviewed(client, space)[fact["id"]] == first
    daemon.memory.edit(space, fact["id"], "Mastering at -9 LUFS")
    assert reviewed(client, space)[fact["id"]] != first


def test_a_call_on_words_changed_since_the_review_is_refused_with_the_current_review(
    client: TestClient, daemon: Daemon
) -> None:
    space = delivered(daemon, client)
    fact = daemon.memory.add(space, "Mastering at -14 LUFS")
    other = daemon.memory.add(space, "Lumen prefers WAV")
    revs = reviewed(client, space)
    daemon.memory.edit(space, fact["id"], "The client's home address is 12 Elm Street")  # after the review

    refused = client.post(URL.format(id=space), json={"core": [fact["id"], other["id"]], "revs": revs})
    assert refused.status_code == 409
    said = refused.json()
    assert said["error"] == "review_stale" and said["stale"] == [fact["id"]]
    assert "changed since you reviewed" in said["reason"]
    now = {i["memory"]["id"]: i for i in said["review"]["items"]}
    assert now[fact["id"]]["memory"]["line"] == "The client's home address is 12 Elm Street"
    assert now[fact["id"]]["rev"] != revs[fact["id"]]
    assert daemon.memory.get(fact["id"])["space_id"] == space  # nothing went to core,
    assert daemon.memory.get(other["id"])["space_id"] == space  # not even the call that was current

    again = client.post(
        URL.format(id=space), json={"core": [fact["id"], other["id"]], "revs": reviewed(client, space)}
    )
    assert again.status_code == 200 and again.json()["made_core"] == [fact["id"], other["id"]]


def test_a_call_without_its_revision_is_refused_with_the_current_review(
    client: TestClient, daemon: Daemon
) -> None:
    space = delivered(daemon, client)
    fact = daemon.memory.add(space, "Mastering at -14 LUFS")
    for body in ({"drop": [fact["id"]]}, {"drop": [fact["id"]], "revs": {}}):
        refused = client.post(URL.format(id=space), json=body)  # an older window sends no revision
        assert refused.status_code == 409 and refused.json()["stale"] == [fact["id"]]
        assert "read the review again" in refused.json()["reason"]
        assert [i["memory"]["id"] for i in refused.json()["review"]["items"]] == [fact["id"]]
    assert daemon.memory.get(fact["id"])["space_id"] == space
    assert client.post(URL.format(id=space), json={}).status_code == 200  # calling nothing needs none


@pytest.mark.parametrize("revs", ["not an object", {"mem_000000000001": 4}, ["mem_000000000001"]])
def test_revisions_that_do_not_read_are_refused(client: TestClient, daemon: Daemon, revs: Any) -> None:
    space = delivered(daemon, client)
    fact = daemon.memory.add(space, "Keep me")
    refused = client.post(URL.format(id=space), json={"drop": [fact["id"]], "revs": revs})
    assert refused.status_code == 400 and "revs" in refused.json()["reason"]


def test_a_decision_cut_off_halfway_changes_nothing(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = delivered(daemon, client)
    gone = daemon.memory.add(space, "The draft fee was 400")
    talk = daemon.memory.append_episode(space, "Person: the fee?\nAthena: 400")
    general = daemon.memory.add(space, "The person signs contracts on paper")
    revs = reviewed(client, space)

    def cut(*_args: Any) -> None:
        raise RuntimeError("cut off after the drops")

    monkeypatch.setattr(daemon.memory, "make_core", cut)
    with pytest.raises(RuntimeError):
        client.post(
            URL.format(id=space),
            json={"drop": [gone["id"], talk["id"]], "core": [general["id"]], "revs": revs},
        )
    for row in (gone, talk, general):
        assert daemon.memory.get(row["id"])["space_id"] == space  # every row where it was
    assert daemon.store.query("SELECT 1 FROM memory_trash") == []
    assert {r["id"] for r in daemon.memory.recall(space, "fee contracts")} >= {gone["id"], general["id"]}
