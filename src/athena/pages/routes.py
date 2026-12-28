"""Routes over a project's own page. Each reads its body whole and by its shape before anything answers it;
what answers stands in the module that builds it (`git grep -n "W1\\.[0-9]"`)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission, intake
from athena.app import Daemon
from athena.clock import mint
from athena.contracts import (
    FILE_MAX_BYTES,
    ROUTES,
    FileItem,
    PageActBody,
    PageCarryBody,
    PageCheckedBody,
    PageShowBody,
    PageTakeBody,
)
from athena.errors import ApiError
from athena.fill import run as fill
from athena.pages import bodies, carry, change, run, says, show, store, take, versions
from athena.pages.bodies import ABOUT_MAX, ROWS_MAX, NoBody, SayBody, WriteBody


def _number(request: Request) -> int:
    raw = str(request.path_params["n"])
    if not (raw.isascii() and raw.isdigit()) or len(raw) > 9 or int(raw) < 1:
        raise ApiError("unknown_ref", "there is no such one on this page")
    return int(raw)


def _act(body: PageActBody) -> PageActBody:
    put, keep, remove = body.get("put", []), body.get("keep", []), body.get("remove", [])
    each = bodies.refs([*(f"{r['kind']}:{r['key']}" for r in (*put, *keep)), *remove], ROWS_MAX)
    if not each:
        raise ApiError("bad_request", "send what the press puts, keeps or takes out")
    if len(set(each)) < len(each):
        raise ApiError("bad_request", "each record stands in one act once")
    if any(not (r.get("fields") or r.get("empty")) for r in put):
        raise ApiError("bad_request", "send what is put into each record")
    return body


def routes(daemon: Daemon) -> list[BaseRoute]:
    def there(request: Request) -> str:
        space_id = str(request.path_params["id"])
        if not daemon.spaces.exists(space_id):
            raise ApiError("unknown_ref", admission.GONE)
        return space_id

    def open_(request: Request) -> str:
        space_id = str(request.path_params["id"])
        admission.admit(daemon, space_id, "its page stays as it is")
        return space_id

    async def answer(work: Callable[..., Any], *args: Any) -> Response:
        return JSONResponse(await run_in_threadpool(work, daemon, *args))

    async def page(request: Request) -> Response:
        return await answer(store.view, there(request))

    async def write(request: Request) -> Response:
        space_id = open_(request)
        anew = (await bodies.read(request, WriteBody)).get("anew", False)
        return JSONResponse(await run_in_threadpool(lambda: run.write(daemon, space_id, anew=anew)))

    async def stop(request: Request) -> Response:
        space_id = there(request)
        await bodies.read(request, NoBody)
        return await answer(run.stop, space_id)

    async def say(request: Request) -> Response:
        """What they typed under the page: one model call, so it answers after seconds."""
        space_id, body = open_(request), await bodies.read(request, SayBody)
        about = body.get("about", [])
        if len(about) > ABOUT_MAX or any(not 1 <= len(a) <= bodies.REF_MAX for a in about):
            raise ApiError("bad_request", f"point at no more than {ABOUT_MAX} things, each by its name")
        return await answer(change.say, space_id, bodies.words(body["words"]), about)

    async def act(request: Request) -> Response:
        space_id = open_(request)
        return await answer(store.act, space_id, _act(await bodies.read(request, PageActBody)))

    async def carried(request: Request) -> Response:
        space_id, body = open_(request), await bodies.read(request, PageCarryBody)
        lines = body["changes"]
        if not 1 <= len(lines) <= ROWS_MAX or min(lines) < 1:
            raise ApiError("bad_request", "send the entries just made")
        return await answer(carry.carry, space_id, lines)

    async def said(request: Request) -> Response:
        space_id = open_(request)
        await bodies.read(request, NoBody)
        return await answer(says.says, space_id)

    async def changes(request: Request) -> Response:
        space_id, record = there(request), request.query_params.get("record")
        if record is not None:
            bodies.refs([record], 1)
        found = await run_in_threadpool(lambda: versions.changes(daemon, space_id, record=record))
        return JSONResponse({"changes": found[: versions.CHANGES_SHOWN]})

    async def undo(request: Request) -> Response:
        space_id, n = open_(request), _number(request)
        await bodies.read(request, NoBody)
        return await answer(store.undo, space_id, n)

    async def kept(request: Request) -> Response:
        return JSONResponse({"versions": await run_in_threadpool(versions.every, daemon, there(request))})

    async def use(request: Request) -> Response:
        space_id, n = open_(request), _number(request)
        await bodies.read(request, NoBody)
        return await answer(versions.use, space_id, n)

    async def checked(request: Request) -> Response:
        space_id, n = there(request), _number(request)
        return await answer(run.checked, space_id, n, await bodies.read(request, PageCheckedBody))

    async def ticket(request: Request) -> Response:
        space_id, body = there(request), await bodies.read(request, PageShowBody)
        return JSONResponse({"ticket": await run_in_threadpool(show.ticket, daemon, space_id, body)})

    async def shown(request: Request) -> Response:
        """The page itself, for the shell: the ticket opens it once."""
        found = await run_in_threadpool(show.shown, daemon, str(request.path_params["ticket"]))
        if found is None:
            raise ApiError("unknown_ref", "that look at the page is over")
        return Response(found[0], headers=found[1])

    async def taken(request: Request) -> Response:
        space_id, body = open_(request), await bodies.read(request, PageTakeBody)
        if not body["name"].strip():
            raise ApiError("bad_request", "send the file's name")
        return JSONResponse({"file": await run_in_threadpool(take.take, daemon, space_id, body)})

    async def filling(request: Request) -> Response:
        if request.method == "GET":
            return await answer(fill.view, there(request))
        space_id = open_(request)
        await bodies.read(request, NoBody)
        return await answer(fill.start, space_id)

    async def fill_stop(request: Request) -> Response:
        space_id = there(request)
        await bodies.read(request, NoBody)
        return await answer(fill.stop, space_id)

    async def bring(request: Request) -> Response:
        """A file the person let go over the page: its bytes as the body, written as they come, never held
        whole in memory, and kept only once all of them are there."""
        space_id, name = open_(request), (request.query_params.get("name") or "").strip()
        if not name:
            raise ApiError("bad_request", "send the file's name")
        part = daemon.files.incoming(space_id) / mint("up_")
        size = 0
        try:
            with part.open("wb") as f:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > FILE_MAX_BYTES:
                        raise ApiError("bad_request", "That file is too large.")
                    await run_in_threadpool(f.write, chunk)
            if not size:
                raise ApiError("bad_request", "That file is empty.")

            def keep() -> FileItem:
                return intake.begin(daemon, space_id, daemon.files.ingest(space_id, part, name, "you"))

            return JSONResponse(await run_in_threadpool(keep))
        finally:
            part.unlink(missing_ok=True)

    def at(key: str, endpoint: Callable[..., Any], *methods: str) -> Route:
        return Route(ROUTES[key], endpoint, methods=list(methods))

    return [
        at("space_page", page, "GET"),
        at("space_page_write", write, "POST"),
        at("space_page_stop", stop, "POST"),
        at("space_page_say", say, "POST"),
        at("space_page_act", act, "POST"),
        at("space_page_carry", carried, "POST"),
        at("space_page_says", said, "POST"),
        at("space_page_changes", changes, "GET"),
        at("space_page_undo", undo, "POST"),
        at("space_page_versions", kept, "GET"),
        at("space_page_use", use, "POST"),
        at("space_page_checked", checked, "POST"),
        at("space_page_show", ticket, "POST"),
        at("page_shown", shown, "GET"),
        at("space_page_take", taken, "POST"),
        at("space_fill", filling, "GET", "POST"),
        at("space_fill_stop", fill_stop, "POST"),
        at("space_files", bring, "POST"),
    ]
