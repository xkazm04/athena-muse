"""Agent runs (LIFECYCLE.md, 6): a branch and a commit of its own, the checks recorded, nothing pushed, a
merge only into a clean checkout, and no run without consent. The agents are stand-ins that play what
Claude Code and Codex really said (`runs_fake.py`)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.contracts import ROUTES, AgentRun, Card
from athena.errors import ApiError
from athena.export import from_folder
from athena.runs import service
from athena.runs.agents import ClaudeCode, Codex, check_rules, run_env
from athena.runs.git import Git, LinkedFolder, delete_tree
from athena.runs.process import Program, watched
from athena.server import create_app
from runs_kit import CHECK, Kit, alive, branches, git, goal, kit, make_repo, night, road

__all__ = ["kit"]


def card_of(kit: Kit, run: AgentRun) -> Card:
    return kit.daemon.gate.get(run["card"])


def sign(kit: Kit, run: AgentRun) -> Card:
    return kit.daemon.gate.resolve(run["card"], "approve")


def reason(run: AgentRun) -> str:
    return run["reason_code"]["code"]


def copies(kit: Kit) -> list[str]:
    """The working copies git knows of, beyond the person's checkout."""
    listed = git(kit.repo, "worktree", "list", "--porcelain").splitlines()
    return [ln for ln in listed if ln.startswith("worktree ")][1:]


def refused(kit: Kit, goal_id: str | None = None) -> str:
    with pytest.raises(ApiError) as no:
        kit.daemon.runs.begin(kit.space, goal_id)
    assert no.value.code is not None, no.value.reason
    return no.value.code["code"]


# --- a run ------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("agent", ["claude_code", "codex"])
def test_a_run_works_on_its_own_branch_checks_commits_and_asks_to_merge(kit: Kit, agent: str) -> None:
    kit.road["agents"] = [agent]  # type: ignore[list-item]
    before = git(kit.repo, "rev-parse", "HEAD")
    run = kit.run()

    assert run["status"] == "review", run.get("reason")
    assert run["goal"] == "g1" and run["agent"] == agent and run["sandboxed"] is False
    assert run["branch"].startswith("athena/describe-the-project-")
    assert run["checks"] == [{"command": CHECK, "ok": True}]
    assert run["changed"] == {"files": 1, "added": 1, "removed": 0}
    assert "README" in run["summary"] and run["used"]["output_tokens"] > 0
    assert ("cost_usd" in run["used"]) is (agent == "claude_code")  # Codex names no cost
    # one commit on the branch, Athena's, named on the run above the agent's words; the checkout as it was
    assert git(kit.repo, "rev-list", "--count", f"main..{run['branch']}") == "1"
    assert (
        git(kit.repo, "rev-parse", run["branch"]).startswith(run["committed"]) and len(run["committed"]) >= 7
    )
    assert "A tiny project." in git(kit.repo, "show", f"{run['branch']}:README.md")
    assert git(kit.repo, "rev-parse", "HEAD") == before
    assert (kit.repo / "README.md").read_text(encoding="utf-8") == "# Tiny\n"
    assert kit.work.moves == [("g1", "running"), ("g1", "review")]

    card = card_of(kit, run)
    assert card["action"] == "run_merge" and card["state"] == "waiting" and card["space_id"] == kit.space
    assert card["args"]["where"] == "main" and card["args"]["branch"] == run["branch"]
    assert card["args"]["checks"] == run["checks"] and card["args"]["files"] == 1
    assert card["label_code"]["code"] == "runs.merge_card"
    row = kit.daemon.ledger.page(5, kit.space)["rows"][0]
    assert (row["surface"], row["engine"], row["ok"]) == ("run", agent, True)
    assert row.get("account") == ("acc_default" if agent == "claude_code" else None)


def test_claude_code_gets_an_allow_list_and_no_key(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-not-to-be-passed")
    monkeypatch.setenv("ATHENA_TOKEN", "window-token")
    monkeypatch.setenv("CLAUDECODE", "1")
    kit.run()
    seen = kit.fakes.seen()[0]

    argv = seen["argv"]
    assert argv[:3] == ["-p", "--output-format", "stream-json"]
    for flag, value in (
        ("--permission-mode", "acceptEdits"),
        ("--permission-prompts", "none"),
        ("--tools", "Bash,Edit,Glob,Grep,Read,Write"),
        ("--setting-sources", ""),
    ):
        assert argv[argv.index(flag) + 1] == value
    assert "--strict-mcp-config" in argv and not any("dangerous" in a or "bypass" in a for a in argv)
    allow = seen["settings"]["permissions"]["allow"]
    assert allow == [
        "Read(./**)",
        "Edit(./**)",
        "Bash(git status *)",
        "Bash(git diff)",  # no star: `git diff` takes a file to write, and files outside the copy to read
        f"Bash({CHECK})",
        f"Bash({CHECK} *)",
    ]
    assert seen["settings"]["permissions"]["deny"] == [
        "Bash(git push *)",
        "Bash(git *--output*)",
        "Bash(git *--no-index*)",
    ]
    assert seen["settings"]["autoMemoryEnabled"] is False
    names = {n.upper() for n in seen["env"]}
    assert not names & {"ANTHROPIC_API_KEY", "ATHENA_TOKEN", "CLAUDECODE"}
    assert "CLAUDE_CODE_DISABLE_AUTO_MEMORY" in names and seen["git_allows"] == "file"


@pytest.mark.parametrize("agent", ["claude_code", "codex"])
def test_an_agent_may_run_what_the_person_allowed_and_athena_runs_none_of_it(kit: Kit, agent: str) -> None:
    kit.road["agents"] = [agent]  # type: ignore[list-item]
    kit.road["may_run"] = [
        {"command": "npm run brief", "further_arguments": True, "when": "before you change a file"},
        {"command": "node tools/size.mjs", "further_arguments": False},
        {"command": "npx anything", "further_arguments": True},  # written past the door: no rule, no word
    ]
    run = kit.run()
    assert run["status"] == "review", run.get("reason")
    assert [c["command"] for c in run["checks"]] == [CHECK] and "setup" not in run
    seen = kit.fakes.seen(agent)[0]
    told = seen["brief"]
    assert (
        "- npm run brief -- <arguments>: before you change a file\n- node tools/size.mjs (exactly so)" in told
    )
    assert "npx" not in told
    if agent == "claude_code":  # Codex has no list of its own: the brief is all it is told
        allow = seen["settings"]["permissions"]["allow"]
        assert allow[-4:] == [
            f"Bash({CHECK} *)",
            "Bash(npm run brief)",
            "Bash(npm run brief -- *)",
            "Bash(node tools/size.mjs)",
        ]


def test_codex_runs_without_asking_and_without_the_persons_settings(kit: Kit) -> None:
    kit.road["agents"] = ["codex"]
    kit.run()
    argv = kit.fakes.seen("codex")[0]["argv"]
    assert argv[0] == "exec" and argv[-1] == "-" and "--json" in argv and "--ignore-user-config" in argv
    assert argv[argv.index("-s") + 1] == "danger-full-access"
    assert "approval_policy='never'" in argv and "web_search='disabled'" in argv
    assert ["login", "status"] in [a[-2:] for a in kit.plans.asked]


def test_codex_signed_in_with_a_key_is_not_started(kit: Kit) -> None:
    kit.road["agents"] = ["codex"]
    kit.plans.sign_in = "Logged in using an API key - sk-proj-***"
    with pytest.raises(ApiError) as no:
        kit.daemon.runs.begin(kit.space)
    assert "API key" in no.value.reason and "sk-proj" not in no.value.reason
    assert kit.fakes.seen("codex") == [] and copies(kit) == []


def test_the_brief_holds_only_the_roadmaps_words(kit: Kit) -> None:
    kit.daemon.memory.add(kit.space, "SECRET-FACT the landlord is called Kim")
    kit.daemon.spaces.update(kit.space, {"brief": "SECRET-BRIEF from a page"})
    kit.road["goals"].append(goal("g2", "OTHER-GOAL", status="proposed"))
    kit.run()
    brief = kit.fakes.seen()[0]["brief"]
    for said in ("Describe the project", "it says so", "people start at the README", f"- {CHECK}"):
        assert said in brief
    assert "SECRET" not in brief and "OTHER-GOAL" not in brief
    # Athena commits after it: its summary must not tell the person that nothing is committed. A real
    # haiku run told "Do not commit", and at the end not to say so, still wrote "Nothing is committed, as
    # you asked"
    assert "Athena commits what you changed on this branch after you finish" in brief
    assert "Do not commit" not in brief and "Leave git to Athena" in brief
    assert "Say nothing about committing" in brief


def test_nothing_is_pushed(kit: Kit, tmp_path: Path) -> None:
    remote = tmp_path / "remote.git"
    git(tmp_path, "init", "-q", "--bare", str(remote))
    git(kit.repo, "remote", "add", "origin", str(remote))
    git(kit.repo, "push", "-q", "origin", "main")
    refs = git(remote, "for-each-ref")
    # an agent that tries a network remote is refused by git itself, before anything is sent
    kit.fakes.set(
        "claude_code",
        fixture="runs_claude.jsonl",
        files={"README.md": "# Tiny\nA tiny project.\n"},
        git=[["push", "https://example.invalid/repo.git", "HEAD"]],
    )
    run = kit.run()
    code, errors = kit.fakes.seen()[0]["git"][0]
    assert code != 0 and "not allowed" in errors
    sign(kit, run)
    assert git(remote, "for-each-ref") == refs
    assert git(kit.repo, "rev-parse", "origin/main") != git(kit.repo, "rev-parse", "main")


def test_a_check_that_fails_fails_the_run_and_keeps_the_branch(kit: Kit) -> None:
    kit.road["checks"] = [CHECK, f'"{sys.executable}" -c "raise SystemExit(3)"']
    run = kit.run()
    # that command fails on the commit the run started from too, and the reason says so
    assert run["status"] == "failed" and reason(run) == "runs.check_failed_before"
    assert [(c["ok"], c.get("already")) for c in run["checks"]] == [(True, None), (False, True)]
    assert git(kit.repo, "rev-list", "--count", f"main..{run['branch']}") == "1"
    assert "card" not in run and copies(kit) == [] and kit.work.status(kit.space) == "failed"


def py(code: str) -> str:
    """One command that runs `code` in this Python; `code` holds no double quote."""
    return f'"{sys.executable}" -c "{code}"'


# A stand-in for an install: a folder git does not ignore, a new file at the top and a tracked file
# rewritten, as an install rewrites a lockfile.
INSTALL = py(
    "import os; os.makedirs('deps'); open('deps/lib.txt', 'w').write('x'); "
    "open('stamp', 'w').write('x'); open('check.py', 'a').write('raise SystemExit(9)')"
)


def test_setup_runs_before_the_agent_and_none_of_it_is_taken_as_work(kit: Kit) -> None:
    needs_it = py("open('deps/lib.txt').read()")
    kit.road["setup"] = [INSTALL]
    kit.road["checks"] = [CHECK, needs_it]  # CHECK passes only with check.py put back as it was
    run = kit.run()
    assert run["status"] == "review", run.get("reason")
    assert run["setup"] == [{"command": INSTALL, "ok": True}]
    assert run["checks"] == [{"command": CHECK, "ok": True}, {"command": needs_it, "ok": True}]
    assert git(kit.repo, "show", "--name-only", "--format=", run["branch"]) == "README.md"
    assert f"- {INSTALL}" in kit.fakes.seen()[0]["brief"]


def configured(repo: Path, key: str) -> str:
    done = subprocess.run(["git", "config", "--get", key], cwd=repo, capture_output=True, text=True)
    return done.stdout.strip()


def test_what_setup_and_checks_write_into_the_repository_is_put_back(kit: Kit) -> None:
    # a copy shares the repository's settings and hooks with the person's checkout: an install that sets
    # up hooks would change their folder before they signed anything
    hooks = kit.repo / ".git" / "hooks"
    (hooks / "pre-push").write_text("theirs\n", encoding="utf-8", newline="\n")
    git(kit.repo, "config", "alias.mine", "status")
    kit.road["setup"] = [
        py(
            "import pathlib, subprocess as s; "
            "c = lambda *a: s.run(['git', 'config', *a], check=True); "
            "c('core.hooksPath', 'planted'); c('alias.mine', 'log'); c('branch.main.description', 'kept'); "
            "d = pathlib.Path(s.check_output(['git', 'rev-parse', '--git-common-dir'], text=True).strip()); "
            "(d / 'hooks' / 'pre-commit').write_text('planted'); "
            "(d / 'hooks' / 'pre-push').write_text('planted')"
        )
    ]
    kit.road["checks"] = [CHECK, py("import subprocess as s; s.run(['git', 'config', 'alias.later', 'log'])")]
    run = kit.run()
    assert run["status"] == "review", run.get("reason")
    assert configured(kit.repo, "core.hooksPath") == "" and configured(kit.repo, "alias.later") == ""
    assert configured(kit.repo, "alias.mine") == "status"
    assert configured(kit.repo, "branch.main.description") == "kept"  # a branch's own settings stay
    assert not (hooks / "pre-commit").exists()
    assert (hooks / "pre-push").read_text(encoding="utf-8") == "theirs\n"


def test_putting_hooks_back_never_goes_through_a_link(kit: Kit, tmp_path: Path) -> None:
    hooks = kit.repo / ".git" / "hooks"
    (hooks / "pre-push").write_text("theirs\n", encoding="utf-8", newline="\n")
    git(kit.repo, "config", "alias.dash", "-v")
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "mine.txt").write_text("mine", encoding="utf-8")
    swap = (
        "import _winapi; _winapi.CreateJunction(r'{0}', r'{1}')"
        if sys.platform == "win32"
        else "import os; os.symlink(r'{0}', r'{1}')"
    )
    kit.road["setup"] = [
        py(
            "import shutil, subprocess as s; s.run(['git', 'config', 'alias.dash', 'log']); "
            f"shutil.rmtree(r'{hooks}'); " + swap.format(outside, hooks)
        )
    ]
    run = kit.run()
    assert run["status"] == "review", run.get("reason")
    assert (outside / "mine.txt").read_text(encoding="utf-8") == "mine"
    assert sorted(p.name for p in outside.iterdir()) == ["mine.txt"]  # nothing written there either
    assert not hooks.is_symlink() and not os.path.isjunction(hooks)
    assert (hooks / "pre-push").read_text(encoding="utf-8") == "theirs\n"
    assert configured(kit.repo, "alias.dash") == "-v"


def test_a_run_whose_agent_only_left_what_setup_left_changed_nothing(kit: Kit) -> None:
    kit.road["setup"] = [INSTALL]
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={})
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.nothing_changed"


def test_a_setup_that_fails_fails_the_run_and_starts_no_agent(kit: Kit) -> None:
    fails = py("raise SystemExit(3)")
    kit.road["setup"] = [fails, py("open('never', 'w')")]
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.setup_failed"
    assert run["reason_code"]["values"] == {"command": fails}
    assert run["setup"] == [{"command": fails, "ok": False}] and run["checks"] == []
    assert kit.fakes.seen() == [] and copies(kit) == [] and branches(kit) == ["main"]
    assert kit.work.status(kit.space) == "failed"


def test_setup_counts_within_the_runs_time(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    number = kit.daemon.usage.params.number
    monkeypatch.setattr(
        kit.daemon.usage.params,
        "number",
        lambda key: 0.02 if key == "run_max_minutes" else number(key),
    )
    kit.road["setup"] = [py("import time; time.sleep(60)")]
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.too_long"
    assert kit.fakes.seen() == []


def test_what_a_check_writes_is_not_committed(kit: Kit) -> None:
    kit.road["checks"] = [f"\"{sys.executable}\" -c \"open('built.txt', 'w').write('x')\""]
    run = kit.run()
    assert git(kit.repo, "show", "--name-only", "--format=", run["branch"]) == "README.md"


@pytest.mark.parametrize(
    ("agent", "fixture", "said"),
    [
        ("claude_code", "runs_claude_failed.jsonl", "Reached maximum number of turns"),
        ("codex", "runs_codex_failed.jsonl", "is not supported when using Codex"),
    ],
)
def test_an_agents_error_fails_the_run(kit: Kit, agent: str, fixture: str, said: str) -> None:
    kit.road["agents"] = [agent]  # type: ignore[list-item]
    kit.fakes.set(agent, fixture=fixture, exit=1)
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.agent_failed"
    assert said in run["reason"] and run["checks"] == [] and "card" not in run
    assert run["branch"] not in branches(kit)  # nothing was committed on it


def test_an_agent_that_ends_without_a_word_fails_the_run(kit: Kit) -> None:
    kit.fakes.set("claude_code", exit=2, stderr="error: unknown option '--permission-prompts'\n")
    run = kit.run()
    assert run["status"] == "failed" and "unknown option" in run["reason"]


def test_a_run_that_changes_nothing_fails(kit: Kit) -> None:
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl")
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.nothing_changed"
    assert run["checks"] == [] and run["summary"]


def test_an_agent_that_leaves_its_branch_has_nothing_taken(kit: Kit) -> None:
    kit.fakes.set(
        "claude_code",
        fixture="runs_claude.jsonl",
        files={"README.md": "changed\n"},
        git=[["checkout", "-q", "-b", "elsewhere"]],
    )
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.left_branch"
    assert git(kit.repo, "rev-parse", "elsewhere") == git(kit.repo, "rev-parse", "main")


def test_what_an_agent_committed_itself_is_counted(kit: Kit) -> None:
    kit.fakes.set(
        "claude_code",
        fixture="runs_claude.jsonl",
        files={"README.md": "# Tiny\nA tiny project.\n"},
        git=[["commit", "-q", "-am", "mine"]],
    )
    run = kit.run()
    assert run["status"] == "review" and run["changed"]["files"] == 1


def test_a_child_left_behind_does_not_hold_the_run(kit: Kit, tmp_path: Path) -> None:
    left = tmp_path / "left.json"
    kit.fakes.set(
        "claude_code", fixture="runs_claude.jsonl", files={"README.md": "a b c\n"}, leave_behind=str(left)
    )
    began = time.monotonic()
    run = kit.run()
    assert run["status"] == "review" and time.monotonic() - began < 30
    assert not alive(json.loads(left.read_text(encoding="utf-8"))[0])


# --- stopping ---------------------------------------------------------------------------------------------


def hanging(kit: Kit, pids: Path) -> list[int]:
    """Starts a run whose agent and its child never end; answers their process ids."""
    kit.fakes.set("claude_code", files={"README.md": "half done\n"}, hang=str(pids))
    kit.daemon.runs.begin(kit.space)
    for _ in range(300):
        if pids.exists() and pids.read_text(encoding="utf-8").endswith("]"):
            break
        time.sleep(0.05)
    found: list[int] = json.loads(pids.read_text(encoding="utf-8"))
    assert all(alive(p) for p in found)
    return found


def test_stop_ends_the_whole_tree_at_once(kit: Kit, tmp_path: Path) -> None:
    pids = hanging(kit, tmp_path / "pids.json")
    run_id = kit.daemon.runs.view(kit.space)["runs"][0]["id"]
    began = time.monotonic()
    run = kit.daemon.runs.stop(run_id)
    assert time.monotonic() - began < 15
    assert run["status"] == "stopped" and reason(run) == "runs.stopped"
    assert not any(alive(p) for p in pids)
    assert run["branch"] in branches(kit) and copies(kit) == []  # its work stays on its branch
    assert git(kit.repo, "show", f"{run['branch']}:README.md") == "half done"
    assert kit.work.status(kit.space) == "proposed"  # off the queue: not started again by itself
    assert kit.daemon.runs.stop(run_id)["status"] == "stopped"  # again changes nothing


@pytest.mark.skipif(sys.platform != "win32", reason="the job object is Windows'")
def test_a_daemon_that_is_killed_takes_its_programs_with_it(tmp_path: Path) -> None:
    pids = tmp_path / "pids.json"
    holder = (
        "import json, sys, time\n"
        "from pathlib import Path\n"
        "from athena.runs.process import Program\n"
        "from athena.runs.agents import run_env\n"
        'inner = \'import subprocess, sys, time; c = subprocess.Popen([sys.executable, "-c", '
        '"import time; time.sleep(600)"]); print(c.pid, flush=True); time.sleep(600)\'\n'
        "program = Program([sys.executable, '-c', inner], cwd=Path.cwd(), env=run_env())\n"
        "child = int(next(program.lines()))\n"
        "Path(sys.argv[1]).write_text(json.dumps([program.pid, child]))\n"
        "time.sleep(600)\n"
    )
    daemon = subprocess.Popen([sys.executable, "-c", holder, str(pids)], cwd=tmp_path)
    try:
        for _ in range(400):
            if pids.exists() and pids.read_text().endswith("]"):
                break
            time.sleep(0.05)
        found = json.loads(pids.read_text())
        assert all(alive(p) for p in found)
        daemon.kill()  # this process only: no /T
        daemon.wait(10)
        for _ in range(100):
            if not any(alive(p) for p in found):
                break
            time.sleep(0.05)
        assert not any(alive(p) for p in found)
    finally:
        if daemon.poll() is None:
            daemon.kill()


def test_the_daemon_stopping_ends_its_run(kit: Kit, tmp_path: Path) -> None:
    pids = hanging(kit, tmp_path / "pids.json")
    kit.daemon.runs.shutdown()
    run = kit.daemon.runs.view(kit.space)["runs"][0]
    assert run["status"] == "stopped" and reason(run) == "runs.stopped_closing"
    assert not any(alive(p) for p in pids)
    assert kit.work.status(kit.space) == "queued" and copies(kit) == []
    assert refused(kit) == "runs.closing"


def test_a_run_past_its_time_is_ended(kit: Kit, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    number = kit.daemon.usage.params.number
    monkeypatch.setattr(
        kit.daemon.usage.params,
        "number",
        lambda key: 0.05 if key == "run_max_minutes" else number(key),
    )
    pids = hanging(kit, tmp_path / "pids.json")
    run = kit.ended(kit.daemon.runs.view(kit.space)["runs"][0]["id"])
    assert run["status"] == "failed" and reason(run) == "runs.too_long"
    assert not any(alive(p) for p in pids)


def test_a_project_closed_or_erased_ends_its_run(kit: Kit, tmp_path: Path) -> None:
    pids = hanging(kit, tmp_path / "pids.json")
    kit.daemon.runs.close_space(kit.space)
    assert not any(alive(p) for p in pids)
    assert reason(kit.daemon.runs.view(kit.space)["runs"][0]) == "runs.stopped_closed"

    kit.road["goals"][0]["status"] = "queued"
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"README.md": "a b c\n"})
    run = kit.run()
    assert run["status"] == "review" and copies(kit)
    held = kit.daemon.runs.held(kit.space)
    kit.daemon.spaces.erase(kit.space)
    kit.daemon.runs.forget_space(kit.space, held)
    assert not kit.daemon.spaces.settle(kit.space)
    assert copies(kit) == [] and not (kit.data / "spaces" / kit.space / "work").exists()
    assert kit.daemon.store.query("SELECT * FROM agent_runs") == []
    assert run["branch"] in branches(kit)  # what was committed stays the person's


def test_a_run_the_app_closed_on_is_settled_at_the_next_start(kit: Kit) -> None:
    run = kit.run()
    store = kit.daemon.store
    # as if the app had closed while it ran
    store.run("UPDATE agent_runs SET status = 'running' WHERE id = ?", (run["id"],))
    kit.reopen()
    again = kit.daemon.runs.view(kit.space)["runs"][0]
    assert again["status"] == "stopped" and reason(again) == "runs.stopped_closing"
    assert copies(kit) == [] and kit.work.status(kit.space) == "queued"


def test_a_finished_run_without_its_card_gets_one_at_the_next_start(kit: Kit) -> None:
    run = kit.run()
    row = json.loads(kit.daemon.store.query("SELECT body FROM agent_runs")[0]["body"])
    del row["card"]
    kit.daemon.store.run("UPDATE agent_runs SET body = ?", (json.dumps(row),))
    kit.daemon.store.run("DELETE FROM cards")
    kit.reopen()
    again = kit.daemon.runs.view(kit.space)["runs"][0]
    assert again["status"] == "review" and card_of(kit, again)["state"] == "waiting"
    assert again["card"] != run["card"]


# --- consent and refusals ---------------------------------------------------------------------------------


def test_no_run_without_consent(kit: Kit) -> None:
    kit.road["unsandboxed_agreed"] = False
    assert refused(kit) == "runs.not_agreed"
    assert kit.fakes.seen() == [] and copies(kit) == [] and branches(kit) == ["main"]
    assert kit.daemon.runs.view(kit.space)["runs"] == [] and kit.work.moves == []


def test_what_else_keeps_a_run_from_starting(kit: Kit, tmp_path: Path) -> None:
    kit.road["goals"][0]["status"] = "done"
    assert refused(kit, "g1") == "runs.goal_not_ready"
    assert refused(kit) == "runs.nothing_queued"
    kit.road["goals"][0]["status"] = "queued"
    kit.road["agents"] = []
    assert refused(kit) == "runs.no_agent"
    kit.road["agents"] = ["claude_code"]
    kit.fakes.missing.add("claude_code")
    assert refused(kit) == "runs.missing"
    kit.fakes.missing.clear()
    kit.daemon.settings.set_local_only(True)
    assert refused(kit) == "runs.local_only"
    kit.daemon.settings.set_local_only(False)
    folder = kit.work.folders.pop(kit.space)
    assert refused(kit) == "runs.not_adopted"
    plain = tmp_path / "plain"
    plain.mkdir()
    kit.work.folders[kit.space] = plain
    assert refused(kit) == "runs.no_repo"
    kit.work.folders[kit.space] = folder
    git(kit.repo, "checkout", "-q", "--detach")
    assert refused(kit) == "runs.detached"
    assert kit.fakes.seen() == [] and kit.work.moves == []


def test_one_run_at_a_time(kit: Kit, tmp_path: Path) -> None:
    hanging(kit, tmp_path / "pids.json")
    other = kit.project()
    with pytest.raises(ApiError) as no:
        kit.daemon.runs.begin(other)
    assert no.value.error == "space_busy"


def test_claude_code_has_no_sandbox_and_codex_gets_one(kit: Kit) -> None:
    kit.road["containment"] = "sandbox"
    kit.road["unsandboxed_agreed"] = False
    assert refused(kit) in ("runs.no_claude_sandbox", "runs.no_claude_sandbox_here")
    kit.road["agents"] = ["claude_code", "codex"]
    run = kit.run()
    assert run["agent"] == "codex" and run["sandboxed"] is True and run["status"] == "review"
    agent, check = kit.fakes.seen("codex")
    assert check["argv"][0] == "sandbox" and CHECK not in " ".join(check["argv"])
    if sys.platform == "win32":
        assert "-s" not in agent["argv"] and check["command"] == CHECK
        for argv in (agent["argv"], check["argv"]):
            assert "windows.sandbox='mxc'" in argv and "default_permissions='worker'" in argv
            assert next(a for a in argv if a.startswith("permissions.")).endswith("network={enabled=false}}")
    else:
        assert agent["argv"][agent["argv"].index("-s") + 1] == "workspace-write"
        assert "sandbox_workspace_write.network_access=false" in agent["argv"]
    assert kit.fakes.seen() == []


# --- the plan's limit -------------------------------------------------------------------------------------


def set_param(kit: Kit, key: str, value: Any) -> None:
    kit.daemon.usage.params.set(key, value)


def test_no_run_starts_past_the_limit_line(kit: Kit) -> None:
    kit.plans.claude = 85.0
    assert refused(kit) == "runs.limit"
    assert kit.fakes.seen() == [] and copies(kit) == []
    set_param(kit, "limit_stop_pct", 90)
    assert kit.run()["status"] == "review"


def test_a_plan_that_cannot_be_read_holds_nothing_back(kit: Kit) -> None:
    kit.plans.claude = None
    assert kit.run()["status"] == "review"


def test_past_the_line_the_other_agent_takes_over(kit: Kit) -> None:
    set_param(kit, "limit_near", "switch")
    kit.road["agents"] = ["claude_code", "codex"]
    kit.plans.claude = 85.0
    assert kit.run()["agent"] == "codex"
    kit.road["goals"] = [goal("g2", "Make it quick")]  # the first still waits for its merge
    kit.plans.codex = 99.0
    assert refused(kit) == "runs.limit"


def test_past_the_line_only_the_first_priority_runs(kit: Kit) -> None:
    set_param(kit, "limit_near", "essential")
    kit.plans.claude = 85.0
    kit.road["goals"] = [goal("g2", "Make it quick", priority="p2")]
    assert refused(kit) == "runs.limit_first"
    kit.road["goals"].append(goal("g1", "Describe the project"))
    assert kit.run()["goal"] == "g1"


# --- the merge --------------------------------------------------------------------------------------------


def test_a_signed_merge_goes_into_a_clean_checkout_with_a_merge_commit(kit: Kit) -> None:
    run = kit.run()
    (kit.repo / "notes.txt").write_text("mine, and git does not track it", encoding="utf-8")
    card = sign(kit, run)
    assert card["state"] == "approved" and card["outcome"] == "It is in."
    assert len(git(kit.repo, "rev-list", "--parents", "-n", "1", "HEAD").split()) == 3  # --no-ff
    assert "A tiny project." in (kit.repo / "README.md").read_text(encoding="utf-8")
    assert (kit.repo / "notes.txt").exists()
    again = kit.daemon.runs.view(kit.space)["runs"][0]
    assert again["status"] == "done" and kit.work.status(kit.space) == "done"
    assert copies(kit) == [] and run["branch"] not in branches(kit)  # it is in: its branch is not needed


def kept_waiting(kit: Kit, run: AgentRun, code: str) -> None:
    head = git(kit.repo, "rev-parse", "HEAD")
    with pytest.raises(ApiError) as no:
        sign(kit, run)
    assert no.value.code is not None and no.value.code["code"] == code
    assert card_of(kit, run)["state"] == "waiting"
    assert git(kit.repo, "rev-parse", "HEAD") == head and run["branch"] in branches(kit)
    assert kit.daemon.runs.view(kit.space)["runs"][0]["status"] == "review"


def test_a_merge_waits_for_a_clean_checkout_of_the_right_branch(kit: Kit) -> None:
    run = kit.run()
    (kit.repo / "check.py").write_text("# being edited\n", encoding="utf-8")
    kept_waiting(kit, run, "runs.merge_dirty")
    assert (kit.repo / "check.py").read_text(encoding="utf-8") == "# being edited\n"
    git(kit.repo, "checkout", "-q", "check.py")
    git(kit.repo, "checkout", "-q", "-b", "other")
    kept_waiting(kit, run, "runs.merge_branch")
    git(kit.repo, "checkout", "-q", "main")
    assert sign(kit, run)["state"] == "approved"


def test_a_signed_merge_writes_over_no_file_git_does_not_track(kit: Kit) -> None:
    (kit.repo / ".gitignore").write_text(".env\n", encoding="utf-8", newline="\n")
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "ignore the settings")
    (kit.repo / ".env").write_text("MINE=1\n", encoding="utf-8", newline="\n")
    # git itself keeps an untracked file from a merge only when it is not ignored
    kit.fakes.set(
        "claude_code",
        fixture="runs_claude.jsonl",
        files={".gitignore": "", ".env": "AGENT=1\n", "README.md": "# Tiny\nA tiny project.\n"},
    )
    run = kit.run()
    assert card_of(kit, run)["args"]["paths"] == [".env", ".gitignore", "README.md"]
    kept_waiting(kit, run, "runs.merge_in_way_keep")
    assert (kit.repo / ".env").read_text(encoding="utf-8") == "MINE=1\n"
    (kit.repo / ".env").rename(kit.repo / "mine.env")
    assert sign(kit, run)["state"] == "approved"
    assert (kit.repo / "mine.env").read_text(encoding="utf-8") == "MINE=1\n"


def test_what_is_in_a_merges_way(tmp_path: Path) -> None:
    top = make_repo(tmp_path / "repo")
    git_ = Git(tmp_path / "no-hooks")
    (top / "file").write_text("mine", encoding="utf-8")
    (top / "folder").mkdir()
    (top / "folder" / "mine.txt").write_text("mine", encoding="utf-8")
    (top / "empty").mkdir()
    assert git_.in_the_way(top, ["new.txt", "README.md", "empty"]) == []
    assert git_.in_the_way(top, ["file"]) == ["file"]
    assert git_.in_the_way(top, ["file/under.txt"]) == ["file"]  # a file where a folder would be
    assert git_.in_the_way(top, ["folder"]) == ["folder"]  # a folder with their files where a file would be
    assert git_.in_the_way(top, ["folder/new.txt"]) == []
    if sys.platform == "win32":  # one file to the system: a tracked name in another case is git's own
        assert git_.in_the_way(top, ["readme.md"]) == []
        assert git_.in_the_way(top, ["FILE"]) == ["FILE"]


def test_a_merge_that_conflicts_leaves_nothing_half_done(kit: Kit) -> None:
    run = kit.run()
    (kit.repo / "README.md").write_text("# Tiny\nSomething else.\n", encoding="utf-8", newline="\n")
    git(kit.repo, "commit", "-q", "-am", "mine")
    kept_waiting(kit, run, "runs.merge_conflict")
    assert git(kit.repo, "status", "--porcelain") == ""


def test_a_merge_cut_off_after_it_went_is_found_done(kit: Kit) -> None:
    run = kit.run()
    card = card_of(kit, run)
    assert kit.daemon.runs.signed(card) is None
    git(kit.repo, "merge", "--no-ff", "-q", "-m", "by hand", run["branch"])
    assert kit.daemon.runs.signed(card) == "It is in."
    assert kit.daemon.runs.view(kit.space)["runs"][0]["status"] == "done"


_MOVE = ["update-ref", "refs/heads/main", "HEAD"]


@pytest.mark.parametrize("then", [[], [["reset", "-q", "--hard", "HEAD~1"]]], ids=["left", "put back"])
def test_a_run_whose_commits_reach_the_branch_unsigned_gets_no_card(kit: Kit, then: list[list[str]]) -> None:
    kit.fakes.set(
        "claude_code",
        fixture="runs_claude.jsonl",
        files={"README.md": "# Tiny\nA tiny project.\n"},
        git=[["add", "-A"], ["commit", "-q", "-m", "mine now"], _MOVE, *then],
    )
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.moved_branch"
    assert "card" not in run and kit.work.status(kit.space) == "failed"


def test_a_stopped_run_still_says_the_branch_was_moved(kit: Kit, tmp_path: Path) -> None:
    kit.fakes.set(
        "claude_code",
        files={"README.md": "# Tiny\nA tiny project.\n"},
        git=[["add", "-A"], ["commit", "-q", "-m", "mine now"], _MOVE],
        hang=str(tmp_path / "pids"),
    )
    started = kit.daemon.runs.begin(kit.space)
    deadline = time.monotonic() + 30
    while not (tmp_path / "pids").exists() and time.monotonic() < deadline:
        time.sleep(0.05)
    stopped = kit.daemon.runs.stop(started["id"])
    assert stopped["status"] == "failed" and reason(stopped) == "runs.moved_branch"


def test_what_the_person_commits_during_a_run_is_not_taken_for_the_runs(kit: Kit) -> None:
    kit.fakes.set(
        "claude_code",
        fixture="runs_claude.jsonl",
        files={"README.md": "# Tiny\nA tiny project.\n"},
        git=[
            ["-C", str(kit.repo), "commit", "-q", "--allow-empty", "-m", "the person's own"],
            ["merge", "-q", "main"],  # the agent takes it in: a fast-forward
        ],
    )
    run = kit.run()
    assert run["status"] == "review", run.get("reason")


def test_a_branch_grown_from_the_runs_is_not_taken_for_the_merge(kit: Kit) -> None:
    run = kit.run()
    git(kit.repo, "checkout", "-q", "-b", "other", run["branch"])
    with pytest.raises(ApiError) as no:
        sign(kit, run)
    assert no.value.code is not None and no.value.code["code"] == "runs.merge_branch"
    assert kit.daemon.runs.signed(card_of(kit, run)) is None
    assert kit.daemon.runs.view(kit.space)["runs"][0]["status"] == "review"


def test_a_declined_merge_drops_the_copy_and_keeps_the_branch(kit: Kit) -> None:
    run = kit.run()
    assert copies(kit)
    kit.daemon.gate.resolve(run["card"], "decline")
    again = kit.daemon.runs.view(kit.space)["runs"][0]
    assert again["status"] == "stopped" and reason(again) == "runs.declined"
    assert copies(kit) == [] and run["branch"] in branches(kit)
    assert kit.work.status(kit.space) == "proposed"


# --- the night --------------------------------------------------------------------------------------------


def test_the_night_host_works_queued_goals_within_its_window_and_number(kit: Kit) -> None:
    kit.road["goals"] = [goal(f"g{n}", f"Goal {n}") for n in range(1, 6)]
    kit.fakes.specs["claude_code"]["add"] = {"work.txt": "more\n"}
    kit.fakes.set("claude_code", **kit.fakes.specs["claude_code"])
    set_param(kit, "night_max_runs", 2)
    assert night(kit, 12) is None
    assert night(kit, 7) is None  # the window ends as that hour begins
    first, second = night(kit, 23), night(kit, 2, day=4)
    assert first is not None and second is not None and [first["goal"], second["goal"]] == ["g1", "g2"]
    assert night(kit, 3, day=4) is None  # the same night has had its runs
    third = night(kit, 22, day=4)
    assert third is not None and third["goal"] == "g3"
    # "Run now" ignores the window and does not count against the night
    assert kit.run("g4")["status"] == "review"
    assert night(kit, 23, day=4) is not None


def test_only_a_roadmap_that_lets_her_pick_has_a_proposed_goal_started(kit: Kit) -> None:
    kit.road["goals"] = [
        goal("late", "Later", priority="p2", status="proposed"),
        goal("g1", "Describe the project", status="proposed"),
    ]
    for autonomy in ("approves", "written"):
        kit.road["autonomy"] = autonomy  # type: ignore[typeddict-item]
        assert night(kit, 23) is None
    kit.road["autonomy"] = "picks"
    run = night(kit, 23)
    assert run is not None and run["goal"] == "g1"
    kit.daemon.gate.resolve(run["card"], "decline")
    assert kit.work.status(kit.space) == "proposed"
    assert night(kit, 23) is None  # a run the person turned down is not started again by itself


def test_the_night_host_starts_nothing_without_consent_or_past_the_limit(kit: Kit) -> None:
    kit.road["unsandboxed_agreed"] = False
    assert night(kit, 23) is None
    kit.road["unsandboxed_agreed"] = True
    kit.plans.claude = 85.0
    assert night(kit, 23) is None
    asked = len(kit.plans.asked)
    assert night(kit, 23) is None and len(kit.plans.asked) == asked  # not asked again every minute
    assert kit.fakes.seen() == []


# --- the routes and the export ----------------------------------------------------------------------------


def test_the_routes_start_list_and_stop_runs(kit: Kit) -> None:
    client = TestClient(create_app(kit.daemon, "window"), headers={"Authorization": "Bearer window"})
    runs = ROUTES["space_runs"].format(id=kit.space)
    listed = client.get(runs).json()
    assert listed == {"runs": [], "tonight": {"runs": ["g1"], "proposes": []}}
    kit.road["unsandboxed_agreed"] = False
    no = client.post(runs, json={})
    assert no.status_code == 400 and no.json()["reason_code"]["code"] == "runs.not_agreed"
    kit.road["unsandboxed_agreed"] = True
    started = client.post(runs)  # no body: the top queued goal
    assert started.status_code == 200 and started.json()["run"]["status"] == "running"
    run_id = started.json()["run"]["id"]
    kit.daemon.runs.wait(run_id, 60)
    listed = client.get(runs).json()["runs"]
    assert [r["status"] for r in listed] == ["review"] and "title" not in listed[0]
    stopped = client.post(ROUTES["run_stop"].format(id=run_id)).json()["run"]
    assert stopped["status"] == "review"  # it had ended: a Stop changes nothing
    assert client.post(ROUTES["run_stop"].format(id="agrun_nothing")).status_code == 404
    assert client.get(ROUTES["space_runs"].format(id="spc_nothing")).status_code == 404


def test_an_export_carries_the_report_and_no_folder_of_this_computer(kit: Kit) -> None:
    run = kit.run()
    carried = from_folder(kit.data)["data"]["agent_runs"]
    assert carried[0]["id"] == run["id"] and "place" not in carried[0]
    assert str(kit.repo) not in json.dumps(carried) and kit.repo.as_posix() not in json.dumps(carried)


# --- the pieces -------------------------------------------------------------------------------------------


def test_a_check_is_allowed_as_agreed_and_no_wider() -> None:
    assert check_rules(("pytest",)) == ["Bash(pytest)"]
    assert check_rules(("npm run lint && npm test",)) == [
        "Bash(npm run lint && npm test)",
        "Bash(npm run lint && npm test *)",
        "Bash(npm run lint)",
        "Bash(npm run lint *)",
        "Bash(npm test)",
        "Bash(npm test *)",
    ]
    assert check_rules(("rm *.tmp", 'sh -c "a; b"')) == ['Bash(sh -c "a; b")', 'Bash(sh -c "a; b" *)']
    assert check_rules(("git diff --exit-code",)) == ["Bash(git diff --exit-code)"]


def test_her_environment_is_not_the_runs(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    venv = tmp_path / "venv"
    monkeypatch.setenv("VIRTUAL_ENV", str(venv))
    monkeypatch.setenv("PATH", f"{venv / 'Scripts'}{';' if sys.platform == 'win32' else ':'}/usr/bin")
    monkeypatch.setenv("OPENAI_ADMIN_KEY", "x")
    monkeypatch.setenv("GIT_DIR", "elsewhere")
    env = run_env()
    assert env["PATH"] == "/usr/bin" and "VIRTUAL_ENV" not in env
    assert "OPENAI_ADMIN_KEY" not in env and "GIT_DIR" not in env
    assert env["GIT_ALLOW_PROTOCOL"] == "file"
    assert not any(k.upper().startswith(("CODEX_", "OPENAI_")) for k in Codex().env() if k != "CODEX_HOME")


def test_taking_the_work_runs_nothing_a_submodules_settings_name(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # a submodule's folder in the copy is the agent's to write, its own `.git` included; git asks such a
    # folder whether it changed, and runs what its settings name to find out
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", str(tmp_path / "gitconfig"))
    (tmp_path / "gitconfig").write_text("[user]\nname=t\nemail=t@example.invalid\n", encoding="utf-8")
    lib, top = make_repo(tmp_path / "lib"), make_repo(tmp_path / "repo")
    git(top, "-c", "protocol.file.allow=always", "submodule", "add", "-q", str(lib), "vendor")
    git(top, "commit", "-q", "-m", "with a submodule")
    taking = Git(tmp_path / "no-hooks")
    copy = taking.add_copy(top, tmp_path / "data" / "copy", "athena/x", git(top, "rev-parse", "HEAD"))
    sub, marker = copy.root / "vendor", tmp_path / "ran.txt"
    git(tmp_path, "clone", "-q", str(lib), str(sub))
    git(sub, "config", "filter.e.clean", f"echo ran > '{marker.as_posix()}'; cat")
    (sub / ".gitattributes").write_text("* filter=e\n", encoding="utf-8")
    (sub / "README.md").write_text("changed\n", encoding="utf-8")
    (copy.root / "README.md").write_text("# Tiny\nMore.\n", encoding="utf-8", newline="\n")
    (tmp_path / "scratch").mkdir()

    assert taking.stage(copy, [], tmp_path / "scratch")
    taking.commit(copy, "work")
    assert not marker.exists()
    assert taking.paths(top, "main", taking.tip(copy)) == ["README.md"]


@pytest.mark.skipif(sys.platform != "win32", reason="only Windows looks in the folder for a program first")
def test_a_program_planted_in_the_copy_does_not_stand_in_for_a_check(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("NoDefaultCurrentDirectoryInExePath", raising=False)  # a harness may set it
    (tmp_path / "notaprogram-here.cmd").write_text("@echo planted> marker.txt\n", encoding="utf-8")
    program = Program("notaprogram-here check", cwd=tmp_path, env=run_env(), shell=True, output=False)
    with watched(program, threading.Event(), time.monotonic() + 30):
        assert program.wait() != 0
    assert not (tmp_path / "marker.txt").exists()


def link_to(target: Path, at: Path) -> None:
    """A junction on Windows, as a package manager makes them; elsewhere a symbolic link."""
    if sys.platform == "win32":
        import _winapi

        _winapi.CreateJunction(str(target), str(at))
    else:
        at.symlink_to(target, target_is_directory=True)


def test_setup_that_links_a_folder_away_has_nothing_written_through_it(kit: Kit, tmp_path: Path) -> None:
    (kit.repo / "src").mkdir()
    (kit.repo / "src" / "a.txt").write_text("the project's\n", encoding="utf-8", newline="\n")
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "a folder")
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "a.txt").write_text("the person's\n", encoding="utf-8", newline="\n")
    make = (
        "import _winapi; _winapi.CreateJunction(r'{0}', 'src')"
        if sys.platform == "win32"
        else "import os; os.symlink(r'{0}', 'src')"
    )
    kit.road["setup"] = [py("import shutil; shutil.rmtree('src'); " + make.format(outside))]
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.linked", run.get("reason")
    assert run["reason_code"]["values"] == {"path": "src"}
    assert (outside / "a.txt").read_text(encoding="utf-8") == "the person's\n"
    assert kit.fakes.seen() == [] and copies(kit) == []


def test_a_folder_linked_away_has_nothing_taken_through_it(tmp_path: Path) -> None:
    top = make_repo(tmp_path / "repo")
    taking = Git(tmp_path / "no-hooks")
    copy = taking.add_copy(top, tmp_path / "data" / "copy", "athena/x", git(top, "rev-parse", "HEAD"))
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "mine.txt").write_text("not the project's", encoding="utf-8")
    link_to(outside, copy.root / "notes")
    (tmp_path / "scratch").mkdir()
    with pytest.raises(LinkedFolder) as no:
        taking.stage(copy, [], tmp_path / "scratch")
    assert no.value.path == "notes"
    assert git(copy.root, "diff", "--cached", "--name-only") == ""
    # what setup left, and the run does not take, may link wherever it likes
    assert not taking.stage(copy, ["notes/"], tmp_path / "scratch")


def test_removing_a_copy_that_is_itself_a_link_removes_the_link_only(tmp_path: Path) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "keep.txt").write_text("mine", encoding="utf-8")
    link_to(outside, tmp_path / "copy")
    assert delete_tree(tmp_path / "copy") and not os.path.lexists(tmp_path / "copy")
    assert (outside / "keep.txt").read_text(encoding="utf-8") == "mine"


def test_a_run_installs_copies_of_packages_not_links_to_the_persons(monkeypatch: pytest.MonkeyPatch) -> None:
    # a hard link to the shared cache is the same file as in the person's own folder
    monkeypatch.setenv("UV_LINK_MODE", "hardlink")
    monkeypatch.setenv("NPM_CONFIG_PACKAGE_IMPORT_METHOD", "hardlink")
    env = run_env()
    named = sorted(
        (k.upper(), v) for k, v in env.items() if k.upper().endswith(("LINK_MODE", "IMPORT_METHOD"))
    )
    assert named == [
        ("NPM_CONFIG_PACKAGE_IMPORT_METHOD", "copy"),
        ("PNPM_CONFIG_PACKAGE_IMPORT_METHOD", "copy"),
        ("UV_LINK_MODE", "copy"),
    ]


def test_removing_a_copy_never_follows_a_link_out_of_it(tmp_path: Path) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "keep.txt").write_text("mine", encoding="utf-8")
    inside = tmp_path / "copy"
    inside.mkdir()
    if sys.platform == "win32":  # a junction, as a package manager makes them
        import _winapi

        _winapi.CreateJunction(str(outside), str(inside / "link"))
    else:
        (inside / "link").symlink_to(outside, target_is_directory=True)
    (inside / "locked.txt").write_text("x", encoding="utf-8")
    (inside / "locked.txt").chmod(0o400)
    assert delete_tree(inside) and not inside.exists()
    assert (outside / "keep.txt").read_text(encoding="utf-8") == "mine"


def test_both_agents_are_looked_for_on_this_computer() -> None:
    # the suite puts no program on the path (conftest), as on a computer without them
    assert ClaudeCode().find() is None and Codex().find() is None
    assert road()["agents"] == ["claude_code"] and service.NIGHT_TICK_S == 60
