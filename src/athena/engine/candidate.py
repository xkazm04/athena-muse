"""Trying an engine before it is chosen (ADR 0095): one small writing request, the setup's test call,
with a record of exactly what leaves this computer, said before anything does.

- The request is one message, `TEST_TEXT`, and nothing else of the person's: no instruction from Athena
  (a CLI engine adds its own framing, and the record says which), no tool, no file, no memory. The
  reply is bounded at MAX_TOKENS where the engine takes a bound.
- In the first meeting (ADR 0113) it is the person's own first message in place of `TEST_TEXT`, with one
  fixed instruction (`meeting_words.FIRST`). The record quotes that instruction whole and counts it, and the
  reply is made fit to be read aloud. Every other rule here is the same.
- `preview` builds the record and checks every rule, and sends nothing.
- Every rule a turn has holds: a planned engine, local-only and an address off the manifest refuse it;
  a keyed engine needs a key; a plan engine's program must be on PATH and not signed out (asked again
  now, on this computer).
- A key passed here is used for this call only: it is never stored, logged or answered. It lives in the
  engine built for the call, which is closed after it.
- The call goes through the spend hold like any other (surface `probe`, tag `candidate`), so a cap
  refuses it before anything is sent, and its ledger row carries what it cost (est.). Nothing is chosen.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx

from athena import meeting_words
from athena.codes import Said, said, sentence
from athena.contracts import CandidateProbe, EngineId, ProbeSent
from athena.engine import (
    KEYED,
    LABELS,
    NO_KEYS,
    NO_PASS,
    NOT_HERE,
    NOT_INSTALLED,
    PLANNED,
    PROGRAMS,
    PROVIDER_NAMES,
    Engine,
    EngineError,
    TextDelta,
    _base_url,
    _construct,
    _refusal,
    cli,
    engine_model,
    key_locked,
    leaves_device,
    runnable,
    runs_elsewhere,
    sign_in,
)
from athena.engine.cli import Runner
from athena.engine.manifest import manifest
from athena.engine.oplines import transcript
from athena.engine.prices import estimate
from athena.keys import KeyStore
from athena.spend import CHARS_PER_TOKEN, Hold, Spend, SpendRefused, money

#: The setup's writing test: nothing in it is the person's.
TEST_TEXT = (
    "Summarise this note in one sentence:\n"
    '"The team agreed to move the review to Thursday so the new build can be tested first. '
    'Nothing else changes."'
)
#: The reply's bound, where the engine takes one: room for a model that thinks before a sentence.
MAX_TOKENS = 2048
#: How much of the reply the answer carries.
REPLY_SHOWN = 600
NOT_SENT = said("engines.sent.never")
#: The instruction Claude Code is given when a call has none of its own (`ClaudeCodeEngine._call`).
CLAUDE_CODE_SYSTEM = "You are Athena."
#: What stops a first message that came back without a word: nothing was said, so nothing was tried.
NO_WORDS = "It answered without a word"


def messages(first: str | None = None) -> list[dict[str, Any]]:
    """The test sentence alone, or the person's `first` message with the instruction that goes with it."""
    if first is None:
        return [{"role": "user", "content": TEST_TEXT}]
    return [{"role": "system", "content": meeting_words.FIRST}, {"role": "user", "content": first}]


def _host(engine_id: EngineId) -> str:
    address = _base_url(engine_id)
    if address is None:
        return ""
    parts = urlsplit(address[0])
    return parts.netloc or address[0]


def _to(engine_id: EngineId) -> Said:
    if engine_id == "scripted":
        return said("engines.sent.to.nowhere")
    if engine_id == "local":
        return said("engines.sent.to.local", host=_host(engine_id))
    if engine_id == "athena_trial":
        return said("engines.sent.to.trial")
    company = manifest(engine_id).provider.split(", through ")[0]  # "Anthropic, through Claude Code"
    if engine_id in PROGRAMS:
        return said("engines.sent.to.program", company=company, program=LABELS[engine_id])
    return said("engines.sent.to.key", company=company, host=_host(engine_id))


def _credential(engine_id: EngineId, keys: KeyStore, typed: bool) -> Said:
    if engine_id in KEYED:
        provider = KEYED[engine_id]
        name = PROVIDER_NAMES[provider]
        if typed:
            return said("engines.sent.credential.typed", company=name)
        if keys.source(provider) == "env":
            return said("engines.sent.credential.env", company=name)
        return said("engines.sent.credential.kept", company=name)
    if engine_id in PROGRAMS:
        return said("engines.sent.credential.program", program=LABELS[engine_id])
    if engine_id == "athena_trial":
        return said("engines.sent.credential.trial")
    return said("engines.sent.credential.none")


def _text_and_framing(engine_id: EngineId, model: str, first: str | None) -> tuple[str, Said]:
    words = TEST_TEXT if first is None else first
    if engine_id == "scripted":
        return words, said("engines.sent.with.nothing")
    if engine_id == "claude_code":
        told = CLAUDE_CODE_SYSTEM if first is None else meeting_words.FIRST
        return (
            transcript(messages(first), include_system=False),
            said("engines.sent.with.claude_code", model=model, told=told),
        )
    if engine_id in PROGRAMS:
        program = LABELS[engine_id]
        return (
            transcript(messages(first), include_system=False),
            said("engines.sent.with.program", program=program, model=model)
            if first is None
            else said(
                "engines.sent.with.program.told", program=program, model=model, told=meeting_words.FIRST
            ),
        )
    if first is None:
        return words, said("engines.sent.with.message", model=model, tokens=MAX_TOKENS)
    told = meeting_words.FIRST
    return words, said("engines.sent.with.message.told", model=model, tokens=MAX_TOKENS, told=told)


def _cost(
    engine_id: EngineId, model: str, tokens: int, counted: float | None = None
) -> tuple[Said, float | None]:
    """The call's cost in words and as a figure, est.: its bound before the call, what it counted after
    (`counted`)."""
    m = manifest(engine_id)
    if m.billing == "plan":
        return said("engines.sent.cost.plan"), None
    if m.billing == "none":
        return said("engines.sent.cost.none"), None
    gift = m.billing == "gift"
    if counted is not None:
        code = "engines.sent.cost.gift_counted" if gift else "engines.sent.cost.counted"
        return said(code, sum=money(counted)), counted
    bound = estimate(model, tokens, MAX_TOKENS)
    if bound is None:
        return said("engines.sent.cost.unpriced", model=model), None
    return said("engines.sent.cost.gift" if gift else "engines.sent.cost.most", sum=money(bound)), bound


def record(
    engine_id: EngineId, model: str, keys: KeyStore, *, typed: bool, first: str | None = None
) -> ProbeSent:
    """What the call sends, or would, before anything is sent."""
    text, framing = _text_and_framing(engine_id, model, first)
    characters = len(text) + (len(meeting_words.FIRST) if first is not None else 0)
    tokens = math.ceil(characters / CHARS_PER_TOKEN)
    cost, figure = _cost(engine_id, model, tokens)
    to, credential = _to(engine_id), _credential(engine_id, keys, typed)
    sent: ProbeSent = {
        "to": to.text,
        "to_code": to.code,
        "credential": credential.text,
        "credential_code": credential.code,
        "text": text,
        "framing": framing.text,
        "framing_code": framing.code,
        "characters": characters,
        "tokens": tokens,
        "cost": cost.text,
        "cost_code": cost.code,
        "not_sent": NOT_SENT.text,
        "not_sent_code": NOT_SENT.code,
        "left": False,
    }
    if figure is not None:
        sent["cost_usd"] = round(figure, 6)
    if engine_id == "athena_trial":
        kept = said("engines.sent.kept.trial")
        sent["kept"], sent["kept_code"] = kept.text, kept.code
    return sent


def _refused(engine_id: EngineId, keys: KeyStore, *, typed: bool, local_only: bool) -> str | None:
    """The rule that stops the call before anything is sent, in plain words; None when none does."""
    if engine_id in PLANNED:
        return PLANNED[engine_id]
    refused = _refusal(engine_id, local_only=local_only)
    if refused is not None:
        return refused
    if engine_id in KEYED and not typed:
        locked = key_locked(engine_id, keys)
        if locked is not None:
            return locked
        if keys.get(KEYED[engine_id]) is None:
            return f"{NO_KEYS[engine_id]}, or type one here to try it first"
    if engine_id in PROGRAMS and cli.which(PROGRAMS[engine_id]) is None:
        return NOT_INSTALLED[engine_id]
    if engine_id == "athena_trial" and not runnable(engine_id, keys):
        return NO_PASS
    return None


def try_engine(
    engine_id: EngineId,
    keys: KeyStore,
    spend: Spend,
    *,
    model: str = "",
    key: str | None = None,
    first: str | None = None,
    preview: bool = False,
    local_only: bool = False,
    transport: httpx.BaseTransport | None = None,
    runner: Runner | None = None,
    claude_folder: Path | None = None,
) -> CandidateProbe:
    """The test call, or with `preview` its record only; with `first` it carries the person's own first
    message. Claude Code runs on the account in use (`claude_folder`, ADR 0072), as every other call does.
    Never raises for the engine: what stopped it is the answer's `error`."""
    cli.look_again()
    chosen = model.strip() or engine_model(engine_id)
    typed = key is not None
    answer: CandidateProbe = {
        "ok": False,
        "engine": engine_id,
        "model": chosen,
        "sent": record(engine_id, chosen, keys, typed=typed, first=first),
    }
    why = _refused(engine_id, keys, typed=typed, local_only=local_only)
    if why is None and engine_id == "local" and runs_elsewhere(chosen):
        why = NOT_HERE
    if why is None and engine_id in PROGRAMS:
        program = cli.which(PROGRAMS[engine_id])
        if program is not None:  # asked again now: a person may have just signed in
            found = sign_in.read(engine_id, program, folder=claude_folder)
            if claude_folder is None:  # what is kept is said of the computer's own sign-in
                sign_in.remember(engine_id, program, found)
            answer["sign_in"] = found.state
            if found.reason is not None:
                answer["sign_in_reason"] = found.reason
            if found.state == "signed_out":
                why = found.reason
    if why is not None:
        return _failed(answer, why)
    if preview:
        answer["ok"] = True
        return answer
    return _call(
        answer,
        engine_id,
        keys,
        spend,
        key=key,
        first=first,
        transport=transport,
        runner=runner,
        claude_folder=claude_folder,
    )


def _call(
    answer: CandidateProbe,
    engine_id: EngineId,
    keys: KeyStore,
    spend: Spend,
    *,
    key: str | None,
    first: str | None,
    transport: httpx.BaseTransport | None,
    runner: Runner | None,
    claude_folder: Path | None,
) -> CandidateProbe:
    from athena.engine.scripted import ScriptedEngine

    engine: Engine
    try:
        engine = (
            ScriptedEngine()
            if engine_id == "scripted"
            else _construct(
                engine_id,
                keys,
                answer.get("model", ""),
                key=key,
                transport=transport,
                runner=runner,
                claude_folder=claude_folder,
            )
        )
    except EngineError as e:
        return _failed(answer, e.reason, e)
    bound_reply(engine)
    answer["model"] = engine.model
    sent = answer["sent"]
    asked = messages(first)
    parts: list[str] = []
    hold: Hold | None = None
    try:
        with spend.held(engine, "", asked, [], surface="probe", tag="candidate") as hold:
            sent["left"] = leaves_device(engine_id)
            for chunk in hold.watch(engine.complete(asked, [])):
                if isinstance(chunk, TextDelta):
                    parts.append(chunk.text)
    except SpendRefused as e:  # refused before anything was sent
        return _failed(answer, e.reason, e)
    except EngineError as e:
        _settled(answer, hold)
        return _failed(answer, e.reason, e)
    finally:
        close = getattr(engine, "close", None)
        if callable(close):
            close()
    _settled(answer, hold)
    reply = "".join(parts).strip()
    if first is not None:
        reply = meeting_words.aloud(reply)
        if not reply:
            return _failed(answer, NO_WORDS)
    answer["ok"] = True
    answer["reply"] = reply if len(reply) <= REPLY_SHOWN else reply[: REPLY_SHOWN - 1].rstrip() + "…"
    return answer


def _failed(answer: CandidateProbe, why: str, stop: Exception | None = None) -> CandidateProbe:
    """What stopped it, with the code of its words where they have one."""
    answer["error"] = why
    if (code := getattr(stop, "code", None) or sentence(why)) is not None:
        answer["error_code"] = code
    return answer


def bound_reply(engine: Engine) -> None:
    """Bounds the reply of an engine built for one small call, where the engine takes a bound."""
    from athena.engine.claude_api import ClaudeApiEngine
    from athena.engine.meta import ChatEngine
    from athena.engine.openai_api import OpenAiEngine

    if isinstance(engine, ChatEngine | ClaudeApiEngine | OpenAiEngine):
        engine.max_tokens = MAX_TOKENS


def _settled(answer: CandidateProbe, hold: Hold | None) -> None:
    """The call's latency and what it counted, from its ledger row."""
    if hold is None:
        return
    if hold.row is not None:
        answer["latency_ms"] = int(hold.row["latency_ms"])
    sent = answer["sent"]
    counted = hold.cost_usd
    if counted is not None:
        cost, figure = _cost(answer["engine"], answer.get("model", ""), sent["tokens"], counted)
        sent["cost"], sent["cost_code"] = cost.text, cost.code
        if figure is not None:
            sent["cost_usd"] = round(figure, 6)
    elif manifest(answer["engine"]).billing in ("own_key", "gift") and hold.reached:
        cost = said("engines.sent.cost.uncounted")
        sent["cost"], sent["cost_code"] = cost.text, cost.code
        sent.pop("cost_usd", None)
