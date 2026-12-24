"""The decisions a delivered project carries (develop/decisions.py): the answers of its signed build-up,
each worded as a decision and the person's to forget; the cards signed or declined and the plan's rules,
which hold whatever is remembered. Forgetting goes the way the exchanges go (`drop` with the revision of
the words, ADR 0058, through `/review` or the one signature at `/develop`), and a forgotten answer is
asked again when the project grows and is no default in its playbook."""

from __future__ import annotations

import copy
from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import rules, scripted
from athena.buildup.reading import KEEP_KEY
from athena.contracts import ROUTES
from test_buildup_routes import draft, put, started

REVIEW = ROUTES["space_review"]
DEVELOP = ROUTES["space_develop"]


@pytest.fixture(autouse=True)
def _written(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """The scripted engine writes the deposit plan; for a grown project it keeps every question but the
    goal (as in test_buildup_routes)."""

    def plan(system: str, sentence: str) -> dict[str, Any]:
        out = draft()
        if "This build-up grows a project" in system:
            out[KEEP_KEY] = [q["id"] for q in out["questions"] if q["id"] != "goal"]
        return copy.deepcopy(out)

    monkeypatch.setattr(scripted, "plan", plan)
    yield


def _card(daemon: Daemon, space: str, card_id: str, state: str, label: str, at: str) -> None:
    daemon.store.run(
        "INSERT INTO cards(id, space_id, action, label, args, state, created, resolved)"
        " VALUES (?,?,?,?,?,?,?,?)",
        (card_id, space, "twin_send", label, "{}", state, at, at),
    )


def delivered(client: TestClient, daemon: Daemon) -> str:
    """The deposit project, built up (the goal, where to read, the rest as suggested), signed and
    delivered, with one card signed and one declined."""
    b = started(client)
    b = put(client, b, "goal", "letter").json()
    b = put(client, b, "read", "mail", "you").json()
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    space = str(client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()["space"]["id"])
    _card(
        daemon,
        space,
        "card_sign00000001",
        "approved",
        "Send the letter to the landlord",
        "2026-03-02T10:00:00Z",
    )
    _card(daemon, space, "card_decl00000002", "declined", "File the claim today", "2026-03-03T10:00:00Z")
    assert client.post(f"/spaces/{space}/phase", json={"phase": "delivered"}).status_code == 200
    return space


def decisions(client: TestClient, space: str) -> dict[str, dict[str, Any]]:
    got = client.get(REVIEW.format(id=space))
    assert got.status_code == 200, got.text
    return {d["id"]: d for d in got.json()["decisions"]}


def test_a_delivered_project_lists_its_decisions_each_worded_as_one(
    client: TestClient, daemon: Daemon
) -> None:
    space = delivered(client, daemon)
    listed = client.get(REVIEW.format(id=space)).json()["decisions"]
    ids = [d["id"] for d in listed]
    # the answers in the plan's order, the newest card first, then the rules (the locks, then the gates)
    assert ids[:3] == ["answer:goal", "answer:read", "answer:send"]
    assert ids[3:5] == ["card:card_decl00000002", "card:card_sign00000001"]
    spec = client.get(f"/spaces/{space}/workspace").json()
    rules_said = [*spec["locks"], *spec["gates"]]
    assert rules_said and [d["label"] for d in listed[5:]] == rules_said and rules.RULE_SEND in rules_said
    assert ids[5:] == [f"rule:{n}" for n in range(len(rules_said))]

    by = {d["id"]: d for d in listed}
    goal, read = by["answer:goal"], by["answer:read"]
    assert (goal["label"], goal["values"], goal["by"]) == ("Goal", ["A letter that asks for it back"], "you")
    # no short name: the question itself; the values as the options read, in the options' order
    assert read["label"] == "Where can I read about it?"
    assert read["values"] == ["What you tell me", "Mail with the landlord"]
    assert by["answer:send"]["by"] == "athena"  # decided by "decide the rest"
    assert not any(d["fixed"] or d["forgotten"] for d in listed[:3])
    card = by["card:card_decl00000002"]
    assert (card["label"], card["state"], card["fixed"]) == ("File the claim today", "declined", True)
    assert all(d["fixed"] and "values" not in d for d in listed[3:])
    assert all(len(d["rev"]) == 16 for d in listed)
    # the develop view reads the same review
    assert client.get(DEVELOP.format(id=space)).json()["review"]["decisions"] == listed


def test_a_project_not_built_up_lists_only_its_signed_cards(client: TestClient, daemon: Daemon) -> None:
    space = str(daemon.spaces.create({"name": "By hand"})["id"])
    _card(daemon, space, "card_sign00000003", "approved", "Reply to Mara", "2026-03-02T10:00:00Z")
    _card(daemon, space, "card_wait00000004", "waiting", "Not yet", "2026-03-02T11:00:00Z")
    assert client.post(f"/spaces/{space}/phase", json={"phase": "delivered"}).status_code == 200
    assert list(decisions(client, space)) == ["card:card_sign00000003"]


def test_forgetting_an_answer_goes_the_way_an_exchange_goes(client: TestClient, daemon: Daemon) -> None:
    space = delivered(client, daemon)
    seen = decisions(client, space)
    read = seen["answer:read"]

    stale = client.post(REVIEW.format(id=space), json={"drop": ["answer:read"]})  # no revision
    assert stale.status_code == 409 and stale.json()["stale"] == ["answer:read"]
    fixed = seen["card:card_sign00000001"]
    refused = client.post(
        REVIEW.format(id=space), json={"drop": [fixed["id"]], "revs": {fixed["id"]: fixed["rev"]}}
    )
    assert refused.status_code == 400 and "signature stays on record" in refused.json()["reason"]
    rule = client.post(
        REVIEW.format(id=space), json={"drop": ["rule:0"], "revs": {"rule:0": seen["rule:0"]["rev"]}}
    )
    assert rule.status_code == 400
    unknown = client.post(
        REVIEW.format(id=space), json={"drop": ["answer:nope"], "revs": {"answer:nope": "x"}}
    )
    assert unknown.status_code == 404
    core = client.post(
        REVIEW.format(id=space), json={"core": ["answer:read"], "revs": {"answer:read": read["rev"]}}
    )
    assert core.status_code == 400
    assert not decisions(client, space)["answer:read"]["forgotten"]  # nothing changed

    done = client.post(
        REVIEW.format(id=space), json={"drop": ["answer:read"], "revs": {"answer:read": read["rev"]}}
    )
    assert done.status_code == 200, done.text
    assert done.json()["dropped"] == ["answer:read"]
    now = {d["id"]: d for d in done.json()["review"]["decisions"]}
    assert now["answer:read"]["forgotten"] and not now["answer:goal"]["forgotten"]
    assert decisions(client, space)["answer:read"]["forgotten"]  # it stays forgotten
    assert client.get(DEVELOP.format(id=space)).json()["rev"]  # the view still reads


def test_an_answer_forgotten_at_delivery_is_asked_again_when_the_project_grows(
    client: TestClient, daemon: Daemon
) -> None:
    space = delivered(client, daemon)
    read = decisions(client, space)["answer:read"]
    assert client.post(
        REVIEW.format(id=space), json={"drop": [read["id"]], "revs": {read["id"]: read["rev"]}}
    )

    grown = started(client, "Now they won't answer my letter.", grows=space)
    carried = {a["question"]: a["source"] for a in grown["answers"]}
    assert carried == {"send": "memory"}  # read is asked afresh; send carries as before


def test_the_signature_forgets_the_answers_it_names_and_the_playbook_has_them_as_no_default(
    client: TestClient, daemon: Daemon
) -> None:
    space = delivered(client, daemon)
    view = client.get(DEVELOP.format(id=space)).json()
    send = {d["id"]: d for d in view["review"]["decisions"]}["answer:send"]
    signed = client.post(
        DEVELOP.format(id=space),
        json={"path": "reuse", "rev": view["rev"], "drop": [send["id"]], "revs": {send["id"]: send["rev"]}},
    )
    assert signed.status_code == 200, signed.text
    answer = signed.json()
    assert answer["kept"]["dropped"] == ["answer:send"]
    assert [a["question"] for a in answer["playbook"]["answers"]] == ["q1", "q2"]  # the playbook's own ids
    after = {d["id"]: d for d in answer["kept"]["review"]["decisions"]}
    assert after["answer:send"]["forgotten"]
