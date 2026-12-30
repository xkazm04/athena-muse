"""A sentence typed under a page: told, wished or asked, one call sorts it out (surface `page_say`). It
changes the page at once with one Undo, or is laid out in parts first, as the page has it (`change_mode`)."""

from __future__ import annotations

import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import replace
from functools import cache
from typing import TYPE_CHECKING, Any

from athena import calls
from athena.calls import Call
from athena.codes import said
from athena.connectors._fence import shut
from athena.contracts import (
    OwnFigureValue,
    OwnSet,
    PageLetter,
    PageRecord,
    PageSaid,
    PageTheme,
)
from athena.engine import EngineError
from athena.engine.cli import CallLimits
from athena.errors import ApiError
from athena.fill import state as filled
from athena.fill.talk import days
from athena.own import words as own_words
from athena.pages import box, can, laying, offered, run, versions, wish, write
from athena.pages.laying import Base, Laid, Plan
from athena.spend import Budget
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

#: So many records of each kind she reads whole when somebody types or enters something.
SHOWN = 60
#: One call is ended after this long: somebody waits for it.
CALL_S = 240.0
#: The longest sentence of hers that is shown.
SAY_MAX = 900
LETTER_MAX = 4000
#: So many looks the page wore before she is given, for "the old colours again".
LOOKS = 3

WHATS = ("told", "wished", "asked", "elsewhere", "not_done")
_PUT_IN = re.compile(r"\{([\w-]+(?::[^{}\s]{1,120})?)\}")


def typed(daemon: Daemon, space_id: str, words: str, about: list[str]) -> PageSaid:
    """`say`, for a window: why nobody could answer is said in words, and what was typed stays in the box."""
    try:
        return say(daemon, space_id, words, about)
    except EngineError as e:
        raise ApiError("engine_unavailable", e.reason) from None


def say(daemon: Daemon, space_id: str, words: str, about: list[str]) -> PageSaid:
    """What became of the words, while the person waits; `about`: what they had pointed at, "kind:key" or
    the key of a figure or a list. One sentence at a time in a project: 409 while another is read. Raises
    EngineError when nobody could answer; then nothing was changed."""
    with box.one(daemon, space_id):
        return _Sentence(daemon, space_id, words, about).read()


# --- what every call of the box shares -------------------------------------------------------------------


def call(daemon: Daemon, space_id: str, most_s: float = CALL_S) -> Call:
    limits = CallLimits(timeout_s=most_s)
    return Call(daemon, space_id, run.engine_for(daemon, space_id), Budget(space_id), limits)


def talk(daemon: Daemon, space_id: str) -> tuple[str, list[Any]]:
    fills = filled.get(daemon.store, space_id)
    told = (fills.body["talk"] if fills else "") or filled.talk(daemon.store, space_id)
    return told, fills.body["missing"] if fills else []


def nearest(own: OwnSet, records: list[PageRecord], words: str, about: Sequence[str]) -> list[PageRecord]:
    """The records in the order she is shown them, of which the first `SHOWN` of a kind are whole: what was
    pointed at, what the words name, then what changed last."""
    names = laying._names(own, records)
    said_ = words.casefold()
    turns = max((r["turn"] for r in records), default=0) + 1

    def rank(r: PageRecord) -> tuple[int, int]:
        ref = f"{r['kind']}:{r['key']}"
        called = names.get(ref, "").casefold()
        near = 0 if ref in about else 1 if len(called) > 2 and called in said_ else 2
        return near, turns - r["turn"]

    return sorted(records, key=rank)


def wrong_names(sentence: str, now: Laid) -> list[str]:
    """What stands between braces in a sentence of hers and is no figure or value of the project."""
    there = {f["id"] for f in now.figures} | {f"value:{v['key']}" for v in now.own["values"]}
    there |= {f"in_words:{f['id']}" for f in now.figures}
    return [m for m in _PUT_IN.findall(sentence) if m not in there]


@cache
def _rules() -> str:
    """How a figure, a list and a field are written, out of the text the set was made by."""
    text = write._text("stand.md")
    types = text[text.index("`type` is one of") : text.index("- **passed**")]
    rules = text[text.index("**A rule** is one of these.") : text.index("What stands in the examples was")]
    return f"A field and a value have a `type`: {types.strip()}\n\n{rules.strip()}"


@cache
def _told_to_answer() -> str:
    return "\n\n".join(
        (
            write._text("SAY.md"),
            f"# What a page can do today\n\n{can.text()}",
            f"# What a page stands on\n\n{_rules()}",
            write._text("CALLS.md"),
            write._text("THEME.md"),
        )
    )


def written(
    daemon: Daemon, space_id: str, plan: Plan, now: Base, words: str, of: Sequence[int] = ()
) -> tuple[Laid, int]:
    """The plan written, and the version of the page that is tried now, 0 for none: both or neither."""
    page = 0
    with daemon.records.batch(), daemon.store.tx():
        laid = laying.lay(daemon, space_id, plan, now.promise, words, of)
        if plan.page is not None:
            page = wish.begin(daemon, space_id, plan.page, words, laid.line)
    if page:
        run.wished(daemon, space_id)
    return laid, page


def _letter(
    answer: Mapping[str, Any], now: Base, words: str, told: str
) -> tuple[PageLetter | None, list[str]]:
    """The letter in an answer. A day in it that nobody named is no day of theirs: it has to be a gap."""
    given = answer.get("letter")
    if not isinstance(given, dict):
        return None, []
    text = "\n".join(" ".join(x.split()) for x in str(given.get("words") or "").strip().splitlines())
    if not 1 <= len(text) <= LETTER_MAX:
        return None, [f"`letter.words` has 1 to {LETTER_MAX} characters"]
    held = json.dumps([r["fields"] for r in now.records] + list(now.own["values"]), ensure_ascii=False)
    known = {*days(f"{words}\n{told}\n{held}\n{laying.today()}")}
    bad = [
        f'the letter names "{said_}", and nobody has told that day: leave a gap with what is missing, [[...]]'
        for day, said_ in days(text).items()
        if day not in known
    ]
    if bad:
        return None, bad
    return {"to": " ".join(str(given.get("to") or "").split())[:80], "words": text}, []


# --- one sentence ----------------------------------------------------------------------------------------


class _Sentence:
    def __init__(self, daemon: Daemon, space_id: str, words: str, about: list[str]) -> None:
        self.daemon, self.space, self.words, self.about = daemon, space_id, words, about
        self.base: Base = laying.base(daemon, space_id)
        self.box = box.get(daemon, space_id)
        self.html = versions.html(daemon, space_id, self.base.page) if self.base.page else ""
        self.cost = 0.0
        self.letter: PageLetter | None = None
        self.may = Params(daemon.settings).on("page_own_look")
        #: The looks of its own this page has worn, the one it wears now first; None: the window's.
        self.looks = self._looks()
        #: What she says when nothing but the look was wrong, twice.
        self.unworn = ""

    def _looks(self) -> list[PageTheme | None]:
        if not self.base.page or not self.may:
            return [None]
        every = versions.every(self.daemon, self.space)
        out = [v.get("theme") for v in every if v["n"] == self.base.page]
        for v in every:
            if v["n"] < self.base.page and (old := v.get("theme")) and old not in out:
                out.append(old)
        return out[: 1 + LOOKS]

    def read(self) -> PageSaid:
        asked, prompt = call(self.daemon, self.space), self._prompt()
        more, bad = "", list[str]()
        for tag in (None, "again"):
            got = asked.ask("writer", _told_to_answer(), prompt + more, "page_say", tag)
            self.cost += got.cost_usd or 0.0
            answer = calls.first_object(got.text, "say")
            if not isinstance(answer, dict):
                if asked.engine.simulated:
                    return self._told(laying.unmoved(self.base), "not_done", "Nothing was changed.", Plan())
                bad = [calls.json_error(got.text) or "there is no object with `what` and `say` in it"]
            else:
                out, bad = self._take(answer, got.text)
                if out is not None:
                    return out
            if tag and self.unworn:
                out = self._told(laying.unmoved(self.base), "not_done", self.unworn, Plan())
                self._remember(self.unworn, out["figures"], laying.unmoved(self.base))
                return out
            more = (
                "\n\nYour last answer was not taken, and nothing was changed:\n"
                + "\n".join(f"- {b}" for b in bad)
                + "\nGive the whole answer again, put right."
            )
            if isinstance(answer, dict) and "theme" in answer:
                more += (
                    "\nBeside `say` give `if_not`: one sentence they read should this look not be wearable"
                    " either. It says that the page looks as it did and nothing was changed."
                )
        raise ApiError("engine_unavailable", said("own.say.unread"))

    def _prompt(self) -> str:
        """What she is given: the page as it stands, what was said here before, and the words."""
        now, day = self.base, laying.today()
        said_, missing = talk(self.daemon, self.space)
        rows = nearest(now.own, now.records, self.words, self.about)
        parts = [write.told(said_, now.own, now.promise, rows, day, missing, SHOWN)]
        if self.html:
            parts.append(f"The page's code as it stands:\n```html\n{self.html}\n```")
            parts.append(self._look())
            kept = versions.every(self.daemon, self.space)
            seen = next((v["found"] for v in kept if v["n"] == now.page), [])
            if room := next((f.get("line", "") for f in seen if f["check"] == "room"), ""):
                parts.append(
                    "What stands in the first view of the overview, from which px to which from the top:\n"
                    f"<<<\n{shut(room)}\n>>>\nWhat you add there takes this room from something. Where it "
                    "does not fit, it stands in a view of its own, and `say` says where."
                )
        else:
            parts.append(
                "There is no page of yours yet: they see every record in a plain view. Give no changes to "
                "code. A wish about how it looks is `not_done`: the page is still to be written."
            )
        if self.box.body["talk"]:
            before = "\n".join(f"They: {x['said']}\nYou: {x['answer']}" for x in self.box.body["talk"])
            parts.append(f"What was said here before, the newest last:\n<<<\n{shut(before)}\n>>>")
        left = [x["sign"] for x in self.box.body["left"] if x["words"] == offered.same_words(self.words)]
        if left:
            parts.append(
                "You showed them this for the same words and they did not want it. Leave it out:\n"
                + "\n".join(f"- {x}" for x in left)
            )
        if self.about:
            parts.append(f"They pointed at: {', '.join(self.about)}")
        parts.append(f"They typed:\n<<<\n{shut(self.words)}\n>>>")
        return "\n\n".join(parts)

    def _look(self) -> str:
        now, *before = self.looks
        size = wish.letters(self.html)
        if now:
            said_ = f"The look the page wears, its own:\n{json.dumps(now, ensure_ascii=False)}"
        else:
            said_ = f"The page wears the look of the window, and its letters are {size:g} of the usual size."
            said_ += (
                " You cannot read the window's colours: they are the person's own choice."
                if self.may
                else " A look of its own is switched off in Settings"
                " (Give a project's page a look of its own): a wish for one is `not_done`, and `say` names"
                " that switch. Larger letters can be had."
            )
        if before:
            said_ += "\nIt wore before, the newest first:\n" + "\n".join(
                json.dumps(x, ensure_ascii=False) for x in before
            )
        return said_

    # --- the answer

    def _take(self, answer: Mapping[str, Any], text: str) -> tuple[PageSaid | None, list[str]]:
        """What becomes of an answer, or why it cannot be taken."""
        what, sentence = str(answer.get("what") or ""), " ".join(str(answer.get("say") or "").split())
        plan = laying.read(answer, self.base)
        own = plan.stand or self.base.own
        plan.page, wrong = wish.changed(text, self.html, self.base.page, self.base.promise, own)
        code, bad = plan.page is not None, [*plan.bad, *wrong]
        now = wish.Changed(self.html, self.base.promise, self.base.page)
        plan.page, unworn = wish.dressed(answer, plan.page, now, self.looks[0], may=self.may)
        if not 1 <= len(sentence) <= SAY_MAX:
            bad.append(f"`say` has 1 to {SAY_MAX} characters")
        if what not in WHATS:
            bad.append(f"`what` is one of {', '.join(WHATS)}")
        if what in ("asked", "elsewhere", "not_done") and not plan.empty:
            bad.append(f"what is `{what}` changes nothing: leave the changes out, or say what it is")
        self.letter, wrong = _letter(answer, self.base, self.words, talk(self.daemon, self.space)[0])
        bad += wrong
        self.unworn = ""
        if unworn and not bad:
            sorry = " ".join(str(answer.get("if_not") or "").split())
            self.unworn = sorry if len(sorry) <= SAY_MAX and "{" not in sorry else ""
        if bad or unworn:
            return None, [*bad, *unworn]
        try:
            after = laying.tried(self.daemon, self.space, plan, self.base.promise)
        except ApiError as e:
            return None, e.reason.splitlines()
        if plan.page is not None and code:
            shows, wrong = wish.claims(answer, plan.page.html, after.own, after.records, after.figures)
            if wrong := [*wrong, *self._wrong_code(plan.page, after)]:
                return None, wrong
            plan.page = replace(plan.page, shows=shows)
        if wrong := wrong_names(sentence, after):
            return None, [f"`say` names {{{w}}}, and there is no such figure or value" for w in wrong]
        if plan.empty and what in ("told", "wished"):
            what = "asked"  # everything stands so already, or only the person may change it: nothing moved
        elif not plan.empty:
            what = "wished" if plan.page or plan.stand else "told"
        return self._done(what, sentence, plan, after), []

    def _wrong_code(self, new: wish.Changed, after: Laid) -> list[str]:
        """What the changed code would do that it must not, without somebody else's words in it."""
        now = self.base
        wrong = wish.worse(new, after.own, after.records, (self.html, now.own, now.promise, now.records))
        return write.without_outside(wrong, after.records, self._prompt())

    def _done(self, what: str, sentence: str, plan: Plan, after: Laid) -> PageSaid:
        if not plan.empty and self.box.mode == "ask":
            told = own_words.filled(
                sentence, after.figures, after.records, after.own
            )  # as it is once all is taken
            shown = offered.lay_out(self.daemon, self.space, self.base, plan, after, self.words, told)
            out = self._told(laying.unmoved(self.base), what, sentence, plan)
            if shown is not None:
                out["proposal"] = shown
        elif not plan.empty:
            free = laying.since(plan, self.base, laying.base(self.daemon, self.space))
            now, page = written(self.daemon, self.space, free, self.base, self.words)
            out = self._told(now, what, sentence, plan)
            if page:
                out["page"] = page
        else:
            out = self._told(laying.unmoved(self.base), what, sentence, plan)
        self._remember(sentence, out["figures"], after)
        return out

    def _remember(self, sentence: str, figures: list[OwnFigureValue], after: Laid) -> None:
        with self.daemon.store.tx():
            now = box.get(self.daemon, self.space)
            answer = own_words.filled(sentence, figures, after.records, after.own)
            if self.letter:
                answer += f"\nThe letter to {self.letter['to']}: {self.letter['words']}"
            now.body.pop("back", None)
            now.body["talk"].append({"said": self.words, "answer": answer})
            box.put(self.daemon, self.space, now)

    def _told(self, now: Laid, what: str, sentence: str, plan: Plan) -> PageSaid:
        out = offered.answer(self.daemon, self.space, now, what, sentence, self.base)
        out["offers"] = plan.offers
        if self.letter:
            out["letter"] = self.letter
        if self.cost:
            out["cost_usd"] = round(self.cost, 6)
        return out
