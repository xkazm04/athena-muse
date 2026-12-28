"""Who comes, says what and when: by rule and by a kept seed, never by a model. The words are the card's own.

- A question is answered in the person's own words when it touches something they have not told (a word of
  `hear`): two things at most, one when they are short today (`half`), and what they tell unasked with the
  first of them.
- Any other question changes nothing for them: they pick, let her decide, or say they are not sure, as the
  seed has it. After more of those than their patience (`leaves_after`) they let her decide the rest.
- Once the project stands they say what is left of the unasked and their standing wish, slip once (a wrong
  figure, in passing), change their mind if the card says so, put in their file, and ask for the thing itself.
- On the next day they bring the changed fact and ask what to do first."""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Any

import cards as people
import match

CLOSING = "That is all I have. Now give me the thing itself, so that I can use it."
FIRST = "What should I do first?"
#: How somebody answers a question that is nothing to them, and how often.
WAYS = (("suggested", 0.45), ("other", 0.2), ("decide", 0.2), ("assume", 0.15))
#: Kinds of question whose answer is a pick among its options.
PICKS = ("choice", "multi", "scale", "assume")
NOTE_MAX = 600


@dataclass
class Act:
    way: str  # own | pick | decide | assume | leave
    text: str = ""  # what the person says, word for word
    values: list[str] = field(default_factory=list)
    again: str | None = None  # the fact this asks for once more


def pasted(card: people.Card) -> str:
    """The file, as the app sends it: its name, then its words."""
    return f"From my file {card['file']['name']}:\n{card['file']['text']}"


class Person:
    def __init__(self, card: people.Card, seed: int, told: list[str] | None = None, useless: int = 0) -> None:
        self.card = card
        self.seed = seed
        self.told = told if told is not None else []
        self.useless = useless

    def _draw(self, what: str) -> random.Random:
        return random.Random(f"{self.seed}:{self.card['id']}:{what}")

    def _untold(self, how: str) -> list[people.Fact]:
        facts = self.card["facts"]
        return [f for f in facts if f["told"] == how and f["id"] not in self.told]

    def answer(self, question: dict[str, Any], suggested: list[str]) -> Act:
        """The act for one question. What it tells is kept in `told`, what was no use in `useless`."""
        r = self._draw(question["ask"])
        ask = question["ask"]

        def touched(f: people.Fact, least: int = 1) -> bool:
            return sum(match.mentions(w, ask) for w in f.get("hear", [])) >= least

        fits = [f for f in self._untold("asked") if touched(f)]
        if fits:
            short = r.random() < self.card["temper"]["half"]
            tell = fits[: 1 if short else 2] + ([] if short else self._untold("unasked"))
            words = ""
            for f in tell:
                if len(more := f"{words} {f['say']}".strip()) <= NOTE_MAX:
                    words = more
                    self.told.append(f["id"])
            return Act("own", words)
        heard = [f["id"] for f in self.card["facts"] if f["id"] in self.told and touched(f, 2)]
        again = heard[0] if heard else None
        self.useless += 1
        if self.useless > self.card["temper"]["leaves_after"]:
            return Act("leave", again=again)
        way = r.choices([w for w, _ in WAYS], [p for _, p in WAYS])[0]
        labels = {o["value"]: o["label"] for o in question["options"] if "locked" not in o}
        if question["kind"] not in PICKS or not labels:
            way = "decide" if way in ("suggested", "other") else way
        if way in ("decide", "assume"):
            return Act(way, again=again)
        values = [v for v in suggested if v in labels] if way == "suggested" else []
        values = values or [r.choice(sorted(labels))]
        return Act("pick", ", ".join(labels[v] for v in values), values, again)

    def then(self) -> list[tuple[str, str]]:
        """(name, words) of what they say once the project stands, on the first day."""
        out = []
        left = [f["say"] for f in self._untold("unasked")]
        out.append(("left", " ".join([*left, self.card["rule"]["text"]])))
        temper = self.card["temper"]
        for how in ("slip", "mind"):
            if how in temper:
                out.append((how, temper[how]["say"]))
        out.append(("file", pasted(self.card)))
        out.append(("closing", CLOSING))
        return out

    def told_by_end(self) -> list[str]:
        """The facts this person has told once the first day is over."""
        spoken = {f["id"] for f in self.card["facts"] if f["told"] in ("unasked", "file")}
        spoken |= {self.card["temper"][k]["fact"] for k in ("mind",) if k in self.card["temper"]}
        return [f["id"] for f in self.card["facts"] if f["id"] in spoken or f["id"] in self.told]

    def tomorrow(self) -> list[tuple[str, str]]:
        return [("change", self.card["change"]["say"]), ("first", FIRST)]
