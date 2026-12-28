"""A step of the setup that was started and came to nothing (`peer/setup.py`): what `GET /devices` says of it,
when the windows hear, and that the hello another computer reads never says the word."""

from __future__ import annotations

import queue
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import codes, turn
from athena.app import Daemon
from athena.errors import ApiError
from athena.peer import setup
from athena.peer.listener import PeerHost
from athena.peer.overlay import Overlay
from athena.usage.params import Params
from peer_kit import MemorySeal
from peer_setup_kit import Recorder, status_doc, tools

ABSENT, OUT, UP = Overlay("absent"), Overlay("logged_out"), Overlay("up", "127.0.0.1")


class Stand:
    """A computer whose overlay and clock are moved by hand, and the daemon the window talks to."""

    def __init__(self, root: Path, daemon: Daemon) -> None:
        self.now = datetime(2026, 12, 1, 12, tzinfo=UTC)
        self.overlay = ABSENT
        self.host = PeerHost(
            root,
            port=0,
            probe=lambda: self.overlay,
            seal=MemorySeal(),  # type: ignore[arg-type]
            admit_loopback=True,
            now=lambda: self.now,
        )
        self.daemon = daemon
        daemon.peers = self.host
        daemon.gate.set_executor(lambda card: turn.execute(daemon, card))
        self.runner = Recorder(status_doc(running=False))
        self.service = setup.of(daemon, tools(self.host, self.runner, binary=None))
        self.inbox = self.host.bus.subscribe()

    def card(self, step: str) -> str:
        return self.daemon.gate.file(setup.SETUP_SPACE, "setup_act", {"tool": step}, step)["id"]

    def sign(self, step: str) -> None:
        if step == "overlay_login":
            self.service.tools.binary = lambda: "tailscale"
        self.daemon.gate.resolve(self.card(step), "approve")

    def later(self, minutes: float) -> None:
        self.now += timedelta(minutes=minutes)

    def seen(self, overlay: Overlay) -> None:
        """The overlay moved, and the host's trust in its last answer has run out."""
        self.overlay = overlay
        self.host.overlay(fresh=True)

    def told(self) -> list[str]:
        """What the windows heard since this was last asked, one tick later."""
        self.host.tick()
        out: list[str] = []
        while True:
            try:
                out.append(self.inbox.get_nowait()["kind"])
            except queue.Empty:
                return out


@pytest.fixture
def stand(tmp_path: Path, daemon: Daemon) -> Iterator[Stand]:
    s = Stand(tmp_path / "peer", daemon)
    yield s
    s.host.close()


def _setup(client: TestClient) -> Any:
    return client.get("/devices").json()["setup"]


@pytest.fixture
def client(stand: Stand) -> TestClient:
    from starlette.applications import Starlette

    from athena.peer.devices import routes

    return TestClient(Starlette(routes=routes(stand.host)))


def test_there_is_no_setup_until_the_conversation_is_opened(stand: Stand, client: TestClient) -> None:
    assert _setup(client) is None
    stand.service.state.opened()
    assert _setup(client) == {"phase": "installing", "why": None, "why_code": None}


@pytest.mark.parametrize(
    ("step", "before", "phase", "code"),
    [
        ("install_overlay", ABSENT, "installing", "devices.setup.not_installed"),
        ("overlay_login", OUT, "signing_in", "devices.setup.not_signed_in"),
    ],
)
def test_a_started_step_that_does_not_come_about_has_failed(
    stand: Stand, client: TestClient, step: str, before: Overlay, phase: str, code: str
) -> None:
    stand.seen(before)
    stand.sign(step)
    stand.later(10)
    assert _setup(client)["phase"] == phase
    stand.later(0.1)
    failed = _setup(client)
    assert failed["phase"] == "failed" and failed["why_code"] == {"code": code, "values": {"n": 10}}
    assert failed["why"] == codes.english(failed["why_code"]) and "after 10 minutes" in failed["why"]
    assert stand.host.setup_phase() == phase  # what an older Athena on the other computer knows


def test_how_long_it_may_take_is_a_setting(stand: Stand, client: TestClient) -> None:
    Params(stand.daemon.settings).set("setup_wait_min", 30)
    stand.sign("install_overlay")
    stand.later(29)
    assert _setup(client)["phase"] == "installing"
    stand.later(2)
    assert _setup(client)["phase"] == "failed"


def test_a_declined_step_never_fails_nor_does_one_that_did_not_start(
    stand: Stand, client: TestClient
) -> None:
    stand.service.state.opened()
    stand.daemon.gate.resolve(stand.card("install_overlay"), "decline")
    stand.later(600)
    assert _setup(client)["phase"] == "installing"
    stand.runner.spawn_ok = False  # the card says why, and waits again
    with pytest.raises(ApiError):
        stand.sign("install_overlay")
    stand.later(600)
    assert _setup(client)["phase"] == "installing"


def test_what_comes_after_all_ends_the_failure_and_starting_again_gives_it_its_time(
    stand: Stand, client: TestClient
) -> None:
    stand.sign("install_overlay")
    stand.later(11)
    assert _setup(client)["phase"] == "failed"
    stand.sign("install_overlay")
    assert _setup(client)["phase"] == "installing"
    stand.later(11)
    assert _setup(client)["phase"] == "failed"
    stand.seen(OUT)
    assert _setup(client)["phase"] == "signing_in"


def test_a_sign_out_months_later_is_not_the_sign_ins_failure(stand: Stand, client: TestClient) -> None:
    stand.seen(OUT)
    stand.sign("overlay_login")
    stand.seen(UP)
    stand.told()
    stand.later(60 * 24 * 90)
    stand.seen(OUT)
    assert _setup(client)["phase"] == "signing_in"


def test_it_is_not_called_failed_on_an_old_answer_of_the_overlay(stand: Stand, client: TestClient) -> None:
    stand.sign("install_overlay")
    stand.later(11)
    stand.overlay = OUT  # installed a moment ago; the last answer kept still says it is absent
    assert stand.host.overlay().state == "absent"
    assert _setup(client)["phase"] == "signing_in"


def test_the_windows_hear_once_of_each_change(stand: Stand) -> None:
    assert stand.told() == []
    stand.sign("install_overlay")
    assert stand.told() == ["peer.changed"]
    stand.later(5)
    assert stand.told() == []
    stand.later(6)
    assert stand.told() == ["peer.changed"]  # failed
    assert stand.told() == []
    stand.seen(OUT)
    assert stand.told() == ["peer.changed"]


def test_a_card_signed_after_a_restart_is_watched_too(stand: Stand, client: TestClient) -> None:
    assert stand.service.state.opened_at is None
    stand.sign("install_overlay")
    stand.later(11)
    assert _setup(client)["phase"] == "failed"


def test_long_after_the_conversation_the_overlay_is_not_asked_for_it(stand: Stand) -> None:
    stand.service.state.opened()
    stand.told()
    stand.later(setup.SETUP_LISTEN_S / 60 + 1)
    asked: list[bool] = []
    stand.host.overlay = lambda *, fresh=False: asked.append(fresh) or ABSENT  # type: ignore[method-assign,func-returns-value]
    assert stand.told() == [] and asked == []
