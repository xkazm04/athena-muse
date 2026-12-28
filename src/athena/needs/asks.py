"""A question's own thread in the decision panel (COMPOSITION.md 2; ADR NEXT-m, needs.md): the person's words
about one question, answered in a few words by her, which may change that question's options (a `shape`
event with it changed) while the others stand, and may settle it (`resolved`).

One call with no tools (`needs.threads.plain_of`; the scripted engine's own echo), held against a turn's
budget and kept on the ledger like a part's. The exchange is kept in the need's conversation: the person's
words, then her reply as a turn that begins with a tool line named `ask` labelled with the question's
words (`needs.turn.THREAD`), so the next turn reads it and the panel draws it under its question; when the
question changed, the reply's turn holds the panel's questions as they now stand. It streams the events of
a turn (TurnEvent): `start`, her words as `text`, `shape` when the question changed, `done`."""

from __future__ import annotations

import json
import time
from collections.abc import AsyncGenerator, Generator, Iterator
from contextlib import aclosing
from typing import TYPE_CHECKING, Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import Response, StreamingResponse
from starlette.routing import BaseRoute, Route

from athena import language, person, regions
from athena.clock import mint
from athena.contracts import ROUTES, ShapeAsk, TurnPart
from athena.engine import EngineError, TextDelta
from athena.errors import ApiError
from athena.needs import lifecycle as need_life
from athena.needs import offer as offers
from athena.needs import turn as need_turn
from athena.spend import Budget, SpendRefused

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine

#: The person's words about one question, at most: a few sentences.
SAY_MAX = 600

SAY_FRAME = (
    "You are Athena. While you plan a person's need with them you asked them a question, and they wrote "
    "something about it. Answer them in one or two short sentences, about this question alone: what you "
    "take from their words, or the answer to what they asked. No list, no table, no markdown.\n"
    "When their words change what the question should offer (an option missing, a figure they gave, a "
    "choice that no longer fits), write after your sentences, on a line of its own, one JSON object and "
    'nothing after it: {"options": [{"id": "...", "label": "...", "note": "...", "approach": "usual", '
    '"cost": 0, "currency": "EUR"}], "resolved": "..."}\n'
    "options: the question's options as they should now stand, {min} to {max}, the usual practice for "
    "their place or culture and an economic variant among them where the choice has a cost; keep an "
    "option's id and words when it stays. note: what choosing it means, in a few words. approach, where it "
    "fits: usual, economic or special. cost and currency only for a choice that has a cost. resolved: the "
    "id of the option their words settle, only when they settle it; leave options out when only that "
    "changes. With nothing to change, write no JSON."
)


def _question(ask: ShapeAsk) -> str:
    lines = [ask["ask"]]
    if ask.get("why"):
        lines.append(f"Why you asked: {ask['why']}")
    lines.append("Its options now:")
    for o in ask["options"]:
        note = f" ({o['note']})" if o.get("note") else ""
        lines.append(f"- {o['id']}: {o['label']}{note}")
    return "\n".join(lines)


def messages_for(daemon: Daemon, space_id: str, ask: ShapeAsk, text: str) -> list[dict[str, Any]]:
    from athena.needs import threads

    _, options_max = need_turn.caps(daemon)
    system = SAY_FRAME.replace("{min}", str(offers.OPTIONS_MIN)).replace("{max}", str(options_max))
    for said in (person.line(daemon.settings), language.reply_lines(language.of(daemon.settings))):
        if said is not None:  # whom she talks with (ADR 0110), and in which language
            system += "\n\n" + said
    asked = [
        "## The need, as said so far\n" + threads.quoted(daemon, space_id),
        "## The question\n" + _question(ask),
        "## Their words about it\n" + text,
    ]
    return [{"role": "system", "content": system}, {"role": "user", "content": "\n\n".join(asked)}]


class Words:
    """Her words as they stream, held back from where a JSON object begins: a line that opens with `{` or
    a fence. Measured on no model yet: a reply that writes the object mid-line streams it, and only the
    words before it are kept."""

    def __init__(self) -> None:
        self.text = ""
        self.sent = 0
        self.cut: int | None = None

    def feed(self, delta: str) -> str:
        self.text += delta
        if self.cut is not None:
            return ""
        start = 0
        upto = len(self.text)
        while True:
            end = self.text.find("\n", start)
            head = self.text[start : len(self.text) if end < 0 else end].lstrip()
            if head.startswith(("{", "`")):
                self.cut = start
                upto = start
                break
            if end < 0:
                upto = start if not head else len(self.text)
                break
            start = end + 1
        out = self.text[self.sent : upto]
        self.sent = max(self.sent, upto)
        return out

    def rest(self) -> str:
        """What was held back and is words after all (no JSON followed)."""
        if self.cut is not None:
            return ""
        out = self.text[self.sent :]
        self.sent = len(self.text)
        return out

    def said(self) -> str:
        return (self.text if self.cut is None else self.text[: self.cut]).strip()

    def changes(self) -> dict[str, Any] | None:
        from athena.needs import threads

        return threads.json_of(self.text[self.cut :]) if self.cut is not None else None


def changed(
    ask: ShapeAsk, raw: dict[str, Any] | None, options_max: int
) -> tuple[ShapeAsk, dict[str, str]] | None:
    """The question as her reply changes it, with what a picture of each new visual option shows; None when
    it does not change it. Its words and id stay: only its options and whether it is settled change."""
    if raw is None:
        return None
    out: ShapeAsk = dict(ask)  # type: ignore[assignment]
    drawn: dict[str, str] = {}
    if "options" in raw:
        options, drawn = offers.options_of(raw.get("options"), options_max)
        if len(options) >= offers.OPTIONS_MIN:
            out["options"] = options
            out.pop("resolved", None)
    settled = raw.get("resolved")
    if isinstance(settled, str) and any(o["id"] == settled for o in out["options"]):
        out["resolved"] = settled
    return None if out == ask else (out, drawn)


def _engine_call(engine: Engine, messages: list[dict[str, Any]]) -> Iterator[Any]:
    """One call with no tools: the engine's plain call, or for the scripted engine its echo (its plain
    call holds only captured plays)."""
    from athena.engine.scripted import ScriptedEngine
    from athena.needs import threads

    plain = None if isinstance(engine, ScriptedEngine) else threads.plain_of(engine)
    return plain(messages) if plain is not None else engine.complete(messages, [])


def _find(daemon: Daemon, space_id: str, ask_id: str) -> ShapeAsk:
    for ask in need_turn.newest_asks(daemon, space_id):
        if ask["id"] == ask_id:
            if ask.get("kind") == "keep":
                raise ApiError("bad_request", "the keep question is answered by keeping, not in words")
            return ask
    raise ApiError("unknown_ref", "that question is not on the panel now")


def say(daemon: Daemon, engine: Engine, space_id: str, ask_id: str, text: str) -> Iterator[dict[str, Any]]:
    """The person's words about the ask `ask_id`: the NDJSON events of a turn (TurnEvent), her short
    reply, and a `shape` event when the ask changed. Checks now (so the route can answer a 4xx); streams
    when iterated."""
    need_life.require(daemon, space_id)
    words = " ".join(text.split()) if isinstance(text, str) else ""
    if not words:
        raise ApiError("bad_request", "say something about the question")
    if len(words) > SAY_MAX:
        raise ApiError("bad_request", f"at most {SAY_MAX} characters about one question")
    ask = _find(daemon, space_id, ask_id)
    return regions.stamp(_said(daemon, engine, space_id, ask, words))


def _said(
    daemon: Daemon, engine: Engine, space_id: str, ask: ShapeAsk, text: str
) -> Generator[dict[str, Any]]:
    with daemon.busy.turn(space_id), daemon.busy.chat(space_id, text):
        need_life.touch(daemon, space_id)  # talked to: its expiry starts again
        turn_id = mint("turn_")
        began = time.monotonic()
        yield {"type": "start", "turn_id": turn_id, "engine": engine.id, "simulated": engine.simulated}
        messages = messages_for(daemon, space_id, ask, text)
        words = Words()
        try:
            with daemon.spend.held(
                engine, space_id, messages, [], Budget(space_id), surface="turn", tag="ask"
            ) as hold:
                for item in hold.watch(_engine_call(engine, messages)):
                    if isinstance(item, TextDelta) and (out := words.feed(item.text)):
                        yield {"type": "text", "delta": out}
            if out := words.rest():
                yield {"type": "text", "delta": out}
        except (EngineError, SpendRefused) as e:
            yield {"type": "error", "error": "engine_unavailable", "reason": e.reason}
            return
        _, options_max = need_turn.caps(daemon)
        found = changed(ask, words.changes(), options_max)
        reply = words.said()
        parts: list[TurnPart] = [
            {"kind": "tool", "name": need_turn.THREAD, "label": ask["ask"], "class": "auto"},
            {"kind": "text", "text": reply},
        ]
        shape: dict[str, Any] | None = None
        if found is not None:
            now, drawn = found
            [now] = need_turn.pictured(
                daemon, space_id, offers.Shaped([now], {(now["id"], o): p for o, p in drawn.items()})
            )
            asks = [now if a["id"] == ask["id"] else a for a in need_turn.newest_asks(daemon, space_id)]
            asks = need_turn.closing(daemon, space_id, asks)  # the last scope settled: keeping is asked
            shape = {"type": "shape", "asks": asks}
            parts.append({"kind": "shape", "asks": asks})
            yield shape
        cost = hold.cost_usd
        daemon.conversation.append(space_id, "person", text)  # kept with her reply, or not at all
        daemon.conversation.append(
            space_id,
            "athena",
            reply,
            parts=parts,
            cost_usd=cost,
            duration_ms=int((time.monotonic() - began) * 1000),
        )
        daemon.events.publish({"type": "turn_done", "space_id": space_id, "turn_id": turn_id})
        done: dict[str, Any] = {"type": "done", "waiting": False}
        if cost is not None:
            done["cost_usd"] = cost
        yield done


def routes(daemon: Daemon) -> list[BaseRoute]:
    """POST /spaces/{id}/asks/{ask_id}/say: NDJSON, driven off its request as a chat turn is (ADR NEXT-f)."""
    from athena import engine as engine_mod
    from athena import routes_turn  # its TRANSPORT, which tests set
    from athena.keys import KeyStore

    keys = KeyStore(daemon.data_dir)

    async def ask_say(request: Request) -> Response:
        try:
            data = await request.json()
        except ValueError:
            data = None
        if not isinstance(data, dict) or not isinstance(data.get("text"), str):
            raise ApiError("bad_request", "send the words as text")
        space_id = request.path_params["id"]
        try:  # the need's own engine when it has one (ADR 0032 as amended)
            engine = engine_mod.for_daemon(daemon, keys, space_id=space_id, transport=routes_turn.TRANSPORT)
        except EngineError as e:
            raise ApiError("engine_unavailable", e.reason) from e
        events = await run_in_threadpool(
            say, daemon, engine, space_id, request.path_params["ask_id"], data["text"]
        )
        first = next(events)
        turn = daemon.turns.drive(first, events)

        async def lines() -> AsyncGenerator[bytes]:
            async with aclosing(turn.heard()) as heard:
                async for event in heard:
                    yield (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")

        return StreamingResponse(lines(), media_type="application/x-ndjson")

    return [Route(ROUTES["space_ask_say"], ask_say, methods=["POST"])]
