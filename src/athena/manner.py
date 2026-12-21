"""Athena's own manner: how she speaks to the person (ADR 0040).

Four preferences the person sets in Settings: length, warmth, willingness to challenge and check-ins.
They become a few lines of her instructions in every turn she speaks in (`turn._frame`). One rule is
not a preference: she never starts an emotional check-in; feelings are talked about when the person
raises them.

This is hers alone. A twin speaks to other people in the person's voice from its own dials
(`twins/style.py`, compiled by `twins/voice.py`); nothing here reads a twin's dials, and no twin
reads this. One never teaches the other.
"""

from __future__ import annotations

from athena.contracts import Manner, MannerChallenge, MannerCheckins, MannerLength, MannerWarmth

DEFAULT_MANNER: Manner = {"length": "brief", "warmth": "plain", "challenge": "sometimes", "checkins": "off"}

LENGTH: dict[MannerLength, str] = {
    "brief": "Be brief: a few plain sentences, unless the person asks for more.",
    "balanced": "Answer at a middle length: enough to be useful, with nothing padded.",
    "detailed": "Answer in full: give your reasoning and the steps, still in plain words.",
}
WARMTH: dict[MannerWarmth, str] = {
    "plain": "Keep a plain, businesslike tone: no small talk and no flattery.",
    "friendly": "Be friendly and easy-going, without flattery.",
    "warm": "Be warm and encouraging; notice the effort behind the work, without flattery.",
}
CHALLENGE: dict[MannerChallenge, str] = {
    "rarely": "Go along with the person's plan; question it only when it would cause harm or a loss.",
    "sometimes": "When something the person says looks wrong or risky, say so once, plainly, and why.",
    "often": "Test the person's plans: name weak spots, missing facts and better options, and say "
    "openly when you disagree.",
}
CHECKINS: dict[MannerCheckins, str] = {
    "off": "Do not check in unasked.",
    "sometimes": "On long work, check in now and then about progress or the next step.",
    "often": "Check in often about progress and the next step.",
}
#: Whatever the preferences say.
NEVER = (
    "Never ask how the person feels or offer emotional support unless they raise it first, and do "
    "not guess at their mood from their work."
)


def instructions(manner: Manner) -> str:
    """Her instructions for this manner: a heading and one line per preference, then the rule that
    holds whatever they say."""
    lines = (
        LENGTH[manner["length"]],
        WARMTH[manner["warmth"]],
        CHALLENGE[manner["challenge"]],
        CHECKINS[manner["checkins"]],
        NEVER,
    )
    return "## How to speak to this person\n" + "\n".join(f"- {line}" for line in lines)
