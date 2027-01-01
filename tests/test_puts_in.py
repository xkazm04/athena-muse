"""Finished work goes in by the person's standing word (`athena.runs.puts_in`, ADR 0213): what the word
is, what has to hold of a piece, what the person sees of it, and that they win every race."""

from __future__ import annotations

import ast
import json
import threading
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

import athena
from athena import home, rulebook
from athena.both import road as both_road
from athena.contracts import CATALOG, ROUTES
from athena.develop import decisions, history
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.portfolio import alone, journal
from athena.runs import puts_in
from athena.runs.service import Runs
from athena.runs.store import RunTable
from athena.server import create_app
from athena.standing import awake
from athena.told import cards as told_cards
from puts_in_kit import Side, here, quiet
from runs_kit import git, goal, kit, until

__all__ = ["here", "kit", "quiet"]


def refused(act: Any) -> str:
    with pytest.raises(ApiError) as no:
        act()
    assert no.value.code is not None, no.value.reason
    return no.value.code["code"]


def window(side: Side) -> TestClient:
    return TestClient(create_app(side.daemon, token="t"), headers={"Authorization": "Bearer t"})


# --- the word ---------------------------------------------------------------------------------------------


def test_the_word_is_given_on_what_was_read_and_taken_back_at_once(here: Side) -> None:
    at = ROUTES["space_puts_in"].replace("{id}", here.space)
    client = window(here)
    assert client.get(at).json() == {"branch": "main"}
    no = client.post(at, json={"branch": "other", "push": False})
    assert (no.status_code, no.json()["reason_code"]["code"]) == (400, "runs.word_changed")
    no = client.post(at, json={"branch": "main", "push": True, "remote": "somewhere"})
    assert no.json()["reason_code"]["code"] == "runs.word_nowhere"
    assert client.post(at, json={"branch": "main"}).status_code == 400
    given = client.post(at, json={"branch": "main", "push": False}).json()
    assert {k: v for k, v in given["given"].items() if k != "since"} == {
        "branch": "main",
        "push": False,
        "today": 0,
    }
    assert client.get(at).json() == given
    assert client.delete(at).json() == {"branch": "main"}
    assert openwork.word(here.daemon, here.space) is None
    assert client.get(at.replace(here.space, "spc_none")).status_code == 404


def test_the_word_cannot_be_given_where_nothing_could_go_in_by_it(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    def why() -> str:
        found = here.putting.view(here.space)["reason_code"]["code"]
        assert refused(lambda: here.putting.give(here.space, "main", False, None)) == found
        return found

    here.kit.road["containment"] = "none"
    assert why() == "runs.word_no_sandbox"
    here.kit.road.update({"containment": "sandbox", "checks": []})
    assert why() == "runs.word_no_tests"
    here.kit.road["own_tests"] = True
    assert "reason" not in here.putting.view(here.space)
    number = here.daemon.usage.params.number
    monkeypatch.setattr(
        here.daemon.usage.params, "number", lambda key: 0 if key == "run_sent_back" else number(key)
    )
    assert why() == "runs.word_no_reader"
    git(here.repo, "checkout", "-q", "--detach")
    assert why() == "runs.detached"


def test_only_the_window_and_an_app_signed_for_it_give_it(here: Side) -> None:
    """The one function that writes the word is called by the one that the window's route calls and a
    connected app's tool (ADR 0231), and by nothing else."""
    calls: dict[str, set[str]] = {}
    for path in Path(athena.__file__).parent.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                name = node.func.attr
                if name == "keep_word" or (name == "give" and "putting" in ast.dump(node.func.value)):
                    calls.setdefault(name, set()).add(path.name)
    assert calls == {"keep_word": {"puts_in.py"}, "give": {"routes.py", "projects.py"}}
    assert not any("puts_in" in name or "word" in name for name in CATALOG)
    with pytest.raises(ApiError):  # nor the roadmap's own route, whatever is sent there
        openwork.change(here.daemon, here.space, {"puts_in": {"since": "now", "branch": "main"}})
    assert openwork.word(here.daemon, here.space) is None


def test_the_word_goes_to_no_other_computer(here: Side) -> None:
    run = here.build("a")
    here.give()
    here.look()
    word = openwork.word(here.daemon, here.space)
    assert word is not None and here.run(run)["status"] == "done"
    crosses = [json.dumps(list(p.scan(here.daemon, here.space))) for p in both_road.PARTS]
    assert '"by_word": true' in "".join(crosses)  # what she did is told there, and no more
    assert not any(part in "".join(crosses) for part in ("puts_in", '"push"', "put_by", "moving"))
    way = openwork.way_of({**openwork.way(here.daemon, here.space), "puts_in": word})
    assert way is not None and "puts_in" not in way


def test_the_word_ends_when_the_project_closes(here: Side) -> None:
    run = here.build("a")
    here.give()
    here.daemon.runs.close_space(here.space)
    assert openwork.word(here.daemon, here.space) is None
    here.look()
    assert here.run(run)["status"] == "review"


def test_another_branch_shown_holds_everything_back(here: Side) -> None:
    run = here.build("a")
    here.give()
    git(here.repo, "checkout", "-q", "-b", "other")
    here.look()
    assert here.waits(run) == "runs.merge_branch"
    view = here.putting.view(here.space)
    assert (view["branch"], view["given"]["branch"]) == ("other", "main")
    assert view["reason_code"]["code"] == "runs.word_branch"
    elsewhere = here.build("b")  # built for the branch that is shown now
    here.look()
    assert here.waits(elsewhere) == "runs.waits_branch"


# --- a piece that goes in ---------------------------------------------------------------------------------


def test_a_piece_that_passed_goes_in_and_everything_says_by_whom(here: Side) -> None:
    here.give()
    run = here.build("a")
    assert here.card(run)["state"] == "waiting"  # its card is filed first, always
    here.look()
    now, card = here.run(run), here.card(run)
    assert (now["status"], now["by_word"], "a.txt" in here.files()) == ("done", True, True)
    assert "waits" not in now
    since = here.putting.view(here.space)["given"]["since"]
    assert (card["state"], card["args"]["by_word"]) == ("approved", since)
    assert card["outcome"].startswith("Athena put it in, on your word of ")
    [receipt] = here.daemon.receipts.by_key(card["id"])
    assert (receipt["actor"], receipt["outcome"]) == ("athena", "ok")
    assert "on your word of" in receipt["reason"]
    operation = here.daemon.gate.operations.get(card["id"])
    assert operation is not None and operation.actor == "athena"
    assert here.kit.work.status(here.space, "g-a") == "done"
    assert here.putting.view(here.space)["given"]["today"] == 1
    # what tells of it never says that the person signed
    [act] = [d for d in alone.between(here.daemon, "", "9999") if d.kind == "action"]
    assert not isinstance(act.what, str) and act.what.code["code"] == "alone.act.put_in"
    things = [t for t in journal.things(here.daemon, "", "9999") if "Make a" in t.words]
    assert things and not any(t.theirs or "signed" in t.words for t in things)
    told = told_cards(here.daemon, here.space, "")
    assert here.daemon.store.query(home.SIGNED, ("",)) == []
    assert decisions.listed(here.daemon, here.space) == []
    assert history.gather(here.daemon, here.space).signed == 0
    [rule] = [
        r for r in rulebook.build(rulebook.gather(here.daemon, here.space)) if r.get("ref") == "run_merge"
    ]
    assert rule["rule"].startswith("Goes in by itself")
    assert "put in by you, on the person's standing word" in told and "signed and done" not in told


def test_without_the_word_a_piece_waits_and_says_nothing_of_it(here: Side) -> None:
    run = here.build("a")
    here.look()
    assert here.waits(run) == ""
    here.daemon.gate.resolve(run["card"], "approve")
    assert "by_word" not in here.run(run) and "by_word" not in here.card(run)["args"]
    assert here.daemon.receipts.by_key(run["card"])[0]["actor"] == "person"


def test_a_nights_piece_is_told_once_as_the_nights(here: Side) -> None:
    here.give()
    here.build("a", night="2030-01-03")
    here.look()
    [done] = alone.between(here.daemon, "", "9999")
    assert not isinstance(done.what, str) and done.what.code["code"] == "alone.run.put_in"


def test_a_line_goes_in_in_its_order_and_one_that_waits_holds_what_stands_on_it(here: Side) -> None:
    first, second = here.build("a"), here.build("b")
    here.alter(first, objections=["It is wrong."], reading="open")
    here.give()
    here.look()
    # read as one with the first, and the reader does not say that this is settled (ADR 0236)
    assert (here.waits(first), here.waits(second)) == ("runs.waits_objections", "runs.waits_whole")
    here.daemon.gate.resolve(first["card"], "approve")
    here.look()  # at once: nothing of it was tried in vain
    assert here.run(second)["by_word"] and here.files() >= {"a.txt", "b.txt"}


def test_pieces_that_wait_when_the_word_is_given_go_in_the_oldest_first(here: Side) -> None:
    for name in ("a", "b", "c"):
        here.build(name)
    here.give()
    here.look()
    assert [r["status"] for r in here.daemon.runs.view(here.space)["runs"]] == ["done"] * 3
    said = git(here.repo, "log", "--first-parent", "--format=%s", "-3").splitlines()
    assert [one[-6:] for one in said] == ["Make c", "Make b", "Make a"]


def test_so_many_in_a_day_and_no_more(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    number = here.daemon.usage.params.number
    monkeypatch.setattr(
        here.daemon.usage.params, "number", lambda key: 1 if key == "puts_in_day_max" else number(key)
    )
    first, second = here.build("a"), here.build("b")
    here.give()
    here.look()
    assert here.run(first)["status"] == "done" and here.waits(second) == "runs.word_day"
    assert here.putting.view(here.space)["reason_code"]["code"] == "runs.word_day"
    row = here.row(first)
    row.place["put_in"] = "2001-01-01T00:00:00Z"  # it was another day
    RunTable(here.daemon.store).save(row)
    here.look()
    assert here.run(second)["status"] == "done"


# --- what has to hold of a piece --------------------------------------------------------------------------

PASSED = {"command": "python check.py", "ok": True, "tests": True}


@pytest.mark.parametrize(
    ("found", "why"),
    [
        ({"sandboxed": False}, "runs.waits_open"),
        ({"checks": []}, "runs.waits_untested"),
        ({"checks": [{**PASSED, "tests": False}]}, "runs.waits_untested"),
        ({"checks": [{"command": "lint", "ok": True}]}, "runs.waits_untested"),
        ({"checks": [PASSED, {**PASSED, "second": True}]}, "runs.waits_check"),
        ({"checks": [PASSED, {**PASSED, "ok": False, "already": True}]}, "runs.waits_check"),
        ({"reading": None}, "runs.waits_unread"),
        ({"reading": "open"}, "runs.waits_unread"),
        ({"objections": ["It is wrong."]}, "runs.waits_objections"),
        ({"swarm": "swm_1", "objections": ["It is wrong."]}, "runs.waits_objections"),
        ({"tests_gone": ["test_a.py"]}, "runs.waits_tests_gone"),
        ({"restored": ["core.hooksPath"]}, "runs.waits_restored"),
        ({"yours_gone": ["mine"]}, "runs.waits_yours_gone"),
    ],
)
def test_what_does_not_hold_leaves_a_piece_to_the_person(here: Side, found: dict[str, Any], why: str) -> None:
    run = here.build("a")
    before = here.tip()
    was = here.row(run).body
    here.alter(run, **found)
    here.give()
    here.look()
    assert here.waits(run) == why and here.tip() == before
    assert here.card(run)["state"] == "waiting" and here.daemon.receipts.by_key(run["card"]) == []
    here.alter(run, **{key: was.get(key) for key in found})  # and with that alone put right it goes in
    here.look()
    assert here.run(run)["status"] == "done"


def test_a_swarms_chapter_was_read_piece_by_piece(here: Side) -> None:
    run = here.build("a")
    here.alter(run, swarm="swm_1", reading=None)
    here.give()
    here.look()
    assert here.run(run)["status"] == "done"


@pytest.mark.parametrize(
    ("path", "text"),
    [
        (".github/workflows/x.yml", "on: push\n"),
        ("sub/.GitHub/workflows/x.yml", "on: push\n"),
        (".claude/settings.json", "{}\n"),
        (".mcp.json", "{}\n"),
        (".codex/config.toml", "\n"),
        (".husky/pre-commit", "x\n"),
        (".githooks/pre-commit", "x\n"),
        ("tools/own/pre-commit", "x\n"),
        ("package.json", '{"scripts": {"postinstall": "x"}}\n'),
        ("apps/web/package.json", '{"scripts": {"prepare": "x"}}\n'),
        ("package.json", "not json\n"),
    ],
)
def test_what_runs_by_itself_is_the_persons_to_put_in(here: Side, path: str, text: str) -> None:
    git(here.repo, "config", "core.hooksPath", "tools/own")
    run = here.build("a", {path: text})
    here.give()
    here.look()
    now = here.run(run)
    assert here.waits(run) == "runs.waits_by_itself" and path in now["waits"]
    here.daemon.gate.resolve(run["card"], "approve")  # by the person's own signature it goes in
    assert here.run(run)["status"] == "done"


@pytest.mark.parametrize(
    "text", ['{"scripts": {"test": "node --test"}}\n', '{"name": "x", "dependencies": {"left": "1"}}\n']
)
def test_a_package_that_runs_nothing_at_an_install_goes_in(here: Side, text: str) -> None:
    run = here.build("a", {"package.json": text})
    here.give()
    here.look()
    assert here.run(run)["status"] == "done"


# --- a branch that moved on -------------------------------------------------------------------------------


def test_the_two_together_are_tried_first_and_only_what_passes_goes_in(here: Side) -> None:
    run = here.build("b")
    here.commit("mine.txt")
    here.give()
    here.look()
    assert here.run(run)["merged_checks"] == [PASSED]
    assert here.files() >= {"b.txt", "mine.txt"}


def test_a_check_the_branch_fails_already_is_not_passed_over_for_the_person(here: Side) -> None:
    run = here.build("b")
    here.commit("check.py", "raise SystemExit(1)\n")
    here.give()
    before = here.tip()
    here.look()
    assert here.waits(run) == "runs.waits_check" and here.tip() == before


def test_a_conflict_is_built_again_once_and_then_it_is_the_persons(here: Side) -> None:
    here.give()
    run = here.build("a", {"README.md": "# Tiny\nhers\n"})
    here.commit("README.md", "# Tiny\nmine\n")
    files = {"README.md": "# Tiny\nmine\nhers\n"}  # the next agent keeps what they wrote
    here.kit.fakes.set("codex", fixture="runs_codex.jsonl", files=files, runs=True)
    here.look()
    left = here.run(run)
    assert (left["status"], left["reason_code"]["code"]) == ("stopped", "runs.again")
    card = here.card(run)
    assert card["state"] == "declined" and card["args"]["by_word"]
    assert not any(t.theirs for t in journal.things(here.daemon, "", "9999") if "Make a" in t.words)
    again = here.kit.ended(here.daemon.runs.view(here.space)["runs"][0]["id"])
    assert again["status"] == "review"
    here.commit("README.md", "# Tiny\nmine, once more\n")
    here.look()
    assert here.waits(again) == "runs.merge_conflict"
    tried = len(here.daemon.receipts.by_key(again["card"]))
    here.look()
    assert len(here.daemon.receipts.by_key(again["card"])) == tried  # and nobody tries it in vain


def test_what_fails_together_is_built_again_on_the_version_as_it_is(here: Side) -> None:
    here.give()
    run = here.build("a")
    here.commit("rules-a-out.txt")
    here.look()
    assert here.run(run)["reason_code"]["code"] == "runs.again"
    here.kit.ended(here.daemon.runs.view(here.space)["runs"][0]["id"])


def test_changes_that_are_in_no_version_are_waited_for_with_growing_pauses(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    run = here.build("a")
    here.give()
    (here.repo / "README.md").write_text("mine\n", encoding="utf-8")
    here.look()
    assert here.waits(run) == "runs.merge_dirty"
    assert here.putting.view(here.space)["reason_code"]["code"] == "runs.merge_dirty"
    assert json.loads(here.row(run).place["put"])["n"] == 1
    here.look()  # its pause is not over
    assert json.loads(here.row(run).place["put"])["n"] == 1
    here.later(monkeypatch)
    assert json.loads(here.row(run).place["put"])["n"] == 2
    git(here.repo, "checkout", "-q", "README.md")
    here.later(monkeypatch)
    assert here.run(run)["status"] == "done"


def test_a_file_of_theirs_in_the_way_stays_as_it_is(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    run = here.build("a")
    here.give()
    (here.repo / "a.txt").write_text("mine\n", encoding="utf-8")
    here.look()
    assert here.waits(run) == "runs.merge_in_way"
    assert (here.repo / "a.txt").read_text(encoding="utf-8") == "mine\n"


# --- the person wins every race ---------------------------------------------------------------------------


class Meanwhile:
    """She tries a piece on another thread, and is held just before its checks run."""

    def __init__(self, side: Side, monkeypatch: pytest.MonkeyPatch) -> None:
        self.side, self.reached, self.go = side, threading.Event(), threading.Event()
        real = Runs._command

        def command(runs: Runs, live: Any, *more: Any) -> Any:
            if live.done is not None and not self.go.is_set():
                self.reached.set()
                until(lambda: self.go.is_set() or live.stop.is_set())
            return real(runs, live, *more)

        monkeypatch.setattr(Runs, "_command", command)
        self.run = side.build("b")
        side.commit("mine.txt")
        side.give()
        self.thread = threading.Thread(target=side.look)
        self.thread.start()
        assert self.reached.wait(60)

    def over(self) -> None:
        self.go.set()
        self.thread.join(60)
        assert not self.thread.is_alive()


def test_the_persons_no_ends_a_try(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    now = Meanwhile(here, monkeypatch)
    before = here.tip()
    assert here.daemon.runs.working()
    assert here.daemon.gate.resolve(now.run["card"], "decline")["state"] == "declined"
    now.over()
    assert here.run(now.run)["status"] == "stopped" and here.tip() == before
    here.look()
    assert here.tip() == before


def test_the_persons_signature_takes_the_place_of_a_try(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    now = Meanwhile(here, monkeypatch)
    signing = threading.Thread(target=lambda: here.daemon.gate.resolve(now.run["card"], "approve"))
    signing.start()
    until(lambda: not now.thread.is_alive())  # she left it
    now.go.set()
    signing.join(60)
    card = here.card(now.run)
    assert card["state"] == "approved" and "by_word" not in card["args"]
    assert "by_word" not in here.run(now.run) and "b.txt" in here.files()


def test_stop_ends_a_try_and_leaves_the_piece_to_the_person(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = Meanwhile(here, monkeypatch)
    before = here.tip()
    here.daemon.runs.stop(now.run["id"])
    now.over()
    assert here.waits(now.run) == "runs.waits_stopped" and here.tip() == before
    here.later(monkeypatch)
    assert here.waits(now.run) == "runs.waits_stopped" and here.tip() == before


def test_taking_the_word_back_ends_a_try(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    now = Meanwhile(here, monkeypatch)
    before = here.tip()
    assert "given" not in here.putting.take_back(here.space)
    now.over()
    assert here.waits(now.run) == "" and here.tip() == before and here.card(now.run)["state"] == "waiting"


def test_the_word_is_asked_for_once_more_right_before(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    """Taken back when its checks had just passed, where no check is left to end."""
    run = here.build("b")
    before = here.commit("mine.txt")
    here.give()
    real = Runs._check_merged

    def checked(runs: Runs, *more: Any) -> str:
        already = real(runs, *more)
        openwork.keep_word(here.daemon, here.space, None)
        return already

    monkeypatch.setattr(Runs, "_check_merged", checked)
    here.look()
    assert here.tip() == before and here.run(run)["status"] == "review"


def test_closing_ends_a_try_and_the_next_start_goes_on(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    now = Meanwhile(here, monkeypatch)
    here.daemon.runs.shutdown()
    now.over()
    here.reopen()
    assert "merging" not in here.run(now.run)
    here.look()
    assert here.run(now.run)["status"] == "done"


def test_she_looks_by_herself_when_a_piece_is_finished(kit: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    from athena.runs import reading
    from puts_in_kit import ready, tested
    from runs_reader_kit import Reader

    monkeypatch.setattr(reading, "engine_for", lambda daemon, space_id: Reader([("accept", "")]))
    tested(kit.repo)
    side = ready(Side(kit))
    side.give()
    run = side.build("a")
    until(lambda: side.run(run)["status"] == "done")
    until(lambda: side.putting._thread is None)
    assert puts_in.PAUSES_MIN[-1] == 60


# --- work that was done without a sandbox (ADR 0215) ----------------------------------------------------


def opens(side: Side) -> None:
    """Claude Code works in the project without a sandbox, as the person let it."""
    side.kit.road.update({"agents": ["claude_code"], "open_agents": True})
    side.kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"open.txt": "open\n"})


def built_open(side: Side, **files: str) -> Any:
    side.kit.road["goals"].append(goal("g-open", "Make it open"))
    if files:
        side.kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files=files)
    run = side.kit.run("g-open")
    assert (run["status"], run["sandboxed"]) == ("review", False), run.get("reason")
    return run


def test_open_work_goes_in_only_by_a_word_that_says_so(here: Side) -> None:
    opens(here)
    run = built_open(here)
    here.give()
    here.look()
    assert here.waits(run) == "runs.waits_open" and "open" not in here.putting.view(here.space)["given"]
    here.putting.take_back(here.space)
    given = here.putting.give(here.space, "main", False, None, True)["given"]
    assert given["open"] is True
    here.look()
    assert here.run(run)["status"] == "done" and here.run(run)["by_word"] is True


def test_the_word_for_open_work_is_ticked_and_read(here: Side) -> None:
    here.kit.road.update({"containment": "none", "unsandboxed_agreed": True, "agents": ["claude_code"]})
    view = here.putting.view(here.space)
    assert (view["branch"], view["reason_code"]["code"]) == ("main", "runs.word_no_sandbox")
    at = f"/spaces/{here.space}/puts-in"
    with window(here) as client:
        read = {"branch": "main", "push": False}
        assert client.post(at, json=read).status_code == 400
        assert client.post(at, json={**read, "open": "yes"}).status_code == 400
        given = client.post(at, json={**read, "open": True}).json()
        assert given["given"]["open"] is True and "reason" not in given
        opened = built_open(here, **{"plain.txt": "plain\n"})
        here.look()
        assert here.run(opened)["status"] == "done"


@pytest.mark.parametrize(
    ("found", "why"),
    [
        ({"checks": [{"command": "x", "ok": False}]}, "runs.waits_check"),
        ({"checks": [{"command": "x", "ok": True}]}, "runs.waits_untested"),
        ({"tests_gone": ["test_a.py"]}, "runs.waits_tests_gone"),
        ({"objections": ["no"]}, "runs.waits_objections"),
        ({"reading": "open"}, "runs.waits_unread"),
        ({"restored": ["hooks/pre-commit"]}, "runs.waits_restored"),
        ({"yours_gone": ["mine"]}, "runs.waits_yours_gone"),
    ],
)
def test_nothing_else_is_weaker_for_open_work(here: Side, found: dict[str, Any], why: str) -> None:
    opens(here)
    run = built_open(here)
    here.alter(run, **found)
    here.putting.give(here.space, "main", False, None, True)
    here.look()
    assert here.waits(run) == why


def test_what_runs_by_itself_waits_in_open_work_too(here: Side) -> None:
    opens(here)
    run = built_open(here, **{".github/workflows/x.yml": "on: push\n"})
    here.putting.give(here.space, "main", False, None, True)
    here.look()
    assert here.waits(run) == "runs.waits_by_itself"


def test_she_builds_again_when_there_is_room(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    """What does not go together is built again by herself: a start like any other of hers."""
    from athena.codes import said
    from athena.vitals.room import Room

    full = [said("sandbox.no_room")]
    monkeypatch.setattr(Room, "held", lambda room: full[0] if full else None)
    run = here.build("a", {"both.txt": "hers\n"})
    here.commit("both.txt", "theirs\n")
    here.give()
    here.look()
    assert here.run(run)["status"] == "stopped" and here.kit.work.status(here.space, "g-a") == "queued"
    assert here.daemon.runs.tick() is None and not here.daemon.runs.working()
    assert awake.wanted(here.daemon)  # it waits for room alone, so the computer does not go to sleep on it
    full.clear()
    again = here.daemon.runs.tick()  # by day, as she would have without waiting
    assert again is not None and again["goal"] == "g-a" and "night" not in again
    here.kit.ended(again["id"])
