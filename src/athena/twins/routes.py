"""Routes over twins: the overview, setup and its slips, the dress rehearsal, going live and pausing,
missions (with the recent conversations and suggested goals a new one is given from), and how it
sounds now (the preview), a message the person pastes for its voice, a web channel's or the whole, a
line the person adds it to (Gmail, Outlook or Slack, with what they sent there listed for its voice), and
the rules on who and what it may handle alone (ADR 0047).

Every setup change answers the whole `TwinDetail`. The two streams (`say`, `rehearse`) and every call
that waits on a model or a connected account run off the event loop. A new mission is worked once at
once (its first message, or its answer to the thread), then by the poller.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable, Iterator
from typing import Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response, StreamingResponse
from starlette.routing import BaseRoute, Route

from athena import admission, routes_turn
from athena import engine as engine_mod
from athena.app import Daemon
from athena.contracts import ROUTES, PasteBody
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.receipts import Acting, scoped
from athena.twins import chats, missions, panels, preview, rehearse, rules, setup, threads, view, web


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def _line(event: dict[str, Any]) -> bytes:
    return (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")


async def _stream(events: Iterator[dict[str, Any]]) -> Response:
    # The first line takes the Project's turn slot now, off the loop, as every line is.
    first = await run_in_threadpool(next, events)

    def lines() -> Iterator[bytes]:
        yield _line(first)
        for event in events:
            yield _line(event)

    return StreamingResponse(lines(), media_type="application/x-ndjson")


def _pieces(body: dict[str, Any]) -> list[str]:
    pieces = body.get("pieces")
    if not isinstance(pieces, list) or not all(isinstance(p, str) for p in pieces):
        raise ApiError("bad_request", "send pieces as a list of ids")
    return pieces


def routes(daemon: Daemon) -> list[BaseRoute]:
    keys = KeyStore(daemon.data_dir)

    def engine(twin_id: str) -> Engine:
        space_id = str(daemon.twins.row(twin_id)["space_id"] or "")
        # ADR 0060: every model call a twin's routes make is new work, refused in a closed project.
        admission.admit(daemon, space_id, "its twin starts nothing new")
        try:
            # The twin's project's own engine when it has one (ADR 0032 as amended); the turn
            # routes' transport, read per request so tests can inject a mock one.
            return engine_mod.for_daemon(daemon, keys, space_id=space_id, transport=routes_turn.TRANSPORT)
        except EngineError as e:
            raise ApiError("engine_unavailable", e.reason) from e

    def changed(twin_id: str) -> None:
        """ADR 0084: a window changed this twin; the others read it again."""
        daemon.events.publish({"type": "twin_changed", "twin_id": twin_id})

    async def detail(twin_id: str) -> Response:
        return JSONResponse(await run_in_threadpool(view.detail, daemon, twin_id))

    async def twins(request: Request) -> Response:
        if request.method == "GET":
            return JSONResponse(await run_in_threadpool(view.page, daemon))
        twin_id = await run_in_threadpool(setup.create, daemon, (await _body(request)).get("space_id"))
        changed(twin_id)
        return JSONResponse(await run_in_threadpool(view.detail, daemon, twin_id), status_code=201)

    async def twin(request: Request) -> Response:
        return await detail(request.path_params["id"])

    async def say(request: Request) -> Response:
        body = await _body(request)
        text, choice = body.get("text", ""), body.get("choice")
        if not isinstance(text, str) or not (choice is None or isinstance(choice, str)):
            raise ApiError("bad_request", "send text, and choice if you picked one, as text")
        twin_id = request.path_params["id"]
        daemon.twins.row(twin_id)  # an unknown twin is a 404 before the engine
        built = engine(twin_id)
        return await _stream(await run_in_threadpool(setup.say, daemon, built, twin_id, text, choice))

    def change(
        act: Callable[..., None], *, with_engine: bool = False
    ) -> Callable[[Request], Awaitable[Response]]:
        """A slip or a mark: the act off the loop, then the whole twin."""

        async def handler(request: Request) -> Response:
            body = await _body(request)
            twin_id = request.path_params["id"]
            daemon.twins.row(twin_id)
            args = (engine(twin_id),) if with_engine else ()
            await run_in_threadpool(act, daemon, *args, twin_id, body)
            changed(twin_id)
            return await detail(twin_id)

        return handler

    def _work(built: Engine, twin_id: str, mission_id: str) -> bool:
        """A mission's first work, as the twin: its send keeps a receipt (ADR 0041)."""
        with daemon.receipts.acting("twin", daemon.twins.row(twin_id)["space_id"]):
            return missions.run(daemon, built, twin_id, mission_id)

    async def rehearsal(request: Request) -> Response:
        body = await _body(request)
        twin_id = request.path_params["id"]
        space_id = daemon.twins.row(twin_id)["space_id"]
        # The practice page's lines are the twin's writes: each keeps a receipt (ADR 0041).
        acting = Acting(receipts=daemon.receipts, actor="twin", space_id=space_id)
        practice = rehearse.rehearse(daemon, engine(twin_id), twin_id, body.get("goal"))
        return await _stream(scoped(acting, practice))

    async def plain(request: Request, act: Callable[[Daemon, str], None]) -> Response:
        twin_id = request.path_params["id"]
        await run_in_threadpool(act, daemon, twin_id)
        changed(twin_id)
        return await detail(twin_id)

    async def golive(request: Request) -> Response:
        return await plain(request, rehearse.go_live)

    async def pause(request: Request) -> Response:
        return await plain(request, rehearse.pause)

    async def new_mission(request: Request) -> Response:
        body = await _body(request)
        twin_id = request.path_params["id"]
        daemon.twins.row(twin_id)
        built = engine(twin_id)
        mission_id = await run_in_threadpool(missions.create, daemon, twin_id, body)
        await run_in_threadpool(_work, built, twin_id, mission_id)
        return JSONResponse(
            await run_in_threadpool(missions.one, daemon, twin_id, mission_id), status_code=201
        )

    async def mission(request: Request) -> Response:
        found = await run_in_threadpool(
            missions.one, daemon, request.path_params["id"], request.path_params["mid"]
        )
        return JSONResponse(found)

    async def recent(request: Request) -> Response:
        channel = request.query_params.get("channel")
        return JSONResponse(
            await run_in_threadpool(threads.listed, daemon, request.path_params["id"], channel)
        )

    async def goals(request: Request) -> Response:
        body = await _body(request)
        twin_id = request.path_params["id"]
        daemon.twins.row(twin_id)
        return JSONResponse(await run_in_threadpool(threads.goals, daemon, engine(twin_id), twin_id, body))

    async def import_chat(request: Request) -> Response:
        """A chat the person exported from WhatsApp (ADR 0097): kept once they said which name is
        theirs, and every open mission on it reads what is new."""
        body = await _body(request)
        twin_id = request.path_params["id"]
        daemon.twins.row(twin_id)
        found = await run_in_threadpool(chats.keep, daemon, twin_id, body)
        if "chat" in found and daemon.twins.row(twin_id)["state"] == "live":
            built = engine(twin_id)
            for mission in daemon.twins.rows("missions", twin_id):
                if mission.get("thread") == found["chat"] and mission["state"] == "open":
                    await run_in_threadpool(_work, built, twin_id, mission["id"])
        return JSONResponse(found)

    async def pasted(request: Request) -> Response:
        twin_id = request.path_params["id"]
        daemon.twins.row(twin_id)
        await run_in_threadpool(web.unpaste, daemon, twin_id, request.path_params["sample"])
        changed(twin_id)
        return await detail(twin_id)

    async def sent(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(panels.sent, daemon, request.query_params.get("channel")))

    async def paste(request: Request) -> Response:
        body = await _body(request)
        twin_id = request.path_params["id"]
        daemon.twins.row(twin_id)
        return JSONResponse(await run_in_threadpool(web.paste, daemon, twin_id, cast("PasteBody", body)))

    async def sounds(request: Request) -> Response:
        twin_id = request.path_params["id"]
        daemon.twins.row(twin_id)
        return JSONResponse(await run_in_threadpool(preview.preview, daemon, engine(twin_id), twin_id))

    return [
        Route(ROUTES["twins"], twins, methods=["GET", "POST"]),
        Route(ROUTES["twin"], twin, methods=["GET"]),
        Route(ROUTES["twin_say"], say, methods=["POST"]),
        Route(
            ROUTES["twin_confirm"], change(lambda d, t, b: setup.confirm(d, t, _pieces(b))), methods=["POST"]
        ),
        Route(ROUTES["twin_drop"], change(lambda d, t, b: setup.drop(d, t, _pieces(b))), methods=["POST"]),
        Route(
            ROUTES["twin_samples"],
            change(
                lambda d, e, t, b: panels.pick_samples(d, e, t, b.get("ids"), b.get("facts", True)),
                with_engine=True,
            ),
            methods=["POST"],
        ),
        Route(
            ROUTES["twin_dials"],
            change(lambda d, t, b: panels.set_dials(d, t, b.get("dials", {}), b.get("preset"))),
            methods=["POST"],
        ),
        Route(
            ROUTES["twin_pages"],
            change(lambda d, t, b: panels.pick_pages(d, t, b.get("ids"))),
            methods=["POST"],
        ),
        Route(
            ROUTES["twin_chores"],
            change(lambda d, t, b: panels.pick_chores(d, t, b.get("ids"), b.get("inbox"))),
            methods=["POST"],
        ),
        Route(ROUTES["twin_autonomy"], change(panels.set_autonomy), methods=["POST"]),
        Route(ROUTES["twin_rules"], change(rules.set_rule), methods=["POST"]),
        Route(ROUTES["twin_channels"], change(panels.speak_on), methods=["POST"]),
        Route(ROUTES["twin_memory"], change(panels.set_memory), methods=["POST"]),
        Route(ROUTES["twin_rehearse"], rehearsal, methods=["POST"]),
        Route(ROUTES["twin_mark"], change(rehearse.mark), methods=["POST"]),
        Route(ROUTES["twin_golive"], golive, methods=["POST"]),
        Route(ROUTES["twin_pause"], pause, methods=["POST"]),
        Route(ROUTES["twin_missions"], new_mission, methods=["POST"]),
        Route(ROUTES["twin_mission"], mission, methods=["GET"]),
        Route(ROUTES["twin_preview"], sounds, methods=["GET"]),
        Route(ROUTES["twin_threads"], recent, methods=["GET"]),
        Route(ROUTES["twin_goals"], goals, methods=["POST"]),
        Route(ROUTES["twin_paste"], paste, methods=["POST"]),
        Route(ROUTES["twin_pasted"], pasted, methods=["DELETE"]),
        Route(ROUTES["sent_messages"], sent, methods=["GET"]),
        Route(ROUTES["twin_import"], import_chat, methods=["POST"]),
    ]
