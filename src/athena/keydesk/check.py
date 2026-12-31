"""Whether a key works, asked of its provider with a call that costs nothing (ADR 0223): a model key with
the list of models, an admin key with the cost report it is for (`usage/costs.py`), a drawing key with the
account it belongs to (`GET /api/rest/v1/me`, docs.leonardo.ai, read 2026-12-31).

The key goes to its provider's one host (`KEY_HOSTS`), over https, and no redirect is followed; an address
from the environment is not read, so nothing can send a key elsewhere. A yes says that the provider knows the
key, not that there is credit on it. What a provider writes about a refused key is never repeated: it may
quote it.

Meta's list of models and Leonardo's account have not been tried with a real key here: an answer that says
neither yes nor no leaves the choice to the person."""

from __future__ import annotations

import contextlib
from datetime import datetime

import httpx

from athena.contracts import KEY_HOSTS, KeyCheck, KeyKind, KeyOwner, KeyUnchecked
from athena.engine.claude_api import API_VERSION
from athena.engine.meta import http_client
from athena.usage import costs

TIMEOUT = (5.0, 12.0, 12.0, 12.0)

Answer = tuple[KeyCheck, KeyUnchecked | None, costs.Report | None]
_WHY: dict[str, Answer] = {
    "refused": ("refused", None, None),
    "unread": ("works", None, None),  # it may read the report; the month has no figures yet
    "unreachable": ("unchecked", "no_answer", None),
}


def ask(
    kind: KeyKind,
    provider: KeyOwner,
    key: str,
    now: datetime,
    *,
    transport: httpx.BaseTransport | None = None,
) -> Answer:
    """What the provider says to the key; for an admin key that works, the report it was asked with too.
    Blocking. Never raises for a provider."""
    if kind == "admin" and provider != "leonardo":
        try:
            return "works", None, costs.read(provider, key, now, transport=transport)
        except costs.CostFault as e:
            return _WHY.get(e.kind, ("unchecked", "unclear", None))
    return _model(provider, key, transport)


def _model(provider: KeyOwner, key: str, transport: httpx.BaseTransport | None) -> Answer:
    base = f"https://{KEY_HOSTS[provider]}"
    headers = (
        {"x-api-key": key, "anthropic-version": API_VERSION}
        if provider == "anthropic"
        else {"Authorization": f"Bearer {key}"}
    )
    path = "/api/rest/v1/me" if provider == "leonardo" else "/v1/models"
    status = 0
    # Left silently: the client's own error holds the request, and with it the key.
    with (
        contextlib.suppress(httpx.HTTPError, httpx.InvalidURL),
        http_client(base, timeout=TIMEOUT, transport=transport) as client,
        client.stream("GET", f"{base}{path}", headers=headers) as resp,  # its status is all that is read
    ):
        status = resp.status_code
    if status == 200:
        return "works", None, None
    if status == 401:
        return "refused", None, None
    if status == 0:
        return "unchecked", "no_answer", None
    # a key that may not list models is known all the same (403), and so says neither yes nor no
    return "unchecked", "no_answer" if status == 429 or status >= 500 else "unclear", None
