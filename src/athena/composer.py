"""The composer's draft, kept per project (ADR 0050): what the person is writing to Athena there, and what
they have selected, so switching projects never loses one draft or mixes two.

One row per project (core's under `""`) in `composer_drafts`. A write replaces what it names (`text`,
`selection`) and keeps what it leaves out; a draft with no words and nothing selected is no draft,
so its row goes. Sizes are refused, never cut: the words are one message at most (TEXT_MAX), the
selection at most SELECTION_MAX references of at most SELECTION_REF_MAX characters each, kept in the
order given without repeats. A reference is opaque to the daemon (a record, a block, a card, a file);
the window that made it reads it back. A closed project takes no new words, but its draft can still
be read or cleared. The row is erased with the project and carried in an export.
"""

from __future__ import annotations

import json
from typing import Any

from athena.clock import now_iso
from athena.contracts import SELECTION_MAX, SELECTION_REF_MAX, TEXT_MAX, ComposerDraft
from athena.errors import ApiError
from athena.store import Store


def get(store: Store, space_id: str) -> ComposerDraft:
    """The project's draft; an empty one (no `updated`) when nothing is kept."""
    rows = store.query("SELECT * FROM composer_drafts WHERE space_id = ?", (space_id,))
    if not rows:
        return {"space_id": space_id, "text": "", "selection": []}
    selection = json.loads(rows[0]["selection"] or "[]")
    return {
        "space_id": space_id,
        "text": rows[0]["text"],
        "selection": [s for s in selection if isinstance(s, str)],
        "updated": rows[0]["updated"],
    }


def _text(raw: Any) -> str:
    if not isinstance(raw, str):
        raise ApiError("bad_request", "send the draft's words as text")
    if len(raw) > TEXT_MAX:
        raise ApiError("bad_request", f"a draft holds at most {TEXT_MAX} characters, as one message does")
    return raw


def _selection(raw: Any) -> list[str]:
    if not isinstance(raw, list) or not all(isinstance(s, str) for s in raw):
        raise ApiError("bad_request", "send the selection as a list of references")
    kept = list(dict.fromkeys(s.strip() for s in raw if s.strip()))
    if len(kept) > SELECTION_MAX:
        raise ApiError("bad_request", f"a selection holds at most {SELECTION_MAX} things")
    if any(len(s) > SELECTION_REF_MAX for s in kept):
        raise ApiError("bad_request", f"a selected thing is named in at most {SELECTION_REF_MAX} characters")
    return kept


def put(store: Store, space_id: str, body: dict[str, Any], *, closed: bool = False) -> ComposerDraft:
    """Replaces the draft's `text` and/or `selection` (an omitted one is kept). `closed`: the project
    takes no new words, so only a draft that clears is written."""
    with store.tx():  # the half the body leaves out is written back, so nothing comes between
        return _put(store, space_id, body, closed)


def _put(store: Store, space_id: str, body: dict[str, Any], closed: bool) -> ComposerDraft:
    unknown = set(body) - {"text", "selection"}
    if unknown:
        raise ApiError("bad_request", f"a draft has no field {sorted(unknown)[0]}")
    before = get(store, space_id)
    text = _text(body["text"]) if "text" in body else before["text"]
    selection = _selection(body["selection"]) if "selection" in body else before["selection"]
    if not text.strip() and not selection:
        store.run("DELETE FROM composer_drafts WHERE space_id = ?", (space_id,))
        return {"space_id": space_id, "text": "", "selection": []}
    if closed:
        raise ApiError(
            "space_closed",
            "This project is closed, so it keeps no new draft. A closed project can only be erased.",
        )
    store.run(
        "INSERT INTO composer_drafts(space_id, text, selection, updated) VALUES (?,?,?,?) "
        "ON CONFLICT(space_id) DO UPDATE SET text = excluded.text, selection = excluded.selection, "
        "updated = excluded.updated",
        (space_id, text, json.dumps(selection, ensure_ascii=False), now_iso()),
    )
    return get(store, space_id)
