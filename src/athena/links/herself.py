"""What a connected app may do with Athena's own setup (ADR 0242): see what she thinks with, how she hears and
speaks and who draws for her, and change it, so that she can be set up without the window.

The person allows it once, on the link's card. The functions are the window's, so each of their refusals
holds: an engine that cannot run here, local-only, a project that replays before it switches. What is the
person's alone stays so: no key and no sign-in comes through here, no limit is raised, local-only is not
touched, and a project's hold on a switch is not overridden.

A change is whole or none. Everything is checked first, then the engine is tried if that was asked for, and
only then is anything written. A download is the one thing that goes on after the answer."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, cast

from athena import engine as engine_mod
from athena import pictures, tone
from athena.contracts import EngineId, VoiceDirection
from athena.engine import candidate, cli, models, sign_in
from athena.engine.cli import CallLimits, call_limits
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.links import offer
from athena.links.projects import every, receipt
from athena.links.store import Held
from athena.replay import hold
from athena.routes_settings import choosable, held_by
from athena.spaces import model_word
from athena.voice import manifest as voice_manifest

if TYPE_CHECKING:
    from athena.app import Daemon

NOTHING = "Say what to change"
REVOKED = "The person disconnected this app from Athena, so nothing was changed"
SIDES: tuple[VoiceDirection, ...] = ("hear", "speak")
#: What an app names, by the voice's own settings.
_VOICE = {"hear": "hear", "speak": "speak", "voice": "voice", "speed": "rate"}
#: Who draws through a program the person signs in to, and that program's engine.
_DRAWS_ON_A_PLAN: dict[str, EngineId] = {"codex": "codex"}
_DRAWER_NAMES = {
    "codex": "Codex, on the ChatGPT plan",
    "openai": "OpenAI, on a key",
    "leonardo": "Leonardo, on a key",
    "none": "nobody",
}
_BY_NAMES = {"on_device": "on this computer", "chatgpt": "ChatGPT", "off": "off"}


# --- how she stands ------------------------------------------------------------------------------------


def _sign_in(daemon: Daemon, engine_id: EngineId) -> sign_in.SignIn | None:
    """What the engine's program says of its sign-in, asked now: the person may have just signed in. None
    for an engine without one."""
    if engine_id not in ("claude_code", "codex"):
        return None
    cli.look_again()
    program = cli.which(engine_mod.PROGRAMS[engine_id])
    if program is None:
        return None
    return sign_in.read(engine_id, program, folder=_folder(daemon, engine_id))


def _folder(daemon: Daemon, engine_id: EngineId) -> Any:
    return daemon.usage.accounts.folder() if engine_id == "claude_code" else None


def _engines(daemon: Daemon, keys: KeyStore) -> list[dict[str, Any]]:
    """What could be chosen here, and what each lacks."""
    out: list[dict[str, Any]] = []
    for option in engine_mod.options(keys, local_only=daemon.settings.local_only(), ask=sign_in.known):
        if option["id"] not in offer.ENGINES:
            continue
        signed_out = option.get("sign_in") == "signed_out"
        one: dict[str, Any] = {
            "id": option["id"],
            "name": engine_mod.LABELS[option["id"]],
            "ready": option["readiness"] == "ready" and not signed_out,
            "paid": {"plan": "plan", "own_key": "key"}.get(option["billing"], "nothing"),
        }
        if why := option.get("sign_in_reason") if signed_out else option.get("reason"):
            one["why"] = why
        out.append(one)
    return out


def _model_names(daemon: Daemon, keys: KeyStore, engine_id: EngineId) -> list[dict[str, Any]]:
    signed = _sign_in(daemon, engine_id) if engine_id == "claude_code" else None
    listed = models.listing(
        engine_id,
        keys,
        local_only=daemon.settings.local_only(),
        plan=signed.plan if signed is not None else None,
    )
    return [dict(m) for m in listed["models"]]


def _stands(daemon: Daemon, keys: KeyStore) -> dict[str, Any]:
    status = engine_mod.daemon_status(daemon, keys)
    thinks: dict[str, Any] = {
        "engine": "none" if status["simulated"] else status["engine"],
        "model": "" if status["simulated"] else status["model"],
        "simulated": status["simulated"],
    }
    if "blocked" in status:
        thinks["cannot_run"] = status["blocked"]
    voice = daemon.voice.status()
    talking, _ = tone.voice_of(daemon.settings)
    sides: dict[str, Any] = {}
    for side in SIDES:
        now = voice[side]
        sides[side] = {"by": now["engine"], "ready": now["state"] == "ready", "state": now["state"]}
        if "reason" in now:
            sides[side]["why"] = now["reason"]
        if "progress" in now:
            sides[side]["percent"] = now["progress"]
        if "here" in voice and voice["here"][side]["state"] != "ready":
            sides[side]["download_mb"] = voice["here"][side]["size_mb"]
    sides["speak"].update(voice=voice["voice"], speed=voice["rate"])
    if talking["mode"] != "text":
        sides["speak"]["says"] = talking["mode"]
    by = pictures.generator(daemon)
    drawers = []
    for name in offer.DRAWERS:
        if name == "none":
            continue
        why = pictures.why_none(daemon, by=name)
        one = {"id": name, "name": _DRAWER_NAMES[name], "ready": why is None}
        drawers.append({**one, "why": why.text} if why is not None else one)
    return {
        "thinks_with": thinks,
        "could_think_with": _engines(daemon, keys),
        **sides,
        "voices": [dict(v) for v in voice_manifest.voices("on_device")],
        "draws": by,
        "could_draw": drawers,
        "local_only": daemon.settings.local_only(),
    }


def _lines(now: dict[str, Any]) -> list[str]:
    thinks = now["thinks_with"]
    name = engine_mod.LABELS.get(thinks["engine"], "")
    lines = [
        "She thinks with nothing yet: her answers are simulated."
        if thinks["simulated"]
        else f"She thinks with {name} ({thinks['model']})."
        + (f" It cannot run: {thinks['cannot_run'].rstrip('.')}." if "cannot_run" in thinks else "")
    ]
    lines += ["Here she could think with:"]
    lines += [f"- {_option(o)}" for o in now["could_think_with"]]
    for side, word in (("hear", "Hears"), ("speak", "Speaks")):
        one = now[side]
        line = f"{word}: {_BY_NAMES[one['by']]}"
        if side == "speak" and one["by"] == "on_device":
            line += f", voice {one['voice']}, speed {one['speed']}%"
        if "says" in one:
            line += f", says {one['says']}"
        if one["by"] != "off" and not one["ready"]:
            line += f", {one['state']}" + (f" {one['percent']}%" if "percent" in one else "")
            line += f" ({one['why'].rstrip('.')})" if "why" in one else ""
        if "download_mb" in one:
            line += f". Its files for this computer are not here whole: {one['download_mb']} MB"
        lines.append(f"{line}.")
    lines.append("Voices on this computer: " + ", ".join(f"{v['label']} ({v['id']})" for v in now["voices"]))
    lines.append(f"Draws: {_DRAWER_NAMES.get(now['draws'], now['draws'])}. Could draw:")
    lines += [f"- {_option(o)}" for o in now["could_draw"]]
    if now["local_only"]:
        lines.append("Local-only is on: nothing that leaves this computer can be chosen.")
    return lines


def _option(one: dict[str, Any]) -> str:
    why = f": {one['why'].rstrip('.')}" if "why" in one else ""
    return f"{one['name']} ({one['id']}), {'ready' if one['ready'] else 'not ready' + why}"


def show(daemon: Daemon, models_of: str | None = None) -> dict[str, Any]:
    keys = KeyStore(daemon.data_dir)
    now = _now(daemon, keys)
    lines = _lines(now)
    if models_of is not None:
        found = _model_names(daemon, keys, cast("EngineId", models_of))
        now["models"] = {"of": models_of, "models": found}
        lines.append(f"Models of {engine_mod.LABELS[cast('EngineId', models_of)]}:")
        lines += [f"- {m['id']}" + (", the usual one" if m.get("default") else "") for m in found]
    return offer.said("\n".join(lines), {"setup": now})


def _now(daemon: Daemon, keys: KeyStore) -> dict[str, Any]:
    try:
        return _stands(daemon, keys)
    except engine_mod.EngineError as e:  # a bad ATHENA_ENGINE: say how to fix it
        raise ApiError("engine_unavailable", e.reason) from e


# --- a change ------------------------------------------------------------------------------------------


def _engine_wanted(daemon: Daemon, keys: KeyStore, args: dict[str, Any]) -> tuple[EngineId, str] | None:
    """The engine and model asked for, once nothing stands against them."""
    if "engine" not in args and "model" not in args:
        if "try_first" in args:
            raise ApiError("bad_request", "try_first goes with an engine or a model")
        return None
    name = args.get("engine") or daemon.settings.engine_choice()
    if not name or name == "scripted":
        raise ApiError("bad_request", "Name the engine too: none is chosen yet")
    wanted = choosable(daemon, keys, name)
    model = model_word(args.get("model", ""))
    signed = _sign_in(daemon, wanted)
    if signed is not None and signed.state == "signed_out":
        raise ApiError("engine_unavailable", str(signed.reason))
    if model and not args.get("try_first") and not _listed(daemon, keys, wanted, model):
        raise ApiError(
            "bad_request",
            f"{engine_mod.LABELS[wanted]} lists no model {model!r}. Take one that setup_show names with "
            "models_of, or send try_first, and it is taken if it answers",
        )
    holding = hold.followers(daemon, keys, (wanted, model))
    if holding:  # only the person switches over it, in the window (ADR 0055)
        raise ApiError("switch_held", held_by(holding))
    return wanted, model


def _listed(daemon: Daemon, keys: KeyStore, engine_id: EngineId, model: str) -> bool:
    return any(m["id"] == model for m in _model_names(daemon, keys, engine_id))


def _voice_wanted(daemon: Daemon, args: dict[str, Any]) -> dict[str, Any]:
    body = {ours: args[theirs] for theirs, ours in _VOICE.items() if theirs in args}
    speaks = body.get("speak", daemon.settings.voice()["speak"])
    if isinstance(body.get("rate"), float) and body["rate"].is_integer():
        body["rate"] = int(body["rate"])
    if body:
        daemon.voice.refuse(body)
        daemon.settings.check_voice(body)
    if "says" in args and speaks == "off":
        raise ApiError("bad_request", "She does not speak: send speak too")
    return body


def _drawer_wanted(daemon: Daemon, args: dict[str, Any]) -> str | None:
    by = args.get("draws")
    if by is None or by == "none":
        return by
    if (why := pictures.why_none(daemon, by=by)) is not None:
        raise ApiError("engine_unavailable", why.text)
    if by in _DRAWS_ON_A_PLAN:
        signed = _sign_in(daemon, _DRAWS_ON_A_PLAN[by])
        if signed is not None and signed.state == "signed_out":
            raise ApiError("engine_unavailable", str(signed.reason))
    return cast("str", by)


def _downloads(
    daemon: Daemon, args: dict[str, Any], body: dict[str, Any]
) -> list[tuple[VoiceDirection, int]]:
    """The sides whose files are to come, each with its size in MB."""
    if not args.get("download"):
        return []
    chosen = {**daemon.settings.voice(), **body}
    on_device = [side for side in SIDES if chosen[side] == "on_device"]
    if not on_device:
        raise ApiError(
            "bad_request", "Nothing of her voice runs on this computer: send hear or speak on_device"
        )
    out = []
    for side in on_device:
        pack, stands = daemon.voice.installer.pinned(side), daemon.voice.installer.side(side)
        if pack is None:
            raise ApiError(
                "engine_unavailable", stands.get("reason", "There are no such files for this computer")
            )
        if stands["state"] != "ready":
            out.append((side, pack.size_mb))
    return out


def _try(daemon: Daemon, link: Held, keys: KeyStore, engine_id: EngineId, model: str) -> str:
    """One small fixed message, as the setup's. It counts as a question and ends with the link."""
    with daemon.links.asking(daemon, link, "") as asked:
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
        daemon.links.spend(link, "ask", "")
        with call_limits(CallLimits(cancel=asked.ended)):
            tried = candidate.try_engine(
                engine_id,
                keys,
                daemon.spend,
                model=model,
                local_only=daemon.settings.local_only(),
                claude_folder=_folder(daemon, engine_id),
            )
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
    name = f"{engine_mod.LABELS[engine_id]} ({tried['model']})"
    if not tried["ok"]:
        why = str(tried.get("error", "no answer came")).rstrip(".")
        raise ApiError(
            "engine_unavailable", f"{name} was tried and did not answer, so nothing was changed: {why}"
        )
    return f"{name} was tried and answered in {tried.get('latency_ms', 0) / 1000:.1f} s."


def change(daemon: Daemon, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    every(link)
    args = {k: v for k, v in args.items() if v is not False}  # a flag that is off asks for nothing
    if not set(args) - {"try_first"}:
        raise ApiError("bad_request", NOTHING)
    keys = KeyStore(daemon.data_dir)
    engine = _engine_wanted(daemon, keys, args)
    body = _voice_wanted(daemon, args)
    draws = _drawer_wanted(daemon, args)
    coming = _downloads(daemon, args, body)
    tried = _try(daemon, link, keys, *engine) if engine is not None and args.get("try_first") else ""
    for side, size in coming:  # refused when there is no room: before anything is written
        daemon.voice.installer.start(side, size)
    before, done = daemon.settings.voice(), _said(engine, args, draws, coming)
    with daemon.store.tx():
        if engine is not None:
            daemon.settings.set_engine(*engine)
        if body:
            daemon.settings.set_voice(body)
        if "says" in args:
            tone.set_voice(daemon.settings, {"mode": args["says"]}, None)
        if draws is not None:
            daemon.usage.params.set("pictures_generator", draws)
    if body or "says" in args:
        daemon.voice.settled(before)
    if draws is not None:
        daemon.usage.changed()
    if engine is not None:
        daemon.events.publish({"type": "engine", "status": engine_mod.daemon_status(daemon, keys)})
    receipt(daemon, link, "", "setup_change", "Athena", f"Set her up: {done}")
    now = _now(daemon, keys)
    return offer.said("\n".join(["Changed.", *([tried] if tried else []), *_lines(now)]), {"setup": now})


def _said(
    engine: tuple[EngineId, str] | None,
    args: dict[str, Any],
    draws: str | None,
    coming: list[tuple[VoiceDirection, int]],
) -> str:
    """The change in a receipt's words: short, since a receipt keeps only so many."""
    parts = []
    if engine is not None:
        parts.append(f"thinks with {engine_mod.LABELS[engine[0]]} ({engine[1] or 'its usual model'})")
    if draws is not None:
        parts.append(f"pictures by {draws if draws != 'none' else 'nobody'}")
    how = [
        f"{args['speed']:g}%" if k == "speed" else args[k] for k in ("voice", "speed", "says") if k in args
    ]
    spoken = f"speaks {_BY_NAMES[args['speak']]}" if "speak" in args else "speaks" if how else ""
    if spoken:
        parts.append(spoken + (f" ({', '.join(how)})" if how else ""))
    if "hear" in args:
        parts.append(f"hears {_BY_NAMES[args['hear']]}")
    if coming:
        parts.append(f"downloads {sum(size for _, size in coming)} MB")
    return ", ".join(parts) or "its voice files were here already"
