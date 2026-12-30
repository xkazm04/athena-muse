"""Several contained agents on one goal in one copy, then one who minds the whole (`athena.runs.together`)."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest

from athena.engine import TextDelta, ToolCall, Usage
from athena.runs import reading
from runs_kit import Kit, git, kit, until
from runs_reader_kit import Reader

__all__ = ["kit"]

PARTS = [
    {"title": "The readme", "what": "README.md says what it is."},
    {"title": "The guide", "what": "GUIDE.md says how it is used."},
]
ONE, TWO, LAST = "Yours is: The readme", "Yours is: The guide", "Mind the whole."


class Cuts(Reader):
    """The project's engine: how it cuts a goal, and then what it says of the work."""

    parts: Any = PARTS

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        if not messages[0]["content"].startswith("## Cutting"):
            yield from super().complete(messages, tools)
            return
        self.asked = messages[1]["content"]
        yield TextDelta(json.dumps({"parts": self.parts}))
        yield Usage(input_tokens=10, output_tokens=1)


@pytest.fixture
def cuts(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> Cuts:
    kit.road.update({"containment": "sandbox", "unsandboxed_agreed": False, "agents": ["codex"]})
    hands(kit, monkeypatch, 4)
    engine = Cuts([("accept", "")])
    monkeypatch.setattr(reading, "engine_for", lambda daemon, space_id: engine)
    does(kit)
    return engine


def hands(kit: Kit, monkeypatch: pytest.MonkeyPatch, most: int) -> None:
    number = kit.daemon.usage.params.number
    monkeypatch.setattr(
        kit.daemon.usage.params, "number", lambda key: most if key == "run_hands" else number(key)
    )


def does(kit: Kit, **more: dict[str, Any]) -> None:
    told = {ONE: {"files": {"README.md": "# Tiny\n"}}, TWO: {"files": {"GUIDE.md": "Use it.\n"}}}
    told[LAST] = {"files": {"WHOLE.md": "Both.\n"}}
    for name, spec in more.items():
        told[{"one": ONE, "two": TWO, "last": LAST}[name]] = spec
    kit.fakes.set("codex", fixture="runs_codex.jsonl", files={"README.md": "# Alone\n"}, told=told)


def agents(kit: Kit) -> list[dict[str, Any]]:
    return [one for one in kit.fakes.seen("codex") if "brief" in one]


def test_two_work_in_one_copy_and_a_third_minds_the_whole(kit: Kit, cuts: Cuts) -> None:
    run = kit.run()
    assert (run["status"], run.get("hands")) == ("review", ["The readme", "The guide"]), run
    *both, last = agents(kit)
    assert len(both) == 2 and len({one["cwd"] for one in agents(kit)}) == 1
    assert {ONE in one["brief"] for one in both} == {True, False} and LAST in last["brief"]
    assert all("working alone" not in one["brief"] and "one of 2 agents" in one["brief"] for one in both)
    held = git(kit.repo, "ls-tree", "--name-only", run["branch"]).split()
    assert {"README.md", "GUIDE.md", "WHOLE.md"} <= set(held)
    assert "README.md" in cuts.asked and "Describe the project" in cuts.asked and "At most 4" in cuts.asked


def test_what_all_of_them_used_is_what_the_run_used(kit: Kit, cuts: Cuts) -> None:
    several = kit.run()["used"]
    kit.daemon.gate.resolve(kit.daemon.runs.view(kit.space)["runs"][0]["card"], "decline")
    kit.road["goals"][0]["status"] = "queued"
    cuts.parts = []
    alone = kit.run()["used"]
    assert several["input_tokens"] == 3 * alone["input_tokens"]
    assert several["output_tokens"] == 3 * alone["output_tokens"]


@pytest.mark.parametrize("answer", [[], PARTS[:1], PARTS * 3, "nonsense", [{"title": "No more"}] * 2])
def test_a_goal_that_is_not_cut_is_one_agents(kit: Kit, cuts: Cuts, answer: Any) -> None:
    cuts.parts = answer
    run = kit.run()
    assert run["status"] == "review" and "hands" not in run and len(agents(kit)) == 1


def test_one_agent_is_what_happens_unless_the_person_wants_more(
    kit: Kit, cuts: Cuts, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert next(p for p in kit.daemon.usage.params.list() if p["key"] == "run_hands")["value"] == 1
    hands(kit, monkeypatch, 1)
    assert "hands" not in kit.run() and len(agents(kit)) == 1 and not hasattr(cuts, "asked")


def test_agents_without_a_sandbox_never_stand_together(kit: Kit, cuts: Cuts) -> None:
    kit.road.update({"containment": "none", "unsandboxed_agreed": True})
    assert "hands" not in kit.run() and len(agents(kit)) == 1


def test_who_breaks_off_fails_nothing_and_the_last_one_hears_of_it(kit: Kit, cuts: Cuts) -> None:
    does(kit, two={"files": {}, "fixture": None, "exit": 1})
    run = kit.run()
    assert run["status"] == "review", run
    whole = agents(kit)[-1]["brief"]
    assert "The guide: GUIDE.md says how it is used. It broke off" in whole and whole.count("broke off") == 1


def test_when_all_break_off_nobody_goes_over_the_whole(kit: Kit, cuts: Cuts) -> None:
    broken: dict[str, Any] = {"files": {}, "fixture": None, "exit": 1}
    does(kit, one=broken, two=broken)
    run = kit.run()
    assert run["status"] == "failed" and run["reason_code"]["code"] == "runs.agent_failed"
    assert len(agents(kit)) == 2


def test_a_stop_ends_all_of_them(kit: Kit, cuts: Cuts) -> None:
    waits = [kit.data / f"pids-{n}.json" for n in (1, 2)]
    does(kit, one={"files": {}, "hang": str(waits[0])}, two={"files": {}, "hang": str(waits[1])})
    begun = kit.daemon.runs.begin(kit.space, None)["id"]
    until(lambda: all(at.exists() for at in waits))
    kit.daemon.runs.stop(begun)
    run = kit.ended(begun)
    assert run["status"] == "stopped" and len(agents(kit)) == 2
