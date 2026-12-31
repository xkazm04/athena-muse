"""Trying an engine before it is chosen (ADR 0095): the record of exactly what would leave, said before
anything does; a key typed for the probe used once and never stored, logged or answered; every rule a
turn has; the call metered on the ledger. In the first meeting the call carries the person's own first
message (ADR 0113). HTTP goes to a mock transport, programs are fakes."""

from __future__ import annotations

import json
import math
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import routes_turn
from athena.app import Daemon
from athena.connectors.seal import MemorySeal
from athena.contracts import MEETING_TEXT_MAX
from athena.engine import DEFAULT_CODEX_MODEL, NOT_INSTALLED, PLANNED, sign_in
from athena.engine.candidate import MAX_TOKENS, NO_WORDS, NOT_SENT, TEST_TEXT, record, try_engine
from athena.engine.claude_code import AROUND_NOTE
from athena.engine.cli import CliCall, CliResult
from athena.engine.manifest import MANIFESTS
from athena.keys import KeyStore
from athena.meeting_words import FIRST
from codes_kit import worded
from engine_kit import never, openai_reply

KEY = "sk-synthetic-typed-key-not-real-7f3e"
#: The person's own first message, and a good first thought about it.
WISH = "I want to plan a trip to Japan\nin the spring."
THOUGHT = "The cherry blossom moves by weeks, so the dates come first. Is your time fixed?"
SIGNED_IN = json.dumps({"loggedIn": True, "authMethod": "claude.ai", "apiProvider": "firstParty"})
SIGNED_OUT = json.dumps({"loggedIn": False, "authMethod": "none", "apiProvider": "firstParty"})


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    routes_turn.TRANSPORT = None
    sign_in.forget()
    yield
    routes_turn.TRANSPORT = None
    sign_in.RUNNER = None
    sign_in.forget()


def probe(client: TestClient, engine: str, **body: Any) -> httpx.Response:
    return client.post(f"/engines/{engine}/probe", json=body)


# --- the record, before anything leaves --------------------------------------------------------------


def test_a_preview_says_exactly_what_would_leave_and_sends_nothing(
    client: TestClient, daemon: Daemon
) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(never)
    resp = probe(client, "openai_api", key=KEY, preview=True)
    assert resp.status_code == 200
    answer = resp.json()
    assert answer["ok"] is True and answer["engine"] == "openai_api" and answer["model"] == "gpt-6.2-sol"
    assert "error" not in answer and "reply" not in answer
    tokens = math.ceil(len(TEST_TEXT) / 4)
    # every word of it comes with its code, so it is read in the person's own language before they sign
    assert len(worded(answer["sent"])) == 5
    assert {k: v for k, v in answer["sent"].items() if not k.endswith("_code")} == {
        "to": "OpenAI (api.openai.com)",
        "credential": "The OpenAI key typed here, for this call only: it is not stored",
        "text": TEST_TEXT,
        "framing": (
            f"As one message to gpt-6.2-sol, with a reply bound of {MAX_TOKENS:,} tokens: no instruction "
            "from Athena, no tool, nothing else."
        ),
        "characters": len(TEST_TEXT),
        "tokens": tokens,
        "cost": "At most est. $0.02",
        "cost_usd": pytest.approx((tokens * 2 + MAX_TOKENS * 10) / 1_000_000),
        "not_sent": NOT_SENT.text,
        "left": False,
    }
    assert KEY not in resp.text
    assert daemon.ledger.page(10)["rows"] == []  # nothing was called
    assert KeyStore(daemon.data_dir).source("openai") == "absent"


# --- a key typed for the probe ------------------------------------------------------------------------


def test_a_typed_key_runs_the_call_once_and_is_never_kept(client: TestClient, daemon: Daemon) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return openai_reply("The review moved to Thursday so the new build can be tested first.")

    routes_turn.TRANSPORT = httpx.MockTransport(handler)
    resp = probe(client, "openai_api", key=KEY, model="gpt-6-luna")
    answer = resp.json()
    assert answer["ok"] is True and answer["model"] == "gpt-6-luna"
    assert answer["reply"] == "The review moved to Thursday so the new build can be tested first."
    assert answer["sent"]["left"] is True
    assert answer["sent"]["cost"] == "est. $0.0000" and answer["sent"]["cost_usd"] == pytest.approx(
        (40 * 0.10 + 12 * 0.50) / 1_000_000
    )
    # exactly the record's text went, with the typed key, and nothing else of the person's
    (request,) = seen
    body = json.loads(request.content)
    assert request.headers["authorization"] == f"Bearer {KEY}"
    assert body["messages"] == [{"role": "user", "content": TEST_TEXT}]
    assert body["max_completion_tokens"] == MAX_TOKENS and "tools" not in body
    # on the ledger as a probe, est.; the key nowhere
    row = daemon.ledger.page(10)["rows"][0]
    assert (row["surface"], row["tag"], row["engine"], row["model"]) == (
        "probe",
        "candidate",
        "openai_api",
        "gpt-6-luna",
    )
    assert row["ok"] is True and row["cost_estimated"] is True
    assert KEY not in resp.text and KEY not in json.dumps(daemon.ledger.page(10))
    # not stored, not chosen
    settings = client.get("/settings")
    assert KEY not in settings.text and "choice" not in settings.json()
    assert KeyStore(daemon.data_dir).source("openai") == "absent"
    engines = {o["id"]: o for o in settings.json()["engines"]}
    assert engines["openai_api"]["readiness"] == "no_key"


def test_a_key_the_provider_refuses_is_said_without_repeating_it(client: TestClient) -> None:
    said = {"error": {"message": f"Incorrect API key provided: {KEY[:12]}***", "code": "invalid_api_key"}}
    routes_turn.TRANSPORT = httpx.MockTransport(lambda _: httpx.Response(401, json=said))
    resp = probe(client, "openai_api", key=KEY)
    answer = resp.json()
    assert answer["ok"] is False and answer["error"] == "OpenAI refused the key"
    assert answer["sent"]["left"] is True  # the call was made
    assert KEY[:12] not in resp.text


@pytest.mark.parametrize(
    ("body", "says"),
    [
        ({"key": ""}, "the key is empty"),
        ({"key": "sk two words"}, "a key has no spaces in it; check what you pasted"),
        ({"key": "k" * 600}, "that is too long to be a key"),
        ({"key": 12345}, "send the key as text"),
        ({"model": "two words"}, "a model is a name without spaces, at most 100 characters"),
        ({"preview": "yes"}, "preview is true or false"),
    ],
)
def test_a_bad_body_is_refused_and_never_echoed(client: TestClient, body: dict[str, Any], says: str) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(never)
    resp = probe(client, "claude_api", **body)
    assert resp.status_code == 400 and resp.json() == {"error": "bad_request", "reason": says}


def test_an_engine_without_a_key_does_not_take_one(client: TestClient) -> None:
    resp = probe(client, "claude_code", key=KEY)
    assert resp.status_code == 400 and resp.json()["reason"] == "Claude Code does not take a key"
    assert KEY not in resp.text


def test_a_stored_key_is_used_when_none_is_typed(client: TestClient) -> None:
    seen: list[httpx.Request] = []
    routes_turn.TRANSPORT = httpx.MockTransport(lambda r: seen.append(r) or openai_reply("ok"))  # type: ignore[func-returns-value]
    client.post("/engine/key", json={"key": KEY, "provider": "openai"})
    answer = probe(client, "openai_api").json()
    assert answer["ok"] is True and answer["sent"]["credential"] == "Your OpenAI key from the key store"
    assert seen[0].headers["authorization"] == f"Bearer {KEY}"


# --- every rule a turn has --------------------------------------------------------------------------


def test_without_a_key_nothing_is_sent_and_the_reason_offers_typing_one(client: TestClient) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(never)
    answer = probe(client, "claude_api").json()
    assert answer["ok"] is False and answer["sent"]["left"] is False
    assert answer["error"] == (
        "There is no Anthropic key: add one in Settings or set ANTHROPIC_API_KEY, "
        "or type one here to try it first"
    )


def test_local_only_refuses_a_cloud_engine_even_with_a_typed_key(client: TestClient) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(never)
    client.post("/settings/local-only", json={"local_only": True})
    answer = probe(client, "claude_api", key=KEY).json()
    assert answer["ok"] is False and answer["error"].startswith("Local-only is on")
    preview = probe(client, "claude_api", key=KEY, preview=True).json()
    assert preview["ok"] is False and preview["error"].startswith("Local-only is on")


def test_an_address_off_the_manifest_is_refused(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", "https://elsewhere.example/v1")
    routes_turn.TRANSPORT = httpx.MockTransport(never)
    answer = probe(client, "openai_api", key=KEY).json()
    assert answer["ok"] is False and "OPENAI_BASE_URL" in answer["error"]


def test_a_planned_engine_is_not_run(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    reason = "Not built yet: the engines track builds this engine."
    monkeypatch.setitem(PLANNED, "codex", reason)
    answer = probe(client, "codex").json()
    assert answer == {
        "ok": False,
        "engine": "codex",
        "model": DEFAULT_CODEX_MODEL,
        "sent": answer["sent"],
        "error": reason,
    }
    assert answer["sent"]["left"] is False


def test_codex_not_installed_is_not_run(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: None)
    answer = probe(client, "codex").json()
    assert answer["ok"] is False and answer["error"] == NOT_INSTALLED["codex"]
    assert answer["sent"]["left"] is False and "sign_in" not in answer


def test_codex_signed_out_is_only_asked_never_run(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: "/bin/codex" if name == "codex" else None)
    calls: list[CliCall] = []

    def program(call: CliCall) -> CliResult:
        calls.append(call)
        return CliResult(["Not logged in"], "", 1)

    sign_in.RUNNER = program
    answer = probe(client, "codex").json()
    assert answer["ok"] is False and answer["sign_in"] == "signed_out"
    assert answer["error"] == sign_in.CODEX_SIGNED_OUT and answer["sent"]["left"] is False
    assert [c.argv[1:] for c in calls] == [["login", "status"]]


def test_an_unknown_engine_is_not_found(client: TestClient) -> None:
    assert probe(client, "gpt-9000").status_code == 404


def test_an_unpriced_model_is_said_so(client: TestClient) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(lambda _: openai_reply("ok"))
    preview = probe(client, "openai_api", key=KEY, model="gpt-7-new", preview=True).json()
    assert (
        preview["sent"]["cost"] == "Unpriced: Athena has no list price for gpt-7-new, so it is not estimated"
    )
    assert "cost_usd" not in preview["sent"]
    after = probe(client, "openai_api", key=KEY, model="gpt-7-new").json()
    assert after["ok"] is True and after["sent"]["cost"] == "Unpriced: no cost was counted for this call"


# --- the local model and the simulated engine stay here ---------------------------------------------


def test_the_local_model_is_tried_on_this_computer(client: TestClient) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"choices": [{"message": {"content": "Moved to Thursday."}}]})

    routes_turn.TRANSPORT = httpx.MockTransport(handler)
    client.post("/settings/local-only", json={"local_only": True})
    answer = probe(client, "local").json()
    assert answer["ok"] is True and answer["reply"] == "Moved to Thursday."
    assert answer["sent"]["left"] is False
    assert answer["sent"]["to"] == "The local model server on this computer (127.0.0.1:11434)"
    assert answer["sent"]["credential"] == "None"
    assert answer["sent"]["cost"] == "Nothing: it runs on this computer"
    assert seen[0].url.host == "127.0.0.1"


def test_the_simulated_engine_answers_here(client: TestClient) -> None:
    answer = probe(client, "scripted").json()
    assert answer["ok"] is True and answer["sent"]["left"] is False and answer["reply"]


# --- a plan engine: its program, asked again ---------------------------------------------------------


class Program:
    """Claude Code: `auth status` answers `status`; a call answers `reply`."""

    def __init__(self, status: str, reply: list[str]) -> None:
        self.status, self.reply = status, reply
        self.calls: list[CliCall] = []
        self.prompts: list[str | None] = []
        self.systems: list[str] = []

    def __call__(self, call: CliCall) -> CliResult:
        self.calls.append(call)
        if call.argv[1:3] == ["auth", "status"]:
            return CliResult(self.status.splitlines(), "", 0 if '"loggedIn": true' in self.status else 1)
        self.prompts.append(call.stdin)
        self.systems.extend(
            p.read_text(encoding="utf-8") for p in call.cwd.iterdir() if p.name == "system.md"
        )
        return CliResult(self.reply, "", 0)


def claude_reply(text: str) -> list[str]:
    message = {"type": "assistant", "message": {"content": [{"type": "text", "text": text}]}}
    result = {
        "type": "result",
        "is_error": False,
        "usage": {"input_tokens": 30, "output_tokens": 9},
        "total_cost_usd": 0.002,
    }
    return [json.dumps(message), json.dumps(result)]


def on_path(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: "/bin/claude" if name == "claude" else None)


def test_claude_code_not_installed_is_not_run(daemon: Daemon) -> None:
    answer = try_engine("claude_code", KeyStore(None, seal=MemorySeal()), daemon.spend)
    assert answer["ok"] is False and answer["error"] == NOT_INSTALLED["claude_code"]


def test_claude_code_signed_out_sends_nothing(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    on_path(monkeypatch)
    program = Program(SIGNED_OUT, claude_reply("never"))
    sign_in.RUNNER = program
    answer = try_engine("claude_code", KeyStore(None, seal=MemorySeal()), daemon.spend, runner=program)
    assert answer["ok"] is False and answer["sign_in"] == "signed_out"
    assert answer["error"] == sign_in.CLAUDE_SIGNED_OUT and answer["sent"]["left"] is False
    assert [c.argv[1:3] for c in program.calls] == [["auth", "status"]]  # only asked, never run


def test_claude_code_signed_in_runs_on_the_plan_and_settings_sees_it(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    on_path(monkeypatch)
    program = Program(SIGNED_IN, claude_reply("Review moved to Thursday."))
    sign_in.RUNNER = program
    answer = try_engine("claude_code", KeyStore(None, seal=MemorySeal()), daemon.spend, runner=program)
    assert answer["ok"] is True and answer["sign_in"] == "signed_in" and "sign_in_reason" not in answer
    assert answer["reply"] == "Review moved to Thursday."
    sent = answer["sent"]
    assert sent["to"] == "Anthropic, through Claude Code on this computer"
    assert sent["credential"] == "Claude Code's own sign-in on this computer; Athena never reads it"
    assert sent["cost"] == "est. $0, inside your plan" and "cost_usd" not in sent and sent["left"] is True
    # the record's text is what the program was given, and the instruction is the one it names
    assert program.prompts == [sent["text"]] and sent["text"].startswith(
        f"## Person\n{TEST_TEXT}\n\n## Athena\n"
    )
    assert program.systems == ["You are Athena.\n\n" + AROUND_NOTE] and '"You are Athena."' in sent["framing"]
    assert "email address" in sent["framing"] and "not the person's" in sent["framing"]
    # the fresh answer is kept for Settings
    sign_in.RUNNER = None
    engines = {o["id"]: o for o in client.get("/settings").json()["engines"]}
    assert engines["claude_code"]["sign_in"] == "signed_in"


def test_claude_code_is_tried_on_the_account_in_use(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """The first message goes out on the account every other call runs on (ADR 0072), and what the program
    says of that account is not kept as said of the computer's own."""
    on_path(monkeypatch)
    program = Program(SIGNED_IN, claude_reply("Thursday it is."))
    sign_in.RUNNER = program
    answer = try_engine(
        "claude_code", KeyStore(None, seal=MemorySeal()), daemon.spend, runner=program, claude_folder=tmp_path
    )
    assert answer["ok"] is True
    assert [c.env.get("CLAUDE_CONFIG_DIR") for c in program.calls] == [str(tmp_path)] * len(program.calls)
    assert len(program.calls) == 2
    sign_in.RUNNER = Program(SIGNED_OUT, claude_reply("never"))
    assert sign_in.status("claude_code", "/bin/claude").state == "signed_out"  # asked again, for its own

    # the route hands on the account that is in use
    given: list[Path | None] = []

    def tried(*_a: Any, claude_folder: Path | None = None, **_k: Any) -> dict[str, Any]:
        given.append(claude_folder)
        return {"ok": True}

    monkeypatch.setattr("athena.engine.candidate.try_engine", tried)
    monkeypatch.setattr(type(daemon.usage.accounts), "folder", lambda _self: tmp_path)
    assert probe(client, "claude_code").status_code == 200 and given == [tmp_path]


# --- the person's own first message (ADR 0113) -----------------------------------------------------------


def test_the_first_message_is_shown_whole_with_its_instruction_before_and_after(
    client: TestClient, daemon: Daemon
) -> None:
    seen: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(json.loads(request.content))
        return openai_reply(THOUGHT)

    routes_turn.TRANSPORT = httpx.MockTransport(handler)
    before = probe(client, "openai_api", key=KEY, text=f"  {WISH}\n", preview=True).json()
    assert before["ok"] is True and seen == []  # a preview sends nothing
    after = probe(client, "openai_api", key=KEY, text=WISH).json()
    assert after["ok"] is True and after["reply"] == THOUGHT
    # what left is what was shown, both times: the words, and in the framing the instruction, whole
    assert seen[0]["messages"] == [
        {"role": "developer", "content": FIRST},
        {"role": "user", "content": WISH},
    ]
    assert seen[0]["max_completion_tokens"] == MAX_TOKENS and "tools" not in seen[0]
    for sent in (before["sent"], after["sent"]):
        assert sent["text"] == WISH
        assert sent["framing"] == (
            f"As one message to gpt-6.2-sol, with a reply bound of {MAX_TOKENS:,} tokens and the "
            f'instruction "{FIRST}" No tool, nothing else.'
        )
        assert sent["characters"] == len(WISH) + len(FIRST)
        assert sent["tokens"] == math.ceil((len(WISH) + len(FIRST)) / 4)
        assert sent["not_sent"] == NOT_SENT.text
        assert len(worded(sent)) == 5
    assert (before["sent"]["left"], after["sent"]["left"]) == (False, True)
    assert before["sent"]["cost_usd"] == pytest.approx(
        (before["sent"]["tokens"] * 2 + MAX_TOKENS * 10) / 1_000_000
    )  # the instruction is paid for too, so the bound holds it
    # the same call as ever: on the ledger as a probe, nothing chosen, nothing stored
    (row,) = daemon.ledger.page(10)["rows"]
    assert (row["surface"], row["tag"]) == ("probe", "candidate")
    assert "choice" not in client.get("/settings").json()
    assert daemon.conversation.list("", 10) == []


def test_the_instruction_is_the_one_for_a_good_first_thought() -> None:
    for asks in (
        "for the first time",
        "at most 45 words",
        "Ask nothing back",
        "read aloud",
        "no list, no heading, no markdown, no emoji, no greeting",
        "Invent nothing",
        "the language they used",
    ):
        assert asks in FIRST
    assert "{" not in FIRST  # always the same: nothing of the person's is put into it


def test_claude_code_is_given_the_first_message_as_it_was_shown(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    on_path(monkeypatch)
    program = Program(SIGNED_IN, claude_reply(THOUGHT))
    sign_in.RUNNER = program
    keys = KeyStore(None, seal=MemorySeal())
    answer = try_engine("claude_code", keys, daemon.spend, first=WISH, runner=program)
    assert answer["ok"] is True and answer["reply"] == THOUGHT
    sent = answer["sent"]
    assert program.prompts == [sent["text"]] and sent["text"].startswith(f"## Person\n{WISH}\n\n## Athena\n")
    assert program.systems == [f"{FIRST}\n\n{AROUND_NOTE}"] and f'"{FIRST}"' in sent["framing"]
    assert "email address" in sent["framing"] and "every tool is off" in sent["framing"]


def test_codex_s_record_names_the_instruction_too() -> None:
    keys = KeyStore(None, seal=MemorySeal())
    sent = record("codex", "gpt-6.2-sol", keys, typed=False, first=WISH)
    assert sent["text"].startswith(f"## Person\n{WISH}")
    assert sent["framing"] == (
        f'Codex sends it to gpt-6.2-sol with the instruction "{FIRST}" and its own request framing; '
        "every tool is off."
    )
    assert record("codex", "gpt-6.2-sol", keys, typed=False)["framing"] == (
        "Codex sends it to gpt-6.2-sol with its own request framing; every tool is off."
    )


@pytest.mark.parametrize("first", [None, WISH])
@pytest.mark.parametrize("typed", [False, True])
def test_every_engine_s_record_carries_its_words_as_codes(first: str | None, typed: bool) -> None:
    keys = KeyStore(None, seal=MemorySeal())
    for engine in MANIFESTS:
        fields = 6 if engine == "athena_trial" else 5  # and what our service in between keeps
        assert len(worded(record(engine, "a-model", keys, typed=typed, first=first))) == fields, engine


def test_a_first_message_is_refused_by_the_same_rules(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(never)
    client.post("/spend", json={"month_usd": 0.001})
    capped = probe(client, "openai_api", key=KEY, text=WISH).json()
    assert capped["ok"] is False and "limit" in capped["error"] and capped["sent"]["left"] is False
    client.post("/settings/local-only", json={"local_only": True})
    local = probe(client, "openai_api", key=KEY, text=WISH, preview=True).json()
    assert local["ok"] is False and local["error"].startswith("Local-only is on")
    on_path(monkeypatch)
    program = Program(SIGNED_OUT, claude_reply("never"))
    sign_in.RUNNER = program
    keys = KeyStore(None, seal=MemorySeal())
    out = try_engine("claude_code", keys, daemon.spend, first=WISH, runner=program)
    assert out["ok"] is False and out["sign_in"] == "signed_out" and program.prompts == []


@pytest.mark.parametrize(
    ("text", "says"),
    [
        (7, "send text as text"),
        (None, "send text as text"),
        (" \n ", "the text is empty"),
        ("a" * (MEETING_TEXT_MAX + 1), "text has at most 600 characters"),
    ],
)
def test_words_that_are_none_or_too_many_are_refused(client: TestClient, text: object, says: str) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(never)
    resp = probe(client, "openai_api", key=KEY, text=text)
    assert resp.status_code == 400 and resp.json() == {"error": "bad_request", "reason": says}


def test_the_first_thought_is_fit_to_be_read_aloud(client: TestClient) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(
        lambda _: openai_reply("## Japan\n\n- **The dates** come first.\n\nIs your time fixed?")
    )
    answer = probe(client, "openai_api", key=KEY, text=WISH).json()
    assert answer["reply"] == "Japan The dates come first. Is your time fixed?"


def test_an_engine_without_a_word_was_no_first_thought(client: TestClient, daemon: Daemon) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(lambda _: openai_reply(" "))
    answer = probe(client, "openai_api", key=KEY, text=WISH).json()
    assert answer["ok"] is False and answer["error"] == NO_WORDS and "reply" not in answer
    assert answer["sent"]["left"] is True and len(daemon.ledger.page(10)["rows"]) == 1


def test_the_simulated_engine_answers_the_first_message_in_its_language(client: TestClient) -> None:
    answer = probe(client, "scripted", text=WISH).json()
    assert answer["ok"] is True and answer["sent"]["left"] is False and answer["sent"]["text"] == WISH
    assert answer["reply"].startswith("(Simulated) You said: I want to plan a trip to Japan in the spring.")
    assert "No model thinks here yet" in answer["reply"] and len(answer["reply"].split()) <= 45
    arabic = probe(client, "scripted", text="\u0623\u062e\u0637\u0637 \u0644\u0631\u062d\u0644\u0629").json()
    assert arabic["reply"].startswith("(\u0645\u062d\u0627\u0643\u0627\u0629)")
    assert "\u0623\u062e\u0637\u0637" in arabic["reply"]
