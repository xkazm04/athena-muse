"""Times are compared as instants, and a record's time is kept only inside the range the code computes in
(ADR 0061). `10:00+02:00` is earlier than `09:30Z` wherever readings, conversations or overdue items are
put in order; a due date the overdue arithmetic would overflow (`9999-12-31`, due by the end of a day
that has no next one) is refused in words, and one kept before the rule is read as no due date rather
than failing every list it is counted in."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import pending
from athena.app import Daemon
from athena.errors import ApiError
from athena.records.kinds import EARLIEST, LATEST, instant
from athena.report.compute import due_by, value
from records_kit import project, utc_days

__all__ = ["utc_days"]


pytestmark = pytest.mark.usefixtures(utc_days.__name__)

NOW = datetime(2026, 12, 21, 9, 0, tzinfo=UTC)
EAST = "2026-12-01T10:00:00+02:00"  # 08:00 UTC: the earlier of the two
WEST = "2026-12-01T09:30:00Z"


def _block(kind: str, binding: dict[str, Any], **config: Any) -> Any:
    return {"id": "b", "kind": kind, "title": "t", "span": 6, "config": config, "binding": binding}


def _promise(daemon: Daemon, space: str, key: str, due: str) -> dict[str, Any]:
    body = {"key": key, "promised_by": "me", "promised_to": "Ada", "what": key, "made_at": "2026-11-01"}
    body |= {"status": "open", "source": "a call", "due": due}
    return dict(daemon.records.put(space, "commitment", body, "person"))


# --- instants ---------------------------------------------------------------------------------------


def test_an_offset_is_read_as_the_instant_it_names() -> None:
    assert instant(EAST) == datetime(2026, 12, 1, 8, 0, tzinfo=UTC)
    assert instant(EAST) < instant(WEST)  # type: ignore[operator]
    assert instant("2026-12-01T09:30:00") == instant(WEST)  # no zone: UTC
    assert instant("2026-12-01") == datetime(2026, 12, 1, tzinfo=UTC)  # a date alone: its start
    assert instant("not a time") is None and instant("") is None


def test_the_last_reading_is_the_latest_instant_not_the_largest_string(daemon: Daemon) -> None:
    space = project(daemon, ["stat"])
    daemon.records.put(space, "stat", {"metric": "views", "value": 1, "measured_at": EAST}, "person")
    daemon.records.put(space, "stat", {"metric": "views", "value": 2, "measured_at": WEST}, "person")
    views = {"kind": "stat", "filter": {"metric": "views"}, "field": "value"}
    assert value(daemon.records, space, _block("stat", {**views, "agg": "last"}), [], NOW)["value"] == 2
    series = value(daemon.records, space, _block("trend", {**views, "agg": "series"}), [], NOW)["series"]
    assert [p["v"] for p in series] == [1, 2]  # oldest first, by the instant


def test_the_latest_conversation_comes_first_by_its_instant(daemon: Daemon) -> None:
    space = project(daemon, ["thread"])
    for key, at in (("east", EAST), ("west", WEST)):
        thread = {"key": key, "creator_key": "c", "channel": "mail_web", "last_at": at}
        daemon.records.put(space, "thread", thread, "person")
    items = value(daemon.records, space, _block("thread", {"kind": "thread"}), [], NOW)["items"]
    assert [i["key"] for i in items] == ["west", "east"]


def test_overdue_promises_are_listed_oldest_due_first_by_the_instant(daemon: Daemon) -> None:
    space = project(daemon, ["commitment"])
    west = _promise(daemon, space, "west", WEST)
    east = _promise(daemon, space, "east", EAST)
    refs = [i["ref"] for i in pending.view(daemon, space, NOW)["items"]]
    assert refs == [east["id"], west["id"]]


# --- the date domain -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "due",
    [
        "9999-12-31",  # due by the end of a day that has no next one
        "9999-12-31T00:00:00Z",
        "9999-12-30T23:30:00-05:00",  # 9999-12-31 04:30 UTC
        "0001-01-01T00:00:00+01:00",  # 0000-12-31 23:00 UTC
        "0001-01-01",
    ],
)
def test_a_time_outside_the_range_the_code_computes_in_is_refused_in_words(daemon: Daemon, due: str) -> None:
    space = project(daemon, ["commitment"])
    with pytest.raises(ApiError) as e:
        _promise(daemon, space, "far", due)
    assert e.value.error == "bad_request"
    assert "0001-01-02" in e.value.reason and "9999-12-30" in e.value.reason
    with pytest.raises(ApiError):  # every time a record keeps, not only a due date
        daemon.records.put(space, "commitment", _body(made_at=due), "person")


def _body(**extra: str) -> dict[str, Any]:
    body = {"promised_by": "me", "promised_to": "Ada", "what": "x", "made_at": "2026-11-01"}
    return body | {"status": "open", "source": "a call"} | extra


def test_the_edges_of_the_range_are_kept_and_computed(daemon: Daemon) -> None:
    space = project(daemon, ["commitment"])
    for due in ("9999-12-30", "9999-12-30T23:59:59Z", "0001-01-02", "0001-01-02T00:00:00Z"):
        _promise(daemon, space, due, due)
    assert instant("9999-12-30T23:59:59Z") == LATEST.replace(microsecond=0)
    assert instant("0001-01-02") == EARLIEST
    assert due_by("9999-12-30") == datetime(9999, 12, 31, tzinfo=UTC)
    counts = pending.view(daemon, space, NOW)["counts"]
    assert counts["overdue"] == 2  # the two in year 1


def test_a_due_date_kept_before_the_rule_reads_as_none_and_the_lists_still_answer(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon, ["commitment"])
    kept = _promise(daemon, space, "far", "2027-01-01")
    body = {**kept["body"], "due": "9999-12-31"}  # written as an older version accepted it
    daemon.store.run("UPDATE records SET body = ? WHERE id = ?", (json.dumps(body), kept["id"]))
    assert due_by("9999-12-31") is None
    assert client.get("/spaces").status_code == 200
    assert client.get(f"/spaces/{space}/pending").json()["items"] == []
    late = _block("stat", {"kind": "commitment", "filter": {"overdue": True}, "agg": "count"})
    assert value(daemon.records, space, late, [], NOW) == {"count": 0}
