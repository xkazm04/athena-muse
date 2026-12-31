"""scripts/home_fixture.py: four made-up lives to look at Home with. Each is on the page as it says it is,
and the app opens every project of it without an error. The years are filled here with a few hundred questions
in place of fifty thousand: what stands on the page does not hang on how much was said."""

from __future__ import annotations

import importlib.util
import json
import sys
from collections import Counter
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import home
from athena.app import Daemon
from athena.contracts import HOME_MARKS_MAX, HOME_WAITS_MAX, HomeView
from athena.portfolio import alone
from athena.server import create_app
from shape_kit import conforms

SCRIPT = Path(__file__).parent.parent / "scripts" / "home_fixture.py"


@pytest.fixture(scope="module")
def fixture() -> ModuleType:
    spec = importlib.util.spec_from_file_location("home_fixture", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # its dataclasses look their module up
    spec.loader.exec_module(module)
    return module


def _opened(fixture: ModuleType, folder: Path, life: str) -> tuple[Daemon, HomeView]:
    daemon = fixture.open_new(folder)
    fixture.fill(daemon, life)
    view = home.view(daemon)
    conforms(view, HomeView)
    return daemon, view


def _everything_opens(daemon: Daemon) -> list[dict[str, Any]]:
    """Every space of the folder, asked for the way the window asks; answers the projects and the needs."""
    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})

    def get(path: str) -> Any:
        r = client.get(path)
        assert r.status_code == 200, (path, r.text)
        return r.json()

    spaces = [s for s in get("/spaces")["spaces"] if s["id"]] + get("/needs")["needs"]
    for space in spaces:
        for part in ("", "/pending", "/since", "/report", "/records", "/routines", "/roadmap", "/runs"):
            get(f"/spaces/{space['id']}{part}")
        get(f"/conversation?space_id={space['id']}")
    for path in ("/home", "/cards", "/receipts", "/twins", "/standing"):
        get(path)
    assert all("(simulated)" in space["name"] for space in spaces)
    return spaces


def test_the_first_evening_is_one_need_with_one_question(fixture: ModuleType, tmp_path: Path) -> None:
    daemon, view = _opened(fixture, tmp_path / "evening", "evening")
    ((need,), (wait,)) = _everything_opens(daemon), view["waits"]
    assert (wait["kind"], wait["space_id"], wait["n"], len(wait["options"])) == ("ask", need["id"], 1, 3)
    assert "ask" in wait and [m["kind"] for m in view["next"]] == ["forgets"]
    daemon.store.close()


def test_a_month_has_six_projects_and_a_night_behind_it(fixture: ModuleType, tmp_path: Path) -> None:
    daemon, view = _opened(fixture, tmp_path / "month", "month")
    assert len(_everything_opens(daemon)) == 6
    waits = Counter(w["kind"] for w in view["waits"])
    assert waits == {"card": 2, "overdue": 1} and len(view["finds"]) == 2
    assert [m["how"] for m in home.view(daemon, "2000-01-01")["done"] if m["kind"] == "worked"] != []
    coming = [(m["kind"], m["title"]) for m in view["next"]]
    assert ("event", "Viewing in Mánesova 40") in coming
    daemon.store.close()


def test_three_years_have_more_of_everything_than_the_page_lists(
    fixture: ModuleType, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(fixture.EXCHANGES, "years", 600)
    daemon, view = _opened(fixture, tmp_path / "years", "years")
    spaces = _everything_opens(daemon)
    kept = [s for s in spaces if s.get("life") != "once"]
    assert (len(kept), len(spaces) - len(kept)) == (40, 3)
    assert Counter(s.get("phase", "active") for s in kept) == {"active": 21, "delivered": 8, "closed": 11}
    assert view["waits_total"] > HOME_WAITS_MAX and len(view["next"]) == HOME_MARKS_MAX
    monkeypatch.setattr(home, "HOME_WAITS_MAX", 1_000)
    kinds = {w["kind"] for w in home.view(daemon)["waits"]}
    assert kinds == {"draft", "card", "unknown", "ask", "overdue", "blocked", "failing"} and view["finds"]
    on_her_own = {(one.kind, one.outcome) for one in alone.between(daemon, "", "9999")}
    assert {kind for kind, _ in on_her_own} == {"run", "schedule", "memory", "action"}
    assert {outcome for _, outcome in on_her_own} == {"ok", "nothing", "waiting", "failed"}
    assert any("undo" in item for item in alone.done(daemon)["items"])
    daemon.store.close()


def test_many_has_fifty_open_projects_of_twelve_kinds(
    fixture: ModuleType, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(fixture.EXCHANGES, "many", 600)
    daemon, view = _opened(fixture, tmp_path / "many", "many")
    kept = [s for s in _everything_opens(daemon) if s.get("life") != "once"]
    assert Counter(s.get("phase", "active") for s in kept) == {"active": 50, "delivered": 8, "closed": 11}
    read = Counter(s["reading"]["category"] for s in kept if "reading" in s)
    assert len(read) == 12 and read.most_common(1) == [("Home", 14)]
    assert min(read.values()) == 2 and sum(read.values()) == 64
    waiting = {s["name"].split(" (")[0] for s in kept if s.get("pending", {}).get("total")}
    assert {"House meeting", "Bathroom tiles", "Dad's eightieth"} < waiting and len(waiting) < 20
    assert view["waits_total"] > HOME_WAITS_MAX
    # what she keeps is as much as three years leave behind (scripts/home_kept.py)
    about = Counter(
        r["space_id"] for r in daemon.store.query("SELECT space_id FROM memory WHERE kind = 'fact'")
    )
    assert about.pop("") > 180 and len(about) > 60 and about.total() > 700
    daemon.store.close()


def test_a_folder_with_anything_in_it_is_refused(
    fixture: ModuleType, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "mine.txt").write_text("mine", encoding="utf-8")
    assert fixture.main([str(tmp_path), "month"]) == 2
    assert [p.name for p in tmp_path.iterdir()] == ["mine.txt"]
    assert "not empty" in capsys.readouterr().err


def test_the_command_fills_a_folder_and_says_what_is_in_it(
    fixture: ModuleType, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert fixture.main([str(tmp_path / "evening"), "evening"]) == 0
    told = json.loads(capsys.readouterr().out)
    assert told["life"] == "evening" and list(told["spaces"]) == ["Our wedding"]
    daemon = Daemon.open(tmp_path / "evening")
    assert [n["id"] for n in daemon.spaces.needs()] == list(told["spaces"].values())
    daemon.store.close()
