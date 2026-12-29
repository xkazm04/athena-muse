"""The catalogue's list as a file: `athena-catalogue/1`, JSON signed whole by a pinned key.

    {"format", "number", "entries": [{"card", "package", "picture"}], "withdrawn": [ids], "key", "signature"}

`package` and `picture` each say where a file lies beside the list (`path`), how large it is and its SHA-256.
`number` grows with every list that is published. A fault in the list itself refuses all of it. A fault in one
entry leaves that entry out and keeps the rest, so that a list with an Athena of a newer kind in it is still
of use to an older app. The list decides what is shown, never what is installed: a package is read by its own
rules whatever the list says of it.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Collection, Iterable, Mapping
from dataclasses import dataclass, field
from typing import Any, TypedDict, cast

from nacl import signing

from athena.athenas import archive, trust
from athena.athenas.manifest import MATTERS, is_id, licence_of, made_of
from athena.athenas.package import PICTURES_MAX, Package, card, describe
from athena.athenas.refused import Refused
from athena.athenas.strict import json_of, keys_of, one_of, text_of, whole_of
from athena.contracts import ATHENA_BY_MAX, ATHENA_LINE_MAX, ATHENA_NAME_MAX, AthenaCard, AthenaTrust

log = logging.getLogger(__name__)

FORMAT = "athena-catalogue/1"
BYTES_MAX = 2_000_000
ENTRIES_MAX = 1000
NUMBER_MAX = 2**53 - 1  # a site reads the same list, in JavaScript
_PATH = re.compile(r"(?:[a-z0-9][a-z0-9_-]*/){0,3}[a-z0-9][a-z0-9_-]*\.(?:zip|webp|png)")


class Where(TypedDict):
    path: str
    bytes: int
    sha256: str


@dataclass(frozen=True)
class Entry:
    card: AthenaCard
    package: Where
    picture: Where
    shipped: bool  # its files lie in the app, not beside a list elsewhere


@dataclass(frozen=True)
class Listing:
    number: int = 0
    entries: Mapping[str, Entry] = field(default_factory=dict)  # by id, in the list's order
    withdrawn: frozenset[str] = frozenset()
    digest: str = ""  # of the file, to tell two lists of one number apart


def read(raw: bytes, pinned: Collection[str] | None) -> Listing:
    """The list in `raw`. `pinned` None is for the one that came inside the app, which is believed as the
    app's own code is; every other has to be signed."""
    sealed = () if pinned is None else ("key", "signature")
    said = keys_of(json_of(raw, BYTES_MAX), ("format", "number", "entries", "withdrawn", *sealed))
    if said["format"] != FORMAT:
        raise Refused("newer")
    if pinned is not None:
        trust.sealed_by(said, pinned)
    number = whole_of(said["number"], 0, NUMBER_MAX)
    entries, gone = said["entries"], said["withdrawn"]
    if not isinstance(entries, list) or len(entries) > ENTRIES_MAX or not isinstance(gone, list):
        raise Refused("unread")
    if not all(is_id(i) for i in gone):
        raise Refused("id")
    out: dict[str, Entry] = {}
    for value in entries:
        try:
            entry = _entry(value, shipped=pinned is None)
        except Refused as e:
            log.info("an entry of the catalogue was left out: %s", e.kind)
            continue
        if entry.card["id"] not in gone:
            out.setdefault(entry.card["id"], entry)
    return Listing(number, out, frozenset(gone), trust.sha256(raw))


def _entry(value: Any, *, shipped: bool) -> Entry:
    said = keys_of(value, ("card", "package", "picture"))
    return Entry(
        _card(said["card"]),
        _where(said["package"], archive.BYTES_MAX),
        _where(said["picture"], PICTURES_MAX),
        shipped,
    )


def _where(value: Any, most: int) -> Where:
    said = keys_of(value, ("path", "bytes", "sha256"))
    if not isinstance(said["path"], str) or not _PATH.fullmatch(said["path"]):
        raise Refused("link")
    if not trust.is_hash(said["sha256"]):
        raise Refused("unread")
    return {"path": said["path"], "bytes": whole_of(said["bytes"], 1, most), "sha256": said["sha256"]}


def _card(value: Any) -> AthenaCard:
    said = keys_of(
        value, ("id", "name", "trust", "bytes", "digest"), ("line", "by", "licence", "matter", "made")
    )
    if not is_id(said["id"]):
        raise Refused("id")
    if not trust.is_hash(said["digest"]):
        raise Refused("unread")
    known: dict[str, Any] = {"name": text_of(said["name"], ATHENA_NAME_MAX)}
    if not known["name"]:
        raise Refused("nameless")
    for key, most in (("line", ATHENA_LINE_MAX), ("by", ATHENA_BY_MAX)):
        if key in said:
            known[key] = text_of(said[key], most)
    if "licence" in said:
        known["licence"] = licence_of(said["licence"])
    if "matter" in said:
        known["matter"] = one_of(said["matter"], MATTERS, "matter")
    if "made" in said:
        known["made"] = made_of(said["made"])
    out: AthenaCard = {
        "id": said["id"],
        "trust": cast("AthenaTrust", one_of(said["trust"], ("signed", "pictures"), "unknown")),
        "came": "catalogue",
        "bytes": whole_of(said["bytes"], 1, archive.BYTES_MAX),
        "digest": said["digest"],
    }
    return describe(out, known)


# --- writing one ----------------------------------------------------------------------------------------


def entry(package: Package, packed: bytes, path: str, picture: str) -> dict[str, Any]:
    """An entry of the list for a package that was read, with both files where they will lie beside it."""
    look = package.files["look.webp"]
    about = {k: v for k, v in card(package, "catalogue").items() if k != "came"}
    return {"card": about, "package": _here(path, packed), "picture": _here(picture, look)}


def _here(path: str, data: bytes) -> Where:
    return {"path": path, "bytes": len(data), "sha256": trust.sha256(data)}


def written(
    number: int,
    entries: Iterable[Mapping[str, Any]],
    withdrawn: Iterable[str] = (),
    key: signing.SigningKey | None = None,
) -> bytes:
    """The list as a file. Without a key it is good only for the folder inside the app."""
    said: dict[str, Any] = {
        "format": FORMAT,
        "number": number,
        "entries": [dict(e) for e in entries],
        "withdrawn": sorted(withdrawn),
    }
    if key is not None:
        said = trust.seal(said, key)
    return (json.dumps(said, ensure_ascii=False, indent=1) + "\n").encode("utf-8")
