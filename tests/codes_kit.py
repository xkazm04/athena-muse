"""Holding a daemon answer to its codes: every `<field>_code` beside a field words that field's English, in
the field's shape, with values the registry's slots name."""

from __future__ import annotations

from typing import Any

from athena.codes import REGISTRY, english, slots


def _phrases(value: Any) -> list[dict[str, Any]]:
    """Every phrase inside a phrase's values, the phrase itself first."""
    out = [value]
    for v in value["values"].values():
        items = v if isinstance(v, list) else [v]
        for item in items:
            if isinstance(item, dict):
                out.extend(_phrases(item))
    return out


def check_phrase(phrase: Any, english_text: str, where: str) -> None:
    assert isinstance(phrase, dict) and set(phrase) == {"code", "values"}, where
    for p in _phrases(phrase):
        assert p["code"] in REGISTRY, f"{where}: {p['code']} is not in the registry"
        assert set(p["values"]) == slots(REGISTRY[p["code"]]), f"{where}: {p['code']} values"
    whole = english(phrase)
    if english_text.endswith("…"):  # a label cut to fit (codes.clipped): its English starts the same
        assert whole.startswith(english_text[:-1]), f"{where}: {whole!r} does not start {english_text!r}"
        return
    assert whole == english_text, f"{where}: {whole!r} != {english_text!r}"


def worded(answer: Any, where: str = "") -> list[str]:
    """Checks every code in a daemon answer against the English beside it; answers the codes it read."""
    seen: list[str] = []
    if isinstance(answer, list):
        for i, item in enumerate(answer):
            seen += worded(item, f"{where}[{i}]")
        return seen
    if not isinstance(answer, dict):
        return seen
    for key, value in answer.items():
        if key.endswith("_code"):
            field = key.removesuffix("_code")
            assert field in answer, f"{where}.{key} has no {field} beside it"
            text = answer[field]
            if isinstance(text, str):
                check_phrase(value, text, f"{where}.{key}")
                seen.append(value["code"])
            elif isinstance(text, list):
                assert isinstance(value, list) and len(value) == len(text), f"{where}.{key} length"
                for i, (p, t) in enumerate(zip(value, text, strict=True)):
                    check_phrase(p, t, f"{where}.{key}[{i}]")
                    seen.append(p["code"])
            else:
                assert isinstance(value, dict) and set(value) == set(text), f"{where}.{key} keys"
                for k, p in value.items():
                    check_phrase(p, text[k], f"{where}.{key}.{k}")
                    seen.append(p["code"])
        else:
            seen += worded(value, f"{where}.{key}")
    return seen
