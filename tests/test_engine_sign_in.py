"""Whether a plan engine's program is signed in (ADR 0095), asked of the program on this computer through
the runner seam: every program here is a fake, no test runs a real CLI or reaches the network, and no
account detail or key the program prints reaches what Athena shows."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.connectors.seal import MemorySeal
from athena.engine import PLANNED, EngineError, options, plan_sign_in, sign_in
from athena.engine.cli import CliCall, CliResult
from athena.engine.sign_in import CLAUDE_SIGNED_OUT, CODEX_KEY, CODEX_SIGNED_OUT, MUSE_UNREAD, read
from athena.keys import KeyStore
from settings_kit import heard

EMAIL = "someone@example.test"
SIGNED_IN = {
    "loggedIn": True,
    "authMethod": "claude.ai",
    "apiProvider": "firstParty",
    "email": EMAIL,
    "orgName": "Someone's Org",
    "subscriptionType": "max",
}


@pytest.fixture(autouse=True)
def _fresh() -> Iterator[None]:
    sign_in.forget()
    yield
    sign_in.RUNNER = None
    sign_in.forget()


class Fake:
    """A program that answers one way and records how it was asked."""

    def __init__(
        self, stdout: str = "", stderr: str = "", code: int = 0, *, fails: str | None = None
    ) -> None:
        self.stdout, self.stderr, self.code, self.fails = stdout, stderr, code, fails
        self.calls: list[CliCall] = []

    def __call__(self, call: CliCall) -> CliResult:
        self.calls.append(call)
        if self.fails is not None:
            raise EngineError(self.fails)
        return CliResult(self.stdout.splitlines(), self.stderr, self.code)


def claude(answer: dict[str, Any], code: int = 0) -> Fake:
    return Fake(json.dumps(answer, indent=2), code=code)


def on_path(monkeypatch: pytest.MonkeyPatch, *programs: str) -> None:
    found = {p: f"/bin/{p}" for p in programs}
    monkeypatch.setattr("athena.engine.cli.which", lambda name: found.get(name))


# --- Claude Code ----------------------------------------------------------------------------------


def test_claude_code_on_a_plan_reads_signed_in(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("ANTHROPIC_API_KEY", "META_API_KEY", "OPENAI_API_KEY"):
        monkeypatch.setenv(name, "synthetic-key-not-real")
    fake = claude(SIGNED_IN)
    found = read("claude_code", "/bin/claude", runner=fake)
    assert found == sign_in.SignIn("signed_in", plan="max")  # and nothing else of the account
    call = fake.calls[0]
    assert call.argv == ["/bin/claude", "auth", "status", "--json"] and call.stdin is None
    # asked with the environment its runs get: no key that would move it off the plan
    assert not {"ANTHROPIC_API_KEY", "META_API_KEY", "OPENAI_API_KEY"} & set(call.env)


def test_claude_code_signed_out_says_how_to_sign_in() -> None:
    fake = claude({"loggedIn": False, "authMethod": "none", "apiProvider": "firstParty"}, code=1)
    assert read("claude_code", "/bin/claude", runner=fake) == sign_in.SignIn("signed_out", CLAUDE_SIGNED_OUT)


@pytest.mark.parametrize(
    "answer",
    [
        {"loggedIn": True, "authMethod": "api_key", "apiProvider": "firstParty", "apiKeySource": "helper"},
        {"loggedIn": True, "authMethod": "claude.ai", "apiProvider": "bedrock", "email": EMAIL},
    ],
)
def test_claude_code_signed_in_another_way_is_unknown_with_the_reason(answer: dict[str, Any]) -> None:
    found = read("claude_code", "/bin/claude", runner=claude(answer))
    assert found.state == "unknown" and found.reason is not None
    assert "not with a Claude plan" in found.reason and "claude auth login" in found.reason
    assert EMAIL not in found.reason


@pytest.mark.parametrize("stdout", ["", "Not JSON at all", "[1, 2]", '{"loggedIn": "yes"}'])
def test_an_answer_claude_code_did_not_give_is_unknown(stdout: str) -> None:
    found = read("claude_code", "/bin/claude", runner=Fake(stdout, code=2))
    assert found.state == "unknown" and "did not say whether it is signed in" in (found.reason or "")


def test_a_program_that_cannot_be_asked_is_unknown_with_why() -> None:
    fake = Fake(fails="The model took longer than 15 seconds and was stopped")
    found = read("claude_code", "/bin/claude", runner=fake)
    assert found == sign_in.SignIn(
        "unknown",
        "Athena could not ask Claude Code whether it is signed in: "
        "The model took longer than 15 seconds and was stopped",
    )


# --- Codex (ADR 0067) ----------------------------------------------------------------------------


def test_codex_on_chatgpt_reads_signed_in_and_is_asked_without_openai_variables(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CODEX_HOME", "codex-home")
    monkeypatch.setenv("CODEX_API_KEY", "synthetic-key-not-real")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://elsewhere.example/v1")
    fake = Fake("Logged in using ChatGPT")
    assert read("codex", "/bin/codex", runner=fake) == sign_in.SignIn("signed_in")
    call = fake.calls[0]
    assert call.argv == ["/bin/codex", "login", "status"]
    assert call.env.get("CODEX_HOME") == "codex-home"
    assert "CODEX_API_KEY" not in call.env and "OPENAI_BASE_URL" not in call.env


@pytest.mark.parametrize(
    ("stdout", "stderr", "code", "expected"),
    [
        ("", "Not logged in", 1, sign_in.SignIn("signed_out", CODEX_SIGNED_OUT)),
        ("Logged in using an API key - sk-proj-***xyz9", "", 0, sign_in.SignIn("signed_out", CODEX_KEY)),
        ("Something new", "", 0, None),
        ("Logged in using ChatGPT", "", 1, None),
    ],
)
def test_codex_answers(stdout: str, stderr: str, code: int, expected: sign_in.SignIn | None) -> None:
    found = read("codex", "/bin/codex", runner=Fake(stdout, stderr, code))
    if expected is None:
        assert found.state == "unknown" and "codex login" in (found.reason or "")
    else:
        assert found == expected
    assert "xyz9" not in (found.reason or "")  # the part of a key Codex quotes is never kept


def test_muse_code_is_not_run_to_read_it() -> None:
    fake = Fake("anything")
    assert read("muse_code", "/bin/muse", runner=fake) == sign_in.SignIn("unknown", MUSE_UNREAD)
    assert not fake.calls


# --- in Settings ----------------------------------------------------------------------------------


def offered(keys: KeyStore | None = None) -> dict[str, Any]:
    return {o["id"]: o for o in options(keys or KeyStore(None, seal=MemorySeal()))}


class Programs:
    """Claude Code and Codex, each answering as its program would."""

    def __init__(self, claude_answer: dict[str, Any], codex_says: str) -> None:
        self.claude, self.codex = claude(claude_answer), Fake(codex_says)
        self.calls: list[CliCall] = []

    def __call__(self, call: CliCall) -> CliResult:
        self.calls.append(call)
        return (self.codex if call.argv[0] == "/bin/codex" else self.claude)(call)


def test_settings_shows_what_the_program_says(monkeypatch: pytest.MonkeyPatch) -> None:
    on_path(monkeypatch, "claude", "codex")
    programs = Programs(SIGNED_IN, "Not logged in")
    sign_in.RUNNER = programs
    engines = offered()
    assert engines["claude_code"]["sign_in"] == "signed_in" and "sign_in_reason" not in engines["claude_code"]
    # Codex is built (ADR 0067): its own program is asked, and its words become the reason
    codex = engines["codex"]
    assert (codex["sign_in"], codex["sign_in_reason"]) == ("signed_out", CODEX_SIGNED_OUT)
    assert sorted(c.argv[0] for c in programs.calls) == ["/bin/claude", "/bin/codex"]
    for engine in ("muse", "claude_api", "openai_api", "local", "scripted"):
        assert "sign_in" not in engines[engine]


def test_a_planned_plan_engine_is_not_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    on_path(monkeypatch, "claude", "codex")
    reason = "Not built yet: the engines track builds this engine."
    monkeypatch.setitem(PLANNED, "codex", reason)
    fake = Fake("Logged in using ChatGPT")
    sign_in.RUNNER = fake
    engines = offered()
    assert (engines["codex"]["sign_in"], engines["codex"]["sign_in_reason"]) == ("unknown", reason)
    assert [c.argv[0] for c in fake.calls] == ["/bin/claude"]


def test_a_program_not_installed_is_not_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = Fake("Logged in using ChatGPT")
    sign_in.RUNNER = fake
    assert plan_sign_in("claude_code") == (
        "unknown",
        "Claude Code is not installed here, so it cannot say whether it is signed in",
    )
    assert not fake.calls


def test_the_answer_is_kept_a_short_while_then_asked_again(monkeypatch: pytest.MonkeyPatch) -> None:
    on_path(monkeypatch, "claude")
    fake = claude(SIGNED_IN)
    sign_in.RUNNER = fake
    offered()
    offered()
    assert len(fake.calls) == 1
    clock = {"now": 1000.0}
    monkeypatch.setattr(sign_in.time, "monotonic", lambda: clock["now"])
    sign_in.forget()
    offered()
    clock["now"] += sign_in.FRESH_S + 1
    sign_in.RUNNER = claude({"loggedIn": False, "authMethod": "none"}, code=1)
    assert offered()["claude_code"]["sign_in"] == "signed_out"


def test_signing_out_shows_in_settings_and_no_account_detail_does(
    monkeypatch: pytest.MonkeyPatch, client: TestClient
) -> None:
    on_path(monkeypatch, "claude")
    sign_in.RUNNER = claude(SIGNED_IN)
    view = client.get("/settings")
    claude_code = {o["id"]: o for o in view.json()["engines"]}["claude_code"]
    assert claude_code["sign_in"] == "signed_in"
    assert (
        EMAIL not in view.text and "Someone's Org" not in view.text and "max" not in json.dumps(claude_code)
    )


OUT = {"loggedIn": False, "authMethod": "none"}


def soon(true: Callable[[], bool]) -> bool:
    until = time.monotonic() + 5
    while not true() and time.monotonic() < until:
        time.sleep(0.005)
    return true()


class Held(Fake):
    """Claude Code, signed out by now, that answers only once it is let."""

    def __init__(self) -> None:
        super().__init__(json.dumps(OUT), code=1)
        self.let = threading.Event()

    def __call__(self, call: CliCall) -> CliResult:
        self.calls.append(call)
        assert self.let.wait(5)
        return CliResult(self.stdout.splitlines(), self.stderr, self.code)


@pytest.fixture
def old(monkeypatch: pytest.MonkeyPatch, client: TestClient) -> Iterator[Held]:
    """Settings were read while signed in; since then the person signed out elsewhere."""
    on_path(monkeypatch, "claude")
    sign_in.RUNNER = claude(SIGNED_IN)
    client.get("/settings")
    key = ("claude_code", "/bin/claude", "")
    at, found = sign_in._kept[key]
    sign_in._kept[key] = (at - sign_in.BEHIND_S, found)
    program = Held()
    sign_in.RUNNER = program
    yield program
    program.let.set()
    assert soon(lambda: not sign_in._asking)


def shown(answer: Any) -> str:
    return next(str(o["sign_in"]) for o in answer.json()["engines"] if o["id"] == "claude_code")


def test_settings_shows_what_is_kept_and_tells_the_windows_when_it_is_another(
    client: TestClient, daemon: Daemon, old: Held
) -> None:
    told = heard(daemon)
    assert shown(client.get("/settings")) == "signed_in"  # the program has not answered yet
    assert shown(client.get("/settings")) == "signed_in"
    assert soon(lambda: len(old.calls) == 1) and not told  # asked once, however often Settings is read
    old.let.set()
    assert soon(lambda: bool(told))
    assert [e["type"] for e in told] == ["engine"]
    assert shown(client.get("/settings")) == "signed_out"
    assert len(old.calls) == 1


def test_a_change_of_settings_neither_waits_for_a_program_nor_starts_one(
    client: TestClient, old: Held
) -> None:
    key = ("claude_code", "/bin/claude", "")
    at, found = sign_in._kept[key]
    sign_in._kept[key] = (at - sign_in.FRESH_S, found)  # older than any asker takes unasked
    for path, body in (
        ("/settings/local-only", {"local_only": True}),
        ("/settings/look", {"theme": "dark"}),
        ("/settings/manner", {"length": "brief"}),
    ):
        answer = client.post(path, json=body)
        assert answer.status_code == 200 and shown(answer) == "signed_in"
    assert not old.calls


def test_the_same_answer_tells_no_window(client: TestClient, daemon: Daemon, old: Held) -> None:
    told = heard(daemon)
    old.stdout, old.code = json.dumps(SIGNED_IN), 0
    old.let.set()
    client.get("/settings")
    assert soon(lambda: len(old.calls) == 1 and not sign_in._asking)
    assert not told


def test_a_sign_in_in_the_app_meanwhile_stands_over_the_older_question(
    client: TestClient, daemon: Daemon, old: Held
) -> None:
    told = heard(daemon)
    client.get("/settings")
    assert soon(lambda: len(old.calls) == 1)
    sign_in.remember("claude_code", "/bin/claude", sign_in.SignIn("signed_in", plan="max"))
    old.let.set()
    assert soon(lambda: not sign_in._asking)
    assert shown(client.get("/settings")) == "signed_in" and not told


def test_what_the_program_said_is_never_logged(
    client: TestClient, old: Held, caplog: pytest.LogCaptureFixture
) -> None:
    def breaks(*_: object) -> CliResult:
        raise ValueError(EMAIL)

    sign_in.RUNNER = breaks
    client.get("/settings")
    assert soon(lambda: "was not read (ValueError)" in caplog.text and not sign_in._asking)
    assert EMAIL not in caplog.text
    assert shown(client.get("/settings")) == "signed_in"  # and it is asked again at the next look


def _never(_: CliCall) -> CliResult:
    raise AssertionError("no program is run")


def test_with_no_program_on_path_nothing_is_run(client: TestClient) -> None:
    runner: Callable[[CliCall], CliResult] = _never
    sign_in.RUNNER = runner
    engines = {o["id"]: o for o in client.get("/settings").json()["engines"]}
    for engine in ("muse_code", "claude_code", "codex"):
        assert engines[engine]["sign_in"] == "unknown" and engines[engine]["sign_in_reason"]
