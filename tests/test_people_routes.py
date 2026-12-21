"""Sharing a project between people through the daemon's own doors (ADR 0066): the loopback routes, the
overlay inbox and its deliverer, bundle files across two data folders, and the command line.

Each person is a whole daemon over its own data folder, its routes behind the bearer through a client
whose lifespan runs. With an overlay, its peer host binds loopback on a port fixed up front
(``admit_loopback``, the tests' stand-in for the overlay address, as ``tests/test_peer.py`` does), so
the address it gives with an invitation or a yes is the one it listens on, and envelopes travel
between the two over real sockets."""

from __future__ import annotations

import json
import socket
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.connectors.seal import MemorySeal
from athena.contracts import Card
from athena.peer.client import call
from athena.peer.listener import PeerHost, PeerRequest
from athena.peer.overlay import Overlay
from athena.people import bundle, cli, delivery, envelope, log, members, outbox
from athena.people.keys import Keys, b64, unb64
from athena.people.wire import ENVELOPE_MAX_BYTES, Envelope
from athena.server import create_app, write_handshake
from records_kit import creator
from test_contract_parity import _py_keys

TOKEN = "tok-people-loopback"
H = {"Authorization": f"Bearer {TOKEN}"}


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def until[T](check: Callable[[], T], timeout: float = 20.0) -> T:
    """``check()`` once it is truthy; the test fails when it never is."""
    deadline = time.monotonic() + timeout
    while True:
        got = check()
        if got:
            return got
        if time.monotonic() > deadline:
            raise AssertionError(f"still not so after {timeout} s: {check}")
        time.sleep(0.05)


def typed(name: str, data: Any) -> Any:
    """``data`` has the keys of the contract's ``name``: every required one, and no other."""
    keys = _py_keys(name)
    assert isinstance(data, dict), data
    assert {k for k, optional in keys.items() if not optional} <= set(data) <= set(keys), (name, data)
    return data


class Person:
    """One person's Athena over its own data folder (see the module's docstring)."""

    def __init__(self, root: Path, name: str, *, overlay: bool = True) -> None:
        self.name = name
        self.root = root
        self.daemon = Daemon.open(root / name)
        self.port = 0
        self.host: PeerHost | None = None
        if overlay:
            self.port = free_port()
            up = Overlay("up", "127.0.0.1")
            self.host = PeerHost(
                root / f"{name}-peer",
                port=self.port,
                probe=lambda: up,
                seal=MemorySeal(),
                admit_loopback=True,
                tick_s=0.05,
            )
            self.daemon.peers = self.host
        self.client = TestClient(create_app(self.daemon, TOKEN), headers=H)
        self.client.__enter__()  # the lifespan: the peer host, its tick and the deliverer start

    @property
    def store(self) -> Any:
        return self.daemon.store

    @property
    def keys(self) -> Keys:
        return members.keys_for(self.daemon)

    @property
    def fp(self) -> str:
        return self.keys.fingerprint

    def _ok(self, answer: Any) -> Any:
        assert 200 <= answer.status_code < 300, answer.text
        return answer.json()

    def get(self, path: str) -> Any:
        return self._ok(self.client.get(path))

    def post(self, path: str, body: dict[str, Any] | None = None) -> Any:
        return self._ok(self.client.post(path, json=body if body is not None else {}))

    def delete(self, path: str) -> Any:
        return self._ok(self.client.delete(path))

    def cards(self) -> list[Card]:
        return [c for c in self.daemon.gate.list("waiting") if c["action"] == "people_admit"]

    def space_of(self, share: str) -> str:
        found = members.project(self.store, share)
        assert found is not None
        return str(found["space_id"])

    def creators(self, space: str) -> set[tuple[str, str]]:
        """Each creator record's name and who wrote it: a member's fingerprint, or ``here``."""
        rows = self.daemon.records.latest(space, "creator")
        out = set()
        for r in rows:
            origin = r.get("origin", {})
            out.add((str(r["body"]["name"]), origin["ref"] if origin.get("kind") == "member" else "here"))
        return out

    def outbox_states(self, to: str | None = None) -> list[str]:
        items = typed("OutboxAnswer", self.get("/people/outbox"))["items"]
        return [typed("OutboxItem", i)["state"] for i in items if to is None or i["to_fp"] == to]

    def close(self) -> None:
        self.client.__exit__(None, None, None)
        self.daemon.store.close()


@pytest.fixture
def people(tmp_path: Path) -> Iterator[Callable[..., Person]]:
    made: list[Person] = []

    def make(name: str, *, overlay: bool = True) -> Person:
        made.append(Person(tmp_path, name, overlay=overlay))
        return made[-1]

    yield make
    for person in made:
        person.close()


def carry(src: Person, dst: Person, *, to: str | None = None) -> tuple[Any, Any]:
    """What waits at ``src`` (for ``to`` alone when given), exported to a bundle file in ``src``'s
    folder, and that file read through ``dst``'s import route."""
    out = typed("BundleAnswer", src.post("/people/bundles/export", {"to_fp": to} if to else {}))
    path = src.root / f"{src.name}-{time.monotonic_ns()}.bundle"
    path.write_bytes(unb64(out["bundle_b64"]))
    got = typed("BundleAnswer", dst.post("/people/bundles/import", {"bundle_b64": b64(path.read_bytes())}))
    return out, got


def shared(owner: Person, *names: str) -> tuple[str, str]:
    """A project of the owner's holding a creator per name, shared; answers (space, share)."""
    space = owner.daemon.spaces.create({"name": "Album"})["id"]
    for name in names:
        owner.daemon.records.put(
            space, "creator", creator(name, f"https://youtube.example/@{name}"), "person"
        )
    made = typed("ShareAnswer", owner.post(f"/people/projects/{space}/share", {"name": "Olga"}))
    return space, made["share_id"]


def join_by_bundles(owner: Person, guest: Person, share: str) -> None:
    """Invite, import, accept and the owner's signed card, with every envelope carried as a file."""
    made = owner.post("/people/invites", {"share_id": share, "role": "contributor"})
    offer = typed("OfferItem", guest.post("/people/offers/import", {"envelope": made["envelope"]}))
    assert offer["state"] == "invited"
    guest.post(f"/people/offers/{made['invite_id']}/accept", {"name": "Ada"})
    carry(guest, owner)
    [card] = owner.cards()
    owner.post(f"/decisions/{card['id']}", {"verdict": "approve"})
    carry(owner, guest)
    assert members.my_state(guest.store, share, guest.fp) == "active"


SMALL = 3000  # a bundle file's bound when a test splits one


def parts(src: Person, monkeypatch: pytest.MonkeyPatch, to: str, *, again: bool = False) -> list[Any]:
    """Every part of what waits for ``to`` (with ``again``, of what was handed over too), each bundle
    file held to SMALL bytes: one call after another while the answer says more waits."""
    monkeypatch.setattr(outbox, "BUNDLE_MAX_BYTES", SMALL)
    try:
        got: list[Any] = []
        while not got or got[-1]["more"]:
            assert len(got) < 50, got
            body: dict[str, Any] = {"to_fp": to, "again": again}
            got.append(typed("BundleAnswer", src.post("/people/bundles/export", body)))
            assert got[-1]["envelopes"] > 0 and len(unb64(got[-1]["bundle_b64"])) <= SMALL
    finally:
        monkeypatch.undo()
    return got


def late_record(member: Person, share: str, name: str = "Late") -> Envelope:
    """A record signed by ``member``, in its stream's next place, made by hand (its own writes no longer
    leave its copy once it is out)."""
    body: dict[str, object] = {
        "kind": "creator",
        "key": f"https://youtube.example/@{name}",
        "body": creator(name, f"https://youtube.example/@{name}"),
    }
    seq = log.next_seq(member.store, share, member.fp)
    return envelope.make(member.keys, type="record", share_id=share, seq=seq, body=body)


# --- 1: over the overlay ---------------------------------------------------------------------------------


def test_two_people_share_a_project_over_the_overlay_and_a_removed_member_is_refused(
    people: Callable[..., Person],
) -> None:
    olga, ada = people("olga"), people("ada")
    assert olga.host is not None and ada.host is not None
    space, share = shared(olga, "Lumen")
    time.sleep(0.2)
    assert olga.host.bound is None  # shared with nobody yet: her listener stays down

    made = typed("InviteAnswer", olga.post("/people/invites", {"share_id": share, "role": "contributor"}))
    assert made["envelope"]["body"]["reach"] == f"127.0.0.1:{olga.port}"
    until(lambda: olga.host is not None and olga.host.bound)  # an invitation out: she listens
    offer = typed("OfferItem", ada.post("/people/offers/import", {"envelope": made["envelope"]}))
    assert offer["state"] == "invited" and offer["owner_code"] == olga.get("/people/self")["code"]
    accepted = ada.post(f"/people/offers/{made['invite_id']}/accept", {"name": "Ada"})
    assert typed("OkAnswer", accepted) == {"ok": True}

    # Ada's yes reaches Olga over the overlay, and Olga is asked, with Ada's code to read aloud.
    [card] = until(olga.cards)
    me = typed("SelfView", ada.get("/people/self"))
    assert me["code"] in card["label"] and "Ada" in card["label"] and me["name"] == ""
    assert ada.outbox_states() == ["delivered"]
    until(lambda: ada.host is not None and ada.host.bound)  # a yes waiting for its welcome: she listens
    olga.post(f"/decisions/{card['id']}", {"verdict": "approve"})

    # The welcome and the history reach Ada over the overlay: her own copy, Olga's record in it.
    until(lambda: members.my_state(ada.store, share, ada.fp) == "active")
    ada_space = ada.space_of(share)
    until(lambda: ("Lumen", olga.fp) in ada.creators(ada_space))
    assert typed("SelfView", ada.get("/people/self"))["name"] == "Ada"

    # Records both ways, each as its author signed it.
    ada.daemon.records.put(
        ada_space, "creator", creator("Ada's find", "https://youtube.example/@ada"), "person"
    )
    until(lambda: ("Ada's find", ada.fp) in olga.creators(space))
    olga.daemon.records.put(space, "creator", creator("Second", "https://youtube.example/@two"), "person")
    until(lambda: ("Second", olga.fp) in ada.creators(ada_space))
    until(lambda: set(olga.outbox_states()) == {"delivered"} and set(ada.outbox_states()) == {"delivered"})
    listed = typed("MembersAnswer", olga.get(f"/people/projects/{share}/members"))
    assert {(typed("MemberItem", m)["name"], m["state"]) for m in listed["members"]} == {
        ("Olga", "active"),
        ("Ada", "active"),
    }

    # Olga removes Ada and is told, in counts, what Ada already holds; the removal reaches Ada.
    holds = olga.store.query(
        "SELECT COUNT(*) AS n FROM people_outbox WHERE to_fp = ? AND type = 'record' AND state = 'delivered'",
        (ada.fp,),
    )[0]["n"]
    removed = typed("RemoveAnswer", olga.delete(f"/people/projects/{share}/members/{ada.fp}"))
    assert removed["holds"] == {"records": holds, "files": 0, "reports": 0} and holds >= 2
    until(lambda: members.my_state(ada.store, share, ada.fp) == "removed")
    ada.daemon.records.put(ada_space, "creator", creator("Stays", "https://youtube.example/@s"), "person")
    assert outbox.pending(ada.store) == []  # her own writes stay in her copy now

    # A later envelope from Ada is refused at Olga's door, and nothing of it lands.
    olga.post("/people/invites", {"share_id": share, "role": "viewer", "days": 1})  # Olga listens again
    until(lambda: olga.host is not None and olga.host.bound)
    late = late_record(ada, share)
    got = call(f"http://127.0.0.1:{olga.port}", "POST", delivery.INBOX_PATH, dict(late))
    assert got.status == 403 and typed("Refusal", got.body)["error"] == "unknown_member"
    assert "Late" not in {name for name, _ in olga.creators(space)}
    assert not olga.store.query("SELECT 1 FROM people_log WHERE envelope_id = ?", (late["id"],))


# --- 2: by bundle files only ------------------------------------------------------------------------------


def test_the_same_flow_by_bundle_files_only_across_two_data_folders(
    people: Callable[..., Person], monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada = people("olga", overlay=False), people("ada", overlay=False)
    names = [f"c{i}" for i in range(6)]
    space, share = shared(olga, *names)
    made = olga.post("/people/invites", {"share_id": share, "role": "contributor", "days": 2})
    assert "reach" not in made["envelope"]["body"]  # no overlay: bundles only

    # The invitation travels as a bundle file too; reading it keeps an offer and does nothing else.
    file = olga.root / "invite.bundle"
    file.write_bytes(bundle.export([made["envelope"]]))
    got = typed("BundleAnswer", ada.post("/people/bundles/import", {"bundle_b64": b64(file.read_bytes())}))
    assert (got["envelopes"], got["skipped"], got["refused"]) == (1, 0, [])
    [offer] = typed("OffersAnswer", ada.get("/people/offers"))["items"]
    assert typed("OfferItem", offer)["state"] == "invited" and offer["project_name"] == "Album"
    assert ada.daemon.spaces.list() == []
    ada.post(f"/people/offers/{made['invite_id']}/accept", {"name": "Ada"})
    assert ada.outbox_states() == ["waiting"]  # never tried: it waits for a bundle, not unreachable
    carry(ada, olga)
    [card] = olga.cards()
    olga.post(f"/decisions/{card['id']}", {"verdict": "approve"})

    # The history is larger than one bundle file here: it is split, and each call takes the next part.
    welcome = parts(olga, monkeypatch, ada.fp)
    assert len(welcome) >= 2 and welcome[-1]["more"] is False
    assert sum(p["envelopes"] for p in welcome) == len(names) + 2  # her welcome, the history, the roster
    for part in welcome:  # read in order, each as its own file
        got = typed("BundleAnswer", ada.post("/people/bundles/import", {"bundle_b64": part["bundle_b64"]}))
        assert got["refused"] == []
    assert members.my_state(ada.store, share, ada.fp) == "active"
    ada_space = ada.space_of(share)
    assert {name for name, _ in ada.creators(ada_space)} == set(names)
    nothing = typed("BundleAnswer", olga.post("/people/bundles/export", {"to_fp": ada.fp}))
    assert nothing["envelopes"] == 0 and nothing["more"] is False  # nothing waits now

    # Records both ways; a file read twice adds nothing.
    ada.daemon.records.put(
        ada_space, "creator", creator("Ada's find", "https://youtube.example/@ada"), "person"
    )
    sent, got = carry(ada, olga)
    assert sent["envelopes"] == 1 and got["skipped"] == 0
    assert ("Ada's find", ada.fp) in olga.creators(space)
    twice = olga.post("/people/bundles/import", {"bundle_b64": sent["bundle_b64"]})
    assert (twice["envelopes"], twice["skipped"], twice["refused"]) == (1, 1, [])
    olga.daemon.records.put(space, "creator", creator("Second", "https://youtube.example/@two"), "person")
    carry(olga, ada)
    assert ("Second", olga.fp) in ada.creators(ada_space)

    # A lost bundle is made again, in parts like the first: what was handed over goes again (a second
    # call with `again` takes the next part, not the first again), and the far side skips it all.
    handed = olga.store.query(
        "SELECT COUNT(*) AS n FROM people_outbox WHERE to_fp = ? AND state = 'delivered'", (ada.fp,)
    )[0]["n"]
    lost = parts(olga, monkeypatch, ada.fp, again=True)
    assert len(lost) > 1 and sum(p["envelopes"] for p in lost) == handed
    for part in lost:
        got = ada.post("/people/bundles/import", {"bundle_b64": part["bundle_b64"]})
        assert got["skipped"] == part["envelopes"] and got["refused"] == []

    # Removal: the counts of what Ada holds, every record handed over in a bundle among them.
    removed = typed("RemoveAnswer", olga.delete(f"/people/projects/{share}/members/{ada.fp}"))
    assert removed["holds"]["records"] == len(names) + 1
    carry(olga, ada)
    assert members.my_state(ada.store, share, ada.fp) == "removed"
    lost = olga.post("/people/bundles/export", {"to_fp": ada.fp, "again": True})
    assert [e["type"] for e in bundle.import_(unb64(lost["bundle_b64"]))] == ["remove"]  # nothing else

    # A later envelope from Ada, in a bundle, is refused and listed; nothing of it lands.
    late = late_record(ada, share)
    got = typed(
        "BundleAnswer", olga.post("/people/bundles/import", {"bundle_b64": b64(bundle.export([late]))})
    )
    assert [typed("Refusal", r)["error"] for r in got["refused"]] == ["unknown_member"]
    assert "Late" not in {name for name, _ in olga.creators(space)}


# --- 3: the inbox -------------------------------------------------------------------------------------------


def test_the_inbox_needs_no_device_token_or_grant_only_a_members_signature(
    people: Callable[..., Person],
) -> None:
    olga, ada = people("olga"), people("ada", overlay=False)
    assert olga.host is not None
    space, share = shared(olga)
    join_by_bundles(olga, ada, share)
    olga.post("/people/invites", {"share_id": share, "role": "viewer"})  # an invitation out: she listens
    until(lambda: olga.host is not None and olga.host.bound)
    assert olga.host.registry.rows() == []  # no device paired, so no device token or grant exists
    inbox = f"http://127.0.0.1:{olga.port}"

    ada.daemon.records.put(
        ada.space_of(share), "creator", creator("Ada", "https://youtube.example/@a"), "person"
    )
    [(_, env)] = outbox.pending(ada.store)
    got = call(inbox, "POST", delivery.INBOX_PATH, dict(env))
    assert got.status == 200 and typed("InboxAnswer", got.body) == {"ok": True, "result": "accepted"}
    assert ("Ada", ada.fp) in olga.creators(space)
    again = call(inbox, "POST", delivery.INBOX_PATH, dict(env))
    assert again.status == 200 and again.body["result"] == "skipped"

    forged: dict[str, Any] = {**late_record(ada, share, "Forged")}
    forged["body"] = {**forged["body"], "key": "https://youtube.example/@other"}  # changed after signing
    unsigned = {k: v for k, v in late_record(ada, share, "Unsigned").items() if k != "sig"}
    stranger = envelope.make(Keys(b"\x01" * 32), type="record", share_id=share, seq=1, body=env["body"])
    for sent, status, error in (
        (forged, 400, "bad_signature"),
        (unsigned, 400, "bad_signature"),
        (dict(stranger), 403, "unknown_member"),
    ):
        got = call(inbox, "POST", delivery.INBOX_PATH, sent)
        assert (got.status, typed("Refusal", got.body)["error"]) == (status, error), got
    assert {name for name, _ in olga.creators(space)} == {"Ada"}

    # An invitation is read in the app, never pushed into one: refused, and no offer is kept.
    pushed = typed("InviteAnswer", olga.post("/people/invites", {"share_id": share, "role": "viewer"}))
    got = call(inbox, "POST", delivery.INBOX_PATH, dict(pushed["envelope"]))
    assert (got.status, got.body["error"]) == (403, "unknown_member")
    assert members.offers(olga.store) == []

    # A body over the envelope's bound is read (bounded) before the answer, so the answer reaches
    # the caller: too large.
    big = json.dumps({"pad": "x" * (ENVELOPE_MAX_BYTES + 10_000)}).encode("utf-8")
    got = call(inbox, "POST", delivery.INBOX_PATH, raw=big, timeout=30)
    assert got.status == 413 and got.body == envelope.refuse("too_large")


# --- 5: could not reach, told apart from refused ------------------------------------------------------------


def test_the_outbox_tells_could_not_reach_from_refused(people: Callable[..., Person]) -> None:
    olga, ada = people("olga"), people("ada")
    assert ada.host is not None
    ada.host.beacon = True  # her listener is up, though she shares nothing with anyone
    until(lambda: ada.host is not None and ada.host.bound)
    space, share = shared(olga)
    nobody = Keys(b"\x02" * 32)
    for fp, name, pub, reach in (
        (nobody.fingerprint, "Xu", nobody.public_b64, f"127.0.0.1:{free_port()}"),  # nothing listens there
        (ada.fp, "Ada", ada.keys.public_b64, f"127.0.0.1:{ada.port}"),
    ):
        olga.store.run(
            "INSERT INTO people_members (share_id, fp, name, pub, role, state, added, removed, reach) "
            "VALUES (?, ?, ?, ?, 'contributor', 'active', '2026-12-21T00:00:00Z', NULL, ?)",
            (share, fp, name, pub, reach),
        )
    olga.daemon.records.put(space, "creator", creator("Lumen", "https://youtube.example/@l"), "person")

    until(lambda: set(olga.outbox_states()) == {"unreachable", "refused"})
    assert olga.outbox_states(nobody.fingerprint) == ["unreachable"]
    assert olga.outbox_states(ada.fp) == ["refused"]
    kept = olga.store.query("SELECT to_fp, state, error FROM people_outbox ORDER BY to_fp")
    errors = {r["to_fp"]: (r["state"], r["error"]) for r in kept}
    assert errors[ada.fp] == ("refused", "unknown_member")  # her door's own word: she shares nothing
    assert errors[nobody.fingerprint][0] == "waiting"  # still to be sent; tried again, or by bundle
    out = olga.post("/people/bundles/export", {})
    assert out["envelopes"] == 1  # the unreachable one travels in a bundle; the refused one does not
    assert set(olga.outbox_states()) == {"delivered", "refused"}


# --- 6: the command line -----------------------------------------------------------------------------------


def test_the_command_line_runs_self_export_and_import_against_the_routes(
    people: Callable[..., Person], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    olga, ada = people("olga", overlay=False), people("ada", overlay=False)

    def run(person: Person, *argv: str) -> tuple[int, str]:
        code = cli.main(["--data", str(tmp_path / person.name), *argv], client=person.client)
        said = capsys.readouterr()
        assert TOKEN not in said.out + said.err
        return code, said.out + said.err

    code, said = run(olga, "self")
    assert code == 0 and olga.keys.code in said and olga.fp in said
    space = olga.daemon.spaces.create({"name": "Album"})["id"]
    code, said = run(olga, "share", space, "--name", "Olga")
    share = said.strip()
    assert code == 0 and share.startswith("shr_")
    invitation = tmp_path / "invite.bundle"
    code, said = run(olga, "invite", share, "--role", "viewer", "--days", "2", "--out", str(invitation))
    assert code == 0 and invitation.is_file()
    code, said = run(ada, "import", str(invitation))
    [offer] = members.offers(ada.store)
    assert code == 0 and offer["invite_id"] in said and olga.keys.code in said
    code, said = run(ada, "accept", offer["invite_id"], "--name", "Ada")
    assert code == 0
    yes = tmp_path / "yes.bundle"
    code, said = run(ada, "export", "--out", str(yes))
    assert code == 0 and "1 written" in said
    code, said = run(olga, "import", str(yes))
    assert code == 0 and "1 read" in said
    [card] = olga.cards()
    olga.post(f"/decisions/{card['id']}", {"verdict": "approve"})
    welcome = tmp_path / "welcome.bundle"
    assert run(olga, "export", "--to", ada.fp, "--out", str(welcome))[0] == 0
    assert run(ada, "import", str(welcome))[0] == 0
    assert members.my_state(ada.store, share, ada.fp) == "active"
    code, said = run(olga, "outbox")
    assert code == 0 and "delivered" in said
    code, said = run(olga, "export", "--out", str(tmp_path / "none.bundle"))
    assert code == 0 and "Nothing waits" in said

    # A refusal is said in the daemon's words, with exit 1; a forged file is refused, not read.
    forged = json.loads(invitation.read_text(encoding="utf-8"))
    forged["envelopes"][0]["body"]["project_name"] = "Something else"
    invitation.write_text(json.dumps(forged), encoding="utf-8")
    code, said = run(ada, "import", str(invitation))
    assert code == 1 and envelope.REASONS["bad_signature"] in said


def test_the_command_line_finds_the_daemon_by_its_handshake_and_never_prints_the_token(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_handshake(tmp_path, 54321, "secret-handshake-token")
    client = cli.connect(tmp_path)
    try:
        assert str(client.base_url) == "http://127.0.0.1:54321"
        assert client.headers["authorization"] == "Bearer secret-handshake-token"
        assert client.trust_env is False
    finally:
        client.close()
    assert cli.main(["--data", str(tmp_path / "elsewhere"), "self"]) == 2
    said = capsys.readouterr()
    assert "not running" in said.err and "secret" not in said.out + said.err
    # A file that is not there is the person's mistake, not the app out of reach: 1, in words (seen in
    # the built-artifact seam, where an empty export wrote no file and the import said 2).
    with httpx.Client(base_url="http://127.0.0.1:1") as idle:
        assert cli.main(["--data", str(tmp_path), "import", str(tmp_path / "none.bundle")], client=idle) == 1
    said = capsys.readouterr()
    assert "could not be used" in said.err and "none.bundle" in said.err


# --- the deliverer's bounds ---------------------------------------------------------------------------------


def test_nothing_shared_keeps_the_listener_down_and_mints_no_key(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path / "d")
    daemon.peers = PeerHost(
        tmp_path / "p",
        port=0,
        probe=lambda: Overlay("up", "127.0.0.1"),
        seal=MemorySeal(),
        admit_loopback=True,
    )
    try:
        create_app(daemon, TOKEN)
        assert delivery.deliverer_of(daemon) is not None
        assert daemon.peers.wanted() is False
        stranger = envelope.make(Keys(b"\x03" * 32), type="record", share_id="shr_0", seq=1, body={})
        knock = PeerRequest("POST", delivery.INBOX_PATH, body=dict(stranger), client="127.0.0.1")
        assert delivery.inbox(daemon, knock) == (403, envelope.refuse("unknown_member"))
        assert not (tmp_path / "d" / "people").exists()  # nobody asked for the key
    finally:
        daemon.store.close()


def test_a_daemon_without_a_data_folder_never_starts_a_deliverer(tmp_path: Path) -> None:
    daemon = Daemon.open(None)
    daemon.peers = PeerHost(
        tmp_path / "p",
        port=0,
        probe=lambda: Overlay("up", "127.0.0.1"),
        seal=MemorySeal(),
        admit_loopback=True,
    )
    try:
        create_app(daemon, TOKEN)
        assert delivery.deliverer_of(daemon) is None
        assert delivery.my_reach(daemon) is None
        assert (("POST", delivery.INBOX_PATH)) in daemon.peers.routes
    finally:
        daemon.store.close()


def test_only_an_overlay_address_is_ever_called() -> None:
    assert delivery.url_of("100.64.1.2:17491") == "http://100.64.1.2:17491"
    assert delivery.url_of("[fd7a:115c:a1e0::1]:17491") == "http://[fd7a:115c:a1e0::1]:17491"
    for refused in ("192.168.1.5:17491", "8.8.8.8:80", "example.com:17491", "100.64.1.2", "nonsense"):
        assert delivery.url_of(refused) is None, refused
    assert delivery.url_of("127.0.0.1:9") is None
    assert delivery.url_of("127.0.0.1:9", admit_loopback=True) == "http://127.0.0.1:9"
