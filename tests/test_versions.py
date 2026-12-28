"""The versions of a project's folder (ADR 0133), on real folders with the fake agent: what the person
changed by hand is kept, a piece goes on whatever stood in its way, and any version can be gone back to.
Nothing here asks git for what a person would have to: `git` only sets a scene or looks at the end."""

from __future__ import annotations

import shutil
import sys
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.contracts import ROUTES, AgentRun, Versions
from athena.errors import ApiError
from athena.openwork import versions
from athena.runs.git import Git, GitError
from athena.server import create_app
from runs_kit import Kit, branches, git, goal, kit

__all__ = ["kit"]

PAGE = "<h1>Six ideas</h1>\n<p>One</p>\n<p>Two</p>\n<p>Three</p>\n<p>Four</p>\n"


@pytest.fixture
def made(kit: Kit) -> Kit:
    """The kit's project on a folder Athena made herself, as an idea's signature makes it."""
    shutil.rmtree(kit.repo, onexc=_writable)
    kit.repo.mkdir()
    write(kit, "index.html", PAGE)
    write(kit, ".gitignore", ".env\n*.log\n")
    Git(kit.data / "no-hooks").begin(kit.repo, versions.message(versions.FIRST, kind="first"))
    git(kit.repo, "config", "user.name", "Somebody")
    git(kit.repo, "config", "user.email", "somebody@example.com")
    kit.road["checks"] = []
    kit.road["goals"] = [goal("g1", "Say hello"), goal("g2", "Say more")]
    return kit


def _writable(remove: Any, name: str, _: BaseException) -> None:
    Path(name).chmod(0o600)
    remove(name)


def write(kit: Kit, name: str, text: str) -> None:
    (kit.repo / name).write_text(text, encoding="utf-8", newline="\n")


def read(kit: Kit, name: str) -> str:
    return (kit.repo / name).read_bytes().decode("utf-8")


def edit(kit: Kit, was: str, now: str, name: str = "index.html") -> None:
    text = read(kit, name)
    assert was in text
    write(kit, name, text.replace(was, now))


def piece(kit: Kit, goal_id: str = "g1", **does: Any) -> AgentRun:
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", **does)
    run = kit.run(goal_id)
    assert run["status"] == "review", run.get("reason")
    return run


def sign(kit: Kit, run: AgentRun) -> str:
    return kit.daemon.gate.resolve(run["card"], "approve")["outcome"]


def refused(kit: Kit, run: AgentRun) -> dict[str, Any]:
    with pytest.raises(ApiError) as no:
        sign(kit, run)
    assert kit.daemon.gate.get(run["card"])["state"] == "waiting" and no.value.code is not None
    return dict(no.value.code)


def act(kit: Kit, what: str, to: str | None = None) -> Versions:
    return versions.act(kit.daemon, kit.space, {"act": what, **({"to": to} if to else {})})


def listed(kit: Kit) -> list[tuple[int | None, str, str]]:
    return [(v.get("n"), v["kind"], v["by"]) for v in versions.view(kit.daemon, kit.space)["versions"]]


def newest(kit: Kit) -> AgentRun:
    return kit.ended(kit.daemon.runs.view(kit.space)["runs"][0]["id"])


# --- the four refusals, each to its signature ------------------------------------------------------------


def test_a_change_by_hand_is_kept_and_the_piece_goes_in(made: Kit) -> None:
    run = piece(made, files={"hello.md": "Hello\n"})
    edit(made, "<p>Two</p>", "<p>Two, by hand</p>")
    write(made, "notes.md", "mine\n")
    assert refused(made, run) == {"code": "runs.merge_dirty", "values": {"files": ["index.html"]}}
    assert versions.view(made.daemon, made.space)["own"] == {"files": ["index.html", "notes.md"], "n": 2}

    told = act(made, "keep")
    assert told["told"]["said"] == "What you changed is kept, as version 2." and "own" not in told
    assert sign(made, run) == "It is in, as version 3."
    assert "Two, by hand" in read(made, "index.html") and read(made, "hello.md") == "Hello\n"
    assert listed(made) == [(3, "piece", "athena"), (2, "kept", "you"), (1, "first", "athena")]
    top, kept, first = versions.view(made.daemon, made.space)["versions"]
    assert (
        top["title"] == "Say hello" and kept["files"] == ["index.html", "notes.md"] and "title" not in first
    )
    assert branches(made) == ["main"]  # the branch of a piece that is in is gone


@pytest.mark.parametrize("way", ["keep_both", "take_piece"])
def test_a_file_of_theirs_in_the_way(made: Kit, way: str) -> None:
    run = piece(made, files={"notes.md": "the piece's\n"})
    write(made, "notes.md", "mine\n")
    assert refused(made, run)["code"] == "runs.merge_in_way"
    told = made.daemon.runs.way(run["id"], way)  # type: ignore[arg-type]
    sign(made, newest(made))
    assert read(made, "notes.md") == "the piece's\n"
    if way == "keep_both":
        assert told.text == "Both stay: yours is called notes-2.md now."
        assert read(made, "notes-2.md") == "mine\n"
    else:  # theirs is a version of its own, to go back to
        assert [k for _, k, _ in listed(made)] == ["piece", "kept", "first"]
        act(made, "back", versions.view(made.daemon, made.space)["versions"][1]["id"])
        assert read(made, "notes.md") == "mine\n"


def test_a_key_in_the_way_is_never_put_into_a_version(made: Kit) -> None:
    run = piece(made, files={"server.pem": "the piece's\n"})
    write(made, "server.pem", "MY KEY\n")
    assert refused(made, run)["code"] == "runs.merge_in_way_keep"
    with pytest.raises(ApiError, match="never kept"):
        made.daemon.runs.way(run["id"], "take_piece")
    made.daemon.runs.way(run["id"], "keep_both")
    sign(made, run)
    assert read(made, "server-2.pem") == "MY KEY\n"
    view = versions.view(made.daemon, made.space)
    assert view["never_kept"] == ["server-2.pem"] and "own" not in view


def test_the_same_place_changed_twice_is_built_again_on_their_version(made: Kit) -> None:
    run = piece(made, add={"index.html": "<p>Five, by the piece</p>\n"})
    write(made, "index.html", read(made, "index.html") + "<p>Five, by hand</p>\n")
    assert refused(made, run)["code"] == "runs.merge_dirty"
    act(made, "keep")
    assert refused(made, run) == {"code": "runs.merge_conflict", "values": {"files": ["index.html"]}}

    assert made.daemon.runs.way(run["id"], "again").code["code"] == "runs.again_now"
    again = newest(made)
    assert again["id"] != run["id"] and again["status"] == "review", again.get("reason")
    brief = made.fakes.seen()[-1]["brief"]
    assert 'index.html, line 6: now "<p>Five, by hand</p>"' in brief and "word for word" in brief
    assert again["yours"] == ["index.html"] and "yours_gone" not in again
    assert sign(made, again) == "It is in, as version 3."
    page = read(made, "index.html")
    assert "Five, by hand" in page and "Five, by the piece" in page
    assert branches(made) == ["main"]  # the try that was left out went with it
    assert versions.view(made.daemon, made.space)["left_out"] == []


def test_a_line_of_theirs_the_next_try_lost_is_named_on_its_card(made: Kit) -> None:
    run = piece(made, add={"index.html": "<p>Five</p>\n"})
    write(made, "index.html", read(made, "index.html") + "<p>Mine</p>\n")
    act(made, "keep")
    refused(made, run)
    made.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"index.html": "<h1>All new</h1>\n"})
    made.daemon.runs.way(run["id"], "again")
    again = newest(made)
    assert again["yours_gone"] == ["<p>Mine</p>"]
    assert made.daemon.gate.get(again["card"])["args"]["yours_gone"] == ["<p>Mine</p>"]


def test_built_again_waits_its_turn_when_it_cannot_start(made: Kit) -> None:
    run = piece(made, add={"index.html": "<p>Five</p>\n"})
    write(made, "index.html", read(made, "index.html") + "<p>Mine</p>\n")
    act(made, "keep")
    made.road["unsandboxed_agreed"] = False
    assert made.daemon.runs.way(run["id"], "again").code["code"] == "runs.again_later"
    assert made.work.status(made.space) == "queued"
    made.road["unsandboxed_agreed"] = True
    made.run("g1")  # tonight, or when the person says so: it is told all the same
    assert "<p>Mine</p>" in made.fakes.seen()[-1]["brief"]


@pytest.mark.parametrize("apart", ["other", "none"])
def test_another_state_of_the_folder_is_left_and_the_main_one_shown(made: Kit, apart: str) -> None:
    run = piece(made, files={"hello.md": "Hello\n"})
    git(made.repo, "checkout", "-q", *(["-b", "other"] if apart == "other" else ["--detach"]))
    assert refused(made, run)["code"] == "runs.merge_branch"
    assert versions.view(made.daemon, made.space)["apart"] == "state"
    assert "apart" not in act(made, "show")
    assert sign(made, run) == "It is in, as version 2."


def test_what_does_not_fit_the_main_state_is_kept_apart(made: Kit) -> None:
    run = piece(made, files={"hello.md": "Hello\n"})
    git(made.repo, "checkout", "-q", "-b", "other")
    edit(made, "One", "Another one")
    git(made.repo, "commit", "-q", "-am", "over there")
    edit(made, "Another one", "A third")
    told = act(made, "show")["told"]["said"]
    aside = next(b for b in branches(made) if "kept" in b)
    assert aside in told and "A third" in git(made.repo, "show", f"{aside}:index.html")
    assert read(made, "index.html") == PAGE
    sign(made, run)


# --- going back -------------------------------------------------------------------------------------------


def test_back_and_forward_again_gives_the_same_bytes(made: Kit) -> None:
    sign(made, piece(made, files={"hello.md": "Hello\n", "sub/a.txt": "a\r\nb\n"}))
    edit(made, "<p>Two</p>", "<p>Two, by hand</p>")
    write(made, "mixed.txt", "one\r\ntwo\nthree")
    (made.repo / ".env").write_text("KEY=1\n", encoding="utf-8")
    (made.repo / "run.log").write_text("ran\n", encoding="utf-8")
    (made.repo / "visits.db").write_bytes(b"\0\1data")
    act(made, "keep")

    def bytes_now() -> dict[str, bytes]:
        return {
            p.relative_to(made.repo).as_posix(): p.read_bytes()
            for p in made.repo.rglob("*")
            if p.is_file() and ".git" not in p.relative_to(made.repo).parts
        }

    before = bytes_now()
    first = versions.view(made.daemon, made.space)["versions"][-1]["id"]
    third = versions.view(made.daemon, made.space)["versions"][0]["id"]
    out = act(made, "back", first)
    assert out["told"]["said"] == "Back to version 1, as version 4. The ones in between stay."
    assert bytes_now().keys() == {"index.html", ".gitignore", ".env", "run.log", "visits.db"}
    assert read(made, "index.html") == PAGE
    assert out["versions"][0]["back_to"] == 1 and out["never_kept"] == ["visits.db"]
    act(made, "back", third)
    assert bytes_now() == before
    assert [n for n, _, _ in listed(made)] == [5, 4, 3, 2, 1]


def test_what_is_not_kept_yet_is_kept_before_going_back(made: Kit) -> None:
    sign(made, piece(made, files={"hello.md": "Hello\n"}))
    edit(made, "Two", "Two, by hand")
    first = versions.view(made.daemon, made.space)["versions"][-1]["id"]
    said = act(made, "back", first)["told"]["said"]
    assert said.startswith("What you changed is kept, as version 3. Back to version 1, as version 4.")
    kept = versions.view(made.daemon, made.space)["versions"][1]
    act(made, "back", kept["id"])
    assert "Two, by hand" in read(made, "index.html")


def test_a_file_that_is_never_kept_by_now_stays_as_it_is(made: Kit) -> None:
    write(made, "data.json", "[1]\n")
    act(made, "keep")
    second = versions.view(made.daemon, made.space)["versions"][0]["id"]
    git(made.repo, "rm", "-q", "--cached", "data.json")
    write(made, ".gitignore", ".env\n*.log\ndata.json\n")
    git(made.repo, "add", ".gitignore")
    git(made.repo, "commit", "-q", "-m", "data is not kept")
    write(made, "data.json", "[1, 2, 3]\n")
    told = act(made, "back", second)["told"]["said"]
    assert read(made, "data.json") == "[1, 2, 3]\n" and "never kept in a version: data.json" in told


def test_a_piece_that_waits_still_goes_in_after_going_back(made: Kit) -> None:
    sign(made, piece(made, files={"hello.md": "Hello\n"}))
    second = piece(made, "g2", files={"more.md": "More\n"})
    act(made, "back", versions.view(made.daemon, made.space)["versions"][-1]["id"])
    assert sign(made, second) == "It is in, as version 4."
    assert (made.repo / "more.md").exists() and not (made.repo / "hello.md").exists()


def test_the_same_version_makes_no_new_one_and_one_that_is_gone_is_said(made: Kit) -> None:
    only = versions.view(made.daemon, made.space)["versions"][0]["id"]
    assert act(made, "back", only)["told"]["said_code"]["code"] == "openwork.versions.same"
    assert act(made, "keep")["told"]["said_code"]["code"] == "openwork.versions.nothing"
    assert len(listed(made)) == 1
    with pytest.raises(ApiError) as no:
        act(made, "back", "1" * 40)
    assert no.value.error == "unknown_ref"


def test_a_folder_with_a_history_of_its_own_has_days_and_reasons_and_no_number(kit: Kit) -> None:
    kit.road["checks"] = []
    sign(kit, piece(kit, files={"hello.md": "Hello\n"}))
    write(kit, "README.md", "# Tiny, mine\n")
    assert act(kit, "keep")["told"]["said"] == "What you changed is kept."
    assert listed(kit) == [(None, "kept", "you"), (None, "piece", "athena"), (None, "other", "other")]
    last = versions.view(kit.daemon, kit.space)["versions"][-1]
    assert last["title"] == "first"
    assert act(kit, "back", last["id"])["told"]["said_code"]["code"] == "openwork.versions.back_day"


# --- the list's other things ------------------------------------------------------------------------------


def test_a_piece_that_was_left_out_is_picked_up_again(made: Kit) -> None:
    run = piece(made, files={"hello.md": "Hello\n"})
    made.daemon.gate.resolve(run["card"], "decline")
    left = versions.view(made.daemon, made.space)["left_out"]
    assert [(one["run"], one["title"]) for one in left] == [(run["id"], "Say hello")]
    assert run["branch"] in branches(made)
    made.daemon.runs.way(run["id"], "pick_up")
    again = newest(made)
    assert again["status"] == "review" and made.work.status(made.space) == "review"
    assert versions.view(made.daemon, made.space)["left_out"] == []
    assert sign(made, again) == "It is in, as version 2." and read(made, "hello.md") == "Hello\n"
    assert made.work.status(made.space) == "done" and branches(made) == ["main"]


def test_looking_changes_nothing_and_shows_how_it_was(made: Kit) -> None:
    client = TestClient(create_app(made.daemon, token="t"), headers={"authorization": "Bearer t"})
    run = piece(made, files={"hello.md": "Hello\n"})
    write(made, "server.pem", "MY KEY\n")
    edit(made, "Two", "Two, by hand")
    here = ROUTES["space_versions"].format(id=made.space)
    first = client.get(here).json()["versions"][0]["id"]

    own = client.get(f"{here}/own/changes").json()["files"]
    lines = [{"at": 3, "was": ["<p>Two</p>"], "now": ["<p>Two, by hand</p>"]}]
    assert own == [{"path": "index.html", "how": "changed", "parts": lines}]
    brings = client.get(f"{here}/{run['id']}/changes").json()["files"]
    assert brings == [{"path": "hello.md", "how": "new", "parts": [{"at": 1, "was": [], "now": ["Hello"]}]}]
    assert [f["how"] for f in client.get(f"{here}/{first}/changes").json()["files"]] == ["new", "new"]
    look = client.get(f"{here}/{first}").json()["files"]
    assert look[0] == {"path": "index.html", "kind": "page", "size": len(PAGE)}
    then = client.get(f"{here}/{first}/file", params={"path": "index.html"}).json()
    assert then == {"path": "index.html", "text": PAGE}
    assert client.get(f"{here}/{run['id']}/file", params={"path": "hello.md"}).json()["text"] == "Hello\n"
    assert client.get(f"{here}/{first}/file", params={"path": "../data"}).status_code == 404
    assert client.get(f"{here}/{'1' * 40}").status_code == 404
    assert "Two, by hand" in read(made, "index.html") and len(listed(made)) == 1

    assert client.post(here, json={"act": "keep"}).json()["told"]["said_code"]["code"].endswith("kept_as")
    assert client.post(here, json={"act": "burn"}).status_code == 400
    way = ROUTES["run_way"].format(id=run["id"])
    assert client.post(way, json={"way": "take_piece"}).json()["said_code"]["code"] == "runs.way_clear"
    assert client.post(way, json={"way": "home"}).status_code == 400


def test_a_key_is_named_and_never_shown(made: Kit) -> None:
    write(made, "server.pem", "MY KEY\n")
    git(made.repo, "add", "-f", "server.pem")
    git(made.repo, "commit", "-q", "-m", "a key, by another program")
    head = versions.view(made.daemon, made.space)["versions"][0]["id"]
    found = versions.changes(made.daemon, made.space, head)["files"]
    assert found == [{"path": "server.pem", "how": "new", "parts": [], "unshown": "key"}]
    assert versions.file(made.daemon, made.space, head, "server.pem") == {"path": "server.pem"}


# --- what another hand does in the same moment --------------------------------------------------------------


def test_a_file_written_while_going_back_is_not_lost(made: Kit) -> None:
    here = Git(made.data / "no-hooks")
    first = git(made.repo, "rev-parse", "HEAD").strip()
    edit(made, "Two", "Two, by hand")
    act(made, "keep")
    to = here.commit_of(made.repo, here.tree(made.repo, first), ["HEAD"], "back")
    write(made, "index.html", "written in this very second\n")
    with pytest.raises(GitError):
        here.forward(made.repo, to)
    assert read(made, "index.html") == "written in this very second\n"


@pytest.mark.skipif(sys.platform != "win32", reason="elsewhere an open file can be replaced")
def test_a_move_that_breaks_off_puts_back_what_it_wrote_and_nothing_else(made: Kit) -> None:
    here = Git(made.data / "no-hooks")
    write(made, "about.html", "<p>one</p>\n")
    act(made, "keep")
    write(made, "about.html", "<p>two</p>\n")
    write(made, "added.html", "<p>new</p>\n")
    edit(made, "Two", "Two, by hand")
    act(made, "keep")
    to = git(made.repo, "rev-parse", "HEAD").strip()
    git(made.repo, "reset", "-q", "--hard", "HEAD~1")
    write(made, "notes.txt", "mine\n")
    with (made.repo / "index.html").open("rb"), pytest.raises(GitError):
        here.forward(made.repo, to)
    assert read(made, "about.html") == "<p>one</p>\n" and read(made, "index.html") == PAGE
    assert here.own_changes(made.repo) == ([], ["notes.txt"])


def test_showing_the_main_state_replaces_no_file_that_is_ignored(made: Kit) -> None:
    write(made, "data.json", "[1]\n")
    act(made, "keep")
    run = piece(made, files={"hello.md": "Hello\n"})
    git(made.repo, "checkout", "-q", "-b", "other")
    git(made.repo, "rm", "-q", "--cached", "data.json")
    write(made, ".gitignore", ".env\n*.log\ndata.json\n")
    git(made.repo, "commit", "-q", "-am", "data is not kept")
    write(made, "data.json", "[1, 2, 3]\n")
    with pytest.raises(ApiError) as no:
        act(made, "show")
    assert dict(no.value.code or {})["code"] == "openwork.versions.stuck"
    assert read(made, "data.json") == "[1, 2, 3]\n"
    assert made.daemon.gate.get(run["card"])["state"] == "waiting"
