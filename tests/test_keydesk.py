"""ADR 0223: a key is checked at its provider's one host and sealed only when it works; one that nobody
could check waits for a yes; and its characters stand nowhere but in the seal."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import KEY_HOSTS
from athena.keydesk import desk as desks
from athena.keydesk import shapes
from athena.server import create_app
from keys_kit import ADMIN, MARK, MODEL, OPENAI, answers, held_in
from links_kit import Engine, use


def post(client: TestClient, path: str, **body: Any) -> dict[str, Any]:
    got = client.post(path, json=body)
    assert got.status_code == 200, got.text
    assert MARK not in got.text
    out: dict[str, Any] = got.json()
    return out


def add(client: TestClient, key: str = MODEL, which: str = "model/anthropic") -> dict[str, Any]:
    return post(client, f"/keys/{which}", key=key)


def row(client: TestClient, kind: str = "model", provider: str = "anthropic") -> dict[str, Any]:
    got = client.get("/keys")
    assert got.status_code == 200 and MARK not in got.text
    [found] = [r for r in got.json()["keys"] if (r["kind"], r["provider"]) == (kind, provider)]
    out: dict[str, Any] = found
    return out


# --- the check
# -----------------------------------------------------------------------------------------------


def test_a_key_that_works_is_sealed_and_used_at_once(client: TestClient, daemon: Daemon) -> None:
    provider = answers(daemon)
    assert row(client)["source"] == "absent"
    assert add(client, f"  {MODEL}\n") == {
        "provider": "anthropic",
        "kind": "model",
        "check": "works",
        "kept": True,
        "simulated": True,
    }
    [asked] = provider.asked
    assert (asked.method, str(asked.url)) == ("GET", "https://api.anthropic.com/v1/models")
    assert asked.headers["x-api-key"] == MODEL
    found = row(client)
    assert found["source"] == "memory" and found["checked"] is True and found["saved"]
    assert found["variable"] == "ANTHROPIC_API_KEY"


@pytest.mark.parametrize(
    ("which", "key", "host"),
    [
        ("model/meta", f"LLM|1234567|{MARK}-sample", "api.meta.ai"),
        ("model/openai", OPENAI, "api.openai.com"),
        ("drawing/leonardo", f"0b6f-{MARK}", "cloud.leonardo.ai"),
        ("admin/openai", f"sk-admin-Sample0Sample0{MARK}", "api.openai.com"),
        ("admin/anthropic", ADMIN, "api.anthropic.com"),
    ],
)
def test_each_key_goes_to_its_own_host_and_no_address_moves_it(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch, which: str, key: str, host: str
) -> None:
    for name in (
        "MODEL_API_BASE_URL",
        "ANTHROPIC_BASE_URL",
        "OPENAI_BASE_URL",
        "META_BASE_URL",
        "LEONARDO_BASE_URL",
    ):
        monkeypatch.setenv(name, "https://example.com/v1")
    provider = answers(daemon)
    assert add(client, key, which)["check"] == "works"
    assert {(r.url.scheme, r.url.host) for r in provider.asked} == {("https", host)}
    assert KEY_HOSTS[which.split("/")[1]] == host  # type: ignore[index]


@pytest.mark.parametrize("which", ["model/anthropic", "admin/anthropic"])
def test_a_refused_key_is_kept_nowhere(client: TestClient, daemon: Daemon, which: str) -> None:
    answers(daemon, 401)
    said = add(client, ADMIN if "admin" in which else MODEL, which)
    assert (said["check"], said["kept"]) == ("refused", False) and "held" not in said
    assert row(client, which.split("/")[0])["source"] == "absent"


@pytest.mark.parametrize(
    ("status", "why"),
    [
        (None, "no_answer"),
        (500, "no_answer"),
        (429, "no_answer"),
        (403, "unclear"),
        (404, "unclear"),
        (302, "unclear"),
    ],
)
def test_one_that_nobody_could_check_waits_for_a_yes(
    client: TestClient, daemon: Daemon, status: int | None, why: str
) -> None:
    provider = answers(daemon, status)
    said = add(client)
    assert (said["check"], said["why"], said["kept"]) == ("unchecked", why, False)
    assert len(provider.asked) == 1  # nor is a redirect followed
    assert row(client)["source"] == "absent"
    assert post(client, "/keys/keep", held=said["held"])["kept"] is True
    found = row(client)
    assert found["source"] == "memory" and "checked" not in found
    assert client.post("/keys/keep", json={"held": said["held"]}).json()["reason_code"]["code"] == "keys.gone"


def test_the_one_that_waits_goes_when_the_field_does(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    answers(daemon, None)
    first = add(client)["held"]
    second = add(client)["held"]
    assert client.post("/keys/keep", json={"held": first}).status_code == 400  # another was tried
    post(client, "/keys/close")
    assert client.post("/keys/keep", json={"held": second}).status_code == 400
    monkeypatch.setattr(desks, "HELD_S", 0.01)
    add(client)
    timer = daemon.keydesk._timer
    assert timer is not None
    timer.join(5)
    assert daemon.keydesk._held is None and row(client)["source"] == "absent"


def test_a_check_that_comes_back_after_the_field_closed_saves_nothing(
    client: TestClient, daemon: Daemon
) -> None:
    provider = answers(daemon)
    provider.before = daemon.keydesk.close
    assert add(client)["kept"] is False
    assert row(client)["source"] == "absent"


def test_local_only_asks_nobody_and_may_still_seal(client: TestClient, daemon: Daemon) -> None:
    provider = answers(daemon)
    daemon.settings.set_local_only(True)
    assert client.get("/keys").json()["local_only"] is True
    for which, key in (("model/anthropic", MODEL), ("admin/anthropic", ADMIN)):
        said = add(client, key, which)
        assert (said["check"], said["why"]) == ("unchecked", "local_only")
        assert post(client, "/keys/keep", held=said["held"])["kept"] is True
    assert provider.asked == [] and row(client, "admin")["source"] == "memory"


@pytest.mark.parametrize(
    ("which", "key", "code"),
    [
        ("model/anthropic", "", "keys.empty"),
        ("model/anthropic", f"{MODEL} and more", "keys.spaces"),
        ("model/anthropic", "x" * 600, "keys.long"),
        ("model/anthropic", f"sk-ant-{MARK}…", "keys.odd"),
        ("model/openai", MODEL, "keys.other"),
        ("model/anthropic", OPENAI, "keys.other"),
        ("model/anthropic", ADMIN, "keys.is_admin"),
        ("admin/anthropic", MODEL, "keys.is_model"),
        ("admin/meta", MODEL, "keys.no_report"),
    ],
)
def test_what_is_no_such_key_is_sent_nowhere(
    client: TestClient, daemon: Daemon, which: str, key: str, code: str
) -> None:
    provider = answers(daemon)
    got = client.post(f"/keys/{which}", json={"key": key})
    assert got.status_code == 400 and got.json()["reason_code"]["code"] == code and MARK not in got.text
    assert provider.asked == []


# --- what there is, and taking one away
# ----------------------------------------------------------------------


def test_an_admin_keys_figure_stands_as_soon_as_it_is_saved(client: TestClient, daemon: Daemon) -> None:
    provider = answers(daemon)
    add(client, ADMIN, "admin/anthropic")
    assert row(client, "admin")["real"]["state"] == "ok"
    assert len(provider.asked) == 1  # the check read the report; nobody asked twice
    assert "real" not in row(client, "admin", "openai")


def test_a_key_of_the_environment_is_not_hers_to_change(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    provider = answers(daemon)
    monkeypatch.setenv("ANTHROPIC_API_KEY", MODEL)
    monkeypatch.setenv("OPENAI_ADMIN_KEY", f"sk-admin-{MARK}")
    assert row(client)["source"] == "env" and "saved" not in row(client)
    for which, name in (("model/anthropic", "ANTHROPIC_API_KEY"), ("admin/openai", "OPENAI_ADMIN_KEY")):
        for got in (client.delete(f"/keys/{which}"), client.post(f"/keys/{which}", json={"key": "sk-other"})):
            assert got.status_code == 400 and got.json()["reason_code"]["code"] == "keys.outside"
            assert name in got.json()["reason"] and MARK not in got.text
    assert provider.asked == []


def test_a_key_removed_is_gone_with_the_note_of_when(client: TestClient, daemon: Daemon) -> None:
    answers(daemon)
    for which, key in (("model/anthropic", MODEL), ("admin/anthropic", ADMIN)):
        add(client, key, which)
        kind = which.split("/")[0]
        got = client.delete(f"/keys/{which}")
        assert got.status_code == 200 and MARK not in got.text
        assert row(client, kind)["source"] == "absent" and "saved" not in row(client, kind)


def test_the_list_says_what_stands_on_a_key(client: TestClient, daemon: Daemon) -> None:
    answers(daemon)
    add(client)
    client.post("/settings/engine", json={"engine": "claude_api"})
    space = daemon.spaces.create({"name": "Studio"})["id"]
    with daemon.store.tx() as db:
        db.execute("UPDATE spaces SET engine = 'claude_api' WHERE id = ?", (space,))
    found = row(client)
    assert (found["engine"], found["projects"]) == ("claude_api", 1)
    assert "engine" not in row(client, provider="openai")


def test_the_other_ways_in_note_the_day_too(client: TestClient, daemon: Daemon) -> None:
    client.post("/engine/key", json={"key": MODEL, "provider": "anthropic"})
    assert row(client)["saved"] and "checked" not in row(client)
    client.delete("/engine/key?provider=anthropic")
    assert "saved" not in row(client)


# --- the rule
# ------------------------------------------------------------------------------------------------


def test_the_characters_of_a_key_stand_nowhere(
    disk: Daemon, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Saved, refused, unchecked and kept, unchecked and dropped, a wrong one, one among words, one removed:
    then no table, no file, no event, no log line, no answer, no export and no prompt holds it."""
    caplog.set_level(logging.DEBUG)
    client = TestClient(create_app(disk, token="t"), headers={"Authorization": "Bearer t"})
    events: list[Any] = []
    disk.events.listen(events.append)
    engine = use(monkeypatch, Engine())
    space = disk.spaces.create({"name": "Studio"})["id"]
    disk.keydesk.show(disk, {"provider": "anthropic", "kind": "model"}, space)

    for status in (401, 200, None, 500):
        answers(disk, status)
        for which, key in (("model/anthropic", MODEL), ("admin/anthropic", ADMIN), ("model/openai", OPENAI)):
            said = add(client, key, which)
            if status is None:
                post(client, "/keys/keep", held=said["held"])
    assert MARK in repr(disk.keydesk._held.key if disk.keydesk._held else "")  # the search would find it
    assert MARK not in repr(disk.keydesk._held)
    assert MARK not in client.post("/keys/model/openai", json={"key": MODEL}).text
    assert MARK not in client.post("/run", json={"text": f"use {MODEL}", "space_id": space}).text
    assert client.post("/run", json={"text": "Which keys are there?", "space_id": space}).status_code == 200
    assert engine.prompts and MARK not in json.dumps(engine.prompts)
    assert MARK not in client.get("/export").text
    assert MARK not in json.dumps(events) and any(e["type"] == "keys" for e in events)
    assert MARK not in caplog.text
    assert held_in(disk, tmp_path / "data") == []
    assert client.delete("/keys/model/anthropic").status_code == 200
    assert held_in(disk, tmp_path / "data") == []
    assert shapes.of(f"x {MODEL}") is not None
