"""Routes of the voice (ADR 0069): GET /voice, POST /settings/voice, POST and DELETE
/voice/install, POST /voice/hear and /voice/say for the models on this computer, and /voice/session for
the person's ChatGPT voice. /voice/live and its files are for what a window hears and speaks with by itself
(`live.py`, ADR 0112). The shapes and a session's protocol are in contracts/engines.py.
"""

from __future__ import annotations

from typing import Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.contracts import ROUTES, LivePart, VoiceDirection
from athena.errors import ApiError
from athena.offloop import body_of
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


def _part(raw: object) -> LivePart:
    if raw not in ("ears", "voice"):
        raise ApiError("bad_request", "part must be ears or voice")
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

    def status(_: Request) -> Response:
        return JSONResponse(voice.status())

    def choose(request: Request) -> Response:
        return JSONResponse(voice.choose(body_of(_body, request)))

    def install(request: Request) -> Response:
        if request.method == "DELETE":
            side = _side(request.query_params.get("side"))
            voice.installer.cancel_or_remove(side)
        else:
            body = body_of(_body, request)
            voice.installer.start(_side(body.get("side")), body.get("size_mb"))
        return JSONResponse(voice.status())

    def live(_: Request) -> Response:
        return JSONResponse(voice.live.status())

    def live_install(request: Request) -> Response:
        files = voice.live.installer
        if request.method == "DELETE":
            files.cancel_or_remove(_part(request.query_params.get("part")))
        else:
            body = body_of(_body, request)
            files.start(_part(body.get("part")), body.get("size_mb"))
        return JSONResponse(voice.live.status())

    def live_file(request: Request) -> Response:
        """One file's bytes, sent as they are read from the disk: the largest has 42 MB."""
        asked = request.path_params
        path, kind = voice.live.file(asked["part"], asked["name"])
        headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"}
        return FileResponse(path, media_type=kind, headers=headers)

    async def hear(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(voice.hear, await _recording(request)))

    def say(request: Request) -> Response:
        sound = voice.say(body_of(_body, request).get("text"))
        return Response(sound, media_type="audio/wav", headers={"Cache-Control": "no-store"})

    def session(request: Request) -> Response:
        body = body_of(_body, request)
        sdp = body.get("sdp")
        if not isinstance(sdp, str):
            raise ApiError("bad_request", "send the window's WebRTC offer as sdp")
        session_id, answer = voice.realtime.open(_side(body.get("side")), sdp)
        return JSONResponse({"session_id": session_id, "sdp": answer})

    def session_item(request: Request) -> Response:
        session_id = request.path_params["id"]
        voice.realtime.close(session_id)
        return JSONResponse({"session_id": session_id, "ended": True})

    def session_finish(request: Request) -> Response:
        session_id = request.path_params["id"]
        voice.realtime.finish(session_id)
        return JSONResponse({"session_id": session_id})

    def session_say(request: Request) -> Response:
        line = check_line(body_of(_body, request).get("text"))
        return JSONResponse({"say_id": voice.realtime.say(request.path_params["id"], line)})

    return [
        Route(ROUTES["voice"], status, methods=["GET"]),
        Route(ROUTES["settings_voice"], choose, methods=["POST"]),
        Route(ROUTES["voice_install"], install, methods=["POST", "DELETE"]),
        Route(ROUTES["voice_live"], live, methods=["GET"]),
        Route(ROUTES["voice_live_install"], live_install, methods=["POST", "DELETE"]),
        Route(ROUTES["voice_live_file"], live_file, methods=["GET"]),
        Route(ROUTES["voice_hear"], hear, methods=["POST"]),
        Route(ROUTES["voice_say"], say, methods=["POST"]),
        Route(ROUTES["voice_session"], session, methods=["POST"]),
        Route(ROUTES["voice_session_item"], session_item, methods=["DELETE"]),
        Route(ROUTES["voice_session_finish"], session_finish, methods=["POST"]),
        Route(ROUTES["voice_session_say"], session_say, methods=["POST"]),
    ]
