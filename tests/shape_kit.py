"""A deep check that a value keeps to a contract shape: every required key, no unknown key, no null,
enums in range, all the way down through lists, maps and nested shapes."""

from __future__ import annotations

import types
import typing
from typing import Any


def conforms(value: Any, hint: Any, where: str = "$") -> None:
    if hint is Any:
        return
    origin = typing.get_origin(hint)
    if typing.is_typeddict(hint):
        assert isinstance(value, dict), (where, value)
        hints = typing.get_type_hints(hint, include_extras=True)
        assert set(value) <= set(hints), (where, hint.__name__, sorted(set(value) - set(hints)))
        for name, field in hints.items():
            optional = typing.get_origin(field) is typing.NotRequired
            inner = typing.get_args(field)[0] if optional else field
            if name not in value:
                assert optional, (where, hint.__name__, f"missing {name}")
                continue
            assert value[name] is not None, (where, name)
            conforms(value[name], inner, f"{where}.{name}")
    elif origin is typing.Literal:
        assert value in typing.get_args(hint), (where, value, typing.get_args(hint))
    elif origin is list:
        assert isinstance(value, list), (where, value)
        (item,) = typing.get_args(hint)
        for i, v in enumerate(value):
            conforms(v, item, f"{where}[{i}]")
    elif origin is dict:
        assert isinstance(value, dict), (where, value)
        key, item = typing.get_args(hint)
        for k, v in value.items():
            conforms(k, key, f"{where} key")
            conforms(v, item, f"{where}[{k!r}]")
    elif origin in (typing.Union, types.UnionType):
        failures = []
        for option in typing.get_args(hint):
            try:
                conforms(value, option, where)
                return
            except AssertionError as e:
                failures.append(e)
        raise AssertionError((where, "matches no member of", hint, failures))
    elif hint is float:
        assert isinstance(value, int | float) and not isinstance(value, bool), (where, value)
    elif hint in (str, int, bool):
        assert type(value) is hint, (where, hint, value)
    else:
        raise AssertionError((where, "no check for", hint))
