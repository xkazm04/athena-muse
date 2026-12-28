"""Sharing a project between people through the daemon's own doors (ADR 0066): the loopback routes, the
overlay inbox and its deliverer, bundle files across two data folders, and the command line. Each person is
a whole daemon (``people_net_kit.py``), and what is direct travels over real sockets."""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest

from athena.app import Daemon
from athena.connectors.seal import MemorySeal
from athena.peer.client import call
from athena.peer.listener import PeerHost, PeerRequest
from athena.peer.overlay import Overlay
from athena.people import cli, delivery, envelope, inbound, links, members, parcel, roster, streams, sync
from athena.people.keys import Keys, b64, seal_for, unb64
from athena.server import create_app, write_handshake
from people_net_kit import (
    TOKEN,
    Person,
    carry,
    free_port,
    join_by_bundles,
    people,
    shared,
    typed,
    until,
)
from records_kit import creator

__all__ = ["people"]


def knock(at: Person, body: dict[str, Any]) -> Any:
    return call(f"http://127.0.0.1:{at.port}", "POST", delivery.INBOX_PATH, body, max_answer=8_000_000)


# --- 1: over the overlay ----------------------------------------------------------------------------


def test_two_people_share_a_project_over_the_overlay_and_a_removed_member_is_told_and_heard_no_more(
    people: Callable[..., Person],
) -> None:
    olga, ada = people("olga"), people("ada")
    assert olga.host is not None and ada.host is not None
    space, share = shared(olga, "Lumen")
    time.sleep(0.2)
    assert olga.host.bound is None  # shared with nobody yet: her listener stays down

    made = typed("InviteAnswer", olga.post("/people/invites", {"share_id": share, "role": "contributor"}))
    assert made["envelope"]["body"]["reach"] == f"127.0.0.1:{olga.port}"
    [open_one] = typed("InvitesAnswer", olga.get("/people/invites"))["items"]
    assert typed("InviteItem", open_one)["invite_id"] == made["invite_id"]
    until(lambda: olga.host is not None and olga.host.bound)  # an invitation out: she listens
    offer = typed("OfferItem", ada.post("/people/offers/import", {"envelope": made["envelope"]}))
    assert offer["state"] == "invited" and offer["owner_code"] == olga.get("/people/self")["code"]
    accepted = ada.post(f"/people/offers/{made['invite_id']}/accept", {"name": "Ada"})
    assert typed("OkAnswer", accepted) == {"ok": True}

    # Ada's yes reaches Olga over the overlay, and Olga is asked, with Ada's code to read aloud.
    [card] = until(olga.cards)
    me = typed("SelfView", ada.get("/people/self"))
    assert me["code"] in card["label"] and "Ada" in card["label"] and me["name"] == ""
    assert olga.get("/people/invites")["items"] == []
    until(lambda: ada.host is not None and ada.host.bound)  # a yes waiting for its answer: she listens
    olga.post(f"/decisions/{card['id']}", {"verdict": "approve"})

    # The welcome and the history reach Ada over the overlay: her own copy, Olga's record in it.
    until(lambda: roster.my_state(ada.store, share, ada.fp) == "active")
    ada_space = ada.space_of(share)
    until(lambda: ("Lumen", olga.fp) in ada.creators(ada_space))
    assert typed("SelfView", ada.get("/people/self"))["name"] == "Ada"

    # An event, an answer, a file and a request, each through the person's own routes.
    dinner = {"title": "Dinner", "starts_at": "2027-05-01", "status": "planned"}
    olga.post(f"/spaces/{space}/records", {"kind": "event", "body": dinner, "key": "dinner"})
    seen = until(lambda: ada.get(f"/spaces/{ada_space}/records?kind=event")["records"])
    answer = {"event_key": seen[0]["key"], "answer": "yes"}
    ada.post(f"/spaces/{ada_space}/records", {"kind": "rsvp", "body": answer})
    ada.post(f"/people/projects/{share}/requests", {"text": "Shall I bring a cake?"})
    staged = ada.daemon.files.incoming(ada_space) / "cake.txt"
    staged.write_bytes(b"flour, eggs" * 1000)
    ada.daemon.files.ingest(ada_space, staged, "cake.txt", "made here")
    until(lambda: olga.get(f"/spaces/{space}/records?kind=rsvp")["records"])
    [asked] = until(lambda: olga.get(f"/spaces/{space}/records?kind=request")["records"])
    assert asked["by"] == "member" and asked["body"]["what"] == "Shall I bring a cake?"
    [cake] = until(lambda: olga.daemon.files.list(space))
    assert olga.daemon.files.path(cake).read_bytes() == b"flour, eggs" * 1000
    until(lambda: olga.standing(share)["Ada"]["state"] == "up_to_date")
    until(lambda: ada.standing(share)["Olga"]["state"] == "up_to_date")
    assert "last_heard" in olga.standing(share)["Ada"]

    # Ada takes the event off, and the file: both go from Olga's copy.
    ada.delete(f"/records/{seen[0]['id']}")
    ada.delete(f"/spaces/{ada_space}/files/{ada.daemon.files.list(ada_space)[0]['id']}")
    until(lambda: not olga.get(f"/spaces/{space}/records?kind=event")["records"])
    until(lambda: not olga.daemon.files.list(space))

    listed = typed("MembersAnswer", olga.get(f"/people/projects/{share}/members"))
    assert {(typed("MemberItem", m)["name"], m["state"]) for m in listed["members"]} == {
        ("Olga", "active"),
        ("Ada", "active"),
    }
    assert typed("ReceivedReports", ada.get(f"/people/projects/{share}/reports")) == {"items": []}

    # Olga removes Ada and is told, in counts, what Ada already holds; the removal reaches Ada.
    removed = typed("RemoveAnswer", olga.delete(f"/people/projects/{share}/members/{ada.fp}"))
    assert removed["holds"] == {"records": 1, "files": 0, "reports": 0}
    until(lambda: roster.my_state(ada.store, share, ada.fp) == "removed")
    ada.daemon.records.put(ada_space, "creator", creator("Stays", "https://youtube.example/@s"), "person")
    time.sleep(0.3)
    assert "Stays" not in {name for name, _ in olga.creators(space)}
    assert [p["state"] for p in ada.get("/people/projects")["items"]] == ["removed"]


# --- 2: by bundle files only --------------------------------------------------------------------------


def test_the_same_flow_by_bundle_files_only_across_two_data_folders(
    people: Callable[..., Person], monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada = people("olga", overlay=False), people("ada", overlay=False)
    names = [f"c{i}" for i in range(30)]
    space, share = shared(olga, *names)
    made = olga.post("/people/invites", {"share_id": share, "role": "contributor", "days": 2})
    assert "reach" not in made["envelope"]["body"]  # no overlay: bundles only
    ada.post("/people/offers/import", {"envelope": made["envelope"]})
    [offer] = typed("OffersAnswer", ada.get("/people/offers"))["items"]
    assert typed("OfferItem", offer)["state"] == "invited" and offer["project_name"] == "Album"
    assert ada.daemon.spaces.list() == []
    ada.post(f"/people/offers/{made['invite_id']}/accept", {"name": "Ada"})
    carry(ada, olga)
    [card] = olga.cards()
    olga.post(f"/decisions/{card['id']}", {"verdict": "approve"})
    assert olga.standing(share)["Ada"]["state"] == "waiting"

    # The history is larger than one bundle file here: each call takes the next part.
    monkeypatch.setattr(sync.export, "__kwdefaults__", {"reach": None, "limit": 9000})
    welcome: list[Any] = []
    while not welcome or welcome[-1]["more"]:
        welcome.append(typed("BundleAnswer", olga.post("/people/bundles/export", {"to_fp": ada.fp})))
        assert len(welcome) < 20 and len(unb64(welcome[-1]["bundle_b64"])) <= 9000
    monkeypatch.undo()
    assert len(welcome) >= 2 and olga.standing(share)["Ada"]["state"] == "handed_over"
    for part in welcome:  # read in order, each as its own file
        got = typed("BundleAnswer", ada.post("/people/bundles/import", {"bundle_b64": part["bundle_b64"]}))
        assert got["refused"] == []
    assert roster.my_state(ada.store, share, ada.fp) == "active"
    ada_space = ada.space_of(share)
    assert {name for name, _ in ada.creators(ada_space)} == set(names)
    nothing = typed("BundleAnswer", olga.post("/people/bundles/export", {"to_fp": ada.fp}))
    assert "bundle_b64" not in nothing and nothing["envelopes"] == 0

    # Records both ways; a file read twice adds nothing.
    ada.daemon.records.put(
        ada_space, "creator", creator("Ada's find", "https://youtube.example/@ada"), "person"
    )
    sent, got = carry(ada, olga)
    assert sent["envelopes"] == got["envelopes"] == 1 and got["skipped"] == 0
    assert ("Ada's find", ada.fp) in olga.creators(space)
    twice = olga.post("/people/bundles/import", {"bundle_b64": sent["bundle_b64"]})
    assert (twice["envelopes"], twice["skipped"], twice["refused"]) == (0, 1, [])
    assert olga.standing(share)["Ada"]["state"] == "up_to_date"  # her bundle said what she has

    # A lost bundle is made again, from what she last said she has.
    olga.daemon.records.put(space, "creator", creator("Second", "https://youtube.example/@two"), "person")
    assert olga.post("/people/bundles/export")["envelopes"] == 1
    lost = olga.post("/people/bundles/export", {"to_fp": ada.fp, "again": True})
    assert lost["envelopes"] == 2  # the record, and the word that lets her in
    ada.post("/people/bundles/import", {"bundle_b64": lost["bundle_b64"]})
    assert ("Second", olga.fp) in ada.creators(ada_space)

    # Removal: the counts of what Ada holds, every record handed over in a bundle among them.
    removed = typed("RemoveAnswer", olga.delete(f"/people/projects/{share}/members/{ada.fp}"))
    assert removed["holds"]["records"] == len(names) + 1
    ada.daemon.records.put(ada_space, "creator", creator("Late", "https://youtube.example/@l"), "person")
    _, late = carry(ada, olga)
    assert late["envelopes"] == 0 and "Late" not in {name for name, _ in olga.creators(space)}
    carry(olga, ada)
    assert roster.my_state(ada.store, share, ada.fp) == "removed"
    assert "bundle_b64" not in olga.post("/people/bundles/export", {})

    # What is not a bundle, or not for this computer, is said in words.
    for raw, words in ((b"zip", "not a bundle"), (parcel.bundle([b"x" * 80]), "Nothing in this bundle")):
        answer = ada.client.post("/people/bundles/import", json={"bundle_b64": b64(raw)})
        assert answer.status_code == 400 and words in answer.text


def test_a_file_has_nothing_to_carry_once_the_overlay_brought_it(people: Callable[..., Person]) -> None:
    olga, ada = people("olga"), people("ada")
    _, share = shared(olga)
    made = olga.post("/people/invites", {"share_id": share, "role": "contributor"})
    ada.post("/people/offers/import", {"envelope": made["envelope"]})
    ada.post(f"/people/offers/{made['invite_id']}/accept", {"name": "Ada"})
    [card] = until(olga.cards)
    until(lambda: links.link(ada.store, share, olga.fp).accept_out)
    late = typed("BundleAnswer", ada.post("/people/bundles/export"))
    assert "bundle_b64" not in late and late["envelopes"] == 0  # "Nothing waits to be sent.", and it is so
    olga.post(f"/decisions/{card['id']}", {"verdict": "approve"})
    until(lambda: roster.my_state(ada.store, share, ada.fp) == "active")


def test_a_join_by_files_goes_by_files_on_a_slow_computer(
    people: Callable[..., Person], monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada = people("olga"), people("ada")
    real = sync.export

    def slow(*args: Any, **kw: Any) -> sync.Bundle:
        time.sleep(0.5)  # time enough for a deliverer to bring it first
        return real(*args, **kw)

    monkeypatch.setattr(sync, "export", slow)
    _, share = shared(olga)
    join_by_bundles(olga, ada, share)


# --- 3: the inbox -------------------------------------------------------------------------------------


def test_the_inbox_needs_no_device_token_or_grant_only_a_parcel_someone_in_can_have_made(
    people: Callable[..., Person],
) -> None:
    olga, ada = people("olga"), people("ada", overlay=False)
    assert olga.host is not None
    space, share = shared(olga)
    join_by_bundles(olga, ada, share)
    olga.post("/people/invites", {"share_id": share, "role": "viewer"})  # an invitation out: she listens
    until(lambda: olga.host is not None and olga.host.bound)
    assert olga.host.registry.rows() == []  # no device paired, so no device token or grant exists

    def going() -> bytes:
        streams.publish_all(ada.daemon)
        made = sync.compose(ada.daemon, share, olga.fp, 1_000_000, straight=True)
        assert made is not None
        return made.sealed

    ada.daemon.records.put(
        ada.space_of(share), "creator", creator("Ada", "https://youtube.example/@a"), "person"
    )
    got = knock(olga, {"parcel": b64(going())})
    assert got.status == 200 and typed("InboxAnswer", got.body)["ok"] is True
    assert ("Ada", ada.fp) in olga.creators(space)
    back = inbound.receive(ada.daemon, unb64(got.body["parcel"]))  # and her answer came with it
    assert isinstance(back, inbound.Received)
    assert ada.standing(share)["Olga"]["state"] == "up_to_date"

    stranger = Keys(b"\x01" * 32)
    parts: dict[str, Any] = {"have": {}, "want": [], "envelopes": [], "refused": [], "pieces": []}
    from_stranger = parcel.seal(stranger, olga.fp, olga.keys.public_b64, share, **parts, extra={})
    in_her_name = parcel.unseal(olga.keys, going())
    assert in_her_name is not None
    forged = envelope.canonical({**in_her_name[0], "sig": stranger.sign(b"x")})
    again = seal_for(olga.keys.public_b64, b"AP2\n" + len(forged).to_bytes(4, "big") + forged)
    for body, status, error in (
        ({"parcel": b64(from_stranger)}, 403, "unknown_member"),
        ({"parcel": b64(again)}, 400, "bad_signature"),
        ({"parcel": b64(b"x" * 200)}, 403, "unknown_member"),
        ({"parcel": 7}, 400, "bad_signature"),
        ({}, 400, "bad_signature"),
    ):
        got = knock(olga, body)
        assert (got.status, typed("Refusal", got.body)["error"]) == (status, error), got

    # A body over the bound is read (bounded) before the answer, so the answer reaches the caller.
    big = json.dumps({"parcel": "x" * (delivery.BODY_MAX_BYTES + 10_000)}).encode("utf-8")
    got = call(f"http://127.0.0.1:{olga.port}", "POST", delivery.INBOX_PATH, raw=big, timeout=30)
    assert got.status == 413 and got.body == envelope.refuse("too_large")


# --- 5: could not reach, told apart from refused --------------------------------------------------------


def test_the_status_tells_could_not_reach_from_refused(people: Callable[..., Person]) -> None:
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

    until(lambda: olga.standing(share)["Xu"]["state"] == "unreachable")
    until(lambda: olga.standing(share)["Ada"]["state"] == "refused")
    assert olga.standing(share)["Ada"]["why"] == "unknown_member"  # her door's own word
    out = olga.post("/people/bundles/export", {"to_fp": nobody.fingerprint})
    assert out["envelopes"] >= 1  # who cannot be reached is still given a bundle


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
    invitation = tmp_path / "invite.txt"
    code, said = run(olga, "invite", share, "--days", "2", "--out", str(invitation))
    assert code == 0 and invitation.is_file()
    assert "inv_" in run(olga, "invites")[1]
    code, said = run(ada, "import", str(invitation))
    [offer] = members.offers(ada.store, ada.fp)
    assert code == 0 and offer["invite_id"] in said and olga.keys.code in said
    code, said = run(ada, "accept", offer["invite_id"], "--name", "Ada")
    assert code == 0
    yes, welcome, news = (tmp_path / f"{n}.bundle" for n in ("yes", "welcome", "news"))
    code, said = run(ada, "export", "--out", str(yes))
    assert code == 0 and str(yes) in said
    assert run(olga, "import", str(yes))[0] == 0
    [card] = olga.cards()
    olga.post(f"/decisions/{card['id']}", {"verdict": "approve"})
    assert run(olga, "event", space, "Dinner", "2027-05-01", "--place", "The boathouse")[0] == 0
    assert run(olga, "export", "--to", ada.fp, "--out", str(welcome))[0] == 0
    code, said = run(ada, "import", str(welcome))
    assert code == 0 and "0 refused" in said
    assert roster.my_state(ada.store, share, ada.fp) == "active"

    here = ada.space_of(share)
    code, said = run(ada, "list", here, "--kind", "event")
    assert code == 0 and "The boathouse" in said
    key = said.split("[", 1)[1].split("]")[0]
    assert run(ada, "rsvp", here, key, "yes")[0] == 0
    assert run(ada, "note", here, "Cake", "I bring one")[0] == 0
    assert run(ada, "ask", share, "Is there a fridge?")[0] == 0
    code, said = run(ada, "status")
    assert code == 0 and "Album (Olga's, you are active)" in said and "Olga (contributor)" in said
    assert run(ada, "export", "--out", str(news))[0] == 0 and run(olga, "import", str(news))[0] == 0
    code, said = run(olga, "list", space)
    for words in ("answer: yes", "I bring one", "Is there a fridge?"):
        assert words in said
    dinner = next(line for line in said.splitlines() if " event " in line).split()[0]
    assert run(olga, "delete", dinner)[0] == 0
    assert "up to date" not in run(olga, "status")[1]
    assert run(olga, "export", "--out", str(news))[0] == 0 and run(ada, "import", str(news))[0] == 0
    assert run(ada, "list", here, "--kind", "event")[1].strip() == "No records."
    code, said = run(olga, "export", "--out", str(tmp_path / "none.bundle"))
    assert code == 0 and "Nothing waits" in said and not (tmp_path / "none.bundle").exists()
    assert "No reports" in run(ada, "reports", share)[1]
    assert ada.fp in run(olga, "members", share)[1]
    assert run(ada, "leave", share)[0] == 0

    # A refusal is said in the daemon's words, with exit 1; a forged file is refused, not read.
    forged = json.loads(invitation.read_text(encoding="utf-8"))
    forged["body"]["project_name"] = "Something else"
    invitation.write_text(json.dumps(forged), encoding="utf-8")
    code, said = run(ada, "import", str(invitation))
    assert code == 1 and envelope.REASONS["bad_signature"] in said
    invitation.write_bytes(b"a letter")
    code, said = run(ada, "import", str(invitation))
    assert code == 1 and "not a bundle or an invitation" in said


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
        request = PeerRequest("POST", delivery.INBOX_PATH, body={"parcel": "AAAA"}, client="127.0.0.1")
        assert delivery.inbox(daemon, request) == (403, envelope.refuse("unknown_member"))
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
