"""The providers of the sample world (`sample_world.py`): a stand-in answers for each when a key is checked
(ADR 0223), so that all of it can be walked with a made-up key and nothing leaves this computer.

Any key works that looks like one of theirs, such as `sk-ant-sample-0000000001`. One with `refused` in it is
refused, one with `offline` in it finds nobody there. The window says that the answer is simulated."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

#: What a made-up organisation spent on a day, in dollars; the week goes round.
DAYS = (18.4, 22.1, 9.7, 31.2, 27.9, 4.3, 3.8)


def _costs(url: httpx.URL) -> dict[str, Any]:
    """A cost report from the first day the question names to now, in the provider's own shape."""
    claude = url.host == "api.anthropic.com"
    asked = url.params["starting_at" if claude else "start_time"]
    day = datetime.fromisoformat(asked) if claude else datetime.fromtimestamp(int(asked), UTC)
    rows: list[dict[str, Any]] = []
    now = datetime.now(UTC)
    while day <= now:
        usd = DAYS[day.weekday()]
        if claude:
            cost = {"currency": "USD", "amount": str(round(usd * 100))}
            rows.append({"starting_at": day.isoformat(), "group": {}, "cost": cost})
        else:
            amount = {"value": usd, "currency": "usd"}
            rows.append({"start_time": int(day.timestamp()), "results": [{"amount": amount}]})
        day += timedelta(days=1)
    out: dict[str, Any] = {"data": rows, "has_more": False, "next_page": None}
    return out | {"data_refreshed_at": now.isoformat()} if claude else out


def answer(request: httpx.Request) -> httpx.Response:
    key = request.headers.get("x-api-key") or request.headers.get("authorization", "")
    if "offline" in key:
        raise httpx.ConnectError("the stand-in is not there", request=request)
    if "refused" in key:
        return httpx.Response(401, json={"error": {"message": "the stand-in refuses this key"}})
    if request.url.path.endswith("/rest/v1/me"):  # Leonardo's account
        return httpx.Response(200, json={"user_details": [{}]})
    models = request.url.path.endswith("/models")
    return httpx.Response(200, json={"data": []} if models else _costs(request.url))


def stand_in(daemon: Any) -> None:
    """Nothing about a key is asked of a real provider from here on: neither its check nor the cost report. An
    admin key given here is kept in the sample's own folder, and what its report says is shown (the lives of
    `home_around.py` leave both out)."""
    transport = httpx.MockTransport(answer)
    daemon.keydesk.stand_in = transport
    money = daemon.usage.money
    money._transport, money._seal = transport, None
    vars(money).pop("view", None)
