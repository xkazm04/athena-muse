"""Routes of the projects' readings, her journal and what she did on her own (ADR NEXT-sp)."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any, cast, get_args

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import (
    CATEGORY_MAX,
    READING_STEPS_MAX,
    ROUTES,
    STEP_MAX,
    JournalRemoved,
    ReadingAnswer,
    ReadingBody,
    ReadingStep,
    RoadState,
)
from athena.errors import ApiError
from athena.offloop import body_of
from athena.portfolio import alone, alone_days, journal, reader, store

if TYPE_CHECKING:
    from athena.app import Daemon

DAY = re.compile(r"\d{4}-\d{2}-\d{2}")


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def _words(value: Any, most: int, what: str) -> str:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    if not text or len(text) > most:
        raise ApiError("bad_request", f"{what} is a text of 1 to {most} letters")
    return text


def own_of(body: dict[str, Any]) -> ReadingBody:
    """The person's word on a reading, checked."""
    own: ReadingBody = {}
    if "category" in body:
        own["category"] = _words(body["category"], CATEGORY_MAX, "category")
    if "steps" in body:
        given = body["steps"]
        if not isinstance(given, list) or len(given) > READING_STEPS_MAX:
            raise ApiError("bad_request", f"steps is a list of at most {READING_STEPS_MAX}")
        steps: list[ReadingStep] = []
        for one in given:
            if not isinstance(one, dict) or one.get("state") not in get_args(RoadState):
                raise ApiError("bad_request", "a step is {text, state}")
            steps.append({"text": _words(one.get("text"), STEP_MAX, "a step"), "state": one["state"]})
        if sum(s["state"] == "now" for s in steps) > 1:
            raise ApiError("bad_request", "at most one step is now")
        own["steps"] = steps
    if not own:
        raise ApiError("bad_request", "send category or steps")
    return own


def _limit(request: Request, most: int) -> int:
    raw = request.query_params.get("limit", "")
    return min(int(raw), most) if raw.isdecimal() and int(raw) else most


def _day(day: str) -> str:
    if not DAY.fullmatch(day):
        raise ApiError("bad_request", "a day is YYYY-MM-DD")
    return day


def routes(daemon: Daemon) -> list[BaseRoute]:
    def answer(space_id: str) -> Response:
        summary = daemon.spaces.get(space_id)
        daemon.spaces.stamp_used([summary], space_id)
        store.stamp(daemon.store, [summary], space_id)
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
        out: ReadingAnswer = {"reading": summary["reading"]} if "reading" in summary else {}
        return JSONResponse(out)

    def reading(request: Request) -> Response:
        space_id = request.path_params["id"]
        daemon.spaces.get(space_id)  # unknown_ref when there is no such project
        own = own_of(body_of(_body, request)) if request.method == "POST" else None
        store.set_own(daemon.store, space_id, own)
        return answer(space_id)

    def again(request: Request) -> Response:
        space_id = request.path_params["id"]
        daemon.spaces.get(space_id)
        reader.read_one(daemon, space_id)
        return answer(space_id)

    def categories(_: Request) -> Response:
        return JSONResponse(store.categories(daemon.store))

    def pages(request: Request) -> Response:
        before = request.query_params.get("before")
        return JSONResponse(
            store.pages(daemon.store, _day(before) if before else None, _limit(request, store.JOURNAL_LISTED))
        )

    def page(request: Request) -> Response:
        day = _day(request.path_params["day"])
        if request.method == "POST":
            return JSONResponse(journal.write_one(daemon, day))
        if not store.drop_page(daemon.store, day):
            raise ApiError("unknown_ref", "she wrote no page that day")
        return JSONResponse(cast("JournalRemoved", {"ok": True}))

    def on_her_own(request: Request) -> Response:
        before, day = request.query_params.get("before"), request.query_params.get("day")
        within = alone.EVER if day is None else journal.span(daemon, _day(day))
        return JSONResponse(alone.done(daemon, before, _limit(request, alone.ALONE_LISTED), within))

    def by_day(request: Request) -> Response:
        before = request.query_params.get("before")
        limit = _limit(request, alone_days.DAYS_LISTED)
        return JSONResponse(alone_days.counted(daemon, _day(before) if before else None, limit))

    return [
        Route(ROUTES["space_reading"], reading, methods=["POST", "DELETE"]),
        Route(ROUTES["space_reading_again"], again, methods=["POST"]),
        Route(ROUTES["categories"], categories, methods=["GET"]),
        Route(ROUTES["journal"], pages, methods=["GET"]),
        Route(ROUTES["journal_day"], page, methods=["POST", "DELETE"]),
        Route(ROUTES["alone"], on_her_own, methods=["GET"]),
        Route(ROUTES["alone_days"], by_day, methods=["GET"]),
    ]
