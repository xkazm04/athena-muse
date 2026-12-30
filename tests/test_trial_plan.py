"""The monthly plan of the trial: a page to pay on, the payment service's messages in every order, a month's
allowance and its end, what is owed, and an entry erased while a plan runs.

The messages have the shape of Stripe's: `stripe_fixtures.json` are nine objects of the fixtures Stripe
publishes (github.com/stripe/openapi, openapi/fixtures3.json at ace8f2f1, 15 December 2026, MIT)."""

from __future__ import annotations

import copy
import itertools
import json
import time
from pathlib import Path
from typing import Any

import anyio
import httpx
import pytest

from athena_trial import accounts, admin, money
from athena_trial.local import EMAIL, Local
from athena_trial.money import Used
from athena_trial.payments import KINDS, PAYER, Paid, PlanNow, Returned, StripePayments, Unclear, signed
from athena_trial.refusal import Refuse
from athena_trial.stripe_standin import AMOUNT, MONTH_S, StripeStandIn, signature
from trial_kit import (
    NOON,
    OPUS,
    SIGNING,
    SITE,
    SONNET,
    Computer,
    Lines,
    World,
    ask,
    error,
    every_line,
    message,
    said,
    streamed,
    trial,
)

ANN, BOB = "ann@example.com", "bob@example.com"
MONTH, MARGIN = 10_000_000, 350_000
STRIPES: dict[str, Any] = json.loads((Path(__file__).parent / "stripe_fixtures.json").read_text("utf-8"))


@pytest.fixture
def lines() -> Any:
    yield from every_line()


async def with_plan(**changes: Any) -> tuple[World, Computer, str]:
    world = World(**changes)
    world.sell()
    ann = await world.person()
    return world, ann, await world.subscribe(ann)


def month(world: World, email: str = ANN) -> dict[str, Any]:
    [grant] = [g for g in world.entry(email)["grants"] if g["kind"] == "month"]
    return grant  # type: ignore[no-any-return]


def told(lines: Lines) -> list[str]:
    """What the owner was told."""
    said = [json.loads(line.partition(" ")[2]) for line in lines.all if line.startswith("athena_trial")]
    return [m["message"] for m in said if m.get("owner")]


# -- the signature ---------------------------------------------------------------------------------------

#: The body Stripe's own library tests with (stripe-python, tests/test_webhook.py), and its signature by
#: `openssl dgst -sha256 -hmac whsec_test_secret` over `1798765432.` and the body.
BODY = b"""{
  "id": "evt_test_webhook",
  "object": "event",
  "data": { "object": { "id": "rdr_123", "object": "terminal.reader" } }
}"""
AT, KNOWN = 1_798_765_432, "8561235e81b927a798e2fe727402a3942bbdaca3bb791049286308598c2db141"


def test_a_signature_is_checked_as_stripe_says() -> None:
    other = "38c9f77a6fdb86d7f67e427e6076f1e38e244eb8ddc7a90f7f9dd4478d5bb2c2"
    good = [
        f"t={AT},v1={KNOWN}",
        f"t={AT},v1={other},v1={KNOWN}",  # two secrets at once, while one is exchanged
        f"v1={KNOWN},t={AT}",
        f"t={AT},v1={KNOWN},v0={other},secret=whsec_***zVt,destination=we_1,payload=a25aefc6,new",
    ]
    bad = [
        "",
        KNOWN,
        f"v1={KNOWN}",
        f"t={AT}",
        f"t={AT},v1={other}",
        f"t={AT},v0={KNOWN}",
        f"t={AT + 1},v1={KNOWN}",
        f"t={AT},t={AT},v1={KNOWN}",
        f"t={AT}x,v1={KNOWN}",
        f"t={AT},v1=ž",
    ]
    assert all(signed(BODY, header, SIGNING, AT) for header in good)
    assert not any(signed(BODY, header, SIGNING, AT) for header in bad)
    assert not signed(BODY + b"\n", good[0], SIGNING, AT) and not signed(BODY, good[0], "whsec_other", AT)
    assert [signed(BODY, good[0], SIGNING, AT + off) for off in (-301, -300, 300, 301)] == [
        False,
        True,
        True,
        False,
    ]


@trial
async def test_a_message_without_a_signature_does_nothing() -> None:
    world = World()
    world.sell()
    ann = await world.person()
    page = (await ann.get("POST", "/v1/plan")).json()["url"]
    world.stripe.pay(page.rpartition("/")[2])
    waiting = list(world.stripe.messages)
    for body in waiting:
        for header in (
            "",
            signature(body, "whsec_other", world.time),
            signature(body, SIGNING, world.time - 301),
        ):
            reply = await world.message(body, header)
            assert (reply.status, reply.code) == (401, "signature_wrong")
        assert (
            await world.message(body + b" ", signature(body, SIGNING, world.time))
        ).code == "signature_wrong"
    assert len(world.entry()["grants"]) == 1 and "invoices" not in world.store.docs
    # and coming back from the page is believed as little: only the message grants
    assert (await ann.standing())["left_micro"] == 5_000_000


# -- reading Stripe's messages -----------------------------------------------------------------------------


def event(kind: str, about: str, **changes: Any) -> bytes:
    """A message as Stripe's fixtures have it, about one of their objects with these changes."""
    whole = copy.deepcopy(STRIPES["event"]) | {"type": kind, "id": f"evt_{kind.replace('.', '_')}"}
    whole["data"]["object"] = copy.deepcopy(STRIPES[about]) | changes
    return json.dumps(whole).encode()


def line(start: int, end: int, *, proration: bool = False, kind: str = "subscription_item_details") -> Any:
    one = copy.deepcopy(STRIPES["invoice"]["lines"]["data"][0]) | {"period": {"start": start, "end": end}}
    one["parent"]["type"] = kind
    one["parent"]["subscription_item_details"]["proration"] = proration
    return one


def invoice(*lines: Any, **changes: Any) -> dict[str, Any]:
    details = {"subscription": "sub_1", "metadata": {PAYER: "ref1"}}
    parent = {**STRIPES["invoice"]["parent"], "type": "subscription_details", "subscription_details": details}
    listed = {**STRIPES["invoice"]["lines"], "data": list(lines)}
    return {"parent": parent, "lines": listed, "amount_paid": 1_500, "total_excluding_tax": 1_240} | changes


class Reads:
    """`StripePayments` over answers written here."""

    def __init__(self, **answers: Any) -> None:
        self.answers = answers
        self.asked: list[httpx.Request] = []
        from athena_trial.secret import EnvSecrets

        self.stripe = StripePayments(
            httpx.AsyncClient(transport=httpx.MockTransport(self.answer)),
            EnvSecrets({"k": "sk_test_1", "s": SIGNING}),
            "k",
            "s",
            SITE,
            lambda: NOON,
        )

    def answer(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(request)
        found = self.answers.get(request.url.path.split("/")[2])
        return httpx.Response(200, json=found) if found else httpx.Response(404, json={})

    async def __call__(self, body: bytes) -> Any:
        return (await self.stripe.read(body, signature(body, SIGNING, NOON))).said


@trial
async def test_a_paid_invoice_is_read_from_stripes_own_shape() -> None:
    read = Reads()
    body = event("invoice.paid", "invoice", **invoice(line(100, 200, proration=True), line(1_000, 2_000)))
    assert await read(body) == Paid(
        invoice=STRIPES["invoice"]["id"],
        subscription="sub_1",
        customer=STRIPES["invoice"]["customer"],
        payer="ref1",
        start=1_000,
        end=2_000,
        amount=1_500,
        net=1_240,
        currency="usd",
    )
    assert read.asked == []
    whole = invoice(
        line(1_000, 2_000), customer=STRIPES["checkout.session"] | {"id": "cus_9"}, total_excluding_tax=None
    )
    found = await read(event("invoice.paid", "invoice", **whole))
    assert (found.customer, found.net) == ("cus_9", 1_500)
    for other in (
        event("invoice.paid", "invoice"),  # as it stands in the fixtures: made from a quote
        event("invoice.paid", "invoice", **invoice(line(1, 2, kind="invoice_item_details"))),
        event("invoice.paid", "invoice", **invoice(line(2, 1))),
        event("invoice.paid", "invoice", **invoice(line(1, 2, proration=True))),
        event("invoice.paid", "invoice", **invoice(line(1, 2), amount_paid="1500")),
        event("invoice.paid", "invoice", parent=None, subscription="sub_1"),  # before 2025-03-31.basil
    ):
        assert isinstance(await read(other), Unclear)


@trial
async def test_a_plan_is_read_as_it_stands_now_and_not_as_its_message_says() -> None:
    plan = STRIPES["subscription"] | {
        "metadata": {PAYER: "ref1"},
        "cancel_at_period_end": False,
        "cancel_at": None,
    }
    name = plan["id"]
    cases: list[tuple[dict[str, Any], str, bool]] = [
        ({}, "runs", False),
        ({"cancel_at_period_end": True}, "runs", True),
        ({"cancel_at": 5}, "runs", True),
        ({"status": "past_due"}, "late", False),
        ({"status": "unpaid"}, "late", False),
        ({"status": "a new one"}, "late", False),
        ({"status": "canceled"}, "over", False),
        ({"status": "incomplete_expired"}, "over", False),
    ]
    for changes, status, ending in cases:
        read = Reads(subscriptions=plan | changes)
        for kind in (
            "customer.subscription.created",
            "customer.subscription.updated",
            "customer.subscription.deleted",
        ):
            said = await read(event(kind, "subscription", status="trialing"))
            assert said == PlanNow(name, plan["customer"], "ref1", status, ending, NOON)  # type: ignore[arg-type]
        assert {str(r.url) for r in read.asked} == {f"https://api.stripe.com/v1/subscriptions/{name}"}
        assert read.asked[0].headers["authorization"] == "Bearer sk_test_1"
        assert read.asked[0].headers["stripe-version"] == "2026-12-16.endive"
    failed = invoice(line(1, 2))
    failed["parent"]["subscription_details"]["subscription"] = name
    read = Reads(subscriptions=plan | {"status": "past_due"})
    assert (await read(event("invoice.payment_failed", "invoice", **failed))).status == "late"
    assert (await Reads()(event("customer.subscription.deleted", "subscription"))).status == "over"


@trial
async def test_money_that_went_back_is_read_with_the_invoice_it_was_for() -> None:
    payment = copy.deepcopy(STRIPES["invoice_payment"]) | {"invoice": "in_7"}
    read = Reads(invoice_payments={"data": [payment], "has_more": False})
    whole = event("charge.refunded", "charge", payment_intent="pi_1", refunded=True)
    assert await read(whole) == Returned(("in_7",), True, "refund")
    asked = dict(read.asked[0].url.params)
    assert asked == {
        "payment[type]": "payment_intent",
        "payment[payment_intent]": "pi_1",
        "status": "paid",
        "limit": "100",
    }
    part = event("charge.refunded", "charge", payment_intent="pi_1", refunded=False, amount_refunded=50)
    assert await read(part) == Returned(("in_7",), False, "refund")
    lost = event("charge.dispute.closed", "dispute", payment_intent="pi_1", status="lost")
    assert await read(lost) == Returned(("in_7",), True, "dispute")
    read = Reads(charges=STRIPES["charge"] | {"payment_intent": "pi_1"}, invoice_payments={"data": [payment]})
    assert await read(event("charge.dispute.closed", "dispute", status="lost")) == Returned(
        ("in_7",), True, "dispute"
    )
    for status in ("needs_response", "won", "warning_closed"):
        other = await read(event("charge.dispute.closed", "dispute", payment_intent="pi_1", status=status))
        assert not isinstance(other, Returned | Unclear)
    assert await Reads()(whole) == Returned((), True, "refund")
    assert await Reads()(event("plan.created", "refund")) is None


def test_the_stand_in_says_nothing_stripe_does_not() -> None:
    """Every field of its messages is one of Stripe's own, holding the same kind of value."""
    at = [NOON]
    stripe = StripeStandIn("https://x", SIGNING, lambda: at[0])
    names = {f"subscription_data[metadata][{PAYER}]": "ref", "success_url": "s", "cancel_url": "c"}
    session = stripe._session(
        {**names, "mode": "subscription", "client_reference_id": "ref", "expires_at": "9999999999"}
    )
    plan = stripe.pay(session["id"])
    paid = stripe.renew(plan)
    stripe.renew(plan, paid=False)
    stripe.cancel(plan)
    stripe.refund(paid, 5)
    stripe.refund(paid)
    stripe.dispute(paid, "needs_response")
    stripe.dispute(paid, "lost")
    stripe.over(plan)

    def same(ours: Any, theirs: Any, at: str) -> None:
        if isinstance(ours, dict) and not at.endswith("metadata"):
            assert set(ours) <= set(theirs), f"{at}: {set(ours) - set(theirs)}"
            for name, value in ours.items():
                same(value, theirs[name], f"{at}.{name}")
        elif isinstance(ours, list):
            same(ours[0], theirs[0], f"{at}[]")
        elif None not in (ours, theirs):
            assert type(ours) is type(theirs), at

    messages = [json.loads(m) for m in stripe.messages]
    assert {m["type"] for m in messages} == set(KINDS) - {"refund.failed"}
    for m in messages:
        about = m["data"].pop("object")
        same({k: v for k, v in m.items() if k != "data"}, STRIPES["event"], "event")
        same(about, STRIPES[about["object"]], about["object"])
    same(session, STRIPES["checkout.session"], "session")


# -- taking a plan ---------------------------------------------------------------------------------------


@trial
async def test_a_plan_is_taken_paid_and_used() -> None:
    world = World()
    world.sell()
    ann = await world.person()
    world.entry()["grants"][0]["spent"] = 5_000_000
    refused = await ann.say()
    assert refused.code == "used_up" and refused.json()["error"]["plan_offered"] is True
    assert (await ann.standing())["plan_offered"] is True
    reply = await ann.get("POST", "/v1/plan")
    [session] = world.stripe.sessions
    assert reply.json() == {"url": f"https://stripe.example/pay/{session}", "page": "take"}
    method, path, sent = world.stripe.asked[-1]
    ref = sent["client_reference_id"]
    assert (method, path) == ("POST", "checkout/sessions")
    assert sent == {
        "mode": "subscription",
        "managed_payments[enabled]": "true",
        "line_items[0][price]": "price_1",
        "line_items[0][quantity]": "1",
        "client_reference_id": ref,
        "metadata[athena_payer]": ref,
        "subscription_data[metadata][athena_payer]": ref,
        "success_url": f"{SITE}/plan/thanks",
        "cancel_url": f"{SITE}/plan/back",
        "expires_at": str(int(world.time) + 3_600),
    }
    assert len(ref) == 32 and ref not in (world.id_of(), ann.held) and ANN not in str(world.stripe.asked)
    world.stripe.pay(session)
    assert (await ann.standing())["left_micro"] == 0  # paid, and nothing counts before the message
    await world.tell()
    standing = await ann.standing()
    until = "2027-01-29T12:00:00Z"
    assert standing["plan"] == {"state": "active", "until": until} and standing["plan_offered"] is False
    assert {"kind": "month", "granted_micro": MONTH, "spent_micro": 0, "until": until} in standing["grants"]
    assert standing["left_micro"] == MONTH
    assert (await ann.say()).status == 200
    assert world.anthropic.asked[-1].headers["x-api-key"] == "sk-ant-bbb-0123"
    assert month(world)["spent"] == money.cost(SONNET, Used(10, 7))
    world.check()


@trial
async def test_nobody_is_offered_a_plan_they_could_not_take_or_use() -> None:
    world = World()
    ann = await world.person()

    async def refused() -> bool:
        reply = await ann.get("POST", "/v1/plan")
        offered = (await ann.standing())["plan_offered"]
        assert offered is (reply.status == 200) and reply.code in ("", "no_plan")
        return reply.status == 409

    assert await refused()  # switched off, as it is at first
    with pytest.raises(admin.Wrong, match="plan_price"):
        world.owner("open-plan")
    world.sell(credit=15)
    assert await refused()  # the bought credit does not cover one
    world.owner("credit bought 16")
    world.owner("stop-account bought")
    assert await refused()
    world.owner("start-account bought")
    world.owner("pause")
    assert await refused()
    world.owner("resume")
    world.owner("stop-account a")
    assert await refused()  # somebody of a stopped account is served nowhere, so nothing is sold to them
    world.owner("start-account a")
    world.owner(f"stop {ANN}")
    assert await refused()
    world.owner(f"start {ANN}")
    world.owner("close-plan")
    assert await refused()
    world.owner("open-plan")
    assert not await refused()
    world.gate.payments = None  # a gateway that knows no payment service offers nothing, whatever is set
    assert await refused()


@trial
async def test_a_plan_is_sold_only_while_the_bought_credit_covers_it() -> None:
    world = World()
    world.sell(credit=16)  # one month of 10.35, and a gift's 5.35, which is used on bought credit too
    ann, bob = await world.person(), await world.person(BOB, 2)
    assert (await ann.get("POST", "/v1/plan")).json()["page"] == "take"
    assert (await bob.get("POST", "/v1/plan")).code == "no_plan"  # Ann may be paying just now
    assert (await ann.standing())["plan_offered"] is True and (await bob.standing())["plan_offered"] is False
    world.time += 3_601  # her page is over
    assert (await bob.get("POST", "/v1/plan")).json()["page"] == "take"
    world.stripe.pay(list(world.stripe.sessions)[-1])
    await world.tell()
    assert (await ann.get("POST", "/v1/plan")).code == "no_plan"
    world.owner("credit bought 31")
    assert (await ann.get("POST", "/v1/plan")).code == "no_plan"
    world.owner("credit bought 32")
    assert (await ann.get("POST", "/v1/plan")).json()["page"] == "take"


@trial
async def test_a_person_has_one_page_to_pay_on_and_cannot_pay_twice() -> None:
    world = World()
    world.sell()
    ann = await world.person()
    replies: list[str] = []

    async def one() -> None:
        replies.append((await ann.get("POST", "/v1/plan")).json()["url"])

    async with anyio.create_task_group() as tasks:
        for _ in range(3):
            tasks.start_soon(one)
    await one()
    assert len(set(replies)) == 1
    world.stripe.pay(replies[0].rpartition("/")[2])
    for _ in range(2):  # paid, and the message is late, also longer than the page would have been open
        reply = await ann.get("POST", "/v1/plan")
        assert (reply.status, reply.code) == (409, "plan_exists")
        world.time += 4_000
    await world.tell()
    assert (await ann.get("POST", "/v1/plan")).json()["page"] == "manage"
    assert len(world.stripe.subscriptions) == 1


@trial
async def test_a_plan_can_be_looked_after_whatever_else_stands_still() -> None:
    world, ann, plan = await with_plan()
    customer = world.stripe.subscriptions[plan]["customer"]
    for words in ("", "pause", "close-plan", f"stop {ANN}", "stop-account a", "stop-account bought"):
        if words:
            world.owner(words)
        reply = await ann.get("POST", "/v1/plan")
        assert reply.json() == {"url": f"https://stripe.example/manage/{customer}", "page": "manage"}, words
    assert world.stripe.asked[-1][2] == {"customer": customer, "return_url": f"{SITE}/plan/back"}
    world.stripe.down = True
    assert (await ann.get("POST", "/v1/plan")).code == "busy"


# -- months ----------------------------------------------------------------------------------------------


@trial
async def test_a_month_holds_as_long_as_stripe_says_and_what_is_left_bridges_the_next_payment() -> None:
    world, ann, plan = await with_plan(month_micro=2_000_000, month_grace_s=10_800)
    world.entry()["grants"][0]["spent"] = 5_000_000
    end = month(world)["paid_until"]
    assert end == int(world.time) + MONTH_S and month(world)["from"] == int(world.time)
    assert month(world)["until"] == end + 10_800
    world.stripe.renew(plan)  # told a while before the month begins
    world.time += 86_400
    await world.tell()
    assert (await ann.standing())["left_micro"] == 2_000_000  # the next one does not hold yet
    next(g for g in world.entry()["grants"] if g["kind"] == "month")["spent"] = 1_500_000
    world.time = end
    assert (await ann.standing())["left_micro"] == 2_500_000  # what is left of the old one, and the new one
    world.time = end + 10_800
    assert (await ann.standing())["left_micro"] == 2_000_000  # the new one alone
    world.entry()["grants"][0]["until"] = 1
    world.time = end + MONTH_S
    standing = await ann.standing()
    assert standing["left_micro"] == 2_000_000 and (await ann.say()).status == 200  # not collected yet
    assert standing["plan"]["state"] == "active"
    world.time = end + MONTH_S + 10_800
    standing = await ann.standing()
    assert standing["left_micro"] == 0 and standing["grants"] == [] and (await ann.say()).code == "used_up"
    assert standing["plan"]["state"] == "active"  # no payment told, and no allowance without one


@trial
async def test_the_ceiling_of_a_month_is_its_allowance_and_the_margin() -> None:
    world, ann, _ = await with_plan(month_micro=1_000_000)
    world.entry()["grants"][0]["spent"] = 5_000_000
    month(world)["spent"] = 999_999
    assert (
        await ann.say(message(model=OPUS, max_tokens=16_000, system="x" * 9_000))
    ).code == "too_little_left"
    world.anthropic.next = [streamed(said(input_tokens=1_000, output_tokens=1_000))]
    assert (await ann.say()).status == 200 and 1_000_000 < month(world)["spent"] <= 1_000_000 + MARGIN
    assert (await ann.say()).code == "used_up"


@trial
async def test_an_answer_that_runs_when_its_month_ends_is_paid_by_that_month() -> None:
    world, ann, plan = await with_plan()
    world.entry()["grants"][0]["spent"] = 5_000_000
    world.time = month(world)["until"] - 1

    async def next_month() -> None:
        world.time += 60
        world.stripe.renew(plan)
        await world.tell()

    whole = said(input_tokens=1_000, output_tokens=100)
    world.anthropic.next = [streamed(whole[:40], next_month, whole[40:])]
    assert (await ann.say()).status == 200
    old, new = [g for g in world.entry()["grants"] if g["kind"] == "month"]
    assert (old["spent"], old["held"], new["spent"]) == (money.cost(SONNET, Used(1_000, 100)), 0, 0)


@trial
async def test_whoever_has_a_month_runs_on_bought_credit_also_for_the_rest_of_a_gift() -> None:
    world, ann, plan = await with_plan()
    world.entry()["grants"][0]["until"] = int(world.time) + 86_400  # the gift ends first, so it pays first
    await ann.say()
    assert world.entry()["grants"][0]["spent"] > 0 and month(world)["spent"] == 0
    month(world)["spent"] = MONTH  # and also when the month is used up and the gift is not
    await ann.say()
    assert {r.headers["x-api-key"] for r in world.anthropic.asked} == {"sk-ant-bbb-0123"}
    assert world.account("a")["total"] == {"spent": 0, "held": 0}
    world.stripe.over(plan)
    world.stripe.refund(world.stripe.last(plan))
    await world.tell()
    await ann.say()  # the month is over, and the gift is a gift again
    assert world.anthropic.asked[-1].headers["x-api-key"] == "sk-ant-aaa-0123"
    world.check()


# -- messages in every order -----------------------------------------------------------------------------


@trial
async def test_a_message_counts_once_and_a_month_once_for_its_invoice() -> None:
    world, _, plan = await with_plan()
    first = world.stripe.renew(plan)
    [body] = world.stripe.messages
    await world.tell(body, body, body)
    again = json.loads(body) | {"id": "evt_another_one"}  # "two separate Event objects" for one thing
    await world.tell(json.dumps(again).encode())
    months = [g["id"] for g in world.entry()["grants"] if g["kind"] == "month"]
    assert len(months) == 2 and months[1] == first


def orders(*steps: str) -> list[tuple[str, ...]]:
    return list(itertools.permutations(steps))


@pytest.mark.parametrize("order", orders("created", "paid", "refunded"), ids="-".join)
def test_a_refund_in_any_order_leaves_no_month(order: tuple[str, ...]) -> None:
    @trial
    async def case() -> None:
        world = World()
        world.sell()
        ann = await world.person()
        page = (await ann.get("POST", "/v1/plan")).json()["url"]
        plan = world.stripe.pay(page.rpartition("/")[2])
        world.stripe.refund(world.stripe.last(plan))
        messages = dict(zip(("created", "paid", "refunded"), world.stripe.messages, strict=True))
        for name in order:
            assert (await world.tell(messages[name]))[0].status == 200
        await world.tell(*messages.values())
        assert (await ann.standing())["left_micro"] == 5_000_000
        assert not [g for g in world.entry()["grants"] if g["kind"] == "month" and g["until"] > world.time]
        [kept] = world.store.docs["invoices"].values()
        assert kept["paid"] and kept["returned"] == "refund"

    case()


@pytest.mark.parametrize("order", orders("created", "paid", "ending", "over"), ids="-".join)
def test_a_cancellation_in_any_order_keeps_what_is_paid_and_nothing_more(order: tuple[str, ...]) -> None:
    @trial
    async def case() -> None:
        world = World()
        world.sell()
        ann = await world.person()
        page = (await ann.get("POST", "/v1/plan")).json()["url"]
        plan = world.stripe.pay(page.rpartition("/")[2])
        world.stripe.cancel(plan)
        world.stripe.over(plan)
        messages = dict(zip(("created", "paid", "ending", "over"), world.stripe.messages, strict=True))
        for name in order:
            assert (await world.tell(messages[name]))[0].status == 200
        standing = await ann.standing()
        assert standing["plan"]["state"] == "ending" and standing["left_micro"] == 15_000_000
        assert standing["plan_offered"] is False
        world.time = month(world)["until"]
        standing = await ann.standing()
        assert standing["plan"]["state"] == "ended" and standing["plan_offered"] is True

    case()


@trial
async def test_a_plan_that_is_cancelled_runs_to_its_end_and_can_be_taken_again() -> None:
    world, ann, plan = await with_plan()
    world.stripe.cancel(plan)
    await world.tell()
    assert (await ann.standing())["plan"]["state"] == "ending"
    assert (await ann.get("POST", "/v1/plan")).json()["page"] == "manage"  # where it can be kept after all
    world.stripe.subscriptions[plan]["cancel_at_period_end"] = False
    world.stripe._tell("customer.subscription.updated", world.stripe.subscriptions[plan])
    await world.tell()
    assert (await ann.standing())["plan"]["state"] == "active"
    world.stripe.over(plan)
    world.time = month(world)["until"] + 5
    await world.tell()
    assert (await ann.standing())["plan"]["state"] == "ended"
    world.stripe.subscriptions[plan]["status"] = "active"  # which Stripe never says of one that is over
    world.stripe._tell("customer.subscription.updated", world.stripe.subscriptions[plan])
    await world.tell()
    assert (await ann.standing())["plan"]["state"] == "ended"
    second = await world.subscribe(ann)
    standing = await ann.standing()
    assert standing["plan"]["state"] == "active" and set(world.entry()["plans"]) == {plan, second}


@trial
async def test_a_payment_that_fails_makes_a_plan_late_and_grants_nothing() -> None:
    world, ann, plan = await with_plan()
    world.stripe.renew(plan, paid=False)
    await world.tell()
    standing = await ann.standing()
    assert standing["plan"]["state"] == "late" and standing["plan_offered"] is False
    assert len([g for g in world.entry()["grants"] if g["kind"] == "month"]) == 1
    [failed] = [n for n, i in world.stripe.invoices.items() if i["status"] == "open"]
    late = world.stripe.invoices[failed] | {
        "status": "paid",
        "amount_paid": AMOUNT,
    }  # tried again, and it came
    world.stripe.subscriptions[plan]["status"] = "active"
    world.stripe._tell("invoice.paid", late)
    await world.tell()
    assert (await ann.standing())["plan"]["state"] == "active"
    assert [g["id"] for g in world.entry()["grants"]][-1] == failed


@trial
async def test_a_late_look_at_a_plan_does_not_undo_a_newer_one() -> None:
    world, _, plan = await with_plan()
    world.entry()["plans"][plan]["asked"] = world.time + 10
    world.stripe.cancel(plan)
    await world.tell()
    assert world.entry()["plans"][plan]["ending"] is False


@pytest.mark.parametrize("what", ["refund", "dispute"])
def test_money_that_goes_back_ends_its_month_at_once(what: str, lines: Lines) -> None:
    @trial
    async def case() -> None:
        world, ann, plan = await with_plan()
        world.entry()["grants"][0]["spent"] = 5_000_000
        paid = world.stripe.last(plan)
        if what == "refund":
            world.stripe.refund(paid, 500)
        else:
            world.stripe.dispute(paid, "needs_response")
        [waiting] = world.stripe.messages
        await world.tell(waiting, waiting)  # and told twice it is one message
        left = (await ann.standing())["left_micro"]
        assert left == MONTH  # a part of it, or only asked for, changes nothing
        assert len(told(lines)) == 1
        go = anyio.Event()
        world.anthropic.next = [streamed(go.wait, said())]
        async with anyio.create_task_group() as tasks:
            tasks.start_soon(ann.say)
            while not world.anthropic.asked:
                await anyio.sleep(0.01)
            if what == "refund":
                world.stripe.refund(paid)
            else:
                world.stripe.dispute(paid, "lost")
            await world.tell()
            go.set()
        assert (await ann.say()).code == "used_up" and (await ann.standing())["left_micro"] == 0
        assert month(world)["spent"] > 0 and month(world)["held"] == 0  # the answer that ran is still its own
        assert len(told(lines)) == 2
        world.check()

    case()


@trial
async def test_an_invoice_settled_without_money_grants_nothing() -> None:
    world, _, plan = await with_plan()
    name = world.stripe.renew(plan)
    body = json.loads(world.stripe.messages.pop())
    body["data"]["object"]["amount_paid"] = 0
    await world.tell(json.dumps(body).encode())
    assert name not in [g["id"] for g in world.entry()["grants"]] and name in world.store.docs["invoices"]


def test_a_message_nobody_can_be_found_for_is_kept_without_a_person(lines: Lines) -> None:
    @trial
    async def case() -> None:
        world, _, plan = await with_plan()
        world.stripe.subscriptions[plan]["metadata"] = {}
        world.stripe.invoices.clear()
        strange = event("invoice.paid", "invoice", **invoice(line(1, 2), customer_email="who@example.com"))
        unread = b'{"about": "who@example.com"}'
        lost = event("charge.refunded", "charge", payment_intent="pi_none", refunded=True)
        assert [r.status for r in await world.tell(strange, unread, lost)] == [200, 200, 200]
        assert len(world.store.docs["letters"]) == 3 and "who@example.com" not in json.dumps(world.store.docs)
        assert len(world.owner("letters")) == 3 and len(told(lines)) == 3
        assert STRIPES["invoice"]["id"] in "\n".join(world.owner("letters"))

    case()
    assert not [text for text in lines.all if "who@example.com" in text]


@trial
async def test_a_fault_of_ours_answers_500_and_the_message_counts_when_it_comes_again() -> None:
    world = World()
    world.sell()
    ann = await world.person()
    page = (await ann.get("POST", "/v1/plan")).json()["url"]
    world.stripe.pay(page.rpartition("/")[2])
    created, paid = world.stripe.messages
    world.stripe.down = True  # the plan cannot be asked for
    assert (await world.tell(created))[0].status == 500
    world.stripe.down = False
    run, world.store.run = world.store.run, None  # type: ignore[assignment,method-assign]
    assert (await world.message(paid, signature(paid, SIGNING, world.time))).status == 500
    world.store.run = run  # type: ignore[method-assign]
    assert "messages" not in world.store.docs
    assert [r.status for r in await world.tell(created, paid)] == [200, 200]
    assert (await ann.standing())["left_micro"] == 15_000_000


# -- who is not served any more --------------------------------------------------------------------------


@pytest.mark.parametrize("who", ["Anthropic", "the owner", "one person"])
def test_a_paid_month_nobody_can_use_is_told_at_once_and_listed(who: str, lines: Lines) -> None:
    @trial
    async def case() -> None:
        world, ann, plan = await with_plan()
        await ann.say()
        spent = sum(g["spent"] for g in world.entry()["grants"])
        month(world)["spent"] = 4_000_000
        assert world.owner("owed") == ["nothing is owed"]
        if who == "Anthropic":
            world.anthropic.next = [error(403)]
            assert (await ann.say()).code == "paused"
            assert "a paid month cannot be used: it is owed" in told(lines)
        elif who == "one person":
            world.anthropic.next = [error(403)]
            world.anthropic.enforcement = "banned"
            assert (await ann.say()).code == "stopped"
            assert "a paid month cannot be used: it is owed" in told(lines)
        else:
            assert "owed: ann@example.com cannot use $6.00" in world.owner("stop-account a")[1]
        [owed] = world.owner("owed")
        assert "$6.00" in owed and world.stripe.last(plan) in owed and spent > 0
        assert (await ann.say()).code in ("paused", "stopped")  # served nowhere, also not on bought credit
        world.stripe.renew(plan)
        await world.tell()
        assert "somebody who is not served has paid for a month: it is owed" in told(lines)

    case()


@trial
async def test_the_owner_hears_when_the_bought_credit_runs_short() -> None:
    world, ann, plan = await with_plan()
    await ann.say()
    world.owner("credit bought 1")
    left = accounts.left(world.account("bought"), world.time)
    assert left == 1_000_000 - money.cost(SONNET, Used(10, 7))
    assert accounts.left(world.account("bought"), world.time + 90 * 86_400) == left  # nor does it lapse
    world.stripe.renew(plan)
    await world.tell()
    assert world.entry()["paid_account"] == "bought"  # paid is paid: the month is granted all the same
    assert len([g for g in world.entry()["grants"] if g["kind"] == "month"]) == 2
    world.anthropic.next = [error(402)]
    assert (await ann.say()).code == "paused"
    world.time += 90 * 86_400  # bought credit does not come back with a month
    assert accounts.state(world.account("bought"), world.time) == "dry"
    world.owner("credit bought 60")
    assert accounts.state(world.account("bought"), world.time) == "open"


# -- an entry erased -------------------------------------------------------------------------------------


@trial
async def test_erasing_ends_the_plan_first_so_that_nobody_pays_for_nothing() -> None:
    world, ann, plan = await with_plan()
    await ann.say()
    used = month(world)["spent"]
    ref = world.entry()["payer"]
    assert (await world.site("DELETE", "/v1/me", ANN)).status == 204
    assert world.stripe.subscriptions[plan]["status"] == "canceled"
    kept = json.dumps({k: v for k, v in world.store.docs.items() if k not in ("once", "erased")})
    assert world.id_of() not in kept and ANN not in kept
    assert world.store.docs["payers"] == {ref: {"erased": "2026-12-30"}}
    [invoice_] = world.store.docs["invoices"].values()
    assert invoice_["spent"] == used and "$" in world.owner("income")[0]
    assert {r.status for r in await world.tell()} == {200} and "letters" not in world.store.docs


@trial
async def test_when_the_plan_cannot_be_ended_nothing_is_erased() -> None:
    world, ann, plan = await with_plan()
    world.stripe.down = True
    reply = await world.site("DELETE", "/v1/me", ANN)
    assert (reply.status, reply.code) == (503, "paused") and world.entry()["plans"]
    assert "leaving" not in world.entry()
    world.stripe.down = False
    assert (await ann.say()).status == 200
    assert (await world.site("DELETE", "/v1/me", ANN)).status == 204
    assert world.stripe.subscriptions[plan]["status"] == "canceled"


@trial
async def test_erasing_closes_a_page_to_pay_on_and_ends_what_was_just_paid_there() -> None:
    world = World()
    world.sell()
    ann, bob = await world.person(), await world.person(BOB, 2)
    for person in (ann, bob):
        await person.get("POST", "/v1/plan")
    first, second = world.stripe.sessions
    assert (await world.site("DELETE", "/v1/me", ANN)).status == 204
    with pytest.raises(LookupError):
        world.stripe.pay(first)
    plan = world.stripe.pay(second)  # paid, and we have not heard of it
    assert (await world.site("DELETE", "/v1/me", BOB)).status == 204
    assert world.stripe.subscriptions[plan]["status"] == "canceled"


@trial
async def test_a_plan_that_appears_while_an_entry_is_erased_is_ended_too() -> None:
    world, _, plan = await with_plan()
    end, rounds = world.gate.payments.end, []  # type: ignore[union-attr]

    async def ended(subscriptions: Any, page: str) -> None:
        await end(subscriptions, page)
        rounds.append(list(subscriptions))
        if len(rounds) == 1:  # a second one was paid, and its message comes just now
            first = next(iter(world.stripe.sessions.values()))
            world.stripe.sessions["cs_2"] = first | {"status": "open", "expires_at": int(world.time) + 60}
            world.stripe.pay("cs_2")
            await world.tell()

    world.gate.payments.end = ended  # type: ignore[union-attr,method-assign]
    assert (await world.site("DELETE", "/v1/me", ANN)).status == 204
    assert len(rounds) == 2 and rounds[0] == [plan]
    assert {s["status"] for s in world.stripe.subscriptions.values()} == {"canceled"}


def test_whoever_is_charged_after_their_entry_went_is_told_of(lines: Lines) -> None:
    @trial
    async def case() -> None:
        world, _, plan = await with_plan()
        assert (await world.site("DELETE", "/v1/me", ANN)).status == 204
        world.stripe.subscriptions[plan]["status"] = "active"
        world.stripe.renew(plan)
        await world.tell()
        assert "somebody had their entry erased with a paid month left" in told(lines)
        assert "somebody whose entry is erased was charged: give the money back" in told(lines)
        assert not world.store.docs["people"]

    case()


# -- the owner's command, and the whole way on one computer ----------------------------------------------


@trial
async def test_the_owner_sees_the_plans_and_what_came_in() -> None:
    world, ann, plan = await with_plan()
    month(world)["spent"] = 2_500_000
    [line_, last] = world.owner("plans")
    assert ANN in line_ and "runs" in line_ and "$2.50 of $10.00 in 1 months" in line_ and plan in line_
    assert last.startswith("the plan is open; $36.80 of bought credit are free, a new plan needs $10.35")
    world.stripe.refund(world.stripe.renew(plan))
    await world.tell()
    income = world.owner("income")[0]
    assert income.startswith("2026-12 USD: 2 months paid, 3000 came in (2480 without tax), 1500 went back")
    assert "$2.50 were used" in income
    world.owner("close-plan")
    assert (await ann.standing())["plan"]["state"] == "active"  # who has one keeps it


def test_the_whole_way_can_be_gone_on_one_computer() -> None:
    @trial
    async def case() -> None:
        local = Local(gift="0.001", pause_s=0.0, port=8900)
        world = World()
        world.app, world.time = local.app, time.time()
        ann = Computer(world)
        assert (await ann.redeem(local.command("code")[0].split()[1])).status == 200
        while (await ann.say()).status == 200:
            pass
        assert (await ann.standing())["plan_offered"] is True

        async def click(url: str, button: str = "") -> str:
            path = url.removeprefix("http://127.0.0.1:8900")
            reply = await ask(world.app, "POST" if button else "GET", path + (f"/{button}" if button else ""))
            if button:
                assert reply.status == 303
                return reply.headers["location"]
            assert reply.status == 200 and b"simulated" in reply.body
            return reply.body.decode()

        url = (await ann.get("POST", "/v1/plan")).json()["url"]
        assert ">pay<" in await click(url) and ">cancel<" in await click(url)
        assert "Nothing was paid" in await click(await click(url, "cancel"))
        assert (await ann.standing())["left_micro"] == 0
        assert "Thank you" in await click(await click(url, "pay"))
        assert (await ann.standing())["plan"]["state"] == "active" and (await ann.say()).status == 200
        manage = (await ann.get("POST", "/v1/plan")).json()
        assert manage["page"] == "manage"
        for button, state in (("fails", "late"), ("paid", "active"), ("end", "ending"), ("refund", "ending")):
            await click(await click(manage["url"], button))
            assert (await ann.standing())["plan"]["state"] == state
        assert EMAIL in local.command("plans")[0]

    case()


def test_what_a_refusal_carries_is_false_unless_somebody_looked() -> None:
    assert Refuse("used_up").plan_offered is False
