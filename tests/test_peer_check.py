"""The check of a connection (ADR 0201): every line tries the thing itself, over two whole Athenas and real
listeners, and nothing it wrote to try the memory stays in either one, however it ends."""

from __future__ import annotations

import time
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from athena.app import Daemon
from athena.codes import english
from athena.codes import said as said_as
from athena.peer import check, replicate
from athena.peer.registry import GRANTS
from links_kit import Engine, use
from peer_kit import Two
from peer_kit import two as two

ORDER = ["hello_out", "hello_back", "build", "memory", "message", "apps", "work"]


def allow(two: Two, inside: Daemon, asking: Daemon, name: str, grants: list[str]) -> None:
    """`inside` lets `asking` do just this."""
    two.peers(inside).registry.admit(
        two.id(asking), name=name, kind="pc", grants=grants, token=f"t-{name}", expires_days=None
    )


@pytest.fixture
def pair(two: Two, monkeypatch: pytest.MonkeyPatch) -> Iterator[Two]:
    """Desk and Laptop with every grant both ways. While Desk waits for something, Laptop takes the looks at
    Desk's memory it was asked for, and no other; and nothing is waited for long."""
    allow(two, two.desk, two.laptop, "Laptop", list(GRANTS))
    allow(two, two.laptop, two.desk, "Desk", list(GRANTS))
    look = replicate._PULLERS[two.peers(two.laptop)]
    monkeypatch.setattr(two.peers(two.desk), "wait", lambda _s: look.looks())
    monkeypatch.setattr(check, "HEARD_WAIT_S", 0.0)
    monkeypatch.setattr(check, "MEMORY_WAIT_S", 5.0)
    use(monkeypatch, Real("Yes."))
    yield two


class Real(Engine):
    simulated = False


def ran(two: Two) -> dict[str, dict[str, Any]]:
    status, body = check.run(two.peers(two.desk), two.desk, two.id(two.laptop))
    assert status == 200 and [line["what"] for line in body["lines"]] == ORDER
    assert all(line.get("reason") for line in body["lines"] if line["state"] != "works"), body
    for line in body["lines"]:  # each reason travels with its code, for the window to word
        assert ("reason" in line) == ("reason_code" in line)
        assert "reason" not in line or line["reason"] == english(line["reason_code"])
    return {line["what"]: line for line in body["lines"]}


def states(two: Two) -> dict[str, str]:
    return {what: line["state"] for what, line in ran(two).items()}


def marked(daemon: Daemon) -> list[str]:
    return [r["id"] for r in daemon.store.query("SELECT id, text FROM memory") if check.MARK in r["text"]]


def in_trash(daemon: Daemon) -> int:
    rows = daemon.store.query("SELECT text FROM memory_trash")
    return sum(check.MARK in r["text"] for r in rows)


def heard(two: Two) -> None:
    two.look(two.laptop)  # its hello, as every half a minute


def test_what_works_works_and_what_is_missing_is_named(pair: Two) -> None:
    heard(pair)
    lines = ran(pair)
    assert {w: line["state"] for w, line in lines.items()} == {
        "hello_out": "works",
        "hello_back": "works",
        "build": "works",
        "memory": "works",
        "message": "works",
        "apps": "not_ready",
        "work": "not_ready",
    }
    assert "offers no app yet" in lines["apps"]["reason"]
    assert "No project was agreed on yet" in lines["work"]["reason"]
    # it was there, and it is gone from both
    assert in_trash(pair.laptop) == in_trash(pair.desk) == 1
    assert marked(pair.desk) == marked(pair.laptop) == []
    # the question is the check's own: not the person's words, and in no memory
    asked, reply = pair.laptop.conversation.list("", 5)
    assert asked["role"] == "app" and asked["app"] == reply["app"] == "The connection check on Desk"
    for daemon in (pair.desk, pair.laptop):
        assert daemon.store.query("SELECT text FROM memory") == []


def test_a_check_that_breaks_off_leaves_nothing_in_either_memory(
    pair: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    heard(pair)
    desk, look = pair.peers(pair.desk), replicate._PULLERS[pair.peers(pair.laptop)]

    def cut(_s: float) -> None:
        look.pull_all()
        if marked(pair.laptop):  # the copy has just arrived there
            raise KeyboardInterrupt

    monkeypatch.setattr(desk, "wait", cut)
    with pytest.raises(KeyboardInterrupt):
        check.run(desk, pair.desk, pair.id(pair.laptop))
    assert marked(pair.desk) == [] and len(marked(pair.laptop)) == 1
    look.pull_all()  # its next look
    assert marked(pair.laptop) == []
    monkeypatch.setattr(desk, "wait", lambda _s: look.pull_all())
    assert states(pair)["memory"] == "works"  # and nothing holds the next check


def test_a_line_left_by_an_athena_that_was_ended_goes_at_the_next_check(pair: Two) -> None:
    left = pair.desk.memory.append_episode("", f"{check.MARK} (chk_old)")["id"]
    kept = pair.desk.memory.append_episode("", "Person: what is a connection check?\nAthena: A look.")["id"]
    theirs = pair.laptop.memory.append_episode("", f"{check.MARK} (chk_theirs)")["id"]
    replicate._PULLERS[pair.peers(pair.desk)].pull_all()
    assert set(marked(pair.desk)) == {left, theirs}
    assert check.clear(pair.desk) == 1
    assert marked(pair.desk) == [theirs]  # that computer's own check is its own to end
    assert pair.desk.memory.get(kept)
    # also when the other computer is away, and the memory is not tried at all
    pair.desk.memory.append_episode("", f"{check.MARK} (chk_older)")
    pair.peers(pair.laptop).close()
    assert ran(pair)["memory"]["state"] == "not_ready"
    assert marked(pair.desk) == [theirs]


def test_a_memory_that_never_arrives_fails_and_is_forgotten(
    pair: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(pair.peers(pair.desk), "wait", lambda _s: time.sleep(0.01))
    monkeypatch.setattr(check, "MEMORY_WAIT_S", 0.05)
    line = ran(pair)["memory"]
    assert line["state"] == "failed" and "did not fetch" in line["reason"]
    assert marked(pair.desk) == marked(pair.laptop) == []


def test_a_memory_not_forgotten_there_in_time_is_not_called_working(
    pair: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    look = replicate._PULLERS[pair.peers(pair.laptop)]

    def once(_s: float) -> None:
        if not marked(pair.laptop):
            look.pull_all()
        time.sleep(0.01)

    monkeypatch.setattr(pair.peers(pair.desk), "wait", once)
    monkeypatch.setattr(check, "MEMORY_WAIT_S", 0.5)
    line = ran(pair)["memory"]
    assert line["state"] == "failed" and "has not forgotten yet" in line["reason"]


def test_what_was_not_allowed_is_not_ready_and_never_failed(pair: Two) -> None:
    heard(pair)
    allow(pair, pair.laptop, pair.desk, "Desk", ["approve"])
    lines = ran(pair)
    assert [w for w, line in lines.items() if line["state"] == "failed"] == []
    for what in ("memory", "message", "apps", "work"):
        assert lines[what]["state"] == "not_ready", what
    assert in_trash(pair.desk) == 0  # nothing was written to find that out
    allow(pair, pair.laptop, pair.desk, "Desk", list(GRANTS))
    allow(pair, pair.desk, pair.laptop, "Laptop", ["chat"])
    assert "This computer does not share" in ran(pair)["memory"]["reason"]


def test_a_computer_that_does_not_answer_fails_once(pair: Two) -> None:
    pair.peers(pair.laptop).close()
    lines = ran(pair)
    assert lines["hello_out"]["state"] == lines["hello_back"]["state"] == "failed"
    assert {lines[w]["state"] for w in ORDER[2:]} == {"not_ready"}


def test_one_that_does_not_reach_this_computer_is_told(pair: Two) -> None:
    # nothing was heard from it, and the memory's own way there is not this line's evidence
    line = ran(pair)["hello_back"]
    assert line["state"] == "failed" and "does not reach this computer" in line["reason"]


def test_a_computer_removed_there_or_another_in_its_place_is_no_connection(
    pair: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    probe = pair.peers(pair.desk).presence
    monkeypatch.setattr(probe, "hello", lambda *_a: (200, {"device_id": "dev_000000000000"}))
    assert "Another computer answers" in ran(pair)["hello_out"]["reason"]
    monkeypatch.undo()
    pair.peers(pair.laptop).registry.revoke(pair.id(pair.desk))
    assert "no longer knows this computer" in ran(pair)["hello_out"]["reason"]


def says(two: Two, monkeypatch: pytest.MonkeyPatch, **more: Any) -> None:
    probe = two.peers(two.desk).presence
    real: Callable[..., Any] = probe.hello

    def hello(url: str, token: str) -> Any:
        status, body = real(url, token)
        changed = {**(body or {}), **more}
        return status, {k: v for k, v in changed.items() if v is not None}

    monkeypatch.setattr(probe, "hello", hello)


@pytest.mark.parametrize(
    ("wire", "older"), [(None, "Laptop is older"), (0, "Laptop is older"), (99, "this computer is older")]
)
def test_a_build_that_speaks_otherwise_says_which_is_older(
    pair: Two, monkeypatch: pytest.MonkeyPatch, wire: int | None, older: str
) -> None:
    says(pair, monkeypatch, wire=wire)
    line = ran(pair)["build"]
    assert line["state"] == "failed" and older in line["reason"]


def test_builds_that_differ_are_said_and_do_not_fail(pair: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    says(pair, monkeypatch, build="another")
    line = ran(pair)["build"]
    assert line["state"] == "works" and "differ" in line["reason"]


def test_no_model_there_is_not_ready(pair: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    use(monkeypatch, Engine("Yes."))  # the simulated one stands in where none was chosen
    line = ran(pair)["message"]
    assert line["state"] == "not_ready" and "no model to think with" in line["reason"]


def test_one_check_at_a_time_and_only_of_a_connected_computer(
    pair: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    desk = pair.peers(pair.desk)
    again: list[tuple[int, str]] = []

    def look(self: Any) -> Any:
        status, body = check.run(desk, pair.desk, pair.id(pair.laptop))
        again.append((status, body["error"]))
        return check.WORKS

    monkeypatch.setattr(check._Check, "work", look)
    ran(pair)
    assert again == [(409, "busy")]
    assert check.run(desk, pair.desk, "dev_000000000000")[0] == 404


def test_one_lines_fault_costs_no_other(pair: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(_self: Any) -> Any:
        raise RuntimeError("secret")

    monkeypatch.setattr(check._Check, "apps", broken)
    lines = ran(pair)
    assert lines["apps"]["state"] == "failed" and "secret" not in lines["apps"]["reason"]
    assert lines["memory"]["state"] == "works"


def test_work_asks_and_starts_nothing(pair: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    offer = {"repo": "a" * 40, "free": 1, "agents": ["claude"], "has": []}
    said: dict[str, Any] = {"offers": [offer]}
    monkeypatch.setattr(pair.laptop.helping, "offers", lambda _peer: said)
    taken: list[Any] = []
    monkeypatch.setattr(pair.laptop.helping, "take", lambda *a: taken.append(a))
    assert "is not on this computer" in ran(pair)["work"]["reason"]
    monkeypatch.setattr(check._Check, "_repositories", lambda _self, wanted: wanted)
    line = ran(pair)["work"]
    assert (line["state"], line["reason"]) == ("works", "Laptop would take a piece. None was sent.")
    why = said_as("helping.busy")
    said = {"offers": [{**offer, "free": 0}], "reason": why.text, "reason_code": why.code}
    line = ran(pair)["work"]
    assert line["state"] == "not_ready" and "All the agents" in line["reason"]
    assert line["reason_code"]["values"]["why"] == why.code  # worded whole in the person's language
    assert taken == []


def test_an_older_athena_is_asked_nothing_it_would_keep_as_the_persons(
    pair: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    says(pair, monkeypatch, wire=None)
    line = ran(pair)["message"]
    assert line["state"] == "not_ready" and "too old" in line["reason"]
    assert pair.laptop.conversation.list("", 5) == []


def test_clearing_needs_no_other_computer(daemon: Daemon) -> None:
    daemon.memory.append_episode("", f"{check.MARK} (chk_old)")
    assert daemon.peers is None and check.clear(daemon) == 1 and check.clear(daemon) == 0


def test_the_memory_takes_seconds_with_both_running_as_they_do(
    two: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The other computer's own thread, which looks by itself once a minute: it is asked, not waited for."""
    allow(two, two.desk, two.laptop, "Laptop", list(GRANTS))
    allow(two, two.laptop, two.desk, "Desk", list(GRANTS))
    puller = replicate._PULLERS[two.peers(two.laptop)]
    puller.start()
    until = time.monotonic() + 10
    while puller.view(two.id(two.desk)) is None and time.monotonic() < until:
        time.sleep(0.02)  # the look every start takes
    monkeypatch.setattr(check, "MEMORY_WAIT_S", 20.0)  # its own next look would come too late
    peers = two.peers(two.desk)
    row = peers.registry.get(two.id(two.laptop))
    assert row is not None
    try:
        assert check._Check(peers, two.desk, row).memory() == check.WORKS
    finally:
        puller.close()
    assert marked(two.desk) == marked(two.laptop) == []
