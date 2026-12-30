"""Whose computer an address is (ADR 0201): the private network's own word, and "no" to all
that is unclear. The client is a recording here; it is never run."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Iterator
from typing import Any

import pytest

from athena.peer import account, overlay
from athena.peer.connect import other_computers

ME, SOMEONE = 7001, 7002
LAPTOP = "100.64.0.2"


def status(*, running: bool = True, me: object = ME, peers: list[dict[str, Any]] | None = None) -> str:
    rows = {str(i): row for i, row in enumerate(peers or [])}
    return json.dumps(
        {
            "BackendState": "Running" if running else "NeedsLogin",
            "Self": {"TailscaleIPs": ["100.64.0.1"], "UserID": me},
            "Peer": rows,
        }
    )


def whois(user: object = ME, **node: Any) -> str:
    return json.dumps({"Node": {"ID": 1, **node}, "UserProfile": {"ID": user}})


class Client:
    def __init__(self) -> None:
        self.status: str | None = status()
        self.whois: str | None = whois()
        self.ran: list[list[str]] = []

    def run(self, argv: list[str]) -> str | None:
        self.ran.append(argv[1:])
        return self.status if argv[1] == "status" else self.whois


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[Client]:
    made = Client()
    monkeypatch.setattr(overlay, "_run", made.run)
    monkeypatch.setattr(overlay, "_find_tailscale", lambda: "tailscale")
    account._yes.clear()
    yield made
    account._yes.clear()


def test_a_computer_of_the_same_account_is_let_through(client: Client) -> None:
    assert account.same_account(LAPTOP)
    assert client.ran == [["status", "--json"], ["whois", "--json", LAPTOP]]


@pytest.mark.parametrize(
    ("status_says", "whois_says"),
    [
        (status(), whois(SOMEONE)),
        (status(), whois(Tags=["tag:server"])),
        (status(), None),  # nobody has that address, or the answer was late
        (status(), "not json"),
        (status(), "[]"),
        (status(), json.dumps({"UserProfile": {"ID": ME}})),
        (status(me=None), whois(None)),
        (status(me=0), whois(0)),
        (status(me=True), whois(True)),
        (status(me="7001"), whois("7001")),
        (status(running=False), whois()),
        (None, whois()),
        ("not json", whois()),
    ],
)
def test_all_else_is_no(client: Client, status_says: str | None, whois_says: str | None) -> None:
    client.status, client.whois = status_says, whois_says
    assert not account.same_account(LAPTOP)


def test_without_the_client_nobody_is_let_through(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(overlay, "_find_tailscale", lambda: None)
    assert not account.same_account(LAPTOP) and client.ran == []


@pytest.mark.parametrize("address", ["127.0.0.1", "192.168.1.4", "8.8.8.8", "", "--help"])
def test_an_address_off_the_network_is_no_and_asks_nobody(client: Client, address: str) -> None:
    assert not account.same_account(address) and client.ran == []


def test_a_yes_is_kept_a_short_time_and_a_no_never(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    at = [1000.0]
    monkeypatch.setattr(time, "monotonic", lambda: at[0])
    client.whois = whois(SOMEONE)
    assert not account.same_account(LAPTOP)
    client.whois = whois()
    assert account.same_account(LAPTOP)
    client.whois = whois(SOMEONE)
    asked = len(client.ran)
    assert account.same_account(LAPTOP) and len(client.ran) == asked
    at[0] += account.YES_TTL_S + 1
    assert not account.same_account(LAPTOP)


def test_a_crowd_starts_one_program_at_a_time(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(account, "TURN_S", 0.05)
    hold, asked = threading.Event(), threading.Event()

    def slow(argv: list[str]) -> str | None:
        asked.set()
        assert hold.wait(5)
        return client.run(argv)

    monkeypatch.setattr(overlay, "_run", slow)
    said: list[bool] = []
    first = threading.Thread(target=lambda: said.append(account.same_account(LAPTOP)), daemon=True)
    first.start()
    assert asked.wait(5)
    assert not account.same_account("100.64.0.3") and client.ran == []
    hold.set()
    first.join(5)
    assert said == [True]


def test_only_this_accounts_own_computers_are_offered(client: Client) -> None:
    def row(name: str, user: int, **more: Any) -> dict[str, Any]:
        return {"HostName": name, "TailscaleIPs": [LAPTOP], "Online": True, "UserID": user, **more}

    client.status = status(
        peers=[row("Laptop", ME), row("Friend", SOMEONE), row("Server", ME, Tags=["tag:x"])]
    )
    assert [p.name for p in other_computers()] == ["Laptop"]
    client.status = status(running=False, peers=[row("Laptop", ME)])
    assert list(other_computers()) == []
