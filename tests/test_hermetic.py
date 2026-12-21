"""The suite is hermetic (tests/hermetic.py): an inherited key, engine, address or proxy changes no
test, and nothing reaches past loopback. Council plan H1; Astra D28."""

from __future__ import annotations

import errno
import os
import re
import socket
import subprocess
import sys
from pathlib import Path

import pytest

import hermetic
from athena.keys import ENV_NAMES

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src" / "athena"

#: `os.environ.get("X")`, `os.environ["X"]`, `os.getenv("X")`, and a module constant `..._ENV = "X"`.
READS = (
    re.compile(r"""environ(?:\.get)?\s*[(\[]\s*["']([A-Za-z_][A-Za-z0-9_()]*)["']"""),
    re.compile(r"""getenv\(\s*["']([A-Za-z_][A-Za-z0-9_()]*)["']"""),
    re.compile(r"""^[A-Z_]*ENV[A-Z_]*\s*(?::[^=\n]*)?=\s*["']([A-Z][A-Z0-9_]*)["']""", re.MULTILINE),
)


def hostile(tmp: Path) -> dict[str, str]:
    """A shell a developer might really have: synthetic keys, an engine choice, addresses in the
    documentation ranges (never routed), proxies, and paths that do not exist."""
    nowhere = str(tmp / "nowhere")
    return {
        "META_API_KEY": "synthetic-meta-key-not-real",
        "ANTHROPIC_API_KEY": "synthetic-anthropic-key-not-real",
        "OPENAI_API_KEY": "synthetic-openai-key-not-real",
        "ATHENA_ENGINE": "muse",
        "ATHENA_MODEL": "synthetic-model",
        "META_MODEL": "synthetic-model",
        "META_BASE_URL": "https://192.0.2.10/v1",
        "ANTHROPIC_BASE_URL": "https://192.0.2.11",
        "ATHENA_LOCAL_URL": "http://192.0.2.12:11434/v1",
        "ATHENA_LOCAL_MODEL": "synthetic-model",
        "ATHENA_CLAUDE_TOOLS": "0",
        "ATHENA_PLAYBOOKS": nowhere,
        "ATHENA_MUSE": nowhere,
        "ATHENA_CHROME": nowhere,
        "ATHENA_TOKEN": "synthetic-token",
        "ATHENA_DATA_DIR": nowhere,
        "ATHENA_EXTRA_ORIGINS": "http://192.0.2.13",
        "HTTP_PROXY": "http://203.0.113.20:3128",
        "HTTPS_PROXY": "http://203.0.113.20:3128",
        "ALL_PROXY": "socks5://203.0.113.21:1080",
        "NO_PROXY": "",
        "SSL_CERT_FILE": nowhere,
        "SSL_CERT_DIR": nowhere,
        "REQUESTS_CA_BUNDLE": nowhere,
        "CURL_CA_BUNDLE": nowhere,
    }


def read_by_the_code() -> set[str]:
    names = set(ENV_NAMES.values())
    for path in SRC.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        for pattern in READS:
            names.update(pattern.findall(text))
    return names


def test_every_variable_the_code_reads_is_cleared_or_kept_with_a_reason() -> None:
    read = read_by_the_code()
    assert {"META_API_KEY", "ATHENA_ENGINE", "ATHENA_PLAYBOOKS", "ATHENA_TWIN_POLL"} <= read  # the scan works
    unlisted = sorted(read - set(hermetic.CLEARED) - set(hermetic.KEPT))
    assert unlisted == [], f"add each to hermetic.CLEARED, or to KEPT with its reason: {unlisted}"
    assert set(hostile(Path("x"))) <= set(hermetic.CLEARED)


def test_an_inherited_environment_changes_no_test(tmp_path: Path) -> None:
    """A child pytest under a hostile shell: the probes, and the peer test that an inherited Meta key
    turned into a call to the provider (it filed no card: Astra D28)."""
    env = {**os.environ, **hostile(tmp_path), "PYTHONDONTWRITEBYTECODE": "1"}
    run = subprocess.run(
        [
            sys.executable,
            "-m",
            "pytest",
            "-q",
            "-p",
            "no:cacheprovider",
            "tests/hermetic_probe.py",
            "tests/test_peer_remote.py::test_a_waiting_card_is_listed_and_answered_through_the_gate",
        ],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert run.returncode == 0, run.stdout[-4000:] + run.stderr[-2000:]
    assert "6 passed" in run.stdout


@pytest.mark.parametrize(
    ("host", "local"),
    [
        ("127.0.0.1", True),
        ("127.8.9.10", True),
        ("::1", True),
        ("[::1]", True),
        ("::ffff:127.0.0.1", True),
        ("localhost", True),
        ("LOCALHOST.", True),
        ("peer.localhost", True),
        (b"127.0.0.1", True),
        (None, True),
        ("", True),
        ("192.0.2.1", False),
        ("100.64.0.7", False),
        ("10.0.0.1", False),
        ("0.0.0.0", False),
        ("api.meta.ai", False),
        ("localhost.example.com", False),
        ("::ffff:192.0.2.1", False),
    ],
)
def test_loopback_is_read_by_name_and_address(host: object, local: bool) -> None:
    assert hermetic.is_loopback(host) is local


def test_the_guard_refuses_past_loopback_and_lets_loopback_through() -> None:
    with pytest.raises(hermetic.OffLoopback):
        socket.getaddrinfo("api.meta.ai", 443)
    raw = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        with pytest.raises(hermetic.OffLoopback):
            raw.connect(("192.0.2.1", 443))
        with pytest.raises(hermetic.OffLoopback):
            raw.connect_ex(("192.0.2.1", 80))
    finally:
        raw.close()
    taken = hermetic.GUARD.taken()
    assert [(a.how, a.host, a.port) for a in taken] == [
        ("lookup", "api.meta.ai", 443),
        ("connect", "192.0.2.1", 443),
        ("connect", "192.0.2.1", 80),
    ]
    assert all(a.thread == "MainThread" for a in taken)
    # Loopback is untouched: a listener here answers.
    server = socket.create_server(("127.0.0.1", 0))
    try:
        socket.create_connection(server.getsockname(), timeout=5).close()
    finally:
        server.close()
    assert hermetic.GUARD.taken() == []


@pytest.mark.skipif(socket.socketpair is not hermetic.socketpair, reason="the platform's own socketpair")
def test_the_loopback_pair_closes_without_a_time_wait() -> None:
    a, b = socket.socketpair()
    try:
        a.sendall(b"x")
        b.sendall(b"y")
        assert (b.recv(1), a.recv(1)) == (b"x", b"y")
        size = len(hermetic.LINGER_OFF)
        lingers = [end.getsockopt(socket.SOL_SOCKET, socket.SO_LINGER, size) for end in (a, b)]
        assert lingers == [hermetic.LINGER_OFF, hermetic.LINGER_OFF]  # a close resets: no TIME_WAIT
    finally:
        a.close()
        b.close()


@pytest.mark.skipif(socket.socketpair is not hermetic.socketpair, reason="the platform's own socketpair")
def test_a_loopback_pair_whose_connect_failed_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    """The standard library waits in accept() forever when its own connect failed without a word (a
    TIME_WAIT collision on a machine whose dynamic ports are nearly spent); every asyncio loop on
    Windows makes such a pair, and a test client makes a loop per request."""
    monkeypatch.setattr(hermetic, "PAIR_WAIT_S", 0.5)
    monkeypatch.setattr(hermetic, "_start_connect", lambda _sock, _address: None)  # sent, never arrived
    with pytest.raises(OSError, match="loopback pair did not connect"):
        socket.socketpair()


def test_only_a_held_address_makes_the_pair_again_a_few_times(monkeypatch: pytest.MonkeyPatch) -> None:
    real = hermetic._pair
    calls: list[int] = []

    def held(times: int, code: int = errno.EADDRINUSE) -> object:
        def make(*args: int) -> tuple[socket.socket, socket.socket]:
            calls.append(1)
            if len(calls) <= times:
                raise OSError(code, "the loopback pair did not connect")
            return real(*args)

        return make

    monkeypatch.setattr(hermetic, "REMADE", [])
    monkeypatch.setattr(hermetic, "_pair", held(1))
    a, b = hermetic.socketpair()
    a.close()
    b.close()
    assert len(calls) == 2  # a fresh pair of ports, once, and counted
    remade = hermetic.REMADE
    assert remade == [f"[Errno {errno.EADDRINUSE}] the loopback pair did not connect"]
    calls.clear()
    monkeypatch.setattr(hermetic, "_pair", held(99))
    with pytest.raises(OSError):
        hermetic.socketpair()
    assert len(calls) == hermetic.PAIR_ATTEMPTS
    calls.clear()
    monkeypatch.setattr(hermetic, "_pair", held(99, errno.ECONNREFUSED))
    with pytest.raises(OSError):
        hermetic.socketpair()
    assert len(calls) == 1  # any other failure is reported as it is


@pytest.mark.skipif(socket.socketpair is not hermetic.socketpair, reason="the platform's own socketpair")
def test_the_twin_fixture_gate_uses_the_loopback_pair() -> None:
    """`scripts/twin_fixture.py --check` drives the daemon through a test client and has no conftest;
    it hung in the standard library's accept() on 21 Dec."""
    probe = (
        "import runpy, socket; runpy.run_path('scripts/twin_fixture.py', run_name='probe'); "
        "import hermetic; print(socket.socketpair is hermetic.socketpair)"
    )
    run = subprocess.run(
        [sys.executable, "-c", probe], cwd=ROOT, capture_output=True, text=True, timeout=120, check=False
    )
    assert run.stdout.strip().splitlines()[-1:] == ["True"], run.stderr[-2000:]
