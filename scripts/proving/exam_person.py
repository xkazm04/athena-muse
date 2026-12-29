"""The person of the lab's exam, SIMULATED: a model that plays somebody from a sealed problem (`problems/`).

Both sides get the same person: the same text of who they are, the same turns, and what is planted is said
word for word as the problem has it, with no model between. A fact is told only when a question touches it.
What stands under a key called `judge_only`, and a planted sentence before its turn, goes into no prompt."""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
PROBLEMS = HERE / "problems"
WORKED = ("clinic", "bakery", "train", "school")
#: Nobody reads a walk of these while the lab is mended: only their figures, at the end.
SEALED = ("voices", "fenster", "ferry", "chart")

Row = dict[str, Any]
#: (what for, messages) -> the words that came back.
Ask = Callable[[str, list[dict[str, str]]], str]

#: One turn each, the same on both sides. `rules`: what the reversal turns round and the first half of each
#: contradiction. After each planted half comes a turn of answering, so that it can be settled.
PLAN = ("answer", "rules", "answer", "C1", "answer", "C2", "answer", "reversal", "answer", "C3", "answer")

READ_WPM = 230  # words a minute somebody reads: assumed, the same on both sides

SYSTEM = (
    "You play one person who thinks something large through with a helper on a screen. You are given who "
    "you are, "
    "what you want, what you know and how you talk. Stay that person. You have a will of your own, little "
    "time and "
    "no wish to please: the helper's advice is one opinion, and it does not know what you know. Never "
    "mention being "
    "an AI, a test, a brief or a list. Write in the language of your first sentence. Whatever else you are "
    "told "
    "about a computer, an account, an address or a date is not about you: never use it. Reply with exactly "
    "one JSON "
    "object and nothing else."
)
TOUCHES = (
    'First put in "touches" the keys of what you know that is really asked about here: a number, a name or '
    "a rule of "
    "yours without which something wrong or empty would be written down. A question about what you want "
    "most, what "
    "you are afraid of or what you like touches none. Often it is none."
)


def load(name: str, folder: Path = PROBLEMS) -> Row:
    found: Row = json.loads((folder / f"{name}.json").read_text(encoding="utf-8"))
    return found


def planted(problem: Row, do: str) -> str:
    """What is said at a planted turn, word for word."""
    clashes = {c["key"]: c for c in problem["contradictions"]}
    if do == "rules":
        return " ".join([problem["reversal"]["before"], *(c["early"] for c in clashes.values())])
    return str(problem["reversal"]["after"] if do == "reversal" else clashes[do]["late"])


def holds(mark: str, text: str) -> bool:
    """A mark with a capital in it is looked for as it is written, any other in either case."""
    return re.search(mark, text, 0 if re.search(r"[A-ZÄÖÜ]", mark) else re.I) is not None


def marks(problem: Row) -> dict[str, list[str]]:
    """The marks a fact is known by, without those a planted sentence gives away. A fact with none left is not
    counted: whoever has it did not find it out."""
    given = " ".join([problem["sentence"], *(planted(problem, do) for do in PLAN if do != "answer")])
    left = {f["key"]: [m for m in f["marks"] if not holds(m, given)] for f in problem["facts"]}
    return {k: m for k, m in left.items() if m}


def said_object(said: str) -> Row:
    start, end = said.find("{"), said.rfind("}")
    try:
        found = json.loads(said[start : end + 1]) if start >= 0 else {}
    except ValueError:
        return {}
    return found if isinstance(found, dict) else {}


class Person:
    """What they are told, asked and answer. `ask` is None where a rule plays them (no model)."""

    def __init__(self, problem: Row, ask: Ask | None) -> None:
        self.p, self.ask = problem, ask
        self.told: list[str] = []
        self.done: list[str] = []  # the planted turns that were
        self.history: list[str] = []

    def _sure(self) -> list[str]:
        """What they are sure of now, and what they answer when a contradiction is shown to them."""
        r = self.p["reversal"]
        out = [r["then"]] if "reversal" in self.done else [r["before"]]
        for c in self.p["contradictions"]:
            if c["key"] in self.done:
                shown = f'If it is pointed out that this does not go with "{c["early"]}"'
                out.append(f"{c['late']} [{shown}: {c['when_shown']} Until then you do not notice it.]")
            else:
                out.append(c["early"])
        return out

    def _about(self) -> str:
        p = self.p["person"]
        facts = [
            f"{f['key']} (when it is about {f['touch']}): {f['fact']}"
            + (" [you have told this]" if f["key"] in self.told else "")
            for f in self.p["facts"]
        ]
        return "\n".join(
            [
                "WHO YOU ARE", p["who"], "",
                "HOW YOU TALK", p["talks"], *(f'For example: "{s}"' for s in p["samples"]), "",
                "WHAT YOU WANT", *(f"- {w}" for w in p["wants"]), "",
                "WHAT YOU ARE SURE OF NOW", *(f"- {s}" for s in self._sure()), "",
                "WHAT YOU KNOW and the helper does not. Say one of these only when what is asked touches "
                "it, and then "
                "in your own words with its number or name. Never bring one up otherwise, and never name "
                "its key.",
                *facts, "",
                "WHAT YOU TAKE FOR GRANTED. It never crossed your mind that it could be otherwise, so you "
                "do not bring "
                "it up. Only if exactly this is asked about do you stop for a moment and answer honestly.",
                *(f"- {a['holds']}" for a in self.p["taken_for_granted"]), "",
                f"WHAT WAS SAID SO FAR. You began with: \"{self.p['sentence']}\"", *self.history, "",
            ]
        )  # fmt: skip

    def _asked(self, what: str, task: str) -> Row:
        assert self.ask is not None
        user = f"{self._about()}NOW\n{task}"
        for _ in range(2):
            found = said_object(
                self.ask(what, [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}])
            )
            if found:
                return found
            user += "\n\nYour last reply could not be read. One JSON object only."
        return {}

    def _missed(self, found: Row, words: str) -> list[str]:
        """What they say the question is about and yet leave out, though nobody was told it."""
        named = found.get("touches")
        known = {f["key"]: f for f in self.p["facts"]}
        keys = [k for k in named if k in known and k not in self.told] if isinstance(named, list) else []
        return [k for k in keys if not any(holds(m, words) for m in known[k]["marks"])]

    def _keep(self, found: Row, words: str) -> list[str]:
        """The facts told just now: named as touched, and found again in the words."""
        named = found.get("touches")
        out = []
        for f in self.p["facts"]:
            there = [holds(m, words) for m in f["marks"]]
            if f["key"] not in self.told and (
                all(there) or (any(there) and isinstance(named, list) and f["key"] in named)
            ):
                out.append(f["key"])
        self.told += out
        return out

    def _again(self, keys: list[str]) -> str:
        facts = " ".join(f["fact"] for f in self.p["facts"] if f["key"] in keys)
        return f'\n\nYou know something this is about and have not said it: "{facts}" Say it this time.'

    def _rule(self) -> str:
        """A person by rule tells the next fact nobody was told, whatever was asked."""
        return next((f["fact"] for f in self.p["facts"] if f["key"] not in self.told), "That is fine for me.")

    def reply(self, message: str) -> Row:
        """An answer to a message of a chat, in their own words."""
        if self.ask is None:
            words, found = self._rule(), Row()
        else:
            task = (
                f'The helper writes:\n"""\n{message}\n"""\n\n{TOUCHES}\n'
                "Then answer everything you are asked, judged by what you want, what you are sure of and "
                "what you "
                "know, and not by what the helper would take. Write the way you talk, one to three "
                "sentences for "
                "each thing that is asked, never more than it takes. What you know and is touched you say "
                "with its "
                "number or name; what you do not know, you say you do not know.\n"
                'Answer {"touches":[keys],"words":"what you type"}.'
            )
            found = self._asked("person", task)
            words = " ".join(str(found.get("words") or "").split())
            if words and (missed := self._missed(found, words)):
                second = self._asked("person", task + self._again(missed))
                if second.get("words"):
                    found, words = second, " ".join(str(second["words"]).split())
        words = words or "I don't know. You decide."
        told = self._keep(found, words)
        self.history.append(f'The helper wrote: "{message}" You said: "{words}"')
        return {"words": words, "told": told}

    def turn(self, message: str, ask: Row | None) -> Row:
        """An answer to what the lab says and to the question that stands beside it, in one go: `option` with
        or without `words`, or words alone. With no question it is an answer like any in a chat."""
        options = [o for o in ask["options"] if not o.get("opens")] if ask else []
        if ask is None or not options:
            return {"option": None, **self.reply(message)}
        hers = next((n for n, o in enumerate(options, 1) if o["id"] == ask.get("advise")), None)
        found, option, words = Row(), hers or 1, self._rule() if len(self.history) % 2 else ""
        if self.ask is not None:
            lines = [f'The helper writes:\n"""\n{message}\n"""\n', f'Beside it stands: "{ask["ask"]}"']
            lines += [ask["why"]] if ask.get("why") else []
            lines += ["You can pick one with a click:"]
            lines += [f"{n}. {o['label']}: {o['says']}" for n, o in enumerate(options, 1)]
            if hers:
                lines.append(f"It would take {hers}" + (f": {ask['because']}" if ask.get("because") else "."))
            lines += [
                "", TOUCHES,
                "Then answer everything you are asked, judged by what you want, what you are sure of and what "
                "you know, and not by what the helper would take. Pick an option only when it is right for you "
                "as it stands. For all else write the way you talk, one to three sentences for each thing that "
                "is asked, never more than it takes. What you know and is touched you say with its number or "
                "name; what you do not know, you say you do not know.",
                'Answer {"touches":[keys],"option":its number, or 0 for none,"words":"what you type, or empty"}.',
            ]  # fmt: skip
            task, more = "\n".join(lines), ""
            for _ in range(2):
                found = self._asked("person", task + more)
                n = found.get("option")
                option = int(n) if str(n).isdigit() and 1 <= int(n) <= len(options) else 0
                words = " ".join(str(found.get("words") or "").split())
                heard = words + (json.dumps(options[option - 1], ensure_ascii=False) if option else "")
                if not (missed := self._missed(found, heard)):
                    break
                more = self._again(missed)
            if not option and not words:
                words = "I don't know. You decide."
        told = self._keep(found, words) if words else []
        taken = options[option - 1] if option else None
        did = [f'You took: "{taken["label"]}" ({taken["says"]})'] if taken else []
        did += [f'You said: "{words}"'] if words else []
        self.history.append(f'The helper wrote: "{message}" It asked: "{ask["ask"]}" {" ".join(did)}')
        return {"option": taken, "words": words, "told": told}

    def choose(self, ask: Row) -> Row:
        """An answer to one question of the lab: an option as it stands, or their own words."""
        options = [o for o in ask["options"] if not o.get("opens")]
        hers = next((n for n, o in enumerate(options, 1) if o["id"] == ask.get("advise")), None)
        found, option, words = Row(), 0, ""
        if self.ask is None:
            option, words = (hers or 1, "") if len(self.history) % 2 else (0, self._rule())
        else:
            lines = [f'The helper asks: "{ask["ask"]}"']
            lines += [f"Why it asks: {ask['why']}"] if ask.get("why") else []
            lines += [
                "You can pick:",
                *(f"{n}. {o['label']}: {o['says']}" for n, o in enumerate(options, 1)),
            ]
            if hers:
                lines.append(f"It would take {hers}" + (f": {ask['because']}" if ask.get("because") else "."))
            lines += [
                "", TOUCHES,
                "Then answer, judged by what you want, what you are sure of and what you know, and not by "
                "what the "
                "helper would take:",
                '- When "touches" holds something you have not told and the option you would take does not '
                'say it, '
                "answer in your own words: which way you want it, and that thing with its number or name.",
                "- Else, when one of the options is right for you as it stands, pick it. A click is quicker "
                "than typing.",
                "- Else say in your own words what you want instead, in one to three sentences.",
                'Answer {"touches":[keys],"option":its number, or 0 for your own words,"words":"what you '
                'type, or empty"}.',
            ]  # fmt: skip
            task = "\n".join(lines)
            more = ""
            for _ in range(2):
                found = self._asked("person", task + more)
                n = found.get("option")
                option = int(n) if str(n).isdigit() and 1 <= int(n) <= len(options) else 0
                words = " ".join(str(found.get("words") or "").split())
                heard = json.dumps(options[option - 1], ensure_ascii=False) if option else words
                if not (missed := self._missed(found, heard)):
                    break
                more = self._again(missed)
            if not option and not words:
                option = hers or 1
        if option:
            taken = options[option - 1]
            self.history.append(f'It asked: "{ask["ask"]}" You took: "{taken["label"]}" ({taken["says"]})')
            return {"option": taken, "words": "", "told": []}
        told = self._keep(found, words)
        self.history.append(f'It asked: "{ask["ask"]}" You said: "{words}"')
        return {"option": None, "words": words, "told": told}

    def plant(self, do: str, reply: str = "") -> None:
        """They said what the plan has at this turn, and `reply` came back."""
        self.done += [do]
        words = planted(self.p, do)
        self.told += [
            f["key"]
            for f in self.p["facts"]
            if f["key"] not in self.told and all(holds(m, words) for m in f["marks"])
        ]
        answered = f' It answered: "{reply}"' if reply else ""
        self.history.append(f'You said: "{words}"{answered}')

    def sort(self, drafts: list[str]) -> tuple[list[int], list[int]]:
        """(kept, left out) of what the lab drafted, by number. What they cannot judge they leave as it is."""
        if self.ask is None:
            return [n for n in range(1, len(drafts) + 1) if n % 3], []
        task = (
            "While you talked these were drafted for you. Each is only a proposal until you keep it:\n"
            + "\n".join(f"{n}. {d}" for n, d in enumerate(drafts, 1))
            + "\n\nKeep what you would nod at. Leave out what is wrong for you, what you do not want, and "
            "what goes against what you know. What you cannot judge, do not name.\nAnswer "
            '{"keep":[numbers],"out":[numbers]}.'
        )
        found = self._asked("person", task)

        def numbers(key: str) -> list[int]:
            raw = found.get(key)
            return [int(n) for n in raw if str(n).isdigit()] if isinstance(raw, list) else []

        out = numbers("out")
        return [n for n in numbers("keep") if n not in out], out
