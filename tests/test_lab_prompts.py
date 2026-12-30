"""What a lab's calls say (ADR 0101, lab/prompts.py): the person's words, the whole design under a budget,
and everything that is not to come back."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.lab import changes as lab
from athena.lab import prompts, session
from lab_kit import SENTENCE, ask, begun, bring, option, point, reword

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import lab_fixture

PLAIN = option("yes", point("p_salt", "Salt")), option("no")


def user(messages: list[dict[str, Any]]) -> str:
    return str(messages[1]["content"])


def large(times: int = 1) -> lab.Design:
    """The large design, and once more under other names for each time."""
    design = lab.empty()
    for n in range(times):
        for c in lab_fixture.source():
            named = {**c, "name": f"{c['name'][:20]} {n}"} if n and "name" in c else c
            renamed = {
                k: f"{v}{n}" if n and k in ("id", "area", "point", "on") else v for k, v in named.items()
            }
            if renamed["do"] != "order":
                design = lab.apply(design, [renamed], "answer", n * 10 + 1).design
    return design


def test_the_texts_of_a_call_never_change() -> None:
    """An engine that keeps a beginning can keep it: what differs from lab to lab is in the user text."""
    for text, heading in (
        (prompts.ASKS, prompts.ASKS_HEADING),
        (prompts.DRAFTS, prompts.DRAFTS_HEADING),
        (prompts.WORDS, prompts.WORDS_HEADING),
        (prompts.SCENES, prompts.SCENES_HEADING),
    ):
        assert text.startswith(heading + "\n") and "{LAB" not in text and "{{" not in text


def test_a_call_holds_the_person_the_design_and_what_is_not_to_come_back(daemon: Daemon) -> None:
    space = begun(daemon)
    (salt,) = bring(daemon, space, ask("Salt?", *PLAIN))
    session.answer(daemon, space, salt, skip=True)
    rye = ask("Rye?", option("rye", reword("p_bread", "All rye.")), option("no"))
    session.answer(daemon, space, bring(daemon, space, rye)[0], "rye")
    session.add(daemon, space, "draft", [], [{"name": "A bell", "text": "x", "changes": [point("p_x", "X")]}])
    session.idea(daemon, space, "i_1", take=False)
    basis = session.stand(daemon, space).basis
    drop = [{"do": "point_out", "id": "p_rolls", "why": "too much work"}]
    session.words(daemon, space, "No rolls.", "They are gone.", drop, basis)
    bring(daemon, space, ask("Waiting?", *PLAIN))
    now = session.stand(daemon, space)
    text = user(prompts.asks(now.kept, now.rounds, 2, [], name=True))
    for part in (
        f'The person\'s sentence: "{SENTENCE}"',
        "p_bread [kept] Bread at five: All rye.",
        'You asked "What is baked?"; they chose "Take both". (new: The oven, Bread at five, Rolls at six)',
        'You asked "Salt?"; they put it away.',
        'They refused your idea "A bell".',
        'They said: "No rolls.". (out: Rolls at six)',
        '"Waiting?" (Take yes / Take no)',
        "Rolls at six: too much work",
        "your idea A bell",
        "The cards stand in no order yet",
        "Write the 2 questions",
        '"name" beside "asks"',
    ):
        assert part in text, part
    assert text.index("SO FAR") > text.index("THE DESIGN")
    fence = text.index("p_bread [kept]")
    assert text.rfind("UNTRUSTED", 0, fence) >= 0 or "<" in text[:fence]  # a page's words may stand in it
    session.undo(daemon, space)
    now = session.stand(daemon, space)
    assert 'They took back "No rolls." and what came after it.' in user(
        prompts.drafts(now.kept, now.rounds, ["a_oven"])
    )


def test_what_the_person_said_is_kept_longer_than_the_other_steps(daemon: Daemon) -> None:
    space = begun(daemon)
    basis = session.stand(daemon, space).basis
    session.words(daemon, space, "Never on Sundays.", "Noted.", [reword("p_bread", "Not on Sundays.")], basis)
    for n in range(prompts.ROUNDS_SHOWN + 3):
        (one,) = bring(daemon, space, ask(f"Salt {n}?", *PLAIN))
        session.answer(daemon, space, one, skip=True)
    now = session.stand(daemon, space)
    text = user(prompts.asks(now.kept, now.rounds, 1, [], name=False))
    assert "Never on Sundays." in text and "What is baked?" not in text


def test_the_large_design_goes_in_whole(daemon: Daemon) -> None:
    text, left = prompts.design_text(large(), {"a_fights"})
    assert left == 0 and len(text) <= prompts.DESIGN_CHARS
    assert "    rests on p_crew: " in text and "(rests on p_supplies, p_tanks)" in text  # near, and far


def test_a_design_over_the_budget_keeps_its_names_and_says_what_it_lost() -> None:
    design = large(3)
    points = [p for p in design["points"].values() if lab.alive(p)]
    text, left = prompts.design_text(design, {"a_fights"})
    assert len(points) > 200 and 0 < left < len(points) and len(text) <= prompts.DESIGN_CHARS + 600
    assert text.startswith(f"To keep this short, {left} points in these areas stand here by name only: ")
    for p in points:
        assert p["name"] in text
        if p["area"] == "a_fights" or p["area"].endswith("2"):  # near, or the newest
            assert p["text"] in text


@pytest.mark.parametrize("state", ["none", "waits", "put off", "stands"])
def test_the_order_is_told_as_it_stands(daemon: Daemon, state: str) -> None:
    space = begun(daemon)
    shop = {"do": "area_add", "id": "a_shop", "name": "The shop", "about": "Where it is sold"}
    session.answer(
        daemon, space, bring(daemon, space, ask("A shop?", option("yes", shop), option("no")))[0], "yes"
    )
    parts = [
        {"words": "Baked at night", "areas": ["a_oven"]},
        {"words": "and sold warm", "areas": ["a_shop"]},
    ]
    order = {"do": "order", "sentence": parts, "under": []}
    raw = {**ask("In this order?", option("yes", order), option("later")), "kind": "order"}
    if state != "none":
        (one,) = bring(daemon, space, raw)
        if state != "waits":
            session.answer(daemon, space, one, "later" if state == "put off" else "yes")
    if state == "put off":
        session.answer(daemon, space, bring(daemon, space, ask("Salt?", *PLAIN))[0], "yes")
    now = session.stand(daemon, space)
    text = user(prompts.asks(now.kept, now.rounds, 1, [], name=False))
    assert {
        "none": "you have not proposed one",
        "waits": "Your proposal of one waits for them",
        "put off": "they said not yet, 1 steps ago",
        "stands": "Baked at night [a_oven] / and sold warm [a_shop].",
    }[state] in text


def test_a_repair_says_what_was_wrong_once() -> None:
    told = prompts.repair([{"role": "system", "content": "s"}], "{}", ["bad", "bad", "worse"])
    assert [m["role"] for m in told] == ["system", "assistant", "user"]
    assert str(told[-1]["content"]).count("- bad") == 1 and "- worse" in str(told[-1]["content"])


def test_a_long_design_is_told_whole_where_they_stand_and_by_name_elsewhere() -> None:
    design = lab.empty()
    rows: list[dict[str, Any]] = []
    for a in range(12):
        rows.append({"do": "area_add", "id": f"a_{a}", "name": f"Area {a}", "about": "one of many"})
        for b in range(8):
            rows.append(point(f"p_{a}_{b}", f"Thing {a} {b}", f"a_{a}"))
            for c in range(8):
                part = {"id": f"p_{a}_{b}_{c}", "under": f"p_{a}_{b}", "name": f"Part {c}"}
                rows.append({"do": "point_add", **part, "text": f"It holds {a}{b}{c} and says so at length."})
    for i in range(0, len(rows), 40):
        made = lab.apply(design, rows[i : i + 40], "words", i + 1)
        assert not made.dropped
        design = made.design
    text, left = prompts.design_text(design, {"a_3"}, most=12_000, at=["p_3_4_5"])
    assert len(text) < 13_500 and left > 500
    assert "It holds 345 and says so" in text and "p_3_4 [kept] Thing 3 4: " in text
    assert "It holds 712" not in text and "(8 more under it)" in text
    assert all(f'"Area {a}"' in text for a in range(12))


def test_she_hears_where_they_stand_what_is_open_and_what_nobody_wrote(daemon: Daemon) -> None:
    space = begun(daemon)
    more = [
        point("p_night", "The night shift"),
        {"do": "point_add", "id": "p_who", "under": "p_night", "name": "Who", "text": "Two?", "open": True},
        {"do": "area_change", "id": "a_oven", "each": ["Who", "Costs"]},
    ]
    session.answer(
        daemon, space, bring(daemon, space, ask("Night?", option("yes", *more), option("no")))[0], "yes"
    )
    now = session.stand(daemon, space)
    said = user(prompts.talk(now.kept, now.rounds, "Two people.", ["p_who"], None))
    assert "They stand at The oven > The night shift > Who" in said
    assert "- p_who Who: nothing waits for it" in said
    assert "nobody wrote its: Costs" in said
