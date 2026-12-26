"""Think lab over HTTP (ADR NEXT-a, docs/features/think-lab.md): one lab walked from its sentence and taken
back to nothing, over a restart; two windows at once; and a lab as a project, closed, exported and erased."""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.clock import now
from athena.contracts import LAB_WORDS_MAX, ROUTES
from athena.export import bundle
from athena.lab import session, think
from athena.lab.store import Labs
from athena.server import create_app
from conftest import TOKEN
from test_lab_session import FIRST, SENTENCE, area, ask, begun, bring, clashing, option, out, point, reword

#: What a design is, of everything a lab answers.
DESIGN = ("areas", "points", "links", "clashes", "ideas", "out", "order", "look")


@pytest.fixture(autouse=True)
def _nothing_prepared(monkeypatch: pytest.MonkeyPatch) -> None:
    """The questions here are the test's own; what Athena prepares is held in test_lab_think.py."""
    monkeypatch.setattr(think, "_prepare", lambda _daemon, _space_id: None)


def window(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


def path(key: str, **ids: str) -> str:
    return ROUTES[key].format(**ids)


def post(client: TestClient, key: str, body: Any = None, status: int = 200, **ids: str) -> Any:
    r: httpx.Response = client.post(path(key, **ids), json=body)
    assert r.status_code == status, r.text
    return r.json()


def shown(client: TestClient, lab: str) -> dict[str, Any]:
    now: dict[str, Any] = client.get(path("lab", id=lab)).json()
    return {k: now[k] for k in DESIGN if k in now}


@pytest.mark.parametrize("again", [False, True], ids=["one run", "made again before every undo"])
def test_a_lab_walked_and_taken_back_to_nothing(tmp_path: Path, again: bool) -> None:
    """Three answers, one keep, one idea taken; then each undo gives the design before that step."""
    daemon = Daemon.open(tmp_path)
    client = window(daemon)
    made = post(client, "labs", {"sentence": SENTENCE}, 201)
    lab = made["space_id"]
    assert post(client, "lab_think", id=lab) == made and made["doing"] == []
    before: list[tuple[dict[str, Any], str | None]] = []

    def answer(option_id: str) -> dict[str, Any]:
        first = client.get(path("lab", id=lab)).json()["asks"][0]
        before.append((shown(client, lab), first["id"]))
        moved = post(client, "lab_answer", {"ask_id": first["id"], "option_id": option_id}, id=lab)
        assert moved["round"]["source"] == "answer" and moved["lab"]["last"] == moved["round"]
        return moved

    bring(daemon, lab, FIRST)
    answer("both")
    bring(
        daemon,
        lab,
        ask("How many?", option("lots", reword("p_bread", "Eighty loaves."), clashing()), option("few")),
        ask("Salt?", option("yes", point("p_salt", "Salt"), area("a_door", "The door")), option("no")),
    )
    answer("lots")
    drafts = [point("p_smell", "The smell in the street"), point("p_lamp", "A lamp")]
    bell = {"name": "A bell", "text": "It rings.", "changes": [point("p_bell", "A bell"), out("p_bread")]}
    session.add(daemon, lab, "draft", drafts, [bell])
    answer("later")  # the clash the second answer opened, asked before what waited
    before.append((shown(client, lab), None))
    post(client, "lab_keep", {"ids": ["p_smell"], "keep": True}, id=lab)
    before.append((shown(client, lab), None))
    taken = post(client, "lab_idea", {"take": True}, id=lab, idea_id="i_1")
    assert taken["lab"]["rounds"] == 6
    rev = taken["lab"]["rev"]

    for design, question in reversed(before):
        if again:
            daemon.store.close()
            daemon = Daemon.open(tmp_path)
            client = window(daemon)
        back = post(client, "lab_undo", id=lab)
        rev += 1
        assert back["lab"]["rev"] == rev and back["round"]["source"] == "undo"
        # Athena's drafts stand between the second answer and the third: they go with the second
        assert {k: back["lab"][k] for k in DESIGN if k in back["lab"]} == design
        if question is not None:
            assert back["lab"]["asks"][0]["id"] == question
    assert back["lab"]["areas"] == [] and back["lab"]["points"] == [] and "last" not in back["lab"]
    refused = post(client, "lab_undo", status=400, id=lab)
    assert refused["error"] == "bad_request" and refused["reason_code"]["code"] == "lab.nothing_back"
    rounds = client.get(path("lab_rounds", id=lab)).json()["rounds"]
    assert [r["n"] for r in rounds] == list(range(11, 0, -1))
    assert all(r.get("taken_back") for r in rounds if r["source"] != "undo")
    daemon.store.close()


@pytest.mark.parametrize("_", range(3))
def test_two_windows_answer_one_question_at_the_same_moment(tmp_path: Path, _: int) -> None:
    daemon = Daemon.open(tmp_path)
    lab = begun(daemon)
    (salt,) = bring(daemon, lab, ask("Salt?", option("a", point("p_a", "A")), option("b", point("p_b", "B"))))
    gate = threading.Barrier(2)
    came: list[tuple[int, Any]] = []

    def pick(choice: str) -> None:
        client = window(daemon)
        gate.wait()
        r = client.post(path("lab_answer", id=lab), json={"ask_id": salt, "option_id": choice})
        came.append((r.status_code, r.json()))

    both = [threading.Thread(target=pick, args=(c,)) for c in ("a", "b")]
    for t in both:
        t.start()
    for t in both:
        t.join()
    (ok, moved), (gone, refused) = sorted(came, key=lambda c: c[0])
    assert (ok, gone, refused["error"]) == (200, 404, "unknown_ref")
    assert moved["round"]["n"] == 2 and moved["lab"]["rounds"] == 2 and len(moved["lab"]["points"]) == 3
    daemon.store.close()


def test_the_list_counts_what_stands_and_the_last_moved_is_first(client: TestClient, daemon: Daemon) -> None:
    first, second = begun(daemon), begun(daemon, "A garden on a roof")
    daemon.store.run("UPDATE labs SET updated = '2000-01-01T00:00:00Z' WHERE space_id = ?", (second,))
    listed = client.get(path("labs")).json()["labs"]
    assert [x["space_id"] for x in listed] == [first, second]
    assert {k: listed[1][k] for k in ("name", "sentence", "areas", "points")} == {
        "name": "A garden on a roof",
        "sentence": "A garden on a roof",
        "areas": 1,
        "points": 2,
    }


def test_a_second_lab_is_untouched_by_the_first(client: TestClient, daemon: Daemon) -> None:
    first, second = begun(daemon), begun(daemon)
    was = client.get(path("lab", id=second)).json()
    (salt,) = bring(daemon, first, ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")))
    post(client, "lab_answer", {"ask_id": salt, "option_id": "yes"}, 404, id=second)
    post(client, "lab_answer", {"ask_id": salt, "option_id": "yes"}, id=first)
    post(client, "lab_undo", id=first)
    client.delete(f"/spaces/{first}")
    assert client.get(path("lab", id=second)).json() == was
    assert len(client.get(path("lab_rounds", id=second)).json()["rounds"]) == 1


@pytest.mark.parametrize(
    ("key", "body"),
    [
        ("labs", []),
        ("labs", {}),
        ("lab_answer", {"option_id": "yes"}),
        ("lab_answer", {"ask_id": "q_1"}),
        ("lab_answer", {"ask_id": "q_1", "option_id": "yes", "skip": True}),
        ("lab_answer", {"ask_id": "q_1", "skip": "yes"}),
        ("lab_keep", {"ids": [], "keep": True}),
        ("lab_keep", {"ids": ["p_bread"]}),
        ("lab_keep", {"ids": [1], "keep": True}),
        ("lab_idea", {"take": "yes"}),
        ("lab_say", {}),
        ("lab_say", {"text": "  "}),
        ("lab_say", {"text": "x" * (LAB_WORDS_MAX + 1)}),
        ("lab_say", {"text": "No oven.", "about": "p_bread"}),
        ("lab_say", {"text": "No oven.", "ask_id": 1}),
    ],
)
def test_a_body_that_does_not_read_is_refused(
    client: TestClient, daemon: Daemon, key: str, body: Any
) -> None:
    refused = post(client, key, body, 400, id=begun(daemon), idea_id="i_1")
    assert refused["error"] == "bad_request" and refused["reason"]


def test_a_project_that_is_no_lab_has_none(client: TestClient, daemon: Daemon) -> None:
    plain = daemon.spaces.create({"name": "Plain"})["id"]
    for space in (plain, "spc_none"):
        assert client.get(path("lab", id=space)).status_code == 404
        assert client.get(path("lab_rounds", id=space)).status_code == 404
        for key in ("lab_undo", "lab_think", "lab_stop", "lab_say"):
            assert post(client, key, {"text": "No oven."}, 404, id=space)["error"] == "unknown_ref"


def test_a_closed_project_still_reads_and_takes_no_change(client: TestClient, daemon: Daemon) -> None:
    lab = begun(daemon)
    bell = {"name": "A bell", "text": "It rings.", "changes": [point("p_bell", "A bell")]}
    session.add(daemon, lab, "draft", [point("p_lamp", "A lamp")], [bell])
    (salt,) = bring(daemon, lab, ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")))
    for phase in ("delivered", "closed"):
        assert client.post(f"/spaces/{lab}/phase", json={"phase": phase}).status_code == 200
    was = client.get(path("lab", id=lab)).json()
    writes: list[tuple[str, Any]] = [
        ("lab_answer", {"ask_id": salt, "option_id": "yes"}),
        ("lab_answer", {"ask_id": salt, "skip": True}),
        ("lab_keep", {"ids": ["p_lamp"], "keep": True}),
        ("lab_idea", {"take": True}),
        ("lab_undo", None),
        ("lab_think", None),
        ("lab_say", {"text": "No oven."}),
    ]
    for key, body in writes:
        refused = post(client, key, body, 409, id=lab, idea_id="i_1")
        assert refused["error"] == "space_closed", key
        assert refused["reason_code"]["values"]["doing"]["code"] == "refusals.doing.lab"
    assert post(client, "lab_stop", id=lab) == was  # nothing starts, so nothing is refused
    assert client.get(path("lab", id=lab)).json() == was


def test_a_lab_is_stated_exported_and_erased_with_its_project(client: TestClient, daemon: Daemon) -> None:
    lab = session.start(daemon, SENTENCE)["space_id"]
    names = [area("a_oven", "The oven"), point("p_cookie", "A cookie each"), point("p_secret", "A secret")]
    link = {"do": "link", "point": "p_secret", "on": "p_cookie", "why": "It is in the dough."}
    (first,) = bring(daemon, lab, ask("What?", option("all", *names, link), option("no")))
    post(client, "lab_answer", {"ask_id": first, "option_id": "all"}, id=lab)
    kept = Labs(daemon.store).get(lab)

    said = client.get(f"/spaces/{lab}/retention").json()["kept"]
    counted = {line["what_code"]["code"]: line["count"] for line in said}
    assert counted["retention.what.lab"] == counted["retention.what.lab_rounds"] == 1

    data = bundle(daemon.store.db, now=now())
    (row,), (round_,) = data["data"]["labs"], data["data"]["lab_rounds"]
    # a point's id may read like a secret's name: the design leaves whole all the same
    assert row["body"]["design"] == json.loads(json.dumps(kept["design"]))
    assert set(round_["body"]["before"]["points"]) == {"p_cookie", "p_secret"}
    assert not [x for x in data["manifest"]["left_out"] if "lab" in x["what"]]

    assert client.delete(f"/spaces/{lab}").status_code == 200
    assert client.get(path("lab", id=lab)).status_code == 404
    assert daemon.store.query("SELECT * FROM labs") == daemon.store.query("SELECT * FROM lab_rounds") == []
