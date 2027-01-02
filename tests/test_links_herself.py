"""A connected app sees and changes what Athena thinks with, how she hears and speaks and who draws for her,
on the one signature its card got (ADR 0242). `tool` checks that every answer says its words twice."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import engine as engine_mod
from athena import pictures
from athena.app import Daemon
from athena.contracts import LinkTool, VoiceDirection
from athena.engine import candidate, sign_in
from athena.engine.cli import CliCall, CliResult
from athena.keys import KeyStore
from athena.links import cli, herself, offer
from athena.links.store import ASKS_HOUR
from athena.settings import ENGINE_IDS
from athena.usage.params import BY_KEY
from athena.voice import manifest
from links_kit import data, linked, refusal, text, tool

TOOLS: list[LinkTool] = ["setup_show", "setup_change"]


class Here:
    """The programs of this computer: which are installed, which are signed in, and what a try answers."""

    def __init__(self) -> None:
        self.installed = {"claude", "codex"}
        self.signed_in = {"claude", "codex"}
        self.tried: list[tuple[str, str]] = []
        self.answers = True
        self.meanwhile: Callable[[], object] = lambda: None

    def which(self, name: str) -> str | None:
        return f"/bin/{name}" if name in self.installed else None

    def run(self, call: CliCall) -> CliResult:
        name = call.argv[0].rpartition("/")[2]
        there = name in self.signed_in
        if name == "claude":
            plan = '"authMethod": "claude.ai", "apiProvider": "firstParty", "subscriptionType": "max"'
            line = f'{{"loggedIn": {str(there).lower()}, {plan}}}'
            return CliResult([line], "", 0 if there else 1)
        return CliResult([], "Logged in using ChatGPT\n" if there else "Not logged in\n", 0 if there else 1)

    def try_engine(self, engine_id: str, *_a: Any, model: str = "", **_k: Any) -> dict[str, Any]:
        self.tried.append((engine_id, model))
        self.meanwhile()
        found = {"ok": self.answers, "model": model or "sonnet", "latency_ms": 2100}
        return found if self.answers else {**found, "error": "The model is not there."}


@pytest.fixture
def here(monkeypatch: pytest.MonkeyPatch) -> Iterator[Here]:
    found = Here()
    monkeypatch.setattr("athena.engine.cli.which", found.which)
    monkeypatch.setattr(candidate, "try_engine", found.try_engine)
    sign_in.RUNNER = found.run
    sign_in.forget()
    yield found
    sign_in.RUNNER = None
    sign_in.forget()


@pytest.fixture
def token(here: Here, client: TestClient, daemon: Daemon) -> str:
    return linked(client, daemon, "Claude Code", tools=TOOLS)[1]


@pytest.fixture
def fetched(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, object]]:
    """What a download would have fetched; none of it leaves this computer."""
    out: list[tuple[str, object]] = []
    monkeypatch.setattr(daemon.voice.installer, "start", lambda side, size: out.append((side, size)))
    monkeypatch.setattr(daemon.voice.installer, "pinned", lambda _side: manifest._WHISPER)
    return out


def rows(daemon: Daemon) -> dict[str, str]:
    return {r["key"]: r["value"] for r in daemon.store.query("SELECT key, value FROM settings")}


def setup(result: dict[str, Any]) -> dict[str, Any]:
    assert not result["isError"], text(result)
    found: dict[str, Any] = data(result)["setup"]
    return found


def test_the_names_an_app_uses_are_the_daemons() -> None:
    assert set(offer.ENGINES) == set(filter(engine_mod.exists, ENGINE_IDS)) - {"scripted", "athena_trial"}
    assert set(offer.DRAWERS) == set(BY_KEY["pictures_generator"].choices)
    assert set(herself._DRAWER_NAMES) == set(offer.DRAWERS) == {*pictures.PROVIDERS, "none"}
    assert set(TOOLS) <= set(cli.TOOLS)


def test_it_sees_that_she_is_simulated_and_what_would_help(
    here: Here, client: TestClient, token: str
) -> None:
    here.signed_in.remove("codex")
    answer = tool(client, token, "setup_show", models_of="claude_code")
    now = setup(answer)
    assert now["thinks_with"] == {"engine": "none", "model": "", "simulated": True}
    could = {o["id"]: o for o in now["could_think_with"]}
    assert set(could) == set(offer.ENGINES)
    assert could["claude_code"] == {"id": "claude_code", "name": "Claude Code", "ready": True, "paid": "plan"}
    assert could["codex"]["ready"] is False and "sign" in could["codex"]["why"]
    assert could["claude_api"]["ready"] is False and could["claude_api"]["paid"] == "key"
    assert (now["hear"]["by"], now["speak"]["by"], now["draws"]) == ("off", "off", "none")
    assert "sonnet" in [m["id"] for m in now["models"]["models"]]
    assert "her answers are simulated" in text(answer) and "- sonnet, the usual one" in text(answer)


def test_she_is_set_up_whole_in_one_call(
    here: Here, client: TestClient, daemon: Daemon, token: str, fetched: list[tuple[str, object]]
) -> None:
    told: list[dict[str, Any]] = []
    daemon.events.listen(told.append)
    answer = tool(
        client, token, "setup_change", engine="claude_code", model="opus", try_first=True, hear="on_device",
        speak="on_device", voice="bf_emma", speed=110, says="talk", download=True, draws="codex",
    )  # fmt: skip
    now = setup(answer)
    assert now["thinks_with"] == {"engine": "claude_code", "model": "opus", "simulated": False}
    speak = now["speak"]
    assert (speak["by"], speak["voice"], speak["speed"], speak["says"]) == (
        "on_device",
        "bf_emma",
        110,
        "talk",
    )
    assert now["hear"]["by"] == "on_device" and now["draws"] == "codex"
    size = manifest._WHISPER.size_mb
    assert fetched == [("hear", size), ("speak", size)] and here.tried == [("claude_code", "opus")]
    assert "answered in 2.1 s" in text(answer)
    # the window's own reads say the same, and every window was told
    view = client.get("/settings").json()
    assert (view["engine"], view["source"], view["model"]) == ("claude_code", "setting", "opus")
    assert view["tone"]["talking"] == {**view["tone"]["talking"], "mode": "talk", "voice": "bf_emma"}
    assert {"engine", "voice", "usage"} <= {e["type"] for e in told}
    [receipt] = daemon.receipts.page("", 10)["receipts"][:1]
    assert (receipt["actor"], receipt["action"]) == ("agent:Claude Code", "setup_change")
    for word in (
        "Claude Code (opus)",
        "bf_emma, 110%, talk",
        "pictures by codex",
        f"downloads {2 * size} MB",
    ):
        assert word in receipt["summary"]
    assert daemon.gate.list("waiting") == [], "nothing is asked of the person again"


def test_what_is_left_out_stays(client: TestClient, token: str) -> None:
    setup(tool(client, token, "setup_change", engine="claude_code", model="haiku", speak="on_device"))
    now = setup(tool(client, token, "setup_change", draws="codex"))
    assert now["thinks_with"]["model"] == "haiku" and now["speak"]["by"] == "on_device"
    now = setup(tool(client, token, "setup_change", model="opus"))
    assert now["thinks_with"] == {"engine": "claude_code", "model": "opus", "simulated": False}
    now = setup(tool(client, token, "setup_change", engine="codex"))
    assert now["thinks_with"]["engine"] == "codex" and now["thinks_with"]["model"] != "opus"
    assert setup(tool(client, token, "setup_change", speak="off"))["speak"]["by"] == "off"


@pytest.mark.parametrize(
    ("wrong", "why"),
    [
        ({}, "Say what to change"),
        ({"try_first": False, "download": False}, "Say what to change"),
        ({"try_first": True, "hear": "off"}, "goes with an engine"),
        ({"model": "opus"}, "Name the engine too"),
        ({"engine": "scripted"}, "engine is one of"),
        ({"engine": "athena_trial"}, "engine is one of"),
        ({"engine": "claude_api"}, "key"),
        ({"engine": "claude_code", "model": "sonet"}, "lists no model 'sonet'"),
        ({"engine": "claude_code", "key": "sk-x"}, "takes only"),
        ({"voice": "bf_emma"}, "turn speaking on first"),
        ({"speak": "on_device", "voice": "nobody"}, "voice must be one of"),
        ({"speak": "on_device", "speed": 300}, "80 to 120"),
        ({"speak": "on_device", "speed": 99.5}, "whole number"),
        ({"says": "talk"}, "does not speak"),
        ({"hear": "chatgpt", "download": True}, "on_device"),
        ({"draws": "openai"}, "key"),
        ({"draws": "leonardo"}, "key"),
    ],
)  # fmt: skip
def test_one_thing_that_cannot_be_keeps_all_of_it_out(
    client: TestClient, daemon: Daemon, token: str, wrong: dict[str, Any], why: str
) -> None:
    before = rows(daemon)
    assert why in refusal(tool(client, token, "setup_change", **wrong))
    good = {"engine": "codex", "hear": "on_device", "draws": "codex"}
    if wrong.keys() & {"engine", "speak", "draws", "voice"}:
        refusal(tool(client, token, "setup_change", **{**good, **wrong}))
    assert rows(daemon) == before and daemon.receipts.page("", 10)["receipts"][0]["action"] != "setup_change"


def test_an_engine_that_does_not_answer_is_not_taken(
    here: Here, client: TestClient, daemon: Daemon, token: str, fetched: list[tuple[str, object]]
) -> None:
    here.answers = False
    before = rows(daemon)
    given: dict[str, Any] = {
        "engine": "claude_code",
        "try_first": True,
        "speak": "on_device",
        "download": True,
    }
    assert "nothing was changed: The model is not there." in refusal(
        tool(client, token, "setup_change", **given)
    )
    assert rows(daemon) == before and fetched == []
    here.answers = True
    now = setup(tool(client, token, "setup_change", engine="claude_code", model="brand-new", try_first=True))
    assert now["thinks_with"]["model"] == "brand-new", "a name nobody lists is taken once it answered"


def test_a_signed_out_program_is_not_taken_and_signing_in_helps_at_once(
    here: Here, client: TestClient, daemon: Daemon, token: str
) -> None:
    here.signed_in.clear()
    for given in ({"engine": "claude_code", "try_first": True}, {"engine": "codex"}, {"draws": "codex"}):
        assert "sign" in refusal(tool(client, token, "setup_change", **given)).lower()
    assert here.tried == [] and daemon.settings.engine_choice() == ""
    here.signed_in = {"claude", "codex"}
    setup(tool(client, token, "setup_change", engine="claude_code", draws="codex"))


def test_local_only_and_a_project_that_replays_first_hold(
    client: TestClient, daemon: Daemon, token: str
) -> None:
    daemon.settings.set_local_only(True)
    for given in ({"engine": "claude_code"}, {"hear": "chatgpt"}, {"draws": "codex"}):
        refusal(tool(client, token, "setup_change", **given))
    now = setup(tool(client, token, "setup_show"))
    assert now["local_only"] and [o["id"] for o in now["could_think_with"] if o["ready"]] == ["local"]
    daemon.settings.set_local_only(False)
    space = daemon.spaces.create({"name": "Album"})["id"]
    assert client.post(f"/spaces/{space}/replay-hold", json={"on": True}).status_code == 200
    assert "Album" in refusal(tool(client, token, "setup_change", engine="claude_code"))
    assert daemon.settings.engine_choice() == "" and daemon.settings.local_only() is False


def test_a_try_counts_as_a_question_and_ends_with_the_link(
    here: Here, client: TestClient, daemon: Daemon
) -> None:
    _, token = linked(client, daemon, "Claude Code", tools=TOOLS)
    for _ in range(ASKS_HOUR):
        setup(tool(client, token, "setup_change", engine="claude_code", try_first=True))
    assert "questions in an hour" in refusal(
        tool(client, token, "setup_change", engine="codex", try_first=True)
    )
    setup(tool(client, token, "setup_change", engine="codex"))
    other, token = linked(client, daemon, "Other", tools=TOOLS)
    here.meanwhile = lambda: client.delete(f"/links/{other}")
    said = refusal(tool(client, token, "setup_change", engine="claude_code", try_first=True))
    assert "disconnected this app" in said and daemon.settings.engine_choice() == "codex"


def test_who_was_not_given_it_or_only_certain_projects_changes_nothing(
    here: Here, client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "Album"})["id"]
    _, narrow = linked(client, daemon, "Narrow", tools=TOOLS, space_ids=[space])
    assert "for certain projects" in refusal(tool(client, narrow, "setup_change", engine="claude_code"))
    _, before = linked(client, daemon, "Before", tools=["projects_list", "project_configure"])
    for name in TOOLS:
        assert "was not given a tool" in refusal(tool(client, before, name))


def test_nothing_it_reads_shows_a_key_or_an_account(
    client: TestClient, daemon: Daemon, token: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-very-secret")
    assert KeyStore(daemon.data_dir).get("anthropic") == "sk-ant-very-secret"
    answer = tool(client, token, "setup_show")
    could = {o["id"]: o for o in setup(answer)["could_think_with"]}
    assert could["claude_api"]["ready"] and "secret" not in str(answer)


def test_files_that_are_missing_are_named_with_their_size(
    client: TestClient, daemon: Daemon, token: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    sides: tuple[VoiceDirection, ...] = ("hear", "speak")
    monkeypatch.setattr(daemon.voice.installer, "pinned", lambda _side: manifest._WHISPER)
    answer = tool(client, token, "setup_change", hear="on_device", speak="on_device")
    now, size = setup(answer), manifest._WHISPER.size_mb
    assert [now[s]["download_mb"] for s in sides] == [size, size] and not now["hear"]["ready"]
    assert f"{size} MB" in text(answer)
