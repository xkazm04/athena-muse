"""What the person asks or tells Athena while they set her up, and no prepared line answers (ADR 0113):
`POST /meeting/ask`; and the picture she draws of herself there, once somebody draws for her (ADR 0229):
`/meeting/drawing`.

It runs on the engine that is chosen and in force, built as a turn's is (`engine.for_daemon`), and on no
other: one that cannot run answers with the reason a turn gives, and with nothing chosen the simulated engine
answers, labelled, as it does in a turn. The words, the window's account of the meeting and the person's name
go along (`meeting_words.asked`); no tool, no file and no memory does.

It is a call like any other for the spend rules (surface `probe`, tag `meeting`): a cap refuses it before
anything is sent. Nothing of it is kept but its ledger row, so it ends with the window that asked
(`driven.attended`), and after ASK_MAX_S at the latest: nobody waits longer in the middle of a talk.

**Herself.** One picture by whoever `pictures_generator` names, asked for in fixed words with nothing of the
person's in them (`meeting_words.HERSELF`). It is booked as every picture is, outside all projects, and the
last one is kept in the data folder (`her-picture`), for the window to show: it was paid for.
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from pathlib import Path
from typing import cast

import httpx
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena import language, meeting_words, person, pictures
from athena.app import Daemon
from athena.codes import Said, said
from athena.contracts import (
    MEETING_ABOUT_MAX,
    ROUTES,
    MeetingAnswer,
    MeetingDrawer,
    MeetingDraws,
    MeetingPicture,
)
from athena.driven import attended
from athena.engine import Engine, EngineError, TextDelta
from athena.engine.candidate import NO_WORDS, bound_reply
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.spend import SpendRefused

ASK_MAX_S = 120.0
#: A picture takes 24 to 83 s with OpenAI (`pictures/providers.py`), and as long as Leonardo is waited for.
DRAW_MAX_S = 300.0
HER_PICTURE = "her-picture"


def ask(daemon: Daemon, engine: Engine, text: str, about: str) -> MeetingAnswer:
    """One call on `engine`, which is built for it and closed after it."""
    settings = daemon.settings
    messages = meeting_words.asked(
        text, about, person.line(settings), language.reply_lines(language.of(settings))
    )
    bound_reply(engine)
    parts: list[str] = []
    try:
        with daemon.spend.held(engine, "", messages, [], surface="probe", tag="meeting") as hold:
            for item in hold.watch(engine.complete(messages, [])):
                if isinstance(item, TextDelta):
                    parts.append(item.text)
    finally:
        close = getattr(engine, "close", None)
        if callable(close):
            close()
    said = meeting_words.aloud("".join(parts))
    if not said:
        raise EngineError(NO_WORDS)
    return {
        "text": said,
        "ms": int(hold.row["latency_ms"]) if hold.row is not None else 0,
        "engine": engine.id,
        "model": engine.model,
        "simulated": engine.simulated,
    }


def draws(daemon: Daemon) -> MeetingDraws:
    """Who would draw her now, and what is known of the price before it is drawn."""
    if (why := pictures.why_none(daemon)) is not None:
        return {"by": "none", "why": why.text, "why_code": why.code}
    by = cast("MeetingDrawer", pictures.generator(daemon))
    out: MeetingDraws = {"by": by}
    usd = pictures.price_of(daemon, 1, shape="tall", prompt_max=len(meeting_words.HERSELF))
    if usd is not None:
        out["usd"] = usd
    return out


def draw(daemon: Daemon) -> MeetingPicture:
    """Herself, drawn and kept. Raises CannotDraw."""
    folder, begun = _her_folder(daemon), time.monotonic()
    by = pictures.generator(daemon)
    got = pictures.drawn(daemon, meeting_words.HERSELF, shape="tall", surface="probe")
    provider = pictures.PROVIDERS.get(by)
    out: MeetingPicture = {
        "engine": provider.engine if provider is not None else "scripted",
        "ms": int((time.monotonic() - begun) * 1000),
        "simulated": provider is None,
        "mime": pictures.kind_of(got.data) or "",
    }
    if got.usd is not None:
        out["usd"], out["usd_estimated"] = got.usd, by != "leonardo"
    if got.credits is not None:
        out["credits"] = got.credits
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "picture").write_bytes(got.data)
    (folder / "picture.json").write_text(json.dumps(out), "utf-8")
    return out


def _her_folder(daemon: Daemon) -> Path:
    if daemon.data_dir is None:
        raise pictures.CannotDraw(said("pictures.nowhere"), stands=True)
    return daemon.data_dir / HER_PICTURE


def her_picture(daemon: Daemon) -> Response:
    """The bytes of the last one."""
    where = daemon.data_dir / HER_PICTURE / "picture" if daemon.data_dir is not None else None
    data = where.read_bytes() if where is not None and where.is_file() else b""
    kind = pictures.kind_of(data)
    if kind is None:
        raise ApiError("unknown_ref", said("pictures.unknown"))
    return Response(data, media_type=kind, headers={"X-Content-Type-Options": "nosniff"})


def _why(stop: EngineError | SpendRefused) -> str | Said:
    """What stopped the call, with the code of its words where they have one (`codes`)."""
    code = getattr(stop, "code", None)
    return stop.reason if code is None else Said(stop.reason, code)


def routes(
    daemon: Daemon, keys: KeyStore, transport: Callable[[], httpx.BaseTransport | None]
) -> list[BaseRoute]:
    async def meeting_ask(request: Request) -> Response:
        try:
            data = await request.json()
        except ValueError:
            data = None
        if not isinstance(data, dict):
            raise ApiError("bad_request", "send a JSON object")
        text = meeting_words.said(data.get("text"))
        about = meeting_words.checked(data.get("about", ""), "about", MEETING_ABOUT_MAX)
        try:
            engine = engine_mod.for_daemon(daemon, keys, transport=transport())
            answer = await attended(request, lambda: ask(daemon, engine, text, about), ASK_MAX_S)
        except (EngineError, SpendRefused) as e:
            raise ApiError("engine_unavailable", _why(e)) from e
        return JSONResponse(answer)

    async def drawing(request: Request) -> Response:
        if request.method == "GET":
            return JSONResponse(await run_in_threadpool(draws, daemon))
        await request.body()
        try:
            return JSONResponse(await attended(request, lambda: draw(daemon), DRAW_MAX_S))
        except pictures.CannotDraw as e:
            raise ApiError("engine_unavailable", e.said) from e

    def picture(_: Request) -> Response:
        return her_picture(daemon)

    return [
        Route(ROUTES["meeting_ask"], meeting_ask, methods=["POST"]),
        Route(ROUTES["meeting_drawing"], drawing, methods=["GET", "POST"]),
        Route(ROUTES["meeting_picture"], picture, methods=["GET"]),
    ]
