"""An agent that looks something up on this computer (`athena.swarm.here`): how it is started, where it sits,
and that its answer comes back whole. The agent is a stand-in that plays what a real one answered."""

from __future__ import annotations

import json
import sys
import threading
from pathlib import Path
from typing import Any

import httpx
import pytest

from athena.runs import box
from athena.swarm import claims
from athena.swarm.brief import CLAIMS_MAX, question
from athena.swarm.hands import Order, Outcome
from athena.swarm.here import HereHands
from research_kit import html, serve
from runs_kit import Kit, kit, until

__all__ = ["kit"]

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="the sandbox is Windows's")

PLAYED = "runs_codex_look_up.jsonl"
QUOTE = "The construction of the Eiffel Tower structure was completed on Sunday, March 31, 1889."


def order(name: str = "swt_1", **over: Any) -> Order:
    given: dict[str, Any] = {
        "space_id": "",
        "kind": "look_up",
        "title": "In which year was the Eiffel Tower in Paris finished?",
        "done_when": "The year, and who says so",
        "repo": Path(),
        "base": "",
        "area": (),
    }
    return Order(id=name, **given | over)


def tried(kit: Kit, **over: Any) -> tuple[Outcome, list[Any]]:
    said: list[Any] = []
    space = over.pop("space_id", None) or kit.daemon.spaces.create({"name": "Tower"})["id"]
    HereHands(kit.daemon).start(order(space_id=space, **over), lambda _, what: said.append(what))
    until(lambda: [one for one in said if isinstance(one, Outcome)], 60)
    return said[-1], said


def started(kit: Kit) -> dict[str, Any]:
    [one] = kit.fakes.seen("codex")
    return one


def test_a_real_answer_comes_back_whole_and_stands(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    kit.fakes.set("codex", fixture=PLAYED)
    out, said = tried(kit)
    assert said[0] == "working" and (out.status, out.head, out.why) == ("passed", None, None)
    assert out.used is not None and out.used["input_tokens"] == 82088
    [one] = claims.read(out.answer)
    assert one.quote == QUOTE and "commentary" not in out.answer
    serve(monkeypatch, {one.url: html(f"In the end: {QUOTE} People came.")})
    stands, _ = claims.look(kit.daemon, kit.space, [one], threading.Event())
    assert [s.claim.url for s in stands] == [one.url]


def test_it_searches_and_can_run_nothing_in_an_empty_folder_of_its_own(kit: Kit) -> None:
    kit.fakes.set("codex", fixture=PLAYED)
    tried(kit)
    one = started(kit)
    argv = one["argv"]
    assert "web_search='live'" in argv and "web_search='disabled'" not in argv
    off = {argv[n + 1] for n, word in enumerate(argv) if word == "--disable"}
    assert {"shell_tool", "unified_exec", "view_image", "browser_use", "apps", "plugins"} <= off
    assert "default_permissions='worker'" in argv and "danger-full-access" not in argv
    assert "network={enabled=false}" in next(a for a in argv if a.startswith("permissions.worker="))
    where = Path(one["cwd"])
    assert where.parent.parent == (kit.data / box.FOLDER).resolve() and not where.is_relative_to(kit.repo)
    assert not where.exists()  # and nothing of it is left
    assert {p.name for p in (kit.data / box.FOLDER).iterdir()} - {box.GONE} == {box.STORE}


def test_what_it_is_told(kit: Kit) -> None:
    kit.fakes.set("codex", fixture=PLAYED)
    tried(kit, remarks=("Not kept, because the words it quotes are not on the page.",))
    brief = started(kit)["brief"]
    for words in ("Eiffel Tower in Paris finished?", "The year, and who says so", "are not on the page"):
        assert words in brief
    assert f"At most {CLAIMS_MAX} claims" in brief and '{"claims": []}' in brief
    assert brief == question(
        order(remarks=("Not kept, because the words it quotes are not on the page.",)), 6
    )


def test_an_agent_that_fails_says_why_and_answers_nothing(kit: Kit) -> None:
    kit.fakes.set("codex", fixture="runs_codex_failed.jsonl", exit=1)
    out, _ = tried(kit)
    assert out.status == "failed" and out.why is not None and not claims.read(out.answer)


def test_its_answer_outlives_a_restart(kit: Kit) -> None:
    kit.fakes.set("codex", fixture=PLAYED)
    space = kit.daemon.spaces.create({"name": "Tower"})["id"]
    out, _ = tried(kit, space_id=space)
    left = HereHands(kit.daemon).left(space)
    assert left["swt_1"] == out and json.loads(out.answer)["claims"]


def test_a_failing_page_is_not_the_agents_fault_alone(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    kit.fakes.set("codex", fixture=PLAYED)
    out, _ = tried(kit)
    [one] = claims.read(out.answer)
    serve(monkeypatch, {one.url: lambda _: httpx.Response(503)})
    _, refused = claims.look(kit.daemon, kit.space, [one], threading.Event())
    assert "the site answered 503" in refused[0].text
