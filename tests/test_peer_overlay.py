"""The overlay client is a program and takes its time: who is told of a change does not wait for it, who
writes its answer down does, and nobody waits for it on the host's lock (ADR 0017)."""

from __future__ import annotations

import queue
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from types import SimpleNamespace

import pytest

from athena.peer import devices as peer_devices
from athena.peer import listener
from athena.peer import overlay as overlay_mod
from athena.peer.listener import OVERLAY_TTL_S, PeerHost
from athena.peer.overlay import Overlay, TailscaleProbe
from peer_kit import MemorySeal
from peer_setup_kit import status_doc

OUT, UP = Overlay("logged_out"), Overlay("up", "127.0.0.1")
SOON = 5.0


class Client:
    """An overlay client that answers when it is let."""

    def __init__(self) -> None:
        self.says = OUT
        self.asked = 0
        self.free = threading.Event()
        self.free.set()

    def __call__(self) -> Overlay:
        self.asked += 1
        said = self.says
        assert self.free.wait(SOON), "nobody let the client answer"
        return said


@pytest.fixture
def client() -> Client:
    return Client()


@pytest.fixture
def host(tmp_path: Path, client: Client) -> Iterator[PeerHost]:
    h = PeerHost(tmp_path / "p", port=0, probe=client, seal=MemorySeal(), admit_loopback=True)  # type: ignore[arg-type]
    yield h
    client.free.set()
    h.close()


def grow_old(host: PeerHost) -> None:
    assert host._overlay is not None
    host._overlay = (host._overlay[0] - OVERLAY_TTL_S - 1, host._overlay[1])


def soon(true: Callable[[], bool]) -> None:
    until = time.monotonic() + SOON
    while not true():
        assert time.monotonic() < until, "it did not come about"
        time.sleep(0.005)


def test_the_list_answers_at_once_and_tells_when_the_answer_was_another(
    host: PeerHost, client: Client
) -> None:
    host.beacon = True  # the listener is wanted
    host.reconcile()
    assert peer_devices.devices(host)[1]["overlay"]["state"] == "logged_out" and client.asked == 1
    inbox = host.bus.subscribe()
    grow_old(host)
    client.says = UP
    client.free.clear()
    for _ in range(3):  # the client does not answer, and the list does
        assert peer_devices.devices(host)[1]["overlay"]["state"] == "logged_out"
    soon(lambda: client.asked == 2)
    client.free.set()
    assert inbox.get(timeout=SOON)["kind"] == "peer.changed"
    told = peer_devices.devices(host)[1]
    assert told["overlay"]["state"] == "up" and told["listener"]["up"]  # bound before anyone is told
    assert client.asked == 2


def test_the_same_answer_again_tells_nobody(host: PeerHost, client: Client) -> None:
    host.overlay()
    inbox = host.bus.subscribe()
    grow_old(host)
    host.overlay(told=True)
    soon(lambda: client.asked == 2 and not host._asking)
    with pytest.raises(queue.Empty):
        inbox.get_nowait()


def test_who_writes_the_answer_down_waits_for_a_new_one(host: PeerHost, client: Client) -> None:
    host.overlay()
    client.says = UP
    grow_old(host)
    assert host.overlay() == UP
    client.says = OUT
    assert host.overlay() == UP and host.overlay(fresh=True) == OUT


def test_nobody_waits_for_the_client_on_the_lock(host: PeerHost, client: Client) -> None:
    host.beacon = True
    client.free.clear()
    looks = threading.Thread(target=host.reconcile, daemon=True)
    looks.start()
    soon(lambda: client.asked == 1)
    took = host._lock.acquire(timeout=0.5)
    if took:
        host._lock.release()
    client.free.set()
    looks.join(SOON)
    assert took


def test_an_older_ask_does_not_undo_a_newer_one(
    host: PeerHost, client: Client, monkeypatch: pytest.MonkeyPatch
) -> None:
    # both asked in one step of the clock, which is 16 ms wide on Windows
    at = time.monotonic()
    monkeypatch.setattr(listener, "time", SimpleNamespace(monotonic=lambda: at))
    client.free.clear()
    slow = threading.Thread(target=lambda: host.overlay(fresh=True), daemon=True)
    slow.start()
    soon(lambda: client.asked == 1)
    host.probe = lambda: UP
    assert host.overlay(fresh=True) == UP
    client.free.set()
    slow.join(SOON)
    assert host.overlay() == UP


def test_a_closed_host_listens_no_more(host: PeerHost, client: Client) -> None:
    client.says = UP
    host.beacon = True
    host.close()
    host.reconcile()
    assert host.bound is None


def test_one_command_says_the_state_and_the_address(monkeypatch: pytest.MonkeyPatch) -> None:
    ran: list[list[str]] = []
    says = {"status": status_doc(), "ip": "100.64.0.9\n"}

    def run(argv: list[str]) -> str | None:
        ran.append(argv[1:])
        return says[argv[1]]

    monkeypatch.setattr(overlay_mod, "_run", run)
    probe = TailscaleProbe("tailscale")
    assert probe() == Overlay("up", "100.64.0.1") and ran == [["status", "--json"]]
    says["status"] = '{"BackendState": "Running"}'  # an answer without this device: its address is asked for
    assert probe() == Overlay("up", "100.64.0.9") and ran[-1] == ["ip", "-4"]
    says["status"] = status_doc(running=False)
    assert probe() == Overlay("logged_out")
    says["status"] = "not json"
    assert probe() == Overlay("logged_out")
