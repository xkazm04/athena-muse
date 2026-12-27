"""What the person asks or tells Athena while they set her up, and no prepared line answers (ADR 0113):
`POST /meeting/ask`.

It runs on the engine that is chosen and in force, built as a turn's is (`engine.for_daemon`), and on no
other: one that cannot run answers with the reason a turn gives, and with nothing chosen the simulated engine
answers, labelled, as it does in a turn. The words, the window's account of the meeting and the person's name
go along (`meeting_words.asked`); no tool, no file and no memory does.

It is a call like any other for the spend rules (surface `probe`, tag `meeting`): a cap refuses it before
anything is sent. Nothing of it is kept but its ledger row, so it ends with the window that asked
(`driven.attended`), and after ASK_MAX_S at the latest: nobody waits longer in the middle of a talk.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import get_args

import httpx
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena import language, meeting_words, person
from athena.app import Daemon
from athena.codes import Said
from athena.contracts import MEETING_ABOUT_MAX, ROUTES, MeetingAnswer, MeetingKind
from athena.driven import attended
from athena.engine import Engine, EngineError, TextDelta
from athena.engine.candidate import NO_WORDS, bound_reply
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.spend import SpendRefused

ASK_MAX_S = 120.0


def ask(daemon: Daemon, engine: Engine, text: str, kind: MeetingKind, about: str) -> MeetingAnswer:
    """One call on `engine`, which is built for it and closed after it."""
    settings = daemon.settings
    messages = meeting_words.asked(
        kind, text, about, person.line(settings), language.reply_lines(language.of(settings))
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


def _why(stop: EngineError | SpendRefused) -> str | Said:
    """What stopped the call, with the code of its words where they have one (`codes`)."""
    code = getattr(stop, "code", None)
    return stop.reason if code is None else Said(stop.reason, code)


def _kind(raw: object) -> MeetingKind:
    for kind in get_args(MeetingKind):
        if raw == kind:
            found: MeetingKind = kind
            return found
    raise ApiError("bad_request", f"kind is one of {', '.join(get_args(MeetingKind))}")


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
        text, kind = meeting_words.said(data.get("text")), _kind(data.get("kind"))
        about = meeting_words.checked(data.get("about", ""), "about", MEETING_ABOUT_MAX)
        try:
            engine = engine_mod.for_daemon(daemon, keys, transport=transport())
            answer = await attended(request, lambda: ask(daemon, engine, text, kind, about), ASK_MAX_S)
        except (EngineError, SpendRefused) as e:
            raise ApiError("engine_unavailable", _why(e)) from e
        return JSONResponse(answer)

    return [Route(ROUTES["meeting_ask"], meeting_ask, methods=["POST"])]
