"""The Claude accounts (ADR 0072): whose folder, who is signed in, and what may be deleted. No program is
started: Claude Code is a stand-in that answers `auth status` as it was measured."""

from __future__ import annotations

import json
import logging
import shlex
import stat
import sys
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import USAGE_ACCOUNTS_MAX, UsageAccount, UsageAccountState
from athena.engine import EngineError, sign_in
from athena.engine.cli import CliCall, CliResult
from athena.errors import ApiError
from athena.usage.accounts import DEFAULT_ID, Accounts, by_hand, read_status, source_of
from settings_kit import heard

NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
#: The fields `claude auth status --json` answered on 2.1.354, with made up values.
SIGNED_IN: dict[str, Any] = {
    "loggedIn": True,
    "authMethod": "claude.ai",
    "apiProvider": "firstParty",
    "email": "someone@example.com",
    "orgId": "an-org",
    "subscriptionType": "max",
    "planTier": "max_20x",
}
OUT: dict[str, Any] = {"loggedIn": False, "authMethod": "none", "apiProvider": "firstParty"}


class Claude:
    """Claude Code: what `auth status` answers per folder ("" is the computer's own)."""

    def __init__(self) -> None:
        self.status: dict[str, dict[str, Any] | Exception] = {"": SIGNED_IN}
        self.calls: list[tuple[str, str]] = []
        self.opened: list[tuple[CliCall, Callable[[], None]]] = []
        self.opens = True

    def run(self, call: CliCall) -> CliResult:
        folder = call.env.get("CLAUDE_CONFIG_DIR", "")
        self.calls.append((call.argv[2], folder))
        answer = self.status.get(folder, OUT) if call.argv[2] == "status" else {}
        if isinstance(answer, Exception):
            raise answer
        return CliResult(json.dumps(answer, indent=2).splitlines(), "", 0 if answer.get("loggedIn") else 1)

    def launch(self, call: CliCall, closed: Callable[[], None]) -> bool:
        self.opened.append((call, closed))
        return self.opens


@pytest.fixture
def claude(monkeypatch: pytest.MonkeyPatch) -> Claude:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: name)
    return Claude()


@pytest.fixture
def accounts(daemon: Daemon, claude: Claude, tmp_path: Path) -> Accounts:
    made = Accounts(daemon.store, tmp_path / "data")
    made.programs.run, made.programs.launch = claude.run, claude.launch
    return made


def add(accounts: Accounts, label: str, folder: Path | None = None) -> UsageAccount:
    rows = accounts.add({"label": label} if folder is None else {"label": label, "folder": str(folder)})
    return next(r for r in rows if r["label"] == label)


def state(accounts: Accounts, account_id: str) -> UsageAccountState:
    return next(r["state"] for r in accounts.rows() if r["id"] == account_id)


def refused(work: Callable[[], object]) -> ApiError:
    with pytest.raises(ApiError) as e:
        work()
    return e.value


def test_the_computers_own_account_is_always_there(accounts: Accounts, claude: Claude) -> None:
    assert accounts.rows() == [
        {
            "id": DEFAULT_ID,
            "label": "This computer's Claude",
            "active": True,
            "state": "unknown",
            "own_folder": False,
        }
    ]
    assert accounts.active() == DEFAULT_ID and accounts.folder() is None
    accounts.look_due(NOW)
    (own,) = accounts.rows()
    assert (own["state"], own["email"], own["plan"]) == ("signed_in", "someone@example.com", "max_20x")
    assert claude.calls == [("status", "")]  # no folder is set for it
    assert refused(lambda: accounts.remove(DEFAULT_ID)).error == "bad_request"


def test_only_a_plan_sign_in_counts() -> None:
    assert read_status(SIGNED_IN) == ("signed_in", "someone@example.com", "max_20x")
    older = {k: v for k, v in SIGNED_IN.items() if k != "planTier"}
    assert read_status(older)[2] == "max"
    for method in ("oauth_token", "api_key", None):
        assert read_status(SIGNED_IN | {"authMethod": method}) == ("signed_out", None, None)
    assert read_status(OUT)[0] == "signed_out"
    assert read_status(None)[0] == read_status({"loggedIn": "yes"})[0] == "unknown"


def test_an_added_account_has_a_folder_of_its_own(accounts: Accounts, claude: Claude, tmp_path: Path) -> None:
    work = add(accounts, "Work")
    folder = tmp_path / "data" / "claude-accounts" / work["id"]
    assert work["own_folder"] and Path(work["folder"]) == folder and folder.is_dir()
    assert work["state"] == "signed_out" and not work["active"] and "email" not in work
    assert claude.calls == [("status", str(folder))]
    theirs = tmp_path / "theirs"
    theirs.mkdir()
    claude.status[str(theirs)] = SIGNED_IN
    home = add(accounts, "Home", theirs)
    assert (home["own_folder"], home["folder"], home["state"]) == (False, str(theirs), "signed_in")


def test_what_cannot_be_added(
    accounts: Accounts, daemon: Daemon, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    used, own, file = tmp_path / "used", tmp_path / "own", tmp_path / "file"
    used.mkdir()
    own.mkdir()
    file.write_text("x", encoding="utf-8")
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(own))
    add(accounts, "Work", used)
    bodies: list[Any] = [
        {},
        {"label": " "},
        {"label": "x" * 41},
        {"label": "a\nb"},
        {"label": 4},
        {"label": "work"},
        {"label": "This computer's Claude"},
        {"label": "New", "id": "acc_1"},
        {"label": "New", "folder": "relative"},
        {"label": "New", "folder": str(tmp_path / "missing")},
        {"label": "New", "folder": str(file)},
        {"label": "New", "folder": str(used / ".." / "used")},
        {"label": "New", "folder": str(own)},
        {"label": "New", "folder": 4},
    ]
    for body in bodies:
        assert refused(lambda body=body: accounts.add(body)).error == "bad_request", body
    assert refused(lambda: Accounts(daemon.store, None).add({"label": "New"})).error == "bad_request"
    assert len(accounts.rows()) == 2 and not (tmp_path / "data").exists()
    for n in range(USAGE_ACCOUNTS_MAX - 2):
        add(accounts, f"Account {n}")
    assert refused(lambda: accounts.add({"label": "One more"})).error == "bad_request"


def test_only_an_account_signed_in_now_is_used(accounts: Accounts, claude: Claude, tmp_path: Path) -> None:
    work = add(accounts, "Work", tmp_path)
    claude.status[str(tmp_path)] = SIGNED_IN
    accounts.look_due(NOW)
    claude.status[str(tmp_path)] = OUT  # signed out since: what was known does not count
    why = refused(lambda: accounts.use(work["id"]))
    assert why.error == "engine_unavailable" and "Work is not signed in" in why.reason
    assert accounts.active() == DEFAULT_ID
    claude.status[str(tmp_path)] = EngineError("slow")
    assert "did not say" in refused(lambda: accounts.use(work["id"])).reason
    claude.status[str(tmp_path)] = SIGNED_IN
    accounts.use(work["id"])
    assert accounts.folder() == tmp_path
    assert [r["active"] for r in accounts.rows()] == [False, True]
    assert "Choose another" in refused(lambda: accounts.remove(work["id"])).reason
    claude.status[""] = EngineError("slow")  # the computer's own is always allowed
    accounts.use(DEFAULT_ID)
    assert accounts.active() == DEFAULT_ID and accounts.folder() is None
    assert refused(lambda: accounts.use("acc_nobody")).error == "unknown_ref"


def test_nothing_is_started_under_local_only(
    accounts: Accounts, claude: Claude, daemon: Daemon, tmp_path: Path
) -> None:
    claude.status[str(tmp_path)] = SIGNED_IN
    work = add(accounts, "Work", tmp_path)
    claude.calls.clear()
    daemon.settings.set_local_only(True)
    assert "Local-only" in refused(lambda: accounts.use(work["id"])).reason
    assert not accounts.sign_in(work["id"])["started"]
    accounts.look_due(NOW + timedelta(days=1), force=True)
    own = add(accounts, "Own")
    accounts.use(DEFAULT_ID)
    accounts.remove(own["id"])
    assert claude.calls == [] and claude.opened == []
    assert state(accounts, work["id"]) == "signed_in"  # not asked, so what was known stays


def test_an_account_is_asked_about_once_an_hour(accounts: Accounts, claude: Claude) -> None:
    for minutes, asked in ((0, 1), (59, 0), (60, 1), (30, 1)):  # the last: the clock was set back
        claude.calls.clear()
        accounts.look_due(NOW + timedelta(minutes=minutes))
        assert len(claude.calls) == asked, minutes
    accounts.look_due(NOW + timedelta(minutes=30), force=True)
    assert len(claude.calls) == 2


def test_no_answer_is_unknown_but_whose_it_is_stays(accounts: Accounts, claude: Claude) -> None:
    accounts.look_due(NOW)
    assert accounts.take_news() and not accounts.take_news()
    claude.status[""] = EngineError("slow")
    accounts.look_due(NOW, force=True)
    (own,) = accounts.rows()
    assert own["state"] == "unknown" and own["email"] == "someone@example.com"
    claude.status[""] = OUT
    accounts.look_due(NOW, force=True)
    assert "email" not in accounts.rows()[0]


def test_a_sign_in_made_here_shows_in_settings_at_once(
    daemon: Daemon, client: TestClient, claude: Claude, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[str] = []

    def by_settings(call: CliCall) -> CliResult:
        asked.append(call.argv[0])
        return CliResult([json.dumps(OUT)], "", 1)

    monkeypatch.setattr("athena.engine.sign_in.RUNNER", by_settings)
    accounts = daemon.usage.accounts
    accounts.programs.run, accounts.programs.launch = claude.run, claude.launch

    def shown() -> str:
        engines = client.get("/settings").json()["engines"]
        return next(str(o["sign_in"]) for o in engines if o["id"] == "claude_code")

    assert shown() == "signed_out"
    before = len(asked)
    accounts.sign_in(DEFAULT_ID)
    told = heard(daemon)
    claude.opened[-1][1]()  # the person finished there
    assert told == [{"type": "usage"}] and not accounts.take_news()  # told now, and not once more later
    assert shown() == "signed_in" and len(asked) == before  # and no program is asked a second time


def test_the_sign_in_is_claude_codes_own(accounts: Accounts, claude: Claude, tmp_path: Path) -> None:
    work = add(accounts, "Work", tmp_path)
    answer = accounts.sign_in(work["id"])
    assert answer == {"started": True, "command": by_hand(tmp_path)}
    ((call, closed),) = claude.opened
    assert call.argv == ["claude", "auth", "login"] and call.env["CLAUDE_CONFIG_DIR"] == str(tmp_path)
    claude.status[str(tmp_path)] = SIGNED_IN
    accounts.take_news()
    assert [r.get("signing_in") for r in accounts.rows()] == [None, True]  # said while the window is open
    closed()  # the person finished there
    assert state(accounts, work["id"]) == "signed_in" and accounts.take_news()
    assert not any("signing_in" in r for r in accounts.rows())
    claude.opens = False
    assert accounts.sign_in(DEFAULT_ID) == {"started": False, "command": "claude auth login"}
    assert "CLAUDE_CONFIG_DIR" not in claude.opened[-1][0].env
    assert not any("signing_in" in r for r in accounts.rows())  # no window opened, so nothing is waited for


def test_a_makers_card_opens_the_programs_own_sign_in(
    daemon: Daemon, accounts: Accounts, claude: Claude, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert accounts.sign_in_to("claude_code")["command"] == "claude auth login"
    assert accounts.sign_in_to("codex") == {"started": True, "command": "codex login"}
    call, closed = claude.opened[-1]
    assert call.argv == ["codex", "login"] and "ATHENA_TOKEN" not in call.env
    monkeypatch.setattr(
        "athena.engine.sign_in.RUNNER", lambda _: CliResult(["Logged in using ChatGPT"], "", 0)
    )
    accounts.take_news()
    closed()
    assert sign_in.status("codex", "codex").state == "signed_in"  # kept as the window closed
    with pytest.raises(ApiError):
        accounts.sign_in_to("muse_code")
    daemon.settings.set_local_only(True)
    assert not accounts.sign_in_to("codex")["started"]


def test_a_sign_in_given_up_is_told_and_changes_nothing_about_the_one_in_use(
    accounts: Accounts, claude: Claude, tmp_path: Path
) -> None:
    work = add(accounts, "Work", tmp_path)
    accounts.sign_in(work["id"])
    claude.opened[-1][1]()  # closed with nobody signed in
    [own, given_up] = accounts.rows()
    assert own["active"] and not given_up["active"]
    assert given_up["state"] == "signed_out" and "signing_in" not in given_up


def test_the_command_by_hand_quotes_the_folder() -> None:
    folder = Path("it's here; $(x)")
    if sys.platform == "win32":
        assert by_hand(folder) == "$env:CLAUDE_CONFIG_DIR='it''s here; $(x)'; claude auth login"
        assert by_hand(Path("a\u2019b")) == "$env:CLAUDE_CONFIG_DIR='a\u2019\u2019b'; claude auth login"
    else:
        assert shlex.split(by_hand(folder))[0] == f"CLAUDE_CONFIG_DIR={folder}"


def test_removing_an_account_athena_made_signs_out_and_deletes(
    accounts: Accounts, claude: Claude, daemon: Daemon
) -> None:
    work = add(accounts, "Work")
    folder = Path(work["folder"])
    (folder / "deep").mkdir()
    locked = folder / "deep" / "read-only"
    locked.write_text("x", encoding="utf-8")
    locked.chmod(stat.S_IREAD)
    source = source_of(work["id"])
    daemon.store.run("INSERT INTO usage_sources(id) VALUES (?)", (source,))
    daemon.store.run(
        "INSERT INTO usage_readings(id, source, window, label, used_pct, at)"
        " VALUES ('u', ?, 'week', 'w', 1, 'a')",
        (source,),
    )
    claude.calls.clear()
    accounts.remove(work["id"])
    assert claude.calls == [("logout", str(folder))]
    assert not folder.exists() and folder.parent.is_dir()
    assert [r["id"] for r in accounts.rows()] == [DEFAULT_ID]
    for table in ("usage_sources", "usage_readings"):
        assert not daemon.store.query(f"SELECT * FROM {table}")


def test_a_persons_own_folder_is_left_alone(accounts: Accounts, claude: Claude, tmp_path: Path) -> None:
    theirs = tmp_path / "theirs"
    theirs.mkdir()
    (theirs / "kept").write_text("x", encoding="utf-8")
    work = add(accounts, "Work", theirs)
    claude.calls.clear()
    accounts.remove(work["id"])
    assert (theirs / "kept").exists() and claude.calls == []


def test_a_row_that_points_elsewhere_deletes_nothing(
    accounts: Accounts, claude: Claude, daemon: Daemon, tmp_path: Path
) -> None:
    root = tmp_path / "data" / "claude-accounts"
    work, other = add(accounts, "Work"), add(accounts, "Other")
    outside = tmp_path / work["id"]  # named as the account is, but not where Athena makes them
    outside.mkdir()
    (outside / "kept").write_text("x", encoding="utf-8")
    claude.calls.clear()
    for folder in (
        outside,
        root,
        root / other["id"],
        root / work["id"] / ".." / ".." / ".." / work["id"],
        tmp_path / "data",
    ):
        daemon.store.run("UPDATE usage_accounts SET folder = ? WHERE id = ?", (str(folder), work["id"]))
        assert "not one Athena made" in refused(lambda: accounts.remove(work["id"])).reason, folder
    assert (outside / "kept").exists() and Path(other["folder"]).is_dir() and claude.calls == []
    assert len(accounts.rows()) == 3


def test_a_folder_that_became_a_link_is_not_followed(
    accounts: Accounts, claude: Claude, tmp_path: Path
) -> None:
    work = add(accounts, "Work")
    folder = Path(work["folder"])
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "kept").write_text("x", encoding="utf-8")
    folder.rmdir()
    if sys.platform == "win32":
        import _winapi

        _winapi.CreateJunction(str(outside), str(folder))
    else:
        folder.symlink_to(outside, target_is_directory=True)
    claude.calls.clear()
    assert "not one Athena made" in refused(lambda: accounts.remove(work["id"])).reason
    assert (outside / "kept").exists() and claude.calls == []


def test_an_address_is_never_logged(
    accounts: Accounts, claude: Claude, caplog: pytest.LogCaptureFixture, tmp_path: Path
) -> None:
    caplog.set_level(logging.DEBUG)
    claude.status[str(tmp_path)] = SIGNED_IN
    add(accounts, "Work", tmp_path)
    accounts.remove(add(accounts, "Own")["id"])  # its sign-out answers with a failure, which is logged
    assert "someone@example.com" not in caplog.text and caplog.records


def test_a_folder_that_is_gone_is_not_made_again(accounts: Accounts, claude: Claude, tmp_path: Path) -> None:
    folder = tmp_path / "theirs"
    folder.mkdir()
    work = add(accounts, "Work", folder)
    folder.rmdir()
    claude.calls.clear()
    accounts.look_due(NOW, force=True)
    assert claude.calls == [("status", "")] and state(accounts, work["id"]) == "unknown"
    assert not accounts.sign_in(work["id"])["started"]
    accounts.remove(work["id"])
