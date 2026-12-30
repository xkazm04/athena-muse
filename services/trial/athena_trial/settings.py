"""The numbers of the design that the owner may change without a deploy.

They live in one stored document, `settings/now`, which holds only what differs from the defaults here. It
is read again in the transaction of every call, so a change, and above all the pause, holds from the next
call on. A document that does not fit is no reason to guess: then nothing is served (`SettingsWrong`).

What stays in the code, and why, is listed in services/trial/README.md."""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import asdict, dataclass, field, fields, replace
from typing import Any

from athena_trial.money import PRICES
from athena_trial.store import Tx

KIND, KEY = "settings", "now"


class SettingsWrong(ValueError):
    """The stored settings cannot be used; the text names the setting."""


def number(default: int, least: int, most: int, about: str) -> Any:
    return field(default=default, metadata={"least": least, "most": most, "about": about})


@dataclass(frozen=True)
class Settings:
    paused: bool = field(default=False, metadata={"about": "the switch for everybody"})
    models: tuple[str, ...] = field(default=tuple(PRICES), metadata={"about": "the models that may be asked"})
    gift_micro: int = number(5_000_000, 0, 50_000_000, "the package of one invited person")
    margin_micro: int = number(350_000, 0, 5_000_000, "how far past a package its last calls may run")
    gift_days: int = number(30, 1, 366, "how long a package lasts from its first use")
    day_micro: int = number(40_000_000, 0, 10_000_000_000, "everybody together, in one day (UTC)")
    at_once: int = number(4, 1, 50, "calls of one person running at the same time")
    window_calls: int = number(60, 1, 10_000, "calls of one person in the window")
    window_s: int = number(600, 10, 86_400, "the length of that window, in seconds")
    max_tokens: int = number(16_000, 1, 64_000, "the longest answer, in tokens")
    body_bytes: int = number(2_000_000, 1_000, 20_000_000, "the largest call, in bytes")
    hold_s: int = number(900, 60, 3_600, "after this many seconds a hold nobody settled is spent")
    call_s: int = number(840, 10, 3_540, "a call is ended after this many seconds, before its hold is")
    code_s: int = number(600, 30, 86_400, "how long a one-time code works, in seconds")
    wrong_tries: int = number(5, 1, 100, "wrong codes from one address before its door closes")
    door_s: int = number(3_600, 60, 86_400, "how long that door stays closed, in seconds")
    count_extra_percent: int = number(2, 0, 100, "added to an input Anthropic counted, in per cent")
    count_extra_least: int = number(200, 0, 100_000, "and at least so many tokens")
    plan_open: bool = field(default=False, metadata={"about": "whether a monthly plan can be taken"})
    plan_price: str = field(default="", metadata={"about": "the id of its price at Stripe"})
    month_micro: int = number(10_000_000, 0, 1_000_000_000, "the allowance of one paid month")
    month_grace_s: int = number(10_800, 0, 86_400, "what is left of a month still holds this long after it")
    checkout_s: int = number(3_600, 1_860, 82_800, "how long a page to pay on stays open, in seconds")
    note_chars: int = number(300, 0, 2_000, "the longest note on the waiting list")
    cut_bytes_per_token: int = number(3, 1, 4, "est.: bytes of a token, for an answer cut short")
    hidden_tokens_s: int = number(80, 1, 1_000, "est.: tokens a second of thinking nobody sees, when cut")
    profile_again_s: int = number(86_400, 60, 2_592_000, "wait before a failed user profile is tried again")


def checked(settings: Settings) -> Settings:
    for f in fields(Settings):
        value = getattr(settings, f.name)
        if "least" not in f.metadata:
            continue
        least, most = f.metadata["least"], f.metadata["most"]
        if type(value) is not int or not least <= value <= most:
            raise SettingsWrong(f"{f.name} is a whole number from {least} to {most}")
    if type(settings.paused) is not bool or type(settings.plan_open) is not bool:
        raise SettingsWrong("paused and plan_open are true or false")
    if type(settings.plan_price) is not str or not re.fullmatch(
        r"(price_[A-Za-z0-9_]{1,100})?", settings.plan_price
    ):
        raise SettingsWrong("plan_price is the id of a price, price_...")
    if settings.plan_open and not settings.plan_price:
        raise SettingsWrong("the plan cannot be opened without plan_price")
    if not settings.models or any(m not in PRICES for m in settings.models):
        raise SettingsWrong(f"models is one or more of {', '.join(PRICES)}: the others have no price")
    if settings.call_s + 30 > settings.hold_s:
        raise SettingsWrong("call_s ends at least 30 seconds before hold_s, or a running call counts as lost")
    return settings


def of(stored: Mapping[str, Any]) -> Settings:
    known = {f.name for f in fields(Settings)}
    if unknown := sorted(set(stored) - known):
        raise SettingsWrong(f"there is no setting {', '.join(unknown)}")
    values = dict(stored)
    if "models" in values:
        if not isinstance(values["models"], list | tuple):
            raise SettingsWrong("models is a list")
        values["models"] = tuple(values["models"])
    return checked(replace(Settings(), **values))


def read(tx: Tx) -> Settings:
    return of(tx.get(KIND, KEY) or {})


def change(tx: Tx, **changes: Any) -> Settings:
    """Sets these and keeps the rest; stored is only what is not the default."""
    settings = of({**(tx.get(KIND, KEY) or {}), **changes})
    plain = asdict(Settings())
    stored = {k: v for k, v in asdict(settings).items() if v != plain[k]}
    if "models" in stored:
        stored["models"] = list(stored["models"])
    tx.put(KIND, KEY, stored)
    return settings
