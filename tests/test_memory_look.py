"""A memory of any size is found by words and by the day it was kept, and read a page at a time."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import recall_terms
from athena.app import Daemon


def ask(client: TestClient, space: str = "core", **asked: Any) -> Any:
    answer = client.get(f"/spaces/{space}/memory", params=asked)
    assert answer.status_code == 200, answer.text
    return answer.json()


def lines(page: Any) -> list[str]:
    return [r["line"] for r in page["rows"]]


def test_pages_join_into_every_fact(client: TestClient, daemon: Daemon) -> None:
    for i in range(7):
        daemon.memory.write_fact("", f"fact {i}")
    found: list[str] = []
    before: dict[str, str] = {}
    while rows := ask(client, kind="fact", limit=3, **before)["rows"]:
        found += [r["line"] for r in rows]
        before = {"before": rows[-1]["id"]}
    assert found == [f"fact {i}" for i in reversed(range(7))]
    assert ask(client, kind="fact", limit=3, **before)["total"] == 7
    assert client.get("/spaces/core/memory?before=mem_nope").status_code == 404


@pytest.mark.parametrize("fts", [True, False])
def test_every_word_asked_for_is_in_what_is_found(client: TestClient, daemon: Daemon, fts: bool) -> None:
    if not fts:
        daemon.store.fts = False
    daemon.memory.write_fact("", "The dentist is on Friday at eleven")
    daemon.memory.write_fact("", "The dentist sends a bill in May")
    daemon.memory.write_fact("", "مَوْعِد الطبيب يوم الجمعة")
    assert lines(ask(client, q="dentist fri")) == ["The dentist is on Friday at eleven"]
    assert ask(client, q="dent")["total"] == 2
    assert ask(client, q="dentist Sunday")["rows"] == []
    assert lines(ask(client, q="موعد الجمعة")) == ["مَوْعِد الطبيب يوم الجمعة"]
    assert ask(client, q='"dentist" OR (')["total"] == 2  # nothing typed is read as a query of the index
    assert ask(client, q="%")["total"] == 0


def test_a_word_too_common_for_the_index_is_read_as_it_is_typed(client: TestClient, daemon: Daemon) -> None:
    daemon.memory.write_fact("", "Tea after noon")
    assert not recall_terms.terms("a")
    assert ask(client, q="a")["total"] == 1 and ask(client, q="z")["total"] == 0


def test_every_project_at_once_and_one_day_of_it(client: TestClient, daemon: Daemon) -> None:
    a = client.post("/spaces", json={"name": "A"}).json()["id"]
    b = client.post("/spaces", json={"name": "B"}).json()["id"]
    for space, words, at in (
        ("", "core", "2026-05-01T10:00:00Z"),
        (a, "of a", "2026-05-02T10:00:00Z"),
        (b, "of b", "2026-05-03T10:00:00Z"),
    ):
        row = daemon.memory.write_fact(space, words)
        daemon.store.run("UPDATE memory SET created = ? WHERE id = ?", (at, row["id"]))
    every = ask(client, everywhere=1)
    assert lines(every) == ["of b", "of a", "core"] and [r["space_id"] for r in every["rows"]] == [b, a, ""]
    assert "standing" not in every and "room" not in every
    day = {"since": "2026-05-02T00:00:00Z", "until": "2026-05-03T00:00:00Z"}
    assert lines(ask(client, everywhere=1, **day)) == ["of a"]
    assert ask(client, a, **day)["total"] == 1 and ask(client, b, **day)["total"] == 0
    for bad in ("since=yesterday", "everywhere=2"):
        assert client.get(f"/spaces/core/memory?{bad}").status_code == 400


def test_pages_follow_the_day_of_a_fact_also_when_an_older_one_was_kept_later(
    client: TestClient, daemon: Daemon
) -> None:
    # she tidies: a fact out of an old talk is written today and stands at its day (ADR 0180)
    for words, day in (("third", 3), ("fourth", 4), ("first", 1), ("second", 2)):
        row = daemon.memory.write_fact("", words)
        daemon.store.run(
            "UPDATE memory SET created = ? WHERE id = ?", (f"2026-05-0{day}T10:00:00Z", row["id"])
        )
    seen: list[str] = []
    more: dict[str, str] = {}
    for _ in range(4):
        page = ask(client, kind="fact", limit=1, **more)
        seen += lines(page)
        more = {"before": page["rows"][-1]["id"]}
    assert seen == ["fourth", "third", "second", "first"] and not ask(client, kind="fact", **more)["rows"]
