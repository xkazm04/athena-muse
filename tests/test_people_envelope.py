"""The people protocol's identity and envelope (ADR 0066): keys, signatures, outbox, bundles."""

from __future__ import annotations

import copy
import json
import logging
import sqlite3
from pathlib import Path

import pytest

from athena.connectors.seal import FileSeal
from athena.export import KEPT_OUT, TABLES
from athena.export import bundle as export_bundle
from athena.people import bundle, envelope, log, outbox
from athena.people.keys import Keys, b64, load_or_mint
from athena.people.wire import ENVELOPE_MAX_BYTES, Envelope
from athena.store import Store

SHARE = "shr_0123456789abcdef"


def fresh(tmp: Path, name: str) -> Keys:
    return load_or_mint(tmp / name, seal=FileSeal(tmp / name / "people" / "sealed"))


def sign(keys: Keys, seq: int = 1, body: dict[str, object] | None = None) -> Envelope:
    return envelope.make(keys, type="record", share_id=SHARE, seq=seq, body=body or {"kind": "note"})


def test_fingerprint_and_code_are_deterministic_and_differ(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    again = fresh(tmp_path, "a")  # unsealed from disk, not minted again
    assert (again.fingerprint, again.code, again.public_b64) == (a.fingerprint, a.code, a.public_b64)
    assert a.fingerprint != b.fingerprint and a.code != b.code
    groups = a.code.split("-")
    assert len(groups) == 8 and all(len(g) == 2 and g.isalnum() and g.upper() == g for g in groups)
    assert len(a.fingerprint) == 64


def test_two_keys_sign_and_verify_each_others_envelopes(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    from_a, from_b = sign(a), sign(b)
    assert envelope.verify(from_a, a.public_b64) is None
    assert envelope.verify(from_b, b.public_b64) is None
    wrong = envelope.verify(from_a, b.public_b64)
    assert wrong is not None and wrong["error"] == "bad_signature" and wrong["reason"]


def test_an_altered_or_forged_envelope_is_refused_with_a_reason(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    env = sign(a)
    for edit in (
        lambda e: e["body"].update(kind="other"),
        lambda e: e.update(share_id="shr_ffffffffffffffff"),
        lambda e: e.update(seq=9),
        lambda e: e.update(sig=b64(b"x" * 64)),
        lambda e: e.update(extra="field"),
    ):
        bent = copy.deepcopy(env)
        edit(bent)
        refusal = envelope.verify(bent, a.public_b64)
        assert refusal is not None and refusal["error"] == "bad_signature"
        assert refusal["ok"] is False and refusal["reason"]
    forged = copy.deepcopy(env)  # b claims to be a: its own signature, a's name
    forged["sig"] = envelope.make(b, type="record", share_id=SHARE, seq=1, body=env["body"])["sig"]
    assert envelope.verify(forged, a.public_b64) is not None
    assert envelope.verify("not an envelope", a.public_b64) is not None


def test_the_words_a_person_is_shown_name_no_mechanism() -> None:
    for text in envelope.REASONS.values():
        assert "agent" not in text.lower() and "peer" not in text.lower()


def test_a_gap_holds_back_and_filling_it_releases_in_order(tmp_path: Path) -> None:
    a = fresh(tmp_path, "a")
    store = Store(":memory:")
    one, two, three, four = (sign(a, n) for n in (1, 2, 3, 4))
    assert log.admit(store, one) == log.AdmitResult("accepted", [one])
    assert log.admit(store, three) == log.AdmitResult("accepted", [])  # held
    assert log.admit(store, four) == log.AdmitResult("accepted", [])
    filled = log.admit(store, two)
    assert filled.status == "accepted" and filled.ready == [two, three, four]
    assert log.history(store, SHARE) == [one, two, three, four]


def test_a_rewound_seq_is_replayed_and_a_known_id_is_skipped(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    store = Store(":memory:")
    one, two = sign(a, 1), sign(a, 2)
    log.admit(store, one)
    log.admit(store, two)
    assert log.admit(store, two).status == "skipped"  # the same id: a no-op
    rewound = sign(a, 2, {"kind": "again"})  # a restored backup reuses a number
    assert envelope.verify(rewound, a.public_b64) is None
    assert log.admit(store, rewound) == log.AdmitResult("replayed")
    assert log.admit(store, sign(a, 1, {"kind": "older"})).status == "replayed"
    held = sign(a, 5)
    log.admit(store, held)  # held, not applied
    assert log.admit(store, sign(a, 5, {"kind": "other"})).status == "replayed"
    assert log.history(store, SHARE) == [one, two]
    assert log.admit(store, sign(b, 1)).status == "accepted"  # the rule is per author


def test_history_is_complete_across_two_authors_and_next_seq_needs_no_outbox(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    store = Store(":memory:")
    assert log.next_seq(store, SHARE, a.fingerprint) == 1  # a project with no other members yet
    mine = []
    for _ in range(2):
        env = sign(a, log.next_seq(store, SHARE, a.fingerprint))
        log.record_own(store, env)
        mine.append(env)
    assert log.next_seq(store, SHARE, a.fingerprint) == 3
    assert store.query("SELECT COUNT(*) AS n FROM people_outbox")[0]["n"] == 0
    theirs = [sign(b, 1), sign(b, 2)]
    for env in theirs:
        log.admit(store, env)
    got = log.history(store, SHARE)
    assert sorted(got, key=lambda e: e["id"]) == sorted(mine + theirs, key=lambda e: e["id"])
    assert [(e["author_fp"], e["seq"]) for e in got] == sorted((e["author_fp"], e["seq"]) for e in got)
    assert all(
        envelope.verify(e, (a if e["author_fp"] == a.fingerprint else b).public_b64) is None for e in got
    )  # each keeps its author's own signature
    assert log.history(store, "shr_other") == []


def test_ceremony_envelopes_sit_outside_the_stream(tmp_path: Path) -> None:
    a = fresh(tmp_path, "a")
    store = Store(":memory:")
    invite = envelope.make(a, type="invite", share_id=SHARE, seq=0, body={"invite_id": "inv_x"})
    other = envelope.make(a, type="invite", share_id=SHARE, seq=0, body={"invite_id": "inv_y"})
    assert log.admit(store, invite) == log.AdmitResult("accepted", [invite])
    assert log.admit(store, invite) == log.AdmitResult("skipped")
    assert log.admit(store, other).ready == [other]  # a second seq 0 is not a rewind
    log.record_own(store, envelope.make(a, type="accept", share_id=SHARE, seq=0, body={}))
    assert log.next_seq(store, SHARE, a.fingerprint) == 1  # seq 0 does not count
    first = sign(a, 1)
    assert log.admit(store, first).ready == [first]
    assert log.history(store, SHARE) == [first]  # an invite's id never reaches a new member


def test_an_oversize_envelope_is_refused_too_large(tmp_path: Path) -> None:
    a = fresh(tmp_path, "a")
    big = sign(a, 1, {"kind": "file", "pad": "x" * ENVELOPE_MAX_BYTES})
    refusal = envelope.check_size(big)
    assert refusal is not None and refusal["error"] == "too_large"
    again = envelope.verify(big, a.public_b64)
    assert again is not None and again["error"] == "too_large"
    assert envelope.check_size(sign(a)) is None


def test_the_outbox_keeps_states(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    store = Store(":memory:")
    first = sign(a, log.next_seq(store, SHARE, a.fingerprint))
    outbox.enqueue(store, first, b.fingerprint)
    outbox.enqueue(store, first, b.fingerprint)  # filing twice changes nothing
    assert [e["id"] for _, e in outbox.pending(store, to_fp=b.fingerprint)] == [first["id"]]
    # a try that found nobody leaves it waiting (a bundle still carries it) and reads unreachable
    outbox.failed(store, first["id"], b.fingerprint, "ConnectionRefusedError")
    assert outbox.pending(store)[0][1] == first
    assert [i["state"] for i in outbox.items(store)] == ["unreachable"]
    assert outbox.mark(store, first["id"], b.fingerprint, "refused", error="wrong_project")
    assert outbox.pending(store) == []
    assert outbox.pending(store, state="refused")[0][1] == first
    assert [i["state"] for i in outbox.items(store)] == ["refused"]
    assert not outbox.mark(store, "env_nope", b.fingerprint, "delivered")
    for state in ("lost", "unreachable"):  # unreachable is how a waiting row reads, never set
        with pytest.raises(ValueError):
            outbox.mark(store, first["id"], b.fingerprint, state)


def test_a_bundle_round_trip_loses_and_duplicates_nothing(tmp_path: Path) -> None:
    a, b = fresh(tmp_path, "a"), fresh(tmp_path, "b")
    sent = [sign(a, 1), sign(a, 2, {"kind": "ünï", "n": [1, 2]}), sign(b, 1)]
    raw = bundle.export([*sent, sent[0]])  # a repeat in the input is one envelope in the file
    got = bundle.import_(raw)
    assert got == sent
    assert all(
        envelope.verify(e, (a if e["author_fp"] == a.fingerprint else b).public_b64) is None for e in got
    )
    store = Store(":memory:")
    applied = [r for e in got for r in log.admit(store, e).ready]
    assert applied == sent
    again = [log.admit(store, e).status for e in bundle.import_(raw)]  # idempotent on import
    assert again == ["skipped"] * 3
    assert store.query("SELECT COUNT(*) AS n FROM people_log")[0]["n"] == 3


def test_a_bad_or_oversize_bundle_is_refused_in_words(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    for junk in (b"{", b"[]", b'{"kind":"other","v":1,"envelopes":[]}', b"\xff"):
        with pytest.raises(bundle.BundleError):
            bundle.import_(junk)
    monkeypatch.setattr(bundle, "BUNDLE_MAX_BYTES", 200)
    with pytest.raises(bundle.BundleError):
        bundle.export([sign(fresh(tmp_path, "a"), 1, {"kind": "x" * 500})])


def test_the_private_key_never_leaves(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    data = tmp_path / "data"
    seal = FileSeal(data / "people" / "sealed")
    keys = load_or_mint(data, seal=seal)
    held = seal.unseal("people.signing")
    assert held
    env = sign(keys)
    store = Store(data / "athena.db")
    outbox.enqueue(store, env, "f" * 64)
    log.admit(store, env)
    envelope.verify(env, keys.public_b64)
    shown = [repr(keys), str(keys.code), keys.fingerprint, keys.public_b64, json.dumps(env), caplog.text]
    shown.append(bundle.export([env]).decode())
    db = sqlite3.connect(data / "athena.db")
    db.row_factory = sqlite3.Row
    dump = json.dumps(export_bundle(db))
    for text in [*shown, dump]:
        assert held not in text
    assert not any(hasattr(keys, n) for n in ("seed", "private", "secret", "signing_key"))
    assert vars(keys).keys() <= {"public_b64", "fingerprint", "_Keys__key"}
    assert not {"people_outbox", "people_log"} & set(TABLES)  # the key's home and the outbox are not carried
    assert {"people_outbox", "people_log"} <= set(KEPT_OUT)
    assert "people_outbox" not in json.loads(dump)["data"]
