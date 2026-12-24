"""Routes of the voice (ADR 0069): GET /voice, POST /settings/voice, POST and DELETE
/voice/install, POST /voice/hear and /voice/say for the models on this computer, and /voice/session for
the person's ChatGPT voice. The shapes and a session's protocol are in contracts/engines.py.
"""

from __future__ import annotations

from typing import Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.contracts import ROUTES, VoiceDirection
from athena.errors import ApiError
from athena.voice.codex_realtime import check_line
from athena.voice.whisper import BODY_MAX


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return cast("dict[str, Any]", data)


def _side(raw: object) -> VoiceDirection:
    if raw not in ("hear", "speak"):
        raise ApiError("bad_request", "side must be hear or speak")
    return raw


async def _recording(request: Request) -> bytes:
    """The body, read no further than the longest recording allowed."""
    got = bytearray()
    async for chunk in request.stream():
        got += chunk
        if len(got) > BODY_MAX:
            raise ApiError("bad_request", "That recording is too long.")
    return bytes(got)


def routes(daemon: Daemon) -> list[BaseRoute]:
    voice = daemon.voice

    async def status(_: Request) -> Response:
        return JSONResponse(await run_in_threadpool(voice.status))

    async def choose(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(voice.choose, await _body(request)))

    async def install(request: Request) -> Response:
        if request.method == "DELETE":
            side = _side(request.query_params.get("side"))
            await run_in_threadpool(voice.installer.cancel_or_remove, side)
        else:
            body = await _body(request)
            await run_in_threadpool(voice.installer.start, _side(body.get("side")), body.get("size_mb"))
        return JSONResponse(await run_in_threadpool(voice.status))

    async def hear(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(voice.hear, await _recording(request)))

    async def say(request: Request) -> Response:
        sound = await run_in_threadpool(voice.say, (await _body(request)).get("text"))
        return Response(sound, media_type="audio/wav", headers={"Cache-Control": "no-store"})

    async def session(request: Request) -> Response:
        body = await _body(request)
        sdp = body.get("sdp")
        if not isinstance(sdp, str):
            raise ApiError("bad_request", "send the window's WebRTC offer as sdp")
        session_id, answer = await run_in_threadpool(voice.realtime.open, _side(body.get("side")), sdp)
        return JSONResponse({"session_id": session_id, "sdp": answer})

    async def session_item(request: Request) -> Response:
        session_id = request.path_params["id"]
        await run_in_threadpool(voice.realtime.close, session_id)
        return JSONResponse({"session_id": session_id, "ended": True})

    async def session_finish(request: Request) -> Response:
        session_id = request.path_params["id"]
        await run_in_threadpool(voice.realtime.finish, session_id)
        return JSONResponse({"session_id": session_id})

    async def session_say(request: Request) -> Response:
        line = check_line((await _body(request)).get("text"))
        return JSONResponse(
            {"say_id": await run_in_threadpool(voice.realtime.say, request.path_params["id"], line)}
        )

    return [
        Route(ROUTES["voice"], status, methods=["GET"]),
        Route(ROUTES["settings_voice"], choose, methods=["POST"]),
        Route(ROUTES["voice_install"], install, methods=["POST", "DELETE"]),
        Route(ROUTES["voice_hear"], hear, methods=["POST"]),
        Route(ROUTES["voice_say"], say, methods=["POST"]),
        Route(ROUTES["voice_session"], session, methods=["POST"]),
        Route(ROUTES["voice_session_item"], session_item, methods=["DELETE"]),
        Route(ROUTES["voice_session_finish"], session_finish, methods=["POST"]),
        Route(ROUTES["voice_session_say"], session_say, methods=["POST"]),
    ]
