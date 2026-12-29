"""After the list (ADR 0189): one signature, the reading one after another, its stop, its wait and its undo,
what stays right by itself, and the new folder beside the others. The projects are invented (`many_kit`)."""

from __future__ import annotations

import json
import os
import shutil
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

import many_kit as kit
from athena.app import Daemon
from athena.contracts import Many, ManyPaper, SpaceLooked
from athena.engine import EngineError, TextDelta, Usage
from athena.many import ask, fresh, look, stand
from athena.many import round as rounds
from athena.memory import Source
from athena.partner import looks, sight
from athena.server import create_app
from shape_kit import conforms

pytestmark = pytest.mark.skipif(shutil.which("git") is None, reason="git is not installed")

NOW = time.time()
ANSWER = json.dumps({"stands": "Two chapters stand, the third is begun.", "next": "Write the third chapter."})


class Reader:
    """A model that says what it is told to, and keeps what it was asked."""

    id = "claude_code"
    model = "a-model"
    simulated = False
    cost_estimated = True

    def __init__(self) -> None:
        self.asked: list[list[dict[str, Any]]] = []
        self.says: Any = ANSWER
        self.wait: threading.Event | None = None

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.asked.append(messages)
        if self.wait is not None:
            self.wait.wait(10)
        said = self.says(messages) if callable(self.says) else self.says
        if isinstance(said, Exception):
            raise said
        yield TextDelta(said)
        yield Usage(input_tokens=900, output_tokens=40)


@pytest.fixture
def reader(monkeypatch: pytest.MonkeyPatch) -> Reader:
    one = Reader()
    monkeypatch.setattr(rounds, "engine_for", lambda daemon, space_id: one)
    monkeypatch.setattr(rounds, "RUNNER", lambda work: work())
    return one


@pytest.fixture
def daemon(tmp_path: Path) -> Iterator[Daemon]:
    one = Daemon.open(tmp_path / "data")
    yield one
    one.store.close()


@pytest.fixture
def client(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})


def _repo(root: Path, *commits: tuple[float, str], **files: str) -> Path:
    kit._repo(root, kit.Repo(files or {f"{root.name}.py": "x = 1\n"}, list(commits) or [(3, "start")]), NOW)
    return root


@pytest.fixture
def few(tmp_path: Path) -> Path:
    top = tmp_path / "few"
    _repo(top / "alpha", (2, "a"))
    _repo(top / "beta", (6, "b"))
    _repo(top / "gamma", (90, "c"))
    return top


def _looked(client: TestClient, folder: Path) -> dict[str, Any]:
    client.post("/many", json={"path": str(folder)})
    while (out := client.get("/many").json())["state"] == "looking":
        time.sleep(0.05)
    return out


def _signed(client: TestClient, folder: Path) -> dict[str, Any]:
    _looked(client, folder)
    done = client.post("/many/sign", json={})
    assert done.status_code == 200, done.text
    return client.get("/many").json()


def _act(client: TestClient, act: str, **what: Any) -> dict[str, Any]:
    done = client.post("/many/round", json={"act": act, **what})
    assert done.status_code == 200, done.text
    conforms(done.json(), Many)
    return done.json()


def _spaces(client: TestClient) -> dict[str, dict[str, Any]]:
    return {s["name"]: s for s in client.get("/spaces").json()["spaces"]}


# --- the signature ------------------------------------------------------------------------------------------


def test_the_paper_says_how_many_who_reads_and_where_the_words_go(client: TestClient, few: Path) -> None:
    _looked(client, few)
    paper = client.get("/many/paper").json()
    conforms(paper, ManyPaper)
    assert (paper["n"], paper["calls"], paper["folder"]) == (2, 2, str(few))
    assert paper["tokens"] == 2 * rounds.TOKENS_EACH


def test_after_the_signature_each_is_a_project_that_was_read(
    client: TestClient, few: Path, reader: Reader
) -> None:
    out = _signed(client, few)
    conforms(out, Many)
    assert out["round"] == {"state": "done", "n": 2, "done": 2, "undo": 2}
    spaces = _spaces(client)
    assert set(spaces) == {"Alpha", "Beta"}
    alpha = spaces["Alpha"]
    conforms(alpha["looked"], SpaceLooked)
    assert alpha["looked"]["stands"] == "Two chapters stand, the third is begun."
    assert alpha["looked"]["next"] == "Write the third chapter."
    assert alpha["used"] == alpha["looked"]["last"] and "empty" not in alpha
    assert [m[1]["content"].split("'")[1] for m in reader.asked] == ["Alpha", "Beta"]  # the liveliest first
    names = {p["name"]: p.get("space_id") for p in out["projects"]}
    assert names["Alpha"] == alpha["id"] and names["Gamma"] is None


def test_nothing_that_works_starts_from_the_signature(
    client: TestClient, daemon: Daemon, few: Path, reader: Reader
) -> None:
    _signed(client, few)
    for space in _spaces(client).values():
        assert "life" not in space and "onboarding" not in space and "goals" not in space
    for table in ("open_projects", "agent_runs", "routines", "buildups", "pages"):
        assert daemon.store.query(f"SELECT COUNT(*) AS n FROM {table}")[0]["n"] == 0, table


def test_nothing_ticked_is_nothing_signed(client: TestClient, few: Path) -> None:
    list_ = _looked(client, few)
    ids = [p["id"] for p in list_["projects"]]
    client.post("/many/change", json={"act": "tick", "ids": ids, "ticked": False})
    refused = client.post("/many/sign", json={})
    assert refused.status_code == 400 and refused.json()["reason_code"]["code"] == "many.none"


def test_work_in_one_of_them_is_asked_for_in_that_same_project(
    client: TestClient, few: Path, reader: Reader
) -> None:
    _signed(client, few)
    alpha = _spaces(client)["Alpha"]
    begun = client.post("/adopt", json={"path": str(few / "alpha")})
    assert begun.json()["space_id"] == alpha["id"]
    assert _spaces(client)["Alpha"]["onboarding"] is True


# --- what is sent -------------------------------------------------------------------------------------------


def test_no_key_and_no_order_of_a_folder_reaches_the_model_or_the_disk(
    client: TestClient, tmp_path: Path, reader: Reader, caplog: pytest.LogCaptureFixture
) -> None:
    top = kit.build(tmp_path / "many", now=NOW, files=0)
    reader.says = lambda m: json.dumps({"stands": f"Its key is {kit.PLANTED}", "next": f"See {kit.PLANTED}"})
    list_ = _looked(client, top)
    client.post(
        "/many/change", json={"act": "tick", "ids": [p["id"] for p in list_["projects"]], "ticked": True}
    )
    client.post("/many/sign", json={})
    sent = json.dumps(reader.asked, ensure_ascii=False)
    assert len(reader.asked) > 30 and kit.PLANTED not in sent and "beach" not in sent
    order = next(m for m in reader.asked if kit.INJECTED in m[1]["content"])
    before, _, inside = order[1]["content"].partition("<<<folder:")
    assert kit.INJECTED in inside and kit.INJECTED not in before + order[0]["content"]
    assert kit.PLANTED not in json.dumps(client.get("/spaces").json()) + caplog.text
    for path in (tmp_path / "data").rglob("*"):
        if path.is_file():
            assert kit.PLANTED.encode() not in path.read_bytes(), os.path.basename(path)


def test_not_a_byte_of_a_folder_changes_from_the_signature_to_the_undo(
    client: TestClient, few: Path, reader: Reader
) -> None:
    kit.git(few / "alpha", "status")
    before = kit.snapshot(few)
    _signed(client, few)
    client.app.state  # noqa: B018 - the app is up
    client.post("/many/fresh", json={})
    time.sleep(1)
    client.delete(f"/spaces/{_spaces(client)['Beta']['id']}")
    _act(client, "undo")
    assert kit.snapshot(few) == before


@pytest.mark.parametrize(
    ("said", "read"),
    [
        ('```json\n{"stands": "It is **done**.", "next": ""}\n```', ("It is done.", "")),
        ('{"stands": "The repository has 3 uncommitted files.", "next": "Commit them."}',
         ("The folder has 3 unsaved files.", "Save them.")),
        ('{"stands": "Ready.", "next": "Go to https://x.invalid/a now."}', ("Ready.", "Go to now.")),
        ('{"next": "Write."}', None),
        ("I cannot tell.", None),
    ],
)  # fmt: skip
def test_an_answer_is_two_sentences_in_words_anybody_understands(said: str, read: Any) -> None:
    assert ask.read(said) == read


# --- the reading -------------------------------------------------------------------------------------------


def test_one_that_cannot_be_read_says_why_and_is_read_again_when_asked(
    client: TestClient, few: Path, reader: Reader
) -> None:
    reader.says = lambda m: "no idea" if "Alpha" in m[1]["content"] else ANSWER
    out = _signed(client, few)
    alpha = _spaces(client)["Alpha"]
    assert out["round"]["state"] == "done" and alpha["looked"]["state"] == "cannot"
    assert alpha["looked"]["reason"]["code"] == "many.unread"
    assert len(reader.asked) == 3  # once more for the one that said nothing
    reader.says = ANSWER
    _act(client, "again", space_id=alpha["id"])
    assert _spaces(client)["Alpha"]["looked"]["state"] == "read"


def test_an_engine_that_refuses_twice_stops_the_round_with_its_reason(
    client: TestClient, few: Path, reader: Reader
) -> None:
    reader.says = EngineError("You are signed out of Claude Code.")
    out = _signed(client, few)["round"]
    assert (out["state"], out["done"]) == ("stopped", 0)
    assert out["reason"]["values"]["reason"] == "You are signed out of Claude Code."
    assert {s["looked"]["state"] for s in _spaces(client).values()} == {"waiting"}
    reader.says = ANSWER
    assert _act(client, "go")["round"]["state"] == "done"


def test_a_round_that_was_stopped_goes_on_where_it_was(
    client: TestClient, few: Path, reader: Reader, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(rounds, "RUNNER", rounds._thread)
    reader.wait = threading.Event()
    _looked(client, few)
    client.post("/many/sign", json={})
    for _ in range(100):
        if reader.asked:
            break
        time.sleep(0.02)
    assert client.get("/many").json()["round"]["now"] == "Alpha"
    assert _act(client, "stop")["round"]["state"] == "stopped"
    reader.wait.set()
    time.sleep(0.3)
    assert client.get("/many").json()["round"]["done"] == 0  # what came after the stop is not used
    reader.wait = None
    monkeypatch.setattr(rounds, "RUNNER", lambda work: work())
    assert _act(client, "go")["round"] == {"state": "done", "n": 2, "done": 2, "undo": 2}


def test_a_full_plan_holds_her_until_there_is_room(
    client: TestClient, daemon: Daemon, few: Path, reader: Reader, monkeypatch: pytest.MonkeyPatch
) -> None:
    holds = [{"until": "2026-12-30T10:00:00Z"}, {"until": "2026-12-30T10:00:00Z"}]
    seen: list[dict[str, Any]] = []

    def hold(self: rounds.Round) -> Any:
        if not holds:
            return None
        seen.append(client.get("/many").json()["round"] if len(holds) == 1 else {})
        return holds.pop()

    monkeypatch.setattr(rounds, "HELD_EVERY_S", 0.01)
    monkeypatch.setattr(rounds.Round, "_hold", hold)
    out = _signed(client, few)["round"]
    assert (seen[1]["state"], seen[1]["until"]) == ("held", "2026-12-30T10:00:00Z")
    assert out["state"] == "done" and "until" not in out and "reason" not in out


def test_words_go_to_nobody_who_was_not_signed_for(
    client: TestClient, few: Path, reader: Reader, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Signed while they stayed here; the engine of Settings is one in the cloud by the time she goes on."""
    monkeypatch.setattr(rounds.Round, "_to", lambda self: "")
    _signed(client, few)
    alpha = _spaces(client)["Alpha"]["id"]
    asked = len(reader.asked)
    monkeypatch.setattr(rounds.Round, "_to", lambda self: "Anthropic")
    out = _act(client, "again", space_id=alpha)["round"]
    assert out["state"] == "stopped" and out["reason"]["values"] == {"provider": "Anthropic"}
    assert len(reader.asked) == asked
    assert _act(client, "go")["round"]["state"] == "done"
    assert len(reader.asked) == asked + 1


def test_what_ran_when_she_was_closed_goes_on_with_the_next_start(
    tmp_path: Path, few: Path, reader: Reader, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(rounds, "RUNNER", lambda work: None)  # she is closed before a call was made
    first = Daemon.open(tmp_path / "data2")
    here = TestClient(create_app(first, token="t"), headers={"Authorization": "Bearer t"})
    assert _signed(here, few)["round"]["state"] == "running"
    first.store.close()
    monkeypatch.setattr(rounds, "RUNNER", lambda work: work())
    second = Daemon.open(tmp_path / "data2")
    monkeypatch.setenv("ATHENA_TWIN_POLL", "0")
    with TestClient(create_app(second, token="t"), headers={"Authorization": "Bearer t"}) as there:
        assert there.get("/many").json()["round"]["state"] == "done"
    second.store.close()


# --- taken back --------------------------------------------------------------------------------------------


def test_all_of_it_is_taken_back_in_one_press_but_what_was_used(
    client: TestClient, daemon: Daemon, few: Path, reader: Reader
) -> None:
    before = _looked(client, few)
    client.post("/many/sign", json={})
    assert _act(client, "undo")["projects"] == before["projects"]
    assert _spaces(client) == {} and "round" not in client.get("/many").json()
    client.post("/many/sign", json={})
    kept = _spaces(client)["Beta"]["id"]
    client.post(f"/spaces/{kept}/memory", json={"text": "The baker opens at six."})
    out = _act(client, "undo")
    assert set(_spaces(client)) == {"Beta"} and "undo" not in out["round"]


def test_the_day_after_it_is_not_offered(client: TestClient, few: Path, reader: Reader) -> None:
    _signed(client, few)
    with pytest.MonkeyPatch.context() as later:
        later.setattr(rounds, "_today", lambda at=None: "2099-01-01")
        assert "undo" not in client.get("/many").json()["round"]


def test_one_alone_leaves_without_a_trace(
    client: TestClient, daemon: Daemon, few: Path, reader: Reader
) -> None:
    _signed(client, few)
    client.delete(f"/spaces/{_spaces(client)['Beta']['id']}")
    assert [r["folder"] for r in daemon.store.query("SELECT folder FROM many_projects")] == [
        str(few / "alpha")
    ]
    row = next(p for p in client.get("/many").json()["projects"] if p["name"] == "Beta")
    assert row["ticked"] is False and "space_id" not in row  # nor does it come back with the next signature


# --- it stays right ----------------------------------------------------------------------------------------


def _again(client: TestClient) -> None:
    client.app.state.many.fresh.now()  # type: ignore[attr-defined]


def test_what_wakes_and_what_falls_asleep_moves_by_itself(
    client: TestClient, few: Path, reader: Reader, monkeypatch: pytest.MonkeyPatch
) -> None:
    list_ = _looked(client, few)
    client.post(
        "/many/change", json={"act": "tick", "ids": [p["id"] for p in list_["projects"]], "ticked": True}
    )
    client.post("/many/sign", json={})
    (few / "gamma" / "new.txt").write_text("a new page", encoding="utf-8")
    asked = len(reader.asked)
    _again(client)
    gamma = _spaces(client)["Gamma"]["looked"]
    assert (gamma["group"], gamma["unsaved"]) == ("going", 1) and gamma["stands"]
    assert gamma["last"] > gamma["read"][:10]
    real = time.time
    monkeypatch.setattr(fresh.time, "time", lambda: real() + 60 * kit.DAY)
    _again(client)
    assert {s["looked"]["group"] for s in _spaces(client).values()} == {"asleep"}
    assert len(reader.asked) == asked  # no model was asked


@pytest.mark.parametrize(
    ("group", "said", "last", "now"),
    [
        ("going", 1, 100, ("going", "you")),
        ("going", 50, 100, ("asleep", "dates")),
        ("asleep", 5, 9, ("asleep", "you")),
        ("asleep", 5, 2, ("going", "dates")),
        ("done", 5, 2, ("going", "dates")),
    ],
)
def test_the_persons_word_stands_until_the_folder_says_otherwise(
    group: str, said: int, last: int, now: tuple[str, str]
) -> None:
    was = {"by": "you", "group": group, "said": look._iso(NOW - said * kit.DAY)}
    at = NOW - last * kit.DAY
    in_group, by = look.group_of(at, NOW, "")
    assert fresh.group_now(was, {"last": look._iso(at), "group": in_group, "by": by}, NOW) == now


def test_a_folder_that_is_gone_says_so_and_comes_back(client: TestClient, few: Path, reader: Reader) -> None:
    _signed(client, few)
    (few / "alpha").rename(few.parent / "elsewhere")
    _again(client)
    looked = _spaces(client)["Alpha"]["looked"]
    assert looked["gone"] is True and looked["stands"]  # what she knew stands on
    (few.parent / "elsewhere").rename(few / "alpha")
    _again(client)
    assert "gone" not in _spaces(client)["Alpha"]["looked"]


def test_the_window_asks_often_and_the_folders_are_looked_at_once(
    client: TestClient, few: Path, reader: Reader, monkeypatch: pytest.MonkeyPatch
) -> None:
    looks: list[int] = []
    monkeypatch.setattr(fresh.Fresh, "now", lambda self: looks.append(1))
    client.post("/many/fresh", json={})
    assert looks == []  # nothing was signed for
    _signed(client, few)
    for _ in range(3):
        client.post("/many/fresh", json={})
    time.sleep(0.1)
    assert looks == [1]


# --- a new one beside the others ----------------------------------------------------------------------------


def test_a_new_folder_is_offered_once_and_never_again_when_declined(
    client: TestClient, few: Path, reader: Reader
) -> None:
    _signed(client, few)
    (few / "empty").mkdir()
    _repo(few / "delta", (1, "d"))
    _again(client)
    offer = client.get("/many").json()["round"]["offer"]
    assert offer == [{"folder": "delta", "name": "Delta"}]  # not Gamma, which the person had left unticked
    assert "offer" not in _act(client, "decline", folder="delta")["round"]
    _again(client)
    assert "offer" not in client.get("/many").json()["round"]
    _repo(few / "empty" / "x", (1, "e"))  # it was empty and is something now
    _again(client)
    (one,) = client.get("/many").json()["round"]["offer"]
    out = _act(client, "accept", folder=one["folder"])
    assert out["round"]["n"] == 3 and len(_spaces(client)) == 3
    assert all(s["looked"]["state"] == "read" for s in _spaces(client).values())


def test_a_row_can_be_changed_while_a_model_thinks(client: TestClient, daemon: Daemon, few: Path) -> None:
    assert stand.change(daemon, "space_none", {"state": "read"}) is False


# --- in the talk ---------------------------------------------------------------------------------------


def test_she_answers_over_all_of_them_and_the_turn_knows_what_it_read(
    client: TestClient, daemon: Daemon, few: Path, reader: Reader
) -> None:
    client.post("/spaces", json={"name": "Garden"})
    asker = Source(turn_id="turn_1")
    alone = looks.act(daemon, "all_projects", {}, asker)
    assert alone.read is None and "- Garden:" in alone.result  # nothing of any folder
    _signed(client, few)
    told = looks.act(daemon, "all_projects", {}, asker)
    assert told.read == "your project folders"
    own, _, theirs = told.result.partition("<<<folders:")
    assert "Garden" in own and "Alpha" not in own
    assert "- Alpha: going on; last changed" in theirs and "next: Write the third chapter." in theirs
    assert "done " not in theirs


def test_what_was_done_in_the_last_days_comes_from_the_folders_where_it_was(
    client: TestClient, daemon: Daemon, few: Path, reader: Reader
) -> None:
    _signed(client, few)
    week = looks.act(daemon, "all_projects", {"days": 4}, Source(turn_id="turn_1")).result
    assert week.count("\n  done ") == 1 and week.index("Alpha") < week.index("  done ")
    many = looks.act(daemon, "all_projects", {"days": 10**9}, Source(turn_id="turn_1")).result
    assert many.count("  done ") == 2


def test_her_instructions_hold_no_word_a_model_wrote_of_a_folder(
    client: TestClient, daemon: Daemon, few: Path, reader: Reader
) -> None:
    _signed(client, few)
    said = sight.section(daemon, {"kind": "projects"})
    assert "Alpha: going on" in said and "all_projects says where each stands" in said
    alpha = _spaces(client)["Alpha"]["id"]
    for words in (said, sight.section(daemon, {"kind": "project", "space_id": alpha})):
        assert "chapter" not in words
