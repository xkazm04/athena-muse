"""The providers' cost reports (ADR 0071), read over a mock transport. The answers follow the official
documents' examples: no admin key exists here, so none is a capture."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import httpx
import pytest

from athena.contracts import UsageProvider
from athena.usage import costs
from athena.usage.costs import CostFault, Report, read

KEYS: dict[UsageProvider, str] = {"anthropic": "sk-ant-admin01-secret-a", "openai": "sk-admin-secret-o"}
NOW = datetime(2026, 12, 21, 15, 30, tzinfo=UTC)
BOTH = pytest.mark.parametrize("provider", ["anthropic", "openai"])
Answer = Callable[[httpx.Request], httpx.Response]


def a_row(day: int, amount: Any, **cost: Any) -> dict[str, Any]:
    """A row of Anthropic's report; `amount` is a string of cents."""
    return {
        "starting_at": f"2026-12-{day:02d}T00:00:00Z",
        "ending_at": f"2026-12-{day + 1:02d}T00:00:00Z",
        "group": {"model": None},
        "cost": {"currency": "USD", "amount": amount, "list_amount": "51600.000000", "requests": 7, **cost},
    }


def o_row(day: int, *values: Any, currency: str = "usd") -> dict[str, Any]:
    """A bucket of OpenAI's report; each value is a number of dollars."""
    start = int(datetime(2026, 12, day, tzinfo=UTC).timestamp())
    return {
        "object": "bucket",
        "start_time": start,
        "end_time": start + 86400,
        "results": [
            {"object": "organization.costs.result", "amount": {"value": v, "currency": currency}}
            for v in values
        ],
    }


def page(rows: list[Any], more: str | None = None, **extra: Any) -> dict[str, Any]:
    return {"data": rows, "has_more": more is not None, "next_page": more, **extra}


def a_page(rows: list[Any], more: str | None = None, **extra: Any) -> dict[str, Any]:
    return page(rows, more, **{"data_refreshed_at": "2026-12-21T12:02:11Z", **extra})


def ask(provider: UsageProvider, *answers: Any, now: datetime = NOW) -> tuple[Report, list[httpx.Request]]:
    """`read` against these answers in turn: a dict is a 200's body, else a made response."""
    asked: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        found = answers[len(asked) - 1]
        return found if isinstance(found, httpx.Response) else httpx.Response(200, json=found)

    return read(provider, KEYS[provider], now, transport=httpx.MockTransport(answer)), asked


def fault_of(provider: UsageProvider, *answers: Any) -> CostFault:
    with pytest.raises(CostFault) as e:
        ask(provider, *answers)
    assert KEYS[provider] not in f"{e.value!r} {e.value.words}"
    return e.value


def test_the_two_units_read_as_the_same_dollars() -> None:
    cents, _ = ask("anthropic", a_page([a_row(3, "41280.000000")]))
    dollars, _ = ask("openai", page([o_row(3, 412.80)]))
    assert cents.days == dollars.days == {"2026-12-03": Decimal("412.8")}


def test_sums_are_exact() -> None:
    report, _ = ask("openai", page([o_row(3, 0.1, 0.2), o_row(4, 0.7)]))
    assert report.days == {"2026-12-03": Decimal("0.3"), "2026-12-04": Decimal("0.7")}


def test_what_is_asked_of_anthropic() -> None:
    _, (request,) = ask("anthropic", a_page([]))
    assert (request.method, request.url.scheme, request.url.host) == ("GET", "https", "api.anthropic.com")
    assert request.url.path == "/v1/organizations/analytics/cost"
    assert dict(request.url.params) == {
        "starting_at": "2026-12-01T00:00:00Z",
        # Not now: both ends are rounded down to a day, so today would be left out.
        "ending_at": "2027-01-01T00:00:00Z",
        "time_bucket_width": "1d",
        "order_by": "time",
        "limit": "31",
    }
    assert request.headers["x-api-key"] == KEYS["anthropic"] and "authorization" not in request.headers
    assert request.headers["anthropic-version"] == "2026-10-21"
    assert request.headers["anthropic-beta"] == "analytics-usage-cost-2026-08-24"


def test_what_is_asked_of_openai() -> None:
    _, (request,) = ask("openai", page([]))
    assert (request.method, request.url.scheme, request.url.host) == ("GET", "https", "api.openai.com")
    assert request.url.path == "/v1/organization/costs"
    start, end = datetime(2026, 12, 1, tzinfo=UTC), datetime(2027, 1, 1, tzinfo=UTC)
    assert dict(request.url.params) == {
        "start_time": str(int(start.timestamp())),
        "end_time": str(int(end.timestamp())),
        "bucket_width": "1d",
        "limit": "31",
    }
    assert request.headers["authorization"] == f"Bearer {KEYS['openai']}"


def test_the_month_is_the_utc_one() -> None:
    """Half past midnight on the first in Prague is still November in UTC."""
    prague = datetime.fromisoformat("2026-12-01T00:30:00+01:00")
    report, (request,) = ask("anthropic", a_page([]), now=prague)
    assert report.month == "2026-11"
    assert request.url.params["starting_at"] == "2026-11-01T00:00:00Z"
    assert request.url.params["ending_at"] == "2026-12-01T00:00:00Z"


def test_the_months_edges() -> None:
    report, _ = ask("anthropic", a_page([a_row(1, "100.000000"), {**a_row(1, "200.000000")}]))
    assert report.days == {"2026-12-01": Decimal(3)}
    for at in ("2026-11-30T23:59:59Z", "2027-01-01T00:00:00Z", "soon", None):
        assert fault_of("anthropic", a_page([{**a_row(1, "1.0"), "starting_at": at}])).kind == "unreadable"
    for when in (datetime(2026, 11, 30, tzinfo=UTC), datetime(2027, 1, 1, tzinfo=UTC)):
        late = {**o_row(1, 1), "start_time": int(when.timestamp())}
        assert fault_of("openai", page([late])).kind == "unreadable"


@BOTH
def test_two_pages_are_summed(provider: UsageProvider) -> None:
    first, second = (
        (a_page([a_row(3, "1000.000000")], "c2"), a_page([a_row(2, "250.000000")]))
        if provider == "anthropic"
        else (page([o_row(3, 10)], "c2"), page([o_row(2, 2.5)]))
    )
    report, asked = ask(provider, first, second)
    assert sum(report.days.values()) == Decimal("12.5")
    then, now = (dict(r.url.params) for r in asked)
    assert now == {**then, "page": "c2"}


@BOTH
def test_a_failure_on_page_two_fails_the_whole_read(provider: UsageProvider) -> None:
    first = a_page([a_row(3, "1.0")], "c2") if provider == "anthropic" else page([o_row(3, 10)], "c2")
    assert fault_of(provider, first, httpx.Response(500)).kind == "unreachable"
    assert fault_of(provider, first, {"data": "?"}).kind == "unreadable"
    assert fault_of(provider, first, first).kind == "unreadable"  # it points back to a page already read


def test_pages_that_do_not_follow_or_never_end() -> None:
    for broken in ({"has_more": True}, {"next_page": "c"}, {"has_more": True, "next_page": ""}, {}):
        assert fault_of("openai", {"data": [], **broken}).kind == "unreadable"
    many = [page([o_row(3, 1)], f"c{i}") for i in range(costs.PAGES_MAX + 1)]
    assert "too many pages" in fault_of("openai", *many).words
    fits = [*many[: costs.PAGES_MAX - 1], page([])]
    assert sum(ask("openai", *fits)[0].days.values()) == costs.PAGES_MAX - 1


def test_no_rows_from_a_good_answer_is_nothing_spent() -> None:
    assert ask("anthropic", a_page([]))[0].days == {}
    assert ask("openai", page([o_row(3), o_row(4)]))[0].days == {}


def test_anthropic_with_no_figures_yet_is_unknown_not_nothing_spent() -> None:
    """`data_refreshed_at` is null, with no rows, while no export covers the range: a month's first hours."""
    assert fault_of("anthropic", a_page([], data_refreshed_at=None)).kind == "unread"


def test_when_the_figures_were_brought_up_to_date() -> None:
    old = a_page([a_row(3, "1.0")], "c2", data_refreshed_at="2026-12-21T08:00:00Z")
    report, _ = ask("anthropic", old, a_page([]))
    assert report.refreshed == datetime(2026, 12, 21, 8, tzinfo=UTC)
    assert ask("anthropic", a_page([a_row(3, "1.0")], data_refreshed_at=None))[0].refreshed == NOW
    assert ask("openai", page([]))[0].refreshed == NOW
    assert fault_of("anthropic", a_page([], data_refreshed_at="soon")).kind == "unreadable"


@pytest.mark.parametrize(
    "amount",
    ["-1.000000", "NaN", "Infinity", "1e3", "1_000", "", "\u0661", "9" * 40, 41280, 412.8, None, True],
)
def test_an_amount_anthropic_does_not_document_is_unreadable(amount: Any) -> None:
    assert fault_of("anthropic", a_page([a_row(3, amount)])).kind == "unreadable"


@pytest.mark.parametrize("amount", ["412.80", -1, -0.01, None, True, [1]])
def test_an_amount_openai_does_not_document_is_unreadable(amount: Any) -> None:
    assert fault_of("openai", page([o_row(3, amount)])).kind == "unreadable"


@pytest.mark.parametrize("raw", ["NaN", "Infinity", "-Infinity", "1e400", "1e99999999999999999999"])
def test_a_number_that_is_not_finite_is_unreadable(raw: str) -> None:
    body = json.dumps(page([o_row(3, 77)])).replace("77", raw)
    assert fault_of("openai", httpx.Response(200, text=body)).kind == "unreadable"


def test_another_currency_is_unreadable() -> None:
    assert "US dollars" in fault_of("anthropic", a_page([a_row(3, "1.0", currency="EUR")])).words
    assert "US dollars" in fault_of("openai", page([o_row(3, 1, currency="eur")])).words
    assert (
        fault_of("openai", page([{**o_row(3), "results": [{"amount": {"value": 1}}]}])).kind == "unreadable"
    )


@BOTH
@pytest.mark.parametrize(
    "body",
    ["", "<html>", "[]", "{}", '{"data": {}}', '{"data": [7], "has_more": false}', "[" * 100_000],
    ids=range(7),  # the test's name goes in the environment, which cannot hold the last one
)
def test_an_unknown_shape_is_unreadable(provider: UsageProvider, body: str) -> None:
    assert fault_of(provider, httpx.Response(200, text=body)).kind == "unreadable"


def test_a_bucket_without_results_is_unreadable() -> None:
    bucket = o_row(3)
    del bucket["results"]
    assert fault_of("openai", page([bucket])).kind == "unreadable"


@BOTH
@pytest.mark.parametrize(
    ("status", "kind"),
    [
        (400, "unreadable"),
        (401, "refused"),
        (403, "refused"),
        (404, "unreadable"),
        (410, "unreadable"),
        (429, "unreachable"),
        (500, "unreachable"),
        (529, "unreachable"),
        (204, "unreadable"),
    ],
)
def test_what_each_status_says(provider: UsageProvider, status: int, kind: str) -> None:
    """The provider's own words are never repeated: they may quote the key."""
    echo = httpx.Response(status, json={"error": {"message": f"bad key {KEYS[provider]}"}})
    assert fault_of(provider, echo).kind == kind


def test_the_wait_a_provider_asks_for() -> None:
    def wait(status: int, **headers: str) -> float | None:
        named = {k.replace("_", "-"): v for k, v in headers.items()}
        return fault_of("openai", httpx.Response(status, headers=named)).wait_s

    assert wait(429, retry_after="7200") == 7200 and wait(503, retry_after="30") == 30
    assert wait(429) is None
    for wild in ("inf", "1e300"):
        assert wait(429, retry_after=wild) == costs.WAIT_MAX_S


@BOTH
@pytest.mark.parametrize("status", [301, 302, 307, 308])
def test_no_redirect_is_followed(provider: UsageProvider, status: int) -> None:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.host)
        return httpx.Response(status, headers={"location": "https://elsewhere.example/cost"})

    with pytest.raises(CostFault) as e:
        read(provider, KEYS[provider], NOW, transport=httpx.MockTransport(answer))
    assert e.value.kind == "unreadable" and asked == [costs.HOSTS[provider]]


@BOTH
@pytest.mark.parametrize("path", ["@elsewhere.example/cost", ".elsewhere.example/cost"])
def test_the_key_goes_to_no_other_host(
    provider: UsageProvider, path: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The check on every request holds even when the address built is wrong."""
    monkeypatch.setitem(costs.PATHS, provider, path)
    asked: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        return httpx.Response(200, json=page([]))

    with pytest.raises(CostFault):
        read(provider, KEYS[provider], NOW, transport=httpx.MockTransport(answer))
    assert asked == []


@BOTH
@pytest.mark.parametrize("error", [httpx.ConnectError, httpx.ReadTimeout, httpx.LocalProtocolError])
def test_a_client_error_carries_nothing_of_the_key(
    provider: UsageProvider, error: type[httpx.TransportError]
) -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        raise error(f"Illegal header value {KEYS[provider]!r}", request=request)

    with pytest.raises(CostFault) as e:
        read(provider, KEYS[provider], NOW, transport=httpx.MockTransport(answer))
    assert e.value.kind == "unreachable" and "Could not reach" in e.value.words
    assert e.value.__context__ is None and e.value.__cause__ is None
