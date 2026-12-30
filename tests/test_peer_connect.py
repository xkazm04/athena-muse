"""Connecting two computers with one request (ADR 0201): each order of events over two real loopback
hosts, and what a caller may not do. Time is moved by hand and each beat is called, so nothing here waits."""

from __future__ import annotations

import http.client
import json
import socket
import threading
import time
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.peer import connect, presence, routes
from athena.peer import devices as peer_devices
from athena.peer.client import CallResult, call
from athena.peer.listener import REFUSAL, TICK_S, PeerHost, PeerRequest
from athena.peer.overlay import Overlay, OverlayPeer
from athena.peer.pairing import RETAIN_S, WINDOW_TTL_S
from athena.peer.registry import GRANTS, WIRE
from athena.server import create_app
from peer_kit import TOKEN, free_port, host, knockable

NONCE = "n" * 22
STRANGER = "dev_cccccccccccc"


class Pair:
    """The desk asks, the laptop is asked, unless a test says otherwise."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.at = datetime(2026, 12, 30, 12, tzinfo=UTC)
        self.ports = {"desk": free_port(), "laptop": free_port()}
        self.closed: set[int] = set()
        self.desk, self.laptop = self.open("desk"), self.open("laptop")

    def open(self, name: str) -> PeerHost:
        """This computer's Athena, started; over the same folder it is the same computer again."""
        made = knockable(self.root / name, name, port=self.ports[name], now=lambda: self.at)
        made.connecting.port = next(port for other, port in self.ports.items() if other != name)
        made.reconcile()
        assert made.bound is not None
        return made

    def restart(self, name: str) -> PeerHost:
        seal = getattr(self, name).keys.seal  # the operating system keeps what was sealed
        getattr(self, name).close()
        made = self.open(name)
        made.keys._seal = seal
        setattr(self, name, made)
        return made

    def later(self, seconds: float) -> None:
        self.at += timedelta(seconds=seconds)

    def beat(self, times: int = 1) -> None:
        for _ in range(times):
            self.later(TICK_S)
            self.desk.tick()
            self.laptop.tick()

    def close(self) -> None:
        self.desk.close()
        self.laptop.close()


@pytest.fixture
def pair(tmp_path: Path) -> Iterator[Pair]:
    made = Pair(tmp_path)
    yield made
    made.close()


def ask(h: PeerHost) -> dict[str, Any]:
    status, body = h.connecting.start("127.0.0.1")
    assert status == 200, body
    return body["connect"]  # type: ignore[no-any-return]


def state(h: PeerHost) -> str | None:
    view = h.connecting.view()
    return None if view is None else view["state"]


def cards(h: PeerHost) -> list[dict[str, Any]]:
    return peer_devices.devices(h)[1]["pending"]  # type: ignore[no-any-return]


def answer(h: PeerHost, choice: str = "approve") -> None:
    [card] = cards(h)
    status, body = peer_devices.answer_pending(h, {"choice": choice}, card["pairing_id"])
    assert status == 200, body


def ident(h: PeerHost) -> str:
    return h.identity.identity.device_id


def reaches(a: PeerHost, b: PeerHost) -> bool:
    """The key ``a`` holds for ``b`` opens it."""
    url, token = a.keys.url(ident(b)), a.keys.token(ident(b))
    return (
        url is not None and token is not None and call(url, "GET", "/peer/hello", token=token).status == 200
    )


def together(pair: Pair) -> None:
    """One row on each side, both keys work, and nobody is asked anything more."""
    for one, other in ((pair.desk, pair.laptop), (pair.laptop, pair.desk)):
        [row] = one.registry.rows()
        assert row.peer_id == ident(other) and row.grants == GRANTS
        assert reaches(one, other) and cards(one) == []


def knock(url: str, source: str = "127.0.0.1", **body: Any) -> CallResult:
    """A knock from an address of the test's choosing; loopback has many."""
    whole = {
        "nonce": NONCE,
        "name": "Other",
        "device_id": STRANGER,
        "requested_grants": ["chat"],
        "wire": WIRE,
        "build": "x",
    }
    sent = {k: v for k, v in {**whole, **body}.items() if v is not None}
    where = url.removeprefix("http://")
    connection = http.client.HTTPConnection(where, timeout=5, source_address=(source, 0))
    try:
        connection.request("POST", "/peer/knock", body=json.dumps(sent))
        reply = connection.getresponse()
        raw = reply.read()
        return CallResult(reply.status, json.loads(raw) if raw else {})
    finally:
        connection.close()


def at(h: PeerHost) -> str:
    url = h.base_url()
    assert url is not None
    return url


# --- one asks ---------------------------------------------------


def test_one_request_and_one_approval_on_each_side(pair: Pair) -> None:
    told = pair.desk.bus.subscribe()
    asked = ask(pair.desk)
    assert asked["state"] == "asking" and "peer_id" not in asked and "older" not in asked
    pair.beat()
    assert state(pair.desk) == "waiting_there"
    [card] = cards(pair.laptop)
    assert card["name"] == "desk" and card["knock"] and not card["pair_back"] and card["replaces"] is None
    assert card["requested_grants"] == list(GRANTS) and card["address"] == "127.0.0.1"
    assert pair.laptop.registry.rows() == [] and cards(pair.desk) == []
    answer(pair.laptop)
    pair.beat()
    assert state(pair.desk) == "waiting_here"
    [back] = cards(pair.desk)
    assert back["pair_back"] and back["name"] == "laptop"
    answer(pair.desk)
    pair.beat()
    view = pair.desk.connecting.view()
    assert view is not None and view["state"] == "connected" and view["peer_id"] == ident(pair.laptop)
    together(pair)
    kinds = []
    while not told.empty():
        kinds.append(told.get_nowait()["kind"])
    assert kinds.count("peer.changed") >= 4 and kinds.count("pair.requested") == 1


def test_asking_twice_is_one_question(pair: Pair) -> None:
    first = ask(pair.desk)
    pair.beat()
    assert ask(pair.desk)["connect_id"] == first["connect_id"]
    pair.beat(3)
    assert len(cards(pair.laptop)) == 1


def test_one_that_is_closed_is_asked_until_it_opens(pair: Pair) -> None:
    pair.laptop.close()
    ask(pair.desk)
    for _ in range(3):
        pair.later(TICK_S)
        pair.desk.tick()
    assert state(pair.desk) == "asking"
    pair.laptop = pair.open("laptop")
    pair.beat()
    assert state(pair.desk) == "waiting_there" and len(cards(pair.laptop)) == 1


def test_one_that_may_not_be_found_is_asked_until_it_may(pair: Pair) -> None:
    pair.laptop.findable = lambda: False
    pair.laptop.beacon = True  # it listens for another reason
    ask(pair.desk)
    pair.beat()
    assert state(pair.desk) == "asking" and cards(pair.laptop) == []
    pair.laptop.findable = lambda: True
    pair.beat()
    assert state(pair.desk) == "waiting_there"


def test_one_that_may_not_be_found_and_has_nobody_does_not_listen(pair: Pair) -> None:
    pair.laptop.findable = lambda: False
    pair.laptop.tick()
    assert pair.laptop.bound is None


def test_the_asking_one_started_again_takes_its_card_over(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    [card] = cards(pair.laptop)
    pair.restart("desk")
    assert state(pair.desk) is None
    ask(pair.desk)
    pair.beat()
    assert [c["pairing_id"] for c in cards(pair.laptop)] == [card["pairing_id"]]
    answer(pair.laptop)
    pair.beat()
    answer(pair.desk)
    pair.beat()
    assert state(pair.desk) == "connected"
    together(pair)


def test_the_asking_one_started_again_after_the_yes_asks_anew(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.restart("desk")
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.beat()
    answer(pair.desk)
    pair.beat()
    pair.later(WINDOW_TTL_S + 1)  # the first yes, never fetched, must not take the row with it
    pair.beat()
    together(pair)


def test_a_lapse_noticed_late_leaves_the_new_row(pair: Pair) -> None:
    """The first yes lapsed, and the second is given before the host's own look took the first one's row."""
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.later(WINDOW_TTL_S + 1)
    pair.restart("desk")
    ask(pair.desk)
    pair.desk.tick()
    answer(pair.laptop)
    pair.laptop.tick()
    assert [row.peer_id for row in pair.laptop.registry.rows()] == [ident(pair.desk)]


def test_the_asked_one_started_again_shows_the_card_again(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    pair.restart("laptop")
    assert cards(pair.laptop) == []
    pair.beat(2)
    assert state(pair.desk) == "waiting_there" and len(cards(pair.laptop)) == 1


def test_a_decline_ends_it_and_holds_for_a_while(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop, "decline")
    pair.beat()
    assert state(pair.desk) == "declined"
    ask(pair.desk)
    pair.beat()
    assert state(pair.desk) == "declined" and cards(pair.laptop) == []
    pair.later(pair.laptop.knock_again_s())
    ask(pair.desk)
    pair.beat()
    assert state(pair.desk) == "waiting_there" and len(cards(pair.laptop)) == 1


def test_who_declined_and_then_asks_is_not_held_to_it(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop, "decline")
    pair.beat()
    ask(pair.laptop)
    ask(pair.desk)
    pair.beat()
    assert len(cards(pair.laptop)) == 1


def test_a_no_on_the_asking_side_ends_it_too(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.beat()
    answer(pair.desk, "decline")
    pair.beat()
    assert state(pair.desk) == "declined" and pair.desk.registry.rows() == []


@pytest.mark.parametrize("shorter", ["desk", "laptop"])
def test_the_wait_runs_out_on_either_side(pair: Pair, shorter: str) -> None:
    getattr(pair, shorter).knock_wait_s = lambda: 300.0
    ask(pair.desk)
    pair.beat()
    pair.later(290)
    pair.beat()
    assert state(pair.desk) == "waiting_there" and len(cards(pair.laptop)) == 1
    pair.later(10)
    pair.beat()
    assert state(pair.desk) == "expired"
    assert len(cards(pair.laptop)) == (0 if shorter == "laptop" else 1)


def test_a_yes_that_nobody_fetched_leaves_no_row(pair: Pair) -> None:
    """The lapse is seen first by the claim, not by the tick; the row goes all the same."""
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.later(WINDOW_TTL_S + 1)
    pair.desk.tick()
    assert state(pair.desk) == "expired"
    pair.laptop.tick()
    assert pair.laptop.registry.rows() == []


def test_an_ended_one_is_shown_for_a_while(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop, "decline")
    pair.beat()
    pair.later(RETAIN_S + 1)
    assert "connect" not in peer_devices.devices(pair.desk)[1]


def test_stopping_takes_nothing_back_there(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    assert pair.desk.connecting.stop() == (200, {"ok": True, "stopped": True})
    assert pair.desk.connecting.stop() == (200, {"ok": True, "stopped": False})
    pair.beat()
    assert state(pair.desk) is None and len(cards(pair.laptop)) == 1


# --- both ask ---------------------------------------------------


@pytest.mark.parametrize("first", ["desk", "laptop"])
@pytest.mark.parametrize("beats", [0, 1, 2])
def test_both_knock_and_approve_in_either_order(pair: Pair, first: str, beats: int) -> None:
    second = "laptop" if first == "desk" else "desk"
    ask(pair.desk)
    ask(pair.laptop)
    pair.beat()
    assert len(cards(pair.desk)) == len(cards(pair.laptop)) == 1
    answer(getattr(pair, first))
    pair.beat(beats)
    answer(getattr(pair, second))  # `answer` holds that there is one card, no more
    pair.beat(3)
    assert state(pair.desk) == state(pair.laptop) == "connected"
    together(pair)


def test_both_approve_at_the_same_moment(pair: Pair) -> None:
    for _ in range(5):
        ask(pair.desk)
        ask(pair.laptop)
        pair.beat()
        both(lambda: answer(pair.desk), lambda: answer(pair.laptop))
        for _ in range(8):  # each on its own beat, as on two computers
            both(pair.desk.tick, pair.laptop.tick)
            pair.later(TICK_S)
        assert state(pair.desk) == state(pair.laptop) == "connected"
        together(pair)
        pair.desk.revoke(ident(pair.laptop))
        pair.laptop.revoke(ident(pair.desk))


def test_a_key_still_on_its_way_into_the_drawer_there_brings_no_second_card(pair: Pair) -> None:
    """The laptop fetched the desk's key and has not put it away when the desk looks whether it holds one."""
    ask(pair.desk)
    ask(pair.laptop)
    pair.beat()
    answer(pair.desk)
    answer(pair.laptop)
    keep = pair.laptop.keep_claimed
    asked: list[Any] = []

    def slowly(joined: Any, body: Any) -> str | None:
        pair.desk.tick()
        asked.extend(cards(pair.desk))
        return keep(joined, body)

    pair.laptop.keep_claimed = slowly  # type: ignore[method-assign]
    pair.laptop.tick()
    assert asked == [] and state(pair.desk) == "waiting_here"
    pair.beat(2)
    assert state(pair.desk) == state(pair.laptop) == "connected"
    together(pair)


def both(*acts: Callable[[], object]) -> None:
    raised: list[BaseException] = []
    gate = threading.Barrier(len(acts))

    def run(act: Callable[[], object]) -> None:
        gate.wait(5)
        try:
            act()
        except BaseException as exc:
            raised.append(exc)

    threads = [threading.Thread(target=run, args=(act,), daemon=True) for act in acts]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(20)
    assert raised == [] and not any(thread.is_alive() for thread in threads)


def test_the_other_asks_while_its_own_answer_waits_here(pair: Pair) -> None:
    """The desk asked and was let in; its card for the laptop waits. The laptop asks too: still one card."""
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.beat()
    assert state(pair.desk) == "waiting_here"
    ask(pair.laptop)
    pair.beat()
    answer(pair.desk)
    pair.beat(3)
    assert state(pair.desk) == state(pair.laptop) == "connected"
    together(pair)


# --- they knew each other already -------------------------------


def paired(pair: Pair) -> None:
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.beat()
    answer(pair.desk)
    pair.beat()
    together(pair)


def test_connected_already(pair: Pair) -> None:
    paired(pair)
    for one in (pair.desk, pair.laptop):
        status, body = one.connecting.start("127.0.0.1")
        assert (status, body["error"]) == (409, "already_connected")
    pair.laptop.close()  # asleep is no reason to ask its person again
    assert pair.desk.connecting.start("127.0.0.1")[1]["error"] == "already_connected"


@pytest.mark.parametrize("asks", ["desk", "laptop"])
@pytest.mark.parametrize("removed_by", ["desk", "laptop"])
def test_connected_one_way_only_after_a_revoke(pair: Pair, asks: str, removed_by: str) -> None:
    paired(pair)
    by = getattr(pair, removed_by)
    by.revoke(ident(pair.desk if removed_by == "laptop" else pair.laptop))
    asking = getattr(pair, asks)
    asked = pair.laptop if asks == "desk" else pair.desk
    ask(asking)
    pair.beat()
    [card] = cards(asked)
    assert (card["replaces"] is None) == (removed_by != asks)
    answer(asked)
    pair.beat(8)  # past the time a key may take to be put away
    answer(asking)
    pair.beat(2)
    assert state(asking) == "connected"
    together(pair)


def test_an_approval_lost_with_a_restart_can_be_asked_for_again(pair: Pair) -> None:
    """The desk let the laptop in and was ended before its key got there: a row, and no key over there."""
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.beat()
    pair.laptop.close()
    answer(pair.desk)
    pair.restart("desk")
    pair.restart("laptop")
    assert len(pair.desk.registry.rows()) == 1 and not reaches(pair.laptop, pair.desk)
    paired(pair)


def test_a_claims_answer_lost_once(pair: Pair, monkeypatch: pytest.MonkeyPatch) -> None:
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    lost: list[Any] = []

    def loses(url: str, method: str, path: str, body: Any = None, **more: Any) -> CallResult:
        got = call(url, method, path, body, **more)
        if path == "/peer/pair/claim" and got.status == 200 and not lost:
            lost.append(got)
            return CallResult(0, {}, "TimeoutError")
        return got

    monkeypatch.setattr(connect, "call", loses)
    pair.beat(3)
    assert lost and state(pair.desk) == "waiting_there"
    [card] = cards(pair.laptop)
    assert card["replaces"] == {"peer_id": ident(pair.desk), "name": "desk"}
    answer(pair.laptop)
    pair.beat()
    answer(pair.desk)
    pair.beat()
    assert state(pair.desk) == "connected"
    together(pair)


def test_a_knocks_answer_lost_once_is_the_same_card(pair: Pair, monkeypatch: pytest.MonkeyPatch) -> None:
    lost: list[Any] = []

    def loses(url: str, method: str, path: str, body: Any = None, **more: Any) -> CallResult:
        got = call(url, method, path, body, **more)
        if path == "/peer/knock" and not lost:
            lost.append(got.body)
            return CallResult(0, {}, "TimeoutError")
        assert path != "/peer/knock" or got.body == lost[0]
        return got

    monkeypatch.setattr(connect, "call", loses)
    ask(pair.desk)
    pair.beat(2)
    assert state(pair.desk) == "waiting_there" and len(cards(pair.laptop)) == 1


def test_the_address_changes_between_knock_and_claim(pair: Pair, monkeypatch: pytest.MonkeyPatch) -> None:
    real = socket.create_connection

    def elsewhere(
        address: Any, timeout: Any = None, source_address: Any = None, **more: Any
    ) -> socket.socket:
        return real(address, timeout, ("127.0.0.9", 0), **more)

    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    seen = []
    claim = pair.laptop.routes[("POST", "/peer/pair/claim")]
    real_claim = claim.fn

    def notes(request: PeerRequest) -> Any:
        seen.append(request.client)
        return real_claim(request)

    object.__setattr__(claim, "fn", notes)
    with monkeypatch.context() as moved:
        moved.setattr(socket, "create_connection", elsewhere)
        pair.beat()
    assert seen == ["127.0.0.9"] and state(pair.desk) == "waiting_here"
    answer(pair.desk)
    pair.beat()
    assert state(pair.desk) == "connected"
    together(pair)


# --- builds that differ -----------------------------------------


def test_an_older_build_there(pair: Pair) -> None:
    del pair.laptop.routes[("POST", "/peer/knock")]
    ask(pair.desk)
    pair.beat()
    view = pair.desk.connecting.view()
    assert view is not None and view["state"] == "wire_mismatch" and view["older"] == "there"


@pytest.mark.parametrize(("newer", "older"), [("laptop", "here"), ("desk", "there")])
def test_two_that_speak_differently(
    pair: Pair, monkeypatch: pytest.MonkeyPatch, newer: str, older: str
) -> None:
    monkeypatch.setattr(routes if newer == "laptop" else connect, "WIRE", WIRE + 1)
    ask(pair.desk)
    pair.beat()
    view = pair.desk.connecting.view()
    assert view is not None and view["state"] == "wire_mismatch" and view["older"] == older
    assert cards(pair.laptop) == []


def test_what_a_hello_says_of_its_build_is_kept_and_typed_again(
    pair: Pair, monkeypatch: pytest.MonkeyPatch
) -> None:
    paired(pair)
    peer = ident(pair.laptop)
    assert pair.desk.presence.said(peer) == {"wire": WIRE, "build": presence.build_here()}
    [row] = peer_devices.devices(pair.desk)[1]["peers"]
    assert (row["wire"], row["build"]) == (WIRE, presence.build_here())
    says: dict[str, Any] = {}
    monkeypatch.setattr(pair.desk.presence, "hello", lambda _url, _token: (200, says))
    for odd in ({}, {"wire": True, "build": 7}, {"wire": "1", "build": "a\nb"}, {"wire": 0, "build": " "}):
        says = odd
        pair.desk.presence.probe_all()
        [row] = peer_devices.devices(pair.desk)[1]["peers"]
        assert "wire" not in row and "build" not in row and pair.desk.presence.said(peer) == {}


# --- whom to ask ------------------------------------------------


def seen(name: str, ip: str, online: bool = True, system: str = "windows") -> OverlayPeer:
    return OverlayPeer(name, ip, system, online)


def test_whom_it_asks_when_nobody_is_named(tmp_path: Path) -> None:
    h = host(tmp_path / "h")
    try:
        found: list[OverlayPeer] = []
        h.connecting.computers = lambda: found
        assert h.connecting.start()[1]["error"] == "no_other_computer"
        found = [seen("Phone", "100.64.0.8", system="iOS")]
        assert h.connecting.start()[1]["error"] == "no_other_computer"
        found = [seen("Laptop", "100.64.0.2"), seen("Old", "100.64.0.3", online=False)]
        status, body = h.connecting.start()
        assert status == 200 and (body["connect"]["name"], body["connect"]["address"]) == (
            "Laptop",
            "100.64.0.2",
        )
        found = [seen("Old", "100.64.0.3", online=False)]
        body = h.connecting.start()[1]
        assert body["error"] == "choose_computer"
        assert body["choices"] == [{"name": "Old", "address": "100.64.0.3", "online": False}]
        found = [seen("Laptop", "100.64.0.2"), seen("Desk", "100.64.0.4")]
        assert [c["name"] for c in h.connecting.start()[1]["choices"]] == ["Laptop", "Desk"]
        assert h.connecting.start("192.168.1.4")[0] == 400
        for was, word in (("absent", "overlay_absent"), ("logged_out", "overlay_logged_out")):
            h.probe = lambda was=was: Overlay(was)  # type: ignore[misc]
            assert h.connecting.start()[1]["error"] == word
    finally:
        h.close()


# --- what a caller may not do -----------------------------------


def raw(h: PeerHost, body: bytes) -> bytes:
    assert h.bound is not None
    with socket.create_connection(h.bound, timeout=5) as s:
        s.sendall(b"POST /peer/knock HTTP/1.1\r\nHost: x\r\nContent-Length: %d\r\n\r\n%s" % (len(body), body))
        got = b""
        while block := s.recv(4096):
            got += block
    return got


def test_another_account_reads_what_a_stranger_does_whatever_it_sends(pair: Pair) -> None:
    pair.laptop.same_account = lambda _address: False
    for body in (b"{}", b"not json", b"[" * 5000, json.dumps({"nonce": NONCE}).encode()):
        assert raw(pair.laptop, body) == REFUSAL
    assert cards(pair.laptop) == []
    assert "not_your_account" in pair.laptop.audit.path.read_text(encoding="utf-8")


def test_the_answer_before_an_approval_names_nobody(pair: Pair) -> None:
    got = knock(at(pair.laptop))
    assert set(got.body) == {"ok", "pairing_id", "claim_secret", "state", "expires_at", "wire"}
    claim = {k: got.body[k] for k in ("pairing_id", "claim_secret")} | {"nonce": NONCE}
    waits = call(at(pair.laptop), "POST", "/peer/pair/claim", claim)
    assert waits.status == 202
    said = json.dumps([got.body, waits.body])
    assert "laptop" not in said and ident(pair.laptop) not in said


def test_a_body_that_names_another_device_shows_what_it_would_replace(pair: Pair) -> None:
    paired(pair)
    assert knock(at(pair.laptop), device_id=ident(pair.desk), name="desk").status == 200
    [card] = cards(pair.laptop)
    assert card["replaces"] == {"peer_id": ident(pair.desk), "name": "desk"}


@pytest.mark.parametrize(
    "wrong",
    [
        {"nonce": None},
        {"nonce": "short"},
        {"nonce": "é" * 22},
        {"nonce": 7},
        {"nonce": "n" * 65},
        {"device_id": None},
        {"device_id": "dev_x"},
        {"device_id": ["dev_cccccccccccc"]},
        {"requested_grants": None},
        {"requested_grants": "chat"},
        {"requested_grants": [{"chat": 1}]},
        {"requested_grants": []},
        {"name": {"a": 1}},
        {"wire": "1"},
        {"wire": True},
        {"wire": 1.0},
    ],
)
def test_a_body_with_wrong_types_is_refused(pair: Pair, wrong: dict[str, Any]) -> None:
    got = knock(at(pair.laptop), **wrong)
    assert got.status == 400 and got.body["error"] == "bad_request" and cards(pair.laptop) == []


def test_a_knock_in_this_computers_own_name_is_refused(pair: Pair) -> None:
    assert knock(at(pair.laptop), device_id=ident(pair.laptop)).status == 400


def test_three_wait_and_one_of_each_address(pair: Pair) -> None:
    url = at(pair.laptop)

    def ring(n: int, source: int) -> CallResult:
        return knock(url, f"127.0.0.{source}", nonce=str(n) * 22, device_id=f"dev_{str(n) * 12}")

    assert [ring(n, 10 + n).status for n in (1, 2, 3)] == [200, 200, 200]
    full = ring(4, 14)
    assert (full.status, full.body["error"]) == (429, "knock_full")
    assert ring(1, 11).status == 200 and len(cards(pair.laptop)) == 3  # it waits already
    first = cards(pair.laptop)[0]["pairing_id"]
    peer_devices.answer_pending(pair.laptop, {"choice": "decline"}, first)
    assert ring(1, 11).body["state"] == "declined"  # the same nonce, and nothing is begun anew
    assert ring(4, 12).status == 429  # that address has one waiting
    assert ring(4, 14).status == 200 and ring(5, 15).status == 429


def test_a_flood_from_one_computer_is_one_card_and_a_short_trail(pair: Pair) -> None:
    told = pair.laptop.bus.subscribe()
    for n in range(40):
        knock(at(pair.laptop), nonce=f"{n:022d}", name=f"Name {n}")
        knock(at(pair.laptop), nonce=f"{n:030d}", device_id="dev_dddddddddddd")
    [card] = cards(pair.laptop)
    assert card["name"] == "Name 0"  # what the person reads does not change under their hand
    assert told.qsize() == 1
    assert len(pair.laptop.audit.path.read_text(encoding="utf-8").splitlines()) <= 3


# --- the daemon it runs in --------------------------------------


def test_a_daemon_is_found_once_it_runs_and_as_the_setting_says(daemon: Daemon, tmp_path: Path) -> None:
    daemon.peers = peers = host(tmp_path / "peer")
    app = create_app(daemon, TOKEN)
    peers.reconcile()
    assert not peers.findable() and peers.bound is None  # only built
    assert (peers.knock_wait_s(), peers.knock_again_s()) == (1800, 600)
    with TestClient(app, headers={"Authorization": f"Bearer {TOKEN}"}) as client:
        peers.reconcile()
        assert peers.findable() and peers.bound is not None
        assert knock(at(peers)).status == 403  # loopback is of no account
        assert "connect" not in client.get("/devices").json()
        assert client.post("/devices/connect", json={"address": 5}).status_code == 400
        assert client.post("/devices/connect", json={}).json()["error"] == "no_other_computer"
        assert client.delete("/devices/connect").json() == {"ok": True, "stopped": False}
        daemon.usage.params.set("devices_findable", False)
        peers.reconcile()
        assert peers.bound is None


def test_a_second_athena_on_one_computer_waits_for_the_port(tmp_path: Path) -> None:
    port = free_port()
    one, two = (knockable(tmp_path / n, n, port=port) for n in ("one", "two"))
    try:
        one.reconcile()
        two.reconcile()
        assert one.bound is not None and two.bound is None and two.bind_error
        one.close()
        two.reconcile()
        assert two.bound is not None and two.bind_error is None
    finally:
        one.close()
        two.close()


def test_the_computer_that_was_let_in_last_is_seen_at_once(pair: Pair) -> None:
    """The key that comes back wakes the look at the other computer, which otherwise goes round every 30 s."""
    pair.laptop.presence.every_s = 3600
    pair.laptop.presence.start()
    ask(pair.desk)
    pair.beat()
    answer(pair.laptop)
    pair.beat()
    answer(pair.desk)
    pair.beat(2)
    peer = ident(pair.desk)
    ends = time.monotonic() + 5
    while pair.laptop.presence.view(peer)["presence"] != "online" and time.monotonic() < ends:
        time.sleep(0.01)
    assert pair.laptop.presence.view(peer)["presence"] == "online"
