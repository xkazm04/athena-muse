"""ADR 0084: each event has an id, a window that reconnects hears what it missed or `resync`, and the
events the port's windows read again on (twin, receipt, spend, memory) are published."""

from __future__ import annotations

import asyncio
import json
from typing import Any

from starlette.testclient import TestClient

from athena import contracts
from athena.app import Daemon
from athena.contracts import AppEvent
from athena.events import QUEUE_MAX, RING_MAX, Events
from athena.server import create_app


def _take(events: Events, last: str | None, n: int, publish: list[AppEvent]) -> list[tuple[str, AppEvent]]:
    """Publish `publish`, then subscribe from `last` and take `n` events."""

    async def main() -> list[tuple[str, AppEvent]]:
        for event in publish:
            events.publish(event)
        it = events.subscribe_from(last)
        got = [await asyncio.wait_for(anext(it), 2) for _ in range(n)]
        await it.aclose()  # type: ignore[attr-defined]
        return got

    return asyncio.run(main())


def _space(i: int) -> AppEvent:
    return {"type": "active_space", "space_id": str(i)}


def test_a_window_that_reconnects_hears_what_it_missed_in_order() -> None:
    events = Events()
    for i in range(3):
        events.publish(_space(i))
    got = _take(events, events.event_id(1), 4, [_space(3), _space(4)])
    assert [e for _, e in got] == [_space(1), _space(2), _space(3), _space(4)]
    assert [i for i, _ in got] == [events.event_id(n) for n in (2, 3, 4, 5)]


def test_a_window_that_missed_nothing_hears_only_what_comes_next() -> None:
    events = Events()
    events.publish(_space(0))

    async def main() -> tuple[str, AppEvent]:
        it = events.subscribe_from(events.event_id(1))
        pending = asyncio.ensure_future(anext(it))
        await asyncio.sleep(0.05)
        events.publish(_space(1))
        got = await asyncio.wait_for(pending, 2)
        await it.aclose()  # type: ignore[attr-defined]
        return got

    assert asyncio.run(main()) == (events.event_id(2), _space(1))


def test_an_id_it_cannot_place_is_a_resync_first() -> None:
    events = Events()
    events.publish(_space(0))
    for last in ("other.1", f"{events.boot}.x", f"{events.boot}.99", "nonsense"):
        assert _take(events, last, 1, [])[0][1] == {"type": "resync"}, last


def test_an_id_older_than_the_ring_is_a_resync_first() -> None:
    events = Events()
    for i in range(RING_MAX + 5):
        events.publish(_space(i))
    assert _take(events, events.event_id(2), 1, [])[0][1] == {"type": "resync"}
    kept = _take(events, events.event_id(5), 1, [])[0]
    assert kept == (events.event_id(6), _space(5))


def test_a_window_too_slow_hears_resync_once_it_has_caught_up() -> None:
    events = Events()

    async def main() -> list[AppEvent]:
        it = events.subscribe_from()
        first = asyncio.ensure_future(anext(it))
        await asyncio.sleep(0.05)
        for i in range(QUEUE_MAX + 20):
            events.publish(_space(i))
        await asyncio.sleep(0.05)
        got = [(await first)[1]]
        while got[-1] != {"type": "resync"} and len(got) <= QUEUE_MAX + 20:
            got.append((await asyncio.wait_for(anext(it), 2))[1])
        await it.aclose()  # type: ignore[attr-defined]
        return got

    got = asyncio.run(main())
    assert got[-1] == {"type": "resync"}  # told once the queue it could keep was drained
    assert len(got) <= QUEUE_MAX + 2 and got[0] == _space(0)


def _stream(daemon: Daemon, headers: list[tuple[bytes, bytes]], query: bytes, publish: int) -> str:
    """Drive /events over ASGI until `publish` events after the ready line have come, then disconnect."""
    app = create_app(daemon, token="t")

    async def main() -> str:
        sent = asyncio.Event()
        body = b""

        async def receive() -> dict[str, Any]:
            await sent.wait()
            return {"type": "http.disconnect"}

        async def send(message: dict[str, Any]) -> None:
            nonlocal body
            if message["type"] == "http.response.body":
                body += message.get("body", b"")
                if body.count(b"data: ") >= publish:
                    sent.set()

        scope = {
            "type": "http", "method": "GET", "path": "/events", "raw_path": b"/events", "root_path": "",
            "query_string": b"token=t" + query, "headers": headers, "scheme": "http",
            "server": ("127.0.0.1", 1), "client": ("127.0.0.1", 2), "http_version": "1.1",
        }  # fmt: skip
        task = asyncio.ensure_future(app(scope, receive, send))
        await asyncio.wait_for(task, 3)
        return body.decode()

    return asyncio.run(main())


def _frames(text: str) -> list[tuple[str, dict[str, Any]]]:
    out = []
    for block in text.split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines() if not line.startswith(":"))
        if "data" in lines:
            out.append((lines["id"], json.loads(lines["data"])))
    return out


def test_the_stream_sends_ids_and_resumes_from_the_header_or_the_query(daemon: Daemon) -> None:
    for i in range(3):
        daemon.events.publish(_space(i))
    first = daemon.events.event_id(1)
    by_header = _frames(_stream(daemon, [(b"last-event-id", first.encode())], b"", 2))
    by_query = _frames(_stream(daemon, [], b"&last_event_id=" + first.encode(), 2))
    want = [(daemon.events.event_id(2), dict(_space(1))), (daemon.events.event_id(3), dict(_space(2)))]
    assert by_header == want and by_query == want
    assert _frames(_stream(daemon, [], b"&last_event_id=gone.1", 1))[0][1] == {"type": "resync"}
    assert daemon.events._subs == []


# --- the new events, where they are published ---------------------------------------------------


def _heard(daemon: Daemon) -> list[AppEvent]:
    heard: list[AppEvent] = []
    daemon.events.listen(heard.append)
    return heard


def test_a_kept_receipt_is_told_with_its_project(daemon: Daemon) -> None:
    heard = _heard(daemon)
    receipt = daemon.receipts.write(
        space_id="", actor="you", action="sent", target="t", summary="s", outcome="ok"
    )
    assert heard == [{"type": "receipt_filed", "space_id": "", "receipt": receipt}]


def test_what_a_project_remembers_changing_is_told(client: TestClient, daemon: Daemon) -> None:
    space = client.post(contracts.ROUTES["spaces"], json={"name": "Studio"}).json()["id"]
    heard = _heard(daemon)
    assert client.post(f"/spaces/{space}/memory", json={"text": "Ships on Fridays"}).status_code == 201
    assert {"type": "memory_changed", "space_id": space} in heard
    assert {"type": "space_changed", "space_id": space} in heard  # as before


def test_a_project_s_spend_limits_changing_is_told(client: TestClient, daemon: Daemon) -> None:
    space = client.post(contracts.ROUTES["spaces"], json={"name": "Studio"}).json()["id"]
    heard = _heard(daemon)
    assert client.post(f"/spaces/{space}/spend", json={"month_usd": 20}).status_code == 200
    assert heard == [
        {"type": "space_changed", "space_id": space},
        {"type": "spend_changed", "space_id": space},
    ]


def test_a_twin_a_window_changed_is_told(client: TestClient, daemon: Daemon) -> None:
    space = client.post(contracts.ROUTES["spaces"], json={"name": "Studio"}).json()["id"]
    heard = _heard(daemon)
    twin_id = client.post(contracts.ROUTES["twins"], json={"space_id": space}).json()["id"]
    assert {"type": "twin_changed", "twin_id": twin_id} in heard
    daemon.twins.put(twin_id, state="live")
    heard.clear()
    assert client.post(contracts.ROUTES["twin_pause"].format(id=twin_id)).status_code == 200
    assert heard == [{"type": "twin_changed", "twin_id": twin_id}]
