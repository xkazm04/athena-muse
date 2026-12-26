"""Claude Code and Codex working unattended in a run's working copy (LIFECYCLE.md, 6), behind one seam:
found on this computer or missing, started, read event by event, stopped, and their result.

Measured on Claude Code 2.1.355 and codex-cli 0.177.4 on Windows, 2026-12-22; `tests/fixtures/runs_*` are
their real output.

Without a sandbox, Claude Code gets an allow list and nobody to ask, so anything else is refused (seen: a
`git push` and a shell redirect were). Codex gets full access and never asks: its brief, the switched-off
git transports and the label on the run are all that stands around it. In a sandbox only Codex runs, and
that path has not been tried: its first run may set up Windows accounts, which nobody has approved here.

Neither is given a key of Athena's or anything from her memory. The person's own settings, hooks, MCP
servers, plugins and Claude Code's auto memory are left out of a run."""

from __future__ import annotations

import json
import os
import re
import sys
import threading
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from athena.codes import Said, said
from athena.contracts import CodingAgent
from athena.engine import PROGRAMS, EngineError, cli, codex
from athena.engine.claude_code import account_env
from athena.engine.cli import Runner
from athena.openwork.facts import TEST_COMMANDS
from athena.runs.process import Program
from athena.usage.readers import ask

#: The agent's last words, as a run keeps them.
SUMMARY_MAX = 2000
ERROR_MAX = 300
#: What a run's environment says when the daemon itself was started from inside Claude Code.
_NESTED = frozenset(
    {
        "CLAUDECODE",
        "CLAUDE_PID",
        "CLAUDE_EFFORT",
        "CLAUDE_CODE_ENTRYPOINT",
        "CLAUDE_CODE_SESSION_ID",
        "CLAUDE_CODE_CHILD_SESSION",
        "CLAUDE_CODE_SESSION_ATTENDED",
        "CLAUDE_CODE_MESSAGING_SOCKET",
        "CLAUDE_CODE_MESSAGING_TOKEN",
        "CLAUDE_CODE_CHILD_NOTES_DIR",
        "CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS",
        "CLAUDE_CODE_EXECPATH",
    }
)
#: Variables that would point git somewhere else than the working copy.
GIT_POINTERS = frozenset(
    {
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_INDEX_FILE",
        "GIT_COMMON_DIR",
        "GIT_OBJECT_DIRECTORY",
        "GIT_CONFIG_PARAMETERS",
    }
)


#: What makes uv, pnpm 9 and pnpm 11 install copies. Their default is a hard link to a cache the person's
#: own folder links to as well, so a file edited in a run's copy would change theirs.
COPIED_PACKAGES = (
    ("UV_LINK_MODE", "copy"),
    ("npm_config_package_import_method", "copy"),
    ("pnpm_config_package_import_method", "copy"),
)


def run_env() -> dict[str, str]:
    """What an agent and a check start with: the computer's environment less every key and variable of
    Athena's, her own Python, and git's network transports (`file` stays, for a project's own tests).
    Windows is told to look for a program on the path only, not first in the folder the command runs in,
    where a run's own file could stand in for the check's."""
    env = cli.child_env()  # no provider key
    venv = env.get("VIRTUAL_ENV", "")
    out = {
        k: v
        for k, v in env.items()
        if not k.upper().startswith("ATHENA_")
        and k.upper() not in _NESTED
        and k.upper() not in GIT_POINTERS
        and k.upper() != "VIRTUAL_ENV"
    }
    if venv:
        inside = os.path.normcase(os.path.abspath(venv))
        for name in [k for k in out if k.upper() == "PATH"]:
            kept = [
                p
                for p in out[name].split(os.pathsep)
                if not os.path.normcase(os.path.abspath(p)).startswith(inside)
            ]
            out[name] = os.pathsep.join(kept)
    set_in(out, "GIT_ALLOW_PROTOCOL", "file")
    set_in(out, "GIT_TERMINAL_PROMPT", "0")
    set_in(out, "NoDefaultCurrentDirectoryInExePath", "1")
    for name, value in COPIED_PACKAGES:
        set_in(out, name, value)
    return out


def set_in(env: dict[str, str], name: str, value: str) -> None:
    """Sets a variable under one spelling: Windows reads a name in either case as the same one."""
    for held in [k for k in env if k.upper() == name.upper()]:
        del env[held]
    env[name] = value


def short(value: object, most: int = ERROR_MAX) -> str:
    return " ".join(str(value or "").split())[:most]


@dataclass(frozen=True)
class Job:
    """What one run hands an agent."""

    brief: str
    checks: tuple[str, ...]  # what it must pass; for a project's own tests, those its copy names already
    sandboxed: bool
    model: str
    cwd: Path  # inside the working copy
    scratch: Path  # outside it, for the agent's own settings
    account: Path | None = None  # the Claude account's folder (ADR 0072); None is the computer's own
    setup: tuple[str, ...] = ()  # run in the copy before the agent starts
    own_tests: bool = False  # no command is agreed: the project's own tests are (ADR 0105)


@dataclass(frozen=True)
class Command:
    argv: list[str]
    env: dict[str, str]
    cwd: Path
    stdin: str


@dataclass(frozen=True)
class Used:
    input_tokens: int
    output_tokens: int
    cost_usd: float | None = None


@dataclass
class Result:
    """How the agent's work went, folded from its events."""

    summary: str = ""
    error: str | None = None
    used: Used | None = None
    answered: bool = False  # it said how it ended
    warned: str = field(default="", repr=False)


class Agent:
    """One coding agent. A test gives its own `find`."""

    id: CodingAgent
    name: str

    def find(self) -> list[str] | None:
        """The command that starts it here, or None when it is not on this computer."""
        path = cli.which(PROGRAMS[self.id])
        return [path] if path else None

    def refusal(self, sandboxed: bool) -> Said | None:
        """Why it cannot work contained as asked."""
        return None

    def sign_in_refusal(self, program: list[str], run: Runner, stop: threading.Event) -> str | None:
        """Why it must not be started on the sign-in it has, in plain words."""
        return None

    def command(self, program: list[str], job: Job) -> Command:
        raise NotImplementedError

    def read(self, event: dict[str, Any], result: Result) -> None:
        raise NotImplementedError

    def check_argv(self, program: list[str], check: str, job: Job, number: int) -> list[str]:
        """One of the project's checks inside this agent's sandbox; `refusal` says who has none."""
        raise NotImplementedError

    def unanswered(self, code: int, errors: str) -> str:
        """Why it ended without saying how, from what it wrote beside its events."""
        line = next((ln for ln in errors.splitlines() if ln.strip()), "")
        return short(line) or f"it ended without an answer (exit {code})"


CLAUDE_TOOLS = "Bash,Edit,Glob,Grep,Read,Write"  # no web tool, no subagent
_INPUT_KEYS = ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")


def check_rules(checks: tuple[str, ...]) -> list[str]:
    """The allow rules for the project's checks: each command as agreed (and each part of a chain), with
    more arguments only where it already names more than its program."""
    rules: list[str] = []
    for check in checks:
        parts = [check]
        if not any(quote in check for quote in "'\""):
            parts += re.split(r"&&|\|\||;", check)
        for raw in parts:
            part = raw.strip()
            if not part or "*" in part:  # a star in a rule would reach past the command
                continue
            # none for git: its own arguments write files and read ones outside the copy
            words = part.split()
            more = [f"Bash({part} *)"] if len(words) > 1 and words[0] != "git" else []
            rules += [r for r in [f"Bash({part})", *more] if r not in rules]
    return rules


class ClaudeCode(Agent):
    id: CodingAgent = "claude_code"
    name = "Claude Code"

    def refusal(self, sandboxed: bool) -> Said | None:
        if not sandboxed:
            return None
        return said("runs.no_claude_sandbox" if sys.platform == "win32" else "runs.no_claude_sandbox_here")

    def settings(self, checks: tuple[str, ...], own_tests: bool = False) -> dict[str, Any]:
        # `git diff` gets no star: with one, `--output=<file>` writes anywhere and two paths read anything.
        # Its other read-only forms Claude Code allows by itself, inside the copy.
        allow = ["Read(./**)", "Edit(./**)", "Bash(git status *)", "Bash(git diff)"]
        deny = ["Bash(git push *)", "Bash(git *--output*)", "Bash(git *--no-index*)"]
        return {
            "autoMemoryEnabled": False,
            "permissions": {
                "allow": [*allow, *check_rules(TEST_COMMANDS if own_tests else checks)],
                "deny": deny,
            },
        }

    def command(self, program: list[str], job: Job) -> Command:
        settings = job.scratch / "claude-settings.json"
        settings.write_text(json.dumps(self.settings(job.checks, job.own_tests)), encoding="utf-8")
        argv = [
            *program,
            "-p",
            "--output-format",
            "stream-json",
            "--verbose",
            "--model",
            job.model,
            "--permission-mode",
            "acceptEdits",
            "--permission-prompts",
            "none",
            "--tools",
            CLAUDE_TOOLS,
            "--settings",
            os.path.relpath(settings, job.cwd),  # relative: a `.cmd` shim would read `&` in a path
            "--setting-sources",
            "",
            "--strict-mcp-config",
            "--no-session-persistence",
        ]
        env = account_env(run_env(), job.account) | {"CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1"}
        return Command(argv, env, job.cwd, job.brief)

    def read(self, event: dict[str, Any], result: Result) -> None:
        kind = event.get("type")
        if kind == "assistant":
            content = (event.get("message") or {}).get("content") or []
            words = "\n".join(
                str(p.get("text") or "") for p in content if isinstance(p, dict) and p.get("type") == "text"
            )
            if words.strip():
                result.summary = words.strip()[:SUMMARY_MAX]
        elif kind == "result":
            result.answered = True
            raw = event.get("usage") or {}
            cost = event.get("total_cost_usd")
            result.used = Used(
                sum(int(raw.get(k) or 0) for k in _INPUT_KEYS),
                int(raw.get("output_tokens") or 0),
                float(cost) if isinstance(cost, int | float) else None,
            )
            if event.get("is_error"):
                errors = event.get("errors") or []
                why = errors[0] if errors else event.get("result") or event.get("subtype")
                result.error = short(why) or "an error"
            elif str(event.get("result") or "").strip():
                result.summary = str(event["result"]).strip()[:SUMMARY_MAX]


#: Codex's tools that reach past the working copy: the web, the screen, the person's connected apps.
CODEX_OFF = (
    "browser_use",
    "browser_use_external",
    "in_app_browser",
    "computer_use",
    "apps",
    "plugins",
    "remote_plugin",
    "tool_suggest",
    "skill_mcp_dependency_install",
    "image_generation",
    "multi_agent",
    "multi_agent_v2",
    "goals",
    "memories",
    "hooks",
    "daemon_auto_start",
)
CODEX_SETTINGS = (
    "approval_policy='never'",
    "web_search='disabled'",
    "agents.enabled=false",
    "skills.include_instructions=false",
    "skills.bundled.enabled=false",
)
#: The sandbox that needs no account or firewall rule of its own (Codex's other one does).
WINDOWS_SANDBOX = "windows.sandbox='unelevated'"


class Codex(Agent):
    id: CodingAgent = "codex"
    name = "Codex"

    def __init__(self, extra: tuple[str, ...] = ()) -> None:
        self.extra = extra

    def env(self) -> dict[str, str]:
        return {
            k: v
            for k, v in run_env().items()
            if not k.upper().startswith(("CODEX_", "OPENAI_")) or k.upper() in codex.KEPT_ENV
        }

    def sign_in_refusal(self, program: list[str], run: Runner, stop: threading.Event) -> str | None:
        """As for the engine (ADR 0067): a ChatGPT plan only, never a key that is billed per use."""
        try:
            done = ask(run, [*program, "login", "status"], self.env(), stop)
        except EngineError:
            return codex.UNKNOWN_SIGN_IN
        words = ("\n".join(done.stdout) + "\n" + done.stderr).lower()  # may quote part of a key
        if "not logged in" in words:
            return codex.NOT_SIGNED_IN
        if "api key" in words:
            return codex.KEY_SIGN_IN
        if done.code != 0 or "using chatgpt" not in words:
            return codex.UNKNOWN_SIGN_IN
        return None

    def command(self, program: list[str], job: Job) -> Command:
        sandbox = "workspace-write" if job.sandboxed else "danger-full-access"
        argv = [
            *program,
            "exec",
            "--ephemeral",
            "--ignore-user-config",
            "--strict-config",
            "-s",
            sandbox,
            "--json",
            "--color",
            "never",
            "--model",
            job.model,
        ]
        for name in CODEX_OFF:
            argv += ["--disable", name]
        settings = list(CODEX_SETTINGS)
        if job.sandboxed:
            settings.append("sandbox_workspace_write.network_access=false")
            if sys.platform == "win32":
                settings.append(WINDOWS_SANDBOX)
        for setting in settings:
            argv += ["-c", setting]
        return Command([*argv, *self.extra, "-"], self.env(), job.cwd, job.brief)

    def check_argv(self, program: list[str], check: str, job: Job, number: int) -> list[str]:
        """One of the project's checks inside Codex's sandbox (untried: nothing here has run it). The
        check is written to a script, so none of its words pass through a `.cmd` shim outside the
        sandbox."""
        argv = [*program, "sandbox", "-c", "sandbox_mode='workspace-write'"]
        if sys.platform == "win32":
            script = job.scratch / f"check-{number}.cmd"
            script.write_text(f"@echo off\n{check}\nexit /b %errorlevel%\n", encoding="utf-8")
            inside = ["cmd.exe", "/d", "/c", os.path.relpath(script, job.cwd)]
            return [*argv, "-c", WINDOWS_SANDBOX, "--", *inside]
        return [*argv, "--", "sh", "-c", check]

    def read(self, event: dict[str, Any], result: Result) -> None:
        kind = event.get("type")
        if kind == "item.completed":
            item = event.get("item") or {}
            if item.get("type") == "agent_message" and str(item.get("text") or "").strip():
                result.summary = str(item["text"]).strip()[:SUMMARY_MAX]  # the last is the final answer
        elif kind == "turn.completed":
            result.answered = True
            raw = event.get("usage") or {}
            before = result.used or Used(0, 0)
            result.used = Used(
                before.input_tokens + int(raw.get("input_tokens") or 0),
                before.output_tokens + int(raw.get("output_tokens") or 0),
            )
        elif kind == "turn.failed":
            result.answered = True
            result.error = short((event.get("error") or {}).get("message")) or "no reason given"
        elif kind == "error":  # also said on the way to a retry, so it ends nothing by itself
            result.warned = short(event.get("message"))

    def unanswered(self, code: int, errors: str) -> str:
        return codex.failure(errors) if errors.strip() else super().unanswered(code, errors)


def default_agents() -> dict[CodingAgent, Agent]:
    return {"claude_code": ClaudeCode(), "codex": Codex()}


class Session:
    """One agent at work: started by the constructor, read with `events`, ended with `stop`; `result`
    says how it went once the events ran out."""

    def __init__(self, agent: Agent, command: Command, errors: Path) -> None:
        """Raises OSError when the program could not be started."""
        self._agent = agent
        self._errors = errors
        self._result = Result()
        self.program = Program(
            command.argv, cwd=command.cwd, env=command.env, stdin=command.stdin, errors=errors
        )

    def events(self) -> Iterator[dict[str, Any]]:
        for line in self.program.lines():
            if not line.startswith("{"):
                continue
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if isinstance(event, dict):
                self._agent.read(event, self._result)
                yield event

    def stop(self) -> None:
        self.program.kill()

    def result(self) -> Result:
        code = self.program.wait()
        out = self._result
        if not out.answered and out.error is None:
            errors = ""
            if self._errors.exists():
                errors = self._errors.read_text(encoding="utf-8", errors="replace")
            out.error = out.warned or self._agent.unanswered(code, errors)
        return out
