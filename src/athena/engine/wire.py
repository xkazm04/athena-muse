"""Stop and the time limit inside a blocking read (ADR NEXT-p). An HTTP engine's calls run on the thread
that asked, and a socket that says nothing would hold it for the whole read timeout. So each read of a
connection is made in short slices, and between them the call's limits are looked at
(`engine.cli.current_limits`, as a CLI's watch does): on Stop or past the limit the read raises, and the
connection is closed on the way out. No thread is started and nothing is left behind.

Connecting and the TLS handshake are not sliced: they are bounded by the connect timeout alone."""

from __future__ import annotations

import ssl
import time
from collections.abc import Iterable
from typing import Any

import httpcore
import httpx

from athena.engine.cli import WATCH_S, current_limits


class _Stream(httpcore.NetworkStream):
    def __init__(self, inner: httpcore.NetworkStream) -> None:
        self._inner = inner

    def read(self, max_bytes: int, timeout: float | None = None) -> bytes:
        began = time.monotonic()
        while True:
            current_limits().check()
            part = (
                WATCH_S if timeout is None else max(0.001, min(WATCH_S, began + timeout - time.monotonic()))
            )
            try:
                return self._inner.read(max_bytes, part)
            except httpcore.ReadTimeout:
                if timeout is not None and time.monotonic() - began >= timeout:
                    raise

    def write(self, buffer: bytes, timeout: float | None = None) -> None:
        self._inner.write(buffer, timeout)

    def close(self) -> None:
        self._inner.close()

    def start_tls(
        self,
        ssl_context: ssl.SSLContext,
        server_hostname: str | None = None,
        timeout: float | None = None,
    ) -> httpcore.NetworkStream:
        return _Stream(self._inner.start_tls(ssl_context, server_hostname, timeout))

    def get_extra_info(self, info: str) -> Any:
        return self._inner.get_extra_info(info)


class _Backend(httpcore.NetworkBackend):
    def __init__(self, inner: httpcore.NetworkBackend) -> None:
        self._inner = inner

    def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Iterable[Any] | None = None,
    ) -> httpcore.NetworkStream:
        current_limits().check()
        return _Stream(self._inner.connect_tcp(host, port, timeout, local_address, socket_options))

    def connect_unix_socket(
        self, path: str, timeout: float | None = None, socket_options: Iterable[Any] | None = None
    ) -> httpcore.NetworkStream:
        return _Stream(self._inner.connect_unix_socket(path, timeout, socket_options))

    def sleep(self, seconds: float) -> None:
        self._inner.sleep(seconds)


def watched(client: httpx.Client) -> httpx.Client:
    """`client` with every connection it makes read under the call's limits, a proxy's too. httpx takes
    no network backend of ours, so it is set on each transport's pool, before any connection is made;
    `tests/test_engine_stop.py` holds it against a real socket."""
    for transport in (client._transport, *client._mounts.values()):
        pool = getattr(transport, "_pool", None)
        if pool is not None:
            pool._network_backend = _Backend(pool._network_backend)
    return client
