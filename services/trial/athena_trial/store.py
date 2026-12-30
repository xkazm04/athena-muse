"""Where the trial keeps what it knows: documents by kind and key, read and written in transactions.

A piece of work is a plain function over a `Tx`. The store may run it more than once, when something it
read was changed meanwhile, so it must do nothing but read, write and answer. What it raises undoes its
writes. Writes are held back until it ends, and a document read again is the one it wrote.

`MemoryStore` runs transactions side by side and lets one through only when nothing it read has changed
since, as Firestore promises (`firestore.py`): a rule that would break there breaks here."""

from __future__ import annotations

import copy
import threading
import time
from collections.abc import Callable
from typing import Any, Protocol

Doc = dict[str, Any]


class Contended(Exception):
    """Too many changed the same thing at once; nothing was written."""


class Tx(Protocol):
    def get(self, kind: str, key: str) -> Doc | None:
        """A document of one's own to change, or None. A change counts only after `put`."""

    def find(self, kind: str, field: str = "", value: str = "") -> list[tuple[str, Doc]]:
        """Every document of a kind, or those whose `field` is `value`, by key."""

    def put(self, kind: str, key: str, doc: Doc) -> None: ...

    def drop(self, kind: str, key: str) -> None: ...


class Store(Protocol):
    def run[T](self, work: Callable[[Tx], T]) -> T: ...

    def look[T](self, work: Callable[[Tx], T]) -> T:
        """A piece of work that only reads. It waits for nobody and nobody waits for it."""


def looked[T](work: Callable[[Tx], T], tx: Tx) -> T:
    """`work` over a transaction that is not kept: a write in it is a mistake and says so."""
    result = work(tx)
    if isinstance(tx, Pending) and tx.writes:
        raise RuntimeError("a look that writes")
    return result


class Pending:
    """What both stores share: the writes of one transaction, held back until its end."""

    def __init__(self) -> None:
        self.writes: dict[tuple[str, str], Doc | None] = {}

    def fetch(self, kind: str, key: str) -> Doc | None:
        raise NotImplementedError

    def search(self, kind: str, field: str, value: str) -> list[tuple[str, Doc]]:
        raise NotImplementedError

    def get(self, kind: str, key: str) -> Doc | None:
        if (kind, key) in self.writes:
            return copy.deepcopy(self.writes[kind, key])
        return self.fetch(kind, key)

    def find(self, kind: str, field: str = "", value: str = "") -> list[tuple[str, Doc]]:
        found = dict(self.search(kind, field, value))
        for (of, key), doc in self.writes.items():  # its own writes are not in the store yet
            if of == kind:
                found.pop(key, None)
                if doc is not None and (not field or doc.get(field) == value):
                    found[key] = copy.deepcopy(doc)
        return sorted(found.items())

    def put(self, kind: str, key: str, doc: Doc) -> None:
        self.writes[kind, key] = copy.deepcopy(doc)

    def drop(self, kind: str, key: str) -> None:
        self.writes[kind, key] = None


#: How often a transaction is begun again before the store gives up. Each time, another one got through.
ATTEMPTS = 100
#: Documents that are worth nothing after their `until`: Firestore deletes them by its own rule (README),
#: and memory does when it has collected this many writes.
PASSING = ("once", "codes", "doors", "messages")
SWEEP_EVERY = 1_000


class _MemoryTx(Pending):
    def __init__(self, store: MemoryStore) -> None:
        super().__init__()
        self._store = store
        self.read: dict[tuple[str, str], int] = {}
        self.searched: dict[str, int] = {}

    def fetch(self, kind: str, key: str) -> Doc | None:
        with self._store.lock:
            self.read.setdefault((kind, key), self._store.versions.get((kind, key), 0))
            return copy.deepcopy(self._store.docs.get(kind, {}).get(key))

    def search(self, kind: str, field: str, value: str) -> list[tuple[str, Doc]]:
        with self._store.lock:
            self.searched.setdefault(kind, self._store.changes.get(kind, 0))
            every = sorted(self._store.docs.get(kind, {}).items())
            return [(k, copy.deepcopy(d)) for k, d in every if not field or d.get(field) == value]

    def holds(self) -> bool:
        """Whether everything this transaction read is still as it was. Under the store's lock."""
        return all(self._store.versions.get(at, 0) == v for at, v in self.read.items()) and all(
            self._store.changes.get(kind, 0) == v for kind, v in self.searched.items()
        )


class MemoryStore:
    """For tests and for a try on one computer: gone when the program ends."""

    def __init__(self, now: Callable[[], float] = time.time) -> None:
        self.docs: dict[str, dict[str, Doc]] = {}
        self.versions: dict[tuple[str, str], int] = {}
        self.changes: dict[str, int] = {}
        self.lock = threading.Lock()
        self.before_commit: Callable[[], None] = lambda: None  # a test's place to let another one in
        self._now = now
        self._writes = 0

    def run[T](self, work: Callable[[Tx], T]) -> T:
        for _ in range(ATTEMPTS):
            tx = _MemoryTx(self)
            try:
                result = work(tx)
            except Exception:
                with self.lock:
                    if tx.holds():
                        raise
                continue  # it stumbled over two halves that never stood side by side
            self.before_commit()
            with self.lock:
                if tx.holds():
                    self._commit(tx.writes)
                    return result
        raise Contended

    def look[T](self, work: Callable[[Tx], T]) -> T:
        return self.run(lambda tx: looked(work, tx))

    def _commit(self, writes: dict[tuple[str, str], Doc | None]) -> None:
        for (kind, key), doc in writes.items():
            if doc is None:
                self.docs.get(kind, {}).pop(key, None)
            else:
                self.docs.setdefault(kind, {})[key] = doc
            self.versions[kind, key] = self.versions.get((kind, key), 0) + 1
            self.changes[kind] = self.changes.get(kind, 0) + 1
        self._writes += len(writes)
        if self._writes >= SWEEP_EVERY:
            self._writes = 0
            now = self._now()
            for kind in PASSING:
                held = self.docs.get(kind, {})
                for key in [k for k, d in held.items() if d["until"] < now]:
                    del held[key]
                    self.versions[kind, key] = self.versions.get((kind, key), 0) + 1
