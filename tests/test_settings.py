"""Settings (ADR 0012): the look, the engine choice and its refusals, through the real app."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.engine import blocked, build_engine, decide
from athena.keys import KeyStore
from athena.server import create_app
from athena.settings import DEFAULT_LOOK, ENGINE_KEY, THEME_KEY
from settings_kit import heard

TOKEN = "t"


@pytest.fixture(autouse=True)
def no_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("META_API_KEY", raising=False)


def on_path(monkeypatch: pytest.MonkeyPatch, *programs: str) -> None:
    found = {p: f"/bin/{p}" for p in programs}
    monkeypatch.setattr("athena.engine.cli.which", lambda name: found.get(name))


# --- the look -------------------------------------------------------------------------------------


def test_a_fresh_daemon_reads_the_default_look(client: TestClient) -> None:
    view = client.get("/settings").json()
    assert view["look"] == DEFAULT_LOOK
    assert DEFAULT_LOOK == {
        "theme": "auto",
        "type_scale": "standard",
        "motion": "system",
        "palette": "lumen",
        "light_by": "hand",
        "form": "flock",
        "effects": "auto",
    }
    assert view["engine"] == "scripted" and view["source"] == "default"
    assert "choice" not in view and "data_dir" not in view  # nothing on disk in a test


def test_the_look_is_written_and_both_windows_hear_it(client: TestClient, daemon: Daemon) -> None:
    seen = heard(daemon)
    r = client.post("/settings/look", json={"theme": "light", "motion": "calm"})
    assert r.status_code == 200
    assert r.json()["look"] == {**DEFAULT_LOOK, "theme": "light", "motion": "calm"}
    assert seen == [{"type": "settings", "look": r.json()["look"]}]
    # A partial body keeps the rest.
    again = client.post("/settings/look", json={"type_scale": "large"}).json()["look"]
    assert again == {**DEFAULT_LOOK, "theme": "light", "type_scale": "large", "motion": "calm"}
    third = client.post("/settings/look", json={"type_scale": "largest"}).json()["look"]
    assert third == {**again, "type_scale": "largest"}


@pytest.mark.parametrize(
    ("body", "said"),
    [
        ({"theme": "sepia"}, "theme must be one of auto, dark, light"),
        ({"type_scale": "compact"}, "type_scale must be one of standard, large, largest"),
        ({"motion": "full"}, "motion must be one of system, calm"),
        ({"palette": "neon"}, "palette must be one of lumen, pearl, dune"),
        ({"light_by": "sun"}, "light_by must be one of hand, clock"),
        ({"form": "robot"}, "form must be one of flock, breath, narrator"),
        ({"effects": "plain"}, "effects must be one of auto, full, light"),
        ({"skin": "wavefront"}, "no look called skin"),
    ],
)
def test_a_bad_look_is_refused_whole(client: TestClient, body: dict[str, Any], said: str) -> None:
    # Beside a good value: one bad value writes nothing at all.
    good = {"type_scale": "large"} if "type_scale" not in body else {"theme": "dark"}
    r = client.post("/settings/look", json={**good, **body})
    assert r.status_code == 400 and said in r.json()["reason"]
    assert client.get("/settings").json()["look"] == DEFAULT_LOOK


def test_an_empty_look_is_refused(client: TestClient) -> None:
    r = client.post("/settings/look", json={})
    assert (
        r.status_code == 400
        and "send theme, type_scale, motion, palette, light_by, form, effects or accent" in r.json()["reason"]
    )


def test_a_body_that_is_not_an_object_is_refused(client: TestClient) -> None:
    assert client.post("/settings/look", content=b"nope").json()["error"] == "bad_request"
    assert client.post("/settings/engine", json=["muse"]).status_code == 400


def test_an_unknown_stored_row_reads_as_its_default(client: TestClient, daemon: Daemon) -> None:
    daemon.settings.set(THEME_KEY, "sepia")
    daemon.settings.set(ENGINE_KEY, "gpt")
    view = client.get("/settings").json()
    assert view["look"]["theme"] == "auto" and "choice" not in view


# --- the engine -----------------------------------------------------------------------------------


def test_options_say_what_each_engine_lacks(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    on_path(monkeypatch, "claude")
    engines = {o["id"]: o for o in client.get("/settings").json()["engines"]}
    # Each option also carries its manifest (ADR 0034); a ready one has no reason.
    assert engines["claude_code"]["readiness"] == "ready"
    assert "reason" not in engines["claude_code"]
    assert engines["muse_code"]["readiness"] == "not_installed" and "`muse`" in engines["muse_code"]["reason"]
    assert engines["muse"]["readiness"] == "no_key" and "META_API_KEY" in engines["muse"]["reason"]
    assert engines["scripted"]["readiness"] == "simulated" and "reason" not in engines["scripted"]


def test_choosing_an_engine_moves_the_next_turn(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    on_path(monkeypatch, "claude")
    seen = heard(daemon)
    r = client.post("/settings/engine", json={"engine": "claude_code"})
    assert r.status_code == 200
    view = r.json()
    assert view["engine"] == "claude_code" and view["source"] == "setting" and view["choice"] == "claude_code"
    assert client.get("/engine").json()["engine"] == "claude_code"
    assert seen[-1]["type"] == "engine" and seen[-1]["status"]["engine"] == "claude_code"
    # Built per request: no restart stands between the choice and the next turn.
    assert build_engine(KeyStore(None), stored=daemon.settings.engine_choice()).id == "claude_code"


@pytest.mark.parametrize(
    ("engine", "said"),
    [
        ("muse", "no Meta key"),
        ("muse_code", "Muse Code is not installed"),
        ("gpt", "engine must be one of"),
    ],
)
def test_an_engine_that_cannot_run_is_refused(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch, engine: str, said: str
) -> None:
    on_path(monkeypatch)
    r = client.post("/settings/engine", json={"engine": engine})
    assert r.status_code in (400, 503) and said in r.json()["reason"]
    assert daemon.settings.engine_choice() == ""


def test_a_choice_in_settings_beats_athena_engine(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ATHENA_ENGINE", "claude_code")
    on_path(monkeypatch, "claude")
    view = client.get("/settings").json()
    assert view["engine"] == "claude_code" and view["source"] == "env"
    r = client.post("/settings/engine", json={"engine": "scripted"})
    assert r.status_code == 200
    assert r.json()["engine"] == "scripted" and r.json()["source"] == "setting"
    assert daemon.settings.engine_choice() == "scripted"


def test_a_choice_that_cannot_run_stays_the_choice(monkeypatch: pytest.MonkeyPatch) -> None:
    # ADR 0032 replaces the fall-through (ADR 0012 as amended): the chosen engine is the engine, and
    # one that cannot run stops the turn with its reason rather than handing it to another provider.
    keys = KeyStore(None)
    assert decide(keys, "muse") == ("muse", "setting")
    assert blocked(keys, "muse") is not None and "no Meta key" in str(blocked(keys, "muse"))
    on_path(monkeypatch, "claude")
    assert decide(keys, "muse") == ("muse", "setting")
    monkeypatch.setenv("ATHENA_ENGINE", "muse_code")
    assert decide(keys, "muse") == ("muse", "setting")
    keys.save("sk-test")
    assert decide(keys, "muse") == ("muse", "setting") and blocked(keys, "muse") is None


def test_a_key_saved_through_the_engine_routes_makes_muse_choosable(client: TestClient) -> None:
    assert client.post("/settings/engine", json={"engine": "muse"}).status_code == 503
    client.post("/engine/key", json={"key": "sk-test"})
    r = client.post("/settings/engine", json={"engine": "muse"})
    assert r.status_code == 200 and r.json()["engine"] == "muse"


@pytest.fixture
def on_disk(tmp_path: Path) -> Iterator[Daemon]:
    d = Daemon.open(tmp_path)
    yield d
    d.store.close()


def test_the_data_dir_is_said_when_there_is_one(on_disk: Daemon, tmp_path: Path) -> None:
    c = TestClient(create_app(on_disk, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    assert c.get("/settings").json()["data_dir"] == str(tmp_path)
    c.post("/settings/look", json={"theme": "dark"})
    reopened = Daemon.open(tmp_path)
    try:
        assert reopened.settings.look()["theme"] == "dark"  # a row, not a window's memory
    finally:
        reopened.store.close()


def test_a_usage_setting_is_told_once_for_each_change_and_not_when_it_is_refused(
    daemon: Daemon, client: TestClient
) -> None:
    """The window that made a change counts on it: the first `usage` after it is its own, and is not read again."""
    told = heard(daemon)
    for value in (4, 4):  # also a change that changes nothing
        answer = client.post("/usage/settings", json={"key": "night_max_runs", "value": value})
        assert answer.status_code == 200
    assert told == [{"type": "usage"}] * 2
    assert client.post("/usage/settings", json={"key": "night_max_runs", "value": 9999}).status_code == 400
    assert len(told) == 2
