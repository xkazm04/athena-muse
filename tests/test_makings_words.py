"""The words her pictures are asked for with (ADR 0192): those the trial was drawn with, never more than
one picture may be asked for in, never four times the same, and she looks at the person in all of them."""

from __future__ import annotations

import itertools
import re
from pathlib import Path

import pytest

from athena.contracts import MAKING_WHO_MAX, MAKING_WORDS_MAX
from athena.makings import picks, words
from athena.pictures import PROMPT_MAX_MAKING
from athena.recipes.format import FIELDS

ROOT = Path(__file__).resolve().parents[1]
TRIAL = ROOT / "docs" / "concepts" / "athenas" / "moulds"
MADE = {f: values[0] for f, values in FIELDS.items()}
OFFERS = {f: values for f, values in FIELDS.items()}


def test_every_sentence_is_one_the_trial_was_drawn_with() -> None:
    """The embers were found by drawing. A word changed here changes what she looks like, unseen."""
    source = (TRIAL / "words.js").read_text("utf-8")
    ours = [text for m in words.MATTER.values() for text in m]
    ours += [
        t for table in (words.POSE, words.CROP, words.FACE, words.EYES, words.HEART) for t in table.values()
    ]
    ours += list(words.COLOUR.values())
    for text in ours:
        assert text in source, text


@pytest.mark.parametrize("name", ["embers-3", "embers-4", "embers-6"])
def test_a_whole_picture_is_asked_for_as_it_was(name: str) -> None:
    said = (TRIAL / "prompts.md").read_text("utf-8")
    asked = (
        said.partition(f"**{name}**")[2].partition("> ")[2].partition("\n")[0].removesuffix(f" {words.NEVER}")
    )
    second = said.partition(f"{name}-other**")[2].partition("> ")[2].partition("\n")[0]
    who = re.split(r" (?=Seen from|The head is turned)", asked)[0]
    for made in _all():
        if words.new(made, who).removesuffix(f" {words.NEVER}") == asked:
            assert words.other(made) == second
            return
    raise AssertionError(f"no answers give the words of {name}")


def _all() -> list[dict[str, str]]:
    return [dict(zip(FIELDS, values, strict=True)) for values in itertools.product(*FIELDS.values())]


def test_the_longest_stays_within_what_one_picture_is_asked_for_in() -> None:
    """It is cut without a word where it does not, and what is cut is the end: no real person, no writing."""
    who, wish = "w" * MAKING_WHO_MAX, "x" * MAKING_WORDS_MAX
    fixes = sorted(words.FIX, key=lambda f: -len(words.FIX[f]))[: words.FIXES_MAX]
    chosen = {f: max(values, key=lambda v: len(_said(f, v))) for f, values in FIELDS.items()}
    longest = 0
    for n in range(6):
        for made in ({}, chosen):
            for given in (picks.afresh, picks.from_theirs):
                longest = max(
                    longest, *(len(p.prompt) for p in given(6, made, who, wish, OFFERS, str(n), fixes))
                )  # type: ignore[arg-type]
            base = picks.filled({}, OFFERS, str(n))
            many = picks.from_one(6, base, made, who, wish, OFFERS, str(n), fixes)  # type: ignore[arg-type]
            longest = max(longest, *(len(p.prompt) for p in many))
    assert 3_500 < longest <= PROMPT_MAX_MAKING


def _said(field: str, value: str) -> str:
    if field == "matter":
        return "".join(words.MATTER[value])
    return {"pose": words.POSE, "crop": words.CROP, "face": words.FACE, "eyes": words.EYES}.get(
        field, words.HEART if field == "heart" else words.COLOUR
    )[value]


def test_what_nobody_decided_is_another_one_in_each_picture() -> None:
    four = picks.afresh(4, {"colour": "blue"}, "", "", OFFERS, "s/1")
    assert {p.chosen["colour"] for p in four} == {"blue"}
    assert len({p.chosen["colour"] for p in picks.afresh(4, {}, "", "", OFFERS, "s/1")}) == 4
    for field in ("crop", "face"):
        assert len({p.chosen[field] for p in four}) == 3  # type: ignore[literal-required]
    assert len({p.who for p in four}) == 4 and all(set(p.chosen) == set(FIELDS) for p in four)
    assert four == picks.afresh(4, {"colour": "blue"}, "", "", OFFERS, "s/1")
    assert four != picks.afresh(4, {"colour": "blue"}, "", "", OFFERS, "s/2")


def test_she_looks_at_the_person_unless_they_say_otherwise() -> None:
    """The owner's one complaint about the first being made this way: it looked to the sky."""
    for seed in map(str, range(40)):
        base = picks.filled({}, OFFERS, seed)
        rounds = [
            picks.afresh(6, {}, "", "", OFFERS, seed),
            picks.from_theirs(6, {}, "", "", OFFERS, seed),
            picks.from_one(6, base, {}, "", "", OFFERS, seed),
        ]
        for six in rounds:
            assert {p.chosen["eyes"] for p in six} == {"iris"} and {p.chosen["heart"] for p in six} == {
                "none"
            }
            poses = [p.chosen["pose"] for p in six]
            assert set(poses) <= {"front", "turned_left", "turned_right"}
            assert poses[:3].count("front") == 3 or six is rounds[2]
            assert 4 <= poses.count("front") < 6  # one of a round of four is turned a little
        asked = picks.afresh(4, {"pose": "looking_up", "eyes": "lids"}, "", "", OFFERS, seed)
        assert {(p.chosen["pose"], p.chosen["eyes"]) for p in asked} == {("looking_up", "lids")}


def test_a_head_alone_has_no_light_in_a_chest() -> None:
    """Chosen by chance, taken over from a picture, or both at once: the crop and the light go together."""
    for seed in map(str, range(40)):
        for asked in ({}, {"heart": "chest"}, {"crop": "face"}):
            for p in picks.afresh(6, asked, "", "", OFFERS, seed):  # type: ignore[arg-type]
                assert (p.chosen["crop"], p.chosen["heart"]) != ("face", "chest")
                assert asked.items() <= p.chosen.items()
    base = {**MADE, "crop": "bust", "heart": "chest"}
    for p in picks.from_one(6, base, {"crop": "face"}, "", "", OFFERS, "s"):  # type: ignore[arg-type,typeddict-item]
        assert (p.chosen["crop"], p.chosen["heart"]) == ("face", "none")
        assert words.HEART["none"] in p.prompt  # whoever draws is told that the light goes
    base = {**MADE, "crop": "face", "heart": "none"}
    for p in picks.from_one(6, base, {"heart": "chest"}, "", "", OFFERS, "s"):  # type: ignore[arg-type,typeddict-item]
        assert p.chosen["heart"] == "chest" and p.chosen["crop"] != "face"
        assert words.CROP[p.chosen["crop"]].partition("{")[0] in p.prompt
    base = {**MADE, "crop": "bust", "heart": "chest"}  # and by chance beside a wish
    assert all(
        p.chosen["crop"] != "face"
        for n in range(20)
        for p in picks.from_one(6, base, {}, "", "older", OFFERS, str(n))  # type: ignore[arg-type]
    )


def test_a_round_from_one_picture_says_only_what_is_different() -> None:
    base = picks.filled({}, OFFERS, "s")
    other = next(c for c in FIELDS["colour"] if c != base["colour"])
    first, *more = picks.from_one(4, base, {"colour": other}, "", "with longer hair", OFFERS, "s")  # type: ignore[typeddict-item]
    assert first.prompt.startswith("with longer hair.") and words.COLOUR[other] in first.prompt
    assert words.MATTER[base["matter"]].matter not in first.prompt
    assert {k: v for k, v in first.chosen.items() if v != base[k]} == {"colour": other}  # type: ignore[literal-required]
    for pick in more:  # each of the others tries one more thing that nobody decided
        changed = {k for k, v in pick.chosen.items() if v != base[k]}  # type: ignore[literal-required]
        assert len(changed) == 2 and "colour" in changed and "matter" not in changed
    differs = [{k for k, v in p.chosen.items() if v != base[k]} - {"colour"} for p in more]  # type: ignore[literal-required]
    assert differs == [{"face"}, {"crop"}, {"pose"}]  # something else in each before anything twice
    assert len({p.prompt for p in (first, *more)}) == 4


def test_the_next_round_shows_what_the_last_one_did_not() -> None:
    """With who and colour said, two rounds in a hundred were once the very same four pictures."""
    for seed in map(str, range(40)):
        asked = [picks.afresh(4, {"colour": "red"}, "a wolf", "", OFFERS, seed, after=n) for n in (0, 4)]
        told = [(p.chosen["crop"], p.chosen["face"]) for p in (*asked[0], *asked[1])]
        assert len(set(told[:4])) == len(set(told[4:])) == 4
        assert len({p.prompt for p in (*asked[0], *asked[1])}) == 8
        for four in asked:  # the look the owner chose is half of every round
            assert [p.chosen["face"] for p in four].count("matter") == 2
        base = picks.filled({}, OFFERS, seed)
        first, second = (picks.from_one(4, base, {}, "", "older", OFFERS, seed, after=n) for n in (0, 4))
        assert not {p.prompt for p in first[1:]} & {p.prompt for p in second[1:]}
    all_the_same = [
        p.prompt
        for n in (0, 3)
        for p in picks.afresh(3, MADE, "a wolf", "", OFFERS, "s", after=n)  # type: ignore[arg-type]
    ]
    assert len(set(all_the_same)) == 6


@pytest.mark.parametrize("asked", [{}, {"face": "plane"}, {"face": "plane", "crop": "bust"}, MADE])
def test_no_picture_of_a_round_is_asked_for_twice(asked: dict[str, str]) -> None:
    base = picks.filled({}, OFFERS, "s")
    for given in (
        picks.afresh(6, {**asked, "colour": "red"}, "a wolf", "", OFFERS, "s"),  # type: ignore[arg-type,typeddict-item]
        picks.from_one(6, base, asked, "", "", OFFERS, "s"),  # type: ignore[arg-type]
    ):
        assert len({p.prompt for p in given}) == 6


def test_every_prompt_says_what_is_never_drawn() -> None:
    base = picks.filled({}, OFFERS, "s")
    asked = [
        *picks.afresh(4, {}, "", "", OFFERS, "s"),
        *picks.from_one(4, base, {}, "", "", OFFERS, "s"),
        *picks.from_theirs(4, {}, "", "", OFFERS, "s"),
    ]
    for said in ("no real person", "no known character", "no writing"):
        assert said in words.NEVER.lower()
    assert all(p.prompt.endswith(words.NEVER) or words.NEVER in p.prompt for p in asked)
    assert "{" not in "".join(p.prompt for p in asked)


def test_what_the_person_said_is_not_looked_through_for_our_places() -> None:
    assert "{pieces}" in words.new(MADE, "a being called {pieces}")
