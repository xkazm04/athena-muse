"""The voice and connected-app shapes (spark llm-tooling-wiring) are the same on both sides of the wire."""

from __future__ import annotations

import re
import typing

import pytest

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys, _ts_union

UNIONS = ("VoiceEngine", "VoiceState", "VoiceDirection", "VoiceMoment", "LinkTool", "LinkState")
SHAPES = (
    "VoiceSide",
    "VoiceName",
    "VoiceStatus",
    "VoiceBody",
    "VoiceInstallBody",
    "VoiceHeard",
    "VoiceSayBody",
)
SHAPES += (
    "VoiceSessionNew",
    "VoiceSession",
    "VoiceQueued",
    "VoiceSessionEnded",
    "VoiceSessionFinishing",
    "VoiceNote",
)
SHAPES += ("LinkNew", "Link", "LinkList", "LinkConfig")


@pytest.mark.parametrize("name", UNIONS)
def test_unions_match(name: str) -> None:
    assert _ts_union(name) == set(typing.get_args(getattr(contracts, name)))


@pytest.mark.parametrize("name", SHAPES)
def test_shapes_match(name: str) -> None:
    assert _ts_interface_keys(name) == _py_keys(name)


@pytest.mark.parametrize(
    "cap", ["VOICE_SAY_MAX", "SPOKEN_MAX", "VOICE_HEAR_MAX_S", "LINKS_MAX", "LINK_LABEL_MAX"]
)
def test_caps_match(cap: str) -> None:
    m = re.search(rf"export const {cap} = (\d+);", TS)
    assert m and int(m.group(1)) == getattr(contracts, cap)


def test_the_daemons_own_cards_are_never_tools() -> None:
    assert contracts.CATALOG["link_grant"] == contracts.CATALOG["project_start"] == "gated"
    assert not {"link_grant", "project_start"} & set(typing.get_args(contracts.LinkTool))
