"""ADR NEXT-uk: a key that stands among words is caught, and ordinary words are not. The window reads the same
list of cases (`lumen/shell/keys/shape.test.ts`), so both sides call the same things a key."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES
from athena.keydesk import shapes
from keys_kit import MARK, MODEL, held_in
from links_kit import Engine, use

CASES: dict[str, Any] = json.loads(
    (Path(__file__).parents[1] / "apps/desktop/src/lumen/shell/keys/testing/shapes.json").read_text("utf-8")
)
WORDS = f"my key is {MODEL} thanks"


@pytest.mark.parametrize(("text", "provider", "kind"), CASES["keys"])
def test_a_key_is_seen_and_whose_it_is(text: str, provider: str, kind: str) -> None:
    assert shapes.of(text) == {"provider": provider, "kind": kind}


@pytest.mark.parametrize("text", CASES["words"])
def test_ordinary_words_are_no_key(text: str) -> None:
    assert shapes.of(text) is None


def test_a_long_text_is_read_in_no_time() -> None:
    """No text makes the search go back and forth: each of these is worst for one of the shapes."""
    for text in ("sk-" * 60_000, "sk-ant-" * 30_000, "sk-" + "a-" * 90_000, "LLM|" + "1" * 180_000):
        shapes.of(text)


def test_her_turn_never_begins_with_a_key(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine = use(monkeypatch, Engine())
    space = daemon.spaces.create({"name": "Studio"})["id"]
    for body in ({"text": WORDS}, {"text": WORDS, "space_id": space}):
        got = client.post("/run", json=body)
        assert got.status_code == 400 and got.json()["reason_code"]["code"] == "keys.in_words"
        assert MARK not in got.text and "/key-add" in got.json()["reason"]
    assert engine.prompts == [] and held_in(daemon) == []


@pytest.mark.parametrize("name", shapes.WORDS)
def test_nor_does_any_other_way_words_come_in(client: TestClient, daemon: Daemon, name: str) -> None:
    path = ROUTES[name]
    while "{" in path:
        path = path[: path.index("{")] + "x1" + path[path.index("}") + 1 :]
    got = client.request("PATCH" if name == "lab_idea" else "POST", path, json={"a": [{"b": WORDS}]})
    assert (
        got.status_code == 400
        and got.json()["reason_code"]["code"] == "keys.in_words"
        and MARK not in got.text
    )
    assert held_in(daemon) == []


def test_a_key_in_the_field_made_for_one_is_not_looked_at() -> None:
    shapes.refuse_body(json.dumps({"key": MODEL}).encode())
    assert not shapes.takes_words("POST", "/engine/key")
    assert not shapes.takes_words("POST", "/keys/model/anthropic")
    assert not shapes.takes_words("GET", "/needs")
