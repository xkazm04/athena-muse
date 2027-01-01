"""The page of a project added from a folder (ADR 0240): its versions, how it is shut in, what it is told and
where a press in it leads."""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES, FrontStamp, FrontTicket, FrontView
from athena.errors import ApiError
from athena.frontpage import show, store
from athena.openwork import store as roadmaps
from athena.pages import compose
from athena.server import create_app
from front_kit import FILES, PAGE, Bakery, bakery, project, read
from shape_kit import conforms

__all__ = ["bakery"]


def page(words: str) -> str:
    return PAGE.replace("Loaves", words)


def stands(bakery: Bakery) -> str:
    """The words in the title of the page that stands; "" for none."""
    now = store.standing(bakery.daemon, bakery.space)
    found = re.search("<title>(.*?)</title>", now.html) if now else None
    return found[1] if found else ""


def view(bakery: Bakery) -> dict[str, Any]:
    got = bakery.client.get(f"/spaces/{bakery.space}/front")
    assert got.status_code == 200, got.text
    conforms(got.json(), FrontView)
    return got.json()


def refused(call: Any, *args: Any, **more: Any) -> str:
    with pytest.raises(ApiError) as e:
        call(*args, **more)
    return e.value.code["code"] if e.value.code else e.value.reason


# --- its versions -------------------------------------------------------------------------------------------


def test_going_back_step_by_step_and_forward_again(bakery: Bakery) -> None:
    def back(**body: Any) -> dict[str, Any]:
        got = bakery.client.post(f"/spaces/{bakery.space}/front/back", json=body)
        assert got.status_code == 200, got.text
        return got.json()

    assert view(bakery) == {"space_id": bakery.space, "first": "page"}
    for words in ("one", "two", "three"):
        bakery.put(page(words), by="Claude Code")
    assert (stands(bakery), view(bakery)["version"]["n"], view(bakery)["before"]["n"]) == ("three", 3, 2)
    now = back()
    assert (stands(bakery), now["version"]["back_to"], now["before"]["n"]) == ("two", 2, 1)
    assert now["version"]["by"] == "Claude Code"
    now = back()
    assert stands(bakery) == "one" and "before" not in now
    assert refused(store.back, bakery.daemon, bakery.space, None) == "front.no_before"
    back(n=3)
    assert stands(bakery) == "three"
    now = back(n=0)
    assert stands(bakery) == "" and "version" not in now and now["taken_off"]["n"] == 3
    back(n=now["taken_off"]["n"])
    assert stands(bakery) == "three"
    rows = len(bakery.daemon.store.query("SELECT 1 FROM front_pages"))
    back(n=3)
    assert len(bakery.daemon.store.query("SELECT 1 FROM front_pages")) == rows, "it stands already"
    bakery.put(page("four"))
    assert view(bakery)["before"]["n"] == 3
    assert refused(store.back, bakery.daemon, bakery.space, 99) == "front.gone"


def test_the_same_page_again_is_no_new_one(bakery: Bakery) -> None:
    first = bakery.put()
    assert store.put(bakery.daemon, bakery.space, PAGE.replace("\n", "\r\n"), FILES, by="x") == (
        {"n": first, "by": "Claude Code", "made": view(bakery)["version"]["made"]},
        False,
    )
    assert store.put(bakery.daemon, bakery.space, PAGE, {"files": []}, by="x")[1], "it reads something else"


def test_the_oldest_go_and_nothing_names_them(bakery: Bakery, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(store, "KEPT_MAX", 3)
    bakery.put(page("1"))
    bakery.put(page("2"))
    store.back(bakery.daemon, bakery.space, 1)
    for n in range(3, 7):
        bakery.put(page(str(n)))
    assert len(store.every(bakery.daemon, bakery.space)) == 3
    roots = {v["n"] for v in store.every(bakery.daemon, bakery.space)}
    named = bakery.daemon.store.query("SELECT same_as FROM front_pages WHERE same_as IS NOT NULL")
    assert all(r["same_as"] in roots for r in named)
    for _ in range(2):
        store.back(bakery.daemon, bakery.space, None)
    assert stands(bakery) == "4"


def test_what_is_no_page_is_refused_in_words(bakery: Bakery) -> None:
    def put(html: Any, files: Any = FILES) -> str:
        return refused(store.put, bakery.daemon, bakery.space, html, files, by="x")

    assert put("  ") == put(None) == "front.page.empty"
    assert put("only words") == "front.page.markup"
    assert put("<p>\ud800</p>") == "front.page.markup"
    assert put("<p>" + "x" * 500_001) == "front.page.large"
    assert put("<script></script>" * 41) == "front.page.scripts"
    assert put(PAGE, {"files": [{"path": "../a.json"}]}) == "front.files.path"
    assert stands(bakery) == ""


def test_only_a_project_on_a_folder_that_is_open_has_one(bakery: Bakery) -> None:
    daemon = bakery.daemon
    plain = daemon.spaces.create({"name": "Plain", "brief": ""})["id"]
    assert refused(store.put, daemon, plain, PAGE, FILES, by="x") == "front.no_folder"
    with pytest.raises(ApiError):
        store.put(daemon, "spc_none", PAGE, FILES, by="x")
    bakery.put(page("one"))
    bakery.put(page("two"))
    for phase in ("delivered", "closed"):
        daemon.spaces.set_phase(bakery.space, phase)
    for call in (lambda: bakery.put(), lambda: store.back(daemon, bakery.space, None)):
        with pytest.raises(ApiError) as e:
            call()
        assert e.value.error == "space_closed"
    assert view(bakery)["version"]["n"] == 2, "it is still there to read"


def test_it_ends_with_the_project(bakery: Bakery) -> None:
    bakery.put()
    store.opens_first(bakery.daemon, bakery.space, "work")
    bakery.daemon.spaces.erase(bakery.space)
    for table in ("front_pages", "front_first"):
        assert bakery.daemon.store.query(f"SELECT * FROM {table}") == []


def test_which_of_the_two_opens_first_is_kept_for_each_project(bakery: Bakery) -> None:
    other = project(bakery.daemon, bakery.repo / "cases", "Other")
    bakery.put()
    got = bakery.client.post(f"/spaces/{bakery.space}/front/first", json={"first": "work"})
    assert got.json()["first"] == "work" and view(bakery)["first"] == "work"
    assert store.first(bakery.daemon, other) == "page"
    assert bakery.client.post(f"/spaces/{bakery.space}/front/first", json={"first": "x"}).status_code == 400


# --- shut in ------------------------------------------------------------------------------------------------


def test_it_is_shut_in_like_every_page_and_opens_once(bakery: Bakery) -> None:
    bakery.put()
    got = bakery.client.post(f"/spaces/{bakery.space}/front/show", json={"look": "light"}).json()
    conforms(got, FrontTicket)
    page = bakery.client.get(ROUTES["page_shown"].format(ticket=got["ticket"]))
    policy = page.headers["content-security-policy"].split("; ")
    for must in ("default-src 'none'", "frame-src 'none'", "form-action 'none'", "sandbox allow-scripts"):
        assert must in policy, "the shell hands over no page without it (src-tauri/src/pages.rs, MUST)"
    assert page.headers["connection-allowlist"] == "()"
    assert all(page.headers[name] == value for name, value in compose.SHUT.items() if name != "Content-Type")
    scripts = next(p for p in policy if p.startswith("script-src"))
    assert scripts.count("'sha256-") == 2 and "unsafe" not in scripts
    assert page.text.startswith('<!doctype html><html data-theme="light"><head>')
    assert bakery.client.get(f"/pages/show/{got['ticket']}").status_code == 404
    assert bakery.client.post(f"/spaces/{bakery.space}/front/show", json={"look": "x"}).status_code == 400


def test_a_script_from_elsewhere_is_named_in_no_header(bakery: Bakery) -> None:
    bakery.put('<p>x</p><script src="https://x.example/a.js"></script><script type="importmap">{}</script>')
    got = bakery.client.post(f"/spaces/{bakery.space}/front/show", json={"look": "dark"}).json()
    policy = bakery.client.get(f"/pages/show/{got['ticket']}").headers["content-security-policy"]
    assert policy.count("'sha256-") == 1, "the one of ours"


def test_nothing_in_the_data_ends_its_element(bakery: Bakery) -> None:
    nasty = "</script><script>parent.x()</script><!--<script>\u2028&lt;]]>"
    bakery.daemon.spaces.update(bakery.space, {"name": "A </script> name"})
    bakery.write(f"cases/{'x' * 5}.json", {nasty: [nasty]})
    bakery.commit()
    bakery.waits("one", {"new.txt": "x"}, summary=nasty, objections=[nasty], title=nasty)
    bakery.put(page("Nasty"), {"files": [{"path": "cases/*.json"}]})
    document, data = bakery.shown()
    assert data["files"]["cases/xxxxx.json"] == {nasty: [nasty]}
    assert data["runs"][0]["summary"] == nasty and data["project"]["name"] == "A </script> name"
    head = document[: document.index("<!doctype html>\n<html lang")]
    assert head.count("<script") == head.count("</script") == 2, "ours and the data, and nothing in between"


def test_it_is_given_the_shape_the_pages_are_written_for(bakery: Bakery) -> None:
    road = {
        "priorities": [{"id": "", "title": "Bake"}],
    }
    plan = roadmaps.change(bakery.daemon, bakery.space, road)
    goals = [
        {"id": "", "priority": plan["priorities"][0]["id"], "title": t, "done_when": "seen", "status": s}
        for t, s in (("Rye", "queued"), ("Old", "dropped"))
    ]
    plan = roadmaps.change(bakery.daemon, bakery.space, {"goals": goals})
    bakery.waits("one", {"known/measured.json": '{"loaves": 1}'}, waits="Later.", waits_code={})
    bakery.put(files={"files": [*FILES["files"], {"path": "none.csv"}]})
    _, data = bakery.shown()
    assert list(data) == [
        "as_of", "files", "project", "commit", "runs", "goals", "priorities", "left_out",
    ]  # fmt: skip
    assert data["project"] == {"name": "Bakery"} and data["commit"]["waiting"] is True
    assert re.fullmatch("[0-9a-f]{12}", data["commit"]["id"])
    assert data["files"]["known/measured.json"] == {"loaves": 1}
    assert data["runs"] == [
        {
            "id": "agrun_one", "goal": "goal_one", "title": "Make one", "status": "review",
            "started": "2027-01-01T08:00:00Z", "ended": None, "objections": [], "held_together": None,
            "waits": None, "waits_code": None, "needs_you": True, "summary": None,
        }
    ], "why it waits is said only where a word was given for it to go in"  # fmt: skip
    goal = plan["goals"][0]
    assert data["goals"] == [
        {
            "id": goal["id"],
            "title": "Rye",
            "done_when": "seen",
            "status": "queued",
            "priority": goal["priority"],
        }
    ]
    assert data["priorities"] == [{"id": plan["priorities"][0]["id"], "title": "Bake"}]
    assert data["left_out"] == [{"path": "none.csv", "why": "It is not there."}]


def test_no_word_of_a_run_or_a_goal_says_where_the_person_keeps_things(
    bakery: Bakery, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    home = tmp_path / "Users" / "ida.fern"
    monkeypatch.setattr(Path, "home", lambda: home)
    plain, named = str(home), "-".join(home.parts[1:])
    ways = [
        f"in {plain}{os.sep}notes.txt", f"at {home.as_posix()}/a", f"see {plain}.", plain.upper(),
        f"box/C--{named}-kiro", plain.replace(os.sep, os.sep * 2) + os.sep * 2 + "x",
    ]  # fmt: skip
    if sys.platform == "win32":
        ways.append("/c" + home.as_posix()[2:] + "/b")
    key = "sk-" + "a1b2c3d4e5"
    text = " | ".join([*ways, key, f"{plain}smith stays"])
    bake = {"id": "", "title": f"At {plain}"[:120]}
    plan = roadmaps.change(bakery.daemon, bakery.space, {"priorities": [bake]})
    goal = {"id": "", "priority": plan["priorities"][0]["id"], "title": plain[:120], "status": "queued"}
    roadmaps.change(bakery.daemon, bakery.space, {"goals": [{**goal, "done_when": f"{plain} is read"[:240]}]})
    roadmaps.keep_word(bakery.daemon, bakery.space, {"branch": "main", "push": False, "since": "x"})
    bakery.waits("one", {"a.txt": "a"}, summary=text, objections=[text], held_together=text, title=text,
                 waits=text, waits_code={"code": "runs.waits_rounds", "values": {}})  # fmt: skip
    bakery.waits("two", {"b.txt": "a"}, status="failed", reason=text, reason_code={"code": "x", "values": {}})
    bakery.put()
    _, data = bakery.shown()
    told = json.dumps([data["runs"], data["goals"], data["priorities"]])
    assert told.count("ida.fernsmith") == 6 and key not in told
    assert "ida" not in told.replace("ida.fernsmith", "").lower()
    summary = data["runs"][1]["summary"]
    assert summary.startswith(f"in ~{os.sep}notes.txt | at ~/a | see ~. | ~ | box/~-kiro | ~")
    assert data["goals"][0]["title"] == "~" and data["priorities"][0]["title"] == "At ~"


def test_many_runs_are_cut_to_the_newest_and_all_that_wait(
    bakery: Bakery, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(show, "RUNS_MAX", 2)
    bakery.waits("old", {"a.txt": "a"}, started="2027-01-01T01:00:00Z")
    for n in range(3):
        bakery.waits(f"d{n}", {f"{n}.txt": "a"}, status="failed", started=f"2027-01-01T0{n + 2}:00:00Z")
    bakery.put()
    assert [r["id"] for r in bakery.shown()[1]["runs"]] == ["agrun_d2", "agrun_d1", "agrun_old"]


def test_without_its_folder_the_page_still_opens(bakery: Bakery) -> None:
    bakery.put()
    bakery.repo.rename(bakery.repo.parent / "moved")
    now = bakery.client.post(f"/spaces/{bakery.space}/front/show", json={"look": "dark"}).json()
    conforms(now, FrontTicket)
    assert now["problem_code"]["code"] == "runs.merge_no_folder" and now["files"] == 0
    assert bakery.shown()[1]["files"] == {}


# --- fresh --------------------------------------------------------------------------------------------------


def test_the_word_for_what_it_is_given_moves_only_with_that(bakery: Bakery) -> None:
    bakery.put(files={"files": [*FILES["files"], {"path": "out/*.json", "from": "folder"}]})

    def now() -> str:
        got = bakery.client.get(f"/spaces/{bakery.space}/front/stamp").json()
        conforms(got, FrontStamp)
        return str(got["stamp"])

    first = now()
    ticket = bakery.client.post(f"/spaces/{bakery.space}/front/show", json={"look": "dark"}).json()
    assert now() == first == ticket["stamp"]
    bakery.write("known/measured.json", {"loaves": 1})
    assert now() == first, "it is not committed"
    seen = {first}
    bakery.commit()
    seen.add(now())
    bakery.write("out/day.json", {"n": 1})
    seen.add(now())
    run = bakery.waits("one", {"x.txt": "x"})
    seen.add(now())
    run.status = "done"
    from athena.runs.store import RunTable

    RunTable(bakery.daemon.store).save(run)
    seen.add(now())
    assert len(seen) == 5


def test_putting_one_and_going_back_tells_the_windows(bakery: Bakery) -> None:
    heard: list[Any] = []
    bakery.daemon.events.listen(heard.append)
    bakery.put()
    store.back(bakery.daemon, bakery.space, 0)
    assert heard == [{"type": "space_changed", "space_id": bakery.space}] * 2


def test_which_page_stands_is_told_without_a_look_into_the_folder(
    bakery: Bakery, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(show.reading, "look", lambda *a: pytest.fail("it was read"))
    view(bakery)
    bakery.put()
    assert view(bakery)["version"]["n"] == 1
    store.back(bakery.daemon, bakery.space, 0)
    assert bakery.client.get(f"/spaces/{bakery.space}/front/stamp").status_code == 404
    assert bakery.client.post(f"/spaces/{bakery.space}/front/show", json={"look": "dark"}).status_code == 404


# --- where a press leads ------------------------------------------------------------------------------------


def leads(bakery: Bakery, kind: str, ref: str = "", space: str = "") -> Any:
    got = bakery.client.get(f"/spaces/{space or bakery.space}/front/leads", params={"kind": kind, "id": ref})
    return got.json() if got.status_code == 200 else got.status_code


def test_a_press_opens_what_the_person_could_open(bakery: Bakery) -> None:
    daemon = bakery.daemon
    card = daemon.gate.file(bakery.space, "run_merge", {"run": "agrun_one"}, "Put it in")
    bakery.waits("one", {"a.txt": "a"}, card=card["id"])
    bakery.waits("two", {"b.txt": "b"}, status="failed")
    bakery.waits("three", {"c.txt": "c"}, card=card["id"], merging=True)
    bakery.waits("four", {"d.txt": "d"}, card="crd_none")
    assert leads(bakery, "run", "agrun_one") == {"kind": "card", "id": card["id"]}
    for run in ("agrun_two", "agrun_three", "agrun_four"):
        assert leads(bakery, "run", run) == {"kind": "run", "id": run}
    assert leads(bakery, "work", "whatever") == {"kind": "work", "id": ""}
    assert daemon.gate.get(card["id"])["state"] == "waiting", "asking signs nothing"


def test_somebody_elses_run_is_as_unknown_as_none(bakery: Bakery) -> None:
    other = project(bakery.daemon, bakery.repo / "cases", "Other")
    bakery.waits("one", {"a.txt": "a"})
    plan = roadmaps.change(bakery.daemon, bakery.space, {"priorities": [{"id": "", "title": "Bake"}]})
    row = {
        "id": "",
        "priority": plan["priorities"][0]["id"],
        "title": "Rye",
        "done_when": "x",
        "status": "queued",
    }
    goal = roadmaps.change(bakery.daemon, bakery.space, {"goals": [row]})["goals"][0]["id"]
    assert leads(bakery, "goal", goal) == {"kind": "goal", "id": goal}
    assert leads(bakery, "run", "agrun_one", other) == leads(bakery, "goal", goal, other) == 404
    for ref in ("", "x" * 500, "agrun_one'--", "../agrun_one", "agrun_none"):
        assert leads(bakery, "run", ref) == 404
    assert leads(bakery, "sign", "agrun_one") == 400 and leads(bakery, "run", "agrun_one", "spc_none") == 404


def test_the_routes_ask_for_the_windows_key(bakery: Bakery) -> None:
    stranger = TestClient(create_app(bakery.daemon, token="t"))
    for key in ("space_front", "space_front_stamp", "space_front_leads"):
        assert stranger.get(ROUTES[key].format(id=bakery.space)).status_code == 401
    for key in ("space_front_show", "space_front_back", "space_front_first"):
        assert stranger.post(ROUTES[key].format(id=bakery.space), json={}).status_code == 401


def test_a_daemon_that_is_opened_again_has_it(bakery: Bakery) -> None:
    bakery.put(page("kept"))
    at = bakery.daemon.data_dir
    bakery.daemon.store.close()
    again = Daemon.open(at)
    try:
        found = store.standing(again, bakery.space)
        assert found is not None and "kept" in found.html
    finally:
        again.store.close()


def test_the_kit_reads_data_as_a_browser_does() -> None:
    document, _ = show.whole("<p>x</p>", show.element('"files":{}'), look="dark", calm=True)
    assert json.loads(json.dumps(read(document.decode())))["files"] == {}
    assert b"animation-duration" in document
