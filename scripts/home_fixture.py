"""Fills a NEW, empty data folder with a made-up life, to look at Home with (docs/features/home.md).

    uv run python scripts/home_fixture.py <data_dir> evening  # the first evening: one need, one open question
    uv run python scripts/home_fixture.py <data_dir> month    # a month: six projects
    uv run python scripts/home_fixture.py <data_dir> years    # three years: forty projects, 100,000 turns
    uv run python scripts/home_fixture.py <data_dir> many     # the same three years with fifty open projects of seventy
        --serve 8790 --origin http://localhost:1435           # then serves the folder on loopback

What is few is made by the daemon's own code (the needs by her scripted engine, the cards, the roadmap).
What is many is written straight into its tables, in the shape its stores write, with one pinned seed: the
same moment gives the same words, the same counts and the same times. All times are counted from the moment
the folder is filled, so the page has a last night and a tomorrow; a day later it is a day old. Every person,
place, figure and address is invented, and every project's name says simulated.

The folder does nothing by itself, whoever opens it. Its addresses end in `.example`, where nothing answers;
every project's engine is the scripted one; its twin has no account to write from; and the code folder of
the night's work only looks like a repository: git refuses it before an agent is started. `--serve` also
keeps the routines, the twin and the night from running at all (`ATHENA_TWIN_POLL=0`), or the first of them
would change what is on the page. Set it too when the folder is opened another way. What stands in the bar
(plans, computers, friends) is made up in the served process (`home_around.py`), and what the calls came to
agrees with it (`home_ledger.py`).
"""

from __future__ import annotations

import argparse
import json
import os
import random
import secrets
import sys
from collections import defaultdict
from collections.abc import Iterator
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from athena import clock
from athena.app import Daemon
from athena.buildup import golden
from athena.codes import said
from athena.contracts import RecordKind
from athena.engine.scripted import ScriptedEngine
from athena.needs import lifecycle
from athena.needs.turn import is_open, newest_asks
from athena.openwork import store as openwork
from athena.records import kinds
from athena.report import compute
from athena.routines.fetch import named as found_as
from athena.routines.store import RUNS_KEPT, TWIN_PREFIX
from athena.runs import night as nights
from athena.settings import ENGINE_KEY
from athena.spaces import NAME_MAX
from athena.turn import run_turn

LIVES = ("evening", "month", "years", "many")
MARK = "(simulated)"
SEED = 20261227
EXCHANGES = {"month": 420, "years": 50_000, "many": 50_000}  # a question and its answer each
KEPT: list[RecordKind] = ["item", "note", "request", "commitment", "event"]
#: When people talk to her: the hours of a day, each as often as it comes up, and the days from Monday on.
HOURS = (8, 8, 9, 10, 11, 12, 12, 13, 14, 15, 16, 17, 17, 18, 18, 18, 19, 19, 19, 20, 20, 20, 20, 21, 21, 22)
WEEK = (1.0, 0.9, 1.0, 0.9, 0.7, 0.6, 1.2)
AGENT = "claude_code"


class Refused(Exception):
    """The folder is not empty."""


# --- what is invented -------------------------------------------------------------------------------

#: What is said: a question about a thing (`it`), a person (`who`) and another thing (`other`), then the
#: answers that fit it.
ENGLISH = (
    (
        "What is still open for {it}?",
        "Two things are open: the day, and who brings it. {who} wanted to say by Thursday.",
        "Only the price. Everything else about {it} was settled when you last talked to {who}.",
    ),
    (
        "Write down {it} for me, please.",
        "It is written down, under this week.",
        "Done: {it}, with today's date.",
    ),
    (
        "Is {it} settled?",
        "Not yet. {who} has not answered, and without that the rest stays a guess.",
        "Yes. {who} agreed on Sunday, and nothing has changed since.",
    ),
    (
        "How did we do {it} last time?",
        "Last time it took two evenings, and you said you would start earlier. {who} helped with {other}.",
    ),
    (
        "What did we decide about {it}?",
        "You settled it on Sunday: the simpler way, and no second trip. {other} was to follow a week later.",
    ),
    (
        "Who takes care of {it}?",
        "{who} does. I put the name beside it.",
        "Nobody yet. {who} did it last time.",
    ),
    (
        "How much did we plan for {it}?",
        "Less than for {other}: about a third of it. There is a little left if {who} finds something better.",
    ),
    (
        "Can we move {it} to next week?",
        "Moved. Nothing else depends on it.",
        "Yes, but {who} should know today.",
    ),
    (
        "What should I do first about {it}?",
        "Start with the part that has a date. The rest can wait until the weekend, and {other} with it.",
    ),
    (
        "Is there anything new about {it}?",
        "Nothing since Monday.",
        "One thing: {who} asked for a smaller amount.",
    ),
    ("Keep {it} in mind, please.", "Kept. It stands beside {other}."),
    ("Did {who} say anything about {it}?", "Only that it can wait. The words are in Tuesday's note."),
    ("What does {it} depend on?", "On {other}, and that is ready. So you can go on."),
    ("Put {it} before {other}.", "It is before {other} now."),
)
ARABIC = (
    ("ما الذي بقي بخصوص {it}؟", "بقي أمران: الموعد ومن سيحضره."),
    ("دوّن {it} من فضلك.", "دوّنته تحت هذا الأسبوع."),
    ("هل اتفقنا على {it}؟", "ليس بعد، لم يرد {who}."),
)
ARABIC_STEPS = ("اسأل {who}", "اختر يومًا", "قارن عرضين")
#: What there is to do about a thing.
STEPS = ("ask {who}", "choose a day", "compare two offers", "find the receipt", "call back", "write it up")


@dataclass(frozen=True)
class Page:
    """A page a schedule looks at, and what it finds there."""

    name: str
    url: str
    ask: str
    things: list[str]
    at: str | None  # its hour of the day, or
    every: int | None  # how often, in minutes
    odds: float  # that a day brings something
    price: tuple[int, int, str] | None  # what is found has a figure, from and to


@dataclass(frozen=True)
class Project:
    name: str
    about: list[str]
    who: list[str]
    began: int  # days ago
    last: int = 0  # days ago it was last used; 0 is alive
    share: float = 1.0  # of all that is said, against the others
    phase: str | None = None
    pages: tuple[Page, ...] = ()


FLAT, JAPAN, THESIS = "Flat in Vinohrady", "Japan in May", "Thesis on river towns"
STUDIO, CHOIR = "The studio's site", "Choir bookings"

#: A project a line: its name; what is talked about; with whom; the days ago it began and was last used; its
#: share of all that is said; its phase. The first six are the month's, with the two after them the eight
#: that are alive.
MONTH = f"""
Dinners | the lentil soup, Thursday's guests, the market list, Sunday lunch | Jana, Petr, Grandma | 1094 0 1.6
{FLAT} | the viewing, the bank's offer, the cellar, the deposit | Ms. Horáková, the bank | 210 0 1.3
{JAPAN} | the flights, the ryokan in Hakone, the rail pass, Kyoto, the packing list | Jana, Tomáš | 64 0 1.1
{THESIS} | the second chapter, the maps, the archive, the interviews | Dr. Veselá, Ondřej | 820 0 1.4
{STUDIO} | the first page, the photographs, the contact form, the prices | Klára, Martin | 420 0 1.0
{CHOIR} | the spring concert, the programme, the train to Brno | Father Marek, Lenka | 380 0 0.9
"""
YEARS = """
Allotment | the beds, the water, the shed's roof, the seeds | Petr, Lucie | 990 0 0.8
Letters to the council | the crossing, the bins, the playground | Ms. Králová, Eva | 510 0 0.6
Learning Portuguese | the verbs, chapter six, the evening class | Lucie | 700 38 0.7
Family tree | the parish books, great-aunt Božena, the photographs | Grandma, Eva | 880 61 0.5
Bike trip to Passau | the route, the second day, the panniers | Tomáš | 430 97 0.4
Old photographs | the blue album, the scans, the summer of 1974 | Grandma | 620 150 0.4
Chess club | the autumn league, the clocks, Wednesday's room | Ondřej | 760 45 0.4
Home insurance | the cellar, the bicycle, the renewal | the insurer | 350 24 0.3
Running again | the knee, the long run, the plan for spring | Lucie | 300 72 0.4
Winter reading | the big Russian one, the library, the list | Eva | 410 30 0.3
Grandmother's recipes | the plum dumplings, the handwriting, the fair copy | Grandma | 540 118 0.5
رحلة إلى العقبة | الفندق, الغوص, الرحلة البحرية | سامي | 260 83 0.3
Every railway station between Prague and Lisbon | the sleeper, Irun | Tomáš | 330 66 0.3
Someday | | | 140 140 0
Wedding of Jana and Petr | the band, the seating, the cake, the rings | Jana, Petr | 1010 640 1.0 delivered
Taxes for 2024 | the receipts, the home office, the form | the tax office | 640 590 0.5 delivered
Taxes for 2025 | the receipts, the advance payment, the form | the tax office | 290 240 0.5 delivered
Moving to Prague | the boxes, the van, the old lease, the piano | Petr, Tomáš | 1060 960 1.0 delivered
Kitchen | the worktop, the electrician, the tiles | Petr | 700 480 0.8 delivered
Exhibition in Brno | the frames, the opening, the labels | Klára | 460 330 0.7 delivered
Application for the master's | the letter, the grades, the deadline | Dr. Veselá | 980 860 0.6 delivered
Eva's graduation | the restaurant, the present, the train | Eva, Grandma | 520 450 0.4 delivered
Summer in Croatia | the ferry, the house, the sunburn | Jana, Petr | 900 830 0.6 closed
Subletting the studio | the advert, the keys, the deposit | Martin | 780 610 0.5 closed
Looking for work | the interview, the portfolio, the offer | Lucie | 1080 940 0.9 closed
Selling the cello | the price, the bow, the buyer | Lenka | 560 470 0.3 closed
Half marathon | the knee, the shoes, the start | Lucie | 850 760 0.4 closed
New Year's Eve | the guests, the fireworks, the cottage | Jana | 760 720 0.3 closed
The cat's operation | the vet, the tablets, the bill | the vet | 390 350 0.4 closed
The broken boiler | the plumber, the landlord, the cold | the plumber | 1030 1000 0.4 closed
Conference in Ghent | the talk, the hotel, the slides | Ondřej | 480 420 0.5 closed
Podcast | the microphone, the first episode, the name | Ondřej | 670 560 0.4 closed
Baby shower | the cake, the guest list, the balloons | Eva | 250 190 0.2 closed
"""
#: What `many` has besides: everything somebody has open at once, most of it lying.
MANY = """
Bathroom tiles | the grey ones, the tiler, the grout | the tiler, Petr | 95 1 0.4
A desk by the window | the oak board, the legs, the lamp | Martin | 48 6 0.2
The cellar | the shelves, the damp corner, the old bicycle | Petr | 610 54 0.3
Balcony railing | the rust, the paint, the permit | the caretaker | 130 41 0.2
Winter curtains | the lining, the rail, the length | Grandma | 36 9 0.2
The old armchair | the springs, the green cloth, the upholsterer | the upholsterer | 270 88 0.2
Fewer things | the wardrobe, the charity shop, the box in the hall | Jana | 410 19 0.3
A quieter fridge | the hum, the guarantee, the delivery | the shop | 22 3 0.2
House meeting | the lift, the reserve fund, the minutes | the caretaker, Ms. Dvořáková | 300 2 0.3
Moths | the pantry, the cedar wood, the wool | Grandma | 160 73 0.1
Hens, perhaps | the coop, the neighbours, the winter | Lucie | 58 31 0.2
Two days in Trieste | the night train, the café, the sea wall | Jana | 40 4 0.3
A hut in the Tatras | the ridge, the hut, the forecast | Tomáš, Ondřej | 210 64 0.3
Night trains of Europe | Vienna, the couchette, the timetable | Tomáš | 380 112 0.2
Reading Arabic | the alphabet, the short vowels, the first story | سامي | 175 12 0.3
A course in bookbinding | the thread, the press, the evening class | Klára | 66 36 0.2
A poster for the library | the lettering, the red, the printer | Klára | 27 1 0.4
Invoices that write themselves | the numbering, the reminder, the template | Martin, Lenka | 145 5 0.4
A talk in Leipzig | the outline, the pictures, the train | Ondřej | 52 15 0.3
Learning the accordion | the left hand, the waltz, the neighbours | Lenka | 330 49 0.2
A bench by the river | the petition, the place, the wood | Ms. Králová | 190 23 0.2
Dad's eightieth | the hall, the speech, the old friends | Eva, Grandma | 74 2 0.5
Letters from the attic | the ribbon, the handwriting, 1943 | Grandma | 240 95 0.3
Closing the old account | the standing orders, the form, the card | the bank | 45 8 0.2
Sleeping better | the hour, the window, the notebook | the doctor | 84 34 0.2
One poem a week | the anthology, Sunday, the notebook | Eva | 290 6 0.2
Books to give back | the library, Petr's atlas, the late fee | Petr | 120 27 0.1
A lamp out of a bottle | the hole, the cable, the shade | Martin | 105 58 0.1
A sweater for Eva | the wool, the pattern, the left sleeve | Grandma, Eva | 78 11 0.2
"""

#: A schedule a line: its project; its name; its site, an address that nothing answers; what it looks for and
#: what it finds there; its hour, or how often in minutes; the odds that a day brings something; the figure on
#: what it finds.
MONTH_PAGES = f"""
Dinners | The market's box | market | what is in this week's box | Leeks, Pears, Beans | 07:00 | 0.45
{FLAT} | Two rooms in Vinohrady | flats | two rooms, a balcony | Mánesova, Polská | 60 | 0.8 | 24000 38000 CZK
{FLAT} | What the bank asks | bank | the rate for ten years | Ten years | 07:00 | 0.45 | 4 6 %
{JAPAN} | Fares to Tokyo | fares | fares under 25,000 | Prague to Tokyo | 07:00 | 0.45 | 21000 32000 CZK
{THESIS} | New papers on river towns | papers | papers about towns on the Elbe | Floods, Quays | 07:00 | 0.45
{STUDIO} | The site is up | studio | whether it answers | Down for a minute | 60 | 0.05
{CHOIR} | Free dates at St. Ludmila's | parish | free Saturdays | A free Saturday | 06:30 | 0.45
"""
YEARS_PAGES = f"""
Dinners | What is in season | season | vegetables in season | Kale, Squash, Beetroot | 07:00 | 0.15
Dinners | The butcher's Friday | butcher | Friday's offer | Shoulder of lamb | 09:00 | 0.2
{JAPAN} | Rooms in Kyoto | rooms | rooms for four | Higashiyama, Gion | 07:00 | 0.45 | 90 160 EUR
{JAPAN} | Cherry blossom | blossom | the forecast for Tokyo | The forecast | 07:00 | 0.2
{THESIS} | The archive's hours | archive | days it is closed | Closed on Monday | 07:00 | 0.05
{THESIS} | Calls for papers | calls | calls about history | Lisbon, Vienna, Gdańsk | 07:00 | 0.2
{STUDIO} | What people search | search | new words | studio prague | 07:00 | 0.3
{CHOIR} | Trains to Brno | trains | changes on Saturday | A replacement bus | 07:00 | 0.1
Allotment | Frost at night | frost | nights below zero | Below zero | 17:00 | 0.3
Allotment | Seeds back in stock | seeds | old tomatoes | Ox heart, Black cherry | 07:00 | 0.2
Allotment | The water is on | water | when it is turned off | Turned off | 720 | 0.02
Letters to the council | The council's agenda | council | anything about us | On the agenda | 07:00 | 0.25
Letters to the council | Roadworks nearby | roads | works on our street | Works from Monday | 07:00 | 0.1
Letters to the council | Answers to our letters | post | an answer | An answer | 360 | 0.05
"""

GOALS = (
    "Make the first page readable on a phone",
    "Load the gallery's pictures when they are needed",
    "Say what happened when the contact form is sent",
    "Put the prices into one table",
    "Give every photograph a description",
    "Turn the old addresses into redirects",
    "Shorten the first load by half",
    "Let the menu be used with the keyboard",
    "Write the opening hours once and show them everywhere",
    "Catch a wrong e-mail address before it is sent",
)
CHECK = "npm test"


def _cells(table: str) -> Iterator[list[str]]:
    for line in filter(None, table.splitlines()):
        yield [cell.strip() for cell in line.split("|")]


def _several(cell: str) -> list[str]:
    return [part.strip() for part in cell.split(",") if part.strip()]


def _pages(table: str) -> dict[str, tuple[Page, ...]]:
    out: dict[str, tuple[Page, ...]] = defaultdict(tuple)
    for project, name, site, ask, things, when, odds, *figure in _cells(table):
        price = None
        if figure:
            low, high, unit = figure[0].split()
            price = int(low), int(high), unit
        at, every = (when, None) if ":" in when else (None, int(when))
        page = Page(name, f"https://{site}.example/", ask, _several(things), at, every, float(odds), price)
        out[project] += (page,)
    return out


def _projects(table: str, pages: str) -> list[Project]:
    looks, out = _pages(pages), []
    for name, about, who, numbers in _cells(table):
        began, last, share, *phase = numbers.split()
        out.append(
            Project(
                name,
                _several(about),
                _several(who),
                int(began),
                int(last),
                float(share),
                phase[0] if phase else None,
                looks.get(name, ()),
            )
        )
    return out


# --- the rows ---------------------------------------------------------------------------------------


#: The column that holds a table's time, where it is not `created`.
TIME = {"receipts": "at", "agent_runs": "started", "routine_runs": "started"}


class Life:
    """What is being written: the moment everything is counted from, the seeded draw, and the rows that are
    written at the end, in the order of time (the order the stores read as the order things happened)."""

    def __init__(self, daemon: Daemon, now: datetime) -> None:
        self.daemon = daemon
        self.now = now
        self.today = compute.local_day(now)
        self.draw = random.Random(SEED)
        self.rows: dict[str, list[dict[str, Any]]] = defaultdict(list)
        self.latest: dict[tuple[str, str, str], tuple[int, dict[str, Any]]] = {}  # each record's newest

    def id(self, prefix: str) -> str:
        return f"{prefix}{self.draw.getrandbits(48):012x}"

    def ago(self, **delta: float) -> datetime:
        return self.now - timedelta(**delta)

    def at(self, days_ago: int, hour: int, minute: int = 0) -> datetime:
        """An hour of a day, on this computer's clock; `days_ago` below zero is a day to come."""
        day = self.today - timedelta(days=days_ago)
        return datetime(day.year, day.month, day.day, hour, minute).astimezone()

    def add(self, table: str, **row: Any) -> None:
        self.rows[table].append(row)

    def write(self) -> None:
        with self.daemon.store.tx() as db:
            for table, rows in self.rows.items():
                columns = list(dict.fromkeys(column for row in rows for column in row))
                rows.sort(key=lambda row: str(row[TIME.get(table, "created")]))
                db.executemany(
                    f"INSERT INTO {table}({', '.join(columns)}) VALUES ({', '.join('?' * len(columns))})",
                    [tuple(row.get(column) for column in columns) for row in rows],
                )
        self.rows.clear()

    def dated(self, table: str, row_id: str, when: datetime, *columns: str) -> None:
        """Moves the times of a row the daemon's own code has just made: it stamps the present."""
        sets = ", ".join(f"{column} = ?" for column in columns)
        self.daemon.store.run(
            f"UPDATE {table} SET {sets} WHERE id = ?", (*([clock.iso(when)] * len(columns)), row_id)
        )

    # --- one of each ------------------------------------------------------------------------------

    def space(self, project: Project, **more: Any) -> str:
        space_id = self.id("spc_")
        used = self.ago(days=project.last) if project.last else self.now
        name = f"{project.name} {MARK}"
        assert len(name) <= NAME_MAX, name
        self.add(
            "spaces",
            id=space_id,
            name=name,
            brief=f"Simulated. {project.name}: a made-up project, to look at the app with.",
            apps="[]",
            hue=self.draw.randrange(360),
            created=clock.iso(self.ago(days=project.began)),
            updated=clock.iso(used),
            seen_at=clock.iso(used),
            kinds=json.dumps(KEPT),
            phase=project.phase,
            engine="scripted",
            **more,
        )
        return space_id

    def keep(
        self,
        space_id: str,
        kind: RecordKind,
        body: dict[str, Any],
        when: datetime,
        by: str = "person",
        origin: tuple[str, str] = ("person", ""),
    ) -> str:
        """A revision of a record, as `records.store` writes one."""
        cleaned = kinds.validate(kind, body)
        key = kinds.key_of(kind, {**cleaned, "key": body["key"]} if "key" in body else cleaned)
        rev = self.latest.get((space_id, kind, key), (0, {}))[0] + 1
        self.latest[space_id, kind, key] = rev, cleaned
        self.add(
            "records",
            id=self.id("rec_"),
            space_id=space_id,
            kind=kind,
            key=key,
            rev=rev,
            body=json.dumps(cleaned, ensure_ascii=False, sort_keys=True),
            by=by,
            created=clock.iso(when),
            origin_kind=origin[0],
            origin_ref=origin[1],
        )
        return key

    def receipt(
        self, space_id: str, when: datetime, actor: str, action: str, summary: str, **more: Any
    ) -> None:
        receipt_id = self.id("rcp_")
        row = {"target": "", "idem_key": self.id("idem_"), "outcome": "ok", **more}
        self.add(
            "receipts",
            id=receipt_id,
            space_id=space_id,
            at=clock.iso(when),
            version=1,
            actor=actor,
            action=action,
            summary=summary,
            **row,
        )

    def signed(self, space_id: str, when: datetime, action: str, args: dict[str, Any], label: Any) -> str:
        """A card the person signed at `when` and whose action went, as the gate leaves one."""
        card_id = self.id("card_")
        words, code = (label, None) if isinstance(label, str) else (label.text, json.dumps(label.code))
        self.add(
            "cards",
            id=card_id,
            space_id=space_id,
            action=action,
            label=words,
            label_code=code,
            args=json.dumps(args, ensure_ascii=False),
            state="approved",
            created=clock.iso(when - timedelta(minutes=self.draw.randint(2, 600))),
            resolved=clock.iso(when),
            outcome="Done.",
        )
        stamp = clock.iso(when)
        self.add(
            "operations",
            key=card_id,
            space_id=space_id,
            action=action,
            actor="person",
            card_id=card_id,
            digest="",
            state="confirmed",
            body="{}",
            created=stamp,
            updated=stamp,
        )
        self.receipt(space_id, when, "person", action, words, card_id=card_id, idem_key=card_id)
        return card_id

    # --- what goes on in a project ------------------------------------------------------------------

    def exchange(self, project: Project, space_id: str, when: datetime) -> None:
        """A question and her answer, and at times what came of it: a line, a note, a signature."""
        draw = self.draw
        talk, steps = (ENGLISH, STEPS) if project.name.isascii() else (ARABIC, ARABIC_STEPS)
        named = {
            "it": draw.choice(project.about),
            "who": draw.choice(project.who),
            "other": draw.choice(project.about),
        }
        asked, answered = self.id("turn_"), when + timedelta(seconds=draw.randint(4, 40))
        question, *answers = draw.choice(talk)
        text = question.format(**named)
        self.add("turns", id=asked, space_id=space_id, role="person", text=text, created=clock.iso(when))
        self.add(
            "turns",
            id=self.id("turn_"),
            space_id=space_id,
            role="athena",
            text=draw.choice(answers).format(**named),
            created=clock.iso(answered),
            duration_ms=draw.randint(1_500, 30_000),
            answers=asked,
        )
        chance = draw.random()
        if chance < 0.24:
            body = {"list": "To do", "text": f"{named['it']}: {draw.choice(steps).format(**named)}"}
            key = kinds.key_of("item", kinds.validate("item", body))
            _, before = self.latest.get((space_id, "item", key), (0, {}))
            body["done"] = not before.get("done", True)
            self.keep(space_id, "item", body, answered, "athena")
        elif chance < 0.30:
            day = f"{answered:%d %b %Y}"
            self.keep(space_id, "note", {"title": f"{named['it']}, {day}", "text": text}, answered, "athena")
        elif chance < 0.325:
            self.signed(
                space_id,
                answered + timedelta(minutes=2),
                "record_put",
                {"kind": "note", "body": {"title": named["it"], "text": text}},
                f"Keep what {named['who']} said about {named['it']}",
            )
        elif chance < 0.34:
            self.promise(project, space_id, answered, named)

    def promise(self, project: Project, space_id: str, when: datetime, named: dict[str, str]) -> None:
        """Something asked, promised or agreed for a day, and settled since."""
        due = when + timedelta(days=self.draw.randint(1, 9))
        if due > self.now:
            return
        settled = max(when, due - timedelta(hours=self.draw.randint(1, 20)))
        which = self.draw.randrange(3)
        if which == 0:
            body = {"asked_by": named["who"], "what": named["it"], "received_at": clock.iso(when)}
            for at, status in ((when, "open"), (settled, "done")):
                self.keep(space_id, "request", {**body, "status": status, "due": clock.iso(due)}, at)
        elif which == 1:
            body = {"promised_by": "You", "promised_to": named["who"], "what": named["it"]}
            body |= {"made_at": clock.iso(when), "source": "a talk with her", "due": clock.iso(due)}
            for at, status in ((when, "open"), (settled, "kept")):
                self.keep(space_id, "commitment", {**body, "status": status}, at)
        else:
            body = {"title": f"{named['it']} with {named['who']}", "starts_at": clock.iso(due)}
            self.keep(space_id, "event", {**body, "status": "confirmed"}, when)

    def talk(self, made: list[tuple[Project, str]], exchanges: int) -> None:
        """Everything that was said: some weeks a project is all the person thinks of, others not at all, and
        a few weeks of a year nobody is there."""
        away = {week for week in range(160) if self.draw.random() < 0.06}
        spent = (self.now - self.at(0, 7)) / timedelta(hours=15)  # of today
        days: list[tuple[float, Project, str, int]] = []
        for project, space_id in made:
            mood = [0.03 + 1.6 * self.draw.random() ** 2 for _ in range(160)]
            for ago in range(project.began, project.last - 1, -1):
                day, week = self.today - timedelta(days=ago), ago // 7
                much = project.share * WEEK[day.weekday()] * mood[week] * (0.05 if week in away else 1.0)
                days.append((much if ago else much * min(1, max(0.25, spent)), project, space_id, ago))
        total = sum(much for much, *_ in days)
        for much, project, space_id, ago in days:
            wanted = exchanges * much / total
            left = int(wanted) + (self.draw.random() < wanted % 1)
            while left > 0:
                sitting = min(left, self.draw.randint(1, 6))
                left -= sitting
                when = self._sits_down(ago)
                for _ in range(sitting):
                    if when < self.ago(minutes=2):
                        self.exchange(project, space_id, when)
                    when += timedelta(seconds=self.draw.randint(60, 300))

    def _sits_down(self, ago: int) -> datetime:
        if ago:
            return self.at(ago, self.draw.choice(HOURS), self.draw.randrange(60))
        begins = self.at(0, 7) if self.now > self.at(0, 8) else compute.day_begins(self.today)
        return begins + (self.now - begins) * self.draw.random()

    # --- a schedule ---------------------------------------------------------------------------------

    def watch(self, project: Project, space_id: str, page: Page) -> str:
        """A schedule, everything it found since it was set, and the runs the daemon still keeps of it."""
        routine_id = self.id("rtn_")
        origin = page.url.rstrip("/")
        set_at = self.ago(days=project.began - 1, hours=2) if project.began > 1 else self.ago(hours=2)
        self.add(
            "routines",
            id=routine_id,
            space_id=space_id,
            kind="fetch",
            name=page.name,
            cadence_s=(page.every or 24 * 60) * 60,
            ceiling_usd=0.25,
            state="on",
            url=page.url,
            created=clock.iso(set_at),
            ask=page.ask,
            at_time=page.at,
        )
        self.add(
            "sites",
            space_id=space_id,
            origin=origin,
            label=page.name,
            probe_url=page.url,
            access="unknown",
            blocks="[]",
            created=clock.iso(set_at),
        )
        starts = [start for start in self._starts(page) if start > set_at]
        first_run = starts[-1] if starts else self.now
        found: list[dict[str, Any]] = []
        for ago in range((self.now - set_at).days, 0, -1):  # what came before the runs that are kept
            when = self.at(ago, 7, self.draw.randrange(60))
            if set_at < when < first_run and self.draw.random() < page.odds:
                self._finds(space_id, page, when, found)
        a_day = 1440 / (page.every or 1440)
        for start in reversed(starts):
            ended = min(start + timedelta(seconds=self.draw.randint(4, 50)), self.now)
            came: dict[str, Any] = {"new": 0, "changed": 0}
            newest = page.price is not None and start == starts[0]  # a figure has always just moved
            if newest or self.draw.random() < page.odds / a_day:
                came = self._finds(space_id, page, ended, found)
            self.run(space_id, routine_id, start, ended, "ran", kept=came["new"], looked=True, **came)
        return routine_id

    def _starts(self, page: Page) -> list[datetime]:
        """When the runs that are kept began, the newest first."""
        if page.at:
            hour, minute = (int(part) for part in page.at.split(":"))
            days = (self.at(ago, hour, minute) for ago in range(RUNS_KEPT + 1))
            return [when for when in days if when < self.ago(minutes=1)][:RUNS_KEPT]
        every = timedelta(minutes=page.every or 1440)
        newest = self.now - every * self.draw.uniform(0.1, 0.9)
        return [newest - every * n for n in range(RUNS_KEPT)]

    def _finds(
        self, space_id: str, page: Page, when: datetime, found: list[dict[str, Any]]
    ) -> dict[str, Any]:
        """What one look at the page brought: some that are new, or a price that is not what it was."""
        draw, origin = self.draw, ("site", page.url.rstrip("/"))
        if page.price and found and draw.random() < 0.4:
            was = found[draw.randrange(len(found))]
            low, high, unit = page.price
            figure = f"{draw.randint(low, high):,} {unit}"
            if figure != was["figure"]:
                body = {**was, "figure": figure, "figure_was": was["figure"]}
                self.keep(space_id, "note", body, when, "routine", origin)
                was["figure"] = figure
                return {"new": 0, "changed": 1, "newest": found_as(body)}
        new, newest = draw.choice((1, 1, 1, 2, 3)), ""
        for _ in range(new):
            body = {"title": f"{draw.choice(page.things)}, no. {len(found) + 1}", "text": page.ask}
            if page.price:
                low, high, unit = page.price
                body["figure"] = f"{draw.randint(low, high):,} {unit}"
                found.append(body)
            else:
                found.append({**body, "figure": ""})
            self.keep(space_id, "note", body, when, "routine", origin)
            newest = newest or found_as(body)
        return {"new": new, "changed": 0, "newest": newest}

    def run(
        self, space_id: str, routine_id: str, start: datetime, ended: datetime, outcome: str, **more: Any
    ) -> None:
        """One run of a routine, as the store keeps it."""
        body = {
            "id": self.id("run_"),
            "routine_id": routine_id,
            "started": clock.iso(start),
            "outcome": outcome,
            "found": more.pop("found", self.draw.randint(4, 30)),
            "kept": 0,
            "cards": 0,
            "ended": clock.iso(ended),
            **{name: value for name, value in more.items() if value},
        }
        self.add(
            "routine_runs",
            id=body["id"],
            space_id=space_id,
            routine_id=routine_id,
            started=body["started"],
            ended=body["ended"],
            outcome=outcome,
            body=json.dumps(body, ensure_ascii=False),
        )

    # --- the nights ---------------------------------------------------------------------------------

    def agent_run(
        self, space_id: str, goal: str, title: str, start: datetime, minutes: int, status: str, **more: Any
    ) -> str:
        run_id = self.id("agrun_")
        night = nights.night_of(start.astimezone(), 22, 7)
        passed = status in ("review", "done")
        body: dict[str, Any] = {
            "goal": goal,
            "title": title,
            "agent": AGENT,
            "sandboxed": False,
            "branch": f"athena/{goal}-{run_id[-6:]}",
            "checks": [] if status == "stopped" else [{"command": CHECK, "ok": passed, "tests": True}],
            "ended": clock.iso(start + timedelta(minutes=minutes)),
            "summary": f"Simulated. {title}: changed, and the tests were run.",
            "changed": {"files": self.draw.randint(1, 9), "added": self.draw.randint(4, 220), "removed": 12},
            **more,
        }
        if status == "failed":
            body["reason"] = "A check failed on its work: npm test."
        elif status == "stopped":
            body["reason"] = "You stopped it."
        sha = f"{self.draw.getrandbits(160):040x}"
        place = {"repo": "", "work": "", "base": sha, "base_branch": "main", "was": "queued", "head": sha}
        self.add(
            "agent_runs",
            id=run_id,
            space_id=space_id,
            status=status,
            started=clock.iso(start),
            night=night,
            body=json.dumps(body, ensure_ascii=False),
            place=json.dumps(place),
        )
        return run_id

    def nights(self, project: Project, space_id: str) -> None:
        """The work of all nights but the last: most of it signed the next morning."""
        n = 0
        for ago in range(min(project.began - 3, 400), 1, -1):
            start = self.at(ago, 22, 1)
            for _ in range(self.draw.choice((0, 0, 1, 1, 2, 3))):
                n += 1
                goal, title = f"goal_{n:012x}", GOALS[n % len(GOALS)]
                minutes = self.draw.randint(6, 30)
                status = self.draw.choice(("done",) * 7 + ("failed", "failed", "stopped"))
                more = {}
                if status == "done":
                    morning = self.at(ago - 1, 8, self.draw.randrange(5, 55))
                    more["card"] = self.signed(
                        space_id,
                        morning,
                        "run_merge",
                        {"goal": title, "where": "main", "agent": AGENT},
                        said("runs.merge_card", goal=title),
                    )
                self.agent_run(space_id, goal, title, start, minutes, status, **more)
                start += timedelta(minutes=minutes + 1)


# --- the lives --------------------------------------------------------------------------------------


def _need(life: Life, path_id: str, name: str, when: datetime, *, leave: int = 1, keep: bool = False) -> str:
    """A need of the kept golden paths, answered by the scripted engine until `leave` of its questions stay
    open; with `keep` a project since. The daemon's own code writes it; only its times are moved."""
    daemon, engine = life.daemon, ScriptedEngine()
    request = next(path["request"] for path in golden.paths() if path["id"] == path_id)
    space_id = lifecycle.start(daemon, request, f"{name} {MARK}")["id"]
    daemon.spaces.set_engine(space_id, "scripted")

    def talked(text: str, **more: Any) -> None:
        for event in run_turn(daemon, engine, text, space_id, **more):
            if event["type"] == "error":
                raise RuntimeError(f"the need was not answered: {event.get('reason')}")

    talked(request)
    left: set[str] | None = None
    for _ in range(4):  # she asks a few at a time
        asks = [ask for ask in newest_asks(daemon, space_id) if is_open(ask)]
        if left is None:
            left = {ask["id"] for ask in [a for a in asks if len(a["options"]) == 3][:leave]}
        if not (picked := [ask for ask in asks if ask["id"] not in left]):
            break
        words = [f"{ask['ask']} {ask['options'][0]['label']}" for ask in picked]
        talked("\n".join(words), answers={ask["id"]: ask["options"][0]["id"] for ask in picked})
    turns = daemon.conversation.list(space_id)
    for n, turn in enumerate(turns):
        life.dated(
            "turns", turn["id"], when + timedelta(minutes=4 * (n // 2), seconds=30 * (n % 2)), "created"
        )
    for r in daemon.store.query("SELECT id FROM records WHERE space_id = ?", (space_id,)):
        life.dated("records", r["id"], when + timedelta(seconds=25), "created")
    if keep:
        lifecycle.keep(daemon, space_id, {"life": "static"})
    life.dated("spaces", space_id, when, "created", "updated")
    lifecycle.sweep(daemon)  # its last day follows from when it was talked to
    return space_id


def _folder(life: Life) -> Path:
    """The code folder of the night's work. It has a branch to read, so the night's work can be named; but
    `.git` is a file that names a folder which is no repository, so git ends there: it neither works in it nor
    looks for a repository around it, and no agent is ever started."""
    data = life.daemon.data_dir
    assert data is not None
    folder, git = data / "simulated" / "studio-site", data / "simulated" / "no-repository"
    folder.mkdir(parents=True)
    git.mkdir()
    (folder / "README.md").write_text("Simulated: no code is here.\n", encoding="utf-8")
    (folder / ".git").write_text("gitdir: ../no-repository\n", encoding="utf-8")
    (git / "HEAD").write_text("ref: refs/heads/main\n", encoding="utf-8")
    return folder


def _last_night(life: Life) -> datetime:
    """The beginning of the newest night whose two runs (`_studio`) are over."""
    began = life.at(0, 22)
    ago = 0
    while began > life.ago(hours=2, minutes=40):
        ago += 1
        began = life.at(ago, 22)
    return began


def _studio(life: Life, space_id: str) -> None:
    """The studio's site after last night: one goal failed before midnight, the next one's work waits for the
    signature since after midnight, and three goals are queued for the next night."""
    goal, daemon = "goal_simulated_", life.daemon
    names = {n: GOALS[n] for n in range(6)}
    began = _last_night(life)
    second, took = began + timedelta(hours=2, minutes=10), 24
    life.agent_run(space_id, f"{goal}1", names[1], began + timedelta(minutes=1), 26, "failed")
    run_id = life.agent_run(space_id, f"{goal}0", names[0], second, took, "review")
    args = {"run": run_id, "where": "main", "goal": names[0], "branch": "athena/first-page", "agent": AGENT}
    card = daemon.gate.file(
        space_id,
        "run_merge",
        {**args, "sandboxed": False, "paths": [], "checks": [{"command": CHECK, "ok": True}], "summary": ""},
        said("runs.merge_card", goal=names[0]),
    )
    life.dated("cards", card["id"], second + timedelta(minutes=took), "created")
    row = next(row for row in life.rows["agent_runs"] if row["id"] == run_id)
    row["body"] = json.dumps({**json.loads(row["body"]), "card": card["id"]}, ensure_ascii=False)
    life.write()
    status = ("review", "failed", "queued", "queued", "queued", "proposed")
    openwork.point_at(daemon, space_id, _folder(life))
    openwork.agree(
        daemon,
        space_id,
        {
            "priorities": [
                {"id": "pri_simulated_1", "title": "People on a phone"},
                {"id": "pri_simulated_2", "title": "Less to load"},
            ],
            "goals": [
                {
                    "id": f"{goal}{n}",
                    "priority": f"pri_simulated_{1 + n % 2}",
                    "title": title,
                    "done_when": "the tests say so",
                    "status": status[n],
                }
                for n, title in names.items()
            ],
            "autonomy": "approves",
            "containment": "none",
            "agents": ["claude_code", "codex"],
            "checks": [CHECK],
            "unsandboxed_agreed": True,
            "simulated": True,
        },
    )


def _tomorrow_and_after(life: Life, ids: dict[str, str]) -> None:
    """What a month's projects have open now: a card to sign, a promise that is late, a viewing tomorrow."""
    flat, thesis, japan = ids[FLAT], ids[THESIS], ids[JAPAN]
    day = life.today
    late = {"promised_by": "You", "promised_to": "Dr. Veselá", "what": "the second chapter, as far as it is"}
    late |= {"made_at": clock.iso(life.ago(days=12)), "status": "open", "source": "the talk in her office"}
    life.keep(thesis, "commitment", {**late, "due": str(day - timedelta(days=3))}, life.ago(days=12))
    viewing = {"title": "Viewing in Mánesova 40", "starts_at": life.at(-1, 17, 30).isoformat()}
    life.keep(flat, "event", {**viewing, "status": "confirmed", "place": "Mánesova 40"}, life.ago(days=2))
    asked = {"asked_by": "The ryokan", "what": "how many come, and when", "status": "open"}
    asked |= {"received_at": clock.iso(life.ago(days=1)), "due": str(day + timedelta(days=4))}
    life.keep(japan, "request", asked, life.ago(days=1))
    sale = {"title": "The rail pass goes on sale", "starts_at": str(day + timedelta(days=5))}
    life.keep(japan, "event", {**sale, "status": "planned"}, life.ago(days=6))
    card = life.daemon.gate.file(
        flat,
        "record_put",
        {
            "kind": "commitment",
            "key": "the agent's fee",
            "body": {
                "promised_by": "Ms. Horáková",
                "promised_to": "You",
                "what": "the agent's fee in writing",
                "made_at": clock.iso(life.ago(hours=20)),
                "status": "open",
                "source": "the call yesterday",
            },
        },
        "Keep what Ms. Horáková promised about the agent's fee",
    )
    life.dated("cards", card["id"], life.ago(hours=20), "created")


def _made(life: Life, projects: list[Project], exchanges: int) -> dict[str, str]:
    """The projects, all that was said in them, what their schedules found and what their nights came to."""
    made = [(p, life.space(p, life="open" if p.name == STUDIO else None)) for p in projects]
    life.talk(made, exchanges)
    for project, space_id in made:
        for page in project.pages:
            life.watch(project, space_id, page)
        if project.name == STUDIO:
            life.nights(project, space_id)
    life.write()
    ids = {project.name: space_id for project, space_id in made}
    _tomorrow_and_after(life, ids)
    _studio(life, ids[STUDIO])
    return ids


def _unseen(life: Life, space_id: str, since: datetime) -> None:
    """The person last looked at what a project's schedules found at `since`."""
    life.daemon.store.run("UPDATE spaces SET seen_at = ? WHERE id = ?", (clock.iso(since), space_id))


def evening(life: Life) -> dict[str, str]:
    """The first evening: one need about a wedding, answered twenty minutes ago, with one question open."""
    return {"Our wedding": _need(life, "wedding", "Our wedding on 12 September", life.ago(minutes=20))}


def month(life: Life) -> dict[str, str]:
    young = [replace(p, began=min(p.began, 29 - n)) for n, p in enumerate(_projects(MONTH, MONTH_PAGES))]
    ids = _made(life, young, EXCHANGES["month"])
    for name in (FLAT, JAPAN):
        _unseen(life, ids[name], life.ago(days=2))
    return ids


def years(life: Life, more: str = "", exchanges: int | None = None) -> dict[str, str]:
    """Three years: everything a month has, and more of each than the page lists. `more`: projects besides."""
    projects = _projects(MONTH + YEARS + more, MONTH_PAGES + YEARS_PAGES)
    ids = _made(life, projects, exchanges or EXCHANGES["years"])
    _choir(life, ids[CHOIR])
    _more_waits(life, ids)
    _troubles(life, ids)
    papers = _need(life, "mortgage-papers", "Papers for the mortgage", life.ago(days=12), keep=True)
    _need(life, "dinner-plan", "A week of dinners without fish", life.ago(hours=3))
    _need(life, "learn-spanish", "Some Spanish before the summer", life.ago(days=2))
    _need(life, "job-ad", "An advert for the studio", life.ago(days=5), leave=0)
    for name in (FLAT, JAPAN, THESIS, "Dinners", "Allotment"):
        _unseen(life, ids[name], life.ago(days=4))
    return ids | {"Papers for the mortgage": papers}


def many(life: Life) -> dict[str, str]:
    """The same three years of somebody who begins more than they end: fifty open projects, and four of the
    new ones wait too."""
    ids = years(life, MANY, EXCHANGES["many"])
    for name, who, what, days in (
        ("House meeting", "The caretaker", "your vote on the lift", 1),
        ("Bathroom tiles", "The tiler", "which grey it is", 3),
        ("Dad's eightieth", "Eva", "how many chairs the hall needs", 2),
        ("Invoices that write themselves", "Lenka", "the wording of the first reminder", 6),
    ):
        asked = {"asked_by": who, "what": what, "received_at": clock.iso(life.ago(days=days + 5))}
        due = clock.iso(life.ago(days=days, hours=4))
        life.keep(ids[name], "request", {**asked, "status": "open", "due": due}, life.ago(days=days + 5))
    life.write()
    return ids


def _choir(life: Life, space_id: str) -> None:
    """The choir's twin: what it sent this week by itself, and two answers it holds for the signature."""
    daemon = life.daemon
    twin_id = daemon.twins.create(space_id)
    node = {"slot": "need", "origin": "athena", "confirmed": True}
    named = [
        {**node, "id": "name", "kind": "name", "label": f"The choir's letters {MARK}"},
        {**node, "id": "purpose", "kind": "purpose", "label": "Answers about dates and rooms"},
    ]
    daemon.twins.put(
        twin_id, sketch={"nodes": named, "edges": []}, state="live", since=clock.iso(life.ago(days=90))
    )  # type: ignore[typeddict-item]
    grant = {
        "granted": clock.iso(life.ago(days=6)),
        "until": clock.iso(life.ago(days=-8)),
        "sends": 20,
        "left": 9,
    }
    daemon.twins.save("channels", twin_id, space_id, "gmail", {"autonomy": "auto", "bar": 80, "grant": grant})
    for n in range(300):
        when = life.ago(hours=5) - timedelta(hours=7.3 * n)
        who = life.draw.choice(("Lenka", "the parish office", "the hall in Brno", "Father Marek"))
        life.receipt(space_id, when, "twin", "gmail.send_mail", f"Gmail: send mail (Re: {who}, the dates)")
    life.add(
        "routines",
        id=f"{TWIN_PREFIX}{twin_id}",
        space_id=space_id,
        kind="twin",
        name="Work the twin's open conversations",
        cadence_s=300,
        ceiling_usd=0.25,
        state="on",
        created=clock.iso(life.ago(days=90)),
    )
    last = life.ago(minutes=3)
    life.run(space_id, f"{TWIN_PREFIX}{twin_id}", last, last, "ran", found=2)
    life.write()
    for n, who in enumerate(("Lenka", "the parish office")):
        mission = f"msn_simulated_{n}"
        daemon.twins.save(
            "missions",
            twin_id,
            space_id,
            mission,
            {
                "twin_id": twin_id,
                "title": f"Dates with {who}",
                "with": who,
                "channel": "gmail",
                "goal": "Agree on a Saturday in spring",
                "state": "open",
                "beats": [],
                "created": clock.iso(life.ago(days=3)),
            },
        )
        args = {"twin_id": twin_id, "mission": mission, "turn": "", "draft": f"dr_simulated_{n}"}
        args |= {"to": f"choir-{n}@example.org", "subject": "Re: a Saturday in spring", "kind": "reply"}
        args |= {"text": "Simulated. The 17th suits us well.", "confidence": 64, "risks": [], "reason": "bar"}
        card = daemon.gate.file(space_id, "twin_send", args, said("cards.twin.send.reply", who=who))
        life.dated("cards", card["id"], life.ago(hours=7 + 9 * n), "created")


def _more_waits(life: Life, ids: dict[str, str]) -> None:
    """More that waits: cards, an action nobody heard of, requests that are late; and more events to come."""
    daemon = life.daemon
    for n, (name, label) in enumerate(
        (
            ("Dinners", "Keep Grandma's birthday as a dinner for nine"),
            ("Allotment", "Keep the day the water is turned off"),
            ("Letters to the council", "Keep the council's answer about the crossing"),
            ("Home insurance", "Keep the renewal's new price"),
        )
    ):
        body = {"title": label, "text": "Simulated."}
        card = daemon.gate.file(ids[name], "record_put", {"kind": "note", "key": label, "body": body}, label)
        life.dated("cards", card["id"], life.ago(days=1 + 3 * n, hours=2), "created")
    life.receipt(
        ids["Letters to the council"],
        life.ago(hours=30),
        "agent:Claude Code",
        "notion.create_page",
        "Notion: create page (Letters sent in December)",
        target="Notion",
        outcome="unknown",
        reason="Notion did not answer.",
    )
    for name, who, what, days in (
        ("Dinners", "Petr", "the big pot back", 2),
        ("Family tree", "The parish office", "which years you want", 25),
        ("Choir bookings", "Lenka", "the programme for the spring concert", 1),
        ("Home insurance", "The insurer", "a photograph of the cellar", 9),
        ("Letters to the council", "Ms. Králová", "who signs the letter", 5),
    ):
        asked = {"asked_by": who, "what": what, "received_at": clock.iso(life.ago(days=days + 10))}
        due = clock.iso(life.ago(days=days, hours=3))
        life.keep(ids[name], "request", {**asked, "status": "open", "due": due}, life.ago(days=days + 10))
    for name, title, days, hour in (
        ("Choir bookings", "Rehearsal in St. Ludmila's", 2, 18),
        ("Dinners", "Dinner for nine", 3, 19),
        ("Thesis on river towns", "Dr. Veselá's office hour", 6, 10),
    ):
        event = {"title": title, "starts_at": life.at(-days, hour).isoformat(), "status": "confirmed"}
        life.keep(ids[name], "event", event, life.ago(days=8))
    life.write()


def _troubles(life: Life, ids: dict[str, str]) -> None:
    """Routines that need the person: two are held, three failed, and one failed and was paused since. Each
    broke after its newest run, whatever the hour the folder is filled at."""
    newest = {
        (r["space_id"], r["name"]): (r["id"], clock.parse_iso(r["started"]))
        for r in life.daemon.store.query(
            "SELECT t.id, t.space_id, t.name, MAX(r.started) AS started FROM routines t"
            " JOIN routine_runs r ON r.routine_id = t.id GROUP BY t.id"
        )
    }
    for name, routine, reason in (
        (THESIS, "Calls for papers", "signed_out"),
        (STUDIO, "What people search", "budget_reached"),
        (JAPAN, "Cherry blossom", None),
        ("Allotment", "Seeds back in stock", None),
        ("Letters to the council", "Roadworks nearby", None),
        (CHOIR, "Trains to Brno", None),
    ):
        routine_id, last = newest[ids[name], routine]
        assert last is not None
        when = last + (life.now - last) * life.draw.uniform(0.2, 0.8)
        why = {"note": "The page did not answer."} if reason is None else {"reason": reason}
        life.run(ids[name], routine_id, when, when, "skipped" if reason else "failed", found=0, **why)
    life.write()
    paused, _ = newest[ids[CHOIR], "Trains to Brno"]
    life.daemon.store.run("UPDATE routines SET state = 'paused' WHERE id = ?", (paused,))


# --- the folder -------------------------------------------------------------------------------------


def fill(daemon: Daemon, life: str, now: datetime | None = None) -> dict[str, str]:
    """Writes one of LIVES into an empty store, all of it counted from `now`; answers {name: space id}."""
    made = Life(daemon, (now or clock.now()).replace(microsecond=0))
    daemon.settings.set(ENGINE_KEY, "scripted")
    daemon.records.on_change = None  # no report recomposes while the records come
    ids = {"evening": evening, "month": month, "years": years, "many": many}[life](made)
    sys.path.insert(
        0, str(Path(__file__).parent)
    )  # it stands beside this file, which a test loads by its path
    import home_ledger
    import home_portfolio

    names = {name.removesuffix(f" {MARK}"): space_id for name, space_id in ids.items()}
    home_portfolio.put(daemon, names, made.now)
    home_ledger.put(daemon, life, made.now)
    if life != "evening":
        import home_known

        home_known.put(daemon, made.now)
    if life == "many":
        import home_kept

        listed = _projects(MONTH + YEARS + MANY, "")
        home_kept.put(
            daemon, [(ids[p.name], p.about, p.who, p.began, p.last, p.share) for p in listed], made.now
        )
    return ids


def open_new(folder: Path) -> Daemon:
    """A daemon on a folder that is new or empty; any other is refused before anything is written."""
    if folder.exists() and (not folder.is_dir() or any(folder.iterdir())):
        raise Refused(
            "This folder is not empty. The fixture fills only a new one, so that nothing made up is ever "
            "mixed with a person's own data."
        )
    folder.mkdir(parents=True, exist_ok=True)
    return Daemon.open(folder)


def _serve(folder: Path, port: int, origin: str, life: str, ids: dict[str, str]) -> None:
    """The folder served on loopback, with what stands around a life (`home_around.py`); the address names the
    daemon and its token."""
    import home_around
    import home_setup

    from athena import server
    from athena.routines.store import TWIN_POLL_ENV

    token = secrets.token_urlsafe(24)
    os.environ |= {
        "ATHENA_TOKEN": token,
        "ATHENA_ENGINE": "scripted",
        TWIN_POLL_ENV: "0",
        server.EXTRA_ORIGINS_ENV: origin,
    }
    print(f"Home: open {origin}/?daemon=http://127.0.0.1:{port}&token={token}", flush=True)
    daemon = Daemon.open(folder)
    home_around.put(daemon, life, ids, folder)
    home_setup.serve(daemon)
    server.serve(daemon, folder, port)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("data_dir", type=Path, help="a new or an empty folder")
    parser.add_argument("life", choices=LIVES)
    parser.add_argument(
        "--serve", type=int, metavar="PORT", help="then serve the folder on this loopback port"
    )
    parser.add_argument("--origin", default="http://localhost:1420", help="the window's origin, for --serve")
    args = parser.parse_args(argv)
    try:
        daemon = open_new(args.data_dir)
    except Refused as e:
        print(str(e), file=sys.stderr)
        return 2
    try:
        ids = fill(daemon, args.life)
    finally:
        daemon.store.close()
    print(json.dumps({"life": args.life, "spaces": ids}, ensure_ascii=True), flush=True)
    if args.serve is not None:
        _serve(args.data_dir, args.serve, args.origin, args.life, ids)
    return 0


if __name__ == "__main__":
    sys.exit(main())
