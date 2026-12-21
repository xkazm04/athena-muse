"""The send rule (ADR 0009, ADR 0036) as a table: every level, a split either way, the bar's edge
(bar-1, bar, bar+1), a risk, a paused twin or channel, and Auto's signed limit (its time and its
sends). A draft goes alone only on Auto within its limit, at or above the bar, with an empty risk list,
on a connected channel of a live twin; otherwise the first reason that holds."""

from __future__ import annotations

import itertools
from datetime import UTC, datetime, timedelta

import pytest

from athena.contracts import (
    BAR_DEFAULT,
    AutoGrant,
    Autonomy,
    AutonomySplit,
    ChannelStatus,
    TwinChannel,
    TwinMessageKind,
)
from athena.twins.decide import DraftFacts, Ruling, decide

BAR = BAR_DEFAULT
LEVELS: tuple[Autonomy, ...] = ("review", "assist", "auto")
KINDS: tuple[TwinMessageKind, ...] = ("first_message", "reply")
NOW = datetime(2026, 12, 21, 9, 0, tzinfo=UTC)


def grant(until: datetime = NOW + timedelta(hours=24), left: int = 10) -> AutoGrant:
    return {
        "granted": "2026-12-21T08:00:00Z",
        "until": until.isoformat().replace("+00:00", "Z"),
        "sends": 10,
        "left": left,
    }


def channel(
    autonomy: Autonomy,
    split: AutonomySplit | None = None,
    status: ChannelStatus = "connected",
    limit: AutoGrant | None = None,
    *,
    granted: bool = True,
) -> TwinChannel:
    out: TwinChannel = {
        "kind": "gmail",
        "account": "me@example.test",
        "status": status,
        "autonomy": autonomy,
        "bar": BAR,
    }
    if split is not None:
        out["split"] = split
    if granted:
        out["grant"] = limit or grant()
    return out


def facts(kind: TwinMessageKind = "reply", confidence: int = BAR, risks: tuple[str, ...] = ()) -> DraftFacts:
    return DraftFacts(kind=kind, confidence=confidence, risks=risks)


ALONE = Ruling("sent_alone", None)

# (the channel, the draft, live, the ruling)
TABLE: list[tuple[TwinChannel, DraftFacts, bool, Ruling]] = [
    # each level, unsplit, on a sure draft with no risk
    (channel("review"), facts(), True, Ruling("waits", "review")),
    (channel("assist"), facts(), True, Ruling("waits", "assist")),
    (channel("auto"), facts(), True, ALONE),
    # the bar's edge on Auto
    (channel("auto"), facts(confidence=BAR - 1), True, Ruling("waits", "below_bar")),
    (channel("auto"), facts(confidence=BAR), True, ALONE),
    (channel("auto"), facts(confidence=BAR + 1), True, ALONE),
    # a risk holds even the surest draft, and is named before the bar
    (channel("auto"), facts(confidence=99, risks=("Mentions a fee",)), True, Ruling("waits", "risk")),
    (channel("auto"), facts(confidence=BAR - 1, risks=("Mentions a fee",)), True, Ruling("waits", "risk")),
    # the level is named before a risk
    (channel("assist"), facts(risks=("Mentions a fee",)), True, Ruling("waits", "assist")),
    # paused: the twin is not live, or the channel is not connected, whatever else holds
    (channel("auto"), facts(confidence=99), False, Ruling("waits", "paused")),
    (channel("auto", status="needs_sign_in"), facts(confidence=99), True, Ruling("waits", "paused")),
    (channel("auto", status="disconnected"), facts(confidence=99), True, Ruling("waits", "paused")),
    (channel("review"), facts(risks=("x",)), False, Ruling("waits", "paused")),
    # a split decides the level per kind of message
    (channel("assist", {"first_message": "assist", "reply": "auto"}), facts("reply"), True, ALONE),
    (
        channel("assist", {"first_message": "assist", "reply": "auto"}),
        facts("first_message"),
        True,
        Ruling("waits", "first_message"),
    ),
    (
        channel("auto", {"first_message": "review", "reply": "auto"}),
        facts("first_message", confidence=99),
        True,
        Ruling("waits", "first_message"),
    ),
    (channel("review", {"first_message": "auto", "reply": "assist"}), facts("first_message"), True, ALONE),
    (
        channel("review", {"first_message": "auto", "reply": "assist"}),
        facts("reply"),
        True,
        Ruling("waits", "assist"),
    ),
    (
        channel("auto", {"first_message": "auto", "reply": "review"}),
        facts("reply", confidence=99),
        True,
        Ruling("waits", "review"),
    ),
    (
        channel("assist", {"first_message": "assist", "reply": "auto"}),
        facts("reply", confidence=BAR - 1),
        True,
        Ruling("waits", "below_bar"),
    ),
    (
        channel("assist", {"first_message": "assist", "reply": "auto"}),
        facts("reply", risks=("Agrees to exclusive rights",)),
        True,
        Ruling("waits", "risk"),
    ),
    # Auto's signed limit (ADR 0036): its time, its sends, and Auto with none at all
    (channel("auto", limit=grant(until=NOW)), facts(confidence=99), True, Ruling("waits", "auto_expired")),
    (channel("auto", limit=grant(until=NOW + timedelta(seconds=1))), facts(confidence=99), True, ALONE),
    (channel("auto", limit=grant(left=0)), facts(confidence=99), True, Ruling("waits", "auto_used_up")),
    (channel("auto", limit=grant(left=1)), facts(confidence=99), True, ALONE),
    (channel("auto", granted=False), facts(confidence=99), True, Ruling("waits", "auto_expired")),
    (
        channel("auto", limit={**grant(), "until": "not a time"}),
        facts(),
        True,
        Ruling("waits", "auto_expired"),
    ),
    # the limit is named after the level and before a risk; paused comes first
    (channel("assist", limit=grant(left=0)), facts(), True, Ruling("waits", "assist")),
    (channel("auto", limit=grant(left=0)), facts(risks=("x",)), True, Ruling("waits", "auto_used_up")),
    (channel("auto", limit=grant(until=NOW)), facts(), False, Ruling("waits", "paused")),
    (
        channel("assist", {"first_message": "assist", "reply": "auto"}, limit=grant(left=0)),
        facts("reply"),
        True,
        Ruling("waits", "auto_used_up"),
    ),
]


@pytest.mark.parametrize(("ch", "draft", "live", "ruling"), TABLE)
def test_the_send_rule(ch: TwinChannel, draft: DraftFacts, live: bool, ruling: Ruling) -> None:
    assert decide(ch, draft, twin_live=live, now=NOW) == ruling


def test_only_auto_sure_riskless_live_and_connected_goes_alone() -> None:
    """Every combination: sent alone exactly when all five hold, a reason exactly when it waits, and
    `paused` whenever the twin or the channel is."""
    limits = (grant(), grant(until=NOW), grant(left=0))
    for level, first, reply, kind, offset, risky, live, connected, limit in itertools.product(
        (*LEVELS, None),
        LEVELS,
        LEVELS,
        KINDS,
        (-1, 0, 1),
        (False, True),
        (False, True),
        (False, True),
        limits,
    ):
        split: AutonomySplit | None = None if level is not None else {"first_message": first, "reply": reply}
        ch = channel(level or "assist", split, "connected" if connected else "needs_sign_in", limit)
        held = level if level is not None else (first if kind == "first_message" else reply)
        ruling = decide(ch, facts(kind, BAR + offset, ("a risk",) if risky else ()), twin_live=live, now=NOW)
        within = limit is limits[0]
        alone = live and connected and held == "auto" and within and offset >= 0 and not risky
        case = (level, first, reply, kind, offset, risky, live, connected, limit)
        assert (ruling.decision == "sent_alone") is alone, case
        assert (ruling.reason is None) is alone, case
        if not (live and connected):
            assert ruling.reason == "paused", case
