"""The models each engine offers (ADR 0095), for the setup and Settings to choose from: asked of the
provider where it can be asked, else Athena's own list, and every list says which (`source`) and, when
it is Athena's own, why (`reason`).

- **The Claude API**: Anthropic's `GET /v1/models` on the stored key (paged by `after_id`, at most
  PAGES_MAX pages of PAGE_SIZE), each with its display name; a deprecated model says so, a retired one
  is left out.
- **OpenAI's API**: OpenAI's `GET /v1/models` on the stored key, kept to the models Chat Completions
  serves, read by name (`chat_model`): OpenAI's list also holds embeddings, speech, images and models
  only its Responses API serves, and says nothing of what each is for.
- **The local model**: Ollama's tag list (`GET /api/tags` beside its `/v1`), held to this computer
  like the engine's every call. A model it only hands on to its maker's servers is left out.
- **Claude Code** takes `sonnet`, `opus` and `haiku` for the current model of each kind and has no
  command that lists them; **Muse Code** and **Muse** use Meta's names in Athena's price table; the
  simulated engine has one. These are Athena's own lists.
- **Codex** lists what `codex debug models` offers (its `list` entries), under its sign-in here.

Claude Fable is offered for Claude Code only where the sign-in names a plan that includes it: elsewhere
`claude -p` bills it as extra usage without asking, while a plan's call shows as costing nothing
(`strongest.fable_fits`).

Nothing is asked of a provider under local-only, or at an address off the engine's manifest, or without
a key: Athena's own list comes back with the reason, and nothing leaves. A note carries each model's
list price where Athena has it (est.).
"""

from __future__ import annotations

import json
import re
import tempfile
from pathlib import Path
from typing import Any

import httpx

from athena.contracts import EngineId, EngineModel, EngineModels
from athena.engine import (
    KEYED,
    LABELS,
    NO_KEYS,
    PLANNED,
    PROGRAMS,
    PROVIDER_NAMES,
    EngineError,
    _base_url,
    cli,
    engine_model,
    key_locked,
    local_only_refusal,
    local_url,
    runs_elsewhere,
)
from athena.engine.athena_trial import MODELS as TRIAL_MODELS
from athena.engine.cli import CallLimits, CliCall, Runner, call_limits, run_cli
from athena.engine.manifest import endpoint_refusal, is_loopback, manifest
from athena.engine.meta import _http_error, http_client, redirected
from athena.engine.prices import PRICES
from athena.engine.sign_in import program_env
from athena.engine.strongest import fable_fits
from athena.keys import KeyStore

TIMEOUT = (5.0, 20.0, 20.0, 20.0)
PAGE_SIZE = 100
PAGES_MAX = 5
#: Words in an OpenAI model's name that mark one Chat Completions does not serve for a turn.
NOT_CHAT = (
    "audio",
    "realtime",
    "transcribe",
    "tts",
    "image",
    "embedding",
    "moderation",
    "search",
    "instruct",
    "codex",
    "computer-use",
    "-pro",
    "dall-e",
    "whisper",
    "babbage",
    "davinci",
)
CLAUDE_CODE_MODELS: tuple[tuple[str, str, str], ...] = (
    ("sonnet", "Sonnet", "Claude Code's name for the current Sonnet; inside your plan"),
    ("opus", "Opus", "Claude Code's name for the current Opus; uses your plan's allowance faster"),
    ("haiku", "Haiku", "Claude Code's name for the current Haiku; the quickest"),
)
FABLE_MODEL = (
    "fable",
    "Fable",
    "Claude Code's name for the current Fable; past half of your week's allowance it may be billed",
)
DECLARED_WHY: dict[EngineId, str] = {
    "claude_code": "Athena's own list: Claude Code has no command that lists its models",
    "muse_code": "Athena's own list: Muse Code is not asked for its models",
    "muse": "Athena's own list: Meta's API is not asked for its models",
    "athena_trial": "Athena's own list: the free trial runs on these three",
    "scripted": "The simulated engine has one model, its own",
}
CODEX_TIMEOUT_S = 30.0


def chat_model(model_id: str) -> bool:
    """Whether an OpenAI model, by its name, is one Chat Completions serves for a turn."""
    low = model_id.lower()
    family = low.startswith("gpt-") or re.match(r"o\d", low) is not None
    return family and not any(word in low for word in NOT_CHAT)


def price_note(model_id: str, *, metered: bool) -> str | None:
    """The model's list price, est., when Athena has it and the engine bills per token."""
    row = PRICES.get(model_id)
    if not metered or row is None:
        return None
    return f"est. ${row[0]:.2f} in and ${row[1]:.2f} out per million tokens"


def _claude_label(model_id: str) -> str:
    """`claude-sonnet-5-5` as `Claude Sonnet 5.5`, for Athena's own list."""
    parts = model_id.split("-")
    words = [p.capitalize() for p in parts if not p.isdigit()]
    digits = [p for p in parts if p.isdigit()]
    return " ".join(words) + (" " + ".".join(digits) if digits else "")


def _entry(model_id: str, label: str, default: str, note: str | None) -> EngineModel:
    out: EngineModel = {"id": model_id, "label": label}
    if model_id == default:
        out["default"] = True
    if note:
        out["note"] = note
    return out


def _ordered(models: list[EngineModel]) -> list[EngineModel]:
    """The default first, the rest as they came."""
    return sorted(models, key=lambda m: not m.get("default", False))


def declared(engine_id: EngineId, plan: str | None = None) -> list[EngineModel]:
    """Athena's own list for the engine: its default and the models in her price table. `plan` is the one
    Claude Code's sign-in names."""
    default = engine_model(engine_id)
    metered = manifest(engine_id).billing == "own_key"
    if engine_id == "claude_code":
        offered = (*CLAUDE_CODE_MODELS, *([FABLE_MODEL] if fable_fits(plan) else []))
        found = [_entry(i, label, default, note) for i, label, note in offered]
    elif engine_id in PLANNED:
        found = []
    elif engine_id == "athena_trial":
        found = [_entry(i, _claude_label(i), default, "on your free trial") for i in TRIAL_MODELS]
    elif engine_id == "scripted":
        found = [_entry("scripted", "Simulated", default, "replies are simulated, and labelled so")]
    elif engine_id == "local":
        found = [_entry(default, default, default, "on this computer; nothing is billed")]
    else:
        prefix = {"claude_api": "claude-", "openai_api": "gpt-", "muse": "muse-", "muse_code": "muse-"}
        names = [i for i in PRICES if i.startswith(prefix.get(engine_id, "\0"))]
        if default not in names:
            names.insert(0, default)
        found = [
            _entry(
                i,
                _claude_label(i) if engine_id == "claude_api" else i,
                default,
                price_note(i, metered=True) if metered else "inside your plan",
            )
            for i in names
        ]
    return _ordered(found)


def _own(engine_id: EngineId, why: str, plan: str | None = None) -> EngineModels:
    return {"engine": engine_id, "models": declared(engine_id, plan), "source": "declared", "reason": why}


# --- asking the provider ----------------------------------------------------------------------------


def _get(client: httpx.Client, url: str, headers: dict[str, str], who: str, **params: Any) -> Any:
    resp = client.get(url, headers=headers, params=params or None)
    if resp.status_code >= 400:
        raise _http_error(resp.status_code, who)
    if resp.is_redirect:
        raise redirected(resp, who)
    try:
        return resp.json()
    except ValueError as e:
        raise EngineError(f"{who} sent a list Athena could not read") from e


def _anthropic(key: str, base: str, transport: httpx.BaseTransport | None) -> list[EngineModel]:
    from athena.engine.claude_api import API_VERSION

    default = engine_model("claude_api")
    headers = {"x-api-key": key, "anthropic-version": API_VERSION}
    found: list[EngineModel] = []
    after = ""
    with http_client(base, timeout=TIMEOUT, transport=transport) as client:
        for _ in range(PAGES_MAX):
            params: dict[str, Any] = {"limit": PAGE_SIZE}
            if after:
                params["after_id"] = after
            page = _get(client, f"{base}/v1/models", headers, "Anthropic", **params)
            rows = page.get("data") if isinstance(page, dict) else None
            if not isinstance(rows, list):
                raise EngineError("Anthropic sent a list Athena could not read")
            for row in rows:
                if not isinstance(row, dict) or not isinstance(row.get("id"), str):
                    continue
                if row.get("lifecycle") == "retired":
                    continue
                notes = [price_note(row["id"], metered=True) or ""]
                if row.get("lifecycle") == "deprecated":
                    notes.insert(0, "deprecated: Anthropic is retiring it")
                shown = row.get("display_name")
                label = shown if isinstance(shown, str) and shown else str(row["id"])
                found.append(_entry(row["id"], label, default, "; ".join(n for n in notes if n) or None))
            after = str(page.get("last_id") or "")
            if not page.get("has_more") or not after:
                break
    return _ordered(found)


def _openai(key: str, base: str, transport: httpx.BaseTransport | None) -> list[EngineModel]:
    default = engine_model("openai_api")
    with http_client(base, timeout=TIMEOUT, transport=transport) as client:
        page = _get(client, f"{base}/models", {"Authorization": f"Bearer {key}"}, "OpenAI")
    rows = page.get("data") if isinstance(page, dict) else None
    if not isinstance(rows, list):
        raise EngineError("OpenAI sent a list Athena could not read")
    chat = [r for r in rows if isinstance(r, dict) and isinstance(r.get("id"), str) and chat_model(r["id"])]
    chat.sort(key=lambda r: -_number(r.get("created")))  # the newest first
    return _ordered([_entry(r["id"], r["id"], default, price_note(r["id"], metered=True)) for r in chat])


def _number(raw: Any) -> int:
    return raw if isinstance(raw, int) and not isinstance(raw, bool) else 0


def _size(raw: Any) -> str:
    if not isinstance(raw, int | float) or raw <= 0:
        return ""
    return f"{raw / 1e9:.1f} GB" if raw >= 1e9 else f"{raw / 1e6:.0f} MB"


def _ollama(transport: httpx.BaseTransport | None) -> list[EngineModel]:
    base = local_url().rstrip("/")
    root = base[: -len("/v1")] if base.endswith("/v1") else base
    default = engine_model("local")

    def here(request: httpx.Request) -> None:  # every request, as the local engine holds its calls
        if not is_loopback(request.url.host):
            raise EngineError(
                f"Asking for the local models was about to go to {request.url.host}, which is not this "
                "computer; Athena stopped it"
            )

    with http_client(root, timeout=TIMEOUT, transport=transport, on_request=here) as client:
        page = _get(client, f"{root}/api/tags", {}, "the local model server")
    rows = page.get("models") if isinstance(page, dict) else None
    if not isinstance(rows, list):
        raise EngineError("The local model server sent a list Athena could not read")
    found: list[EngineModel] = []
    for row in rows:
        name = row.get("name") if isinstance(row, dict) else None
        if not isinstance(name, str) or not name:
            continue
        # `remote_host` and `remote_model` name whose server answers for it (read in Ollama's `api/types.go`,
        # 27 Dec 2026; not seen in an answer of a real one)
        if row.get("remote_host") or row.get("remote_model") or runs_elsewhere(name):
            continue
        details = row.get("details") if isinstance(row.get("details"), dict) else {}
        bits = [str(details.get("parameter_size") or ""), _size(row.get("size")), "on this computer"]
        # Ollama lists `llama3.2` as `llama3.2:latest`: either is the default
        is_default = default in (name, name.removesuffix(":latest"))
        found.append(_entry(name, name, name if is_default else default, ", ".join(b for b in bits if b)))
    return _ordered(found)


def codex_models(catalog: str, default: str) -> list[EngineModel]:
    """The models Codex lists (`codex debug models`, its `list` entries), most wanted first."""
    try:
        rows = json.loads(catalog)["models"]
    except (ValueError, KeyError, TypeError) as e:
        raise EngineError("Codex did not list its models: update Codex, or run `codex login` again") from e
    listed = [r for r in rows if isinstance(r, dict) and r.get("visibility") == "list" and r.get("slug")]
    listed.sort(key=lambda r: _number(r.get("priority")))
    return _ordered(
        [
            _entry(
                str(r["slug"]),
                str(r.get("display_name") or r["slug"]),
                default,
                (str(r.get("description") or "")[:160] + " Inside your plan.").strip(),
            )
            for r in listed
        ]
    )


def _codex(program: str, runner: Runner) -> list[EngineModel]:
    limits = CallLimits(CODEX_TIMEOUT_S)
    with tempfile.TemporaryDirectory(prefix="athena-models-") as tmp, call_limits(limits):
        result = runner(CliCall([program, "debug", "models"], None, program_env("codex"), Path(tmp)))
    return codex_models("\n".join(result.stdout), engine_model("codex"))


# --- the one entry ----------------------------------------------------------------------------------


def listing(
    engine_id: EngineId,
    keys: KeyStore,
    *,
    local_only: bool = False,
    transport: httpx.BaseTransport | None = None,
    runner: Runner | None = None,
    plan: str | None = None,
) -> EngineModels:
    """The engine's models, asked of its provider where that may be done now, else Athena's own list
    with why. Never raises for a provider that could not be asked: the reason says what happened.
    `plan` is the plan Claude Code's sign-in names."""
    if engine_id in PLANNED:
        return _own(engine_id, PLANNED[engine_id])
    if engine_id in DECLARED_WHY:
        return _own(engine_id, DECLARED_WHY[engine_id], plan)
    if engine_id == "codex":
        program = cli.which(PROGRAMS["codex"])
        if program is None:
            return _own(engine_id, "Codex is not installed here, so it cannot list its models")
        try:
            return {"engine": engine_id, "models": _codex(program, runner or run_cli), "source": "provider"}
        except EngineError as e:
            return _own(engine_id, f"Codex did not list its models: {e.reason}")
    if local_only and manifest(engine_id).destination == "cloud":
        return _own(engine_id, f"{local_only_refusal(engine_id)}. Nothing was asked of it")
    address = _base_url(engine_id)
    if address is None:
        return _own(engine_id, f"{LABELS[engine_id]} is not asked for its models")
    refused = endpoint_refusal(manifest(engine_id), *address)
    if refused is not None:
        return _own(engine_id, refused)
    who = PROVIDER_NAMES[KEYED[engine_id]] if engine_id in KEYED else LABELS[engine_id]
    try:
        if engine_id == "local":
            found = _ollama(transport)
        else:
            locked = key_locked(engine_id, keys)
            if locked is not None:
                return _own(engine_id, locked)
            key = keys.get(KEYED[engine_id])
            if key is None:
                return _own(engine_id, f"{NO_KEYS[engine_id]}; {who} is asked for its models on your key")
            if engine_id == "claude_api":
                found = _anthropic(key, address[0].rstrip("/"), transport)
            else:
                found = _openai(key, address[0].rstrip("/"), transport)
    except httpx.HTTPError:
        where = f"the local model server at {local_url()}" if engine_id == "local" else who
        return _own(engine_id, f"Could not reach {where}, so this is Athena's own list")
    except EngineError as e:
        return _own(engine_id, f"{e.reason}, so this is Athena's own list")
    listed: EngineModels = {"engine": engine_id, "models": found, "source": "provider"}
    if not found:
        listed["reason"] = (
            f"The local model server has no models yet: pull one (ollama pull {engine_model('local')})"
            if engine_id == "local"
            else f"{who} lists no model this key can use for a conversation"
        )
    return listed
