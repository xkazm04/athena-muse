"""The engine seam: Muse or Claude over their APIs on the person's key, Muse Code, Claude Code or
Codex on the plan, a model on this computer, or a scripted stand-in."""

from __future__ import annotations

import os
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Protocol

from athena.contracts import (
    EngineId,
    EngineOption,
    EngineReadiness,
    EngineSource,
    EngineStatus,
    KeyProvider,
    Probe,
)
from athena.keys import ENV_NAMES, KeyStore

if TYPE_CHECKING:
    import httpx

    from athena.app import Daemon
    from athena.engine.cli import Runner

DEFAULT_MODEL = "muse-spark-1.3"
DEFAULT_BASE_URL = "https://api.meta.ai/v1"
#: Ollama's OpenAI-compatible endpoint; `ATHENA_LOCAL_URL` points elsewhere on this computer.
DEFAULT_LOCAL_URL = "http://127.0.0.1:11434/v1"
DEFAULT_LOCAL_MODEL = "llama3.2"
#: Anthropic's Messages API; `ANTHROPIC_BASE_URL` may only point at another of the manifest's hosts.
DEFAULT_ANTHROPIC_URL = "https://api.anthropic.com"
DEFAULT_CLAUDE_MODEL = "claude-sonnet-5-5"
DEFAULT_CODEX_MODEL = "gpt-6.2-sol"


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
    #: Of `input_tokens`, those the provider's prompt cache served and those it wrote, where the engine
    #: says (the Claude API); 0 where it does not. Priced at their own rates (ADR 0062).
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0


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


ENGINES: tuple[EngineId, ...] = (
    "muse",
    "muse_code",
    "claude_code",
    "codex",
    "claude_api",
    "local",
    "scripted",
)
PROGRAMS: dict[EngineId, str] = {"muse_code": "muse", "claude_code": "claude", "codex": "codex"}
#: The engines that run on the person's own key, and whose key (ADR 0033 as amended).
KEYED: dict[EngineId, KeyProvider] = {"muse": "meta", "claude_api": "anthropic"}
NO_KEY = "There is no Meta key: add one in Settings or set META_API_KEY"
NO_KEYS: dict[EngineId, str] = {
    "muse": NO_KEY,
    "claude_api": "There is no Anthropic key: add one in Settings or set ANTHROPIC_API_KEY",
}
NOT_INSTALLED: dict[EngineId, str] = {
    "muse_code": "Muse Code is not installed: put `muse` on PATH, or set another ATHENA_ENGINE",
    "claude_code": "Claude Code is not installed: put `claude` on PATH, or set another ATHENA_ENGINE",
    "codex": "Codex is not installed: put `codex` on PATH, or set another ATHENA_ENGINE",
}
LABELS: dict[EngineId, str] = {
    "muse": "Muse",
    "muse_code": "Muse Code",
    "claude_code": "Claude Code",
    "codex": "Codex",
    "claude_api": "Claude API",
    "local": "The local model",
    "scripted": "Simulated",
}
# What a chosen engine lacks, and the fix, for the reason a turn stops on (ADR 0032).
LACKS: dict[EngineId, tuple[str, str]] = {
    "muse": ("there is no Meta key", "Add the key in Settings"),
    "muse_code": ("the `muse` program is not on PATH", "Install Muse Code"),
    "claude_code": ("the `claude` program is not on PATH", "Install Claude Code"),
    "codex": ("the `codex` program is not on PATH", "Install Codex"),
    "claude_api": ("there is no Anthropic key", "Add the Anthropic key in Settings"),
}
#: Whose key, in the words a reason uses.
PROVIDER_NAMES: dict[KeyProvider, str] = {"meta": "Meta", "anthropic": "Anthropic"}
DEFAULT_MODELS: dict[EngineId, str] = {
    "muse": DEFAULT_MODEL,
    "muse_code": DEFAULT_MODEL,
    "claude_code": "sonnet",
    "codex": DEFAULT_CODEX_MODEL,
    "claude_api": DEFAULT_CLAUDE_MODEL,
    "local": DEFAULT_LOCAL_MODEL,
    "scripted": "scripted",
}


#: How much of a stored engine id this version does not know a reason quotes.
UNKNOWN_SHOWN = 40


class UnknownEngine(EngineError):
    """A stored engine id this version does not know (ADR 0059): it stays stored, and a turn stops
    on it. Never read as "nothing chosen", so no default, pin or Settings choice takes the turn."""


def known(raw: str) -> EngineId | None:
    raw = raw.strip().lower()
    for engine_id in ENGINES:
        if raw == engine_id:
            return engine_id
    return None


def unknown_choice(stored: str, *, project: bool = False) -> str | None:
    """Why a stored engine id this version does not know stops the turn (a downgrade, a hand edit);
    None when nothing is stored or the id is known. The words quote the value, shortened."""
    raw = stored.strip()
    if not raw or known(raw) is not None:
        return None
    shown = "".join(c if c.isprintable() else "?" for c in raw)
    if len(shown) > UNKNOWN_SHOWN:
        shown = shown[: UNKNOWN_SHOWN - 3] + "..."
    where = "for this project" if project else "in Settings"
    return (
        f'The engine chosen {where} ("{shown}") is one this version of Athena does not know, so her '
        f"turns stop there. Choose an engine {where}; Athena does not switch engines on her own"
    )


def decide(keys: KeyStore, stored: str = "") -> tuple[EngineId, EngineSource]:
    """The one place the engine is chosen, and who chose it (ADR 0006, ADR 0012, ADR 0032).

    The engine chosen in Settings is the engine, whether or not it can run here: one that cannot
    stops the turn with the reason (`blocked`), it never hands the turn to another provider. A stored
    id this version does not know raises UnknownEngine (ADR 0059). With nothing chosen,
    `ATHENA_ENGINE` pins one (the bench, the seams, a fresh data folder). With neither, the default:
    Muse when a key is stored (typing the key into Athena is the choice), else `scripted`, labelled
    simulated. An installed CLI is never picked for the person."""
    unknown = unknown_choice(stored)
    if unknown is not None:
        raise UnknownEngine(unknown)
    chosen = known(stored)
    if chosen is not None:
        return chosen, "setting"
    raw = os.environ.get("ATHENA_ENGINE", "").strip()
    if raw:
        pinned = known(raw)
        if pinned is None:
            raise EngineError(f"ATHENA_ENGINE must be one of {', '.join(ENGINES[:-1])} or {ENGINES[-1]}")
        return pinned, "env"
    return default_engine(keys), "default"


def runnable(engine_id: EngineId, keys: KeyStore) -> bool:
    """Whether an engine can run here, read without calling it: its provider's key for Muse and the
    Claude API, a program on PATH for a CLI wrapper. Signed in or not, the key accepted or not, or a
    local server running or not, is the probe's to say."""
    from athena.engine.cli import which

    if engine_id in KEYED:
        return bool(keys.get(KEYED[engine_id]))
    if engine_id in PROGRAMS:
        return which(PROGRAMS[engine_id]) is not None
    return True


def key_locked(engine_id: EngineId, keys: KeyStore) -> str | None:
    """Why a keyed engine cannot run because its key's seal cannot be read now (a locked keystore), in
    plain words; None otherwise. Not "there is no key": one may rest there (ADR 0059)."""
    if engine_id not in KEYED:
        return None
    provider = KEYED[engine_id]
    why = keys.locked(provider)
    if not why:
        return None
    return (
        f"{LABELS[engine_id]} cannot run: the {PROVIDER_NAMES[provider]} key's seal could not be read "
        f"({why}). Unlock it and try again, or set {ENV_NAMES[provider]}; Athena does not switch "
        "engines on her own"
    )


def default_engine(keys: KeyStore) -> EngineId:
    """The engine with nothing chosen and nothing pinned: Muse with a key, else simulated. A CLI on
    PATH, or an Anthropic key (one exported for other tools, say), is offered in Settings as ready,
    but only the person picks it (ADR 0032): nothing spends on a key Athena was not told to use. A
    Meta key's seal that cannot be read is not "no key": Muse, which then stops with why (ADR 0059),
    never a simulated answer in place of the person's engine."""
    return "muse" if runnable("muse", keys) or key_locked("muse", keys) else "scripted"


def chosen_blocked(engine_id: EngineId, *, project: bool = False) -> str:
    """The plain-words stop when the chosen engine cannot run: which engine, why, and where to choose
    another (Settings, or the project that chose it). Athena does not switch engines on her own."""
    lacks, fix = LACKS[engine_id]
    where = "for this project" if project else "in Settings"
    return (
        f"{LABELS[engine_id]} is chosen {where} but cannot run here: {lacks}. "
        f"{fix}, or choose another engine {where}; Athena does not switch engines on her own"
    )


def local_url() -> str:
    return os.environ.get("ATHENA_LOCAL_URL", "").strip() or DEFAULT_LOCAL_URL


def _base_url(engine_id: EngineId) -> tuple[str, str] | None:
    """The address an HTTP engine is called on and the setting it came from; None for the others."""
    if engine_id == "muse":
        return os.environ.get("META_BASE_URL", "").strip() or DEFAULT_BASE_URL, "META_BASE_URL"
    if engine_id == "claude_api":
        url = os.environ.get("ANTHROPIC_BASE_URL", "").strip() or DEFAULT_ANTHROPIC_URL
        return url, "ANTHROPIC_BASE_URL"
    if engine_id == "local":
        return local_url(), "ATHENA_LOCAL_URL"
    return None


def leaves_device(engine_id: EngineId) -> bool:
    """Whether this engine sends the words off this computer, by its manifest (ADR 0034)."""
    from athena.engine.manifest import manifest

    return manifest(engine_id).destination == "cloud"


def local_only_refusal(engine_id: EngineId) -> str:
    """The plain-words stop when local-only is on and this engine would send the words away."""
    from athena.engine.manifest import manifest

    return (
        f"Local-only is on, and {LABELS[engine_id]} sends your words off this computer (to "
        f"{manifest(engine_id).provider}). Choose an engine that stays on this computer in Settings, or "
        "turn local-only off; Athena does not switch engines on her own"
    )


def _refusal(engine_id: EngineId, *, local_only: bool) -> str | None:
    """A rule that says no here whatever is installed: local-only, or an address off the manifest."""
    from athena.engine.manifest import endpoint_refusal, manifest

    if local_only and leaves_device(engine_id):
        return local_only_refusal(engine_id)
    address = _base_url(engine_id)
    if address is None:
        return None
    return endpoint_refusal(manifest(engine_id), *address)


def _reason(
    engine_id: EngineId,
    keys: KeyStore,
    *,
    from_setting: bool,
    local_only: bool = False,
    project: bool = False,
) -> str | None:
    refused = _refusal(engine_id, local_only=local_only)
    if refused is not None:
        return refused
    locked = key_locked(engine_id, keys)
    if locked is not None:
        return locked
    if runnable(engine_id, keys):
        return None
    if from_setting:
        return chosen_blocked(engine_id, project=project)
    return NO_KEYS[engine_id] if engine_id in KEYED else NOT_INSTALLED[engine_id]


def blocked(keys: KeyStore, stored: str = "", *, local_only: bool = False) -> str | None:
    """Why the engine `decide` picks cannot run here, in plain words; None when it can. Settings and
    the status show it; building the engine raises it. Raises EngineError on a bad ATHENA_ENGINE."""
    try:
        engine_id, source = decide(keys, stored)
    except UnknownEngine as e:
        return e.reason
    return _reason(engine_id, keys, from_setting=source == "setting", local_only=local_only)


def choose(keys: KeyStore, stored: str = "") -> EngineId:
    """The engine `decide` picks. Every site that needs the engine (build, status, probe, run) asks
    here; the daemon passes the stored Settings choice, the CLIs pass none."""
    return decide(keys, stored)[0]


def _readiness(engine_id: EngineId, keys: KeyStore, local_only: bool) -> tuple[EngineReadiness, str | None]:
    if engine_id == "scripted":
        return "simulated", None
    refused = _refusal(engine_id, local_only=local_only)
    if refused is not None:
        return "refused", refused
    locked = key_locked(engine_id, keys)
    if locked is not None:  # it cannot be picked now; the reason says it is the seal, not the key
        return "no_key", locked
    if runnable(engine_id, keys):
        return "ready", None
    if engine_id in KEYED:
        return "no_key", NO_KEYS[engine_id]
    return "not_installed", NOT_INSTALLED[engine_id]


def options(keys: KeyStore, *, local_only: bool = False) -> list[EngineOption]:
    """Every engine as Settings offers it, read without calling one: a key on file, a program on PATH,
    a rule that refuses it (local-only, an address off its manifest), and its manifest as declared
    (ADR 0034). Whether the key works, the CLI is signed in or a local server runs is the probe's."""
    from athena.engine.manifest import CAPABILITIES, manifest

    found: list[EngineOption] = []
    for engine_id in ENGINES:
        readiness, reason = _readiness(engine_id, keys, local_only)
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
    """`ATHENA_MODEL` overrides any real engine; `META_MODEL` still works for `muse`, and
    `ATHENA_LOCAL_MODEL` for `local`. The scripted engine is always `scripted`: a label on a simulated
    row, never a model name."""
    if engine_id == "scripted":
        return "scripted"
    chosen = os.environ.get("ATHENA_MODEL", "").strip()
    if not chosen and engine_id == "muse":
        chosen = os.environ.get("META_MODEL", "").strip()
    if not chosen and engine_id == "local":
        chosen = os.environ.get("ATHENA_LOCAL_MODEL", "").strip()
    return chosen or DEFAULT_MODELS[engine_id]


def model_name() -> str:
    """The Muse API engine's model (kept for callers that ask without an engine)."""
    return engine_model("muse")


def build_engine(
    keys: KeyStore,
    *,
    stored: str = "",
    model: str = "",
    project: bool = False,
    local_only: bool = False,
    transport: httpx.BaseTransport | None = None,
    runner: Runner | None = None,
    claude_folder: Path | None = None,
) -> Engine:
    """Builds the chosen engine, or says in plain words why it cannot. `stored` is the Settings
    choice (ADR 0012), or with `project` the project's own, and `model` its own model over the
    environment's (ADR 0032 as amended); `local_only` refuses any engine whose manifest sends the
    words off this computer (ADR 0034); `runner` replaces the CLI subprocess call (tests);
    `claude_folder` is the Claude Code folder of the account it runs on (ADR 0072), None the computer's
    own. The daemon's surfaces build through `for_daemon`, which reads all of them from its rows."""
    from athena.engine.claude_api import ClaudeApiEngine
    from athena.engine.claude_code import ClaudeCodeEngine
    from athena.engine.cli import which
    from athena.engine.codex import CodexEngine
    from athena.engine.meta import LocalEngine, MuseEngine
    from athena.engine.muse_code import MuseCodeEngine
    from athena.engine.scripted import ScriptedEngine

    unknown = unknown_choice(stored, project=project)
    if unknown is not None:  # kept as stored, and no other engine takes the turn (ADR 0059)
        raise UnknownEngine(unknown)
    engine_id = choose(keys, stored)
    if engine_id == "scripted":
        return ScriptedEngine()
    why = _reason(
        engine_id, keys, from_setting=known(stored) is not None, local_only=local_only, project=project
    )
    if why is not None:  # it stops the turn; no other engine takes it (ADR 0032, ADR 0034)
        raise EngineError(why)
    model = model.strip() or engine_model(engine_id)
    if engine_id in ("muse", "muse_code") and "contributor" in model.lower():
        raise EngineError("That model trains on your content, so Athena will not use it")
    address = _base_url(engine_id)
    if engine_id == "local" and address is not None:  # held to this computer by `_reason` above
        return LocalEngine(None, model=model, base_url=address[0], transport=transport)
    if engine_id == "muse" and address is not None:  # on its manifest's hosts, checked above
        key = keys.get()
        if key is None:
            raise EngineError(NO_KEY)
        return MuseEngine(key, model=model, base_url=address[0], transport=transport)
    if engine_id == "claude_api" and address is not None:  # on its manifest's hosts, checked above
        key = keys.get("anthropic")
        if key is None:
            raise EngineError(NO_KEYS["claude_api"])
        return ClaudeApiEngine(key, model=model, base_url=address[0], transport=transport)
    program = which(PROGRAMS[engine_id])
    if program is None:  # gone between the check and here
        raise EngineError(NOT_INSTALLED[engine_id])
    if engine_id == "muse_code":
        return MuseCodeEngine(program, model=model, runner=runner)
    if engine_id == "codex":
        return CodexEngine(program, model=model, runner=runner)
    return ClaudeCodeEngine(program, model=model, runner=runner, folder=claude_folder)


def status(keys: KeyStore, stored: str = "", *, local_only: bool = False) -> EngineStatus:
    """The engine `choose` picks, as the windows show it, with why it cannot run when it cannot (the
    next turn stops on that reason). Raises EngineError on a bad ATHENA_ENGINE. A stored id this
    version does not know names no engine that runs: `scripted` stands in the required field, not
    simulated, and `blocked` says why the next turn stops (ADR 0059)."""
    try:
        engine_id = choose(keys, stored)
    except UnknownEngine as e:
        return {
            "engine": "scripted",
            "model": "scripted",
            "key": keys.source(),
            "simulated": False,
            "blocked": e.reason,
        }
    out: EngineStatus = {
        "engine": engine_id,
        "model": engine_model(engine_id),
        "key": keys.source(),
        "simulated": engine_id == "scripted",
    }
    why = _reason(engine_id, keys, from_setting=known(stored) is not None, local_only=local_only)
    if why is not None:
        out["blocked"] = why
    return out


def _stored(daemon: Daemon, space_id: str) -> tuple[str, str, bool]:
    """(engine, model, whether they are the project's own) as stored: the project's when it has an engine,
    else the Settings choice."""
    own = daemon.spaces.engine_of(space_id)
    if own is not None and own[0].strip():
        return own[0], own[1], True
    return daemon.settings.engine_choice(), "", False


def would_run(daemon: Daemon, keys: KeyStore, space_id: str = "") -> tuple[EngineId, str]:
    """The engine and model `for_daemon` would build for the project, named without building one or asking
    whether it can run. Raises EngineError when the stored choice names no engine this version knows."""
    stored, model, _ = _stored(daemon, space_id)
    engine_id = choose(keys, stored)
    return engine_id, model.strip() or engine_model(engine_id)


def for_daemon(
    daemon: Daemon,
    keys: KeyStore,
    *,
    space_id: str = "",
    transport: httpx.BaseTransport | None = None,
) -> Engine:
    """The engine a daemon surface runs on: the project's own engine and model when `space_id` has
    one, else the Settings choice, and local-only either way, read from the daemon's rows at each
    call (ADR 0032 as amended). A project's engine that cannot run stops that project's turns with
    the reason; neither the Settings choice nor any other engine takes them, nor when the project's
    engine is one this version does not know (ADR 0059). Every surface that builds an engine (turns,
    the probe, drafts, the report, routines, twins, the peer and setup turns) comes through here, so
    one rule holds on all of them. The Claude account in use is read here too (ADR 0072), so a change
    of account reaches the next engine built and never a call that is running."""
    stored, model, own = _stored(daemon, space_id)
    return build_engine(
        keys,
        stored=stored,
        model=model,
        project=own,
        local_only=daemon.settings.local_only(),
        transport=transport,
        claude_folder=daemon.usage.accounts.folder(),
    )


def daemon_status(daemon: Daemon, keys: KeyStore) -> EngineStatus:
    """`status` for a daemon: its Settings choice and local-only, from its rows."""
    return status(keys, daemon.settings.engine_choice(), local_only=daemon.settings.local_only())
