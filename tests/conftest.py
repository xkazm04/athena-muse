from __future__ import annotations

from collections.abc import Iterator

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.server import create_app

TOKEN = "t"


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = Daemon.open(None)
    yield d
    d.store.close()


@pytest.fixture
def client(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


@pytest.fixture(autouse=True)
def _no_engine_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """A shell that exports an engine choice must not change what the tests run."""
    # No test reaches a real model: a key or an address exported for other tools is not the test's.
    for name in (
        "ATHENA_ENGINE",
        "ATHENA_MODEL",
        "META_MODEL",
        "META_BASE_URL",
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_BASE_URL",
        "ATHENA_LOCAL_URL",
        "ATHENA_LOCAL_MODEL",
    ):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture(autouse=True)
def _no_cli_on_path(monkeypatch: pytest.MonkeyPatch) -> None:
    """No CLI engine is installed in a test: with nothing chosen the default would otherwise start the
    developer's own `claude` (ADR 0012). A test that wants one puts it on the path itself."""
    monkeypatch.setattr("athena.engine.cli.which", lambda _name: None)


@pytest.fixture(autouse=True)
def _no_twin_poll(monkeypatch: pytest.MonkeyPatch) -> None:
    """The twins' poller never runs in a test: a test works a mission by calling it."""
    monkeypatch.setenv("ATHENA_TWIN_POLL", "0")
