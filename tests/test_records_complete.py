"""What the daemon computes reads every record, not the first page (ADR 0061). The wire answers at most
RECORDS_PAGE_MAX records a list; pending, the report's figures and forgetting a source read the latest
revision of every key through `Records.every`, so a project with more than a page of records is
neither undercounted nor judged on its newest page alone."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from starlette.testclient import TestClient

from athena import pending
from athena.app import Daemon
from athena.contracts import RECORDS_PAGE_MAX
from athena.report.compute import value
from athena.report.forget import _only
from records_kit import project, utc_days

__all__ = ["utc_days"]


pytestmark = pytest.mark.usefixtures(utc_days.__name__)

NOW = datetime(2026, 12, 21, 9, 0, tzinfo=UTC)
PAST = "2026-12-01"
SITE = {"kind": "site", "ref": "https://requests.example"}
OVER = RECORDS_PAGE_MAX + 1


def _requests(daemon: Daemon, space: str, n: int, start: int = 0, **origin: object) -> None:
    with daemon.records.batch():
        for i in range(start, start + n):
            body = {
                "asked_by": f"Client {i:04d}",
                "what": "a quote",
                "received_at": "2026-11-01T00:00:00Z",
                "status": "open",
                "due": PAST,
            }
            if origin:
                daemon.records.put(space, "request", body, "routine", origin)  # type: ignore[arg-type]
            else:
                daemon.records.put(space, "request", body, "person")


def test_501_overdue_requests_are_counted_as_501(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon, ["request"])
    _requests(daemon, space, OVER)
    view = pending.view(daemon, space, NOW)
    assert view["counts"]["overdue"] == OVER and view["counts"]["total"] == OVER
    assert client.get(f"/spaces/{space}").json()["pending"]["overdue"] == OVER
    late = {"kind": "request", "filter": {"overdue": True}, "agg": "count"}
    block = {"id": "b", "kind": "stat", "title": "Late", "span": 4, "config": {}, "binding": late}
    assert value(daemon.records, space, block, [], NOW) == {"count": OVER}  # type: ignore[arg-type]
    # The wire keeps its page: a list answers at most RECORDS_PAGE_MAX records.
    listed = client.get(f"/spaces/{space}/records", params={"kind": "request"}).json()["records"]
    assert len(listed) == RECORDS_PAGE_MAX


def test_forgetting_a_source_keeps_a_part_one_record_past_the_page_still_reads(daemon: Daemon) -> None:
    space = project(daemon, ["request"])
    _requests(daemon, space, 1)  # the person's, oldest: past the newest page
    _requests(daemon, space, RECORDS_PAGE_MAX, start=1, **SITE)
    binding = {"kind": "request"}
    assert not _only(daemon, space, binding, SITE)  # type: ignore[arg-type]
