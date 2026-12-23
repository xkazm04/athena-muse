"""What waits on the person in a project when they come back to it (vision 3.4): waiting cards, a twin's
held drafts, actions that may have happened, requests and promises past due, routines failing or that
missed runs while asleep, each with a plain line and a reference; `build` is pure over what `gather`
read, and the counts ride on the project's summary."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import pending, wake
from athena.app import Daemon
from athena.clock import iso, mint
from athena.contracts import PENDING_MAX, Card, PendingView, Receipt, RecordItem, Routine, SpaceSummary
from athena.pending import Inputs, build
from connectors_kit import conforms
from records_kit import project

NOW = datetime(2026, 12, 21, 9, 0, tzinfo=UTC)


def _card(card_id: str, action: str = "propose_brief", **args: Any) -> Card:
    return {
        "id": card_id,
        "space_id": "spc_a",
        "action": action,  # type: ignore[typeddict-item]
        "label": f"Label of {card_id}",
        "args": args,
        "state": "waiting",
        "created": "2026-12-20T10:00:00Z",
    }


def _receipt(rid: str, key: str, actor: str = "routine", card_id: str | None = None) -> Receipt:
    out: Receipt = {
        "id": rid,
        "version": 1,
        "space_id": "spc_a",
        "at": "2026-12-20T11:00:00Z",
        "actor": actor,
        "action": "gmail.send",
        "target": "ada@example.org",
        "summary": "Send the invoice",
        "key": key,
        "outcome": "unknown",
    }
    if card_id is not None:
        out["card_id"] = card_id
    return out


def _promise(rid: str, due: str, status: str = "open") -> RecordItem:
    body = {"promised_by": "me", "promised_to": "Ada", "what": "the master files", "made_at": "2026-12-01"}
    body |= {"status": status, "source": "a call", "due": due}
    return {
        "id": rid,
        "space_id": "spc_a",
        "kind": "commitment",
        "key": rid,
        "rev": 1,
        "body": body,
        "by": "person",
        "created": "2026-12-01T00:00:00Z",
    }


def _request(rid: str, due: str) -> RecordItem:
    body = {"asked_by": "Ben", "what": "a quote", "received_at": "2026-12-01", "status": "open", "due": due}
    return {
        "id": rid,
        "space_id": "spc_a",
        "kind": "request",
        "key": rid,
        "rev": 1,
        "body": body,
        "by": "person",
        "created": "2026-12-01T00:00:00Z",
    }


def _routine(rid: str, outcome: str | None = None, asleep: int = 0, state: str = "on") -> Routine:
    out: Routine = {
        "id": rid,
        "space_id": "spc_a",
        "kind": "watch",
        "name": f"Routine {rid}",
        "cadence_s": 3600,
        "ceiling_usd": 0.25,
        "state": state,  # type: ignore[typeddict-item]
    }
    if outcome is not None:
        out["last_run"] = {
            "id": "run_1",
            "routine_id": rid,
            "started": "2026-12-21T08:00:00Z",
            "outcome": outcome,  # type: ignore[typeddict-item]
            "found": 0,
            "kept": 0,
            "cards": 0,
            "note": "The page did not load.",
        }
    if asleep:
        out["asleep"] = {"since": "2026-12-20T22:00:00Z", "until": "2026-12-21T07:00:00Z", "why": "slept"}
        out["asleep"]["missed"] = asleep
    return out


# --- the rules, pure -------------------------------------------------------------------------------


def test_each_kind_is_listed_in_order_with_a_plain_line_and_its_reference() -> None:
    inputs = Inputs(
        space_id="spc_a",
        cards=[
            _card("card_brief"),
            _card("card_send", "twin_send", to="ada@example.org", text="The secret words"),
            _card("card_maybe", "twin_send", to="ben@example.org", text="x", pending={"key": "k1"}),
            _card("card_note", "twin_note", where="Outreach log", text="y"),
        ],
        unknown=[
            _receipt("rcp_open", "k_open"),
            _receipt("rcp_settled", "k_settled"),
            _receipt("rcp_card", "card_maybe", actor="person", card_id="card_maybe"),
            _receipt("rcp_twin_done", "k_twin_done", actor="twin"),
            _receipt("rcp_twin_open", "k_twin_open", actor="twin"),
        ],
        settled=frozenset({"k_settled"}),
        open_keys=frozenset({"k_twin_open"}),
        records=[
            _promise("rec_late", "2026-12-18"),
            _promise("rec_today", "2026-12-21T08:00:00Z"),
            _promise("rec_kept", "2026-12-10", status="kept"),
            _promise("rec_future", "2027-01-10"),
            _request("rec_ask", "2026-12-19"),
        ],
        routines=[
            _routine("rtn_bad", "failed"),
            _routine("rtn_fine", "ran"),
            _routine("rtn_paused", "failed", state="paused"),
            _routine("rtn_slept", "ran", asleep=3),
        ],
    )
    got = build(inputs, NOW)
    conforms(got, PendingView)
    assert [(i["kind"], i["ref"]) for i in got["items"]] == [
        ("twin_draft", "card_send"),
        ("twin_draft", "card_maybe"),
        ("twin_draft", "card_note"),
        ("card", "card_brief"),
        ("unknown", "rcp_open"),
        ("unknown", "rcp_twin_open"),
        ("overdue_commitment", "rec_late"),
        ("overdue_commitment", "rec_today"),
        ("overdue_request", "rec_ask"),
        ("routine_failing", "rtn_bad"),
        ("routine_missed", "rtn_slept"),
    ]
    lines = {i["ref"]: i["line"] for i in got["items"]}
    assert lines["card_send"] == "A twin's message to ada@example.org waits for your signature."
    assert "may have gone already" in lines["card_maybe"] and "Sent mail" in lines["card_maybe"]
    assert lines["card_note"] == "A twin's note for Outreach log waits for your signature."
    assert lines["card_brief"] == "Waiting for your signature: Label of card_brief"
    assert lines["rcp_open"].startswith("It may have happened: Send the invoice (ada@example.org).")
    assert (
        lines["rec_late"]
        == "Promise past due: me promised Ada “the master files” by 2026-12-18; 2 days overdue."
    )
    assert lines["rec_today"].endswith("it was due today.")
    assert lines["rec_ask"] == "Request past due: Ben asked for “a quote” by 2026-12-19; 1 day overdue."
    assert lines["rtn_bad"] == "Routine rtn_bad failed on its last run. The page did not load."
    assert lines["rtn_slept"] == "Routine rtn_slept missed 3 runs while Athena was asleep; it caught up once."
    assert not any("secret" in line for line in lines.values())  # never a message's body
    assert got["counts"] == {"total": 11, "cards": 1, "drafts": 3, "unknown": 2, "overdue": 3, "routines": 2}
    assert got["at"] == iso(NOW)


def test_the_list_is_bounded_but_the_counts_are_not() -> None:
    cards = [_card(f"card_{n:03d}") for n in range(PENDING_MAX + 20)]
    got = build(Inputs(space_id="spc_a", cards=cards), NOW)
    assert len(got["items"]) == PENDING_MAX and got["counts"]["total"] == PENDING_MAX + 20


def test_nothing_waiting_is_an_empty_list() -> None:
    got = build(Inputs(space_id=""), NOW)
    assert got["items"] == [] and got["counts"]["total"] == 0


# --- over the daemon -------------------------------------------------------------------------------


def _failed_run(daemon: Daemon, routine_id: str, hours_ago: float = 0.1) -> None:
    at = iso(datetime.now(UTC) - timedelta(hours=hours_ago))
    run = {"id": mint("run_"), "routine_id": routine_id, "started": at, "ended": at, "outcome": "failed"}
    run |= {"found": 0, "kept": 0, "cards": 0, "note": "The inbox page asked to sign in."}
    daemon.routines.write_run(run)  # type: ignore[arg-type]


def test_a_project_says_what_waits_when_the_person_comes_back(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon, ["thread", "request", "commitment"])
    quiet = daemon.spaces.create({"name": "Quiet"})["id"]
    card = daemon.gate.file(space, "add_app", {"origin": "https://example.org"}, "Add example.org")
    maybe = daemon.receipts.write(
        space_id=space,
        actor="athena",
        action="app_act",
        target="Queue",
        summary="Start a render",
        outcome="unknown",
    )
    later = daemon.receipts.write(
        space_id=space,
        actor="routine",
        action="gmail.send",
        target="x",
        summary="s",
        outcome="unknown",
        key="k9",
    )
    daemon.receipts.write(
        space_id=space, actor="routine", action="gmail.send", target="x", summary="s", outcome="ok", key="k9"
    )
    promise = {
        "promised_by": "me",
        "promised_to": "Ada",
        "what": "the stems",
        "made_at": "2026-11-01T00:00:00Z",
    }
    promise |= {"status": "open", "source": "a call", "due": "2026-11-20"}
    kept = daemon.records.put(space, "commitment", promise, "person")
    (inbox,) = [r for r in daemon.routines.ensure_defaults(space) if r["kind"] == "inbox"]
    _failed_run(daemon, inbox["id"], hours_ago=4)  # every 30 minutes: due again before the span began
    now = datetime.now(UTC)
    wake.record(daemon, now - timedelta(hours=3), now, "slept")

    got = client.get(f"/spaces/{space}/pending").json()
    conforms(got, PendingView)
    refs = [(i["kind"], i["ref"]) for i in got["items"]]
    assert refs == [
        ("card", card["id"]),
        ("unknown", maybe["id"]),
        ("overdue_commitment", kept["id"]),
        ("routine_failing", inbox["id"]),
        ("routine_missed", inbox["id"]),
    ]
    assert later["id"] not in {ref for _, ref in refs}  # a later receipt with its key said it went
    summary = client.get(f"/spaces/{space}").json()
    conforms(summary, SpaceSummary)
    assert summary["pending"] == got["counts"] and got["counts"]["total"] == 5
    listed = {s["id"]: s for s in client.get("/spaces").json()["spaces"]}
    assert listed[space]["pending"]["total"] == 5 and "pending" not in listed[quiet]
    assert client.get(f"/spaces/{quiet}/pending").json()["items"] == []
    assert client.get("/spaces/spc_000000000000/pending").status_code == 404


def test_core_has_its_own_and_a_closed_project_no_routines(client: TestClient, daemon: Daemon) -> None:
    core_card = daemon.gate.file("", "forget", {"id": "mem_1"}, "Forget that")
    assert [i["ref"] for i in client.get("/spaces/core/pending").json()["items"]] == [core_card["id"]]
    space = project(daemon, ["thread"])
    (inbox,) = daemon.routines.ensure_defaults(space)
    _failed_run(daemon, inbox["id"])
    assert [i["kind"] for i in pending.view(daemon, space, datetime.now(UTC))["items"]] == ["routine_failing"]
    daemon.spaces.set_phase(space, "delivered")
    daemon.spaces.set_phase(space, "closed")
    assert pending.view(daemon, space, datetime.now(UTC))["items"] == []  # its routines never run again


def test_a_twins_automatic_send_waits_only_while_its_mission_keeps_it_pending(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Outreach"})["id"]
    twin_id = daemon.twins.create(space)
    mission = {"id": "msn_1", "state": "open", "_pending": {"key": "tw_key"}}
    daemon.twins.save("missions", twin_id, space, "msn_1", mission)
    sent = daemon.receipts.write(
        space_id=space,
        actor="twin",
        action="gmail.send",
        target="ada@example.org",
        summary="Reply",
        outcome="unknown",
        key="tw_key",
    )
    assert [i["ref"] for i in pending.view(daemon, space, datetime.now(UTC))["items"]] == [sent["id"]]
    mission.pop("_pending")  # its mission found it in Sent mail
    daemon.twins.save("missions", twin_id, space, "msn_1", mission)
    assert pending.view(daemon, space, datetime.now(UTC))["items"] == []


@pytest.mark.parametrize(
    "tried",
    [{"interrupted": {"at": "2026-12-21T09:00:00Z"}}, {"pending": {"key": "k"}}, {"resend": True}],
)
def test_a_card_whose_action_may_have_happened_says_so(tried: dict[str, Any]) -> None:
    cards = [_card("card_a", "app_act", **tried), _card("card_s", "twin_send", to="ada@example.org", **tried)]
    lines = [i["line"] for i in build(Inputs("spc_a", cards=cards), NOW)["items"]]
    assert all("may have" in line for line in lines), lines
    assert any(line.startswith("It may have happened already") for line in lines)
