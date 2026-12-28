"""An install's sharing key that is there and does not open (ADR NEXT-wpc): the data folder came from another
computer, or from another account on this one. It is never replaced. Sharing is off and says why wherever the
key is asked for, everything else works, and what was removed or declined meanwhile is said once it opens."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import turn
from athena.app import Daemon
from athena.connectors.seal import FileSeal, MemorySeal, SealUnavailable
from athena.peer.client import CallResult
from athena.people import delivery, parcel, roster
from athena.people.keys import SEAL_NAME, IdentityUnopened, b64, load_or_mint
from athena.server import create_app
from people_kit import Side, exchange, join, people, say_yes, settle, share

__all__ = ["people"]

H = {"Authorization": "Bearer t"}
#: What another account's seal looks like from here: DPAPI refuses it, and it is no text either.
FOREIGN = b"\xff\x00 sealed in another account \xfe"
FP = "0" * 64


class Locked(MemorySeal):
    """A keystore that is locked: it cannot say what it holds."""

    kind = "keyring"

    def __init__(self) -> None:
        super().__init__()
        self.wrote = False

    def seal(self, name: str, value: str) -> None:
        self.wrote = True

    def unseal(self, name: str) -> str | None:
        raise SealUnavailable("the keystore is locked")


# --- the key ----------------------------------------------------------------------------------------------


def test_with_no_key_there_one_is_made_and_kept(tmp_path: Path) -> None:
    seal = FileSeal(tmp_path)
    assert not seal.holds(SEAL_NAME)
    made = load_or_mint(tmp_path, seal=seal)
    assert seal.holds(SEAL_NAME) and load_or_mint(tmp_path, seal=seal).fingerprint == made.fingerprint


@pytest.mark.parametrize("kept", [FOREIGN, b"", b"text, and no key", b"AAAA"])
def test_a_key_that_is_there_and_does_not_open_is_left_as_it_is(tmp_path: Path, kept: bytes) -> None:
    seal = FileSeal(tmp_path)
    file = tmp_path / f"{SEAL_NAME}.sealed"
    file.write_bytes(kept)
    for _ in range(2):
        with pytest.raises(IdentityUnopened):
            load_or_mint(tmp_path, seal=seal)
    assert file.read_bytes() == kept and [p.name for p in tmp_path.iterdir()] == [file.name]


def test_a_locked_keystore_is_not_a_missing_key() -> None:
    seal = Locked()
    with pytest.raises(IdentityUnopened):
        load_or_mint(None, seal=seal)
    assert not seal.wrote


# --- the whole Athena ---------------------------------------------------------------------------------------


def key_file(side: Side) -> Path:
    [file] = (side.root / "people" / "sealed").iterdir()
    return file


@contextmanager
def moved(side: Side) -> Iterator[Path]:
    """The side's folder as another account finds it; put back at the end, as when the person returns."""
    side.close()
    file = key_file(side)
    own = file.read_bytes()
    file.write_bytes(FOREIGN)
    start(side)
    try:
        yield file
    finally:
        side.close()
        assert file.read_bytes() == FOREIGN  # whatever was tried meanwhile
        file.write_bytes(own)
        side.open()


def start(side: Side) -> None:
    daemon = side.daemon = Daemon.open(side.root)
    daemon.gate.set_executor(lambda card: turn.execute(daemon, card))


@pytest.fixture
def two(people: Callable[..., list[Side]]) -> tuple[Side, Side, str]:
    olga, ada = people("olga", "ada")
    s = share(olga)
    join(olga, ada, s)
    olga.note(s, "guests", "twelve")
    settle(s, olga, ada)
    return olga, ada, s


ASKS: list[tuple[str, str, dict[str, Any] | None]] = [
    ("GET", "/people/self", None),
    ("GET", "/people/projects", None),
    ("GET", "/people/friends", None),
    ("POST", "/people/friends/ask", None),
    ("GET", "/people/offers", None),
    ("POST", "/people/offers/import", {"envelope": {}}),
    ("POST", "/people/offers/inv_1/accept", {"name": "Olga"}),
    ("DELETE", "/people/offers/inv_1", None),
    ("POST", "/people/projects/{space}/share", {"name": "Olga"}),
    ("POST", "/people/projects/{share}/requests", {"text": "Who brings the cake?"}),
    ("POST", "/people/projects/{share}/leave", None),
    ("DELETE", f"/people/projects/{{share}}/members/{FP}", None),
    ("POST", "/people/invites", {"share_id": "{share}", "role": "viewer"}),
    ("DELETE", "/people/invites/inv_1", None),
    ("POST", "/people/bundles/export", {}),
]


def test_every_way_to_share_says_why_and_the_key_outlives_starts_and_tries(
    two: tuple[Side, Side, str],
) -> None:
    olga, ada, s = two
    was = olga.fp
    space = olga.space(s)
    with moved(olga) as file:
        for _ in range(2):  # and after a restart
            with TestClient(create_app(olga.daemon, "t"), headers=H) as client:
                for method, path, body in ASKS:
                    sent = {
                        k: v.format(share=s) if isinstance(v, str) else v for k, v in (body or {}).items()
                    }
                    got = client.request(method, path.format(space=space, share=s), json=sent)
                    assert got.status_code == 400, (path, got.text)
                    assert got.json()["reason_code"] == {"code": "people.unopened", "values": {}}, path
                    assert got.json()["reason"].startswith("Sharing is off")
                going = ada.says(s, olga)
                assert going is not None
                refused = client.post(
                    "/people/bundles/import", json={"bundle_b64": b64(parcel.bundle([going.sealed]))}
                ).json()
                assert refused["reason_code"]["code"] == "people.unopened"
                # what needs no key is there as before, and so is everything that is not sharing
                for path in ("/health", "/settings", "/spaces", "/cards", "/people/invites"):
                    assert client.get(path).status_code == 200, path
                assert len(client.get(f"/people/projects/{s}/members").json()["members"]) == 2
            olga.close()
            assert file.read_bytes() == FOREIGN
            start(olga)
    assert olga.fp == was and olga.state(s) == "active"


def test_what_runs_by_itself_rests_and_nobody_is_refused(two: tuple[Side, Side, str]) -> None:
    olga, ada, s = two
    going = ada.says(s, olga)
    assert going is not None
    with moved(olga):
        daemon = olga.daemon
        assert delivery.expecting(daemon) is False
        host: Any = None
        assert delivery.Deliverer(host, daemon).round() == delivery.Pass()

        knock: Any = SimpleNamespace(body={"parcel": b64(going.sealed)})
        status, body = delivery.inbox(daemon, knock)
        # to the one who knocks this computer is away, so they try again; a refusal would end it for them
        assert status == 503 and delivery.verdict(CallResult(status, dict(body)))[2] is False
        door: Any = SimpleNamespace(hello_to_pc=[], presence=SimpleNamespace(readers=[]))
        daemon.friends.join(door, daemon)
        assert door.hello_to_pc[0]() == {}  # the person's other computers hear no key, and no trouble
        about = roster.about(daemon, olga.space(s))
        assert about is not None and about.startswith("Sharing is off")


def test_what_is_removed_meanwhile_goes_and_the_others_hear_of_it_once_the_key_opens(
    two: tuple[Side, Side, str],
) -> None:
    olga, ada, s = two
    file = olga.file(s, "menu.txt", b"soup")
    settle(s, olga, ada)
    assert ada.found(s, "note", "title", "guests") and len(ada.holds(s)) == 2
    with moved(olga):
        space = olga.space(s)
        [note] = olga.records(s, "note")
        olga.daemon.records.remove(note["id"])
        olga.daemon.files.remove(space, file["id"])
        olga.note(s, "cake", "lemon")  # written meanwhile: it waits like anything not considered yet
        assert [r["body"]["title"] for r in olga.records(s, "note")] == ["cake"]
    settle(s, olga, ada)
    assert [r["body"]["title"] for r in ada.records(s, "note")] == ["cake"]
    assert ada.holds(s) == olga.holds(s) and len(ada.holds(s)) == 1


def test_a_no_on_the_card_is_told_once_the_key_opens(people: Callable[..., list[Side]]) -> None:
    olga, ada, ben = people("olga", "ada", "ben")
    s = share(olga)
    for guest in (ada, ben):
        say_yes(olga, guest, s)
        exchange(guest, olga, s)
    cards = {c["args"]["name"]: c["id"] for c in olga.cards()}
    with moved(olga):
        with pytest.raises(IdentityUnopened):  # a yes cannot be given now: its card waits
            olga.daemon.gate.resolve(cards["ben"], "approve")
        olga.daemon.gate.resolve(cards["ada"], "decline")
        assert [c["args"]["name"] for c in olga.cards()] == ["ben"]
    olga.bundle()
    assert (olga.state(s, ada), olga.state(s, ben)) == ("removed", "pending")
    exchange(ada, olga, s)
    [offer] = ada.store.query("SELECT declined FROM people_offers")
    assert offer["declined"] is not None
