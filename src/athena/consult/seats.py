"""Who may be asked (ADR 0135): one seat per maker, the program on the person's plan before their key, on
the strongest model the maker really offers here (`engine/strongest.py`).

A maker is asked only once the person has switched it on. That is their consent to what is sent, to whom and
on whose plan, kept with its day and with the way it was given for: a plan whose sign-in ends is not replaced
by a key that is billed (ADR 0032). Off, a maker's program is not run for a question;
Settings and the first sheet alone look at it."""

from __future__ import annotations

import json
import threading
import time
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING, Any, cast

from athena import clock, codes
from athena import engine as engine_mod
from athena.codes import Said, phrase, said, sentence
from athena.contracts import ConsultMaker, ConsultMakers, ConsultSeat, EngineId, KeyProvider, Phrase
from athena.engine import PROGRAMS, Engine, EngineError, cli, models, sign_in, strongest
from athena.errors import ApiError
from athena.keys import KeyStore

if TYPE_CHECKING:
    from athena.app import Daemon

MAKERS = tuple(strongest.STRONGEST)
MAKER_OF: dict[EngineId, KeyProvider] = {
    engine_id: maker for maker, ways in strongest.STRONGEST.items() for engine_id, _ in ways
}
#: The setting that holds what the person allowed one maker, as JSON.
KEY = "consult_maker."
MODEL_MAX = 100
#: The one command that puts a program here, as its maker's page gives it; Muse Code's is not known to us.
INSTALL: dict[EngineId, str] = {
    "claude_code": "npm install -g @anthropic-ai/claude-code",
    "codex": "npm install -g @openai/codex",
}
#: And the one that brings an older one up to date.
UPDATE: dict[EngineId, str] = {"claude_code": "claude update", "codex": "npm install -g @openai/codex@latest"}
SIGN_IN: dict[EngineId, str] = {"claude_code": "claude auth login", "codex": "codex login"}
LISTED_S = 24 * 3600.0

_listed: dict[str, tuple[float, tuple[str, ...]]] = {}
_lock = threading.Lock()


def _coded(reason: str) -> Phrase:
    """An engine's own words as a code; its words as they are, when they have none."""
    return sentence(reason) or phrase("consult.failed", why=reason)


@dataclass(frozen=True)
class Way:
    """One way to a maker's model, as it stands here."""

    engine: EngineId
    wanted: tuple[str, ...]
    why: Phrase | None = None  # it cannot be asked
    note: Phrase | None = None  # its program cannot say that it is signed in on a plan, and why (ADR 0071)
    command: str | None = None

    @property
    def plan(self) -> bool:
        return self.engine in PROGRAMS


def _folder(daemon: Daemon, engine_id: EngineId) -> Any:
    return daemon.usage.accounts.folder() if engine_id == "claude_code" else None


def _missing(engine_id: EngineId) -> Phrase:
    """That a program is not here and what puts it here, without the words meant for a developer."""
    if (command := INSTALL.get(engine_id)) is None:
        return phrase("consult.not_installed_muse")
    return phrase("consult.not_installed", program=engine_mod.LABELS[engine_id], command=command)


def _old(engine_id: EngineId) -> Phrase:
    return phrase("consult.old", program=engine_mod.LABELS[engine_id], command=UPDATE[engine_id])


def _way(daemon: Daemon, keys: KeyStore, engine_id: EngineId, wanted: tuple[str, ...]) -> Way:
    why = engine_mod.why_not(daemon, keys, engine_id)
    if engine_id not in PROGRAMS:
        return Way(engine_id, wanted, _coded(why) if why is not None else None)
    program = cli.which(PROGRAMS[engine_id])
    if program is None and (why is None or why == engine_mod.NOT_INSTALLED[engine_id]):
        return Way(engine_id, wanted, _missing(engine_id), command=INSTALL.get(engine_id))
    if why is not None or program is None:
        return Way(engine_id, wanted, _coded(why or engine_mod.NOT_INSTALLED[engine_id]))
    found = sign_in.status(engine_id, program, _folder(daemon, engine_id))
    if found.state == "signed_out":
        why_code = _coded(found.reason or engine_mod.NOT_INSTALLED[engine_id])
        return Way(engine_id, wanted, why_code, command=SIGN_IN.get(engine_id))
    if found.reason == sign_in.CLAUDE_UNREAD:
        return Way(engine_id, wanted, _old(engine_id), command=UPDATE[engine_id])
    return Way(engine_id, wanted, note=_coded(found.reason) if found.reason else None)


def _ways(daemon: Daemon, keys: KeyStore, maker: KeyProvider) -> list[Way]:
    return [_way(daemon, keys, engine_id, wanted) for engine_id, wanted in strongest.STRONGEST[maker]]


def _best(ways: list[Way]) -> Way:
    """A program known to be signed in, a key, a program that cannot say; else what is nearest to one."""
    open_ways = [w for w in ways if w.why is None]
    sure = [w for w in open_ways if w.note is None]
    return (sure or open_ways or [w for w in ways if w.command and cli.which(PROGRAMS[w.engine])] or ways)[0]


# --- what the person allowed -----------------------------------------------------------------------------


def allowed(daemon: Daemon, maker: KeyProvider) -> dict[str, Any]:
    try:
        kept = json.loads(daemon.settings.get(KEY + maker) or "{}")
    except ValueError:
        kept = {}
    return kept if isinstance(kept, dict) else {}


def _on(kept: dict[str, Any], simulated: bool) -> bool:
    """Switched on. A yes given while nothing real could be asked is no yes to a real call."""
    return kept.get("on") is True and (simulated or not kept.get("simulated"))


def _keep(daemon: Daemon, maker: KeyProvider, kept: dict[str, Any]) -> None:
    daemon.settings.set(KEY + maker, json.dumps(kept))


# --- which model, and how hard it thinks -------------------------------------------------------------------


def _offered(daemon: Daemon, keys: KeyStore, engine_id: EngineId) -> tuple[str, ...]:
    """What the maker offers this person, asked at most once a day; Athena's own list where it is not asked.
    Raises EngineError when a program that lists its models does not."""
    if engine_id == "codex":
        program = cli.which(PROGRAMS["codex"])
        if program is None:
            raise EngineError(engine_mod.NOT_INSTALLED["codex"])
        return tuple(strongest.codex_offers(program))
    with _lock:
        kept = _listed.get(engine_id)
    if kept is not None and time.monotonic() - kept[0] < LISTED_S and engine_id == "openai_api":
        return kept[1]
    if engine_id != "openai_api":  # their lists are Athena's own, or no guide to the strongest
        plan = _plan_of(daemon, engine_id)
        own = [m["id"] for m in models.declared(engine_id, plan)]
        return tuple(dict.fromkeys([*_wanted(engine_id), *own]))
    found = models.listing(engine_id, keys, local_only=daemon.settings.local_only())
    if found["source"] != "provider":
        raise EngineError(found.get("reason") or "OpenAI did not list its models")
    names = tuple(m["id"] for m in found["models"])
    with _lock:
        _listed[engine_id] = (time.monotonic(), names)
    return names


def _wanted(engine_id: EngineId) -> tuple[str, ...]:
    return next(w for e, w in strongest.STRONGEST[MAKER_OF[engine_id]] if e == engine_id)


def _plan_of(daemon: Daemon, engine_id: EngineId) -> str | None:
    program = cli.which(PROGRAMS[engine_id]) if engine_id in PROGRAMS else None
    if program is None:
        return None
    return sign_in.status(engine_id, program, _folder(daemon, engine_id)).plan


def _model(daemon: Daemon, keys: KeyStore, way: Way, chosen: str) -> tuple[str, Phrase | None]:
    """The model this way asks, and why it cannot: the person's own choice, else the strongest there is."""
    if chosen and strongest.is_fable(chosen) and way.engine == "claude_code":
        if not strongest.fable_fits(_plan_of(daemon, way.engine)):  # their plan may have changed since
            return chosen, phrase("consult.fable")
        return chosen, None
    try:
        offered = _offered(daemon, keys, way.engine)
    except strongest.Unlisted:
        return chosen or way.wanted[0], _old(way.engine)
    except EngineError as e:
        return chosen or way.wanted[0], _coded(e.reason)
    if chosen:
        return chosen, None if chosen in offered else phrase("consult.not_offered", model=chosen)
    found = strongest.first_of(way.wanted, offered)
    if found is None:
        return way.wanted[0], phrase("consult.not_offered", model=way.wanted[0])
    return found, None


def _efforts(engine_id: EngineId, model: str) -> tuple[str, ...]:
    """How hard this model may be asked to think, least first; empty where nothing can be said about it."""
    top = ""
    if engine_id == "claude_code":
        top = strongest.CLAUDE_EFFORT
    elif engine_id == "codex" and (program := cli.which(PROGRAMS["codex"])) is not None:
        try:
            top = strongest.codex_offers(program).get(model, "")
        except EngineError:
            top = ""
    return strongest.EFFORTS[: strongest.EFFORTS.index(top) + 1] if top else ()


def _effort(engine_id: EngineId, model: str, chosen: str) -> str:
    efforts = _efforts(engine_id, model)
    return chosen if chosen in efforts else (efforts[-1] if efforts else "")


# --- the seats ----------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Table:
    """Who may be asked about one project's question, and why nobody is."""

    seats: list[ConsultSeat]
    off: Said | None
    simulated: bool


def _thinks_with(daemon: Daemon, keys: KeyStore, space_id: str) -> EngineId | None:
    try:
        return engine_mod.would_run(daemon, keys, space_id)[0]
    except EngineError:
        return None


def _stays(daemon: Daemon, with_engine: EngineId | None) -> Said | None:
    if daemon.settings.local_only():
        return said("consult.local_only")
    return said("consult.local_project") if with_engine == "local" else None


def _note(daemon: Daemon, engine_id: EngineId, model: str) -> Phrase | None:
    """That the plan or budget it uses is nearly used up, from a known reading alone (ADR 0072)."""
    from athena.usage.acting import PLAN_NAMES, PROVIDER_NAMES

    if daemon.usage.acting.hold(daemon, engine_id, model) is None:
        return None
    if engine_id in PLAN_NAMES:
        return phrase("consult.plan_low", plan=PLAN_NAMES[engine_id])
    return phrase("consult.budget_low", maker=PROVIDER_NAMES[MAKER_OF[engine_id]])


def _thought_by(engine_id: EngineId) -> KeyProvider | None:
    """Whose model she thinks with. The free trial's is Anthropic's too, though it is no way to ask one."""
    return "anthropic" if engine_id == "athena_trial" else MAKER_OF.get(engine_id)


def _seat(daemon: Daemon, keys: KeyStore, maker: KeyProvider, with_engine: EngineId | None) -> ConsultSeat:
    kept, simulated = allowed(daemon, maker), with_engine == "scripted"
    on = _on(kept, simulated)
    first, wanted = strongest.STRONGEST[maker][0]
    way = Way(first, wanted)
    model, why, effort = str(kept.get("model") or wanted[0]), None, ""
    if on and not simulated:
        pinned = cast("EngineId", kept.get("engine"))
        way = _way(daemon, keys, pinned, _wanted(pinned)) if MAKER_OF.get(pinned) == maker else way
        model, why = str(kept.get("model") or way.wanted[0]), way.why
        if why is None:
            model, why = _model(daemon, keys, way, str(kept.get("model") or ""))
        if why is None:
            effort = _effort(way.engine, model, str(kept.get("effort") or ""))
    elif not on:
        why = phrase("consult.off")
    seat: ConsultSeat = {"engine": way.engine, "model": model, "can": why is None, "maker": maker, "on": on}
    if effort:
        seat["effort"] = effort
    if why is not None:
        seat["why_code"] = why
    if with_engine is not None and _thought_by(with_engine) == maker:
        seat["same"] = True
    if on and why is None and not simulated and (note := _note(daemon, way.engine, model)) is not None:
        seat["note_code"] = note
    return seat


def table(daemon: Daemon, keys: KeyStore, space_id: str) -> Table:
    """The seats for a question of this project. Local-only, and a project whose own model is on this
    computer, answer before anything is looked at."""
    with_engine = _thinks_with(daemon, keys, space_id)
    simulated = with_engine == "scripted"
    off = _stays(daemon, with_engine)
    if off is not None:
        return Table([], off, simulated)
    return Table([_seat(daemon, keys, m, with_engine) for m in MAKERS], None, simulated)


def chosen(daemon: Daemon, there: Table) -> list[ConsultSeat]:
    """Whom a press asks: those that are on, at most `consult_seats`, the makers Athena does not think with
    first, since only they say something of their own."""
    most = int(daemon.usage.params.number("consult_seats"))
    on = [s for s in there.seats if s["on"]]
    return sorted(on, key=lambda s: "same" in s)[:most]


def build(daemon: Daemon, keys: KeyStore, seat: ConsultSeat, *, simulated: bool) -> Engine:
    """The engine of one seat, under every rule any other call keeps (local-only, a key's seal, an address off
    its manifest). Raises EngineError."""
    if simulated:
        from athena.consult.scripted import SeatEngine

        return SeatEngine(seat["maker"])
    return engine_mod.build_engine(
        keys,
        stored=seat["engine"],
        model=seat["model"],
        local_only=daemon.settings.local_only(),
        claude_folder=daemon.usage.accounts.folder(),
        effort=seat.get("effort", ""),
    )


# --- Settings, and the sheet of the first press -------------------------------------------------------


def _maker(
    daemon: Daemon,
    keys: KeyStore,
    maker: KeyProvider,
    counts: dict[KeyProvider, tuple[int, int]],
    *,
    simulated: bool,
    whole: bool,
) -> ConsultMaker:
    kept = allowed(daemon, maker)
    on = _on(kept, simulated)
    ways = _ways(daemon, keys, maker)
    pinned = [w for w in ways if on and w.engine == kept.get("engine")]
    way = pinned[0] if pinned else _best(ways)
    if simulated:  # nothing real is asked, so nothing real is missing
        way = replace(way, why=None, command=None)
    model, why = str(kept.get("model") or way.wanted[0]), way.why
    # its program is asked for its models on the sheet too, so that an older one says so before the yes; a
    # maker's own server is asked only by a person who allowed it, or in Settings
    look = on or whole or way.engine in PROGRAMS
    if why is None and not simulated and look and not daemon.settings.local_only():
        model, why = _model(daemon, keys, way, str(kept.get("model") or ""))
        if why is not None and why["code"] == "consult.old":
            way = replace(way, command=UPDATE[way.engine])
    taken, left = counts.get(maker, (0, 0))
    out: ConsultMaker = {
        "maker": maker,
        "on": on,
        "engine": way.engine,
        "model": model,
        "plan": way.plan,
        "ready": why is None,
        "taken": taken,
        "left": left,
    }
    if on and kept.get("since"):
        out["since"] = str(kept["since"])
    if why is not None:
        out["why_code"] = why
    if way.command is not None:
        out["command"] = way.command
    if why is None and way.note is not None and not simulated:
        out["note_code"] = way.note
    if whole and why is None and not simulated:
        out["models"] = list(_offered(daemon, keys, way.engine))
        out["efforts"] = list(_efforts(way.engine, model))
    if (
        not simulated
        and why is None
        and (effort := _effort(way.engine, model, str(kept.get("effort") or "")))
    ):
        out["effort"] = effort
    return out


def makers(daemon: Daemon, keys: KeyStore, *, whole: bool = False, again: bool = False) -> ConsultMakers:
    """Every maker as it stands here. `whole` (Settings) lists what else may be asked; `again` ("Check again")
    looks anew at programs, sign-ins and lists. No prompt is sent by either."""
    from athena.consult.store import counts

    if again:
        cli.look_again()
        sign_in.forget()
        strongest.forget()
        with _lock:
            _listed.clear()
    with_engine = _thinks_with(daemon, keys, "")
    kept = counts(daemon)
    out: ConsultMakers = {
        "makers": [
            _maker(daemon, keys, m, kept, simulated=with_engine == "scripted", whole=whole) for m in MAKERS
        ]
    }
    if (off := _stays(daemon, None)) is not None:
        out["off_code"] = off.code
    return out


def set_maker(daemon: Daemon, keys: KeyStore, maker: str, body: dict[str, Any]) -> ConsultMakers:
    """Switches a maker on or off, or names its model or effort. Switching on is the person's consent, and it
    is for the way that is there now."""
    if maker not in MAKERS or not body or not set(body) <= {"on", "model", "effort"}:
        raise ApiError("bad_request", "send on, model or effort for a maker Athena knows")
    named = maker
    kept = allowed(daemon, named)
    simulated = _thinks_with(daemon, keys, "") == "scripted"
    if "on" in body:
        if not isinstance(body["on"], bool):
            raise ApiError("bad_request", "on must be true or false")
        if body["on"] and (off := _stays(daemon, None)) is not None:
            raise ApiError("bad_request", off)
        if body["on"] and not _on(kept, simulated):
            way = _best(_ways(daemon, keys, named))
            if way.why is not None and not simulated:
                raise ApiError("bad_request", codes.of(way.why))
            if way.engine != kept.get("engine"):  # another way's model may not be this one's
                kept.pop("model", None)
                kept.pop("effort", None)
            kept.update(engine=way.engine, simulated=simulated, since=clock.now().date().isoformat())
        kept["on"] = body["on"]
    if "model" in body:
        _choose(daemon, keys, named, kept, body["model"], simulated=simulated)
    if "effort" in body:
        effort = body["effort"]
        if effort != "" and effort not in strongest.EFFORTS:
            raise ApiError("bad_request", "effort is one the model takes, or empty")
        kept["effort"] = effort
    _keep(daemon, named, kept)
    return makers(daemon, keys, whole=True)


def _choose(
    daemon: Daemon, keys: KeyStore, maker: KeyProvider, kept: dict[str, Any], model: Any, *, simulated: bool
) -> None:
    if not isinstance(model, str) or len(model) > MODEL_MAX:
        raise ApiError("bad_request", f"a model's name is at most {MODEL_MAX} characters")
    model = model.strip()
    if model and not simulated:
        ways = _ways(daemon, keys, maker)
        way = next((w for w in ways if w.engine == kept.get("engine")), None) or _best(ways)
        why = _model(daemon, keys, way, model)[1]
        if why is not None:
            raise ApiError("bad_request", codes.of(why))
    kept["model"] = model
