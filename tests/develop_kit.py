"""A project that has delivered: its cards, receipts and outcome."""

from __future__ import annotations

from typing import Any

from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES
from athena.memory import Source

OUTCOME = ROUTES["space_outcome"]


DEVELOP = ROUTES["space_develop"]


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
