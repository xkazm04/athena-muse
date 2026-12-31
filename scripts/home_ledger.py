"""What the calls of a made-up life came to (ADR 0197): one row for every answer she gave in the last
months and for the work she did by herself. All invented.

`home_fixture.py` calls `put` once everything was said. Every row goes in through `athena.ledger`, as hers
would. The calls a key paid come to what `home_around.py` says that key has spent this month, on whatever day
of it the folder is filled, and every cost is what the price list makes of the row's tokens (est.)."""

from __future__ import annotations

import random
from bisect import insort
from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta

import home_around

from athena import clock
from athena.app import Daemon
from athena.contracts import CORE, EngineId, Surface
from athena.engine.prices import PRICES, estimate
from athena.usage.money import PROVIDER_OF

SEED = 20261228
#: How many calendar months have calls, this one with them. The first evening has none beside its own.
MONTHS = {"month": 2, "years": 24, "many": 24}
MODELS: dict[EngineId, str] = {
    "codex": "gpt-6.2-sol",
    "claude_api": "claude-sonnet-5-5",
    "openai_api": "gpt-6.2-sol",
    "muse": "muse-spark-1.3",
}
#: In a key's first month its model had no price on the list: its calls are counted, and what they cost is
#: not known.
UNLISTED: dict[EngineId, str] = {"openai_api": "gpt-5.5"}
#: So many months ago each came into use, where that is later than the first of MONTHS.
SINCE: dict[EngineId, int] = {"codex": 14, "openai_api": 11}
#: Out of a hundred calls on a plan, those on Codex once it is there.
ON_CODEX = 18
#: Which Claude account a call ran on is kept since so long ago, and the newest of them in use since then: the
#: calls before do not say.
SAID_SINCE, IN_USE_SINCE = timedelta(days=5), timedelta(days=2)
#: A key pays for so many of a hundred calls at least, and a call on it costs so much on average, USD.
ON_KEY, A_CALL = 5, 0.32
#: What she does by herself: how often a week, at what hour, and how much longer than a question it is.
WORK: tuple[tuple[Surface, float, int, float], ...] = (
    ("routine", 24, 6, 1.2),
    ("report", 9, 7, 2.0),
    ("twin", 6, 14, 0.8),
    ("run", 5, 23, 6.0),
    ("page", 1.5, 19, 4.0),
    ("page_read", 1.5, 19, 2.0),
    ("fill", 2, 17, 1.0),
    ("consult", 0.7, 16, 1.5),
    ("journal", 7, 22, 2.5),
    ("reading", 4, 3, 2.0),
    ("design", 3, 10, 2.5),
    ("tidy", 7, 4, 1.5),
    ("page_mend", 2, 19, 3.0),
)
#: On Claude Code the steps of a page, and the tidying, are asked of a model of their own (`athena.calls`).
STEP_ON: dict[Surface, str] = {
    "page": "claude-sonnet-5-5",
    "fill": "claude-sonnet-5-5",
    "tidy": "claude-haiku-5-5",
}
OF_HER_OWN: frozenset[Surface] = frozenset({"journal", "tidy"})


@dataclass(frozen=True)
class Call:
    at: str
    space_id: str
    surface: Surface
    longer: float = 1.0
    engine: EngineId = "claude_code"
    model: str = home_around.MODEL
    usd: float | None = None  # what a key is to pay for it; None on a plan


def put(daemon: Daemon, life: str, now: datetime) -> None:
    """The ledger of a life up to `now`, the oldest call first, as calls come."""
    if (months := MONTHS.get(life)) is None:
        return
    draw = random.Random(SEED)
    by_month: dict[str, list[Call]] = defaultdict(list)
    for call in _calls(daemon, clock.iso(_month(now, months - 1)), clock.iso(now), draw):
        by_month[call.at[:7]].append(call)
    around = home_around.LIVES[life](now)
    began = clock.parse_iso(daemon.store.query("SELECT MIN(created) AS at FROM spaces")[0]["at"])
    assert began is not None
    for back in range(months):
        first = _month(now, back)
        calls = by_month[f"{first:%Y-%m}"]
        _plans(calls, back, draw, codex=around.codex is not None)
        for key in around.keys:
            _key(calls, key, back, months, max(first, began), now, draw)
    with daemon.store.tx() as db:
        # What the stand-in answered while the life was made is no part of it, and would be its newest calls.
        db.execute("DELETE FROM ledger WHERE engine = 'scripted'")
        for month in sorted(by_month):
            for call in by_month[month]:
                _record(daemon, call, draw)


def whose(daemon: Daemon, now: datetime) -> None:
    """Says of the newest calls on Claude Code which account they ran on, once the accounts are there."""
    ids = [row["id"] for row in daemon.usage.accounts.rows()]
    for account, since in ((ids[0], SAID_SINCE), (ids[-1], IN_USE_SINCE)):
        daemon.store.run(
            "UPDATE ledger SET account = ? WHERE engine = 'claude_code' AND ts >= ?",
            (account, clock.iso(now - since)),
        )


def _month(now: datetime, back: int) -> datetime:
    """The first moment (UTC) of the month `back` months before this one."""
    here = now.astimezone(UTC)
    n = here.year * 12 + here.month - 1 - back
    return datetime(n // 12, n % 12 + 1, 1, tzinfo=UTC)


def _calls(daemon: Daemon, since: str, until: str, draw: random.Random) -> list[Call]:
    """Every answer of hers in that time, and her own work in the projects that were in use then."""
    query = daemon.store.query
    answers = query(
        "SELECT created, space_id FROM turns WHERE role = 'athena' AND created >= ? AND created <= ?",
        (since, until),
    )
    out = [Call(r["created"], r["space_id"], "turn") for r in answers]
    used = [(r["id"], r["created"], r["updated"]) for r in query("SELECT id, created, updated FROM spaces")]
    first, last = clock.parse_iso(since), clock.parse_iso(until)
    assert first is not None and last is not None
    for day in range((last - first).days + 1):
        for surface, a_week, hour, longer in WORK:
            for _ in range(int(a_week / 7) + (draw.random() < a_week / 7 % 1)):
                when = first + timedelta(days=day, hours=hour, seconds=draw.randrange(3600))
                at = clock.iso(when)
                there = [i for i, began, left in used if began <= at <= left]
                if when <= last and there:
                    space_id = CORE if surface in OF_HER_OWN else draw.choice(there)
                    on = STEP_ON.get(surface, home_around.MODEL)
                    out.append(Call(at, space_id, surface, longer, model=on))
    return sorted(out, key=_when)


def _when(call: Call) -> str:
    return call.at


def _plans(calls: list[Call], back: int, draw: random.Random, *, codex: bool) -> None:
    if codex and back < SINCE["codex"]:
        for n, call in enumerate(calls):
            if draw.randrange(100) < ON_CODEX:
                calls[n] = replace(call, engine="codex", model=MODELS["codex"])


def _key(
    calls: list[Call],
    key: dict[str, float | str],
    back: int,
    months: int,
    since: datetime,
    now: datetime,
    draw: random.Random,
) -> None:
    """Lets a key pay for some of a month's calls, or of what is left of it `since` the life began: exactly
    what it has spent so far of this one, and in the months before it less the longer ago they are."""
    engine = next(e for e, provider in PROVIDER_OF.items() if provider == key["provider"])
    first, over = _month(now, back), _month(now, back - 1)
    if back >= SINCE.get(engine, months) or since >= over:
        return
    spent = float(key["spent_usd"])
    if back:
        spent = float(key["forecast_usd"]) * draw.uniform(0.72, 0.98) * (1 - 0.7 * back / months)
        spent *= (over - since) / (over - first)
    wanted = max(len(calls) * ON_KEY // 100, round(spent / A_CALL), 1)
    free = [n for n, call in enumerate(calls) if call.usd is None]
    picked = sorted(draw.sample(free, min(wanted, len(free))))
    paid = [calls[n] for n in picked]
    for n in reversed(picked):
        del calls[n]
    # early in a month little was said yet: the rest is a schedule's
    until = min(now, over - timedelta(seconds=1))
    for _ in range(wanted - len(paid)):
        at = clock.iso(since + (until - since) * draw.random())
        paid.append(Call(at, paid[0].space_id if paid else CORE, "routine"))
    model = (
        MODELS[engine] if back + 1 < SINCE.get(engine, months + 1) else UNLISTED.get(engine, MODELS[engine])
    )
    weights = [draw.uniform(0.4, 1.6) for _ in paid]
    for call, weight in zip(paid, weights, strict=True):
        paid_by_key = replace(call, engine=engine, model=model, usd=spent * weight / sum(weights))
        insort(calls, paid_by_key, key=_when)


def _record(daemon: Daemon, call: Call, draw: random.Random) -> None:
    if call.usd is None:
        tokens = (
            round(draw.uniform(2_500, 14_000) * call.longer),
            round(draw.uniform(90, 1_400) * call.longer),
        )
    else:  # a quarter of what it costs is her answer
        price = PRICES[MODELS[call.engine]]
        tokens = round(call.usd * 0.75e6 / price[0]), round(call.usd * 0.25e6 / price[1])
    cost = estimate(call.model, *tokens)
    daemon.ledger.record(
        surface=call.surface,
        space_id=call.space_id,
        engine=call.engine,
        model=call.model,
        latency_ms=round(900 + tokens[1] * draw.uniform(9, 22)),
        ok=True,
        input_tokens=tokens[0],
        output_tokens=tokens[1],
        cost_usd=cost,
        cost_estimated=cost is not None,
        at=call.at,
    )
