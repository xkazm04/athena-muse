"""What a reused report layout saves: each composition is tagged on the ledger with a layout marker, and a
savings replay sets three ways of keeping the layout (compose every time, reuse it when only records
changed, a fixed default) over the project's recorded record changes. Simulated: nothing is composed;
tokens are est. from the prompts, the render is measured on the run, a composition's time on the
ledger. No engine runs here but the report kit's queue."""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES, RecordKind, ReportSavings
from athena.errors import ApiError
from athena.replay import __main__ as cli
from athena.replay import savings
from athena.report import compose
from connectors_kit import conforms
from report_kit import Fake, answer, block, project, put, stat, track, use_sql_records

QUEUE = block("q", "queue", "Tracks waiting", 8, binding={"kind": "track", "filter": {"verdict": None}})
CARDS = block("c", "cards", "For your signature", 4)
LAYOUT = re.compile(r"layout:(asked|shape):([0-9a-f]{12})")


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = use_sql_records(Daemon.open(None))
    yield d
    d.store.close()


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


# --- the savings replay ---------------------------------------------------------------------------------


def history(daemon: Daemon) -> str:
    """Six record changes, oldest first; two give a kind its first record: track 1 and the first stat."""
    sid = project(daemon)
    for i in range(1, 4):
        track(daemon, sid, i)  # recorded on 2 to 4 October
    for day, value in ((5, 10), (6, 20)):
        at = f"2026-10-0{day}T12:00:00Z"
        put(daemon, sid, "stat", f"views@{at}", {"metric": "views", "value": value, "measured_at": at}, at)
    track(daemon, sid, 8)  # 9 October
    return sid


def test_three_arms_replay_the_record_changes_with_estimated_tokens(daemon: Daemon) -> None:
    sid = history(daemon)
    found = savings.savings(daemon, sid)
    conforms(found, ReportSavings)
    assert (found["simulated"], found["tokens_estimated"], found["changes"], found["shapes"]) == (
        True,
        True,
        6,
        2,
    )
    assert found["render_ms"] >= 1 and "compose_ms" not in found and found["past_compositions"] == 0
    every, reuse, fixed = found["arms"]
    assert [a["arm"] for a in found["arms"]] == ["every", "reuse", "fixed"]
    assert (every["compositions"], reuse["compositions"], fixed["compositions"]) == (6, 2, 0)
    assert (every["waits"], reuse["waits"], fixed["waits"]) == (6, 2, 0)
    assert every["input_tokens"] > reuse["input_tokens"] > 0 == fixed["input_tokens"]
    assert every["output_tokens"] == 3 * reuse["output_tokens"] > 0
    # no composition has been timed yet: only the arm that never waits on one has a time to a view
    assert "to_view_p50_ms" not in every and "to_view_p50_ms" not in reuse
    assert (
        fixed["to_view_p50_ms"] == found["render_ms"] and fixed["to_view_total_ms"] == 6 * found["render_ms"]
    )


def test_past_compositions_time_the_wait_and_show_what_a_reused_layout_would_have_spared(
    daemon: Daemon,
) -> None:
    sid = history(daemon)
    first = savings.savings(daemon, sid)
    for key in ("aaaaaaaaaaaa", "aaaaaaaaaaaa", "bbbbbbbbbbbb"):  # the second repeats the first's inputs
        daemon.ledger.record(
            surface="report",
            space_id=sid,
            engine="claude_api",
            model="claude-sonnet-5-5",
            latency_ms=1200,
            ok=True,
            input_tokens=900,
            output_tokens=300,
            tag=f"layout:asked:{key}",
        )
    found = savings.savings(daemon, sid)
    assert (found["compose_ms"], found["past_compositions"], found["past_repeats"]) == (1200, 3, 1)
    assert found["past_repeat_tokens"] == 1200
    r = found["render_ms"]
    every, reuse, fixed = found["arms"]
    assert (every["to_view_p50_ms"], every["to_view_total_ms"]) == (r + 1200, 6 * (r + 1200))
    assert (reuse["to_view_p50_ms"], reuse["to_view_total_ms"]) == (r, 6 * r + 2 * 1200)
    assert fixed["to_view_total_ms"] == 6 * r
    # tokens do not depend on the past: the prompts are what they were
    assert [a["input_tokens"] for a in found["arms"]] == [a["input_tokens"] for a in first["arms"]]


def test_the_replay_reads_the_newest_changes_from_the_state_before_them(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = history(daemon)
    monkeypatch.setattr(savings, "SAVINGS_MAX", 3)
    found = savings.savings(daemon, sid)
    assert (found["changes"], found["shapes"]) == (
        3,
        1,
    )  # stat 1 moved the inputs; stat 2 and a track did not
    assert found["first"] == "2026-10-05T12:00:00Z" and found["last"] == "2026-10-09T00:00:00Z"
    assert [a["compositions"] for a in found["arms"]] == [3, 1, 0]


def test_a_project_without_changes_or_records_is_answered_plainly(daemon: Daemon, client: TestClient) -> None:
    sid = project(daemon)
    found = savings.savings(daemon, sid)
    assert found["changes"] == 0 and "first" not in found
    assert all(a["compositions"] == 0 and "to_view_p50_ms" not in a for a in found["arms"])
    plain = daemon.spaces.create({"name": "Notes"})["id"]
    r = client.get(ROUTES["space_report_savings"].format(id=plain))
    assert r.status_code == 400 and r.json()["reason"] == "this project keeps no records"
    assert client.get(ROUTES["space_report_savings"].format(id="spc_nothere")).status_code == 404


def test_the_route_and_the_command_line_say_how_each_figure_was_measured(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    home = use_sql_records(Daemon.open(tmp_path))
    sid = history(home)
    home.store.close()
    assert cli.main([str(tmp_path), sid, "--savings"]) == 0
    out = capsys.readouterr().out
    assert "(simulated: nothing was composed) over 6 record changes" in out
    assert "(measured on this run)" in out and "not timed yet" in out and "(est.)" in out
    assert re.search(r"reuse\s+2 compositions", out)
    assert cli.main([str(tmp_path), "spc_nothere", "--savings"]) == 2


def test_the_route_answers_the_replay(daemon: Daemon, client: TestClient) -> None:
    sid = history(daemon)
    found = client.get(ROUTES["space_report_savings"].format(id=sid)).json()
    conforms(found, ReportSavings)
    assert [a["compositions"] for a in found["arms"]] == [6, 2, 0]


# --- the question, and a read no longer than the window (ADR 0063) ---------------------------------------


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
    found = savings.savings(daemon, sid)
    assert (found["past_compositions"], found["past_repeats"]) == (5, 1)  # only the question asked again


def test_a_marker_without_a_question_is_the_one_kept_before(daemon: Daemon) -> None:
    raw = json.dumps(["Night", "A brief", ["stat", "track"], ["track"], ["q"]], ensure_ascii=False)
    kept = hashlib.sha256(raw.encode()).hexdigest()[:12]  # the markers already on the ledger
    assert compose.layout_key("Night", "A brief", ["track", "stat"], {"track": 2}, ["q"]) == kept
    asked_key = compose.layout_key(
        "Night", "A brief", ["track", "stat"], {"track": 2}, ["q"], question="Why?"
    )
    assert asked_key != kept and len(asked_key) == 12


def _every_change(
    daemon: Daemon, sid: str, kinds: list[RecordKind], limit: int
) -> tuple[dict[str, int], list[tuple[str, dict[str, int]]]]:
    """The window as it was read before ADR 0063: the project's whole history, then its newest `limit`."""
    rows = daemon.store.query(
        "SELECT kind, key, created FROM records WHERE space_id = ? ORDER BY created, rowid", (sid,)
    )
    seen: dict[str, set[str]] = {k: set() for k in kinds}
    states: list[tuple[str, dict[str, int]]] = []
    for row in rows:
        if row["kind"] in seen:
            seen[row["kind"]].add(row["key"])
            states.append((row["created"], {k: len(v) for k, v in seen.items()}))
    window = states[-limit:]
    cut = len(states) - len(window)
    return (states[cut - 1][1] if cut > 0 else dict.fromkeys(kinds, 0)), window


def test_the_replay_reads_no_more_of_the_history_than_its_window(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = history(daemon)
    for i in range(1, 4):  # tracks 1 to 3 revised on 10 October: keys the window saw before it began
        url = f"https://example.test/song/{i}"
        body = {
            "url": url,
            "title": f"Song {i}, again",
            "creator_key": "c1",
            "found_at": "2026-10-01T00:00:00Z",
        }
        put(daemon, sid, "track", url, body, f"2026-10-10T0{i}:00:00Z")
    put(daemon, sid, "note", "n1", {"text": "a kind the project does not keep"}, "2026-10-10T04:00:00Z")
    kinds = compose.kinds_of(daemon, sid)
    returned: list[int] = []
    query = daemon.store.query

    def counted(sql: str, params: tuple[Any, ...] = ()) -> list[Any]:
        rows = query(sql, params)
        returned.append(len(rows))
        return rows

    for limit in range(1, 12):
        monkeypatch.setattr(savings, "SAVINGS_MAX", limit)
        returned.clear()
        monkeypatch.setattr(daemon.store, "query", counted)
        found = savings._changes(daemon, sid, kinds)
        monkeypatch.setattr(daemon.store, "query", query)
        assert found == _every_change(daemon, sid, kinds, limit), limit
        assert max(returned) <= max(limit, len(kinds)), (limit, returned)  # never the whole history

    monkeypatch.setattr(savings, "SAVINGS_MAX", 4)
    found = savings.savings(daemon, sid)
    assert (found["changes"], found["shapes"], found["first"], found["last"]) == (
        4,
        0,
        "2026-10-09T00:00:00Z",
        "2026-10-10T03:00:00Z",
    )
