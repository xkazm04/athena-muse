"""Finished work that is sent as well (`athena.runs.puts_in`, ADR 0213): two computers, a clone on each and
one bare repository in a temporary folder. What is there first, what of the person's never goes, what a lost
answer or a daemon that dies leaves, and that both computers end with both pieces."""

from __future__ import annotations

import itertools
import sqlite3
from pathlib import Path
from typing import Any

import pytest

import quick
from athena.contracts import AgentRun
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.openwork.reader import holds_secret
from athena.runs import puts_in
from athena.runs.git import Git, NotThere, Remote, _shown_address
from crash_kit import Crash, dead, die
from puts_in_kit import Side, Two, clone, quiet, two
from runs_kit import git, kit

__all__ = ["kit", "quiet", "two"]


# --- there first, then here -------------------------------------------------------------------------------


def test_a_piece_is_sent_and_then_stands_here(two: Two) -> None:
    side = two.one
    given = side.give(push=True)["given"]
    assert given["push"] and given["remote"].endswith("there.git")
    run = side.build("a")
    before = two.at()
    side.look()
    assert side.run(run)["by_word"] and side.files() >= {"a.txt"}
    assert two.at() == side.tip() != before
    [here, piece] = git(two.there, "log", "-1", "--format=%P", "main").split()
    assert here == before and piece == side.row(run).place["head"]
    assert "sent" not in side.row(run).place
    [receipt] = side.daemon.receipts.by_key(run["card"])
    assert receipt["actor"] == "athena" and "there.git" in receipt["reason"]
    assert git(two.there, "branch", "--format=%(refname:short)") == "main"  # nothing beside the one branch


def test_without_the_tick_nothing_is_sent(two: Two) -> None:
    before = two.at()
    two.one.give()
    run = two.one.build("a")
    two.one.look()
    assert two.one.run(run)["status"] == "done" and two.at() == before != two.one.tip()


@pytest.mark.parametrize("first", [0, 1])
def test_two_that_put_in_at_once_both_end_with_both(
    two: Two, first: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Both have fetched, and one is there while the other is about to send."""
    fast, slow = (two.one, two.two)[:: -1 if first else 1]
    for side in (fast, slow):
        side.give(push=True)
    mine, theirs = fast.build("a"), slow.build("b")
    push, sent = Git.push, list[str]()

    def pushing(self: Git, top: Path, remote: Remote, branch: str, sha: str) -> None:
        if top.name == slow.repo.name and not sent:
            sent.append(sha)
            fast.look()
        push(self, top, remote, branch, sha)

    monkeypatch.setattr(Git, "push", pushing)
    slow.look()
    assert (fast.run(mine)["status"], slow.run(theirs)["status"]) == ("done", "done")
    assert slow.run(theirs)["merged_checks"][0]["ok"]  # tried once more with what the other had put in
    assert two.held() >= {"a.txt", "b.txt"} and slow.files() >= {"a.txt", "b.txt"}
    third = fast.build("c")  # before a run begins the folder is brought forward
    assert fast.files() >= {"a.txt", "b.txt"}
    assert "b.txt" in git(fast.repo, "ls-tree", "--name-only", third["branch"]).split()


def test_a_branch_that_moves_each_time_is_left_after_three(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side, n = two.one, itertools.count()
    side.give(push=True)
    run = side.build("a")
    push = Git.push

    def pushing(self: Git, top: Path, remote: Remote, branch: str, sha: str) -> None:
        two.two.commit(f"theirs-{next(n)}.txt")
        git(two.two.repo, "push", "-q", "origin", "main")
        push(self, top, remote, branch, sha)

    monkeypatch.setattr(Git, "push", pushing)
    side.look()
    assert side.waits(run) == "runs.waits_moving" and next(n) == puts_in.TRIES
    assert two.at() == two.two.tip()  # nothing was forced
    monkeypatch.setattr(Git, "push", push)
    side.later(monkeypatch)
    assert side.run(run)["status"] == "done"


# --- what is the person's ---------------------------------------------------------------------------------


def test_a_version_that_is_not_there_is_theirs_to_send(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side = two.one
    side.give(push=True)
    side.commit("mine.txt")
    run, before = side.build("a"), two.at()
    side.look()
    assert side.waits(run) == "runs.waits_ahead" and two.at() == before
    assert "a.txt" not in side.files()
    assert side.putting.view(side.space)["reason_code"]["code"] == "runs.waits_ahead"
    git(side.repo, "push", "-q", "origin", "main")
    side.later(monkeypatch)
    assert side.run(run)["status"] == "done" and two.at() == side.tip()


def test_what_they_changed_is_never_written_over(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side = two.one
    side.give(push=True)
    run = side.build("a")
    two.two.commit("README.md", "theirs\n")
    git(two.two.repo, "push", "-q", "origin", "main")
    (side.repo / "README.md").write_text("mine\n", encoding="utf-8")
    before = two.at()
    side.look()
    assert side.waits(run) == "runs.merge_dirty" and two.at() == before
    assert (side.repo / "README.md").read_text(encoding="utf-8") == "mine\n"
    side.build("b")  # nor before a run begins
    assert (side.repo / "README.md").read_text(encoding="utf-8") == "mine\n"


def test_another_address_ends_the_sending(two: Two, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    side = two.one
    side.give(push=True)
    run, before = side.build("a"), two.at()
    git(side.repo, "clone", "-q", "--bare", str(two.there), str(tmp_path / "else.git"))
    git(side.repo, "remote", "set-url", "origin", str(tmp_path / "else.git"))
    side.look()
    assert side.waits(run) == "runs.word_remote"
    assert side.putting.view(side.space)["reason_code"]["code"] == "runs.word_remote"
    assert git(tmp_path / "else.git", "rev-parse", "main") == before == two.at()


def test_local_only_fetches_and_sends_nothing(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side = two.one
    side.give(push=True)
    run, before = side.build("a"), two.at()
    monkeypatch.setattr(side.daemon.settings, "local_only", lambda: True)

    def never(*_: Any) -> None:
        raise AssertionError("it left this computer")

    monkeypatch.setattr(Git, "_reach", never)
    side.look()
    assert side.waits(run) == "runs.waits_offline" and two.at() == before


KEY = "sk-" + "planted0value0nobody0may0read0"


@pytest.mark.parametrize(
    ("files", "why"),
    [
        ({"a.py": f"KEY = '{KEY}'\n"}, "runs.waits_key"),
        ({"settings.ini": "password = hunterxyz\n"}, "runs.waits_key"),
        ({".env": "A=1\n"}, "runs.waits_key"),
        ({"a.py": "token = read(config)\npassword: str\n"}, ""),
        ({"a.txt": "see HOME/notes\n"}, "runs.waits_home"),
        ({"a.json": '"at": "HOME\\\\notes"\n'}, "runs.waits_home"),
        ({"a.txt": "ask Tiny@Example.invalid\n"}, "runs.waits_mail"),
        ({"a.txt": "HOMELY and tiny at example\n"}, ""),
    ],
)
def test_what_is_the_persons_own_is_not_sent(two: Two, files: dict[str, str], why: str) -> None:
    side = two.one
    side.give(push=True)
    home = str(Path.home())
    run, before = side.build("a", {k: v.replace("HOME", home, 1) for k, v in files.items()}), two.at()
    side.look()
    if why:
        assert side.waits(run) == why and two.at() == before == side.tip()
    else:
        assert side.run(run)["status"] == "done"


def test_a_key_taken_out_again_is_still_in_what_would_be_sent(
    two: Two, quiet: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    side = two.one
    side.give(push=True)
    quiet.says[:] = [("again", "A key stands there."), ("accept", "")]
    side.kit.road["goals"].append({**side_goal("a")})
    side.kit.fakes.set(
        "codex",
        fixture="runs_codex.jsonl",
        runs=True,
        files={"a.py": f"KEY = '{KEY}'\n"},
        mends={"files": {"a.py": "KEY = None\n"}},
    )
    run = side.kit.run("g-a")
    assert (run["status"], run.get("reading")) == ("review", "mended")
    before = two.at()
    side.look()
    assert side.waits(run) == "runs.waits_key" and two.at() == before


def test_a_value_that_calls_itself_made_up_is_no_key_in_code() -> None:
    for line in (
        'env |= {"ANTHROPIC_API_KEY": "not-a-key"}',
        "token = 'made-up-token'",
        '"CLAUDE_CODE_OAUTH_TOKEN": "made-up-4711",',
        "const WORDS = { pass: 'passed', fail: 'failed' };",
    ):
        assert not holds_secret(line, code=True) and holds_secret(line), line
    for line in (
        'API_KEY = "not-a-key1"',
        'API_KEY = "Not-a-key"',
        'API_KEY = "made-up-471193"',
        'API_KEY = "fake-12-34"',
        'API_KEY = "not-a-key/x"',
        'password = "correct-horse-battery"',
        "password = 'letmein'",
        "pass = 'swordfish'",
        "token = 'fakeabcdefghijkl'",
        "token = 'fake-abcdefghijklmnopq'",
        "token = 'test-only-of-five-long-words-here'",
        "token = 'made-up-token' # secret = 'abcdef123456'",
        f"token = 'made-up-token'\nkey = '{KEY}'",
    ):
        assert holds_secret(line, code=True), line


def side_goal(name: str) -> Any:
    return {"id": f"g-{name}", "priority": "p1", "title": name, "done_when": "it says so", "status": "queued"}


def test_lines_of_code_about_keys_are_no_keys() -> None:
    for line in (
        "token = secrets.token_urlsafe(24)",
        "maxTokens: number;",
        'password: "Enter your password"',
    ):
        assert not holds_secret(line, code=True)
    for line in ("api_key = abcdef1234567", 'TOKEN = "devices-seam"', "Authorization: Bearer abc123456"):
        assert holds_secret(line, code=True)


# --- the address ------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "shown"),
    [
        ("https://me:ghp_abcdefgh12345@github.com/x/y.git", "https://github.com/x/y.git"),
        ("https://ghp_abcdefgh12345@github.com/x/y", "https://github.com/x/y"),
        ("https://github.com@evil.example/x/y", "https://evil.example/x/y"),
        ("https://host.example:8443/x?token=abc#f", "https://host.example:8443/x"),
        ("git@github.com:x/y.git", "github.com:x/y.git"),
        ("ssh://git@github.com:22/x/y.git", "ssh://github.com:22/x/y.git"),
        ("C:/work/there.git", "C:/work/there.git"),
        ("ext::sh -c touch% x", None),
        ("http://github.com/x/y", None),
    ],
)
def test_an_address_is_shown_without_who_signs_in(raw: str, shown: str | None) -> None:
    assert _shown_address(raw) == shown


def test_the_word_is_for_one_plain_place_alone(two: Two) -> None:
    side = two.one
    top = side.repo

    def remote() -> str | None:
        return side.putting.view(side.space).get("remote")

    assert remote() is not None
    git(top, "remote", "set-url", "--push", "origin", str(top))
    assert remote() is None  # it is read from one place and sent to another
    git(top, "config", "--unset", "remote.origin.pushurl")
    git(top, "config", "branch.main.merge", "refs/heads/other")
    assert remote() is None
    git(top, "config", "branch.main.merge", "refs/heads/main")
    git(top, "config", f"url.{two.there.as_posix()}x.insteadOf", str(two.there))
    assert str(remote()).endswith("there.gitx")  # the one git goes to in the end


def test_no_hook_runs_and_nobody_is_asked(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side = two.one
    hooks = side.repo / ".git" / "hooks"
    hooks.mkdir(exist_ok=True)
    for name in ("pre-push", "post-merge", "reference-transaction"):
        (hooks / name).write_text(
            "#!/bin/sh\necho ran >> ../hooked\nexit 1\n", encoding="utf-8", newline="\n"
        )
        (hooks / name).chmod(0o755)
    side.give(push=True)
    run = side.build("a")
    seen: list[dict[str, str]] = []
    import subprocess

    real = subprocess.Popen

    def popen(argv: Any, *more: Any, **how: Any) -> Any:
        if "push" in argv or "fetch" in argv:
            seen.append(how["env"])
        return real(argv, *more, **how)

    monkeypatch.setattr("athena.runs.git.subprocess.Popen", popen)
    side.look()
    assert side.run(run)["status"] == "done" and not (side.repo.parent / "hooked").exists()
    assert len(seen) == 2
    for env in seen:
        assert (env["GIT_TERMINAL_PROMPT"], env["GCM_INTERACTIVE"], env["GIT_ASKPASS"]) == ("0", "never", "")
        assert env["GIT_ALLOW_PROTOCOL"] == "file:https:ssh"


# --- what the other side answers --------------------------------------------------------------------------

SAID = [
    ("fatal: Authentication failed for 'https://github.com/x/y.git/'", "sign_in"),
    ("fatal: could not read Username for 'https://github.com': terminal prompts disabled", "sign_in"),
    ("git@github.com: Permission denied (publickey).", "sign_in"),
    ("fatal: Cannot prompt because user interactivity has been disabled.", "sign_in"),
    ("remote: Repository not found.", "sign_in"),
    ("fatal: unable to access 'https://x/': The requested URL returned error: 403", "sign_in"),
    ("fatal: unable to access 'https://x/': Could not resolve host: x", "away"),
    ("fatal: couldn't find remote ref refs/heads/main", "missing"),
    ("!\ta:refs/heads/main\t[rejected] (fetch first)", "behind"),
    ("!\ta:refs/heads/main\t[remote rejected] (cannot lock ref 'refs/heads/main')", "behind"),
    ("!\ta:refs/heads/main\t[remote rejected] (protected branch hook declined)", "refused"),
]


@pytest.mark.parametrize(("printed", "how"), SAID)
def test_what_git_says_is_read_as_what_it_means(
    printed: str, how: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import subprocess

    def run(self: Git, args: list[str], **_: Any) -> Any:
        return subprocess.CompletedProcess(args, 0 if "config" in args else 1, "", printed)

    monkeypatch.setattr(Git, "_run", run)
    with pytest.raises(NotThere) as no:
        Git(tmp_path / "none").push(tmp_path, Remote("origin", "x"), "main", "a" * 40)
    assert no.value.how == how
    assert no.value.why == ("protected branch hook declined" if how == "refused" else "")


@pytest.mark.parametrize(
    ("how", "why", "later"),
    [("sign_in", "runs.waits_sign_in", True), ("refused", "runs.waits_refused", False)],
)
def test_a_no_from_there_is_said_and_nothing_is_taken_for_sent(
    two: Two, how: Any, why: str, later: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    side = two.one
    side.give(push=True)
    run, before = side.build("a"), side.tip()

    def push(*_: Any) -> None:
        raise NotThere(how, "protected")

    real = Git.push
    monkeypatch.setattr(Git, "push", push)
    side.look()
    assert side.waits(run) == why and "sent" not in side.row(run).place and side.tip() == before
    [receipt] = side.daemon.receipts.by_key(run["card"])
    assert receipt["outcome"] == "failed"
    monkeypatch.setattr(Git, "push", real)
    side.later(monkeypatch)
    assert (side.run(run)["status"] == "done") is later


def test_a_place_that_cannot_be_reached_is_tried_again(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side = two.one
    side.give(push=True)
    two.away()
    run = side.build("a")  # a run begins all the same, on what is here
    side.look()
    assert side.waits(run) == "runs.waits_away" and side.daemon.receipts.by_key(run["card"]) == []
    assert side.putting.view(side.space)["reason_code"]["code"] == "runs.waits_away"
    two.away(False)
    side.later(monkeypatch)
    assert side.run(run)["status"] == "done"
    assert "reason" not in side.putting.view(side.space)


# --- a lost answer, and what may happen before she hears of it --------------------------------------------


def lost(two: Two, monkeypatch: pytest.MonkeyPatch, *, arrives: bool) -> AgentRun:
    """She sent a piece and no answer came."""
    side, real = two.one, Git.push
    side.give(push=True)
    run = side.build("a")

    def push(self: Git, *sent: Any) -> None:
        if arrives:
            real(self, *sent)
            git(sent[0], "update-ref", "-d", "refs/remotes/origin/main")  # nor did git hear of it
        raise NotThere("away")

    monkeypatch.setattr(Git, "push", push)
    side.look()
    monkeypatch.setattr(Git, "push", real)
    assert side.waits(run) == "runs.waits_unsure" and "a.txt" not in side.files()
    assert side.daemon.receipts.by_key(run["card"])[-1]["outcome"] == "unknown"
    assert side.card(run)["args"]["interrupted"]
    return run


@pytest.mark.parametrize("arrives", [True, False])
def test_a_lost_answer_is_looked_up_and_the_piece_goes_in_once(
    two: Two, arrives: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    run = lost(two, monkeypatch, arrives=arrives)
    sent = two.at()
    two.one.later(monkeypatch)
    assert two.one.run(run)["status"] == "done" and two.one.run(run)["by_word"]
    assert (two.at() == sent) is arrives
    assert git(two.there, "log", "--format=%s", "main").count("Merge athena/") == 1
    assert two.one.daemon.receipts.by_key(run["card"])[-1]["outcome"] == "ok"
    assert two.one.tip() == two.at()


@pytest.mark.parametrize("arrives", [True, False])
def test_a_signature_after_a_lost_answer_makes_no_second_one(
    two: Two, arrives: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    run = lost(two, monkeypatch, arrives=arrives)
    two.one.daemon.gate.resolve(run["card"], "approve")
    assert "by_word" not in two.one.run(run) and two.one.files() >= {"a.txt"}
    assert two.one.tip() == two.at()
    assert git(two.there, "log", "--format=%s", "main").count("Merge athena/") == 1


def test_a_signature_after_the_word_was_taken_back_uses_what_was_sent(
    two: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    run = lost(two, monkeypatch, arrives=True)
    two.one.putting.take_back(two.one.space)
    two.one.daemon.gate.resolve(run["card"], "approve")
    assert two.one.tip() == two.at()  # that very commit, though nobody asked there


def test_a_no_after_it_had_arrived_says_that_it_is_in(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side = two.one
    run = lost(two, monkeypatch, arrives=True)
    side.daemon.gate.resolve(run["card"], "decline")
    side.later(monkeypatch)
    now = side.run(run)
    assert (now["status"], now["reason_code"]["code"]) == ("done", "runs.put_in_late")
    assert side.kit.work.status(side.space, "g-a") == "done" and side.tip() == two.at()


def test_a_no_before_it_had_arrived_stands(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side = two.one
    run, before = lost(two, monkeypatch, arrives=False), two.at()
    side.daemon.gate.resolve(run["card"], "decline")
    side.later(monkeypatch)
    side.later(monkeypatch)
    assert side.run(run)["status"] == "stopped" and two.at() == before == side.tip()


def test_what_had_arrived_comes_here_after_the_word_was_taken_back(
    two: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    side = two.one
    run = lost(two, monkeypatch, arrives=True)
    side.putting.take_back(side.space)
    side.later(monkeypatch)
    assert side.run(run)["status"] == "done" and side.tip() == two.at()


def test_they_worked_in_the_folder_while_it_was_sent(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    side, real = two.one, Git.push
    side.give(push=True)
    run = side.build("a")

    def push(self: Git, *sent: Any) -> None:
        real(self, *sent)
        (side.repo / "README.md").write_text("mine\n", encoding="utf-8")

    monkeypatch.setattr(Git, "push", push)
    side.look()
    assert side.waits(run) == "runs.waits_sent" and "a.txt" in two.held()
    assert (side.repo / "README.md").read_text(encoding="utf-8") == "mine\n"
    git(side.repo, "checkout", "-q", "README.md")
    side.later(monkeypatch)
    assert side.run(run)["status"] == "done" and side.tip() == two.at()


# --- what the person signs while pieces are sent ------------------------------------------------------------


def refused(side: Side, run: AgentRun) -> str:
    with pytest.raises(ApiError) as no:
        side.daemon.gate.resolve(run["card"], "approve")
    assert no.value.code is not None, no.value.reason
    assert side.card(run)["state"] == "waiting" and side.run(run)["status"] == "review"
    return no.value.code["code"]


def sends(side: Side, run: AgentRun) -> str | None:
    return side.card(run)["args"].get("sends")


def test_a_signed_piece_goes_there_first_and_stays_the_persons(two: Two) -> None:
    """What holds her back is theirs to put in, and what comes after it is not stopped by it."""
    side = two.one
    side.give(push=True)
    run = side.build("a")
    side.alter(run, objections=["It is wrong."], reading="open")
    side.look()
    assert side.waits(run) == "runs.waits_objections"
    assert str(sends(side, run)).endswith("there.git")
    card = side.daemon.gate.resolve(run["card"], "approve")
    assert "there.git too" in card["outcome"] and "by_word" not in card["args"]
    assert "by_word" not in side.run(run) and side.tip() == two.at() and "a.txt" in two.held()
    [receipt] = side.daemon.receipts.by_key(run["card"])
    assert (receipt["actor"], receipt["outcome"]) == ("person", "ok")
    after = side.build("b")
    side.look()
    assert side.run(after)["by_word"] and side.tip() == two.at()


def test_a_signed_piece_is_tried_with_what_is_there_by_now(two: Two) -> None:
    side = two.one
    side.give(push=True)
    run = side.build("a")
    two.two.commit("theirs.txt")
    git(two.two.repo, "push", "-q", "origin", "main")
    side.daemon.gate.resolve(run["card"], "approve")
    assert side.run(run)["merged_checks"][0]["ok"]
    assert side.files() >= {"a.txt", "theirs.txt"} and side.tip() == two.at()


def test_the_card_says_where_it_is_sent_as_the_word_stands(two: Two) -> None:
    side = two.one
    told: list[Any] = []
    run = side.build("a")
    side.daemon.events.listen(lambda e: told.append(e) if e["type"] == "card_resolved" else None)
    assert sends(side, run) is None
    side.give(push=True)
    assert str(sends(side, run)).endswith("there.git")
    side.give()  # changed: in here, and sent nowhere
    assert sends(side, run) is None
    side.give(push=True)
    side.putting.take_back(side.space)
    assert sends(side, run) is None
    assert len(told) == 4 and all(e["card"]["state"] == "waiting" for e in told)  # shown anew each time
    before = two.at()
    side.daemon.gate.resolve(run["card"], "approve")
    assert two.at() == before != side.tip()


@pytest.mark.parametrize("now", [True, False])
def test_a_card_that_says_another_place_is_read_again_before_it_is_signed(two: Two, now: bool) -> None:
    side = two.one
    if now:
        side.give(push=True)
    run, before = side.build("a"), two.at()
    side.daemon.gate.amend(run["card"], {"sends": "elsewhere.example/x"})
    assert refused(side, run) == ("runs.sends_now" if now else "runs.sends_not")
    assert two.at() == before == side.tip()
    assert (sends(side, run) is not None) is now
    side.daemon.gate.resolve(run["card"], "approve")  # as it says now
    assert (two.at() != before) is now


@pytest.mark.parametrize("why", ["runs.waits_key", "runs.waits_ahead"])
def test_what_is_never_sent_no_signature_sends(two: Two, why: str) -> None:
    side = two.one
    side.give(push=True)
    run = side.build("a", {"a.py": f"KEY = '{KEY}'\n"} if why == "runs.waits_key" else None)
    if why == "runs.waits_ahead":
        side.commit("mine.txt")
    before, tip = two.at(), side.tip()
    assert refused(side, run) == why and (two.at(), side.tip()) == (before, tip)
    side.putting.take_back(side.space)  # sent nowhere, it is theirs to put in here
    side.daemon.gate.resolve(run["card"], "approve")
    assert side.run(run)["status"] == "done" and two.at() == before


def test_a_signature_that_cannot_reach_it_puts_nothing_in(two: Two) -> None:
    side = two.one
    side.give(push=True)
    run, before = side.build("a"), side.tip()
    two.away()
    assert refused(side, run) == "runs.sign_away" and side.tip() == before
    two.away(False)
    side.daemon.gate.resolve(run["card"], "approve")
    assert side.tip() == two.at() != before


@pytest.mark.parametrize("arrives", [True, False])
def test_a_signed_piece_whose_answer_was_lost_is_still_the_persons(
    two: Two, arrives: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    side, real = two.one, Git.push
    side.give(push=True)
    run = side.build("a")
    side.alter(run, objections=["It is wrong."], reading="open")

    def push(self: Git, *sent: Any) -> None:
        if arrives:
            real(self, *sent)
            git(sent[0], "update-ref", "-d", "refs/remotes/origin/main")
        raise NotThere("away")

    with monkeypatch.context() as then:
        then.setattr(Git, "push", push)
        assert refused(side, run) == "runs.waits_unsure"
    side.later(monkeypatch)
    if not arrives:  # it waits for them as before
        assert side.waits(run) == "runs.waits_objections" and "sent" not in side.row(run).place
        return
    assert side.card(run)["state"] == "approved" and "by_word" not in side.run(run)
    last = side.daemon.receipts.by_key(run["card"])[-1]
    assert (last["actor"], last["outcome"]) == ("person", "ok") and side.tip() == two.at()


# --- large files that git keeps apart ---------------------------------------------------------------------

POINTER = "version https://git-lfs.github.com/spec/v1\noid sha256:{}\nsize 9\n"


@pytest.fixture
def lfs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A stand-in for git LFS in the person's own settings, not the repository's: what it stores stands in one
    folder, and what it was asked is written down."""
    store = tmp_path / "large"
    store.mkdir()
    script = tmp_path / "lfs.py"
    script.write_text(
        "import hashlib, os, re, sys\nfrom pathlib import Path\n"
        f"store = Path({str(store)!r})\n"
        "data = sys.stdin.buffer.read()\n"
        "asks = os.environ.get('GCM_INTERACTIVE'), os.environ.get('GIT_TERMINAL_PROMPT')\n"
        "with (store / 'asks').open('a') as out:\n    out.write(repr(asks) + '\\n')\n"
        "found = re.match(rb'version https://git-lfs.*\\noid sha256:(\\w+)', data)\n"
        "if sys.argv[1] == 'smudge':\n"
        "    data = (store / found[1].decode()).read_bytes() if found else data\n"
        "elif not found:\n"
        "    oid = hashlib.sha256(data).hexdigest()\n    (store / oid).write_bytes(data)\n"
        "    data = f'version https://git-lfs.github.com/spec/v1\\noid sha256:{oid}\\n"
        "size {len(data)}\\n'.encode()\n"
        "sys.stdout.buffer.write(data)\n",
        encoding="utf-8",
    )
    run = f'"{Path(quick.PYTHON).as_posix()}" "{script.as_posix()}"'
    settings = tmp_path / "gitconfig"
    settings.write_text(quick.GIT_SETTINGS, encoding="utf-8")
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", str(settings))
    for way in ("clean", "smudge"):
        git(tmp_path, "config", "--global", f"filter.lfs.{way}", f"{run} {way}")
    git(tmp_path, "config", "--global", "filter.lfs.required", "true")
    return store


def keeps_apart(two: Two) -> None:
    """The project has a folder of large files, on both computers."""
    (two.one.repo / ".gitattributes").write_text("art/* filter=lfs -text\n", encoding="utf-8")
    (two.one.repo / "art").mkdir()
    (two.one.repo / "art" / "sky.bin").write_bytes(b"the sky")
    git(two.one.repo, "add", "-A")
    git(two.one.repo, "commit", "-q", "-m", "art")
    git(two.one.repo, "push", "-q", "origin", "main")
    git(two.two.repo, "pull", "-q", "--ff-only")


def test_a_large_file_is_held_back_before_it_is_sent(two: Two, lfs: Path) -> None:
    side = two.one
    keeps_apart(two)
    side.give(push=True)
    run, before = side.build("a", {"art/sky.bin": "another sky"}), two.at()  # one that was there, changed
    assert git(side.repo, "show", f"{run['branch']}:art/sky.bin").startswith("version https://git-lfs")
    side.look()
    assert side.waits(run) == "runs.waits_apart" and "art/sky.bin" in side.run(run)["waits"]
    assert refused(side, run) == "runs.waits_apart" and two.at() == before == side.tip()
    side.putting.take_back(side.space)
    side.daemon.gate.resolve(run["card"], "approve")  # here its content is there
    assert (side.repo / "art" / "sky.bin").read_bytes() == b"another sky"


@pytest.mark.parametrize(
    ("files", "held"),
    [
        ({"new.bin": POINTER.format("a" * 64)}, True),  # by what stands in it
        ({".gitattributes": "big/* filter=lfs\n", "big/x.txt": "x\n"}, True),  # by its attributes there
        (
            {"notes.md": "We use git LFS: version https://git-lfs.github.com/spec/v1 is its first line.\n"},
            False,
        ),
    ],
)
def test_what_says_that_a_file_is_kept_apart(two: Two, files: dict[str, str], held: bool) -> None:
    side = two.one
    side.give(push=True)
    run = side.build("a", files)
    side.look()
    assert (side.waits(run) == "runs.waits_apart") if held else side.run(run)["status"] == "done"


def test_the_folder_and_a_runs_copy_hold_the_large_files_themselves(two: Two, lfs: Path) -> None:
    """Moved forward by her git, a file stands there as the person's own git would write it, and nobody is
    asked for a sign-in on the way."""
    side = two.one
    keeps_apart(two)
    side.give(push=True)
    (two.two.repo / "art" / "sea.bin").write_bytes(b"the sea")
    git(two.two.repo, "add", "-A")
    git(two.two.repo, "commit", "-q", "-m", "sea")
    git(two.two.repo, "push", "-q", "origin", "main")
    (lfs / "asks").unlink()
    run = side.build("a")
    assert (side.repo / "art" / "sea.bin").read_bytes() == b"the sea"
    copy = Path(side.row(run).place["work"])
    assert {p.name: p.read_bytes() for p in (copy / "art").iterdir()} == {
        "sky.bin": b"the sky",
        "sea.bin": b"the sea",
    }
    assert set((lfs / "asks").read_text().splitlines()) == {"('never', '0')"}
    side.look()
    assert side.run(run)["status"] == "done" and side.tip() == two.at()
    assert side.files() >= {"a.txt", "art"}


def test_a_large_file_that_cannot_be_fetched_leaves_the_folder_as_it_was(
    two: Two, lfs: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    side = two.one
    keeps_apart(two)
    side.give(push=True)
    run = side.build("a")
    (two.two.repo / "art" / "sea.bin").write_bytes(b"the sea")
    git(two.two.repo, "add", "-A")
    git(two.two.repo, "commit", "-q", "-m", "sea")
    git(two.two.repo, "push", "-q", "origin", "main")
    stored = {p: p.read_bytes() for p in lfs.iterdir() if p.name != "asks" and p.read_bytes() == b"the sea"}
    for path in stored:
        path.unlink()
    before = side.tip()
    side.look()
    assert side.waits(run) == "runs.waits_unwritten" and side.tip() == before
    assert "sea.bin" not in {p.name for p in (side.repo / "art").iterdir()} and side.files()
    for path, data in stored.items():
        path.write_bytes(data)
    side.later(monkeypatch)
    assert side.run(run)["status"] == "done" and (side.repo / "art" / "sea.bin").read_bytes() == b"the sea"


# --- a daemon that dies, at every step --------------------------------------------------------------------


class Counted:
    """The store's connection, and git: the process dies before the nth thing either writes."""

    def __init__(self, side: Side, monkeypatch: pytest.MonkeyPatch, at: int) -> None:
        self.side, self.at, self.n, self.what = side, at, 0, list[str]()
        counted = self
        store = side.daemon.store
        real = store._db

        class Db:
            def execute(self, sql: str, *more: Any) -> Any:
                if sql.split(None, 1)[0].upper() == "COMMIT":
                    counted.before("the store writes")
                return real.execute(sql, *more)

            def __getattr__(self, name: str) -> Any:
                return getattr(real, name)

        store._db = Db()  # type: ignore[assignment]
        for name in ("push", "forward", "commit_of"):
            self.around(monkeypatch, name)

    def around(self, monkeypatch: pytest.MonkeyPatch, name: str) -> None:
        real = getattr(Git, name)

        def told(git_: Git, *more: Any) -> Any:
            self.before(f"{name} begins")
            out = real(git_, *more)
            if name == "push":  # it arrived, and nobody here heard of it
                git(more[0], "update-ref", "-d", "refs/remotes/origin/main")
            self.before(f"{name} is answered")
            return out

        monkeypatch.setattr(Git, name, told)

    def before(self, what: str) -> None:
        if dead(self.side.daemon):
            raise Crash("the process is gone")
        self.n += 1
        self.what.append(what)
        if self.n == self.at:
            die(self.side.daemon, what)


@pytest.mark.parametrize("signs", [False, True])
@pytest.mark.parametrize("part", range(4))
def test_it_dies_before_each_step_and_the_next_start_ends_right(
    two: Two, part: int, signs: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Every fourth step in each part, from one finished piece on: the folders and the rows are put back as
    they were before the next."""
    side = two.one
    side.give(push=True)
    run = side.build("a")
    if signs:  # one that she leaves to them
        side.alter(run, objections=["It is wrong."], reading="open")
    first = two.at()
    rows = sqlite3.connect(":memory:")
    side.daemon.store._db.backup(rows)
    copy = side.row(run).place["work"]
    died: list[str] = []
    for at in itertools.count(part + 1, 4):
        side.reopen()
        rows.backup(side.daemon.store._db)
        git(two.there, "update-ref", "refs/heads/main", first)
        git(side.repo, "reset", "-q", "--hard", first)
        git(side.repo, "update-ref", "refs/remotes/origin/main", first)
        back_to_work(side, run, copy)
        with monkeypatch.context() as while_it_dies:
            counted = Counted(side, while_it_dies, at)
            try:
                if signs:
                    side.daemon.gate.resolve(run["card"], "approve")
                else:
                    side.look()
            except Crash as e:
                died.append(str(e))
            else:
                break
        side.kit.reopen()
        side.later(monkeypatch)  # what the next start does by itself
        if signs and side.run(run)["status"] == "review":  # it never went: it waits for them again
            assert two.at() == first == side.tip() and side.card(run)["state"] == "waiting"
            continue
        now = side.run(run)
        said = f"after it died at step {at}, {died[-1]}: {now}"
        assert now["status"] == "done" and now.get("by_word", False) is not signs, said
        assert side.tip() == two.at() and side.files() >= {"a.txt"}, said
        assert git(two.there, "log", "--format=%s", "main").count("Merge athena/") == 1, said
        assert side.card(run)["state"] == "approved" and ("by_word" in side.card(run)["args"]) is not signs, (
            said
        )
        assert side.daemon.receipts.by_key(run["card"])[-1]["actor"] == ("person" if signs else "athena"), (
            said
        )
        assert openwork.moving(side.daemon, side.space) is None, said
        assert "sent" not in side.row(run).place, said
    assert died, counted.what


def back_to_work(side: Side, run: AgentRun, copy: str) -> None:
    """The run's branch, which went with the piece that went in, and its folder, as they were."""
    head = side.row(run).place["head"]
    git(side.repo, "update-ref", f"refs/heads/{run['branch']}", head)
    Path(copy).mkdir(parents=True, exist_ok=True)


def test_a_folder_left_half_moved_is_put_right(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    """The power went while git wrote the files: some are there, and the branch has not moved."""
    side = two.one
    side.give(push=True)
    run = side.build("a", {"a.txt": "a\n", "README.md": "# Tiny\nhers\n"})

    def forward(self: Git, top: Path, sha: str) -> None:
        (top / "README.md").write_text("# Tiny\nhers\n", encoding="utf-8", newline="\n")
        (top / "a.txt").write_text("a\n", encoding="utf-8", newline="\n")
        die(side.daemon, "the power")

    with monkeypatch.context() as then:
        then.setattr(Git, "forward", forward)
        with pytest.raises(Crash):
            side.look()
    side.reopen()
    side.later(monkeypatch)
    assert side.run(run)["status"] == "done" and side.tip() == two.at() and "a.txt" in side.files()


def test_a_folder_the_person_wrote_in_since_keeps_what_they_wrote(
    two: Two, monkeypatch: pytest.MonkeyPatch
) -> None:
    side = two.one
    side.give(push=True)
    run = side.build("a", {"a.txt": "a\n", "README.md": "# Tiny\nhers\n"})

    def forward(self: Git, top: Path, sha: str) -> None:
        (top / "README.md").write_text("# Tiny\nhers\n", encoding="utf-8", newline="\n")
        die(side.daemon, "the power")

    with monkeypatch.context() as then:
        then.setattr(Git, "forward", forward)
        with pytest.raises(Crash):
            side.look()
    (side.repo / "check.py").write_text("mine\n", encoding="utf-8")
    side.reopen()
    side.later(monkeypatch)
    assert side.waits(run) == "runs.waits_sent"
    assert (side.repo / "check.py").read_text(encoding="utf-8") == "mine\n"
    assert (side.repo / "README.md").read_text(encoding="utf-8") == "# Tiny\n"


def test_a_clone_with_no_answer_yet_is_brought_forward_before_a_run(two: Two, tmp_path: Path) -> None:
    other = clone(two.there, tmp_path / "third")
    (other / "new.txt").write_text("new\n", encoding="utf-8")
    git(other, "add", "-A")
    git(other, "commit", "-q", "-m", "new")
    git(other, "push", "-q", "origin", "main")
    two.one.build("a")  # no word: nothing is fetched
    assert "new.txt" not in two.one.files()
    two.one.give(push=True)
    two.one.build("b")
    assert "new.txt" in two.one.files()
    assert two.one.tip() == two.at()
