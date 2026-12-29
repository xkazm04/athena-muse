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

Two calls have one tool of Codex's own on, and nothing else, no MCP server either (measured on 0.177.4,
2026-12-26):

- `search()`: `web_search='live'`. The search comes as a `web_search` item whose `results` hold each page's
  url, title and snippet. The pages are taken from there, never from what the model writes (7 to 13 s).
- `draw()`: the feature `image_generation`. No event says a picture was made: it lies under
  `CODEX_HOME/generated_images/<thread>/`, one folder for each run, named by the thread the run reports
  (28 to 38 s, a PNG of 1672 by 941 pixels and 2.5 MB). It is taken from this run's own folder and removed
  there; nothing else in that folder of the person's is touched. Asked for a tall one, it draws 1024 by 1536.
  It may begin from an earlier picture (`-i <file>`, which changes that picture and keeps the face): the file
  lies in the run's own folder and goes with it. 24 to 83 s for 38 tall pictures, 19 of them begun from an
  earlier one; eight times several ran side by side, up to seven at once, and none was slower for it
  (2026-12-27 and 28, ADR 0192).

A Stop (`cli.call_limits`) reaches both, as it does every other run: the process tree is ended, and what the
run was given and what it had drawn are gone before the reason is said.
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import tempfile
import time
from collections.abc import Callable, Generator, Iterator
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from athena.contracts import EngineId
from athena.engine import CannotRun, EngineError, McpAccess, TextDelta, Usage
from athena.engine.claude_code import AGENT_NOTE, SERVER
from athena.engine.cli import (
    CliCall,
    OpLineEngine,
    Reply,
    Runner,
    Streamer,
    child_env,
    is_document,
    stream_cli,
)
from athena.engine.oplines import system_text, transcript

log = logging.getLogger(__name__)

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
#: The one tool of Codex's own a call may have on, and how it is switched.
SEARCHING, DRAWING = "web_search", "image_generation"
SEARCH_OFF, SEARCH_ON = "web_search='disabled'", "web_search='live'"
SEARCH_SYSTEM = (
    "You find public web pages for one search. Search the web once, with exactly the query you are given "
    "and nothing added to it. Open no page. Then answer with the single word done."
)
#: How a picture stands. What it is asked for in, in the words the image tool is given.
Shape = Literal["wide", "tall"]
SHAPES: dict[Shape, str] = {
    "wide": "clearly wider than it is high",
    "tall": "in portrait format, clearly higher than it is wide (two to three)",
}
#: Said to whatever draws, with every picture.
NEVER = (
    "There is no writing in it: no letters, numbers, signs, labels or logos. It shows no real person and no "
    "known character or product."
)
#: Said with a picture that is to be changed.
KEEPS = (
    "Everything the words do not name stays exactly as it is: the same being, the same face, the same place "
    "and size in the picture, the same light."
)
_DONE = "Then answer with the single word done."
#: A picture the next one begins from: its file as it is named in the run's folder, by its media type.
GIVEN_NAMES = {"image/png": "given.png", "image/jpeg": "given.jpg", "image/webp": "given.webp"}


@dataclass(frozen=True)
class Given:
    """An earlier picture: its bytes, and the media type they are (one of GIVEN_NAMES)."""

    data: bytes
    kind: str


def draw_system(shape: Shape, given: bool = False) -> str:
    """What a drawing run is told: to draw one picture of this shape, or to change the one it is given."""
    if given:
        return (
            "You are given one picture and words that say what is to be different in it. With your image "
            f"tool, change that very picture: edit it, do not draw a new one. {KEEPS} It is "
            f"{SHAPES[shape]}. {NEVER} {_DONE}"
        )
    return (
        "You draw exactly one picture with your image tool, from the words you are given, "
        f"{SHAPES[shape]}. {NEVER} {_DONE}"
    )


#: Where Codex leaves what it drew, and how it names a run's folder there.
DRAWN_FOLDER = "generated_images"
_THREAD = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\Z")
#: A file's time may be rounded down by the disk: how much older than the run it may read.
CLOCK_SLACK_S = 2.0
#: How long a file or folder a run held is tried again: Windows lets go of an ended program's a moment late.
LET_GO_S = 3.0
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


def argv(
    program: str,
    model: str,
    url: str | None = None,
    tool: str | None = None,
    effort: str = "",
    given: str | None = None,
) -> list[str]:
    """One run in the folder it starts in. `url` is Athena's MCP server, the only one it is told of; `tool`
    the one tool of Codex's own that is on (SEARCHING or DRAWING); `given` the picture it is handed, a file
    in that folder."""
    out = [
        program,
        "exec",
        *(["-i", given] if given is not None else []),  # it takes several files: another option ends it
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
        out += ["--enable" if name == tool else "--disable", name]
    settings = [SEARCH_ON if s == SEARCH_OFF and tool == SEARCHING else s for s in SETTINGS]
    if url is not None:
        settings += [
            f"mcp_servers.{SERVER}.url='{url}'",
            f"mcp_servers.{SERVER}.bearer_token_env_var='{TOKEN_ENV}'",
            f"mcp_servers.{SERVER}.default_tools_approval_mode='approve'",
        ]
    if effort:
        settings.append(f"model_reasoning_effort='{effort}'")
    for setting in settings:
        out += ["-c", setting]
    return [*out, "-"]


def plain_model(catalog: str, model: str) -> str:
    """Codex's catalog cut to `model`, with the tools the entry itself hands the model taken out."""
    try:
        entries = [m for m in json.loads(catalog)["models"] if isinstance(m, dict)]
    except (ValueError, KeyError, TypeError) as e:
        raise CannotRun("Codex did not list its models: update Codex, or run `codex login` again") from e
    found = next((m for m in entries if m.get("slug") == model), None)
    if found is None:
        offered = ", ".join(str(m.get("slug")) for m in entries if m.get("visibility") == "list")
        raise CannotRun(
            f"Codex does not offer the model {model[:60]} here. It offers {offered or 'none'}: "
            "choose one of those, or leave the model empty"
        )
    changed = [k for k in CATALOG_TOOLS if k not in found]
    if changed:
        raise CannotRun(_changed(changed[0]))
    entry = {k: v for k, v in found.items() if k != "multi_agent_version"}
    return json.dumps({"models": [entry | CATALOG_TOOLS]})


def _changed(what: str) -> str:
    return (
        f"This version of Codex changed a setting Athena uses to keep its own tools off ({what}), so "
        "nothing was sent. Update Athena, or choose another engine in Settings"
    )


def _short(text: Any) -> str:
    return " ".join(str(text or "").split())[:SHOWN_MAX]


def breach(item: dict[str, Any], tool: str | None = None) -> str | None:
    """Why this item ends the run; None for what a run may do. A kind not known here ends it too. `tool`:
    the one of Codex's own that is on."""
    kind = item.get("type")
    if kind in ("agent_message", "reasoning", "error"):  # an `error` item is a warning, in words
        return None
    if tool is not None and kind == tool:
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


def _silent(errors: str) -> EngineError:
    """`failure`, and whether it stands until somebody changes something."""
    stands = any(words in errors.lower() for words in ("not logged in", *UNKNOWN_SETTING))
    return (CannotRun if stands else EngineError)(failure(errors))


def found_in(item: dict[str, Any]) -> list[dict[str, str]]:
    """The pages a `web_search` item brought, in its order, each {url, title, snippet}."""
    out: list[dict[str, str]] = []
    results = item.get("results")
    for hit in results if isinstance(results, list) else []:
        url = hit.get("url") if isinstance(hit, dict) else None
        if not isinstance(url, str) or not url.startswith(("http://", "https://")):
            continue
        page = {"url": url, "title": _short(hit.get("title"))}
        if snippet := _short(hit.get("snippet")):
            page["snippet"] = snippet
        out.append(page)
    return out


def _drawn(thread: str) -> Path | None:
    """The folder this very run left its picture in: by its thread, straight under Codex's own folder."""
    if not _THREAD.match(thread):
        return None
    home = os.environ.get("CODEX_HOME", "").strip()
    folder = (Path(home) if home else Path.home() / ".codex") / DRAWN_FOLDER / thread
    return folder if folder.is_dir() and not folder.is_symlink() else None


def _made(folder: Path, since: float) -> list[Path]:
    """The files in it no older than the run, the first made first."""
    here = [p for p in folder.iterdir() if p.is_file() and not p.is_symlink()]
    new = [(p.stat().st_mtime, p) for p in here if p.stat().st_mtime >= since - CLOCK_SLACK_S]
    return [p for _, p in sorted(new, key=lambda x: (x[0], x[1].name))]


def _let_go(remove: Callable[[], object]) -> None:
    """Removes what an ended program may still hold for a moment (LET_GO_S). Any other fault is raised."""
    until = time.monotonic() + LET_GO_S
    while True:
        try:
            remove()
            return
        except PermissionError:
            if time.monotonic() >= until:
                raise
            time.sleep(0.05)


def _swept(folder: Path) -> None:
    """A run's own folder, gone with all that is in it: the picture it was given too."""
    try:
        _let_go(lambda: shutil.rmtree(folder))
    except FileNotFoundError:
        pass
    except OSError as e:
        log.warning("a drawing's own folder could not be removed: %s", e.strerror)


def take_drawn(thread: str, since: float) -> bytes | None:
    """The picture this run made, and Codex's folder as it was before: only files in this run's own folder
    go, and the folder with them once it is empty."""
    folder = _drawn(thread)
    if folder is None:
        return None
    taken: bytes | None = None
    try:
        for path in _made(folder, since):
            if taken is None:
                taken = path.read_bytes()
            _let_go(path.unlink)
        _let_go(folder.rmdir)  # refuses when anything else is in it
    except OSError as e:
        log.info("what Codex drew was left where it was: %s", e.strerror)
    return taken


class CodexEngine(OpLineEngine):
    id: EngineId = "codex"
    #: On the plan: Codex reports tokens and no cost.
    cost_estimated = False
    #: A chat turn runs `agent()` against Athena's MCP server (ADR 0015).
    tools_on = True

    def __init__(
        self,
        program: str,
        *,
        model: str,
        runner: Runner | None = None,
        streamer: Streamer | None = None,
        effort: str = "",
    ) -> None:
        super().__init__(program, model=model, runner=runner)
        self.effort = effort
        self._streamer: Streamer = streamer or stream_cli
        self._catalog: str | None = None

    def _ready(self, workdir: Path) -> str:
        """The model's catalog entry, once Codex is known to be on a ChatGPT plan. Asked once per engine."""
        if self._catalog is None:
            status = self._run(CliCall([self.program, "login", "status"], None, codex_env(), workdir))
            said = ("\n".join(status.stdout) + "\n" + status.stderr).lower()  # may quote part of a key
            if "not logged in" in said:
                raise CannotRun(NOT_SIGNED_IN)
            if "api key" in said:
                raise CannotRun(KEY_SIGN_IN)
            if status.code != 0 or "using chatgpt" not in said:
                raise CannotRun(UNKNOWN_SIGN_IN)
            listed = self._run(CliCall([self.program, "debug", "models"], None, codex_env(), workdir))
            self._catalog = plain_model("\n".join(listed.stdout), self.model)
        return self._catalog

    def _exec(
        self, system: str, prompt: str, workdir: Path, access: McpAccess | None = None
    ) -> Iterator[str | Usage]:
        """One run: its messages as they come, then its usage."""
        with closing(self._events(system, prompt, workdir, access)) as events:
            for event in events:
                if isinstance(event, Usage):
                    yield event
                    continue
                item = event.get("item") or {}
                said = event.get("type") == "item.completed" and item.get("type") == "agent_message"
                if said and item.get("text"):
                    yield str(item["text"])

    def _events(
        self,
        system: str,
        prompt: str,
        workdir: Path,
        access: McpAccess | None = None,
        tool: str | None = None,
        given: str | None = None,
    ) -> Generator[dict[str, Any] | Usage]:
        """What one run reports, each event as it comes, then its usage. A breach ends the process tree
        first, then the run, so nothing Codex started goes on behind the reason. `given`: a picture in
        `workdir` that goes along with the words."""
        (workdir / CATALOG_FILE).write_text(self._ready(workdir), encoding="utf-8")
        (workdir / SYSTEM_FILE).write_text(system or "You are Athena.", encoding="utf-8")
        errors = workdir / ERRORS_FILE
        call = CliCall(
            argv(self.program, self.model, access.url if access else None, tool, self.effort, given),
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
                    why = breach(item if isinstance(item, dict) else {}, tool)
                    if why is not None:
                        raise EngineError(why)
                    yield event
                elif kind == "thread.started":
                    yield event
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
            raise _silent(errors.read_text(encoding="utf-8", errors="replace") if errors.exists() else "")
        yield usage

    def search(self, query: str, limit: int) -> Iterator[dict[str, str] | Usage]:
        """One call that searches the web for `query` with Codex's own search and nothing else: at most
        `limit` of the pages it brought, in its order and no document, then the call's usage."""
        pages: dict[str, dict[str, str]] = {}  # by address: one is often named twice
        searched = False
        with tempfile.TemporaryDirectory(prefix="athena-search-", ignore_cleanup_errors=True) as tmp:
            for event in self._events(SEARCH_SYSTEM, f"Search: {query}", Path(tmp), tool=SEARCHING):
                if isinstance(event, Usage):
                    if not searched:  # no search is not "nothing was found"
                        yield event
                        raise EngineError("Codex answered without searching the web")
                    yield from list(pages.values())[:limit]
                    yield event
                    return
                item = event.get("item") or {}
                if event.get("type") == "item.completed" and item.get("type") == SEARCHING:
                    searched = True
                    for page in found_in(item):
                        if not is_document(page["url"]):
                            pages.setdefault(page["url"], page)

    def draw(
        self, words: str, *, shape: Shape = "wide", like: Given | None = None
    ) -> Iterator[bytes | Usage]:
        """One picture of `words`, drawn with Codex's image tool and nothing else: its bytes as Codex left
        them, then the call's usage. With `like` it is that picture changed, and `words` say what is to be
        different. Whatever way the run ends, a Stop too, neither what it drew nor what it was given stays
        behind."""
        thread, since = "", time.time()
        usage: Usage | None = None
        drawn: bytes | None = None
        given = GIVEN_NAMES[like.kind] if like is not None else None
        asked = f"The picture: {words}" if like is None else f"What is to be different: {words}"
        try:
            with tempfile.TemporaryDirectory(prefix="athena-draw-", ignore_cleanup_errors=True) as tmp:
                try:
                    if like is not None and given is not None:
                        (Path(tmp) / given).write_bytes(like.data)
                    system = draw_system(shape, like is not None)
                    for event in self._events(system, asked, Path(tmp), tool=DRAWING, given=given):
                        if isinstance(event, Usage):
                            usage = event
                        elif event.get("type") == "thread.started":
                            thread = str(event.get("thread_id") or "")
                finally:
                    _swept(Path(tmp))
        finally:
            drawn = take_drawn(thread, since)
        if usage is not None and drawn is None:
            yield usage
            raise EngineError("Codex answered without a picture")
        if drawn is not None:
            yield drawn
        if usage is not None:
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
