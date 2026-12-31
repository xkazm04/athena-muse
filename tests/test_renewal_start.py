"""She comes back after Windows started again, where she renews herself, and stays in the tray (ADR 0212). No
test asks Windows: a fake stands in for it."""

from __future__ import annotations

import json
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

from athena.renewal import at_sign_in
from athena.standing import backstop
from renewal_kit import Kit, git, outside, renews

__all__ = ["outside", "renews"]

NS = {"t": "http://schemas.microsoft.com/windows/2004/02/mit/task"}


def said(xml: str, path: str) -> str:
    found = ET.fromstring(xml.partition("\n")[2]).findtext(path, "", NS)
    assert found is not None
    return found


def standing(renews: Kit) -> dict[str, object]:
    return dict(renews.client().get("/standing").json())


def test_she_makes_an_entry_of_her_own_and_an_installed_one_none(
    renews: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    tasks = renews.outside.tasks
    renews.renewal.tick()
    assert tasks.calls[-1][:3] == ["/Create", "/TN", "Athena\\Start"] and tasks.xml is not None
    assert said(tasks.xml, ".//t:LogonTrigger/t:Delay") == "PT1M"
    assert said(tasks.xml, ".//t:LogonTrigger/t:UserId") == said(tasks.xml, ".//t:Principal/t:UserId") != ""
    app = str(renews.folder.here / "apps" / "desktop" / "scripts" / "app.mjs")
    assert app in said(tasks.xml, ".//t:Arguments") and standing(renews)["renews"] is True
    assert renews.state() == "current"
    monkeypatch.setenv("ATHENA_PACKAGED", "1")
    renews.renewal._settle_start()
    assert tasks.xml is None and "renews" not in standing(renews)


def test_it_goes_with_the_address_and_follows_node(renews: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    tasks = renews.outside.tasks
    renews.look()
    made = tasks.verbs().count("/Create")
    renews.look()
    assert tasks.verbs().count("/Create") == made, "nothing changed"
    monkeypatch.setattr(at_sign_in, "which", lambda _: "elsewhere/node.exe")
    renews.look()
    assert tasks.verbs().count("/Create") == made + 1 and "elsewhere/node.exe" in (tasks.xml or "")
    git(renews.folder.here, "checkout", "-q", "-b", "mine")
    renews.renewal._settle_start()
    assert tasks.xml is not None, "another branch for a while is no other folder"
    tasks.xml = None
    renews.renewal._settle_start()
    assert tasks.xml is None, "one the person removed in Windows is not made again"
    git(renews.folder.here, "checkout", "-q", "main")
    git(renews.folder.here, "remote", "remove", "origin")
    renews.renewal._settle_start()
    assert tasks.xml is None and "renews" not in standing(renews)


def test_a_second_working_copy_or_a_run_on_other_data_makes_none(
    renews: Kit, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    tasks = renews.outside.tasks
    second = tmp_path / "second"
    git(renews.folder.here, "worktree", "add", "-q", str(second), "-b", "second")
    renews.renewal.root = second
    renews.renewal._settle_start()
    assert tasks.xml is None and not renews.renewal.renews()
    renews.renewal.root = renews.folder.here
    monkeypatch.delenv(backstop.SHELL_ENV)  # a run on data of its own, and the seam
    calls = len(tasks.calls)
    renews.renewal._settle_start()
    assert len(tasks.calls) == calls


def test_an_entry_windows_does_not_take_is_said_and_stops_nothing(renews: Kit) -> None:
    renews.outside.tasks.refuse = True
    renews.renewal._settle_start()
    assert renews.state() == "current renewal.no_start"
    assert "Access is denied" in renews.view()["reason"]
    asked = len(renews.outside.tasks.calls)
    renews.look()
    assert len(renews.outside.tasks.calls) == asked, "it is not asked again at each look"
    renews.folder.version()
    renews.look()
    assert renews.outside.launched == 1, "she renews herself all the same"


def test_off_windows_it_is_said_too(renews: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(backstop, "PLATFORM", "linux")
    renews.look()
    assert renews.state() == "current renewal.no_start_here" and not renews.outside.tasks.calls


def test_a_project_on_another_computer_too_keeps_her(renews: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    daemon = renews.daemon
    space = daemon.spaces.create({"name": "One"})["id"]
    daemon.store.run("INSERT INTO both_projects(space_id, charge, created) VALUES (?, 'x', '')", (space,))
    daemon.store.run("INSERT INTO both_devices(space_id, device, state) VALUES (?, 'd', 'offered')", (space,))
    monkeypatch.setattr(daemon.both, "_host", object())
    assert "both" not in standing(renews), "nobody has taken it yet"
    daemon.store.run("UPDATE both_devices SET state = 'in_step'")
    assert standing(renews)["both"] == 1
    monkeypatch.setattr(daemon.both, "_host", None)
    assert "both" not in standing(renews)


@pytest.mark.parametrize("order", [None, "packages", "ending"])
def test_what_the_entry_runs_finishes_a_renewal_first_and_starts_her_hidden(
    tmp_path: Path, order: str | None
) -> None:
    """The script itself, with stand-ins for node's two programs: they write down that they were asked."""
    folder, app = tmp_path / "renewal", tmp_path / "repo" / "apps" / "desktop" / "scripts" / "app.mjs"
    folder.mkdir()
    app.parent.mkdir(parents=True)
    seen = tmp_path / "seen"
    stand_in = (
        f"import sys\nwith open({str(seen)!r}, 'a') as f:\n    f.write(' '.join(sys.argv[1:][-1:]) + '\\n')\n"
    )
    for path in (app, folder / "renew.mjs"):
        path.write_text(stand_in, encoding="utf-8")
    if order:
        (folder / "order.json").write_text(json.dumps({"step": order}), encoding="utf-8")
    script = folder / at_sign_in.SCRIPT
    script.write_text(at_sign_in.START, encoding="utf-8")
    python = getattr(sys, "_base_executable", None) or sys.executable
    argv = [python, "-I", str(script), python, str(folder), str(app)]
    subprocess.run(argv, check=True, timeout=60)
    wanted = [*(["--hidden"] if order == "packages" else []), "--background"]
    for _ in range(200):
        if seen.exists() and len(seen.read_text().splitlines()) >= len(wanted):
            break
        time.sleep(0.05)
    assert seen.read_text().splitlines() == wanted
