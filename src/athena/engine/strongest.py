"""The strongest model of each maker, for a seat that advises (ADR NEXT-co). Nothing here changes what a turn
runs on: that is Settings' choice alone (ADR 0032).

Names go stale within weeks (Codex's strongest changed on 11 December 2026), so they stand in this one file,
in order, with the day they were looked up; the first one the maker really offers is asked, and the person may
name another of the same maker's.

- **Anthropic** cannot be asked through its program, so its own name for the current Opus is used there.
- **OpenAI** is asked: `codex debug models` and `GET /v1/models` list what this person is offered. Neither
  sends a prompt. The answer is kept for a day.
- **Meta** is not asked: the names are its own.
- Not here: xAI, because its program's lockdown has not been measured as Codex's was (ADR 0067), and Google,
  because its terms forbid its program as "a raw model proxy". Neither has an engine in Athena.

Claude Fable is stronger than Opus and is never first: on some plans `claude -p` bills it as extra usage
without asking, while Athena shows a plan's call as costing nothing (`fable_fits`)."""

from __future__ import annotations

import json
import re
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

from athena.contracts import EngineId, KeyProvider
from athena.engine import EngineError
from athena.engine.cli import CallLimits, CliCall, Runner, call_limits, run_cli
from athena.engine.codex import codex_env

#: The day the names below were looked up.
LOOKED_UP = "2026-12-28"
#: Each maker's ways in, the program on the person's plan before their key, with its models, strongest first.
STRONGEST: dict[KeyProvider, tuple[tuple[EngineId, tuple[str, ...]], ...]] = {
    "anthropic": (("claude_code", ("opus",)), ("claude_api", ("claude-opus-5-6",))),
    "openai": (
        ("codex", ("gpt-6.3-astra", "gpt-6.2-sol")),
        ("openai_api", ("gpt-6.3-astra", "gpt-6.2-sol")),
    ),
    "meta": (("muse_code", ("muse-spark-1.3",)), ("muse", ("muse-wonder-1.0",))),
}
#: How hard a program may be asked to think, least first. Codex's `ultra` is left out on purpose: it hands
#: parts of the task to other agents, and a seat is one model alone.
EFFORTS = ("low", "medium", "high", "xhigh", "max")
#: What `claude --help` lists for `--effort` (2.1.358, 2026-12-28), none of them marked experimental.
CLAUDE_EFFORT = "max"
FABLE = "fable"


class Unlisted(EngineError):
    """A program that does not list its models, as older ones do not."""


#: The plans Anthropic names as including Fable (its help page, read 2026-12-27). A team's premium seat has it
#: too, but its sign-in does not say which seat it is, so it counts as not included.
_WITH_FABLE = re.compile(r"(?:claude[ _-]?)?(?:max|ultra)(?![a-z])", re.I)
KEPT_S = 24 * 3600.0
TIMEOUT_S = 30.0
#: Tests replace the program call here; None runs the program.
RUNNER: Runner | None = None

_kept: dict[str, tuple[float, dict[str, str]]] = {}
_lock = threading.Lock()


def forget() -> None:
    """The next look asks the program again ("Check again")."""
    with _lock:
        _kept.clear()


def fable_fits(plan: str | None) -> bool:
    """Whether the plan a sign-in names is known to include Fable. Not known is no."""
    return plan is not None and _WITH_FABLE.match(plan.strip()) is not None


def is_fable(model: str) -> bool:
    return FABLE in model.lower()


def highest(levels: object) -> str:
    """The highest effort of a catalog entry's list that is not marked experimental; "" when it names none."""
    found: set[str] = set()
    for level in levels if isinstance(levels, list) else []:
        if isinstance(level, dict) and "experimental" not in json.dumps(level).lower():
            found.add(str(level.get("effort")))
    return next((e for e in reversed(EFFORTS) if e in found), "")


def _read(catalog: str) -> dict[str, str]:
    try:
        rows: Any = json.loads(catalog)["models"]
    except (ValueError, KeyError, TypeError) as e:
        raise Unlisted("Codex did not list its models: update Codex, or run `codex login` again") from e
    return {
        str(r["slug"]): highest(r.get("supported_reasoning_levels"))
        for r in rows
        if isinstance(r, dict) and r.get("slug") and r.get("visibility") == "list"
    }


def codex_offers(program: str) -> dict[str, str]:
    """What Codex offers this person, each model with its highest effort, asked at most once a day. A look
    that fails is not kept. Raises EngineError."""
    with _lock:
        kept = _kept.get(program)
    if kept is not None and time.monotonic() - kept[0] < KEPT_S:
        return kept[1]
    with (
        tempfile.TemporaryDirectory(prefix="athena-models-") as tmp,
        call_limits(CallLimits(TIMEOUT_S)),
    ):
        said = (RUNNER or run_cli)(CliCall([program, "debug", "models"], None, codex_env(), Path(tmp)))
    offers = _read("\n".join(said.stdout))
    with _lock:
        _kept[program] = (time.monotonic(), offers)
    return offers


def first_of(wanted: tuple[str, ...], offered: object) -> str | None:
    """The strongest of `wanted` that is among `offered`; None when none is."""
    names = set(offered) if isinstance(offered, dict | list | tuple | set) else set()
    return next((m for m in wanted if m in names), None)


def same_model(asked: str, answered: str | None) -> bool:
    """Whether the model that answered is the one asked for: by name, by a dated snapshot of it, or by a
    maker's own short name ("opus") inside it. True when nobody said who answered."""
    if not answered:
        return True
    want, got = asked.strip().lower(), answered.strip().lower()
    if want.isalpha():
        return want in got.split("-")
    return re.fullmatch(re.escape(want) + r"(-\d{8}|-\d{4}-\d{2}-\d{2})?", got) is not None
