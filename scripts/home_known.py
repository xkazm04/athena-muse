"""What Athena knows of the person of a made-up life (docs/features/memory.md). All invented.

`home_fixture.py` calls `put`. Every fact goes in through `athena.memory`, on a clock of the day it was kept."""

from __future__ import annotations

from datetime import datetime, timedelta

from athena import clock
from athena.app import Daemon
from athena.contracts import CORE
from athena.memory import Memory, Source

#: The days ago | who kept it, `you` or `her`, with ! when it always holds | the fact.
#: A line that begins with < is what the fact under it took the place of.
KNOWN = """
1010 | you | You live in Prague and grew up in Kolín.
1002 | you! | Write to me in short sentences, and the number first.
964 | her | You drink coffee until noon and tea after it.
930 | her | Jana is your sister; Eva is hers.
871 | her | You keep receipts in the blue box in the hall.
812 | you | Your studio has three people: you, Martin and Lenka.
760 | her | You would rather take the night train than fly within Europe.
702 | her | Mondays are full. Nothing new goes there.
655 | you! | Never write to a client before I have read it.
611 | her | You read long things on paper, on Sunday.
540 | her | Your father, Karel, answers letters and never mail.
498 | her | You are not good with dates in the first week of a month: the invoices are due then.
430 | her | You sing tenor and cannot make Wednesdays in Lent.
401 | you | The studio pays on the 14th.
352 | her | You think aloud: a question at night is not always a task.
310 | her | Your bicycle is insured, the cellar it stands in is not.
266 | you! | Say when you are guessing.
233 | her | Heights are fine; boats are not.
201 | her | You know enough Portuguese to order and not enough to complain.
174 | her | Dr. Veselá answers after eleven days, on average.
<150 | her | You run three times a week.
139 | her | You run twice a week, and never two days in a row.
121 | her | You like a plan that has one free evening in it.
96 | her | Great-aunt Božena is the one who held the family together.
80 | her | The thesis is written in the morning, before nine.
61 | her | You named the man with the hat “the lodger”. Nobody knows who he was.
44 | you! | Nothing about work after eight in the evening, unless it is on fire.
33 | her | You ask about seeds when the first snow falls.
<60 | her | You can put 1,900,000 CZK into a flat.
20 | you | You can put 2,150,000 CZK into a flat; your father lends the rest.
18 | her | Papers from the land registry are fetched in person, on a Tuesday.
13 | her | You mention good news twice when you are glad of it.
9 | her | You look for a flat with a morning sun and no lift.
6 | her | You throw away three pages for each one you keep, and call it a good day.
<41 | her | Petr eats everything.
3 | you | Petr eats no fish.
2 | her | You want six at the table, never seven.
1 | her | You read a contract from its last page.
0 | her | The deposit is the part of the flat that worries you.
"""
#: Facts she let go in the last day, which can still be brought back.
LET_GO = """
You want a flat with two balconies.
Viewings are best on a Saturday.
"""


def put(daemon: Daemon, now: datetime) -> None:
    """Her facts about the person up to `now`, and two that are in the trash."""
    then = now
    memory = Memory(daemon.store, now=lambda: then)
    old: str | None = None
    for row in KNOWN.strip().splitlines():
        ago, who, fact = (cell.strip() for cell in row.split(" | "))
        then = now - timedelta(days=int(ago.lstrip("<")), hours=2)
        source = Source(by="person" if who.startswith("you") else "athena")
        if old is None:
            kept = memory.write_fact(CORE, fact, source=source)["id"]
        else:
            kept = memory.supersede(CORE, old, fact, source=source).row["id"]
        daemon.store.run("UPDATE memory SET created = ? WHERE id = ?", (clock.iso(then), kept))
        if who.endswith("!"):
            memory.hold(CORE, kept, True)
        old = kept if ago.startswith("<") else None
    for fact in LET_GO.strip().splitlines():
        gone = memory.write_fact(CORE, fact, source=Source())["id"]
        kept_at = clock.iso(now - timedelta(days=88))
        daemon.store.run("UPDATE memory SET created = ? WHERE id = ?", (kept_at, gone))
        then = now - timedelta(hours=9)
        memory.delete(CORE, gone)
