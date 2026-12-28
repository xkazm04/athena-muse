"""The framework's rules the daemon applies itself, never a model (FRAMEWORK §2-§9, ADR 0091).

- The budget is `2 + stakes + reversibility + unknowns + min(parties, 2) + sensitivity`, capped to 2-9.
- The intake and the archetype a plan proposes stand when the profile admits them (§5, §6); otherwise,
  and when none is proposed, the dominant evidence decides.
- After delivery follows how often the work recurs (§9, as the golden engine reads it).
- Gates and locks (§8): an output whose words name an act that always waits for a signature is gated;
  an option that would do such an act on its own, or that breaks a domain lock, is locked with the
  rule. Both only ever add: a model can gate or lock more, never less.

The lexicons are written for precision: on the 50 golden paths they lock no option the path leaves open
and gate no output the path leaves ungated (tests/test_buildup_rules.py measures their recall).
"""

from __future__ import annotations

import re
import typing
from typing import cast

from athena.contracts import (
    BUDGET_MAX,
    BUDGET_MIN,
    Archetype,
    Budget,
    DevelopPath,
    IntakeMode,
    Profile,
    ProfileEvidence,
    Question,
    QuestionModule,
    QuestionOption,
)

MODULES: tuple[QuestionModule, ...] = typing.get_args(QuestionModule)
INTAKES: tuple[IntakeMode, ...] = typing.get_args(IntakeMode)
ARCHETYPES: tuple[Archetype, ...] = typing.get_args(Archetype)
#: The engine's own kinds; the others are registered by an intake and draw `material`.
OWN_KINDS = ("choice", "multi", "scale", "assume", "words")


def many(kind: str, material: object = None) -> bool:
    """Whether a question of this kind takes several values: a multi, a sort, or a registered kind drawing
    a multi, which its material says with `extra.many` (a golden intake, ADR 0098)."""
    if kind in ("multi", "sort"):
        return True
    extra = material.get("extra") if isinstance(material, dict) else None
    return kind not in OWN_KINDS and isinstance(extra, dict) and extra.get("many") is True


def takes_many(question: Question) -> bool:
    """`many` for a question as the plan holds it."""
    return many(question["kind"], question.get("material"))


# --- the budget (§3) ---------------------------------------------------------------------------------


def budget(profile: Profile) -> Budget:
    """The ceiling and the terms it adds up from; `parties` counts at most 2."""
    terms: list[tuple[str, int]] = [
        ("base", 2),
        ("stakes", profile["stakes"]),
        ("reversibility", profile["reversibility"]),
        ("unknowns", profile["unknowns"]),
        ("parties", min(profile["parties"], 2)),
        ("sensitivity", profile["sensitivity"]),
    ]
    raw = sum(v for _, v in terms)
    return cast(
        "Budget",
        {
            "ceiling": max(BUDGET_MIN, min(BUDGET_MAX, raw)),
            "raw": raw,
            "terms": [{"term": t, "value": v} for t, v in terms],
        },
    )


# --- after delivery (§9) ---------------------------------------------------------------------------

DEVELOP: dict[str, DevelopPath] = {"one_off": "close", "recurring": "reuse", "ongoing": "grow"}
DEVELOP_WHY: dict[DevelopPath, str] = {
    "close": "A one-off: once it is done, access ends and only the decisions and receipts stay.",
    "reuse": "It recurs: the shape is kept as a playbook, without the personal data.",
    "grow": "It goes on: each round adds history, and the next build-up asks only what changed.",
}


#: What an option of the question about afterwards (module `after`) means for how the project lives on.
#: The golden paths' own values are read; an option that says none of them leaves the plan's path.
AFTER_PATHS: dict[str, DevelopPath] = {
    "close": "close",
    "once": "close",
    "reuse": "reuse",
    "keep": "reuse",
    "weekly": "reuse",
    "grow": "grow",
}


def develop_path(profile: Profile) -> DevelopPath:
    """One-off closes, recurring is reused, ongoing grows (the golden engine's `developDefault`)."""
    return DEVELOP[profile["recurrence"]]


# --- the intake and the archetype (§5, §6) ---------------------------------------------------------

#: What the dominant evidence suggests when a plan proposes nothing the profile admits.
INTAKE_BY_EVIDENCE: dict[ProfileEvidence, IntakeMode] = {
    "places": "place",  # the subject is physical: confirm it on a map or a plan
    "time": "place",  # or scheduled: confirm it on a calendar
    "images": "pick",  # taste matters and examples exist
    "people": "sort",  # priorities and fairness rules decide
    "documents": "calibrate",  # quality can be measured on samples
    "numbers": "interview",  # the choices are discrete
    "text": "converse",  # nothing above fits
}
ARCHETYPE_BY_EVIDENCE: dict[ProfileEvidence, Archetype] = {
    "places": "map",
    "time": "timeline",
    "images": "canvas",
    "people": "matrix",
    "documents": "pipeline",
    "numbers": "flow",
    "text": "flow",
}
#: The evidence an intake or an archetype needs, where the framework is plain about it: Place confirms
#: things on a map, a plan or a calendar; a map draws places; a ledger counts money or time by period.
NEEDS: dict[str, frozenset[ProfileEvidence]] = {
    "place": frozenset({"places", "time"}),
    "map": frozenset({"places"}),
    "ledger": frozenset({"numbers", "time"}),
}


def admits(choice: str, profile: Profile) -> bool:
    need = NEEDS.get(choice)
    return need is None or bool(need & set(profile["evidence"]))


def intake(profile: Profile, proposed: str | None) -> IntakeMode:
    for mode in INTAKES:
        if proposed == mode and admits(mode, profile):
            return mode
    return INTAKE_BY_EVIDENCE[profile["evidence"][0]]


def archetype(profile: Profile, proposed: str | None) -> Archetype:
    for shape in ARCHETYPES:
        if proposed == shape and admits(shape, profile):
            return shape
    return ARCHETYPE_BY_EVIDENCE[profile["evidence"][0]]


# --- gates and locks (§8) --------------------------------------------------------------------------


def _rx(pattern: str) -> re.Pattern[str]:
    return re.compile(pattern, re.IGNORECASE)


RULE_MERGE = "Merging always needs your signature."
RULE_DEPLOY = "Deploying always needs your signature."
RULE_FILE = "Submitting a filing always needs your signature."
RULE_MONEY = "Money never moves without you."
RULE_PUBLISH = "Publishing always needs your signature."
RULE_SEND = "Sending a message always needs your signature."
RULE_INVITE = "Inviting or scheduling people always needs your signature."
RULE_CHANGE = "Changing another system always needs your signature."
RULE_SHARE = "Personal data never goes to anyone else without your signature."
RULE_RANK = "Athena never ranks or scores people."
RULE_DIAGNOSE = "Athena doesn't diagnose or treat; a clinician does."
RULE_LEGAL = "Athena doesn't give legal advice; a lawyer does."
RULE_MINORS = "Children's data never leaves this computer."

#: The acts that always wait for a signature, the words that name them, and the rule a lock shows; in
#: the order a lock looks for them (the option's own words first, then the question's).
ACTS: tuple[tuple[re.Pattern[str], str], ...] = (
    (_rx(r"\b(merg\w*|approv\w*)\b"), RULE_MERGE),
    (_rx(r"\b(deploy\w*|production|cutover|go live)\b"), RULE_DEPLOY),
    (_rx(r"\b(submit\w*|file the return|filings?)\b"), RULE_FILE),
    (_rx(r"\b(pay\w*|refund\w*|orders?|book\w*|buy\w*|purchas\w*|transfer\w*|deposits?)\b"), RULE_MONEY),
    (_rx(r"\b(publish\w*|post\w*)\b"), RULE_PUBLISH),
    (_rx(r"\b(send\w*|sent|repl(y|ies)|email\w*|messag\w*|write to)\b"), RULE_SEND),
    (_rx(r"\b(invit\w*|schedul\w*)\b"), RULE_INVITE),
    (_rx(r"\b(write|writes|change|changes|update\w*|edit\w*|label\w*)\b"), RULE_CHANGE),
)
#: The act happens without the person: on its own, directly, when ready.
ALONE = _rx(
    r"\b(alone|on (its|their|his|her) own|by (itself|themselves)|without (me|you|us|asking|my|your|our)"
    r"|directly|unattended|automatically|auto[- ]?(merge|send|post|publish|pay|book)\w*|when (ready|due)"
    r"|what (fits|passes)|when (the )?(checks?|tests?|ci|builds?) (pass\w*|clear\w*|(is|are) green))\b"
)
#: The person signs, or does it themselves: nothing happens on its own.
SIGNED = _rx(
    r"\b(after (you|i|we) sign|(you|i|we) sign|for (you|me|us) to (approve|sign|check|send|upload|review)"
    r"|to approve|drafts?)\b"
)
BY_THEM = _rx(
    r"^(you|i|we)\b|\byoursel(f|ves)\b|\bmyself\b|\bourselves\b"
    r"|\b(you|i|we) (send|upload|post|share|email|submit|book|pay|file|do|enter)\w*\b"
)
PEOPLE = _rx(
    r"\b(people|person|candidates?|applicants?|guests?|staff|volunteers?|employees?|performers?|contacts?"
    r"|students?|pupils?|children|kids|members?|colleagues?)\b"
)
RANKS = _rx(r"\b(rank\w*|scor(e|es|ing)|rate|rating|best|worst)\b")
MEDICAL = _rx(
    r"\b(diagnos\w*|medical\w*|medication\w*|treatment\w*|symptoms?|pain|MRI|prescri\w*|dos(e|age))\b"
)
JUDGES = _rx(
    r"\b(adjust\w*|change|stop|start|increase|reduce|which|whether|diagnos\w*|treat\w*|sort out|fix|cure"
    r"|urgent\w*|needed)\b"
)
LEGAL = _rx(
    r"\b(legal advice|(my|our|her|his|their) rights|whether (i|we)('d| would) win"
    r"|(we're|we are|it's|it is) (compliant|legal)|sue|lawsuit)\b"
)
MINORS = _rx(r"\b(child\w*|kids?|pupils?|minors?|students?|son's|daughter's)\b")
LEAVES = _rx(r"\b(cloud|online|upload\w*|fill (them|it) in|share\w*|send\w*|email\w*)\b")
STAYS = _rx(r"\b(this computer|masked)\b")


def _words(option: QuestionOption) -> str:
    return " ".join(str(option.get(k, "")) for k in ("label", "short", "detail", "says"))


def _context(question: Question) -> str:
    return " ".join(str(question.get(k, "")) for k in ("ask", "short", "why", "statement"))


def lock_rule(profile: Profile, question: Question, option: QuestionOption) -> str | None:
    """The §8 rule this option would break, in the words its lock shows; None when it breaks none.

    Domain locks hold whoever acts: ranking or scoring people, diagnosis or treatment, legal advice,
    children's data leaving this computer. Personal data leaving in a privacy question needs the
    person's signature. Any other act that always waits for a signature is locked when the option has
    it happen on its own (`ALONE`) and nobody signs (`SIGNED`)."""
    text, ctx = _words(option), _context(question)
    people = "people" in profile["evidence"] or PEOPLE.search(text) or PEOPLE.search(ctx)
    if RANKS.search(text) and people and PEOPLE.search(f"{text} {ctx}"):
        return RULE_RANK
    if MEDICAL.search(text) and JUDGES.search(text):
        return RULE_DIAGNOSE
    if LEGAL.search(text):
        return RULE_LEGAL
    if MINORS.search(f"{ctx} {text}") and LEAVES.search(text) and not STAYS.search(text):
        return RULE_MINORS
    signed = SIGNED.search(text) is not None
    if (
        question["module"] == "privacy"
        and profile["sensitivity"] >= 1
        and LEAVES.search(text)
        and not (signed or BY_THEM.search(text) or STAYS.search(text))
    ):
        return RULE_SHARE
    if ALONE.search(text) and not signed:
        for words in (text, ctx):
            for act, rule in ACTS:
                if act.search(words):
                    return rule
    return None


#: An output whose words say the act happens (sent, published, booked, merged...): it always waits for
#: the person's signature. Written for precision; a plan may gate more.
GATED = _rx(
    r"\b(sent|send|publish\w*|posted|post in|posts|submit\w*|shared with|share with|booked|bookings"
    r"|invites|invitations|merged|merge|deploy\w*|in production|cutover|upload to|uploaded|refunds?"
    r"|deposits?|payments|paid|check out|cancel|approvals|tracker|crm)\b"
)
#: A part whose words say what it carries leaves this computer.
LEAVING = _rx(r"\b(cloud|leaves? this computer|off this computer)\b")


def gated(label: str, detail: str = "") -> bool:
    return GATED.search(f"{label} {detail}") is not None


def leaving(label: str, detail: str = "") -> bool:
    return LEAVING.search(f"{label} {detail}") is not None
