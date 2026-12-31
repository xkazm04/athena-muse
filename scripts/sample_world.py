"""The sample world (docs/features/sample-world.md): one made-up life with something on every page, to try the
real app on and to test against.

    uv run python scripts/sample_world.py <data_dir>                 # fills a new folder, or says it is there
    uv run python scripts/sample_world.py <data_dir> --serve 8861 --origin http://localhost:5861
        # and serves it on loopback; `pnpm app:sample` opens the desktop window on it

It is the life of Robin, whose studio Low Tide Visuals has three people: the made-up month of
`home_fixture.py`, and beside it what that month has none of. A music channel with songs, licences, a report
and the twin that writes to its creators; a year of receipts that was delivered; a design in Think lab; two
needs and a build-up that wait for an answer; outside agents, connected apps, two swarms, second opinions, a
playbook, invitations and a folder of old projects.

What is made is made by the daemon's own code where it has any. The days are counted back from the moment the
folder is filled and the draws have one seed, so two folders filled at one moment hold the same life. Every
person, place, figure and address is invented and every project's name says simulated.

A folder is filled once. Opened again it is as the person left it, and only what lives in the process is put
back: the plans, the other computers, the friends, the mail and the agents. A folder that holds anything else
is refused. The walls it all runs inside are `sample_walls.py`."""

from __future__ import annotations

import argparse
import contextlib
import json
import math
import os
import secrets
import sys
from collections.abc import Iterator
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import sample_walls  # first: it closes the walls before any of Athena's code is read

ROOT = Path(__file__).resolve().parents[1]
MADE = "sample.json"
LIFE = "sample"
PERSON = ("Robin", "robin@home.example")
EXAMS = "Eva's exams (simulated)"
#: What the installed app is called to the computer; the sample keeps nothing under that name (paths.py).
IDENTITY = "ai.athena.sample"


class Refused(Exception):
    """The folder holds something the sample did not make."""


# --- a clock that is set ----------------------------------------------------------------------------------


@contextlib.contextmanager
def _then(clock: Any) -> Iterator[None]:
    """The daemon stamps what it makes with the day `clock` is set to, and its ids come one after another."""
    import twin_fixture

    with twin_fixture.pinned(clock):
        yield


# --- the projects beside the month's ------------------------------------------------------------------------


def _shifted(value: Any, day: str) -> Any:
    """The words of the channel's talk with the days in them moved to this week."""
    if isinstance(value, str):
        return day if value.startswith("2026-11-03T") else value
    if isinstance(value, dict):
        return {k: _shifted(v, day) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return type(value)(_shifted(v, day) for v in value)
    return value


def _channel(daemon: Any, clock: Any, now: datetime) -> str:
    """The studio's music channel: its songs, its licences and the numbers of two weeks."""
    import business_fixture

    clock.set(now - timedelta(days=26))
    space = business_fixture.seed(daemon, now - timedelta(days=1))
    daemon.spaces.set_engine(space, "scripted")
    return space


def _talked(daemon: Any, clock: Any, now: datetime, space: str) -> None:
    """The channel's report, a talk about the week with one card left to sign, its routines and its apps."""
    import readme_shots
    import spread_fixture as talk

    from athena import clock as wall
    from athena.turn import run_turn

    clock.set(now - timedelta(days=1))
    tick, steady = talk.Clock(), wall.monotonic_ms
    wall.monotonic_ms = tick  # type: ignore[assignment]  # the stand-in's own pace
    try:
        talk.arrange(daemon, tick, space)
        for turn in _shifted(talk.script(space), wall.iso(now - timedelta(days=1))):
            engine = talk.StandIn(tick, turn["rounds"], turn["think"])
            events = list(run_turn(daemon, engine, turn["say"], space))
            if turn.get("sign"):
                card = next(e["card"] for e in events if e["type"] == "card")
                daemon.gate.resolve(card["id"], "approve")
    finally:
        wall.monotonic_ms = steady
    clock.set(now - timedelta(hours=11))
    readme_shots.seed_routines(daemon, space)
    _slept(daemon, clock, now, space)
    readme_shots.seed_apps(daemon, space, ("dev_000000000000", "Laptop"))


OURS = (
    (
        30,
        "What should I not forget this week?",
        "Two things have a day. The second chapter goes to Dr. Veselá, who asked for it as far as it is, "
        "and the exam in statistics is nearest of the three.\n\n"
        "The market can wait until Hana has read version 3.",
    ),
    (
        9,
        "I slept badly. Give me something small to begin with.",
        "Then the licence for the harbour song: one letter, already drafted, and it only needs your "
        "signature. Ten minutes, and the channel has its video for Friday.",
    ),
    (
        2,
        "Is the trip to Japan still inside the money?",
        "By what we wrote down, yes: the pass went up in April, the ryokan is cheaper than we thought, and "
        "that leaves a little over for Hakone.",
    ),
)


def _ours(daemon: Any, clock: Any, now: datetime) -> None:
    """What the two of them said outside any project: the talk that Home opens whole."""
    import spread_fixture as talk

    from athena.turn import run_turn

    for hours, said, answer in OURS:
        clock.set(now - timedelta(hours=hours))
        list(run_turn(daemon, talk.StandIn(talk.Clock(), [[("text", answer)]], [900]), said, ""))


def _slept(daemon: Any, clock: Any, now: datetime, space: str) -> None:
    """The computer slept after the routines ran, and the first of them was checked again on waking."""
    from athena import wake
    from athena.routines.host import Host
    from browser_kit import FakeShell
    from routines_kit import PricedEngine

    woke = now - timedelta(minutes=40)
    span = wake.record(daemon, now - timedelta(hours=9), woke, "slept")
    clock.set(woke + timedelta(minutes=1))
    host = Host(daemon, lambda: PricedEngine(cost=0.1, answer={"tracks": []}))
    with FakeShell(daemon.relay):
        for routine_id in wake.missed_by(daemon.store, span["id"]):
            host.run_now(routine_id)


def _receipts(daemon: Any, now: datetime) -> str:
    """The year of receipts for the tax return: delivered, with what it came to, and kept as a playbook."""
    import showcase_fixture as made

    from athena import clock as wall
    from athena.develop import history, playbook
    from athena.engine import showcase
    from athena.keys import KeyStore

    space = made._space(daemon, showcase.PAPERTRAIL, made.INTROS[showcase.PAPERTRAIL])
    made.papertrail(daemon, KeyStore(daemon.data_dir), space, now)
    book = playbook.make(
        history.gather(daemon, space, now), playbook_id=wall.mint(playbook.PREFIX), made=wall.now_iso()
    )
    playbook.Playbooks(daemon).save({**book, "title": "A year of receipts, drafted for the return"})
    return space


def _exams(daemon: Any, folder: Path, clock: Any, now: datetime) -> str:
    """A project whose page Athena wrote herself: the example the app keeps (`athena.pages.kept`), its days
    counted from today."""
    import re

    import frame_fixture

    from athena.pages import kept

    case = kept.case()
    moved = now.date() - datetime.fromisoformat(case["day"]).date()
    text = re.sub(
        r"20\d\d-\d\d-\d\d",
        lambda m: (datetime.fromisoformat(m.group(0)) + moved).date().isoformat(),
        json.dumps(case, ensure_ascii=False),
    )
    page = folder / "simulated" / "page"
    page.mkdir(parents=True, exist_ok=True)
    (page / "case.json").write_text(text, encoding="utf-8")
    (page / "page.html").write_text(kept.html(), encoding="utf-8")
    (page / "drawings.json").write_text(json.dumps(kept.drawings()), encoding="utf-8")
    clock.set(now - timedelta(minutes=50))
    space = daemon.spaces.create({"name": EXAMS, "brief": "Simulated. My niece Eva's five exams."})["id"]
    daemon.spaces.set_engine(space, "scripted")
    frame_fixture.lay(daemon, space, page)
    return str(space)


def _lab(daemon: Any) -> str:
    """A design in Think lab, and what the others say to the question that is open in it."""
    import showcase_fixture as made

    from athena.lab import session as lab

    space = made.lighthouse(daemon)
    asked = [ask["id"] for ask in lab.view(daemon, space)["asks"]]
    _consulted(daemon, "lab", [f"{space}:{ask}" for ask in asked[:1]])
    return space


def _consulted(daemon: Any, surface: str, refs: list[str]) -> None:
    """The person had three makers asked; each answers by itself, simulated."""
    from athena.consult import run, seats
    from athena.keys import KeyStore

    for maker in seats.MAKERS:
        seats.set_maker(daemon, KeyStore(daemon.data_dir), maker, {"on": True})
    spawn, run.SPAWN = run.SPAWN, lambda work: work()
    try:
        for ref in refs:
            run.ask(daemon, surface, ref, None)
    finally:
        run.SPAWN = spawn


def _begun(daemon: Any, clock: Any, now: datetime) -> str:
    """A build-up that waits at its first question, and what the others say to that."""
    from showcase_fixture import _drain

    from athena.buildup import golden, session
    from athena.keys import KeyStore

    clock.set(now - timedelta(hours=5))
    keys = KeyStore(daemon.data_dir)
    said = next(path["request"] for path in golden.paths() if path["id"] == "insurance-renewal")
    made = session.start(daemon, keys, said)
    _drain(session.say(daemon, keys, made["id"], {}))
    current = session.view(daemon, session.store(daemon).get(made["id"]))["current"]
    _consulted(daemon, "interview", [f"{made['id']}:{current}"])
    return str(made["id"])


# --- what happens inside them -------------------------------------------------------------------------------

#: What she keeps for the channel.
KEPT = (
    "A song counts only when its creator said yes in writing",
    "Videos go out on Fridays at noon",
    "Moss Arcade writes late at night and answers in the morning",
)


def _site(folder: Path, now: datetime) -> None:
    """The studio's site gets versions to look at. The month's folder of it is no repository on purpose, since
    an agent might be started there; none is started here (`sample_walls.py`)."""
    import shutil

    import many_kit

    at = folder / "simulated" / "studio-site"
    if (at / ".git").is_dir():
        return
    shutil.rmtree(at)
    page = "<!doctype html>\n<title>Low Tide Visuals (simulated)</title>\n<h1>Pictures that move</h1>\n"
    versions = [
        (24, "The first page"),
        (13, "The gallery"),
        (6, "Opens without a connection"),
        (1.5, "Prices"),
    ]
    many_kit._repo(
        at,
        many_kit.Repo(
            {"README.md": "# The studio's site\n\nSimulated.\n", "index.html": page}, versions, by=PERSON
        ),
        now.timestamp(),
    )


#: What an agent from outside left for the next one: its name, the hours ago, its words.
LEFT = (
    ("Claude Code", 30, "The gallery's test failed twice on the old list of pictures. I left it as it is."),
    ("Codex", 7, "The contact form answers a wrong address. A lost connection still says nothing."),
    ("Claude Code", 2, "Two pictures have no description yet: the harbour and the stairs."),
)


def _swarms(daemon: Any, space: str, now: datetime) -> None:
    """Two swarms on the studio's site: one handed its work over last week, one plan waits for a signature."""
    from athena import clock as wall
    from athena.swarm.store import Kept, SwarmTable

    def at(**ago: float) -> str:
        return wall.iso(now - timedelta(**ago))

    def tried(piece: str, agent: str, hours: float) -> dict[str, Any]:
        return {
            "id": f"try_sample_{piece}",
            "agent": agent,
            "status": "passed",
            "started": at(days=6, hours=hours),
            "ended": at(days=6, hours=hours - 0.4),
            "used": {"input_tokens": 61_000, "output_tokens": 5_200},
            "checks": [{"command": "npm test", "ok": True, "tests": True}],
            "review": {
                "verdict": "accept",
                "remarks": "Simulated. It does what the piece asks, and no more.",
            },
            "joined": True,
        }

    def piece(key: str, kind: str, title: str, done: str, area: list[str], *after: str) -> dict[str, Any]:
        out = {"id": f"pc_sample_{key}", "kind": kind, "title": title, "done_when": done, "area": area}
        out |= {"after": [f"pc_sample_{a}" for a in after], "attempts": 1, "chapter": "ch_sample_1"}
        return out | {"status": "waiting", "tries": []}

    done = [
        piece("a", "yardstick", "Tests without a connection", "they fail on the old site", ["tests/away"]),
        piece("b", "build", "The kept pages", "the first page opens without a connection", ["src/kept"], "a"),
        piece("c", "build", "A word when it is away", "it says since when", ["src/away"], "a"),
    ]
    for n, one in enumerate(done):
        one["status"] = "joined"
        one["tries"] = [tried(one["id"], ("codex", "claude_code")[n % 2], 5 - n)]
    plan = [
        piece(
            "d", "yardstick", "Tests for the descriptions", "a photograph without one fails", ["tests/alt"]
        ),
        piece("e", "build", "The gallery's descriptions", "each says what is seen", ["src/gallery"], "d"),
        piece("f", "build", "The first page's descriptions", "each says what is seen", ["src/first"], "d"),
    ]
    limits = {"workers": 2, "tokens_max": 2_000_000, "minutes_max": 120, "tries_max": 9}
    common = {"limits": limits, "devices": [], "test_with": ["npm test -- {files}"], "decisions": []}
    table = SwarmTable(daemon.store)
    table.insert(
        Kept(
            "swm_sample_1",
            space,
            "handed_over",
            at(days=6, hours=7),
            {
                "goal": "goal_sample_done",
                "title": "Let the site open without a connection",
                "pieces": done,
                "chapters": [{"id": "ch_sample_1", "title": "Away", "what": "The first page opens."}],
                **common,
                "rev": 2,
                "signed": at(days=6, hours=6),
                "ended": at(days=6, hours=1),
            },
            {
                "asked": {"title": "Let the site open without a connection", "done_when": "the tests say so"},
                "awake_s": 5400.0,
                "own_tokens": 21_000,
                "tries": {
                    t["id"]: {"spent": 66_200, "counted": True, "share": 0, "outcome": {"status": "passed"}}
                    for p in done
                    for t in p["tries"]
                },
            },
        )
    )
    table.insert(
        Kept(
            "swm_sample_2",
            space,
            "to_sign",
            at(hours=3),
            {
                "goal": "goal_simulated_4",
                "title": "Give every photograph a description",
                "pieces": [{**p, "chapter": "ch_sample_2"} for p in plan],
                "chapters": [
                    {"id": "ch_sample_2", "title": "In words", "what": "Every picture is described."}
                ],
                **common,
                "rev": 1,
            },
            {"asked": {"title": "Give every photograph a description", "done_when": "the tests say so"}},
        )
    )


def _links(daemon: Any, clock: Any, now: datetime, space: str) -> None:
    """Two apps of the person that may ask her something: one is signed, one waits for the signature."""
    clock.set(now - timedelta(days=9))
    link = daemon.links.add(
        daemon, {"label": "Claude Desktop", "tools": ["projects_list", "routines_list", "ask_athena"]}
    )
    daemon.gate.resolve(link["card_id"], "approve")
    clock.set(now - timedelta(hours=6))
    daemon.links.add(daemon, {"label": "The studio's editor", "tools": ["show_report"], "space_ids": [space]})


def _tidied(daemon: Any, space: str, now: datetime) -> None:
    """One night of what she tidied by herself, through her own checks."""
    from athena import clock as wall
    from athena.tidy import ask, part, write

    talk = (
        ("Klára wants the first page before the tenth.", "Before the tenth, noted."),
        ("We stopped sending the price list as a file.", "Then it lives on the page."),
    )
    told = [
        daemon.memory.append_episode(space, f"Person: {words}\nAthena: {reply}")["id"]
        for words, reply in talk
    ]
    standing = ("The price list goes out as a file", "The price list is sent out as a file")
    facts = [daemon.memory.write_fact(space, text)["id"] for text in standing]
    for row in (*told, *facts):
        when = wall.iso(now - timedelta(days=1 if row in told else 9))
        daemon.store.run("UPDATE memory SET created = ? WHERE id = ?", (when, row))
    found = part.take(daemon, "")
    assert found is not None
    found.said = [s for s in found.said if s.id in told]
    found.ids = told
    answer = ask.Answer(
        keep=[(told[0], "Klára wants the first page before the tenth", False)], join=[(facts[0], facts[1])]
    )
    write.apply(daemon, found, answer, now.astimezone().date().isoformat())


def _invited(daemon: Any, ids: dict[str, str]) -> None:
    """An invitation of the person's that nobody used yet, and one that came to them."""
    from athena.app import Daemon
    from athena.people import members, roster, streams

    mine = roster.keys_for(daemon)
    share = streams.share(daemon, ids["Choir bookings"], "Robin")
    members.invite(daemon.store, mine, share, "viewer", 7)
    hers = Daemon.open(None)
    try:
        keys = roster.keys_for(hers)
        space = hers.spaces.create({"name": "Lenka's garden party (simulated)"})["id"]
        sent = members.invite(hers.store, keys, streams.share(hers, space, "Lenka"), "contributor", 7)
        members.import_offer(daemon.store, mine.fingerprint, sent["envelope"])
    finally:
        hers.store.close()


#: What two friends share with the person, each from an Athena of their own: the project, what is in it as
#: (days ago, kind, body), its report as (hours ago, title, parts), and how she read it.
STALLS = ("Lamps by Ida", "Honey, the Marek family", "Old maps", "Wool and mittens", "Bread from Tábor")
SENT: tuple[dict[str, Any], ...] = (
    {
        "from": "Hana",
        "name": "Winter market (simulated)",
        "read": (
            "Work",
            "Five stalls have said yes; the permit for the square is the one thing that holds it up.",
            (("Ask the stalls", "done"), ("The permit", "now"), ("The day itself", "ahead")),
        ),
        "records": (
            *(
                (12 - n, "request", (who, "a table on the square", "done" if n < 3 else "open"))
                for n, who in enumerate(STALLS)
            ),
            # a kind that never leaves its own computer: the part that shows it is left out here, and said
            (5, "item", {"list": "What to bring", "text": "Two long cables"}),
            (11, "commitment", ("Hana", "The town", "the plan of the square", "kept", -6)),
            (8, "commitment", ("Robin", "Hana", "the poster, in two sizes", "open", 4)),
            (3, "commitment", ("The town", "Hana", "the permit for the square", "open", 2)),
            (9, "event", {"title": "The market", "place": "The square"}),
            (4, "note", {"title": "Power", "text": "Two sockets by the church, one by the well."}),
        ),
        "reports": (
            (24 * 9, "Who is coming to the market", ("stalls",)),
            (24 * 3, "What is still missing for the market", ("stalls", "promises", "open")),
            (4, "Can the market open on the day", ("open", "stalls", "promises", "days", "bring")),
        ),
    },
    {
        "from": "Martin",
        "name": "Exhibition in Tábor (simulated)",
        "read": (
            "Work",
            "The room is booked and eleven prints are framed; the captions are not written.",
            (("The room", "done"), ("Captions", "now"), ("Hanging", "ahead")),
        ),
        "records": (
            (15, "commitment", ("Martin", "Robin", "the list of prints", "kept", -10)),
            (6, "commitment", ("Robin", "Martin", "the captions, one line each", "open", 6)),
            (5, "event", {"title": "Hanging the prints", "place": "Tábor"}),
        ),
        "reports": ((30, "How far the exhibition is", ("promises", "days")),),
    },
)
#: The parts a sent report is made of. Every figure in them is worked out from the records.
PARTS: dict[str, dict[str, Any]] = {
    "open": {
        "kind": "stat",
        "title": "Promises still open",
        "span": 4,
        "binding": {"kind": "commitment", "metric": "count", "filter": {"status": "open"}},
        "config": {},
    },
    "promises": {
        "kind": "list",
        "title": "Who promised what",
        "span": 8,
        "binding": {"kind": "commitment"},
        "config": {"fields": ["what", "promised_by", "due"], "limit": 6},
    },
    "stalls": {
        "kind": "pipeline",
        "title": "The stalls",
        "span": 8,
        "config": {
            "stages": [
                {"label": "Asked for a table", "binding": {"kind": "request", "metric": "count"}},
                {
                    "label": "Said yes",
                    "binding": {"kind": "request", "metric": "count", "filter": {"status": "done"}},
                },
            ]
        },
    },
    "bring": {
        "kind": "checklist",
        "title": "What to bring",
        "span": 6,
        "binding": {"kind": "item"},
        "config": {"list": "What to bring"},
    },
    "days": {
        "kind": "list",
        "title": "What is coming",
        "span": 4,
        "binding": {"kind": "event"},
        "config": {"fields": ["title", "starts_at", "place"], "limit": 4},
    },
}


def _sent(daemon: Any, clock: Any, now: datetime) -> None:
    """Two projects other people share with the person, with the reports they were sent. Everything comes the
    way it comes between two computers: sealed, over the people protocol."""
    import people_kit
    from athena.app import Daemon
    from athena.people import roster
    from athena.portfolio import store
    from athena.report import versions
    from athena.turn import execute

    class At(people_kit.Side):
        """A person whose Athena is open already."""

        def __init__(self, name: str, at: Any) -> None:
            self.name, self.daemon, self.keys = name, at, roster.keys_for(at)

    mine = At("Robin", daemon)
    for project in SENT:
        there = Daemon.open(None)
        there.gate.set_executor(lambda card, on=there: execute(on, card))
        theirs = At(project["from"], there)
        try:
            clock.set(now - timedelta(days=16))
            share = people_kit.share(theirs, project["name"])
            people_kit.join(theirs, mine, share)
            for ago, kind, body in project["records"]:
                clock.set(now - timedelta(days=ago))
                if kind == "event":
                    body = body | {"starts_at": f"{now + timedelta(days=9):%Y-%m-%d}", "status": "planned"}
                elif kind == "request":
                    who, what, status = body
                    at = f"{now - timedelta(days=ago):%Y-%m-%dT%H:%M:%SZ}"
                    body = {"asked_by": who, "what": what, "received_at": at, "status": status}
                elif kind == "commitment":
                    by, to, what, status, due = body
                    made = f"{now - timedelta(days=ago):%Y-%m-%dT%H:%M:%SZ}"
                    day = f"{now + timedelta(days=due):%Y-%m-%d}"
                    body = {"promised_by": by, "promised_to": to, "what": what, "made_at": made}
                    body |= {"status": status, "source": "said on the phone", "due": day}
                theirs.put(share, kind, body)
            for ago, title, parts in project["reports"]:
                clock.set(now - timedelta(hours=ago))
                spec = {"v": 1, "vocab": 4, "title": title}
                spec["blocks"] = [{"id": p, **PARTS[p]} for p in parts]
                with there.store.tx() as db:
                    versions.save(db, theirs.space(share), spec, by="athena", saved="composed", made={})  # type: ignore[arg-type]
                people_kit.exchange(mine, theirs, share)
            kind, stand, road = project["read"]
            store.put_reading(
                daemon.store, mine.space(share), kind, stand, [{"text": t, "state": s} for t, s in road]
            )
        finally:
            there.store.close()


#: What a project may cost in a month, and in one turn of hers, in US dollars.
LIMITS = {"The studio's site": (5.0, 0.5), "Eva's exams": (2.0, None)}
#: The project that is near its limit, whatever the month has cost it so far.
NEAR = "Thesis on river towns"


#: The folder of old projects: its name, the first line of what it is, the versions as (days ago, words).
OLD = (
    ("river-maps", "Draws the towns on the Elbe as they were.", ((420, "first map"), (9, "Litoměřice"))),
    ("choir-seating", "Seats the choir so that everybody sees.", ((200, "rows"), (3, "the tenors move"))),
    ("invoice-numbers", "Numbers the studio's invoices.", ((380, "start"), (290, "a new year"))),
    ("paper-planes", "Folds a page into a plane, step by step.", ((900, "the dart"), (610, "Release 1.0"))),
    ("night-train-times", "Which night trains still run.", ((90, "Vienna"), (12, "Zürich"))),
    ("poster-printer", "Prints a poster on many small pages.", ((330, "tiles"), (300, "margins"))),
)


def _old_projects(folder: Path, now: datetime) -> None:
    """A folder with six old projects and two that are no code, for the page that takes many in at once."""
    import many_kit

    many_kit.ME = PERSON
    for name, what, versions in OLD:
        files = {"README.md": f"# {name}\n\nSimulated. {what}\n", "main.py": "x = 1\n"}
        repo = many_kit.Repo(files, [(float(ago), words) for ago, words in versions], by=PERSON)
        many_kit._repo(folder / name, repo, now.timestamp())
    at = (now - timedelta(days=5)).timestamp()
    many_kit._write(folder / "Taxes 2025", {"receipts.md": "# Taxes 2025\n\nSimulated. Handed in.\n"}, at)
    many_kit._write(
        folder / "The lodger", {"chapter 1.md": "# The lodger\n\nSimulated. A man with a hat.\n"}, at
    )


def _looked_over(daemon: Any, folder: Path) -> None:
    """She looked over that folder, and her list waits to be checked."""
    import time

    from athena.many.checklist import Checklist

    held = Checklist(daemon)
    held.look(str(folder))
    for _ in range(600):
        if held.view()["state"] != "looking":
            break
        time.sleep(0.05)
    held.shutdown()


#: How she read the projects the month does not have: its kind, where it stands, its road.
READ = {
    "channel": (
        "Work",
        "Two songs wait for your verdict; Moss Arcade asked what they would get out of it.",
        (("The first three licences", "done"), ("Moss Arcade's yes", "now"), ("Friday's video", "ahead")),
    ),
    "receipts": (
        "Work",
        "The year's receipts are drafted and with the accountant.",
        (("January, checked", "done"), ("February to December", "done"), ("The return", "now")),
    ),
    "exams": (
        "Family",
        "Five exams in four weeks: pharmacology comes first, and two have no plan yet.",
        (("What there is to learn", "done"), ("Pharmacology", "now"), ("Organic chemistry", "ahead")),
    ),
    "papers": (
        "Home",
        "The bank's list is in order; two papers come from the land registry.",
        (("The list", "done"), ("The land registry", "now"), ("Handing them in", "ahead")),
    ),
}


def _read(daemon: Any, which: str, space: str) -> None:
    from athena.portfolio import store

    kind, stand, road = READ[which]
    store.put_reading(daemon.store, space, kind, stand, [{"text": t, "state": s} for t, s in road])


# --- the folder ---------------------------------------------------------------------------------------------


def fill(daemon: Any, folder: Path, now: datetime) -> dict[str, Any]:
    """Writes the whole life into an empty folder, counted back from `now`; answers what it made."""
    import home_fixture
    import home_ledger
    import sample_twins
    import twin_fixture
    from home_fixture import CHOIR, MARK, STUDIO

    from athena.turn import execute

    clock = twin_fixture.Clock()
    with _then(clock):
        clock.set(now - timedelta(minutes=30))
        post = sample_twins.Post(daemon, folder, now)
        daemon.gate.set_executor(lambda card: execute(daemon, card))  # what the app's turns route sets
        ids = home_fixture.fill(daemon, "month", now)
        life = home_fixture.Life(daemon, now)
        daemon.settings.set_person({"name": sample_twins.ME})
        daemon.settings.set_manner({"length": "brief", "warmth": "warm", "challenge": "often"})
        papers = home_fixture._need(
            life, "mortgage-papers", "Papers for the mortgage", life.ago(days=12), keep=True
        )
        dinners = home_fixture._need(life, "dinner-plan", "A week of dinners without fish", life.ago(hours=3))
        channel = _channel(daemon, clock, now)
        clock.set(now - timedelta(days=1))
        paper = _receipts(daemon, now)
        twins = sample_twins.put(daemon, post, clock, now, live=channel, paused=paper, young=ids[CHOIR])
        _talked(daemon, clock, now, channel)
        for text in KEPT:
            daemon.memory.write_fact(channel, text)
        clock.set(now - timedelta(days=4))
        lab = _lab(daemon)
        buildup = _begun(daemon, clock, now)
        exams = _exams(daemon, folder, clock, now)
        _links(daemon, clock, now, ids[STUDIO])
        for label, hours, words in LEFT:
            clock.set(now - timedelta(hours=hours))
            daemon.agents.notes.add(ids[STUDIO], f"agt_sample_{hours}", label, words)
        _swarms(daemon, ids[STUDIO], now)
        clock.set(now - timedelta(minutes=20))
        _tidied(daemon, ids[STUDIO], now)
        _invited(daemon, ids)
        _sent(daemon, clock, now)
        _ours(daemon, clock, now)
        for which, space in (("channel", channel), ("receipts", paper), ("papers", papers), ("exams", exams)):
            _read(daemon, which, space)
    _site(folder, now)
    daemon.store.run("DELETE FROM ledger")  # what the stand-in answered is no part of the life
    home_ledger.put(daemon, "month", now)
    named = {f"{name} {MARK}": space for name, space in ids.items()}
    for name, (month, turn) in LIMITS.items():
        space = exams if f"{name} {MARK}" == EXAMS else ids[name]
        daemon.spend.set_caps(space, {"month_usd": month, "turn_usd": turn})
    spent = daemon.spend.view(ids[NEAR])["spent_usd"]
    daemon.spend.set_caps(ids[NEAR], {"month_usd": max(0.25, math.ceil(spent * 4.4) / 4)})
    # the first five stand where the showcase's stand (stage.mjs): in use, begun, delivered, in use, in use
    spaces = {
        "Music channel (simulated)": channel,
        "A week of dinners without fish (simulated)": dinners,
        "Papertrail (simulated)": paper,
        f"{STUDIO} {MARK}": named.pop(f"{STUDIO} {MARK}"),
        **named,
        "Papers for the mortgage (simulated)": papers,
        EXAMS: exams,
        "Lighthouse keepers (simulated)": lab,
    }
    return {"spaces": spaces, "around": ids, "twins": twins, "buildup": buildup}


def around(daemon: Any, folder: Path, made: dict[str, Any], *, first: bool, quiet: bool = False) -> None:
    """What lives in the process that serves the folder: put there at every start. `quiet`: no tablet asks to
    be let in, whose notice stands over the corner of every page (stage.mjs, for a picture of the page)."""
    import home_around
    import home_setup
    import sample_twins

    from athena import clock as wall
    from athena.standing import night, schedules

    filled = wall.parse_iso(made["filled"])
    assert filled is not None
    if not first:
        sample_twins.signed_in(daemon, sample_twins.Post(daemon, folder, filled))
    home_around.put(
        daemon, "sample_quiet" if quiet else LIFE, made["around"], folder, filled=None if first else filled
    )
    home_setup.serve(daemon)
    # nothing of the sample runs by itself, so nothing keeps the window's app alive once it is closed
    schedules.active = lambda _daemon: []
    night.projects = lambda _daemon: 0


def _agents(daemon: Any, made: dict[str, Any]) -> None:
    """Two agents from outside, connected for four hours, the longest there is. A connection ends with the
    daemon, so each start makes its own; one of them asks to run a call of an app without asking."""
    spaces = made["spaces"]
    daemon.agents.connect(
        daemon, made["around"]["The studio's site"], {"label": "Claude Code", "minutes": 240}
    )
    channel = spaces["Music channel (simulated)"]
    from athena.apps import tools

    gated = [name for name, kind in tools.classes(daemon, channel).items() if kind == "gated"]
    ceiling = {"tools": gated[:1], "max_calls": 5, "minutes": 60}
    daemon.agents.connect(daemon, channel, {"label": "Codex", "minutes": 240, "ceiling": ceiling})


def _open(folder: Path, now: datetime | None) -> tuple[Any, dict[str, Any], bool]:
    """The daemon on the folder, what was made in it, and whether that was just now."""
    from athena import clock as wall
    from athena.app import Daemon

    laid = folder / MADE
    if laid.exists():
        return Daemon.open(folder), json.loads(laid.read_text(encoding="utf-8")), False
    if folder.exists() and any(p.name != sample_walls.LOG for p in folder.iterdir()):
        raise Refused(
            "This folder holds something the sample did not make, or a sample that was not finished. It "
            "fills only a folder of its own: name a new one, or start it fresh (pnpm app:sample fresh)."
        )
    folder.mkdir(parents=True, exist_ok=True)
    when = (now or wall.now()).replace(microsecond=0)
    daemon = Daemon.open(folder)
    made = fill(daemon, folder, when) | {"filled": wall.iso(when)}
    old = folder.with_name(folder.name + "-projects")
    _old_projects(old, when)
    _looked_over(daemon, old)
    return daemon, made, True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n")[0])
    parser.add_argument("data_dir", type=Path, help="a new folder, or one the sample made")
    parser.add_argument("--serve", type=int, metavar="PORT", help="then serve it on this loopback port")
    parser.add_argument("--origin", default="http://localhost:1420", help="the window's origin, for --serve")
    parser.add_argument("--quiet", action="store_true", help="no device asks to be let in, for a picture")
    parser.add_argument("--now", help="fill it as if it were this moment (ISO), for a test")
    args = parser.parse_args(argv)
    folder: Path = args.data_dir.resolve()
    folder.mkdir(parents=True, exist_ok=True)
    sample_walls.close(folder)
    token = secrets.token_urlsafe(24)
    os.environ |= {
        "ATHENA_ENGINE": "scripted",
        "ATHENA_IDENTITY": IDENTITY,
        "ATHENA_TWIN_POLL": "0",
        "ATHENA_TOKEN": token,
        "ATHENA_EXTRA_ORIGINS": args.origin,
    }
    try:
        daemon, made, first = _open(folder, datetime.fromisoformat(args.now) if args.now else None)
    except Refused as e:
        print(str(e), file=sys.stderr)
        return 2
    around(daemon, folder, made, first=first, quiet=args.quiet)
    import sample_providers

    sample_providers.stand_in(daemon)
    if first:
        (folder / MADE).write_text(json.dumps(made, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"life": LIFE, "spaces": made["spaces"]}, ensure_ascii=True), flush=True)
    if args.serve is None:
        daemon.store.close()
        return 0
    from athena import server

    daemon.mcp_url = f"http://127.0.0.1:{args.serve}/mcp"
    _agents(daemon, made)
    print(f"Sample: open {args.origin}/?daemon=http://127.0.0.1:{args.serve}&token={token}", flush=True)
    server.serve(daemon, folder, args.serve)
    return 0


if __name__ == "__main__":
    sys.exit(main())
