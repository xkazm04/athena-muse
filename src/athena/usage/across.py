"""What Athena can think with on all of the person's computers, as one list (ADR 0118).

Each computer knows its own ways: the plans its programs are signed in to, the keys it keeps, the model it
runs by itself. The hello that paired computers say to each other every half a minute (`peer/presence.py`)
carries them, to a computer and never to a phone. What another computer says is typed again, key by key,
before anything here reads it.

A plan that several computers are signed in to is one plan: its use is the whole account's, so the newest
reading is right for all of them. They know it by a mark made from the account; the account itself is never
sent, and what cannot be shown to be the same stays two. How much room a way has is worked out here, by this
computer's settings, at the moment it is asked for."""

from __future__ import annotations

import math
import re
import threading
import typing
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.clock import iso, parse_iso
from athena.contracts import (
    USAGE_BUDGET_MAX,
    EngineId,
    TrialState,
    UsageAcross,
    UsageOn,
    UsagePace,
    UsagePlanState,
    UsageProvider,
    UsageRoom,
    UsageSpent,
    UsageTrial,
    UsageWay,
    UsageWayKind,
    UsageWindow,
)
from athena.trial import address
from athena.usage.acting import MODEL_WEEK, next_month
from athena.usage.money import PROVIDER_OF
from athena.usage.pace import elapsed
from athena.usage.readers import WEEK_S, name_of, window_label

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.peer.listener import PeerHost
    from athena.usage.acting import Acting
    from athena.usage.money import Money
    from athena.usage.params import Params
    from athena.usage.plans import Plans

#: One computer's ways, and one plan's limits, as many as another computer reads of them.
WAYS_MAX = 20
WINDOWS_MAX = 12
#: What each engine is, and whose. Another computer's word for it is never taken.
PLANS: dict[EngineId, UsageProvider] = {
    "claude_code": "anthropic",
    "codex": "openai",
    "muse_code": "meta",
}
ENGINE_OF: dict[UsageProvider, EngineId] = {provider: engine for engine, provider in PROVIDER_OF.items()}
#: The lasting order of the list: the eye learns where a thing stands.
PROVIDERS: tuple[UsageProvider, ...] = ("anthropic", "openai", "meta")
KINDS: tuple[UsageWayKind, ...] = ("plan", "key", "trial", "local")
TRIAL_STATES: tuple[str, ...] = typing.get_args(TrialState)
#: A plan in one of these states is no way she can go: nobody asked for it, or it is not there.
NOT_A_WAY: tuple[UsagePlanState, ...] = ("off", "not_installed", "local_only")
STATES: tuple[str, ...] = typing.get_args(UsagePlanState)
PACES: tuple[str, ...] = typing.get_args(UsagePace)

_ID = re.compile(r"[a-z_]{1,20}(?::[A-Za-z0-9_-]{1,60}){0,2}", re.ASCII)
_MARK = re.compile(r"[0-9a-f]{24}", re.ASCII)
_MONTH = re.compile(r"\d{4}-(?:0[1-9]|1[0-2])", re.ASCII)
_WINDOW = re.compile(r"session|week|window:[1-9]\d{0,6}", re.ASCII)


@dataclass(frozen=True)
class Told:
    """One way as the computer that has it tells of it."""

    id: str
    engine: EngineId
    state: UsagePlanState = "ok"
    in_use: bool = False
    model: str | None = None  # what its Athena thinks with this way, when it is in use there
    who: str | None = None  # the account's mark (`accounts.mark`)
    name: str | None = None  # the person's own name for the account
    plan: str | None = None
    windows: tuple[UsageWindow, ...] = ()
    spent: UsageSpent | None = None
    trial: UsageTrial | None = None

    @property
    def kind(self) -> UsageWayKind:
        if self.engine == "athena_trial":
            return "trial"
        return "plan" if self.engine in PLANS else "key" if self.engine in PROVIDER_OF else "local"

    @property
    def provider(self) -> UsageProvider | None:
        return PLANS.get(self.engine) or PROVIDER_OF.get(self.engine)

    def read_at(self) -> datetime | None:
        read = [at for w in self.windows if (at := parse_iso(w["read_at"])) is not None]
        return max(read, default=None)


@dataclass(frozen=True)
class Heard:
    """What another computer said last. `ways` is None when it never told of any: it was not reached since
    this Athena started, or the Athena there is older than this."""

    online: bool
    ways: tuple[Told, ...] | None = None
    at: datetime | None = None

    def tells(self) -> tuple[Any, ...]:
        """What is news in it. When a figure was read and what a month will come to move by themselves."""
        ways = [
            (
                replace(t, windows=(), spent=None),
                [{k: v for k, v in w.items() if k != "read_at"} for w in t.windows],
                {k: v for k, v in (t.spent or {}).items() if k != "forecast_usd"},
            )
            for t in self.ways or ()
        ]
        return self.online, self.ways is None, ways


# --- on the wire --------------------------------------------------------------------------------------------


def to_wire(told: Told) -> dict[str, Any]:
    """One way for another computer of the person's. What it can work out by itself is not sent."""
    out: dict[str, Any] = {
        "id": told.id,
        "engine": told.engine,
        "state": told.state,
        "in_use": told.in_use,
    }
    for key in ("model", "who", "name", "plan", "spent", "trial"):
        value = getattr(told, key)
        if value is not None:
            out[key] = value
    if told.windows:
        sent = ("id", "used_pct", "resets_at", "length_s", "read_at", "pace", "run_out_at", "unused_pct")
        out["windows"] = [{k: w[k] for k in sent if k in w} for w in told.windows]  # type: ignore[literal-required]
    return out


def clean(raw: object) -> tuple[Told, ...] | None:
    """Another computer's ways off its hello, each value typed again; None when it told of none at all. The
    peer holds a token this computer made, but its answer is still data."""
    if not isinstance(raw, list):
        return None
    out: dict[str, Told] = {}
    for one in raw[:WAYS_MAX]:
        told = _told(one)
        if told is not None:
            out.setdefault(told.id, told)
    return tuple(out.values())


def _told(raw: object) -> Told | None:
    if not isinstance(raw, Mapping):
        return None
    way, engine, state = raw.get("id"), raw.get("engine"), raw.get("state")
    if not isinstance(way, str) or not _ID.fullmatch(way):
        return None
    if engine not in PLANS and engine not in PROVIDER_OF and engine not in ("local", "athena_trial"):
        return None
    told = Told(
        way, cast("EngineId", engine), in_use=raw.get("in_use") is True, model=name_of(raw.get("model"))
    )
    if told.kind == "local":
        return told
    if told.kind == "trial":
        trial = _trial(raw.get("trial")) if address.offered() else None
        return None if trial is None else replace(told, trial=trial)
    if told.kind == "key":
        spent = _spent(raw.get("spent"))
        return None if spent is None else replace(told, spent=spent)
    who, windows = raw.get("who"), raw.get("windows")
    kept: dict[str, UsageWindow] = {}
    for one in windows[:WINDOWS_MAX] if isinstance(windows, list) else []:
        window = _window(one)
        if window is not None:
            kept.setdefault(window["id"], window)
    return replace(
        told,
        state=cast("UsagePlanState", state) if state in STATES else "unreadable",
        who=who if isinstance(who, str) and _MARK.fullmatch(who) else None,
        name=name_of(raw.get("name")),
        plan=name_of(raw.get("plan")),
        windows=tuple(kept.values()),
    )


def _number(value: object, most: float) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        return None
    return float(value) if 0 <= value <= most else None


def _time(value: object) -> str | None:
    when = parse_iso(value) if isinstance(value, str) else None
    return iso(when) if when is not None else None


def _window(raw: object) -> UsageWindow | None:
    if not isinstance(raw, Mapping):
        return None
    ident, read_at = raw.get("id"), _time(raw.get("read_at"))
    if not isinstance(ident, str) or read_at is None:
        return None
    model = name_of(ident.removeprefix(MODEL_WEEK)) if ident.startswith(MODEL_WEEK) else None
    if model is None and not _WINDOW.fullmatch(ident):
        return None
    pace = raw.get("pace")
    out: UsageWindow = {
        "id": f"{MODEL_WEEK}{model}" if model is not None else ident,
        "label": window_label(ident),
        "state": "ok",
        "read_at": read_at,
        "pace": cast("UsagePace", pace) if pace in PACES else "unknown",
    }
    used, unused = _number(raw.get("used_pct"), 100), _number(raw.get("unused_pct"), 100)
    length = _number(raw.get("length_s"), 366 * 86400)
    if used is not None:
        out["used_pct"] = used
    if unused is not None:
        out["unused_pct"] = unused
    if length:
        out["length_s"] = int(length)
    if (resets := _time(raw.get("resets_at"))) is not None:
        out["resets_at"] = resets
    if (runs_out := _time(raw.get("run_out_at"))) is not None:
        out["run_out_at"] = runs_out
    return out


def _spent(raw: object) -> UsageSpent | None:
    if not isinstance(raw, Mapping):
        return None
    month, spent, held = (
        raw.get("month"),
        _number(raw.get("spent_usd"), 1e9),
        _number(raw.get("held_usd"), 1e9),
    )
    if not isinstance(month, str) or not _MONTH.fullmatch(month) or spent is None or held is None:
        return None
    out: UsageSpent = {"month": month, "spent_usd": spent, "held_usd": held, "cost_estimated": True}
    budget, ahead = _number(raw.get("budget_usd"), USAGE_BUDGET_MAX), _number(raw.get("forecast_usd"), 1e9)
    unpriced = _number(raw.get("unpriced_calls"), 1e9)
    if budget:
        out["budget_usd"] = budget
        out["used_pct"] = round((spent + held) / budget * 100, 6)
    if ahead is not None:
        out["forecast_usd"] = ahead
    if unpriced:
        out["unpriced_calls"] = int(unpriced)
    return out


def _trial(raw: object) -> UsageTrial | None:
    if not isinstance(raw, Mapping) or raw.get("state") not in TRIAL_STATES:
        return None
    granted, left = _number(raw.get("granted_usd"), 1e6), _number(raw.get("left_usd"), 1e6)
    if granted is None or left is None:
        return None
    out: UsageTrial = {
        "kind": "month" if raw.get("kind") == "month" else "gift",
        "state": cast("TrialState", raw["state"]),
        "granted_usd": granted,
        "left_usd": left,
    }
    if (until := _time(raw.get("until"))) is not None:
        out["until"] = until
    return out


# --- the list -----------------------------------------------------------------------------------------------


@dataclass
class _Way:
    """One way, as each computer that has it told of it: the one that answers first, then by name."""

    told: list[tuple[Told, str]] = field(default_factory=list)  # and on which computer, "" for this one
    on: dict[str, UsageOn] = field(default_factory=dict)
    ids: list[str] = field(default_factory=list)


class Across:
    def __init__(
        self, params: Params, plans: Plans, money: Money, acting: Acting, changed: Callable[[], None]
    ) -> None:
        self._params, self._plans, self._money, self._acting = params, plans, money, acting
        self._changed = changed
        self._host: PeerHost | None = None
        self._heard: dict[str, Heard] = {}
        self._lock = threading.Lock()

    def join(self, host: PeerHost, daemon: Daemon) -> None:
        """This computer's ways go with its hello to the person's other computers, and theirs are kept."""
        self._host = host
        host.hello_to_pc.append(lambda: {"usage": [to_wire(t) for t in self.own(daemon)]})
        host.presence.readers.append(self.hear)

    def hear(self, peer_id: str, status: int, body: Mapping[str, Any] | None) -> None:
        """One look at another computer: its hello, or that it did not answer. One that took this computer out
        (401) has nothing more to tell it."""
        with self._lock:
            before = self._heard.get(peer_id)
            if body is not None:
                after = Heard(True, clean(body.get("usage")), clock.now())
            elif before is None or status == 401:
                after = Heard(False)
            else:
                after = replace(before, online=False)
            self._heard[peer_id] = after
        if before is None or before.tells() != after.tells():
            self._changed()

    # --- this computer's own --------------------------------------------------------------------------------

    def own(self, daemon: Daemon, now: datetime | None = None) -> list[Told]:
        """This computer's ways, in use or watched. Reads rows only; starts nothing."""
        now = now or clock.now()
        runs = self._acting.runs(daemon)
        out: list[Told] = []

        def add(told: Told, active: bool = True) -> None:
            used = active and told.engine in runs
            out.append(replace(told, in_use=used, model=name_of(runs[told.engine]) if used else None))

        for plan in self._plans.view(daemon, now):
            if plan["state"] in NOT_A_WAY:
                continue
            source = plan["source"]
            named = plan.get("account_id") is not None and not self._plans.is_own(source)
            add(
                Told(
                    source,
                    plan["engine"],
                    plan["state"],
                    # signed out here, it is not that account's: another computer's figures do not stand
                    who=self._plans.who(source) if plan["state"] != "signed_out" else None,
                    name=plan["label"] if named else None,
                    plan=plan.get("plan"),
                    windows=tuple(plan["windows"]),
                ),
                plan["active"],
            )
        if "muse_code" in runs:  # a plan whose limits no program tells
            add(Told("plan:muse_code", "muse_code", "unread"))
        for key in self._money.view(daemon, now):
            spent = cast("UsageSpent", {k: v for k, v in key.items() if k not in ("provider", "real")})
            add(Told(f"key:{key['provider']}", ENGINE_OF[key["provider"]], spent=spent))
        trial = daemon.trial.view()
        if "left_usd" in trial:  # there is a pass, and our service told what it has
            month = any(g["kind"] == "month" for g in trial["grants"])
            stands: UsageTrial = {
                "kind": "month" if month else "gift",
                "state": trial["state"],
                "granted_usd": trial["granted_usd"],
                "left_usd": trial["left_usd"],
            }
            if "until" in trial:
                stands["until"] = trial["until"]
            add(Told("trial", "athena_trial", trial=stands))
        if "local" in runs:
            add(Told("local", "local"))
        return out

    # --- all of them ---------------------------------------------------------------------------------------

    def view(self, daemon: Daemon, now: datetime | None = None) -> UsageAcross:
        """Every way on every computer, as it stands at `now`."""
        now = now or clock.now()
        ways: dict[tuple[str, ...], _Way] = {}
        silent: list[UsageOn] = []

        def put(told: Told, on: UsageOn, where: str) -> None:
            same = ("account", told.engine, told.who) if told.who is not None else (where, told.id)
            way = ways.setdefault(same, _Way())
            way.told.append((told, where))
            way.ids.append(f"{where}/{told.id}" if where else told.id)
            if where not in way.on or (on["in_use"] and not way.on[where]["in_use"]):
                way.on[where] = on

        host = self._host
        name = host.identity.identity.name if host is not None else ""
        for told in self.own(daemon, now):
            put(told, _on(name, told, online=True), "")
        others = [r for r in host.registry.rows() if r.kind == "pc"] if host is not None else []
        with self._lock:  # a computer that was taken out takes along what it said
            self._heard = {r.peer_id: self._heard.get(r.peer_id) or Heard(False) for r in others}
            all_heard = dict(self._heard)
        for row in sorted(others, key=lambda r: (r.name.casefold(), r.peer_id)):
            heard = all_heard[row.peer_id]
            if heard.ways is None:
                silent.append(
                    {"name": row.name, "online": heard.online, "in_use": False, "peer_id": row.peer_id}
                )
                continue
            for told in heard.ways:
                on = _on(row.name, told, online=heard.online)
                on["peer_id"] = row.peer_id
                if heard.at is not None:
                    on["said"] = iso(heard.at)
                put(told, on, row.peer_id)
        holds = {h["source"] for h in self._acting.holding(daemon, now)}
        out = [self._way(way, holds, now) for way in ways.values()]
        out.sort(key=_place)
        return {"ways": out, "silent": silent}

    def _way(self, way: _Way, holds: set[str], now: datetime) -> UsageWay:
        aged = [self._aged(told, now, here=not where) for told, where in way.told]
        read = [t.read_at() for t in aged]
        # the newest reading of the account; one that stands before one that does not
        never = datetime.min.replace(tzinfo=UTC)
        best = max(range(len(aged)), key=lambda i: (aged[i].state == "ok", read[i] or never, -i))
        told = aged[best]
        out: UsageWay = {
            "id": way.ids[0],
            "kind": told.kind,
            "engine": told.engine,
            "on": list(way.on.values()),
            "state": told.state,
            "room": "ok",
            "windows": list(told.windows),
        }
        if told.provider is not None:
            out["provider"] = told.provider
        for key in ("name", "plan"):
            said = next((v for t in (told, *aged) if (v := getattr(t, key)) is not None), None)
            if said is not None:
                out[key] = said
        if told.spent is not None:
            out["spent"] = told.spent
        if told.trial is not None:
            out["trial"] = told.trial
        models = [on["model"].lower() for on in out["on"] if on["online"] and "model" in on]
        out["room"], first, until = self._room(told, models)
        if first is not None:
            out["first"] = first
        if until is not None:
            out["until"] = iso(until)
        if holds.intersection(way.ids):
            out["holds"] = True
        return out

    def _aged(self, told: Told, now: datetime, *, here: bool) -> Told:
        """Another computer's figures, as they stand now: it said them a while ago, or is off since."""
        if here or told.kind != "plan":
            return told
        read = told.read_at()
        old = told.state == "ok" and (read is None or self._plans.too_old(read, now))
        windows = tuple(_at(w, now) for w in told.windows)
        return replace(told, state="stale" if old else told.state, windows=windows)

    def _room(self, told: Told, models: list[str]) -> tuple[UsageRoom, str | None, datetime | None]:
        """How much room is left, the window that ends her work first, and when there is room again."""
        if told.kind == "local":
            return "ok", None, None
        if told.trial is not None:
            state, trial = told.trial["state"], told.trial
            if state in ("used_up", "stopped"):
                return "out", None, None
            share = self._params.number("trial_low_pct") / 100
            low = trial["left_usd"] <= trial["granted_usd"] * share
            return "low" if low else "ok" if state == "active" else "unknown", None, None
        if told.kind == "key":
            used = told.spent.get("used_pct") if told.spent is not None else None
            if told.spent is not None and used is not None and used >= 100:
                return "out", None, next_month(told.spent["month"])
            near = used is not None and used >= self._params.number("notify_budget_pct")
            return "low" if near else "ok", None, None

        def counts(window: UsageWindow) -> bool:
            """One model's own week ends only what runs on that model."""
            if "used_pct" not in window or window["state"] != "ok":
                return False
            model = window["id"].removeprefix(MODEL_WEEK)
            return model == window["id"] or any(model in m for m in models)

        known = [w for w in told.windows if counts(w)]
        if told.state != "ok" or not known:
            return "unknown", None, None
        full = [w for w in known if w["used_pct"] >= self._params.number("hold_at_pct")]
        if full:
            resets = [parse_iso(w["resets_at"]) if "resets_at" in w else None for w in full]
            last = next((i for i, r in enumerate(resets) if r is None), None)
            if last is not None:  # one reset not known: when there is room again is not known either
                return "out", full[last]["id"], None
            last = max(range(len(full)), key=lambda i: cast("datetime", resets[i]))
            return "out", full[last]["id"], resets[last]
        early = [(at, w["id"]) for w in known if (at := self._runs_out(w)) is not None]
        if early:
            return "low", min(early)[1], None
        return "ok", max(known, key=lambda w: (w["used_pct"], -w.get("length_s", 0)))["id"], None

    def _runs_out(self, window: UsageWindow) -> datetime | None:
        """When it runs out, if that is well before it starts again: the setting's hours are of a week, and a
        shorter window takes its share of them."""
        at = parse_iso(window["run_out_at"]) if "run_out_at" in window else None
        reset = parse_iso(window["resets_at"]) if "resets_at" in window else None
        if at is None or reset is None:
            return None
        share = min(1.0, window.get("length_s", WEEK_S) / WEEK_S)
        return at if reset - at >= timedelta(hours=self._params.number("notify_early_h")) * share else None


def _on(name: str, told: Told, *, online: bool) -> UsageOn:
    out: UsageOn = {"name": name, "online": online, "in_use": told.in_use}
    if told.model is not None:
        out["model"] = told.model
    return out


def _at(window: UsageWindow, now: datetime) -> UsageWindow:
    """A window another computer read, at `now`: past its reset nothing is known of it."""
    reset = parse_iso(window["resets_at"]) if "resets_at" in window else None
    if reset is not None and reset <= now:
        gone_by = {"used_pct", "resets_at", "elapsed_pct", "run_out_at", "unused_pct"}
        left = {k: v for k, v in window.items() if k not in gone_by}
        return cast("UsageWindow", {**left, "state": "rolled", "pace": "unknown"})
    out = window.copy()
    gone = elapsed(reset, window.get("length_s"), now)
    if gone is not None:
        out["elapsed_pct"] = round(gone * 100, 1)
    return out


def _place(way: UsageWay) -> tuple[int, int, bool, str, str]:
    provider = PROVIDERS.index(way["provider"]) if "provider" in way else len(PROVIDERS)
    here = "peer_id" not in way["on"][0]
    return provider, KINDS.index(way["kind"]), not here, way.get("name", "").casefold(), way["id"]
