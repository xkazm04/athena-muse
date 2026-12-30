"""The pool of our Anthropic accounts: who belongs to which, and what happens when one gives out.

An account's document: its `kind` (`gift`: the credits of the owner's plans, which may not be sold;
`paid`: credit that was bought), the name of its key in the secret store and never the key, its `credit`,
`stopped` with a reason, `dry_until`, and what was spent and held by month, by day and in `total`. The credit
of a gift account is that of a month and renews on a day; that of a paid one is all that was ever bought for
it, and lasts until it is used.

- **Dry** (its credit or its limit is used up): until the credit renews, or the owner bought more. Its
  people move to another account at their next call that is not in the middle of a piece of work.
- **Stopped** (Anthropic refused it, or the owner did): nobody of it is served, there or anywhere else.
  Getting round a restriction with another account is against Anthropic's usage policy, so this rule looks
  at every account a person belongs to, also at the one of the other kind."""

from __future__ import annotations

from typing import Any, Literal

from athena_trial import clock, grants
from athena_trial.refusal import Refuse
from athena_trial.settings import Settings
from athena_trial.store import Doc, Tx

KIND = "accounts"
AccountKind = Literal["gift", "paid"]
KINDS: tuple[AccountKind, ...] = ("gift", "paid")
State = Literal["open", "dry", "stopped"]
#: How long sums by day and by month are kept in an account's document.
DAYS_KEPT, MONTHS_KEPT = 40, 14
#: For what never renews: a time nobody lives to see.
NEVER = 9_999_999_999
#: Tool calls of a person remembered with the account they came from: far more than one piece of work has
#: open at once.
WORK_KEPT = 64


def new(kind: AccountKind, secret: str, credit_micro: int, renews: int) -> Doc:
    return {
        "kind": kind,
        "secret": secret,
        "credit": credit_micro,
        "renews": renews,
        "months": {},
        "days": {},
        "total": {"spent": 0, "held": 0},
    }


def lapses(account: Doc, now: float) -> int:
    """When what is left of its credit is worth nothing any more."""
    return NEVER if account["kind"] == "paid" else clock.month(now, account["renews"])[1]


def state(account: Doc, now: float) -> State:
    if account.get("stopped"):
        return "stopped"
    return "dry" if account.get("dry_until", 0) > now else "open"


def left(account: Doc, now: float) -> int:
    """What its credit still has by our own count. Anthropic holds the real limit."""
    begun, _ = clock.month(now, account["renews"])
    sums = account["months"].get(begun, {"spent": 0, "held": 0})
    if account["kind"] == "paid":
        sums = account["total"]
    return int(account["credit"]) - int(sums["spent"]) - int(sums["held"])


def add(account: Doc, month: str, day: str, *, spent: int = 0, held: int = 0) -> None:
    account["total"]["spent"] += spent
    account["total"]["held"] += held
    for sums, key, kept in ((account["months"], month, MONTHS_KEPT), (account["days"], day, DAYS_KEPT)):
        at = sums.setdefault(key, {"spent": 0, "held": 0})
        at["spent"] += spent
        at["held"] += held
        for old in sorted(sums)[:-kept]:
            if not sums[old]["held"]:
                del sums[old]


def pinned(person: Doc, kind: AccountKind) -> str:
    return str(person.get(f"{kind}_account", ""))


def load(tx: Tx, name: str) -> Doc:
    account = tx.get(KIND, name)
    if account is None:
        raise RuntimeError("a person belongs to an account that is not in the store")
    return account


# -- who goes where ----------------------------------------------------------------------------------


def promised(person: Doc, settings: Settings, now: float, kind: AccountKind) -> int:
    """What a person may still use in their account of this kind; what they hold now is held there already.
    Whoever has a paid month uses up their gift on bought credit too."""
    if kind == "paid" and not grants.months(person, now):
        return 0
    return sum(
        max(0, g["granted"] + settings.margin_micro - g["spent"] - g["held"])
        for g in person.get("grants", [])
        if grants.holds(g, now) and (kind == "paid" or g["kind"] == "gift")
    )


def room(tx: Tx, settings: Settings, now: float, kind: AccountKind = "gift") -> dict[str, int]:
    """For each open account of a kind: what of its credit is neither used nor promised to somebody."""
    free: dict[str, int] = {}
    for name, account in tx.find(KIND, "kind", kind):
        if state(account, now) == "open":
            people = tx.find("people", f"{kind}_account", name)
            free[name] = left(account, now) - sum(promised(p, settings, now, kind) for _, p in people)
    return free


def package(settings: Settings) -> int:
    return settings.gift_micro + settings.margin_micro


def packages_left(tx: Tx, settings: Settings, now: float) -> int:
    """How many more people can be let in: whole packages the credit covers, less those already invited."""
    if not package(settings):
        return 0
    whole = sum(max(0, free) // package(settings) for free in room(tx, settings, now).values())
    waiting = [p for _, p in tx.find("people", "state", "invited") if not p.get("gift_account")]
    return whole - len(waiting)


def _best(candidates: list[tuple[str, Doc, int]], now: float) -> str:
    """Of accounts and what each has: the credit that lapses soonest is used first, and of two that lapse
    together the one with more."""
    return min(candidates, key=lambda c: (lapses(c[1], now), -c[2], c[0]))[0]


def for_new_person(tx: Tx, settings: Settings, now: float) -> str:
    """The account of somebody who takes their package now."""
    fits = [(n, free) for n, free in room(tx, settings, now).items() if free >= package(settings)]
    if not fits:
        raise Refuse("paused", "There is no room for a new trial at the moment. The invitation stays.")
    return _best([(n, load(tx, n), free) for n, free in fits], now)


def month_needs(person: Doc, settings: Settings, now: float) -> int:
    """The bought credit somebody can use who takes a plan now: a month, and what is left of their gift."""
    return settings.month_micro + settings.margin_micro + promised(person, settings, now, "gift")


def month_room(tx: Tx, settings: Settings, now: float, *, but: str = "") -> int:
    """The bought credit that is free for further plans, less what the people need who are on their way to
    pay; the one whose page is `but` left aside."""
    paying = [p for _, p in tx.find("people", "paying", "yes") if p["checkout"]["until"] > now]
    needs = sum(month_needs(p, settings, now) for p in paying if p["checkout"]["key"] != but)
    return sum(room(tx, settings, now, "paid").values()) - needs


def for_month(tx: Tx, settings: Settings, now: float) -> str:
    """The account of somebody who paid for a month: the one with the most room, also when that is too
    little, because they have paid. "" when none is open."""
    free = room(tx, settings, now, "paid")
    return max(free, key=lambda name: (free[name], name)) if free else ""


def barred(tx: Tx, person: Doc) -> bool:
    """Whether an account this person belongs to is stopped: then they are served nowhere."""
    names = [pinned(person, kind) for kind in KINDS]
    return any(load(tx, name).get("stopped") for name in names if name)


def for_call(
    tx: Tx, person: Doc, kind: AccountKind, tool_ids: tuple[str, ...], in_work: bool, most: int, now: float
) -> str:
    """The account this call runs in. `in_work`: its messages end with tool results, so it carries on a
    piece of work whose thinking only the account that began it can read."""
    if barred(tx, person):
        raise Refuse("paused")
    if in_work:
        came_from = {w["id"]: str(w["account"]) for w in person.get("work", [])}
        for name in (came_from[t] for t in tool_ids if t in came_from):
            account = load(tx, name)
            if account["kind"] == kind:
                if state(account, now) != "open":
                    raise Refuse("paused")
                return name
    name = pinned(person, kind)
    if name and state(load(tx, name), now) == "open":
        return name
    if name and in_work:
        raise Refuse("paused")
    others = [(n, a, left(a, now)) for n, a in tx.find(KIND, "kind", kind) if state(a, now) == "open"]
    others = [o for o in others if o[2] >= most]
    if not others:
        raise Refuse("paused")
    return _best(others, now)


def remember_work(person: Doc, tool_ids: tuple[str, ...], account: str) -> None:
    if tool_ids:
        person["work"] = [*person.get("work", []), *({"id": t, "account": account} for t in tool_ids)]
        person["work"] = person["work"][-WORK_KEPT:]


# -- what happens to an account ----------------------------------------------------------------------


def dry(tx: Tx, name: str, now: float) -> bool:
    """Its credit is used up until it renews. True when that is news."""
    account = load(tx, name)
    if state(account, now) != "open":
        return False
    account["dry_until"] = lapses(account, now)
    tx.put(KIND, name, account)
    return True


def stop(tx: Tx, name: str, why: str, now: float) -> bool:
    account = load(tx, name)
    if account.get("stopped"):
        return False
    account["stopped"] = {"why": why, "at": int(now)}
    tx.put(KIND, name, account)
    return True


def buy(tx: Tx, name: str, credit_micro: int) -> None:
    """The credit of an account is this from now on: more was bought, or the owner's plan changed."""
    account = load(tx, name)
    account["credit"] = credit_micro
    account.pop("dry_until", None)
    tx.put(KIND, name, account)


def start(tx: Tx, name: str) -> None:
    account = load(tx, name)
    account.pop("stopped", None)
    account.pop("dry_until", None)
    tx.put(KIND, name, account)


def listed(tx: Tx) -> list[tuple[str, dict[str, Any]]]:
    return tx.find(KIND)
