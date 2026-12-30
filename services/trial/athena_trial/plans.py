"""The monthly plan: who can take one, what a message of the payment service does, and what is owed.

A month is granted for an invoice that was paid, and for nothing else: not for a plan that runs, not for a
page somebody came back from. Each invoice has a document, and whichever message comes first writes it, so
the order of messages makes no difference: a refund that comes before its payment leaves a payment that
grants nothing.

What is kept of the payment service is ids: of a customer, a subscription, an invoice. A person is known
there by a random number of ours (`payers`), and by nothing else of us.

What the owner has to hear is answered and not said here, because a transaction may run twice."""

from __future__ import annotations

from typing import Any

from athena_trial import accounts, clock, grants
from athena_trial.contract import Plan
from athena_trial.payments import Message, Noted, Page, Paid, PlanNow, Returned, Unclear
from athena_trial.settings import Settings
from athena_trial.store import Doc, Tx

#: Something for the owner: the words, and ids and numbers to them.
Note = tuple[str, dict[str, str | int | bool]]
#: How long a message is remembered. Stripe tries for three days and lets one be sent again for thirty.
REMEMBERED_S = 60 * grants.DAY_S
#: How long an erasing that was begun keeps a person from paying, should it break off.
LEAVING_S = 600


# -- how a plan stands -------------------------------------------------------------------------------------


def _stands(plan: Doc, now: float) -> Plan | None:
    """A plan as the person sees it, or None before anything was paid for it."""
    if "until" not in plan:
        return None
    until = clock.iso(plan["until"])
    if plan["status"] == "over" or plan["ending"]:
        return {"state": "ending" if plan["until"] > now else "ended", "until": until}
    return {"state": "late" if plan["status"] == "late" else "active", "until": until}


def running(person: Doc, now: float) -> tuple[str, Doc] | None:
    """The plan that runs, by its subscription: paid for and not at its end, or on its way to be paid."""
    found = []
    for name, plan in person.get("plans", {}).items():
        stands = _stands(plan, now)
        if stands["state"] != "ended" if stands else plan["status"] == "runs" and not plan["ending"]:
            found.append((name, plan))
    return max(found, key=lambda p: (p[1].get("until", 0), p[0])) if found else None


def shown(person: Doc, now: float) -> Plan | None:
    """The plan a person is told of: the one that runs, else the last that did."""
    runs = running(person, now)
    known = [runs[1]] if runs else list(person.get("plans", {}).values())
    known = [p for p in known if "until" in p]
    return _stands(max(known, key=lambda p: int(p["until"])), now) if known else None


def offered(tx: Tx, settings: Settings, person: Doc, now: float) -> bool:
    """Whether this person can take a plan now. Nobody is sold what they could not use: not while the trial
    is paused, not somebody whose account is stopped, and not when the bought credit does not cover it."""
    if not settings.plan_open or settings.paused or person["state"] != "active":
        return False
    if running(person, now) or person.get("leaving", 0) > now or accounts.barred(tx, person):
        return False
    own = str((page(person, now) or {}).get("key", ""))
    needs = accounts.month_needs(person, settings, now)
    return bool(accounts.room(tx, settings, now, "paid")) and (
        accounts.month_room(tx, settings, now, but=own) >= needs
    )


# -- taking one --------------------------------------------------------------------------------------------


def page(person: Doc, now: float) -> Doc | None:
    """The page to pay on this person has open."""
    checkout: Doc | None = person.get("checkout")
    return checkout if person.get("paying") and checkout and checkout["until"] > now else None


def payer(tx: Tx, person_id: str, person: Doc, ref: str) -> str:
    """The random number a person is known by at the payment service, theirs for good."""
    if not person.get("payer"):
        person["payer"] = ref
        tx.put("payers", ref, {"person": person_id})
        tx.put("people", person_id, person)
    return str(person["payer"])


def keep_page(tx: Tx, person_id: str, person: Doc, made: Page) -> None:
    person |= {"paying": "yes", "checkout": {"key": made.key, "url": made.url, "until": made.until}}
    tx.put("people", person_id, person)


# -- what a message does -----------------------------------------------------------------------------------


def apply(tx: Tx, settings: Settings, message: Message, now: float) -> list[Note]:
    """Does what a message says, once. Answers what the owner has to hear."""
    if tx.get("messages", message.id) is not None:
        return []
    tx.put("messages", message.id, {"kind": message.kind, "until": int(now) + REMEMBERED_S})
    said = message.said
    if isinstance(said, Paid):
        return _paid(tx, settings, message, said, now)
    if isinstance(said, PlanNow):
        return _plan(tx, message, said, now)
    if isinstance(said, Returned):
        return _returned(tx, message, said, now)
    if isinstance(said, Noted):
        return [(said.what, {"about": message.about})]
    if isinstance(said, Unclear):
        return _keep(tx, message, said.why, now)
    return []


def _keep(tx: Tx, message: Message, why: str, now: float) -> list[Note]:
    """A message nobody here can be found for: its ids are kept for the owner, and nothing about a person."""
    tx.put("letters", message.id, {"kind": message.kind, "about": message.about, "why": why, "at": int(now)})
    return [("a message about a payment could not be used", {"about": message.about, "why": why})]


def _find(tx: Tx, ref: str, subscription: str) -> tuple[str, str, Doc | None]:
    """Whom a message is about: our reference, the person's id ("" when unknown or erased), their document."""
    ref = ref or str((tx.get("subscriptions", subscription) or {}).get("payer", ""))
    known = tx.get("payers", ref) if ref else None
    if known is None:
        return "", "", None
    tx.put("subscriptions", subscription, {"payer": ref})
    person_id = str(known.get("person", ""))
    return ref, person_id, tx.get("people", person_id) if person_id else None


def _paid(tx: Tx, settings: Settings, message: Message, said: Paid, now: float) -> list[Note]:
    ref, person_id, person = _find(tx, said.payer, said.subscription)
    invoice = tx.get("invoices", said.invoice) or {}
    if not ref:
        return _keep(tx, message, "nobody here has this subscription", now)
    if invoice.get("paid"):
        return []
    facts: dict[str, str | int | bool] = {"invoice": said.invoice}
    invoice |= {
        "paid": True,
        "at": int(now),
        "subscription": said.subscription,
        "start": said.start,
        "end": said.end,
    }
    invoice |= {"amount": said.amount, "net": said.net, "currency": said.currency}
    tx.put("invoices", said.invoice, invoice)
    if person is None:
        return [("somebody whose entry is erased was charged: give the money back", facts)]
    if invoice.get("returned"):
        return []  # the refund came first, and was told
    if said.amount <= 0:
        return [("an invoice was settled without money, so nothing was granted for it", facts)]

    plans = person.setdefault("plans", {})
    plan = plans.setdefault(said.subscription, {"status": "runs", "ending": False, "asked": 0.0})
    plan["customer"] = said.customer or plan.get("customer", "")
    if "until" not in plan:
        _page_done(person)
    plan["until"] = max(plan.get("until", 0), said.end)
    if plan["status"] == "late":
        plan["status"] = "runs"  # the payment it was late with came
    # Stripe collects for the next month about an hour after this one ended; what is left bridges that
    month = grants.new("month", said.invoice, settings.month_micro, said.end + settings.month_grace_s)
    person["grants"].append({**month, "from": said.start, "paid_until": said.end, "plan": said.subscription})
    notes: list[Note] = []
    pinned = accounts.pinned(person, "paid")
    if not pinned or accounts.state(accounts.load(tx, pinned), now) == "dry":
        person["paid_account"] = accounts.for_month(tx, settings, now) or pinned
    tx.put("people", person_id, person)
    if not person["paid_account"] or sum(accounts.room(tx, settings, now, "paid").values()) < 0:
        notes.append(("the bought credit does not cover the months that are paid: buy more", facts))
    if len([p for p in plans.values() if p["status"] != "over" and not p["ending"]]) > 1:
        notes.append(("somebody pays for two plans: cancel one and give its money back", facts))
    if person["state"] == "stopped" or accounts.barred(tx, person):
        notes.append(("somebody who is not served has paid for a month: it is owed", facts))
    return notes


def _plan(tx: Tx, message: Message, said: PlanNow, now: float) -> list[Note]:
    ref, person_id, person = _find(tx, said.payer, said.subscription)
    if not ref:
        return _keep(tx, message, "nobody here has this subscription", now)
    if person is None:
        if said.status == "over":
            return []
        return [
            ("a plan of somebody whose entry is erased still runs: cancel it", {"about": said.subscription})
        ]
    plan = person.setdefault("plans", {}).setdefault(said.subscription, {"asked": 0.0, "status": "late"})
    if plan["status"] == "over" or plan["asked"] > said.asked:
        return []  # over is over, and an older look says nothing new
    plan |= {"status": said.status, "ending": said.ending, "asked": said.asked}
    plan["customer"] = said.customer or plan.get("customer", "")
    if said.status == "runs" and "until" not in plan:
        _page_done(person)
    tx.put("people", person_id, person)
    return []


def _page_done(person: Doc) -> None:
    """The page this person had open led to a plan, which is known from now on by itself."""
    person.pop("paying", None)
    person.pop("checkout", None)


def _returned(tx: Tx, message: Message, said: Returned, now: float) -> list[Note]:
    if not said.invoices:
        return _keep(tx, message, f"a {said.why} of a payment without an invoice", now)
    notes: list[Note] = []
    for name in said.invoices:
        facts: dict[str, str | int | bool] = {"invoice": name, "why": said.why}
        if not said.full:
            notes.append(("a part of a month was paid back; the month goes on", facts))
            continue
        invoice = tx.get("invoices", name) or {}
        if invoice.get("returned"):
            continue
        tx.put("invoices", name, {**invoice, "returned": said.why, "returned_at": int(now)})
        if not invoice.get("paid"):
            notes.append(("money went back for an invoice that is not known here, or not yet", facts))
            continue
        _, person_id, person = _find(tx, "", str(invoice["subscription"]))
        if person is not None:
            _end_month(tx, person_id, person, name, now)
        notes.append(("the money for a month went back, and the month ended", facts))
    return notes


def _end_month(tx: Tx, person_id: str, person: Doc, invoice: str, now: float) -> None:
    for grant in person["grants"]:
        if grant["id"] == invoice:
            grant["until"] = min(grant["until"], int(now))
            subscription = grant["plan"]
            grant["paid_until"] = min(grant["paid_until"], int(now))
            ends = [g["paid_until"] for g in person["grants"] if g.get("plan") == subscription]
            person["plans"][subscription]["until"] = max(ends)
    tx.put("people", person_id, person)


# -- what is owed, and an end -----------------------------------------------------------------------------


def owed(tx: Tx, now: float, *, account: str = "", person: str = "") -> list[tuple[str, Doc]]:
    """The paid months that hold now and that nobody can use, because the person or an account of theirs is
    stopped: whose they are, and the grant. Of one account's people, of one person, or all."""
    found = []
    for key, p in tx.find("people"):
        mine = [accounts.pinned(p, kind) for kind in accounts.KINDS]
        if (account and account not in mine) or (person and key != person):
            continue
        if (months := grants.months(p, now)) and (p["state"] == "stopped" or accounts.barred(tx, p)):
            found += [(str(p["email"]), g) for g in months]
    return found


def owed_notes(tx: Tx, now: float, *, account: str = "", person: str = "") -> list[Note]:
    return [
        (
            "a paid month cannot be used: it is owed",
            {"invoice": g["id"], "left_micro": g["granted"] - g["spent"], "until": clock.iso(g["until"])},
        )
        for _, g in owed(tx, now, account=account, person=person)
    ]


def leave(tx: Tx, person_id: str, now: float) -> tuple[list[str], str]:
    """Somebody wants their entry erased. First everything that could ask them for money has to end: the
    plans that are not over, and the page they may be paying on. Until then they can open no other."""
    person = tx.get("people", person_id)
    if person is None:
        return [], ""
    going = [name for name, plan in person.get("plans", {}).items() if plan["status"] != "over"]
    key = str(person.get("checkout", {}).get("key", ""))
    if going or key:
        tx.put("people", person_id, {**person, "leaving": int(now) + LEAVING_S})
    return sorted(going), key


def stay(tx: Tx, person_id: str) -> None:
    person = tx.get("people", person_id)
    if person is not None and person.pop("leaving", None):
        tx.put("people", person_id, person)


def erase(tx: Tx, person: Doc, now: float) -> list[Note]:
    """What stays of an erased person's payments: the invoices, which name nobody, with what was used of
    them, and the random number, which leads nowhere from now on."""
    if ref := person.get("payer"):
        tx.put("payers", ref, {"erased": clock.day(now)})
    notes: list[Note] = []
    for grant in person["grants"]:
        if grant["kind"] == "month":
            tx.put(
                "invoices", grant["id"], {**(tx.get("invoices", grant["id"]) or {}), "spent": grant["spent"]}
            )
            if grants.holds(grant, now) and grant["spent"] < grant["granted"]:
                facts: dict[str, Any] = {
                    "invoice": grant["id"],
                    "left_micro": grant["granted"] - grant["spent"],
                }
                notes.append(("somebody had their entry erased with a paid month left", facts))
    return notes
