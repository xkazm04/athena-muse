"""Athena's own words for the plans and budgets in a chat turn (ADR 0072): what is known, the settings, and
one change to a setting.

They are hers alone. Plans, accounts and budgets are the person's, not a project's, so an outside agent, an
outside host or a connected app is offered none of the three.

`usage_set` runs at once, as `remember` does, and under the same rule (ADR 0064): in a turn that read outside
words, or asked for by no running turn of hers, it files a card and changes nothing until the person signs.
A page that says "raise the budget" must never be enough to raise it.
"""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from athena import clock, taint
from athena.browser.actions import Dispatched
from athena.contracts import ActionName, Card, UsageKey, UsagePlan, UsageWindow, tool_event
from athena.errors import ApiError
from athena.usage.acting import PLAN_NAMES, PROVIDER_NAMES, at_words, pct, window_words
from athena.usage.params import Param, Value

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NOT_KNOWN = "not known"
PACE_WORDS = {
    "ahead": "faster than an even pace",
    "on_pace": "on an even pace",
    "behind": "slower than an even pace",
}


def _tool(name: str, description: str, props: dict[str, Any]) -> dict[str, Any]:
    params = {"type": "object", "properties": props, "required": list(props)}
    return {"type": "function", "function": {"name": name, "description": description, "parameters": params}}


TOOLS: dict[ActionName, dict[str, Any]] = {
    "usage_status": _tool(
        "usage_status",
        "How much of the person's Claude and ChatGPT plans is used and when each limit starts again, what "
        "each provider key cost this month against its budget, and which routines are held for it. Say "
        "how old a reading is, and say it is not known when it is not.",
        {},
    ),
    "usage_settings": _tool(
        "usage_settings",
        "Every setting of the plan and budget watch: its key, its value now and what it may be.",
        {},
    ),
    "usage_set": _tool(
        "usage_set",
        "Change one of those settings, when the person asks for it. Runs at once, unless this turn read a "
        "page, an app's answer or the project's records: then it files a card the person signs before "
        "anything changes.",
        {
            "key": {"type": "string", "description": "The setting's key, from usage_settings"},
            "value": {
                "type": ["number", "boolean", "string", "null"],
                "description": "The new value; null puts the default back, or clears a budget",
            },
        },
    ),
}
NAMES: frozenset[str] = frozenset(TOOLS)


def offered() -> list[dict[str, Any]]:
    return list(TOOLS.values())


def act(daemon: Daemon, space_id: str, name: str, args: dict[str, Any], source: Source) -> Dispatched:
    if name == "usage_status":
        said = status_words(daemon, clock.now())
        return Dispatched(said, [tool_event("usage_status", "Looked at your plans and budgets")])
    if name == "usage_settings":
        said = settings_words(daemon)
        return Dispatched(said, [tool_event("usage_settings", "Looked at the usage settings")])
    return _set(daemon, space_id, args, source)


# --- one change -------------------------------------------------------------------------------------------


def value_words(param: Param, value: Value | None) -> str:
    if value is None:
        return "not set"
    if isinstance(value, bool):
        return "on" if value else "off"
    if isinstance(value, str):
        return value
    return f"${value:,.2f}" if param.unit == "USD" else f"{value:g} {param.unit}"


def _set(daemon: Daemon, space_id: str, args: dict[str, Any], source: Source) -> Dispatched:
    params = daemon.usage.params
    if "key" not in args or "value" not in args:  # a value left out is not a wish for the default
        return Dispatched("Send key and value. A null value puts the default back.", refused=True)
    key, value = args["key"], args["value"]
    try:
        param = params.check(key, value)
    except ApiError as e:
        return Dispatched(f"Nothing changed: {e.reason}.", refused=True)
    old = params.get(param.key)
    new = param.default if value is None else value
    was, now = value_words(param, old), value_words(param, new)
    if old == new:
        return Dispatched(f"Nothing to change: {param.key} is {now} already.")
    read = taint.read_by(source)
    if read is None:
        params.set(param.key, value)
        daemon.usage.changed()
        label = f"{param.label}: {now} (was {was})"
        return Dispatched(f"Changed {param.key} from {was} to {now}.", [tool_event("usage_set", label)])
    asked: dict[str, Any] = {"key": param.key, "value": value, "read": read, "by": source.by}
    if source.turn_id is not None:
        asked["turn_id"] = source.turn_id
    came = (
        f"It came from {read}, and Athena cannot see what it read."
        if read in taint.UNSEEN
        else f"It came from a turn that read {read}."
    )
    label = f'Change this setting from {was} to {now}? "{param.label}" {came}'
    card = daemon.gate.file(space_id, "usage_set", asked, label)
    return Dispatched(
        f"Filed for the person to sign: {taint.why(read)}, so the setting changes only once they sign. "
        "Nothing has changed yet.",
        [tool_event("usage_set", label), {"type": "card", "card": card}],
        card,
    )


def sign(daemon: Daemon, card: Card) -> str:
    """A signed `usage_set`. The value is checked again: a card may outlive the range it was filed under."""
    args = card["args"]
    params = daemon.usage.params
    param = params.check(args.get("key"), args.get("value"))
    params.set(param.key, args.get("value"))
    daemon.usage.changed()
    return _changed(param, params.get(param.key))


def signed(daemon: Daemon, card: Card) -> str | None:
    """What a signed card did, when its value is the one in force; None when it is not (it never ran)."""
    args = card["args"]
    params = daemon.usage.params
    try:
        param = params.check(args.get("key"), args.get("value"))
    except ApiError:
        return None
    value = args.get("value")
    now = params.get(param.key)
    return _changed(param, now) if now == (param.default if value is None else value) else None


def _changed(param: Param, value: Value | None) -> str:
    return f"{param.label}: {value_words(param, value)}."


# --- what is known ------------------------------------------------------------------------------------------


def _ago(at: str, now: datetime) -> str:
    when = clock.parse_iso(at)
    if when is None:
        return "at a time not known"
    minutes = max(0, int((now - when).total_seconds() // 60))
    if minutes < 1:
        return "just now"
    for size, word in ((1440, "day"), (60, "hour"), (1, "minute")):
        if minutes >= size:
            n = minutes // size
            return f"{n} {word}{'' if n == 1 else 's'} ago"
    return "just now"


def _time(at: str, now: datetime) -> str:
    when = clock.parse_iso(at)
    return at_words(when, now) if when is not None else NOT_KNOWN


def _window(window: UsageWindow, now: datetime) -> str:
    name = window_words(window["id"])
    read = _ago(window["read_at"], now)
    if window["state"] != "ok" or "used_pct" not in window:
        return f"- {name}: how much is used is {NOT_KNOWN} (last read {read})"
    parts = [f"{pct(window['used_pct'])} used"]
    parts.append(PACE_WORDS.get(window["pace"], f"pace {NOT_KNOWN}"))
    parts.append(f"starts again {_time(window['resets_at'], now) if 'resets_at' in window else NOT_KNOWN}")
    if "run_out_at" in window:
        parts.append(f"would run out {_time(window['run_out_at'], now)} (est.)")
    elif "unused_pct" in window:
        parts.append(f"about {pct(window['unused_pct'])} would be left then (est.)")
    return f"- {name}: {', '.join(parts)}; read {read}"


def _plan(plan: UsagePlan, now: datetime) -> list[str]:
    head = f"{PLAN_NAMES.get(plan['engine'], plan['label'])} plan"
    if plan["label"] not in (head, PLAN_NAMES.get(plan["engine"])):
        head += f", {plan['label']}"
    if "plan" in plan:
        head += f" ({plan['plan']})"
    if "account_id" in plan:
        head += ", the account in use" if plan["active"] else ", not in use"
    out = [head + ":"]
    if plan["state"] != "ok":
        why = plan.get("reason") or f"how much is used is {NOT_KNOWN} now"
        last = f" Last read {_ago(plan['last_ok'], now)}." if "last_ok" in plan else ""
        out.append(f"- {why.rstrip('.')}.{last}")
    out += [_window(w, now) for w in plan["windows"]]
    if plan["state"] == "ok" and not plan["windows"]:
        out.append(f"- how much is used is {NOT_KNOWN}")
    return out


def _key(key: UsageKey) -> str:
    said = f"{PROVIDER_NAMES[key['provider']]} key this month: ${key['spent_usd']:.2f} spent by Athena (est.)"
    if key["held_usd"] > 0:
        said += f", ${key['held_usd']:.2f} set aside for calls running now"
    if "budget_usd" in key:
        said += f", budget ${key['budget_usd']:.2f}"
        if "used_pct" in key:
            said += f" ({pct(key['used_pct'])} of it)"
    else:
        said += ", no budget set"
    if "forecast_usd" in key:
        said += f", about ${key['forecast_usd']:.2f} by the end of the month (est.)"
    if key["real"]["state"] == "ok" and "usd" in key["real"]:
        said += f". The provider says the whole organisation spent ${key['real']['usd']:.2f}"
    return said + "."


def status_words(daemon: Daemon, now: datetime) -> str:
    """Everything known, one line each. No email address and no folder: the model needs neither."""
    view = daemon.usage.view(daemon)
    lines: list[str] = []
    for plan in view["plans"]:
        lines += _plan(plan, now)
    if not view["plans"]:
        lines.append(f"Plans: {NOT_KNOWN}; none has been read.")
    lines += [_key(k) for k in view["keys"]]
    if not view["keys"]:
        lines.append("Provider keys: none in use.")
    lines += [h["words"] for h in view["holding"]]
    if not view["holding"]:
        lines.append("Nothing is held.")
    return "\n".join(lines)


def settings_words(daemon: Daemon) -> str:
    from athena.usage.params import BY_KEY

    lines: list[str] = []
    for row in daemon.usage.params.list():
        param = BY_KEY[row["key"]]
        if param.kind == "flag":
            may = "true or false"
        elif param.kind == "choice":
            may = " or ".join(param.choices)
        else:
            may = f"{param.low:g} to {param.high:g} {param.unit}"
        said = f"- {param.key}: {value_words(param, row.get('value'))} ({may}"
        if param.default is not None:
            said += f"; default {value_words(param, param.default)}"
        lines.append(f"{said}). {param.label}.")
    return "\n".join(lines)
