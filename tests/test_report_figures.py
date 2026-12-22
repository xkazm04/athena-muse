"""Figures in panels: a report part fills a blueprint tile by its id, and the report draws five more
figures (a graph of work, a gauge, an evidence matrix, a map and a gallery) and a trend's rows, every
figure read from records, through the one door, with a reason for each refusal."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any, cast

import pytest

from athena.app import Daemon
from athena.buildup import session
from athena.codes import english, phrase
from athena.contracts import RecordKind, WorkspaceSpec
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.mcp_views import part_lines
from athena.report import chat, compose, compute, vocab
from athena.report.chat import shown
from athena.report.layouts import pin_part
from athena.report.validate import check
from athena.turn import dispatch
from report_kit import Fake, block, project, put, spec, use_sql_records

KINDS: list[RecordKind] = ["commitment", "request", "stat", "finding", "file"]
NOW = datetime(2026, 11, 1, tzinfo=UTC)
WORK = {"kind": "commitment"}
PRICE = {"kind": "stat", "filter": {"metric": "price"}, "field": "value"}
CHANCE = {"kind": "stat", "filter": {"metric": "chance"}, "field": "value"}
TILES = ("web", "forecast", "map")


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = use_sql_records(Daemon.open(None))
    yield d
    d.store.close()


def _built(daemon: Daemon, tiles: tuple[str, ...] = TILES) -> str:
    """A project that stands as a signed blueprint with these tiles (and one source, one output)."""
    sid = project(daemon, KINDS, name="Relay")
    parts: list[dict[str, Any]] = [{"id": "mail", "role": "source", "label": "Mail", "state": "set"}]
    parts += [
        {
            "id": t,
            "role": "tile",
            "label": t.title(),
            "glyph": "graph" if t == "web" else "gauge",
            "state": "set",
        }
        for t in tiles
    ]
    parts.append({"id": "send", "role": "output", "label": "Send", "state": "set"})
    workspace = {
        "space_id": sid,
        "buildup_id": "bld_test",
        "signed": "2026-10-01T00:00:00Z",
        "title": "Relay",
        "intake": "interview",
        "archetype": "flow",
        "blueprint": {"parts": parts, "links": []},
        "grants": [],
        "gates": [],
        "locks": [],
        "develop": {"path": "grow", "why": "test"},
        "carry": [],
        "done": [],
    }
    session.store(daemon).put_workspace(cast("WorkspaceSpec", workspace))
    return sid


def _promise(daemon: Daemon, sid: str, key: str, due: str, *after: str, status: str = "open") -> None:
    body = {
        "promised_by": "Ana",
        "promised_to": "Ben",
        "what": key.title(),
        "made_at": "2026-10-01T00:00:00Z",
        "status": status,
        "source": "standup",
        "due": due,
    }
    if after:
        body["after"] = list(after)
    put(daemon, sid, "commitment", key, body)


def _reading(daemon: Daemon, sid: str, metric: str, value: float, at: str, **extra: Any) -> None:
    put(
        daemon,
        sid,
        "stat",
        f"{metric}@{at}@{extra.get('subject', '')}",
        {"metric": metric, "value": value, "measured_at": at, **extra},
    )


def _finding(daemon: Daemon, sid: str, source: str, claim: str, holds: str, **extra: Any) -> None:
    put(
        daemon,
        sid,
        "finding",
        f"{source}@{claim}",
        {"claim": claim, "source": source, "holds": holds, **extra},
    )


def _reasons(b: dict[str, Any], tiles: list[str] | None = None) -> list[str]:
    return check(spec(b), KINDS, "Relay", tiles).reasons


# --- a part fills a tile -----------------------------------------------------------------------------


def test_a_part_fills_a_known_tile_and_an_unknown_one_is_refused_with_its_reason() -> None:
    tiles = list(TILES)
    ok = check(spec(block("w", "graph", "Critical path", binding=WORK, tile="web")), KINDS, "Relay", tiles)
    assert ok.reasons == [] and ok.spec["blocks"][0]["tile"] == "web"
    assert _reasons(block("w", "graph", "Path", binding=WORK, tile="garden"), tiles) == [
        "“Path”: the blueprint has no tile “garden”."
    ]
    # a project that was not built up has no tiles to fill
    assert _reasons(block("w", "graph", "Path", binding=WORK, tile="web")) == [
        "“Path”: it fills the tile “web”, but this project has no blueprint."
    ]
    assert "is not a tile's id" in _reasons(block("w", "graph", "Path", binding=WORK, tile=7), tiles)[0]


def test_a_part_named_as_a_tile_fills_it_and_one_tile_holds_one_part() -> None:
    tiles = list(TILES)
    named = check(spec(block("web", "graph", "Path", binding=WORK)), KINDS, "Relay", tiles)
    assert named.spec["blocks"][0]["tile"] == "web"  # its id is the tile's: it fills it
    crossed = _reasons(block("web", "graph", "Path", binding=WORK, tile="forecast"), tiles)
    assert crossed == ["“Path”: its id is the tile “web”, yet it fills “forecast”."]
    two = check(
        spec(
            block("a", "graph", "First", binding=WORK, tile="web"),
            block("b", "graph", "Second", binding={"kind": "request"}, tile="web"),
        ),
        KINDS,
        "Relay",
        tiles,
    )
    assert [b["id"] for b in two.spec["blocks"]] == ["a"]
    assert two.reasons == ["“Second”: another part already fills the tile “web”; the first was kept."]
    # without a blueprint the id means nothing
    assert (
        "tile" not in check(spec(block("web", "graph", "P", binding=WORK)), KINDS, "Relay").spec["blocks"][0]
    )


def test_the_composer_is_told_the_tiles_and_what_fits_each(daemon: Daemon) -> None:
    sid = _built(daemon)
    told = json.dumps(compose._prompt(daemon, sid, KINDS, None))
    assert "`web`" in told and "a `graph` part fits it" in told and "name the tile's id in `tile`" in told
    plain = project(daemon, KINDS, name="Plain")
    assert "no blueprint, so no tiles to fill" in json.dumps(compose._prompt(daemon, plain, KINDS, None))


def test_a_composition_fills_its_tiles_and_a_tile_with_no_part_is_left_to_wait(daemon: Daemon) -> None:
    sid = _built(daemon)
    _promise(daemon, sid, "design", "2026-11-05")
    raw = spec(
        block("chance", "stat", "Promises", binding={"kind": "commitment"}),
        block("path", "graph", "Critical path", binding=WORK, tile="web"),
        question="What sets the date?",
    )
    view = compose.compose(daemon, Fake([json.dumps(raw)]), sid)
    assert view["reasons"] == []
    tiled = {b["id"]: b.get("tile") for b in view["spec"]["blocks"]}
    assert tiled == {"chance": None, "path": "web"}  # forecast and map wait for their first reading
    assert view["values"]["path"]["graph"]["nodes"][0]["label"] == "Design"


# --- each kind's shape --------------------------------------------------------------------------------


def test_each_new_kind_has_its_shape_and_each_refusal_its_reason() -> None:
    def ok(b: dict[str, Any]) -> dict[str, Any]:
        checked = check(spec(b), KINDS, "Relay")
        assert checked.reasons == [], checked.reasons
        return checked.spec["blocks"][0]

    assert ok(block("g", "graph", "Path", binding={"kind": "request"}, config={"label": "note"}))[
        "config"
    ] == {"label": "note"}
    assert ok(block("g", "gauge", "Chance", binding=CHANCE))["binding"]["agg"] == "last"
    whole = ok(
        block(
            "g",
            "gauge",
            "Kept",
            binding={"kind": "commitment", "filter": {"status": "kept"}, "agg": "count"},
            config={"of": {"kind": "commitment"}},
        )
    )
    assert whole["config"]["of"] == {"kind": "commitment", "agg": "count"}
    assert ok(block("m", "matrix", "Evidence", binding={"kind": "finding"}))["binding"]["kind"] == "finding"
    assert (
        ok(block("p", "map", "Prices", binding=PRICE, config={"unit": "crowns"}))["config"]["unit"]
        == "crowns"
    )
    assert ok(block("f", "gallery", "Frames", binding={"kind": "file"}, config={"limit": 3}))["config"] == {
        "limit": 3
    }
    rows = {
        "rows": [
            {
                "label": "Signups",
                "binding": {"kind": "stat", "filter": {"metric": "signups"}, "field": "value"},
            },
            {
                "label": "Errors",
                "binding": {"kind": "stat", "filter": {"metric": "errors"}, "field": "value"},
            },
        ]
    }
    rowed = ok(block("t", "trend", "Signals", config=rows))
    assert "binding" not in rowed and rowed["config"]["rows"][0]["binding"]["agg"] == "series"

    def why(b: dict[str, Any]) -> str:
        reasons = check(spec(b), KINDS, "Relay").reasons
        assert len(reasons) == 1, reasons
        return reasons[0]

    assert "promises or requests" in why(block("g", "graph", "P", binding={"kind": "stat"}))
    assert "no 'after' to name" in why(block("g", "graph", "P", binding=WORK, config={"label": "after"}))
    assert "takes no whole" in why(block("g", "gauge", "C", binding=CHANCE, config={"of": {"kind": "stat"}}))
    assert "names the whole" in why(block("g", "gauge", "C", binding={"kind": "commitment", "agg": "count"}))
    assert "not 'sum'" in why(block("g", "gauge", "C", binding={**CHANCE, "agg": "sum"}))
    assert "reads findings" in why(block("m", "matrix", "E", binding={"kind": "request"}))
    assert "name their place" in why(block("p", "map", "P", binding={"kind": "request", "field": "what"}))
    assert "the project's files" in why(block("f", "gallery", "F", binding={"kind": "stat"}))
    assert "1 to 12" in why(block("f", "gallery", "F", binding={"kind": "file"}, config={"limit": 40}))
    assert "2 to" in why(block("t", "trend", "S", config={"rows": rows["rows"][:1]}))
    # the model's own figure never passes: a target is not a setting
    assert "takes no" in why(block("g", "gauge", "C", binding=CHANCE, config={"target": 85}))


def test_the_kit_teaches_the_new_kinds() -> None:
    docs = vocab.composer_docs(KINDS)
    for kind in ("graph", "gauge", "matrix", "map", "gallery"):
        assert f"- `{kind}`:" in docs
    assert "rows" in docs


# --- each kind's figures, from records ---------------------------------------------------------------


def test_a_graph_marks_the_chain_of_open_work_that_ends_latest(daemon: Daemon) -> None:
    sid = project(daemon, KINDS)
    _promise(daemon, sid, "design", "2026-10-20", status="kept")
    _promise(daemon, sid, "api", "2026-10-25", "design")  # past due at NOW
    _promise(daemon, sid, "ui", "2026-11-03", "design")
    _promise(daemon, sid, "billing", "2026-11-10", "api")
    _promise(daemon, sid, "launch", "2026-11-20", "billing", "ui")
    _promise(daemon, sid, "docs", "2026-11-25", status="released")
    b = check(spec(block("g", "graph", "Path", binding=WORK)), KINDS).spec["blocks"][0]
    graph = compute.value(daemon.records, sid, b, [], NOW)["graph"]
    state = {n["key"]: n["state"] for n in graph["nodes"]}
    assert state == {
        "design": "done",
        "api": "late",
        "ui": "open",
        "billing": "open",
        "launch": "open",
        "docs": "dropped",
    }
    assert [n["key"] for n in graph["nodes"] if n["critical"]] == ["api", "billing", "launch"]
    critical = {(e["from"], e["to"]) for e in graph["edges"] if e["critical"]}
    assert critical == {("api", "billing"), ("billing", "launch")}
    assert len(graph["edges"]) == 5 and graph["more"] == 0
    assert compute.value(daemon.records, project(daemon, KINDS, name="Empty"), b, [], NOW) == {}


def test_a_gauge_reads_its_range_from_its_own_data_never_a_constant(daemon: Daemon) -> None:
    sid = project(daemon, KINDS)
    gauge = check(spec(block("g", "gauge", "Chance", binding=CHANCE)), KINDS).spec["blocks"][0]
    assert compute.value(daemon.records, sid, gauge, [], NOW) == {}  # nothing read: it waits
    _reading(daemon, sid, "chance", 19, "2026-10-01T00:00:00Z", unit="percent")
    _reading(daemon, sid, "chance", 26, "2026-10-08T00:00:00Z", unit="percent")
    got = compute.value(daemon.records, sid, gauge, [], NOW)
    assert got == {
        "gauge": {"value": 26.0, "low": 0.0, "high": 100.0, "n": 2, "first": 19.0},
        "unit": "percent",
    }
    # any other reading sits between its own lowest and highest
    _reading(daemon, sid, "lead", 12, "2026-10-01T00:00:00Z")
    _reading(daemon, sid, "lead", 30, "2026-10-02T00:00:00Z")
    _reading(daemon, sid, "lead", 18, "2026-10-03T00:00:00Z")
    lead = {**gauge, "binding": {**gauge["binding"], "filter": {"metric": "lead"}}}
    assert compute.value(daemon.records, sid, lead, [], NOW)["gauge"] == {
        "value": 18.0,
        "low": 12.0,
        "high": 30.0,
        "n": 3,
        "first": 12.0,
    }
    # a count on the whole it is counted of
    _promise(daemon, sid, "a", "2026-11-05", status="kept")
    _promise(daemon, sid, "b", "2026-11-05")
    _promise(daemon, sid, "c", "2026-11-05")
    kept = block(
        "k",
        "gauge",
        "Kept",
        binding={"kind": "commitment", "filter": {"status": "kept"}, "agg": "count"},
        config={"of": {"kind": "commitment"}},
    )
    counted = check(spec(kept), KINDS).spec["blocks"][0]
    assert compute.value(daemon.records, sid, counted, [], NOW)["gauge"] == {
        "value": 1.0,
        "low": 0.0,
        "high": 3.0,
        "n": 3,
    }


def test_an_evidence_matrix_sets_sources_against_claims_with_their_words(daemon: Daemon) -> None:
    sid = project(daemon, KINDS)
    _finding(
        daemon, sid, "Lena", "Systems thinking", "shown", quote="Rebuilt the grid", at="2026-10-01T00:00:00Z"
    )
    _finding(daemon, sid, "Lena", "Research", "said", at="2026-10-02T00:00:00Z")
    _finding(daemon, sid, "Omar", "Systems thinking", "missing", at="2026-10-03T00:00:00Z")
    b = check(spec(block("m", "matrix", "Evidence", binding={"kind": "finding"})), KINDS).spec["blocks"][0]
    m = compute.value(daemon.records, sid, b, [], NOW)["matrix"]
    assert m["sources"] == ["Lena", "Omar"] and m["claims"] == ["Systems thinking", "Research"]
    cells = {(c["source"], c["claim"]): (c["holds"], c.get("quote")) for c in m["cells"]}
    assert cells == {
        ("Lena", "Systems thinking"): ("shown", "Rebuilt the grid"),
        ("Lena", "Research"): ("said", None),
        ("Omar", "Systems thinking"): ("missing", None),
    }
    assert m["more"] == 0


def test_a_map_draws_the_latest_reading_of_each_place_and_counts_the_unplaced(daemon: Daemon) -> None:
    sid = project(daemon, KINDS)
    _reading(daemon, sid, "price", 120, "2026-10-01T00:00:00Z", subject="Slezská", lat=50.07, lon=14.44)
    _reading(daemon, sid, "price", 125, "2026-10-05T00:00:00Z", subject="Slezská", lat=50.07, lon=14.44)
    _reading(daemon, sid, "price", 131, "2026-10-02T00:00:00Z", subject="Mánesova", lat=50.08, lon=14.43)
    _reading(daemon, sid, "price", 99, "2026-10-03T00:00:00Z", subject="Somewhere")
    b = check(spec(block("p", "map", "Prices", binding=PRICE)), KINDS).spec["blocks"][0]
    m = compute.value(daemon.records, sid, b, [], NOW)["map"]
    assert [(p.get("label"), p["value"]) for p in m["places"]] == [("Slezská", 125.0), ("Mánesova", 131.0)]
    assert m["unplaced"] == 1 and m["more"] == 0


def test_a_gallery_shows_the_pictures_the_project_holds_with_their_captions(daemon: Daemon) -> None:
    sid = project(daemon, KINDS)
    for n, (name, mime) in enumerate(
        (("a.png", "image/png"), ("b.pdf", "application/pdf"), ("c.jpg", "image/jpeg"))
    ):
        daemon.store.run(
            "INSERT INTO files(id, space_id, name, mime, size, sha256, origin, created) "
            "VALUES (?,?,?,?,?,?,?,?)",
            (f"fil_{n}", sid, name, mime, 10, f"sha{n}", "local", f"2026-10-0{n + 1}T00:00:00Z"),
        )
        caption = {"caption": f"Frame {chr(65 + n)}"} if n != 2 else {}
        put(
            daemon,
            sid,
            "file",
            f"fil_{n}",
            {"file_id": f"fil_{n}", **caption},
            created=f"2026-10-0{n + 1}T00:00:00Z",
        )
    put(daemon, sid, "file", "fil_gone", {"file_id": "fil_gone"}, created="2026-10-09T00:00:00Z")
    raw = spec(
        block("n", "stat", "Files kept", binding={"kind": "file"}),
        block("f", "gallery", "Frames", binding={"kind": "file"}),
        question="How do the frames compare?",
    )
    view = compose.edit(daemon, sid, cast("Any", {"spec": raw}))
    g = view["values"]["f"]["gallery"]
    assert [(f["name"], f.get("caption")) for f in g["frames"]] == [("a.png", "Frame A"), ("c.jpg", None)]
    assert g["other"] == 2 and g["more"] == 0  # the paper and the file no longer held


def test_a_trends_rows_are_each_their_own_series(daemon: Daemon) -> None:
    sid = project(daemon, KINDS)
    for n in range(3):
        _reading(daemon, sid, "signups", 10 + n, f"2026-10-0{n + 1}T00:00:00Z")
        _reading(daemon, sid, "errors", 5 - n, f"2026-10-0{n + 1}T00:00:00Z", unit="percent")
    rows = [
        {"label": "Signups", "binding": {"kind": "stat", "filter": {"metric": "signups"}, "field": "value"}},
        {"label": "Errors", "binding": {"kind": "stat", "filter": {"metric": "errors"}, "field": "value"}},
    ]
    b = check(spec(block("t", "trend", "Signals", config={"rows": rows})), KINDS).spec["blocks"][0]
    got = compute.value(daemon.records, sid, b, [], NOW)["rows"]
    assert [r["label"] for r in got] == ["Signups", "Errors"] and got[1]["unit"] == "percent"
    assert [p["v"] for p in got[0]["series"]] == [10.0, 11.0, 12.0]
    lines = part_lines(b, {"rows": got})
    assert any("Errors" in line and "3" in line for line in lines)


# --- her chat fills a tile; a pin takes it ------------------------------------------------------------


def test_her_reply_may_fill_a_tile_and_pinning_it_takes_the_tile(daemon: Daemon) -> None:
    sid = _built(daemon)
    _promise(daemon, sid, "design", "2026-11-05")
    _promise(daemon, sid, "launch", "2026-11-20", "design")
    tool = chat.offered(daemon, sid)[0]["function"]
    assert "fill that tile" in tool["description"] and "`web`" in tool["description"]
    shown_out = dispatch(
        daemon,
        sid,
        ToolCall(
            "c1",
            "show_blocks",
            {"blocks": [{"kind": "graph", "title": "Critical path", "binding": WORK, "tile": "web"}]},
        ),
    )
    assert "drawn in the tile “web”" in shown_out.result
    refused = shown(daemon, sid, [{"kind": "graph", "title": "Path", "binding": WORK, "tile": "garden"}])
    assert refused["blocks"] == [] and refused["reasons"] == ["“Path”: the blueprint has no tile “garden”."]
    # the report filled the tile with a list; the reply's graph takes the tile when pinned
    raw = spec(
        block("count", "stat", "Promises", binding={"kind": "commitment"}),
        block("old", "list", "Promises", binding=WORK, tile="web", config={"fields": ["what"]}),
        question="What sets the date?",
    )
    assert "old" in [b["id"] for b in compose.compose(daemon, Fake([json.dumps(raw)]), sid)["spec"]["blocks"]]
    out = shown(daemon, sid, [{"kind": "graph", "title": "Critical path", "binding": WORK, "tile": "web"}])
    turn = daemon.conversation.append(sid, "athena", "Here.", parts=[{"kind": "blocks", "shown": out}])["id"]
    view = pin_part(daemon, sid, {"turn_id": turn, "part_id": "part-1"})
    on_web = [b for b in view["spec"]["blocks"] if b.get("tile") == "web"]
    assert [b["kind"] for b in on_web] == ["graph"] and "old" not in [b["id"] for b in view["spec"]["blocks"]]
    assert view["pinned"] == [on_web[0]["id"]]
    # a second reply cannot take a tile the person pinned
    again = shown(
        daemon,
        sid,
        [
            {
                "kind": "list",
                "title": "Promises",
                "binding": WORK,
                "tile": "web",
                "config": {"fields": ["what"]},
            }
        ],
    )
    assert again["reasons"] == [], again["reasons"]
    turn2 = daemon.conversation.append(sid, "athena", "Here.", parts=[{"kind": "blocks", "shown": again}])[
        "id"
    ]
    with pytest.raises(ApiError, match="holds a part you pinned") as no:
        pin_part(daemon, sid, {"turn_id": turn2, "part_id": "part-1"})
    # the refusal carries its code, for the window to word (arabic.md, Decisions)
    assert no.value.body()["reason_code"] == phrase("report.tile.pinned", tile="web", title="Critical path")
    assert english(no.value.body()["reason_code"]) == no.value.reason


def test_each_new_reason_carries_its_code_and_an_older_one_reads_as_written(daemon: Daemon) -> None:
    """The reasons the figures in panels added are coded, the part named by its title or its kind; a reason
    from before reads as written (`common.text`). Each code's English is the reason, word for word."""
    tiles = list(TILES)
    raw = spec(
        block("count", "stat", "Promises", binding={"kind": "commitment"}),
        block("w", "graph", "Path", binding=WORK, tile="garden"),
        block("g", "gauge", "", binding={**CHANCE, "agg": "sum"}),
        block("m", "matrix", "Who shows what", binding=WORK),
        block("x", "list", "Things", binding=WORK, config={}),
        question="What sets the date?",
    )
    checked = check(raw, KINDS, "Relay", tiles)
    assert len(checked.codes) == len(checked.reasons) == 4
    assert [english(c) for c in checked.codes] == checked.reasons
    assert [c["code"] for c in checked.codes] == ["report.reason"] * 3 + ["common.text"]
    who = [cast(dict[str, Any], c["values"]["who"]) for c in checked.codes[:3]]
    assert who[0] == phrase("report.who.title", title="Path") and who[1] == phrase("report.who.gauge")
    why = [cast(dict[str, Any], c["values"]["why"])["code"] for c in checked.codes[:3]]
    assert why == ["report.tile.unknown", "report.gauge.agg", "report.matrix.kind"]
    # one tile, two parts: the second is left out in a code too
    two = check(
        spec(
            block("a", "graph", "Path", binding=WORK, tile="web"),
            block("b", "graph", "Other path", binding=WORK, tile="web"),
        ),
        KINDS,
        "Relay",
        tiles,
    )
    assert cast(dict[str, Any], two.codes[0]["values"]["why"])["code"] == "report.tile.taken"
    assert english(two.codes[0]) == two.reasons[0]
    # the view sends them beside its reasons
    sid = _built(daemon)
    view = compose.compose(daemon, Fake([json.dumps(raw)]), sid)
    assert view["reasons"] == checked.reasons and view["reasons_code"] == checked.codes


def test_a_fresh_composition_gives_way_on_a_tile_the_person_pinned(daemon: Daemon) -> None:
    sid = _built(daemon)
    _promise(daemon, sid, "design", "2026-11-05")
    first = spec(
        block("count", "stat", "Promises", binding={"kind": "commitment"}),
        block("path", "graph", "Critical path", binding=WORK, tile="web"),
        question="What sets the date?",
    )
    compose.compose(daemon, Fake([json.dumps(first)]), sid)
    compose.set_pins(daemon, sid, {"pinned": ["path"]})
    second = spec(
        block("count", "stat", "Promises", binding={"kind": "commitment"}),
        block("other", "list", "Promises", binding=WORK, tile="web", config={"fields": ["what"]}),
        question="What sets the date?",
    )
    view = compose.compose(daemon, Fake([json.dumps(second)]), sid)
    on_web = [b["id"] for b in view["spec"]["blocks"] if b.get("tile") == "web"]
    assert on_web == ["path"]
