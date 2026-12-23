"""The contract the Lumen port builds on (docs/concepts/next-gen-ui/PORT.md, "Contract"): every shape it
adds is on both sides, key for key, optional on one side exactly when on the other; every enum it adds
has the same values in the same order in Python and TypeScript; every cap the same number. The voice is
ADR 0069's, whose shapes tests/test_contract_voice_links.py holds."""

from __future__ import annotations

import re
import typing
from pathlib import Path

from athena import contracts, routes_planned
from test_contract_parity import TS, _py_keys, _ts_interface_keys

API = (Path(__file__).resolve().parents[1] / "apps/desktop/src/lib/api.ts").read_text(encoding="utf-8")

#: The shapes each track's work rests on, by the ADR that sets them.
SHAPES = {
    "client": ("ExampleDeleted",),
    "buildup (ADR 0080)": (
        "Profile",
        "BudgetTerm",
        "Budget",
        "Condition",
        "PartLayout",
        "PlanPart",
        "PartChange",
        "QuestionOption",
        "MaterialItem",
        "KindMaterial",
        "MaterialMark",
        "KindPayload",
        "Question",
        "DevelopDefault",
        "PlanExample",
        "BuildUpPlan",
        "Answer",
        "BlueprintPart",
        "BlueprintLink",
        "Blueprint",
        "Picture",
        "BuildUpChange",
        "AccessGrant",
        "AssumedLine",
        "AccessSignature",
        "CarryLine",
        "BuildUp",
        "BuildUpList",
        "BuildUpAbandoned",
        "NewBuildUpBody",
        "BuildUpSayBody",
        "AnswerBody",
        "BuildUpSignBody",
        "WorkspaceSpec",
        "BuildUpSigned",
    ),
    "develop (ADR 0081)": (
        "OutcomeFact",
        "Outcome",
        "NextQuestion",
        "GrowStep",
        "GrowPreview",
        "KitLine",
        "ReuseRun",
        "ReusePreview",
        "ClosePreview",
        "SignField",
        "DevelopSignature",
        "DevelopView",
        "DevelopBody",
        "ReusePlaybook",
        "ReuseList",
        "ReuseDeleted",
        "ReuseStartBody",
        "DevelopAnswer",
    ),
    "setup, shell, locale (ADR 0082)": (
        "LocaleView",
        "LocaleBody",
        "WritingTone",
        "TalkingTone",
        "HearingTone",
        "Tone",
        "WritingToneBody",
        "TalkingToneBody",
        "HearingToneBody",
        "ToneBody",
    ),
    "engines, setup (ADR 0083)": (
        "EngineModel",
        "EngineModels",
        "CandidateProbeBody",
        "LedgerMonth",
        "UnmeteredEngine",
        "GlobalSpend",
        "GlobalSpendBody",
    ),
    "reply threads, character": (
        "CharacterAxes",
        "Character",
        "CharacterPresetDef",
        "OutlineSlot",
        "OutlinePart",
        "SpacePatch",
        "SpaceSummary",
        "Block",
        "ItemBody",
        "CheckItem",
    ),
    # How a page comes together (COMPOSITION.md): the decision panel, a checklist line's cost and its layer,
    # the blueprint graphic, and the look's palette.
    "composition": (
        "PictureRef",
        "ShapeOption",
        "ShapeAsk",
        "AskSayBody",
        "OutlinePart",
        "ItemBody",
        "CheckItem",
        "DetailOption",
        "LetterDraft",
        "ItemDetail",
        "ChooseBody",
        "OverviewTile",
        "ListingRow",
        "OverviewSpec",
        "BlockValue",
        "Character",
        "CharacterPresetDef",
    ),
}

ENUMS = {
    "buildup (ADR 0080)": (
        "ProfileRecurrence",
        "ProfileHorizon",
        "ProfileExpertise",
        "ProfileEvidence",
        "BudgetTermName",
        "IntakeMode",
        "Archetype",
        "QuestionModule",
        "QuestionKind",
        "AnswerSource",
        "PartRole",
        "PartSourceKind",
        "PartGlyph",
        "PartState",
        "ConditionOp",
        "DevelopPath",
        "BuildUpState",
    ),
    "develop (ADR 0081)": ("StepState",),
    "setup, shell, locale (ADR 0082)": (
        "Palette",
        "Locale",
        "TextDirection",
        "TalkMode",
        "TalkDetail",
        "TalkDelivery",
        "HearMode",
    ),
    "engines, setup (ADR 0083)": (
        "PlanSignIn",
        "ModelListSource",
        "EngineId",
        "KeyProvider",
        "EngineReadiness",
    ),
    "channels, events (ADR 0084)": ("ConnectorKind", "ChannelKind", "AppEventType"),
    "reply threads, character": (
        "CharacterPreset",
        "CharacterWarmth",
        "CharacterVoice",
        "CharacterDensity",
        "CharacterShape",
        "CharacterMaterial",
        "CharacterTempo",
        "CharacterBy",
        "PartVariant",
        "SlotState",
    ),
    "composition": (
        "OutlineMode",
        "AskKind",
        "OptionApproach",
        "KeepLife",
        "PictureOrigin",
        "ItemDetailKind",
        "OverviewKind",
        "BlockKind",
    ),
}

CAPS = {
    "buildup (ADR 0080)": (
        "BUDGET_MIN",
        "BUDGET_MAX",
        "BUILDUP_SENTENCE_MAX",
        "BUILDUP_TITLE_MAX",
        "PART_LABEL_MAX",
        "OPTION_LABEL_MAX",
    ),
    "develop (ADR 0081)": ("OUTCOME_FACTS_MAX",),
    "setup, shell, locale (ADR 0082)": (
        "TONE_DIAL_MIN",
        "TONE_DIAL_MAX",
        "VOICE_SPEED_MIN",
        "VOICE_SPEED_MAX",
    ),
    "engines, setup (ADR 0083)": ("LEDGER_MONTHS_MAX",),
    "reply threads, character": (
        "CHARACTER_WHY_MAX",
        "ITEM_GROUP_MAX",
        "OUTLINE_SLOTS_MAX",
        "OUTLINE_HOLDS_MAX",
    ),
    "composition": ("ASKS_CEILING", "OPTIONS_CEILING", "OPTION_NOTE_MAX", "OVERVIEW_TILES_MAX"),
}


def _ts_union_in_order(name: str) -> list[str]:
    m = re.search(rf"export type {name} =([^;]+);", TS)
    assert m, name
    return re.findall(r"\"(\w+)\"", m.group(1))


def test_port_shapes_match() -> None:
    for track, names in SHAPES.items():
        for name in names:
            assert _ts_interface_keys(name) == _py_keys(name), (track, name)


def test_port_enums_match_in_order() -> None:
    for track, names in ENUMS.items():
        for name in names:
            assert _ts_union_in_order(name) == list(typing.get_args(getattr(contracts, name))), (track, name)


def test_port_caps_match() -> None:
    for track, caps in CAPS.items():
        for cap in caps:
            m = re.search(rf"export const {cap} = ([\d_.]+);", TS)
            assert m and float(m.group(1).replace("_", "")) == getattr(contracts, cap), (track, cap)


def test_built_route_answers_are_named() -> None:
    # A route the client wraps answers a named shape (api.ts), here the example a person took out.
    assert typing.get_args(typing.get_type_hints(contracts.ExampleDeleted)["deleted"]) == (True,)


def test_the_build_up_stream_carries_the_turn_events_and_the_build_up() -> None:
    members = typing.get_args(contracts.BuildUpEvent)
    kinds = [typing.get_args(typing.get_type_hints(m)["type"])[0] for m in members]
    assert kinds == ["start", "text", "buildup", "done", "error"]
    m = re.search(r"export type BuildUpEvent = TurnStamp &(.*?)\n  \);", TS, re.S)
    assert m and re.findall(r"type: \"(\w+)\"", m.group(1)) == kinds


def _ts_table(name: str) -> str:
    m = re.search(rf"export const {name}[^=]*=\s*\{{(.*?)\n\}};", TS, re.S)
    assert m, name
    return m.group(1)


def test_the_character_presets_are_the_same_table_on_both_sides() -> None:
    # ADR NEXT-a (lumen.md): each preset's six axes and hue, key for key and in the same order.
    # COMPOSITION.md 7: a preset may name the palette it wears.
    rows = re.findall(
        r'^\s+(\w+): \{ axes: \{ (.*?) \}, hue: (\d+)(?:, palette: "(\w+)")? \},$',
        _ts_table("CHARACTER_PRESETS"),
        re.M,
    )
    ts = {
        name: {"axes": dict(re.findall(r'(\w+): "(\w+)"', axes)), "hue": int(hue)}
        | ({"palette": palette} if palette else {})
        for name, axes, hue, palette in rows
    }
    assert list(ts) == list(contracts.CHARACTER_PRESETS) == list(typing.get_args(contracts.CharacterPreset))
    assert ts == contracts.CHARACTER_PRESETS
    axes = list(contracts.CharacterAxes.__annotations__)
    for name, preset in contracts.CHARACTER_PRESETS.items():
        assert list(preset["axes"]) == axes, name
        hints = typing.get_type_hints(contracts.CharacterAxes)
        for axis, value in preset["axes"].items():
            assert value in typing.get_args(hints[axis]), (name, axis)
        assert 0 <= preset["hue"] <= contracts.HUE_MAX, name
        assert preset.get("palette", "lumen") in typing.get_args(contracts.Palette), name


def test_the_variants_each_kind_takes_are_the_same_on_both_sides() -> None:
    rows = re.findall(r"^\s+(\w+): \[(.*?)\],$", _ts_table("VARIANTS"), re.M)
    ts = {kind: tuple(re.findall(r'"(\w+)"', names)) for kind, names in rows}
    assert ts == contracts.VARIANTS
    kinds, variants = set(typing.get_args(contracts.BlockKind)), set(typing.get_args(contracts.PartVariant))
    for kind, names in contracts.VARIANTS.items():
        assert kind in kinds and set(names) <= variants and names[0] == "plain", kind


def _ts_event_keys(kind: str) -> dict[str, bool]:
    """A turn event's keys as the TurnEvent union spells them inline, each mapped to whether optional."""
    m = re.search(rf"\| \{{ type: \"{kind}\";(.*?)\}}\n", TS)
    assert m, kind
    return {"type": False} | {k: bool(q) for k, q in re.findall(r"(\w+)(\??):", m.group(1))}


def test_the_outline_and_slot_events_match_key_for_key() -> None:
    # The stamp (turn_id, seq) is TurnStamp's, optional on the TypeScript side for recorded events.
    stamp = set(contracts.TurnStamp.__annotations__)
    for kind, name in (("outline", "OutlineEvent"), ("slot", "SlotEvent")):
        py = {k: v for k, v in _py_keys(name).items() if k not in stamp}
        assert _ts_event_keys(kind) == py, name


# --- how a page comes together (COMPOSITION.md) ----------------------------------------------------------


def test_the_celebration_wears_pearl_and_no_other_preset_names_a_palette() -> None:
    # COMPOSITION.md 7: the wedding turns light; every other look keeps the person's palette.
    named = {name: p["palette"] for name, p in contracts.CHARACTER_PRESETS.items() if "palette" in p}
    assert named == {"celebration": "pearl"}


def test_the_outline_event_and_part_carry_the_reply_mode() -> None:
    hints = typing.get_type_hints(contracts.OutlineEvent, include_extras=True)
    assert typing.get_args(typing.get_args(hints["mode"])[0]) == ("answer", "questions")
    assert _ts_event_keys("outline")["mode"] is True
    assert _py_keys("OutlinePart")["mode"] is True


def test_the_detail_stream_carries_the_turn_events_and_the_layer() -> None:
    members = typing.get_args(contracts.DetailStreamEvent)
    kinds = [typing.get_args(typing.get_type_hints(m)["type"])[0] for m in members]
    assert kinds == ["start", "text", "detail", "done", "error"]
    m = re.search(r"export type DetailStreamEvent = TurnStamp &(.*?)\n  \);", TS, re.S)
    assert m and re.findall(r"type: \"(\w+)\"", m.group(1)) == kinds
    assert re.search(r'\| \{ type: "detail"; detail: ItemDetail \}', m.group(1))
    stamp = set(contracts.TurnStamp.__annotations__)
    assert {k: v for k, v in _py_keys("DetailEvent").items() if k not in stamp} == {
        "type": False,
        "detail": False,
    }


def test_the_detail_layer_is_not_a_chat_turn_event() -> None:
    # The layer streams on its own route; a chat turn's stream never carries it.
    m = re.search(r"export type TurnEvent =(.*?);\n", TS, re.S)
    assert m and 'type: "detail"' not in m.group(1)


def test_the_overview_is_a_part_the_composer_never_offers() -> None:
    # BlockKind gains overview, drawn by a need's fourth thread only: the composer's kit and show_blocks
    # leave it out, so the report's vocabulary stays at VOCAB.
    from athena.report import chat, vocab

    assert "overview" in typing.get_args(contracts.BlockKind)
    assert "overview" not in vocab.BLOCKS and "overview" not in chat.CHAT_KINDS
    assert contracts.VOCAB == 4
    assert typing.get_type_hints(contracts.BlockValue)["overview"] is contracts.OverviewSpec
    assert _py_keys("BlockValue")["overview"] is True


#: COMPOSITION.md's routes, by the package that builds each (routes_planned answers 501 until it does).
COMPOSITION_ROUTES = {
    "space_ask_say": ("panel", ("POST",)),
    "space_item_detail": ("detail", ("GET", "POST")),
    "space_item_choose": ("detail", ("POST",)),
    "space_picture": ("detail", ("GET",)),
    "space_overview": ("overview", ("GET",)),
}


#: Those its package built: taken out of routes_planned, served by the package.
COMPOSITION_BUILT = frozenset({"space_ask_say", "space_picture", "space_item_detail", "space_item_choose"})


def test_the_composition_routes_are_named_planned_by_their_package_and_wrapped_by_the_client() -> None:
    for key, (track, methods) in COMPOSITION_ROUTES.items():
        if key in COMPOSITION_BUILT:
            assert key not in routes_planned.PLANNED and f"ROUTES.{key}," in API, key
            continue
        planned = routes_planned.PLANNED[key]
        assert (planned.track, planned.methods) == (track, methods), key
        assert f"ROUTES.{key}," in API, key
    # a line's layer is addressed by a record id: an item's key, `<list>/<text>`, holds a slash
    assert (
        "{record_id}"
        in contracts.ROUTES["space_item_detail"]
        == contracts.ROUTES["space_item_choose"].replace("choose", "detail")
    )
