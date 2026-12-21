"""A bundle: envelopes in one JSON file that any channel can carry (ADR 0066).

Export keeps every envelope given, once each by id, and refuses a file over ``BUNDLE_MAX_BYTES``.
Import only parses and shape-checks; verifying each envelope and skipping the ones already seen
(``log.admit``) is the caller's, so a second import of the same file adds nothing.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import Any, cast

from athena.people.wire import BUNDLE_MAX_BYTES, WIRE_VERSION, Envelope

KIND = "athena-people-bundle"


class BundleError(ValueError):
    """The file is not a bundle, or is too large; the text is fit to show."""


def export(envelopes: Sequence[Envelope]) -> bytes:
    unique: dict[str, Envelope] = {}
    for env in envelopes:
        unique.setdefault(env["id"], env)
    raw = json.dumps(
        {"kind": KIND, "v": WIRE_VERSION, "envelopes": list(unique.values())},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode("utf-8")
    if len(raw) > BUNDLE_MAX_BYTES:
        raise BundleError("This bundle is too large to write; send fewer files at a time.")
    return raw


def import_(raw: bytes) -> list[Envelope]:
    if len(raw) > BUNDLE_MAX_BYTES:
        raise BundleError("This file is too large to be a bundle.")
    try:
        doc: Any = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise BundleError("This file is not a bundle.") from exc
    if not isinstance(doc, dict) or doc.get("kind") != KIND or doc.get("v") != WIRE_VERSION:
        raise BundleError("This file is not a bundle this version can read.")
    items = doc.get("envelopes")
    if not isinstance(items, list) or not all(isinstance(e, dict) for e in items):
        raise BundleError("This file is not a bundle.")
    return cast(list[Envelope], items)
