"""Each composition of a report is tagged on the ledger with a layout marker that moves only when what the
layout depends on moves. No engine runs here but the report kit's queue."""

from __future__ import annotations

import hashlib
import json
import re

import pytest

from athena.app import Daemon
from athena.errors import ApiError
from athena.report import compose
from report_kit import Fake, answer, block, daemon, project, stat, track

__all__ = ["daemon"]


QUEUE = block("q", "queue", "Tracks waiting", 8, binding={"kind": "track", "filter": {"verdict": None}})
CARDS = block("c", "cards", "For your signature", 4)
LAYOUT = re.compile(r"layout:(asked|shape):([0-9a-f]{12})")


def tags(daemon: Daemon, sid: str) -> list[str]:
    return [r.get("tag", "") for r in reversed(daemon.ledger.page(50, sid)["rows"])]


def composed(daemon: Daemon, sid: str) -> None:
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)


# --- the layout marker -------------------------------------------------------------------------------


def test_a_composition_carries_a_layout_marker_that_only_the_layouts_inputs_move(daemon: Daemon) -> None:
    sid = project(daemon)
    track(daemon, sid, 1)
    composed(daemon, sid)
    track(daemon, sid, 2)  # only records changed
    composed(daemon, sid)
    stat(daemon, sid, "views", 10, "2026-10-02T00:00:00Z")  # a kind gains its first record
    composed(daemon, sid)
    compose.set_pins(daemon, sid, {"pinned": ["q"]})
    composed(daemon, sid)
    daemon.spaces.update(sid, {"brief": "Late-night AI music"})
    composed(daemon, sid)
    found = [LAYOUT.fullmatch(t) for t in tags(daemon, sid)]
    assert all(found) and {m.group(1) for m in found if m} == {"asked"}
    keys = [m.group(2) for m in found if m]
    assert keys[0] == keys[1] and len(set(keys)) == 4


def test_the_shape_trigger_and_a_failed_composition_are_tagged_too(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(compose, "SPAWN", lambda fn: fn())
    sid = project(daemon)
    track(daemon, sid, 1)
    fake = Fake([json.dumps(answer(QUEUE))])
    assert compose.on_records_changed(daemon, lambda: fake, sid, "track", 0, 1)
    with pytest.raises(ApiError):
        compose.compose(daemon, Fake(fail="The composer is down"), sid)
    rows = list(reversed(daemon.ledger.page(10, sid)["rows"]))
    assert [(r["ok"], r["tag"].split(":")[1]) for r in rows] == [(True, "shape"), (False, "asked")]


def test_a_ledger_row_without_a_tag_reads_as_before(daemon: Daemon) -> None:
    row = daemon.ledger.record(
        surface="turn", space_id="", engine="scripted", model="scripted", latency_ms=3, ok=True
    )
    assert "tag" not in row
    tagged = daemon.ledger.record(
        surface="report",
        space_id="",
        engine="scripted",
        model="scripted",
        latency_ms=3,
        ok=True,
        tag="layout:x",
    )
    assert tagged["tag"] == "layout:x"


# --- the question (ADR 0063) ---------------------------------------------------------------------------


def asked(daemon: Daemon, sid: str, question: str) -> None:
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid, question)


def test_the_question_the_person_asks_is_part_of_the_layout_marker(daemon: Daemon) -> None:
    sid = project(daemon)
    track(daemon, sid, 1)
    composed(daemon, sid)
    asked(daemon, sid, "Which tracks wait longest?")
    asked(daemon, sid, "Which tracks wait longest?")  # the same question again over the same inputs
    asked(daemon, sid, "What did views do this week?")
    composed(daemon, sid)
    keys = [m.group(2) for m in map(LAYOUT.fullmatch, tags(daemon, sid)) if m]
    assert len(keys) == 5 and keys[0] == keys[4] and keys[1] == keys[2]
    assert len({keys[0], keys[1], keys[3]}) == 3


def test_a_marker_without_a_question_is_the_one_kept_before(daemon: Daemon) -> None:
    raw = json.dumps(["Night", "A brief", ["stat", "track"], ["track"], ["q"]], ensure_ascii=False)
    kept = hashlib.sha256(raw.encode()).hexdigest()[:12]  # the markers already on the ledger
    assert compose.layout_key("Night", "A brief", ["track", "stat"], {"track": 2}, ["q"]) == kept
    asked_key = compose.layout_key(
        "Night", "A brief", ["track", "stat"], {"track": 2}, ["q"], question="Why?"
    )
    assert asked_key != kept and len(asked_key) == 12
