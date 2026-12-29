"""A run's work is read by somebody who did not make it, before its card (`athena.runs.reading`)."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from typing import Any

import pytest

from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.runs import reading
from runs_kit import Kit, git, kit

__all__ = ["kit"]

GOOD = "# Tiny\nA tiny project.\n"
BETTER = "# Tiny\nA tiny project, mended.\n"


@dataclass
class Reader:
    """The project's engine: what it says of each version, one after another, the last for all after it."""

    says: list[tuple[str, str]]
    seen: list[list[dict[str, Any]]] = field(default_factory=list)
    before: Callable[[], None] = lambda: None
    simulated: bool = False
    broken: bool = False
    id: str = "muse"
    model: str = "stand-in"
    cost_estimated: bool = False

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        assert not tools
        self.before()
        if self.broken:
            raise EngineError("it is out")
        verdict, remarks = self.says[min(len(self.seen), len(self.says) - 1)]
        self.seen.append(messages)
        yield TextDelta(json.dumps({"verdict": verdict, "remarks": remarks}))
        yield Usage(input_tokens=10, output_tokens=1)


def reads(monkeypatch: pytest.MonkeyPatch, *says: tuple[str, str], **more: Any) -> Reader:
    reader = Reader(list(says), **more)
    monkeypatch.setattr(reading, "engine_for", lambda daemon, space_id: reader)
    return reader


def mends(kit: Kit, **does: Any) -> None:
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"README.md": GOOD}, mends=does)


def card(kit: Kit, run: Any) -> dict[str, Any]:
    return kit.daemon.gate.get(run["card"])["args"]


def test_work_with_nothing_to_mend_says_that_it_was_read(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    reader = reads(monkeypatch, ("accept", "Fine."))
    run = kit.run()
    assert (run["status"], run.get("reading"), len(kit.fakes.seen())) == ("review", "clean", 1)
    assert card(kit, run)["reading"] == "clean" and "objections" not in run
    (system, user) = (m["content"] for m in reader.seen[0])
    assert system.startswith(reading.REVIEW) and "Describe the project" in user and "+A tiny project." in user


def test_what_is_found_goes_back_once_and_the_mended_work_is_what_is_signed(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    reader = reads(monkeypatch, ("again", "It never says who it is for."), ("accept", ""))
    mends(kit, files={"README.md": BETTER})
    run = kit.run()
    assert (run["status"], run.get("reading"), "objections" in run) == ("review", "mended", False)
    first, second = kit.fakes.seen()
    assert "never says who" in second["brief"] and "never says who" not in first["brief"]
    assert git(kit.repo, "show", f"{run['branch']}:README.md").strip() == BETTER.strip()
    assert "never says who" in reader.seen[1][1]["content"]  # whether that was done is looked at first
    assert [c["ok"] for c in run["checks"]] == [True]


def test_an_agent_that_finds_no_fault_is_heard_and_the_reader_looks_again(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    reader = reads(monkeypatch, ("again", "It never says who it is for."), ("accept", ""))
    mends(kit, files={})
    run = kit.run()
    assert (run["status"], run.get("reading"), "objections" in run) == ("review", "clean", False)
    told = reader.seen[1][1]["content"]
    assert "What the agent answered" in told and "its word alone counts for nothing" in told
    assert git(kit.repo, "show", f"{run['branch']}:README.md").strip() == GOOD.strip()
    assert [c["ok"] for c in run["checks"]] == [True] and run["changed"]["files"] == 1


def test_what_it_holds_after_the_last_mend_stands_on_the_card(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    reads(monkeypatch, ("again", "One."), ("again", "Two."))
    mends(kit, files={"README.md": BETTER})
    run = kit.run()
    assert (run["status"], run.get("reading"), run.get("objections")) == ("review", "open", ["Two."])
    assert card(kit, run)["objections"] == ["Two."] and len(kit.fakes.seen()) == 2


@pytest.mark.parametrize(
    "does",
    [
        {"files": {"README.md": "broken\n", "check.py": "raise SystemExit(1)\n"}},  # its checks do not pass
        {"files": {}},  # it found nothing to mend
        {"files": {"README.md": BETTER}, "exit": 1, "fixture": None},  # it broke
    ],
)
def test_a_mend_that_comes_to_nothing_leaves_the_work_as_it_was(
    kit: Kit, monkeypatch: pytest.MonkeyPatch, does: dict[str, Any]
) -> None:
    reads(monkeypatch, ("again", "One."))
    mends(kit, **does)
    run = kit.run()
    assert (run["status"], run.get("reading"), run.get("objections")) == ("review", "open", ["One."])
    assert git(kit.repo, "show", f"{run['branch']}:README.md").strip() == GOOD.strip()
    assert git(kit.repo, "show", f"{run['branch']}:check.py") != "raise SystemExit(1)"
    assert [c["ok"] for c in run["checks"]] == [True] and run["changed"]["files"] == 1


def test_nobody_reads_when_the_person_does_not_want_it_or_nobody_can(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    reader = reads(monkeypatch, ("again", "One."), broken=True)
    run = kit.run()
    assert run["status"] == "review" and "reading" not in run and not reader.seen
    kit.daemon.gate.resolve(run["card"], "decline")
    number = kit.daemon.usage.params.number
    monkeypatch.setattr(
        kit.daemon.usage.params, "number", lambda key: 0 if key == "run_sent_back" else number(key)
    )
    reader.broken = False
    kit.road["goals"][0]["status"] = "queued"
    run = kit.run()
    assert run["status"] == "review" and "reading" not in run and not reader.seen


def test_a_stop_while_it_is_read_keeps_the_work(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    started: list[str] = []
    reader = reads(monkeypatch, ("again", "One."))
    reader.before = lambda: kit.daemon.runs.stop(started[0])
    begun = kit.daemon.runs.begin
    started.append(begun(kit.space, None)["id"])
    run = kit.ended(started[0])
    assert run["status"] == "stopped" and len(kit.fakes.seen()) == 1 and run.get("kept")
    assert git(kit.repo, "show", f"{run['branch']}:README.md").strip() == GOOD.strip()
