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
of one to three parts from the chat's kit (stat, trend, pipeline, list, thread), and a closing line
once the parts are shown. The parts add what the report does not show. The closing line begins with a
space, since the daemon joins a turn's text as it came.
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


def _relay() -> Play:
    chance = stat("chance", "Chance to ship on time", last("on_time_chance"), 4)
    forecast = spread("forecast", "distribution", "When the release could be ready", "ship_day", 8, bins=8)
    forecast["config"]["unit"] = "working days"
    gates = stages(
        "gates",
        "Release gates",
        4,
        ("Open", count("commitment", promised_to="The release", status="open")),
        ("Kept", count("commitment", promised_to="The release", status="kept")),
    )
    flaky = trend("flaky", "Flaky test rate", "flaky_test_rate", 4)
    crash = trend("crash", "Crash-free beta sessions", "crash_free_sessions", 4)
    issues = rows(
        "issues",
        "Open issues",
        "request",
        {"status": "open", "thread_key": None},
        ["what", "asked_by", "note"],
        6,
    )
    mail = threads("mail", "Mail waiting on you", 6, limit=3)
    sign = cards("sign", "Waiting for your signature", 6)
    bugs = trend("bugs", "Open blocking bugs", "open_blocking_bugs", 6)
    report = _report(
        "Will Relay ship on time?",
        "Relay release readiness",
        "The sync engine sets the date: conflict recovery has to pass before desktop and mobile can finish.",
        [chance, forecast, gates, flaky, crash, issues, mail, sign, bugs],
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
        },
    )


def _eldervale() -> Play:
    frames = stat("frames", "Frames to choose from", count("file"), 4)
    mail = threads("mail", "Noor's mail", 8, limit=3)
    asked = rows("asked", "What Noor asked for", "request", {}, ["what", "due", "status"], 12)
    report = _report(
        "Which guardian goes forward?",
        "Eldervale guardian round",
        "Three frames from Noor are on the table; the build-up asks what you need from them.",
        [frames, mail, asked],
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
    caught = rows(
        "caught", "Wrong amounts caught before the return", "request", {}, ["what", "status", "note"], 6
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
        "Where the questions stand",
        8,
        ("Asked", count("request")),
        ("Answered", count("request", status="done")),
        ("Past their date", count("request", overdue=True)),
    )
    people = threads("people", "Applicants", 6, limit=6, channel="mail_web")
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
        [read, flow, people, notes, gaps, sign],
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
    asking = spread("asking", "range", "Asking prices nearby, per square metre", "asking_price_per_m2", 6)
    days = spread("days", "distribution", "How long nearby flats have been listed", "days_listed", 6, bins=6)
    days["config"]["unit"] = "days"
    papers = rows("papers", "Papers for the listing", "commitment", {}, ["what", "status", "due"], 6)
    buyers = threads("buyers", "Messages about the flat", 6, limit=4)
    sign = cards("sign", "Waiting for your signature", 12)
    listed = stat("listed", "Example listings read nearby", count("stat", metric="asking_price_per_m2"), 12)
    report = _report(
        "What should the flat ask?",
        "Vinohrady flat sale",
        "Prices are read from example listings nearby; no portal or map service sees your address.",
        [asking, days, papers, buyers, sign],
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


def _route(said: str) -> str:
    low = said.lower()
    if any(w in low for w in ("wait", "sign", "mail", "owe", "reply")):
        return "wait"
    if any(w in low for w in ("next", "should i", "do now", "todo", "to do")):
        return "next"
    return "stand"


def turn(system: str, said: str, offered: set[Any]) -> tuple[str, dict[str, Any]] | None:
    """A chat turn in a showcase project: her line and the parts to show, or None for any other turn."""
    play = _play(system) if "show_blocks" in offered else None
    if play is None:
        return None
    reply = play.replies[_route(said)]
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
    return play.replies[_route(said)].after if play else None
