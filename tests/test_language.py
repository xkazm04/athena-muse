"""ADR 0089: Athena writes to the person in the language they chose. Under Arabic one section of her
instructions asks for Modern Standard Arabic in a chat turn, a build-up's plan and its reading of the
person's words, and the report's arrangement; English instructions are exactly what they were; the
scripted engine answers in the language its frame asks for, still labelled simulated; a twin is never told."""

from __future__ import annotations

import ast
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import cast

import pytest
from starlette.testclient import TestClient

from athena import clock, language, turn
from athena.app import Daemon
from athena.buildup import reading
from athena.contracts import Locale, Question
from athena.engine import TextDelta
from athena.engine.scripted import SAID, SAID_AR, ScriptedEngine
from athena.report import compose
from report_kit import Fake, block, project, track, use_sql_records
from report_kit import answer as composed

SRC = Path(__file__).resolve().parents[1] / "src" / "athena"


def frame(daemon: Daemon, space: str = "", text: str = "what next?") -> str:
    """The system text a chat turn would send now."""
    return str(turn._messages(daemon, space, text)[0]["content"])


def said(daemon: Daemon, text: str) -> str:
    """What the scripted engine answers to `text` under her instructions now (the turn's own words close
    the history once stored, so they follow the frame here)."""
    messages = [*turn._messages(daemon, "", text), {"role": "user", "content": text}]
    return "".join(c.text for c in ScriptedEngine().complete(messages, []) if isinstance(c, TextDelta))


def test_english_needs_no_line_and_her_instructions_are_as_they_were(daemon: Daemon) -> None:
    assert language.reply_lines("en") is None and language.json_lines("en") is None
    assert daemon.settings.locale() == {"locale": "en", "dir": "ltr"}
    text = frame(daemon)
    assert language.HEADING not in text and language.ARABIC not in text
    assert not language.asks_arabic(text)


def test_arabic_reaches_her_instructions_in_core_and_a_project(client: TestClient, daemon: Daemon) -> None:
    before = {where: frame(daemon, where) for where in ("", daemon.spaces.create({"name": "Garden"})["id"])}
    r = client.post("/settings/locale", json={"locale": "ar"})
    assert r.status_code == 200 and r.json()["locale"] == {"locale": "ar", "dir": "rtl"}
    words = language.reply_lines("ar")
    assert words is not None
    for where, english in before.items():
        text = frame(daemon, where)
        assert words in text and language.asks_arabic(text)
        assert "Western digits (0-9)" in text and "Athena, Gmail, Slack" in text
        assert text.replace("\n\n" + words, "") == english  # one section added, nothing else moved
    client.post("/settings/locale", json={"locale": "en"})  # it holds from her next turn, either way
    assert frame(daemon) == before[""]


def test_the_scripted_engine_answers_in_arabic_and_stays_labelled_simulated(daemon: Daemon) -> None:
    english = said(daemon, "hello there")
    assert english.startswith("(Simulated") and "hello there" in english
    daemon.settings.set_locale({"locale": "ar"})
    arabic = said(daemon, "hello there")
    assert arabic.startswith("(رد محاكاة") and "hello there" in arabic and "Simulated" not in arabic
    assert set(SAID) == set(SAID_AR)
    for key, line in SAID_AR.items():
        if key != "that":
            assert "محاكاة" in line, key  # every Arabic line is labelled simulated, as every English one is
            assert "Simulated" in SAID[key], key


def test_a_build_up_writes_its_questions_in_the_persons_language() -> None:
    plain = reading.plan_messages("Help me plan the garden", connected=[])
    assert language.HEADING not in str(plain[0]["content"])
    arabic = reading.plan_messages("Help me plan the garden", connected=[], locale="ar")
    system = str(arabic[0]["content"])
    assert language.json_lines("ar") in system and "Keep every JSON key, id, option value" in system
    assert system.replace(cast(str, language.json_lines("ar")) + "\n\n", "") == plain[0]["content"]
    q = cast(
        Question,
        {
            "id": "goal",
            "module": "outcome",
            "kind": "choice",
            "ask": "What should it do?",
            "short": "Goal",
            "why": "It sets the panels",
            "suggest": ["a"],
            "options": [{"value": "a", "label": "Plan beds"}, {"value": "b", "label": "Track watering"}],
        },
    )
    for locale, has in (("en", False), ("ar", True)):
        text = str(reading.words_messages(q, ["a"], "the beds", cast(Locale, locale))[0]["content"])
        assert (language.HEADING in text) is has


def test_a_talk_knows_the_day_it_is_held_on(monkeypatch: pytest.MonkeyPatch) -> None:
    """Without it a bill due on Friday was "already past": the model took a day of its own for today."""
    monkeypatch.setattr(clock, "now", lambda: datetime(2026, 12, 14, 12, tzinfo=UTC))
    q = cast(
        Question,
        {
            "id": "bill",
            "module": "evidence",
            "kind": "words",
            "ask": "Until when?",
            "why": "The day",
            "options": [],
        },
    )
    for said in (reading.plan_messages("The flat", connected=[]), reading.words_messages(q, [], "By Friday")):
        assert "It is Monday 14 December 2026" in str(said[0]["content"])


def test_the_report_is_arranged_in_the_persons_language(daemon: Daemon) -> None:
    use_sql_records(daemon)
    sid = project(daemon)
    track(daemon, sid, 1)
    queue = block("q", "queue", "Tracks waiting", 8, binding={"kind": "track", "filter": {"verdict": None}})
    fake = Fake([json.dumps(composed(queue)), json.dumps(composed(queue))])
    compose.compose(daemon, fake, sid)
    assert language.HEADING not in str(fake.asked[0][0]["content"])
    daemon.settings.set_locale({"locale": "ar"})
    compose.compose(daemon, fake, sid, trigger="asked")
    assert language.json_lines("ar") in str(fake.asked[1][0]["content"])


def _imports(path: Path) -> set[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    out: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module:
            out.add(node.module)
            out.update(f"{node.module}.{a.name}" for a in node.names)
        elif isinstance(node, ast.Import):
            out.update(a.name for a in node.names)
    return out


def test_no_twin_is_told_the_apps_language() -> None:
    for path in (SRC / "twins").rglob("*.py"):
        assert "athena.language" not in _imports(path) and "athena.language" not in {
            m.rsplit(".", 1)[0] for m in _imports(path)
        }, path.name
