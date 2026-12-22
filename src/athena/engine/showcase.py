"""The showcase's scripted plays (ADR 0098): how the scripted engine arranges the five prototype projects'
reports and answers a chat turn in them with report parts, so the showcase runs on the product's own
components and daemon, labelled simulated.

A play is found by the project's name and the showcase mark in its brief, both of which
scripts/showcase_fixture.py writes: the composer's prompt names them (`Project:` and `Brief:`), a
turn's instructions too (`## Project:` and the brief under it). Anything else gets the scripted
engine's usual answers. The plays hold no figures: every number on a part is counted by the daemon
from the project's records (report.compute), and every reply she gives begins "(Simulated)".

A turn is routed by its words to one of three replies, the dock's three prompts: where the project
stands, what waits on the person, and what to do next. Each reply is a line, one `show_blocks` call
of one to three parts from the chat's kit (stat, trend, pipeline, list, thread and the figures), and a
closing line once the parts are shown. The parts add what the report does not show. The closing line
begins with a space, since the daemon joins a turn's text as it came. A project whose play has a fourth
reply, `show`, answers "show me ..." with a part that fills one of its blueprint's tiles.

The four projects built up at seed time stand as their golden path's blueprint, and their reports fill
its tiles (`tile`) from their own records, as close to the prototype as those records allow: Relay's
critical path, forecast, levers, signals and agents at work; Papertrail's accuracy and queue; Forma's
evidence map and who is waiting; Vinohrady's comparable flats on a map, the estimate, the photos and
the listing's papers. Eldervale is built up in the walk: its gallery's id is the tile it fills once
signed, so the frames stand in their place as soon as the blueprint does. A tile the records hold
nothing for waits for its first reading, as it would in a person's own project.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

from athena.contracts import VOCAB

#: In each showcase project's brief: the plays answer only a project that carries it.
MARK = "Showcase project, simulated."
#: The composer's instructions begin with these words (report.vocab.composer_docs).
COMPOSER = "You arrange one project's report"
#: The id of the parts call a showcase reply makes, so the line after it is the play's.
CALL_ID = "call_showcase"

_NAMED = re.compile(r"^(?:## )?Project: (.+)$", re.M)


@dataclass(frozen=True)
class Reply:
    lead: str
    blocks: list[dict[str, Any]]
    after: str


@dataclass(frozen=True)
class Play:
    name: str
    report: dict[str, Any]
    replies: dict[str, Reply]  # "stand", "wait", "next"


# ---------- the parts, as the report's kit binds them ----------


def _stat(metric: str) -> dict[str, Any]:
    return {"kind": "stat", "filter": {"metric": metric}}


def stat(id_: str, title: str, binding: dict[str, Any], span: int, **config: Any) -> dict[str, Any]:
    return {"id": id_, "kind": "stat", "title": title, "span": span, "binding": binding, "config": config}


def last(metric: str) -> dict[str, Any]:
    return {**_stat(metric), "agg": "last", "field": "value"}


def total(metric: str) -> dict[str, Any]:
    return {**_stat(metric), "agg": "sum", "field": "value"}


def count(kind: str, **where: Any) -> dict[str, Any]:
    return {"kind": kind, "filter": where, "agg": "count"}


def trend(id_: str, title: str, metric: str, span: int) -> dict[str, Any]:
    binding = {**_stat(metric), "agg": "series", "field": "value"}
    return {"id": id_, "kind": "trend", "title": title, "span": span, "binding": binding, "config": {}}


def spread(id_: str, kind: str, title: str, metric: str, span: int, **config: Any) -> dict[str, Any]:
    """A range or a distribution of one metric's readings."""
    binding = {**_stat(metric), "field": "value"}
    return {"id": id_, "kind": kind, "title": title, "span": span, "binding": binding, "config": config}


def stages(id_: str, title: str, span: int, *steps: tuple[str, dict[str, Any]]) -> dict[str, Any]:
    staged = [{"label": label, "binding": binding} for label, binding in steps]
    return {"id": id_, "kind": "pipeline", "title": title, "span": span, "config": {"stages": staged}}


def rows(
    id_: str, title: str, kind: str, where: dict[str, Any], fields: list[str], span: int, limit: int = 6
) -> dict[str, Any]:
    binding = {"kind": kind, "filter": where}
    config = {"fields": fields, "limit": limit}
    return {"id": id_, "kind": "list", "title": title, "span": span, "binding": binding, "config": config}


def threads(id_: str, title: str, span: int, limit: int = 4, **where: Any) -> dict[str, Any]:
    binding = {"kind": "thread", "filter": where}
    return {
        "id": id_,
        "kind": "thread",
        "title": title,
        "span": span,
        "binding": binding,
        "config": {"limit": limit},
    }


def cards(id_: str, title: str, span: int) -> dict[str, Any]:
    return {"id": id_, "kind": "cards", "title": title, "span": span, "config": {}}


def tiled(block: dict[str, Any], tile: str) -> dict[str, Any]:
    """The part filling the blueprint tile `tile`."""
    return {**block, "tile": tile}


def graph(id_: str, title: str, kind: str, where: dict[str, Any], span: int) -> dict[str, Any]:
    binding = {"kind": kind, "filter": where}
    return {"id": id_, "kind": "graph", "title": title, "span": span, "binding": binding, "config": {}}


def gauge(id_: str, title: str, metric: str, span: int) -> dict[str, Any]:
    binding = {**_stat(metric), "agg": "last", "field": "value"}
    return {"id": id_, "kind": "gauge", "title": title, "span": span, "binding": binding, "config": {}}


def signals(id_: str, title: str, span: int, *named: tuple[str, str]) -> dict[str, Any]:
    """A trend's rows: each a label and the metric it draws."""
    rows = [
        {"label": label, "binding": {**_stat(m), "agg": "series", "field": "value"}} for label, m in named
    ]
    return {"id": id_, "kind": "trend", "title": title, "span": span, "config": {"rows": rows}}


def matrix(id_: str, title: str, span: int, **where: Any) -> dict[str, Any]:
    binding = {"kind": "finding", "filter": where}
    return {"id": id_, "kind": "matrix", "title": title, "span": span, "binding": binding, "config": {}}


def places(id_: str, title: str, metric: str, span: int) -> dict[str, Any]:
    binding = {**_stat(metric), "field": "value"}
    return {"id": id_, "kind": "map", "title": title, "span": span, "binding": binding, "config": {}}


def gallery(id_: str, title: str, span: int) -> dict[str, Any]:
    return {
        "id": id_,
        "kind": "gallery",
        "title": title,
        "span": span,
        "binding": {"kind": "file"},
        "config": {},
    }


def _report(
    question: str, title: str, callout: str, blocks: list[dict[str, Any]], key: str
) -> dict[str, Any]:
    """A play's report; `key` is the question's key words, which the stage's head accents."""
    return {
        "v": 1,
        "vocab": VOCAB,
        "question": question,
        "question_key": key,
        "title": title,
        "callout": callout,
        "blocks": blocks,
    }


def _part(block: dict[str, Any]) -> dict[str, Any]:
    """A report part as a chat reply sends it: the daemon gives it its own id and the full width."""
    return {k: v for k, v in block.items() if k not in ("id", "span")}


# ---------- the five projects ----------

RELAY = "Relay (simulated)"
ELDERVALE = "Eldervale (simulated)"
PAPERTRAIL = "Papertrail (simulated)"
FORMA = "Forma (simulated)"
VINOHRADY = "Vinohrady (simulated)"
NAMES = (RELAY, ELDERVALE, PAPERTRAIL, FORMA, VINOHRADY)
#: Who proposes Relay's levers, and where its agents work: the seed writes these, the plays read them.
LEVERS = "Athena, tested against the forecast (simulated)"
SANDBOX = "A sandbox on this computer (simulated)"


def _relay() -> Play:
    chance = gauge("chance", "Chance to ship on time", "on_time_chance", 4)
    path = tiled(graph("path", "What sets the date", "commitment", {"promised_to": "The release"}, 6), "web")
    forecast = spread("forecast", "distribution", "When the release could be ready", "ship_day", 8, bins=8)
    forecast["config"]["unit"] = "working days"
    forecast = tiled(forecast, "forecast")
    levers = tiled(
        rows("levers", "Changes your leads could make", "request", {"asked_by": LEVERS}, ["what", "note"], 6),
        "levers",
    )
    signal = tiled(
        signals(
            "signals",
            "Signals, last two weeks",
            6,
            ("Flaky tests", "flaky_test_rate"),
            ("Crash-free sessions", "crash_free_sessions"),
            ("Open blocking bugs", "open_blocking_bugs"),
            ("Restore drill", "restore_drill_minutes"),
            ("Second responder", "second_responder_minutes"),
        ),
        "signals",
    )
    agents = tiled(
        rows(
            "agents", "Agents at work, in a sandbox", "commitment", {"source": SANDBOX}, ["what", "note"], 6
        ),
        "agents",
    )
    sign = cards("sign", "Waiting for your signature", 6)
    report = _report(
        "Will Relay ship on time?",
        "Relay release readiness",
        "The sync engine sets the date: conflict recovery has to pass before desktop and mobile can finish.",
        [chance, path, forecast, levers, signal, agents, sign],
        "on time",
    )
    open_gates = rows(
        "open-gates",
        "Gates still open",
        "commitment",
        {"promised_to": "The release", "status": "open"},
        ["what", "due", "promised_by"],
        12,
        8,
    )
    drill = trend("drill", "Restore drill, in minutes", "restore_drill_minutes", 6)
    responder = trend("responder", "Minutes until a second responder joins", "second_responder_minutes", 6)
    still = stat(
        "still",
        "Questions from Mara still open",
        count("request", thread_key="mara-launch", status="open"),
        4,
    )
    asked = rows(
        "asked", "What Mara asked", "request", {"thread_key": "mara-launch"}, ["what", "due", "status"], 12, 4
    )
    worker = rows(
        "worker",
        "The issue a coding worker has",
        "request",
        {"what": "R-428 Replay interrupted merges"},
        ["what", "note"],
        12,
    )
    still_open = tiled(
        graph(
            "open-path",
            "The open work",
            "commitment",
            {"promised_to": "The release", "status": "open"},
            12,
        ),
        "web",
    )
    return Play(
        RELAY,
        report,
        {
            "stand": Reply(
                "(Simulated) The release hangs on the sync engine. These are the gates still open, and the "
                "two runbook drills.",
                [_part(open_gates), _part(drill), _part(responder)],
                " Conflict recovery is the gate that sets the date; both drills are getting faster.",
            ),
            "wait": Reply(
                "(Simulated) Mara waits on you: she asked for the date in writing.",
                [_part(still), _part(asked)],
                " I can draft the reply in your voice. Only you can promise a date, so the promise waits "
                "for your signature.",
            ),
            "next": Reply(
                "(Simulated) Next is the sync work that sets the date.",
                [_part(worker), _part(open_gates)],
                " A coding worker is on the replay of interrupted merges in a sandbox; its review starts "
                "when its tests pass.",
            ),
            "show": Reply(
                "(Simulated) This is the work still open, drawn where the critical path stands.",
                [_part(still_open)],
                " The sync engine starts the chain and rollout ends it, so the date moves with sync.",
            ),
        },
    )


def _eldervale() -> Play:
    held = stat("held", "Frames held", count("file"), 4)
    frames = gallery("frames", "Noor's frames", 8)  # the id of the tile it fills once the round is signed
    mail = threads("mail", "Noor's mail", 6, limit=3)
    asked = rows("asked", "What Noor asked for", "request", {}, ["what", "due", "status"], 6)
    report = _report(
        "Which guardian goes forward?",
        "Eldervale guardian round",
        "Three frames from Noor are on the table; the build-up asks what you need from them.",
        [held, frames, mail, asked],
        "guardian",
    )
    still = stat("still", "Noor's questions still open", count("request", status="open"), 4)
    owed = rows("owed", "What Noor still waits for", "request", {"status": "open"}, ["what", "due"], 12)
    return Play(
        ELDERVALE,
        report,
        {
            "stand": Reply(
                "(Simulated) Noor's three frames are in, and the choice is open.",
                [_part(still)],
                " The build-up of this round asks what you need from the three, one frame at a time.",
            ),
            "wait": Reply(
                "(Simulated) Noor waits on your choice.",
                [_part(still), _part(owed)],
                " Answer the build-up's questions and I will write Noor what you decided, for you to sign.",
            ),
            "next": Reply(
                "(Simulated) Next is the choice itself.",
                [_part(owed)],
                " Open the build-up: it puts the frames side by side, with the art bible over them.",
            ),
        },
    )


def _papertrail() -> Play:
    drafted = stat("drafted", "Scans drafted for the return", total("scans_drafted"), 4)
    months = trend("months", "Scans drafted, month by month", "scans_drafted", 8)
    sure = spread(
        "sure",
        "distribution",
        "How sure the reader was on the scans you checked",
        "reader_confidence",
        6,
        bins=6,
    )
    sure = tiled(sure, "accuracy")
    caught = tiled(
        rows(
            "caught", "Wrong amounts caught before the return", "request", {}, ["what", "status", "note"], 6
        ),
        "queue",
    )
    promised = rows("promised", "What was promised", "commitment", {}, ["what", "status", "due"], 6)
    report = _report(
        "Is the year drafted for VAT?",
        "Papertrail expenses for the VAT return",
        "Every scan was read on this computer; only the unsure ones came to you.",
        [drafted, months, sure, caught, promised],
        "drafted for VAT",
    )
    checked = stat("checked", "Scans you checked by hand", count("stat", metric="reader_confidence"), 4)
    fixed = stat("fixed", "Wrong amounts caught", count("request", status="done"), 4)
    kept = stat("kept", "Promises kept", count("commitment", status="kept"), 4)
    return Play(
        PAPERTRAIL,
        report,
        {
            "stand": Reply(
                "(Simulated) The year is drafted. This is what came to you along the way.",
                [_part(checked), _part(fixed)],
                " The drafts are in the accountant's folder; nothing more runs unless you grow the project.",
            ),
            "wait": Reply(
                "(Simulated) Nothing waits on you here. Every wrong amount that came to you was corrected.",
                [_part(fixed)],
                " The drafts went to the accountant with the corrections in.",
            ),
            "next": Reply(
                "(Simulated) The work is delivered, and every promise was kept.",
                [_part(kept)],
                " Next year can start from this project as a playbook; the Develop page offers it.",
            ),
        },
    )


def _forma() -> Play:
    read = stat("read", "Applications read", count("thread", channel="mail_web"), 4)
    flow = stages(
        "flow",
        "The questions asked",
        8,
        ("Asked", count("request")),
        ("Answered", count("request", status="done")),
        ("Past their date", count("request", overdue=True)),
    )
    people = tiled(threads("people", "Applicants", 6, limit=6, channel="mail_web"), "waiting")
    evidence = tiled(matrix("evidence", "What each applicant shows, by your criteria", 8), "map")
    notes = threads("notes", "Panel notes", 6, limit=6, channel="comment")
    gaps = rows(
        "gaps",
        "Questions that would close a gap",
        "request",
        {"status": "open"},
        ["what", "asked_by", "due"],
        8,
    )
    sign = cards("sign", "Waiting for your signature", 4)
    report = _report(
        "What does each applicant show?",
        "Forma backend engineer hire",
        "I map evidence to your criteria. I never score, rank or preselect people; you decide.",
        [read, evidence, flow, people, notes, gaps, sign],
        "each applicant",
    )
    answered = stat("answered", "Questions answered", count("request", status="done"), 4)
    promised = rows(
        "promised", "What you promised the applicants", "commitment", {}, ["what", "promised_to"], 12
    )
    jo = threads("jo", "Jo's application", 6, limit=2, creator_key="Jo Ellis (simulated)")
    late = rows("late", "Questions past their date", "request", {"overdue": True}, ["what", "due"], 12)
    debrief = rows(
        "debrief",
        "Before the debrief",
        "request",
        {"what": "Ask Tom which answer led to the note on Sam before the debrief"},
        ["what", "note", "due"],
        12,
    )
    return Play(
        FORMA,
        report,
        {
            "stand": Reply(
                "(Simulated) Every application is read against the criteria you set. This is what is "
                "answered, and what you promised.",
                [_part(answered), _part(promised)],
                " I map the evidence and the gaps; who goes to the onsite is yours to decide.",
            ),
            "wait": Reply(
                "(Simulated) Jo waits on a reply about the take-home, and some questions are past the date "
                "you promised.",
                [_part(jo), _part(late)],
                " A reply within five working days was promised to every applicant.",
            ),
            "next": Reply(
                "(Simulated) Next: one question before the debrief. A panel note describes an impression "
                "rather than something said or done.",
                [_part(debrief)],
                " The invitations wait for your signature; I never send one on my own.",
            ),
        },
    )


def _vinohrady() -> Play:
    asking = tiled(
        spread("asking", "range", "Asking prices nearby, per square metre", "asking_price_per_m2", 6),
        "estimate",
    )
    nearby = tiled(places("nearby", "Comparable flats nearby", "asking_price_per_m2", 8), "map")
    photos = tiled(gallery("photos", "The photos for the listing", 6), "photoset")
    days = spread("days", "distribution", "Days listed nearby", "days_listed", 6, bins=6)
    days["config"]["unit"] = "days"
    papers = tiled(
        rows("papers", "Papers for the listing", "commitment", {}, ["what", "status", "due"], 6), "listing"
    )
    buyers = threads("buyers", "Buyers' messages", 6, limit=4)
    sign = cards("sign", "Waiting for your signature", 12)
    listed = stat("listed", "Example listings read nearby", count("stat", metric="asking_price_per_m2"), 12)
    report = _report(
        "What should the flat ask?",
        "Vinohrady flat sale",
        "Prices are read from example listings nearby; no portal or map service sees your address.",
        [asking, nearby, photos, days, papers, buyers, sign],
        "the flat",
    )
    missing = stat(
        "missing", "Papers still missing", count("commitment", promised_to="You", status="open"), 4
    )
    owed = rows(
        "owed",
        "Papers still missing",
        "commitment",
        {"promised_to": "You", "status": "open"},
        ["what", "due"],
        12,
    )
    assessor = threads(
        "assessor", "The energy assessor's offer", 6, limit=2, creator_key="An energy assessor (simulated)"
    )
    return Play(
        VINOHRADY,
        report,
        {
            "stand": Reply(
                "(Simulated) The price is read from example listings nearby. This is how many were read, and "
                "how many papers are still missing.",
                [_part(listed), _part(missing)],
                " A flat that asks well above the middle of the range sits for weeks.",
            ),
            "wait": Reply(
                "(Simulated) Two papers wait before the listing can go live.",
                [_part(owed)],
                " The photographer and the energy assessor each need a booking, which shares your address "
                "or phone, so each waits for your signature.",
            ),
            "next": Reply(
                "(Simulated) Next: book the energy assessor, then the photos.",
                [_part(assessor), _part(owed)],
                " Publishing the listing waits for your signature.",
            ),
        },
    )


PLAYS: dict[str, Play] = {p.name: p for p in (_relay(), _eldervale(), _papertrail(), _forma(), _vinohrady())}


# ---------- reading a call ----------


def _play(text: str) -> Play | None:
    if MARK not in text:
        return None
    m = _NAMED.search(text)
    return PLAYS.get(m.group(1).strip()) if m else None


def report(system: str, user: str) -> str | None:
    """The composer's answer for a showcase project: its arranged report, as JSON."""
    if not system.startswith(COMPOSER):
        return None
    play = _play(user)
    return json.dumps(play.report, ensure_ascii=False) if play else None


def _route(said: str, play: Play) -> str:
    low = said.lower()
    if any(w in low for w in ("wait", "sign", "mail", "owe", "reply")):
        return "wait"
    if any(w in low for w in ("next", "should i", "do now", "todo", "to do")):
        return "next"
    if "show" in play.replies and any(w in low for w in ("show", "draw")):
        return "show"
    return "stand"


def turn(system: str, said: str, offered: set[Any]) -> tuple[str, dict[str, Any]] | None:
    """A chat turn in a showcase project: her line and the parts to show, or None for any other turn."""
    play = _play(system) if "show_blocks" in offered else None
    if play is None:
        return None
    reply = play.replies[_route(said, play)]
    return reply.lead, {"blocks": reply.blocks}


def after(system: str, said: str, messages: list[dict[str, Any]]) -> str | None:
    """The line after a showcase reply's parts were shown, or None when the last call was not one."""
    for m in reversed(messages):
        if m.get("role") == "assistant":
            calls = m.get("tool_calls") or []
            if not any(c.get("id") == CALL_ID for c in calls):
                return None
            break
    else:
        return None
    play = _play(system)
    return play.replies[_route(said, play)].after if play else None
