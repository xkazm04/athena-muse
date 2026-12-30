"""The owner's command: who waits, who comes in, what is spent, and the switch.

    python -m athena_trial.admin --project NAME list
    ... invite somebody@example.com        lets a person in from the waiting list
    ... stop somebody@example.com          and `start` again
    ... accounts                           the pool, with what is left of each month's credit
    ... add NAME --secret SECRET --credit 100 [--renews 1] [--kind gift]
    ... stop-account NAME                  its people are paused and served nowhere; `start-account` again
    ... spend                              today's and this month's spend, for each account
    ... credit NAME 150                    more was bought for it, or its plan changed: its credit from now on
    ... plans                              who has a monthly plan, until when, and what they used of it
    ... income                             month by month: what came in, went back, and was used of it
    ... owed                               paid months that nobody can use, because somebody was stopped
    ... letters                            messages about payments that could not be used
    ... open-plan                          lets people take the monthly plan; `close-plan` ends that, and
                                           those who have one keep it
    ... pause                              the switch for everybody; `resume` turns it back
    ... settings [name=value ...]          the numbers of the design; micro-dollars also as $12.50

It writes to the same store as the gateway, and a change holds from the next call on. An account is added
by the NAME of its secret: a key is put into the secret store with Google's own command and never typed
here."""

from __future__ import annotations

import argparse
import os
import re
import sys
import time
from collections.abc import Callable, Sequence
from dataclasses import asdict, fields
from decimal import Decimal, InvalidOperation
from typing import Any, NoReturn

from athena_trial import accounts, clock, people, plans, settings
from athena_trial.grants import left, live
from athena_trial.refusal import Refuse
from athena_trial.settings import Settings, SettingsWrong
from athena_trial.store import Store, Tx

#: Commands about the monthly plan that take nothing.
PLAN_WORDS = ("plans", "income", "owed", "letters", "open-plan", "close-plan")


class Wrong(Exception):
    """A command that cannot be done; the text says why."""


class _Parser(argparse.ArgumentParser):
    def error(self, message: str) -> NoReturn:
        raise Wrong(message)


def dollars(micro: int) -> str:
    return f"${Decimal(micro) / 1_000_000:.2f}"


def micro(text: str) -> int:
    try:
        value = Decimal(text.removeprefix("$")) * 1_000_000
    except InvalidOperation:
        raise Wrong(f"{text} is no amount of dollars") from None
    if not value.is_finite() or value < 0 or value != int(value):
        raise Wrong(f"{text} is no amount of dollars")
    return int(value)


def _by_email(tx: Tx, email: str) -> str:
    found = [key for key, _ in tx.find("people", "email", email.strip().lower())]
    if len(found) != 1:
        raise Wrong(f"{len(found) or 'nobody'} on the list has the address {email}")
    return found[0]


def _account(tx: Tx, name: str) -> dict[str, Any]:
    account = tx.get(accounts.KIND, name)
    if account is None:
        raise Wrong(f"there is no account {name}")
    return account


def _list(tx: Tx, now: float) -> list[str]:
    known = settings.read(tx)
    lines = []
    for _, p in sorted(tx.find("people"), key=lambda found: (found[1]["state"], found[1]["joined"])):
        spent = sum(g["spent"] for g in p["grants"])
        kept = left(live(p, known, now))
        lines.append(
            f"{p['state']:8} {p['email']:36} since {clock.day(p['joined'])}  spent {dollars(spent):>7}"
            f"  left {dollars(kept):>7}  {accounts.pinned(p, 'gift') or '-':12} {p.get('note', '')}".rstrip()
        )
    return [*lines, f"{accounts.packages_left(tx, known, now)} more can be invited with the credits left"]


def _accounts(tx: Tx, now: float) -> list[str]:
    lines = []
    for name, a in accounts.listed(tx):
        until = "bought" if a["kind"] == "paid" else f"renews {clock.day(accounts.lapses(a, now))}"
        people_of = len(tx.find("people", f"{a['kind']}_account", name))
        why = f"  {a['stopped']['why']}" if a.get("stopped") else ""
        lines.append(
            f"{name:16} {a['kind']:5} {accounts.state(a, now):8} {dollars(accounts.left(a, now)):>9} of"
            f" {dollars(a['credit'])} left, {until}, {people_of} people, secret {a['secret']}{why}"
        )
    return lines or ["there is no account yet"]


def _spend(tx: Tx, now: float) -> list[str]:
    known = settings.read(tx)
    lines = []
    for name, a in accounts.listed(tx):
        begun, _ = clock.month(now, a["renews"])
        none = {"spent": 0, "held": 0}
        today, month = a["days"].get(clock.day(now), none), a["months"].get(begun, none)
        lines.append(
            f"{name:16} today {dollars(today['spent']):>8}, month since {begun} {dollars(month['spent']):>8}"
            f", set aside now {dollars(month['held'])}"
        )
    day = tx.get("days", clock.day(now)) or {"spent": 0, "held": 0}
    return [*lines, f"everybody today {dollars(day['spent'])} of {dollars(known.day_micro)}"]


def _plans(tx: Tx, now: float) -> list[str]:
    known = settings.read(tx)
    lines = []
    for _, p in sorted(tx.find("people"), key=lambda found: str(found[1]["email"])):
        for name, plan in sorted(p.get("plans", {}).items()):
            until = clock.iso(plan["until"]) if "until" in plan else "nothing paid yet"
            months = [g for g in p["grants"] if g.get("plan") == name]
            used = (
                f"{dollars(sum(g['spent'] for g in months))} of {dollars(sum(g['granted'] for g in months))}"
            )
            state = "ending" if plan["ending"] and plan["status"] != "over" else plan["status"]
            lines.append(
                f"{p['email']:36} {state:6} until {until}  used {used} in {len(months)} months  {name}"
            )
    free = accounts.month_room(tx, known, now)
    open_now = "open" if known.plan_open else "closed"
    needs = f"a new plan needs {dollars(known.month_micro + known.margin_micro)} and what is left of the gift"
    return [*lines, f"the plan is {open_now}; {dollars(free)} of bought credit are free, {needs}"]


def _income(tx: Tx) -> list[str]:
    """What the payment service said, in the currencies it said it, by the month the money came."""
    used = {g["id"]: g["spent"] for _, p in tx.find("people") for g in p["grants"] if g["kind"] == "month"}
    months: dict[tuple[str, str], list[int]] = {}
    for name, i in tx.find("invoices"):
        if i.get("paid"):
            sums = months.setdefault((clock.day(i["at"])[:7], str(i["currency"]).upper()), [0, 0, 0, 0, 0])
            back = i["amount"] if i.get("returned") else 0
            for n, more in enumerate((1, i["amount"], i["net"], back, used.get(name, i.get("spent", 0)))):
                sums[n] += more
    return [
        f"{month} {currency}: {n} months paid, {amount} came in ({net} without tax), {back} went back;"
        f" {dollars(spent)} were used of them"
        for (month, currency), (n, amount, net, back, spent) in sorted(months.items())
    ] + ["amounts are in the smallest unit of their currency, before what the payment service keeps"]


def _owed(tx: Tx, now: float, *, account: str = "", person: str = "") -> list[str]:
    return [
        f"owed: {email} cannot use {dollars(g['granted'] - g['spent'])} of a paid month"
        f" until {clock.iso(g['until'])}, invoice {g['id']}"
        for email, g in plans.owed(tx, now, account=account, person=person)
    ]


def _letters(tx: Tx) -> list[str]:
    found = sorted(tx.find("letters"), key=lambda letter: int(letter[1]["at"]))
    return [f"{clock.iso(m['at'])} {m['kind']} {m['about']}: {m['why']}" for _, m in found] or ["none"]


def _settings(tx: Tx, changes: Sequence[str]) -> list[str]:
    known = settings.read(tx) if not changes else Settings()
    if changes:
        kinds = {f.name: f for f in fields(Settings)}
        read: dict[str, Any] = {}
        for change in changes:
            name, equals, text = change.partition("=")
            if not equals or name not in kinds:
                raise Wrong(f"{name} is no setting; write name=value")
            if name in ("paused", "plan_open"):
                raise Wrong("use pause and resume, open-plan and close-plan")
            if name == "models":
                read[name] = text.split(",")
            elif name == "plan_price":
                read[name] = text
            elif text.startswith("$") and name.endswith("_micro"):
                read[name] = micro(text)
            elif re.fullmatch(r"\d+", text):
                read[name] = int(text)
            else:
                raise Wrong(f"{name} is a whole number")
        known = settings.change(tx, **read)
    about = {f.name: f.metadata["about"] for f in fields(Settings)}
    return [
        f"{name:20} {','.join(value) if isinstance(value, tuple) else value!s:12} {about[name]}"
        for name, value in asdict(known).items()
    ]


def _parser() -> argparse.ArgumentParser:
    parser = _Parser(prog="athena_trial.admin", description="The owner's command of Athena's trial.")
    parser.add_argument(
        "--project", default=os.environ.get("TRIAL_PROJECT", ""), help="the Google Cloud project"
    )
    does = parser.add_subparsers(dest="do", required=True, parser_class=_Parser)
    for name in ("list", "accounts", "spend", "pause", "resume", *PLAN_WORDS):
        does.add_parser(name)
    for name in ("invite", "stop", "start"):
        does.add_parser(name).add_argument("email")
    for name in ("stop-account", "start-account"):
        does.add_parser(name).add_argument("name")
    credit = does.add_parser("credit")
    credit.add_argument("name")
    credit.add_argument("credit", help="its whole credit from now on, in dollars")
    add = does.add_parser("add")
    add.add_argument("name")
    add.add_argument("--secret", required=True, help="the NAME of its key in the secret store")
    add.add_argument(
        "--credit",
        required=True,
        help="its credit in dollars: a month's, or for --kind paid all that was bought",
    )
    add.add_argument("--renews", type=int, default=1, help="the day of the month it renews on, 1 to 28")
    add.add_argument("--kind", choices=accounts.KINDS, default="gift")
    does.add_parser("settings").add_argument("change", nargs="*")
    return parser


def _work(asked: argparse.Namespace, now: float) -> Callable[[Tx], list[str]]:
    def work(tx: Tx) -> list[str]:
        match asked.do:
            case "list":
                return _list(tx, now)
            case "accounts":
                return _accounts(tx, now)
            case "spend":
                return _spend(tx, now)
            case "pause" | "resume":
                settings.change(tx, paused=asked.do == "pause")
                return ["the trial is paused for everybody" if asked.do == "pause" else "the trial runs"]
            case "plans":
                return _plans(tx, now)
            case "income":
                return _income(tx)
            case "owed":
                return _owed(tx, now) or ["nothing is owed"]
            case "letters":
                return _letters(tx)
            case "open-plan" | "close-plan":
                settings.change(tx, plan_open=asked.do == "open-plan")
                return _plans(tx, now)[-1:]
            case "credit":
                _account(tx, asked.name)
                accounts.buy(tx, asked.name, micro(asked.credit))
                return [f"{asked.name} has a credit of {asked.credit}"]
            case "settings":
                return _settings(tx, asked.change)
            case "invite":
                people.invite(tx, settings.read(tx), _by_email(tx, asked.email), now)
                return [f"{asked.email} is invited"]
            case "stop" | "start":
                change = people.stop if asked.do == "stop" else people.start
                if not change(tx, _by_email(tx, asked.email)):
                    raise Wrong(f"{asked.email} was not {'running' if asked.do == 'stop' else 'stopped'}")
                owed = _owed(tx, now, person=_by_email(tx, asked.email))
                return [f"{asked.email} is {'stopped' if asked.do == 'stop' else 'back'}", *owed]
            case "stop-account":
                _account(tx, asked.name)
                if not accounts.stop(tx, asked.name, "the owner", now):
                    raise Wrong(f"{asked.name} is stopped already")
                said = f"{asked.name} is stopped; its people are paused and not moved"
                return [said, *_owed(tx, now, account=asked.name)]
            case "start-account":
                _account(tx, asked.name)
                accounts.start(tx, asked.name)
                return [f"{asked.name} is open"]
            case _:
                return _add(tx, asked)

    return work


def _add(tx: Tx, asked: argparse.Namespace) -> list[str]:
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,30}", asked.name):
        raise Wrong("an account's name is small letters, digits and dashes")
    # a key pasted here by mistake must not be written down, nor said again
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", asked.secret) or asked.secret.lower().startswith("sk-"):
        raise Wrong("--secret takes the NAME of a secret, never the key itself")
    if not 1 <= asked.renews <= 28:
        raise Wrong("--renews is a day from 1 to 28")
    if tx.get(accounts.KIND, asked.name) is not None:
        raise Wrong(f"there is an account {asked.name} already")
    tx.put(
        accounts.KIND, asked.name, accounts.new(asked.kind, asked.secret, micro(asked.credit), asked.renews)
    )
    return [f"{asked.name} is open"]


def command(store: Store, words: Sequence[str], now: float) -> list[str]:
    """One command over a store: the lines it answers. `Wrong` says why it could not be done."""
    asked = _parser().parse_args(words)
    try:
        return store.run(_work(asked, now))
    except Refuse as e:
        raise Wrong(e.message) from None
    except SettingsWrong as e:
        raise Wrong(str(e)) from None


def main() -> int:
    from athena_trial.firestore import open_store

    try:
        asked = _parser().parse_args()
        if not asked.project:
            raise Wrong("name the Google Cloud project with --project or TRIAL_PROJECT")
        lines = command(open_store(asked.project), sys.argv[1:], time.time())
    except Wrong as e:
        print(e, file=sys.stderr)
        return 1
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
