"""STUB (package 1): the Claude accounts, one Claude Code folder each."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING

from athena.contracts import UsageAccount, UsageAccountBody, UsageSignIn
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.store import Store

DEFAULT_ID = "acc_default"


class Accounts:
    def __init__(self, store: Store, data_dir: Path | None) -> None:
        self._store, self._data_dir = store, data_dir

    def rows(self) -> list[UsageAccount]:
        return []

    def active(self) -> str:
        return DEFAULT_ID

    def folder(self) -> Path | None:
        """The active account's Claude Code folder, for a call's environment; None is the computer's own
        (nothing is set, whatever CLAUDE_CONFIG_DIR says stays)."""
        return None

    def add(self, body: UsageAccountBody) -> list[UsageAccount]:
        raise ApiError("bad_request", "not built yet")

    def use(self, account_id: str) -> None:
        """Makes it the account of Athena's next call. Refuses one that is not signed in."""
        raise ApiError("bad_request", "not built yet")

    def sign_in(self, account_id: str) -> UsageSignIn:
        raise ApiError("bad_request", "not built yet")

    def remove(self, account_id: str) -> None:
        raise ApiError("bad_request", "not built yet")
