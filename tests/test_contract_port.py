"""The contract the Lumen port builds on (docs/concepts/next-gen-ui/PORT.md, "Contract"): every shape it
adds is on both sides, key for key, optional on one side exactly when on the other, and every enum it
adds has the same values in Python and TypeScript."""

from __future__ import annotations

import typing

from athena import contracts
from test_contract_parity import _py_keys, _ts_interface_keys


def test_built_route_answers_are_named() -> None:
    # A route the client wraps answers a named shape (api.ts), here the example a person took out.
    assert _ts_interface_keys("ExampleDeleted") == _py_keys("ExampleDeleted")
    assert typing.get_args(typing.get_type_hints(contracts.ExampleDeleted)["deleted"]) == (True,)
