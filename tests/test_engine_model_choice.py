"""The model chosen in Settings is the model that runs (ADR NEXT-u, docs/features/settings.md)."""

from __future__ import annotations

from collections.abc import Iterator

import httpx
import pytest
from starlette.testclient import TestClient

from athena import engine as engine_mod
from athena import export
from athena.app import Daemon
from athena.contracts import CodingAgent, KeyProvider
from athena.keys import KeyStore
from athena.replay import hold
from athena.runs import service as runs

OPUS = "claude-opus-5-5"
KEYS: dict[KeyProvider, str] = {"anthropic": "sk-ant-test-0456", "openai": "sk-openai-test-0456"}
PROVIDERS: tuple[KeyProvider, ...] = ("anthropic", "openai")


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in ("ATHENA_ENGINE", "ATHENA_MODEL"):
        monkeypatch.delenv(name, raising=False)
    yield


@pytest.fixture
def keyed(client: TestClient) -> TestClient:
    for provider in PROVIDERS:
        sent = client.post("/engine/key", json={"key": KEYS[provider], "provider": provider})
        assert sent.status_code == 200, sent.text
    return client


def held() -> KeyStore:
    keys = KeyStore(None)
    for provider in PROVIDERS:
        keys.save(KEYS[provider], provider)
    return keys


def choose(client: TestClient, **body: object) -> httpx.Response:
    return client.post("/settings/engine", json=body)


def test_the_chosen_model_runs_everywhere(keyed: TestClient, daemon: Daemon) -> None:
    said = choose(keyed, engine="claude_api", model=OPUS).json()
    assert (said["choice"], said["model"], said["choice_model"]) == ("claude_api", OPUS, OPUS)
    assert engine_mod.for_daemon(daemon, held()).model == OPUS
    assert engine_mod.would_run(daemon, held()) == ("claude_api", OPUS)
    assert hold.settings_engine(daemon, held()) == ("claude_api", OPUS)
    assert keyed.get("/engine").json()["model"] == OPUS


def test_choosing_without_a_model_takes_the_engines_default(keyed: TestClient, daemon: Daemon) -> None:
    choose(keyed, engine="claude_api", model=OPUS)
    said = choose(keyed, engine="claude_api").json()
    assert "choice_model" not in said
    assert said["model"] == engine_mod.engine_model("claude_api")


def test_a_model_never_follows_to_another_engine(keyed: TestClient, daemon: Daemon) -> None:
    choose(keyed, engine="claude_api", model=OPUS)
    assert choose(keyed, engine="openai_api").json()["model"] == engine_mod.engine_model("openai_api")
    assert engine_mod.for_daemon(daemon, held()).model != OPUS


def test_the_persons_model_is_over_the_environments(
    keyed: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ATHENA_MODEL", "claude-haiku-5-5")
    choose(keyed, engine="claude_api", model=OPUS)
    assert engine_mod.for_daemon(daemon, held()).model == OPUS


def test_a_project_with_its_own_engine_is_not_moved(keyed: TestClient, daemon: Daemon) -> None:
    space = keyed.post("/spaces", json={"name": "Songs"}).json()["id"]
    keyed.post(f"/spaces/{space}/engine", json={"engine": "claude_api"})
    choose(keyed, engine="claude_api", model=OPUS)
    assert engine_mod.for_daemon(daemon, held(), space_id=space).model != OPUS


@pytest.mark.parametrize("bad", [7, "two words", "x" * 300])
def test_a_model_that_is_no_name_is_refused_and_nothing_changes(
    keyed: TestClient, daemon: Daemon, bad: object
) -> None:
    choose(keyed, engine="claude_api", model=OPUS)
    assert choose(keyed, engine="openai_api", model=bad).status_code == 400
    assert engine_mod.would_run(daemon, held()) == ("claude_api", OPUS)


def test_the_simulated_engine_takes_no_model(client: TestClient) -> None:
    assert choose(client, engine="scripted", model="m").status_code == 400


def test_a_new_model_is_held_as_a_new_engine_is(keyed: TestClient, daemon: Daemon) -> None:
    choose(keyed, engine="claude_api")
    space = keyed.post("/spaces", json={"name": "Songs"}).json()["id"]
    hold.set_setting(daemon, space, {"on": True})
    assert choose(keyed, engine="claude_api", model=OPUS).status_code == 409
    assert "choice_model" not in keyed.get("/settings").json()
    assert choose(keyed, engine="claude_api", model=OPUS, override=True).json()["model"] == OPUS


def test_the_export_carries_it(keyed: TestClient, daemon: Daemon) -> None:
    choose(keyed, engine="claude_api", model=OPUS)
    with daemon.store.tx() as db:
        made = export.bundle(db)
    assert made["settings"]["engine_model"] == OPUS
    assert not [x for x in made["manifest"]["left_out"] if "engine_model" in x["what"]]


def test_a_coding_agent_follows_it(daemon: Daemon) -> None:
    agent: CodingAgent = "claude_code"
    daemon.settings.set_engine(agent, OPUS)
    space = daemon.spaces.create({"name": "Songs"})["id"]
    assert runs.run_model(daemon, agent, space) == OPUS
