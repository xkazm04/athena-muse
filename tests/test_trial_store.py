"""The trial's store: transactions that end as if one came after another, in memory and over the names used
of Firestore; and a trial played at random (tests/trial_sim_kit.py)."""

from __future__ import annotations

import copy
import os
import threading
from collections import Counter
from collections.abc import Callable, Iterator
from datetime import datetime
from types import SimpleNamespace
from typing import Any

import pytest

from athena_trial import clock
from athena_trial.firestore import FirestoreStore
from athena_trial.store import Contended, MemoryStore, Store, Tx
from trial_kit import NOON
from trial_sim_kit import play


def test_a_trial_played_at_random_keeps_its_books() -> None:
    did: Counter[str] = Counter()
    for seed in range(int(os.environ.get("TRIAL_GAMES", "150"))):
        did += play(seed)
    print(dict(did.most_common()))
    came_to = ("settled", "settled late", "lost", "erased", "dry", "stop", "paused", "busy", "used_up")
    paid = ("begun on a month", "money back", "a part back", "told twice", "plan changes")
    for happened in (*came_to, *paid):
        assert did[happened] > 5, f"the games never came to: {happened}"


# -- Firestore, as far as its names are used -------------------------------------------------------------


class Aborted(Exception):
    pass


class FakeFirestore:
    """The few names `firestore.py` uses, over a dictionary, with the library's own way of beginning again:
    a transaction is aborted at its end when something it read has changed. Written after the source of
    google-cloud-firestore 2.34.3; the real library against Google's emulator is tried by hand (README)."""

    FieldFilter = staticmethod(lambda field, op, value: (field, op, value))

    def __init__(self) -> None:
        self.docs: dict[tuple[str, str], dict[str, Any]] = {}
        self.versions: Counter[tuple[str, str]] = Counter()
        self.lock = threading.Lock()
        self.abort_reads = 0

    def transaction(self, max_attempts: int = 5, read_only: bool = False) -> Any:
        return SimpleNamespace(attempts=max_attempts, read_only=read_only, read={}, writes=[])

    def transactional(self, work: Callable[[Any], Any]) -> Callable[[Any], Any]:
        def run(tx: Any) -> Any:
            last: Exception | None = None
            for _ in range(tx.attempts):
                tx.read, tx.writes = {}, []
                tx.set = lambda ref, doc, tx=tx: tx.writes.append((ref.at, copy.deepcopy(doc)))
                tx.delete = lambda ref, tx=tx: tx.writes.append((ref.at, None))
                result = work(tx)
                with self.lock:
                    if all(self.versions[at] == v for at, v in tx.read.items()):
                        for at, doc in tx.writes:
                            self.versions[at] += 1
                            if doc is None:
                                self.docs.pop(at, None)
                            else:
                                self.docs[at] = doc
                        return result
                last = Aborted()
            raise ValueError("Failed to commit transaction") from last

        return run

    def collection(self, kind: str) -> Any:
        return FakeQuery(self, kind)


class FakeQuery:
    def __init__(self, store: FakeFirestore, kind: str, only: Any = None) -> None:
        self.store, self.kind, self.only = store, kind, only

    def where(self, *, filter: Any) -> FakeQuery:
        assert filter[1] == "=="
        return FakeQuery(self.store, self.kind, filter)

    def document(self, key: str) -> Any:
        at = (self.kind, key)

        def get(*, transaction: Any) -> Any:
            assert not transaction.writes, "Firestore refuses a read after a write"
            with self.store.lock:
                if self.store.abort_reads:
                    self.store.abort_reads -= 1
                    raise Aborted
                transaction.read[at] = self.store.versions[at]
                doc = copy.deepcopy(self.store.docs.get(at))
            return SimpleNamespace(exists=doc is not None, id=key, to_dict=lambda: doc)

        return SimpleNamespace(at=at, get=get)

    def stream(self, *, transaction: Any) -> Iterator[Any]:
        for kind, key in sorted(self.store.docs):
            if kind == self.kind:
                found = self.document(key).get(transaction=transaction)
                if self.only is None or found.to_dict().get(self.only[0]) == self.only[2]:
                    yield found


def firestore() -> tuple[FirestoreStore, FakeFirestore]:
    fake = FakeFirestore()
    return FirestoreStore(fake, fake, Aborted), fake


STORES: dict[str, Callable[[], Store]] = {"memory": MemoryStore, "firestore": lambda: firestore()[0]}


@pytest.fixture(params=STORES)
def store(request: pytest.FixtureRequest) -> Store:
    return STORES[request.param]()


# -- what both promise -----------------------------------------------------------------------------------


def test_transactions_that_run_together_end_as_if_one_came_after_another(store: Store) -> None:
    """Many take from one sum, and each looks first whether enough is there."""
    store.run(lambda tx: tx.put("sums", "one", {"left": 60}))
    took: list[int] = []
    gate = threading.Barrier(8)

    def take(tx: Tx) -> int:
        doc = tx.get("sums", "one")
        assert doc is not None
        if doc["left"] < 3:
            return 0
        tx.put("sums", "one", {"left": doc["left"] - 3})
        return 3

    def many() -> None:
        gate.wait()
        for _ in range(5):
            while True:
                try:
                    took.append(store.run(take))
                    break
                except Contended:
                    continue

    threads = [threading.Thread(target=many) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)
    assert sum(took) == 60 and store.run(lambda tx: tx.get("sums", "one")) == {"left": 0}


def test_a_transaction_reads_its_own_writes_and_keeps_none_when_it_raises(store: Store) -> None:
    store.run(lambda tx: tx.put("things", "a", {"kind": "x"}))

    def work(tx: Tx) -> None:
        tx.put("things", "b", {"kind": "x"})
        tx.put("things", "c", {"kind": "y"})
        assert tx.get("things", "b") == {"kind": "x"}
        assert [k for k, _ in tx.find("things", "kind", "x")] == ["a", "b"]
        tx.drop("things", "a")
        assert tx.get("things", "a") is None and [k for k, _ in tx.find("things")] == ["b", "c"]
        raise LookupError

    with pytest.raises(LookupError):
        store.run(work)
    assert store.run(lambda tx: tx.find("things")) == [("a", {"kind": "x"})]


def test_a_look_reads_and_nothing_else(store: Store) -> None:
    store.run(lambda tx: tx.put("things", "a", {"n": 1}))
    assert store.look(lambda tx: tx.get("things", "a")) == {"n": 1}
    assert store.look(lambda tx: tx.find("things", "n")) == []
    with pytest.raises(RuntimeError, match="a look that writes"):
        store.look(lambda tx: tx.put("things", "a", {"n": 2}))
    assert store.look(lambda tx: tx.get("things", "a")) == {"n": 1}


def test_a_document_is_changed_only_by_putting_it_back(store: Store) -> None:
    store.run(lambda tx: tx.put("things", "a", {"list": [1]}))

    def work(tx: Tx) -> None:
        doc = tx.get("things", "a")
        assert doc is not None
        doc["list"].append(2)
        assert tx.get("things", "a") == {"list": [1]}

    store.run(work)
    assert store.run(lambda tx: tx.get("things", "a")) == {"list": [1]}


def test_somebody_who_appears_while_a_search_runs_is_seen() -> None:
    """A document that was not there when a transaction searched makes it begin again, too."""
    store = MemoryStore()
    seen: list[int] = []

    def another() -> None:
        store.before_commit = lambda: None
        store.run(lambda tx: tx.put("people", "new", {"state": "invited"}))

    store.before_commit = another

    def count(tx: Tx) -> int:
        seen.append(len(tx.find("people", "state", "invited")))
        tx.put("sums", "people", {"n": seen[-1]})
        return seen[-1]

    assert store.run(count) == 1 and seen == [0, 1]


def test_a_store_that_never_gets_through_says_so_and_writes_nothing() -> None:
    store = MemoryStore()
    turn = [0]

    def always() -> None:
        hook, store.before_commit = store.before_commit, lambda: None
        turn[0] += 1
        store.run(lambda tx: tx.put("sums", "one", {"n": turn[0]}))
        store.before_commit = hook

    store.before_commit = always
    with pytest.raises(Contended):
        store.run(lambda tx: tx.put("other", "x", tx.get("sums", "one") or {}))
    assert "other" not in store.docs


def test_firestore_begins_again_also_when_it_met_another_one_while_reading(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("athena_trial.firestore.WAIT_S", 0.0)
    store, fake = firestore()
    store.run(lambda tx: tx.put("sums", "one", {"n": 1}))
    fake.abort_reads = 2
    assert store.run(lambda tx: tx.get("sums", "one")) == {"n": 1}
    fake.abort_reads = 1_000
    with pytest.raises(Contended):
        store.run(lambda tx: tx.get("sums", "one"))


def test_two_gateways_over_one_firestore_stay_right(monkeypatch: pytest.MonkeyPatch) -> None:
    """Each has a lock of its own, so they meet in Firestore: what is right does not hang on the lock."""
    monkeypatch.setattr("athena_trial.firestore.WAIT_S", 0.01)
    fake = FakeFirestore()
    gateways = [FirestoreStore(fake, fake, Aborted) for _ in range(2)]
    gateways[0].run(lambda tx: tx.put("sums", "one", {"n": 0}))

    def add(tx: Tx) -> None:
        tx.put("sums", "one", {"n": (tx.get("sums", "one") or {})["n"] + 1})

    def many(store: FirestoreStore) -> None:
        for _ in range(50):
            while True:
                try:
                    store.run(add)
                    break
                except Contended:
                    continue

    threads = [threading.Thread(target=many, args=(g,)) for g in gateways * 2]
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)
    assert fake.docs["sums", "one"] == {"n": 200}


def test_what_passes_is_marked_for_firestore_to_delete_and_the_mark_is_not_ours() -> None:
    store, fake = firestore()
    store.run(lambda tx: tx.put("once", "x", {"until": int(NOON)}))
    assert isinstance(fake.docs["once", "x"]["expires"], datetime)
    assert store.run(lambda tx: tx.get("once", "x")) == {"until": int(NOON)}


def test_memory_forgets_what_has_passed() -> None:
    time = [NOON]
    store = MemoryStore(lambda: time[0])
    for n in range(1_500):
        time[0] += 1
        store.run(lambda tx, n=n: tx.put("once", str(n), {"until": time[0] + 10}))  # type: ignore[misc]
    assert len(store.docs["once"]) < 600


# -- months ----------------------------------------------------------------------------------------------


def test_an_accounts_month_begins_on_its_own_day() -> None:
    def at(text: str) -> float:
        found = clock.seconds(text)
        assert found is not None
        return found

    assert clock.month(at("2026-12-30T12:00:00Z"), 1) == ("2026-12-01", at("2027-01-01T00:00:00Z"))
    assert clock.month(at("2027-01-09T23:59:59Z"), 10) == ("2026-12-10", at("2027-01-10T00:00:00Z"))
    assert clock.month(at("2027-01-10T00:00:00Z"), 10) == ("2027-01-10", at("2027-02-10T00:00:00Z"))
    assert clock.month(at("2027-02-28T00:00:00Z"), 28) == ("2027-02-28", at("2027-03-28T00:00:00Z"))
