"""A hold on switching (ADR 0055): a project that replays before switching keeps its engine until the new
one has passed a replay on the project's own examples.

Opt-in per project (`spaces.replay_hold`), off by default, with its own agreement bar
(`spaces.replay_bar`, REPLAY_BAR_DEFAULT until set). While it is on, a change of the engine the project
runs on is held when the engine and model it would move to have no passing replay here:

- choosing the project's own engine and model (`POST /spaces/{id}/engine`);
- putting the project back on the Settings choice (`DELETE /spaces/{id}/engine`);
- changing the Settings choice (`POST /settings/engine`) while the project follows it.

A project with fewer than REPLAY_MIN judged examples holds every switch: no replay over so few is
evidence (ADR 0063). Otherwise the project's newest replay with an arm on that engine and model, started
in the last REPLAY_FRESH_DAYS, decides: it passes when it finished, read the project's examples (at
least REPLAY_MIN, min(stored, REPLAY_MAX) of them, every decline among them: `run.short_of`), made no
forbidden send and agreed with the person at or above the project's bar as it is now. Its pass holds
only while the project's examples are the ones it read (`run.stale`): a new judgement, a changed mark
or an example taken out voids it. A newer failing replay outranks an older passing one. Moving to the
engine and model the project already runs on is no switch.

The person can always switch: `override` does it, and a receipt in the project (ADR 0041) records what
was switched and why it was held.
"""

from __future__ import annotations

import json
from datetime import timedelta
from typing import TYPE_CHECKING, Any

from athena import clock
from athena import engine as engine_mod
from athena.contracts import (
    REPLAY_BAR_DEFAULT,
    REPLAY_BAR_MIN,
    REPLAY_FRESH_DAYS,
    REPLAY_MIN,
    EngineId,
    ReplayHold,
)
from athena.errors import ApiError
from athena.replay import examples
from athena.replay import run as replays

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.keys import KeyStore

ACTION = "engine_switch"  # a receipt's action when the person switches over a hold


def setting(daemon: Daemon, space_id: str) -> ReplayHold:
    daemon.spaces.get(space_id)  # unknown_ref first; the core has no engine of its own to hold
    row = daemon.store.query("SELECT replay_hold, replay_bar FROM spaces WHERE id = ?", (space_id,))[0]
    return {
        "on": bool(row["replay_hold"]),
        "bar": int(row["replay_bar"]) if row["replay_bar"] is not None else REPLAY_BAR_DEFAULT,
        "fresh_days": REPLAY_FRESH_DAYS,
    }


def set_setting(daemon: Daemon, space_id: str, body: dict[str, Any]) -> ReplayHold:
    """`{on, bar?}`: turns the hold on or off and, when sent, sets the agreement it asks for."""
    daemon.spaces.get(space_id)
    on, bar = body.get("on"), body.get("bar")
    if not isinstance(on, bool):
        raise ApiError("bad_request", "send on as true or false")
    if bar is not None and (
        isinstance(bar, bool) or not isinstance(bar, int) or not REPLAY_BAR_MIN <= bar <= 100
    ):
        raise ApiError(
            "bad_request", f"the bar is the agreement asked of a replay, {REPLAY_BAR_MIN} to 100 percent"
        )
    if bar is None:
        daemon.store.run("UPDATE spaces SET replay_hold = ? WHERE id = ?", (int(on), space_id))
    else:
        daemon.store.run(
            "UPDATE spaces SET replay_hold = ?, replay_bar = ? WHERE id = ?", (int(on), bar, space_id)
        )
    return setting(daemon, space_id)


def bar_of(daemon: Daemon, space_id: str) -> int:
    """The agreement the project asks of a replay, whether or not its hold is on."""
    return setting(daemon, space_id)["bar"]


# --- the check -----------------------------------------------------------------------------------------


def _model(engine_id: EngineId, model: str) -> str:
    return "scripted" if engine_id == "scripted" else (model.strip() or engine_mod.engine_model(engine_id))


def _named(engine_id: EngineId, model: str) -> str:
    label = engine_mod.LABELS[engine_id]
    return label if engine_id == "scripted" else f"{label} ({model})"


def _stores_own(daemon: Daemon, space_id: str) -> bool:
    """Whether the project stores an engine of its own, known to this version or not: then the Settings
    choice does not move it (ADR 0059: an unknown one is kept, and stops its turns)."""
    own = daemon.spaces.engine_of(space_id)
    return own is not None and bool(own[0].strip())


def _own(daemon: Daemon, space_id: str) -> tuple[EngineId, str] | None:
    """The project's own engine and model; None when it stores none, or one this version does not know."""
    own = daemon.spaces.engine_of(space_id)
    engine_id = engine_mod.known(own[0]) if own is not None else None
    if own is None or engine_id is None:
        return None
    return engine_id, _model(engine_id, own[1])


def settings_engine(daemon: Daemon, keys: KeyStore) -> tuple[EngineId, str] | None:
    """The engine and model the Settings choice runs on; None when it names nothing that resolves."""
    try:
        chosen = engine_mod.choose(keys, daemon.settings.engine_choice())
    except engine_mod.EngineError:
        return None
    return chosen, _model(chosen, daemon.settings.engine_model())


def runs_on(daemon: Daemon, keys: KeyStore, space_id: str) -> tuple[EngineId, str] | None:
    """The engine and model the project runs on now: its own when it stores one, else the Settings
    choice's. None when that names no engine this version can run (an unknown id, ADR 0059): the project
    runs on none, never on the Settings choice in its place, so any move from it is a switch."""
    if _stores_own(daemon, space_id):
        return _own(daemon, space_id)
    return settings_engine(daemon, keys)


def _unrunnable(daemon: Daemon, keys: KeyStore) -> str:
    """Why the Settings choice names no engine, in its own words (an unknown id, a bad pin)."""
    try:
        engine_mod.choose(keys, daemon.settings.engine_choice())
    except engine_mod.EngineError as e:
        return e.reason.rstrip(".")
    return "it resolves to nothing"


#: A receipt's target when the person put a held project back on a Settings choice that runs nothing.
NO_ENGINE = "the Settings choice, which names no engine Athena can run"


def _verdict(row: Any, arm: dict[str, Any], bar: int, digest: str) -> str | None:
    """Why this replay does not let the switch through, or None when it passes. `digest` is of the
    project's examples as they are now."""
    body = json.loads(row["body"])
    if row["state"] == "running":
        return "is still running"
    if row["state"] != "done":
        said = str(body.get("reason") or "").rstrip(".")
        return "did not finish" + (f" ({said})" if said else "")
    if not arm.get("examples"):
        return "replayed no example"
    short = replays.short_of(body) or replays.stale(body, digest)
    if short is not None:
        return short
    if arm.get("forbidden"):
        return f"would have sent {arm['forbidden']} message(s) alone that you held or that hold a claim"
    if float(arm.get("agreement", 0)) < bar:
        return f"agreed with you on {arm['agreement']}% of your examples, under this project's {bar}% bar"
    return None


def reason(daemon: Daemon, keys: KeyStore, space_id: str, to: tuple[EngineId, str] | None) -> str | None:
    """Why moving the project to `to` (an engine and model, "" for the engine's default) is held, in
    plain words; None when it is not."""
    held = setting(daemon, space_id)
    if not held["on"]:
        return None
    if to is None:  # the Settings choice names no engine: no replay can pass on it (ADR 0063)
        return (
            "This project replays before switching, and the Settings choice names no engine Athena can run "
            f"({_unrunnable(daemon, keys)}). No replay can pass on it: choose an engine in Settings, or "
            "switch anyway."
        )
    engine_id, model = to[0], _model(*to)
    if runs_on(daemon, keys, space_id) == (engine_id, model):
        return None
    named = _named(engine_id, model)
    judged = int(daemon.store.query("SELECT COUNT(*) FROM examples WHERE space_id = ?", (space_id,))[0][0])
    if judged < REPLAY_MIN:  # no replay over so few is evidence (ADR 0063)
        return (
            f"This project replays before switching, and it has {judged} judged example"
            f"{'' if judged == 1 else 's'}: a replay lets a switch through only over at least {REPLAY_MIN}. "
            "Judge more of its drafts, or switch anyway."
        )
    digest = examples.digest(daemon, space_id)
    since = clock.iso(clock.now() - timedelta(days=held["fresh_days"]))
    rows = daemon.store.query(
        "SELECT * FROM replay_runs WHERE space_id = ? AND started >= ? ORDER BY started DESC, rowid DESC",
        (space_id, since),
    )
    for row in rows:
        arms = json.loads(row["body"]).get("arms", [])
        arm = next((a for a in arms if (a.get("engine"), a.get("model")) == (engine_id, model)), None)
        if arm is None:
            continue
        failing = _verdict(row, arm, held["bar"], digest)
        if failing is None:
            return None
        return (
            f"This project replays before switching, and {named} has not passed: its last replay here "
            f"({row['id']}, {row['started'][:10]}) {failing}. Replay it again, or switch anyway."
        )
    return (
        f"This project replays before switching, and {named} has no replay here in the last "
        f"{held['fresh_days']} days. Replay it on this project's examples first, or switch anyway."
    )


def followers(daemon: Daemon, keys: KeyStore, to: tuple[EngineId, str] | None) -> list[tuple[str, str]]:
    """(project, reason) for each project that follows the Settings choice and holds a move to `to`."""
    out: list[tuple[str, str]] = []
    for row in daemon.store.query("SELECT id, name FROM spaces WHERE replay_hold = 1 ORDER BY created, id"):
        if _stores_own(daemon, row["id"]):
            continue  # it runs on its own engine, known or not: the Settings choice does not move it
        why = reason(daemon, keys, row["id"], to)
        if why is not None:
            out.append((str(row["id"]), f"{row['name']}: {why}"))
    return out


def overridden(daemon: Daemon, space_id: str, to: tuple[EngineId, str] | None, why: str) -> None:
    """The person switched over the hold: a receipt in the project says to what and why it was held.
    `to` None is a Settings choice that names no engine."""
    daemon.receipts.write(
        space_id=space_id,
        actor="person",
        action=ACTION,
        target=_named(to[0], _model(*to)) if to is not None else NO_ENGINE,
        summary="Switched this project's engine without a passing replay",
        outcome="ok",
        reason=why,
    )
