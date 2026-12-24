"""After delivery (ADR 0081, ADR 0094): the outcome, the develop view and its one signature, and the Reuse
playbooks, over the routes.

The outcome states only what the project holds, each fact with how it was counted, measured or estimated,
and says what it lacks. The view suggests from the build-up's answer, else from the project's history,
unless something still waits. One signature applies the path and the memory calls together or not at
all. Close keeps the decisions and receipts, removes the copies and caches and ends every access; reuse
saves a playbook that holds nothing of the person; a playbook starts a new project from its shape."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import admission
from athena.app import Daemon
from athena.contracts import OUTCOME_FACTS_MAX, ROUTES, BuildUp, WorkspaceSpec
from athena.develop import workspace
from athena.errors import ApiError
from athena.memory import Source
from athena.rulebook import SIGNED

OUTCOME = ROUTES["space_outcome"]
DEVELOP = ROUTES["space_develop"]

#: What the person's project holds that no playbook may carry.
PERSONAL = (
    "Mara Lindqvist",
    "mara.lindqvist@example.com",
    "+420 777 123 456",
    "Okna Novak",
    "Mara wants a date by Friday",
    "invoice-2026-03.pdf",
    "Night Ferry",
)


def _card(daemon: Daemon, space: str, state: str, action: str = "twin_send") -> str:
    card_id = f"card_{state[:4]}{len(daemon.store.query('SELECT id FROM cards')):08d}"
    daemon.store.run(
        "INSERT INTO cards(id, space_id, action, label, args, state, created, resolved)"
        " VALUES (?,?,?,?,?,?,?,?)",
        (
            card_id,
            space,
            action,
            "Reply to Mara Lindqvist",
            "{}",
            state,
            "2026-03-02T10:00:00Z",
            "2026-03-02T10:05:00Z",
        ),
    )
    return card_id


def _receipt(daemon: Daemon, space: str, at: str, summary: str, *, card_id: str | None = None) -> str:
    made = daemon.receipts.make(
        space_id=space,
        actor="person",
        action="twin_send",
        target="mara.lindqvist@example.com",
        summary=summary,
        outcome="ok",
        card_id=card_id,
    )
    made["at"] = at
    daemon.receipts.insert(made)
    return made["id"]


def project(daemon: Daemon, *, deliver: bool = True) -> str:
    """A project with copies from a connected account, its own records, a signed card and its receipts,
    model calls, a fact, a page read and a site: what a delivered project holds."""
    space = daemon.spaces.create({"name": "Window quotes", "brief": "Pick a window fitter"})["id"]
    daemon.store.run("UPDATE spaces SET created = ? WHERE id = ?", ("2026-03-01T09:00:00Z", space))
    daemon.records.set_kinds(space, {"kinds": ["creator", "thread"]})
    for i, name in enumerate(("Mara Lindqvist", "Okna Novak")):
        daemon.records.put(
            space,
            "creator",
            {
                "name": name,
                "channel_url": f"https://fitters.example/{i}",
                "followed": True,
                "emails": ["mara.lindqvist@example.com"],
            },
            "athena",
            {"kind": "connector", "ref": "gmail"},
        )
    daemon.records.put(
        space,
        "thread",
        {
            "key": "quote-1",
            "creator_key": "https://fitters.example/0",
            "channel": "mail_web",
            "last_at": "2026-03-03T10:00:00Z",
            "subject": "Night Ferry quote, call +420 777 123 456",
        },
        "person",
    )
    signed = _card(daemon, space, "approved")
    _card(daemon, space, "declined")
    _receipt(daemon, space, "2026-03-02T10:05:00Z", "Asked Mara for a quote", card_id=signed)
    _receipt(daemon, space, "2026-03-11T16:00:00Z", "Booked the fitter for 2 April")
    daemon.ledger.record(
        surface="turn", space_id=space, engine="claude_api", model="m", latency_ms=90_000, ok=True,
        cost_usd=0.42, cost_estimated=True,
    )  # fmt: skip
    daemon.memory.write_fact(space, "Mara wants a date by Friday", source=Source(by="person"))
    daemon.store.run(
        "INSERT INTO page_reads(space_id, created, app, tool, args, answer) VALUES (?,?,?,?,?,?)",
        (space, "2026-03-02T09:00:00Z", "web", "page_read", "{}", "Okna Novak, +420 777 123 456"),
    )
    daemon.store.run(
        "INSERT INTO files(id, space_id, name, mime, size, sha256, origin, created) VALUES (?,?,?,?,?,?,?,?)",
        (
            "fil_1",
            space,
            "invoice-2026-03.pdf",
            "application/pdf",
            10,
            "00",
            "person",
            "2026-03-02T09:00:00Z",
        ),
    )
    daemon.sites.add(space, "https://fitters.example", "Fitters", "https://fitters.example/", "Quotes")
    if deliver:
        daemon.spaces.set_phase(space, "delivered")
    return space


def view(client: TestClient, space: str) -> dict[str, Any]:
    r = client.get(DEVELOP.format(id=space))
    assert r.status_code == 200, r.text
    return dict(r.json())


def signature(client: TestClient, space: str, path: str, **calls: Any) -> Any:
    rev = view(client, space)["rev"]
    return client.post(DEVELOP.format(id=space), json={"path": path, "rev": rev, **calls})


# --- the outcome ---------------------------------------------------------------------------------------


def test_the_outcome_waits_for_the_delivery(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon, deliver=False)
    for url in (OUTCOME, DEVELOP):
        refused = client.get(url.format(id=space))
        assert refused.status_code == 400 and "deliver the project first" in refused.json()["reason"]
        assert client.get(url.format(id="core")).status_code == 400
        assert client.get(url.format(id="spc_000000000000")).status_code == 404


def test_the_outcome_states_what_the_project_holds_each_fact_with_what_backs_it(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon)
    held = {r["id"] for r in daemon.receipts.page(space, 50)["receipts"]}
    out = client.get(OUTCOME.format(id=space)).json()
    band = [f["label"] for f in out["facts"][:OUTCOME_FACTS_MAX]]
    assert "What it cost" in band  # the cost is never the fact that does not fit
    assert "Records kept" in [f["label"] for f in out["facts"][OUTCOME_FACTS_MAX:]]  # nor is one lost
    for fact in out["facts"]:
        assert fact["basis"], fact  # every number carries its measurement
        assert set(fact["receipts"]) <= held
    cited = {rid for f in out["facts"] for rid in f["receipts"]}
    assert {r["id"] for r in out["receipts"]} == cited
    done = next(f for f in out["facts"] if f["label"] == "Done on your behalf")
    assert done["value"] == "2 done" and len(done["receipts"]) == 2
    decided = next(f for f in out["facts"] if f["label"] == "Decided by you")
    assert decided["value"] == "1 signed, 1 declined" and len(decided["receipts"]) == 1
    took = next(f for f in out["facts"] if f["label"] == "From start to last action")
    assert took["value"] == "10.3 days" and "Measured" in took["basis"]
    assert out["headline"] == "Creators followed: 2"  # the report's answer, not repeated as a fact
    assert out["line"].startswith("Counted now from its creator records. Made on 1 Mar 2026")
    assert all(f["label"] != "Creators followed" for f in out["facts"])
    assert out["simulated"] is True  # its report was composed by the scripted engine tests run on


def test_too_little_history_answers_a_partial_outcome_that_says_what_is_missing(
    client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "Bare"})["id"]
    daemon.spaces.set_phase(space, "delivered")
    out = client.get(OUTCOME.format(id=space)).json()
    assert out["facts"] == [] and out["receipts"] == []
    assert any("No receipts" in m for m in out["missing"])
    assert any("No signed decisions" in m for m in out["missing"])
    assert out["headline"] == "Bare is delivered"
    develop = view(client, space)
    assert develop["reuse"]["runs"] == [] and any("no run to measure" in m for m in develop["missing"])


def _call(daemon: Daemon, space: str, engine: str, **more: Any) -> None:
    daemon.ledger.record(
        surface="turn", space_id=space, engine=engine, model="m", latency_ms=1000, ok=True, **more
    )  # fmt: skip


def _cost_of(client: TestClient, daemon: Daemon, space: str) -> dict[str, Any]:
    daemon.spaces.set_phase(space, "delivered")
    out = client.get(OUTCOME.format(id=space)).json()
    return dict(next(f for f in out["facts"] if f["label"] == "What it cost"))


def test_a_cost_is_an_estimate_and_a_scripted_engine_is_simulated(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Costs"})["id"]
    _call(daemon, space, "claude_api", cost_usd=1.5, cost_estimated=True)
    _call(daemon, space, "scripted", cost_usd=9.0, cost_estimated=True)  # nobody is billed for it
    cost = _cost_of(client, daemon, space)
    assert cost["value"] == "$1.50 billed" and cost["estimate"] is True and "est." in cost["basis"]
    # said by the flag, so a window can label it; it is not missing
    assert client.get(OUTCOME.format(id=space)).json()["simulated"] is True


def test_a_cost_says_billed_plan_use_and_unpriced_apart(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Mixed"})["id"]
    _call(daemon, space, "claude_api", cost_usd=0.5, cost_estimated=True)
    _call(daemon, space, "claude_code", cost_usd=2.0, cost_estimated=True)
    _call(daemon, space, "muse", input_tokens=5, output_tokens=5)  # answered, at a price nobody knows
    daemon.ledger.record(  # failed before any answer: no call was billed
        surface="turn", space_id=space, engine="muse", model="m", latency_ms=1, ok=False
    )
    assert _cost_of(client, daemon, space)["value"] == (
        "$0.50 billed, plan use worth $2.00 at list prices, 1 call with no known price"
    )
    on_a_plan = daemon.spaces.create({"name": "Plan"})["id"]
    _call(daemon, on_a_plan, "codex")
    cost = _cost_of(client, daemon, on_a_plan)
    assert cost["value"] == "Nothing billed, 1 call on your plan" and "estimate" in cost
    assert cost["estimate"] is False and "not billed per call" in cost["basis"]


def test_records_are_counted_as_records_not_revisions(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Kept"})["id"]
    daemon.records.set_kinds(space, {"kinds": ["creator"]})
    row = {
        "creator_key": "https://a.example",
        "name": "Ana",
        "channel": "mail_web",
        "channel_url": "https://a.example",
        "followed": True,
    }
    for followed in (True, False):
        daemon.records.put(space, "creator", row | {"followed": followed}, "person")
    daemon.spaces.set_phase(space, "delivered")
    out = client.get(OUTCOME.format(id=space)).json()
    assert daemon.store.query("SELECT COUNT(*) FROM records WHERE space_id = ?", (space,))[0][0] == 2
    kept = next(f for f in out["facts"] if f["label"] == "Records kept")
    assert kept["value"] == "1 across 1 kind"


# --- the develop view ----------------------------------------------------------------------------------


def test_a_quiet_project_not_built_up_is_suggested_closed_from_its_history(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon)
    v = view(client, space)
    assert v["basis"] == "history" and v["suggest"] == "close" and "read its history" in v["because"]
    assert set(v["why"]) == set(v["signatures"]) == {"grow", "reuse", "close"}
    assert v["rev"] == view(client, space)["rev"]  # the same view reads the same revision
    assert any("copied from connected accounts" in line for line in v["close"]["remove"])
    assert "1 page her browser read, kept as a cache" in v["close"]["remove"]
    assert v["close"]["revoke"] == ["Fitters: her browser's access"]
    goal = {"code": "develop.ask.grow", "values": {}}
    assert v["grow"]["asks"] == [{"id": "goal", "ask": "What is the next round for?", "ask_code": goal}]
    assert [s["state"] for s in v["grow"]["timeline"]][-2:] == ["now", "next"]
    this, nxt = v["reuse"]["runs"]
    assert this["estimate"] is False and nxt["estimate"] is True and "est." in nxt["basis"]
    assert v["reuse"]["unit"].startswith("Days") and this["value"] == 10.3 and nxt["value"] == 9.2


def test_something_still_waiting_keeps_it_going(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    daemon.gate.file(space, "propose_brief", {"brief": "x"}, "Change the brief")
    v = view(client, space)
    assert v["suggest"] == "grow" and "still waits on you" in v["because"]


def test_a_project_built_up_follows_its_answer_about_after_delivery(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon)
    spec = _spec(space)
    undo = workspace.use(lambda _d, sid: spec if sid == space else None, lambda _d, _b: _buildup())
    try:
        v = view(client, space)
        assert v["basis"] == "buildup" and v["suggest"] == "reuse" and v["because"] == "Every month."
        assert v["reuse"]["asks"] == [{"id": "goal", "ask": "Which month?"}]
        assert "Read access to the ledger: read access" not in v["close"]["revoke"]
        assert "Ledger: read access" in v["close"]["revoke"]
        answer = signature(client, space, "reuse").json()
        book = answer["playbook"]
        assert book["intake"] == "calibrate" and book["questions"][0].get("material") is None
        assert book["answers"] == [
            {"question": "goal", "values": ["march"], "source": "you", "at": "2026-03-01T09:00:00Z"}
        ]
        assert all("state" not in p for p in book["parts"])
    finally:
        undo()


def _spec(space: str) -> WorkspaceSpec:
    return {
        "space_id": space,
        "buildup_id": "bld_1",
        "signed": "2026-03-01T09:00:00Z",
        "title": "Monthly receipts",
        "intake": "calibrate",
        "archetype": "pipeline",
        "blueprint": {
            "parts": [{"id": "ledger", "role": "source", "label": "Ledger", "kind": "file", "state": "live"}],
            "links": [],
        },
        "grants": [{"part": "ledger", "label": "Ledger", "kind": "file", "access": "read"}],
        "gates": ["Filing waits for you"],
        "locks": [],
        "develop": {"path": "reuse", "why": "Every month."},
        "carry": [],
        "done": ["Filed"],
    }


def _buildup() -> BuildUp:
    plan: Any = {
        "questions": [
            {
                "id": "goal", "module": "outcome", "kind": "calibrate", "ask": "Which month?", "why": "w",
                "suggest": ["march"], "because": "b", "options": [{"value": "march", "label": "March"}],
                "material": {"items": [{"id": "scan", "label": "Mara Lindqvist's receipt"}]},
            },
            {
                "id": "method", "module": "method", "kind": "choice", "ask": "How?", "why": "w",
                "suggest": ["a"], "because": "b", "options": [{"value": "a", "label": "A"}],
            },
        ]
    }  # fmt: skip
    answer: Any = {
        "question": "goal", "values": ["march"], "source": "you", "at": "2026-03-01T09:00:00Z",
        "note": "Mara Lindqvist said March", "payload": {"marks": [{"item": "scan", "x": 0.1, "y": 0.2}]},
    }  # fmt: skip
    return {"answers": [answer], "plan": plan}  # type: ignore[typeddict-item]


# --- the one signature ---------------------------------------------------------------------------------


def test_a_stale_signature_applies_nothing(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    v = view(client, space)
    fact = v["review"]["items"][0]
    late = {"name": "Late", "channel_url": "https://fitters.example/9", "followed": True}
    # a new copy changes what closing would remove
    daemon.records.put(space, "creator", late, "athena", {"kind": "connector", "ref": "gmail"})
    body = {
        "path": "close",
        "rev": v["rev"],
        "drop": [fact["memory"]["id"]],
        "revs": {fact["memory"]["id"]: fact["rev"]},
    }
    refused = client.post(DEVELOP.format(id=space), json=body)
    assert refused.status_code == 409 and refused.json()["error"] == "review_stale"
    assert daemon.spaces.phase(space) == "delivered"
    assert daemon.memory.page(space, "fact", 10)["total"] == 1
    for bad in ({"path": "away", "rev": 1}, {"path": "grow"}, {"path": "grow", "rev": True}):
        assert client.post(DEVELOP.format(id=space), json=bad).status_code == 400


def test_grow_reopens_the_project_with_the_memory_calls_under_one_signature(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon)
    fact = view(client, space)["review"]["items"][0]
    answer = signature(
        client, space, "grow", drop=[fact["memory"]["id"]], revs={fact["memory"]["id"]: fact["rev"]}
    ).json()
    assert answer["path"] == "grow" and "phase" not in answer["space"]
    assert answer["kept"]["dropped"] == [fact["memory"]["id"]] and "retention" not in answer
    assert daemon.spaces.phase(space) == "active"
    assert daemon.receipts.page(space, 1)["receipts"][0]["action"] == "develop_grow"
    assert client.get(DEVELOP.format(id=space)).status_code == 400  # active again: no develop view


def test_close_keeps_decisions_and_receipts_removes_copies_and_ends_access(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon)
    before = client.get(OUTCOME.format(id=space)).json()
    answer = signature(client, space, "close")
    assert answer.status_code == 200, answer.text
    body = answer.json()
    assert body["space"]["phase"] == "closed"
    assert any("Took 1 site off her browser's list" in line for line in body["retention"]["stopped"])
    origins = {
        r[0] for r in daemon.store.query("SELECT origin_kind FROM records WHERE space_id = ?", (space,))
    }
    assert origins == {"person"}  # the copies from the connected account are gone; the person's record stays
    assert daemon.store.query("SELECT COUNT(*) FROM page_reads WHERE space_id = ?", (space,))[0][0] == 0
    assert daemon.sites.list(space) == []
    assert daemon.store.query("SELECT COUNT(*) FROM cards WHERE space_id = ?", (space,))[0][0] == 2
    assert daemon.store.query("SELECT COUNT(*) FROM files WHERE space_id = ?", (space,))[0][0] == 1
    after = client.get(OUTCOME.format(id=space)).json()
    assert after == before  # the outcome as it stood when it was signed
    v = view(client, space)
    assert v["signed"]["path"] == "close"
    assert v["close"]["revoke"] == ["Fitters: her browser's access"]  # as signed, not what is left now
    assert any("copied from connected accounts" in line for line in v["close"]["remove"])
    with pytest.raises(ApiError) as refused:
        admission.admit(daemon, space, "no turn runs in it")
    assert refused.value.error == "space_closed"
    again = client.post(DEVELOP.format(id=space), json={"path": "grow", "rev": v["rev"]})
    assert again.status_code == 409 and again.json()["error"] == "space_closed"


# --- Reuse ---------------------------------------------------------------------------------------------


@pytest.fixture
def reused(client: TestClient, daemon: Daemon) -> Iterator[tuple[str, dict[str, Any]]]:
    space = project(daemon)
    daemon.spend.set_caps(space, {"month_usd": 20})
    answer = signature(client, space, "reuse")
    assert answer.status_code == 200, answer.text
    yield space, answer.json()


def test_a_playbook_keeps_the_shape_and_nothing_of_the_person(
    reused: tuple[str, dict[str, Any]], daemon: Daemon
) -> None:
    space, answer = reused
    book = answer["playbook"]
    text = json.dumps(book)
    for personal in PERSONAL:
        assert personal not in text, personal
    assert space not in text  # no project's id: the playbook outlives the project
    assert book["kinds"] == ["creator", "thread"] and book["caps"] == {"month_usd": 20}
    assert {p["role"] for p in book["parts"]} >= {"source", "tile", "output"}
    assert any(p["label"] == "Connected accounts" for p in book["parts"])
    assert book["gates"] == [f"{SIGNED['twin_send'][0]}: waits for your signature."]
    assert any("record revision" in line for line in book["left_out"])
    assert answer["space"]["phase"] == "closed"
    assert daemon.receipts.page(space, 1)["receipts"][0]["action"] == "develop_reuse"


def test_playbooks_are_listed_read_started_from_and_deleted(
    reused: tuple[str, dict[str, Any]], client: TestClient, daemon: Daemon
) -> None:
    _, answer = reused
    book = answer["playbook"]
    assert [b["id"] for b in client.get(ROUTES["reuse"]).json()["playbooks"]] == [book["id"]]
    assert client.get(ROUTES["reuse_one"].format(id=book["id"])).json()["title"] == book["title"]
    started = client.post(
        ROUTES["reuse_start"].format(id=book["id"]), json={"sentence": "Quotes for the attic"}
    )
    assert started.status_code == 200, started.text
    run = started.json()
    assert run["space"]["name"] == "Quotes for the attic" and run["space"]["kinds"] == ["creator", "thread"]
    assert run["playbook"]["runs"] == 1
    assert daemon.spend.caps(run["space"]["id"]) == {"month_usd": 20}
    assert daemon.sites.list(run["space"]["id"]) == []  # no access is carried over
    daemon.spaces.set_phase(run["space"]["id"], "delivered")
    v = view(client, run["space"]["id"])
    assert v["suggest"] == "reuse" and book["title"] in v["because"]
    blank = client.post(ROUTES["reuse_start"].format(id=book["id"]))
    assert blank.status_code == 200 and blank.json()["space"]["name"] == "Window quotes"
    assert client.delete(ROUTES["reuse_one"].format(id=book["id"])).json() == {
        "id": book["id"],
        "deleted": True,
    }
    assert client.get(ROUTES["reuse_one"].format(id=book["id"])).status_code == 404
    assert client.delete(ROUTES["reuse_one"].format(id=book["id"])).status_code == 404
    assert client.post(ROUTES["reuse_start"].format(id=book["id"])).status_code == 404


def test_erasing_a_project_leaves_its_playbook_and_takes_its_develop_state(
    reused: tuple[str, dict[str, Any]], client: TestClient, daemon: Daemon
) -> None:
    space, answer = reused
    daemon.spaces.erase(space)
    assert daemon.store.query("SELECT COUNT(*) FROM develop_state WHERE space_id = ?", (space,))[0][0] == 0
    assert client.get(ROUTES["reuse_one"].format(id=answer["playbook"]["id"])).status_code == 200
