"""The language Athena writes to the person in (ADR 0089): the locale they chose in Settings (ADR 0082).

English needs no line, so an English turn's instructions are exactly what they were. Under Arabic, one
section of her instructions asks for Modern Standard Arabic, with names kept in Latin script and Western
digits, as the app sets its own words. It is read from Settings each time instructions are built, so a
change holds from her next call. The calls whose words the person reads carry it, each asking here for itself.
Nineteen places do: a chat turn, a meeting, a need's answer and a page of her journal answer in words
(`reply_lines`); the build-up, a need's overview, threads and details, the roadmap, its further goals, a
consult, the report and the reading of a project answer in JSON (`json_lines`). A JSON answer keeps its
keys, ids and option values as its schema gives them; only the words the person reads change language.

A twin is never told: it writes to other people in the person's own voice and language, learned from
their examples (`twins/voice.py`), whatever language the app is in.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import Locale

if TYPE_CHECKING:
    from athena.settings import Settings

HEADING = "## Language"
#: What marks an Arabic frame; the scripted engine reads it the way a model would.
ARABIC = "Modern Standard Arabic"
#: The names that stay in Latin script, as the app's own Arabic keeps them.
LATIN_NAMES = "Athena, Gmail, Slack, Outlook, WhatsApp, Claude, ChatGPT"

#: Her lines for a reply in words, per locale; English has none.
REPLY: dict[Locale, tuple[str, ...]] = {
    "en": (),
    "ar": (
        f"Write to the person in {ARABIC}: clear and warm, never word for word from English.",
        f"Keep the names of products and apps in Latin script, as they are ({LATIN_NAMES}).",
        "Write numbers, money, dates and times with Western digits (0-9).",
        "Quote a record, a name or someone's message in its own language, exactly as it is.",
    ),
}

#: Her lines for an answer in JSON the person reads parts of, per locale; English has none.
JSON: dict[Locale, tuple[str, ...]] = {
    "en": (),
    "ar": (
        f"Write every text the person reads (questions, labels, reasons, titles, notes) in {ARABIC}: "
        "clear and warm, never word for word from English.",
        "Keep every JSON key, id, option value and fixed schema word exactly as the schema gives it, "
        "in English.",
        f"Keep the names of products and apps in Latin script ({LATIN_NAMES}), and write numbers with "
        "Western digits (0-9).",
    ),
}


def _section(lines: tuple[str, ...]) -> str | None:
    return HEADING + "\n" + "\n".join(f"- {line}" for line in lines) if lines else None


def reply_lines(locale: Locale) -> str | None:
    """The section of her instructions for a reply in words; None in English."""
    return _section(REPLY[locale])


def json_lines(locale: Locale) -> str | None:
    """The section for a JSON answer whose words the person reads; None in English."""
    return _section(JSON[locale])


def of(settings: Settings) -> Locale:
    """The person's locale, as Settings reads it (unknown reads as English)."""
    return settings.locale()["locale"]


def asks_arabic(system: str) -> bool:
    """Whether a frame asks for Arabic: what the scripted engine answers in."""
    return HEADING in system and ARABIC in system
