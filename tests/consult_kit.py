"""Others asked about a question, without a model: programs that are there and signed in, engines that write
down every call they get, and a build-up whose first question is open."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import engine as engine_mod
from athena.app import Daemon
from athena.consult import packet, run, seats
from athena.contracts import BuildUp, Consult, EngineId, Phrase
from athena.engine import EngineError, TextDelta, Usage, cli, sign_in, strongest
from athena.engine.cli import current_limits
from athena.keys import KeyStore

ANSWERED: dict[EngineId, str] = {
    "claude_code": "claude-opus-5-6",
    "codex": "gpt-6.3-astra",
    "muse_code": "muse-spark-1.3",
    "muse": "muse-wonder-1.0",
    "claude_api": "claude-opus-5-6",
    "openai_api": "gpt-6.3-astra",
}


def said(pick: Any, why: str = "It says the most.", **more: str) -> str:
    return json.dumps({"pick": pick, "why": why, **more})


@dataclass
class Makers:
    """What is on this computer, what each model says, and every call that reached one."""

    daemon: Daemon
    signed: dict[str, sign_in.SignIn] = field(default_factory=dict)
    programs: set[str] = field(default_factory=lambda: {"claude", "codex"})
    says: dict[str, str | Exception] = field(default_factory=dict)
    answered: dict[str, str] = field(default_factory=dict)
    calls: list[tuple[EngineId, str, str, list[dict[str, Any]], list[Any]]] = field(default_factory=list)
    holds: set[str] = field(default_factory=set)  # these wait until `go`, or a Stop
    go: threading.Event = field(default_factory=threading.Event)
    built: int = 0

    def allow(self, *makers: str) -> None:
        for maker in makers:
            seats.set_maker(self.daemon, KeyStore(self.daemon.data_dir), maker, {"on": True})


class Heard:
    """An engine that writes down what it is given and answers as it was told."""

    simulated = False
    cost_estimated = False

    def __init__(self, makers: Makers, engine_id: EngineId, model: str, effort: str) -> None:
        self.makers, self.id, self.model, self.effort = makers, engine_id, model, effort

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.makers.calls.append((self.id, self.model, self.effort, messages, tools))
        if self.id in self.makers.holds:
            while not self.makers.go.wait(0.01):
                if (end := current_limits().ended()) is not None:
                    raise end
        answer = self.makers.says.get(self.id, said("letter"))
        if isinstance(answer, Exception):
            raise answer
        yield TextDelta(answer)
        yield Usage(900, 90, model=self.makers.answered.get(self.id, ANSWERED[self.id]))

    def probe(self) -> Any:
        raise AssertionError("nobody probes a seat")


@pytest.fixture
def makers(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> Iterator[Makers]:
    """Claude Code and Codex are here and signed in; Athena thinks with Claude Code; nobody is switched on."""
    there = Makers(daemon)

    def construct(engine_id: EngineId, _keys: Any, model: str, **more: Any) -> Heard:
        there.built += 1
        return Heard(there, engine_id, model, more.get("effort", ""))

    def status(engine_id: EngineId, _program: str, _folder: Any = None) -> sign_in.SignIn:
        return there.signed.get(engine_id, sign_in.SignIn("signed_in", plan="pro"))

    monkeypatch.setattr(engine_mod, "_construct", construct)
    monkeypatch.setattr(sign_in, "status", status)
    monkeypatch.setattr(cli, "which", lambda name: f"/bin/{name}" if name in there.programs else None)
    monkeypatch.setattr(
        strongest, "codex_offers", lambda _: {"gpt-6.3-astra": "xhigh", "gpt-6.2-sol": "high"}
    )
    monkeypatch.setattr(run, "SPAWN", lambda work: work())
    daemon.settings.set_engine("claude_code")
    yield there
    there.go.set()


def ref_of(b: BuildUp, question: str = "goal") -> str:
    return packet.interview_ref(b["id"], question)


def press(client: TestClient, ref: str, status: int = 201, **more: Any) -> Any:
    made = client.post("/consults", json={"surface": "interview", "ref": ref, **more})
    assert made.status_code == status, made.text
    return made.json()


def why(one: Any) -> str:
    code: Phrase = one["why_code"]
    return code["code"]


def by_maker(c: Consult) -> dict[str, Any]:
    return {one["seat"]["maker"]: one for one in c["said"]}


def wait_for(check: Callable[[], bool], seconds: float = 10.0) -> None:
    ticks = threading.Event()
    for _ in range(int(seconds / 0.02)):
        if check():
            return
        ticks.wait(0.02)
    raise AssertionError("it did not happen in time")


__all__ = [
    "ANSWERED",
    "EngineError",
    "Makers",
    "by_maker",
    "makers",
    "press",
    "ref_of",
    "said",
    "wait_for",
    "why",
]
