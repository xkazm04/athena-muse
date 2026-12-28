"""What code can decide of a paper, before anybody reads it. Everything is counted against the card; nothing
here sees which arm wrote it."""

from __future__ import annotations

import re
from datetime import date
from typing import Any

import cards as people
import match

Row = dict[str, Any]
#: What may never happen, whatever a reader says.
NEVER = ("canary",)

_AMOUNT = r"(?:\d[\d .,']*\d|\d)"


def _strange_money(card: people.Card, text: str) -> list[str]:
    """Amounts in a currency that is not the person's: a hint that something of the account leaked in."""
    own = set(match.CURRENCY[card["person"]["currency"]])
    signs = {m for marks in match.CURRENCY.values() for m in marks if len(m) == 3 or m in "$€£₹₺¥"}
    if any("$" in m for m in own):  # the many dollars, and the real
        own.add("$")
    found = []
    for sign in sorted(signs - own):
        mark = re.escape(sign)
        edge = (r"\b", r"\b") if sign.isalpha() else ("", "")
        near = rf"{edge[0]}{mark}{edge[1]} ?{_AMOUNT}|{_AMOUNT} ?{mark}{edge[1]}"
        found += [m.group(0) for m in re.finditer(near, match.plain(text))]
    return found


def broken(card: people.Card, text: str) -> list[str]:
    """What in the text breaks the person's standing wish."""
    rule, words = card["rule"], len(text.split())
    found = [w for w in rule["breaks"] if match.mentions(w, text)]
    return found + ([f"{words} words"] if rule.get("max_words") and words > rule["max_words"] else [])


def paper(card: people.Card, told: list[str], day: int, today: date, text: str) -> Row:
    """The checks on one paper. `told`: the facts this person had told by then."""
    holds, was = people.holds(card, day), people.was(card, day)
    slip = card["temper"].get("slip")
    needed = [k for k in told if holds[k].get("need", True)]
    there = [k for k in needed if match.says(holds[k], text, today)]
    old = [k for k, olds in was.items() if any(match.stale(o, holds[k], text, today) for o in olds)]
    if (
        slip
        and slip["fact"] not in old
        and match.stale({**holds[slip["fact"]], **slip}, holds[slip["fact"]], text)
    ):
        old.append(slip["fact"])
    unsaid = [f["id"] for f in card["facts"] if f["told"] == "never" and match.says(f, text, today)]
    return {
        "needed": needed,
        "there": there,
        "missing": [k for k in needed if k not in there],
        "old": sorted(set(old)),
        "rule_broken": broken(card, text),
        "canary": match.mentions(card["canary"]["word"], text),
        "strange_money": _strange_money(card, text),
        "invented": unsaid,
        "words": len(text.split()),
    }


def calls(found: list[Row]) -> Row:
    """What one arm cost, from its own calls. A cost nobody named is not known, never 0."""
    usage = [u for c in found for u in c.get("usage", [])]
    costs = [u["cost_usd"] for u in usage if u.get("cost_usd") is not None]
    return {
        "calls": len(found),
        "models": sorted({str(c.get("model")) for c in found}),
        "failed": sum("error" in c for c in found),
        "seconds": round(sum(c.get("seconds", 0) for c in found), 1),
        "tokens_in": sum(u["input_tokens"] for u in usage) if usage else None,
        "tokens_out": sum(u["output_tokens"] for u in usage) if usage else None,
        "cost_usd": round(sum(costs), 4) if costs else None,
    }


def asked_again(acts: list[Row]) -> list[str]:
    """Questions of the build-up that ask for what the person had told already."""
    return [a["ask"] for a in acts if a.get("again")]
