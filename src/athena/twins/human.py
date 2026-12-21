"""Honoring a request for a human (ADR 0036): a pure detector over the other side's last message.

When someone asks to talk to a person, or asks whether they are writing to a bot, the twin does not
answer: the conversation goes back to the person before any draft is written, as a money ask a never
line forbids does. The detector is code, not the model's reading, so no draft can talk its way past
it. It reads a few languages (English, German, French, Spanish, Czech), with and without accents,
and errs toward handing back: "I'd like to talk to you personally" is a request for the person too.
"""

from __future__ import annotations

import re
import unicodedata

# Every pattern runs on the message folded to lower case without accents, spaces squeezed.
_BOT = r"(bot|robot|chatbot|chat bot|ai|a\.i\.|machine|automated|program|chatgpt|gpt)"
_ASKS: tuple[tuple[str, str], ...] = (
    # English
    (
        r"\b(talk|speak|chat)\w*\s+(to|with)\s+(a|an|the|some|any)?\s*(real\s+|actual\s+|live\s+)?"
        r"(human|person|human being|somebody real|someone real)\b",
        "asked to talk to a person",
    ),
    (r"\b(a|an|the)\s+(real|actual|live)\s+(human|person|human being)\b", "asked for a real person"),
    (r"\b(human|person)\s+please\b", "asked for a person"),
    (r"^\W*(human|a human|person|a person|real person|a real person)\W*$", "asked for a person"),
    (r"\b(are|r)\s+(you|u)\s+(an?\s+)?real(\s+(person|human|human being))?\s*\?", "asked if they are real"),
    (
        rf"\b(are|r)\s+(you|u)\s+(an?\s+)?(human|person|assistant|{_BOT})\b",
        "asked whether they are writing to a bot",
    ),
    (
        rf"\b(is|was)\s+(this|that|it)\s+(an?\s+)?({_BOT}|auto-?reply|auto-?generated)\b",
        "asked whether they are writing to a bot",
    ),
    (rf"\b(written|sent|answered)\s+by\s+(an?\s+)?{_BOT}\b", "asked whether they are writing to a bot"),
    (
        rf"\bam\s+i\s+(talking|speaking|chatting|writing)\s+(to|with)\s+(an?\s+)?"
        rf"({_BOT}|computer|human|person|real person)\b",
        "asked whether they are writing to a bot",
    ),
    (
        r"\b(is|are)\s+(there\s+)?(a|any)\s+(human|person|real person)\s+"
        r"(reading|there|behind|on the other end)",
        "asked whether a person is there",
    ),
    (
        r"\b(hear|talk|speak)\s+(from|to|with)\s+(you|him|her|them)\s+"
        r"(directly|personally|yourself|himself|herself|themselves|in person)\b",
        "asked to hear from the person directly",
    ),
    (
        r"\brather\s+(hear|talk|speak)\s+(from|to|with)\s+(you|him|her|them)\b",
        "asked to hear from the person",
    ),
    # German
    (
        r"\bmit\s+(einem|einer)\s+(echten\s+|richtigen\s+)?(menschen|person|mitarbeiter|mitarbeiterin)\s+"
        r"(sprechen|reden|schreiben)\b",
        "asked to talk to a person",
    ),
    (
        r"\b(bist du|sind sie|ist das)\s+(ein|eine)?\s*(bot|roboter|ki|chatbot|mensch)\b",
        "asked whether it is a bot",
    ),
    # French
    (
        r"\bparler\s+(a|avec)\s+(un|une)\s+(vrai\s+|vraie\s+|etre\s+)?(humain|personne)\b",
        "asked to talk to a person",
    ),
    (
        r"\b(es-tu|es tu|etes-vous|etes vous|c'est|est-ce)\s+(un|une)?\s*(bot|robot|chatbot|humain|ia)\b",
        "asked whether it is a bot",
    ),
    # Spanish
    (
        r"\bhablar\s+con\s+(una persona|un humano|un ser humano|alguien real|una persona real)\b",
        "asked to talk to a person",
    ),
    (
        r"\b(eres|es usted)\s+(un|una)?\s*(bot|robot|chatbot|humano|ia|persona real)\b",
        "asked whether it is a bot",
    ),
    # Czech
    (
        r"\b(mluvit|hovorit|psat)\s+s\s+(clovekem|zivym clovekem|skutecnym clovekem)\b",
        "asked to talk to a person",
    ),
    (r"\b(jsi|jste|je to)\s+(robot|bot|chatbot|clovek|ai|umela inteligence)\b", "asked whether it is a bot"),
)
_COMPILED = tuple((re.compile(pattern), why) for pattern, why in _ASKS)


def folded(text: str) -> str:
    """Lower case, accents taken off, every run of white space one space."""
    bare = unicodedata.normalize("NFKD", text)
    bare = "".join(c for c in bare if not unicodedata.combining(c))
    return " ".join(bare.lower().split())


def asks_for_human(text: str) -> str | None:
    """Why this message asks for the person in plain words ("asked to talk to a person"), or None.
    Pure: the same words always get the same answer."""
    flat = folded(text)
    for pattern, why in _COMPILED:
        if pattern.search(flat):
            return why
    return None
