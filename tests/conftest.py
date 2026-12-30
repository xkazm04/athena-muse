from __future__ import annotations

import warnings
from collections.abc import Iterator
from pathlib import Path

import pytest
from starlette.testclient import TestClient

import hermetic
import quick

# Before any product module loads, since a module may read the environment as it is imported (the
# vault's opener keeps the proxies it found): no inherited key, engine, address or proxy, and no
# network past loopback for the whole session (tests/hermetic.py). Nor does a test wait for what says
# nothing about the code (tests/quick.py).
hermetic.scrub()
hermetic.install()
quick.install()

from athena.app import Daemon  # noqa: E402
from athena.engine import sign_in  # noqa: E402
from athena.report import compose  # noqa: E402
from athena.server import create_app  # noqa: E402

TOKEN = "t"
# a page waits some seconds for the records that arrive with the first; no test has to
compose.SETTLE_S = 0.0


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = Daemon.open(None)
    yield d
    d.store.close()


@pytest.fixture
def disk(tmp_path: Path) -> Iterator[Daemon]:
    """A daemon on a folder of its own, for what only a file can show."""
    d = Daemon.open(tmp_path / "data")
    yield d
    d.store.close()


@pytest.fixture
def client(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


@pytest.fixture(autouse=True)
def _hermetic(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """A shell that exports a key, an engine choice, an address or a proxy must not change what a test
    runs, nor may a value an earlier test set; and no test reaches past loopback (tests/hermetic.py).
    A test that needs one of these variables sets it."""
    for name in hermetic.CLEARED:
        monkeypatch.delenv(name, raising=False)
    between = hermetic.GUARD.taken()
    if between:  # a thread an earlier test left running; this test did not make it
        warnings.warn(f"network refused between tests: {'; '.join(map(str, between))}", stacklevel=1)
    yield
    refused = hermetic.GUARD.taken()
    if refused:
        pytest.fail(f"this test reached past loopback: {'; '.join(map(str, refused))}", pytrace=False)


def pytest_terminal_summary(terminalreporter: pytest.TerminalReporter) -> None:
    if hermetic.REMADE:
        made, first = len(hermetic.REMADE), hermetic.REMADE[0]
        terminalreporter.write_line(f"hermetic: {made} loopback pair(s) made again on fresh ports: {first}")


@pytest.fixture(autouse=True)
def _no_folder_at_home(monkeypatch: pytest.MonkeyPatch, tmp_path_factory: pytest.TempPathFactory) -> None:
    """An idea's signature makes a folder (ADR 0104), and she offers one under the home folder: in a test,
    never the developer's own."""
    monkeypatch.setattr("athena.buildup.idea.place", lambda: tmp_path_factory.getbasetemp() / "Athena")


@pytest.fixture(autouse=True)
def _no_cli_on_path(monkeypatch: pytest.MonkeyPatch) -> None:
    """No CLI engine is installed in a test: with nothing chosen the default would otherwise start the
    developer's own `claude` (ADR 0012). A test that wants one puts it on the path itself."""
    monkeypatch.setattr("athena.engine.cli.which", lambda _name: None)
    sign_in.forget()  # nor does what one test's program said reach the next


@pytest.fixture(autouse=True)
def _computer_sleeps(monkeypatch: pytest.MonkeyPatch) -> None:
    """No test keeps this computer awake, hears of its screen or reads its log (ADR 0103, 0107): a test that
    needs a request, a screen or a log puts its own there."""

    def refuse(*_: object) -> None:
        raise OSError("no test asks the computer for anything")

    for asked in ("_ask", "_listen", "_written"):
        monkeypatch.setattr(f"athena.power.{asked}", refuse)


@pytest.fixture(autouse=True)
def _pages_settle_at_once(monkeypatch: pytest.MonkeyPatch) -> None:
    """A real page is given a second to finish before it is read; a fake one is whole when it opens."""
    monkeypatch.setattr("athena.browser.sites.SETTLE_S", 0.0)


@pytest.fixture(autouse=True)
def _behind_the_talk_at_once(monkeypatch: pytest.MonkeyPatch) -> None:
    """What is done behind a build-up's talk is done before the answer returns, on no thread of its own."""
    monkeypatch.setattr("athena.buildup.behind.RUNNER", lambda work: work())


@pytest.fixture(autouse=True)
def _no_twin_poll(monkeypatch: pytest.MonkeyPatch) -> None:
    """The twins' poller never runs in a test: a test works a mission by calling it."""
    monkeypatch.setenv("ATHENA_TWIN_POLL", "0")
