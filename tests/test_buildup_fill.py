"""A new project's page fills as the first facts arrive: a signature over no records calls no model, the
first record composes the page with the build-up's own question, and every signed tile has a part that
can fill it over the kinds the project keeps (`report/vocab.py`, ADR NEXT-x)."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import golden
from athena.contracts import BlockKind, RecordKind
from athena.records import actions
from athena.records import kinds as record_kinds
from athena.report import compose, validate, vocab
from test_buildup_routes import Live, draft, started, written

__all__ = ["written"]  # a fixture

ASKED = "Will I get the deposit back?"


@pytest.fixture
def spawned(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[Callable[[], None]]]:
    """A real engine, and the compositions it would start, held back."""
    held: list[Callable[[], None]] = []
    monkeypatch.setattr("athena.engine.for_daemon", lambda *_, **__: Live())
    monkeypatch.setattr(compose, "SPAWN", held.append)
    yield held


@pytest.fixture
def asked(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """What each composition was asked, answered with one count that names another question."""
    prompts: list[str] = []
    part = {"id": "n", "kind": "stat", "title": "Asked", "span": 12, "binding": {"kind": "request"}}

    def answer(*args: Any) -> str:
        prompts.append(args[3][-1]["content"])
        return json.dumps({"question": "What now?", "title": "Deposit", "blocks": [part]})

    monkeypatch.setattr(compose, "call_model", answer)
    return prompts


def sign(client: TestClient, sentence: str = "My landlord kept my deposit.", **more: Any) -> str:
    b = started(client, sentence, **more)
    rev = client.post(f"/buildups/{b['id']}/decide-rest").json()["rev"]
    out = client.post(f"/buildups/{b['id']}/sign", json={"rev": rev})
    assert out.status_code == 200, out.text
    return str(out.json()["space"]["id"])


def record(client: TestClient, space: str, what: str) -> None:
    body = {"asked_by": "me", "what": what, "received_at": "2026-12-23", "status": "open"}
    out = client.post(f"/spaces/{space}/records", json={"kind": "request", "body": body})
    assert out.status_code == 200, out.text


def test_the_first_record_composes_the_page_with_the_build_ups_question(
    client: TestClient,
    written: Callable[[dict[str, Any]], None],
    spawned: list[Callable[[], None]],
    asked: list[str],
) -> None:
    written(draft(title=ASKED))
    space = sign(client)
    assert spawned == []  # nothing is kept yet, so nothing is arranged and no model is called
    record(client, space, "the deposit")
    assert len(spawned) == 1
    spawned.pop()()
    assert f"The owner asks: {ASKED}" in asked[0]
    report = client.get(f"/spaces/{space}/report").json()
    assert report["default"] is False and report["spec"]["question"] == ASKED


def test_arranging_a_waiting_page_keeps_the_question_and_a_later_one_is_hers(
    client: TestClient,
    written: Callable[[dict[str, Any]], None],
    spawned: list[Callable[[], None]],
    asked: list[str],
) -> None:
    written(draft(title=ASKED))
    space = sign(client)
    first = client.post(f"/spaces/{space}/report/compose").json()
    assert first["spec"]["question"] == ASKED
    again = client.post(f"/spaces/{space}/report/compose").json()
    assert again["spec"]["question"] == "What now?" and "The owner asks:" not in asked[-1]


def test_a_growth_of_a_project_with_records_composes_as_it_did(
    client: TestClient,
    written: Callable[[dict[str, Any]], None],
    spawned: list[Callable[[], None]],
    asked: list[str],
) -> None:
    written(draft(title=ASKED))
    space = sign(client)
    record(client, space, "the deposit")
    spawned.clear()
    assert sign(client, "Take it further.", grows=space) == space
    assert len(spawned) == 1
    spawned.pop()()
    assert f"The owner asks: {ASKED}" in asked[-1]


# --- every signed tile has a part ----------------------------------------------------------------------


def _candidates(kind: BlockKind, over: RecordKind) -> dict[str, Any]:
    """The plainest part of `kind` over `over`: a figure is read from readings only, never from the
    days something is overdue."""
    binding: dict[str, Any] = {"kind": over}
    if over == "stat":
        binding.update(filter={"metric": "views"}, field="value")
    config: dict[str, Any] = {}
    if kind == "list":
        config["fields"] = [next(iter(record_kinds.CATALOG[over]["fields"]))]
    if kind == "pipeline":
        config["stages"] = [{"label": "Now", "binding": {"kind": over}}]
    if kind in ("stat", "gauge") and over != "stat":
        binding["agg"] = "count"
        if kind == "gauge":
            config["of"] = {"kind": over}
    return {"id": "p", "kind": kind, "title": "Part", "span": 6, "binding": binding, "config": config}


def _fills(kind: BlockKind, over: RecordKind, kept: list[RecordKind]) -> bool:
    if kind in ("trend", "range", "distribution", "map") and over != "stat":
        return False
    checked = validate.check({"v": 1, "blocks": [_candidates(kind, over)]}, kept)
    return not checked.default


def test_every_tile_of_the_fifty_golden_blueprints_has_a_part_that_fits(
    client: TestClient, daemon: Daemon
) -> None:
    bare: list[str] = []
    for path in golden.paths():
        b = started(client, path["request"])
        rev = client.post(f"/buildups/{b['id']}/decide-rest").json()["rev"]
        out = client.post(f"/buildups/{b['id']}/sign", json={"rev": rev}).json()
        space = out["space"]["id"]
        kept = daemon.records.kinds(space)
        tiles = [p for p in out["workspace"]["blueprint"]["parts"] if p["role"] == "tile"]
        for tile in tiles:
            fits = vocab.GLYPH_FITS[tile.get("glyph", "question")]
            if not any(_fills(k, over, kept) for k in fits for over in kept):
                bare.append(f"{path['id']}: {tile['id']} ({tile.get('glyph')})")
        # nothing is kept for its own sake: a kind beyond the usual ones is one a tile needs
        needed = {vocab.kind_for(t.get("glyph", "question")) for t in tiles}
        assert set(kept) - {"request", "commitment", "file", "stat"} <= needed, path["id"]
        assert daemon.routines.ensure_defaults(space) == [], path["id"]
    assert bare == []


def test_every_drawing_can_be_filled_and_she_can_write_what_fills_it() -> None:
    for glyph, fits in vocab.GLYPH_FITS.items():
        more = vocab.kind_for(glyph)
        kept: list[RecordKind] = ["request", "commitment", *([more] if more else [])]
        assert any(_fills(k, over, kept) for k in fits for over in kept), glyph
    put = actions.TOOLS["record_put"]["function"]["parameters"]["properties"]
    for glyph in vocab.GLYPH_FITS:
        if more := vocab.kind_for(glyph):
            assert more in put["kind"]["enum"] and f"{more}: " in put["body"]["description"], more
    assert " lat, lon" in put["body"]["description"]  # a map draws only readings that name their place
