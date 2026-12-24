"""The daemon's words travel as codes: `Phrase` and every field's `_code` beside it are on both sides of the
wire contract, optional on both, in the shape of the field they word."""

from __future__ import annotations

import re
import typing

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys

#: Every shape that carries a code, and the fields it words.
WORDED = {
    "ErrorBody": ("reason",),
    "EngineOption": ("reason", "sign_in_reason"),
    "RetentionLine": ("what", "kept"),
    "Retention": ("stopped", "elsewhere", "erase"),
    "Card": ("label",),
    "MissionBeat": ("label",),
    "Mission": ("note",),
    "TwinSummary": ("paused_because",),
    "ConnectFlow": ("detail",),
    "RoutineRun": ("note",),
    "OutcomeFact": ("label", "value", "basis"),
    "Outcome": ("headline", "line", "missing"),
    "NextQuestion": ("ask",),
    "GrowStep": ("when", "label", "detail"),
    "GrowPreview": ("carry",),
    "KitLine": ("label", "detail"),
    "ReuseRun": ("label", "basis"),
    "ReusePreview": ("unit", "left_out"),
    "ClosePreview": ("keep", "remove", "revoke"),
    "SignField": ("label", "value"),
    "DevelopSignature": ("title", "checks"),
    "DevelopView": ("because", "why", "missing"),
    "ReusePlaybook": ("left_out",),
}


def test_a_phrase_is_the_same_on_both_sides() -> None:
    assert _ts_interface_keys("Phrase") == _py_keys("Phrase") == {"code": False, "values": False}
    assert "export type PhraseValue = number | string | (string | Phrase)[] | Phrase;" in TS


def test_every_worded_field_has_its_code_beside_it_on_both_sides() -> None:
    for name, fields in WORDED.items():
        ts, py = _ts_interface_keys(name), _py_keys(name)
        assert ts == py, name
        for field in fields:
            assert field in py, (name, field)
            assert py.get(f"{field}_code") is True, (name, f"{field}_code is optional")


def test_a_code_has_the_shape_of_the_field_it_words() -> None:
    phrase = f"{contracts.Phrase.__module__}.Phrase"
    for name, fields in WORDED.items():
        hints = typing.get_type_hints(getattr(contracts, name))
        for field in fields:
            words, code = repr(hints[field]), repr(hints[f"{field}_code"])
            if "list[" in words:
                assert code == f"list[{phrase}]", (name, field, code)
            elif "dict[" in words:
                assert code.startswith("dict[") and code.endswith(f"{phrase}]"), (name, field)
            else:
                assert code == f"<class '{phrase}'>", (name, field, code)


def test_every_stream_error_may_carry_its_code() -> None:
    assert "reason_code" in typing.get_type_hints(contracts.ErrorEvent)
    plain = re.findall(r'\{ type: "error"; error: ErrorWord; reason: string \}', TS)
    assert plain == [], "a stream's error event without reason_code"
