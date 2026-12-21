"""The contract the Lumen port builds on (docs/concepts/next-gen-ui/PORT.md, "Contract"): every shape it
adds is on both sides, key for key, optional on one side exactly when on the other; every enum it adds
has the same values in the same order in Python and TypeScript; every cap the same number."""

from __future__ import annotations

import re
import typing

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys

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
    "setup, voice, shell, locale (ADR 0082)": (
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
        "VoiceComponent",
        "VoiceStatus",
        "VoiceOption",
        "VoiceList",
        "VoiceInstallBody",
        "SpeakBody",
        "HearBody",
        "Heard",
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
    "setup, voice, shell, locale (ADR 0082)": (
        "Palette",
        "Locale",
        "TextDirection",
        "TalkMode",
        "TalkDetail",
        "TalkDelivery",
        "HearMode",
        "VoiceComponentKind",
        "VoiceComponentState",
        "HeardFormat",
    ),
    "engines, setup (ADR 0083)": (
        "PlanSignIn",
        "ModelListSource",
        "EngineId",
        "KeyProvider",
        "EngineReadiness",
    ),
    "channels, events (ADR 0084)": ("ConnectorKind", "ChannelKind", "AppEventType"),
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
    "setup, voice, shell, locale (ADR 0082)": (
        "TONE_DIAL_MIN",
        "TONE_DIAL_MAX",
        "VOICE_SPEED_MIN",
        "VOICE_SPEED_MAX",
        "VOICE_SPEAK_MAX",
    ),
    "engines, setup (ADR 0083)": ("LEDGER_MONTHS_MAX",),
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
