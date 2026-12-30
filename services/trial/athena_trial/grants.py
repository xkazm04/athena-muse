"""What a person was given to use: the gift of an invited person, and the months they paid for.

A grant has what was `granted`, what is `spent` and `held` of it, and when it holds: `until`, and for a month
also `from` and `paid_until`, as the payment service said them; its `until` is
a little later, so that what is left bridges the hour in which the next month is collected. A gift has no
`until` before its first use."""

from __future__ import annotations

from athena_trial.contract import GrantKind
from athena_trial.settings import Settings
from athena_trial.store import Doc

DAY_S = 86_400


def new(kind: GrantKind, key: str, micro: int, until: int | None = None) -> Doc:
    """`key` tells one grant of a person from another: a month is granted once, for its invoice."""
    grant: Doc = {"id": key, "kind": kind, "granted": micro, "spent": 0, "held": 0}
    return grant if until is None else {**grant, "until": until}


def holds(grant: Doc, now: float) -> bool:
    return bool(grant.get("from", now) <= now < grant.get("until", now + 1))


def live(person: Doc, settings: Settings, now: float) -> list[Doc]:
    """The grants that hold now, the one that ends first in front. A gift not used yet has no end; it goes
    where it would stand if it began now."""
    holding = [g for g in person.get("grants", []) if holds(g, now)]
    return sorted(holding, key=lambda g: (g.get("until", now + settings.gift_days * DAY_S), g["id"]))


def left(grants: list[Doc]) -> int:
    return sum(max(0, g["granted"] - g["spent"] - g["held"]) for g in grants)


def months(person: Doc, now: float) -> list[Doc]:
    """The paid months that hold now."""
    return [g for g in person.get("grants", []) if g["kind"] == "month" and holds(g, now)]
