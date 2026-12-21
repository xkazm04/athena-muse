"""A send that may have gone never goes again by itself (ADR 0035 as amended by ADR 0056). A search of Sent
mail that finds nothing is not proof that nothing went (Gmail can show a send late, or give it another
Message-ID), so an uncertain send allows reads only: found, it is recorded as sent; not found, nothing is
posted and the person is asked. Sending it again is the person's decision, signed after they were told
it was not found. A retry never spends a renewed Auto limit."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.connectors.providers import gmail
from athena.twins import missions
from missions_kit import THEM, MissionEngine, MissionWorld, live_twin, use
from test_twin_missions import asked_thread, get, sign, start, waiting
from test_twin_send_checks import held


class Lagging(MissionWorld):
    """A Gmail that took a send but does not show it yet (`lag`): it is in neither the thread nor a
    Sent mail search until `catch_up`."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.lag = False
        self.hidden: list[tuple[str, dict[str, Any]]] = []

    def answer(self, method: str, address: str, headers: Mapping[str, str], body: bytes | None) -> Any:
        sent = len(self.sent)
        got = super().answer(method, address, headers, body)
        if self.lag and len(self.sent) > sent:
            tid = self.sent[-1]["thread_id"]
            self.hidden.append((tid, self.threads[tid].pop()))
        return got

    def _search(self, query: str) -> Any:
        if self.hidden:
            return 200, {"messages": []}
        return super()._search(query)

    def catch_up(self) -> None:
        self.lag = False
        for tid, message in self.hidden:
            self.threads.setdefault(tid, []).append(message)
        self.hidden.clear()


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> Lagging:
    return Lagging(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def gmail_grant(world: MissionWorld, twin_id: str) -> dict[str, Any]:
    channel = next(c for c in world.get(twin_id)["channels"] if c["kind"] == "gmail")
    return dict(channel["grant"])


def lost_and_not_shown(world: Lagging) -> None:
    """The next send goes through, nobody hears, and Gmail does not show it yet."""
    world.lost, world.lag = True, True


# --- signed --------------------------------------------------------------------------------------------


def test_a_signed_send_not_found_is_never_posted_again_until_the_person_asks(
    world: Lagging, engine: MissionEngine
) -> None:
    twin_id, mission, card = held(world, engine)
    lost_and_not_shown(world)
    assert sign(world, card["id"], status=400)["reason"] == missions.UNCONFIRMED_SIGN
    world.lost = False
    # signing again only looks: not found is not proof, so nothing is posted and the person is told
    assert sign(world, card["id"], status=400)["reason"] == missions.NOT_FOUND_SIGN
    assert len(world.sent) == 1
    (again,) = waiting(world)
    assert again["id"] == card["id"] and again["args"]["resend"] is True
    assert again["label"].startswith("Send again to")
    # the signature after that is the person's decision to send it again: once, with the same key
    key = card["args"]["idempotency_key"]
    world.lag = False
    assert sign(world, card["id"])["outcome"] == f"Sent to {THEM}."
    assert [s["key"] for s in world.sent] == [key, key]
    assert get(world, twin_id, mission["id"])["turns"][-1]["text"] == world.sent[-1]["text"]


def test_a_send_asked_again_is_found_when_gmail_catches_up_and_never_posted(
    world: Lagging, engine: MissionEngine
) -> None:
    _, _, card = held(world, engine)
    lost_and_not_shown(world)
    sign(world, card["id"], status=400)
    world.lost = False
    sign(world, card["id"], status=400)  # not found yet: it asks
    world.catch_up()
    assert sign(world, card["id"])["outcome"] == missions.FOUND_SIGN  # it looks first, every time
    assert len(world.sent) == 1


def test_a_resend_that_goes_unconfirmed_again_asks_again(world: Lagging, engine: MissionEngine) -> None:
    _, _, card = held(world, engine)
    lost_and_not_shown(world)
    sign(world, card["id"], status=400)
    sign(world, card["id"], status=400)
    assert sign(world, card["id"], status=400)["reason"] == missions.UNCONFIRMED_SIGN  # lost again
    world.lost = False
    assert len(world.sent) == 2
    assert sign(world, card["id"], status=400)["reason"] == missions.NOT_FOUND_SIGN  # it only looks
    assert len(world.sent) == 2


# --- automatic ----------------------------------------------------------------------------------------


def test_an_automatic_send_not_found_is_never_sent_again_on_its_own(
    world: Lagging, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    lost_and_not_shown(world)
    mission = start(world, twin_id)
    assert mission["note"] == missions.UNCONFIRMED_NOTE and len(world.sent) == 1
    world.lost = False
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    assert len(world.sent) == 1  # nothing posted on its own
    (card,) = waiting(world)
    key = world.sent[0]["key"]
    assert card["args"]["resend"] is True and card["args"]["idempotency_key"] == key
    assert card["args"]["pending"]["key"] == key and card["label"].startswith("Send again to")
    assert missions.MAY_HAVE_GONE in card["args"]["risks"]
    assert engine.calls == ["judge", "draft"]  # the same message, not a new draft
    assert missions.run(daemon, engine, twin_id, mission["id"]) is False  # it waits on the person
    world.catch_up()
    assert sign(world, card["id"])["outcome"] == missions.FOUND_SIGN  # the signature looks first
    assert len(world.sent) == 1


def test_a_retry_never_spends_a_renewed_auto_limit(
    world: Lagging, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    world.send_status = 503  # no answer, and it did not go
    mission = start(world, twin_id)
    assert mission["note"] == missions.UNCONFIRMED_NOTE
    world.send_status = 200
    split = {"first_message": "assist", "reply": "auto"}  # the person renews Auto for one send
    world.post(
        twin_id,
        "twin_autonomy",
        {"channel": "gmail", "autonomy": "auto", "bar": 80, "split": split, "sends": 1},
    )
    assert gmail_grant(world, twin_id)["left"] == 1
    missions.run(daemon, engine, twin_id, mission["id"])
    assert world.sent == []  # the old try is the person's to send again, not the new limit's
    assert gmail_grant(world, twin_id)["left"] == 1
    (card,) = waiting(world)
    sign(world, card["id"])  # held as a card that may send again: the person signs, it looks first
    assert len(world.sent) == 1 and gmail_grant(world, twin_id)["left"] == 1


# --- Sent mail, page by page -------------------------------------------------------------------------


def test_sent_mail_is_read_past_the_first_page() -> None:
    key = "tw0123456789abcdef"
    asked: list[str] = []
    others = [{"id": f"m{n:03d}", "threadId": "th1"} for n in range(30)]
    mine = {"id": "mine001", "threadId": "th9"}
    pages = {"": (others[:12], "p2"), "p2": (others[12:24], "p3"), "p3": ([*others[24:], mine], "")}

    def request(method: str, url: str, body: Any) -> tuple[int, Any]:
        asked.append(url)
        if "rfc822msgid" in url:
            return 200, {"resultSizeEstimate": 0}
        if "/messages?" in url:
            token = url.split("pageToken=")[1].split("&")[0] if "pageToken=" in url else ""
            hits, nxt = pages[token]
            return 200, {"messages": hits, **({"nextPageToken": nxt} if nxt else {})}
        wanted = url.split("/messages/")[1].split("?")[0]
        header = key if wanted == "mine001" else "tw-someone-else"
        headers = [{"name": "X-Athena-Key", "value": header}]
        return 200, {"id": wanted, "threadId": "th9", "payload": {"headers": headers}}

    assert gmail.find_sent(request, key, THEM) == (200, {"id": "mine001", "thread_id": "th9"})
    assert sum("pageToken=" in u for u in asked) == 2


def test_sent_mail_is_read_only_so_far() -> None:
    reads: list[str] = []

    def request(method: str, url: str, body: Any) -> tuple[int, Any]:
        reads.append(url)
        if "rfc822msgid" in url:
            return 200, {}
        if "/messages?" in url:
            n = sum("/messages?" in u for u in reads)
            return 200, {"messages": [{"id": f"x{n}{i:02d}"} for i in range(50)], "nextPageToken": f"t{n}"}
        return 200, {"payload": {"headers": [{"name": "X-Athena-Key", "value": "tw-other-key"}]}}

    assert gmail.find_sent(request, "tw0123456789abcdef", THEM) == (200, None)
    assert sum("?format=metadata" in u for u in reads) == gmail.SENT_LOOKS


def test_a_look_that_finds_nothing_keeps_the_send_unknown_even_within_one_second(
    world: Lagging, engine: MissionEngine, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    from athena import operations

    monkeypatch.setattr(operations, "now_iso", lambda: "2026-12-21T09:00:00Z")  # every try in one second
    _, _, card = held(world, engine)
    lost_and_not_shown(world)
    sign(world, card["id"], status=400)
    world.lost = False
    assert sign(world, card["id"], status=400)["reason"] == missions.NOT_FOUND_SIGN
    key = card["args"]["idempotency_key"]
    first, looked = daemon.receipts.by_key(key)
    assert (first["outcome"], looked["outcome"]) == ("unknown", "unknown")  # still may have gone
    assert looked["reason"] == missions.NOT_FOUND_SIGN
