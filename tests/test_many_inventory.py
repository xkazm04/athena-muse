"""What code finds in a folder she looks after (ADR 0191): series among the names, what is not there, what
lies still, and the days its own documents name. Never a guess: twelve folders are made to fool it."""

from __future__ import annotations

import json
import shutil
import time
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

import many_kit as kit
import many_round_kit as rk
import series_kit
from athena.app import Daemon
from athena.many import inventory, look, series
from athena.many.series import Item
from athena.memory import Source
from athena.partner import looks
from many_round_kit import Reader, client, daemon, reader

__all__ = ["client", "daemon", "reader"]
pytestmark = pytest.mark.skipif(shutil.which("git") is None, reason="git is not installed")
NOW = series_kit.NOW


def _found(names: dict[str, str], whole: bool = True, loose: tuple[str, ...] = ()) -> list[dict[str, Any]]:
    items = [Item(name, series_kit.on(day)) for name, day in names.items()]
    items += [Item(name, 0.0, loose=True) for name in loose]
    return series.found(items, NOW, whole, look.shown)


def _chapters(*numbers: int) -> dict[str, str]:
    return {f"Chapter {n}.docx": "2026-12-01" for n in numbers}


# --- the names -------------------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def fools(tmp_path_factory: pytest.TempPathFactory) -> dict[str, dict[str, Any]]:
    top = series_kit.build(tmp_path_factory.mktemp("fools"))
    return {r["folder"]: r for r in look.over(top.resolve(), now=NOW).rows}


@pytest.mark.parametrize("name", series_kit.FOLDERS)
def test_of_a_folder_made_to_fool_her_only_what_is_so_is_said(
    fools: dict[str, dict[str, Any]], name: str
) -> None:
    assert series_kit.claims(name, fools[name]["names"].get("series", [])) == series_kit.TRUE[name]


def test_a_folder_not_seen_to_its_end_has_no_gap() -> None:
    (one,) = _found(_chapters(1, 2, 4, 5), whole=False)
    assert "gaps" not in one and one["last"] == "5"


@pytest.mark.parametrize("other", ["Chapter 3 secret plan.docx", "Old/Chapter 3.docx", "Chapter 3.scriv"])
def test_a_name_she_may_not_open_or_does_not_know_still_fills_a_gap(other: str) -> None:
    assert _found(_chapters(1, 2, 4, 5))[0]["gaps"] == ["3"]
    assert "gaps" not in _found(_chapters(1, 2, 4, 5), loose=(other,))[0]


def test_what_should_be_there_by_now_waits_as_long_as_the_latest_ever_took() -> None:
    late = {f"Bill 2026-{m:02}.pdf": f"2026-{m + 1:02}-24" for m in range(5, 11)}
    assert _found(late)[0].get("due") is None  # the one of November may come on the 24th and a week later
    soon = {f"Bill 2026-{m:02}.pdf": f"2026-{m + 1:02}-04" for m in range(5, 11)}
    assert _found(soon)[0]["due"] == ["2026-11"]
    ended = {f"Bill 2025-{m:02}.pdf": f"2025-{m + 1:02}-04" for m in range(1, 9)}
    assert "due" not in _found(ended)[0]  # it stopped long ago


def test_chapters_written_one_after_another_do_not_lie_still() -> None:
    row = {f"Chapter {n}.docx": f"2026-{n:02}-01" for n in range(1, 12)}
    assert "still" not in _found(row)[0]
    row |= {f"Chapter {n}.docx": "2026-12-01" for n in (1, 2, 3, 5, 6)}
    assert _found(row)[0]["still"] == ["4"]


def test_a_folder_with_versions_is_as_old_as_its_versions_say(tmp_path: Path) -> None:
    """On the disk all its files are of today."""
    root = tmp_path / "thesis"
    files = {f"Part {n}.md": "x\n" for n in range(1, 5)}
    kit._repo(root, kit.Repo(files, [(200, "start"), (90, "the rest")]), NOW)
    (root / "Part 6.md").write_text("new", encoding="utf-8")
    (one,) = look.describe(root.resolve(), "thesis", time.time())["row"]["names"]["series"]
    assert (one["first"], one["last"], one["gaps"]) == ("1", "6", ["5"])
    assert one["day"] == look.days.day_of(time.time()).isoformat()


# --- the documents ---------------------------------------------------------------------------------------

README = f"""# Choir

A small choir by the river.

- 15 January 2027: concert in the hall, key api_key={kit.PLANTED}
- [x] 12.1.2027 book the hall
- 03/04/2027 is two days, and 15. ledna has no year
- generálka 14. ledna 2027

```
2027-01-13
```

## To do

- [ ] Print the notes
"""


def test_a_day_is_told_with_its_document_and_only_where_it_is_written_whole(tmp_path: Path) -> None:
    kit._write(tmp_path / "choir", {"README.md": README, "Spring.xlsx": "x"}, NOW - kit.DAY)
    names = look.describe((tmp_path / "choir").resolve(), "choir", NOW)["row"]["names"]
    assert [(d["day"], d["source"], d["line"]) for d in names["dates"]] == [
        ("2027-01-14", "README.md", 8),
        ("2027-01-15", "README.md", 5),
    ]
    assert names["open"] == [{"text": "Print the notes", "source": "README.md"}]
    assert kit.PLANTED not in json.dumps(names)
    (note,) = inventory.notes(names, NOW, "going")
    assert note == {
        "kind": "day",
        "name": "generálka 14. ledna 2027",
        "of": ["2027-01-14"],
        "source": "README.md",
    }


def test_two_lines_at_most_and_nothing_is_missed_of_what_is_finished() -> None:
    body = {
        "n": 40,
        "series": _found(
            {
                **_chapters(1, 2, 4, 5),
                **{f"Week {n}.pdf": "2026-11-01" for n in (1, 2, 4, 5)},
                **{f"Song {n}.pdf": "2026-11-01" for n in (1, 2, 4, 5)},
            }
        ),
    }
    assert [n["kind"] for n in inventory.notes(body, NOW, "going")] == ["gap", "gap"]
    assert inventory.notes(body, NOW, "done") == []


# --- kept ------------------------------------------------------------------------------------------------


@pytest.fixture
def papers(tmp_path: Path) -> Path:
    top = tmp_path / "top"
    kit._write(top / "book", {f"Chapter {n}.docx": "x" for n in (1, 2, 3, 5, 6)}, time.time() - 3 * kit.DAY)
    return top


def test_it_comes_with_the_project_stays_right_and_goes_with_it(
    client: TestClient, daemon: Daemon, papers: Path, reader: Reader
) -> None:
    before = kit.snapshot(papers)
    rk.signed(client, papers)
    looked = rk.spaces(client)["Book"]["looked"]
    assert looked["notes"][0] == {"kind": "gap", "name": "Chapter", "unit": "number", "of": ["4"]}
    assert "names" not in looked
    assert kit.snapshot(papers) == before
    told = looks.act(daemon, "all_projects", {}, Source(turn_id="t"))
    assert "files named Chapter 1 to 6: 5 of them" in told.result and "no file named 4" in told.result
    assert told.read is not None  # names in a folder are somebody's words
    asked = len(reader.asked)
    (papers / "book" / "Chapter 4.docx").write_text("x", encoding="utf-8")
    rk.again(client)
    assert rk.spaces(client)["Book"]["looked"]["notes"][0]["kind"] == "last"
    assert len(reader.asked) == asked
    rk.act(client, "undo")
    assert daemon.store.query("SELECT COUNT(*) AS n FROM many_inventory")[0]["n"] == 0


def test_the_list_before_the_signature_says_nothing_of_it(client: TestClient, papers: Path) -> None:
    (row,) = rk.looked(client, papers)["projects"]
    assert "names" not in row and "notes" not in row
