"""Forget and correct, all the way: a fact forgotten can take its exchange with it, a new fact can take
an old one's place (the person at once, she only by a signed card), her lines say when each memory was
kept, and a delivery drops every exchange the person was told of."""

from __future__ import annotations

import re
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import turn
from athena.app import Daemon
from athena.contracts import REVIEW_EPISODES, ROUTES, Card
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.memory import Source

REVIEW = ROUTES["space_review"]


def _taught(daemon: Daemon, space: str = "", turn_id: str = "turn_1") -> tuple[str, str]:
    """A fact and the exchange it came from."""
    source = Source(turn_id=turn_id)
    said = daemon.memory.append_episode(space, "Person: the gate code is 4411\nAthena: Kept.", source=source)
    fact = daemon.memory.write_fact(space, "The gate code is 4411", source=source)
    return fact["id"], said["id"]


def _held(daemon: Daemon) -> set[str]:
    return {r["id"] for r in daemon.store.query("SELECT id FROM memory")}


def _url(space: str, mem_id: str) -> str:
    return f"/spaces/{space or 'core'}/memory/{mem_id}"


def test_a_fact_offers_the_exchange_it_came_from(daemon: Daemon, client: TestClient) -> None:
    fact, said = _taught(daemon)
    assert client.get(_url("", fact)).json()["exchange"]["id"] == said
    assert "exchange" not in client.get(_url("", said)).json()
    alone = daemon.memory.add("", "Told by hand")
    assert "exchange" not in client.get(_url("", alone["id"])).json()
    space = daemon.spaces.create({"name": "Gate"})["id"]
    moved = daemon.memory.move("", fact, space)  # the exchange stays in core
    assert "exchange" not in client.get(_url(space, moved["id"])).json()


def test_forgetting_takes_the_exchange_only_when_asked_and_each_comes_back_by_itself(
    daemon: Daemon, client: TestClient
) -> None:
    fact, said = _taught(daemon)
    plain = client.delete(_url("", fact)).json()
    assert "exchange" not in plain and _held(daemon) == {said}
    daemon.memory.restore("", fact)
    both = client.delete(_url("", fact) + "?exchange=1").json()
    assert both["exchange"] == said and _held(daemon) == set()
    assert {r["id"] for r in daemon.memory.forgotten("")} == {fact, said}
    assert daemon.memory.recall("", "gate code") == []
    daemon.memory.restore("", fact)
    assert _held(daemon) == {fact}
    daemon.memory.restore("", said)
    assert _held(daemon) == {fact, said}
    assert client.delete(_url("", fact) + "?exchange=yes").status_code == 400
    assert _held(daemon) == {fact, said}


def test_the_person_puts_a_new_fact_in_an_old_ones_place(daemon: Daemon, client: TestClient) -> None:
    old = daemon.memory.write_fact("", "The gate code is 4411")
    made = client.post("/spaces/core/memory", json={"text": "The gate code is 9020", "replaces": old["id"]})
    assert made.status_code == 201
    assert _held(daemon) == {made.json()["id"]}
    assert [r["id"] for r in daemon.memory.forgotten("")] == [old["id"]]
    marks = daemon.store.query("SELECT id, why FROM memory_marks")
    assert [(m["id"], m["why"]) for m in marks] == [(old["id"], "corrected")]


def test_a_replacement_names_a_fact_of_the_same_space_or_nothing_changes(
    daemon: Daemon, client: TestClient
) -> None:
    space = daemon.spaces.create({"name": "Gate"})["id"]
    theirs = daemon.memory.write_fact(space, "Theirs")["id"]
    fact, said = _taught(daemon)
    before = _held(daemon)
    for target, status in ((theirs, 404), (said, 400), ("mem_000000000000", 404), (7, 400)):
        refused = client.post("/spaces/core/memory", json={"text": "New", "replaces": target})
        assert refused.status_code == status, target
    assert client.post(f"/spaces/{space}/memory", json={"text": "N", "replaces": fact}).status_code == 404
    assert _held(daemon) == before


def _ask(daemon: Daemon, space: str, text: str, replaces: str) -> Any:
    """From no running turn of hers, so what it asks waits for a signature (ADR 0064)."""
    return turn.dispatch(daemon, space, ToolCall("c1", "remember", {"text": text, "replaces": replaces}))


def _sign(daemon: Daemon, card: Card) -> str:
    return turn.execute(daemon, card)


def test_a_replacement_asked_for_out_of_sight_waits_for_a_signature_that_names_both(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Gate"})["id"]
    old = daemon.memory.write_fact(space, "The gate code is 4411")["id"]
    with_turn = Source(turn_id="turn_9")
    done = turn.dispatch(
        daemon,
        space,
        ToolCall("c1", "remember", {"text": "The gate code is 9020", "replaces": old}),
        source=with_turn,
    )
    assert done.card is not None and _held(daemon) == {old}
    assert "4411" in done.card["label"] and "9020" in done.card["label"]
    assert "Nothing is kept yet" in done.result
    assert _sign(daemon, done.card) == "Replaced."
    rows = daemon.memory.page(space, "fact", 10)["rows"]
    assert [r["line"] for r in rows] == ["The gate code is 9020"]
    assert rows[0]["card_id"] == done.card["id"]
    assert rows[0]["was"]["line"] == "The gate code is 4411"
    assert daemon.memory.forgotten(space) == []


def test_a_replacement_out_of_her_view_is_refused_as_forget_refuses_it(daemon: Daemon) -> None:
    mine = daemon.spaces.create({"name": "Gate"})["id"]
    other = daemon.spaces.create({"name": "Attic"})["id"]
    theirs = daemon.memory.write_fact(other, "Theirs")["id"]
    core_said = _taught(daemon)[1]
    for target in (theirs, core_said, "mem_000000000000"):
        forgot = turn.dispatch(daemon, mine, ToolCall("c0", "forget", {"id": target}))
        done = _ask(daemon, mine, "New", target)
        assert done.refused and done.card is None and done.result == forgot.result


def test_she_replaces_only_a_fact_of_the_space_she_is_in(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Gate"})["id"]
    core_fact, _ = _taught(daemon)
    own = daemon.memory.append_episode(space, "Person: a\nAthena: b")["id"]
    for target in (core_fact, own):
        done = _ask(daemon, space, "New", target)
        assert done.refused and done.card is None
    assert not daemon.store.query("SELECT 1 FROM cards")


def test_a_card_whose_old_words_changed_replaces_nothing(daemon: Daemon) -> None:
    old = daemon.memory.write_fact("", "The gate code is 4411")["id"]
    done = _ask(daemon, "", "The gate code is 9020", old)
    daemon.memory.edit("", old, "The gate code is 7000")
    with pytest.raises(ApiError):
        _sign(daemon, done.card)
    assert _held(daemon) == {old}


def test_a_card_whose_old_fact_is_already_gone_keeps_the_new_one(daemon: Daemon) -> None:
    old = daemon.memory.write_fact("", "The gate code is 4411")["id"]
    done = _ask(daemon, "", "The gate code is 9020", old)
    daemon.memory.delete("", old)
    _sign(daemon, done.card)
    assert [r["line"] for r in daemon.memory.page("", "fact", 5)["rows"]] == ["The gate code is 9020"]


def test_her_lines_say_when_each_was_kept_and_that_the_newer_holds(daemon: Daemon) -> None:
    old = daemon.memory.write_fact("", "The gate code is 4411")["id"]
    daemon.store.run("UPDATE memory SET created = '2026-01-05T10:00:00Z' WHERE id = ?", (old,))
    daemon.conversation.append("", "person", "gate code")
    frame = str(turn._messages(daemon, "", "gate code")[0]["content"])
    assert f"- [{old}] (kept 2026-01-05) The gate code is 4411" in frame
    assert len(re.findall("the newer one holds", frame)) == 1
    daemon.memory.edit("", old, "The gate code is 4412")  # the words are from the day they were changed
    found = turn.dispatch(daemon, "", ToolCall("c", "recall", {"query": "gate code"})).result
    assert "(kept 2026-01-05)" not in found and re.search(r"\(kept \d{4}-\d\d-\d\d\) The gate", found)


def _delivered(daemon: Daemon, client: TestClient, exchanges: int) -> str:
    space = str(daemon.spaces.create({"name": "Album"})["id"])
    for i in range(exchanges):
        daemon.memory.append_episode(space, f"Person: {i}\nAthena: {i}")
    assert client.post(f"/spaces/{space}/phase", json={"phase": "delivered"}).status_code == 200
    return space


def test_delivery_drops_every_exchange_the_person_was_told_of(daemon: Daemon, client: TestClient) -> None:
    n = REVIEW_EPISODES + 7
    space = _delivered(daemon, client, n)
    review = client.get(REVIEW.format(id=space)).json()
    listed = [i for i in review["items"] if i["memory"]["kind"] == "episode"]
    assert review["episodes"] == n and len(listed) == REVIEW_EPISODES
    body = {
        "drop": [i["memory"]["id"] for i in listed],
        "revs": {i["memory"]["id"]: i["rev"] for i in listed},
        "drop_exchanges": n,
    }
    done = client.post(REVIEW.format(id=space), json=body)
    assert done.status_code == 200, done.text
    assert len(done.json()["dropped"]) == n
    assert daemon.memory.counts(space)["episodes"] == 0


def test_delivery_refuses_another_number_of_exchanges(daemon: Daemon, client: TestClient) -> None:
    space = _delivered(daemon, client, 3)
    daemon.memory.append_episode(space, "Person: late\nAthena: late")
    refused = client.post(REVIEW.format(id=space), json={"drop_exchanges": 3})
    assert refused.status_code == 409 and refused.json()["error"] == "review_stale"
    assert refused.json()["review"]["episodes"] == 4
    for bad in (-1, "3", True):
        assert client.post(REVIEW.format(id=space), json={"drop_exchanges": bad}).status_code == 400
    assert daemon.memory.counts(space)["episodes"] == 4


def test_the_signature_after_delivery_drops_every_exchange_too(daemon: Daemon, client: TestClient) -> None:
    n = REVIEW_EPISODES + 7
    space = _delivered(daemon, client, n)
    url = ROUTES["space_develop"].format(id=space)
    rev = client.get(url).json()["rev"]
    signed = client.post(url, json={"path": "grow", "rev": rev, "drop_exchanges": n})
    assert signed.status_code == 200, signed.text
    assert len(signed.json()["kept"]["dropped"]) == n
    assert daemon.memory.counts(space)["episodes"] == 0
