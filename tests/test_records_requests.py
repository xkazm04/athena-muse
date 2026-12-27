"""Requests and promises (records): who asked or promised what, by when, and where it stands. Whether one
is overdue is computed from its body and a time passed in, never kept, so the report counts and adds
overdue days from records alone."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest

from athena.app import Daemon
from athena.errors import ApiError
from athena.records.actions import act, execute, put_as
from athena.report.compute import computed, days_overdue, due_by, overdue, value
from athena.report.default import default_spec
from athena.report.validate import validate
from athena.report.vocab import composer_docs
from records_kit import project, utc_days
from report_kit import block, spec

__all__ = ["utc_days"]


pytestmark = pytest.mark.usefixtures(utc_days.__name__)

AT = "2026-12-01T09:00:00Z"
NOW = datetime(2026, 12, 21, 15, 0, tzinfo=UTC)


def request(**extra: Any) -> dict[str, Any]:
    return {
        "asked_by": "Lumen Tide",
        "what": "The stems of Night Ferry",
        "received_at": AT,
        "status": "open",
        **extra,
    }


def promise(**extra: Any) -> dict[str, Any]:
    return {
        "promised_by": "Me",
        "promised_to": "Lumen Tide",
        "what": "Credit in the video",
        "made_at": AT,
        "status": "open",
        "source": "lumen-offer",
        **extra,
    }


# --- the pure rule ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("body", "late", "days"),
    [
        ({"status": "open", "due": "2026-12-20T15:00:00Z"}, True, 1),
        ({"status": "open", "due": "2026-12-21T14:59:59+00:00"}, True, 0),  # past due by a second: day 0
        ({"status": "open", "due": "2026-12-21T15:00:01Z"}, False, None),
        ({"status": "open", "due": "2026-12-21"}, False, None),  # a bare date is due by the day's end
        ({"status": "open", "due": "2026-12-20"}, True, 1),  # the day after
        ({"status": "open", "due": "2026-12-10"}, True, 11),
        ({"status": "open", "due": "2026-12-21T16:00:00+02:00"}, True, 0),  # 14:00 UTC
        ({"status": "open", "due": "2026-12-01T10:00"}, True, 20),  # no zone: the person's, UTC here
        ({"status": "done", "due": "2026-12-10"}, False, None),
        ({"status": "kept", "due": "2026-12-10"}, False, None),
        ({"status": "released", "due": "2026-12-10"}, False, None),
        ({"status": "open"}, False, None),
        ({"status": "open", "due": "soon"}, False, None),
    ],
)
def test_overdue_is_open_and_past_due_at_the_time_passed_in(
    body: dict[str, Any], late: bool, days: int | None
) -> None:
    assert overdue(body, NOW) is late
    assert days_overdue(body, NOW) == days


def test_a_due_date_alone_passes_at_the_end_of_that_day() -> None:
    assert due_by("2026-12-21") == datetime(2026, 12, 22, tzinfo=UTC)
    assert due_by("2026-12-21T08:00:00Z") == datetime(2026, 12, 21, 8, tzinfo=UTC)
    assert due_by("not a date") is None


def test_computed_fields_are_only_for_requests_and_promises() -> None:
    item: Any = {"kind": "request", "body": {"status": "open", "due": "2026-12-19"}}
    assert computed(item, NOW) == {"overdue": True, "days_overdue": 2}
    item["body"]["status"] = "done"
    assert computed(item, NOW) == {"overdue": False}
    assert computed({**item, "kind": "stat"}, NOW) == {}


# --- kept as records -------------------------------------------------------------------------------


def test_a_request_and_a_promise_are_kept_with_their_keys(daemon: Daemon) -> None:
    space = project(daemon)
    asked = daemon.records.put(space, "request", request(due="2026-12-15"), "person")
    assert (
        asked["key"] == f"Lumen Tide@{AT}@the stems of night ferry" and asked["body"]["due"] == "2026-12-15"
    )
    named = daemon.records.put(space, "request", {**request(), "key": "stems"}, "person")
    assert named["key"] == "stems" and "key" not in named["body"]
    promised = daemon.records.put(space, "commitment", promise(due="2026-12-24"), "person")
    assert promised["key"] == f"Me@{AT}@credit in the video" and promised["body"]["source"] == "lumen-offer"
    kept = daemon.records.put(space, "commitment", promise(due="2026-12-24", status="kept"), "person")
    assert (kept["key"], kept["rev"]) == (promised["key"], 2)  # the same promise, now kept


@pytest.mark.parametrize(
    ("kind", "body", "said"),
    [
        ("request", request(status="waiting"), "status"),
        ("request", request(due="by Friday"), "due must be a date and time"),
        ("request", {**request(), "asked_by": " "}, "asked_by is required"),
        ("commitment", {**promise(), "source": ""}, "source is required"),
        ("commitment", promise(status="broken"), "status"),
    ],
)
def test_a_bad_request_or_promise_is_refused_in_words(
    daemon: Daemon, kind: Any, body: dict[str, Any], said: str
) -> None:
    space = project(daemon)
    with pytest.raises(ApiError, match=said):
        daemon.records.put(space, kind, body, "person")


def test_the_model_files_a_card_for_a_promise_and_signing_keeps_it_under_its_key(daemon: Daemon) -> None:
    space = project(daemon)
    done = act(
        daemon,
        space,
        "record_put",
        {"kind": "commitment", "key": "credit", "body": promise(due="2026-12-24")},
    )
    assert done.card is not None and done.card["label"].startswith("Keep: promise by Me to Lumen Tide")
    assert "due 2026-12-24" in done.card["label"]
    assert daemon.records.latest(space, "commitment") == []  # nothing kept until signed
    daemon.gate.set_executor(lambda card: execute(daemon, card))
    daemon.gate.resolve(done.card["id"], "approve")
    kept = daemon.records.latest(space, "commitment")
    assert [(r["key"], r["by"]) for r in kept] == [("credit", "person")]
    asked = put_as(daemon, space, "request", request(), key="stems", finds=frozenset({"request"}))
    assert (
        asked.item is not None
        and asked.item["key"] == "stems"
        and asked.label.startswith("Keep: request from")
    )


# --- the report reads them -------------------------------------------------------------------------


def _late(daemon: Daemon) -> str:
    space = project(daemon)
    daemon.records.put(space, "request", request(due="2026-12-18"), "person")  # 2 days late on the 21st
    daemon.records.put(space, "request", {**request(due="2026-12-10"), "key": "masters"}, "person")  # 10 days
    daemon.records.put(space, "request", {**request(due="2026-12-10", status="done"), "key": "art"}, "person")
    daemon.records.put(space, "request", {**request(due="2026-12-30"), "key": "later"}, "person")
    daemon.records.put(space, "request", {**request(), "key": "whenever"}, "person")
    return space


def _b(kind: str, binding: dict[str, Any], **config: Any) -> Any:
    return {"id": "b", "kind": kind, "title": "t", "span": 6, "config": config, "binding": binding}


def test_the_report_counts_and_adds_overdue_at_the_time_given(daemon: Daemon) -> None:
    space = _late(daemon)
    late = {"kind": "request", "filter": {"overdue": True}}
    assert value(daemon.records, space, _b("stat", {**late, "agg": "count"}), [], NOW) == {"count": 2}
    on_time = {"kind": "request", "filter": {"overdue": False}, "agg": "count"}
    assert value(daemon.records, space, _b("stat", on_time), [], NOW) == {"count": 3}
    days = {"kind": "request", "field": "days_overdue", "agg": "sum"}
    assert value(daemon.records, space, _b("stat", days), [], NOW) == {"value": 14.0, "unit": "days"}
    # a week later the same records give other figures: the clock is an input, not a kept field
    later = datetime(2026, 12, 31, 12, 0, tzinfo=UTC)
    assert value(daemon.records, space, _b("stat", {**late, "agg": "count"}), [], later) == {"count": 3}
    listed = value(daemon.records, space, _b("list", late, fields=["what", "due"]), [], NOW)
    assert {i["key"] for i in listed["items"]} == {f"Lumen Tide@{AT}@the stems of night ferry", "masters"}
    assert all("overdue" not in i["body"] for i in listed["items"])  # computed fields never reach a body


def test_a_block_may_filter_on_overdue_and_read_its_days_but_not_list_them() -> None:
    kinds: Any = ["request", "commitment"]
    raw = spec(
        block("o", "stat", "Overdue", binding={"kind": "request", "filter": {"overdue": True}}),
        block(
            "d", "stat", "Days late", binding={"kind": "commitment", "field": "days_overdue", "agg": "sum"}
        ),
        block("l", "list", "Late", binding={"kind": "request"}, config={"fields": ["days_overdue"]}),
    )
    out, reasons = validate(raw, kinds)
    assert [b["id"] for b in out["blocks"]] == ["o", "d"]
    assert len(reasons) == 1 and "no days_overdue" in reasons[0]
    docs = composer_docs(kinds)
    assert "Computed (filter or read, never written): `overdue`" in docs


def test_the_default_layout_counts_what_is_overdue(daemon: Daemon) -> None:
    kinds: Any = ["request", "commitment"]
    laid = default_spec("Studio", kinds)
    again, reasons = validate(laid, kinds)
    assert reasons == [] and again["blocks"] == laid["blocks"]
    by_id = {b["id"]: b for b in laid["blocks"]}
    assert by_id["d-request-overdue"]["binding"] == {
        "kind": "request",
        "filter": {"overdue": True},
        "agg": "count",
    }
    assert {"d-commitment-overdue", "d-request", "d-commitment"} <= set(by_id)
    space = _late(daemon)
    assert value(daemon.records, space, by_id["d-request-overdue"], [], NOW) == {"count": 2}
