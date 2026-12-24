"""Erasing a project always finishes (ADR NEXT-ag). On Windows a file another program holds open cannot
be deleted: the rows, leases, runs and the event happen anyway, the answer says `left`, and the folders
are removed at a later start. Only folders an order names, inside the data folder, reached by no link."""

from __future__ import annotations

import os
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import leftovers
from athena.app import Daemon
from athena.server import create_app

WORDS = "the album is for Ada"


@pytest.fixture
def data(tmp_path: Path) -> Path:
    return tmp_path / "data"


@pytest.fixture
def daemon(data: Path) -> Iterator[Daemon]:
    d = Daemon.open(data)
    yield d
    d.store.close()


@contextmanager
def held(path: Path) -> Iterator[None]:
    """A file another program holds open: a real one on Windows, elsewhere a delete that leaves it."""
    if sys.platform == "win32":
        with path.open("rb"):
            yield
        return
    real = leftovers.delete_tree

    def keeps(target: Path) -> bool:
        return False if path.is_relative_to(target) else real(target)

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(leftovers, "delete_tree", keeps)
        yield


def link(at: Path, to: Path) -> None:
    """A link to a folder: a junction on Windows, which needs no rights, a symbolic link elsewhere."""
    at.parent.mkdir(parents=True, exist_ok=True)
    if sys.platform == "win32":
        import _winapi

        _winapi.CreateJunction(str(to), str(at))
    else:
        os.symlink(to, at, target_is_directory=True)


def write(path: Path, text: str = WORDS) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def project(daemon: Daemon, data: Path) -> tuple[str, str, list[Path]]:
    """A project with a file, a roadmap copy, a run's folder and a draft's folder."""
    space = daemon.spaces.create({"name": "Album"})["id"]
    draft = daemon.drafts.create(space, "Send the invoices")["id"]
    home = data / "spaces" / space
    files = [
        write(home / "files" / "brief.txt"),
        write(home / "roadmap.md"),
        write(home / "work" / "agrun_1" / "a.txt"),
        write(data / "drafts" / draft / "notes.md"),
    ]
    return space, draft, files


def client_of(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})


def heard(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    monkeypatch.setattr(daemon.events, "publish", events.append)
    return events


@pytest.mark.parametrize("which", [0, 1, 2, 3], ids=["file", "roadmap", "run", "draft"])
def test_a_held_file_stops_nothing(
    daemon: Daemon, data: Path, monkeypatch: pytest.MonkeyPatch, which: int
) -> None:
    space, draft, files = project(daemon, data)
    daemon.settings.set("active_space_id", space)
    ended: list[str] = []
    monkeypatch.setattr(daemon.agents, "forget_space", ended.append)
    events = heard(daemon, monkeypatch)

    with held(files[which]):
        answer = client_of(daemon).delete(f"/spaces/{space}")

        assert answer.status_code == 200 and answer.json()["left"] is True
        assert not daemon.spaces.exists(space)
        assert daemon.store.query("SELECT 1 FROM drafts WHERE id = ?", (draft,)) == []
        assert ended == [space]
        assert {"type": "space_changed", "space_id": space, "erased": True} in events
        assert {"type": "active_space", "space_id": ""} in events
        assert files[which].exists()
        assert [f for f in files if f.exists()] == [files[which]]

        # still held at the next start: it stays owed, and the start goes on
        assert leftovers.sweep(data, daemon.store) == 1

    daemon.store.close()
    Daemon.open(data).store.close()
    assert not (data / "spaces" / space).exists() and not (data / "drafts" / draft).exists()
    assert list((data / "erased").iterdir()) == []


def test_with_nothing_held_nothing_is_left(
    daemon: Daemon, data: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    space, draft, _ = project(daemon, data)
    events = heard(daemon, monkeypatch)

    answer = client_of(daemon).delete(f"/spaces/{space}")

    assert answer.status_code == 200 and "left" not in answer.json()
    assert not (data / "spaces" / space).exists() and not (data / "drafts" / draft).exists()
    assert list((data / "erased").iterdir()) == []
    assert not [e for e in events if e["type"] == "active_space"]  # it was not the active one


def test_the_start_removes_only_what_an_order_names(daemon: Daemon, data: Path) -> None:
    kept = daemon.spaces.create({"name": "Kept"})["id"]
    mine = write(data / "spaces" / kept / "files" / "a.txt")
    stray = write(data / "spaces" / "spc_0123456789ab" / "a.txt")  # no row, and no order either
    daemon.store.close()

    Daemon.open(data).store.close()

    assert mine.exists() and stray.exists()


def test_an_order_for_a_project_that_still_exists_removes_nothing(daemon: Daemon, data: Path) -> None:
    space, draft, files = project(daemon, data)
    leftovers.owe(data, space, [draft])  # an erase that did not go through

    assert leftovers.sweep(data, daemon.store) == 0

    assert all(f.exists() for f in files)
    assert list((data / "erased").iterdir()) == []


@pytest.mark.parametrize("name", ["..", "chores", "spc_..", "drf_x", "notes.txt"])
def test_an_order_that_names_no_project_removes_nothing(daemon: Daemon, data: Path, name: str) -> None:
    mine = write(data / "chores" / "mine" / "chore.json")
    space = "spc_0123456789ab"
    owned = write(data / "spaces" / space / "a.txt")
    write(data / "erased" / space, f"..\n../chores\nchores\n{data}\n")
    if name != "..":
        write(data / "erased" / name, "")

    leftovers.sweep(data, daemon.store)

    assert mine.exists() and not owned.exists() and (data / "athena.db").exists()


@pytest.mark.parametrize("at", ["folder", "spaces"])
def test_a_link_that_leads_out_is_refused(daemon: Daemon, data: Path, tmp_path: Path, at: str) -> None:
    space = "spc_0123456789ab"
    outside = tmp_path / "outside"
    if at == "folder":  # the project's folder is the link
        theirs = write(outside / "theirs.txt")
        link(data / "spaces" / space, outside)
    else:  # the folder of every project is
        theirs = write(outside / space / "theirs.txt")
        link(data / "spaces", outside)
    leftovers.owe(data, space)

    assert leftovers.sweep(data, daemon.store) == 1

    assert theirs.exists()
    assert leftovers.clear(data, daemon.store, space)


def test_a_link_inside_an_erased_folder_is_not_followed(daemon: Daemon, data: Path, tmp_path: Path) -> None:
    space, _, _ = project(daemon, data)
    theirs = write(tmp_path / "outside" / "theirs.txt")
    link(data / "spaces" / space / "files" / "away", theirs.parent)

    daemon.spaces.erase(space)
    daemon.spaces.settle(space)

    assert theirs.exists() and not (data / "spaces" / space).exists()


def test_an_abandoned_drafts_held_folder_is_owed_too(daemon: Daemon, data: Path) -> None:
    space, draft, files = project(daemon, data)

    with held(files[3]):
        daemon.drafts.delete(draft)
        assert files[3].exists()

    assert leftovers.sweep(data, daemon.store) == 0
    assert not (data / "drafts" / draft).exists() and (data / "spaces" / space).exists()


def test_an_order_that_cannot_be_written_still_removes_the_folders_now(daemon: Daemon, data: Path) -> None:
    space, draft, _ = project(daemon, data)
    (data / "erased").write_text("a file where the folder should be", encoding="utf-8")

    answer = client_of(daemon).delete(f"/spaces/{space}")

    assert answer.status_code == 200 and "left" not in answer.json()
    assert not (data / "spaces" / space).exists() and not (data / "drafts" / draft).exists()
