"""What a person has, and how one call is paid: set aside the most it can cost, then turn that into what
it did cost.

A person's document holds their grants and the holds of the calls that run now. A hold is written in one
transaction with everything it counts against (the grants, the account, the day) and is closed in one
transaction with the same. So nobody's `spent` and `held` together ever pass `granted` plus the margin,
however many calls begin at the same moment. A hold nobody closes counts as spent when its time is over: a
gateway that stops in the middle costs the person, never us.

`calls` has one document for each call: who, which account and model, when and what it cost, and no word."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from athena_trial import accounts, clock, grants, plans
from athena_trial.accounts import AccountKind
from athena_trial.contract import Grant, Standing
from athena_trial.grants import DAY_S, left
from athena_trial.money import Used
from athena_trial.refusal import Refuse
from athena_trial.settings import Settings
from athena_trial.store import Doc, Tx


@dataclass(frozen=True)
class Held:
    """One call that may run now, and where."""

    call: str
    person: str
    account: str
    secret: str
    most: int
    profile: str  # the person's profile at Anthropic in this account, "" while there is none
    new_profile: str  # the random number to make one under, "" when this call is not the one to do it


class Uncounted(Refuse):
    """The most this call can cost does not fit in what is left. It may still fit when Anthropic has counted
    its input: there is `room` for so much, and this is where to ask."""

    def __init__(self, refuse: Refuse, room: int) -> None:
        super().__init__(refuse.code, refuse.message, retry_after=refuse.retry_after)
        self.room = room
        self.account = self.secret = self.profile = ""


# -- what a call is set aside from -----------------------------------------------------------------------


def paid_by(holding: list[Doc]) -> AccountKind:
    """Whoever has a month that was paid for runs on credit that was bought, also for the rest of a gift."""
    return "paid" if any(g["kind"] == "month" for g in holding) else "gift"


def _set_aside(holding: list[Doc], most: int, margin: int, *, others_run: bool) -> list[dict[str, Any]]:
    """Takes `most` from the grants in their order, the last one lending its margin. Each part says how
    much of which grant."""
    if not any(g["granted"] > g["spent"] for g in holding):
        raise Refuse("used_up")
    last = holding[-1]
    beyond = margin - max(0, last["spent"] + last["held"] - last["granted"])
    room = left(holding) + beyond if left(holding) else 0
    if most > room:
        fits_alone = most <= sum(max(0, g["granted"] - g["spent"]) for g in holding) + margin
        if others_run and fits_alone:
            said = "What is left is set aside for calls that still run."
            raise Uncounted(Refuse("busy", said, retry_after=5), room)
        raise Uncounted(Refuse("too_little_left"), room)
    parts = []
    for grant in holding:
        take = min(most, max(0, grant["granted"] - grant["spent"] - grant["held"]))
        if grant is last:
            take = most
        if take:
            grant["held"] += take
            most -= take
            parts.append({"grant": grant["id"], "micro": take})
    return parts


# -- one call ----------------------------------------------------------------------------------------


def reserve(
    tx: Tx,
    settings: Settings,
    person_id: str,
    call: str,
    model: str,
    most: int,
    tool_ids: tuple[str, ...],
    in_work: bool,
    ref: str,
    now: float,
) -> Held:
    """Sets aside the most this call can cost, or refuses it. `ref` is a random number for a profile."""
    person = tx.get("people", person_id)
    if person is None:
        raise Refuse("pass_unknown")
    if person["state"] == "stopped":
        raise Refuse("stopped")
    if settings.paused:
        raise Refuse("paused")
    close_lost(tx, person_id, person, now)

    running = person["holds"]
    if len(running) >= settings.at_once:
        raise Refuse("busy", retry_after=2)
    begun = [t for t in person.get("starts", []) if t > now - settings.window_s]
    if len(begun) >= settings.window_calls:
        raise Refuse("busy", retry_after=max(1, int(begun[0] + settings.window_s - now) + 1))

    holding = grants.live(person, settings, now)
    kind = paid_by(holding)
    try:
        parts = _set_aside(holding, most, settings.margin_micro, others_run=bool(running))
    except Uncounted as e:
        e.account = accounts.for_call(tx, person, kind, tool_ids, in_work, 0, now)
        e.secret = str(accounts.load(tx, e.account)["secret"])
        e.profile = str(person.get("profiles", {}).get(e.account, {}).get("id", ""))
        e.plan_offered = plans.offered(tx, settings, person, now)
        raise
    except Refuse as e:
        e.plan_offered = plans.offered(tx, settings, person, now)
        raise
    name = accounts.for_call(tx, person, kind, tool_ids, in_work, most, now)
    account = accounts.load(tx, name)
    today = clock.day(now)
    day = tx.get("days", today) or {"spent": 0, "held": 0}
    if day["spent"] + day["held"] + most > settings.day_micro:
        said = "The trial has used what it may use in one day. It goes on tomorrow."
        raise Refuse("paused", said, retry_after=DAY_S - int(now) % DAY_S)

    for grant in holding:
        if "until" not in grant:
            grant["until"] = int(now) + settings.gift_days * DAY_S
    if not in_work or not accounts.pinned(person, kind):
        person[f"{kind}_account"] = name
    person["starts"] = [*begun, now]
    month, _ = clock.month(now, account["renews"])
    running[call] = {
        "until": int(now) + settings.hold_s,
        "account": name,
        "month": month,
        "day": today,
        "most": most,
        "margin": settings.margin_micro,
        "parts": parts,
    }
    profile, new_profile = _profile(person, name, ref, settings, now)
    accounts.add(account, month, today, held=most)
    day["held"] += most
    tx.put("people", person_id, person)
    tx.put(accounts.KIND, name, account)
    tx.put("days", today, day)
    tx.put(
        "calls",
        call,
        {"person": person_id, "account": name, "model": model, "at": int(now), "state": "held", "most": most},
    )
    return Held(call, person_id, name, str(account["secret"]), most, profile, new_profile)


def settle(
    tx: Tx, held: Held, cost: int, used: Used, how: str, tool_ids: tuple[str, ...], now: float
) -> bool:
    """Turns a hold into the real cost. False when there is no such hold any more: it was closed already,
    or it ran out and is spent; then nothing changes."""
    person = tx.get("people", held.person)
    if person is None or held.call not in person["holds"]:
        return False
    _close(tx, person, held.call, cost, how, used)
    accounts.remember_work(person, tool_ids, held.account)
    close_lost(tx, held.person, person, now)
    tx.put("people", held.person, person)
    return True


def close_lost(tx: Tx, person_id: str, person: Doc, now: float | None) -> None:
    """Every hold whose time is over is spent, in full. With `now` None, every hold there is."""
    over = [c for c, hold in person["holds"].items() if now is None or hold["until"] <= now]
    for call in over:
        _close(tx, person, call, person["holds"][call]["most"], "lost", Used())
    if over:
        tx.put("people", person_id, person)


def _close(tx: Tx, person: Doc, call: str, cost: int, how: str, used: Used) -> None:
    """Takes a hold out of the person's document (which the caller puts) and books its cost everywhere."""
    hold = person["holds"].pop(call)
    given = {g["id"]: g for g in person["grants"]}
    rest = cost
    for part in hold["parts"]:
        grant = given[part["grant"]]
        pays = min(rest, part["micro"])
        grant["held"] -= part["micro"]
        grant["spent"] += pays
        rest -= pays
    if rest:  # more than the most: a bound or a count was wrong, and the gateway tells the owner. The person
        # pays up to what they were told, and we the rest; our own books below have the whole truth
        last = given[hold["parts"][-1]["grant"]]
        ceiling = last["granted"] + hold["margin"] - last["spent"] - last["held"]
        last["spent"] += max(0, min(rest, ceiling))
    account = accounts.load(tx, hold["account"])
    accounts.add(account, hold["month"], hold["day"], spent=cost, held=-hold["most"])
    tx.put(accounts.KIND, hold["account"], account)
    day = tx.get("days", hold["day"]) or {"spent": 0, "held": hold["most"]}
    day["spent"] += cost
    day["held"] -= hold["most"]
    tx.put("days", hold["day"], day)
    record = tx.get("calls", call) or {}
    record |= {"state": "spent", "cost": cost, "how": how}
    record |= {"fresh": used.fresh, "output": used.output, "read": used.read, "write": used.write}
    tx.put("calls", call, record)


# -- the person's profile at Anthropic ---------------------------------------------------------------


def _profile(person: Doc, account: str, ref: str, settings: Settings, now: float) -> tuple[str, str]:
    """The profile this call goes under, or the number to make one with. Making one twice would leave two,
    so one call alone tries, and the next try waits."""
    profiles = person.setdefault("profiles", {})
    known = profiles.get(account)
    if known and known.get("id"):
        return str(known["id"]), ""
    if known and known["tried"] + settings.profile_again_s > now:
        return "", ""
    profiles[account] = {"tried": int(now)}
    return "", ref


def keep_profile(tx: Tx, held: Held, profile: str) -> None:
    person = tx.get("people", held.person)
    if person is not None:
        person["profiles"][held.account] = {**person["profiles"].get(held.account, {}), "id": profile}
        tx.put("people", held.person, person)


# -- what the person is told -------------------------------------------------------------------------


def standing(tx: Tx, settings: Settings, person: Doc, now: float) -> Standing:
    holding = grants.live(person, settings, now)
    told: list[Grant] = []
    for g in holding:
        grant: Grant = {"kind": g["kind"], "granted_micro": g["granted"], "spent_micro": g["spent"]}
        if "until" in g:
            grant["until"] = clock.iso(g["paid_until"] if "paid_until" in g else g["until"])
        told.append(grant)
    standing: Standing = {
        "state": person["state"],
        "paused": settings.paused or accounts.barred(tx, person),
        "left_micro": left(holding),
        "grants": told,
        "plan_offered": plans.offered(tx, settings, person, now),
    }
    if plan := plans.shown(person, now):
        standing["plan"] = plan
    return standing
