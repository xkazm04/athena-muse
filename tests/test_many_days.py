"""The days somebody worked in a folder she looks after (ADR 0189): in the talk for a month long ago,
and for what comes again every year."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

import many_kit as kit
import many_round_kit as rk
from athena.app import Daemon
from athena.many import days, look, stand
from athena.memory import Source
from athena.partner import looks
from many_round_kit import Reader, client, daemon, reader
from store_kit import selects

__all__ = ["client", "daemon", "reader"]
pytestmark = pytest.mark.skipif(shutil.which("git") is None, reason="git is not installed")

NOW = time.time()


def _day(ago: float) -> str:
    return days.day_of(NOW - ago * kit.DAY).isoformat()


def _put(root: Path, *ago: float) -> Path:
    """Files changed so many days ago, a folder without versions."""
    root.mkdir(parents=True)
    for i, n in enumerate(ago):
        at = root / f"Page {i}.docx"
        at.write_text(f"{root.name} {i}", encoding="utf-8")
        os.utime(at, (NOW - n * kit.DAY,) * 2)
    return root


@pytest.fixture
def two(tmp_path: Path) -> Path:
    top = tmp_path / "two"
    rk.folder(top / "alpha", (400, "long ago"), (40, "a"), (39, "b"), (2, "c"))
    _put(top / "book", 30, 30.0001, 5)
    return top


def _kept(client: TestClient, daemon: Daemon) -> dict[str, dict[str, int]]:
    """By project, the days kept of its folder and how much was done on each."""
    rows = daemon.store.query("SELECT space_id, day, n FROM many_days ORDER BY day")
    return {
        name: {r["day"]: r["n"] for r in rows if r["space_id"] == s["id"]}
        for name, s in rk.spaces(client).items()
    }


def test_a_folder_brings_its_days_with_it(
    client: TestClient, daemon: Daemon, two: Path, reader: Reader
) -> None:
    rk.signed(client, two)
    kept = _kept(client, daemon)
    assert kept["Alpha"] == {_day(n): 1 for n in (400, 40, 39, 2)}
    assert list(kept["Book"]) == [_day(30), _day(5)]
    assert rk.spaces(client)["Alpha"]["looked"]["began"] == _day(400)


def test_home_opens_no_folder_and_reads_no_more_for_it(
    client: TestClient, daemon: Daemon, two: Path, reader: Reader
) -> None:
    rk.signed(client, two)
    before = client.get("/home").json()["done"]
    two.rename(two.parent / "gone")
    assert client.get("/home").json()["done"] == before
    with selects(daemon.store.db) as few:
        client.get("/home")
    _put(two.parent / "more" / "one", 3)
    _put(two.parent / "more" / "two", 3)
    rk.signed(client, two.parent / "more")
    with selects(daemon.store.db) as many:
        client.get("/home")
    assert len(many) == len(few)


def test_a_day_of_work_there_is_kept_after_the_next_look(
    client: TestClient, daemon: Daemon, two: Path, reader: Reader
) -> None:
    rk.signed(client, two)
    (two / "book" / "Page 9.docx").write_text("new", encoding="utf-8")
    rk.again(client)
    assert _kept(client, daemon)["Book"][_day(0)] == 1


def test_what_goes_takes_its_days_along(
    client: TestClient, daemon: Daemon, two: Path, reader: Reader
) -> None:
    rk.signed(client, two)
    assert daemon.store.query("SELECT COUNT(*) AS n FROM many_days")[0]["n"] > 0
    rk.act(client, "undo")
    assert daemon.store.query("SELECT COUNT(*) AS n FROM many_days")[0]["n"] == 0


def test_a_minute_counts_once_and_nothing_older_than_is_kept() -> None:
    noon = datetime(2026, 6, 1, 12, tzinfo=UTC).timestamp()
    copied = [noon + n / 100 for n in range(1000)]
    assert list(days.of([*copied, noon + 600, noon - 6 * 366 * kit.DAY], noon + kit.DAY).values()) == [2]


def test_only_the_persons_own_versions_are_their_days(tmp_path: Path) -> None:
    """What somebody else sent into it was no work of theirs."""
    root = rk.folder(tmp_path / "shared", (20, "mine"), (10, "mine too"))
    kit.git(root, "-c", "user.name=Somebody", "-c", "user.email=s@else.invalid", "commit", "-q",
            "--allow-empty", "-m", "theirs")  # fmt: skip
    row = look.describe(root, "shared", NOW)["row"]
    assert list(row["days"]) == [_day(20), _day(10)]


# --- what comes again -----------------------------------------------------------------------------------


def _worked(*spans: tuple[str, int]) -> dict[str, int]:
    """Two days a week from a day on, for so many weeks."""
    out = {}
    for first, weeks in spans:
        for n in range(weeks):
            for d in (0, 3):
                out[(date.fromisoformat(first) + timedelta(days=7 * n + d)).isoformat()] = 1
    return out


@pytest.mark.parametrize(
    ("spans", "month"),
    [
        ([("2025-03-03", 12), ("2026-03-02", 12)], 3),  # a garden
        ([("2025-02-03", 3), ("2026-02-02", 3)], 2),  # the taxes
        ([("2024-12-02", 6), ("2025-12-01", 6)], 12),  # over the turn of a year
        ([("2026-03-02", 12)], None),  # one year shows nothing
        ([("2023-03-06", 12), ("2024-03-04", 12)], None),  # it did not come the last two times
        ([("2024-10-07", 100)], None),  # worked on without a rest, and quiet now
        ([("2025-03-03", 12), ("2026-08-03", 4)], None),  # two different seasons
    ],
)
def test_only_the_days_say_that_something_comes_again(spans: Any, month: int | None) -> None:
    now = datetime(2026, 12, 29, 12, tzinfo=UTC).timestamp()
    assert days.comes_again(_worked(*spans), now) == month


def test_a_garden_stays_asleep_and_says_when_it_comes_again(
    client: TestClient, daemon: Daemon, tmp_path: Path, reader: Reader
) -> None:
    top, today = tmp_path / "top", days.day_of(NOW)
    ago = [365 * y + n for y in (0, 1) for n in (100, 103, 106, 109)]
    _put(top / "garden", *ago)
    _put(top / "book", 3)
    (row,) = [p for p in rk.looked(client, top)["projects"] if p["name"] == "Garden"]
    want = {(today - timedelta(days=n)).month for n in (100, 103, 106, 109)}
    assert row["group"] == "asleep" and row["again"] in want and "days" not in row
    client.post("/many/change", json={"act": "tick", "ids": [row["id"]], "ticked": True})
    client.post("/many/sign", json={})
    looked = rk.spaces(client)["Garden"]["looked"]
    assert (looked["group"], looked["again"]) == ("asleep", row["again"])
    assert "comes again in" in looks.act(daemon, "all_projects", {}, Source(turn_id="t")).result


# --- in the talk, and when much has changed ---------------------------------------------------------------


def test_she_can_say_what_was_done_in_a_month_long_ago(
    client: TestClient, daemon: Daemon, two: Path, reader: Reader
) -> None:
    rk.signed(client, two)
    ask = lambda **a: looks.act(daemon, "all_projects", a, Source(turn_id="t"))  # noqa: E731
    told = ask(since=_day(45), until=_day(35)).result
    assert f"something was done on 2 of these days, {_day(40)} to {_day(39)}" in told
    assert "done " + _day(39) + " b" in told and " c\n" not in told and "long ago" not in told
    assert "only the last change of each file is known" in told
    assert "On none of these days" in ask(since=_day(300), until=_day(200)).result
    assert ask(since="October").refused and ask(since=_day(3), until=_day(9)).refused


def test_much_done_since_she_read_it_is_told_and_nothing_is_read_by_itself(
    client: TestClient, daemon: Daemon, two: Path, reader: Reader
) -> None:
    rk.signed(client, two)
    asked, alpha = len(reader.asked), rk.spaces(client)["Alpha"]["id"]
    stand.change(daemon, alpha, {"read": look._iso(NOW - 41 * kit.DAY)})
    rk.again(client)
    spaces = rk.spaces(client)
    assert spaces["Alpha"]["looked"]["moved"] is True and "moved" not in spaces["Book"]["looked"]
    assert len(reader.asked) == asked
    rk.act(client, "again", space_id=alpha)
    assert "moved" not in rk.spaces(client)["Alpha"]["looked"]


def test_her_looks_can_be_read_in_first_from_anywhere() -> None:
    """The talk asks Home for the days, and Home reads what the talk is made of."""
    for first in ("athena.twins.setup", "athena.partner.looks", "athena.home"):
        done = subprocess.run([sys.executable, "-c", f"import {first}"], capture_output=True, timeout=60)
        assert done.returncode == 0, done.stderr.decode(errors="replace")[-400:]
