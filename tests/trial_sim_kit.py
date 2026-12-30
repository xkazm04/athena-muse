"""A trial played at random: many people and accounts, calls that overlap, end, are cut or are never settled,
accounts that run dry or are stopped, people stopped and erased, months paid for, refunded and refused, whose
messages come late, twice and in any order, and time going by. After every step it is
checked against a book of its own, which is kept here without looking at how the gateway keeps its.

    TRIAL_GAMES=2000 uv run pytest -q -s -k played_at_random      that many games, and what they were made of

Each step is one transaction of the store, the smallest thing that can happen between two calls
(`tests/test_trial_store.py` checks that transactions running together end as if one came after another).
A game is its seed: a failure names it, and it plays the same again."""

from __future__ import annotations

import random
from collections import Counter
from dataclasses import dataclass
from typing import Any

from athena_trial import accounts, balance, clock, people, plans
from athena_trial.balance import Held
from athena_trial.google import Person
from athena_trial.money import Used
from athena_trial.payments import Message, Paid, PlanNow, Returned
from athena_trial.refusal import Refuse
from athena_trial.settings import Settings
from athena_trial.store import MemoryStore

DAY = 86_400
MODEL = "claude-sonnet-5-6"


@dataclass
class Call:
    """A line of the book: what was set aside, and what it came to."""

    held: Held
    until: float
    begun: float
    cost: int | None = None  # None while it is set aside


@dataclass
class Invoice:
    """A month somebody paid for, as the payment service knows it, and which of its messages have come."""

    who: str
    plan: str
    start: int
    end: int
    said: bool = False
    back: bool = False


class Game:
    def __init__(self, seed: int) -> None:
        self.dice = random.Random(seed)
        self.time = 1_798_632_000.0
        self.store = MemoryStore(lambda: self.time)
        self.did: Counter[str] = Counter()
        self.settings = Settings(
            gift_micro=self.dice.choice([50_000, 400_000, 5_000_000]),
            margin_micro=self.dice.choice([0, 20_000, 350_000]),
            day_micro=self.dice.choice([600_000, 40_000_000]),
            at_once=self.dice.choice([1, 4, 20]),
            window_calls=self.dice.choice([5, 60]),
            month_micro=self.dice.choice([60_000, 700_000]),
        )
        self.book: dict[str, Call] = {}
        self.erased: set[str] = set()
        self.stopped: set[str] = set()  # accounts, by our own word
        self.tools: dict[str, list[tuple[str, str]]] = {}  # a person's tool calls, and where each was made
        self.dry_until: dict[str, float] = {}
        self.invoices: dict[str, Invoice] = {}
        self.outbox: list[Message] = []
        for n in range(self.dice.randrange(1, 4)):
            credit = self.dice.choice([1_000_000, 8_000_000, 100_000_000])
            account = accounts.new("gift", f"key-{n}", credit, self.dice.randrange(1, 29))
            self.store.run(lambda tx, n=n, account=account: tx.put("accounts", f"account-{n}", account))  # type: ignore[misc]
        bought = accounts.new("paid", "key-p", 100_000_000, 1)
        self.store.run(lambda tx: tx.put("accounts", "bought", bought))
        for n in range(self.dice.randrange(1, 6)):
            self.join(f"person-{n}")

    # -- what can happen -----------------------------------------------------------------------------

    def join(self, who: str) -> None:
        def work(tx: Any) -> None:
            people.join(tx, self.settings, who, Person(who, f"{who}@example.com"), None, self.time)
            people.invite(tx, self.settings, who, self.time)

        def redeem(tx: Any) -> None:
            tx.put("codes", f"code of {who}", {"person": who, "until": self.time + 600, "challenge": ""})
            people.redeem(tx, self.settings, "door", f"code of {who}", "", "key", f"pass of {who}", self.time)

        try:
            self.store.run(work)
            self.store.run(redeem)
        except Refuse:
            self.did["no room"] += 1

    def _people(self) -> list[str]:
        return sorted(k for k, p in self.store.docs.get("people", {}).items() if p["grants"])

    def begin(self, who: str) -> None:
        most = self.dice.choice([1, 900, 30_000, 160_000, 350_000, 900_000])
        known = self.tools.get(who, [])
        in_work = self.dice.random() < 0.4
        month = self._has_month(who)
        tool = self.dice.choice(known)[0] if known and self.dice.random() < 0.9 else "toolu_unknown"
        name = f"call-{len(self.book)}"
        before = self.store.docs["people"][who]
        pins = {before.get("gift_account"), before.get("paid_account")}
        try:
            held = self.store.run(
                lambda tx: balance.reserve(
                    tx,
                    self.settings,
                    who,
                    name,
                    MODEL,
                    most,
                    (tool,) if in_work else (),
                    in_work,
                    "ref",
                    self.time,
                )
            )
        except Refuse as e:
            self.did[e.code] += 1
            return
        self.did["begun"] += 1
        if month:
            self.did["begun on a month"] += 1
        kind = self.store.docs["accounts"][held.account]["kind"]
        assert kind == ("paid" if month else "gift"), "billed to the wrong kind of account"
        assert not pins & self.stopped, "somebody of a stopped account is served"
        assert held.account not in self.stopped, "a stopped account is used"
        assert self.dry_until.get(held.account, 0) <= self.time, "a dry account is used"
        if in_work and (at := dict(known).get(tool)):
            kinds = self.store.docs["accounts"]
            same = kinds[at]["kind"] == kinds[held.account]["kind"]
            assert held.account == at or not same, "a piece of work went on in another account"
        self.book[name] = Call(held, self.time + self.settings.hold_s, self.time)

    def running(self) -> list[Call]:
        return [c for c in self.book.values() if c.cost is None]

    def settle(self, call: Call) -> None:
        cost = self.dice.choice([0, call.held.most, self.dice.randrange(call.held.most + 1)])
        tools = (f"toolu_{len(self.did)}_{self.dice.randrange(10**6)}",) if self.dice.random() < 0.5 else ()
        lost = call.until <= self.time
        booked = self.store.run(
            lambda tx: balance.settle(tx, call.held, cost, Used(), "answered", tools, self.time)
        )
        if call.cost is not None or call.held.person in self.erased:
            assert not booked, "a call was settled twice"
        elif booked:
            # late, and nothing closed its hold yet: the real cost is still the better one
            call.cost = cost
            self.did["settled late" if lost else "settled"] += 1
            self.tools.setdefault(call.held.person, []).extend((t, call.held.account) for t in tools)
            self.tools[call.held.person] = self.tools[call.held.person][-accounts.WORK_KEPT :]

    def lose(self) -> None:
        """The book's own view of holds whose time is over: spent, once anything looks at the person."""
        for call in self.running():
            person = self.store.docs["people"].get(call.held.person)
            if person is not None and call.held.call not in person["holds"]:
                assert call.until <= self.time, "a hold vanished before its time"
                call.cost = call.held.most
                self.did["lost"] += 1

    # -- payments: what happens there, and when it is told ---------------------------------------------

    def _has_month(self, who: str) -> bool:
        """By the book: a month that was told, holds now, and whose money has not gone back."""
        return any(
            i.who == who and i.said and not i.back and i.start <= self.time < i.end
            for i in self.invoices.values()
        )

    def _send(self, about: str, said: Paid | PlanNow | Returned) -> None:
        self.outbox.append(Message(f"evt_{self.dice.randrange(10**12)}", type(said).__name__, about, said))

    def pay(self, who: str) -> None:
        mine = [i for i in self.invoices.values() if i.who == who]
        if mine and self.dice.random() < 0.7:
            plan, start = mine[-1].plan, max(mine[-1].end, int(self.time) - 5 * DAY)
        else:
            plan, start = f"sub_{who}_{len(mine)}", int(self.time)
        name = f"in_{len(self.invoices)}"

        def payer(tx: Any) -> str:
            person = tx.get("people", who)
            return plans.payer(tx, who, person, f"payer of {who}")

        ref = self.store.run(payer)
        self.invoices[name] = Invoice(who, plan, start, start + 30 * DAY)
        paid = Paid(name, plan, f"cus_{who}", ref, start, start + 30 * DAY, 1_500, 1_240, "usd")
        self._send(name, paid)
        if self.dice.random() < 0.2:
            self._send(name, paid)  # the same thing in two messages
        self.did["paid"] += 1

    def happen(self) -> None:
        """Something else to a payment: its money goes back, or its plan changes."""
        name = self.dice.choice(sorted(self.invoices))
        plan, roll = self.invoices[name].plan, self.dice.random()
        if roll < 0.5:
            full = self.dice.random() < 0.7
            why = self.dice.choice(["refund", "dispute"])
            self._send(name, Returned((name,), full, why))  # type: ignore[arg-type]
            self.did["money back" if full else "a part back"] += 1
        else:
            status = self.dice.choice(["runs", "late", "over"])
            ending = self.dice.random() < 0.3
            self._send(plan, PlanNow(plan, "cus", "", status, ending, self.time))  # type: ignore[arg-type]
            self.did["plan changes"] += 1

    def told(self) -> None:
        """One message comes, any of those that wait; sometimes it stays, and comes again."""
        message = self.dice.choice(self.outbox)
        if self.dice.random() < 0.8:
            self.outbox.remove(message)
        else:
            self.did["told twice"] += 1
        self.store.run(lambda tx: plans.apply(tx, self.settings, message, self.time))
        said = message.said
        if isinstance(said, Paid):
            self.invoices[said.invoice].said = True
        elif isinstance(said, Returned) and said.full:
            self.invoices[said.invoices[0]].back = True
        self.did["told"] += 1

    def months(self) -> None:
        """An allowance for each month that was paid, and only while its money is there."""
        for who, person in self.store.docs.get("people", {}).items():
            kept = {g["id"]: g for g in person["grants"] if g["kind"] == "month"}
            assert len(kept) == sum(g["kind"] == "month" for g in person["grants"]), (
                "a month was granted twice"
            )
            for name, grant in kept.items():
                invoice = self.invoices[name]
                assert invoice.who == who and invoice.said, "an allowance without a payment"
                assert grant["granted"] == self.settings.month_micro and grant["from"] == invoice.start
                if invoice.back:
                    assert grant["until"] <= self.time, "an allowance after its money went back"
                else:
                    assert grant["paid_until"] == invoice.end, "a month that does not end as it was paid"
                    late = grant["until"] - invoice.end
                    assert late == self.settings.month_grace_s, "what is left of a month holds too long"
            for name, invoice in self.invoices.items():
                if invoice.who == who and invoice.said and not invoice.back:
                    assert name in kept, "a month was paid and not granted"

    def account(self) -> None:
        name = self.dice.choice(sorted(self.store.docs["accounts"]))
        what = self.dice.choice(["dry", "dry", "stop", "start"])
        if what == "dry":
            if self.store.run(lambda tx: accounts.dry(tx, name, self.time)):
                self.dry_until[name] = self.store.docs["accounts"][name]["dry_until"]
        elif what == "stop":
            self.store.run(lambda tx: accounts.stop(tx, name, "test", self.time))
            self.stopped.add(name)
        else:
            self.store.run(lambda tx: accounts.start(tx, name))
            self.stopped.discard(name)
            self.dry_until.pop(name, None)
        self.did[what] += 1

    def erase(self, who: str) -> None:
        going = sorted(self.store.docs["people"][who].get("plans", {}))
        if going:
            assert self.store.run(lambda tx: people.erase(tx, who, self.time)) is None or all(
                p["status"] == "over"
                for p in self.store.docs["people"].get(who, {}).get("plans", {}).values()
            )
        self.store.run(lambda tx: people.erase(tx, who, self.time, going))
        self.erased.add(who)
        for call in self.running():
            if call.held.person == who:
                call.cost = call.held.most
        while self.store.run(lambda tx: people.forget_calls(tx, who, 3)):
            pass
        self.did["erased"] += 1

    def step(self) -> None:
        roll, some = self.dice.random(), self._people()
        if some and roll < 0.45:
            self.begin(self.dice.choice(some))
        elif roll < 0.75 and self.book:
            waiting = self.running()
            again = not waiting or self.dice.random() < 0.1
            self.settle(self.dice.choice(list(self.book.values()) if again else waiting))
        elif some and roll < 0.80:
            who = self.dice.choice(some)
            self.store.run(lambda tx: people.standing(tx, self.settings, who, self.time))
        elif some and roll < 0.82:
            who = self.dice.choice(some)
            change = self.dice.choice([people.stop, people.start])
            self.store.run(lambda tx: change(tx, who))
        elif some and roll < 0.83:
            self.erase(self.dice.choice(some))
        elif some and roll < 0.85:
            self.pay(self.dice.choice(some))
        elif self.invoices and roll < 0.87:
            self.happen()
        elif self.outbox and roll < 0.92:
            self.told()
        elif roll < 0.94:
            self.account()
        else:
            self.time += self.dice.choice([1, 30, 400, 901, 5_000, DAY, 12 * DAY])

    # -- what has to hold ----------------------------------------------------------------------------

    def check(self, left_before: dict[str, int], new_grants: bool) -> dict[str, int]:
        self.lose()
        self.months()
        spent: Counter[tuple[str, str]] = Counter()
        held: Counter[tuple[str, str]] = Counter()
        by_person: Counter[str] = Counter()
        for call in self.book.values():
            if call.cost is None:
                held[call.held.account, clock.day(call.begun)] += call.held.most
                by_person[call.held.person] += call.held.most
            else:
                spent[call.held.account, clock.day(call.begun)] += call.cost
                by_person[call.held.person] += call.cost
        for name, account in self.store.docs["accounts"].items():
            for sums in (account["days"], account["months"]):
                kept = {
                    at: c
                    for (n, at), c in spent.items()
                    if n == name and (sums is not account["days"] or at in sums)
                }
                assert sum(s["spent"] for s in sums.values()) == sum(kept.values()), f"{name}: spent"
                running = sum(c for (n, _), c in held.items() if n == name)
                assert sum(s["held"] for s in sums.values()) == running, f"{name}: held"
        for at, day in self.store.docs.get("days", {}).items():
            assert day["spent"] == sum(c for (_, d), c in spent.items() if d == at), "the day's spent"
            assert day["held"] == sum(c for (_, d), c in held.items() if d == at), "the day's held"
            assert day["spent"] + day["held"] <= self.settings.day_micro, "more than a day allows"
        now: dict[str, int] = {}
        for who, person in self.store.docs.get("people", {}).items():
            grants = person["grants"]
            for g in grants:
                assert g["spent"] >= 0 and g["held"] >= 0, "below nothing"
                assert g["spent"] + g["held"] <= g["granted"] + self.settings.margin_micro, "past the ceiling"
            assert sum(g["spent"] + g["held"] for g in grants) == by_person[who], "a person's sum"
            assert len(person["holds"]) <= self.settings.at_once, "more at once than allowed"
            now[who] = sum(g["granted"] - g["spent"] for g in grants)
            if who in left_before and not new_grants:
                assert now[who] <= left_before[who], "a balance went up"
        assert not self.erased & set(self.store.docs.get("people", {})), "somebody erased is back"
        assert not [c for c in self.store.docs.get("calls", {}).values() if c["person"] in self.erased]
        return now


def play(seed: int, steps: int = 60) -> Counter[str]:
    game = Game(seed)
    left: dict[str, int] = {}
    for n in range(steps):
        granted = game.did["told"]
        try:
            game.step()
            left = game.check(left, game.did["told"] > granted)
        except AssertionError as e:
            raise AssertionError(f"game {seed}, step {n}: {e}") from e
    return game.did
