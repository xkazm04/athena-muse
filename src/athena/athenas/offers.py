"""Packages that were read and checked and wait for a yes. They wait in memory, as the bytes that were
checked, so a file that changes meanwhile changes nothing; a few at a time, the oldest making room."""

from __future__ import annotations

import secrets
from collections import OrderedDict
from dataclasses import dataclass

from athena.athenas.package import Package
from athena.contracts import AthenaCame

COUNT_MAX = 8
BYTES_MAX = 64_000_000  # of all that wait; four of the largest


@dataclass(frozen=True)
class Offer:
    package: Package
    came: AthenaCame


class Offers:
    def __init__(self) -> None:
        self._waiting: OrderedDict[str, Offer] = OrderedDict()

    def add(self, package: Package, came: AthenaCame) -> str:
        key = f"ofr_{secrets.token_hex(8)}"
        self._waiting[key] = Offer(package, came)
        while len(self._waiting) > 1 and (
            len(self._waiting) > COUNT_MAX or sum(o.package.bytes for o in self._waiting.values()) > BYTES_MAX
        ):
            self._waiting.popitem(last=False)
        return key

    def get(self, key: str) -> Offer | None:
        return self._waiting.get(key)

    def drop(self, key: str) -> None:
        self._waiting.pop(key, None)
