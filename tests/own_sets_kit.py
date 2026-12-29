"""Made-up projects for the two rulebooks (`own/rules.py` and `pages/frame/rules.js`): sets of kinds, figures
and lists, and records on days that are easy to get wrong. From one seed always the same."""

from __future__ import annotations

import json
import random
import shutil
import subprocess
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from athena.own import rules

SAME = Path(__file__).resolve().parent / "pages" / "same.mjs"
NODE = shutil.which("node")

#: The end of a month, a leap day and the day after it, the two changes of the clock in Europe and in America,
#: a turn of the year, Easter Monday, Christmas.
TODAY = (
    *("2027-01-31", "2027-02-28", "2028-02-28", "2028-02-29", "2028-03-01", "2027-03-28", "2027-10-31"),
    *("2027-03-14", "2027-11-07", "2026-12-31", "2027-01-01", "2027-03-29", "2027-12-24", "2027-01-11"),
)
RHYTHMS = (
    *("every day", "mon thu", "fri", "sat sun", "every 14 days", "every 2 weeks", "every month", "once"),
    *("every 3 months", "every year", "Every 2 days", "tue", "daily", "Mon, Wednesday"),
)
NAMES = (
    "Åsa",
    "Žofie",
    "Bo",
    "بتول",
    "李",
    "zoe",
    "Zoe",
    "10",
    "9",
    "Ann & Co",
    "\U0001d504nna",
    "\ufb01rst",
    "é",
    "e",
)
STATES = ("open", "yes", "no", "not reached")


def _near(r: random.Random, today: str, back: int = 45, on: int = 45) -> str:
    return (date.fromisoformat(today) + timedelta(days=r.randint(-back, on))).isoformat()


def _maybe(r: random.Random, fields: dict[str, Any], some: float = 0.75) -> dict[str, Any]:
    return {k: v for k, v in fields.items() if r.random() < some}


KINDS: list[dict[str, Any]] = [
    {
        "key": "place",
        "title": "name",
        "fields": [
            {"key": "name", "type": "words"},
            {"key": "road", "type": "number"},
            {"key": "opens", "type": "day"},
            {"key": "often", "type": "rhythm"},
        ],
    },
    {
        "key": "visit",
        "title": "who",
        "fields": [
            {"key": "who", "type": "words"},
            {"key": "where", "type": "link", "kind": "place"},
            {"key": "also", "type": "links", "kind": "place"},
            {
                "key": "often",
                "type": "rhythm",
                "last": "done",
                "next": "set",
                "until": "end",
                "begins": "first",
                "paused": "away",
            },
            {"key": "free", "type": "rhythm", "next": "set", "begins": "first"},
            {"key": "done", "type": "day"},
            {"key": "set", "type": "day"},
            {"key": "end", "type": "day"},
            {"key": "first", "type": "day"},
            {"key": "away", "type": "yes_no"},
            {"key": "at", "type": "time"},
            {"key": "costs", "type": "money"},
        ],
    },
    {
        "key": "turn",
        "title": "who",
        "passed": {"day": "day", "asks": "Was {title} there?", "field": "state"},
        "fields": [
            {"key": "who", "type": "words"},
            {"key": "day", "type": "day"},
            {"key": "state", "type": "choice", "choices": list(STATES), "start": "open"},
            {"key": "hours", "type": "number"},
            {"key": "price", "type": "money"},
            {"key": "place", "type": "link", "kind": "place"},
            {"key": "said_yes", "type": "yes_no"},
        ],
    },
]
VALUES: list[dict[str, Any]] = [
    {"key": "limit", "type": "number"},
    {"key": "end", "type": "day"},
    {"key": "joined", "type": "number"},
    {"key": "paid", "type": "money"},
    {"key": "weeks", "type": "number"},
    {"key": "untold", "type": "number"},
]


def _condition(r: random.Random, kind: str, today: str) -> dict[str, Any]:
    day = lambda: r.choice(["today", "tomorrow", "day", {"value": "end"}, _near(r, today)])  # noqa: E731
    dated = {
        "visit": ["done", "set", "often", "free", "where.opens"],
        "turn": ["day", "place.opens", "place.often"],
    }
    beats = {"visit": ["often", "free", "where.often"], "turn": ["place.often"], "place": ["often"]}
    days = dated.get(kind, ["opens", "often"])
    any_day = r.choice(days)
    # the first filled of two of one type: a day moved, else the day it was; a price, else the hours
    either = {
        "place": ["name", "name"],
        "visit": r.choice([["set", "done"], ["done", "set", "where.opens"], ["end", "set"]]),
        "turn": r.choice([["day", "place.opens"], ["place.opens", "day"]]),
    }[kind]
    fields = {
        "place": ["name", "road"],
        "visit": ["who", "where", "also", "at", "costs", "away", "where.road", "key"],
        "turn": ["who", "state", "hours", "said_yes", "turn.place", "place.name"],
    }[kind]
    numbers = {"place": "road", "visit": "costs", "turn": "hours"}[kind]
    made = [
        lambda: {"field": any_day, r.choice(["before", "after"]): day()},
        lambda: {"field": any_day, "within_days": r.choice([1, 7, 14, 30, 0, -1, -7, -30])},
        lambda: {"field": r.choice(beats[kind]), "falls_on": day()},
        lambda: {"field": any_day, "on": r.choice(["free_days", "fridays"])},
        lambda: {"field": r.choice([*fields, any_day]), "filled": r.random() < 0.5},
        lambda: {"field": numbers, r.choice(["over", "under"]): r.choice([0, 2, 2.5, 40])},
        lambda: {
            "field": numbers,
            r.choice(["over", "under"]): {"value": r.choice(["limit", "untold", "paid"])},
        },
        lambda: {"field": any_day, r.choice(["before", "after"]): {"field": r.choice(days)}},
        lambda: {
            "field": either if kind != "place" else "opens",
            r.choice(["before", "after"]): r.choice(
                [day(), {"field": either if kind != "place" else "often"}]
            ),
        },
        lambda: {"field": either, **r.choice([{"filled": True}, {"filled": False}, {"is": "Bo"}])},
        lambda: {"field": either if kind != "place" else "opens", "within_days": r.choice([1, 7, -7])},
        lambda: {"field": either if kind != "place" else "opens", "on": "free_days"},
        lambda: {
            "field": r.choice(fields),
            r.choice(["is", "is_not"]): r.choice(
                [True, False, "yes", ["open", "yes"], "Bo", "p1", 2, "2", ""]
            ),
        },
    ]
    if r.random() < 0.15:
        return {"any": [_condition(r, kind, today) for _ in range(r.randint(1, 3))]}
    return r.choice(made)()


def _where(r: random.Random, kind: str, today: str) -> dict[str, Any]:
    n = r.choice([0, 0, 1, 1, 2, 3])
    return {"where": [_condition(r, kind, today) for _ in range(n)]} if n else {}


def _rule(r: random.Random, today: str, named: list[str], depth: int = 0) -> Any:
    kind = r.choice(["place", "visit", "turn"])
    each = {"visit": ["where", "also"], "turn": ["place", "turn.place"]}.get(kind)
    grouped = {"each": r.choice(each)} if each and r.random() < 0.3 else {}
    since = r.choice(
        [
            {"count": "turn", "where": [{"field": "state", "is": "yes"}]},
            {"count": "turn", "where": [{"field": "state", "is_not": ["no", "open"]}]},
            {"sum": "turn", "of": ["price"], "on": "day"},
            {"sum": "turn", "of": ["hours", "price"], "where": [{"field": "state", "is": "yes"}]},
            {"count": "visit", "on": "done"},
        ]
    )
    of = {"place": ["road"], "visit": ["costs", "where.road"], "turn": ["hours", "price", "place.road"]}[kind]
    picked = {
        "place": ["road", "opens", "name"],
        "visit": ["done", "costs", "often"],
        "turn": ["day", "who", "price"],
    }
    heads = [
        lambda: {"count": kind, **_where(r, kind, today), **grouped},
        lambda: {"sum": kind, "of": r.sample(of, r.randint(1, len(of))), **_where(r, kind, today), **grouped},
        lambda: {
            "pick": r.choice(["least", "most"]),
            "from": kind,
            "of": r.choice(picked[kind]),
            **({"take": r.choice(picked[kind])} if r.random() < 0.5 else {}),
            **_where(r, kind, today),
            **grouped,
        },
        lambda: {"value": r.choice(["limit", "end", "untold"])},
        lambda: {"own": r.choice(["visit.often", "visit.where.road", "turn.hours", "place.key", "turn.day"])},
        lambda: {"told": r.choice(["joined", "paid", "untold"]), "since": since},
        lambda: {"list": r.choice(["round", "free_days", "fridays", "late"])},
        lambda: {"first": r.choice(["free_days", "fridays"])},
        lambda: {
            "falls": r.choice(["visit.often", "visit.free", "place.often"]),
            "within_days": r.choice([1, 7, 30, 60]),
        },
        lambda: {"days_to": r.choice([{"value": "end"}, {"own": "visit.often"}, {"first": "fridays"}])},
        lambda: {
            "later": r.choice([{"value": "end"}, {"own": "turn.day"}]),
            "by": r.choice([1, 6, -3, 0.5, 900_000, {"value": "weeks"}, {"value": "untold"}]),
            "unit": r.choice(["days", "weeks", "months"]),
        },
        lambda: {"none": "nobody can know it"},
    ]
    if depth < 2 and r.random() < 0.35:
        parts = [
            r.choice([r.randint(0, 9), 0.1, *named[-3:], _rule(r, today, named, depth + 1)])
            for _ in range(r.randint(1, 3))
        ]
        rounded = {"round": r.choice(["up", "down", "nearest"])} if r.random() < 0.5 else {}
        return {r.choice(["plus", "minus", "times", "divide"]): parts, **rounded}
    return r.choice(heads)()


#: What a rule says when it was written badly: each has to be told in the same words by both.
BROKEN: tuple[Any, ...] = (
    {"count": "nobody"},
    {"sum": "turn", "of": ["hour"]},
    {"count": "turn", "where": [{"field": "hours", "over": {"value": "end"}}]},
    {"count": "turn", "where": [{"field": "hours", "over": {"value": "nothing"}}]},
    {"count": "turn", "where": [{"field": "day", "within_days": {"value": "limit"}}]},
    {"count": "turn", "where": [{"field": "day", "after": {"field": "hours"}}]},
    {"count": "turn", "where": [{"field": "who", "before": {"field": "day"}}]},
    {"count": "turn", "where": [{"field": "day", "after": {"field": "nothing"}}]},
    {"count": "turn", "where": [{"field": ["day", "who"], "filled": True}]},
    {"count": "turn", "where": [{"field": ["day"], "before": "today"}]},
    {"count": "visit", "where": [{"field": ["often", "free"], "before": "today"}]},
    {"count": "turn", "where": {"field": "hours", "over": 1}},
    {"count": "turn", "where": [{"field": "day", "before": "soon"}]},
    {"count": "turn", "where": [{"field": "day"}]},
    {"count": "turn", "where": [{"field": "who", "falls_on": "today"}]},
    {"count": "turn", "each": "who"},
    {"plus": []},
    {"plus": [{"own": "turn.hours"}, {"own": "visit.costs"}]},
    {"list": "nothing"},
    {"first": "round"},
    {"later": {"value": "end"}, "by": 2, "unit": "years"},
    {"later": {"value": "end"}, "by": "limit"},
    {"told": "joined", "since": {"list": "round"}},
    {"divided": [1, 2]},
    {"count": "turn", "where": [{"field": "day", "before": {"figure": "f0"}}]},
    None,
    "f0",
)


def _was(r: random.Random, today: str, fields: dict[str, Any], turn: int) -> list[dict[str, Any]]:
    out = []
    for n in range(r.choice([0, 0, 1, 2, 3])):
        before = {
            **fields,
            "state": r.choice(STATES),
            "hours": r.randint(0, 9),
            "done": _near(r, today, 40, 0),
        }
        out.append(
            {"day": _near(r, today, 30, 0), "turn": max(0, turn - 9 + 3 * n), "fields": _maybe(r, before)}
        )
    return sorted(out, key=lambda w: (w["day"], w["turn"]))


def _records(r: random.Random, today: str, homes: int, visits: int, turns: int) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []

    def put(kind: str, key: str, fields: dict[str, Any], was: bool = False) -> None:
        turn = r.randint(0, 9)
        one = {
            "kind": kind,
            "key": key,
            **fields,
            "source": {"from": "person", "day": _near(r, today, 20, 0)},
        }
        one["source"]["turn"] = turn
        if r.random() < 0.2:
            one["assumed"] = True
        if r.random() < 0.1:
            one["asked"] = _near(r, today)
        if was and (held := _was(r, today, fields, turn)):
            one["was"] = held
        # what is still Athena's alone; its own dice, so that the projects made before stay as they were
        dice = random.Random(f"{today} {kind} {key} {fields}")
        if dice.random() < 0.3 and (hers := dice.sample(list(fields), dice.randint(0, len(fields)))):
            one["source"]["hers"] = hers
        out.append(one)

    told = {
        "limit": r.choice([0, 12, 2.5]),
        "end": _near(r, today, 5, 400),
        "joined": 37,
        "paid": 1150.5,
        "weeks": 6,
    }
    for key, value in _maybe(r, told, 0.85).items():
        put("value", key, {"value": value})
    places = [f"p{n}" for n in range(homes)]
    for key in places:
        name = {"name": r.choice(NAMES), "road": r.choice([1, 2, 10, 1.5]), "opens": _near(r, today)}
        put("place", key, _maybe(r, {**name, "often": r.choice(RHYTHMS)}))
    to = [*places, "gone", "Bo"]
    for n in range(visits):
        some = {
            "who": r.choice(NAMES),
            "where": r.choice(to),
            "also": r.sample(to, r.randint(0, len(to))),
            "often": r.choice(RHYTHMS),
            "free": r.choice(RHYTHMS),
            "done": _near(r, today, 60, 0),
            "first": _near(r, today, 40, 25),
            "end": _near(r, today, 20, 60),
            "at": r.choice(["7:30", "09:00", "18:15"]),
            "costs": r.choice([3, 0.1, 0.2, 19.99, 0]),
        }
        rare = _maybe(r, {"set": _near(r, today, 10, 20), "away": r.choice([True, False, "yes", "no"])}, 0.3)
        put("visit", f"v{n}", {**_maybe(r, some, 0.6), **rare}, was=True)
    for n in range(turns):
        some = {
            "who": r.choice(NAMES),
            "day": _near(r, today, 20, 30),
            "state": r.choice(STATES),
            "hours": r.choice([0, 1, 2.5, 8]),
            "price": r.choice([40, 0.07, 1e-7, 12345678.9]),
            "place": r.choice(to),
            "said_yes": r.random() < 0.5,
        }
        put("turn", f"t{n}", _maybe(r, some), was=True)
    r.shuffle(out)
    return out


def made(seed: int) -> dict[str, Any]:
    """One project: `stand`, `records` and `today`, as a kept case has them."""
    r = random.Random(seed)
    today = r.choice(TODAY)
    lists: list[dict[str, Any]] = [
        {
            "key": "free_days",
            "days": "every day",
            "within_days": r.choice([7, 14]),
            "unless": [
                {"on": "visit.often"},
                {"on": "turn.day", "where": [{"field": "said_yes", "is": True}]},
            ],
        },
        {
            "key": "fridays",
            "days": r.choice(["fri", "sat sun"]),
            "within_days": 28,
            "unless": [{"on": "turn.day"}],
        },
        {
            "key": "round",
            "kind": "visit",
            "where": [{"field": "often", "falls_on": "day"}],
            "order": ["where.road", "at", {"by": "who", "down": True}],
        },
        {
            "key": "late",
            "kind": "visit",
            "where": [{"field": "often", "before": "today"}],
            "order": ["often"],
        },
        {
            "key": "turns",
            "kind": "turn",
            **_where(r, "turn", today),
            "order": r.choice(
                [
                    [{"by": "state", "first": ["yes", "no"]}, {"by": "price", "down": True}],
                    [{"by": "state"}, "day"],
                    ["place.name", "hours"],
                    [{"by": ["place.opens", "day"]}, {"by": ["who", "place.name"], "down": True}],
                    "who",
                ]
            ),
        },
    ]
    figures: list[dict[str, Any]] = []
    for n in range(r.randint(4, 14)):
        rule = r.choice(BROKEN) if r.random() < 0.06 else _rule(r, today, [f["key"] for f in figures])
        figures.append({"key": f"f{n}", "rule": rule})
    sizes = (r.randint(0, 4), r.randint(0, 9), r.randint(0, 12))
    stand = {"kinds": KINDS, "values": VALUES, "figures": figures, "lists": lists}
    return {"stand": stand, "records": _records(r, today, *sizes), "today": today}


def told_by_python(case: dict[str, Any]) -> str:
    """All both rulebooks say of a case, as one line of JSON."""
    own, records, today = case["stand"], case["records"], case["today"]
    tomorrow = rules.iso((rules.day0(today) or 0) + 1)
    out: dict[str, Any] = {
        "figures": list(rules.figures(own, records, today).values()),
        "lists": {},
        "passed": rules.passed(own, records, today),
        "losses": rules.losses(own, records),
        "stands": {},
    }
    states = {"known": "{n}", "zero": "none", "under": "{n} too many", "unknown": "nobody knows"}
    out["worded"] = [rules.worded(states, f.get("value")) for f in out["figures"]]
    for x in own.get("lists") or []:
        for day in (None, tomorrow):
            try:
                held = rules.shown(own, records, today, x["key"], day)
                said: Any = [d if isinstance(d, str) else f"{d['kind']}:{d['key']}" for d in held]
            except rules.Unread as e:
                said = str(e)
            out["lists"][f"{x['key']} {day or ''}"] = said
    until = rules.iso((rules.day0(today) or 0) + 40)
    for k in own["kinds"]:
        for f in (f for f in k["fields"] if f["type"] == "rhythm"):
            for r in (r for r in records if r["kind"] == k.get("key")):
                falls = rules.days(f, r, today, until, today)
                out["stands"][f"{r['key']}.{f['key']}"] = [rules.stands(f, r, today), falls]
    return rules.json_text(out)


def told_by_javascript(cases: list[dict[str, Any]], folder: Path) -> list[str]:
    """The same of every case, by the page's own file under node, in a time zone that changes its clock."""
    assert NODE is not None
    file = folder / "cases.json"
    file.write_text(json.dumps(cases), encoding="utf-8")
    done = subprocess.run(
        [NODE, str(SAME), str(file)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=300,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    return done.stdout.splitlines()
