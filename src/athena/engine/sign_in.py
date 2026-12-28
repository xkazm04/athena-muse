"""Whether a plan engine's program is signed in (ADR 0083, ADR 0095), asked of the program on this
computer: nothing goes over the network, and no token's contents are read, kept, logged or shown.

- **Claude Code**: `claude auth status --json`. Measured on Claude Code 2.1.354, 2026-12-21: it answered
  in 0.3 s with every proxy pointed at a closed port, so it reads local state. Its answer carries
  `loggedIn`, `authMethod` (`claude.ai` for a sign-in on a Claude plan, `api_key` for a key, `none`) and
  `apiProvider` (`firstParty` for Anthropic itself), beside the account's details (email,
  organisation), which, but for the plan's name, are read past and never kept. Signed out, it says
  `loggedIn: false` and exits 1.
- **Codex** (its engine is ADR 0067's): `codex login status` says "Logged in using ChatGPT", "Not
  logged in", or that it uses an API key, quoting part of the key. Measured on codex-cli 0.177.4,
  2026-12-21, answering with every proxy pointed at a closed port too. Only those words are matched;
  the line itself is never kept.
- **Muse Code** has no command known to say it without a run, so it reads `unknown`, with that reason.

Each program is run with the environment its engine's runs get (no other provider's key), in an empty
folder, under a short limit. What it answers is kept for FRESH_S, so Settings, read often, does not run
it each time; a person who has just signed in sees it within that.
"""

from __future__ import annotations

import json
import tempfile
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from athena.contracts import EngineId, PlanSignIn
from athena.engine import LABELS, EngineError
from athena.engine.claude_code import account_env
from athena.engine.cli import CallLimits, CliCall, CliResult, Runner, call_limits, child_env, run_cli
from athena.engine.codex import codex_env

#: The longest a program is given to say whether it is signed in.
TIMEOUT_S = 15.0
#: How long an answer is kept before the program is asked again.
FRESH_S = 15.0
PLAN_MAX = 40
#: Tests replace the program call here; None runs the program.
RUNNER: Runner | None = None

CLAUDE_SIGNED_OUT = "Claude Code is not signed in: run `claude auth login` and sign in with your Claude plan"
CODEX_SIGNED_OUT = "Codex is not signed in: run `codex login` and sign in with ChatGPT"
#: An answer that is not the one its newer versions give.
CLAUDE_UNREAD = (
    "Claude Code did not say whether it is signed in (an older version?): update it, or run "
    "`claude auth status`"
)
CODEX_KEY = (
    "Codex is signed in with an API key, which is billed per use, not your ChatGPT plan: run "
    "`codex logout`, then `codex login` and sign in with ChatGPT"
)
MUSE_UNREAD = "Muse Code says whether it is signed in only when it runs; try it to find out"


@dataclass(frozen=True)
class SignIn:
    state: PlanSignIn
    #: Plain words: why it is not `signed_in`, and the fix; None when it is.
    reason: str | None = None
    #: The plan the program named ("max", "pro"); None when it named none.
    plan: str | None = None


_kept: dict[tuple[EngineId, str, str], tuple[float, SignIn]] = {}
_lock = threading.Lock()


def forget() -> None:
    """Drops every kept answer, so the next read asks the programs again."""
    with _lock:
        _kept.clear()


def program_env(engine_id: EngineId, folder: Path | None = None) -> dict[str, str]:
    """The environment a plan engine's program is asked in: what its runs get (no provider's key). `folder`
    is that of the Claude account asked about (ADR 0072), None the computer's own."""
    if engine_id == "codex":  # no variable that could sign Codex in another way (ADR 0067)
        return codex_env()
    return account_env(child_env(), folder if engine_id == "claude_code" else None)


def _ask(argv: list[str], engine_id: EngineId, runner: Runner, folder: Path | None = None) -> CliResult:
    """What the program answered. Raises EngineError when it could not be run (gone, stopped at the
    limit)."""
    with tempfile.TemporaryDirectory(prefix="athena-sign-in-") as tmp, call_limits(CallLimits(TIMEOUT_S)):
        return runner(CliCall(argv, None, program_env(engine_id, folder), Path(tmp)))


def _plan(answer: dict[str, Any]) -> str | None:
    """The plan's name as Claude Code gives it, by its tier where it says one."""
    for key in ("planTier", "subscriptionType"):
        name = answer.get(key)
        if isinstance(name, str) and name.strip():
            return name.strip()[:PLAN_MAX]
    return None


def _claude(said: CliResult) -> SignIn:
    try:
        answer: Any = json.loads("\n".join(said.stdout) or "null")
    except ValueError:
        answer = None
    if not isinstance(answer, dict) or not isinstance(answer.get("loggedIn"), bool):
        return SignIn("unknown", CLAUDE_UNREAD)
    if not answer["loggedIn"]:
        return SignIn("signed_out", CLAUDE_SIGNED_OUT)
    method, provider = answer.get("authMethod"), answer.get("apiProvider", "firstParty")
    if method == "claude.ai" and provider == "firstParty":
        return SignIn("signed_in", plan=_plan(answer))
    how = method if isinstance(method, str) and method.replace("_", "").isalnum() else "another way"
    return SignIn(
        "unknown",
        f"Claude Code is signed in by {how[:32]}, not with a Claude plan, and Athena runs it without the "
        "settings that may set that; run `claude auth login` to sign in with your plan",
    )


def _codex(said: CliResult) -> SignIn:
    low = ("\n".join(said.stdout) + "\n" + said.stderr).lower()  # may quote part of a key: never kept
    if "not logged in" in low:
        return SignIn("signed_out", CODEX_SIGNED_OUT)
    if "api key" in low:
        return SignIn("signed_out", CODEX_KEY)
    if said.code == 0 and "using chatgpt" in low:
        return SignIn("signed_in")
    return SignIn("unknown", "Codex did not say it is signed in with ChatGPT: run `codex login`")


def read(
    engine_id: EngineId, program: str, *, runner: Runner | None = None, folder: Path | None = None
) -> SignIn:
    """Asks the program now, whatever is kept. `program` is its full path, `folder` as in `program_env`."""
    run = runner or RUNNER or run_cli
    try:
        if engine_id == "claude_code":
            return _claude(_ask([program, "auth", "status", "--json"], engine_id, run, folder))
        if engine_id == "codex":
            return _codex(_ask([program, "login", "status"], engine_id, run))
    except EngineError as e:
        return SignIn(
            "unknown", f"Athena could not ask {LABELS[engine_id]} whether it is signed in: {e.reason}"
        )
    if engine_id == "muse_code":
        return SignIn("unknown", MUSE_UNREAD)
    return SignIn("unknown", f"{LABELS[engine_id]} does not sign in through a program")


def status(engine_id: EngineId, program: str, folder: Path | None = None) -> SignIn:
    """`read`, kept for FRESH_S per program and account."""
    key = (engine_id, program, str(folder or ""))
    now = time.monotonic()
    with _lock:
        kept = _kept.get(key)
    if kept is not None and now - kept[0] < FRESH_S:
        return kept[1]
    found = read(engine_id, program, folder=folder)
    with _lock:
        _kept[key] = (time.monotonic(), found)
    return found


def remember(engine_id: EngineId, program: str, found: SignIn) -> None:
    """Keeps an answer read elsewhere (a probe asked the program itself), so Settings shows it."""
    with _lock:
        _kept[(engine_id, program, "")] = (time.monotonic(), found)
