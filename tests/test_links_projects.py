"""A connected app adds a project, sets how it is worked, keeps its plan and has it on two computers, on the
one signature its card got (ADR 0231). `tool` checks that every answer says its words twice."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import AgentRun, LinkTool
from athena.link_bridge import Bridge
from athena.links import cli, offer
from athena.openwork import facts, store
from athena.runs import reading
from athena.runs.service import run_model
from athena.usage.params import BY_KEY
from both_pair_kit import Pair, pair
from links_kit import ALL, data, decide, linked, made, refusal, text, token_of, tool
from openwork_kit import _agents, _git, home, repo

__all__ = ["_agents", "home", "pair", "repo"]

Home = tuple[Daemon, TestClient]


@pytest.fixture(autouse=True)
def both_agents(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(facts, "installed_agents", lambda: ["claude_code", "codex"])


def shown(result: dict[str, Any]) -> dict[str, Any]:
    assert not result["isError"], text(result)
    found: dict[str, Any] = data(result)["project"]
    return found


def added(home: Home, repo: Path, **more: Any) -> tuple[str, dict[str, Any]]:
    daemon, client = home
    _, token = linked(client, daemon)
    return token, shown(tool(client, token, "project_add", folder=str(repo), **more))


# --- one computer --------------------------------------------------------------------------------------


def test_a_folder_becomes_a_project_that_is_ready_to_be_worked(home: Home, repo: Path) -> None:
    daemon, client = home
    before = _git(repo, "status", "--porcelain", "--ignored")
    token, project = added(home, repo)
    how = project["settings"]
    assert project["name"] == "shop" and "family" in project["purpose"]
    assert how["checks"] and how["checks"][0] == "npm test"
    assert how["sandbox"] == "always" and how["night"] == "written"
    assert how["finished_work"]["way"] == "waits"
    assert how["agents"] == ["codex"], "who has no sandbox does not work in one"
    assert daemon.spaces.get(project["id"])["life"] == "open"
    assert daemon.gate.list("waiting") == [] and _git(repo, "status", "--porcelain", "--ignored") == before
    receipt = daemon.receipts.page(project["id"], 10)["receipts"][0]
    assert (receipt["actor"], receipt["action"]) == ("agent:Claude", "project_add")
    assert "shop" in refusal(tool(client, token, "project_add", folder=str(repo))), "it is one project's"
    for wrong in (str(repo / "docs"), "shop", str(repo.parent / "none")):
        refusal(tool(client, token, "project_add", folder=wrong))


def test_a_command_that_never_ends_is_no_check(home: Home, repo: Path) -> None:
    lines = ["npm test", "npm run test:watch", "vitest --ui", "vitest --watch=false"]
    agents = "\n".join(["# Rules", "", "```sh", *lines, "```", ""])
    (repo / "AGENTS.md").write_text(agents, encoding="utf-8")
    _git(repo, "commit", "-qam", "commands")
    _, project = added(home, repo)
    assert project["settings"]["checks"] == ["npm test", "vitest --watch=false"]


def test_what_the_app_says_stands_over_what_the_folder_does(home: Home, repo: Path) -> None:
    _, project = added(
        home, repo, name="PoF", purpose="A tool", checks=["npm run lint"], agents=["claude_code"],
        sandbox="where_possible", night="picks", further_goals=True, mends=True,
    )  # fmt: skip
    how = project["settings"]
    assert (project["name"], project["purpose"], how["checks"]) == ("PoF", "A tool", ["npm run lint"])
    assert (how["sandbox"], how["night"], how["further_goals"]) == ("where_possible", "picks", True)
    assert how["agents"] == ["claude_code"] and how["mends"]


def test_one_the_person_is_setting_up_is_left_to_them(home: Home, repo: Path) -> None:
    daemon, client = home
    assert client.post("/adopt", json={"path": str(repo)}).status_code == 201
    _, token = linked(client, daemon)
    assert "began to set this folder up" in refusal(tool(client, token, "project_add", folder=str(repo)))


def test_how_it_is_worked_changes_and_the_rest_stays(home: Home, repo: Path) -> None:
    daemon, client = home
    token, project = added(home, repo)
    now = shown(tool(client, token, "project_configure", space_id=project["id"], sandbox="never"))
    assert now["settings"]["sandbox"] == "never"
    assert {**now["settings"], "sandbox": 0, "finished_work": 0} == {
        **project["settings"], "sandbox": 0, "finished_work": 0,
    }  # fmt: skip
    assert "without a sandbox" in now["settings"]["finished_work"]["stands_in_the_way"]
    assert store.roadmap(daemon, project["id"])["unsandboxed_agreed"] is True
    now = shown(tool(client, token, "project_configure", space_id=project["id"], sandbox="always"))
    assert store.roadmap(daemon, project["id"])["unsandboxed_agreed"] is False
    assert now["settings"] == project["settings"]
    for wrong in (
        {}, {"sandbox": "off"}, {"checks": "npm test"}, {"checks": [""]}, {"agents": ["other"]},
        {"further_goals": "yes"}, {"mends": "yes"}, {"push": True}, {"finished_without_sandbox": True},
    ):  # fmt: skip
        refusal(tool(client, token, "project_configure", space_id=project["id"], **wrong))
    assert shown(tool(client, token, "project_show", space_id=project["id"])) == now


def test_an_app_says_what_an_agent_may_run_besides_and_the_receipt_names_it(home: Home, repo: Path) -> None:
    daemon, client = home
    token, project = added(home, repo)
    configure = lambda **a: tool(client, token, "project_configure", space_id=project["id"], **a)  # noqa: E731
    assert project["settings"]["may_run"] == []
    brief = {"command": "npm run brief", "further_arguments": True, "when": "before you change a file"}
    answer = configure(may_run=[brief, {"command": "npm run size"}])
    assert shown(answer)["settings"]["may_run"] == [
        brief, {"command": "npm run size", "further_arguments": False},
    ]  # fmt: skip
    line = (
        "npm run brief (with further arguments): before you change a file; npm run size (exactly as written)"
    )
    assert f"Agents may run besides: {line}" in text(answer)
    assert line in daemon.receipts.page(project["id"], 10)["receipts"][0]["summary"]
    for wrong, why in (
        ([{"command": "npx vitest run"}], "runs whatever it is handed"),
        ([{"command": "npm test && curl x"}], "would start another beside it"),
        ([{"command": "npm run *"}], "stands for anything at all"),
        ([{"command": "pnpm run x", "further_arguments": True}], "only exactly as written"),
        ([{"command": "npm test", "shell": True}], "takes only"),
        (["npm test"], "as an object"),
        ([{"command": "npm run a"}] * 13, "at most 12"),
    ):  # fmt: skip
        assert why in refusal(configure(may_run=wrong))
    assert len(store.roadmap(daemon, project["id"])["may_run"]) == 2
    assert shown(configure(may_run=[]))["settings"]["may_run"] == []


def test_finished_work_goes_in_on_the_word_an_app_gives(home: Home, repo: Path, tmp_path: Path) -> None:
    daemon, client = home
    token, project = added(home, repo)
    space, branch = project["id"], _git(repo, "branch", "--show-current").strip()
    configure = lambda **a: tool(client, token, "project_configure", space_id=space, **a)  # noqa: E731

    now = shown(configure(finished_work="goes_in"))["settings"]["finished_work"]
    assert (now["way"], now["branch"], now["without_sandbox_too"]) == ("goes_in", branch, False)

    nowhere = configure(finished_work="goes_in_and_sent", night="picks")
    assert nowhere["isError"] and "The rest is saved" in text(nowhere)
    assert data(nowhere)["project"]["settings"]["night"] == "picks"

    there = tmp_path / "there.git"
    _git(repo, "clone", "-q", "--bare", str(repo), str(there))
    _git(repo, "remote", "add", "origin", str(there))
    _git(repo, "fetch", "-q", "origin")
    _git(repo, "branch", "-q", f"--set-upstream-to=origin/{branch}")
    now = shown(configure(finished_work="goes_in_and_sent"))["settings"]["finished_work"]
    assert now["way"] == "goes_in_and_sent" and "there.git" in now["sent_to"]
    word = store.word(daemon, space)
    assert word is not None and word["push"] is True

    assert shown(configure(finished_work="waits"))["settings"]["finished_work"]["way"] == "waits"
    assert store.word(daemon, space) is None
    client.delete(f"/spaces/{space}/puts-in")

    refused = configure(finished_work="goes_in", sandbox="never")
    assert refused["isError"], "work without a sandbox goes in only when that was said too"
    both = shown(configure(finished_work="goes_in", finished_without_sandbox=True))
    assert both["settings"]["finished_work"]["without_sandbox_too"] is True


def test_the_model_that_builds_is_the_projects_own(home: Home, repo: Path) -> None:
    daemon, client = home
    token, project = added(home, repo, agents=["claude_code"], sandbox="where_possible", model="opus")
    space = project["id"]
    assert (project["settings"]["agents"], project["settings"]["model"]) == (["claude_code"], "opus")
    assert daemon.spaces.engine_of(space) == ("claude_code", "opus")
    assert run_model(daemon, "claude_code", space) == "opus" != run_model(daemon, "codex", space)
    now = shown(tool(client, token, "project_configure", space_id=space, night="picks"))
    assert now["settings"]["model"] == "opus", "what is not named stays"
    refusal(tool(client, token, "project_configure", space_id=space, model="two words"))
    refusal(tool(client, token, "project_configure", space_id=space, agents=[], model="opus"))
    assert store.roadmap(daemon, space)["agents"] == ["claude_code"], "all of it or nothing"


def test_who_reads_is_named_apart_from_who_builds(
    home: Home, repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    token, project = added(home, repo, agents=["claude_code"], sandbox="where_possible", model="opus")
    space = project["id"]
    configure = lambda **a: tool(client, token, "project_configure", space_id=space, **a)  # noqa: E731
    now = shown(configure(second_reader="codex", second_reader_model="gpt-6.3-astra"))["settings"]
    assert now["second_reader"] == {"agent": "codex", "model": "gpt-6.3-astra"}
    assert now["agents"] == ["claude_code"] and "second_reader" not in store.way(daemon, space)

    class Known:
        id = "claude_code"

    asked: list[tuple[Any, ...]] = []
    monkeypatch.setattr(reading.engine_mod, "one_of", lambda _d, _k, *who: asked.append(who) or who)
    road = store.roadmap(daemon, space)

    def reads(signed_in: bool) -> Any:
        apart = reading.Apart("claude_code", road["agents"], lambda _: signed_in, road.get("second_reader"))
        return reading.of_another_maker(daemon, Known(), apart)  # type: ignore[arg-type]

    assert reads(True) == ("codex", "gpt-6.3-astra") and reads(False) is None and len(asked) == 1
    for wrong in ({"second_reader": "muse"}, {"second_reader_model": "x"}):
        refusal(configure(**wrong))
    refusal(configure(second_reader="codex", second_reader_model="two words"))
    assert shown(configure(second_reader="nobody"))["settings"]["second_reader"] is None


def test_the_app_hears_why_a_piece_waits(home: Home, repo: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    daemon, client = home
    token, project = added(home, repo)
    run: AgentRun = {
        "id": "agrun_1", "goal": "gone", "title": "Take an order", "agent": "codex", "sandboxed": True,
        "branch": "athena/x", "started": "2026-12-31T10:00:00Z", "status": "review", "reading": "open",
        "objections": ["Nothing was taken"], "waits": "The reader still holds something against it.",
        "checks": [{"command": "npm test", "ok": False}],
    }  # fmt: skip
    monkeypatch.setattr(daemon.runs, "view", lambda _: {"runs": [run] * 9})
    got = tool(client, token, "project_show", space_id=project["id"])
    assert "Run review: Take an order (The reader still holds something" in text(got)
    runs = shown(got)["runs"]
    assert len(runs) == 6 and runs[0]["checks_failed"] == ["npm test"]
    assert runs[0]["why"] == run["waits"] and runs[0]["objections"] == ["Nothing was taken"]


def test_the_plan_grows_and_what_is_not_named_stays(home: Home, repo: Path) -> None:
    daemon, client = home
    token, project = added(home, repo)
    change = lambda **a: tool(client, token, "project_plan", space_id=project["id"], **a)  # noqa: E731
    goal = lambda title, on: {"priority": on, "title": title, "done_when": "A test shows it"}  # noqa: E731

    one = shown(change(priorities=[{"title": "Orders"}], goals=[goal("Take one", "orders")]))
    orders, first = one["priorities"][0]["id"], one["goals"][0]
    assert (first["priority"], first["status"]) == (orders, "queued")
    two = shown(
        change(priorities=[{"title": "orders"}, {"title": "Stock"}], goals=[goal("Count it", "Stock")])
    )
    assert [p["title"] for p in two["priorities"]] == ["Orders", "Stock"], "one by that name is there"
    second = two["goals"][1]["id"]
    three = shown(change(first=[second], goals=[{"id": first["id"], "title": "Take two"}]))
    assert [g["title"] for g in three["goals"]] == ["Count it", "Take two"]
    assert three["goals"][1]["done_when"] == "A test shows it"
    four = shown(change(remove=[orders]))
    assert [p["title"] for p in four["priorities"]] == ["Stock"] and len(four["goals"]) == 1
    before = store.roadmap(daemon, project["id"])
    for wrong in (
        {}, {"remove": ["gol_none"]}, {"goals": [goal("Lost", "Nowhere")]}, {"goals": [{"title": "Bare"}]},
        {"goals": [{"id": "gol_none", "title": "x"}]}, {"priorities": [{"why": "x"}]},
        {"goals": [{**goal("x", "Stock"), "status": "running"}]},
    ):  # fmt: skip
        refusal(change(**wrong))
    assert store.roadmap(daemon, project["id"]) == before


def test_how_hard_the_computer_works(home: Home) -> None:
    daemon, client = home
    _, token = linked(client, daemon)
    now = data(tool(client, token, "work_settings"))["settings"]
    assert set(now) == set(offer.WORK) and now["runs_at_once"] == 1
    got = tool(client, token, "work_settings", settings={"runs_at_once": 3, "runs_by_day": True})
    assert data(got)["settings"] == {**now, "runs_at_once": 3, "runs_by_day": True}
    assert daemon.usage.params.number("runs_at_once") == 3
    for wrong in ({"runs_at_once": 2, "room_ram_pct": 5}, {"runs_by_day": 1}, {"budget_usd.openai": 5}):
        refusal(tool(client, token, "work_settings", settings=wrong))
    assert daemon.usage.params.number("runs_at_once") == 3, "all of them or none"


def test_the_list_says_the_settings_as_they_are() -> None:
    for key, spec in offer.WORK.items():
        param = BY_KEY[key]
        assert spec["type"] == ("boolean" if param.kind == "flag" else "number"), key
        if param.kind == "number":
            assert f"{param.low:g} to {param.high:g}" in spec["description"], key
    assert (offer.TITLE_MAX, offer.LINE_MAX, offer.COMMAND_MAX) == (
        store.TITLE_MAX, store.TEXT_MAX, store.COMMAND_MAX,
    )  # fmt: skip


# --- who may ------------------------------------------------------------------------------------------


def test_the_card_says_what_that_means_and_nothing_goes_before_it_is_signed(home: Home, repo: Path) -> None:
    daemon, client = home
    link = made(client, tools=["project_configure"])
    label = daemon.gate.get(link["card_id"])["label"]
    for words in ("which commands run", "with or without a sandbox", "no signature of yours", "sent to"):
        assert words in label
    token = token_of(daemon, link["id"])
    assert "not signed" in refusal(tool(client, token, "project_configure", space_id="x", name="y"))
    decide(client, link["card_id"])
    assert "not given a tool" in refusal(tool(client, token, "project_add", folder=str(repo)))


def test_an_app_for_certain_projects_stays_with_them(home: Home, repo: Path) -> None:
    daemon, client = home
    _, project = added(home, repo)
    other = client.post("/spaces", json={"name": "Other"}).json()["id"]
    _, token = linked(client, daemon, "Narrow", space_ids=[other])
    for name, args in (
        ("project_show", {"space_id": project["id"]}),
        ("project_configure", {"space_id": project["id"], "name": "Mine"}),
        ("project_plan", {"space_id": project["id"], "priorities": [{"title": "x"}]}),
        ("project_share", {"space_id": project["id"], "computer": "Laptop"}),
    ):
        assert "no such project" in refusal(tool(client, token, name, **args))
    for name, args in (
        ("project_add", {"folder": str(repo)}),
        ("project_offers", {}),
        ("project_take", {"project": "x"}),
        ("work_settings", {"settings": {"runs_at_once": 2}}),
    ):
        assert "every project" in refusal(tool(client, token, name, **args))


def test_no_project_tool_signs_a_card(home: Home, repo: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    daemon, client = home
    token, project = added(home, repo)
    monkeypatch.setattr(daemon.gate, "resolve", lambda *_a, **_k: pytest.fail("a card was decided"))
    tool(client, token, "project_configure", space_id=project["id"], sandbox="never", night="picks")
    tool(client, token, "project_plan", space_id=project["id"], priorities=[{"title": "x"}])


# --- two computers ------------------------------------------------------------------------------------


def test_a_project_crosses_with_another_path_on_the_second_computer(pair: Pair, tmp_path: Path) -> None:
    _, here = linked(pair.d, pair.desk)
    _, there = linked(pair.lap, pair.laptop)
    offered = shown(tool(pair.d, here, "project_share", space_id=pair.space, computer="Laptop"))
    assert offered["computers"] == [{"name": "Laptop", "state": "offered"}]

    [one] = data(tool(pair.lap, there, "project_offers"))["offers"]
    assert (one["id"], one["name"], one["computer"]) == (pair.space, "The game", "Desk")
    assert one["worked_there"]["checks"] == ["npm test"]
    assert "Name the project's folder" in refusal(tool(pair.lap, there, "project_take", project="The game"))
    refusal(tool(pair.lap, there, "project_take", project="Nothing"))

    took = shown(tool(pair.lap, there, "project_take", project="the game", folder=str(pair.laptop_repo)))
    assert took["folder"] == str(pair.laptop_repo) != str(pair.desk_repo)
    assert took["settings"]["checks"] == ["npm test"] and took["settings"]["agents"] == ["codex"]
    assert took["settings"]["sandbox"] == "never_and_not_agreed", "that yes is of one computer alone"
    assert took["settings"]["finished_work"]["way"] == "waits" and took["in_charge"] == "Desk"
    pair.look_both()
    shown(tool(pair.d, here, "project_plan", space_id=pair.space, priorities=[{"title": "First"}]))
    pair.look_both()
    now = shown(tool(pair.lap, there, "project_show", space_id=pair.space))
    assert [p["title"] for p in now["priorities"]] == ["First"]

    moved = tmp_path / "moved"
    _git(pair.desk_repo, "clone", "-q", str(pair.desk_repo), str(moved))
    now = shown(
        tool(pair.lap, there, "project_configure", space_id=pair.space, folder=str(moved), in_charge=True)
    )
    assert now["folder"] == str(moved) and now["in_charge"] == pair.laptop.both.name_of(pair.id(pair.laptop))
    stranger = tmp_path / "stranger"
    stranger.mkdir()
    _git(stranger, "init", "-q")
    _git(stranger, "commit", "-q", "--allow-empty", "-m", "x")
    refusal(tool(pair.lap, there, "project_configure", space_id=pair.space, folder=str(stranger)))
    assert shown(tool(pair.lap, there, "project_show", space_id=pair.space))["folder"] == str(moved)


# --- from the command line ----------------------------------------------------------------------------


def test_the_command_line_asks_once_and_never_signs(
    home: Home,
    repo: Path,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    daemon, client = home

    def run(*args: str) -> tuple[int, str]:
        code = cli.main(["--data", str(tmp_path), *args], client=client)  # type: ignore[arg-type]
        got = capsys.readouterr()
        return code, got.out + got.err

    monkeypatch.setattr(
        Bridge, "_send", lambda self, message, _t: _door(client, daemon, self._link_id, message)
    )
    assert run("call", "projects_list")[0] == cli.REFUSED
    assert run("ask") == (cli.WAITS, cli.SIGN + "\n") == run("ask")
    [card] = daemon.gate.list("waiting")
    assert (
        "has not signed" in run("call", "projects_list")[1] and run("call", "projects_list")[0] == cli.WAITS
    )
    decide(client, card["id"])
    assert run("ask")[0] == cli.DONE and run("status") == (cli.DONE, "Claude Code: connected\n")
    code, said = run("call", "project_add", json.dumps({"folder": str(repo)}))
    assert code == cli.DONE and "Finished work waits for the person's signature" in said
    assert run("call", "project_add", "[]")[0] == run("call", "project_show")[0] == cli.REFUSED
    assert "Bearer" not in said and "lnk_" not in said
    _, _ = linked(client, daemon, "Old", tools=["projects_list"])
    assert run("ask", "--name", "Old")[0] == cli.REFUSED, "what was signed never changes"
    given: set[LinkTool] = set(cli.TOOLS)
    assert given < set(ALL) and "ask_athena" not in given


def _door(client: TestClient, daemon: Daemon, link_id: str, message: dict[str, Any]) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {token_of(daemon, link_id)}"}
    answer: dict[str, Any] = client.post("/links/mcp", json=message, headers=headers).json()
    return answer
