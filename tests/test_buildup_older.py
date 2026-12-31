"""A build-up answered on pictures, samples, cards and maps, before those questions went (ADR NEXT-up).

`fixtures/buildups_with_pictures.json` is four rows as that version kept them, on the scripted engine: one
for each kind, its questions with their material and its answers with what was done on it."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import older
from athena.contracts import BuildUp, ReusePlaybook
from grown_kit import sign
from shape_kit import conforms

OLD: dict[str, dict[str, Any]] = json.loads(
    (Path(__file__).parent / "fixtures" / "buildups_with_pictures.json").read_text(encoding="utf-8")
)
#: Each such question, whether it takes several values, and its answer as the options read.
SAID = {
    "art-direction": {
        "decide": ("choice", ["pick"]),
        "checks": ("multi", ["silhouette", "bible", "roster"]),
        "size": ("choice", ["icon"]),
    },
    "vat-expenses": {"samples": ("choice", ["s60"]), "threshold": ("choice", ["t90"])},
    "onsite-shortlist": {"criteria": ("multi", ["systems", "code", "collab"])},
    "sell-flat": {"pin": ("choice", ["yes"]), "docs": ("multi", ["photos", "cert"])},
}


def _keep(daemon: Daemon, path: str, **over: Any) -> str:
    """The old row as it lies in the table; answers its id."""
    row = {**OLD[path], **over}
    row.pop("page_space", None)  # the project its page grew in belongs to the computer it came from
    daemon.store.run(
        "INSERT INTO buildups(id, space_id, state, body, created, updated) VALUES (?,?,?,?,?,?)",
        (row["id"], None, row["state"], json.dumps(row), row["created"], row["updated"]),
    )
    return str(row["id"])


def _nothing_left(b: Any) -> None:
    said = json.dumps(b)
    assert '"material"' not in said and '"payload"' not in said


@pytest.mark.parametrize("path", OLD)
def test_an_old_build_up_opens_with_its_answers_in_words_and_goes_on_to_the_signature(
    client: TestClient, daemon: Daemon, path: str
) -> None:
    buildup_id = _keep(daemon, path)
    b: BuildUp = client.get(f"/buildups/{buildup_id}").json()
    conforms(b, BuildUp, path)
    _nothing_left(b)
    asked = {q["id"]: q for q in b["plan"]["questions"]}
    given = {a["question"]: a["values"] for a in b["answers"]}
    for qid, (kind, values) in SAID[path].items():
        q = asked[qid]
        assert (q["kind"], given[qid]) == (kind, values), qid
        assert set(values) <= {o["value"] for o in q["options"] if o["label"]}, qid
        again = client.put(f"/buildups/{buildup_id}/answers/{qid}", json={"values": values})
        assert again.status_code == 200, again.text
    assert [x["id"] for x in client.get("/buildups").json()["buildups"]] == [buildup_id]
    ready = client.post(f"/buildups/{buildup_id}/decide-rest").json()
    assert ready["state"] == "ready"
    space = sign(client, ready)
    assert client.get(f"/spaces/{space}/workspace").status_code == 200
    grown = client.post("/buildups", json={"sentence": "Take it further.", "grows": space}).json()
    assert client.post(f"/buildups/{grown['id']}/say").status_code == 200
    _nothing_left(client.get(f"/buildups/{grown['id']}").json())


def test_a_signed_one_opens_and_its_row_stays_as_it_was(client: TestClient, daemon: Daemon) -> None:
    buildup_id = _keep(daemon, "onsite-shortlist", state="signed")
    before = daemon.store.query("SELECT body FROM buildups WHERE id = ?", (buildup_id,))[0]["body"]
    b = client.get(f"/buildups/{buildup_id}").json()
    assert b["state"] == "signed" and b["answers"][0]["values"] == ["systems", "code", "collab"]
    _nothing_left(b)
    after = daemon.store.query("SELECT body FROM buildups WHERE id = ?", (buildup_id,))[0]["body"]
    assert after == before


def test_a_round_that_was_growing_from_an_old_one_reads_on(daemon: Daemon) -> None:
    old = OLD["sell-flat"]
    row = older.kept({"state": "reading", "answers": [], "earlier": old["plan"], "memory": old["answers"]})
    assert {q["kind"] for q in row["earlier"]["questions"]} <= {"choice", "multi", "scale", "assume"}
    assert [a["question"] for a in row["memory"]] == [a["question"] for a in old["answers"]]
    _nothing_left(row)
    assert older.kept({"state": "reading", "answers": []}) == {"state": "reading", "answers": []}


def test_an_old_playbook_opens_and_can_be_repeated(client: TestClient, daemon: Daemon) -> None:
    """A playbook kept its questions without their material: several answers still read as several."""
    old = OLD["art-direction"]
    plan = old["plan"]
    questions = [{k: v for k, v in q.items() if k != "material"} for q in plan["questions"]]
    answers = [{k: v for k, v in a.items() if k != "payload"} for a in old["answers"]]
    book = {
        **{k: plan[k] for k in ("title", "intake", "archetype", "parts", "gates", "locks")},
        "id": "rpb_old",
        "made": old["created"],
        "made_from": "Three concepts",
        "questions": questions,
        "answers": answers,
        "left_out": [],
        "runs": 0,
    }
    daemon.store.run(
        "INSERT INTO reuse_playbooks(id, title, body, made, runs) VALUES (?,?,?,?,?)",
        (book["id"], book["title"], json.dumps(book), book["made"], 0),
    )
    (listed,) = client.get("/reuse").json()["playbooks"]
    conforms(listed, ReusePlaybook, "art-direction")
    kinds = {q["id"]: q["kind"] for q in listed["questions"]}
    assert (kinds["decide"], kinds["checks"]) == ("choice", "multi")
    made = client.post("/buildups", json={"sentence": plan["request"], "reuses": "rpb_old"})
    assert made.status_code == 201, made.text
    assert client.post(f"/buildups/{made.json()['id']}/say").status_code == 200
