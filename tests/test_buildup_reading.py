"""What the planning prompt asks for and what the door takes are one list: a value the door requires and the
prompt never names is a plan refused for something nobody could know."""

from __future__ import annotations

import typing
from typing import Any

import pytest

from athena.buildup import reading
from athena.contracts import buildup

FIELDS: dict[str, Any] = {
    "recurrence": buildup.ProfileRecurrence,
    "horizon": buildup.ProfileHorizon,
    "expertise": buildup.ProfileExpertise,
    "evidence": buildup.ProfileEvidence,
    "intake": buildup.IntakeMode,
    "archetype": buildup.Archetype,
    "module": buildup.QuestionModule,
    "op": buildup.ConditionOp,
    "role": buildup.PartRole,
    "path": buildup.DevelopPath,
    "glyph": buildup.PartGlyph,
}


@pytest.mark.parametrize("field", FIELDS)
def test_the_prompt_names_every_value_the_door_takes(field: str) -> None:
    asked = reading._SCHEMA.split(f'"{field}": ', 1)[1].split('",', 1)[0].split('"}', 1)[0]
    words = set(asked.replace("[", " ").replace('"', " ").replace(":", " ").replace(",", " ").split())
    assert set(typing.get_args(FIELDS[field])) <= words, asked
