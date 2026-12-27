"""The engines track's wire shapes (ADR 0095) are the same on both sides: every key present on each, and
optional on one side exactly when it is on the other."""

from __future__ import annotations

from pathlib import Path

import pytest

from athena import contracts
from athena.routes_planned import PLANNED
from contract_kit import _py_keys, _ts_interface_keys

API = Path(__file__).resolve().parents[1] / "apps" / "desktop" / "src" / "lib" / "api.ts"


@pytest.mark.parametrize(
    "name", ["EngineOption", "EngineModels", "CandidateProbeBody", "ProbeSent", "CandidateProbe"]
)
def test_the_engine_shapes_match(name: str) -> None:
    assert _ts_interface_keys(name) == _py_keys(name), name


def test_the_new_keys_are_optional_where_they_may_be_absent() -> None:
    assert _py_keys("EngineOption")["sign_in_reason"] is True
    assert _py_keys("EngineModels")["reason"] is True
    body = _py_keys("CandidateProbeBody")
    assert body == {"model": True, "key": True, "preview": True, "text": True}
    probe = _py_keys("CandidateProbe")
    assert not probe["ok"] and not probe["engine"] and not probe["sent"]


def test_both_routes_are_built_and_the_client_reads_the_answer() -> None:
    assert "engine_candidate_probe" not in PLANNED and "engine_models" not in PLANNED
    assert contracts.ROUTES["engine_candidate_probe"] == "/engines/{id}/probe"
    assert contracts.ROUTES["engine_models"] == "/engines/{id}/models"
    # `endable`, not `request`: the call ends with the window that asked (ADR 0113)
    assert "endable<CandidateProbe>(" in API.read_text(encoding="utf-8")
