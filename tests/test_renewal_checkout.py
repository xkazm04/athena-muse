"""The folder she runs from: which one she can renew, and what of the person's stands in the way."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from athena.renewal.checkout import WHOLE, Checkout, Unreached, git_env, safe, shown
from renewal_kit import Folder, git, make_folder, put


@pytest.fixture
def folder(tmp_path: Path) -> Folder:
    return make_folder(tmp_path)


def checkout(folder: Folder) -> Checkout:
    return Checkout(folder.here, folder.here.parent / "no-hooks")


def why(folder: Folder) -> str | None:
    found = checkout(folder).why_not()
    return found.code["code"] if found else None


def way(folder: Folder) -> tuple[str, object] | None:
    """What stands in the way of the newest version: its code and what it names."""
    here = checkout(folder)
    newer = here.look(here.fetch(here.address()))
    assert newer is not None
    values = newer.held.code["values"] if newer.held else {}
    return (newer.held.code["code"], values.get("files", values.get("n"))) if newer.held else None


@pytest.mark.parametrize(
    ("address", "said", "may"),
    [
        ("https://someone:s3cret@github.com/a/b.git?x=1#y", "https://github.com/a/b.git", True),
        ("https://token@github.com:8443/a/b", "https://github.com:8443/a/b", True),
        ("git@github.com:a/b.git", "git@github.com:a/b.git", True),
        ("ssh://git:pw@host/a", "ssh://git@host/a", True),
        ("http://github.com/a/b", "http://github.com/a/b", False),
        ("git://github.com/a/b", "git://github.com/a/b", False),
        ("ext::sh -c anything", "ext::sh -c anything", False),
        ("--upload-pack=x", "--upload-pack=x", False),
    ],
)
def test_an_address_is_shown_without_its_secrets_and_taken_only_when_nobody_can_change_what_comes(
    address: str, said: str, may: bool
) -> None:
    assert (shown(address), safe(address)) == (said, may)


def test_only_the_first_working_copy_on_main_with_an_origin_is_renewed(folder: Folder) -> None:
    assert why(folder) is None
    linked = folder.here.parent / "linked"
    git(folder.here, "worktree", "add", "-q", "-b", "side", str(linked))
    assert why(Folder(linked, folder.origin, folder.far)) == "renewal.linked"
    git(folder.here, "checkout", "-q", "-b", "other")
    assert why(folder) == "renewal.not_main"
    git(folder.here, "checkout", "-q", "--detach", "main")
    assert why(folder) == "renewal.not_main"
    git(folder.here, "checkout", "-q", "main")
    git(folder.here, "remote", "set-url", "origin", "http://example.invalid/x")
    assert why(folder) == "renewal.origin_unsafe"
    git(folder.here, "remote", "remove", "origin")
    assert why(folder) == "renewal.no_origin"
    assert why(Folder(folder.here.parent, folder.origin, folder.far)) == "renewal.no_checkout"


def test_what_is_newer_comes_with_its_titles_and_moves_nothing(folder: Folder) -> None:
    before = folder.head
    here = checkout(folder)
    assert here.look(here.fetch(here.address())) is None
    folder.version("One")
    to = folder.version("Two\u202e")
    newer = here.look(here.fetch(here.address()))
    assert newer is not None
    assert (newer.commit, newer.count, newer.titles, newer.held) == (to, 2, ("Two", "One"), None)
    assert folder.head == before


def test_it_fetches_from_the_address_that_was_read_whatever_the_name_means_by_then(folder: Folder) -> None:
    here = checkout(folder)
    read = here.address()
    other = folder.here.parent / "other.git"
    git(folder.here.parent, "init", "-q", "--bare", "-b", "main", str(other))
    git(folder.here, "remote", "set-url", "origin", str(other))
    to = folder.version()
    assert here.fetch(read) == to
    with pytest.raises(Unreached):
        here.fetch(str(folder.here.parent / "nowhere"))


def test_what_the_person_changed_stands_in_the_way_only_where_the_newer_version_changes_it_too(
    folder: Folder,
) -> None:
    put(folder.here, {"src/b.py": "mine\n", "notes.txt": "mine\n", "docs/local/plan.md": "mine\n"})
    folder.version(src__a_x_py="two\n")
    assert way(folder) is None
    folder.version(src__b_x_py="two\n")
    assert way(folder) == ("renewal.own_changes", ["src/b.py"])
    git(folder.here, "checkout", "-q", "src/b.py")
    folder.version(notes_x_txt="theirs\n")
    assert way(folder) == ("renewal.own_changes", ["notes.txt"])


def test_an_ignored_file_and_a_file_where_a_folder_has_to_be_are_the_persons_too(folder: Folder) -> None:
    put(folder.here, {"docs/local/plan.md": "mine\n", "tools": "mine\n"})
    put(folder.far, {"docs/local/plan.md": "theirs\n", "tools/x.py": "theirs\n"})
    git(folder.far, "add", "-f", "docs/local/plan.md")
    folder.version("both", src__a_x_py="two\n")
    assert way(folder) == ("renewal.own_changes", ["docs/local/plan.md", "tools"])


def test_versions_made_here_and_a_merge_under_way_hold_it(folder: Folder) -> None:
    folder.version()
    (folder.here / ".git" / "MERGE_HEAD").write_text("x")
    assert way(folder) == ("renewal.under_way", None)
    (folder.here / ".git" / "MERGE_HEAD").unlink()
    git(folder.here, "commit", "-q", "--allow-empty", "-m", "mine")
    assert way(folder) == ("renewal.own_versions", 1)


@pytest.mark.parametrize(
    ("path", "whole"),
    [
        ("src/athena/app.py", False),
        ("apps/desktop/src/main/store.ts", False),
        ("apps/desktop/index.html", False),
        ("apps/desktop/src-tauri/src/tray.rs", True),
        ("apps/desktop/scripts/policy.mjs", True),
        ("apps/desktop/vite.config.ts", True),
        ("apps/desktop/package.json", True),
        ("pnpm-lock.yaml", True),
        ("uv.lock", True),
        ("pyproject.toml", True),
    ],
)
def test_the_app_itself_ends_only_for_what_a_new_service_does_not_take_in(path: str, whole: bool) -> None:
    assert bool(WHOLE.fullmatch(path)) is whole


def test_git_asks_nobody_runs_no_hook_and_uses_no_other_transport(folder: Folder) -> None:
    env = git_env()
    assert (env["GIT_TERMINAL_PROMPT"], env["GCM_INTERACTIVE"]) == ("0", "never")
    git(folder.here, "remote", "set-url", "origin", "ext::sh -c touch% ran")
    with pytest.raises(Unreached):
        checkout(folder).fetch("ext::sh -c touch% ran")
    assert not (folder.here / "ran").exists()
    hook = folder.here / ".git" / "hooks" / "post-checkout"
    hook.parent.mkdir(exist_ok=True)
    hook.write_text("#!/bin/sh\ntouch hooked\n", encoding="utf-8", newline="\n")
    hook.chmod(0o755)
    to = folder.version()
    here = checkout(folder)
    here.fetch(str(folder.origin))
    at = folder.here.parent / "try"
    here.add_try(at, to)
    assert (at / "src" / "a.py").read_text() == "newer\n" and not list(at.parent.rglob("hooked"))
    subprocess.run(["git", "worktree", "remove", "--force", str(at)], cwd=folder.here, check=True)
