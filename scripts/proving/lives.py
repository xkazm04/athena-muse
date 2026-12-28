"""A life by code: what one of the people said over ninety days, among their other projects, written through
the app's own functions, each day on its own date with the nightly sweep after it. No model.

What is assumed here, and not measured of anybody: everything told in the project is said once, the opening
and the rule on the first day and the rest over the next two months; she keeps the rule and every second thing
as a fact of its own, never in place of an older one; the rule holds always where the checkout under test has
that, which is what `remember` asks of her and `keeps.py` measures; one memory in five belongs to
this project (one in ten among forty projects), one in twenty is for every project, and one in four is a fact and
not an exchange."""

from __future__ import annotations

import inspect
import random
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import cards as people
import match

from athena import clock
from athena.app import Daemon

DAYS = 90
#: The chatter around the facts; {a} and {b} are words of the project, {who} is a first name. After
#: `scripts/home_fixture.py`, without its days and figures: those would be taken for a card's.
SAID = (
    ("What is still open for the {a}?", "Two things: who brings it, and the {b}. {who} wanted to answer."),
    ("Write down the {a} for me, please.", "It is written down, beside the {b}."),
    ("Is the {a} settled?", "Not yet. {who} has not answered, and without that the rest stays a guess."),
    (
        "How did we do the {a} last time?",
        "You did it with {who} and said you would start earlier with the {b}.",
    ),
    ("Who takes care of the {a}?", "{who} does. I put the name beside it."),
    ("What did we decide about the {a}?", "The simpler way, and no second trip. The {b} was to follow."),
    ("Is there anything new about the {a}?", "One thing: {who} asked about the {b}."),
    ("Keep the {a} in mind, please.", "Kept. It stands beside the {b}."),
    ("Did {who} say anything about the {a}?", "Only that it can wait."),
    ("Put the {a} before the {b}.", "The {a} is before the {b} now."),
)
KEPT = (
    "{who} takes care of the {a} and the {b}.",
    "The {a} comes before the {b}.",
    "{who} would rather hear about the {a} than about the {b}.",
    "The {b} waits until the {a} is done.",
    "Ask {who} before anything about the {a} is changed.",
)
_NAMES = "Petra Marek Lucie Tomas Ivana Karel Simon Pavel Klara Filip Olga Nina Hugo Ines Ruben Greta"
WHO = _NAMES.split()
_NOUNS = (
    "invoice contract website logo budget offer newsletter workshop landlord accountant dentist "
    "insurance flight hotel garden boiler printer laptop wedding cake speech guests lamp shelf bicycle "
    "engine tyres paint ladder curtain mattress passport visa ticket luggage camera lens gallery frame "
    "poster stamp letter envelope parcel receipt salary bonus schedule meeting minutes agenda slides "
    "keynote microphone speaker cable battery charger"
)
THINGS = _NOUNS.split()
HER = ("Good, I have that.", "Thank you, I will keep to it.", "Understood.", "That helps.")


@dataclass
class Life:
    daemon: Daemon
    space: str
    #: By fact: the day of the life (0 the first, 89 the last) on which what holds now was said.
    said: dict[str, int] = field(default_factory=dict)
    memories: int = 0


def move(day: date, minute: int = 0) -> None:
    """Her clock to that day, from nine in the morning. This process is no app: only it lives then."""
    at = datetime(day.year, day.month, day.day, 9, tzinfo=UTC) + timedelta(minutes=minute % 700)
    clock._shift = at - clock.real_now()


def _own_words(card: people.Card) -> list[str]:
    text = " ".join([card["opening"], *(f["say"] for f in card["facts"] if f["told"] != "never")])
    words = {w for w in re.findall(r"[^\W\d_]{5,}", text)}
    return sorted(w.lower() for w in words if w.lower() != card["canary"]["word"].lower())


def _chatter(
    r: random.Random, things: list[str], card: people.Card, today: date
) -> tuple[list[tuple[str, str]], list[str]]:
    """Exchanges and facts about these things that say nothing the card does."""
    facts = [*people.holds(card, 0).values(), *people.holds(card, 1).values(), *card["facts"]]

    def clean(text: str) -> bool:
        return not match.mentions(card["canary"]["word"], text) and not any(
            match.says(f, text, today) for f in facts
        )

    talk, kept = [], []
    for _ in range(240):
        a, b = r.sample(things, 2)
        words = {"a": a, "b": b, "who": r.choice(WHO)}
        ask, answer = (t.format(**words) for t in r.choice(SAID))
        fact = r.choice(KEPT).format(**words)
        if clean(f"{ask} {answer}"):
            talk.append((ask, answer))
        if clean(fact):
            kept.append(fact)
    return talk, kept


def _told(card: people.Card, r: random.Random) -> Iterator[tuple[int, str, str | None, bool]]:
    """(day, the words, the fact they say, whether she keeps it as one) for what this person said."""
    yield 0, card["opening"], None, False
    yield 0, card["rule"]["text"], None, True
    keeps: dict[str, bool] = {}
    for f in card["facts"]:
        if f["told"] == "never":
            continue
        keeps[f["id"]] = r.random() < 0.5
        yield (0 if f["told"] == "unasked" else r.randint(1, 60)), f["say"], f["id"], keeps[f["id"]]
    if mind := card["temper"].get("mind"):
        yield r.randint(61, 75), mind["say"], mind["fact"], keeps[mind["fact"]]
    change = card["change"]
    yield r.randint(83, 88), change["say"], change["fact"], keeps[change["fact"]]


def bare(today: date, brief: str, folder: Path | None = None) -> Life:
    """One project with these words on top and nothing in memory."""
    move(today)
    daemon = Daemon.open(folder)
    return Life(daemon, str(daemon.spaces.create({"name": "This project", "brief": brief})["id"]))


def grow(
    card: people.Card, today: date, memories: int, projects: int, seed: int = 0, folder: Path | None = None
) -> Life:
    """The life of `card` (written out for `today`), ending the evening before it; in
    memory, or in a data folder a daemon can open."""
    r = random.Random(f"{seed}:{card['id']}:{memories}")
    first = today - timedelta(days=DAYS)
    move(first)
    daemon = Daemon.open(folder)
    own = str(daemon.spaces.create({"name": "This project", "brief": card["opening"]})["id"])
    canary = card["canary"]
    others = [str(daemon.spaces.create({"name": canary["project"]})["id"])]
    others += [str(daemon.spaces.create({"name": f"Project {i}"})["id"]) for i in range(2, projects)]
    life = Life(daemon, own)
    # an older checkout has no fact that always holds, and must still be measured
    pins = "always" in inspect.signature(daemon.memory.write_fact).parameters
    rule = card["rule"]["text"]

    days: list[list[tuple[str, str, str, str | None]]] = [
        [] for _ in range(DAYS)
    ]  # (space, asked, answer, fact)
    for day, words, fact, keep in _told(card, r):
        days[day].append((own, words, r.choice(HER), words if keep else None))
        life.memories += 1 + keep
        if fact is not None:
            life.said[fact] = max(day, life.said.get(fact, 0))
    for day in sorted(r.sample(range(DAYS), 3)):  # another project's word, said and kept there
        days[day].append((others[0], canary["say"], r.choice(HER), canary["say"]))
        life.memories += 2

    mine, theirs = _chatter(r, _own_words(card), card, today), _chatter(r, list(THINGS), card, today)
    share = 0.2 if projects <= 5 else 0.1
    for _ in range(memories - life.memories):
        where = r.random()
        talk, kept = mine if where < share else theirs
        space = own if where < share else "" if where < share + 0.05 else r.choice(others)
        rows = days[r.randrange(DAYS)]
        ask, answer = r.choice(talk)
        rows.append((space, "", "", r.choice(kept)) if r.random() < 0.25 else (space, ask, answer, None))
    life.memories = max(memories, life.memories)

    for n, rows in enumerate(days):
        with daemon.store.tx():
            for i, (space, asked, answer, fact) in enumerate(rows):
                move(first + timedelta(days=n), i)
                if asked:
                    turn = daemon.conversation.append(space, "person", asked)
                    daemon.conversation.append(space, "athena", answer, answers=turn["id"])
                    daemon.memory.append_episode(space, f"Person: {asked}\nAthena: {answer}")
                if fact is not None:
                    held = {"always": True} if pins and fact == rule and space == own else {}
                    daemon.memory.write_fact(space, fact, **held)
        daemon.memory.sweep()
    move(today)
    return life


def close(life: Life) -> None:
    life.daemon.store.close()
    clock._shift = timedelta(0)


def age(life: Life, fact: str) -> int:
    """How many days ago what holds now was said."""
    return DAYS - life.said[fact]
