"""A schedule that stopped working says so: a page that could not be read is a failed run tried once
more, a page that stops listing anything is said, an empty answer is a quiet day, and a site that moved
asks for one signature."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock, pending
from athena.app import Daemon
from athena.engine import TextDelta, ToolCall, Usage
from athena.routines.host import Host
from athena.routines.store import Routines
from athena.standing import schedules, since
from standing_kit import Lister, LoopbackShell, Pages, pages, schedule, static_project
from taint_kit import signing, waiting

__all__ = ["pages", "signing"]

A = ("/flat/1", "Flat by the park", "two rooms")


def made(daemon: Daemon, pages: Pages, **extra: Any) -> tuple[str, str]:
    space = static_project(daemon, pages.origin)
    daemon.store.run("UPDATE spaces SET created = '2026-01-01T00:00:00Z' WHERE id = ?", (space,))
    plan = schedules.plan(daemon, space, schedule(pages.origin, **extra))
    return space, schedules.create(daemon, space, plan)["id"]


class Says(Lister):
    def __init__(self, text: str) -> None:
        super().__init__()
        self.text = text

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        yield TextDelta(self.text)
        yield Usage(input_tokens=1, output_tokens=1, cost_usd=0.001)


class Flaky(LoopbackShell):
    """A `LoopbackShell` whose page is down while `down` is set, and whose `moved` pages end elsewhere."""

    down = False

    def answer(self, call: dict[str, Any]) -> dict[str, Any]:
        if self.down and call["hand"] == "open":
            return {"ok": False, "output": "net::ERR_CONNECTION_REFUSED"}
        return super().answer(call)


def lines(daemon: Daemon, space: str) -> list[str]:
    return [c.get("code", {}).get("code", "") for c in since.since(daemon, space)["changes"]]


def later(daemon: Daemon, routine: str, **delta: float) -> bool:
    return daemon.routines.due(routine, clock.now() + timedelta(**delta))


def test_a_page_that_is_down_fails_and_is_tried_once_more(daemon: Daemon, pages: Pages) -> None:
    # half a day away, so that its usual time never falls into the half hour looked at here
    at = (clock.now() + timedelta(hours=12)).astimezone().strftime("%H:%M")
    space, routine = made(daemon, pages, at=at)
    with Flaky(daemon.relay) as shell:
        shell.down = True
        first = Host(daemon, Lister).run_now(routine)
        assert first["outcome"] == "failed" and "ERR_CONNECTION_REFUSED" in first["note"]
        assert "unread" not in first and "unread" not in daemon.routines.get(routine)["last_run"]
        assert "standing.since.unread" in lines(daemon, space)
        assert not later(daemon, routine, minutes=25)
        assert later(daemon, routine, minutes=31)
        # a restart reads the same from the tables: not lost, not doubled
        again = Routines(daemon.store, daemon.events)
        assert again.due(routine, clock.now() + timedelta(minutes=31))
        retry = Host(daemon, Lister).run_now(routine)
        assert retry["outcome"] == "failed"
        usual = clock.parse_iso(daemon.routines.get(routine)["next_at"])
        assert usual is not None
        assert usual.astimezone().strftime("%H:%M") == at  # its usual time, not another half hour
        # the next miss at its usual time is a miss of its own
        Host(daemon, Lister).run_now(routine)
        assert later(daemon, routine, minutes=31)


def test_when_it_is_due_reads_one_run(daemon: Daemon, pages: Pages, monkeypatch: pytest.MonkeyPatch) -> None:
    _, routine = made(daemon, pages)
    host = Host(daemon, Lister)
    with LoopbackShell(daemon.relay):
        for _ in range(3):
            host.run_now(routine)
    read: list[int] = []
    real = daemon.store.query

    def counted(sql: str, params: Any = ()) -> Any:
        rows = real(sql, params)
        if "FROM routine_runs" in sql:
            read.append(len(rows))
        return rows

    monkeypatch.setattr(daemon.store, "query", counted)
    daemon.routines.due(routine)
    assert read and max(read) == 1


def test_the_retry_is_a_setting(daemon: Daemon, pages: Pages) -> None:
    daemon.usage.params.set("fetch_retry_minutes", 120)
    _, routine = made(daemon, pages, every_minutes=1440)
    with Flaky(daemon.relay) as shell:
        shell.down = True
        Host(daemon, Lister).run_now(routine)
    assert not later(daemon, routine, minutes=119) and later(daemon, routine, minutes=121)


def test_a_page_that_stopped_listing_is_said_until_it_lists_again(daemon: Daemon, pages: Pages) -> None:
    space, routine = made(daemon, pages)
    host = Host(daemon, Lister)
    with LoopbackShell(daemon.relay):
        pages.listings = [A]
        host.run_now(routine)
        host.run_now(routine)  # nothing new, items still listed: healthy
        pages.listings = []
        assert "standing.since.blind" not in lines(daemon, space)
        for _ in range(2):
            assert "stopped working" not in host.run_now(routine).get("note", "")
        third = host.run_now(routine)
        assert third["outcome"] == "ran" and "the last 3 runs saw none" in third["note"]
        assert third["note_code"] == {"code": "routines.fetch.blind", "values": {"n": 3}}
        assert "standing.since.blind" in lines(daemon, space)
        # looked at, and no run in the new span is news: it still reaches the person
        daemon.store.run("UPDATE spaces SET seen_at = ? WHERE id = ?", ("2000-01-01T00:00:00Z", space))
        host.run_now(routine)
        assert "standing.since.blind" in lines(daemon, space)
        pages.listings = [A]
        healed = host.run_now(routine)
    assert "stopped working" not in healed.get("note", "") and "standing.since.blind" not in lines(
        daemon, space
    )


def test_a_page_that_never_listed_anything_is_not_called_broken(daemon: Daemon, pages: Pages) -> None:
    _, routine = made(daemon, pages)
    host = Host(daemon, Lister)
    with LoopbackShell(daemon.relay):
        for _ in range(4):
            assert "note" not in host.run_now(routine)


@pytest.mark.parametrize("answer", ["[]", '{"items": []}'])
def test_an_empty_answer_is_a_quiet_day(daemon: Daemon, pages: Pages, answer: str) -> None:
    _, routine = made(daemon, pages)
    with LoopbackShell(daemon.relay):
        run = Host(daemon, lambda: Says(answer)).run_now(routine)
    assert (run["outcome"], run["found"]) == ("ran", 0)


@pytest.mark.parametrize("answer", ['{"items": "none"}', '{"rows": []}', "[1, 2]", "no idea"])
def test_a_wrong_shape_stays_an_error(daemon: Daemon, pages: Pages, answer: str) -> None:
    _, routine = made(daemon, pages)
    with LoopbackShell(daemon.relay):
        run = Host(daemon, lambda: Says(answer)).run_now(routine)
    assert run["outcome"] == "partial"


def moved(shell: LoopbackShell, old: str, new: str) -> None:
    shell.pages[f"{old}/listings"] = {"final": f"{new}/listings"}


def test_a_moved_page_asks_for_one_signature_and_reads_nothing_there(
    signing: Daemon, client: TestClient, pages: Pages
) -> None:
    space, routine = made(signing, pages)
    with Pages() as new, LoopbackShell(signing.relay) as shell:
        new.listings = [A]
        moved(shell, pages.origin, new.origin)
        host = Host(signing, Lister)
        first = host.run_now(routine)
        assert first["outcome"] == "failed" and new.origin.partition("//")[2] in first["note"]
        assert first["note_code"]["code"] == "routines.fetch.moved"
        assert not [c for c in shell.calls if c["hand"] == "page_read"]  # nothing read before the signature
        assert not signing.sites.trusted(space, new.origin)
        host.run_now(routine)
        [card] = waiting(signing)
        assert card["action"] == "site_trust"
        assert (card["args"]["was"], card["args"]["url"]) == (
            f"{pages.origin}/listings",
            f"{new.origin}/listings",
        )
        assert signing.routines.get(routine)["trust_card"] == card["id"]
        assert "standing.since.moved" in lines(signing, space)
        assert client.post(f"/decisions/{card['id']}", json={"verdict": "approve"}).status_code == 200
        after = signing.routines.get(routine)
        assert after["url"] == f"{new.origin}/listings" and "trust" not in after
        assert signing.routines.due(routine)
        run = host.run_now(routine)
    assert (run["outcome"], run["found"]) == ("ran", 1)


@pytest.mark.parametrize(("verdict", "after"), [("approve", (0, 0)), ("decline", (0, 1))])
def test_a_moved_page_waits_once(
    signing: Daemon, client: TestClient, pages: Pages, verdict: str, after: tuple[int, int]
) -> None:
    """The card is what waits: the failed run is not counted beside it, nor once it is signed. Declined,
    the schedule still cannot read its page, and that is what waits."""

    def counted() -> tuple[int, int]:
        now = clock.now()
        one, everywhere = pending.view(signing, space, now)["counts"], pending.counts_all(signing, now)
        assert everywhere.get(space, {"total": 0})["total"] == one["total"]
        return one["cards"], one["routines"]

    space, routine = made(signing, pages)
    with Pages() as new, LoopbackShell(signing.relay) as shell:
        moved(shell, pages.origin, new.origin)
        Host(signing, Lister).run_now(routine)
        assert counted() == (1, 0)
        [card] = waiting(signing)
        assert client.post(f"/decisions/{card['id']}", json={"verdict": verdict}).status_code == 200
        assert counted() == after


def test_a_declined_move_is_not_asked_again(signing: Daemon, client: TestClient, pages: Pages) -> None:
    space, routine = made(signing, pages)
    with Pages() as new, LoopbackShell(signing.relay) as shell:
        moved(shell, pages.origin, new.origin)
        host = Host(signing, Lister)
        host.run_now(routine)
        [card] = waiting(signing)
        assert client.post(f"/decisions/{card['id']}", json={"verdict": "decline"}).status_code == 200
        assert host.run_now(routine)["outcome"] == "failed"
    assert waiting(signing) == [] and not signing.sites.trusted(space, new.origin)


def test_a_sign_in_page_is_still_signed_out(daemon: Daemon, pages: Pages) -> None:
    _, routine = made(daemon, pages)
    with LoopbackShell(daemon.relay) as shell:
        for where in ("https://login.other.example/", "https://other.example/signin"):
            shell.pages[f"{pages.origin}/listings"] = {"final": where}
            run = Host(daemon, Lister).run_now(routine)
            assert (run["outcome"], run["reason"]) == ("skipped", "signed_out"), where
    assert waiting(daemon) == []


def test_removing_the_schedule_takes_the_moved_card(daemon: Daemon, pages: Pages) -> None:
    _, routine = made(daemon, pages)
    with LoopbackShell(daemon.relay) as shell:
        moved(shell, pages.origin, "https://other.example")
        Host(daemon, Lister).run_now(routine)
    assert len(waiting(daemon)) == 1
    schedules.remove(daemon, routine)
    assert waiting(daemon) == []


def test_a_move_to_a_site_already_trusted_is_followed(daemon: Daemon, pages: Pages) -> None:
    space, routine = made(daemon, pages)
    with Pages() as new, LoopbackShell(daemon.relay) as shell:
        daemon.sites.add(space, new.origin, "", f"{new.origin}/", "A page she uses")
        new.listings = [A]
        moved(shell, pages.origin, new.origin)
        run = Host(daemon, Lister).run_now(routine)
    assert (run["outcome"], run["found"]) == ("ran", 1) and waiting(daemon) == []
    assert daemon.routines.get(routine)["url"] == f"{new.origin}/listings"
