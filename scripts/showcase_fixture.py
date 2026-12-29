"""Seed the showcase (ADR 0098): the prototype's five projects through the daemon's own code, labelled
simulated, on a data folder of their own.

- Relay (simulated), in Use: golden path 1 built up and signed; its release forecast is the prototype's
  simulation of the release, each simulated schedule a reading; the CI, beta, tracker and runbook
  signals as fourteen days of readings; the streams' gates as promises; the sync work as open issues;
  Mara's mail and what she asked; two promises waiting for a signature; two days of what she tidied in
  her memory by herself.
- Eldervale (simulated), in its build-up: golden path 2 read and waiting at its first question, the pick
  intake drawing Noor's three frames, which the project holds as files.
- Papertrail (simulated), delivered: golden path 3 signed three weeks back, its three signed cards run
  with their receipts, a year of drafted scans month by month, the reader's confidence on the scans the
  person checked and the wrong amounts caught; Develop has an outcome with receipts.
- Forma (simulated), in Use: golden path 4 signed; five applications, the panel's notes, the questions
  that would close a gap, some past the date promised; invitations waiting for a signature. Athena maps
  evidence and never scores or ranks a person.
- Vinohrady (simulated), in Use: golden path 5 signed; asking prices and days listed of twelve example
  listings nearby, the papers for the listing, two photos, and a booking waiting for a signature.

Beside the five, a design in Think lab (ADR 0101), Lighthouse keepers (simulated): the invented game the
window's tests use, answered into six areas under one sentence, with two drafts and a question waiting.

Each project's report is arranged by the scripted engine's showcase play (athena.engine.showcase), as a
model would arrange it, through the same door; the engine is the scripted one, chosen in Settings and as
each project's own. Every person, place, scan and figure is invented, and every name says simulated.

The daemon stamps what it keeps with the time it keeps it. The showcase's past (Papertrail made weeks
ago, its batches run on two days) is dated by `_dated`, which moves only the times of rows this seed made.
Times are counted from the moment Relay was first made, so a second run on the same folder finds every
project, build-up, card, report and record it made and changes nothing.

A folder that holds a project the showcase did not make is refused: the showcase never mixes with a
person's own data.

    uv run python scripts/showcase_fixture.py <data_dir>             # prints {"projects": {name: id}}
    uv run python scripts/showcase_fixture.py <data_dir> --serve 8790 --origin http://localhost:1435
        # then serves the folder on loopback and prints the browser address for a walk
"""

from __future__ import annotations

import argparse
import json
import os
import secrets
import shutil
import sys
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from athena import engine as engine_mod
from athena.app import Daemon
from athena.buildup import golden, session
from athena.contracts import RecordKind
from athena.engine import showcase
from athena.keys import KeyStore
from athena.report import compose
from athena.settings import ACTIVE_SPACE_KEY, ENGINE_KEY
from athena.tidy import ask as tidy_ask
from athena.tidy import part as tidy_part
from athena.tidy import write as tidy_write
from athena.turn import execute

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "docs/concepts/universal-ui/assets"
BRIEF_MAX = 2000


def _iso(t: datetime) -> str:
    return t.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def _day(t: datetime) -> str:
    return t.date().isoformat()


def _workdays(start: datetime, n: int) -> datetime:
    """`n` working days after `start` (the prototype's addWorkdays)."""
    d = start
    while n > 0:
        d += timedelta(days=1)
        if d.weekday() < 5:
            n -= 1
    return d


# ---------- the folder ----------


class Refused(Exception):
    """The folder holds a person's own projects."""


def _check(daemon: Daemon) -> None:
    other = [s["name"] for s in daemon.spaces.list() if s["name"] not in (*showcase.NAMES, LAB)]
    if other:
        raise Refused(
            f"This folder holds {len(other)} project(s) the showcase did not make; it seeds only an empty "
            "folder or its own. Start the showcase on a fresh folder."
        )


def _space(daemon: Daemon, name: str, intro: str) -> str:
    """The project, made once; its hue is the prototype's accent, set again on a folder seeded before."""
    hue = HUES[name]
    for s in daemon.spaces.list():
        if s["name"] == name:
            if s["hue"] != hue:
                daemon.spaces.update(s["id"], {"hue": hue})
            return s["id"]
    space = daemon.spaces.create({"name": name, "brief": f"{showcase.MARK} {intro}", "hue": hue})["id"]
    daemon.spaces.set_engine(space, "scripted")
    return space


def _briefed(daemon: Daemon, space: str, intro: str) -> None:
    """The showcase mark and the project's introduction before the brief its signature wrote."""
    brief = daemon.spaces.get(space)["brief"]
    if brief.startswith(showcase.MARK):
        return
    daemon.spaces.update(space, {"brief": f"{showcase.MARK} {intro}\n\n{brief}"[:BRIEF_MAX]})


def _kinds(daemon: Daemon, space: str, *more: RecordKind) -> None:
    kept = daemon.records.kinds(space)
    daemon.records.set_kinds(space, {"kinds": [*kept, *(k for k in more if k not in kept)]})


def _drain(events: Iterator[dict[str, Any]]) -> None:
    for e in events:
        if e.get("type") == "error":
            raise RuntimeError(f"the build-up stopped: {e.get('reason')}")


def _built(daemon: Daemon, keys: KeyStore, space: str, n: int) -> None:
    """Golden path `n` built up for the project and signed, unless it was."""
    if session.store(daemon).workspace(space) is not None:
        return
    path = golden.paths()[n - 1]
    made = session.start(daemon, keys, path["request"], grows=space)
    _drain(session.say(daemon, keys, made["id"], {}))
    kept = session.decide_rest(daemon, made["id"])
    session.sign(daemon, keys, made["id"], kept["rev"])


def _asking(daemon: Daemon, keys: KeyStore, space: str, n: int) -> None:
    """Golden path `n` read for the project and waiting at its first question, unless one is open."""
    if any(b.get("grows") == space for b in session.store(daemon).open()):
        return
    made = session.start(daemon, keys, golden.paths()[n - 1]["request"], grows=space)
    _drain(session.say(daemon, keys, made["id"], {}))


def _arranged(daemon: Daemon, keys: KeyStore, space: str) -> None:
    """The report arranged once by the project's own engine, the scripted one, as its play has it."""
    if compose._stored(daemon, space) is not None:
        return
    compose.compose(daemon, engine_mod.for_daemon(daemon, keys, space_id=space), space)


def _filed(daemon: Daemon, space: str, label: str, kind: RecordKind, key: str, body: dict[str, Any]) -> str:
    """A keep that waits for the person's signature, filed once."""
    for card in daemon.gate.list():
        if card["space_id"] == space and card["label"] == label:
            return card["id"]
    return daemon.gate.file(space, "record_put", {"kind": kind, "key": key, "body": body}, label)["id"]


def _signed(daemon: Daemon, space: str, label: str, kind: RecordKind, key: str, body: dict[str, Any]) -> str:
    """A keep signed and run, with its receipt, once."""
    card_id = _filed(daemon, space, label, kind, key, body)
    if daemon.gate.get(card_id)["state"] == "waiting":
        daemon.gate.resolve(card_id, "approve")
    return card_id


def _file(daemon: Daemon, space: str, source: Path, name: str, caption: str) -> str:
    """One of the prototype's painted images kept as the project's file and as a file record, with the
    words a gallery shows under it."""
    copy = daemon.files.incoming(space) / name
    shutil.copyfile(source, copy)
    item = daemon.files.ingest(space, copy, name, "person")
    daemon.records.put(space, "file", {"file_id": item["id"], "caption": caption}, "person")
    return item["id"]


def _dated(daemon: Daemon, table: str, row: str, when: datetime, *columns: str) -> None:
    """Moves the times of one row this seed made to the showcase's past (the daemon stamps now)."""
    assert table in ("spaces", "cards", "receipts", "records", "memory")  # constants, never words from outside
    sets = ", ".join(f"{c} = ?" for c in columns)
    daemon.store.run(f"UPDATE {table} SET {sets} WHERE id = ?", (*([_iso(when)] * len(columns)), row))


# ---------- Relay: the prototype's release simulation ----------


@dataclass(frozen=True)
class Stream:
    id: str
    name: str
    owner: str
    remaining: int
    gated: int
    deps: tuple[str, ...]
    history: tuple[int, ...]
    gate: str
    note: str


STREAMS = (
    Stream(
        "platform",
        "Platform",
        "I. Hart",
        0,
        0,
        (),
        (6, 5, 7, 6, 5, 6, 4, 5),
        "Reproducible builds",
        "Signed artifacts match across two clean builds.",
    ),
    Stream(
        "identity",
        "Identity",
        "S. Ito",
        0,
        0,
        ("platform",),
        (5, 4, 6, 5, 6, 5, 5, 4),
        "Session controls",
        "Expired tokens rejected in all 120 replay cases.",
    ),
    Stream(
        "sync",
        "Sync engine",
        "M. Cole",
        10,
        0,
        ("identity",),
        (9, 6, 10, 4, 8, 9, 3, 7),
        "Conflict recovery",
        "2 of 120 offline merges lost the newer edit, both after a reconnect during replay.",
    ),
    Stream(
        "storage",
        "Storage",
        "L. Diaz",
        6,
        0,
        ("platform",),
        (6, 7, 4, 8, 6, 7, 5, 5),
        "Restore drill",
        "The 42 GB restore took 37 minutes. The launch objective is 30.",
    ),
    Stream(
        "desktop",
        "Desktop",
        "A. Rao",
        7,
        3,
        ("sync",),
        (7, 8, 6, 9, 7, 5, 8, 6),
        "Offline edits",
        "Automatic retries stay off until conflict recovery passes.",
    ),
    Stream(
        "mobile",
        "Mobile",
        "J. Park",
        9,
        4,
        ("sync",),
        (6, 5, 7, 4, 6, 7, 4, 6),
        "Device handoff",
        "Handoff needs a clean outbox after the laptop returns online.",
    ),
    Stream(
        "observability",
        "Observability",
        "N. Bell",
        4,
        2,
        ("storage",),
        (4, 5, 3, 6, 4, 5, 4, 3),
        "Paging rehearsal",
        "A simulated outage reached the secondary responder after 11 minutes. Goal: under 5.",
    ),
    Stream(
        "rollout",
        "Rollout",
        "E. Fox",
        5,
        3,
        ("desktop", "mobile", "observability"),
        (5, 6, 6, 4, 5, 6, 4, 5),
        "Go-live review",
        "Needs desktop, mobile and alerting sign-off before the first canary.",
    ),
)
TARGET_WORKDAYS = 16  # the prototype's Wed 24 Feb to Thu 18 Mar
TRIALS = 2000


def _mulberry(seed: int) -> Callable[[], float]:
    """The prototype's generator (mulberry32), bit for bit, so the runs are its runs."""
    a = seed & 0xFFFFFFFF

    def imul(x: int, y: int) -> int:
        return (x * y) & 0xFFFFFFFF

    def r() -> float:
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), a | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return r


@dataclass(frozen=True)
class Forecast:
    ship: list[int]  # each run's ship day, in working days from today
    median: dict[str, int]  # each stream's median finish, in working days
    chance: float  # the share of runs that ship by the target


def simulate(trials: int = TRIALS, seed: int = 7) -> Forecast:
    """The prototype's Monte Carlo over working days (shared/data-relay.js `simulate`, no lever on): each
    day every unblocked stream burns a sample of its weekly pace over five; new scope comes with
    probability 0.3 per stream per week; the release is the day after rollout's work is done."""
    r = _mulberry(seed)
    creep = 0.3
    finish: dict[str, list[int]] = {s.id: [] for s in STREAMS}
    ship: list[int] = []
    for _ in range(trials):
        left = {s.id: float(max(0, s.remaining)) for s in STREAMS}
        fin = {s.id: 0 for s in STREAMS if left[s.id] <= 0}
        day = 0
        while len(fin) < len(STREAMS) and day < 120:
            day += 1
            for s in STREAMS:
                if s.id in fin:
                    continue
                deps_done = all(d in fin and fin[d] < day for d in s.deps)
                free = left[s.id] - max(0, s.gated)
                if not deps_done and free <= 0:
                    continue
                rate = s.history[int(r() * len(s.history))] / 5
                burn = rate * (0.75 + r() * 0.5)
                if not deps_done:
                    burn = min(burn, free)
                left[s.id] -= burn
                if day % 5 == 0 and r() < creep:
                    left[s.id] += 1 + int(r() * 3)
                if left[s.id] <= 0.001:
                    fin[s.id] = day
        for s in STREAMS:
            finish[s.id].append(fin.get(s.id, 120))
        ship.append(finish["rollout"][-1] + 1)
    median = {k: sorted(v)[trials // 2] for k, v in finish.items()}
    return Forecast(ship, median, sum(1 for d in ship if d <= TARGET_WORKDAYS) / trials)


SIGNALS = (
    ("flaky_test_rate", "percent", (1.2, 1.1, 1.4, 1.3, 1.6, 1.9, 2.0, 2.2, 2.1, 2.6, 2.8, 2.7, 3.0, 3.1)),
    (
        "crash_free_sessions",
        "percent",
        (99.62, 99.58, 99.55, 99.6, 99.41, 99.38, 99.35, 99.4, 99.29, 99.33, 99.3, 99.27, 99.31, 99.31),
    ),
    ("open_blocking_bugs", "count", (12, 12, 11, 13, 12, 10, 10, 9, 9, 8, 9, 8, 7, 7)),
    ("restore_drill_minutes", "minutes", (52, 52, 48, 48, 44, 44, 44, 41, 41, 41, 39, 39, 37, 37)),
    ("second_responder_minutes", "minutes", (18, 18, 18, 16, 16, 14, 14, 14, 13, 13, 12, 12, 11, 11)),
)
ISSUES = (
    ("R-428", "Replay interrupted merges", 3, True),
    ("R-431", "Resolve duplicate writes", 2, False),
    ("R-433", "Conflict UI contract", 3, False),
    ("R-436", "Merge fixtures at scale", 2, False),
)
MARA = "Mara Okafor (simulated)"
LEVERS = (  # (id, the change, its owner, what it costs), shared/data-relay.js
    (
        "descope",
        "Move conflict-resolution UI to the next version",
        "A. Rao",
        "Until then a conflict shows a plain keep-both-copies prompt.",
    ),
    ("lend", "Lend L. Diaz to Sync for two weeks", "L. Diaz", "The restore drill meets its goal later."),
    ("mobile-beta", "Ship mobile as a read-only beta", "J. Park", "Approvals from the phone come later."),
    ("canary", "Start a small canary a week early", "E. Fox", "Support is on call that weekend."),
    ("freeze", "Freeze new scope until release", "You", "Three requests wait, Mara's CSV export among them."),
)
AGENTS = (  # (id, role, engine, task, status, its last line), shared/data-relay.js
    (
        "worker",
        "Coding worker",
        "Codex · sandboxed worktree",
        "R-428 Replay interrupted merges",
        "open",
        "14 of 16 tests pass. Two reconnect cases still fail; retrying with the outbox drained first.",
    ),
    (
        "review",
        "Independent review",
        "Claude · read-only",
        "Review the worker's patch in a clean checkout",
        "open",
        "Starts when the worker's tests pass. Runs the suite again from scratch.",
    ),
    (
        "triage",
        "CI triage",
        "On device",
        "Group the flaky failures by cause",
        "kept",
        "14 failures, 2 causes: reconnect during replay (11), clock skew in one fixture (3).",
    ),
)


def relay(daemon: Daemon, keys: KeyStore, space: str, t0: datetime) -> None:
    put = daemon.records.put
    _built(daemon, keys, space, 1)
    _briefed(
        daemon,
        space,
        "Will the release ship by the target date? Tracker, CI, beta and runbooks are simulated.",
    )
    _kinds(daemon, space, "stat", "thread", "request", "commitment")
    tracker: Any = {"kind": "app", "ref": "tracker-simulated"}
    for metric, unit, series in SIGNALS:
        for d, value in enumerate(series):
            when = _iso(t0 - timedelta(days=len(series) - 1 - d))
            put(
                space,
                "stat",
                {"metric": metric, "value": value, "unit": unit, "measured_at": when},
                "routine",
                tracker,
            )
    forecast = simulate()
    for i, day in enumerate(forecast.ship):  # each simulated schedule, read one second apart
        when = _iso(t0 - timedelta(seconds=len(forecast.ship) - i))
        put(
            space, "stat", {"metric": "ship_day", "value": day, "unit": "days", "measured_at": when}, "athena"
        )
    put(
        space,
        "stat",
        {
            "metric": "on_time_chance",
            "value": round(forecast.chance * 100, 1),
            "unit": "percent",
            "measured_at": _iso(t0),
        },
        "athena",
    )
    for s in STREAMS:  # each stream's gate, and the gates it waits on: the critical path's graph
        body: dict[str, Any] = {
            "key": f"gate-{s.id}",
            "promised_by": f"{s.owner} (simulated)",
            "promised_to": "The release",
            "what": s.name,
            "made_at": _iso(t0 - timedelta(days=40)),
            "status": "kept" if s.remaining == 0 else "open",
            "source": "Release plan (simulated)",
            "note": f"{s.gate}: {s.note}",
        }
        if s.deps:
            body["after"] = [f"gate-{d}" for d in s.deps]
        if s.remaining:
            body["due"] = _day(_workdays(t0, forecast.median[s.id]))
        put(space, "commitment", body, "person", tracker)
    for key, label, owner, cost in LEVERS:  # proposed to the leads; what each changes is in its note
        put(
            space,
            "request",
            {
                "key": f"lever-{key}",
                "asked_by": showcase.LEVERS,
                "what": label,
                "received_at": _iso(t0 - timedelta(hours=1)),
                "status": "open",
                "note": f"{owner} (simulated) · {cost}",
            },
            "athena",
        )
    for key, role, engine, task, status, line in AGENTS:
        put(
            space,
            "commitment",
            {
                "key": f"agent-{key}",
                "promised_by": f"{role} (simulated)",
                "promised_to": "You",
                "what": task,
                "made_at": _iso(t0 - timedelta(minutes=22)),
                "status": status,
                "source": showcase.SANDBOX,
                "note": f"{engine} · {line}",
            },
            "athena",
        )
    for n, (code, title, points, worker) in enumerate(ISSUES):
        note = f"{points} points" + (" · a coding worker is on it in a sandbox" if worker else "")
        issue = {
            "key": code.lower(),
            "asked_by": "Sync engine · M. Cole (simulated)",
            "what": f"{code} {title}",
            "received_at": _iso(t0 - timedelta(days=9 - n)),
            "status": "open",
            "note": note,
        }
        put(space, "request", issue, "athena", tracker)
    mail: Any = {"kind": "connector", "ref": "mail-simulated"}
    put(
        space,
        "thread",
        {
            "key": "mara-launch",
            "creator_key": MARA,
            "channel": "mail_web",
            "last_at": _iso(t0 - timedelta(hours=3)),
            "subject": "The launch date (simulated)",
            "snippet": "Hi Kai, can you confirm the launch date? We have to book the press slot by Friday.",
        },
        "athena",
        mail,
    )
    asked = (
        ("mara-date", "Confirm the launch date in writing", 0, _day(t0 + timedelta(days=2))),
        ("mara-csv", "A CSV export of the launch report", 9, None),
    )
    for key, what, ago, due in asked:
        body = {
            "key": key,
            "asked_by": MARA,
            "what": what,
            "received_at": _iso(t0 - timedelta(days=ago, hours=3)),
            "status": "open",
            "thread_key": "mara-launch",
        }
        if due:
            body["due"] = due
        put(space, "request", body, "athena", mail)
    target = _day(_workdays(t0, TARGET_WORKDAYS))
    _filed(
        daemon,
        space,
        "Promise Mara a written confirmation on Friday",
        "commitment",
        "promise-mara",
        {
            "promised_by": "You",
            "promised_to": MARA,
            "what": f"Confirm the launch on {target} in writing, on Friday",
            "made_at": _iso(t0),
            "status": "open",
            "source": "mara-launch",
            "due": _day(t0 + timedelta(days=2)),
        },
    )
    _filed(
        daemon,
        space,
        "Move the conflict-resolution screen to the next version",
        "commitment",
        "descope-conflict-ui",
        {
            "promised_by": "A. Rao (simulated)",
            "promised_to": "The release",
            "what": "Desktop: conflicts show a plain keep-both prompt until the next version",
            "made_at": _iso(t0),
            "status": "open",
            "source": "Levers tested against the forecast (simulated)",
        },
    )
    _arranged(daemon, keys, space)
    _tidied(daemon, space, t0)


#: What was said about Relay, days before today, and how her reply began.
TALK = (
    (6, "Who signs the release off? I keep forgetting that Priya wants two days for it.", "Priya does."),
    (5, "The freeze is on Friday at noon.", "Noted, Friday at noon."),
    (1, "The freeze moved, it is on Wednesday at noon now.", "Wednesday at noon, then."),
    (1, "From now on give me the risks first, then the rest.", "Risks first."),
    (1, "We stopped the weekly call with the beta group.", "Good to know."),
)


def _tidied(daemon: Daemon, space: str, t0: datetime) -> None:
    """Two days of what she tidies by herself (ADR 0180), written through her own checks."""
    if daemon.store.query("SELECT 1 FROM tidy_lines LIMIT 1"):
        return
    told = []
    for ago, words, reply in TALK:
        row = daemon.memory.append_episode(space, f"Person: {words}\nAthena: {reply}")
        told.append((row["id"], ago))
    standing = ("The beta group has a call every week", "The call with the beta group is every week")
    facts = [(daemon.memory.write_fact(space, text)["id"], 9) for text in standing]
    for mem_id, ago in (*told, *facts):
        _dated(daemon, "memory", mem_id, t0 - timedelta(days=ago), "created")

    def night(ago: int, answer: Callable[[tidy_part.Part], tidy_ask.Answer], ids: list[str]) -> None:
        part = tidy_part.take(daemon, "")
        assert part is not None
        part.said = [s for s in part.said if s.id in ids]
        part.ids = ids
        tidy_write.apply(daemon, part, answer(part), _day(t0 - timedelta(days=ago)))

    def first(part: tidy_part.Part) -> tidy_ask.Answer:
        signs, freeze = told[0][0], told[1][0]
        kept = [(signs, "Priya wants two days for the release", False)]
        kept.append((freeze, "The freeze is on Friday at noon", False))
        return tidy_ask.Answer(keep=kept, join=[(facts[0][0], facts[1][0])])

    def second(part: tidy_part.Part) -> tidy_ask.Answer:
        freeze = next(f.id for f in part.known if "freeze" in f.text)
        moved, wish, call = (row[0] for row in told[2:])
        ends = [(freeze, moved, "The freeze is on Wednesday at noon"), (facts[0][0], call, None)]
        return tidy_ask.Answer(keep=[(wish, "Give me the risks first, then the rest", True)], end=ends)

    night(4, first, [row[0] for row in told[:2]])
    night(0, second, [row[0] for row in told[2:]])


# ---------- Eldervale ----------

NOOR = "Noor Haddad (simulated)"
FRAMES = (
    ("grove.webp", "grovekeeper-simulated.webp", "Grovekeeper, moss and ivory (simulated)"),
    ("ember.webp", "sunforged-simulated.webp", "Sunforged, a disc of fire (simulated)"),
    ("tide.webp", "tideborn-simulated.webp", "Tideborn, an ice crown (simulated)"),
)


def eldervale(daemon: Daemon, keys: KeyStore, space: str, t0: datetime) -> None:
    put = daemon.records.put
    _kinds(daemon, space, "file", "request", "thread")
    for source, name, caption in FRAMES:
        _file(daemon, space, ASSETS / source, name, caption)
    put(
        space,
        "thread",
        {
            "key": "noor-round-3",
            "creator_key": NOOR,
            "channel": "mail_web",
            "last_at": _iso(t0 - timedelta(days=1)),
            "subject": "Round three guardian frames (simulated)",
            "snippet": "Three frames for round three: Grovekeeper, Sunforged and Tideborn. "
            "Which one goes forward?",
        },
        "person",
    )
    for key, what in (
        ("noor-pick", "Choose the guardian that goes into the next round"),
        ("noor-bible", "Check each frame against the art bible"),
    ):
        put(
            space,
            "request",
            {
                "key": key,
                "asked_by": NOOR,
                "what": what,
                "received_at": _iso(t0 - timedelta(days=1)),
                "status": "open",
                "due": _day(t0 + timedelta(days=2)),
                "thread_key": "noor-round-3",
            },
            "person",
        )
    _arranged(daemon, keys, space)
    _asking(daemon, keys, space, 2)


# ---------- Papertrail ----------

MONTHS = (164, 88, 97, 91, 102, 95, 78, 84, 99, 103, 96, 87)  # 1,184 scans of the year, by month
CHECKED = 60  # the scans the person checked


def _confidence() -> list[float]:
    """How sure the reader said it was on each scan the person checked: most very sure, a few not."""
    r = _mulberry(11)
    out = []
    for i in range(CHECKED):
        low = i % 12 == 5  # the handwritten and the credit notes
        out.append(round((0.38 + r() * 0.45) * 100 if low else (0.9 + r() * 0.095) * 100, 1))
    return out


CAUGHT = (
    (
        "fern-cn-621",
        "Check the total on the Fern Ltd credit note CN-621",
        "Read as 108.00; it is -108.00. Corrected.",
    ),
    (
        "taxi-tx-7012",
        "Check the handwritten date on the Taxi Bleu receipt TX-7012",
        "Read as 28 Nov; it is 23 Nov. Corrected.",
    ),
    (
        "atlas-h-2291",
        "Check the VAT on the Atlas Hotel folio H-2291",
        "Two rates on one folio; split and corrected.",
    ),
    ("orbital-r-0836", "Check the reference on the Orbital coffee slip R-0836", "Read right; kept as read."),
)


def papertrail(daemon: Daemon, keys: KeyStore, space: str, t0: datetime) -> None:
    put = daemon.records.put
    start = t0 - timedelta(days=25)
    _dated(daemon, "spaces", space, start.replace(hour=16, minute=0, second=0), "created")
    _built(daemon, keys, space, 3)
    _briefed(
        daemon,
        space,
        "A year of expense scans drafted for the VAT return. Every scan and figure is simulated.",
    )
    _kinds(daemon, space, "stat", "request", "commitment")
    first = (t0 - timedelta(days=24)).replace(hour=9, minute=30, second=0)
    later = (t0 - timedelta(days=17)).replace(hour=9, minute=0, second=0)
    runs = (
        (
            first,
            "Allow read-only access to the expense inbox",
            "commitment",
            "inbox-read-only",
            {
                "promised_by": "Athena (simulated)",
                "promised_to": "You",
                "what": "Read the expense inbox read-only; never send, move or delete",
                "made_at": _iso(first),
                "status": "kept",
                "source": "The build-up's signature",
            },
        ),
        (
            first + timedelta(minutes=30),
            "Run the January batch",
            "stat",
            f"scans_drafted@{_iso(first + timedelta(minutes=70))}",
            {
                "metric": "scans_drafted",
                "value": MONTHS[0],
                "unit": "count",
                "measured_at": _iso(first + timedelta(minutes=70)),
            },
        ),
        (
            later,
            "Run February to December",
            "commitment",
            "drafts-feb-dec",
            {
                "promised_by": "Athena (simulated)",
                "promised_to": "You",
                "what": "Draft February to December into the accountant's folder",
                "made_at": _iso(later),
                "status": "kept",
                "source": "The January batch, checked",
                "due": _day(later + timedelta(days=7)),
            },
        ),
    )
    daemon.gate.set_executor(lambda card: execute(daemon, card))  # what the app's turns route sets
    for when, label, kind, key, body in runs:
        card_id = _signed(daemon, space, label, kind, key, body)
        _dated(daemon, "cards", card_id, when, "created")
        _dated(daemon, "cards", card_id, when + timedelta(minutes=4), "resolved")
        for receipt in daemon.store.query("SELECT id FROM receipts WHERE card_id = ?", (card_id,)):
            _dated(daemon, "receipts", str(receipt["id"]), when + timedelta(minutes=40), "at")
    reader: Any = {"kind": "app", "ref": "reader-on-this-computer"}
    for m, n in enumerate(MONTHS[1:], start=1):  # the February to December batch, month by month
        when = _iso(later + timedelta(minutes=30 + m))
        put(
            space,
            "stat",
            {"metric": "scans_drafted", "value": n, "unit": "count", "measured_at": when},
            "athena",
            reader,
        )
    for i, sure in enumerate(_confidence()):
        when = _iso(first + timedelta(minutes=90 + i))
        put(
            space,
            "stat",
            {"metric": "reader_confidence", "value": sure, "unit": "percent", "measured_at": when},
            "athena",
            reader,
        )
    for n, (key, what, note) in enumerate(CAUGHT):
        body = {
            "key": key,
            "asked_by": "Athena (simulated)",
            "what": what,
            "received_at": _iso(first + timedelta(hours=2, minutes=n)),
            "status": "done",
            "note": note,
        }
        put(space, "request", body, "athena", reader)
    put(
        space,
        "commitment",
        {
            "key": "accountant",
            "promised_by": "You",
            "promised_to": "The accountant (simulated)",
            "what": "Hand over the year's drafts for the VAT return",
            "made_at": _iso(start),
            "status": "kept",
            "source": "The build-up's signature",
            "due": _day(later + timedelta(days=10)),
        },
        "person",
    )
    _arranged(daemon, keys, space)
    daemon.spaces.set_phase(space, "delivered")


# ---------- Forma ----------

APPLICANTS = (
    ("alex", "Alex Chen", "API ownership · Go and Postgres", "Take-home: retry-safe charges", 3),
    ("sam", "Sam Rivera", "Data systems · Java and Kafka", "Take-home: ledger replay", 4),
    ("jo", "Jo Ellis", "Developer tools · Python and FastAPI", "Take-home: SDK redesign", 9),
    ("nico", "Nico Patel", "Infrastructure · Rust and Redis", "Take-home: job scheduler", 2),
    ("drew", "Drew Kim", "Product backend · Kotlin and SQL", "Take-home: catalog search", 1),
)
PANEL = {"priya": "Priya Nair (simulated)", "tom": "Tom Weller (simulated)", "ana": "Ana Costa (simulated)"}
NOTES = (  # (applicant, interviewer, days ago, the note as written)
    ("alex", "priya", 5, "Walked through the retry design and named the race it leaves open."),
    ("alex", "ana", 5, "Walked through moving 14 client teams to v2."),
    ("sam", "priya", 6, "Explained backpressure in the replay without prompting."),
    ("sam", "tom", 6, "Seemed junior. Not sure he'd hold his own with the platform team."),
    ("sam", "ana", 6, "Traced a duplicate event through the ledger, step by step."),
    ("jo", "priya", 15, "Described triaging breaking changes with each of the 31 teams."),
    ("jo", "tom", 15, "Explained why the SDK timeout became required in v3."),
    ("nico", "tom", 2, "Walked through the failover runbook and its one manual step."),
    ("nico", "ana", 2, "Named what the staging drill does not cover at production scale."),
    ("drew", "priya", 1, "Compared two query plans and why the index fixed one."),
    ("drew", "ana", 1, "Great culture fit, really easy to talk to."),
    ("drew", "tom", 1, "Described agreeing ranking rules for search with merchandising."),
)
CRITERIA = ("API design", "Data correctness", "Testing", "Operations", "Collaboration", "Writing")
WHERE = {
    "pr": "The take-home's pull request",
    "cv": "The CV",
    "report": "The take-home's report",
    "changelog": "A changelog they wrote",
    "ci": "Their CI runs",
    "trace": "A trace they attached",
    "note": "A panel note",
}
EVIDENCE = {  # applicant: one (holds, where, quote) per criterion, shared/data-hiring.js
    "alex": (
        ("shown", "pr", "A missing key fails loudly; v1 callers keep working."),
        ("shown", "pr", "A retry returns the first receipt instead of charging twice."),
        ("shown", "pr", "Contract tests for v1 and v2. None for two concurrent retries."),
        ("said", "cv", "Rotated as incident lead for the payments on-call."),
        ("shown", "note", "Named the order of cut-overs across 14 teams and why."),
        ("said", "cv", "Wrote the internal billing migration guide."),
    ),
    "sam": (
        ("said", "cv", "Designed the schema registry API used by six teams."),
        ("shown", "report", "Ledger totals matched to the cent, checked per partition."),
        ("shown", "pr", "Fixtures cover out-of-order and duplicate events."),
        ("shown", "report", "Paged twice in the migration weekend, both resolved in 20 minutes."),
        ("missing", None, None),
        ("shown", "report", "Four-page write-up explains backpressure and recovery."),
    ),
    "jo": (
        ("shown", "changelog", "Deprecated calls warn for two releases before removal."),
        ("said", "cv", "Timeout and retry policies so integrations never double-submit."),
        ("shown", "ci", "Compatibility matrix across Python 3.9 to 3.13."),
        ("missing", None, None),
        ("shown", "note", "Triaged breaking changes with each of 31 teams."),
        ("shown", "changelog", "Migration notes for every breaking change."),
    ),
    "nico": (
        ("said", "cv", "Designed the queue endpoints for a new job scheduler."),
        ("said", "cv", "Exactly-once job execution after the rewrite."),
        ("shown", "report", "Chaos tests kill a region on staging every night."),
        ("shown", "report", "Recovered from a simulated regional outage in 8 minutes."),
        ("said", "cv", "Led a guild of six infrastructure engineers."),
        ("shown", "report", "Runbook attached to the failover report."),
    ),
    "drew": (
        ("shown", "pr", "Cursor pagination with a stable sort key."),
        ("shown", "trace", "Fallback index returned identical results for 3 million records."),
        ("missing", None, None),
        ("shown", "trace", "Added query tracing and compared two slow plans."),
        ("said", "cv", "Partnered with merchandising on ranking rules."),
        ("missing", None, None),
    ),
}
QUESTIONS = (  # (applicant, the question that closes a gap, answered)
    ("alex", "Tell us about an incident you led: what paged, and what you changed afterwards?", True),
    ("sam", "Tell us about a design you disagreed with. How was it resolved?", False),
    ("jo", "Walk us through a production incident and the follow-up you owned.", False),
    ("nico", "How did you verify exactly-once execution after the rewrite?", True),
    ("drew", "Which regression tests guarded the index rollout?", False),
)


def forma(daemon: Daemon, keys: KeyStore, space: str, t0: datetime) -> None:
    put = daemon.records.put
    _built(daemon, keys, space, 4)
    _briefed(
        daemon,
        space,
        "Evidence for a backend engineer hire, mapped to criteria; never a score or a rank. "
        "Every applicant is simulated.",
    )
    _kinds(daemon, space, "thread", "request", "commitment", "finding")
    mail: Any = {"kind": "connector", "ref": "mail-simulated"}
    names = {aid: f"{name} (simulated)" for aid, name, *_ in APPLICANTS}
    for n, (aid, *_rest) in enumerate(APPLICANTS):  # read in the order the applications came
        for claim, (holds, where, quote) in zip(CRITERIA, EVIDENCE[aid], strict=True):
            found: dict[str, Any] = {
                "claim": claim,
                "source": names[aid],
                "holds": holds,
                "at": _iso(t0 - timedelta(days=5 - n)),
            }
            if where:
                found["where"] = WHERE[where]
            if quote:
                found["quote"] = quote
            put(space, "finding", found, "athena")
    for aid, _, focus, sample, ago in APPLICANTS:
        put(
            space,
            "thread",
            {
                "key": f"applicant-{aid}",
                "creator_key": names[aid],
                "channel": "mail_web",
                "last_at": _iso(t0 - timedelta(days=ago)),
                "subject": f"Backend engineer: {focus}",
                "snippet": sample,
            },
            "athena",
            mail,
        )
    for n, (aid, by, ago, text) in enumerate(NOTES, start=1):
        put(
            space,
            "thread",
            {
                "key": f"note-{n}",
                "creator_key": PANEL[by],
                "channel": "comment",
                "last_at": _iso(t0 - timedelta(days=ago, hours=n % 5)),
                "subject": f"On {names[aid]}",
                "snippet": text,
            },
            "person",
        )
    for n, (aid, question, answered) in enumerate(QUESTIONS):
        body = {
            "key": f"gap-{aid}",
            "asked_by": "You",
            "what": f"Ask {names[aid]}: {question}",
            "received_at": _iso(t0 - timedelta(days=4, hours=n)),
            "status": "done" if answered else "open",
            "due": _day(t0 + timedelta(days=-1 if n % 2 == 0 else 2)),
            "thread_key": f"applicant-{aid}",
        }
        put(space, "request", body, "athena")
    put(
        space,
        "request",
        {
            "key": "reply-jo",
            "asked_by": names["jo"],
            "what": "A reply about the take-home",
            "received_at": _iso(t0 - timedelta(days=13)),
            "status": "open",
            "due": _day(_workdays(t0 - timedelta(days=13), 5)),
            "thread_key": "applicant-jo",
        },
        "athena",
        mail,
    )
    put(
        space,
        "request",
        {
            "key": "ask-tom",
            "asked_by": "You",
            "what": "Ask Tom which answer led to the note on Sam before the debrief",
            "received_at": _iso(t0 - timedelta(hours=5)),
            "status": "open",
            "due": _day(t0 + timedelta(days=1)),
            "note": "The note describes an impression, not something Sam said or did",
        },
        "athena",
    )
    put(
        space,
        "commitment",
        {
            "key": "reply-in-five",
            "promised_by": "You",
            "promised_to": "Every applicant",
            "what": "A reply within five working days of each step",
            "made_at": _iso(t0 - timedelta(days=23)),
            "status": "open",
            "source": "The role's posting (simulated)",
        },
        "person",
    )
    _filed(
        daemon,
        space,
        "Invite the applicants to the onsite",
        "commitment",
        "onsite-invites",
        {
            "promised_by": "You",
            "promised_to": "The applicants (simulated)",
            "what": "An onsite invitation to each applicant, with the same questions",
            "made_at": _iso(t0),
            "status": "open",
            "source": "The onsite shortlist",
            "due": _day(t0 + timedelta(days=3)),
        },
    )
    _arranged(daemon, keys, space)


# ---------- Vinohrady ----------

# Example listings nearby (shared/data-home.js); where each is, approximately, for the map.
COMPS = (  # (street, m², asking Kč per m², days listed, lat, lon)
    ("Slezská", 66, 156000, 9, 50.0754, 14.4436),
    ("Kladská", 72, 162000, 12, 50.0739, 14.4462),
    ("Moravská", 64, 151000, 23, 50.0733, 14.4421),
    ("Nitranská", 69, 166000, 18, 50.0766, 14.4544),
    ("Lužická", 67, 160000, 4, 50.0728, 14.4490),
    ("Mánesova", 74, 170000, 34, 50.0776, 14.4424),
    ("Slovenská", 70, 153000, 15, 50.0721, 14.4477),
    ("Korunní", 65, 161000, 6, 50.0747, 14.4471),
    ("Francouzská", 67, 148000, 41, 50.0722, 14.4404),
    ("Laubova", 71, 172000, 7, 50.0784, 14.4468),
    ("Římská", 62, 165000, 19, 50.0770, 14.4336),
    ("Polská", 73, 168000, 27, 50.0789, 14.4401),
)  # fmt: skip
PHOTOS = (
    ("living.webp", "living-room-simulated.webp", "The living room (simulated)"),
    ("dining.webp", "kitchen-and-dining-simulated.webp", "The kitchen and dining room (simulated)"),
)


def vinohrady(daemon: Daemon, keys: KeyStore, space: str, t0: datetime) -> None:
    put = daemon.records.put
    _built(daemon, keys, space, 5)
    _briefed(
        daemon,
        space,
        "Pricing and listing a flat for sale. The flat, the listings and every price are simulated.",
    )
    _kinds(daemon, space, "stat", "commitment", "thread", "file")
    portals: Any = {"kind": "app", "ref": "example-listings"}
    for i, (street, _area, rate, days, lat, lon) in enumerate(COMPS):  # read one minute apart this morning
        when = _iso(t0 - timedelta(hours=2) + timedelta(minutes=i))
        put(
            space,
            "stat",
            {
                "metric": "asking_price_per_m2",
                "value": rate,
                "unit": "CZK",
                "measured_at": when,
                "subject": f"{street} (simulated)",
                "lat": lat,
                "lon": lon,
            },
            "athena",
            portals,
        )
        put(
            space,
            "stat",
            {"metric": "days_listed", "value": days, "unit": "days", "measured_at": when},
            "athena",
            portals,
        )
    for source, name, caption in PHOTOS:
        _file(daemon, space, ASSETS / source, name, caption)
    papers = (
        ("photos", "Athena (simulated)", "Pick the best photos and tidy the clutter", "kept", None, None),
        ("floor-plan", "Athena (simulated)", "Draw the floor plan for the ad", "kept", None, None),
        (
            "photographer",
            "A photographer (simulated)",
            "Photos of every room",
            "open",
            3,
            "Est. 3 500 Kč; booking shares your address",
        ),
        (
            "energy-certificate",
            "An energy assessor (simulated)",
            "The energy certificate every sale ad must show",
            "open",
            7,
            "Est. 4 500 Kč; booking shares your phone number",
        ),
    )
    for key, by, what, status, due_in, note in papers:
        body: dict[str, Any] = {
            "key": key,
            "promised_by": by,
            "promised_to": "You",
            "what": what,
            "made_at": _iso(t0 - timedelta(days=1)),
            "status": status,
            "source": "The listing's papers",
        }
        if due_in is not None:
            body["due"] = _day(t0 + timedelta(days=due_in))
        if note:
            body["note"] = note
        put(space, "commitment", body, "athena")
    for key, who, channel, ago, subject, snippet in (
        (
            "assessor",
            "An energy assessor (simulated)",
            "mail_web",
            1,
            "Energy certificate for the flat (simulated)",
            "I can come on Monday or Wednesday morning.",
        ),
        (
            "manager",
            "The building manager (simulated)",
            "comment",
            2,
            "Access for the photographer (simulated)",
            "The courtyard key is with the caretaker on the ground floor.",
        ),
    ):
        body = {
            "key": key,
            "creator_key": who,
            "channel": channel,
            "last_at": _iso(t0 - timedelta(days=ago)),
            "subject": subject,
            "snippet": snippet,
        }
        put(space, "thread", body, "person")
    _filed(
        daemon,
        space,
        "Book the photographer",
        "commitment",
        "book-photographer",
        {
            "promised_by": "You",
            "promised_to": "A photographer (simulated)",
            "what": "A booking for the photos, which shares the flat's address",
            "made_at": _iso(t0),
            "status": "open",
            "source": "The listing's papers",
            "due": _day(t0 + timedelta(days=3)),
        },
    )
    _filed(
        daemon,
        space,
        "Publish the listing on the portals",
        "commitment",
        "publish-listing",
        {
            "promised_by": "You",
            "promised_to": "The portals (simulated)",
            "what": "The listing, once the photos and the certificate are in",
            "made_at": _iso(t0),
            "status": "open",
            "source": "The listing's papers",
        },
    )
    _arranged(daemon, keys, space)


# ---------- a design in Think lab ----------

LAB = "Lighthouse keepers (simulated)"
LAB_HUE = 205
#: What was asked about each area, and the answer that brought its points.
LAB_ASKED = {
    "a_creatures": ("What does a keeper collect?", "Sea creatures, each with a job and a temper"),
    "a_fights": ("What happens in a storm?", "A crew of four fights by itself"),
    "a_words": ("How do the player's words change a fight?", "They become orders from a fixed list"),
    "a_light": ("Where does a player come back to?", "A lighthouse that grows"),
    "a_sail": ("Where do the crews go?", "Six waters, each with a rule of its own"),
    "a_grow": ("How does a creature get better?", "Only by going to sea"),
}


def lighthouse(daemon: Daemon) -> str:
    """The lab, made once: the design `ordered` of scripts/lab_fixture.py, reached the way a person does,
    one answer after another, so its rounds can be read and taken back."""
    for s in daemon.spaces.list():
        if s["name"] == LAB:
            return s["id"]
    sys.path.insert(0, str(ROOT / "scripts"))
    import lab_fixture as made

    from athena.lab import session as lab

    space = lab.start(daemon, made.SENTENCE)["space_id"]
    daemon.spaces.update(space, {"name": LAB, "hue": LAB_HUE, "brief": f"{showcase.MARK} {made.SENTENCE}"})
    daemon.spaces.set_engine(space, "scripted")

    def answered(asked: dict[str, Any], option: str) -> None:
        (ask,) = lab.ready(daemon, space, [asked], lab.view(daemon, space)["rev"])
        lab.answer(daemon, space, ask, option)

    cards = made.some(made.source(), list(LAB_ASKED), 5)
    links = [c for c in cards if c["do"] == "link"]
    here: set[str] = set()
    for area, (question, picked) in LAB_ASKED.items():
        own = [c for c in cards if area in (c.get("id"), c.get("area"))]
        here |= {c["id"] for c in own}
        rests = [c for c in links if {c["point"], c["on"]} <= here]
        links = [c for c in links if c not in rests]
        yes = {"id": "yes", "label": picked, "says": "Five points say how.", "changes": [*own, *rests]}
        no = {"id": "later", "label": "Not yet", "says": "I ask again later.", "changes": []}
        why = "The other areas lean on it."
        answered({"kind": "choice", "ask": question, "why": why, "options": [yes, no]}, "yes")
    answered(made.ORDER, "yes")
    drafts = [
        made.point("p_retry_same", "a_fights", "The same storm can be tried twice", "It waits a day."),
        made.point(
            "p_example", "a_words", "Each order shows an example", "A grey line says what others wrote."
        ),
        {"do": "link", "point": "p_example", "on": "p_free", "why": "It helps people start writing."},
    ]
    lab.add(daemon, space, "draft", drafts)
    lab.ready(daemon, space, [made.LOOK, made.LOSS], lab.view(daemon, space)["rev"])
    return space


# ---------- the seed ----------

#: Each project's hue, the one its stages are tinted with: the prototype's accent (lumen/scenes/*.js, the
#: first of `accent`) as a hue. Relay #5be7ff, Eldervale #ffb867, Papertrail #b69cff, Forma #ff8fb1,
#: Vinohrady #b9f27c.
HUES = {
    showcase.RELAY: 189,
    showcase.ELDERVALE: 32,
    showcase.PAPERTRAIL: 256,
    showcase.FORMA: 342,
    showcase.VINOHRADY: 89,
}

INTROS = {
    showcase.RELAY: "Release readiness for a team's app.",
    showcase.ELDERVALE: "A game studio choosing its next guardian from three frames.",
    showcase.PAPERTRAIL: "Expense scans drafted for the VAT return.",
    showcase.FORMA: "A backend engineer hire, evidence mapped to criteria.",
    showcase.VINOHRADY: "Selling a flat in Vinohrady.",
}
SEEDS = {
    showcase.RELAY: relay,
    showcase.ELDERVALE: eldervale,
    showcase.PAPERTRAIL: papertrail,
    showcase.FORMA: forma,
    showcase.VINOHRADY: vinohrady,
}


def seed(daemon: Daemon, keys: KeyStore) -> dict[str, str]:
    """Seeds the five projects; answers {name: space id}. Raises Refused for a person's own folder."""
    _check(daemon)
    daemon.settings.set(ENGINE_KEY, "scripted")
    ids = {name: _space(daemon, name, INTROS[name]) for name in showcase.NAMES}
    made = datetime.fromisoformat(daemon.spaces.get(ids[showcase.RELAY])["created"].replace("Z", "+00:00"))
    t0 = made.astimezone(UTC).replace(microsecond=0)  # the prototype's "today", fixed by the first run
    for name, fill in SEEDS.items():
        fill(daemon, keys, ids[name], t0)
    daemon.settings.set(ACTIVE_SPACE_KEY, ids[showcase.RELAY])
    return ids


def _serve(data_dir: Path, port: int, origin: str, ids: dict[str, str]) -> None:
    """The folder served on loopback for a walk in a browser; the address names the daemon and its token."""
    from athena import server

    token = secrets.token_urlsafe(24)
    os.environ["ATHENA_TOKEN"] = token
    os.environ[server.EXTRA_ORIGINS_ENV] = origin
    os.environ["ATHENA_ENGINE"] = "scripted"
    daemon = f"http://127.0.0.1:{port}"
    print(f"Showcase: open {origin}/?daemon={daemon}&token={token}#p/{ids[showcase.RELAY]}/use", flush=True)
    print("The window's first run is skipped when Vite runs with VITE_ATHENA_SHOWCASE=1.", flush=True)
    server.main(["--data", str(data_dir), "--port", str(port), "--no-peer"])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("data_dir", type=Path)
    parser.add_argument(
        "--serve", type=int, metavar="PORT", help="then serve the folder on this loopback port"
    )
    parser.add_argument("--origin", default="http://localhost:1420", help="the window's origin, for --serve")
    parser.add_argument(
        "--scale",
        type=int,
        metavar="PROJECTS",
        help="then fill the folder with years of use (scripts/scale_fixture.py)",
    )
    args = parser.parse_args(argv)
    args.data_dir.mkdir(parents=True, exist_ok=True)
    daemon = Daemon.open(args.data_dir)
    try:
        ids = seed(daemon, KeyStore(args.data_dir))
        ids[LAB] = lighthouse(daemon)
    except Refused as e:
        print(str(e), file=sys.stderr)
        return 2
    finally:
        daemon.store.close()
    if args.scale:
        sys.path.insert(0, str(ROOT / "scripts"))
        import scale_fixture

        scale_fixture.fill(args.data_dir / "athena.db", projects=args.scale, needs=args.scale * 6)
    print(json.dumps({"projects": ids}, ensure_ascii=False), flush=True)
    if args.serve is not None:
        _serve(args.data_dir, args.serve, args.origin, ids)
    return 0


if __name__ == "__main__":
    sys.exit(main())
