"""How Athena read the projects of a made-up life, the pages of her journal, and what she kept, let go of and
read by herself (ADR 0197). All invented.

`home_fixture.py` calls `put` once the projects stand. Every row goes in through the store that keeps hers,
and only its time is moved. A project without a line here is one she has not read; a studio with goals of its own shows those."""

from __future__ import annotations

from datetime import datetime, timedelta

from athena import clock
from athena.app import Daemon
from athena.contracts import ReadingStep, RoadState
from athena.memory import Source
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
Bathroom tiles | Home | The tiler can come in January; he has to know which grey it is. | +Three offers, +The tiler, >Which grey, -The old tiles out, -The new ones in
A desk by the window | Home | The board is ordered and comes on Friday. | +The measure, >The oak board, -The legs, -The lamp
The cellar | Home | Half of it is sorted. The damp corner is still damp. | +The left half, >The damp corner, -Shelves, -The old bicycle
Balcony railing | Home | It wants dry days, and those come in April. | +The permit, +Rust off, >Dry days, -Two coats of paint
Winter curtains | Home | The lining is chosen; the length is not measured. | +The cloth, +The lining, >The length, -The rail
The old armchair | Home | The upholsterer wanted two hundred euros. You are still thinking. | >Yes or no, -The green cloth, -The springs
Fewer things | Home | Four boxes have left the flat. The wardrobe has not been opened. | +The kitchen, +The books twice there, +The hall, +Four boxes away, >The wardrobe, -The box nobody opens
A quieter fridge | Home | It is still under guarantee; the shop sends somebody. | +The guarantee, >The visit, -Quiet
House meeting | Home | The house votes on the lift, and your vote is missing. | +The minutes read, >Your vote, -The reserve fund
Moths | Home | None since October. The cedar wood seems to help. | +The pantry, +Cedar wood, >One quiet winter
Hens, perhaps | Garden | You like the thought. The neighbours were not asked. | >The neighbours, -The coop, -Three hens
Two days in Trieste | Travel | The night train is booked, the café is a rumour. | +The weekend, +The night train, >A bed by the sea, -The café
A hut in the Tatras | Travel | The hut opens its book in March. | +The ridge, >A place in the hut, -The forecast
Night trains of Europe | Travel | Three of eleven are ridden. | +Vienna, +Zurich, +Berlin, >Rome, -Seven more
Reading Arabic | Study | You read words now, slowly. The short vowels are the hard part. | +The alphabet, +Joining letters, >Short vowels, -The first story, -A letter to Sami
A course in bookbinding | Study | The spring course has two places left. | +The school, >Signing up, -Six evenings
A poster for the library | Work | They liked the second one, in red. | +Three sketches, +The red one, >The lettering, -The printer
Invoices that write themselves | Work | The template stands. The reminder needs its words. | +The numbering, +The template, >The reminder, -The first real month
A talk in Leipzig | Work | The outline is sent; twenty pictures have to be chosen. | +The outline, >The pictures, -The rehearsal, -The train
Learning the accordion | Music | The waltz goes with the right hand alone. | +The straps, +The right hand, >The left hand, -The whole waltz
A bench by the river | Town | Sixty people signed. The council meets in February. | +The place, +Sixty names, >The council, -The wood, -Sitting on it
Dad's eightieth | Family | The hall is kept. Eva counts chairs, and nobody has written the speech. | +The day, +The hall, >The guests, -The speech, -The cake
Letters from the attic | Family | Eleven of forty are read. The year 1943 is missing. | +The ribbon undone, >Letter twelve, -The missing year, -A fair copy
Closing the old account | Money | Two standing orders still hang on it. | +The new account, >Two standing orders, -The form
Sleeping better | Health | The notebook says: before eleven, and the window open. | +Two weeks of notes, >Before eleven, -A month of it
One poem a week | Books | Thirty-one weeks, and only two were missed. | +The anthology, +Thirty weeks, >This Sunday, -A whole year
Books to give back | Books | Petr's atlas is still on your shelf. | +The library's three, >Petr's atlas
A lamp out of a bottle | Making | The hole is drilled. The bottle survived. | +The hole, >The cable, -The shade
A sweater for Eva | Making | The left sleeve is longer than the right one. | +The back, +The front, +The right sleeve, >The left sleeve, -The collar
"""

#: The days ago | what she wrote | the projects it speaks of, by the first word that names each. The newest are written as
#: she is asked to write now (`portfolio/journal.py`): the day in one sentence, what mattered, what waits.
JOURNAL = """
0 | The bank's letter came, and with it only two of the seven flats still make sense.~It is two tenths under what we had reckoned with, so what you can afford is no longer a guess. That leaves the deposit, which you asked about three times today. I wrote down what is usual and what can be refused, for the next viewing.~Which of the two flats you want to see first is still open. | Flat
1 | A quiet day, on which the thesis and the flights to Tokyo both stood still.~Chapter two has been with Dr. Veselá for nine days. She usually needs eleven, so I said nothing. The fares had not moved either, and nothing is lost by waiting there. | Japan, Thesis
2 | The studio's contact form was finished in the night, and Thursday's dinner grew to six.~With the form the first page can do its work: people can write to the studio without looking for an address. For the dinner I turned the soup into something that grows with the guests, so there is nothing to cook twice.~The form waits for your yes. | Dinners, The studio's
3 | You told me that Petr eats no fish, and Thursday's dinner has to do without it.~It was the second time; I should have kept it the first. Now it stands where I always look, and the soup we had planned holds. | Dinners
5 | It rained on the allotment, and the shed's roof became the thing that cannot wait.~You wrote about it from the tram. The beds can sleep until spring, the roof cannot, so I looked up which felt holds in the cold and put the order together.~The order is ready and unsigned. | Allotment
6 | The thesis had the day, and one page of four stayed.~You threw away three, and the one you kept says in a few lines what the chapter was looking for. Everything else was quiet. | Thesis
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

#: The same from before those, for a life of years: one wants to see what a page of days is like when it is long.
JOURNAL_BEFORE = """
61 | The choir sang in a church without heating. You wrote that nobody coughed, which I take for praise. | Choir
70 | Two flats in one afternoon, and neither has a lift. I crossed out nine more that do not say so. | Flat
79 | The studio's old page went away and nobody wrote to ask for it. | The studio's
88 | The beans were more than the freezer holds. Half of them went to the neighbours, with a list of what to do with them. | Allotment
101 | The insurer answered in four lines and two of them were about the cellar. | Home insurance
117 | You ran in the rain and were pleased with yourself. | Running
133 | The bins stand where they stood. The council has a new form for it. | Letters
149 | Twelve people at one table, and only the salt was missing. | Dinners
166 | Nothing had to be done today, and you did not do it. | Allotment
188 | The first page of the thesis has a first sentence. It took from March to June. | Thesis
204 | The parish office in Bystré has the books from 1840 on. They answer letters and not mail. | Family tree
231 | You asked what Kyoto costs in May. I said when to ask again. | Japan
259 | The knee hurt, and we stopped for three weeks. I took the plan apart rather than move it. | Running
287 | Snow again, in March. The peas wait on the window sill. | Allotment
316 | The studio has a name for the site, and it is the one you had in the first hour. | The studio's
345 | A year ends with eleven dinners and one that burned. | Dinners
378 | The box from your aunt had forty photographs in it, and dates on three. | Old photographs
402 | We began to write down who was who. | Family tree
441 | The council put a lamp where you had asked for a crossing. | Letters
486 | You read all day, and I kept the list of what you wanted to read next. | Thesis
533 | The choir needs a hall for every second Tuesday, and there are three in reach. | Choir
590 | The first thing you ever asked me to keep an eye on was the frost. | Allotment
"""
#: The project | from so many days ago | to so many | one look on every so many days. What she did in the years before.
LOOKS_BEFORE = """
Allotment | 598 | 470 | 4
Allotment | 300 | 160 | 3
Choir bookings | 540 | 430 | 5
Choir bookings | 150 | 62 | 4
Letters to the council | 455 | 380 | 3
Letters to the council | 145 | 110 | 2
Thesis on river towns | 490 | 180 | 5
Dinners | 360 | 330 | 2
Dinners | 170 | 140 | 2
Japan in May | 240 | 90 | 6
Running again | 280 | 256 | 2
Running again | 215 | 100 | 3
Flat in Vinohrady | 120 | 62 | 2
Home insurance | 112 | 96 | 2
The studio's site | 330 | 300 | 1
"""

#: The days ago | the project, "-" for none | what she kept | what it took the place of, when it did. Where that
#: is a fact of a line above, she let go of the older one for it. The oldest first.
FACTS = """
210 | Dinners | Jana does not eat mushrooms.
160 | Running again | The long run is on Sundays.
96 | Choir bookings | St. Ludmila's has its free Saturdays from the parish office, never from the priest.
71 | Flat in Vinohrady | You want a lift, or the second floor at most.
58 | Japan in May | You fly from Prague, or from Vienna when it saves more than a hundred euros.
44 | Thesis on river towns | Dr. Veselá answers after eleven days, as a rule.
40 | - | You read long things in the evening, and want only what is urgent before nine.
33 | Allotment | The water is turned off in the first week of November.
26 | Letters to the council | The council answers what has a date in it.
19 | Flat in Vinohrady | The deposit may be three rents at most. | The deposit may be two rents at most.
15 | Japan in May | The ryokan in Hakone is booked for two nights. | You look for a ryokan in Hakone.
13 | Running again | The long run is on Saturdays. | The long run is on Sundays.
9 | Flat in Vinohrady | You want a lift, or the second floor at most. | The flat in Korunní has no lift.
6 | Dinners | Thursday's guests are six.
3 | Dinners | Petr eats no fish.
1 | The studio's site | The first page says for whom the studio works.
"""

#: The days ago | the hour | the project | the page she read | its address, or an address nothing came of.
PAGES = """
41 | 19 | Japan in May | Hakone by the old road | https://hakone.example/old-road
23 | 11 | Letters to the council | How a crossing is asked for | https://council.example/crossings
17 | 16 | Home insurance | - | https://insurer.example/cellars
12 | 10 | Flat in Vinohrady | What may be asked for as a deposit | https://tenants.example/deposit
8 | 18 | Allotment | Felt roofs, and when to mend them | https://roofs.example/felt
4 | 9 | Choir bookings | St. Ludmila's: the hall and its days | https://ludmila.example/hall
2 | 20 | Dinners | Lentil soup for six | https://soups.example/lentils
1 | 21 | Japan in May | The rail pass from April on | https://railpass.example/april
"""
_STATES: dict[str, RoadState] = {"+": "done", ">": "now", "-": "ahead"}


def _rows(table: str) -> list[list[str]]:
    return [[cell.strip() for cell in line.split(" | ")] for line in table.strip().splitlines()]


def put(daemon: Daemon, ids: dict[str, str], now: datetime) -> None:
    """Her readings of the projects in `ids`, her journal up to `now` as far as it speaks of them, and what she
    did there on her own beside the looks of her schedules and the work of her nights."""
    for name, kind, stand, road in _rows(READINGS):
        if (space_id := ids.get(name)) is None:
            continue
        steps: list[ReadingStep] = [
            {"text": step[1:], "state": _STATES[step[0]]} for step in map(str.strip, road.split(","))
        ]
        store.put_reading(daemon.store, space_id, kind, stand, steps)
    if "Allotment" in ids:  # the person put one of them where they want it
        store.set_own(daemon.store, ids["Allotment"], {"category": "Garden"})
    before = "Family tree" in ids  # only a life of years has it
    for ago, page, about in [*_rows(JOURNAL), *(_rows(JOURNAL_BEFORE) if before else [])]:
        told = [i for word in about.split(", ") for name, i in ids.items() if name.startswith(word)]
        if told:
            day = (now.astimezone() - timedelta(days=int(ago))).date().isoformat()
            store.put_page(daemon.store, day, page.replace("~", "\n\n"), told)
            written = clock.iso(now - timedelta(days=int(ago), minutes=20))
            daemon.store.run("UPDATE journal SET at = ? WHERE day = ?", (written, day))
    _facts(daemon, ids, now)
    _pages(daemon, ids, now)
    if before:
        _looks_before(daemon, ids, now)


def _facts(daemon: Daemon, ids: dict[str, str], now: datetime) -> None:
    hers, store = Source(by="athena"), daemon.store
    kept: dict[str, str] = {}  # each fact by its words
    for ago, project, fact, *was in _rows(FACTS):
        if project != "-" and project not in ids:
            continue
        space_id = ids.get(project, "")
        when = clock.iso(now - timedelta(days=int(ago), hours=2))
        before = clock.iso(now - timedelta(days=int(ago) + 30))
        if not was:
            kept[fact] = daemon.memory.write_fact(space_id, fact, source=hers)["id"]
        else:
            if (old := kept.get(was[0])) is None:
                old = daemon.memory.write_fact(space_id, was[0], source=hers)["id"]
                store.run("UPDATE memory SET created = ? WHERE id = ?", (before, old))
            stood = kept.get(fact)
            kept[fact] = daemon.memory.supersede(space_id, old, fact, source=hers).row["id"]
            store.run("UPDATE memory_was SET ended = ? WHERE id = ?", (when, old))
            if stood is not None:
                continue
        store.run("UPDATE memory SET created = ? WHERE id = ?", (when, kept[fact]))


def _pages(daemon: Daemon, ids: dict[str, str], now: datetime) -> None:
    for ago, hour, project, title, url in _rows(PAGES):
        if (space_id := ids.get(project)) is None:
            continue
        read = title != "-"
        receipt = daemon.receipts.write(
            space_id=space_id,
            actor="athena",
            action="page_read",
            target=url,
            summary=f"Read {title}" if read else "Not read",
            outcome="ok" if read else "failed",
            reason="" if read else "The page did not answer.",
        )
        day = now.astimezone() - timedelta(days=int(ago))
        at = clock.iso(day.replace(hour=int(hour), minute=12))
        daemon.store.run("UPDATE receipts SET at = ? WHERE id = ?", (at, receipt["id"]))


def _looks_before(daemon: Daemon, ids: dict[str, str], now: datetime) -> None:
    for project, first, last, every in _rows(LOOKS_BEFORE):
        if (space_id := ids.get(project)) is None:
            continue
        for n, ago in enumerate(range(int(first), int(last), -int(every))):
            # some days have more of it than others, the same ones every time
            for k in range(1 + (n * 7 + len(project)) % 4):
                receipt = daemon.receipts.write(
                    space_id=space_id,
                    actor="athena",
                    action="page_read",
                    target="https://notes.example/before",
                    summary=f"Read what is new for {project}",
                    outcome="ok",
                    reason="",
                )
                at = clock.iso((now.astimezone() - timedelta(days=ago)).replace(hour=9 + k, minute=12))
                daemon.store.run("UPDATE receipts SET at = ? WHERE id = ?", (at, receipt["id"]))
