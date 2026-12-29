"""The showcase (ADR 0098): the prototype's five projects seeded through the daemon's own code on a folder
of their own, each at its phase, every name labelled simulated, played by the scripted engine.

Each project's report is arranged by its play and every part has something to show; a chat turn in
each answers the dock's three prompts with parts that all pass the door, in words that say simulated;
the delivered one has an outcome backed by receipts; the release forecast is the prototype's own
simulation, figure for figure; a second run changes nothing; and a person's own folder is refused.

The figures in panels: each built-up project's tiles are filled from its own records as its play has
it, the rest wait; Relay's critical path marks the sync engine; asked to show what sets the date, she
fills Relay's critical-path tile; and Eldervale's frames stand in their tile once its round is signed.
"""

from __future__ import annotations

import importlib.util
import re
import sys
from collections.abc import Iterator
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from athena.app import Daemon
from athena.buildup import session
from athena.develop import history, outcome
from athena.engine import showcase
from athena.engine.scripted import ScriptedEngine
from athena.keys import KeyStore
from athena.report import compose
from athena.turn import run_turn

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "showcase_fixture.py"
PROMPTS = ("Where does this project stand?", "What waits on me here?", "What should I do next?")


def load() -> ModuleType:
    spec = importlib.util.spec_from_file_location("showcase_fixture", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # its dataclasses look their module up while they are made
    spec.loader.exec_module(module)
    return module


FIXTURE = load()


@pytest.fixture(scope="module")
def seeded(tmp_path_factory: pytest.TempPathFactory) -> Iterator[tuple[Daemon, dict[str, str]]]:
    folder = tmp_path_factory.mktemp("showcase")
    daemon = Daemon.open(folder)
    ids = FIXTURE.seed(daemon, KeyStore(folder))
    yield daemon, ids
    daemon.store.close()


def _counts(d: Daemon) -> dict[str, int]:
    tables = ("spaces", "records", "cards", "receipts", "files", "ledger", "reports", "buildups")
    return {t: int(d.store.query(f"SELECT COUNT(*) FROM {t}")[0][0]) for t in tables}


def _bare(block: dict[str, Any]) -> dict[str, Any]:
    """A part as the person sees it: what it shows, whatever its id or width."""
    return {k: block.get(k) for k in ("kind", "title", "binding", "config")}


def _filled(block: dict[str, Any], value: dict[str, Any]) -> bool:
    """Whether a part has something to show at its first layer."""
    kind = block["kind"]
    if kind == "stat":
        return bool(value.get("value") or value.get("count"))
    if kind in ("list", "thread"):
        return bool(value.get("items"))
    if kind == "trend" and "rows" in value:
        return all(len(r["series"]) >= 2 for r in value["rows"])
    if kind == "trend":
        return len(value.get("series") or []) >= 2
    if kind == "distribution":
        return sum(b.get("count", 0) for b in value.get("bins") or []) > 0
    if kind == "range":
        return bool(value.get("range", {}).get("n"))
    if kind == "pipeline":
        return any(s.get("count") for s in value.get("stages") or [])
    if kind == "cards":
        return bool(value.get("cards"))
    if kind == "graph":
        return bool(value.get("graph", {}).get("nodes"))
    if kind == "gauge":
        return "gauge" in value
    if kind == "matrix":
        return bool(value.get("matrix", {}).get("cells"))
    if kind == "map":
        return bool(value.get("map", {}).get("places"))
    if kind == "gallery":
        return bool(value.get("gallery", {}).get("frames"))
    return True


def test_the_five_projects_are_seeded_labelled_at_their_phases(seeded: tuple[Daemon, dict[str, str]]) -> None:
    d, ids = seeded
    assert sorted(s["name"] for s in d.spaces.list()) == sorted(showcase.NAMES)
    assert all(name.endswith("(simulated)") for name in ids)
    for name, space in ids.items():
        summary = d.spaces.get(space)
        assert summary["brief"].startswith(showcase.MARK), name
        assert d.spaces.engine_of(space) == ("scripted", ""), name
        assert summary["hue"] == FIXTURE.HUES[name], name  # the prototype's accent, its stages' tint
    hues = {name: FIXTURE.HUES[name] for name in showcase.NAMES}
    assert hues == {
        showcase.RELAY: 189,  # cyan, #5be7ff
        showcase.ELDERVALE: 32,  # amber, #ffb867
        showcase.PAPERTRAIL: 256,  # violet, #b69cff
        showcase.FORMA: 342,  # magenta, #ff8fb1
        showcase.VINOHRADY: 89,  # green, #b9f27c
    }
    assert d.spaces.get(ids[showcase.PAPERTRAIL])["phase"] == "delivered"
    signed = [s for s in ids.values() if session.store(d).workspace(s) is not None]
    assert len(signed) == 4 and session.store(d).workspace(ids[showcase.ELDERVALE]) is None
    # Eldervale waits at its first question, the pick intake drawing Noor's frames, which it holds
    (open_,) = session.store(d).open()
    b = session.view(d, open_)
    assert b["grows"] == ids[showcase.ELDERVALE] and b["state"] == "asking" and b["simulated"] is True
    first = b["plan"]["questions"][0]
    assert b["current"] == first["id"] and first["kind"] == "pick"
    held = {f["name"] for f in d.files.list(ids[showcase.ELDERVALE])}
    assert {i["file"] for i in first["material"]["items"]} == held
    # every record a person or a party is named in says simulated
    for space in ids.values():
        for r in d.records.latest(space, "thread"):
            assert "(simulated)" in r["body"]["creator_key"]


def test_each_report_is_its_play_and_every_part_has_something_to_show(
    seeded: tuple[Daemon, dict[str, str]],
) -> None:
    d, ids = seeded
    for name, space in ids.items():
        view = compose.view(d, space)
        play = showcase.PLAYS[name]
        assert [b["id"] for b in view["spec"]["blocks"]] == [b["id"] for b in play.report["blocks"]], name
        assert view["reasons"] == [] and view["spec"]["question"] == play.report["question"]
        # the head accents the play's key words, which stand in its question
        assert view["spec"]["question_key"] == play.report["question_key"], name
        assert view["spec"]["question_key"] in view["spec"]["question"], name
        for block in view["spec"]["blocks"]:
            assert _filled(block, view["values"][block["id"]]), (name, block["id"])
    rows = d.store.query("SELECT DISTINCT engine FROM ledger WHERE surface = 'report'")
    assert [r["engine"] for r in rows] == ["scripted"]


@pytest.mark.parametrize("prompt", PROMPTS)
def test_a_turn_in_each_project_answers_with_parts_that_pass_the_door(
    seeded: tuple[Daemon, dict[str, str]], prompt: str
) -> None:
    d, ids = seeded
    for name, space in ids.items():
        events = list(run_turn(d, ScriptedEngine(), prompt, space))
        assert events[-1]["type"] == "done", (name, events[-1])
        shown = [e["shown"] for e in events if e["type"] == "blocks"]
        assert len(shown) == 1, name
        assert shown[0]["dropped"] == 0 and shown[0]["reasons"] == [], (name, shown[0]["reasons"])
        for block in shown[0]["blocks"]:
            assert _filled(block, shown[0]["values"][block["id"]]), (name, prompt, block["title"])
        # a part adds what the report does not already show
        report = [_bare(b) for b in compose.view(d, space)["spec"]["blocks"]]
        assert not [b["title"] for b in shown[0]["blocks"] if _bare(b) in report], (name, prompt)
        said = [e["delta"] for e in events if e["type"] == "text"]
        lines = "".join(said)
        assert lines.startswith("(Simulated)") and lines.count("(Simulated)") == 1, lines
        assert not re.search(r"[.!?][A-Z(]", lines), lines  # the closing line is a sentence of its own
        kept = d.conversation.list(space)[-1]
        kinds = [p["kind"] for p in kept["parts"]]
        recalled = ["recalled"] if name == showcase.RELAY else []  # the one with something in memory
        assert kinds == [*recalled, "text", "blocks", "text"]


#: The tiles each built-up project's play fills; every other tile of its blueprint waits.
FILLS = {
    showcase.RELAY: {"web", "forecast", "levers", "signals", "agents"},
    showcase.PAPERTRAIL: {"accuracy", "queue"},
    showcase.FORMA: {"map", "waiting"},
    showcase.VINOHRADY: {"map", "estimate", "photoset", "listing"},
}


def test_each_built_up_projects_tiles_are_filled_from_its_own_records(
    seeded: tuple[Daemon, dict[str, str]],
) -> None:
    d, ids = seeded
    for name, want in FILLS.items():
        space = ids[name]
        spec = session.store(d).workspace(space)
        assert spec is not None
        tiles = {p["id"] for p in spec["blueprint"]["parts"] if p["role"] == "tile"}
        view = compose.view(d, space)
        filled = {b["tile"]: b for b in view["spec"]["blocks"] if "tile" in b}
        assert set(filled) == want and want <= tiles, (name, set(filled), tiles)
        for b in filled.values():
            assert _filled(b, view["values"][b["id"]]), (name, b["id"])
    # Relay's critical path: the gates and what each waits on, the sync engine on the chain
    relay = compose.view(d, ids[showcase.RELAY])
    graph = relay["values"]["path"]["graph"]
    assert len(graph["nodes"]) == 8 and graph["edges"]
    chain = [n["label"] for n in graph["nodes"] if n["critical"]]
    assert "Sync engine" in chain and "Rollout" in chain and "Identity" not in chain
    assert relay["values"]["chance"]["gauge"] == {"value": 25.7, "low": 0.0, "high": 100.0, "n": 1}
    # Forma's evidence map: five applicants against six criteria, no score anywhere
    matrix = compose.view(d, ids[showcase.FORMA])["values"]["evidence"]["matrix"]
    assert len(matrix["sources"]) == 5 and len(matrix["claims"]) == 6 and len(matrix["cells"]) == 30
    # Vinohrady's comparable flats, each at its place
    places = compose.view(d, ids[showcase.VINOHRADY])["values"]["nearby"]["map"]
    assert len(places["places"]) == 12 and places["unplaced"] == 0


def test_asked_to_show_what_sets_the_date_she_fills_relays_critical_path(
    seeded: tuple[Daemon, dict[str, str]],
) -> None:
    d, ids = seeded
    space = ids[showcase.RELAY]
    events = list(run_turn(d, ScriptedEngine(), "Show me what sets the date", space))
    assert events[-1]["type"] == "done", events[-1]
    (shown,) = [e["shown"] for e in events if e["type"] == "blocks"]
    assert shown["reasons"] == [] and [b.get("tile") for b in shown["blocks"]] == ["web"]
    (part,) = shown["blocks"]
    assert part["kind"] == "graph" and _filled(part, shown["values"][part["id"]])
    # the release's open work only: the agents' own promises are not on its path
    nodes = shown["values"][part["id"]]["graph"]["nodes"]
    assert {n["state"] for n in nodes} == {"open"} and len(nodes) == 6
    assert not {n["label"] for n in nodes} & {task for _, _, _, task, _, _ in FIXTURE.AGENTS}
    lines = "".join(e["delta"] for e in events if e["type"] == "text")
    assert lines.startswith("(Simulated)") and lines.count("(Simulated)") == 1


def test_eldervales_frames_stand_in_their_tile_once_the_round_is_signed(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path)
    try:
        ids = FIXTURE.seed(daemon, KeyStore(tmp_path))
        space = ids[showcase.ELDERVALE]
        assert "tile" not in next(
            b for b in compose.view(daemon, space)["spec"]["blocks"] if b["id"] == "frames"
        )
        (open_,) = session.store(daemon).open()
        kept = session.decide_rest(daemon, open_["id"])
        session.sign(daemon, KeyStore(tmp_path), open_["id"], kept["rev"])
        view = compose.view(daemon, space)
        frames = next(b for b in view["spec"]["blocks"] if b["id"] == "frames")
        assert frames["tile"] == "frames" and view["reasons"] == []
        shown = view["values"]["frames"]["gallery"]["frames"]
        assert [f["caption"] for f in shown] == [
            "Grovekeeper, moss and ivory (simulated)",
            "Sunforged, a disc of fire (simulated)",
            "Tideborn, an ice crown (simulated)",
        ]
    finally:
        daemon.store.close()


def test_a_project_without_the_mark_gets_the_usual_scripted_reply() -> None:
    system = "## Project: Relay (simulated)\nNo mark here."
    assert showcase.turn(system, "Where does this project stand?", {"show_blocks"}) is None
    assert showcase.turn(f"## Project: Relay (simulated)\n{showcase.MARK}", "hi", set()) is None
    assert showcase.report("You arrange one project's report", "Project: Mine\nBrief: (none)") is None


def test_the_delivered_project_has_an_outcome_backed_by_receipts(
    seeded: tuple[Daemon, dict[str, str]],
) -> None:
    d, ids = seeded
    o = outcome.build(history.gather(d, ids[showcase.PAPERTRAIL]))
    assert o["headline"] == "Scans drafted for the return: 1,184"
    assert o["simulated"] is True
    facts = {f["label"]: f for f in o["facts"]}
    assert facts["Done on your behalf"]["value"] == "3 done"
    assert facts["Decided by you"]["value"] == "3 signed"
    assert len(facts["Decided by you"]["receipts"]) == 3
    assert facts["From start to last action"]["value"] == "7.7 days"
    assert [r["summary"] for r in o["receipts"]] == [
        "Run February to December",
        "Run the January batch",
        "Allow read-only access to the expense inbox",
    ]


def test_the_release_forecast_is_the_prototypes_simulation() -> None:
    """shared/data-relay.js `simulate()` in a browser: p 0.257, p50 18, p85 20, rollout's median 17."""
    run = FIXTURE.simulate()
    ship = sorted(run.ship)
    q = lambda p: ship[min(len(ship) - 1, int(p * (len(ship) - 1)))]  # noqa: E731 - the prototype's q
    assert (run.chance, q(0.5), q(0.85), q(0.1)) == (0.257, 18, 20, 15)
    assert run.median == {
        "platform": 0, "identity": 0, "sync": 8, "storage": 6,
        "desktop": 11, "mobile": 13, "observability": 9, "rollout": 17,
    }  # fmt: skip


def test_a_second_run_changes_nothing(seeded: tuple[Daemon, dict[str, str]]) -> None:
    d, ids = seeded
    before = _counts(d)
    again = FIXTURE.seed(d, KeyStore(d.data_dir))
    assert again == ids
    assert _counts(d) == before


def test_a_folder_with_a_persons_own_project_is_refused(tmp_path: Path) -> None:
    d = Daemon.open(tmp_path)
    try:
        d.spaces.create({"name": "My tax return", "brief": ""})
        with pytest.raises(FIXTURE.Refused):
            FIXTURE.seed(d, KeyStore(tmp_path))
        assert [s["name"] for s in d.spaces.list()] == ["My tax return"]
    finally:
        d.store.close()
    assert FIXTURE.main([str(tmp_path)]) == 2
