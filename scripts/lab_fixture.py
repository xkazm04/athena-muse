"""Writes the labs the window is built and tested on, through the daemon's own rules (Think lab, ADR NEXT-a).

    uv run python scripts/lab_fixture.py            writes apps/desktop/src/lumen/lab/testing/labs.json
    uv run python scripts/lab_fixture.py --check    changes nothing; exit 1 when the committed file differs

The design is an invented game (`tests/fixtures/lab_lighthouse.json`), at the sizes a lab grows through:
`empty` (one sentence), `first` (a few cards), `proposal` (more cards, and the question that would order
them), `ordered` (cards under one sentence), `whole` (about ninety points, a clash, ideas and drafts).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from athena.contracts import Lab, LabAsk, LabDoing, LabRound, LabTools
from athena.lab import changes as lab
from athena.lab.view import wire

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "tests/fixtures/lab_lighthouse.json"
TARGET = ROOT / "apps/desktop/src/lumen/lab/testing/labs.json"
SPACE = "spc_1ab000000001"
AT = "2026-12-26T09:00:00Z"
SENTENCE = (
    "I want to design an idle game about keepers of lighthouses who collect sea creatures. What the player "
    "writes should change how fights go."
)
TOOLS: LabTools = {
    "pictures": {"on": False, "why": "No tool that draws is connected"},
    "search": {"on": True},
}

Change = dict[str, Any]


def source() -> list[Change]:
    return [c for part in json.loads(SOURCE.read_text(encoding="utf-8"))["rounds"] for c in part]


def some(changes: list[Change], areas: list[str], each: int) -> list[Change]:
    """The areas named with their first `each` points and the links between those."""
    held: dict[str, int] = {}
    kept: set[str] = set()
    out: list[Change] = []
    for c in changes:
        if c["do"] == "area_add" and c["id"] in areas:
            out.append(c)
        elif c["do"] == "point_add" and c["area"] in areas and held.get(c["area"], 0) < each:
            held[c["area"]] = held.get(c["area"], 0) + 1
            kept.add(c["id"])
            out.append({k: v for k, v in c.items() if k != "group"})
        elif c["do"] == "link" and {c["point"], c["on"]} <= kept:
            out.append(c)
    return out


def point(key: str, area: str, name: str, text: str) -> Change:
    return {"do": "point_add", "id": key, "area": area, "name": name, "text": text}


def grown(design: lab.Design, changes: list[Change], source_of: Any, rev: int) -> lab.Design:
    made = design
    for start in range(0, len(changes), 40):
        step = lab.apply(made, changes[start : start + 40], source_of, rev)
        assert not step.dropped, step.dropped
        made = step.design
    return made


def ask(design: lab.Design, rev: int, body: Change) -> LabAsk:
    options = [{**o, "touches": lab.touches(design, o["changes"])} for o in body["options"]]
    touched = list(dict.fromkeys(p for o in options for p in o["touches"]))
    return {**body, "options": options, "touches": touched, "basis_rev": rev}  # type: ignore[return-value]


def idea(design: lab.Design, n: int, name: str, text: str, changes: list[Change]) -> None:
    key = f"i_{n}"
    design["ideas"][key] = {
        "id": key,
        "name": name,
        "text": text,
        "state": "open",
        "changes": changes,
        "touches": lab.touches(design, changes),
    }


LOSS: Change = {
    "id": "q_loss",
    "kind": "choice",
    "ask": "What does a lost fight cost the player?",
    "why": "It decides how brave players are with their own words.",
    "advise": "nothing",
    "because": "Your players write the orders themselves, so a loss is how they learn to write better ones.",
    "options": [
        {
            "id": "nothing",
            "label": "Nothing, they try again",
            "says": "Trying new words is free, so people experiment.",
            "changes": [
                point("p_retry", "a_fights", "A lost fight costs nothing", "The crew may sail again at once.")
            ],
        },
        {
            "id": "rest",
            "label": "The crew needs a rest",
            "says": "A loss is felt, and a second crew becomes worth having.",
            "changes": [
                {
                    "do": "point_change",
                    "id": "p_crew",
                    "text": "A crew is four creatures. After a lost fight the four rest for an hour.",
                },
                point(
                    "p_pool", "a_fights", "A beaten crew rests an hour", "Another crew can sail meanwhile."
                ),
            ],
        },
        {
            "id": "shells",
            "label": "A few shells",
            "says": "Every fight is a small bet.",
            "changes": [
                point("p_bet", "a_fights", "A lost fight costs shells", "Ten shells, never more than half.")
            ],
        },
    ],
}
ORDER: Change = {
    "id": "q_order",
    "kind": "order",
    "ask": "Shall I put the cards in order under one sentence?",
    "why": "The six areas follow each other now: what is collected, how it fights, where it comes home.",
    "advise": "yes",
    "because": "Fights and orders already lean on each other, and the lighthouse is where both of them end.",
    "options": [
        {
            "id": "yes",
            "label": "Yes, order them",
            "says": "Each part of the sentence becomes the head of a column. Nothing is lost.",
            "changes": [
                {
                    "do": "order",
                    "sentence": [
                        {"words": "Keepers raise sea creatures", "areas": ["a_creatures", "a_grow"]},
                        {"words": "who fight by written orders", "areas": ["a_fights", "a_words"]},
                        {"words": "and come home to the light.", "areas": ["a_light", "a_sail"]},
                    ],
                    "under": [],
                }
            ],
        },
        {
            "id": "no",
            "label": "Not yet",
            "says": "They stay as they are, and I ask again later.",
            "changes": [],
        },
    ],
}
CLASH: Change = {
    "id": "q_clash",
    "kind": "clash",
    "ask": "Orders are read twenty times a day, but a shout needs reading in every fight. Which gives way?",
    "why": "A keeper who watches ten fights would run out of readings before noon.",
    "advise": "shouts_free",
    "because": "Shouts are the moment your players will remember, so they should not run out.",
    "clash": "c_1",
    "options": [
        {
            "id": "shouts_free",
            "label": "Shouts do not count",
            "says": "Written orders are limited, shouts are not. The running cost grows with watching.",
            "changes": [
                {
                    "do": "point_change",
                    "id": "p_readings",
                    "text": "A keeper may have twenty new orders read a day. Shouts are not counted.",
                },
                {
                    "do": "clash",
                    "a": "p_shout",
                    "b": "p_cost_cap",
                    "why": "Free shouts have no ceiling on cost.",
                },
            ],
        },
        {
            "id": "fixed_shouts",
            "label": "Shouts from a short list",
            "says": "Nothing has to be read, so they are instant and cost nothing.",
            "changes": [
                {
                    "do": "point_change",
                    "id": "p_shout",
                    "name": "Three ready shouts in a watched fight",
                    "text": "The player picks from three shouts prepared from their own orders.",
                },
                {"do": "point_out", "id": "p_shout_fast", "why": "Ready shouts need no reading."},
            ],
        },
    ],
}
LOOK: Change = {
    "id": "q_look",
    "kind": "look",
    "ask": "What should the sea look like?",
    "why": "Every picture I draw from here on follows it.",
    "options": [
        {
            "id": key,
            "label": label,
            "says": says,
            "draw": f"A lighthouse above a calm sea at dusk, {words}",
            "changes": [{"do": "look", "words": words}],
        }
        for key, label, says, words in (
            (
                "paint",
                "Flat painted shapes",
                "Calm, and small creatures stay readable.",
                "flat gouache shapes",
            ),
            ("ink", "Ink and one colour", "Like an old sailor's book.", "ink drawing with one blue wash"),
            ("glass", "Coloured glass", "Every wave catches the lamp.", "stained glass with soft light"),
        )
    ],
}


def made(
    name: str,
    design: lab.Design,
    rev: int,
    asks: list[LabAsk],
    doing: list[LabDoing],
    last: LabRound | None,
    tools: LabTools = TOOLS,
) -> Lab:
    return wire(SPACE, name, SENTENCE, rev, design, asks, doing, rev, tools, last=last)


def answered(n: int, question: str, answer: str, changed: list[tuple[str, Any]]) -> LabRound:
    return {
        "id": f"r_{n}",
        "n": n,
        "at": AT,
        "source": "answer",
        "ask": question,
        "answer": answer,
        "changed": [{"id": k, "what": w} for k, w in changed],
    }


def build() -> dict[str, Lab]:
    every = source()
    order = next(c for c in every if c["do"] == "order")
    labs: dict[str, Lab] = {}
    drafting: LabDoing = {"id": "d_1", "what": "drafts", "since": AT, "about": "Fights at sea"}
    asking: LabDoing = {"id": "d_2", "what": "asks", "since": AT}

    labs["empty"] = made("Lighthouse keepers", lab.empty(), 1, [], [asking], None)

    first = grown(lab.empty(), some(every, ["a_creatures", "a_fights", "a_words"], 4), "answer", 4)
    drafts = [
        point("p_retry_same", "a_fights", "The same storm can be tried twice", "It waits until tomorrow."),
        point("p_example", "a_words", "Each order shows an example", "A grey line says what others wrote."),
        {"do": "link", "point": "p_example", "on": "p_free", "why": "It helps people start writing."},
    ]
    first = grown(first, drafts, "draft", 5)
    idea(first, 1, "Creatures remember how you talk", "An order given often works better.", [
        point("p_habit", "a_words", "Often used orders work better", "After ten uses the crew is quicker."),
        {"do": "point_change", "id": "p_limit", "text": "A crew holds five orders, the first is best."},
    ])  # fmt: skip
    last = answered(
        4, "How do words change a fight?", "Written before the fight", [("p_free", "new"), ("p_set", "new")]
    )
    labs["first"] = made("Lighthouse keepers", first, 5, [ask(first, 5, LOSS)], [drafting], last)

    six = ["a_creatures", "a_grow", "a_fights", "a_words", "a_light", "a_sail"]
    cards = grown(lab.empty(), some(every, six, 5), "answer", 11)
    labs["proposal"] = made("Lighthouse keepers", cards, 11, [ask(cards, 11, ORDER)], [], None)

    under_one = grown(cards, ORDER["options"][0]["changes"], "answer", 12)
    under_one = grown(under_one, drafts, "draft", 13)
    said = answered(12, ORDER["ask"], "Yes, order them", [])
    looks = ask(under_one, 13, LOOK)
    labs["ordered"] = made("Lighthouse keepers", under_one, 13, [looks, ask(under_one, 13, LOSS)], [], said)

    whole = grown(lab.empty(), [c for c in every if c["do"] != "order"], "answer", 57)
    whole = grown(
        whole, [order, {"do": "look", "words": "flat painted shapes with soft light"}], "answer", 58
    )
    whole = grown(whole, drafts, "draft", 59)
    idea(whole, 1, "The log is told by a creature", "After a loss one of the crew says what went wrong.", [
        {"do": "point_change", "id": "p_report", "text": "One creature of the crew tells why it was lost."},
        {"do": "clash", "a": "p_report", "b": "p_no_chat", "why": "The model would speak as a creature."},
    ])  # fmt: skip
    idea(whole, 2, "A coast shares one order", "Twenty keepers agree on one sentence for the giant.", [
        point("p_one_order", "a_keepers", "A coast writes one order together", "It counts for all crews."),
    ])  # fmt: skip
    clash: Change = {
        "do": "clash",
        "a": "p_shout",
        "b": "p_readings",
        "why": "A shout is read by the model in every fight, and a keeper has twenty readings a day.",
    }
    change: Change = {
        "do": "point_change",
        "id": "p_shout",
        "text": "In a watched fight the player shouts freely.",
    }
    step = lab.apply(whole, [change, clash], "answer", 60)
    assert not step.dropped
    last = answered(60, "May a player step in during a fight?", "Yes, by shouting", [("p_shout", "clash")])
    last["changed"] = step.changed
    asks = [ask(step.design, 60, CLASH), ask(step.design, 60, LOSS)]
    labs["whole"] = made("Lighthouse keepers", step.design, 60, asks, [drafting], last)
    return labs


def text() -> str:
    return json.dumps(build(), ensure_ascii=False, indent=1) + "\n"


def main(argv: list[str]) -> int:
    made_now = text()
    if "--check" in argv:
        if TARGET.exists() and TARGET.read_text(encoding="utf-8") == made_now:
            return 0
        print("labs.json is not what the daemon's rules make: run uv run python scripts/lab_fixture.py")
        return 1
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(made_now, encoding="utf-8", newline="\n")
    for name, one in build().items():
        print(name, len(one["areas"]), "areas", len(one["points"]), "points", len(one["links"]), "links")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
