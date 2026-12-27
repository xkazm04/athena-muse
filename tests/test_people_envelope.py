"""The people protocol's identity, envelope, parcel and bundle (ADR 0066, ADR 0070): what is signed, what
is sealed, and that nothing a stranger can make breaks the reader."""

from __future__ import annotations

import copy
import json
import logging
import random
import sqlite3
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from athena.connectors.seal import FileSeal
from athena.export import KEPT_OUT, TABLES
from athena.export import bundle as export_bundle
from athena.people import envelope, log, parcel
from athena.people.inbound import Received
from athena.people.keys import Keys, b64, load_or_mint, seal_for
from athena.people.wire import ENVELOPE_MAX_BYTES, HELD_MAX, SEQ_MAX, Envelope
from athena.store import Store
from people_kit import Side, exchange, join, people, refusals, share

__all__ = ["people"]


SHARE = "shr_0123456789abcdef"


def fresh(tmp: Path, name: str) -> Keys:
    return load_or_mint(tmp / name, seal=FileSeal(tmp / name / "people" / "sealed"))


def sign(keys: Keys, seq: int = 1, body: dict[str, object] | None = None) -> Envelope:
    return envelope.make(keys, type="record", share_id=SHARE, seq=seq, body=body or {"kind": "note"})


def sealed(keys: Keys, to: Keys, **more: Any) -> bytes:
    parts: dict[str, Any] = {
        "have": {}, "want": [], "envelopes": [], "refused": [], "pieces": [], "extra": {}, **more,
    }  # fmt: skip
    return parcel.seal(keys, to.fingerprint, to.public_b64, SHARE, **parts)


def test_fingerprint_and_code_are_deterministic_and_differ(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    again = fresh(tmp_path, "a")  # unsealed from disk, not minted again
    assert (again.fingerprint, again.code, again.public_b64) == (a.fingerprint, a.code, a.public_b64)
    assert a.fingerprint != b.fingerprint and a.code != b.code
    groups = a.code.split("-")
    assert len(groups) == 8 and all(len(g) == 2 and g.isalnum() and g.upper() == g for g in groups)
    assert len(a.fingerprint) == 64


def test_an_envelope_is_proven_by_its_authors_key_alone(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    env = sign(a)
    assert envelope.check(env, a.public_b64) is None
    wrong = envelope.check(env, b.public_b64)
    assert wrong is not None and wrong["error"] == "bad_signature" and wrong["reason"]
    for edit in (
        lambda e: e["body"].update(kind="other"),
        lambda e: e.update(share_id="shr_ffffffffffffffff"),
        lambda e: e.update(seq=9),
        lambda e: e.update(salt="0" * 32),
        lambda e: e.update(digest="0" * 64),
        lambda e: e.update(sig=b64(b"x" * 64)),
        lambda e: e.update(extra="field"),
        lambda e: e.pop("salt"),
    ):
        bent: Any = copy.deepcopy(env)
        edit(bent)
        refusal = envelope.check(bent, a.public_b64)
        assert refusal is not None and refusal["error"] == "bad_signature" and refusal["ok"] is False
    forged = copy.deepcopy(env)  # b claims to be a: its own signature, a's name
    forged["sig"] = sign(b)["sig"]
    assert envelope.check(forged, a.public_b64) is not None
    assert envelope.check("not an envelope", a.public_b64) is not None


def test_an_envelope_keeps_its_proof_without_its_words(tmp_path: Path) -> None:
    a = fresh(tmp_path, "a")
    env = sign(a, 1, {"kind": "note", "text": "the door code is 4711"})
    left = envelope.husk(env)
    assert envelope.is_husk(left) and "4711" not in envelope.dump(left)
    assert envelope.check(left, a.public_b64) is None
    left["seq"] = 2
    assert envelope.check(left, a.public_b64) is not None
    # the digest it keeps is salted, so a short text cannot be found by trying them all
    assert envelope.digest_of("0" * 32, env["body"]) != env["digest"]


def test_the_words_a_person_is_shown_name_no_mechanism() -> None:
    for text in envelope.REASONS.values():
        assert "agent" not in text.lower() and "peer" not in text.lower()


def test_an_oversize_envelope_is_refused_too_large(tmp_path: Path) -> None:
    a = fresh(tmp_path, "a")
    big = sign(a, 1, {"kind": "note", "pad": "x" * ENVELOPE_MAX_BYTES})
    refusal = envelope.check(big, a.public_b64)
    assert refusal is not None and refusal["error"] == "too_large"
    assert not envelope.fits(big["body"]) and envelope.fits(sign(a)["body"])


# --- the log ----------------------------------------------------------------------------------------------


def test_a_stream_is_numbered_from_its_own_head_and_its_digest_tells_two_copies_apart(
    tmp_path: Path,
) -> None:
    a = fresh(tmp_path, "a")
    here, there = Store(":memory:"), Store(":memory:")
    wrote = [log.write(here, a, SHARE, "record", {"n": n}) for n in range(1, 4)]
    assert [e["seq"] for e in wrote] == [1, 2, 3]
    for env in wrote[:2]:
        log.place(there, env, "applied")
    assert log.head(there, SHARE, a.fingerprint).top == 2
    assert log.ids_to(here, SHARE, a.fingerprint, 2) == log.head(there, SHARE, a.fingerprint).ids
    # the same numbers used again by a computer put back from a backup do not read as the same
    log.place(there, sign(a, 3, {"n": "other"}), "applied")
    assert log.head(there, SHARE, a.fingerprint).top == 3
    assert log.head(there, SHARE, a.fingerprint).ids != log.head(here, SHARE, a.fingerprint).ids


def test_an_envelope_ahead_of_a_gap_waits_and_only_so_many_do(tmp_path: Path) -> None:
    a = fresh(tmp_path, "a")
    store = Store(":memory:")
    with store.tx():
        for seq in range(2, HELD_MAX + 2):
            assert log.hold(store, sign(a, seq), refused=False)
        assert not log.hold(store, sign(a, HELD_MAX + 2), refused=False)
    assert log.released(store, SHARE, a.fingerprint) is None
    log.place(store, sign(a, 1), "applied")
    found = log.released(store, SHARE, a.fingerprint)
    assert found is not None and found[0]["seq"] == 2 and found[1] is False


# --- the parcel -------------------------------------------------------------------------------------------


def test_only_the_receiver_reads_a_parcel_and_only_its_sender_can_have_made_it(tmp_path: Path) -> None:
    a, b, c = (fresh(tmp_path, n) for n in "abc")
    env = sign(a, 1, {"kind": "note", "text": "the boathouse at six"})
    raw = b"RIFF tone of the boathouse"
    whole = sealed(a, b, envelopes=[env], pieces=[("ab" * 32, 0, raw)], have={a.fingerprint: (1, "0" * 16)})
    for word in (b"boathouse", SHARE.encode(), a.fingerprint.encode(), b.fingerprint.encode(), b"AP2"):
        assert word not in whole
    assert parcel.unseal(c, whole) is None
    opened = parcel.unseal(b, whole)
    assert opened is not None
    got, bytes_ = opened
    assert got["envelopes"] == [env] and bytes_ == raw
    assert parcel.proven(got, bytes_, a.public_b64)
    assert not parcel.proven(got, bytes_, c.public_b64)
    assert not parcel.proven(got, bytes_ + b"x", a.public_b64)
    # b cannot hand it on to c as if a had meant it for c
    inner = b.unseal(whole)
    assert parcel.unseal(c, seal_for(c.public_b64, inner)) is None


def test_a_bundle_is_read_whole_or_refused_in_words(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    parcels = [sealed(a, b), sealed(b, a)]
    raw = parcel.bundle(parcels)
    assert parcel.unbundle(raw) == parcels
    for junk in (b"", b"{", b"\xff", raw[:-1], raw + b"\0\0\0\0", raw + b"\xff\xff\xff\xffx"):
        with pytest.raises(parcel.BundleError, match="bundle"):
            parcel.unbundle(junk)
    invitation = envelope.make(a, type="invite", share_id=SHARE, seq=0, body={"invite_id": "inv_x"})
    assert parcel.read_invitation(parcel.invitation_file(invitation)) == invitation
    for junk in (b"", b"[]", b"\xff", b'{"type":"accept"}'):
        assert parcel.read_invitation(junk) is None


# --- what broken or hostile input does: nothing -------------------------------------------------------------


ODD: tuple[Any, ...] = (
    None, True, -1, 0, 1, 2**80, 1.5, "", "x", "\ud800", "é" * 300, [], [[]], {}, {"a": {}}, SEQ_MAX + 1,
    "0" * 64, [["0" * 64, 0]], [["0" * 64, -1, 5]], {"0" * 64: [1, "0" * 16]},
)  # fmt: skip


def bent(value: Any, dice: random.Random) -> Any:
    """``value`` with one thing in it changed, dropped or added, somewhere."""
    out = copy.deepcopy(value)
    at, steps = out, dice.randrange(4)
    while steps and isinstance(at, (dict, list)) and at:
        key = dice.choice(list(at)) if isinstance(at, dict) else dice.randrange(len(at))
        if not isinstance(at[key], (dict, list)) or not at[key]:
            break
        at, steps = at[key], steps - 1
    if isinstance(at, dict):
        key = dice.choice([*at, "extra"])
        if dice.random() < 0.2:
            at.pop(key, None)
        else:
            at[key] = dice.choice(ODD)
    elif isinstance(at, list):
        at.insert(dice.randrange(len(at) + 1), dice.choice(ODD))
    return out


def test_no_mutated_envelope_raises_or_passes_as_another(tmp_path: Path) -> None:
    a = fresh(tmp_path, "a")
    env = sign(a, 3, {"kind": "note", "body": {"title": "T", "files": ["sha256:" + "0" * 64]}})
    dice = random.Random(7)
    for _ in range(10_000):
        odd = bent(env, dice)
        if envelope.check(odd, a.public_b64) is None:
            assert odd in (env, envelope.husk(env)), odd
    deep: Any = {}
    for _ in range(5000):
        deep = {"a": deep}
    assert envelope.check({**env, "body": deep}, a.public_b64) is not None


def test_no_mutated_parcel_raises_or_changes_who_is_in(people: Callable[..., list[Side]]) -> None:
    """Bent inside, then signed again by a member who means harm: the door must answer every one."""
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    olga.note(s, "Plan", "keep this")
    ada.note(s, "Mine", "word", key="mine")
    ada.file(s, "a.txt", b"abc")
    going = ada.says(s, olga)
    assert going is not None
    opened = parcel.unseal(olga.keys, going.sealed)
    assert opened is not None
    whole, raw = opened
    dice = random.Random(11)
    who = "SELECT fp, name, role, state FROM people_members ORDER BY fp"
    before = [tuple(m) for m in olga.store.query(who)]
    note = {"kind": "note", "key": "k", "clock": 1, "by": "person", "body": {"title": "k", "text": "k"}}
    kinds = ("record", "file", "gone", "report", "project", "welcome", "remove")
    read = placed = 0
    for n in range(3000):
        odd = {k: v for k, v in bent(dict(whole), dice).items() if k != "sig"}
        try:
            if n % 3 == 0:  # an envelope she signed herself, saying anything
                kind = dice.choice(kinds)
                body = bent(note, dice)
                odd = dict(whole) | {
                    "envelopes": [envelope.make(ada.keys, type=kind, share_id=s, seq=1, body=body)]
                }
                odd.pop("sig")
            odd["sig"] = ada.keys.sign(envelope.canonical(odd))
            text = envelope.canonical(odd)
        except (ValueError, TypeError):
            continue
        inside = b"AP2\n" + len(text).to_bytes(4, "big") + text + raw
        with olga.store.tx() as db:
            db.execute("SAVEPOINT try")
            got = olga.hears(seal_for(olga.keys.public_b64, inside))
            if isinstance(got, Received):
                read, placed = read + 1, placed + got.placed
            assert [tuple(m) for m in olga.store.query(who)] == before
            db.execute("ROLLBACK TO try")
        if n % 100 == 0:
            assert olga.hears(going.sealed[: dice.randrange(len(going.sealed))]) is None
    assert read > 1000 and placed > 1000  # it went through the door, not past it
    assert refusals(exchange(ada, olga, s)) == []  # and the real one still lands
    assert olga.holds(s) == ada.holds(s)


# --- the key ----------------------------------------------------------------------------------------------


def test_the_private_key_never_leaves(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    data = tmp_path / "data"
    seal = FileSeal(data / "people" / "sealed")
    keys = load_or_mint(data, seal=seal)
    held = seal.unseal("people.signing")
    assert held
    store = Store(data / "athena.db")
    env = log.write(store, keys, SHARE, "record", {"kind": "note"})
    envelope.check(env, keys.public_b64)
    shown = [repr(keys), keys.code, keys.fingerprint, keys.public_b64, json.dumps(env), caplog.text]
    db = sqlite3.connect(data / "athena.db")
    db.row_factory = sqlite3.Row
    dump = json.dumps(export_bundle(db))
    for text in [*shown, dump, parcel.bundle([sealed(keys, keys, envelopes=[env])]).decode("latin-1")]:
        assert held not in text
    assert not any(hasattr(keys, n) for n in ("seed", "private", "secret", "signing_key"))
    assert vars(keys).keys() <= {"public_b64", "fingerprint", "_Keys__key"}
    kept_out = {"people_log", "people_links", "people_invites", "people_offers"}
    assert not kept_out & set(TABLES) and kept_out <= set(KEPT_OUT)
    assert not kept_out & set(json.loads(dump)["data"])
