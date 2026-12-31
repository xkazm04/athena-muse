"""Nothing a route does holds the event loop, and a long read holds nobody (ADR 0124)."""

from __future__ import annotations

import inspect
import threading
import time
from pathlib import Path

import pytest
from starlette.routing import Route
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.server import create_app

TOKEN = "t"
AUTH = {"Authorization": f"Bearer {TOKEN}"}

#: The handlers that wait on something the loop owns, each with what it is.
ON_THE_LOOP = {
    "/events": "the stream of events",
    "/health": "answers without reading anything",
    "/browser/next": "her browser's long poll",
    "/engines/{id}/probe": "ends when the window leaves",
    "/meeting/ask": "ends when the window leaves",
    "/meeting/drawing": "ends when the window leaves",
    "/engines/{id}/sign_in": "one of the usage door's, which hands its work to a thread",
    "/voice/hear": "takes the recording as it arrives",
    "/spaces/{id}/files": "takes the file as it arrives",
}
#: Doors of their own that hand their work to a thread themselves.
OWN_DOORS = ("/devices", "/peer", "/usage", "/mcp", "/links")


def _daemon(tmp_path: Path) -> Daemon:
    return Daemon.open(tmp_path)


def test_a_handler_is_a_plain_function_unless_it_waits_on_the_loop(tmp_path: Path) -> None:
    app = create_app(_daemon(tmp_path), TOKEN)
    on_loop = {
        r.path
        for r in app.routes
        if isinstance(r, Route)
        and inspect.iscoroutinefunction(r.endpoint)
        and r.endpoint.__module__ != "athena.routes_planned"
        and not r.path.startswith(OWN_DOORS)
    }
    assert on_loop <= set(ON_THE_LOOP), "write the handler as a plain def (offloop.py)"


def test_the_loop_answers_while_the_store_is_held(tmp_path: Path) -> None:
    daemon = _daemon(tmp_path)
    daemon.spaces.create({"name": "Taxes"})
    held, let_go = threading.Event(), threading.Event()

    def hold() -> None:
        with daemon.store.tx():
            held.set()
            let_go.wait(10)

    with TestClient(create_app(daemon, TOKEN)) as client:
        holder = threading.Thread(target=hold)
        holder.start()
        held.wait(10)
        waiting = [
            threading.Thread(target=client.get, args=(path,), kwargs={"headers": AUTH})
            for path in ("/spaces", "/conversation", "/ledger", "/status")
        ]
        try:
            for t in waiting:
                t.start()
            time.sleep(0.1)  # each of them is waiting for the store by now
            said: list[int] = []
            asked = threading.Thread(target=lambda: said.append(client.get("/health").status_code))
            asked.start()
            asked.join(5)
            assert said == [200]
            assert all(t.is_alive() for t in waiting)
        finally:
            let_go.set()
            for t in (holder, *waiting):
                t.join(10)


def test_a_snapshot_reads_one_moment_while_others_write(tmp_path: Path) -> None:
    daemon = _daemon(tmp_path)
    space = daemon.spaces.create({"name": "Taxes"})["id"]
    done: list[bool] = []

    def write() -> None:
        daemon.spaces.update(space, {"name": "Garden"})
        done.append(daemon.store.checkpoint())

    with daemon.store.snapshot() as db:
        writer = threading.Thread(target=write)
        writer.start()
        writer.join(10)
        assert done == [False], "the write went through, and the log waits for this read"
        assert db.execute("SELECT name FROM spaces WHERE id = ?", (space,)).fetchone()["name"] == "Taxes"
        with pytest.raises(Exception, match="readonly"):
            db.execute("DELETE FROM spaces")
    assert daemon.spaces.get(space)["name"] == "Garden"
    log = tmp_path / "athena.db-wal"
    assert not log.exists() or log.stat().st_size == 0, "the log was emptied once the read ended"
