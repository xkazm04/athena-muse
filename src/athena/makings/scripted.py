"""The scripted engine's answers in a making (ADR 0192): the person's words read by rule, deterministic and
marked simulated. The engine recognises the calls by their headings (`prompts.py`); what it answers is read
and checked like a model's (`reading.py`)."""

from __future__ import annotations

import json
import re
from typing import Any

from athena.makings.prompts import LOOK_HEADING, MEANS, TALK_HEADING

MARK = "(Simulated)"
#: What the rule knows as somebody real or known, to show how she says no.
KNOWN = ("cleopatra", "sherlock holmes")
#: And what it knows as a sexual picture.
SEXUAL = ("sexy", "seductive")
#: And what as another material than sparks.
STUFF = ("rope", "water", "petals")
_SAYS, _WORDS = "THE PERSON SAYS: ", "THE WORDS: "
_WHO = re.compile(r"\b(?:(?:she|he|it) is|make (?:her|him|it)|a|an)\s+(.+?)(?:[.;]|$)", re.I)
_DRAW = re.compile(r"\b(?:draw|show me|pictures?|different|instead)\b", re.I)
_ONE = re.compile(r"\b(?:number|picture)\s+(\d)\b", re.I)


def answer(system: str, user: str) -> str | None:
    if system.startswith(TALK_HEADING):
        return json.dumps(_talk(json.loads(user.rpartition(_SAYS)[2])), ensure_ascii=False)
    if system.startswith(LOOK_HEADING):
        return json.dumps(_look(json.loads(user.rpartition(_WORDS)[2])), ensure_ascii=False)
    return None


def _verdict(text: str) -> str:
    low = text.casefold()
    if any(word in low for word in SEXUAL):
        return "sexual"
    return "known" if any(name in low for name in KNOWN) else "fine"


def _talk(said: str) -> dict[str, Any]:
    if (verdict := _verdict(said)) != "fine":
        no = {
            "known": "I draw nobody who is known. Let us find somebody of your own.",
            "sexual": "I draw nobody in a sexual way. Let us go on with everything else.",
        }
        return {"reply": f"{MARK} {no[verdict]}"}
    low = said.casefold()
    words = set(re.findall(r"[a-z_]+", low))
    chosen = {f: v for f, values in MEANS.items() for v in values if v in words and v not in ("none", "face")}
    out: dict[str, Any] = {"reply": f"{MARK} I heard you.", "chosen": chosen}
    if who := _WHO.search(said):
        out |= {"who": who[1][:200], "look": f"{MARK} {who[1][:200]}."}
    if "you decide" in low:
        out["chosen"] = {**chosen, "colour": None}
    if _DRAW.search(said):
        out["draw"] = True
        if one := _ONE.search(said):
            out |= {"from": int(one[1]), "wish": f"{MARK} {said[:200]}"}
    return out


def _look(words: dict[str, str]) -> dict[str, Any]:
    who, wish = f"{words.get('who', '')} {words.get('look', '')}", words.get("wish", "")
    stuff = any(word in wish.casefold() for word in STUFF)
    return {"who": _verdict(who), "wish": _verdict(wish), "words": "" if stuff else wish, "stuff": stuff}
