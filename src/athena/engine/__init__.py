"""The engine seam: Muse over its API, Muse Code or Claude Code on the plan, or a scripted stand-in."""

from __future__ import annotations

import os
from collections.abc import Iterator
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Protocol

from athena.contracts import EngineId, EngineOption, EngineReadiness, EngineSource, EngineStatus, Probe
from athena.keys import KeyStore

if TYPE_CHECKING:
    import httpx

    from athena.engine.cli import Runner

DEFAULT_MODEL = "muse-spark-1.3"
DEFAULT_BASE_URL = "https://api.meta.ai/v1"


@dataclass(frozen=True)
class TextDelta:
    text: str


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass(frozen=True)
class Usage:
    input_tokens: int
    output_tokens: int
    #: What the call cost when the engine itself says so (a CLI that reports its bill); `None`
    #: leaves pricing to prices.py, or to nobody for an engine on the person's plan.
    cost_usd: float | None = None


@dataclass(frozen=True)
class McpAccess:
    """How an engine that calls tools itself reaches Athena's MCP server for one turn (ADR 0015)."""

    url: str
    token: str  # the turn's lease; never the daemon's token
    tools: list[str]


class EngineError(Exception):
    """A model call that failed. `reason` is plain words, safe to show."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class Engine(Protocol):
    id: EngineId
    model: str
    simulated: bool
    #: The ledger marks this engine's costs as estimates (list prices, or a CLI's own figure).
    cost_estimated: bool

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]: ...

    def probe(self) -> Probe: ...


ENGINES: tuple[EngineId, ...] = ("muse", "muse_code", "claude_code", "scripted")
PROGRAMS: dict[EngineId, str] = {"muse_code": "muse", "claude_code": "claude"}
NO_KEY = "There is no Meta key: add one in Settings or set META_API_KEY"
NOT_INSTALLED: dict[EngineId, str] = {
    "muse_code": "Muse Code is not installed: put `muse` on PATH, or set another ATHENA_ENGINE",
    "claude_code": "Claude Code is not installed: put `claude` on PATH, or set another ATHENA_ENGINE",
}
LABELS: dict[EngineId, str] = {
    "muse": "Muse",
    "muse_code": "Muse Code",
    "claude_code": "Claude Code",
    "scripted": "Simulated",
}
# What a chosen engine lacks, and the fix, for the reason a turn stops on (ADR 0032).
LACKS: dict[EngineId, tuple[str, str]] = {
    "muse": ("there is no Meta key", "Add the key in Settings"),
    "muse_code": ("the `muse` program is not on PATH", "Install Muse Code"),
    "claude_code": ("the `claude` program is not on PATH", "Install Claude Code"),
}
DEFAULT_MODELS: dict[EngineId, str] = {
    "muse": DEFAULT_MODEL,
    "muse_code": DEFAULT_MODEL,
    "claude_code": "sonnet",
    "scripted": "scripted",
}


def _known(raw: str) -> EngineId | None:
    raw = raw.strip().lower()
    for engine_id in ENGINES:
        if raw == engine_id:
            return engine_id
    return None


def decide(keys: KeyStore, stored: str = "") -> tuple[EngineId, EngineSource]:
    """The one place the engine is chosen, and who chose it (ADR 0006, ADR 0012, ADR 0032).

    The engine chosen in Settings is the engine, whether or not it can run here: one that cannot
    stops the turn with the reason (`blocked`), it never hands the turn to another provider. With
    nothing chosen, `ATHENA_ENGINE` pins one (the bench, the seams, a fresh data folder). With
    neither, the default: Muse when a key is stored (typing the key into Athena is the choice), else
    `scripted`, labelled simulated. An installed CLI is never picked for the person."""
    chosen = _known(stored)
    if chosen is not None:
        return chosen, "setting"
    raw = os.environ.get("ATHENA_ENGINE", "").strip()
    if raw:
        pinned = _known(raw)
        if pinned is None:
            raise EngineError("ATHENA_ENGINE must be one of muse, muse_code, claude_code or scripted")
        return pinned, "env"
    return default_engine(keys), "default"


def runnable(engine_id: EngineId, keys: KeyStore) -> bool:
    """Whether an engine can run here, read without calling it: a key for Muse, a program on PATH
    for a CLI wrapper. Signed in or not is the probe's to say."""
    from athena.engine.cli import which

    if engine_id == "muse":
        return bool(keys.get())
    if engine_id in PROGRAMS:
        return which(PROGRAMS[engine_id]) is not None
    return True


def default_engine(keys: KeyStore) -> EngineId:
    """The engine with nothing chosen and nothing pinned: Muse with a key, else simulated. A CLI on
    PATH is offered in Settings as ready, but only the person picks it (ADR 0032)."""
    return "muse" if runnable("muse", keys) else "scripted"


def chosen_blocked(engine_id: EngineId) -> str:
    """The plain-words stop when the engine chosen in Settings cannot run: which engine, why, and
    that Settings is where to choose another. Athena does not switch engines on her own."""
    lacks, fix = LACKS[engine_id]
    return (
        f"{LABELS[engine_id]} is chosen in Settings but cannot run here: {lacks}. "
        f"{fix}, or choose another engine in Settings; Athena does not switch engines on her own"
    )


def _reason(engine_id: EngineId, keys: KeyStore, *, from_setting: bool) -> str | None:
    if runnable(engine_id, keys):
        return None
    if from_setting:
        return chosen_blocked(engine_id)
    return NO_KEY if engine_id == "muse" else NOT_INSTALLED[engine_id]


def blocked(keys: KeyStore, stored: str = "") -> str | None:
    """Why the engine `decide` picks cannot run here, in plain words; None when it can. Settings and
    the status show it; building the engine raises it. Raises EngineError on a bad ATHENA_ENGINE."""
    engine_id, source = decide(keys, stored)
    return _reason(engine_id, keys, from_setting=source == "setting")


def choose(keys: KeyStore, stored: str = "") -> EngineId:
    """The engine `decide` picks. Every site that needs the engine (build, status, probe, run) asks
    here; the daemon passes the stored Settings choice, the CLIs pass none."""
    return decide(keys, stored)[0]


def _readiness(engine_id: EngineId, keys: KeyStore) -> tuple[EngineReadiness, str | None]:
    if engine_id == "scripted":
        return "simulated", None
    if runnable(engine_id, keys):
        return "ready", None
    if engine_id == "muse":
        return "no_key", NO_KEY
    return "not_installed", NOT_INSTALLED[engine_id]


def options(keys: KeyStore) -> list[EngineOption]:
    """Every engine as Settings offers it, read without calling one: a key on file, a program on PATH,
    and its manifest as declared (ADR 0034). Whether the key works or the CLI is signed in is the
    probe's to say."""
    from athena.engine.manifest import CAPABILITIES, manifest

    found: list[EngineOption] = []
    for engine_id in ENGINES:
        readiness, reason = _readiness(engine_id, keys)
        m = manifest(engine_id)
        option: EngineOption = {
            "id": engine_id,
            "readiness": readiness,
            "provider": m.provider,
            "version": m.version,
            "destination": m.destination,
            "billing": m.billing,
            "auth": m.auth,
            "capabilities": [c for c in CAPABILITIES if m.can(c)],
            "hosts": list(m.hosts),
        }
        if reason is not None:
            option["reason"] = reason
        found.append(option)
    return found


def engine_model(engine_id: EngineId) -> str:
    """`ATHENA_MODEL` overrides any real engine; `META_MODEL` still works for `muse`. The scripted
    engine is always `scripted`: a label on a simulated row, never a model name."""
    if engine_id == "scripted":
        return "scripted"
    chosen = os.environ.get("ATHENA_MODEL", "").strip()
    if not chosen and engine_id == "muse":
        chosen = os.environ.get("META_MODEL", "").strip()
    return chosen or DEFAULT_MODELS[engine_id]


def model_name() -> str:
    """The Muse API engine's model (kept for callers that ask without an engine)."""
    return engine_model("muse")


def build_engine(
    keys: KeyStore,
    *,
    stored: str = "",
    transport: httpx.BaseTransport | None = None,
    runner: Runner | None = None,
) -> Engine:
    """Builds the chosen engine, or says in plain words what is missing. `stored` is the Settings
    choice (ADR 0012); `runner` replaces the CLI subprocess call (tests)."""
    from athena.engine.claude_code import ClaudeCodeEngine
    from athena.engine.cli import which
    from athena.engine.manifest import endpoint_refusal, manifest
    from athena.engine.meta import MuseEngine
    from athena.engine.muse_code import MuseCodeEngine
    from athena.engine.scripted import ScriptedEngine

    engine_id = choose(keys, stored)
    if engine_id == "scripted":
        return ScriptedEngine()
    why = _reason(engine_id, keys, from_setting=_known(stored) is not None)
    if why is not None:  # the chosen engine stops the turn; it never hands it to another (ADR 0032)
        raise EngineError(why)
    model = engine_model(engine_id)
    if engine_id in ("muse", "muse_code") and "contributor" in model.lower():
        raise EngineError("That model trains on your content, so Athena will not use it")
    if engine_id == "muse":
        key = keys.get()
        if key is None:
            raise EngineError(NO_KEY)
        base = os.environ.get("META_BASE_URL", "").strip() or DEFAULT_BASE_URL
        refused = endpoint_refusal(manifest("muse"), base, "META_BASE_URL")
        if refused is not None:  # the manifest's allow-list (ADR 0034): the key never leaves for it
            raise EngineError(refused)
        return MuseEngine(key, model=model, base_url=base, transport=transport)
    program = which(PROGRAMS[engine_id])
    if program is None:  # gone between the check and here
        raise EngineError(NOT_INSTALLED[engine_id])
    if engine_id == "muse_code":
        return MuseCodeEngine(program, model=model, runner=runner)
    return ClaudeCodeEngine(program, model=model, runner=runner)


def status(keys: KeyStore, stored: str = "") -> EngineStatus:
    """The engine `choose` picks, as the windows show it, with why it cannot run when it cannot (the
    next turn stops on that reason). Raises EngineError on a bad ATHENA_ENGINE."""
    engine_id = choose(keys, stored)
    out: EngineStatus = {
        "engine": engine_id,
        "model": engine_model(engine_id),
        "key": keys.source(),
        "simulated": engine_id == "scripted",
    }
    why = _reason(engine_id, keys, from_setting=_known(stored) is not None)
    if why is not None:
        out["blocked"] = why
    return out
