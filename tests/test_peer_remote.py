"""The remote composer (ADR 0017): a peer's message runs as a turn on the receiving daemon, its
events are buffered and streamed back, its cards are answered through /peer/decisions, and the
asking PC relays all of it through loopback routes. Two daemons over a real loopback socket."""

from __future__ import annotations

import io
import json
import threading
from collections import Counter
from collections.abc import Iterable, Iterator
from http.client import HTTPConnection
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import engine as engine_mod
from athena.app import Daemon
from athena.contracts import LINK_LABEL_MAX, ActionName
from athena.keys import KeyStore
from athena.peer import remote
from athena.peer.listener import build_peer_handler
from athena.peer.registry import PeerRow
from athena.server import create_app
from peer_kit import host

TOKEN = "t"
H = {"Authorization": f"Bearer {TOKEN}"}
ASKER = "dev_bbbbbbbbbbbb"
OTHER = "dev_cccccccccccc"
NARROW = "dev_dddddddddddd"
MESSAGE = "hello there"


def kind(thread: threading.Thread) -> str:
    """A thread's name without its number: `Thread-7 (process_request_thread)` is a request handler."""
    name = thread.name
    return name[name.index("(") + 1 : -1] if name.endswith(")") and "(" in name else name


class Rig:
    """The receiving daemon (A, with a listener) and the asking PC's daemon (B, with a key for A).

    Its teardown is deterministic: a remote turn's worker has finished before the stores it writes
    close, and no thread the rig started outlives it. A failure here says what it needs to be read
    (:meth:`state`), and nothing a message said."""

    def __init__(self, root: Path) -> None:
        self.before = set(threading.enumerate())
        self.a = Daemon.open(None)
        self.b = Daemon.open(None)
        self.host_a = host(root / "a")
        self.host_b = host(root / "b")
        self.a.peers, self.b.peers = self.host_a, self.host_b
        for peer_id, grants, token in (
            (ASKER, ["chat", "approve"], "tok"),
            (OTHER, ["chat"], "tok-other"),
            (NARROW, ["memory"], "tok-narrow"),
        ):
            self.host_a.registry.admit(
                peer_id, name=f"Peer {peer_id[-1]}", kind="pc", grants=grants, token=token, expires_days=None
            )
        self.host_a.reconcile()
        assert self.host_a.bound is not None
        self.port = self.host_a.bound[1]
        self.a_id = self.host_a.identity.identity.device_id
        self.host_b.keys.keep(self.a_id, f"http://127.0.0.1:{self.port}", "tok")
        self.client_a = TestClient(create_app(self.a, TOKEN), headers=H)
        self.client_b = TestClient(create_app(self.b, TOKEN), headers=H)

    def state(self, seen: Iterable[str] = ()) -> str:
        """The engine A chose and who chose it, the listener, the threads the rig started, and the
        event types ``seen``: what a failure needs, without a word of any message."""
        engine, source = engine_mod.decide(KeyStore(self.a.data_dir), self.a.settings.engine_choice())
        threads = dict(Counter(kind(t) for t in threading.enumerate() if t not in self.before))
        listener = self.host_a.bound
        return f"engine {engine} ({source}), listener {listener}, threads {threads}, events {list(seen)}"

    def _exchange(
        self, method: str, path: str, body: str | None, headers: dict[str, str]
    ) -> tuple[int, bytes]:
        connection = HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            connection.request(method, path, body=body, headers=headers)
            answer = connection.getresponse()
            return answer.status, answer.read()
        except OSError as exc:  # a reset or a timeout names the moment, not only the exception
            raise AssertionError(f"{method} {path}: {type(exc).__name__}; {self.state()}") from exc
        finally:
            connection.close()

    def get(self, path: str, token: str | None = "tok") -> tuple[int, str]:
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        status, raw = self._exchange("GET", path, None, headers)
        return status, raw.decode("utf-8")

    def post(self, path: str, body: dict[str, Any], token: str = "tok") -> tuple[int, dict[str, Any]]:
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
        status, raw = self._exchange("POST", path, json.dumps(body), headers)
        return status, json.loads(raw or b"{}")

    def close(self) -> None:
        workers = [t for t in threading.enumerate() if t.name == "peer-remote" and t not in self.before]
        for worker in workers:  # a remote turn finishes before the stores it writes close
            worker.join(timeout=10)
        unfinished = [t.name for t in workers if t.is_alive()]
        self.host_a.close()
        self.host_b.close()
        self.a.store.close()
        self.b.store.close()
        left = [t for t in threading.enumerate() if t not in self.before]
        for thread in left:
            thread.join(timeout=5)
        outlived = sorted(kind(t) for t in left if t.is_alive())
        assert (unfinished, outlived) == ([], []), f"threads still running after the rig closed: {outlived}"


@pytest.fixture
def rig(tmp_path: Path) -> Iterator[Rig]:
    made = Rig(tmp_path)
    yield made
    made.close()


def frames(text: str) -> list[tuple[int | None, dict[str, Any]]]:
    out: list[tuple[int | None, dict[str, Any]]] = []
    for block in text.split("\n\n"):
        lines = block.splitlines()
        data = [line[6:] for line in lines if line.startswith("data: ")]
        if data:
            ident = next((int(line[4:]) for line in lines if line.startswith("id: ")), None)
            out.append((ident, json.loads(data[0])))
    return out


def send(rig: Rig, text: str = MESSAGE, token: str = "tok") -> str:
    status, body = rig.post("/peer/message", {"text": text}, token)
    assert status == 200, body
    assert body["ok"] and body["request_id"].startswith("job_")
    return str(body["request_id"])


def test_a_message_runs_as_a_turn_and_its_events_stream_back(rig: Rig) -> None:
    request_id = send(rig)
    status, text = rig.get(f"/peer/turns/{request_id}")
    assert status == 200
    got = frames(text)
    kinds = [event["kind"] for _, event in got]
    assert kinds[0] == "turn.started" and "text.delta" in kinds
    assert kinds[-2:] == ["turn.finished", "remote.closed"]
    assert [i for i, _ in got[:-1]] == list(range(len(got) - 1))  # every event carries its index
    closed = got[-1][1]
    assert closed["reason"] == "finished" and closed["footer"] == "" and closed["showing"] == closed["total"]
    finished = got[-2][1]
    assert finished["waiting"] is False and finished["text"]
    # The daemon ran it: it is in Athena's own conversation.
    assert [t["role"] for t in rig.a.conversation.list("")] == ["person", "athena"]


def test_a_reader_resumes_from_the_count_it_has(rig: Rig) -> None:
    request_id = send(rig)
    _, whole = rig.get(f"/peer/turns/{request_id}")
    everything = frames(whole)
    _, rest = rig.get(f"/peer/turns/{request_id}?from=2")
    assert [i for i, _ in frames(rest)] == [i for i, _ in everything[2:]]
    _, junk = rig.get(f"/peer/turns/{request_id}?from=%C2%B2")  # "squared" is not a number
    assert frames(junk)[0][0] == 0


def test_only_the_sender_reads_its_turn_and_it_needs_chat(rig: Rig) -> None:
    request_id = send(rig)
    status, body = rig.get(f"/peer/turns/{request_id}", token="tok-other")
    assert status == 403 and json.loads(body)["error"] == "not_sender"
    status, body = rig.get(f"/peer/turns/{request_id}", token="tok-narrow")
    assert status == 403 and json.loads(body)["error"] == "grant_missing"
    assert rig.get(f"/peer/turns/{request_id}", token=None)[0] == 401
    assert rig.get("/peer/turns/job_000000000000")[0] == 404
    assert rig.get("/peer/turns/..%2fhello")[0] == 404
    assert rig.post("/peer/message", {"text": "x"}, "tok-narrow")[0] == 403


def test_a_message_is_checked_before_a_turn_starts(rig: Rig) -> None:
    assert rig.post("/peer/message", {})[0] == 400
    assert rig.post("/peer/message", {"text": "   "})[0] == 400
    assert rig.post("/peer/message", {"text": 7})[0] == 400
    too_long = rig.post("/peer/message", {"text": "x" * (remote.MAX_TEXT_CHARS + 1)})
    assert too_long[0] == 400 and "8000" in too_long[1]["reason"]
    assert rig.a.conversation.list("") == []
    assert rig.post("/peer/message", {"text": "x" * remote.MAX_TEXT_CHARS})[0] == 200


def test_an_app_that_asks_is_named_and_the_persons_own_box_names_none(rig: Rig) -> None:
    for wrong in ("", " \u200b ", 7, "x" * (LINK_LABEL_MAX + 1), ["Claude"], False):
        status, body = rig.post("/peer/message", {"text": MESSAGE, "app": wrong})
        assert status == 400 and "app names who asks" in body["reason"], wrong
    assert rig.a.conversation.list("") == []
    status, body = rig.post("/peer/message", {"text": MESSAGE, "app": " Cla\u202eude\n"})
    assert status == 200
    rig.get(f"/peer/turns/{body['request_id']}")
    assert [(t["role"], t["app"]) for t in rig.a.conversation.list("")] == [
        ("app", "Claude on Peer b"),
        ("athena", "Claude on Peer b"),
    ]
    # the window's box is the person's, whatever stands beside its text
    sent = rig.client_b.post(f"/devices/{rig.a_id}/message", json={"text": MESSAGE, "app": "Claude"})
    rig.get(f"/peer/turns/{sent.json()['request_id']}")
    assert [t["role"] for t in rig.a.conversation.list("")][2:] == ["person", "athena"]


def test_no_engine_is_a_503_and_leaves_nothing_behind(rig: Rig, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ATHENA_ENGINE", "muse")  # chosen, with no key
    status, body = rig.post("/peer/message", {"text": MESSAGE})
    assert status == 503 and body["error"] == "engine_unavailable" and body["reason"]
    assert rig.a.conversation.list("") == []


def test_a_waiting_card_is_listed_and_answered_through_the_gate(rig: Rig) -> None:
    space = rig.a.spaces.create({"name": "Tea"})["id"]
    run = rig.client_a.post("/run", json={"text": "brief: grow better tea", "space_id": space})
    events = [json.loads(line) for line in run.text.splitlines()]
    cards = [e["card"] for e in events if e["type"] == "card"]
    assert len(cards) == 1, rig.state(e["type"] for e in events)  # the simulated engine files one
    card = cards[0]

    status, body = rig.get("/peer/decisions")
    pending = json.loads(body)["pending"]
    assert status == 200 and [c["id"] for c in pending] == [card["id"]]
    assert pending[0]["action"] == "propose_brief" and pending[0]["rationale"] and pending[0]["params"]

    assert rig.post(f"/peer/decisions/{card['id']}", {"choice": "maybe"})[0] == 400
    assert rig.post(f"/peer/decisions/{card['id']}", {"choice": "approve"}, "tok-other")[0] == 403
    status, answered = rig.post(f"/peer/decisions/{card['id']}", {"choice": "approve"})
    assert status == 200 and answered["state"] == "approved"
    assert rig.a.spaces.get(space)["brief"] == "grow better tea"  # the executor ran in the daemon
    again = rig.post(f"/peer/decisions/{card['id']}", {"choice": "approve"})
    assert again == (status, answered)  # the same answer again: a retried request runs nothing
    refused = rig.post(f"/peer/decisions/{card['id']}", {"choice": "decline"})
    assert refused[0] == 409 and refused[1]["error"] == "already_decided"
    assert rig.post("/peer/decisions/card_000000000000", {"choice": "approve"})[0] == 404
    assert json.loads(rig.get("/peer/decisions")[1])["pending"] == []


def test_a_line_of_merges_is_listed_in_the_order_it_is_signed(rig: Rig) -> None:
    def filed(run: str, *on: str, action: ActionName = "run_merge") -> str:
        under = [{"run": one, "goal": one} for one in on]
        return rig.a.gate.file("", action, {"run": run, "builds_on": under}, run)["id"]

    first = filed("one")
    other = filed("another", action="remember")
    second = filed("two", "one")
    third = filed("three", "two", "one")
    alone = filed("alone")
    assert [c["id"] for c in rig.a.gate.list("waiting")] == [alone, third, second, other, first]
    listed = json.loads(rig.get("/peer/decisions")[1])["pending"]
    assert [c["id"] for c in listed] == [alone, first, second, third, other]


def test_a_peer_without_approve_cannot_list_cards(rig: Rig) -> None:
    status, body = rig.get("/peer/decisions", token="tok-other")
    assert status == 403 and json.loads(body)["error"] == "grant_missing"


class Wire(io.BytesIO):
    """What the caller sent, as the listener's handler reads it; still readable after it closes."""

    def close(self) -> None:
        return


class Connection:
    """A socket for the handler without the network: the bytes it reads and the bytes it writes."""

    def __init__(self, data: bytes) -> None:
        self.inbound = Wire(data)
        self.outbound = bytearray()

    def makefile(self, *_args: Any, **_kwargs: Any) -> Wire:
        return self.inbound  # the handler writes through sendall

    def sendall(self, data: bytes) -> None:
        self.outbound += data

    def settimeout(self, _seconds: float | None) -> None:
        return


@pytest.mark.parametrize(
    ("path", "token", "word"),
    [
        ("/peer/decisions/card_000000000000", "tok-other", "grant_missing"),
        ("/peer/message", "tok-narrow", "grant_missing"),
        ("/peer/message", "not-a-token", "unauthorized"),
        ("/peer/nowhere", "tok", "not_found"),
    ],
)
def test_a_refusal_reads_the_body_it_was_sent_before_it_answers(
    rig: Rig, path: str, token: str, word: str
) -> None:
    """A socket closed with bytes still unread sends a reset, and Windows then drops the reply the
    caller had not read: the refusal arrived as a ConnectionAbortedError (8 of 200 soak runs of the
    gate test, 21 Dec). The client sends the body after the head, so the handler must read it."""
    body = json.dumps({"choice": "approve", "text": "x" * 4000}).encode()
    head = (
        f"POST {path} HTTP/1.1\r\nHost: peer\r\nAuthorization: Bearer {token}\r\n"
        f"Content-Type: application/json\r\nContent-Length: {len(body)}\r\n\r\n"
    )
    wire = Connection(head.encode() + body)
    build_peer_handler(rig.host_a)(wire, ("127.0.0.1", 50000), None)
    assert wire.inbound.tell() == len(head) + len(body)  # all of it read: the close is not a reset
    reply = bytes(wire.outbound).decode()
    assert reply.startswith("HTTP/1.1 4") and f'"error": "{word}"' in reply


def test_the_asking_pc_sends_and_reads_through_its_loopback(rig: Rig) -> None:
    sent = rig.client_b.post(f"/devices/{rig.a_id}/message", json={"text": MESSAGE})
    assert sent.status_code == 200, sent.text
    request_id = sent.json()["request_id"]
    assert sent.json()["peer_id"] == rig.a_id
    relayed = rig.client_b.get(f"/devices/{rig.a_id}/turns/{request_id}?from=0")
    assert relayed.status_code == 200 and relayed.headers["content-type"].startswith("text/event-stream")
    got = frames(relayed.text)
    assert got[-1][1]["kind"] == "remote.closed" and got[-1][1]["reason"] == "finished"
    assert any(event["kind"] == "text.delta" for _, event in got)
    tail = rig.client_b.get(f"/devices/{rig.a_id}/turns/{request_id}?from=2")
    assert [i for i, _ in frames(tail.text)] == [i for i, _ in got[2:]]


def test_the_relay_says_why_it_could_not(rig: Rig) -> None:
    assert rig.client_b.post(f"/devices/{ASKER}/message", json={"text": "x"}).status_code == 404
    assert rig.client_b.post(f"/devices/{rig.a_id}/message", json={"text": ""}).status_code == 400
    assert rig.client_b.post(f"/devices/{rig.a_id}/message", content=b"nope").status_code == 400
    assert rig.client_b.get(f"/devices/{ASKER}/turns/job_000000000000").status_code == 404
    assert rig.client_b.get(f"/devices/{rig.a_id}/turns/not-an-id").status_code == 400
    missing = rig.client_b.get(f"/devices/{rig.a_id}/turns/job_000000000000")
    assert missing.status_code == 404 and missing.json()["error"] == "not_found"
    # A peer that has stopped listening is "unreachable", reported as a word, not a hang.
    rig.host_a.close()
    down = rig.client_b.post(f"/devices/{rig.a_id}/message", json={"text": "x"})
    assert down.status_code == 502 and down.json()["error"] == "peer_unreachable"
    gone = rig.client_b.get(f"/devices/{rig.a_id}/turns/job_000000000000")
    assert gone.status_code == 502 and gone.json()["error"] == "peer_unreachable"


def test_the_loopback_relay_needs_the_daemon_token(rig: Rig) -> None:
    bare = TestClient(create_app(rig.b, TOKEN))
    assert bare.post(f"/devices/{rig.a_id}/message", json={"text": "x"}).status_code == 401
    assert bare.get(f"/devices/{rig.a_id}/turns/job_000000000000").status_code == 401


# --- the buffer, without sockets ---------------------------------------------------------------


def row(peer_id: str = ASKER) -> PeerRow:
    return PeerRow(  # type: ignore[call-arg]
        peer_id=peer_id, name="P", kind="pc", grants=("chat",), token_sha256="x", created="", expires=None
    )


def test_one_peer_may_have_only_a_few_turns_running() -> None:
    turns = remote.RemoteTurns()
    held = [turns.file(row()) for _ in range(remote.MAX_WAITING_PER_PEER)]
    with pytest.raises(remote.PeerBusy):
        turns.file(row())
    turns.file(row(OTHER))  # another peer is not held up by it
    turns.close(held[0], "finished")
    turns.file(row())  # a closed one no longer counts


def test_the_buffer_keeps_a_cap_and_says_what_it_dropped() -> None:
    turns = remote.RemoteTurns()
    turn = turns.file(row())
    for n in range(remote.MAX_DELTAS + 5):
        turns.append(turn, {"kind": "text.delta", "text": str(n)})
    turns.close(turn, "finished")
    turns.append(turn, {"kind": "text.delta", "text": "late"})  # a closed turn takes no more
    assert turn.closed is not None and turn.total == remote.MAX_DELTAS + 5
    assert turn.closed["footer"] == f"(showing {remote.MAX_DELTAS} of {remote.MAX_DELTAS + 5})"


def drained(deltas: int, *after: dict[str, Any]) -> tuple[remote.RemoteTurns, remote.RemoteTurn]:
    """A turn of ``deltas`` two-character deltas, then ``after``, through the worker's own drain."""
    turns = remote.RemoteTurns()
    turn = turns.file(row())
    words = ({"type": "text", "delta": "x "} for _ in range(deltas))
    remote._drain(turns, turn, {"type": "start", "turn_id": "turn_1"}, (e for s in (words, after) for e in s))
    return turns, turn


CARD = {"type": "card", "card": {"id": "card_1", "action": "propose_brief", "label": "L"}}
DONE = {"type": "done", "turn_id": "turn_1", "waiting": True}


@pytest.mark.parametrize("deltas", [1500, 1998, 2500, 6000])
def test_a_long_reply_keeps_its_card_and_its_finish_with_the_whole_text(deltas: int) -> None:
    turns, turn = drained(deltas, CARD, DONE)
    got = frames("".join(turns.frames(turn)))
    assert [e["kind"] for _, e in got[-3:]] == ["decision.requested", "turn.finished", "remote.closed"]
    assert got[-2][1]["text"] == ("x " * deltas).strip()
    # Ids stay the position in what was kept, so a reader that comes back with `from` misses nothing.
    assert [i for i, _ in got[:-1]] == list(range(len(got) - 1))
    resumed = frames("".join(turns.frames(turn, len(got) - 3)))
    assert resumed == got[-3:]
    closed = got[-1][1]
    assert (closed["showing"], closed["total"]) == (len(got) - 1, deltas + 3)
    assert bool(closed["footer"]) == (closed["showing"] < closed["total"])


def test_a_long_reply_that_stops_keeps_its_error() -> None:
    _, turn = drained(2500, {"type": "error", "error": "engine_unavailable", "reason": "it stopped"})
    assert turn.events[-1] == {"kind": "turn.error", "reason": "engine_unavailable", "detail": "it stopped"}
    assert turn.closed is not None and turn.closed["reason"] == "error"


def test_a_runaway_turn_stays_bounded_and_still_ends() -> None:
    tool = {"type": "tool", "name": "recall", "label": "Looked"}
    over = remote.MAX_STEPS + 50
    error = {"type": "error", "error": "engine_unavailable", "reason": "it stopped"}
    _, turn = drained(remote.MAX_DELTAS + 50, *[tool] * over, DONE, *[error] * 50)
    kinds = [e["kind"] for e in turn.events]
    assert kinds.count("text.delta") == remote.MAX_DELTAS
    assert len(kinds) == remote.MAX_DELTAS + remote.MAX_STEPS + 2  # one finish and one error past it
    assert kinds[-2:] == ["turn.finished", "turn.error"]
    assert turn.closed is not None and turn.closed["total"] == remote.MAX_DELTAS + 50 + over + 52


def test_the_finish_text_is_cut_at_its_ceiling_and_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(remote, "MAX_REPLY_CHARS", 5)
    _, turn = drained(4, DONE)
    assert turn.events[-1]["text"] == "x x x\n(showing 5 of 8)"


def test_a_turn_nobody_touched_is_forgotten_and_a_quiet_stream_ends_open() -> None:
    now = [0.0]
    turns = remote.RemoteTurns(clock=lambda: now[0], ttl_s=10.0, quiet_s=0.05)
    turn = turns.file(row())
    out = list(turns.frames(turn))
    assert len(out) == 1 and "retry: 1000" in out[0]  # no events, not closed: ended, reader returns
    now[0] = 11.0
    assert turns.get(turn.request_id) is None and turn.closed is not None
    assert turn.closed["reason"] == "expired"


def test_shape_translates_the_daemons_events_to_the_peer_wire() -> None:
    assert remote.shape({"type": "text", "delta": "hi"}) == {"kind": "text.delta", "text": "hi"}
    error = remote.shape({"type": "error", "error": "engine_unavailable", "reason": "no"})
    assert error == {"kind": "turn.error", "reason": "engine_unavailable", "detail": "no"}
    card = remote.shape({"type": "card", "card": {"id": "card_1", "action": "propose_brief", "label": "L"}})
    assert card is not None and card["kind"] == "decision.requested" and card["id"] == "card_1"
    assert remote.shape({"type": "sketch"}) is None


def test_a_card_says_on_the_phone_too_that_a_signature_sends_the_piece() -> None:
    card: Any = {"id": "c", "action": "run_merge", "label": "A piece.", "created": "", "args": {}}
    assert remote.card_view(card)["rationale"] == "A piece."
    card["args"] = {"sends": "github.com/x/y"}
    assert remote.card_view(card)["rationale"] == "A piece. Signed, it is sent to github.com/x/y as well."
