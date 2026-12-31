"""Routes over the daemon's state: spaces, memory, settings, conversation, cards, ledger, receipts, events,
and the rules that hold in a project, the composer's draft in each project, the spending limits (a
project's and the one over every project), and the daemon's status (when its checks could not run).

Errors are raised as ApiError; server.py turns them into the `{error, reason}` body.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any, cast, get_args

from starlette.requests import Request
from starlette.responses import JSONResponse, Response, StreamingResponse
from starlette.routing import BaseRoute, Route

from athena import called, clock, composer, delivery, home, pending, retention, rulebook, wake
from athena.app import Daemon
from athena.contracts import (
    CORE,
    CORE_ITEM,
    LEDGER_CALLED_HOURS_MAX,
    LEDGER_LIMIT_DEFAULT,
    LEDGER_MONTHS_MAX,
    MEMORY_LIMIT_DEFAULT,
    MEMORY_LIMIT_MAX,
    RECEIPTS_PAGE_DEFAULT,
    RECEIPTS_PAGE_MAX,
    ROUTES,
    LedgerBy,
    MemoryKind,
    SpaceSummary,
    Verdict,
)
from athena.erase import erase
from athena.errors import ApiError
from athena.memory import Look
from athena.offloop import body_of
from athena.portfolio import store as readings
from athena.standing import since
from athena.twins import missions

LEDGER_LIMIT_MAX = 500
CONVERSATION_LIMIT = 200
CARDS_LIMIT = 200  # decided cards in one answer, the last decided first
PING_SECONDS = 15.0


async def _body(request: Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except ValueError:
        raise ApiError("bad_request", "the body must be JSON") from None
    if not isinstance(body, dict):
        raise ApiError("bad_request", "the body must be a JSON object")
    return cast("dict[str, Any]", body)


def _space_arg(raw: str) -> str:
    return CORE if raw == CORE_ITEM else raw


def _limit(request: Request, default: int, maximum: int) -> int:
    raw = request.query_params.get("limit")
    if raw is None:
        return default
    try:
        n = int(raw)
    except ValueError:
        raise ApiError("bad_request", "limit must be a whole number") from None
    if not 1 <= n <= maximum:
        raise ApiError("bad_request", f"limit must be from 1 to {maximum}")
    return n


def _when(request: Request, name: str) -> str | None:
    """A time in the address, as the store keeps one."""
    raw = request.query_params.get(name)
    if raw is None:
        return None
    if (when := clock.parse_iso(raw)) is None:
        raise ApiError("bad_request", f"{name} must be a time (ISO 8601)")
    return clock.iso(when)


def _everywhere(request: Request) -> bool:
    raw = request.query_params.get("everywhere", "0")
    if raw not in ("0", "1"):
        raise ApiError("bad_request", "everywhere is 1 or 0")
    return raw == "1"


def _months(request: Request) -> int | None:
    """`?months=N` on the ledger (ADR 0083): None when not asked."""
    raw = request.query_params.get("months")
    if raw is None:
        return None
    if not raw.isdigit() or not 1 <= int(raw) <= LEDGER_MONTHS_MAX:
        raise ApiError("bad_request", f"months must be a whole number from 1 to {LEDGER_MONTHS_MAX}")
    return int(raw)


def _by(request: Request) -> LedgerBy | None:
    """`?by=` on the ledger: None when not asked."""
    raw = request.query_params.get("by")
    if raw is None:
        return None
    if raw not in get_args(LedgerBy):
        raise ApiError("bad_request", "by must be space or surface")
    if "months" not in request.query_params or "space" in request.query_params:
        raise ApiError("bad_request", "by tells apart the months of every project: send months, and no space")
    return cast("LedgerBy", raw)


def _called(request: Request) -> int | None:
    """`?called=N` on the ledger, hours: None when not asked."""
    raw = request.query_params.get("called")
    if raw is None:
        return None
    if not raw.isdigit() or not 1 <= int(raw) <= LEDGER_CALLED_HOURS_MAX:
        raise ApiError("bad_request", f"called must be a whole number from 1 to {LEDGER_CALLED_HOURS_MAX}")
    if "space" in request.query_params:
        raise ApiError("bad_request", "called tells of every project: send no space")
    return int(raw)


def routes(daemon: Daemon) -> list[BaseRoute]:
    spaces, memory, events = daemon.spaces, daemon.memory, daemon.events

    def with_pending(summary: SpaceSummary) -> SpaceSummary:
        """The project's summary with when it was last used and what waits on the person there (vision
        3.4); the latter omitted when nothing."""
        spaces.stamp_used([summary], summary["id"])
        readings.stamp(daemon.store, [summary], summary["id"])
        counts = pending.view(daemon, summary["id"], clock.now())["counts"]
        if counts["total"]:
            summary["pending"] = counts
        if found := since.new_finds(daemon, summary["id"]).get(summary["id"]):
            summary["finds"] = found
        return summary

    def listed() -> list[SpaceSummary]:
        """Every project with what waits there, read in grouped queries at one `now` (ADR 0061): the
        same counts each project's pending view gives, at a cost that does not grow with the list."""
        waiting = pending.counts_all(daemon, clock.now())
        found = since.new_finds(daemon)
        out = spaces.list()
        spaces.stamp_used(out)
        readings.stamp(daemon.store, out)
        for summary in out:
            counts = waiting.get(summary["id"])
            if counts is not None:
                summary["pending"] = counts
            if summary["id"] in found:
                summary["finds"] = found[summary["id"]]
        return out

    def spaces_index(request: Request) -> Response:
        if request.method == "GET":
            return JSONResponse({"spaces": listed()})
        created = spaces.create(body_of(_body, request))
        events.publish({"type": "space_changed", "space_id": created["id"]})
        return JSONResponse(created, status_code=201)

    def home_view(request: Request) -> Response:
        asked = (request.query_params.get(name) for name in ("since", "seen"))
        return JSONResponse(home.view(daemon, *asked))

    def home_there(request: Request) -> Response:
        space_id, ref = (request.query_params.get(name, "") for name in ("space_id", "ref"))
        return JSONResponse({"there": called.there(daemon, _known(space_id), ref)})

    def space_item(request: Request) -> Response:
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(with_pending(spaces.get(space_id)))
        if request.method == "DELETE":
            return JSONResponse(erase(daemon, space_id))
        updated = spaces.update(space_id, body_of(_body, request))
        events.publish({"type": "space_changed", "space_id": space_id})
        return JSONResponse(updated)

    def _known(raw: str) -> str:
        space_id = _space_arg(raw)
        if not spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        return space_id

    def remembered(space_id: str) -> None:
        """The person changed what a project remembers: its summary moves, and its memory (ADR 0084)."""
        events.publish({"type": "space_changed", "space_id": space_id})
        events.publish({"type": "memory_changed", "space_id": space_id})

    def space_memory(request: Request) -> Response:
        space_id = _known(request.path_params["id"])
        if request.method == "POST":  # ADR 0039: a fact in the person's own words
            body = body_of(_body, request)
            row = memory.add(space_id, body.get("text"), replaces=body.get("replaces"))
            remembered(space_id)
            return JSONResponse(row, status_code=201)
        kind = request.query_params.get("kind")
        if kind is not None and kind not in ("episode", "fact"):
            raise ApiError("bad_request", "kind must be episode or fact")
        limit = _limit(request, MEMORY_LIMIT_DEFAULT, MEMORY_LIMIT_MAX)
        asked = request.query_params
        look = Look(
            words=asked.get("q", ""),
            before=asked.get("before"),
            since=_when(request, "since"),
            until=_when(request, "until"),
            everywhere=_everywhere(request),
        )
        return JSONResponse(memory.page(space_id, cast("MemoryKind | None", kind), limit, look))

    def memory_item(request: Request) -> Response:
        """ADR 0039: one memory whole (GET), new words for it (POST), or delete it into the trash
        (DELETE)."""
        space_id = _known(request.path_params["id"])
        mem_id = request.path_params["mem_id"]
        if request.method == "GET":
            return JSONResponse(memory.detail(space_id, mem_id))
        if request.method == "DELETE":
            exchange = request.query_params.get("exchange")
            if exchange not in (None, "0", "1"):
                raise ApiError("bad_request", "exchange is 1 or 0")
            out: Any = memory.delete(space_id, mem_id, exchange=exchange == "1")
        else:
            out = memory.edit(space_id, mem_id, body_of(_body, request).get("text"))
        remembered(space_id)
        return JSONResponse(out)

    def memory_move(request: Request) -> Response:
        """ADR 0039: a core fact back into a project."""
        source = _known(request.path_params["id"])
        to = body_of(_body, request).get("space_id")
        if isinstance(to, str) and to:
            spaces.ensure_open(to, "no fact is moved into it")
        row = memory.move(source, request.path_params["mem_id"], to)
        for space_id in (source, row["space_id"]):
            remembered(space_id)
        return JSONResponse(row)

    def memory_always(request: Request) -> Response:
        """ADR 0137: the person pins a fact so that it always holds, or takes the pin off."""
        space_id = _known(request.path_params["id"])
        row = memory.hold(space_id, request.path_params["mem_id"], body_of(_body, request).get("on"))
        remembered(space_id)
        return JSONResponse(row)

    def memory_undo(request: Request) -> Response:
        """ADR 0137: the person takes back what she kept or replaced by herself."""
        space_id = _known(request.path_params["id"])
        done = memory.take_back(space_id, request.path_params["mem_id"], body_of(_body, request).get("was"))
        if done["undone"]:
            remembered(space_id)
        return JSONResponse(done)

    def memory_forgotten(request: Request) -> Response:
        """ADR 0039: this space's deleted memories that can still be restored."""
        return JSONResponse({"rows": memory.forgotten(_known(request.path_params["id"]))})

    def memory_restore(request: Request) -> Response:
        space_id = _known(request.path_params["id"])
        row = memory.restore(space_id, request.path_params["mem_id"])
        remembered(space_id)
        return JSONResponse(row)

    def memory_core(request: Request) -> Response:
        source = _space_arg(request.path_params["id"])
        row = memory.make_core(source, request.path_params["mem_id"])
        remembered(source)
        events.publish({"type": "memory_changed", "space_id": CORE})
        # `always` is gone when core had no room for it: the window says so
        return JSONResponse({k: row[k] for k in ("id", "kind", "always") if k in row})

    def space_draft(request: Request) -> Response:
        """ADR 0050: the composer's draft and selection in this project (core's under `core`)."""
        space_id = _known(request.path_params["id"])
        if request.method == "GET":
            return JSONResponse(composer.get(daemon.store, space_id))
        closed = spaces.phase(space_id) == "closed"
        return JSONResponse(composer.put(daemon.store, space_id, body_of(_body, request), closed=closed))

    def space_pending(request: Request) -> Response:
        """What waits on the person in this project (core's under `core`) when they come back to it."""
        space_id = _known(request.path_params["id"])
        return JSONResponse(pending.view(daemon, space_id, clock.now()))

    def status(_: Request) -> Response:
        """ADR 0051: whether the daemon's checks ran, and the spans they could not."""
        return JSONResponse(wake.status(daemon.store))

    def space_phase(request: Request) -> Response:
        """A project's life: active -> delivered -> active (grow) or closed. Closing ends what the
        project had running (its agents and leases, its routines, its twin) and answers what it keeps
        and what was stopped (ADR 0049). Closing again runs the same cleanup, which stops only what
        still runs: a close cut off before it finished is finished, and states what it stopped then
        (ADR 0060)."""
        space_id = request.path_params["id"]
        summary, closed = spaces.set_phase(space_id, body_of(_body, request).get("phase"))
        answer: dict[str, Any] = dict(summary)
        if summary.get("phase") == "closed":
            stopped = retention.close(daemon, space_id)
            if closed or stopped.anything:
                answer["retention"] = retention.statement(daemon, space_id, retention.done_said(stopped))
        events.publish({"type": "space_changed", "space_id": space_id})
        return JSONResponse(answer)

    def space_retention(request: Request) -> Response:
        """What a project keeps and for how long, and what stands stopped once it is closed."""
        space_id = request.path_params["id"]
        return JSONResponse(retention.statement(daemon, space_id))

    def space_rules(request: Request) -> Response:
        """Every rule that holds in the project, generated from the daemon's state (rulebook.py)."""
        space_id = _space_arg(request.path_params["id"])
        return JSONResponse(rulebook.rules(daemon, space_id))

    def space_review(request: Request) -> Response:
        """What a delivered project would keep, and the person's call on each (delivery.py)."""
        space_id = _space_arg(request.path_params["id"])
        if request.method == "GET":
            return JSONResponse(delivery.review(daemon, space_id))
        applied = delivery.apply(daemon, space_id, body_of(_body, request))
        remembered(space_id)
        if applied["made_core"]:
            remembered(CORE)
        return JSONResponse(applied)

    def core_recall(request: Request) -> Response:
        """ADR 0038: whether core's facts reach this project's recall."""
        space_id = request.path_params["id"]
        updated = spaces.set_core_recall(space_id, body_of(_body, request).get("on"))
        events.publish({"type": "space_changed", "space_id": space_id})
        return JSONResponse(updated)

    def active_space(request: Request) -> Response:
        if request.method == "GET":
            return JSONResponse({"space_id": daemon.active_space()})
        body = body_of(_body, request)
        target = body.get("space_id")
        if not isinstance(target, str):
            raise ApiError("bad_request", "space_id must be text")
        if not spaces.exists(target):
            raise ApiError("unknown_ref", "no such project")
        if daemon.busy.any_running():
            raise ApiError("space_busy", "Athena is working; try again when she is done")
        daemon.settings.set("active_space_id", target)
        events.publish({"type": "active_space", "space_id": target})
        return JSONResponse({"space_id": target})

    def conversation(request: Request) -> Response:
        space_id = _space_arg(request.query_params.get("space_id", CORE))
        if not spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        since, until = _when(request, "since"), _when(request, "until")
        if since is not None and until is not None:
            within = None if _everywhere(request) else space_id
            return JSONResponse(daemon.conversation.between(since, until, CONVERSATION_LIMIT, within))
        before = request.query_params.get("before")
        return JSONResponse(daemon.conversation.page(space_id, CONVERSATION_LIMIT, before))

    def cards(request: Request) -> Response:
        state = request.query_params.get("state")
        if state not in (None, "waiting", "resolved"):
            raise ApiError("bad_request", "state must be waiting or resolved")
        space = request.query_params.get("space_id")
        space_id = None if space is None else _space_arg(space)
        since, until = _when(request, "since"), _when(request, "until")
        if state == "resolved" and since is not None and until is not None:  # a day's, however long ago
            decided = daemon.gate.decided_between(since, until)
            return JSONResponse(
                {"cards": [c for c in reversed(decided) if space_id in (None, c["space_id"])]}
            )
        if state == "resolved":  # they only ever grow, so an answer holds the last decided
            limit = _limit(request, CARDS_LIMIT, CARDS_LIMIT)
            return JSONResponse({"cards": daemon.gate.decided(limit, space_id)})
        found = daemon.gate.list("waiting" if state == "waiting" else None, space_id)
        return JSONResponse({"cards": found})

    def decision(request: Request) -> Response:
        """A signature (ADR 0009): `edited.text` is the person's words for a twin's draft. The executor
        runs off the event loop; a failed one answers its problem and leaves the card waiting."""
        body = body_of(_body, request)
        verdict, edited = body.get("verdict"), body.get("edited")
        if verdict not in ("approve", "decline"):
            raise ApiError("bad_request", "verdict must be approve or decline")
        if edited is not None and not (isinstance(edited, dict) and isinstance(edited.get("text"), str)):
            raise ApiError("bad_request", "edited must be {text}")
        text = cast("str", edited["text"]) if edited is not None else None
        card = daemon.gate.resolve(request.path_params["card_id"], cast("Verdict", verdict), text)
        if card["state"] == "declined" and card["action"] in missions.TWIN_ACTIONS:
            missions.declined(daemon, card)
        if card["state"] == "declined" and card["action"] == "twin_send_web":
            from athena.twins import web

            web.declined(daemon, card)
        return JSONResponse(card)

    def ledger(request: Request) -> Response:
        limit = _limit(request, LEDGER_LIMIT_DEFAULT, LEDGER_LIMIT_MAX)
        space = request.query_params.get("space")  # one project's rows and totals; absent = every row
        scope = None if space is None else _space_arg(space)
        page = daemon.ledger.page(limit, scope, _months(request), _by(request), _called(request))
        return JSONResponse(page)

    def receipts(request: Request) -> Response:
        """One audit (ADR 0041): every project's receipts, newest first, a page at a time."""
        limit = _limit(request, RECEIPTS_PAGE_DEFAULT, RECEIPTS_PAGE_MAX)
        return JSONResponse(daemon.receipts.page(None, limit, request.query_params.get("before")))

    def space_receipts(request: Request) -> Response:
        """One project's receipts (core's under `core`), newest first, a page at a time."""
        space_id = _space_arg(request.path_params["id"])
        if not spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        limit = _limit(request, RECEIPTS_PAGE_DEFAULT, RECEIPTS_PAGE_MAX)
        return JSONResponse(daemon.receipts.page(space_id, limit, request.query_params.get("before")))

    def space_spend(request: Request) -> Response:
        """A project's spending limits and this month's spend against them (est.); POST sets the limits."""
        space_id = _space_arg(request.path_params["id"])
        if request.method == "POST":
            view = daemon.spend.set_caps(space_id, body_of(_body, request))
            events.publish({"type": "space_changed", "space_id": space_id})
            events.publish({"type": "spend_changed", "space_id": space_id})  # ADR 0084
            return JSONResponse(view)
        if space_id == "" or not spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        return JSONResponse(daemon.spend.view(space_id))

    def spend_everywhere(request: Request) -> Response:
        """ADR 0083: the monthly cap over every project and this month's spend across them (est.); POST
        sets or clears the cap."""
        if request.method == "POST":
            view = daemon.spend.set_global(body_of(_body, request))
            events.publish({"type": "spend_changed"})  # ADR 0084: no space_id, the cap over every project
            return JSONResponse(view)
        return JSONResponse(daemon.spend.global_view())

    def spend_projects(_: Request) -> Response:
        """Every project's month and limits in one read, for the page of all projects."""
        return JSONResponse(daemon.spend.projects_view())

    async def stream(request: Request) -> Response:
        # ADR 0084: a window that reconnects names the last event it had; EventSource sends the header
        # on its own retry, and a window that opens a new one passes it in the query.
        last = request.headers.get("last-event-id") or request.query_params.get("last_event_id")

        async def frames() -> AsyncIterator[str]:
            yield ": ready\n\n"
            it = events.subscribe_from(last)
            pending: asyncio.Future[Any] | None = None
            try:
                while True:
                    if pending is None:
                        pending = asyncio.ensure_future(anext(it))
                    # Wait on the same pending read across pings: cancelling it would end the generator.
                    done, _ = await asyncio.wait({pending}, timeout=PING_SECONDS)
                    if not done:
                        yield ": ping\n\n"
                        continue
                    event_id, event = pending.result()
                    pending = None
                    yield f"id: {event_id}\ndata: {json.dumps(event)}\n\n"
            finally:
                if pending is not None:
                    pending.cancel()
                    await asyncio.gather(pending, return_exceptions=True)
                await it.aclose()  # type: ignore[attr-defined]  # AsyncIterator has no aclose in typeshed

        return StreamingResponse(
            frames(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"}
        )

    return [
        Route("/spaces", spaces_index, methods=["GET", "POST"]),
        Route("/spaces/{id}", space_item, methods=["GET", "POST", "DELETE"]),
        Route("/spaces/{id}/memory", space_memory, methods=["GET", "POST"]),
        Route("/spaces/{id}/memory/{mem_id}", memory_item, methods=["GET", "POST", "DELETE"]),
        Route("/spaces/{id}/memory/{mem_id}/core", memory_core, methods=["POST"]),
        Route("/spaces/{id}/memory/{mem_id}/move", memory_move, methods=["POST"]),
        Route(ROUTES["memory_always"], memory_always, methods=["POST"]),
        Route(ROUTES["memory_undo"], memory_undo, methods=["POST"]),
        Route("/spaces/{id}/forgotten", memory_forgotten, methods=["GET"]),
        Route("/spaces/{id}/forgotten/{mem_id}/restore", memory_restore, methods=["POST"]),
        Route("/spaces/{id}/core-recall", core_recall, methods=["POST"]),
        Route("/spaces/{id}/phase", space_phase, methods=["POST"]),
        Route(ROUTES["space_rules"], space_rules, methods=["GET"]),
        Route(ROUTES["space_review"], space_review, methods=["GET", "POST"]),
        Route(ROUTES["space_retention"], space_retention, methods=["GET"]),
        Route("/spaces/{id}/draft", space_draft, methods=["GET", "POST"]),
        Route("/spaces/{id}/pending", space_pending, methods=["GET"]),
        Route("/status", status, methods=["GET"]),
        Route(ROUTES["home"], home_view, methods=["GET"]),
        Route(ROUTES["home_there"], home_there, methods=["GET"]),
        Route("/settings/active-space", active_space, methods=["GET", "POST"]),
        Route("/conversation", conversation, methods=["GET"]),
        Route("/cards", cards, methods=["GET"]),
        Route("/decisions/{card_id}", decision, methods=["POST"]),
        Route("/ledger", ledger, methods=["GET"]),
        Route("/receipts", receipts, methods=["GET"]),
        Route("/spaces/{id}/receipts", space_receipts, methods=["GET"]),
        Route("/spaces/{id}/spend", space_spend, methods=["GET", "POST"]),
        Route(ROUTES["spend"], spend_everywhere, methods=["GET", "POST"]),
        Route(ROUTES["spend_projects"], spend_projects, methods=["GET"]),
        Route("/events", stream, methods=["GET"]),
    ]
