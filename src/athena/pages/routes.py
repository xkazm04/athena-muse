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
    FillSureBody,
    PageActBody,
    PageCarryBody,
    PageCheckedBody,
    PageModeBody,
    PageProposalBody,
    PageShowBody,
    PageTakeBody,
)
from athena.errors import ApiError
from athena.fill import run as fill
from athena.offloop import body_of
from athena.pages import bodies, box, carry, change, find, offered, run, says, show, store, take, versions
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

    def answer(work: Callable[..., Any], *args: Any) -> Response:
        return JSONResponse(work(daemon, *args))

    def page(request: Request) -> Response:
        return answer(store.view, there(request))

    def write(request: Request) -> Response:
        space_id = open_(request)
        anew = body_of(bodies.read, request, WriteBody).get("anew", False)
        return JSONResponse(run.write(daemon, space_id, anew=anew))

    def stop(request: Request) -> Response:
        space_id = there(request)
        body_of(bodies.read, request, NoBody)
        return answer(run.stop, space_id)

    def say(request: Request) -> Response:
        """What they typed under the page: one model call, so it answers after seconds."""
        space_id, body = open_(request), body_of(bodies.read, request, SayBody)
        about = body.get("about", [])
        if len(about) > ABOUT_MAX or any(not 1 <= len(a) <= bodies.REF_MAX for a in about):
            raise ApiError("bad_request", f"point at no more than {ABOUT_MAX} things, each by its name")
        return answer(change.typed, space_id, bodies.words(body["words"]), about)

    def act(request: Request) -> Response:
        space_id = open_(request)
        return answer(store.act, space_id, _act(body_of(bodies.read, request, PageActBody)))

    def mode(request: Request) -> Response:
        space_id = there(request)
        return answer(box.mode, space_id, body_of(bodies.read, request, PageModeBody)["change_mode"])

    def taken_or_left(request: Request) -> Response:
        space_id = open_(request)
        return answer(offered.answered, space_id, body_of(bodies.read, request, PageProposalBody))

    def carried(request: Request) -> Response:
        space_id, body = open_(request), body_of(bodies.read, request, PageCarryBody)
        lines = body["changes"]
        if not 1 <= len(lines) <= ROWS_MAX or min(lines) < 1:
            raise ApiError("bad_request", "send the entries just made")
        return answer(carry.quietly, space_id, lines)

    def said(request: Request) -> Response:
        space_id = open_(request)
        body_of(bodies.read, request, NoBody)
        return answer(says.says, space_id)

    def changes(request: Request) -> Response:
        space_id, record = there(request), request.query_params.get("record")
        if record is not None:
            bodies.refs([record], 1)
        found = versions.changes(daemon, space_id, record=record)
        return JSONResponse({"changes": found[: versions.CHANGES_SHOWN]})

    def found(request: Request) -> Response:
        space_id, words = there(request), request.query_params.get("words", "")
        if len(words) > bodies.REF_MAX:
            raise ApiError("bad_request", "look for fewer words")
        return JSONResponse({"found": find.find(daemon, space_id, words)})

    def undo(request: Request) -> Response:
        space_id, n = open_(request), _number(request)
        body_of(bodies.read, request, NoBody)
        return answer(store.undo, space_id, n)

    def kept(request: Request) -> Response:
        return JSONResponse({"versions": versions.every(daemon, there(request))})

    def use(request: Request) -> Response:
        space_id, n = open_(request), _number(request)
        body_of(bodies.read, request, NoBody)
        return answer(run.use, space_id, n)

    def checked(request: Request) -> Response:
        space_id, n = there(request), _number(request)
        return answer(run.checked, space_id, n, body_of(bodies.read, request, PageCheckedBody))

    def at_work(request: Request) -> Response:
        """Asked by a window when it opens: what the app closed on goes on now."""
        body_of(bodies.read, request, NoBody)
        return JSONResponse(run.at_work(daemon))

    def ticket(request: Request) -> Response:
        space_id, body = there(request), body_of(bodies.read, request, PageShowBody)
        return JSONResponse({"ticket": show.ticket(daemon, space_id, body)})

    def shown(request: Request) -> Response:
        """The page itself, for the shell: the ticket opens it once."""
        found = show.shown(daemon, str(request.path_params["ticket"]))
        if found is None:
            raise ApiError("unknown_ref", "that look at the page is over")
        return Response(found[0], headers=found[1])

    def taken(request: Request) -> Response:
        space_id, body = open_(request), body_of(bodies.read, request, PageTakeBody)
        if not body["name"].strip():
            raise ApiError("bad_request", "send the file's name")
        return JSONResponse({"file": take.take(daemon, space_id, body)})

    def taken_all(request: Request) -> Response:
        return JSONResponse({"files": take.every(daemon, there(request))})

    def taken_one(request: Request) -> Response:
        space_id, file_id = there(request), str(request.path_params["file_id"])
        if request.method == "DELETE":
            open_(request)
            return JSONResponse({"files": take.leave(daemon, space_id, file_id)})
        item, data = take.bytes_of(daemon, space_id, file_id)
        headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"}
        return Response(data, media_type=item["mime"], headers=headers)

    def filling(request: Request) -> Response:
        if request.method == "GET":
            return answer(fill.view, there(request))
        space_id = open_(request)
        body_of(bodies.read, request, NoBody)
        return answer(fill.start, space_id)

    def fill_stop(request: Request) -> Response:
        space_id = there(request)
        body_of(bodies.read, request, NoBody)
        return answer(fill.stop, space_id)

    def fill_sure(request: Request) -> Response:
        space_id = open_(request)
        return answer(fill.settle, space_id, body_of(bodies.read, request, FillSureBody))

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
        at("space_page_mode", mode, "POST"),
        at("space_page_proposal", taken_or_left, "POST"),
        at("space_page_act", act, "POST"),
        at("space_page_carry", carried, "POST"),
        at("space_page_says", said, "POST"),
        at("space_page_changes", changes, "GET"),
        at("space_page_find", found, "GET"),
        at("space_page_undo", undo, "POST"),
        at("space_page_versions", kept, "GET"),
        at("space_page_use", use, "POST"),
        at("space_page_checked", checked, "POST"),
        at("space_page_show", ticket, "POST"),
        at("page_shown", shown, "GET"),
        at("pages_at_work", at_work, "POST"),
        at("space_page_take", taken, "POST"),
        at("space_page_taken", taken_all, "GET"),
        at("space_page_taken_one", taken_one, "GET", "DELETE"),
        at("space_fill", filling, "GET", "POST"),
        at("space_fill_stop", fill_stop, "POST"),
        at("space_fill_sure", fill_sure, "POST"),
        at("space_files", bring, "POST"),
    ]
