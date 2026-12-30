"""A long conversation is read a page at a time, back to its first word."""

from __future__ import annotations

from pathlib import Path

import pytest
from starlette.testclient import TestClient

from athena import routes_state
from athena.app import Daemon
from athena.server import create_app

TOKEN = "t"


@pytest.fixture
def daemon(tmp_path: Path) -> Daemon:
    return Daemon.open(tmp_path)


def _talk(daemon: Daemon, space_id: str, n: int) -> None:
    for i in range(1, n + 1):
        asked = daemon.conversation.append(space_id, "person", f"question {i}")
        daemon.conversation.append(space_id, "athena", f"answer {i}", answers=asked["id"])


def test_pages_join_into_the_whole_conversation(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = daemon.spaces.create({"name": "Taxes"})["id"]
    other = daemon.spaces.create({"name": "Garden"})["id"]
    _talk(daemon, space, 6)
    _talk(daemon, other, 3)
    monkeypatch.setattr(routes_state, "CONVERSATION_LIMIT", 5)
    client = TestClient(create_app(daemon, TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})

    texts: list[str] = []
    before: dict[str, str] = {}
    earlier = []
    while True:
        page = client.get("/conversation", params={"space_id": space, **before}).json()
        assert page["turns"][0]["role"] == "person", "a page begins with a question, never with its answer"
        texts = [t["text"] for t in page["turns"]] + texts
        earlier.append(page.get("earlier"))
        if "earlier" not in page:
            break
        before = {"before": page["turns"][0]["id"]}
    assert texts == [f"{what} {i}" for i in range(1, 7) for what in ("question", "answer")]
    assert earlier == [4, 2, None]


def test_a_short_conversation_is_one_page(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Taxes"})["id"]
    assert daemon.conversation.page(space, 5) == {"turns": []}
    _talk(daemon, space, 2)
    assert "earlier" not in daemon.conversation.page(space, 4)


def test_a_page_before_no_turn_of_this_conversation_is_refused(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Taxes"})["id"]
    other = daemon.spaces.create({"name": "Garden"})["id"]
    _talk(daemon, other, 1)
    client = TestClient(create_app(daemon, TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    for turn in ("turn_nothing", daemon.conversation.list(other)[0]["id"]):
        refused = client.get("/conversation", params={"space_id": space, "before": turn})
        assert refused.status_code == 404


def test_a_day_is_read_across_every_conversation(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = daemon.spaces.create({"name": "Taxes"})["id"]
    client = TestClient(create_app(daemon, TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})

    def talk(where: str, asked: str, given: str, words: str) -> None:
        q = daemon.conversation.append(where, "person", words)
        a = daemon.conversation.append(where, "athena", "re " + words, answers=q["id"])
        for turn, at in ((q, asked), (a, given)):
            daemon.store.run("UPDATE turns SET created = ? WHERE id = ?", (at, turn["id"]))

    talk(space, "2026-05-01T20:59:59Z", "2026-05-01T21:00:20Z", "late")
    talk("", "2026-05-01T21:00:00Z", "2026-05-01T21:00:09Z", "first")
    talk(space, "2026-05-02T20:59:58Z", "2026-05-02T21:03:00Z", "last")
    talk("", "2026-05-02T21:00:00Z", "2026-05-02T21:00:09Z", "next")
    day = {"since": "2026-05-01T23:00:00+02:00", "until": "2026-05-02T21:00:00Z"}

    everywhere = client.get("/conversation", params={**day, "everywhere": "1"}).json()
    assert [t["text"] for t in everywhere["turns"]] == ["first", "re first", "last", "re last"]
    assert "earlier" not in everywhere
    inside = client.get("/conversation", params={**day, "space_id": space}).json()["turns"]
    assert [t["text"] for t in inside] == ["last", "re last"]
    assert client.get("/conversation", params={**day, "until": "soon"}).status_code == 400
    assert client.get("/conversation", params={**day, "everywhere": "yes"}).status_code == 400

    monkeypatch.setattr(routes_state, "CONVERSATION_LIMIT", 3)
    cut = client.get("/conversation", params={**day, "everywhere": "1"}).json()
    assert [t["text"] for t in cut["turns"]] == ["last", "re last"] and cut["earlier"] == 1
