"""The Claude accounts (ADR 0072): each is a Claude Code folder of its own, signed in by Claude Code itself.

Athena keeps where the folder is and what `claude auth status` says of it: signed in or not, the address and
the plan's name. She never sees the sign-in, and never opens the file Claude Code keeps it in. Only a folder
she made is ever deleted, and only while it lies where she makes them, whatever its row says."""

from __future__ import annotations

import contextlib
import hashlib
import logging
import os
import re
import shlex
import shutil
import sqlite3
import stat
import sys
import threading
import typing
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.contracts import (
    USAGE_ACCOUNTS_MAX,
    EngineId,
    UsageAccount,
    UsageAccountBody,
    UsageAccountState,
    UsageSignIn,
)
from athena.engine import EngineError, sign_in
from athena.engine.claude_code import ClaudeCodeEngine
from athena.engine.cli import CliCall
from athena.errors import ApiError
from athena.settings import Settings
from athena.usage.readers import (
    LocalOnly,
    Programs,
    ask,
    claude_env,
    codex_env,
    first_object,
    name_of,
)

if TYPE_CHECKING:
    from athena.store import Store

log = logging.getLogger(__name__)

DEFAULT_ID = "acc_default"
DEFAULT_LABEL = "This computer's Claude"
LABEL_MAX = 40
FOLDERS = "claude-accounts"  # under the data folder: the ones Athena made, each named by its account's id
LOOK_EVERY = timedelta(hours=1)
EMAIL_MAX = 254
STATES: tuple[str, ...] = typing.get_args(UsageAccountState)

NOT_INSTALLED = "Claude Code is not on this computer."


class Accounts:
    def __init__(
        self,
        store: Store,
        data_dir: Path | None,
        programs: Programs | None = None,
        changed: Callable[[], None] | None = None,
    ) -> None:
        self._store, self._data_dir = store, data_dir
        self.programs = programs or Programs()
        self.local_only = LocalOnly(Settings(store))
        self._changed = changed  # tells the windows at once, where it cannot wait for the next round
        self._writing = threading.Lock()  # one change of the list at a time; reading never waits for it
        self._looked: dict[str, datetime] = {}  # when each was last asked about; a new start asks again
        self._signing: set[str] = set()  # those whose sign-in window is open now
        self._news = False  # something changed that no window was told of yet

    # --- what is known --------------------------------------------------------------------------------

    def rows(self) -> list[UsageAccount]:
        """Every account, the computer's own first. It is there even before anything was kept of it."""
        kept = self._store.query("SELECT * FROM usage_accounts ORDER BY created, rowid")
        active = self._active_in(kept)
        own = next((r for r in kept if r["id"] == DEFAULT_ID), None)
        others = [r for r in kept if r["id"] != DEFAULT_ID]
        first: UsageAccount = {
            "id": DEFAULT_ID,
            "label": DEFAULT_LABEL,
            "active": active == DEFAULT_ID,
            "state": "unknown",
            "own_folder": False,
        }
        found = [_said(first, own), *(_said(_row(r, active), r) for r in others)]
        for account in found:
            if account["id"] in self._signing:
                account["signing_in"] = True
        return found

    @staticmethod
    def _active_in(kept: list[sqlite3.Row]) -> str:
        return next((str(r["id"]) for r in kept if r["active"] and r["id"] != DEFAULT_ID), DEFAULT_ID)

    def active(self) -> str:
        return self._active_in(self._store.query("SELECT id, active FROM usage_accounts WHERE active = 1"))

    def folder(self) -> Path | None:
        """The active account's Claude Code folder, for a call's environment; None is the computer's own
        (nothing is set, whatever CLAUDE_CONFIG_DIR says stays)."""
        return self.folder_of(self.active())

    def folder_of(self, account_id: str) -> Path | None:
        if account_id == DEFAULT_ID:
            return None
        return Path(self._row(account_id)["folder"])

    def exists(self, account_id: str) -> bool:
        return account_id == DEFAULT_ID or bool(
            self._store.query("SELECT 1 FROM usage_accounts WHERE id = ?", (account_id,))
        )

    def _row(self, account_id: str) -> sqlite3.Row:
        rows = self._store.query("SELECT * FROM usage_accounts WHERE id = ?", (account_id,))
        if not rows:
            raise ApiError("unknown_ref", "there is no such Claude account")
        return rows[0]

    def _label(self, account_id: str) -> str:
        return DEFAULT_LABEL if account_id == DEFAULT_ID else str(self._row(account_id)["label"])

    # --- asking Claude Code ---------------------------------------------------------------------------

    def _look(self, account_id: str, now: datetime | None = None) -> UsageAccountState:
        """Asks Claude Code about one account and keeps the answer. No answer is `unknown`, never the last;
        under local-only nothing is asked, so nothing is kept."""
        folder = self.folder_of(account_id)
        state, email, plan = self._status(folder)
        if self.local_only.is_set():
            return "unknown"
        self._looked[account_id] = now or clock.now()
        self._keep(account_id, state, email, plan)
        return state

    def _status(self, folder: Path | None) -> tuple[UsageAccountState, str | None, str | None]:
        program = self.programs.claude()
        # A folder that is gone is not asked about: Claude Code would make it again.
        if program is None or self.local_only.is_set() or (folder is not None and not folder.is_dir()):
            return "unknown", None, None
        argv = [program, "auth", "status", "--json"]
        try:
            said = ask(self.programs.run, argv, claude_env(folder), self.local_only)
        except EngineError:
            return "unknown", None, None
        if not self.local_only.is_set():  # Settings shows the same answer, without asking for it again
            sign_in.remember("claude_code", program, sign_in.claude_said(said), folder)
        return read_status(first_object(said.stdout))

    def _keep(self, account_id: str, state: UsageAccountState, email: str | None, plan: str | None) -> None:
        with self._store.tx() as db:
            before = db.execute(
                "SELECT state, email, plan FROM usage_accounts WHERE id = ?", (account_id,)
            ).fetchone()
            if before is None:
                if account_id != DEFAULT_ID:  # removed while Claude Code was answering
                    return
                db.execute(
                    "INSERT INTO usage_accounts(id, label, folder, own_folder, state, created) "
                    "VALUES (?, ?, '', 0, 'unknown', ?)",
                    (DEFAULT_ID, DEFAULT_LABEL, clock.now_iso()),
                )
                before = ("unknown", None, None)
            if state == "unknown":  # whose it is stays known when Claude Code did not say
                email, plan = before[1], before[2]
            if tuple(before) == (state, email, plan):
                return
            db.execute(
                "UPDATE usage_accounts SET state = ?, email = ?, plan = ? WHERE id = ?",
                (state, email, plan, account_id),
            )
        self._news = True

    def look_due(self, now: datetime, *, force: bool = False) -> None:
        """Asks about each account not asked about for an hour, or about every one when the person asks."""
        for account in self.rows():
            if self.local_only.is_set():
                return
            looked = self._looked.get(account["id"])
            if force or looked is None or not timedelta(0) <= now - looked < LOOK_EVERY:
                with contextlib.suppress(ApiError):  # removed meanwhile
                    self._look(account["id"], now)

    def take_news(self) -> bool:
        """Whether an account changed since this was last asked (a sign-in that ended, a status read)."""
        news, self._news = self._news, False
        return news

    # --- what the person does -------------------------------------------------------------------------

    def add(self, body: UsageAccountBody) -> list[UsageAccount]:
        raw = cast("dict[str, Any]", body)
        if set(raw) - {"label", "folder"}:
            raise ApiError("bad_request", "send label, and folder when the account has one already")
        label = raw.get("label")
        label = label.strip() if isinstance(label, str) else ""
        if not 1 <= len(label) <= LABEL_MAX or not label.isprintable():
            raise ApiError("bad_request", f"give the account a name of 1 to {LABEL_MAX} characters")
        with self._writing:
            rows = self.rows()
            if len(rows) >= USAGE_ACCOUNTS_MAX:
                raise ApiError("bad_request", f"Athena keeps at most {USAGE_ACCOUNTS_MAX} Claude accounts")
            if label.casefold() in {r["label"].casefold() for r in rows}:
                raise ApiError("bad_request", f"there is already an account called {label}")
            account_id = clock.mint("acc_")
            own = raw.get("folder") is None
            folder = self._make_folder(account_id) if own else self._given_folder(raw["folder"], rows)
            self._store.run(
                "INSERT INTO usage_accounts(id, label, folder, own_folder, state, created) "
                "VALUES (?, ?, ?, ?, 'unknown', ?)",
                (account_id, label, str(folder), int(own), clock.now_iso()),
            )
        with contextlib.suppress(ApiError):  # removed at once
            self._look(account_id)
        return self.rows()

    def _make_folder(self, account_id: str) -> Path:
        if self._data_dir is None:
            raise ApiError("bad_request", "Athena keeps no files here, so name a Claude Code folder you have")
        folder = self._data_dir.absolute() / FOLDERS / account_id
        try:
            folder.mkdir(parents=True, mode=0o700)
        except OSError:
            raise ApiError("bad_request", "Athena could not make a folder for this account") from None
        return folder

    def _given_folder(self, given: object, rows: list[UsageAccount]) -> Path:
        folder = Path(given) if isinstance(given, str) and "\0" not in given else None
        if folder is None or not folder.is_absolute() or not folder.is_dir():
            raise ApiError("bad_request", "name the whole path of a folder that is on this computer")
        computers = os.environ.get("CLAUDE_CONFIG_DIR", "").strip()
        own = Path(computers) if computers else Path.home() / ".claude"
        if _same(folder, own):
            raise ApiError(
                "bad_request", "that is this computer's own Claude folder, which is listed already"
            )
        if any("folder" in r and _same(folder, Path(r["folder"])) for r in rows):
            raise ApiError("bad_request", "another account uses that folder already")
        return folder

    def use(self, account_id: str) -> None:
        """Makes it the account of Athena's next call. Refuses one that is not signed in."""
        label = self._label(account_id)
        state = self._look(account_id)
        if account_id != DEFAULT_ID and state != "signed_in":
            raise ApiError("engine_unavailable", self._why_not(label, state))
        with self._writing, self._store.tx() as db:
            db.execute("UPDATE usage_accounts SET active = 0 WHERE active != 0 AND id != ?", (account_id,))
            changed = db.execute("UPDATE usage_accounts SET active = 1 WHERE id = ?", (account_id,)).rowcount
            if not changed and account_id != DEFAULT_ID:  # raising puts the last one back
                raise ApiError("unknown_ref", "there is no such Claude account")

    def _why_not(self, label: str, state: UsageAccountState) -> str:
        if self.local_only.is_set():
            return f"Local-only is on, so Athena cannot check that {label} is signed in. Turn it off first."
        if self.programs.claude() is None:
            return NOT_INSTALLED
        if state == "signed_out":
            return f"{label} is not signed in with a Claude plan. Sign in to it first."
        return f"Claude Code did not say whether {label} is signed in. Try again."

    def sign_in(self, account_id: str) -> UsageSignIn:
        """Opens Claude Code's own sign-in in a window of its own. What happens there is between the person
        and Claude Code; once that window closes, Athena asks whether they are signed in now."""
        folder = self.folder_of(account_id)
        program = self.programs.claude()
        started = False
        if program is not None and not self.local_only.is_set() and (folder is None or folder.is_dir()):
            call = CliCall([program, "auth", "login"], None, claude_env(folder), Path.home())
            self._signing.add(account_id)
            started = self.programs.launch(call, self._closed(account_id))
        if not started:
            self._signing.discard(account_id)
            self._look(account_id)
            self._tell()
        return {"started": started, "command": by_hand(folder)}

    def sign_in_to(self, engine_id: str) -> UsageSignIn:
        """This computer's own sign-in of a plan's program, from the card of its maker in the first meeting
        (ADR 0229). Codex has one account here, so only what Settings shows of it is read again afterwards."""
        if engine_id == "claude_code":
            return self.sign_in(DEFAULT_ID)
        if engine_id != "codex":
            raise ApiError("bad_request", "Athena knows no sign-in of that program that she could open")
        program = self.programs.codex()
        started = False
        if program is not None and not self.local_only.is_set():

            def closed() -> None:
                sign_in.remember("codex", program, sign_in.read("codex", program))
                self._tell()

            call = CliCall([program, "login"], None, codex_env(), Path.home())
            started = self.programs.launch(call, closed)
        return {"started": started, "command": "codex login"}

    def _closed(self, account_id: str) -> Callable[[], None]:
        def closed() -> None:
            try:
                with contextlib.suppress(ApiError):  # removed meanwhile
                    self._look(account_id)
            finally:
                self._signing.discard(account_id)
            self._tell()

        return closed

    def _tell(self) -> None:
        """A sign-in has ended: the windows read again now, and the next round has nothing more to say."""
        if self._changed is not None:
            self.take_news()
            self._changed()

    def remove(self, account_id: str) -> None:
        if account_id == DEFAULT_ID:
            raise ApiError("bad_request", "this computer's own Claude cannot be removed")
        with self._writing:
            row = self._row(account_id)
            if row["active"]:
                raise ApiError("bad_request", "Athena uses this account now. Choose another one first.")
            if row["own_folder"]:
                self._delete_folder(account_id, Path(row["folder"]))
            source = source_of(account_id)
            with self._store.tx() as db:
                db.execute("DELETE FROM usage_accounts WHERE id = ?", (account_id,))
                db.execute("DELETE FROM usage_sources WHERE id = ?", (source,))
                db.execute("DELETE FROM usage_readings WHERE source = ?", (source,))
            self._looked.pop(account_id, None)
            self._signing.discard(account_id)

    def _delete_folder(self, account_id: str, folder: Path) -> None:
        """Signs out there, then deletes the folder. A row is not proof of whose a folder is: only the one
        Athena would have made for this very account goes, and never through a link."""
        if not os.path.lexists(folder):
            return
        if self._data_dir is None or not _made_here(folder, self._data_dir.absolute() / FOLDERS, account_id):
            raise ApiError(
                "bad_request", "that folder is not one Athena made, so she left it and the account"
            )
        program = self.programs.claude()
        if program is not None and not self.local_only.is_set():
            try:
                argv = [program, "auth", "logout"]
                if ask(self.programs.run, argv, claude_env(folder), self.local_only).code != 0:
                    log.warning("Claude Code did not sign an account out; its folder is deleted all the same")
            except EngineError:
                log.warning("Claude Code did not sign an account out; its folder is deleted all the same")
        shutil.rmtree(folder, onexc=_writable)
        if folder.exists():
            raise ApiError(
                "bad_request",
                "the account's folder is in use. Close Claude Code, then remove the account again.",
            )


def mark(engine: EngineId, account: str) -> str:
    """The same for the same account on each of the person's computers, and not the account (ADR 0118)."""
    said = f"athena usage {engine} {account.strip().casefold()}"
    return hashlib.sha256(said.encode()).hexdigest()[:24]


def account_at(store: Store, folder: Path | None) -> str | None:
    """Whose Claude Code folder it is, None the computer's own, as `Accounts.folder` gives it. None when that
    account was removed: the call says no account."""
    if folder is None:
        return DEFAULT_ID
    rows = store.query("SELECT id FROM usage_accounts WHERE folder = ?", (str(folder),))
    return str(rows[0]["id"]) if rows else None


def account_of(store: Store, engine: object) -> str | None:
    """The Claude account an engine's calls run on; None for an engine that is not Claude Code."""
    return account_at(store, engine.folder) if isinstance(engine, ClaudeCodeEngine) else None


def source_of(account_id: str) -> str:
    return f"plan:claude_code:{account_id}"


def _row(r: sqlite3.Row, active: str) -> UsageAccount:
    return {
        "id": r["id"],
        "label": r["label"],
        "active": r["id"] == active,
        "state": "unknown",
        "own_folder": bool(r["own_folder"]),
        "folder": r["folder"],
    }


def _said(account: UsageAccount, r: sqlite3.Row | None) -> UsageAccount:
    """`account` with what Claude Code said of it."""
    if r is None:
        return account
    if r["state"] in STATES:
        account["state"] = r["state"]
    if r["email"]:
        account["email"] = r["email"]
    if r["plan"]:
        account["plan"] = r["plan"]
    return account


def read_status(said: dict[str, Any] | None) -> tuple[UsageAccountState, str | None, str | None]:
    """(state, address, plan) from `claude auth status`. A key or a token in the environment signs Claude Code
    in too, but not to a plan, so only a sign-in with claude.ai counts."""
    if said is None or not isinstance(said.get("loggedIn"), bool):
        return "unknown", None, None
    if not said["loggedIn"] or said.get("authMethod") != "claude.ai":
        return "signed_out", None, None
    plan = name_of(said.get("planTier")) or name_of(said.get("subscriptionType"))
    return "signed_in", name_of(said.get("email"), EMAIL_MAX), plan


def by_hand(folder: Path | None) -> str:
    """The sign-in as one line for the person's own terminal: PowerShell on Windows, a shell elsewhere."""
    if folder is None:
        return "claude auth login"
    if sys.platform == "win32":
        # PowerShell closes a single quoted text at a curly quote as well as at a straight one.
        quoted = re.sub("(['\u2018\u2019\u201a\u201b])", r"\1\1", str(folder))
        return f"$env:CLAUDE_CONFIG_DIR='{quoted}'; claude auth login"
    return f"CLAUDE_CONFIG_DIR={shlex.quote(str(folder))} claude auth login"


def _same(a: Path, b: Path) -> bool:
    return os.path.normcase(os.path.realpath(a)) == os.path.normcase(os.path.realpath(b))


def _is_link(path: Path) -> bool:
    return path.is_symlink() or path.is_junction()


def _made_here(folder: Path, root: Path, account_id: str) -> bool:
    return (
        folder.name == account_id
        and not _is_link(root)
        and not _is_link(folder)
        and _same(folder.parent, root)
    )


def _writable(remove: Callable[[str], object], path: str, _: BaseException) -> None:
    """A read-only file stops Windows from deleting it. What still will not go is left for the caller."""
    if remove is os.unlink and not _is_link(Path(path)):
        with contextlib.suppress(OSError):
            os.chmod(path, stat.S_IWRITE)
            os.unlink(path)
