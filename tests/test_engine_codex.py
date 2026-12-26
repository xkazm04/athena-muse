"""Codex on the person's plan, over a fake program: no real `codex` is ever run. Every stream, catalog
and message it plays was captured from codex-cli 0.177.4 on 2026-12-21, cut and with ids and paths
taken out, never written by hand."""

from __future__ import annotations

import json
import os
import sys
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

from athena import mcp
from athena.app import Daemon
from athena.engine import (
    DEFAULT_CODEX_MODEL,
    LABELS,
    CannotRun,
    EngineError,
    McpAccess,
    TextDelta,
    ToolCall,
    Usage,
    build_engine,
    decide,
)
from athena.engine import codex as codex_mod
from athena.engine.cli import CliCall, CliResult
from athena.engine.codex import CodexEngine, breach, plain_model
from athena.engine.manifest import manifest
from athena.keys import KeyStore
from athena.turn import run_turn

FIXTURES = Path(__file__).parent / "fixtures"
CATALOG = (FIXTURES / "engine_codex_models.json").read_text(encoding="utf-8")
ACCESS = McpAccess("http://127.0.0.1:9/mcp", "lease-x", ["recall"])
MESSAGES: list[dict[str, Any]] = [
    {"role": "system", "content": "You are Athena."},
    {"role": "user", "content": "I like green tea"},
]
# What `codex login status` printed: with ChatGPT, with nothing, and with a made-up API key.
ON_PLAN = CliResult([], "Logged in using ChatGPT\n", 0)
SIGNED_OUT = CliResult([], "Not logged in\n", 1)
ON_KEY = CliResult([], "API key configured - sk-fake-***00000\n", 0)


def lines(name: str) -> list[str]:
    return (FIXTURES / name).read_text(encoding="utf-8").splitlines()


class Fake:
    """Codex's three commands: `login status`, `debug models`, and `exec` as a stream."""

    def __init__(
        self,
        stream: list[str],
        *,
        status: CliResult = ON_PLAN,
        catalog: str = CATALOG,
        errors: str = "",
        during: Callable[[CliCall], None] | None = None,
    ) -> None:
        self.stream_lines = stream
        self.status = status
        self.catalog = catalog
        self.errors = errors
        self.during = during
        self.asked: list[CliCall] = []
        self.runs: list[CliCall] = []
        self.files: dict[str, str] = {}
        self.read = 0
        self.closed = False

    def runner(self, call: CliCall) -> CliResult:
        self.asked.append(call)
        return self.status if call.argv[1:] == ["login", "status"] else CliResult([self.catalog], "", 0)

    def streamer(self, call: CliCall) -> Iterator[str]:
        self.runs.append(call)
        self.files = {p.name: p.read_text(encoding="utf-8") for p in call.cwd.iterdir()}
        assert call.errors is not None
        call.errors.write_text(self.errors, encoding="utf-8")
        if self.during is not None:
            self.during(call)
        try:
            for line in self.stream_lines:
                self.read += 1
                yield line
        finally:
            self.closed = True

    def engine(self, model: str = DEFAULT_CODEX_MODEL) -> CodexEngine:
        return CodexEngine("codex", model=model, runner=self.runner, streamer=self.streamer)


def reason(run: Iterator[Any]) -> str:
    with pytest.raises(EngineError) as e:
        list(run)
    return e.value.reason


# --- what a run is handed -----------------------------------------------------------------------


def test_complete_reads_the_captured_reply_and_its_op_line() -> None:
    fake = Fake(lines("engine_codex.jsonl"))
    out = list(fake.engine().complete(MESSAGES, []))
    assert isinstance(out[0], TextDelta) and out[0].text.endswith("TIDEMARK")
    assert out[1:] == [ToolCall("call_1", "remember", {"text": "You like green tea."}), Usage(349, 52)]
    [run] = fake.runs
    # Athena's own words have their own place; the person's arrive on stdin.
    assert fake.files[codex_mod.SYSTEM_FILE] == "You are Athena."
    assert (
        run.stdin is not None and "## Person\nI like green tea" in run.stdin and "## System" not in run.stdin
    )
    assert "mcp_servers" not in " ".join(run.argv) and codex_mod.TOKEN_ENV not in run.env
    assert not run.cwd.exists()


def test_every_tool_of_codexs_own_is_off_by_name() -> None:
    fake = Fake(lines("engine_codex.jsonl"))
    list(fake.engine().complete(MESSAGES, []))
    argv = fake.runs[0].argv
    off = {argv[i + 1] for i, a in enumerate(argv) if a == "--disable"}
    assert {"shell_tool", "unified_exec", "view_image", "image_generation", "browser_use"} <= off
    assert {"in_app_browser", "multi_agent", "plugins", "apps", "goals", "hooks", "code_mode_host"} <= off
    for flag in ("--ephemeral", "--ignore-user-config", "--ignore-rules", "--strict-config"):
        assert flag in argv
    assert argv[argv.index("-s") + 1] == "read-only" and argv[-1] == "-"
    assert "web_search='disabled'" in argv and "agents.enabled=false" in argv
    [entry] = json.loads(fake.files[codex_mod.CATALOG_FILE])["models"]
    assert entry["slug"] == DEFAULT_CODEX_MODEL and entry["apply_patch_tool_type"] is None
    assert entry["tool_mode"] == "direct" and entry["experimental_supported_tools"] == []
    assert "multi_agent_version" not in entry


def test_nothing_on_the_command_line_needs_quoting_for_cmd() -> None:
    """On Windows `codex` is a `.cmd` shim, so cmd.exe reads the line: no path, quote or operator in it."""
    for arg in codex_mod.argv("codex", DEFAULT_CODEX_MODEL, ACCESS.url):
        assert not set(arg) & set(' "&|<>^%!()'), arg


def test_the_token_is_only_in_the_childs_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("OPENAI_API_KEY", "CODEX_API_KEY", "CODEX_ACCESS_TOKEN", "OPENAI_BASE_URL"):
        monkeypatch.setenv(name, "from-the-shell")
    monkeypatch.setenv("CODEX_HOME", "codex-home")
    fake = Fake(lines("engine_codex_agent.jsonl"))
    out = list(fake.engine().agent(MESSAGES, ACCESS))
    assert isinstance(out[0], TextDelta) and out[-1] == Usage(1564, 102)
    [run] = fake.runs
    assert run.env[codex_mod.TOKEN_ENV] == "lease-x" and codex_mod.TOKEN_ENV not in os.environ
    assert "lease-x" not in " ".join([*run.argv, run.stdin or "", *fake.files.values()])
    assert f"mcp_servers.athena.bearer_token_env_var='{codex_mod.TOKEN_ENV}'" in run.argv
    for call in [*fake.asked, run]:
        assert "from-the-shell" not in call.env.values() and call.env["CODEX_HOME"] == "codex-home"
    assert all(codex_mod.TOKEN_ENV not in call.env for call in fake.asked)


def test_usage_counts_cached_input_and_reports_no_cost() -> None:
    written = [
        ln for ln in lines("engine_codex_refused_write.jsonl") if "agent_message" in ln or "usage" in ln
    ]
    usage = list(Fake(written).engine().complete(MESSAGES, []))[-1]
    assert usage == Usage(38760, 342, None, cache_read_tokens=35869)
    assert CodexEngine.cost_estimated is False


# --- what ends a run ----------------------------------------------------------------------------


def test_the_captured_write_ends_the_run_where_it_starts() -> None:
    captured = lines("engine_codex_refused_write.jsonl")
    fake = Fake(captured)
    seen: list[Any] = []
    with pytest.raises(EngineError) as e:
        for item in fake.engine().agent(MESSAGES, ACCESS):
            seen.append(item)
    assert e.value.reason.startswith("Codex tried to change a file, so Athena stopped it.")
    assert '"file_change"' in captured[fake.read - 1] and "item.started" in captured[fake.read - 1]
    assert fake.closed and not any(isinstance(s, Usage) for s in seen)


@pytest.mark.parametrize(
    ("kind", "did"),
    [
        ("web_search", "search the web"),
        ("command_execution", "run a command"),
        ("collab_tool_call", "start another agent"),
    ],
)
def test_codexs_other_tools_end_the_run_too(kind: str, did: str) -> None:
    [line] = [ln for ln in lines("engine_codex_own_tools.jsonl") if f'"type":"{kind}"' in ln]
    fake = Fake([line, *lines("engine_codex.jsonl")])
    assert f"Codex tried to {did}" in reason(fake.engine().agent(MESSAGES, ACCESS))
    assert fake.read == 1 and fake.closed


def test_a_kind_this_version_does_not_know_is_not_let_through() -> None:
    assert "does not know" in (breach({"type": "a_tool_from_next_year"}) or "")
    assert "does not know" in (breach({}) or "")
    assert breach({"type": "mcp_tool_call", "tool": "recall"}) is not None  # no server named
    assert breach({"type": "mcp_tool_call", "server": "athena", "tool": "recall"}) is None


def test_codexs_own_readers_pass_by_name_and_no_other_tool_of_its_does() -> None:
    """They read only what Athena's server offers, the one server a run is told of."""
    for tool in ("list_mcp_resources", "list_mcp_resource_templates", "read_mcp_resource"):
        assert breach({"type": "mcp_tool_call", "server": "codex", "tool": tool}) is None
        assert breach({"type": "mcp_tool_call", "server": "other", "tool": tool}) is not None
    assert breach({"type": "mcp_tool_call", "server": "codex", "tool": "exec"}) is not None


def test_a_line_that_cannot_be_read_ends_the_run() -> None:
    cut = lines("engine_codex_refused_write.jsonl")[7][:60]
    assert "could not read" in reason(Fake([cut, *lines("engine_codex.jsonl")]).engine().complete([], []))


def test_a_breach_kills_the_whole_process_tree(tmp_path: Path) -> None:
    """A real process behind a real shim (as npm's `codex.cmd` is): the program goes on ticking after the
    write it reported, and stops ticking because the tree was ended."""
    ticks = tmp_path / "ticks"
    [write] = [
        ln for ln in lines("engine_codex_refused_write.jsonl") if '"in_progress"' in ln and "x.txt" in ln
    ]
    (tmp_path / "event.jsonl").write_text(write + "\n", encoding="utf-8")
    program = tmp_path / "program.py"
    program.write_text(
        "import pathlib, sys, time\n"
        "here = pathlib.Path(__file__).parent\n"
        "said = False\n"
        "while True:\n"
        "    with (here / 'ticks').open('a') as f:\n"
        "        f.write('.')\n"
        "    if not said:\n"
        "        print((here / 'event.jsonl').read_text(encoding='utf-8'), end='', flush=True)\n"
        "        said = True\n"
        "    time.sleep(0.02)\n",
        encoding="utf-8",
    )
    if os.name == "nt":
        shim = tmp_path / "codex.cmd"
        shim.write_text(f'@"{sys.executable}" "%~dp0program.py" %*\n', encoding="utf-8")
    else:
        shim = tmp_path / "codex"
        shim.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{program}" "$@"\n', encoding="utf-8")
        shim.chmod(0o755)
    engine = CodexEngine(str(shim), model=DEFAULT_CODEX_MODEL, runner=Fake([]).runner)
    assert "change a file" in reason(engine.agent(MESSAGES, ACCESS))
    time.sleep(0.1)
    after = ticks.stat().st_size
    time.sleep(0.3)
    assert after > 0 and ticks.stat().st_size == after


# --- what stops before a word is sent -----------------------------------------------------------


@pytest.mark.parametrize(
    ("status", "words"),
    [
        (SIGNED_OUT, "Codex is not signed in: run `codex login`"),
        (ON_KEY, "signed in with an API key, which is billed per use"),
        (CliResult(["something new"], "", 0), "could not tell"),
    ],
)
def test_a_run_needs_a_chatgpt_sign_in(status: CliResult, words: str) -> None:
    fake = Fake(lines("engine_codex.jsonl"), status=status)
    said = reason(fake.engine().complete(MESSAGES, []))
    assert words in said and "sk-" not in said and not fake.runs
    probe = Fake([], status=status).engine().probe()
    assert probe["ok"] is False and words in probe["error"]


@pytest.mark.parametrize(
    "errors",
    [
        "Error: Unknown feature flag: shell_tool\n",
        "Error: unknown configuration field `skills.bundled.enabled` for -c/--config. Use a dedicated flag "
        "or set the key in config.toml.\n",
        "Error loading config.toml: invalid type: boolean `false`, expected struct AgentRoleToml\n"
        "in `agents`\n",
    ],
)
def test_a_switch_codex_no_longer_knows_stops_the_run_and_says_so(errors: str) -> None:
    said = reason(Fake([], errors=errors).engine().agent(MESSAGES, ACCESS))
    assert "changed a setting Athena uses to keep its own tools off" in said and "Update Athena" in said
    assert "nothing was sent" in said


def test_a_catalog_that_changed_or_lacks_the_model_stops_the_run() -> None:
    renamed = CATALOG.replace("apply_patch_tool_type", "patch_tool")
    fake = Fake([], catalog=renamed)
    assert "(apply_patch_tool_type)" in reason(fake.engine().complete([], [])) and not fake.runs
    gone = reason(Fake([]).engine("gpt-5.6-sol").complete([], []))
    assert "does not offer the model gpt-5.6-sol" in gone and "gpt-6.2-sol, gpt-6-luna:" in gone
    with pytest.raises(EngineError, match="did not list its models"):
        plain_model("", DEFAULT_CODEX_MODEL)


def test_codexs_own_failure_is_said_in_its_words() -> None:
    said = reason(Fake(lines("engine_codex_failed.jsonl")).engine().complete([], []))
    assert said.startswith("Codex could not answer: The 'no-such-model' model is not supported")
    signed_out = "Error: Not logged in. Run `codex login` or set CODEX_API_KEY.\n"
    assert reason(Fake([], errors=signed_out).engine().complete([], [])) == codex_mod.NOT_SIGNED_IN
    assert reason(Fake([]).engine().complete([], [])) == "Codex stopped without an answer"


# --- choosing it --------------------------------------------------------------------------------


def test_codex_is_offered_and_never_picked(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    keys = KeyStore(None)
    monkeypatch.setattr("athena.engine.cli.which", lambda program: f"/bin/{program}")
    assert decide(keys) == ("scripted", "default")
    assert decide(keys, "codex") == ("codex", "setting")
    engine = build_engine(keys, stored="codex")
    assert isinstance(engine, CodexEngine) and engine.model == DEFAULT_CODEX_MODEL
    with pytest.raises(EngineError, match=r"Local-only is on, and Codex sends your words .* OpenAI"):
        build_engine(keys, stored="codex", local_only=True)
    monkeypatch.setattr("athena.engine.cli.which", lambda program: None)
    with pytest.raises(EngineError, match=r"Codex is chosen in Settings but cannot run here.*Install Codex"):
        build_engine(keys, stored="codex")
    m = manifest("codex")
    assert (m.destination, m.billing, m.auth, m.hosts) == ("cloud", "plan", "cli_sign_in", ())
    assert LABELS["codex"] == "Codex"


def test_a_turn_runs_athenas_tools_under_the_turns_lease(daemon: Daemon) -> None:
    daemon.mcp_url = "http://127.0.0.1:9/mcp"
    space = daemon.spaces.create({"name": "Desk"})["id"]
    tokens: list[str] = []

    def during(call: CliCall) -> None:
        tokens.append(call.env[codex_mod.TOKEN_ENV])
        lease = daemon.mcp.get(tokens[0])
        assert lease is not None
        params = {"name": "remember", "arguments": {"text": "The lamp is green"}}
        mcp.handle(daemon, lease, {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": params})

    fake = Fake(lines("engine_codex_agent.jsonl"), during=during)
    events = list(run_turn(daemon, fake.engine(), "Remember the lamp is green", space))
    assert [e["type"] for e in events] == ["start", "tool", "text", "done"]
    assert events[1]["name"] == "remember" and daemon.mcp.get(tokens[0]) is None
    [row] = daemon.ledger.page(5)["rows"]
    assert (row["engine"], row["ok"], row["input_tokens"], row.get("cost_usd")) == ("codex", True, 1564, None)


def test_a_breach_stops_the_turn_with_the_reason(daemon: Daemon) -> None:
    daemon.mcp_url = "http://127.0.0.1:9/mcp"
    fake = Fake(lines("engine_codex_refused_write.jsonl"))
    events = list(run_turn(daemon, fake.engine(), "hello", ""))
    assert events[-1]["type"] == "error" and events[-1]["error"] == "engine_unavailable"
    assert "so Athena stopped it" in events[-1]["reason"]
    [row] = daemon.ledger.page(5)["rows"]
    assert row["engine"] == "codex" and row["ok"] is False


# --- a call with one tool of Codex's own on --------------------------------------------------------
# Both streams were captured from codex-cli 0.177.4 on 2026-12-26, cut to three pages and one of them twice.

THREAD = "00000000-0000-7000-8000-000000000002"  # the one in engine_codex_draw.jsonl
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 40


def switched(argv: list[str], how: str) -> set[str]:
    return {argv[i + 1] for i, a in enumerate(argv) if a == how}


def test_a_search_has_the_web_and_nothing_else_and_the_pages_come_from_its_own_item() -> None:
    fake = Fake(lines("engine_codex_search.jsonl"))
    *pages, usage = fake.engine().search("tallest lighthouse in the world height", 5)
    assert [p["url"].split("/")[2] for p in pages] == [
        "www.guinnessworldrecords.com", "www.worldatlas.com", "en.wikipedia.org",
    ]  # fmt: skip
    assert pages[2]["title"] == "List of tallest lighthouses" and "tower height" in pages[2]["snippet"]
    assert usage.input_tokens == 8656
    [run] = fake.runs
    assert "web_search='live'" in run.argv and "web_search='disabled'" not in run.argv
    assert switched(run.argv, "--enable") == set() and "image_generation" in switched(run.argv, "--disable")
    assert not any("mcp_servers" in a for a in run.argv)
    assert run.stdin == "Search: tallest lighthouse in the world height"
    assert len(list(fake.engine().search("tallest lighthouse", 2))) == 3  # two pages and the usage


def test_an_address_codex_only_wrote_is_no_page_and_no_search_is_not_nothing_found() -> None:
    wrote = json.dumps(
        {"type": "item.completed", "item": {"type": "agent_message", "text": "https://made-up.example/a"}}
    )
    first, turn, *_, done = lines("engine_codex_search.jsonl")
    said = reason(Fake([first, turn, wrote, done]).engine().search("lighthouse height", 3))
    assert said == "Codex answered without searching the web"
    empty = json.dumps({"type": "item.completed", "item": {"type": "web_search", "results": []}})
    assert [type(x) for x in Fake([first, turn, empty, wrote, done]).engine().search("x y", 3)] == [Usage]


def test_a_document_a_search_brings_takes_no_place_of_a_page() -> None:
    """Six of eight were PDFs in a real search, and each would have used up one of the pages a turn reads."""
    urls = ("https://a.example/Guide%20.PDF#page=47", "https://b.example/pdf-guides", "https://c.example/x")
    item = {"type": "web_search", "results": [{"url": u, "title": "A"} for u in urls]}
    first, turn, *_, done = lines("engine_codex_search.jsonl")
    run = [first, turn, json.dumps({"type": "item.completed", "item": item}), done]
    *pages, _ = Fake(run).engine().search("lamp hours", 2)
    assert [p["url"] for p in pages] == [*urls[1:]]


@pytest.mark.parametrize("call", ["search", "draw"])
def test_the_one_tool_that_is_on_lets_no_other_through(call: str) -> None:
    [write] = [ln for ln in lines("engine_codex_own_tools.jsonl") if '"type":"command_execution"' in ln]
    fake = Fake([write, *lines("engine_codex_search.jsonl")])
    run = fake.engine().search("lighthouse height", 3) if call == "search" else fake.engine().draw("A shed")
    assert "Codex tried to run a command" in reason(run) and fake.closed
    assert "search the web" in (breach({"type": "web_search"}) or "")  # in every other call, as before
    assert breach({"type": "web_search"}, "image_generation") is not None


@pytest.fixture
def home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Codex's folder, with what the person drew there themselves."""
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / "codex"))
    mine = tmp_path / "codex" / "generated_images" / "00000000-0000-7000-8000-00000000000a"
    mine.mkdir(parents=True)
    (mine / "call_mine.png").write_bytes(PNG + b"mine")
    return tmp_path / "codex" / "generated_images"


def everything(folder: Path) -> list[str]:
    return sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*"))


def drawing(home: Path, name: str = "call_1.png", data: bytes = PNG) -> Callable[[CliCall], None]:
    def during(_: CliCall) -> None:
        (home / THREAD).mkdir(exist_ok=True)
        (home / THREAD / name).write_bytes(data)

    return during


def test_a_picture_is_taken_from_this_runs_own_folder_which_is_then_as_it_was(home: Path) -> None:
    before = everything(home)
    fake = Fake(lines("engine_codex_draw.jsonl"), during=drawing(home))
    picture, usage = fake.engine().draw("A small shed at dusk")
    assert picture == PNG and usage.output_tokens == 103 and everything(home) == before
    [run] = fake.runs
    assert switched(run.argv, "--enable") == {"image_generation"} and "web_search='disabled'" in run.argv
    assert "image_generation" not in switched(run.argv, "--disable") and run.argv[-1] == "-"
    assert run.stdin == "The picture: A small shed at dusk"
    assert "no letters" in fake.files[codex_mod.SYSTEM_FILE]


def test_what_is_not_this_runs_stays_in_codexs_folder(home: Path) -> None:
    old = home / THREAD / "call_0.png"

    def during(_: CliCall) -> None:
        drawing(home)(_)
        old.write_bytes(PNG + b"older")
        os.utime(old, (time.time() - 3600,) * 2)

    picture, _ = Fake(lines("engine_codex_draw.jsonl"), during=during).engine().draw("A shed")
    assert picture == PNG and old.exists() and len(everything(home)) == 4


@pytest.mark.parametrize("thread", ["../00000000-0000-7000-8000-00000000000a", "", "t1", None])
def test_a_run_whose_folder_cannot_be_named_takes_and_removes_nothing(home: Path, thread: Any) -> None:
    first, *rest = lines("engine_codex_draw.jsonl")
    started = json.dumps({**json.loads(first), "thread_id": thread})
    before = everything(home)
    said = reason(Fake([started, *rest]).engine().draw("A shed"))
    assert said == "Codex answered without a picture" and everything(home) == before


def test_a_drawing_that_ended_early_leaves_nothing_behind_either(home: Path) -> None:
    before = everything(home)
    first, turn, *_ = lines("engine_codex_draw.jsonl")
    failed = json.dumps({"type": "turn.failed", "error": {"message": "limit reached"}})
    fake = Fake([first, turn, failed], during=drawing(home))
    assert "limit reached" in reason(fake.engine().draw("A shed")) and everything(home) == before


def test_what_stands_until_somebody_acts_is_told_from_what_may_pass() -> None:
    def kind(run: Iterator[Any]) -> type[EngineError]:
        with pytest.raises(EngineError) as e:
            list(run)
        return type(e.value)

    stream = lines("engine_codex_search.jsonl")
    assert kind(Fake(stream, status=SIGNED_OUT).engine().search("x y", 1)) is CannotRun
    assert kind(Fake([], errors="Error: unknown feature flag: x").engine().search("x y", 1)) is CannotRun
    assert kind(Fake([], errors="Error: the line broke").engine().search("x y", 1)) is EngineError
