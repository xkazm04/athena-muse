"""Finding a record of a project by any word in it: in the service, so that the page is not asked."""

from __future__ import annotations

import unicodedata
from typing import TYPE_CHECKING, Any

from athena.contracts import OwnField, OwnSet, PageFound, PageRecord
from athena.own import kinds
from athena.pages import kept, store

if TYPE_CHECKING:
    from athena.app import Daemon

#: How many are shown; whoever does not find it among them types more.
FOUND_MAX = 30
_SHOWN = 120


def _plain(text: str) -> str:
    """As people type it when they look for something: no accents, no capitals."""
    parts = unicodedata.normalize("NFKD", text.casefold())
    return " ".join("".join(c for c in parts if not unicodedata.combining(c)).split())


def find(daemon: Daemon, space_id: str, words: str) -> list[PageFound]:
    """The records that hold every one of these words: by their name first, then by the rest."""
    view = store.view(daemon, space_id)
    records = kept.case()["records"] if "simulated" in view else kinds.records(daemon, space_id)
    reads = view["version"]["promise"]["reads"] if "version" in view else {}
    return among(view["own"], records, words, set(reads))


def among(own: OwnSet, records: list[PageRecord], words: str, held: set[str]) -> list[PageFound]:
    """`held`: the kinds whose records the page has, and so can open."""
    asked = _plain(words).split()
    if not asked:
        return []
    specs = {k["key"]: k for k in own["kinds"] if "retired" not in k}
    names = {
        (r["kind"], r["key"]): str(r["fields"].get(specs[r["kind"]]["title"], ""))
        for r in records
        if r["kind"] in specs
    }
    ranked: list[tuple[int, int, PageFound]] = []
    for n, record in enumerate(records):
        spec = specs.get(record["kind"])
        if spec is None:
            continue
        name = names[(record["kind"], record["key"])]
        said = {f["key"]: _said(f, record["fields"].get(f["key"]), names) for f in spec["fields"]}
        whole = _plain(" ".join([name, *said.values()]))
        if not all(w in whole for w in asked):
            continue
        one: PageFound = {
            "of": f"{record['kind']}:{record['key']}",
            "title": name or spec["name"],
            "kind": spec["name"],
            "opens": record["kind"] in held,
        }
        title = _plain(name)
        missing = [w for w in asked if w not in title]
        if missing:
            where = next((f for f in spec["fields"] if missing[0] in _plain(said[f["key"]])), None)
            if where is not None:
                one["field"], one["text"] = where["label"], _around(said[where["key"]], missing[0])
        ranked.append((2 if missing else 0 if title.startswith(asked[0]) else 1, n, one))
    return [one for _, _, one in sorted(ranked, key=lambda r: r[:2])[:FOUND_MAX]]


def _said(spec: OwnField, value: Any, names: dict[tuple[str, str], str]) -> str:
    """What stands in a field, in words; a link by the name of what it points to."""
    if value is None or isinstance(value, bool):
        return ""
    each = value if isinstance(value, list) else [value]
    kind = spec.get("kind", "")
    return " ".join(names.get((kind, str(x))) or str(x) for x in each)


def _around(text: str, word: str) -> str:
    """The piece of a long text the word stands in."""
    text = " ".join(text.split())
    if len(text) <= _SHOWN:
        return text
    at = max(0, _plain(text).find(word) - _SHOWN // 3)
    start = text.rfind(" ", 0, at) + 1 if at else 0
    piece = text[start : start + _SHOWN].rsplit(" ", 1)[0]
    return ("\u2026 " if start else "") + piece + " \u2026"
