"""Secrets: our keys at Anthropic and the key our fingerprints are made with.

They are asked for by name and come as a `Secret`, which shows itself to nobody by accident: not in a log
line, an exception, a `repr` or JSON. `open()` is called in the one place that needs the text."""

from __future__ import annotations

import base64
import os
import time
from collections.abc import Callable, Mapping
from typing import Protocol

import httpx


class Secret:
    __slots__ = ("__text",)

    def __init__(self, text: str) -> None:
        self.__text = text

    def open(self) -> str:
        return self.__text

    def __repr__(self) -> str:
        return "Secret(***)"

    __str__ = __repr__

    def __eq__(self, other: object) -> bool:
        return isinstance(other, Secret) and other.open() == self.__text

    __hash__ = None  # type: ignore[assignment]

    def __reduce__(self) -> str:
        raise TypeError("a secret is not written down")


class SecretMissing(Exception):
    """There is no such secret, or it cannot be read. Names the secret, never its text."""


class Secrets(Protocol):
    async def get(self, name: str, *, fresh: bool = False) -> Secret:
        """The secret of this name; `fresh` asks the store again, for a key that was just replaced."""


class EnvSecrets:
    """On one's own computer: the variable of that name."""

    def __init__(self, env: Mapping[str, str] | None = None) -> None:
        self._env = os.environ if env is None else env

    async def get(self, name: str, *, fresh: bool = False) -> Secret:
        if not (text := self._env.get(name, "").strip()):
            raise SecretMissing(name)
        return Secret(text)


#: How long a secret read from the cloud is used before it is read again.
KEPT_S = 300.0
METADATA = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
MANAGER = "https://secretmanager.googleapis.com/v1/projects/{project}/secrets/{name}/versions/latest:access"


class ManagerSecrets:
    """Google's Secret Manager, read as the service account the gateway runs under. No library: two calls
    of plain HTTPS, so that it can be tried without a cloud."""

    def __init__(self, project: str, http: httpx.AsyncClient, now: Callable[[], float] = time.time) -> None:
        self._project = project
        self._http = http
        self._now = now
        self._kept: dict[str, tuple[float, Secret]] = {}

    async def get(self, name: str, *, fresh: bool = False) -> Secret:
        kept = self._kept.get(name)
        if kept and not fresh and kept[0] > self._now():
            return kept[1]
        try:
            token = await self._http.get(METADATA, headers={"metadata-flavor": "Google"})
            token.raise_for_status()
            found = await self._http.get(
                MANAGER.format(project=self._project, name=name),
                headers={"authorization": f"Bearer {token.json()['access_token']}"},
            )
            found.raise_for_status()
            text = base64.b64decode(found.json()["payload"]["data"]).decode("utf-8").strip()
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            text = ""  # said without its cause: a cause may carry the token
        if not text:
            raise SecretMissing(name) from None
        self._kept[name] = (self._now() + KEPT_S, Secret(text))
        return self._kept[name][1]
