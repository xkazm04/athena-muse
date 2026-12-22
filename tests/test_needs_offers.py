"""The offer each kept golden path gets from the scripted engine, and none for a plain ask
(LIFECYCLE.md §9). The table is the test: a change to what is offered is a change here."""

from __future__ import annotations

import pytest

from athena import turn
from athena.app import Daemon
from athena.buildup import golden
from athena.engine.scripted import ScriptedEngine
from athena.needs import lifecycle, scripted

OFFERS: dict[str, str | None] = {
    "art-direction": "static",
    "onsite-shortlist": "static",
    "sell-flat": "static",
    "bug-triage": "static",
    "db-upgrade": "static",
    "newsletter-topics": "static",
    "month-close": "static",
    "mortgage-papers": "static",
    "insurance-renewal": "static",
    "unpaid-invoices": "static",
    "survey-themes": None,  # a one-off of hours
    "literature-review": "open",  # ongoing, over months
    "product-launch": "static",
    "trade-fair-leads": "static",
    "support-inbox": "static",
    "cafe-stock": "static",
    "staff-rota": "static",
    "job-ad": "static",
    "deposit-dispute": "static",
    "launch-privacy": "static",
    "appointments": "static",
    "claim-appeal": "static",
    "learn-spanish": "open",
    "family-trip": "static",
    "wedding": "static",
    "dinner-plan": "static",
    "community-grant": "static",
    "food-drive": "static",
    "product-video": "static",
}


def _turn(daemon: Daemon, text: str) -> list[dict[str, object]]:
    need = lifecycle.start(daemon, text)["id"]
    return list(turn.run_turn(daemon, ScriptedEngine(), text, need))


def test_the_table_covers_the_paths_the_owner_kept() -> None:
    assert set(OFFERS) == set(scripted.KEPT) and len(scripted.KEPT) == 29
    assert len(scripted.PLAIN) == 6


@pytest.mark.parametrize("path_id", sorted(OFFERS))
def test_a_kept_path_answers_with_parts_asks_and_its_offer(daemon: Daemon, path_id: str) -> None:
    path = golden.by_id(path_id)
    assert path is not None
    events = _turn(daemon, path["request"])
    offers = [e["life"] for e in events if e["type"] == "offer"]
    assert offers == ([OFFERS[path_id]] if OFFERS[path_id] else [])
    kinds = [e["type"] for e in events]
    assert "error" not in kinds and "card" not in kinds
    shown = next(e for e in events if e["type"] == "blocks")["shown"]
    assert shown["blocks"] and shown["dropped"] == 0, shown["reasons"]  # type: ignore[index,call-overload]
    words = "".join(str(e["delta"]) for e in events if e["type"] == "text")
    assert words.startswith("(Simulated)") and path["title"] in words


@pytest.mark.parametrize("ask", sorted(scripted.PLAIN))
def test_a_plain_ask_gets_words_alone(daemon: Daemon, ask: str) -> None:
    events = _turn(daemon, ask)
    kinds = [e["type"] for e in events]
    assert not {"blocks", "shape", "offer", "tool", "card", "error"} & set(kinds)
    assert "".join(str(e["delta"]) for e in events if e["type"] == "text") == scripted.PLAIN[ask]
