"""One model call with no tools, on the ledger, and reading JSON out of its answer.

What every step that asks a model once shares: the call held under the project's spending limits (ADR 0043,
ADR 0062), the values in its answer, where an answer stops being JSON, and the last answers that could not
be used, kept on disk.
"""

from __future__ import annotations

import copy
import json
import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal, cast

from athena.contracts import EngineId, Surface
from athena.engine import Engine, EngineError, TextDelta
from athena.engine import athena_trial as trial
from athena.engine.cli import CallLimits, call_limits, check_stopped
from athena.spend import Budget, SpendRefused

log = logging.getLogger(__name__)

#: The two parts a page of her own is made by, on each engine they were measured on: one puts in the records,
#: the larger one reads, and writes and mends the page's code (`page_model`, `page_mender`). Any other engine
#: does both with the project's own model.
WRITER: dict[EngineId, str] = {
    "claude_code": "sonnet",
    "claude_api": "claude-sonnet-5-6",
    "athena_trial": trial.TALK,
}
READER: dict[EngineId, str] = {
    "claude_code": "opus",
    "claude_api": "claude-opus-5-6",
    "athena_trial": trial.PAGES,
}
#: An engine's own smaller model, for `reply_outline_model` / `reply_build_model` "small" and for tidying her
#: memory. An engine not named here has none, and the call runs on the engine's own model.
SMALL: dict[EngineId, str] = {
    "claude_code": "haiku",
    "claude_api": "claude-haiku-5-5",
    "athena_trial": trial.SMALL,
    "scripted": "scripted",
}
#: Who a step asks; `same` is the project's own model.
if TYPE_CHECKING:
    from athena.app import Daemon

Part = Literal["writer", "reader", "same"]

_FENCE = re.compile(r"```[a-zA-Z]*\s*\n(.*?)```", re.S)


@dataclass(frozen=True)
class Called:
    """One ledgered model call as it ended: the text, the usage it reported (None when none), its cost
    (est. at list prices, or the engine's own figure; None when unpriced) and how long it took."""

    text: str
    input_tokens: int | None
    output_tokens: int | None
    cost_usd: float | None
    latency_ms: int


def call_model(
    daemon: Daemon,
    engine: Engine,
    space_id: str,
    messages: list[dict[str, Any]],
    surface: Surface = "design",
    tag: str | None = None,
) -> str:
    """One model call with no tools, ledgered on `surface` with `tag` when
    given (what the call was for within its surface); answers the text. Raises EngineError (after
    ledgering it) when the call fails, and before calling when the project's spending limits refuse it
    (ADR 0043: the call is a turn of its own)."""
    return call_measured(daemon, engine, space_id, messages, surface, tag).text


def call_measured(
    daemon: Daemon,
    engine: Engine,
    space_id: str,
    messages: list[dict[str, Any]],
    surface: Surface = "design",
    tag: str | None = None,
    budget: Budget | None = None,
) -> Called:
    """`call_model`, answering what the call cost and how long it took as well as its text. `budget`: the
    turn it is a call of, whose limit it is then held to (None: a turn of its own)."""
    check_stopped()  # a Stop pressed between calls (a repair round) starts no new one
    parts: list[str] = []
    try:
        # Leaving the hold writes the call's ledger row, failed or not (ADR 0062); an EngineError
        # goes on to the caller after it.
        with daemon.spend.held(engine, space_id, messages, [], budget, surface=surface, tag=tag) as hold:
            for chunk in hold.watch(engine.complete(messages, [])):
                if isinstance(chunk, TextDelta):
                    parts.append(chunk.text)
    except SpendRefused as e:
        raise EngineError(e.reason) from None
    # An engine that cannot be killed mid-call (the Muse API over HTTP) finishes its call after a Stop;
    # its answer is not used, so the step ends as stopped all the same.
    check_stopped()
    usage, row = hold.usage, hold.row
    return Called(
        text="".join(parts),
        input_tokens=usage.input_tokens if usage else None,
        output_tokens=usage.output_tokens if usage else None,
        cost_usd=hold.cost_usd,
        latency_ms=row["latency_ms"] if row is not None else 0,
    )


def on_part(engine: Engine, part: Part) -> Engine:
    """The engine as that part runs on it: a copy on the part's model, or itself where it has none."""
    model = {"writer": WRITER, "reader": READER}.get(part, {}).get(engine.id)
    if model is None or model == engine.model:
        return engine
    other = copy.copy(engine)
    other.model = model
    return other


def smaller(engine: Engine) -> Engine:
    """The engine on its own smaller model: a copy, or itself where it has none (which is logged)."""
    small = SMALL.get(engine.id)
    if small is None:
        log.info("%s has no smaller model; the call runs on %s", engine.id, engine.model)
        return engine
    if small == engine.model:
        return engine
    other = copy.copy(engine)
    other.model = small
    return other


@dataclass(frozen=True)
class Call:
    """What a step of making a page asks its models with. Whoever runs the steps makes it once and hands it
    to each, so that no step looks for an engine, a limit or a Stop by itself."""

    daemon: Daemon
    space_id: str
    engine: Engine
    budget: Budget
    #: What ends each of its calls: the clock (`page_call_s`) and the person's Stop (`limits.cancel`).
    limits: CallLimits

    def ask(self, part: Part, system: str, prompt: str, surface: Surface, tag: str | None = None) -> Called:
        """One call with no tools, on the ledger under `surface`. Raises EngineError as `call_measured`."""
        messages = [{"role": "system", "content": system}, {"role": "user", "content": prompt}]
        with call_limits(self.limits):
            return call_measured(
                self.daemon,
                on_part(self.engine, part),
                self.space_id,
                messages,
                surface,
                tag,
                self.budget,
            )


def _holds(values: list[Any], key: str) -> bool:
    return any(isinstance(v, dict) and key in v for v in values)


def json_values(text: str, key: str | None = None) -> list[Any]:
    """The JSON values in a model's answer: the whole answer, else each fenced block, else each value
    found by scanning from every `{` or `[`. An answer with none answers [].

    With `key`: fenced blocks none of which holds `key` do not hide the rest of the answer; the whole
    text is scanned too, after them (measured: a fenced snippet hid the real answer outside the fence)."""
    text = text.strip()
    try:
        return [json.loads(text)]
    except ValueError:
        pass
    shut = closed(text)
    if shut is not None:
        try:
            return [json.loads(shut)]
        except ValueError:
            pass
    out: list[Any] = []
    for block in _FENCE.findall(text):
        try:
            out.append(json.loads(block))
        except ValueError:
            continue
    if out and (key is None or _holds(out, key)):
        return out
    decoder = json.JSONDecoder()
    i = 0
    while i < len(text):
        if text[i] in "{[":
            try:
                value, end = decoder.raw_decode(text, i)
            except ValueError:
                i += 1
                continue
            out.append(value)
            i = end
        else:
            i += 1
    return out


def closed(text: str) -> str | None:
    """`text` with the brackets it leaves open closed at the end, or None when nothing is left open (or
    it ends inside a string). Measured: one engine's long answer was whole but one `}` short, three
    times running; the caller still checks what this yields, so a cut answer still fails."""
    stack: list[str] = []
    in_string = escaped = False
    for ch in text:
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
        elif ch == '"':
            in_string = True
        elif ch in "{[":
            stack.append("}" if ch == "{" else "]")
        elif ch in "}]" and (not stack or stack.pop() != ch):
            return None
    if in_string or not stack or not text.lstrip().startswith(("{", "[")):
        return None
    return text + "".join(reversed(stack))


def json_error(text: str) -> str | None:
    """Where the answer stops being JSON, in a developer's words (for the repair message only)."""
    body = text.strip()
    start = min((i for i in (body.find("{"), body.find("[")) if i >= 0), default=-1)
    if start < 0:
        return "there is no JSON object in the answer"
    try:
        json.loads(body[start:])
    except json.JSONDecodeError as e:
        # The text around the break, so the model sees where (measured: one engine closed a bracket too
        # early mid-answer, three times, when told only to count its brackets).
        near = body[start:][max(0, e.pos - 80) : e.pos + 40]
        return f"the JSON breaks at character {e.pos}: {e.msg}, just before >>{near}<<"
    except ValueError as e:
        return f"the JSON breaks: {e}"
    return None


def first_object(text: str, key: str) -> dict[str, Any] | list[Any] | None:
    """The first object in the answer that has `key`, else the first bare list; None when neither."""
    values = json_values(text, key)
    for v in values:
        if isinstance(v, dict) and key in v:
            return cast("dict[str, Any]", v)
    for v in values:
        if isinstance(v, list):
            return v
    return None


#: An unusable answer is kept as `failed-<n>.txt` in the folder it was asked for, the newest FAILED_KEPT
#: of them, so an answer that could not be read is never lost (measured: twice in the parity runs).
FAILED_KEPT = 3
_FAILED = re.compile(r"failed-(\d+)\.txt")


def keep_failed(folder: Path, answer: str) -> Path:
    """Writes the raw answer to the next `failed-<n>.txt`; drops all but the newest FAILED_KEPT."""
    folder.mkdir(parents=True, exist_ok=True)
    kept = sorted(
        (int(m.group(1)), p) for p in folder.iterdir() if (m := _FAILED.fullmatch(p.name)) is not None
    )
    n = kept[-1][0] + 1 if kept else 1
    path = folder / f"failed-{n}.txt"
    path.write_text(answer, encoding="utf-8")
    for _, old in kept[: max(0, len(kept) + 1 - FAILED_KEPT)]:
        old.unlink(missing_ok=True)
    return path
