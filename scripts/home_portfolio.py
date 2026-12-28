"""How Athena read the projects of a made-up life, and the pages of her journal (ADR NEXT-sp). All invented.

`home_fixture.py` calls `put` once the projects stand. Every row goes in through `athena.portfolio.store`, as
hers would. A project without a line here is one she has not read; a studio with goals of its own shows those."""

from __future__ import annotations

from datetime import datetime, timedelta

from athena import clock
from athena.app import Daemon
from athena.contracts import ReadingStep, RoadState
from athena.portfolio import store

#: A project a line: its name | its kind | where it stands | its road. A step begins with + (done),
#: > (now) or - (ahead).
READINGS = """
Dinners | Home | Thursday's guests are planned; the lentil soup still needs a second try. | +A list that repeats, +The market box, >Thursday's guests, -Sunday lunches for spring
Flat in Vinohrady | Home | The bank answered. Two flats are left to see, and the deposit has to be agreed. | +What you can afford, +Seven viewings, +The bank's offer, >The deposit, -The contract, -The move
Japan in May | Travel | Flights are watched and Hakone is booked; the rail pass is still open. | +The weeks agreed, +The ryokan in Hakone, >The flights, -The rail pass, -Kyoto day by day, -Packing
Thesis on river towns | Study | Chapter two is with Dr. Veselá; the maps wait for her remarks. | +The question, +The archive in Ústí, +Chapter one, >Chapter two, -The maps, -Handing it in
The studio's site | Work | The first page stands. The contact form is being worked on. | +The first page, >The contact form, -The prices
Choir bookings | Music | The spring concert has its programme and still needs a free Saturday. | +The programme, >A free Saturday, -The train to Brno
Allotment | Home | The beds sleep. The shed's roof has to be done before the snow. | +The harvest, >The shed's roof, -Seeds for spring
Letters to the council | Town | The crossing was promised in writing; the bins were not answered. | +The crossing, >The bins, -The playground
Learning Portuguese | Study | You stopped at chapter six, five weeks ago. | +Chapters one to five, >Chapter six, -The evening class
Family tree | Family | Great-aunt Božena is found; the parish books before 1890 are not. | +Four generations, +Great-aunt Božena, >The parish books, -The photographs
Bike trip to Passau | Travel | The route is drawn; nobody has fixed the week. | +The route, >A week that suits both, -The panniers
Old photographs | Family | The blue album is scanned, two more wait. | +The blue album, >The summer of 1974, -A book for Grandma
Chess club | Town | The autumn league is over. Wednesday's room is paid until June. | +The autumn league, +Wednesday's room, >The spring league
Home insurance | Money | The renewal is due in spring; the cellar is not covered yet. | +The bicycle, >The cellar, -The renewal
Running again | Health | The knee held for six weeks. The long run is next. | +Six quiet weeks, >The long run, -The plan for spring
Winter reading | Music | Two of the five books are read. | +The list, >The big Russian one, -Three more
Grandmother's recipes | Family | Fourteen recipes are written out in fair copy. | +The handwriting, >The fair copy, -A copy for everybody
رحلة إلى العقبة | Travel | The hotel is chosen; the diving course is not booked. | +الفندق, >الغوص, -الرحلة البحرية
Every railway station between Prague and Lisbon | Travel | A dream with a list: the sleeper to Irun is found. | +The sleeper, >Irun, -Lisbon
Wedding of Jana and Petr | Family | It was in March, and everybody danced. | +The rings, +The band, +The seating, +The day
Taxes for 2024 | Money | Handed in and paid back. | +The receipts, +The form, +Paid back
Taxes for 2025 | Money | Handed in; the advance payments run. | +The receipts, +The form, +Handed in
Moving to Prague | Home | You have lived there since May 2024. | +The old lease, +The boxes, +The piano, +The keys
Kitchen | Home | Finished, but for one tile. | +The worktop, +The electrician, +The tiles
Exhibition in Brno | Work | It closed after five weeks and 900 visitors. | +The frames, +The labels, +The opening
Application for the master's | Study | Accepted. | +The letter, +The grades, +The place
Eva's graduation | Family | She has the title and the present. | +The restaurant, +The present, +The day
Papers for the mortgage | Money | Eleven of fourteen papers are together. | +Who asks for what, >Fourteen papers, -The appointment
Summer in Croatia | Travel | You came home brown and one bag short. | +The ferry, +The house
Subletting the studio | Money | Martin moved out; the deposit is settled. | +The advert, +The deposit
Looking for work | Work | It ended with the studio's offer. | +The portfolio, +The interviews, +The offer
Selling the cello | Music | Lenka found the buyer. | +The price, +The buyer
Half marathon | Health | The knee said no. | +The shoes
Conference in Ghent | Work | Your talk was heard by forty people. | +The slides, +The talk
Podcast | Work | One episode, and a good name nobody uses. | +The first episode
"""

#: The days ago | what she wrote | the projects it speaks of, by the first word that names each.
JOURNAL = """
0 | The bank's letter came this morning, two tenths under what we had reckoned with. I put it beside the seven flats and only two still make sense.~You asked about the deposit three times today. I think it is the part that worries you, so I wrote down what is usual and what can be refused. | Flat
1 | A quiet day. I looked at the fares to Tokyo at seven, as every morning, and they had moved by nothing at all.~Chapter two has been with Dr. Veselá for nine days. She usually needs eleven, so I said nothing. | Japan, Thesis
2 | Thursday's guests are now six. I turned the soup into something that grows with them.~In the night the contact form of the studio's site was finished and waits for your yes. | Dinners, The studio's
3 | You told me that Petr eats no fish. It was the second time; I should have kept it the first. Now it stands where I always look. | Dinners
5 | Rain on the allotment, and you wrote about the roof from the tram. The order for the felt is ready and unsigned. | Allotment
6 | Mostly the thesis. You wrote four pages and threw away three, and the one that stayed is the best of the chapter. | Thesis
8 | I found a free Saturday at St. Ludmila's, and it was gone by noon. I have asked to be told earlier next time. | Choir
9 | You said little today. I tidied: eleven things I kept about the flat were true of flats we no longer look at, and I let them go. | Flat
11 | The council answered about the crossing and not about the bins. I noticed that they answer what has a date in it. | Letters
13 | Six weeks of running, and the knee is quiet. You did not say you were glad, but you told me twice. | Running
15 | Hakone is booked. It took one mail in Japanese, which you read aloud to Jana. | Japan
18 | The papers for the bank: eleven of fourteen. The three that are missing all come from the same office. | Papers
21 | You were away for three days. I kept looking at the fares and wrote nothing, because nothing asked for it. | Japan
24 | We argued about the headline of the first page. You were right: mine said what the studio does, and yours says for whom. | The studio's
27 | Great-aunt Božena has a birthday now, 4 February 1887. We found it in a book that was filed under the wrong village. | Family tree
33 | The first snow. You asked about seeds. | Allotment
41 | A long evening with the blue album. You named everyone in it but one man with a hat. | Old photographs
52 | Chapter one is done. You sent it off at a quarter past two in the morning, and I should have told you to sleep. | Thesis
"""
_STATES: dict[str, RoadState] = {"+": "done", ">": "now", "-": "ahead"}


def _rows(table: str) -> list[list[str]]:
    return [[cell.strip() for cell in line.split(" | ")] for line in table.strip().splitlines()]


def put(daemon: Daemon, ids: dict[str, str], now: datetime) -> None:
    """Her readings of the projects in `ids`, and her journal up to `now` as far as it speaks of them."""
    for name, kind, stand, road in _rows(READINGS):
        if (space_id := ids.get(name)) is None:
            continue
        steps: list[ReadingStep] = [
            {"text": step[1:], "state": _STATES[step[0]]} for step in map(str.strip, road.split(","))
        ]
        store.put_reading(daemon.store, space_id, kind, stand, steps)
    if "Allotment" in ids:  # the person put one of them where they want it
        store.set_own(daemon.store, ids["Allotment"], {"category": "Garden"})
    for ago, page, about in _rows(JOURNAL):
        told = [i for word in about.split(", ") for name, i in ids.items() if name.startswith(word)]
        if told:
            day = (now.astimezone() - timedelta(days=int(ago))).date().isoformat()
            store.put_page(daemon.store, day, page.replace("~", "\n\n"), told)
            written = clock.iso(now - timedelta(days=int(ago), minutes=20))
            daemon.store.run("UPDATE journal SET at = ? WHERE day = ?", (written, day))
