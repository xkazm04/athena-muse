"""Several pieces go in as one once a later piece mended what was held against an earlier one
(`athena.runs.whole`, ADR 0236): who is chosen, what the reader is asked, and that nothing else gets in so."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from athena.contracts import AgentRun
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.runs import reading
from athena.runs.store import RunTable
from puts_in_kit import Side, Two, here, quiet, two
from runs_kit import git, kit
from runs_reader_kit import Reader

__all__ = ["here", "kit", "quiet", "two"]

HELD = "a.txt says nothing."


class Whole(Reader):
    """Answers what it is asked of several pieces: a verdict and how each remark stands."""

    def __init__(self, *answers: dict[str, Any]) -> None:
        super().__init__([("accept", "")])
        self.answers = list(answers)
        self.during: Callable[[], object] = lambda: None

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.during()
        if self.broken:
            raise EngineError("it is out")
        said = self.answers[min(len(self.seen), len(self.answers) - 1)]
        self.seen.append(messages)
        yield TextDelta(json.dumps(said))
        yield Usage(input_tokens=10, output_tokens=1)


SETTLED = {"verdict": "accept", "remarks": "", "held": {"1": "settled"}}


def reads(monkeypatch: pytest.MonkeyPatch, *answers: dict[str, Any]) -> Whole:
    reader = Whole(*answers or (SETTLED,))
    monkeypatch.setattr(reading, "engine_for", lambda daemon, space_id: reader)
    return reader


def pile(side: Side, *names: str) -> list[AgentRun]:
    """Pieces one on the other, and something is held against the first."""
    runs = [side.build(name) for name in names]
    side.alter(runs[0], objections=[HELD], reading="open")
    return runs


def statuses(side: Side, runs: list[AgentRun]) -> list[str]:
    return [side.run(run)["status"] for run in runs]


def test_what_a_later_piece_mended_goes_in_as_one_merge(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    runs, before = pile(here, "a", "b", "c"), here.tip()
    reader = reads(monkeypatch)
    here.give()
    here.look()
    assert statuses(here, runs) == ["done"] * 3 and here.files() >= {"a.txt", "b.txt", "c.txt"}
    assert git(here.repo, "rev-list", "--first-parent", "--count", f"{before}..main") == "1"
    [asked] = reader.seen
    told = asked[1]["content"]
    assert all(one in told for one in ("Make a", "Make b", "Make c", f"Remark 1. {HELD}", "+++ b/a.txt"))
    for run in runs:
        now, card = here.run(run), here.card(run)
        assert now["by_word"] and "waits" not in now and card["state"] == "approved"
        assert card["outcome"].startswith("Athena put it in") and here.daemon.receipts.by_key(card["id"])
    assert here.putting.view(here.space)["given"]["today"] == 1  # one going in, and not three
    here.look()
    assert len(reader.seen) == 1


@pytest.mark.parametrize(
    "answer",
    [
        {"verdict": "again", "remarks": "It is still wrong.", "held": {"1": "open"}},
        {"verdict": "again", "remarks": "It is still wrong.", "held": {"1": "settled"}},  # something else
        {"verdict": "accept", "remarks": "", "held": {"1": "open"}},  # it contradicts itself
        {"verdict": "accept", "remarks": "", "held": {"1": "elsewhere"}},  # nobody saw it mended
        {"verdict": "accept", "remarks": ""},
        {"verdict": "accept", "remarks": "", "held": "all settled"},
    ],
)
def test_while_anything_is_left_none_of_them_goes_in_and_it_is_said(
    here: Side, monkeypatch: pytest.MonkeyPatch, answer: dict[str, Any]
) -> None:
    runs, before = pile(here, "a", "b"), here.tip()
    reader = reads(monkeypatch, answer)
    here.give()
    here.look()
    assert here.tip() == before and statuses(here, runs) == ["review"] * 2
    last = here.run(runs[1])
    assert last["held_together"] == (answer["remarks"] or HELD)
    for _ in range(2):  # and nobody is asked again about the same
        assert here.waits(runs[1]) == "runs.waits_whole" and here.waits(runs[0]) == "runs.waits_objections"
        here.look()
    assert len(reader.seen) == 1


def test_a_newer_piece_has_them_read_anew_with_what_was_held_last(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    reads(monkeypatch, {"verdict": "again", "remarks": "b.txt is wrong.", "held": {"1": "settled"}})
    here.give()
    here.look()
    reader = reads(monkeypatch, {**SETTLED, "held": {"1": "settled", "2": "settled"}})
    runs.append(here.build("c"))  # which is read by itself first
    here.look()
    assert len(reader.seen) == 2 and "Remark 2. b.txt is wrong." in reader.seen[1][1]["content"]
    assert statuses(here, runs) == ["done"] * 3


def test_the_newest_piece_has_to_hold_by_itself(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    runs = pile(here, "a", "b", "c")
    here.alter(runs[2], objections=["c.txt is wrong."], reading="open")
    reads(monkeypatch)
    here.give()
    here.look()
    assert statuses(here, runs) == ["done", "done", "review"]
    assert here.waits(runs[2]) == "runs.waits_objections" and "c.txt" not in here.files()


@pytest.mark.parametrize(
    ("found", "why"),
    [
        ({"tests_gone": ["test_a.py"]}, "runs.waits_tests_gone"),
        ({"restored": ["core.hooksPath"]}, "runs.waits_restored"),
        ({"yours_gone": ["mine"]}, "runs.waits_yours_gone"),
        ({"sandboxed": False}, "runs.waits_open"),
    ],
)
def test_only_a_readers_word_is_made_good_so(
    here: Side, monkeypatch: pytest.MonkeyPatch, found: dict[str, Any], why: str
) -> None:
    runs = pile(here, "a", "b")
    here.alter(runs[0], **found)
    reader = reads(monkeypatch)
    here.give()
    here.look()
    assert statuses(here, runs) == ["review"] * 2 and not reader.seen


def test_what_runs_by_itself_keeps_all_of_them(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    first = here.build("a", {".github/workflows/x.yml": "on: push\n"})
    second = here.build("b")
    here.alter(first, objections=[HELD], reading="open")
    reader = reads(monkeypatch)
    here.give()
    here.look()
    assert statuses(here, [first, second]) == ["review"] * 2 and not reader.seen


def test_without_the_word_or_past_the_days_most_nobody_is_asked(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    reader = reads(monkeypatch)
    here.look()
    monkeypatch.setattr(here.putting, "_day_full", lambda space_id: _full())
    here.give()
    here.look()
    assert statuses(here, runs) == ["review"] * 2 and not reader.seen


def _full() -> Any:
    from athena.codes import said

    return said("runs.word_day", n=1)


def test_a_reader_that_gives_no_answer_is_asked_again_later(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    reader = reads(monkeypatch)
    reader.broken = True
    here.give()
    here.look()
    assert here.waits(runs[1]) == "runs.merge_order"
    reader.broken = False
    here.look()
    assert not reader.seen  # its pause is not over
    here.later(monkeypatch)
    assert statuses(here, runs) == ["done"] * 2


def test_one_left_out_while_they_are_read_keeps_the_rest(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    runs, before = pile(here, "a", "b"), here.tip()
    reader = reads(monkeypatch)
    reader.during = lambda: here.daemon.gate.resolve(runs[0]["card"], "decline")
    here.give()
    here.look()
    assert here.tip() == before and statuses(here, runs) == ["stopped", "review"]


def test_stop_and_taking_the_word_back_end_it(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    runs, before = pile(here, "a", "b"), here.tip()
    reader = reads(monkeypatch)
    reader.during = lambda: here.daemon.runs.stop(runs[1]["id"])
    here.give()
    here.look()
    assert here.tip() == before and statuses(here, runs) == ["review"] * 2
    reader.during = lambda: None
    here.look()
    assert here.tip() == before  # it is left to the person until the word is given anew
    reader.during = lambda: here.putting.take_back(here.space)
    here.give()
    here.look()
    assert here.tip() == before and statuses(here, runs) == ["review"] * 2


def test_a_branch_that_moved_on_is_tried_with_all_of_them(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    here.commit("rules-a-out.txt")  # the check does not pass with a.txt beside it
    before = here.tip()
    reads(monkeypatch)
    here.give()
    here.look()
    assert here.tip() == before and here.waits(runs[1]) == "runs.merged_check"
    assert statuses(here, runs) == ["review"] * 2 and len(here.daemon.runs.view(here.space)["runs"]) == 2


def test_too_much_to_be_read_as_one_is_said_and_less_of_it_is_read(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    runs.append(here.build("c", {"c.txt": "c\n" * 4000}))
    reader = reads(monkeypatch)
    monkeypatch.setattr(reading, "PART_CHARS", 800)
    here.give()
    here.look()
    assert statuses(here, runs) == ["done", "done", "review"]  # without the large one they were read
    assert len(reader.seen) == 1


def test_a_line_that_is_too_much_says_so(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    runs = pile(here, "a", "b")
    reader = reads(monkeypatch)
    monkeypatch.setattr(reading, "WHOLE_PARTS_MAX", 0)
    here.give()
    here.look()
    here.look()
    assert here.waits(runs[1]) == "runs.waits_whole_large" and not reader.seen


def test_they_are_sent_as_one(two: Two, monkeypatch: pytest.MonkeyPatch) -> None:
    here = two.one
    runs, before = pile(here, "a", "b"), two.at()
    reads(monkeypatch)
    here.give(push=True)
    here.look()
    assert statuses(here, runs) == ["done"] * 2 and two.at() == here.tip() != before
    assert git(here.repo, "rev-list", "--first-parent", "--count", f"{before}..main") == "1"


def test_the_named_reader_has_nobody_in_its_place(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[bool] = []
    was = reading.asking

    def asking(*args: Any, **how: Any) -> Any:
        asked.append(how["stand_in"])
        return was(*args, **how)

    runs = pile(here, "a", "b")
    monkeypatch.setattr(reading, "asking", asking)
    here.give()
    row = here.row(runs[1])
    row.body["sandboxed"], row.place["open"] = False, "1"
    monkeypatch.setattr(reading, "of_another_maker", lambda *_: None)
    here.kit.road["second_reader"] = {"agent": "codex"}
    ask = here.daemon.runs._reader(row, stand_in=False)
    assert ask is None and asked == [False]
    other = Reader([("accept", "")], broken=True)
    monkeypatch.setattr(reading, "of_another_maker", lambda *_: other)
    ask = here.daemon.runs._reader(row, stand_in=False)
    assert ask is not None
    with pytest.raises(EngineError):
        ask([{"role": "user", "content": "x"}], "swarm:review")


def test_a_change_read_in_parts_needs_each_remark_settled_somewhere(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(reading, "PART_CHARS", 60)
    patch = "".join(f"diff --git a/{n} b/{n}\n+{n * 30}\n" for n in "ab")

    def of(*answers: dict[str, Any]) -> reading.Whole:
        left = list(answers)
        return reading.of_several(
            lambda messages, tag: json.dumps({"verdict": "accept", "remarks": "", **left.pop(0)}),
            ["Make a"],
            ["One.", "Two."],
            patch,
        )

    one, other = {"held": {"1": "settled", "2": "elsewhere"}}, {"held": {"1": "elsewhere", "2": "settled"}}
    assert of(one, other).verdict == "accept"
    assert of(one, {"held": {"1": "open", "2": "settled"}}) == reading.Whole("again", "One.")
    assert of(one, one) == reading.Whole("again", "Two.")
    assert of(one, {**other, "verdict": "again", "remarks": "Three."}) == reading.Whole("again", "Three.")
    assert of(one, {**other, "verdict": "unsure"}).verdict == "unsure"
    assert reading.of_several(lambda m, t: "", ["x"], [], "").verdict == "unsure"


def test_a_swarms_piece_and_an_older_row_are_read_as_they_are(here: Side) -> None:
    run = here.build("a")
    table = RunTable(here.daemon.store)
    row = here.row(run)
    assert "whole" not in row.place
    row.body["swarm"] = "swm_1"
    table.save(row)
    here.give()
    here.look()
    assert here.run(run)["status"] == "done"
