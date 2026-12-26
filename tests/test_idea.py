"""A place for an idea (ADR 0104): a request for software is asked where it is built before anything is
planned, its folder is made by the signature and by nothing before it, and the questions between are about
the idea."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import adopt, idea, plan, reading, session
from athena.contracts import ASK_TEXT_MAX, BUDGET_MAX, BuildUp, BuildUpSigned
from athena.engine import EngineError
from athena.openwork import facts, first
from athena.openwork import store as roadmaps
from athena.runs.git import Git, delete_tree
from athena.server import create_app
from shape_kit import conforms

WISH = (
    "I want a small app. I put in an idea, or a picture, and it gives me six versions of it. "
    "A simple page is enough."
)

pytestmark = pytest.mark.skipif(shutil.which("git") is None, reason="git is not installed")


@pytest.fixture(autouse=True)
def _agents(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(facts, "installed_agents", lambda: ["claude_code"])


@pytest.fixture
def under(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Where she offers to make folders; nothing is there yet."""
    at = tmp_path / "home" / "Athena"
    monkeypatch.setattr(idea, "place", lambda: at)
    return at


@pytest.fixture
def home(tmp_path: Path, under: Path) -> Iterator[tuple[Daemon, TestClient]]:
    daemon = Daemon.open(tmp_path / "data")
    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    yield daemon, client
    daemon.store.close()


def _say(client: TestClient, b: str, body: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    answered = client.post(f"/buildups/{b}/say", json=body or {})
    assert answered.status_code == 200, answered.text
    return [json.loads(line) for line in answered.text.splitlines() if line]


def _start(client: TestClient, sentence: str = WISH) -> dict[str, Any]:
    """Says the sentence and has her read it: the build-up as she left it."""
    made = client.post("/buildups", json={"sentence": sentence})
    assert made.status_code == 201, made.text
    events = _say(client, made.json()["id"])
    assert [e["type"] for e in events if e["type"] != "text"] == ["start", "buildup", "done"]
    found = events[-2]["buildup"]
    conforms(found, BuildUp)
    return found


def _folder(client: TestClient, b: str, **body: Any) -> Any:
    return client.post(f"/buildups/{b}/folder", json=body)


def _made(client: TestClient, **body: Any) -> dict[str, Any]:
    """An idea that gets a folder, with her questions about it."""
    b = _start(client)["id"]
    chosen = _folder(client, b, how="make", **body)
    assert chosen.status_code == 200, chosen.text
    conforms(chosen.json(), BuildUp)
    found = _say(client, b)[-2]["buildup"]
    conforms(found, BuildUp)
    return found


def _answer(client: TestClient, b: str, question: str, *values: str) -> dict[str, Any]:
    done = client.put(f"/buildups/{b}/answers/{question}", json={"values": list(values)})
    assert done.status_code == 200, done.text
    return done.json()


def _rest(client: TestClient, b: str) -> dict[str, Any]:
    done = client.post(f"/buildups/{b}/decide-rest")
    assert done.status_code == 200, done.text
    return done.json()


def _sign(client: TestClient, b: str) -> dict[str, Any]:
    signed = client.post(f"/buildups/{b}/sign", json={"rev": _rest(client, b)["rev"]})
    assert signed.status_code == 200, signed.text
    conforms(signed.json(), BuildUpSigned)
    return signed.json()


def _git(folder: Path, *args: str) -> str:
    done = subprocess.run(["git", "-C", str(folder), *args], capture_output=True, check=True)
    return done.stdout.decode("utf-8").strip()


def _code(refused: Any) -> str:
    assert refused.status_code == 400, refused.text
    return refused.json()["reason_code"]["code"]


# --- where it is built ---------------------------------------------------------------------------------


def test_a_request_for_software_is_asked_where_before_anything_is_planned(
    home: tuple[Daemon, TestClient], under: Path
) -> None:
    _, client = home
    found = _start(client)
    assert found["state"] == "reading" and "plan" not in found
    assert found["place"] == {
        "name": "Small app",
        "folder": str(under / "small-app"),
        "new": True,
        "git": True,
        "agents": ["claude_code"],
    }
    assert _code(client.post(f"/buildups/{found['id']}/say", json={})) == "openwork.idea.first"
    assert [b["id"] for b in client.get("/buildups").json()["buildups"]] == [found["id"]]
    assert not under.exists()  # she only offered it


def test_any_other_request_is_planned_as_before(home: tuple[Daemon, TestClient]) -> None:
    _, client = home
    found = _start(client, "Which app should we buy for the kitchen?")
    assert "place" not in found and found["plan"]["questions"]


def test_only_a_new_request_is_asked_where(home: tuple[Daemon, TestClient]) -> None:
    daemon, client = home
    space = daemon.spaces.create({"name": "Bakery"})["id"]
    made = client.post("/buildups", json={"sentence": "Build me a website", "grows": space}).json()
    grown = _say(client, made["id"])[-2]["buildup"]
    assert "place" not in grown and grown["plan"]


def test_the_name_she_offers_is_one_a_folder_can_have(home: tuple[Daemon, TestClient], under: Path) -> None:
    daemon, _ = home

    def offered(name: str) -> str:
        return idea.suggested(daemon, name).name

    assert offered("Café Übersicht: 2!") == "cafe-ubersicht-2"
    assert offered("فكرة") == "project"
    assert offered("Con") == ("con-2" if os.name == "nt" else "con")  # Windows keeps `con`
    (under / "six-ways").mkdir(parents=True)
    (under / "six-ways-2").write_text("", encoding="utf-8")
    assert offered("Six Ways") == "six-ways-3"


def test_one_folder_is_one_projects_even_when_it_is_gone(
    home: tuple[Daemon, TestClient], under: Path
) -> None:
    _, client = home
    was = under / "small-app"
    first_one = _sign(client, _made(client)["id"])["space"]
    waits = _made(client, folder=str(under / "other"))["id"]
    delete_tree(was)  # thrown away by hand; its project would work on in whatever stands there next
    again = _start(client)
    assert again["place"]["folder"] == str(under / "small-app-2")
    for b in (again["id"], waits):
        refused = _folder(client, b, how="make", folder=str(was))
        assert _code(refused) == "openwork.adopt.taken" and first_one["name"] in refused.json()["reason"]
    assert not was.exists()


def test_two_ideas_for_one_place_make_two_folders(home: tuple[Daemon, TestClient], under: Path) -> None:
    _, client = home
    one, two = _made(client)["id"], _made(client)["id"]
    _sign(client, one)
    late = client.post(f"/buildups/{two}/sign", json={"rev": _rest(client, two)["rev"]})
    assert _code(late) == "openwork.adopt.taken"  # not "say that it has a folder": it is the other one's
    _folder(client, two, how="make", folder=str(under / "small-app-2"))
    assert Path(_sign(client, two)["buildup"]["makes"]["folder"]).name == "small-app-2"


def test_a_place_no_project_can_have_is_refused(
    home: tuple[Daemon, TestClient], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    b = _start(client)["id"]
    full = tmp_path / "full"
    full.mkdir()
    (full / "theirs.txt").write_text("mine", encoding="utf-8")
    for folder, code in (
        ("six-ways", "openwork.adopt.path"),
        (str(Path.home()), "openwork.adopt.wide"),
        (tmp_path.anchor, "openwork.adopt.wide"),
        (str(tmp_path / "data" / "six-ways"), "openwork.adopt.data"),
        (str(full), "openwork.idea.there"),
        (str(full / "theirs.txt"), "openwork.idea.there"),
    ):
        assert _code(_folder(client, b, how="make", folder=folder)) == code, folder
    if os.name == "nt":  # said when the place is chosen, not when it is signed
        for folder, code in (
            (str(tmp_path / "six?ways"), "openwork.idea.signs"),
            (str(tmp_path / "six:ways"), "openwork.idea.signs"),
            (str(tmp_path / ("x" * 200)), "openwork.idea.long"),
        ):
            assert _code(_folder(client, b, how="make", folder=folder)) == code, folder
    for name in ("", "x" * 41, 7):
        assert _code(_folder(client, b, how="make", name=name)) == "openwork.idea.name"
    assert _folder(client, b, how="later").status_code == 400
    monkeypatch.setattr(idea.shutil, "which", lambda _name: None)
    assert client.get(f"/buildups/{b}").json()["place"]["git"] is False
    assert _code(_folder(client, b, how="make")) == "openwork.adopt.git"
    assert daemon.spaces.list() == [] and "place" in client.get(f"/buildups/{b}").json()


# --- in a folder its signature makes --------------------------------------------------------------------


def test_the_signature_makes_the_folder_and_nothing_before_it_does(
    home: tuple[Daemon, TestClient], under: Path, tmp_path: Path
) -> None:
    daemon, client = home
    found = _made(client, name="Six Ways", folder=str(under / "six-ways"))
    b, root = found["id"], under / "six-ways"
    assert found["makes"] == {"name": "Six Ways", "folder": str(root), "agents": ["claude_code"]}
    assert "place" not in found and "adopts" not in found and "grows" not in found
    assert found["plan"]["title"] == "Six Ways" and found["plan"]["request"] == WISH
    assert [q["id"] for q in found["plan"]["questions"]] == ["purpose", "features", "autonomy", "consent"]
    ready = _rest(client, b)
    assert ready["state"] == "ready" and str(root) in " ".join(ready["signature"]["checks"])
    assert not (tmp_path / "home").exists() and daemon.spaces.list() == []

    signed = _sign(client, b)
    space = signed["space"]
    assert space["name"] == "Six Ways" and space["life"] == "open" and space["brief"].startswith(WISH)
    assert "It must be able to: " in space["brief"] and "first version" not in space["brief"]
    assert signed["buildup"]["adopts"] == signed["buildup"]["space_id"] == space["id"]
    text = (root / "README.md").read_text(encoding="utf-8")
    assert text.startswith("# Six Ways\n") and f"> {WISH}" in text
    assert "- **A simple page is enough**\n" in text and adopt.ASKED not in text
    assert ".env" in (root / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert _git(root, "log", "--format=%s") == "The idea, as it was told"
    assert _git(root, "status", "--porcelain") == ""
    road = roadmaps.roadmap(daemon, space["id"])
    assert Path(road["folder"]) == root.resolve() and road["containment"] == "none"
    assert road["agents"] == ["claude_code"] and not road.get("unsandboxed_agreed")
    assert road["checks"] == [] and road["own_tests"] is True  # what it is built with has to be tested
    assert road["priorities"][0]["title"] == "A first version you can try"
    # from here on it is a folder like any other: a run can start from it, and it is one project's
    assert Git(tmp_path / "no-hooks").where(root)[2] == _git(root, "branch", "--show-current")
    assert _code(client.post("/adopt", json={"path": str(root)})) == "openwork.adopt.taken"


@pytest.mark.skipif(os.name != "nt", reason="Windows drops a dot at the end of a name")
def test_the_folder_is_shown_as_it_will_be_called(home: tuple[Daemon, TestClient], under: Path) -> None:
    _, client = home
    found = _made(client, folder=f"{under / 'six-ways'}. .")
    assert found["makes"]["folder"] == str(under / "six-ways")


def test_a_discarded_idea_leaves_nothing_on_the_disk(home: tuple[Daemon, TestClient], tmp_path: Path) -> None:
    daemon, client = home
    b = _made(client)["id"]
    _rest(client, b)
    assert client.delete(f"/buildups/{b}").status_code == 200
    assert not (tmp_path / "home").exists() and daemon.spaces.list() == []


@pytest.mark.parametrize("was_there", [False, True])
def test_when_a_later_step_fails_what_was_made_is_taken_back(
    home: tuple[Daemon, TestClient],
    under: Path,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    was_there: bool,
) -> None:
    daemon, client = home
    root = under / "small-app"
    if was_there:  # an empty folder of theirs is used, and stays
        root.mkdir(parents=True)
    b = _made(client, folder=str(root))["id"]
    rev = _rest(client, b)["rev"]
    seen: list[bool] = []

    def broken(*_: Any) -> None:
        seen.append((root / "README.md").is_file() and (root / ".git").is_dir())
        raise RuntimeError("the roadmap could not be written")

    with monkeypatch.context() as m, pytest.raises(RuntimeError):
        m.setattr(roadmaps, "agree", broken)
        client.post(f"/buildups/{b}/sign", json={"rev": rev})
    assert seen == [True]  # it was made, and it is gone
    assert daemon.spaces.list() == [] and client.get(f"/buildups/{b}").json()["state"] == "ready"
    if was_there:
        assert list(root.iterdir()) == []
    else:
        assert not (tmp_path / "home").exists()
    assert _sign(client, b)["space"]["life"] == "open"  # the same signature again makes both


def test_a_folder_that_cannot_be_made_says_why_and_leaves_nothing(
    home: tuple[Daemon, TestClient], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    b = _made(client)["id"]
    rev = _rest(client, b)["rev"]

    def refuses(self: Git, root: Path, message: str) -> None:
        (root / ".git" / "HEAD").write_text("ref: refs/heads/main", encoding="utf-8")
        raise idea.GitError("no room on the disk")

    monkeypatch.setattr(Git, "begin", refuses)
    refused = client.post(f"/buildups/{b}/sign", json={"rev": rev})
    assert _code(refused) == "openwork.idea.unmade" and "no room on the disk" in refused.json()["reason"]
    assert not (tmp_path / "home").exists() and daemon.spaces.list() == []


def test_what_cannot_be_taken_back_is_said(
    home: tuple[Daemon, TestClient], under: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, client = home
    b, root = _made(client)["id"], under / "small-app"
    rev, real = _rest(client, b)["rev"], idea.delete_tree
    held = [2]  # tries for which another program holds a file in it

    def tries(path: Path) -> bool:
        held[0] -= 1
        return False if held[0] >= 0 else real(path)

    def refuses(self: Git, root: Path, message: str) -> None:
        raise idea.GitError("no room on the disk")

    monkeypatch.setattr(idea, "UNDO_AGAIN_S", (0.0, 0.0))
    monkeypatch.setattr(idea, "delete_tree", tries)
    monkeypatch.setattr(Git, "begin", refuses)
    said = client.post(f"/buildups/{b}/sign", json={"rev": rev})
    assert _code(said) == "openwork.idea.unmade" and not under.exists()  # it let go in time
    held[0] = 99
    said = client.post(f"/buildups/{b}/sign", json={"rev": rev})
    assert _code(said) == "openwork.idea.left" and str(root) in said.json()["reason"]
    assert [p.name for p in root.iterdir()] == [".git"]


@pytest.mark.parametrize("theirs", [".gitignore", ".git"])
def test_what_somebody_put_there_in_the_same_moment_is_neither_written_over_nor_taken_back(
    home: tuple[Daemon, TestClient], under: Path, monkeypatch: pytest.MonkeyPatch, theirs: str
) -> None:
    daemon, client = home
    b, root = _made(client)["id"], under / "small-app"
    rev, look = _rest(client, b)["rev"], idea._new_folder

    def then(*args: Any) -> Path:
        at = look(*args)  # she finds it free, and then it is not
        kept = at / theirs / "config" if theirs == ".git" else at / theirs
        kept.parent.mkdir(parents=True)
        kept.write_text("theirs", encoding="utf-8")
        return at

    monkeypatch.setattr(idea, "_new_folder", then)
    refused = client.post(f"/buildups/{b}/sign", json={"rev": rev})
    assert _code(refused) == "openwork.idea.unmade" and daemon.spaces.list() == []
    assert [str(p.relative_to(root)) for p in root.rglob("*") if p.is_file()] == [
        str(Path(theirs, "config") if theirs == ".git" else Path(theirs))
    ]


def test_an_answer_that_changes_while_the_folder_is_made_stops_the_signature(
    home: tuple[Daemon, TestClient], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    b = _made(client)["id"]
    rev, make = _rest(client, b)["rev"], idea._make

    def slowly(*args: Any) -> Any:
        undo = make(*args)
        _answer(client, b, "autonomy", "written")  # in her other window
        return undo

    with monkeypatch.context() as m:
        m.setattr(idea, "_make", slowly)
        assert client.post(f"/buildups/{b}/sign", json={"rev": rev}).status_code == 409
    assert not (tmp_path / "home").exists() and daemon.spaces.list() == []
    signed = _sign(client, b)
    assert roadmaps.roadmap(daemon, signed["space"]["id"])["autonomy"] == "written"


def test_the_folder_can_be_changed_until_the_signature(home: tuple[Daemon, TestClient], under: Path) -> None:
    _, client = home
    b = _made(client)["id"]
    _rest(client, b)
    first_place = under / "small-app"
    first_place.mkdir(parents=True)
    (first_place / "theirs.txt").write_text("mine", encoding="utf-8")  # put there meanwhile
    stale = client.get(f"/buildups/{b}").json()["rev"]
    assert _code(client.post(f"/buildups/{b}/sign", json={"rev": stale})) == "openwork.idea.there"
    assert [p.name for p in first_place.iterdir()] == ["theirs.txt"]
    moved = _folder(client, b, how="make", name="Six Ways", folder=str(under / "six")).json()
    assert (moved["makes"]["name"], moved["makes"]["folder"]) == ("Six Ways", str(under / "six"))
    assert moved["plan"]["title"] == "Six Ways" and moved["state"] == "ready"
    assert client.post(f"/buildups/{b}/sign", json={"rev": stale}).status_code == 409  # another place now
    kept = _folder(client, b, how="make", name="Six").json()
    assert (kept["makes"]["name"], kept["makes"]["folder"]) == ("Six", str(under / "six"))
    signed = _sign(client, b)
    assert signed["space"]["name"] == "Six" and (under / "six" / "README.md").is_file()
    assert _code(_folder(client, b, how="make", name="Other")) == "openwork.idea.settled"
    assert _code(_folder(client, b, how="none")) == "openwork.idea.settled"


def test_with_no_agent_here_yet_either_may_build(
    home: tuple[Daemon, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    monkeypatch.setattr(facts, "installed_agents", list)
    space = _sign(client, _made(client)["id"])["space"]["id"]
    assert roadmaps.roadmap(daemon, space)["agents"] == ["claude_code", "codex"]


def test_she_never_says_that_it_may_run(home: tuple[Daemon, TestClient]) -> None:
    daemon, client = home
    b = _made(client)["id"]
    refused = _say(client, b, {"question": "consent", "text": "yes, let it run"})[-1]
    assert refused["type"] == "error" and refused["reason_code"]["code"] == "openwork.onboard.consent"
    rest = _rest(client, b)
    assert next(a for a in rest["answers"] if a["question"] == "consent")["values"] == ["not_yet"]
    assert "The program may not run yet: nothing is built" in rest["signature"]["checks"]
    _answer(client, b, "consent", "agree")
    space = _sign(client, b)["space"]["id"]
    assert roadmaps.roadmap(daemon, space)["unsandboxed_agreed"] is True


# --- in a folder that is there, or nowhere ---------------------------------------------------------------


@pytest.fixture
def shop(tmp_path: Path) -> Path:
    root = tmp_path / "shop"
    root.mkdir()
    (root / "README.md").write_text(
        "# Shop\n\nA small web shop for one family business.\n\n- **Take an order**: a basket.\n",
        encoding="utf-8",
    )
    git = Git(tmp_path / "no-hooks")
    git.begin(root, "The shop")
    return root


def test_a_request_with_a_folder_is_that_folders_onboarding_and_leads_it(
    home: tuple[Daemon, TestClient], shop: Path
) -> None:
    daemon, client = home
    wish = "Change our web app so a customer can pay by card"
    found = _start(client, wish)
    assert found["place"]["new"] is False
    b = found["id"]
    assert _code(_folder(client, b, how="have", folder=str(shop / "no"))) == "openwork.adopt.missing"
    chosen = _folder(client, b, how="have", folder=str(shop)).json()
    assert chosen["id"] == b and chosen["adopts"] == chosen["grows"] and "place" not in chosen
    read = _say(client, b)[-2]["buildup"]
    assert read["sentence"] == wish == read["plan"]["request"]
    assert "containment" in [q["id"] for q in read["plan"]["questions"]]  # the folder's own questions
    features = next(q for q in read["plan"]["questions"] if q["id"] == "features")
    assert features["options"][0]["label"] == wish and features["options"][1]["label"] == "Take an order"
    signed = _sign(client, b)
    assert signed["space"]["brief"].startswith(wish)
    assert "own_tests" not in roadmaps.roadmap(daemon, signed["space"]["id"])  # it is asked for its checks
    before = sorted(p.name for p in shop.iterdir())
    assert before == [".git", "README.md"] and _git(shop, "status", "--porcelain") == ""  # nothing written
    again = _start(client, wish)["id"]
    assert _code(_folder(client, again, how="have", folder=str(shop))) == "openwork.adopt.taken"


def test_a_folder_whose_questions_were_discarded_can_be_named_again(
    home: tuple[Daemon, TestClient], shop: Path
) -> None:
    daemon, client = home
    first_one = _start(client)["id"]
    space = _folder(client, first_one, how="have", folder=str(shop)).json()["adopts"]
    again = _start(client)["id"]
    refused = _folder(client, again, how="have", folder=str(shop))
    assert _code(refused) == "openwork.adopt.taken"  # its own questions are open: they go on there
    assert client.delete(f"/buildups/{first_one}").status_code == 200
    taken = _folder(client, again, how="have", folder=str(shop)).json()
    assert taken["adopts"] == taken["grows"] == space  # the empty project it left, not a second one
    _say(client, again)
    assert _sign(client, again)["space"]["id"] == space and len(daemon.spaces.list()) == 1


def test_a_folder_nobody_signed_for_is_not_said_to_be_in_use(
    home: tuple[Daemon, TestClient], shop: Path
) -> None:
    daemon, client = home
    b = _start(client)["id"]
    space = _folder(client, b, how="have", folder=str(shop)).json()["adopts"]
    daemon.memory.add(space, "It is for bread")  # a word said there makes nothing of it
    for found in (daemon.spaces.get(space), daemon.spaces.list()[0]):
        assert found["onboarding"] is True and "empty" not in found and "goals" not in found
    _say(client, b)
    signed = _sign(client, b)["space"]
    assert "onboarding" not in signed and signed["goals"]["done"] == 0


def test_a_model_is_told_what_they_want_done_with_the_folder(shop: Path) -> None:
    from athena.openwork import reader

    repo = reader.read(shop.resolve(), reader.Limits(file_bytes=4096, total_bytes=8192, commits=5))
    plain, wished = adopt._messages(repo, None), adopt._messages(repo, None, "Pay by card")
    assert "What they want:" not in plain[1]["content"] and adopt._WISH not in plain[0]["content"]
    assert wished[1]["content"].startswith("What they want:") and "Pay by card" in wished[1]["content"]
    assert adopt._WISH in wished[0]["content"]


def test_only_planned_is_a_plan_that_promises_nothing_built(
    home: tuple[Daemon, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    _, client = home
    b = _start(client)["id"]
    assert "place" not in _folder(client, b, how="none").json()
    sent: list[str] = []
    real = reading.call_model

    def heard(*args: Any) -> str:
        sent.append(args[3][0]["content"])
        return real(*args)

    monkeypatch.setattr(reading, "call_model", heard)
    planned = _say(client, b)[-2]["buildup"]
    assert planned["plan"]["questions"] and "makes" not in planned and "adopts" not in planned
    assert reading.ONLY_PLAN_HEADING in sent[0] and reading.SOFTWARE_HEADING not in sent[0]


# --- what a model answers --------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "found"),
    [
        ({"software": {"name": " Six  Ways ", "new": True}}, ("Six Ways", True)),
        ({"software": {"name": "Shop", "new": False}}, ("Shop", False)),
        ({"software": {"name": "Shop"}}, ("Shop", True)),
        ({"software": {"name": ""}}, None),
        ({"software": "an app"}, None),
        ({"questions": []}, None),
        ([], None),
    ],
)
def test_what_counts_as_an_answer_that_it_is_software(raw: Any, found: tuple[str, bool] | None) -> None:
    read = plan.software(raw)
    assert (None if read is None else (read.name, read.new)) == found


READ = {
    "reading": "An app that turns one idea into six.",
    "purposes": ["Get past the first idea", "Six starting points"],
    "features": [
        {"name": "Six versions from one idea", "why": "It is what you asked for", "asked": True},
        {"name": "A picture as the idea", "why": "You named it", "asked": True},
        {"name": "Keep what you liked", "why": "Else a good one is gone with the page", "asked": False},
        {"name": "six versions from one IDEA", "why": "twice"},
        {"why": "no name"},
    ],
    "questions": [
        {
            "ask": "How do the six stand on the page?",
            "short": "How it looks",
            "why": "It decides what you see first.",
            "many": False,
            "options": [{"label": "Six cards at once"}, {"label": "One after another", "detail": "Slower"}],
            "suggest": [2],
            "because": "You read each one.",
        },
        {
            "ask": "Who uses it?",
            "short": "Who",
            "why": "It decides the words on it.",
            "many": True,
            "options": [{"label": "You"}, {"label": "Your clients"}, {"label": "Friends"}],
            "suggest": [1, 3, 9],
            "because": "You named both.",
        },
        {"ask": "One option only?", "why": "x", "options": [{"label": "a"}]},
        {
            "ask": "A number for suggest",
            "why": "y",
            "options": [{"label": "a"}, {"label": "b"}],
            "suggest": 2,
        },
        {"ask": "Fourth", "why": "y", "options": [{"label": "a"}, {"label": "b"}]},
        {"ask": "Fifth", "why": "y", "options": [{"label": "a"}, {"label": "b"}]},
    ],
}


class _Engine:
    """A real engine that answers the idea's reading, then drafts the goals, by a fake model."""

    id = "claude_code"
    simulated = False

    def __init__(self, monkeypatch: pytest.MonkeyPatch, *replies: str) -> None:
        self.replies, self.sent, self.tags, self.later = list(replies), [], [], []  # type: ignore[var-annotated]
        monkeypatch.setattr("athena.engine.for_daemon", lambda *a, **k: self)
        for module in (reading, idea, first):
            monkeypatch.setattr(module, "call_model", self.call)
        monkeypatch.setattr(first, "engine_for", lambda *a: self)
        monkeypatch.setattr(first, "RUNNER", self.later.append)

    def call(self, _d: Any, _e: Any, space: str, messages: list[Any], _surface: str, tag: str) -> str:
        assert space == ""  # an idea has no project yet
        self.sent.append(messages)
        self.tags.append(tag)
        return self.replies.pop(0)


SOFTWARE = json.dumps({"reading": "Six versions of an idea.", "software": {"name": "Six Ways", "new": True}})
DRAFT = json.dumps(
    {
        "priorities": [
            {
                "title": "Six versions you can try",
                "why": "It is the heart of it.",
                "goals": [{"title": "Six versions from one idea", "done_when": "It starts and shows six."}],
            },
            {
                "title": "A picture as the idea",
                "why": "You asked for it.",
                "goals": [{"title": "Drop a picture in", "done_when": "A picture gives six versions."}],
            },
        ]
    }
)


def test_her_own_questions_are_asked_and_what_they_settle_reaches_the_folder(
    home: tuple[Daemon, TestClient], under: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    heard: list[dict[str, Any]] = []
    monkeypatch.setattr(daemon.events, "publish", heard.append)
    model = _Engine(monkeypatch, SOFTWARE, json.dumps(READ), DRAFT)
    b = _start(client)["id"]
    _folder(client, b, how="make")
    found = _say(client, b)[-2]["buildup"]
    conforms(found, BuildUp)
    qs = {q["id"]: q for q in found["plan"]["questions"]}
    assert list(qs) == ["purpose", "features", "own1", "own2", "own3", "own4", "autonomy", "consent"]
    assert len(qs) <= found["plan"]["budget"]["ceiling"] <= BUDGET_MAX
    assert all(len(q["ask"]) <= ASK_TEXT_MAX for q in qs.values())
    # what they asked for is ticked, what she would add is only offered
    assert [o["label"] for o in qs["features"]["options"]] == [f["name"] for f in READ["features"][:3]]  # type: ignore[index,index]
    assert qs["features"]["suggest"] == ["f1", "f2"]
    assert (qs["own1"]["kind"], qs["own1"]["suggest"]) == ("choice", ["own1_2"])
    assert (qs["own2"]["kind"], qs["own2"]["suggest"]) == ("multi", ["own2_1", "own2_3"])
    assert qs["own3"]["suggest"] == ["own3_2"]

    _answer(client, b, "purpose", "p1")
    _answer(client, b, "features", "f1", "f2")
    shown = _answer(client, b, "own1", "own1_1")
    assert "Six cards at once" in [p["label"] for p in shown["blueprint"]["parts"]]
    assert model.later == []  # the goals rest on her own questions too
    rest = _rest(client, b)
    assert rest["drafting"] is True and "signature" not in rest and len(model.later) == 1
    heard.clear()
    model.later.pop()()
    assert heard == [{"type": "buildup_changed", "buildup_id": b}]  # no project to name yet
    assert model.tags == ["buildup:plan", "idea:read", "adopt:goals"]
    system, user = (m["content"] for m in model.sent[-1])
    assert system.startswith(first.IDEA_HEADING) and "How it looks: Six cards at once" in user
    assert WISH in json.loads(re.search(r"\{.*\}", user, re.S)[0])["idea"]  # type: ignore[index]

    signed = _sign(client, b)
    assert signed["buildup"]["goals"] == "drafted"
    assert [p["title"] for p in roadmaps.roadmap(daemon, signed["space"]["id"])["priorities"]] == [
        "Six versions you can try",
        "A picture as the idea",
    ]
    text = (under / "six-ways" / "README.md").read_text(encoding="utf-8")
    assert "- How it looks: Six cards at once.\n" in text and "Keep what you liked" not in text
    assert "- **Six versions from one idea**: It is what you asked for\n" in text


def test_goals_the_app_closed_on_are_drafted_again(
    home: tuple[Daemon, TestClient], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    model = _Engine(monkeypatch, SOFTWARE, json.dumps(READ), DRAFT)
    b = _start(client)["id"]
    _folder(client, b, how="make")
    _say(client, b)
    assert _rest(client, b)["drafting"] is True and len(model.later) == 1
    model.later.clear()  # the app closes, and the thread with it
    daemon.store.close()
    later = Daemon.open(tmp_path / "data")
    try:
        assert first.drafting(session.store(later).get(b)) and len(model.later) == 1
        model.later.pop()()
        assert session.view(later, session.store(later).get(b))["goals"] == "drafted"
    finally:
        later.store.close()


def test_a_draft_that_does_not_come_leaves_a_first_version_and_a_piece_per_wish(
    home: tuple[Daemon, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    _, client = home
    model = _Engine(monkeypatch, SOFTWARE, json.dumps({**READ, "questions": []}), "none", "none")
    b = _start(client)["id"]
    _folder(client, b, how="make")
    _say(client, b)
    _rest(client, b)
    model.later.pop()()
    rest = client.get(f"/buildups/{b}").json()
    assert rest["goals"] == "by_rule"
    work = rest["signature"]["work"]
    assert [p["title"] for p in work] == [
        "A first version you can try",
        "Six versions from one idea",
        "A picture as the idea",
    ]
    assert work[1]["goals"][0]["title"] == "Build: Six versions from one idea"


def test_an_unreadable_answer_is_asked_for_once_more_and_then_stops_her(
    home: tuple[Daemon, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    model = _Engine(monkeypatch, SOFTWARE, "no", json.dumps(READ), "no", "still no")
    b = _start(client)["id"]
    assert idea.by_engine(daemon, model, WISH)["purposes"][0] == "Get past the first idea"  # type: ignore[arg-type]
    with pytest.raises(EngineError):
        idea.by_engine(daemon, model, WISH)  # type: ignore[arg-type]
    model.replies = ["no", "still no", json.dumps(READ)]
    _folder(client, b, how="make")
    events = _say(client, b)
    assert events[-1]["type"] == "error" and client.get(f"/buildups/{b}").json()["stopped"]
    assert _say(client, b)[-2]["buildup"]["plan"]  # and she goes on when asked again


# --- the words ------------------------------------------------------------------------------------------


def test_the_window_has_every_fixed_line_an_idea_is_asked_with(home: tuple[Daemon, TestClient]) -> None:
    """The window says these in the reader's language by finding their English (openwork/words.ts)."""
    catalog = Path(__file__).parents[1] / "apps" / "desktop" / "src" / "lumen" / "locale" / "en.openwork.ts"
    known = {
        json.loads(m)
        for m in re.findall(r'"openwork\.onboard\.[\w.]+": ("(?:[^"\\]|\\.)*")', catalog.read_text("utf-8"))
    }
    _, client = home
    found = _made(client)
    built = _rest(client, found["id"])
    shown, picture = built["plan"], built["picture"]
    theirs = {
        o["label"] for q in shown["questions"] if q["id"] in ("features", "purpose") for o in q["options"]
    }
    theirs -= {"Not settled yet: we work it out as we go"}
    lines = [*shown["gates"], *shown["done"], picture["when"], *picture["does"], *picture["behind"][:3]]
    lines += [*picture["decide"], *picture["get"], "You asked for these.", adopt.ASKED, adopt.NAMED]
    lines += [p["label"] for p in shown["parts"] if not re.fullmatch(r"f\d+", p["id"])]
    for q in shown["questions"]:
        lines += [q["short"], q["ask"], q["why"], q["because"]]
        for o in q["options"]:
            lines += [o["label"], *(c["label"] for c in o.get("changes", []))]
    missing = sorted({line for line in lines if line not in known} - theirs)
    assert not missing, missing


def test_a_name_with_line_breaks_stays_one_line_in_the_readme(home: tuple[Daemon, TestClient]) -> None:
    daemon, client = home
    b = _made(client, name="Six\n# \u202eWays")["id"]
    _rest(client, b)
    text = idea.readme(session.store(daemon).get(b))
    assert text.splitlines()[0] == "# Six # Ways"


def test_the_first_commit_is_made_where_git_knows_nobody(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", os.devnull)
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")
    root = tmp_path / "new"
    root.mkdir()
    (root / "README.md").write_text("# New\n", encoding="utf-8")
    Git(tmp_path / "no-hooks").begin(root, "The idea, as it was told")
    assert _git(root, "log", "--format=%an <%ae>") == "Athena <athena@localhost>"
    assert _git(root, "branch", "--show-current") == "main"
