"""The calls to our service that carry nothing of what was said: the exchange of a code for a pass, what is
left, giving the pass back, and the page for a monthly plan. Blocking, so off the event loop.

None is tried again by itself: whoever asked is told, and asks again."""

from __future__ import annotations

import json
from typing import Any

import httpx

from athena.codes import Said, said
from athena.engine.meta import http_client
from athena.trial import address, wire
from athena.trial.custody import Held, NewKey

TIMEOUT = (6.0, 20.0, 20.0, 20.0)


class Refused(Exception):
    """A call our service did not do. `word` is its own refusal (`wire.REFUSALS`), "" when it did not answer,
    or not in a way that can be read."""

    def __init__(self, why: Said, word: str = "") -> None:
        super().__init__(why.text)
        self.why, self.word = why, word


def _call(method: str, path: str, body: dict[str, Any] | None = None, held: Held | None = None) -> Any:
    base = address.gateway()
    if not base:
        raise Refused(said("trial.not_offered"))
    raw = json.dumps(body, ensure_ascii=False).encode() if body is not None else b""
    headers = {"content-type": "application/json"} if raw else {}
    if held is not None:
        headers |= held.headers(method, path, raw)
    try:
        with http_client(base, timeout=TIMEOUT) as client:
            got = client.request(method, base + path, content=raw, headers=headers)
    except httpx.HTTPError as e:
        raise Refused(said("trial.unreachable")) from e
    if got.status_code >= 300:
        word = wire.refusal_of(got.content)
        if word is None:
            raise Refused(said("trial.unreachable" if got.status_code >= 500 else "trial.unreadable"))
        raise Refused(said(f"trial.refused.{word}"), word)
    if got.status_code == 204 or not got.content:
        return {}
    try:
        return got.json()
    except ValueError as e:
        raise Refused(said("trial.unreadable")) from e


def _standing(data: object) -> wire.Standing:
    found = wire.standing_of(data)
    if found is None:
        raise Refused(said("trial.unreadable"))
    return found


def redeem(code: str, verifier: str, key: NewKey) -> tuple[str, wire.Standing]:
    """The pass for a one-time code, and what it has. `verifier` is "" for a typed code."""
    body = {"code": code, "public_key": key.public, "signature": key.redeem(code)}
    if verifier:
        body["verifier"] = verifier
    data = _call("POST", wire.PATHS["passes"], body)
    pass_ = wire.pass_of(data)
    if pass_ is None:
        raise Refused(said("trial.unreadable"))
    return pass_, _standing(data)


def standing(held: Held) -> wire.Standing:
    return _standing(_call("GET", wire.PATHS["pass"], held=held))


def give_back(held: Held) -> None:
    _call("DELETE", wire.PATHS["pass"], held=held)


def plan_page(held: Held) -> tuple[str, bool]:
    """The page to open, and whether it is to look after a plan there is."""
    found = wire.page_of(
        _call("POST", wire.PATHS["plan"], held=held), here=address.gateway().startswith("http:")
    )
    if found is None:
        raise Refused(said("trial.unreadable"))
    return found
