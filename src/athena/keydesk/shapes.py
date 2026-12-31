"""What a key looks like, and the guard for one that stands where words go (ADR NEXT-uk). Pure but for
`refuse`, which raises. Nothing here repeats what it found."""

from __future__ import annotations

import json
import re
from typing import Any

from athena.codes import said
from athena.contracts import KEY_ADMIN_STARTS, KEY_SHAPES, ROUTES, KeyProvider, KeyRef
from athena.errors import ApiError

#: After the start, or after a character that no key has.
_FOUND: dict[KeyProvider, re.Pattern[str]] = {
    provider: re.compile(f"(?:^|[^A-Za-z0-9_-])({shape})") for provider, shape in KEY_SHAPES.items()
}
#: A body longer than this is no sentence the person typed (a file, a list of answers), and is not read here.
BODY_MAX = 256 * 1024
#: The routes that take words for her, beside a turn's own (`turn.validate`). A route that takes a key by
#: design is not among them; of a body, the field `key` is never looked at.
WORDS = (
    "needs",
    "space_ask_say",
    "buildups",
    "buildup_say",
    "buildup_answer",
    "labs",
    "lab_answer",
    "lab_say",
    "lab_hand",
    "lab_idea",
    "lab_beside",
    "making_say",
    "meeting_ask",
    "space_page_say",
    "space_memory",
    "memory_item",
    "twin_say",
    "voice_say",
    "voice_session_say",
)
_PATHS = re.compile(
    "|".join(f"(?:{re.sub(r'{[a-z_]+}', '[^/]+', ROUTES[name])})" for name in WORDS)
    + r"|/engines/[^/]+/probe"
)


def of(text: str) -> KeyRef | None:
    """Whose key stands in `text`, and what for; None when none does."""
    for provider, shape in _FOUND.items():
        if (found := shape.search(text)) is not None:
            admin = found.group(1).startswith(KEY_ADMIN_STARTS)
            return {"provider": provider, "kind": "admin" if admin else "model"}
    return None


def refuse(text: str) -> None:
    """Refuses words that hold a key, in words that do not quote it."""
    if of(text) is not None:
        raise ApiError("bad_request", said("keys.in_words"))


def takes_words(method: str, path: str) -> bool:
    return method in ("POST", "PUT", "PATCH") and _PATHS.fullmatch(path) is not None


def _texts(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [t for k, v in value.items() if k != "key" for t in _texts(v)]
    return [t for v in value for t in _texts(v)] if isinstance(value, list) else []


def refuse_body(body: bytes) -> None:
    """The same for the body of such a route. What is no JSON is the route's own to refuse."""
    if len(body) > BODY_MAX:
        return
    try:
        read = json.loads(body)
    except (ValueError, RecursionError):
        return
    for text in _texts(read):
        refuse(text)
