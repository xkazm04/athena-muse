"""The one signature after delivery (ADR 0081, ADR 0094): the chosen path and What I'll remember, all or
nothing.

In one transaction: the view is read again and its `rev` compared with the one signed (anything the
signature showed that changed since answers 409 `review_stale`, and nothing applies); the memory calls
are applied as the delivery review applies them (ADR 0058, the same 409 for a memory changed since); then
the path. **Grow** reopens the project (the next build-up is started by the window through `POST
/buildups` with `grows`, so build-ups have one door). **Reuse** saves the playbook, then archives the
project as close does. **Close** closes it (ADR 0049), keeps the outcome as it stood, and removes the
copies and caches. A receipt of the signature is kept with it. Once committed, closing ends what the
project ran and its apps (`close.revoke`), and the answer states what it keeps (ADR 0049).
"""

from __future__ import annotations

import typing
from typing import TYPE_CHECKING, Any

from athena import clock, delivery, retention
from athena.contracts import DevelopAnswer, DevelopPath, KeepReview, ReusePlaybook
from athena.develop import close, decisions, history, outcome, playbook, view
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon

#: What the signature carries of the person's calls on memory, applied as the delivery review applies them.
CALLS = ("drop", "core", "revs", "drop_exchanges")
PATHS: tuple[DevelopPath, ...] = typing.get_args(DevelopPath)
VIEW_STALE = (
    "What this signature showed changed since you read it (what closing removes, what the playbook keeps, "
    "or the memories listed): read it again. Nothing was changed."
)
CLOSED = "This project is closed, and a closed project stays closed. It can only be erased."
SAID: dict[DevelopPath, str] = {
    "grow": "Grew the project: it is active again",
    "reuse": "Saved a playbook and archived the project",
    "close": "Archived the project and ended its access",
}


class ViewStale(delivery.Stale):
    """409 `review_stale` for a view that changed since it was signed: no memory is named stale."""

    def __init__(self, current: KeepReview) -> None:
        super().__init__([], current)
        self.reason = VIEW_STALE


def _path(body: dict[str, Any]) -> DevelopPath:
    raw = body.get("path")
    if raw not in PATHS:
        raise ApiError("bad_request", f"path must be one of {', '.join(PATHS)}")
    return typing.cast("DevelopPath", raw)


def _rev(body: dict[str, Any]) -> int:
    raw = body.get("rev")
    if not isinstance(raw, int) or isinstance(raw, bool):
        raise ApiError("bad_request", "rev must be the view's revision, a whole number")
    return raw


def apply(daemon: Daemon, space_id: str, body: dict[str, Any]) -> DevelopAnswer:
    path, rev = _path(body), _rev(body)
    calls: dict[str, Any] = {k: body[k] for k in CALLS if k in body}
    if "words" in body and path != "reuse":
        raise ApiError("bad_request", "words are changed only when a playbook is saved")
    book: ReusePlaybook | None = None
    with daemon.store.tx():
        h = history.gather(daemon, space_id)
        if h.phase == "closed":
            raise ApiError("space_closed", CLOSED)
        current = view.build(h)  # refuses an active project
        if rev != current["rev"]:
            raise ViewStale(current["review"])
        kept = delivery.apply(daemon, space_id, calls)
        signed = clock.iso(h.now)
        state = history.state(daemon, space_id)
        if path == "grow":
            daemon.spaces.set_phase(space_id, "active")
            state["signed"] = {"path": path, "at": signed}
        else:
            if path == "reuse":
                # the answers forgotten by this very signature are no defaults either
                gone = frozenset(
                    i.removeprefix(decisions.ANSWER) for i in kept["dropped"] if decisions.is_decision(i)
                )
                made = playbook.make(h, playbook_id=clock.mint(playbook.PREFIX), made=signed, forget=gone)
                playbook.reword(made, body.get("words", {}))
                book = playbook.Playbooks(daemon).save(made)
            archived = outcome.build(h)
            daemon.spaces.set_phase(space_id, "closed")  # first, so nothing recomposes over the removal
            close.remove(daemon, h)
            shut = current["close"]
            state["archive"] = {
                "path": path,
                "signed": signed,
                "outcome": archived,
                # what the signature showed it would keep, remove and revoke, as it was done
                "close": {"keep": shut["keep"], "remove": shut["remove"], "revoke": shut["revoke"]},
            }
            if book is not None:
                state["archive"]["playbook"] = book["id"]
        history.put_state(daemon, space_id, state)
        receipt = daemon.receipts.make(
            space_id=space_id,
            actor="person",
            action=f"develop_{path}",
            target=book["title"] if book is not None else h.space["name"],
            summary=SAID[path],
            outcome="ok",
        )
        daemon.receipts.insert(receipt)
    answer: DevelopAnswer = {"path": path, "space": daemon.spaces.get(space_id), "kept": kept}
    if path != "grow":
        daemon.store.gone_for_good()  # what closing removed was in the log and the copies too
        lines = close.revoke(daemon, h)
        answer["retention"] = retention.statement(daemon, space_id, lines)
    if book is not None:
        answer["playbook"] = book
    daemon.events.publish({"type": "receipt_filed", "space_id": space_id, "receipt": receipt})
    return answer
