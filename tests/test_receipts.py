"""Action receipts (ADR 0041): every executed outbound action writes exactly one, whoever ran it, with its
outcome in plain words; reads and declines write none; the audit pages newest first across projects
and one project's; erasing a project takes its receipts with it."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from agents_kit import connect, project, tool
from apps_fake import HttpApp
from athena.app import Daemon
from athena.connectors.service import Service
from athena.contracts import RECEIPT_VERSION, ROUTES, Card, Receipt, ReceiptPage
from athena.errors import ApiError
from athena.receipts import ACTING, Receipts
from athena.store import AUDIT_TABLES, Store
from athena.twins import missions
from connectors_kit import BANNED, NOTION_KEY, FakeProvider, conforms, connectors_over
from missions_kit import (
    ASKED,
    FIRST,
    REPLY,
    THEM,
    THREAD,
    MissionEngine,
    MissionWorld,
    live_twin,
    mine,
    theirs,
    use,
)


def receipts(daemon: Daemon, space_id: str | None = None) -> list[Receipt]:
    """Oldest first, which reads as the order things happened."""
    return list(reversed(daemon.receipts.page(space_id, 200)["receipts"]))


def sent(daemon: Daemon, action: str) -> list[Receipt]:
    return [r for r in receipts(daemon) if r["action"] == action]


# --- the gate ----------------------------------------------------------------------------------------


def test_a_signed_card_writes_one_receipt_and_a_declined_one_none(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Mix"})["id"]
    card = daemon.gate.file(space, "propose_brief", {"brief": "Ship the EP"}, "Change the brief")
    declined = daemon.gate.file(space, "propose_brief", {"brief": "Never"}, "Change the brief again")
    assert client.post(f"/decisions/{declined['id']}", json={"verdict": "decline"}).status_code == 200
    assert receipts(daemon) == []
    assert client.post(f"/decisions/{card['id']}", json={"verdict": "approve"}).status_code == 200

    (receipt,) = receipts(daemon)
    conforms(receipt, Receipt)
    assert receipt["id"].startswith("rcp_") and receipt["version"] == RECEIPT_VERSION
    assert (receipt["actor"], receipt["action"], receipt["space_id"]) == ("person", "propose_brief", space)
    assert receipt["card_id"] == card["id"] and receipt["key"] == card["id"]
    assert (receipt["outcome"], receipt["reason"]) == ("ok", "The project's brief is changed.")
    assert receipt["summary"] == "Change the brief" and "lease_id" not in receipt


def test_a_run_that_fails_is_a_failed_receipt_and_signing_again_writes_another(daemon: Daemon) -> None:
    outcomes = iter([ApiError("bad_request", "the app is gone"), RuntimeError("boom"), "Done."])

    def executor(_card: Card) -> str:
        nxt = next(outcomes)
        if isinstance(nxt, Exception):
            raise nxt
        return nxt

    daemon.gate.set_executor(executor)
    card = daemon.gate.file("", "add_app", {"kind": "website", "address": "https://a.example"}, "Add a site")
    for _ in range(2):
        with pytest.raises(ApiError):
            daemon.gate.resolve(card["id"], "approve")
        assert daemon.gate.get(card["id"])["state"] == "waiting"
    daemon.gate.resolve(card["id"], "approve")
    first, second, third = receipts(daemon)
    assert (first["outcome"], first["reason"]) == ("failed", "the app is gone")
    assert (second["outcome"], second["reason"]) == (
        "failed",
        "It could not be done, so nothing changed. Try again.",
    )
    assert (third["outcome"], third["reason"]) == ("ok", "Done.")
    assert {r["key"] for r in (first, second, third)} == {card["id"]}  # one action, tried three times
    assert {r["target"] for r in (first, second, third)} == {"https://a.example"}
    assert daemon.receipts.by_key(card["id"]) == [first, second, third]


# --- twins: automatic sends, signed sends, unknown outcomes -------------------------------------------


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def _start(world: MissionWorld, twin_id: str) -> dict[str, Any]:
    world.threads[THREAD] = [mine("m1", FIRST), theirs("m2", ASKED)]
    r = world.client.post(ROUTES["twin_missions"].format(id=twin_id), json={"thread": THREAD, "goal": "Yes"})
    assert r.status_code == 201, r.text
    return r.json()  # type: ignore[no-any-return]


def test_a_twins_automatic_send_writes_one_twin_receipt_in_its_project(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    space = daemon.twins.row(twin_id)["space_id"]
    # the rehearsal's practice page lines were the twin's writes too, in its project
    practice = sent(daemon, "notion.append_to_page")
    assert practice and {(r["actor"], r["space_id"], r["outcome"]) for r in practice} == {
        ("twin", space, "ok")
    }

    _start(world, twin_id)
    assert len(world.sent) == 1
    (receipt,) = sent(daemon, "gmail.send_mail")
    assert (receipt["actor"], receipt["space_id"], receipt["outcome"]) == ("twin", space, "ok")
    assert receipt["target"] == THEM and "card_id" not in receipt
    assert receipt["summary"] == "Gmail: send mail (Re: Feature on Friday?)"
    assert REPLY not in str(receipt) and not BANNED.search(str(receipt))  # never the body
    # the twin names its send (ADR 0035): the receipt keeps that key, and the message carries it
    assert receipt["key"] and receipt["key"] == world.sent[0]["key"]


def test_a_signed_twin_send_is_one_person_receipt_not_two(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    engine.draft = {**engine.draft, "confidence": 70}  # below the bar: it waits as a card
    _start(world, twin_id)
    assert world.sent == [] and sent(daemon, "gmail.send_mail") == []
    (card,) = world.client.get(ROUTES["cards"], params={"state": "waiting"}).json()["cards"]

    world.send_status = 503  # sent, and nobody heard the answer: it may have gone
    assert world.client.post(f"/decisions/{card['id']}", json={"verdict": "approve"}).status_code == 400
    # not in Sent mail: it only looked, and it still may have gone (ADR 0056)
    assert world.client.post(f"/decisions/{card['id']}", json={"verdict": "approve"}).status_code == 400
    world.send_status = 400
    assert world.client.post(f"/decisions/{card['id']}", json={"verdict": "approve"}).status_code == 400
    world.send_status = 200
    assert world.client.post(f"/decisions/{card['id']}", json={"verdict": "approve"}).status_code == 200

    unknown, looked, failed, went = sent(daemon, "twin_send")
    assert sent(daemon, "gmail.send_mail") == []  # the door noted into the card's one receipt
    assert unknown["outcome"] == "unknown" and "may have gone" in unknown.get("reason", "")
    assert looked["outcome"] == "unknown" and looked.get("reason") == missions.NOT_FOUND_SIGN
    assert failed["outcome"] == "failed" and failed.get("reason", "").startswith("Gmail did not send it")
    assert went["outcome"] == "ok" and went["reason"] == f"Sent to {THEM}."
    # every try is the one send the card names (ADR 0035): the same key on each receipt
    key = daemon.gate.get(card["id"])["args"]["idempotency_key"]
    assert {(r["actor"], r["target"], r["card_id"], r["key"]) for r in (unknown, looked, failed, went)} == {
        ("person", THEM, card["id"], key)
    }


# --- the connector door ------------------------------------------------------------------------------


def _notion(daemon: Daemon, status: int = 200) -> tuple[Service, FakeProvider]:
    """Notion over a fake whose writes answer `status`; writes on, one page allowed."""

    def script(method: str, url: str, headers: Any, body: bytes | None) -> tuple[int, Any]:
        if method == "PATCH":
            return status, {"results": []}
        return 200, {"id": "0123456789abcdef0123456789abcdef", "name": "Studio", "results": []}

    provider = FakeProvider(script=script)
    daemon.connectors = connectors_over(None, provider)
    daemon.connectors.vault.connect_token("notion", NOTION_KEY)
    daemon.connectors.keep_receipts(daemon.receipts)
    daemon.connectors.set_writes("notion", True)
    daemon.connectors.vault.set_allowlist("notion", ["a" * 32])
    return daemon.connectors.service("notion"), provider


def test_a_write_keeps_the_callers_idempotency_key_and_never_sends_it(daemon: Daemon) -> None:
    service, provider = _notion(daemon)
    params = {"page_id": "a" * 32, "text": "a line", "idempotency_key": "mission-1:turn-3"}
    assert service.call("append_to_page", params).ok
    (patch,) = [s for s in provider.seen if s.method == "PATCH"]
    assert b"idempotency_key" not in (patch.body or b"")
    (receipt,) = receipts(daemon)
    assert receipt["key"] == "mission-1:turn-3" and receipt["target"] == "a" * 32
    # outside every choke point: the door's own actor, in core
    assert (receipt["actor"], receipt["space_id"], receipt["action"]) == (
        "athena",
        "",
        "notion.append_to_page",
    )
    assert daemon.receipts.by_key("mission-1:turn-3") == [receipt]


def test_a_refused_or_failed_write_is_failed_an_unanswered_one_unknown_and_a_read_writes_none(
    daemon: Daemon,
) -> None:
    service, _ = _notion(daemon, status=503)
    assert service.call("append_to_page", {"page_id": "a" * 32, "text": "x"}).error == "outcome_unknown"
    assert service.call("append_to_page", {"page_id": "b" * 32, "text": "x"}).error == "validator_failed"
    service.call("search", {"query": "plans"})  # a read: no receipt whatever it answers
    unknown, refused = receipts(daemon)
    assert unknown["outcome"] == "unknown" and "may have gone through" in unknown.get("reason", "")
    assert refused["outcome"] == "failed" and "allow-list" in refused.get("reason", "")
    assert refused["target"] == "b" * 32


def test_who_is_acting_comes_from_the_choke_point(daemon: Daemon) -> None:
    service, _ = _notion(daemon)
    space = daemon.spaces.create({"name": "Mix"})["id"]
    with daemon.receipts.acting("routine", space):
        assert ACTING.get() is not None
        service.call("append_to_page", {"page_id": "a" * 32, "text": "x"})
    assert ACTING.get() is None
    (receipt,) = receipts(daemon)
    assert (receipt["actor"], receipt["space_id"]) == ("routine", space)


# --- agents --------------------------------------------------------------------------------------------


@pytest.fixture
def app() -> Any:
    with HttpApp() as served:
        yield served


def test_an_agents_unattended_call_is_its_receipt_and_a_gated_one_waits_for_the_person(
    client: TestClient, daemon: Daemon, app: HttpApp
) -> None:
    space = project(daemon, app.url)
    made = connect(
        client, space, label="Claude", ceiling={"tools": ["queue__erase"], "max_calls": 1, "minutes": 30}
    )
    lease_id = made["lease"]["id"]
    lease = daemon.mcp.agent(lease_id)
    assert lease is not None and lease.ceiling is not None and lease.ceiling.card_id is not None
    grant = lease.ceiling.card_id
    assert client.post(f"/decisions/{grant}", json={"verdict": "approve"}).status_code == 200
    assert [r["action"] for r in receipts(daemon)] == ["agent_grant"]  # the person signed the limits

    tool(client, made["token"], "queue__look", q="x")  # a read: nothing
    assert len(receipts(daemon)) == 1
    tool(client, made["token"], "queue__erase")  # within the limits: runs, one receipt
    ran = receipts(daemon)[-1]
    assert (ran["actor"], ran["action"], ran["outcome"]) == ("agent:Claude", "app_act", "ok")
    assert (ran["card_id"], ran["lease_id"], ran["space_id"]) == (grant, lease_id, space)
    assert ran["target"] == "Queue: erase" and ran["summary"] == "Claude ran queue__erase without asking"

    filed = tool(client, made["token"], "queue__erase")  # used up: the ordinary card, no receipt yet
    card_id = filed["structuredContent"]["pending"]["card_id"]
    assert len(receipts(daemon)) == 2
    assert client.post(f"/decisions/{card_id}", json={"verdict": "approve"}).status_code == 200
    signed = receipts(daemon)[-1]
    assert (signed["actor"], signed["action"], signed["card_id"]) == ("person", "app_act", card_id)
    assert signed["summary"].startswith("Claude asks:") and signed["target"] == "Queue: erase"


def test_an_ended_agents_lease_is_kept_so_its_receipts_resolve(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    lease_id = connect(client, space, label="Old")["lease"]["id"]
    client.delete(f"/spaces/{space}/agents/{lease_id}")
    daemon.store.run("UPDATE agent_leases SET revoked = '2020-01-01T00:00:00Z' WHERE id = ?", (lease_id,))
    assert client.get(f"/spaces/{space}/agents").json()["agents"] == []
    (row,) = daemon.store.query("SELECT label, revoked FROM agent_leases WHERE id = ?", (lease_id,))
    assert row["label"] == "Old" and row["revoked"] is not None


# --- the audit routes and erase ---------------------------------------------------------------------


def _write(daemon: Daemon, space: str, n: int) -> list[Receipt]:
    return [
        daemon.receipts.write(
            space_id=space, actor="athena", action="x", target=f"t{i}", summary="s", outcome="ok"
        )
        for i in range(n)
    ]


def test_the_audit_pages_newest_first_across_projects_and_for_one(client: TestClient, daemon: Daemon) -> None:
    a = daemon.spaces.create({"name": "A"})["id"]
    b = daemon.spaces.create({"name": "B"})["id"]
    written = _write(daemon, a, 3) + _write(daemon, b, 2) + _write(daemon, "", 1)
    first = client.get(ROUTES["receipts"], params={"limit": 4}).json()
    conforms(first, ReceiptPage)
    assert [r["id"] for r in first["receipts"]] == [r["id"] for r in reversed(written)][:4]
    rest = client.get(ROUTES["receipts"], params={"limit": 4, "before": first["next"]}).json()
    assert [r["id"] for r in rest["receipts"]] == [r["id"] for r in reversed(written)][4:]
    assert "next" not in rest

    one = client.get(ROUTES["space_receipts"].format(id=a)).json()
    assert [r["target"] for r in one["receipts"]] == ["t2", "t1", "t0"] and "next" not in one
    core = client.get(ROUTES["space_receipts"].format(id="core")).json()
    assert [r["space_id"] for r in core["receipts"]] == [""]

    assert client.get(ROUTES["space_receipts"].format(id="spc_nope")).status_code == 404
    assert client.get(ROUTES["receipts"], params={"before": "rcp_gone"}).status_code == 400
    for bad in ("0", "201", "many"):
        assert client.get(ROUTES["receipts"], params={"limit": bad}).status_code == 400


def test_erasing_a_project_takes_its_receipts_and_leaves_the_others(
    client: TestClient, daemon: Daemon
) -> None:
    a = daemon.spaces.create({"name": "A"})["id"]
    b = daemon.spaces.create({"name": "B"})["id"]
    _write(daemon, a, 2)
    kept = _write(daemon, b, 1)
    assert "receipts" in AUDIT_TABLES
    assert client.delete(ROUTES["space"].format(id=a)).status_code == 200
    assert receipts(daemon) == kept


def test_a_receipt_never_holds_more_than_its_short_lines(daemon: Daemon) -> None:
    long = "word " * 200
    out = daemon.receipts.write(
        space_id="", actor="athena", action="x", target=long, summary=long, outcome="failed", reason=long
    )
    assert len(out["target"]) <= 200 and len(out["summary"]) <= 160 and len(out.get("reason", "")) <= 300
    assert receipts(daemon) == [out]


def test_a_store_from_before_receipts_gains_the_table_and_keeps_its_rows(tmp_path: Path) -> None:
    path = tmp_path / "athena.db"
    old = Store(path)
    old.run("DROP TABLE receipts")
    old.run(
        "INSERT INTO cards(id, space_id, action, label, args, state, created) VALUES (?,?,?,?,?,?,?)",
        ("card_old", "", "forget", "Forget it", "{}", "approved", "2026-11-01T00:00:00Z"),
    )
    old.close()
    again = Store(path)
    try:
        assert again.query("SELECT id FROM cards")[0]["id"] == "card_old"
        kept = Receipts(again)
        out = kept.write(space_id="", actor="athena", action="x", target="t", summary="s", outcome="ok")
        assert kept.page(None, 10)["receipts"] == [out]
    finally:
        again.close()
