"""The store in the cloud: Google's Firestore, whose transactions keep the promise `store.py` asks for.

The library is not in the repository's own environment (services/trial/requirements.txt has it), so it is
loaded only when a store is opened, and the names used of it are few and written out here. Read against
google-cloud-firestore 2.34.3."""

from __future__ import annotations

import importlib
import random
import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from athena_trial.store import PASSING, Contended, Doc, Pending, Tx, looked

#: How often the library begins a transaction again that met another one at its end; and how often we begin
#: anew after that, or when it met one while reading, which the library hands on.
ATTEMPTS, AGAIN = 5, 6
#: The longest wait before each of ours, in seconds: chance keeps two gateways from meeting again and again.
WAIT_S = 0.4


class _FirestoreTx(Pending):
    def __init__(self, client: Any, transaction: Any, field_filter: Any) -> None:
        super().__init__()
        self._client = client
        self._transaction = transaction
        self._filter = field_filter

    def fetch(self, kind: str, key: str) -> Doc | None:
        found = self._client.collection(kind).document(key).get(transaction=self._transaction)
        return _ours(found.to_dict()) if found.exists else None

    def search(self, kind: str, field: str, value: str) -> list[tuple[str, Doc]]:
        asked = self._client.collection(kind)
        if field:
            asked = asked.where(filter=self._filter(field, "==", value))
        return [(d.id, _ours(d.to_dict())) for d in asked.stream(transaction=self._transaction)]

    def hand_over(self) -> None:
        """The writes, all after the last read, as Firestore wants them."""
        for (kind, key), doc in self.writes.items():
            at = self._client.collection(kind).document(key)
            if doc is None:
                self._transaction.delete(at)
            elif kind in PASSING:  # `expires` is what Firestore's own rule deletes these by
                self._transaction.set(at, {**doc, "expires": datetime.fromtimestamp(doc["until"], UTC)})
            else:
                self._transaction.set(at, doc)


def _ours(doc: Doc) -> Doc:
    doc.pop("expires", None)
    return doc


class FirestoreStore:
    """`library` is the module `google.cloud.firestore`, `aborted` the error of a transaction that met
    another one.

    Every call writes to the documents of its day and its account, so any two calls meet. Firestore stays
    right then, but slowly: of twenty calls at one moment nineteen gave up after 21 seconds (measured with
    its emulator, 30 December 2026). So the transactions of one gateway wait here for each other, and only
    those of two gateways, as while a new version takes over, meet in Firestore. Nothing that has to be
    right depends on this lock."""

    def __init__(self, client: Any, library: Any, aborted: type[Exception]) -> None:
        self._client = client
        self._library = library
        self._aborted = aborted
        self._one_at_a_time = threading.Lock()

    def look[T](self, work: Callable[[Tx], T]) -> T:
        def whole(transaction: Any) -> T:
            return looked(work, _FirestoreTx(self._client, transaction, self._library.FieldFilter))

        done: T = self._library.transactional(whole)(self._client.transaction(read_only=True))
        return done

    def run[T](self, work: Callable[[Tx], T]) -> T:
        def whole(transaction: Any) -> T:
            tx = _FirestoreTx(self._client, transaction, self._library.FieldFilter)
            result = work(tx)
            tx.hand_over()
            return result

        for _ in range(AGAIN):
            try:
                with self._one_at_a_time:
                    transaction = self._client.transaction(max_attempts=ATTEMPTS)
                    done: T = self._library.transactional(whole)(transaction)
                return done
            except self._aborted:  # while reading: nothing was written
                pass
            except ValueError as e:  # the library's word for "met another one every time"
                if not isinstance(e.__cause__, self._aborted):
                    raise
            time.sleep(random.uniform(0, WAIT_S))
        raise Contended


def open_store(project: str) -> FirestoreStore:
    library = importlib.import_module("google.cloud.firestore")
    errors = importlib.import_module("google.api_core.exceptions")
    return FirestoreStore(library.Client(project=project), library, errors.Aborted)
