"""The Python and TypeScript contracts name the same routes, catalog, caps and enum values."""

from __future__ import annotations

import re
import typing
from pathlib import Path

from athena import contracts

TS = (Path(__file__).resolve().parents[1] / "apps/desktop/src/lib/contract.ts").read_text(encoding="utf-8")


def _ts_object(name: str) -> dict[str, str]:
    m = re.search(rf"export const {name}[^=]*=\s*\{{(.*?)\n\}}", TS, re.S)
    assert m, name
    return dict(re.findall(r"(\w+):\s*\"?([\w/{}-]+)\"?", m.group(1)))


def _ts_union(name: str) -> set[str]:
    m = re.search(rf"export type {name} =([^;]+);", TS)
    assert m, name
    return set(re.findall(r"\"(\w+)\"", m.group(1)))


def test_routes_match() -> None:
    assert _ts_object("ROUTES") == contracts.ROUTES


def test_catalog_matches() -> None:
    assert _ts_object("CATALOG") == dict(contracts.CATALOG)


def test_caps_match() -> None:
    drafts = ("FOLLOW_UPS_MAX", "REPAIRS_MAX", "SKETCH_NODES_MAX", "LABEL_MAX", "NEED_MAX", "DETAIL_MAX")
    drafts += ("ASK_TEXT_MAX", "SUGGESTIONS_MIN", "SUGGESTIONS_MAX")
    twins = ("TWINS_MAX", "SAMPLES_MAX", "BAR_MIN", "BAR_MAX", "BAR_DEFAULT", "RISKS_MAX")
    twins += ("POLL_SECONDS_DEFAULT", "DIAL_MIN", "DIAL_MAX", "THREADS_MAX", "SNIPPET_MAX", "GOALS_MAX")
    twins += ("AUTO_HOURS_DEFAULT", "AUTO_HOURS_MAX", "AUTO_SENDS_DEFAULT", "AUTO_SENDS_MAX")
    twins += ("TWIN_RULES_MAX", "RULE_ITEMS_MAX")
    for cap in (
        "NAME_MAX",
        "BRIEF_MAX",
        "APPS_MAX",
        "SITES_MAX",
        "SITE_FRESH_S",
        "SPACES_MAX",
        "AGENTS_MAX",
        "AGENT_LABEL_MAX",
        "AGENT_MINUTES_DEFAULT",
        "AGENT_MINUTES_MAX",
        "AGENT_CALLS_MAX",
        "AGENT_FILE_MB_MAX",
        "AGENT_NOTE_MAX",
        "AGENT_NOTES_LIST_MAX",
        "CARD_WAIT_MAX_S",
        "HUE_MAX",
        "TEXT_MAX",
        "SELECTION_MAX",
        "SELECTION_REF_MAX",
        "VOCAB",
        "LINES_MAX",
        "COLUMNS_MAX",
        *drafts,
        *twins,
    ):
        m = re.search(rf"export const {cap} = (\d+);", TS)
        assert m and int(m.group(1)) == getattr(contracts, cap), cap


def test_enums_match() -> None:
    names = ("ErrorWord", "EngineId", "KeySource", "MemoryKind", "Role", "ActionClass", "CardState")
    chores = ("SenseName", "FeaturedStatus", "BenchWord", "ChoreOrigin")
    drafts = (
        "DraftStep",
        "Slot",
        "SketchKind",
        "NodeOrigin",
        "SketchOpName",
        "Mark",
        "DraftVerdict",
        "StageView",
    )
    twins = ("Place", "ChannelKind", "Autonomy", "TwinState", "ChannelStatus", "ChannelHealth")
    twins += (
        "MissionState",
        "SendDecision",
        "WaitReason",
        "TwinMark",
        "ChoreKind",
        "DialSource",
        "TwinTurnSide",
    )
    twins += ("TwinMessageKind", "PieceOpName", "SetupPanel", "FactSuggest", "ConnectState", "MissionSource")
    browser = ("HandReason", "WheelState", "SiteAccess", "AccessState", "AccessAct")
    browser += ("AgentState", "CardWord")
    for name in (
        *names,
        "Verdict",
        "RecordKind",
        "BlockKind",
        "Surface",
        "ActionName",
        "AppEventType",
        "Region",
        *chores,
        *drafts,
        *twins,
        *browser,
    ):
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name


def test_proof_op_matches() -> None:
    # ">=" is not a word, so _ts_union cannot read it; the operators are named here.
    assert set(typing.get_args(contracts.ProofOp)) == {">=", "<="}
    assert 'export type ProofOp = ">=" | "<=";' in TS


def test_list_envelopes_match() -> None:
    envelopes = (("SpaceList", "spaces"), ("TurnList", "turns"), ("CardList", "cards"))
    twins = (("ConnectionList", "connections"), ("ThreadList", "threads"), ("GoalList", "goals"))
    envelopes += (("FileList", "files"), ("SiteList", "sites"))
    envelopes += (("AgentList", "agents"), ("AgentNoteList", "notes"))
    for name, key in (*envelopes, ("ChoreList", "chores"), ("ExpectedList", "expected"), *twins):
        assert list(getattr(contracts, name).__annotations__) == [key], name
        assert re.search(rf"export interface {name} \{{\s*{key}: \w+\[\];\s*\}}", TS), name


def _py_event_types(*classes: type) -> set[str]:
    return {typing.get_args(typing.get_type_hints(c)["type"])[0] for c in classes}


def _ts_event_types(name: str) -> set[str]:
    m = re.search(rf"export type {name} =(.*?);\n", TS, re.S)
    assert m, name
    return set(re.findall(r'type: "(\w+)"', m.group(1)))


def test_stream_event_types_match() -> None:
    c = contracts
    turn = (c.StartEvent, c.TextEvent, c.ToolEvent, c.CardEvent, c.DoneEvent, c.ErrorEvent)
    stage = (c.SketchEvent, c.AskEvent, c.CoverageEvent)
    # A chat turn may also show report parts (ADR 0022); the setup conversation's stream does not.
    # A chat turn also says what her instructions recalled before her reply (ADR 0048), and while speaking
    # is on, her spoken line (voicelines).
    # A once-need's turn also sends its shaping asks and its offer to keep it (LIFECYCLE.md), and with
    # threads on, the page's outline and each slot's state (ADR NEXT-e, needs.md).
    chat = (c.BlocksEvent, c.RecalledEvent, c.SpokenEvent, c.ShapeEvent, c.OfferEvent)
    chat += (c.OutlineEvent, c.SlotEvent)
    assert _ts_event_types("TurnEvent") == _py_event_types(*turn, *chat, *stage)
    author = (c.AuthorWriting, c.AuthorRepair, c.AuthorWritten, c.AuthorFailed, c.ErrorEvent)
    assert _ts_event_types("AuthorEvent") == _py_event_types(*author)
    rehearsal = (c.RehearsalPhase, c.RehearsalCard, c.RehearsalScored, c.ErrorEvent)
    assert _ts_event_types("RehearsalEvent") == _py_event_types(*rehearsal)
    setup = (c.TwinSketchEvent, c.TwinAskEvent, c.TwinCoverageEvent)
    assert _ts_event_types("TwinSetupEvent") == _py_event_types(*turn, *setup)
    twin_rehearsal = (c.TwinTurnEvent, c.TwinOutcomeEvent, c.ErrorEvent)
    assert _ts_event_types("TwinRehearsalEvent") == _py_event_types(*twin_rehearsal)


def test_draft_shapes_match() -> None:
    # Every key of every draft shape is on both sides; TS optional keys end in "?".
    shapes = ("SketchNode", "Sketch", "SketchOp", "Ask", "ExpectedCard", "KeyMark", "MissingCard")
    shapes += ("NeverLine", "PracticeApp")
    bodies = ("SayBody", "ConfirmBody", "DropBody", "KeyBody", "VerdictBody", "DraftAbandoned")
    for name in (*shapes, "DraftKey", "Draft", *bodies):
        m = re.search(rf"export interface {name} \{{(.*?)\n\}}", TS, re.S)
        assert m, name
        ts_keys = set(re.findall(r"^\s+(\w+)\??:", m.group(1), re.M))
        assert ts_keys == set(getattr(contracts, name).__annotations__), name


def _ts_interface_keys(name: str) -> dict[str, bool]:
    """An interface's keys, its parent's included, each mapped to whether it is optional."""
    m = re.search(rf"export interface {name}(?: extends (\w+))? \{{(.*?)\n\}}", TS, re.S)
    assert m, name
    keys = _ts_interface_keys(m.group(1)) if m.group(1) else {}
    keys.update({k: bool(q) for k, q in re.findall(r"^\s+(\w+)(\??):", m.group(2), re.M)})
    return keys


def _py_keys(name: str) -> dict[str, bool]:
    hints = typing.get_type_hints(getattr(contracts, name), include_extras=True)
    return {k: typing.get_origin(v) is typing.NotRequired for k, v in hints.items()}


def test_twin_shapes_match() -> None:
    # Every key of every twin shape is on both sides, and optional on one side exactly when it is on
    # the other: an absent value is an omitted key (never null) on both.
    shapes = ("Piece", "StyleDial", "Sample", "NotionPage", "ChorePreset", "MemoryFact", "AutonomySplit")
    shapes += ("AutoGrant", "TwinRule")
    shapes += ("TwinChannel", "MissionBeat", "MissionTurn", "TwinFiled", "Mission", "TwinDraft", "TwinWeek")
    shapes += ("TwinSummary", "TwinAsk", "TwinDetail", "TwinStats", "PieceOp", "Connection")
    shapes += ("ConnectFlow", "TwinPreview", "TaskInbox", "ThreadSummary")
    bodies = (
        "NewTwinBody",
        "TwinSayBody",
        "PiecesBody",
        "SamplesBody",
        "DialsBody",
        "PagesBody",
        "ChoresBody",
    )
    bodies += ("AutonomyBody", "MemoryBody", "RehearseBody", "MarkBody", "NewMissionBody", "ConnectBody")
    bodies += ("DecisionEdit", "DecisionBody", "GoalsBody", "TwinRuleBody", "TwinChannelBody")
    for name in (*shapes, "TwinPage", "ConnectionList", *bodies):
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_twin_page_envelope_matches() -> None:
    assert list(contracts.TwinPage.__annotations__) == ["twins", "stats"]
    assert re.search(r"export interface TwinPage \{\s*twins: TwinSummary\[\];\s*stats: TwinStats;\s*\}", TS)


def test_place_coverage_has_one_key_per_place() -> None:
    places = list(typing.get_args(contracts.Place))
    assert list(contracts.PlaceCoverage.__annotations__) == places
    assert "export type PlaceCoverage = Record<Place, CoverageValue>;" in TS


def test_twin_actions_are_gated() -> None:
    assert contracts.CATALOG["twin_send"] == contracts.CATALOG["twin_note"] == "gated"


def test_settings_match() -> None:
    # ADR 0012: the settings enums and shapes, optional on one side exactly when on the other.
    unions = ("ThemeChoice", "TypeScale", "MotionChoice", "EngineSource", "EngineReadiness")
    unions += ("EngineDestination", "EngineBilling", "EngineAuth", "EngineCapability", "KeyProvider")
    for name in unions:
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name
    shapes = ("Look", "LookBody", "EngineOption", "SettingsView", "EngineChoiceBody", "EngineStatus")
    shapes += ("LocalOnlyBody", "KeySources", "EngineKeyBody", "SpaceEngineBody")
    for name in (*shapes, "AppEvent"):
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_site_shapes_match() -> None:
    # ADR 0014: a project's sites and the access step, optional on one side exactly when on the other.
    for name in ("NodeSite", "SketchNode", "DraftSite", "Draft", "AccessBody", "Site", "SiteBody"):
        assert _ts_interface_keys(name) == _py_keys(name), name
    assert _ts_interface_keys("SignInStarted") == _py_keys("SignInStarted")


def test_turn_parts_match() -> None:
    # Her window: a settled turn's parts, key for key, and the same members in the union.
    for name in ("Turn", "TextPart", "ToolPart", "CardPart", "BlocksPart", "ShownBlocks"):
        assert _ts_interface_keys(name) == _py_keys(name), name
    m = re.search(r"export const CHAT_BLOCKS_MAX = (\d+);", TS)
    assert m and int(m.group(1)) == contracts.CHAT_BLOCKS_MAX
    m = re.search(r"export type TurnPart = ([^;]+);", TS)
    assert m
    assert {s.strip() for s in m.group(1).split("|")} == {
        c.__name__ for c in typing.get_args(contracts.TurnPart)
    }


def test_app_shapes_match() -> None:
    # Apps by kind (ADR 0025, 0026): every shape on both sides, optional on one exactly when on the other.
    shapes = ("AppTool", "AppRemote", "App", "AppList", "AppNew", "AppRemoteNew", "OfferedApp", "OfferedList")
    for name in (*shapes, "PeerAppCall", "AppAnswer", "AppPatch"):
        assert _ts_interface_keys(name) == _py_keys(name), name
    for enum in ("AppKind", "AppStatus"):
        assert _ts_union(enum) == set(typing.get_args(getattr(contracts, enum))), enum
    for cap in ("APP_LABEL_MAX", "APP_TOOLS_MAX", "APP_TOOL_NAME_MAX", "APP_CALL_TIMEOUT_S", "APP_IDLE_S"):
        m = re.search(rf"export const {cap} = (\d+);", TS)
        assert m and int(m.group(1)) == getattr(contracts, cap), cap
    for cap in ("APP_FILE_MAX_BYTES", "DEVICE_APPS_MAX"):
        m = re.search(rf"export const {cap} = (\d+);", TS)
        assert m and int(m.group(1)) == getattr(contracts, cap), cap


def test_memory_shapes_match() -> None:
    # ADR 0038, 0039: memory's shapes, its caps and who wrote a row, optional on one side exactly when
    # on the other.
    for name in ("MemoryRow", "ForgottenRow", "ForgottenList", "MemoryText", "MemoryMoveBody"):
        assert _ts_interface_keys(name) == _py_keys(name), name
    for name in ("MemoryDetail", "MemorySettings", "MemorySettingsBody", "CoreRecallBody", "SpaceSummary"):
        assert _ts_interface_keys(name) == _py_keys(name), name
    assert _ts_union("MemoryBy") == set(typing.get_args(contracts.MemoryBy))
    # ADR 0052: what a paired device withdrew, and the conflicts kept aside.
    for name in ("MemoryConflict", "MemoryConflicts"):
        assert _ts_interface_keys(name) == _py_keys(name), name
    assert _ts_union("MarkWhy") == set(typing.get_args(contracts.MarkWhy))
    for cap in ("MEMORY_TEXT_MAX", "MEMORY_UNDO_S", "EPISODE_DAYS_MAX", "CONFLICTS_LISTED"):
        m = re.search(rf"export const {cap} = (\d+);", TS)
        assert m and int(m.group(1)) == getattr(contracts, cap), cap


def test_since_shapes_match() -> None:
    # What changed since the person looked, and up to where they saw it.
    for name in ("SinceAnswer", "SeenBody", "SeenAnswer", "ChangeItem"):
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_manner_shapes_match() -> None:
    # ADR 0040: Athena's own manner, its enums and shapes, optional on one side exactly when on the other.
    for name in ("MannerLength", "MannerWarmth", "MannerChallenge", "MannerCheckins"):
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name
    for name in ("Manner", "MannerBody", "SettingsView"):
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_project_phase_matches() -> None:
    # A project's life (docs/features/projects.md): the phase, its body and the error a closed one answers.
    assert _ts_union("SpacePhase") == set(typing.get_args(contracts.SpacePhase))
    assert _ts_interface_keys("PhaseBody") == _py_keys("PhaseBody")
    for name in ("ComposerDraft", "ComposerDraftBody"):  # ADR 0050
        assert _ts_interface_keys(name) == _py_keys(name), name
    assert "space_closed" in _ts_union("ErrorWord")


def test_export_shapes_match() -> None:
    # Leaving with your data (docs/features/export.md): the bundle and its manifest, key for key.
    for name in ("ExportLeftOut", "ExportManifest", "ExportSettings", "ExportBundle"):
        assert _ts_interface_keys(name) == _py_keys(name), name
    m = re.search(r"export const EXPORT_SCHEMA = (\d+);", TS)
    assert m and int(m.group(1)) == contracts.EXPORT_SCHEMA
