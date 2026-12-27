"""Trying an engine before it is chosen (ADR 0095): one small writing request, the setup's test call,
with a record of exactly what leaves this computer, said before anything does.

- The request is one message, `TEST_TEXT`, and nothing else of the person's: no instruction from Athena
  (a CLI engine adds its own framing, and the record says which), no tool, no file, no memory. The
  reply is bounded at MAX_TOKENS where the engine takes a bound.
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
from typing import Any
from urllib.parse import urlsplit

import httpx

from athena.contracts import CandidateProbe, EngineId, ProbeSent
from athena.engine import (
    KEYED,
    LABELS,
    NO_KEYS,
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
NOT_SENT = "Your files, contacts, memories, other conversations and keys"
#: The instruction Claude Code is given when a call has none of its own (`ClaudeCodeEngine._call`).
CLAUDE_CODE_SYSTEM = "You are Athena."


def messages() -> list[dict[str, Any]]:
    return [{"role": "user", "content": TEST_TEXT}]


def _host(engine_id: EngineId) -> str:
    address = _base_url(engine_id)
    if address is None:
        return ""
    parts = urlsplit(address[0])
    return parts.netloc or address[0]


def _to(engine_id: EngineId) -> str:
    m = manifest(engine_id)
    if engine_id == "scripted":
        return "Nowhere: the simulated engine answers on this computer"
    if engine_id == "local":
        return f"The local model server on this computer ({_host(engine_id)})"
    if engine_id in PROGRAMS:
        return f"{m.provider} on this computer"  # "Anthropic, through Claude Code"
    return f"{m.provider} ({_host(engine_id)})"


def _credential(engine_id: EngineId, keys: KeyStore, typed: bool) -> str:
    if engine_id in KEYED:
        provider = KEYED[engine_id]
        name = PROVIDER_NAMES[provider]
        if typed:
            return f"The {name} key typed here, for this call only: it is not stored"
        if keys.source(provider) == "env":
            return f"The {name} key in this computer's environment"
        return f"Your {name} key from the key store"
    if engine_id in PROGRAMS:
        return f"{LABELS[engine_id]}'s own sign-in on this computer; Athena never reads it"
    return "None"


def _text_and_framing(engine_id: EngineId, model: str) -> tuple[str, str]:
    if engine_id == "scripted":
        return TEST_TEXT, "Nothing leaves: the simulated engine answers here, and labels its reply so."
    if engine_id == "claude_code":
        return (
            transcript(messages(), include_system=False),
            f'Claude Code sends it to {model} with the instruction "{CLAUDE_CODE_SYSTEM}", '
            "Athena's note that the account and the computer are not the person's, and its own request "
            "framing, which names the "
            "signed-in account's email address, this folder and the system; every tool is off.",
        )
    if engine_id in PROGRAMS:
        return (
            transcript(messages(), include_system=False),
            f"{LABELS[engine_id]} sends it to {model} with its own request framing; every tool is off.",
        )
    return (
        TEST_TEXT,
        f"As one message to {model}, with a reply bound of {MAX_TOKENS:,} tokens: no instruction from "
        "Athena, no tool, nothing else.",
    )


def _cost(
    engine_id: EngineId, model: str, tokens: int, counted: float | None = None
) -> tuple[str, float | None]:
    """The call's cost in words and as a figure, est.: its bound before the call, what it counted after
    (`counted`)."""
    m = manifest(engine_id)
    if m.billing == "plan":
        return "est. $0, inside your plan", None
    if m.billing != "own_key":
        return "Nothing: it runs on this computer", None
    if counted is not None:
        return f"est. {money(counted)}", counted
    bound = estimate(model, tokens, MAX_TOKENS)
    if bound is None:
        return f"Unpriced: Athena has no list price for {model}, so it is not estimated", None
    return f"At most est. {money(bound)}", bound


def record(engine_id: EngineId, model: str, keys: KeyStore, *, typed: bool) -> ProbeSent:
    """What the call sends, or would, before anything is sent."""
    text, framing = _text_and_framing(engine_id, model)
    tokens = math.ceil(len(text) / CHARS_PER_TOKEN)
    words, figure = _cost(engine_id, model, tokens)
    sent: ProbeSent = {
        "to": _to(engine_id),
        "credential": _credential(engine_id, keys, typed),
        "text": text,
        "framing": framing,
        "characters": len(text),
        "tokens": tokens,
        "cost": words,
        "not_sent": NOT_SENT,
        "left": False,
    }
    if figure is not None:
        sent["cost_usd"] = round(figure, 6)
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
    return None


def try_engine(
    engine_id: EngineId,
    keys: KeyStore,
    spend: Spend,
    *,
    model: str = "",
    key: str | None = None,
    preview: bool = False,
    local_only: bool = False,
    transport: httpx.BaseTransport | None = None,
    runner: Runner | None = None,
) -> CandidateProbe:
    """The test call, or with `preview` its record only. Never raises for the engine: what stopped it
    is the answer's `error`."""
    cli.look_again()
    chosen = model.strip() or engine_model(engine_id)
    typed = key is not None
    answer: CandidateProbe = {
        "ok": False,
        "engine": engine_id,
        "model": chosen,
        "sent": record(engine_id, chosen, keys, typed=typed),
    }
    why = _refused(engine_id, keys, typed=typed, local_only=local_only)
    if why is None and engine_id == "local" and runs_elsewhere(chosen):
        why = NOT_HERE
    if why is None and engine_id in PROGRAMS:
        program = cli.which(PROGRAMS[engine_id])
        if program is not None:  # asked again now: a person may have just signed in
            found = sign_in.read(engine_id, program)
            sign_in.remember(engine_id, program, found)
            answer["sign_in"] = found.state
            if found.reason is not None:
                answer["sign_in_reason"] = found.reason
            if found.state == "signed_out":
                why = found.reason
    if why is not None:
        answer["error"] = why
        return answer
    if preview:
        answer["ok"] = True
        return answer
    return _call(answer, engine_id, keys, spend, key=key, transport=transport, runner=runner)


def _call(
    answer: CandidateProbe,
    engine_id: EngineId,
    keys: KeyStore,
    spend: Spend,
    *,
    key: str | None,
    transport: httpx.BaseTransport | None,
    runner: Runner | None,
) -> CandidateProbe:
    from athena.engine.claude_api import ClaudeApiEngine
    from athena.engine.meta import ChatEngine
    from athena.engine.openai_api import OpenAiEngine
    from athena.engine.scripted import ScriptedEngine

    engine: Engine
    try:
        engine = (
            ScriptedEngine()
            if engine_id == "scripted"
            else _construct(
                engine_id, keys, answer.get("model", ""), key=key, transport=transport, runner=runner
            )
        )
    except EngineError as e:
        answer["error"] = e.reason
        return answer
    if isinstance(engine, ChatEngine | ClaudeApiEngine | OpenAiEngine):
        engine.max_tokens = MAX_TOKENS  # this engine only, built for this call
    answer["model"] = engine.model
    sent = answer["sent"]
    parts: list[str] = []
    hold: Hold | None = None
    try:
        with spend.held(engine, "", messages(), [], surface="probe", tag="candidate") as hold:
            sent["left"] = leaves_device(engine_id)
            for chunk in hold.watch(engine.complete(messages(), [])):
                if isinstance(chunk, TextDelta):
                    parts.append(chunk.text)
    except SpendRefused as e:  # refused before anything was sent
        answer["error"] = e.reason
        return answer
    except EngineError as e:
        answer["error"] = e.reason
        _settled(answer, hold)
        return answer
    finally:
        close = getattr(engine, "close", None)
        if callable(close):
            close()
    answer["ok"] = True
    _settled(answer, hold)
    reply = "".join(parts).strip()
    answer["reply"] = reply if len(reply) <= REPLY_SHOWN else reply[: REPLY_SHOWN - 1].rstrip() + "…"
    return answer


def _settled(answer: CandidateProbe, hold: Hold | None) -> None:
    """The call's latency and what it counted, from its ledger row."""
    if hold is None:
        return
    if hold.row is not None:
        answer["latency_ms"] = int(hold.row["latency_ms"])
    sent = answer["sent"]
    counted = hold.cost_usd
    if counted is not None:
        words, figure = _cost(answer["engine"], answer.get("model", ""), sent["tokens"], counted)
        sent["cost"] = words
        if figure is not None:
            sent["cost_usd"] = round(figure, 6)
    elif manifest(answer["engine"]).billing == "own_key" and hold.reached:
        sent["cost"] = "Unpriced: no cost was counted for this call"
        sent.pop("cost_usd", None)
