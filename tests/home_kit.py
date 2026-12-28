"""Shared by Home's tests: a clock that the test moves, and everything Home tells of, made by the stores
themselves at the time it was made."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta, tzinfo
from typing import Any, cast

import pytest
from starlette.testclient import TestClient

from athena import clock, home
from athena.app import Daemon
from athena.contracts import HomeView
from athena.engine import TextDelta, ToolCall
from athena.runs.store import Run, RunTable
from browser_kit import trust
from needs_kit import Engine, _turn

#: Four in the afternoon wherever the test runs: a night's work begins at ten by the computer's own clock.
NOW = datetime(2026, 12, 27, 16, 0).astimezone()
KINDS = ["request", "commitment", "event", "note", "item"]
FARES = "https://fares.example"


class Home:
    """A daemon at a moment that stands still. What is made in it is made now; inside `ago`, then."""

    def __init__(self, daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        self.daemon, self.client, self.now = daemon, client, NOW
        home = self

        class Clock(datetime):
            @classmethod
            def now(cls, tz: tzinfo | None = None) -> datetime:  # type: ignore[override]
                return home.now.astimezone(tz)

        monkeypatch.setattr(clock, "datetime", Clock)
        daemon.records.on_change = None  # no report recomposes beside the test

    @contextmanager
    def ago(self, **delta: float) -> Iterator[str]:
        """The clock goes back inside the block. Answers that time as the wire writes it."""
        was, self.now = self.now, self.now - timedelta(**delta)
        try:
            yield clock.iso(self.now)
        finally:
            self.now = was

    def at(self, **delta: float) -> str:
        """The moment that long from now, as the wire writes it."""
        return clock.iso(self.now + timedelta(**delta))

    def view(self, since: str | None = None, seen: str | None = None) -> HomeView:
        return home.view(self.daemon, since, seen)

    def only(self, part: str, since: str | None = None) -> dict[str, Any]:
        """The one entry of a part of the page."""
        (entry,) = cast("dict[str, Any]", self.view(since))[part]
        return cast("dict[str, Any]", entry)

    # --- what is made ---------------------------------------------------------------------------------

    def project(self, name: str = "Dinners") -> str:
        """A project made a month ago: what was found before it was made is not new to anybody."""
        with self.ago(days=30):
            space: str = self.daemon.spaces.create({"name": name})["id"]
            self.daemon.records.set_kinds(space, {"kinds": KINDS})
        return space

    def close(self, space: str) -> None:
        for phase in ("delivered", "closed"):
            self.daemon.spaces.set_phase(space, phase)

    def need(self, words: str, *asks: tuple[str, ...]) -> str:
        """A need she answered with these questions: each its words, then the labels of its options."""
        shape = {
            "asks": [
                {"id": f"a{n}", "ask": ask, "options": [{"id": o.lower(), "label": o} for o in options]}
                for n, (ask, *options) in enumerate(asks)
            ],
            "recurrence": "one_off",
            "horizon": "months",
        }
        first = [TextDelta("Here is a start."), *([ToolCall("c1", "shape_need", shape)] if asks else [])]
        space, _ = _turn(self.daemon, Engine(first, "  "), words)
        return space

    def said(self, space: str, words: str, answer: str = "Done.", **more: Any) -> None:
        """The person's words and her whole answer to them, both now."""
        asked = self.daemon.conversation.append(space, "app" if "app" in more else "person", words, **more)
        self.daemon.conversation.append(space, "athena", answer, answers=asked["id"], **more)

    def card(self, space: str, label: Any, action: str = "record_put", **args: Any) -> str:
        """A card that waits; without `args` it keeps a note once it is signed."""
        note = {"kind": "note", "body": {"title": clock.mint("Note "), "text": "x"}}
        return self.daemon.gate.file(space, action, args or note, label)["id"]  # type: ignore[arg-type]

    def sign(self, card: str) -> None:
        r = self.client.post(f"/decisions/{card}", json={"verdict": "approve"})
        assert r.status_code == 200, r.text

    def receipt(self, space: str, actor: str = "twin", outcome: str = "ok", **more: Any) -> str:
        row = {"action": "gmail.send", "target": "ada@example.org", "summary": "Send the invoice", **more}
        kept = self.daemon.receipts.write(space_id=space, actor=actor, outcome=outcome, **row)  # type: ignore[arg-type]
        return kept["id"]

    def request(self, space: str, what: str, due: str, status: str = "open") -> str:
        body = {"asked_by": "Ada", "what": what, "received_at": self.at(days=-30), "status": status}
        kept = self.daemon.records.put(space, "request", {**body, "due": due}, "person")
        return kept["id"]

    def promise(self, space: str, what: str, due: str, by: str, to: str, made: str) -> str:
        body = {"promised_by": by, "promised_to": to, "what": what, "made_at": made, "status": "open"}
        kept = self.daemon.records.put(
            space, "commitment", {**body, "source": "a call", "due": due}, "person"
        )
        return kept["id"]

    def event(self, space: str, title: str, starts: str, status: str = "confirmed") -> None:
        body = {"title": title, "starts_at": starts, "status": status}
        self.daemon.records.put(space, "event", body, "person")

    def routine(self, space: str, name: str = "Fares", every: int = 3600, at: str | None = None) -> str:
        """A schedule on a page of a site the project trusts."""
        trust(self.daemon, space, FARES)
        return self.daemon.routines.add_fetch(space, name, f"{FARES}/", "new ones", every, at)["id"]

    def ran(self, routine: str, outcome: str = "ran", **more: Any) -> str:
        """A run of the routine that began and ended now."""
        at = clock.now_iso()
        run = {"id": clock.mint("run_"), "routine_id": routine, "started": at, "ended": at}
        run |= {"outcome": outcome, "found": 0, "kept": 0, "cards": 0, **more}
        assert self.daemon.routines.write_run(run)  # type: ignore[arg-type]
        return at

    def worked(self, space: str, goal: str, status: str = "review", night: str | None = None) -> str:
        """An agent's run on a goal, begun now; one that does not run any more took ten minutes."""
        body = {"goal": goal, "title": f"Goal {goal}", "agent": "claude_code", "checks": [], "summary": ""}
        if status != "running":
            body["ended"] = self.at(minutes=10)
        run = Run(clock.mint("agrun_"), space, status, clock.now_iso(), night, body)  # type: ignore[arg-type]
        RunTable(self.daemon.store).insert(run)
        return run.id


@pytest.fixture
def at_home(daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> Home:
    return Home(daemon, client, monkeypatch)
