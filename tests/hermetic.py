"""What every test runs inside (conftest.py applies it): nothing inherited from the shell, and no
network past this computer.

**The environment.** A developer's shell may export a model key, an engine choice, an address or a
proxy for other tools. None of it is the test's: with a Meta key inherited, a test that expects the
simulated engine runs Muse instead and calls the provider (council plan H1). :func:`scrub` removes
every variable in :data:`CLEARED` from the process, and makes the operating system's own proxy
setting (the Windows registry, macOS system configuration) read as none, before any product module
is imported: a module may read them as it loads (the vault's opener keeps the proxies it found, a
test module keeps the default model it read). The conftest fixture clears them again around every
test, so a value one test sets is not the next one's. A test that needs one sets it itself.

**The network.** :func:`install` wraps the socket layer for the whole session: a name lookup or a
connection to anything but loopback raises :class:`OffLoopback`, and the attempt is recorded with
the thread that made it. The conftest fixture fails the test that was running when it happened, so
a leak reads as a named destination, not as an engine that stopped. A thread that outlives its test
stays guarded. A subprocess is not wrapped; it inherits the cleared environment.

**The loopback pair.** Where the platform has no native ``socketpair`` (Windows), :func:`install`
puts :func:`socketpair` in its place. Every asyncio loop makes one, and a test client makes a loop
per request: thousands per run, each leaving a TIME_WAIT that holds its pair of ports for minutes.
On a machine several suites share, a new connect can land on a pair still held, fail later with
WSAEADDRINUSE, and the standard library then waits in ``accept()`` forever (seen 21 Dec, measured
in the H2 soak). This pair closes with a reset, so it leaves no TIME_WAIT (500 pairs: 500 left by
the standard library, 0 by this one); a pair whose connect met a held address is made again on
fresh ports, at most :data:`PAIR_ATTEMPTS` times; any other failed connect is an ``OSError`` that
names why. Nothing here touches the code under test: it is the test client's own plumbing.
"""

from __future__ import annotations

import contextlib
import errno
import ipaddress
import os
import select
import socket
import struct
import threading
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

#: Engine keys, choices, models and addresses: an inherited one picks or reaches a real provider.
ENGINE_ENV = (
    "META_API_KEY",
    "ANTHROPIC_API_KEY",
    "OPENAI_API_KEY",
    "CODEX_API_KEY",
    "ANTHROPIC_ADMIN_KEY",
    "OPENAI_ADMIN_KEY",
    "LEONARDO_API_KEY",
    "XAI_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "CLAUDE_CONFIG_DIR",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "CODEX_HOME",
    "ATHENA_MCP_TOKEN",
    "ATHENA_ENGINE",
    "ATHENA_MODEL",
    "META_MODEL",
    "META_BASE_URL",
    "ANTHROPIC_BASE_URL",
    "OPENAI_BASE_URL",
    "ATHENA_LOCAL_URL",
    "ATHENA_LOCAL_MODEL",
    "ATHENA_TRIAL_URL",
    "ATHENA_TRIAL_PAGE",
    "ATHENA_CLAUDE_TOOLS",
)

#: Where the daemon finds programs and data, and what it trusts: an inherited one changes what a
#: test reads, starts or admits.
DAEMON_ENV = (
    "ATHENA_MUSE",
    "ATHENA_CHROME",
    "ATHENA_TOKEN",
    "ATHENA_EXTRA_ORIGINS",
    "ATHENA_DATA_DIR",
    "ATHENA_RENEWS",
    "ATHENA_SHELL_EXE",
    "ATHENA_IDENTITY",
    "ATHENA_PACKAGED",
)

#: Proxies and certificate stores, which httpx and urllib read from the environment. Windows treats
#: names without regard to case; elsewhere the lower-case spellings are separate variables.
PROXY_ENV = (
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "all_proxy",
    "no_proxy",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "REQUESTS_CA_BUNDLE",
    "CURL_CA_BUNDLE",
)

CLEARED = ENGINE_ENV + DAEMON_ENV + PROXY_ENV

#: Read by the code but deliberately left as the shell has it, each with its reason.
KEPT: dict[str, str] = {
    "ATHENA_TWIN_POLL": "conftest sets it to 0 for every test",
    "PATH": "the operating system's own, only compared: a changed one is looked through again (engine/cli)",
    "PROGRAMFILES": "the operating system's own folder, read to find an installed program",
    "SYSTEMROOT": "the operating system's own folder: its shell (runs/box), and where the browser starts",
    "LOCALAPPDATA": "the operating system's own folder, read to find an installed program",
    "APPDATA": "the operating system's own folder, the bridge's default place of Athena's data (link_bridge)",
    "XDG_DATA_HOME": "the same on Linux; no test starts the bridge without naming a folder",
    "USERNAME": "whose sign-in starts her (renewal/at_sign_in); no test asks Windows for a real entry",
    "USERDOMAIN": "the same, with the computer or the domain the account is of",
}

#: The operating system's proxy readers in urllib, which `getproxies()` falls back on when the
#: environment names none (httpx reads proxies through it too).
SYSTEM_PROXY_READERS = ("getproxies_registry", "getproxies_macosx_sysconf")


class OffLoopback(OSError):
    """A test reached for the network past this computer."""


@dataclass(frozen=True)
class Attempt:
    """One refused lookup or connection: where to, how, and from which thread."""

    how: str
    host: str
    port: Any
    thread: str

    def __str__(self) -> str:
        return f"{self.how} {self.host}:{self.port} from thread {self.thread!r}"


def is_loopback(host: Any) -> bool:
    """Loopback by name or address; a lookup with no host (binding a server) is local too."""
    if host is None:
        return True
    text = host.decode("ascii", "replace") if isinstance(host, bytes) else str(host)
    text = text.strip("[]").split("%", 1)[0].rstrip(".").lower()
    if text in ("", "localhost") or text.endswith(".localhost"):
        return True
    try:
        address = ipaddress.ip_address(text)
    except ValueError:
        return False
    mapped = getattr(address, "ipv4_mapped", None)
    return bool(address.is_loopback or (mapped is not None and mapped.is_loopback))


class Guard:
    """The session's record of refused attempts; :meth:`taken` hands a test the ones since its start."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._attempts: list[Attempt] = []
        self.installed = False

    def refuse(self, how: str, host: Any, port: Any) -> OffLoopback:
        attempt = Attempt(how, str(host), port, threading.current_thread().name)
        with self._lock:
            self._attempts.append(attempt)
        return OffLoopback(f"tests stay on loopback: {attempt}")

    def taken(self) -> list[Attempt]:
        """The attempts recorded since the last call, cleared."""
        with self._lock:
            got, self._attempts = self._attempts, []
        return got


GUARD = Guard()


#: How long a loopback pair waits for its own connection, which is there at once unless it failed.
PAIR_WAIT_S = 10.0
#: How many times a pair is made when its connect met an address an old connection still holds.
PAIR_ATTEMPTS = 3
#: Each pair made again, by its reason: conftest counts them at the end of the run, so none is silent.
REMADE: list[str] = []
#: SO_LINGER on, zero seconds: close sends a reset and keeps no TIME_WAIT (two shorts on Windows).
LINGER_OFF = struct.pack("HH" if os.name == "nt" else "ii", 1, 0)
_STDLIB_PAIR = getattr(socket, "_fallback_socketpair", None)


def _start_connect(sock: socket.socket, address: Any) -> None:
    with contextlib.suppress(BlockingIOError, InterruptedError):  # under way
        sock.connect(address)


def socketpair(
    family: int | None = None, type: int = socket.SOCK_STREAM, proto: int = 0
) -> tuple[socket.socket, socket.socket]:
    """The standard library's loopback pair, closing without a TIME_WAIT and failing out loud."""
    family = socket.AF_INET if family is None else family
    if family not in (socket.AF_INET, socket.AF_INET6) or type != socket.SOCK_STREAM or proto != 0:
        assert _STDLIB_PAIR is not None
        return _STDLIB_PAIR(family, type, proto)  # type: ignore[no-any-return]  # it refuses these
    for _ in range(PAIR_ATTEMPTS - 1):
        try:
            return _pair(family, type, proto)
        except OSError as exc:
            if exc.errno != errno.EADDRINUSE:  # only a held address is worth fresh ports
                raise
            REMADE.append(str(exc))
    return _pair(family, type, proto)


def _pair(family: int, type: int, proto: int) -> tuple[socket.socket, socket.socket]:
    host = "::1" if family == socket.AF_INET6 else "127.0.0.1"
    with socket.socket(family, type, proto) as lsock:
        lsock.bind((host, 0))
        lsock.listen(1)
        csock = socket.socket(family, type, proto)
        try:
            csock.setblocking(False)
            _start_connect(csock, lsock.getsockname()[:2])
            arrived, _, failed = select.select([lsock], [], [csock], PAIR_WAIT_S)
            if not arrived:
                code = csock.getsockopt(socket.SOL_SOCKET, socket.SO_ERROR) if failed else 0
                named = f"{errno.errorcode.get(code, 'error')} ({code})"
                why = named if code else f"nothing arrived in {PAIR_WAIT_S:g} s"
                raise OSError(code or errno.ETIMEDOUT, f"the loopback pair did not connect: {why}")
            ssock, _ = lsock.accept()
            csock.setblocking(True)
        except BaseException:
            csock.close()
            raise
    try:
        if ssock.getsockname() != csock.getpeername() or csock.getsockname() != ssock.getpeername():
            raise ConnectionError("the loopback pair met another connection")
        for end in (ssock, csock):
            end.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, LINGER_OFF)
    except BaseException:
        ssock.close()
        csock.close()
        raise
    return ssock, csock


def use_loopback_pair() -> None:
    """Put :func:`socketpair` in place of the standard library's, where the platform has no native
    one. Idempotent; a script that drives the daemon through a test client calls it too (the twin
    fixture gate), since it has no conftest."""
    if _STDLIB_PAIR is not None and socket.socketpair is _STDLIB_PAIR:
        socket.socketpair = socketpair


def scrub() -> None:
    """Clear the inherited variables and the system proxy setting for the rest of the process."""
    for name in CLEARED:
        os.environ.pop(name, None)
    for reader in SYSTEM_PROXY_READERS:
        if hasattr(urllib.request, reader):
            setattr(urllib.request, reader, dict)


def install(guard: Guard = GUARD) -> None:
    """Wrap name lookup and connect, and replace a missing native socketpair, for the rest of the
    process. Idempotent."""
    if guard.installed:
        return
    real_getaddrinfo: Callable[..., Any] = socket.getaddrinfo
    real_connect = socket.socket.connect
    real_connect_ex = socket.socket.connect_ex

    def getaddrinfo(host: Any, port: Any, *args: Any, **kwargs: Any) -> Any:
        if not is_loopback(host):
            raise guard.refuse("lookup", host, port)
        return real_getaddrinfo(host, port, *args, **kwargs)

    def _check(address: Any, how: str) -> None:
        if isinstance(address, tuple) and address and not is_loopback(address[0]):
            raise guard.refuse(how, address[0], address[1] if len(address) > 1 else None)

    def connect(self: socket.socket, address: Any) -> None:
        _check(address, "connect")
        real_connect(self, address)

    def connect_ex(self: socket.socket, address: Any) -> int:
        _check(address, "connect")
        return real_connect_ex(self, address)

    socket.getaddrinfo = getaddrinfo
    socket.socket.connect = connect  # type: ignore[method-assign]
    socket.socket.connect_ex = connect_ex  # type: ignore[method-assign]
    use_loopback_pair()
    guard.installed = True
