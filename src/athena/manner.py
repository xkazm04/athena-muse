"""Athena's own manner: how she speaks to the person (ADR 0040).

Four preferences the person sets on Athena's page: length, warmth, willingness to challenge and check-ins.
They become a few lines of her instructions in every turn she speaks in (`turn._frame`). One rule is
not a preference: she never starts an emotional check-in; feelings are talked about when the person
raises them.

This is hers alone. A twin speaks to other people in the person's voice from its own dials
(`twins/style.py`, compiled by `twins/voice.py`); nothing here reads a twin's dials, and no twin
reads this. One never teaches the other.
"""

from __future__ import annotations

from athena.contracts import (
    TONE_DIAL_MAX,
    TONE_DIAL_MIN,
    HearingTone,
    Manner,
    MannerChallenge,
    MannerCheckins,
    MannerLength,
    MannerWarmth,
    TalkingTone,
    Tone,
    WritingTone,
)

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


#: After the preferences, outside any project: there she is company too (partner/voice.py).
TALKING = 'While just talking, "Just talking" below takes the place of the length and the tone above.'


def instructions(manner: Manner, *, talk: bool = False) -> str:
    """Her instructions for this manner: a heading and one line per preference, then the rule that
    holds whatever they say. `talk`: outside any project, where the length and the tone give way while the
    person just talks; challenge, check-ins and the rule stand as they are."""
    lines = (
        LENGTH[manner["length"]],
        WARMTH[manner["warmth"]],
        CHALLENGE[manner["challenge"]],
        CHECKINS[manner["checkins"]],
        NEVER,
        *((TALKING,) if talk else ()),
    )
    return "## How to speak to this person\n" + "\n".join(f"- {line}" for line in lines)


# --- the tone's writing dials over the manner (ADR 0082) ------------------------------------------------
# Each of the manner's three steps reads as dial 1, 2 or 3 of 0 to 4; a dial reads back as the low step
# from 0 to 1, the middle at 2 and the high step from 3 to 4. Brevity runs the other way to length
# (brief is high brevity), and initiative reads from check-ins.

WARMTH_STEPS: tuple[MannerWarmth, MannerWarmth, MannerWarmth] = ("plain", "friendly", "warm")
BREVITY_STEPS: tuple[MannerLength, MannerLength, MannerLength] = ("detailed", "balanced", "brief")
CHALLENGE_STEPS: tuple[MannerChallenge, MannerChallenge, MannerChallenge] = ("rarely", "sometimes", "often")
INITIATIVE_STEPS: tuple[MannerCheckins, MannerCheckins, MannerCheckins] = ("off", "sometimes", "often")

#: Until the voice and setup tracks store them: text only, and the keyboard hears the person.
DEFAULT_TALKING: TalkingTone = {"mode": "text", "speed": 1.0, "detail": "short", "delivery": "friendly"}
DEFAULT_HEARING: HearingTone = {"mode": "type", "hold_key": "ControlRight"}


def _dial[W: str](steps: tuple[W, W, W], value: W) -> int:
    return steps.index(value) + 1


def _step[W: str](steps: tuple[W, W, W], dial: int) -> W:
    if not TONE_DIAL_MIN <= dial <= TONE_DIAL_MAX:
        raise ValueError(f"a dial runs from {TONE_DIAL_MIN} to {TONE_DIAL_MAX}")
    return steps[0] if dial <= 1 else steps[1] if dial == 2 else steps[2]


def writing_of(manner: Manner) -> WritingTone:
    """The four writing dials as the stored manner reads."""
    return {
        "warmth": _dial(WARMTH_STEPS, manner["warmth"]),
        "brevity": _dial(BREVITY_STEPS, manner["length"]),
        "challenge": _dial(CHALLENGE_STEPS, manner["challenge"]),
        "initiative": _dial(INITIATIVE_STEPS, manner["checkins"]),
    }


def manner_of(writing: WritingTone) -> Manner:
    """The manner her instructions read for four dials: what storing the dials writes beside them."""
    return {
        "length": _step(BREVITY_STEPS, writing["brevity"]),
        "warmth": _step(WARMTH_STEPS, writing["warmth"]),
        "challenge": _step(CHALLENGE_STEPS, writing["challenge"]),
        "checkins": _step(INITIATIVE_STEPS, writing["initiative"]),
    }


def tone_of(manner: Manner) -> Tone:
    """The tone Settings shows: the writing dials read from the manner, and talking and hearing at
    their defaults until they are stored."""
    return {
        "writing": writing_of(manner),
        "talking": DEFAULT_TALKING.copy(),
        "hearing": DEFAULT_HEARING.copy(),
    }
