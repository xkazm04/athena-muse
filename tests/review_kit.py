"""The review at delivery (`delivery.py`), asked as the signature that delivers a project asks it: what it
says, or how it refuses, with the status and the words a refusal has over the wire."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any, NamedTuple

from athena import delivery
from athena.app import Daemon
from athena.errors import ApiError


class Answer(NamedTuple):
    status_code: int
    said: Any

    def json(self) -> Any:
        return self.said

    @property
    def text(self) -> str:
        return json.dumps(self.said)


def _asked(run: Callable[[], Any]) -> Answer:
    try:
        return Answer(200, run())
    except ApiError as e:
        r = e.response()
        return Answer(r.status_code, json.loads(bytes(r.body)))


def review(daemon: Daemon, space_id: str) -> Answer:
    return _asked(lambda: delivery.review(daemon, space_id))


def call(daemon: Daemon, space_id: str, body: dict[str, Any]) -> Answer:
    return _asked(lambda: delivery.apply(daemon, space_id, body))
