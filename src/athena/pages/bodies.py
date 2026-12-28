"""What a window may send to a page: a body is read no further than it may be long, and holds what its shape
in the contract names and nothing else."""

from __future__ import annotations

import json
import math
import types
import typing
from functools import cache
from typing import Any, Literal, NotRequired, TypedDict, get_args, get_origin

from starlette.requests import Request

from athena.contracts import TEXT_MAX
from athena.errors import ApiError

#: The longest body: what two lived weeks say, or a table to take away.
BODY_MAX = 2_000_000
#: The most records one press may put, confirm and take out together (a new name for one person changed 15).
ROWS_MAX = 400
#: The longest "kind:key", and how many a sentence may point at.
REF_MAX = 200
ABOUT_MAX = 50


class SayBody(TypedDict):
    """POST /spaces/{id}/page/say"""

    words: str
    about: NotRequired[list[str]]


class WriteBody(TypedDict):
    """POST /spaces/{id}/page/write"""

    anew: NotRequired[Literal[True]]  # a whole new page, though there is one


class NoBody(TypedDict):
    """A route that is told nothing."""


def _bad(reason: str) -> ApiError:
    return ApiError("bad_request", reason)


def _finite(word: str) -> Any:
    raise ValueError(word)


@cache
def _shape(kind: Any) -> dict[str, tuple[Any, bool]]:
    """field -> (its type, whether it may be left out)"""
    hints = typing.get_type_hints(kind, include_extras=True)
    return {
        k: (get_args(t)[0], True) if get_origin(t) is NotRequired else (t, False) for k, t in hints.items()
    }


def _fits(kind: Any, value: Any) -> bool:
    """Whether a value without a shape of its own is of that type; null never is."""
    if value is None:
        return False
    if kind is Any:
        return True
    if kind is float:
        return isinstance(value, int | float) and not isinstance(value, bool) and math.isfinite(value)
    if kind is int:
        return isinstance(value, int) and not isinstance(value, bool)
    return isinstance(value, kind)


def check(kind: Any, value: Any, where: str) -> None:
    """Raises ApiError("bad_request") naming the first place where `value` is not what `kind` says."""
    origin = get_origin(kind)
    if origin in (typing.Union, types.UnionType):
        if not any(_is(one, value) for one in get_args(kind)):
            raise _bad(f"{where} is not one of what it may be")
    elif origin is Literal:
        if value not in get_args(kind) or type(value) is not type(get_args(kind)[0]):
            raise _bad(f"{where} must be one of {', '.join(map(str, get_args(kind)))}")
    elif origin is list:
        if not isinstance(value, list):
            raise _bad(f"{where} must be a list")
        for n, one in enumerate(value):
            check(get_args(kind)[0], one, f"{where}[{n}]")
    elif origin is dict:
        if not isinstance(value, dict):
            raise _bad(f"{where} must be an object")
        for k, one in value.items():
            check(get_args(kind)[1], one, f"{where}.{k}")
    elif typing.is_typeddict(kind):
        if not isinstance(value, dict):
            raise _bad(f"{where} must be an object")
        shape = _shape(kind)
        for k in value:
            if k not in shape:
                raise _bad(f"{where} has no {k[:60]!r}")
        for k, (inner, may_miss) in shape.items():
            if k in value:
                check(inner, value[k], f"{where}.{k}")
            elif not may_miss:
                raise _bad(f"{where} needs {k!r}")
    elif not _fits(kind, value):
        raise _bad(f"{where} is not what belongs there")


def _is(kind: Any, value: Any) -> bool:
    try:
        check(kind, value, "")
    except ApiError:
        return False
    return True


async def read[T](request: Request, kind: type[T]) -> T:
    """The body as that shape of the contract."""
    got = bytearray()
    async for chunk in request.stream():
        got += chunk
        if len(got) > BODY_MAX:
            raise _bad(f"send at most {BODY_MAX} bytes")
    try:
        value = json.loads(bytes(got) or b"{}", parse_constant=_finite)
    except ValueError:
        raise _bad("send a JSON object") from None
    check(kind, value, "body")
    return typing.cast(T, value)


def words(text: str) -> str:
    """What the person typed, without the spaces around it."""
    said = text.strip()
    if not 1 <= len(said) <= TEXT_MAX:
        raise _bad(f"say something between 1 and {TEXT_MAX} characters")
    return said


def refs(given: list[str], most: int) -> list[str]:
    """ "kind:key" each, at most so many."""
    if len(given) > most:
        raise _bad(f"at most {most} at once")
    for ref in given:
        kind, _, key = ref.partition(":")
        if not kind or not key.strip() or len(ref) > REF_MAX:
            raise _bad(f"{ref[:60]!r} is no record")
    return given
