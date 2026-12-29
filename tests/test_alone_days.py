"""What she did on her own, counted by day (`portfolio/alone_days.py`, GET /alone/days): the days her pages
tell of, and nothing a day's own reading does not show."""

from __future__ import annotations

from collections import Counter
from datetime import UTC, timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.contracts import AloneDays
from athena.memory import Source
from athena.portfolio import alone, alone_days
from athena.report import compute
from athena.usage.params import Params
from memory_kit import T0
from shape_kit import conforms
from store_kit import selects

EVENING = 9 * 60  # minutes from the first moment, which is noon, until a page is written
DAY = 24 * 60


@pytest.fixture(autouse=True)
def _zone(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(compute, "ZONE", UTC)


def _did(daemon: Daemon, space_id: str, minutes: float, outcome: str = "ok") -> str:
    """A receipt of hers, `minutes` after the first moment."""
    one = daemon.receipts.write(
        space_id=space_id, actor="athena", action="page_read", target="", summary="Read it", outcome=outcome
    )
    at = clock.iso(T0 + timedelta(minutes=minutes))
    daemon.store.run("UPDATE receipts SET at = ? WHERE id = ?", (at, one["id"]))
    return str(one["id"])


def _space(daemon: Daemon, name: str = "One") -> str:
    return str(daemon.spaces.create({"name": name})["id"])


def _days(client: TestClient, **query: str) -> Any:
    answer = client.get("/alone/days", params=query)
    assert answer.status_code == 200, answer.text
    conforms(answer.json(), AloneDays)
    return answer.json()


def test_each_day_counts_what_came_of_it_by_project(daemon: Daemon, client: TestClient) -> None:
    one, two = _space(daemon), _space(daemon, "Two")
    _did(daemon, two, -DAY)
    _did(daemon, one, 0)
    _did(daemon, one, 1, "failed")
    _did(daemon, one, 2)
    _did(daemon, two, 3, "unknown")
    _did(daemon, "", EVENING - 1)
    _did(daemon, one, EVENING)  # the page of the day after tells of it
    assert _days(client) == {
        "days": [
            {"day": "2026-12-02", "projects": [{"space_id": one, "ok": 1}]},
            {
                "day": "2026-12-01",
                "projects": [
                    {"ok": 1},
                    {"space_id": two, "unknown": 1},
                    {"space_id": one, "ok": 2, "failed": 1},
                ],
            },
            {"day": "2026-11-30", "projects": [{"space_id": two, "ok": 1}]},
        ],
        "more": False,
    }


@pytest.mark.parametrize("hour", [0, 1, 6, 7, 12, 21, 23])
def test_a_day_counts_what_its_own_reading_lists(daemon: Daemon, client: TestClient, hour: int) -> None:
    Params(daemon.settings).set("journal_hour", hour)
    space_id = _space(daemon)
    ids = [_did(daemon, space_id, 60 * n) for n in range(-30, 40)]
    days = _days(client)["days"]
    listed = {d["day"]: client.get("/alone", params={"day": d["day"]}).json()["items"] for d in days}
    assert [d["projects"][0]["ok"] for d in days] == [len(items) for items in listed.values()]
    assert Counter(i["id"] for items in listed.values() for i in items) == Counter(ids)


def test_a_day_on_which_nothing_came_of_anything_is_left_out(
    monkeypatch: pytest.MonkeyPatch, daemon: Daemon, client: TestClient
) -> None:
    assert _days(client) == {"days": [], "more": False}
    at = clock.iso(T0)
    looked = alone.Done("a", "schedule", at, "Looked, and there was nothing new", "nothing", "spc_1")
    no_time = alone.Done("b", "run", "some day", "Built a piece", "ok", "spc_1")
    monkeypatch.setattr(alone, "between", lambda *_: [no_time, looked])
    assert _days(client) == {"days": [], "more": False}


def test_the_days_are_read_page_by_page(daemon: Daemon, client: TestClient) -> None:
    space_id = _space(daemon)
    for n in (0, 1, 5):
        _did(daemon, space_id, -n * DAY)
    first = _days(client, limit="2")
    assert ([d["day"] for d in first["days"]], first["more"]) == (["2026-12-01", "2026-11-30"], True)
    rest = _days(client, limit="2", before="2026-11-30")
    assert ([d["day"] for d in rest["days"]], rest["more"]) == (["2026-11-26"], False)
    assert _days(client, before="2026-11-26") == {"days": [], "more": False}
    for before in ("yesterday", "2026-13-01"):
        assert client.get("/alone/days", params={"before": before}).status_code == 400


def test_what_is_forgotten_or_erased_is_not_counted_and_what_is_personal_names_no_project(
    daemon: Daemon, client: TestClient
) -> None:
    space_id, hers = _space(daemon), Source(by="athena")
    kept = daemon.memory.write_fact(space_id, "A lift is a must", source=hers)
    own = daemon.memory.write_fact("", "Sleeps badly", source=hers, personal=True)
    daemon.store.run("UPDATE memory SET about = ? WHERE id = ?", (space_id, own["id"]))

    def counted() -> list[Any]:
        return [p for d in _days(client)["days"] for p in d["projects"]]

    assert sorted(counted(), key=len) == [{"ok": 1}, {"space_id": space_id, "ok": 1}]
    daemon.memory.forget(own["id"])
    assert counted() == [{"space_id": space_id, "ok": 1}]
    daemon.memory.forget(kept["id"])
    assert counted() == []
    _did(daemon, space_id, 0)
    assert len(counted()) == 1
    daemon.spaces.erase(space_id)
    assert counted() == []


def test_only_as_far_back_is_read_as_the_days_asked_for(
    monkeypatch: pytest.MonkeyPatch, daemon: Daemon
) -> None:
    space_id = _space(daemon)
    monkeypatch.setattr(clock, "now", lambda: T0)

    def reads(limit: int) -> int:
        with selects(daemon.store.db) as seen:
            assert len(alone_days.counted(daemon, limit=limit)["days"]) == limit
        return len(seen)

    since: list[str] = []
    between = alone.between
    monkeypatch.setattr(alone, "between", lambda d, a, b: (since.append(a), between(d, a, b))[1])
    for n in range(6):
        _did(daemon, space_id, -n * DAY)
    once = reads(1)
    assert once == reads(5) <= 12
    assert since == [clock.iso(T0 - timedelta(days=32))] * 2
    # years of it, thinly: every day is still found, by a few readings and not by one for each
    far = [300, 900, 4000]
    for n in far:
        _did(daemon, space_id, -n * DAY)
    since.clear()
    assert reads(9) <= 4 * once
    assert alone_days.counted(daemon)["more"] is False
    assert len(alone_days.counted(daemon)["days"]) == 6 + len(far)
    assert since[:4] == [*(clock.iso(T0 - timedelta(days=n)) for n in (32, 128, 512)), ""]
