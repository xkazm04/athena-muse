"""Codex on the person's ChatGPT plan: `codex exec`, every tool of its own off, only Athena's on.

Measured on codex-cli 0.177.4 with a ChatGPT sign-in, 2026-12-21. The request bodies were read from a
stand-in model server on this computer, so what Codex offers its model is seen, not asked of it:

- Switching features off by name leaves `apply_patch` and a JavaScript tool, because those come from
  the model's entry in Codex's own catalog. So each run is handed that entry with both taken out
  (`plain_model`); with it and `tools_off`, a run with no MCP server offers the model no tool at all.
- `model_instructions_file` puts Athena's system text in the place of Codex's own instructions, apart
  from the person's words, which arrive on stdin.
- An unknown feature name, or an unknown `-c` field, stops Codex before it sends anything.

Every file is named relative to the run's own empty folder: on Windows `codex` is a `.cmd` shim, and a
folder with `&` or `%` in its name would be read by `cmd.exe` as something else. The turn's token is in
the child's environment and nowhere else.

What Codex reports is read against a short list of what a run may do (`breach`): words, reasoning and
calls to Athena, or a look at what her server offers to read. Anything else, a kind this version does not
know included, ends the process tree and the turn.
"""

from __future__ import annotations

import json
import tempfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from athena.contracts import EngineId
from athena.engine import EngineError, McpAccess, TextDelta, Usage
from athena.engine.claude_code import AGENT_NOTE, SERVER
from athena.engine.cli import CliCall, OpLineEngine, Reply, Runner, Streamer, child_env, stream_cli
from athena.engine.oplines import system_text, transcript

TOKEN_ENV = "ATHENA_MCP_TOKEN"
#: What Codex needs told beside `AGENT_NOTE`. It hands its model only the structured half of an answer
#: that has one, so a filed card reaches the model as its id alone.
CODEX_NOTE = (
    'An answer that reads {"pending": {"card_id": ...}} means a card was filed for the person to sign and '
    "nothing has run yet."
)
#: Three readers Codex adds beside any MCP server, which nothing takes out. They read what the servers it
#: was told of offer, and it is told of Athena's alone, under the turn's lease: they reach nothing else.
OWN_READERS = frozenset({"list_mcp_resources", "list_mcp_resource_templates", "read_mcp_resource"})
SYSTEM_FILE = "system.md"
CATALOG_FILE = "model.json"
ERRORS_FILE = "errors.txt"

#: Codex's own tools, and what it would start beside a run. A name Codex no longer knows stops the run.
FEATURES_OFF = (
    "shell_tool",
    "unified_exec",
    "shell_snapshot",
    "view_image",
    "image_generation",
    "browser_use",
    "browser_use_external",
    "in_app_browser",
    "computer_use",
    "code_mode_host",
    "multi_agent",
    "multi_agent_v2",
    "sleep_tool",
    "goals",
    "memories",
    "hooks",
    "apps",
    "plugins",
    "remote_plugin",
    "tool_suggest",
    "skill_mcp_dependency_install",
    "daemon_auto_start",
)
#: Fields that switch off what no feature name does, and the text Codex adds about this computer.
SETTINGS = (
    "web_search='disabled'",
    "approval_policy='never'",
    "agents.enabled=false",
    "tools.experimental_request_user_input.enabled=false",
    "skills.include_instructions=false",
    "skills.bundled.enabled=false",
    "include_permissions_instructions=false",
    "include_environment_context=false",
    "include_collaboration_mode_instructions=false",
    "include_apps_instructions=false",
    f"model_instructions_file='{SYSTEM_FILE}'",
    f"model_catalog_json='{CATALOG_FILE}'",
)
#: The catalog fields that hand a model tools of Codex's own, and what Athena sets each to. Each must be
#: there to be set: a renamed one stops the run.
CATALOG_TOOLS: dict[str, Any] = {
    "apply_patch_tool_type": None,
    "tool_mode": "direct",  # else its tools come wrapped in one that runs JavaScript
    "experimental_supported_tools": [],
    "supports_search_tool": False,  # else Athena's tools are hidden behind a search
}
#: The `CODEX_*` and `OPENAI_*` variables a run keeps: where Codex lives, and a company's certificate.
#: Any other could sign it in another way or point it at another address.
KEPT_ENV = frozenset({"CODEX_HOME", "CODEX_CA_CERTIFICATE"})

NOT_SIGNED_IN = "Codex is not signed in: run `codex login` and sign in with ChatGPT"
KEY_SIGN_IN = (
    "Codex is signed in with an API key, which is billed per use. Athena uses Codex only on a ChatGPT "
    "plan: run `codex logout`, then `codex login` and sign in with ChatGPT"
)
UNKNOWN_SIGN_IN = "Athena could not tell that Codex is signed in with ChatGPT: run `codex login`"
#: How Codex says it does not know a feature or a field Athena names.
UNKNOWN_SETTING = ("unknown feature flag", "unknown configuration field", "error loading config")
SHOWN_MAX = 200


def codex_env(token: str | None = None) -> dict[str, str]:
    env = {
        k: v
        for k, v in child_env().items()
        if not k.upper().startswith(("CODEX_", "OPENAI_")) or k.upper() in KEPT_ENV
    }
    if token is not None:
        env[TOKEN_ENV] = token
    return env


def argv(program: str, model: str, url: str | None = None) -> list[str]:
    """One run in the folder it starts in. `url` is Athena's MCP server, the only one it is told of."""
    out = [
        program,
        "exec",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "--strict-config",
        "--skip-git-repo-check",
        "-s",
        "read-only",
        "--json",
        "--model",
        model,
    ]
    for name in FEATURES_OFF:
        out += ["--disable", name]
    settings = list(SETTINGS)
    if url is not None:
        settings += [
            f"mcp_servers.{SERVER}.url='{url}'",
            f"mcp_servers.{SERVER}.bearer_token_env_var='{TOKEN_ENV}'",
            f"mcp_servers.{SERVER}.default_tools_approval_mode='approve'",
        ]
    for setting in settings:
        out += ["-c", setting]
    return [*out, "-"]


def plain_model(catalog: str, model: str) -> str:
    """Codex's catalog cut to `model`, with the tools the entry itself hands the model taken out."""
    try:
        entries = [m for m in json.loads(catalog)["models"] if isinstance(m, dict)]
    except (ValueError, KeyError, TypeError) as e:
        raise EngineError("Codex did not list its models: update Codex, or run `codex login` again") from e
    found = next((m for m in entries if m.get("slug") == model), None)
    if found is None:
        offered = ", ".join(str(m.get("slug")) for m in entries if m.get("visibility") == "list")
        raise EngineError(
            f"Codex does not offer the model {model[:60]} here. It offers {offered or 'none'}: "
            "choose one of those, or leave the model empty"
        )
    changed = [k for k in CATALOG_TOOLS if k not in found]
    if changed:
        raise EngineError(_changed(changed[0]))
    entry = {k: v for k, v in found.items() if k != "multi_agent_version"}
    return json.dumps({"models": [entry | CATALOG_TOOLS]})


def _changed(what: str) -> str:
    return (
        f"This version of Codex changed a setting Athena uses to keep its own tools off ({what}), so "
        "nothing was sent. Update Athena, or choose another engine in Settings"
    )


def _short(text: Any) -> str:
    return " ".join(str(text or "").split())[:SHOWN_MAX]


def breach(item: dict[str, Any]) -> str | None:
    """Why this item ends the run; None for what a run may do. A kind not known here ends it too."""
    kind = item.get("type")
    if kind in ("agent_message", "reasoning", "error"):  # an `error` item is a warning, in words
        return None
    if kind == "mcp_tool_call":
        if item.get("server") == SERVER:
            return None
        if item.get("server") == "codex" and item.get("tool") in OWN_READERS:
            return None
        did = "call a tool that is not Athena's"
    else:
        did = {
            "file_change": "change a file",
            "command_execution": "run a command",
            "web_search": "search the web",
            "collab_tool_call": "start another agent",
        }.get(str(kind), "do something Athena does not know")
    return f"Codex tried to {did}, so Athena stopped it. It may only use Athena's own tools"


def failure(errors: str) -> str:
    """Why a run ended with no answer, from what Codex wrote beside it."""
    low = errors.lower()
    if "not logged in" in low:
        return NOT_SIGNED_IN
    said = next((ln for ln in errors.splitlines() if ln.lower().startswith("error")), "")
    why = _short(said.removeprefix("Error:"))
    if any(words in low for words in UNKNOWN_SETTING):
        return _changed(why or "it did not say which")
    return "Codex stopped without an answer" + (f": {why}" if why else "")


class CodexEngine(OpLineEngine):
    id: EngineId = "codex"
    #: On the plan: Codex reports tokens and no cost.
    cost_estimated = False
    #: A chat turn runs `agent()` against Athena's MCP server (ADR 0015).
    tools_on = True

    def __init__(
        self, program: str, *, model: str, runner: Runner | None = None, streamer: Streamer | None = None
    ) -> None:
        super().__init__(program, model=model, runner=runner)
        self._streamer: Streamer = streamer or stream_cli
        self._catalog: str | None = None

    def _ready(self, workdir: Path) -> str:
        """The model's catalog entry, once Codex is known to be on a ChatGPT plan. Asked once per engine."""
        if self._catalog is None:
            status = self._run(CliCall([self.program, "login", "status"], None, codex_env(), workdir))
            said = ("\n".join(status.stdout) + "\n" + status.stderr).lower()  # may quote part of a key
            if "not logged in" in said:
                raise EngineError(NOT_SIGNED_IN)
            if "api key" in said:
                raise EngineError(KEY_SIGN_IN)
            if status.code != 0 or "using chatgpt" not in said:
                raise EngineError(UNKNOWN_SIGN_IN)
            listed = self._run(CliCall([self.program, "debug", "models"], None, codex_env(), workdir))
            self._catalog = plain_model("\n".join(listed.stdout), self.model)
        return self._catalog

    def _exec(
        self, system: str, prompt: str, workdir: Path, access: McpAccess | None = None
    ) -> Iterator[str | Usage]:
        """One run: its messages as they come, then its usage. A breach ends the process tree first,
        then the run, so nothing Codex started goes on behind the reason."""
        (workdir / CATALOG_FILE).write_text(self._ready(workdir), encoding="utf-8")
        (workdir / SYSTEM_FILE).write_text(system or "You are Athena.", encoding="utf-8")
        errors = workdir / ERRORS_FILE
        call = CliCall(
            argv(self.program, self.model, access.url if access else None),
            prompt,
            codex_env(access.token if access else None),
            workdir,
            errors=errors,
        )
        usage: Usage | None = None
        failed: str | None = None
        stream = self._streamer(call)
        try:
            for line in stream:
                if not line.startswith("{"):
                    continue
                try:
                    event = json.loads(line)
                except ValueError as e:
                    raise EngineError("Codex wrote something Athena could not read, so it was stopped") from e
                kind = str(event.get("type") or "")
                if kind.startswith("item."):
                    item = event.get("item")
                    why = breach(item if isinstance(item, dict) else {})
                    if why is not None:
                        raise EngineError(why)
                    if kind == "item.completed" and item["type"] == "agent_message" and item.get("text"):
                        yield str(item["text"])
                elif kind == "turn.completed":
                    raw = event.get("usage") or {}
                    usage = Usage(
                        int(raw.get("input_tokens") or 0),
                        int(raw.get("output_tokens") or 0),
                        cache_read_tokens=int(raw.get("cached_input_tokens") or 0),
                        cache_write_tokens=int(raw.get("cache_write_input_tokens") or 0),
                    )
                elif kind == "turn.failed":
                    failed = _short((event.get("error") or {}).get("message")) or "no reason given"
        finally:
            close = getattr(stream, "close", None)
            if close is not None:
                close()
        if failed is not None:
            raise EngineError(f"Codex could not answer: {failed}")
        if usage is None:
            raise EngineError(
                failure(errors.read_text(encoding="utf-8", errors="replace") if errors.exists() else "")
            )
        yield usage

    def agent(self, messages: list[dict[str, Any]], access: McpAccess) -> Iterator[TextDelta | Usage]:
        """One run with Athena's tools on: its words as they come, then its usage. The tools run in the
        daemon, through the MCP server, while this reads the stream."""
        system = (system_text(messages, []) or "You are Athena.") + f"\n\n{AGENT_NOTE} {CODEX_NOTE}"
        prompt = transcript(messages, include_system=False)
        spoke = False
        with tempfile.TemporaryDirectory(prefix="athena-agent-", ignore_cleanup_errors=True) as tmp:
            for part in self._exec(system, prompt, Path(tmp), access):
                if isinstance(part, Usage):
                    yield part
                else:
                    yield TextDelta(("\n\n" if spoke else "") + part)
                    spoke = True

    def _call(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]], notes: list[str], workdir: Path
    ) -> Reply:
        prompt = transcript(messages, notes=notes, include_system=False)
        texts: list[str] = []
        usage: Usage | None = None
        for part in self._exec(system_text(messages, tools), prompt, workdir):
            if isinstance(part, Usage):
                usage = part
            else:
                texts.append(part)
        return Reply("\n".join(texts), usage)
