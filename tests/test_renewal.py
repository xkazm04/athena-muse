"""Athena renews herself: the yes, the looks, the wait and the going on (ADR 0212)."""

from __future__ import annotations

import json
import sqlite3
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from athena import clock
from athena.app import Daemon
from athena.codes import said
from athena.contracts import ROUTES
from athena.errors import ApiError
from athena.peer.registry import WIRE
from athena.renewal import part
from athena.renewal.order import Desk
from athena.renewal.trial import Failed, Later, Stopped, bare_env
from athena.routines.host import Host
from athena.swarm import here as swarm_here
from athena.usage.params import CATALOGUE
from athena.wake import Wake
from renewal_kit import Kit, git, outside, put, renews, utc

__all__ = ["outside", "renews"]


def refused(renews: Kit, body: dict[str, Any]) -> str:
    with pytest.raises(ApiError) as e:
        renews.renewal.answer(body)  # type: ignore[arg-type]
    return str(e.value.code["code"]) if e.value.code else e.value.reason


def ready(renews: Kit) -> str:
    """A yes, and a newer version that stood; work keeps her from starting again."""
    renews.agree()
    return renews.folder.version("Better")


# --- the yes ----------------------------------------------------------------------------------------------


def test_nobody_said_yes_and_nothing_is_asked(renews: Kit) -> None:
    renews.folder.version()
    renews.renewal.tick()
    view = renews.view()
    assert (view["state"], view["on"]) == ("off", False)
    assert view["origin"] == str(renews.folder.origin) and view["version"] == renews.folder.head[:8]
    assert "looked" not in view and not renews.outside.tried
    assert refused(renews, {"now": True}) == "renewal.off_now"


def test_the_yes_is_for_the_address_that_was_read_and_ends_with_another(renews: Kit) -> None:
    read = renews.view()["origin"]
    assert refused(renews, {"on": True}) == "renewal.read_again"
    assert refused(renews, {"on": True, "origin": "https://example.invalid/x"}) == "renewal.read_again"
    for nothing in ({}, {"on": True, "now": True}, {"on": "yes"}):
        assert refused(renews, nothing) == "renewal.say_what"
    renews.renewal.answer({"on": True, "origin": read})
    assert renews.state() == "current"
    renews.folder.version()
    git(renews.folder.here, "remote", "set-url", "origin", str(renews.folder.far))
    assert renews.look() == "cannot renewal.other_address"
    assert not renews.outside.tried and renews.view()["on"]
    renews.agree()  # said again, for that one
    renews.look()
    assert renews.outside.tried


def test_a_yes_that_came_with_the_data_does_not_count_in_another_folder(renews: Kit, tmp_path: Path) -> None:
    renews.agree()
    twin = tmp_path / "twin"
    git(tmp_path, "clone", "-q", str(renews.folder.origin), str(twin))
    renews.renewal.root = twin
    renews.folder.version()
    assert renews.look() == "cannot renewal.other_address" and not renews.outside.tried


def test_only_the_windows_route_gives_it(renews: Kit) -> None:
    """The route is the one writer of the row, it asks for the window's own key, and nothing else names it."""
    client = renews.client()
    body = {"on": True, "origin": renews.view()["origin"]}
    for key in ("", "Bearer wrong"):
        assert client.post(ROUTES["renewal"], json=body, headers={"Authorization": key}).status_code == 401
    assert client.post(ROUTES["renewal"], json=body).json()["on"] is True
    assert client.post(ROUTES["renewal"], json={"on": False}).json()["on"] is False

    source = Path(part.__file__).parents[1]
    named = [p for p in source.rglob("*.py") if part.YES in p.read_text(encoding="utf-8")]
    assert named == [Path(part.__file__)]
    callers = [
        p.relative_to(source).as_posix()
        for p in source.rglob("*.py")
        if "renewal.answer(" in p.read_text(encoding="utf-8")
    ]
    assert callers == ["renewal/routes.py"]
    assert not {p.key for p in CATALOGUE} & {part.YES, part.KEPT}
    for path in ("mcp_views.py", "routes_mcp.py", "link_bridge.py", "peer/routes.py", "peer/listener.py"):
        assert "renewal" not in (source / path).read_text(encoding="utf-8"), path


def test_an_export_names_the_yes_as_left_out_and_holds_none(renews: Kit) -> None:
    renews.agree()
    shown = renews.client().get("/export")
    assert shown.status_code == 200 and "renewal_yes" not in json.dumps(shown.json()["settings"])
    assert str(renews.folder.here).replace("\\", "/") not in shown.text.replace("\\\\", "/")


@pytest.mark.parametrize(
    ("why", "code"),
    [("packaged", "renewal.packaged"), ("local", "renewal.local_only"), ("shell", "renewal.no_shell")],
)
def test_who_cannot_says_why_and_takes_no_yes(
    renews: Kit, monkeypatch: pytest.MonkeyPatch, why: str, code: str
) -> None:
    body = {"on": True, "origin": renews.view()["origin"]}
    renews.agree()
    if why == "packaged":
        monkeypatch.setenv("ATHENA_PACKAGED", "1")
    elif why == "local":
        renews.daemon.settings.set_local_only(True)
    else:
        monkeypatch.delenv(part.SHELL_ENV)
    renews.folder.version()
    assert renews.look() == f"cannot {code}" and not renews.outside.tried
    renews.renewal.answer({"on": False})
    assert renews.state() == f"cannot {code}"
    assert refused(renews, body) == code


# --- recognise and try ------------------------------------------------------------------------------------


def test_a_newer_version_is_found_tried_and_switched_to(renews: Kit) -> None:
    renews.agree()
    before = renews.folder.head
    renews.renewal.tick()
    assert renews.state() == "current" and "looked" in renews.view()
    to = renews.folder.version("Better")
    renews.renewal.tick()
    assert not renews.outside.tried, "she looks again only after a while"
    renews.outside.minutes += 31
    renews.renewal.tick()
    assert renews.outside.tried == [to] and renews.outside.ended == 1
    order = renews.desk.read()
    assert order is not None
    assert (order["from"], order["to"], order["way"], order["step"]) == (before, to, "light", "ending")
    assert (renews.desk.file("hold").read_text(), renews.state()) == ("wait", "switching")
    assert renews.folder.head == before, "the helper moves it, and not she"

    renews.ends("done")
    renews.renewal.tick()
    view = renews.view()
    assert (view["state"], view["version"], view["was"]) == ("current", to[:8], before[:8])
    assert "newer" not in view and abs(utc(view["since"]) - clock.now()) < timedelta(minutes=1)
    assert renews.desk.read() is None and not renews.desk.file("hold").exists()


def test_a_change_of_the_shell_needs_the_whole_app(renews: Kit) -> None:
    renews.agree()
    renews.folder.version(uv_x_lock="x")
    renews.look()
    assert (renews.desk.read() or {})["way"] == "whole"


def test_she_renews_herself_once_in_a_while_and_at_once_when_asked_or_left_behind(
    renews: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    renews.agree()
    renews.folder.version("One")
    renews.look()
    renews.ends("done")
    renews.renewal.tick()
    two = renews.folder.version("Two")
    renews.outside.minutes += 60
    renews.renewal.tick()
    assert renews.state() == "held renewal.lately" and two not in renews.outside.tried

    class Presence:
        def said(self, _: str) -> dict[str, int]:
            return {"wire": WIRE + 1}

    class Row:
        peer_id = "p"

    class Registry:
        def rows(self) -> list[Row]:
            return [Row()]

    class Peers:
        presence, registry = Presence(), Registry()

    monkeypatch.setattr(renews.daemon, "peers", Peers())
    renews.renewal.tick()
    assert two in renews.outside.tried
    monkeypatch.setattr(renews.daemon, "peers", None)
    renews.ends("done")
    renews.renewal.tick()
    three = renews.folder.version("Three")
    renews.look()
    assert renews.outside.tried[-1] == three
    renews.ends("done")
    renews.renewal.tick()
    four = renews.folder.version("Four")
    renews.outside.minutes += 6 * 60 + 1
    renews.renewal.tick()
    assert renews.outside.tried[-1] == four


def test_what_is_held_is_looked_at_again(renews: Kit) -> None:
    renews.agree()
    to = renews.folder.version(src__b_x_py="two\n")
    put(renews.folder.here, {"src/b.py": "mine\n"})
    assert renews.look() == "held renewal.own_changes"
    assert renews.view()["reason_code"]["values"] == {"files": ["src/b.py"]}
    assert (renews.view()["commits"], renews.view()["what"]) == (1, ["newer"])
    git(renews.folder.here, "checkout", "-q", "src/b.py")
    renews.outside.minutes += 31
    renews.renewal.tick()
    assert renews.outside.tried == [to]


def test_a_version_that_does_not_pass_is_never_tried_again_and_a_newer_one_is(renews: Kit) -> None:
    ready(renews)
    renews.outside.fails = Failed(said("renewal.try_answer"))
    assert renews.look() == "failed renewal.try_answer"
    assert renews.look() == "failed renewal.try_answer" and len(renews.outside.tried) == 1
    renews.reopen()
    assert renews.look() == "failed renewal.try_answer" and len(renews.outside.tried) == 1
    renews.outside.fails = None
    to = renews.folder.version("Mended")
    renews.look()
    assert renews.outside.tried[-1] == to and renews.outside.ended == 1


def test_what_could_not_be_tried_now_is_tried_again_and_not_for_ever(renews: Kit) -> None:
    ready(renews)
    renews.outside.fails = Later(said("renewal.no_packages"))
    for n in range(1, part.TRIES + 1):
        assert renews.look() == "held renewal.no_packages" and len(renews.outside.tried) == n
    assert renews.look() == "failed renewal.no_packages" and len(renews.outside.tried) == part.TRIES


def test_a_try_that_takes_her_down_each_time_is_given_up(renews: Kit) -> None:
    ready(renews)

    def dies() -> None:
        raise KeyboardInterrupt

    renews.outside.during = dies
    for _ in range(part.TRIES):
        with pytest.raises(KeyboardInterrupt):
            renews.look()
        renews.reopen()
    renews.outside.during = None
    assert renews.look() == "failed renewal.try_cut_off" and not renews.outside.ended


def test_taken_back_during_the_try_nothing_follows(renews: Kit) -> None:
    ready(renews)

    def taken_back() -> None:
        assert renews.view()["state"] == "trying"
        renews.renewal.answer({"on": False})
        assert renews.renewal._stop.is_set()

    renews.outside.during = taken_back
    renews.look()
    assert renews.state() == "off" and not renews.outside.launched
    renews.outside.during, renews.outside.fails = None, Stopped()
    renews.agree()
    renews.look()
    renews.outside.fails = None
    renews.look()
    assert renews.outside.launched == 1, "a try that was ended says nothing of the version"


# --- wait -------------------------------------------------------------------------------------------------


def test_she_waits_for_work_and_begins_none_by_herself(renews: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    ready(renews)
    works = True
    monkeypatch.setattr(renews.daemon.runs, "working", lambda: works)
    assert not renews.renewal.holds()
    assert renews.look() == "waiting"
    assert abs(utc(renews.view()["until"]) - clock.now() - timedelta(minutes=45)) < timedelta(minutes=1)
    assert renews.renewal.holds()
    host = Host(renews.daemon, lambda: None)  # type: ignore[arg-type, return-value]
    monkeypatch.setattr(renews.daemon.routines, "on_ids", lambda: pytest.fail("a routine began"))
    host.tick()
    monkeypatch.setattr(renews.daemon.runs, "_hours", lambda: pytest.fail("a run began"))
    renews.daemon.runs.tick()
    renews.renewal.tick()
    assert not renews.outside.launched
    works = False
    renews.renewal.tick()
    assert renews.outside.launched == 1


def test_work_that_does_not_end_puts_it_off_no_longer_than_that(
    renews: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    ready(renews)
    monkeypatch.setattr(renews.daemon.runs, "working", lambda: True)
    renews.look()
    renews.outside.minutes += 44
    renews.renewal.tick()
    assert not renews.outside.launched
    renews.outside.minutes += 2
    renews.renewal.tick()
    assert renews.outside.launched == 1


def test_a_live_conversation_gets_ten_minutes_more(renews: Kit) -> None:
    ready(renews)
    with renews.daemon.busy.chat(""):
        renews.look()
        renews.outside.minutes += 54
        renews.renewal.tick()
        assert renews.state() == "waiting" and not renews.outside.launched
        renews.outside.minutes += 2
        renews.renewal.tick()
        assert renews.outside.launched == 1


@pytest.mark.parametrize("what", ["turn", "voice", "model", "routine", "swarm", "page", "fill"])
def test_each_kind_of_work_is_waited_for(renews: Kit, monkeypatch: pytest.MonkeyPatch, what: str) -> None:
    from athena.fill import run as fill
    from athena.pages import run as pages

    daemon = renews.daemon
    assert not renews.renewal._works()
    if what == "turn":
        monkeypatch.setattr(daemon.busy, "any_running", lambda: True)
    elif what == "voice":
        daemon.voice.realtime._sessions["x"] = object()  # type: ignore[assignment]
    elif what == "model":
        monkeypatch.setattr(daemon.spend, "calling", lambda: True)
    elif what == "routine":
        daemon.routines.claim("r")
    elif what == "swarm":
        swarm_here._desk(daemon).live["t"] = object()  # type: ignore[assignment]
    elif what == "page":
        monkeypatch.setitem(pages._live, (id(daemon.store), "s", "page"), object())
    else:
        monkeypatch.setitem(fill._live, (id(daemon.store), "s"), object())
    try:
        assert renews.renewal._works()
    finally:
        daemon.voice.realtime._sessions.clear()


def test_taken_back_while_she_waits_work_begins_again(renews: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    ready(renews)
    monkeypatch.setattr(renews.daemon.runs, "working", lambda: True)
    renews.look()
    renews.renewal.answer({"on": False})
    assert not renews.renewal.holds() and renews.state() == "off"
    renews.outside.minutes += 100
    renews.renewal.tick()
    assert not renews.outside.launched


# --- switch -----------------------------------------------------------------------------------------------


def test_what_changed_during_the_wait_is_asked_again(renews: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    ready(renews)
    works = True
    monkeypatch.setattr(renews.daemon.runs, "working", lambda: works)
    renews.look()
    works = False
    put(renews.folder.here, {"src/a.py": "mine\n"})
    renews.renewal.tick()
    assert renews.state() == "held renewal.own_changes" and not renews.outside.launched
    git(renews.folder.here, "checkout", "-q", "src/a.py")
    works = True
    renews.look()
    git(renews.folder.here, "remote", "set-url", "origin", str(renews.folder.far))
    works = False
    renews.renewal.tick()
    assert not renews.outside.launched and not renews.renewal.holds()


def test_taken_back_at_the_last_moment_nothing_is_started(
    renews: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    ready(renews)
    write = Desk.write

    def taken_back(desk: Desk, *order: Any) -> None:
        write(desk, *order)
        renews.renewal.answer({"on": False})

    monkeypatch.setattr(Desk, "write", taken_back)
    renews.renewal.answer({"now": True})
    renews.renewal.tick()
    assert renews.state() == "off" and not renews.outside.launched and renews.desk.read() is None


def test_a_helper_that_does_not_come_leaves_everything_as_it_was(renews: Kit) -> None:
    ready(renews)
    renews.outside.there = False
    assert renews.look() == "held renewal.no_helper"
    assert renews.outside.ended == 0 and renews.desk.read() is None and not renews.desk.file("hold").exists()
    assert not renews.renewal.holds()


@pytest.mark.parametrize(
    ("how", "more", "code"),
    [
        ("failed", {"why": "start"}, "failed renewal.back_start"),
        ("failed", {"why": "packages"}, "failed renewal.back_packages"),
        ("failed", {"why": "start", "lost": "kept.db"}, "failed renewal.back_data"),
        ("failed", {"why": "start", "lost": "", "unrestored": True}, "held renewal.back_no_data"),
        ("stuck", {"why": "start"}, "held renewal.stuck"),
        ("refused", {"why": "refused"}, "held renewal.refused"),
        ("refused", {"why": "closed"}, "held renewal.closed"),
    ],
)
def test_how_it_ended_is_said(renews: Kit, how: str, more: dict[str, Any], code: str) -> None:
    ready(renews)
    renews.look()
    renews.ends(how, **more)
    assert renews.state() == "switching"
    renews.renewal.tick()
    assert renews.state() == code
    assert "since" not in renews.view()
    if how == "failed":
        renews.look()
        assert len(renews.outside.tried) == 1


def test_a_way_back_that_was_not_finished_waits_for_a_person_or_for_a_newer_version(renews: Kit) -> None:
    to = ready(renews)
    renews.look()
    renews.ends("stuck", why="start")
    git(renews.folder.here, "reset", "-q", "--keep", to)  # her folder is where it was left
    renews.renewal.tick()
    assert renews.look() == "held renewal.stuck" and renews.look() == "held renewal.stuck"
    git(renews.folder.here, "reset", "-q", "--keep", "HEAD~1")  # a person went back
    assert renews.look() == "failed renewal.stuck" and len(renews.outside.tried) == 1
    renews.folder.version("Mended")
    renews.look()
    assert len(renews.outside.tried) == 2


def test_a_folder_that_refuses_each_time_does_not_make_her_start_again_for_ever(renews: Kit) -> None:
    ready(renews)
    for _ in range(part.REFUSALS):
        renews.look()
        renews.ends("refused", why="refused")
        renews.renewal.tick()
    assert renews.state() == "failed renewal.stuck_there"
    launched = renews.outside.launched
    renews.look()
    assert renews.outside.launched == launched


def test_a_renewal_that_was_cut_off_is_gone_on_with(renews: Kit) -> None:
    ready(renews)
    renews.look()
    order = renews.desk.read()
    assert order is not None
    renews.outside.working = False
    path = renews.desk.file("order.json")
    path.write_text(json.dumps({**order, "step": "starting", "begun": 1}), encoding="utf-8")
    renews.reopen()
    assert renews.renewal.holds() and renews.state() == "switching"
    renews.renewal.tick()
    assert renews.outside.launched == 2 and renews.outside.working
    renews.renewal.tick()
    assert renews.outside.launched == 2, "one at a time"
    # it breaks each time: what runs is what it came to
    renews.outside.working = False
    path.write_text(json.dumps({**order, "step": "starting", "begun": part.BEGINS}), encoding="utf-8")
    renews.renewal.tick()
    assert renews.outside.launched == 2 and renews.state() == "failed renewal.back_start"


def test_cut_off_before_anything_moved_it_is_as_if_it_had_not_begun(renews: Kit) -> None:
    ready(renews)
    renews.look()
    renews.outside.working = False
    renews.reopen()
    renews.renewal.tick()
    assert renews.desk.read() is None and not renews.renewal.holds() and renews.outside.launched == 1
    renews.look()
    assert renews.outside.launched == 2 and len(renews.outside.tried) == 1


# --- after it ---------------------------------------------------------------------------------------------


def hosted(renews: Kit) -> Host:
    wake = Wake(renews.daemon.store, wall=lambda: clock.now())
    return Host(renews.daemon, lambda: None, wake=wake)  # type: ignore[arg-type, return-value]


def slept_through(renews: Kit, minutes: float) -> object:
    """Starts her that long after her last sign of life; what her checks say they missed."""
    renews.outside.minutes += minutes
    renews.reopen()
    return hosted(renews).on_start()


def test_a_renewal_is_no_gap_anybody_is_told_of_unless_it_was_cut_off_for_long(renews: Kit) -> None:
    ready(renews)
    hosted(renews).wake.beat()
    renews.look()
    assert slept_through(renews, 20) is None
    assert slept_through(renews, 300) is not None
    renews.desk.drop()
    assert slept_through(renews, 20) is not None


# --- opened to be tried -----------------------------------------------------------------------------------


def test_the_service_of_a_try_gets_no_key(monkeypatch: pytest.MonkeyPatch) -> None:
    env = {"META_API_KEY": "k", "GITHUB_TOKEN": "t", "ATHENA_DATA_DIR": "d", "PATH": "p", "CARGO_HOME": "c"}
    assert bare_env({**env, "My_Password": "x", "CARGO_PKG_NAME": "x"}) == {"PATH": "p", "CARGO_HOME": "c"}


def test_a_copy_opened_to_be_tried_is_brought_up_to_date_and_touches_nothing_else(
    renews: Kit, tmp_path: Path
) -> None:
    daemon = renews.daemon
    space = daemon.spaces.create({"name": "One"})["id"]
    row = {"goal": "g", "title": "t", "agent": "codex", "checks": [], "branch": "b", "sandboxed": True}
    place = {"repo": str(tmp_path), "work": str(tmp_path / "work"), "base": "x", "base_branch": "main"}
    daemon.store.run(
        "INSERT INTO agent_runs(id, space_id, status, started, night, body, place) VALUES (?,?,?,?,?,?,?)",
        ("agrun_1", space, "running", clock.now_iso(), None, json.dumps(row), json.dumps(place)),
    )
    copy = tmp_path / "copy"
    copy.mkdir()
    with sqlite3.connect(copy / "athena.db") as to:
        daemon.store.db.backup(to)
    to.close()
    tried = Daemon.open(copy, trying=True)
    try:
        rows = tried.store.query("SELECT status FROM agent_runs")
        assert [r["status"] for r in rows] == ["running"], (
            "a start would have ended it, and its folder with it"
        )
        from starlette.testclient import TestClient

        from athena.server import create_app

        with TestClient(create_app(tried, token="t", trying=True)) as client:
            for path in ("/standing", "/spaces", "/renewal"):
                assert client.get(path, headers={"Authorization": "Bearer t"}).status_code == 200
    finally:
        tried.store.close()


def test_a_window_that_asks_while_a_renewal_ends_is_told_of_it(
    renews: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    renews.agree()
    renews.folder.version("One")
    renews.look()
    renews.ends("done")
    held, read = [False], part.Renewal._row

    def row(self: part.Renewal, key: str) -> dict[str, object]:
        found = read(self, key)
        if (
            key == part.KEPT and not held[0]
        ):  # it ends between what the view reads first and what it reads then
            held[0] = True
            renews.renewal.tick()
        return found

    monkeypatch.setattr(part.Renewal, "_row", row)
    view = renews.view()
    assert view["state"] == "switching" or "was" in view
    assert "was" in renews.view()
