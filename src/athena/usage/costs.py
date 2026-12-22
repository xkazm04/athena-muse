"""What a provider says the whole organisation spent this month, read with an admin key (ADR 0071).

Untried: nobody here has an admin key, so this is built from the official documents, read 2026-12-21, and
from no real answer.

**Anthropic**, `GET /v1/organizations/analytics/cost`, a beta
(platform.claude.com/docs/en/manage-claude/usage-cost-analytics-api and
platform.claude.com/docs/en/api/beta/organization/analytics/cost/list):
- the rows are in `data`; `has_more` and `next_page` page it, the cursor going back as `page` with every
  other parameter unchanged; `limit` is 1 to 1000 rows, 20 when not sent;
- ungrouped daily buckets give one row a day, and a day without cost gives none;
- `cost.amount` is a decimal **string in cents**, after discounts and before credits, `currency` always USD;
- a range spans at most 31 days, and both its ends are **rounded down to the bucket**. An end of "now"
  would therefore leave today out, so the end sent is the next month's start;
- `data_refreshed_at` is null, with no rows, while no figures cover the range yet (a month's first hours).
  That is not $0: it reads as `unread`.

**OpenAI**, `GET /v1/organization/costs`
(developers.openai.com/api/reference/resources/organization, "get costs"; OpenAI's published `openapi.yaml`):
- `data` is a list of daily buckets, each with `start_time` (Unix seconds) and a `results` list; paged the
  same way, `limit` 1 to 180 buckets;
- `amount.value` is a **number in dollars**, `currency` in lower case;
- it says nothing of when its figures were brought up to date.

The two units are the trap: each provider's reader answers dollars, and money stays Decimal until it is
kept. A report is read whole or not at all. An answer that is not what the documents say is `unreadable`:
another currency, an amount below zero (neither document gives a reason for one), a day outside the month,
a page that does not follow. The provider's own error text is never repeated, since it may quote the key.

The key goes to the provider's one host, over https, and no redirect is followed (ADR 0034, ADR 0059)."""

from __future__ import annotations

import contextlib
import json
import math
import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import httpx

from athena.clock import iso, parse_iso
from athena.contracts import UsageCostState, UsageProvider
from athena.engine.claude_api import API_VERSION, _retry_after
from athena.engine.meta import http_client
from athena.spend import month_of, month_range
from athena.usage.admin_keys import NAMES

HOSTS: dict[UsageProvider, str] = {"anthropic": "api.anthropic.com", "openai": "api.openai.com"}
PATHS: dict[UsageProvider, str] = {
    "anthropic": "/v1/organizations/analytics/cost",
    "openai": "/v1/organization/costs",
}
BETA = "analytics-usage-cost-2026-08-24"
#: The rows or buckets asked for in a page: a whole month's days, so one page is the usual answer.
PAGE_ROWS = 31
#: The most pages one read follows; a month's days need one.
PAGES_MAX = 10
TIMEOUT = httpx.Timeout(30.0, connect=10.0)
#: The longest a provider's `retry-after` is honoured for, so a nonsense one cannot stop the reads for good.
WAIT_MAX_S = 86_400.0
CENTS = Decimal(100)
_DECIMAL = re.compile(r"-?[0-9]{1,30}(\.[0-9]{1,30})?")


class CostFault(Exception):
    """A report that was not read, in plain words. `wait_s` is how long the provider asked to be left."""

    def __init__(self, kind: UsageCostState, words: str, wait_s: float | None = None) -> None:
        super().__init__(words)
        self.kind: UsageCostState = kind
        self.words = words
        self.wait_s = wait_s


@dataclass(frozen=True)
class Report:
    """One month, whole: dollars by UTC day (a day the provider gave no row for is not in it)."""

    month: str
    days: dict[str, Decimal]
    refreshed: datetime


def _unreadable(provider: UsageProvider, what: str) -> CostFault:
    return CostFault(
        "unreadable", f"{NAMES[provider]} sent a cost report Athena could not read ({what}), so she left it"
    )


def bounds(month: str) -> tuple[datetime, datetime]:
    """The month's first moment and the next month's, in UTC."""
    first, after = month_range(month)
    return datetime.fromisoformat(first).replace(tzinfo=UTC), datetime.fromisoformat(after).replace(
        tzinfo=UTC
    )


def _query(provider: UsageProvider, start: datetime, end: datetime) -> dict[str, str]:
    if provider == "anthropic":
        return {
            "starting_at": iso(start),
            "ending_at": iso(end),
            "time_bucket_width": "1d",
            "order_by": "time",
            "limit": str(PAGE_ROWS),
        }
    return {
        "start_time": str(int(start.timestamp())),
        "end_time": str(int(end.timestamp())),
        "bucket_width": "1d",
        "limit": str(PAGE_ROWS),
    }


def _headers(provider: UsageProvider, key: str) -> dict[str, str]:
    if provider == "anthropic":
        return {"x-api-key": key, "anthropic-version": API_VERSION, "anthropic-beta": BETA}
    return {"Authorization": f"Bearer {key}"}


def _turned_away(provider: UsageProvider, resp: httpx.Response) -> CostFault | None:
    """The fault an answer's status says; None for a good one."""
    who, status = NAMES[provider], resp.status_code
    if status == 200:
        return None
    if status in (401, 403):
        return CostFault("refused", f"{who} refused the admin key, or the key may not read costs")
    if status == 429 or status >= 500:
        wait = _retry_after(resp.headers)
        words = f"{who} is rate limiting" if status == 429 else f"{who} answered with an error ({status})"
        return CostFault(
            "unreachable",
            f"{words}; Athena asks again later",
            min(wait, WAIT_MAX_S) if wait is not None else None,
        )
    if resp.is_redirect:
        return _unreadable(provider, "it pointed to another address, which she does not follow")
    return _unreadable(provider, f"answer {status}")


def _no_constant(name: str) -> Any:
    raise ValueError(name)  # NaN and Infinity: no amount of money


def _page(client: httpx.Client, provider: UsageProvider, key: str, query: dict[str, str]) -> dict[str, Any]:
    resp: httpx.Response | None = None
    # Left silently and raised below, outside the block: the client's own error holds the request, and with
    # it the key, and would stay attached to ours.
    with contextlib.suppress(httpx.HTTPError, httpx.InvalidURL):
        resp = client.get(
            f"https://{HOSTS[provider]}{PATHS[provider]}", params=query, headers=_headers(provider, key)
        )
    if resp is None:
        raise CostFault("unreachable", f"Could not reach {NAMES[provider]}; Athena asks again later")
    fault = _turned_away(provider, resp)
    if fault is not None:
        raise fault
    data: Any = None
    with contextlib.suppress(ValueError, ArithmeticError, RecursionError):
        data = json.loads(resp.content, parse_float=Decimal, parse_constant=_no_constant)
    if not isinstance(data, dict) or not isinstance(data.get("data"), list):
        raise _unreadable(provider, "not the shape it should have")
    return data


def _dollars(provider: UsageProvider, cost: Any, field: str) -> Decimal:
    """One amount in dollars, from the unit and the type its provider documents."""
    if not isinstance(cost, dict):
        raise _unreadable(provider, "a row with no amount")
    if str(cost.get("currency")).lower() != "usd":
        raise _unreadable(provider, "an amount that is not in US dollars")
    raw = cost.get(field)
    if provider == "anthropic":
        if not isinstance(raw, str) or not _DECIMAL.fullmatch(raw):
            raise _unreadable(provider, "an amount that is not one")
        usd = Decimal(raw) / CENTS
    else:
        if isinstance(raw, bool) or not isinstance(raw, int | Decimal):
            raise _unreadable(provider, "an amount that is not one")
        usd = Decimal(raw)
    if not math.isfinite(float(usd)):
        raise _unreadable(provider, "an amount that is not one")
    if usd < 0:
        raise _unreadable(provider, "an amount below zero")
    return usd


def _anthropic(rows: list[Any], start: datetime, end: datetime) -> Iterator[tuple[datetime, Decimal]]:
    for row in rows:
        at = row.get("starting_at") if isinstance(row, dict) else None
        when = parse_iso(at) if isinstance(at, str) else None
        if when is None or not start <= when < end:
            raise _unreadable("anthropic", "a day that is not in this month")
        yield when, _dollars("anthropic", row.get("cost"), "amount")


def _openai(buckets: list[Any], start: datetime, end: datetime) -> Iterator[tuple[datetime, Decimal]]:
    for bucket in buckets:
        at = bucket.get("start_time") if isinstance(bucket, dict) else None
        if isinstance(at, bool) or not isinstance(at, int) or not start.timestamp() <= at < end.timestamp():
            raise _unreadable("openai", "a day that is not in this month")
        results = bucket.get("results")
        if not isinstance(results, list):
            raise _unreadable("openai", "a day with no results")
        for result in results:
            amount = result.get("amount") if isinstance(result, dict) else None
            yield datetime.fromtimestamp(at, UTC), _dollars("openai", amount, "value")


def _next(provider: UsageProvider, page: dict[str, Any], seen: set[str]) -> str | None:
    """The cursor of the page after this one; None at the end. A page that says there is more but not
    where, or points back to one already read, would leave the sum short or count it twice."""
    more, cursor = page.get("has_more"), page.get("next_page")
    if more is False:
        return None
    if more is not True or not isinstance(cursor, str) or not cursor or cursor in seen:
        raise _unreadable(provider, "its pages do not follow")
    return cursor


def _refreshed(page: dict[str, Any]) -> datetime | None:
    raw = page.get("data_refreshed_at")
    if raw is None:
        return None
    when = parse_iso(raw) if isinstance(raw, str) else None
    if when is None:
        raise _unreadable("anthropic", "a time that is not one")
    return when


def read(
    provider: UsageProvider, key: str, now: datetime, *, transport: httpx.BaseTransport | None = None
) -> Report:
    """This month's report, every page of it, or CostFault. Blocking."""
    month = month_of(now)
    start, end = bounds(month)
    host = HOSTS[provider]

    def only_there(request: httpx.Request) -> None:
        if request.url.scheme != "https" or request.url.host != host:
            raise CostFault("unreadable", f"Athena sends this key to {host} only, so nothing was sent")

    days: dict[str, Decimal] = {}
    said: list[datetime | None] = []
    seen: set[str] = set()
    query = _query(provider, start, end)
    with http_client(
        f"https://{host}", timeout=TIMEOUT, transport=transport, on_request=only_there
    ) as client:
        for _ in range(PAGES_MAX):
            page = _page(client, provider, key, query)
            rows = (_anthropic if provider == "anthropic" else _openai)(page["data"], start, end)
            for when, usd in rows:
                day = when.astimezone(UTC).date().isoformat()
                days[day] = days.get(day, Decimal(0)) + usd
            if provider == "anthropic":
                said.append(_refreshed(page))
            cursor = _next(provider, page, seen)
            if cursor is None:
                break
            seen.add(cursor)
            query = {**query, "page": cursor}
        else:
            raise _unreadable(provider, "it has too many pages")
    if provider == "anthropic" and not days and None in said:
        raise CostFault("unread", "Anthropic has no figures for this month yet")
    # Pages served across a refresh are only as new as the oldest of them.
    return Report(month, days, min((s for s in said if s is not None), default=now))
