"""What three years with Athena leave behind (docs/features/home.md): hundreds of facts, about the person and
about dozens of projects, to look at the pages that hold them all with. All invented, drawn with one seed.

`home_fixture.py` calls `put` for the life `many`. A line is a sentence with places in it: {t} is a thing the
project is about and {T} the same at the beginning of a sentence, {p} and {P} somebody in it, {d} a day."""

from __future__ import annotations

import random
from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import cast

from athena import clock
from athena.app import Daemon
from athena.contracts import CORE, MemoryBy
from athena.memory import Memory, Source

SEED = 20261231

#: So many facts a project has for each part of its share of the talk, and up to so many more by chance.
OF_SHARE = 24
BY_CHANCE = 4

PROJECT = """
You settled {t} with {p}.
{P} has the last word on {t}.
{T}: nothing is decided before {p} has seen it.
{T} comes before everything else here.
You put {t} off until {d}.
You changed your mind about {t} twice. The second one holds.
{P} knows more about {t} than you do, and you say so.
You want to see {t} before anybody else does.
What {t} may cost: 4,500 CZK, and not a crown more.
{P} answers in the morning and never after six.
You asked for {t} in writing.
{P} sends pictures, not words. Look at them before you answer.
You keep everything about {t} in one folder, by date.
About {t} you would rather be told too early than too late.
{P} was wrong about {t} once, and has checked twice since.
You do {t} yourself. No help is wanted.
{T}: the next look at it is on {d}.
You promised {p} an answer about {t} by {d}.
Do not write to {p} on a Sunday.
{P} has the only key.
You measure {t} yourself, because the drawing is wrong.
Two offers are enough for {t}. A third only costs time.
{P} is paid by the hour, so questions go in one letter.
You liked the first idea for {t} best.
{T}: what is left of it can wait for the spring.
"""
ALWAYS = (
    "Nothing here goes out before I have read it.",
    "Prices with tax, always.",
    "Write to {p} in full sentences.",
    "Ask me before anything is ordered.",
)
ARABIC = """
تفضّل {t} في الصباح.
{t}: لا قرار قبل أن يراه {p}.
اتفقت مع {p} على {t}.
{p} لا يردّ مساءً.
تريد أن تعرف كل شيء عن {t} قبل السفر.
"""

WHO = "Jana|Petr|Eva|Grandma|Karel|Martin|Lenka|Klára|Tomáš|Ondřej|Lucie|Dr. Veselá"
OF_SOMEBODY = """
{P} does not like surprises. Say it a week before.
{P} likes peonies and no roses.
{P} reads your letters aloud.
{P}'s birthday is on {d}.
You owe {p} a dinner since the summer.
{P} is the one you call when something breaks.
You and {p} do not talk about money.
{P} takes coffee without sugar.
You borrowed the big suitcase from {p}.
{P} moves house in the autumn.
You trust what {p} says about films.
{P} hears badly on the left side.
You met {p} on a night train.
{P} has a dog that is afraid of bicycles.
{P} gave you the blue lamp.
"""
OF_THE_PERSON = """
You sleep with the window open, in winter too.
You sleep badly before a train.
You drink your first coffee standing.
Coffee after three keeps you awake.
You buy bread on the way home and never on a Monday.
You cook when you are worried.
You cook for six even when four are coming.
You read the end of a novel first and are not sorry.
You read three books at once, and one of them is a cookbook.
You keep every train ticket in a drawer.
A train with a table is worth the later hour.
You would rather walk for forty minutes than change trams.
You walk faster when you are thinking.
You pay bills on the day they come.
You pay in cash at the market.
You write lists on paper and lose them.
You write best before the telephone wakes up.
You do not answer the telephone while eating.
The telephone stays in the hall at night.
Your knee hurts after ten kilometres, not before.
Your knee does not like stairs in the cold.
Your doctor is on Vinohradská, second floor.
You go to the dentist in March and in September.
The dentist is Jana's friend, and you pay all the same.
Your studio smells of coffee and glue, and you like that.
The studio is empty on Friday afternoons.
In the studio nobody plays music before eleven.
You take photographs early, before there are people in them.
Your best photographs are of water.
You print photographs once a year, in December.
You are paid late in January, every year.
Money for the flat is on its own account.
You do not lend money, but you give it.
You say yes too quickly when you are tired.
You say sorry with a cake.
Your winter coat has a hole in the left pocket.
You do not like the word “content”.
You do not like being called before nine.
You like the first snow and are tired of the third.
You like a hotel without a breakfast.
You learn a song by singing it on the stairs.
You sing in the car.
Your garden is a balcony with eleven pots.
The basil on the balcony never lives past August.
You water the plants on Sunday evening.
Sunday lunch is at one, and nothing moves it.
On Sunday you do not open the post.
You forget names and remember shoes.
Your passport runs out in two years.
Your bicycle needs new brakes before the spring.
You take the bicycle until the first ice.
You would like to live by the river one day.
The river calms you down.
You had a cat called Admiral.
You are afraid of the dentist and of nobody else.
You cry at weddings, and have asked me not to say so.
You learned to swim at thirty.
You want to stop smoking at parties.
You have not eaten meat on weekdays since the spring.
You save the good wine for a day that does not come.
"""


def _lines(text: str) -> list[str]:
    return [line.strip() for line in text.strip().splitlines()]


class _Told:
    def __init__(self, daemon: Daemon, now: datetime) -> None:
        self.daemon = daemon
        self.now = self.then = now
        self.draw = random.Random(SEED)
        self.memory = Memory(daemon.store, now=lambda: self.then)

    def words(self, line: str, things: Sequence[str], who: Sequence[str]) -> str:
        t, p = self.draw.choice(things or ["it"]), self.draw.choice(who or ["the caretaker"])
        day = self.now + timedelta(days=self.draw.randint(4, 120))
        return line.format(t=t, T=t[0].upper() + t[1:], p=p, P=p[0].upper() + p[1:], d=f"{day.day} {day:%B}")

    def fact(self, space: str, text: str, days: float, *, about: str | None = None) -> str:
        self.then = self.now - timedelta(days=days, minutes=self.draw.randint(5, 700))
        by = self.draw.choices(
            ("athena", "person", "twin", "agent"), (55, 34, 4, 7) if space else (62, 38, 0, 0)
        )[0]
        personal = not space and about is None and self.draw.random() < 0.16
        device = "Studio PC" if not space and not personal and self.draw.random() < 0.05 else None
        source = Source(by="device" if device else cast(MemoryBy, by), device=device)
        row = self.memory.write_fact(
            space, text, source=source, personal=personal, about=about, created=clock.iso(self.then)
        )
        return row["id"]

    def changed(self, space: str, old: str, text: str) -> None:
        """It was another thing before, until a while after that was kept."""
        self.then += (self.now - self.then) * self.draw.random() * 0.9
        new = self.memory.supersede(space, old, text, source=Source(by="person")).row["id"]
        self.daemon.store.run("UPDATE memory SET created = ? WHERE id = ?", (clock.iso(self.then), new))


def put(
    daemon: Daemon,
    projects: Sequence[tuple[str, Sequence[str], Sequence[str], int, int, float]],
    now: datetime,
) -> None:
    """`projects`: id, what it is about, who is in it, the days since its first and last use, and share."""
    told = _Told(daemon, now)
    draw = told.draw
    for space, things, who, began, last, share in projects:
        if not things:
            continue
        lines = _lines(ARABIC if any("\u0600" <= c <= "\u06ff" for c in things[0]) else PROJECT)
        sentences = dict.fromkeys(
            told.words(draw.choice(lines), things, who)
            for _ in range(round(share * OF_SHARE) + draw.randint(0, BY_CHANCE))
        )
        for text in sentences:
            # more of it is young than old
            days = last + (began - last) * draw.random() ** 1.6
            row = told.fact(space, text, days)
            if draw.random() < 0.06:
                told.changed(space, row, told.words(draw.choice(lines), things, who))
        if share >= 0.5:
            row = told.fact(
                space, told.words(draw.choice(ALWAYS), things, who), last + (began - last) * draw.random()
            )
            told.memory.hold(space, row, True)
    somebody = _lines(OF_SOMEBODY)
    known = [*_lines(OF_THE_PERSON)]
    for person in WHO.split("|"):
        known += [told.words(line, [], [person]) for line in draw.sample(somebody, draw.randint(6, 12))]
    draw.shuffle(known)
    for text in known:
        about = draw.choice(projects)[0] if draw.random() < 0.08 else None
        told.fact(CORE, text, 1000 * draw.random() ** 1.5, about=about)
