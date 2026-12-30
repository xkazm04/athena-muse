"""What may happen to a swarm's row (docs/concepts/swarms), each asked and made inside the one transaction
that reads and writes it (`Conductor._change`): what the hands say, what the desk found, what Athena decides.
And the questions both loops put to it. No git, no agent and no model is called here."""

from __future__ import annotations

from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any, cast

from athena import clock
from athena.codes import Said, said
from athena.contracts import (
    PieceKind,
    RunCheck,
    RunUsed,
    SwarmChange,
    SwarmChapter,
    SwarmPiece,
    SwarmReview,
    SwarmStatus,
    SwarmTry,
    TryStatus,
)
from athena.openwork import store as openwork
from athena.openwork.facts import cut, is_test
from athena.openwork.reader import redact
from athena.swarm import areas, judge, plan, replan
from athena.swarm.hands import Order, Outcome
from athena.swarm.store import GOES, Kept

#: How often one chapter may get a piece that mends what its checks found.
MENDS_MAX = 2
#: How often the one that tidies is sent back before it is left as it was.
TIDIES_MAX = 2
#: How many names of what failed stand in one remark, and what is said before them.
NAMES_EACH, FAILS = 5, "This fails on everything together:"
#: The end of what a failed command printed, as the next agent gets it.
TAIL_CHARS = 1500
#: How much of what an agent says that changed nothing.
WORDS_MAX = 900
#: What an agent that writes tests is told beside its own words: a file that does not load tests nothing.
YARDSTICK = (
    "The tests run on the code as it is now: each has to start there, and at least one has to fail, because "
    "what it looks for is missing. So bring in what is not there yet inside the tests, not at the top of the "
    "file."
)
#: The person's answers to a piece that is stuck, by their place.
OPTIONS = ("swarms.answer.again", "swarms.answer.drop", "swarms.answer.over")


class Moved(Exception):
    """What a step was about is not so any more: it writes nothing."""


@dataclass
class Seen:
    """What Athena's look at one try came to."""

    id: str
    why: Said | None = None  # None: it passed
    work: judge.Work | None = None
    checks: list[RunCheck] | None = None
    review: SwarmReview | None = None
    widen: tuple[str, ...] = ()
    patch: str = ""
    way: str | None = None  # the signed way that found the tests it wrote itself


@dataclass(frozen=True)
class Group:
    """Chapters that are handed over as one."""

    chapters: tuple[str, ...]
    commit: str
    checks: list[RunCheck]


# --- changes of a row: each asked and made inside one transaction -----------------------------------------


def hear(kept: Kept, try_id: str, what: TryStatus | Outcome, started: bool) -> None:
    found = kept.found(try_id)
    if found is None:
        raise Moved
    piece, one = found
    facts = kept.held[try_id]
    if isinstance(what, str):
        if (
            "outcome" in facts
            or one["status"] not in ("starting", "working")
            or what not in ("working", "checking")
        ):
            raise Moved
        if one["status"] == what:
            raise Moved
        one["status"] = what
        return
    if "outcome" in facts:  # heard before
        raise Moved
    late, brought = one["status"] in ("lost", "stopped"), what.head or what.answer
    if late and (what.status == "lost" or (what.used is None and not brought)):
        raise Moved
    reckon(facts, one, what.used, started)
    if what.status in ("lost", "stopped") and not late:
        ended(kept, one, what.status, what.why, reckoned=True)
    elif not late or (one["status"] == "lost" and brought and _still_wanted(kept, piece)):
        # a result of a lost computer counts while nobody else's is in
        facts["outcome"] = {"status": what.status, "head": what.head}
        if what.answer:
            facts["outcome"]["answer"] = what.answer
        if what.why is not None:
            facts["outcome"] |= {"reason": what.why.text, "reason_code": what.why.code}
            if what.why.code["code"] == "runs.nothing_changed" and (its := _in_short(what.words)):
                facts["outcome"]["words"] = its
        one["status"] = "checking"
        one["ended"] = clock.now_iso()
        one.pop("reason", None)
        one.pop("reason_code", None)
    else:
        facts["outcome"] = {"status": what.status, "late": True}  # its tokens count, its work does not
    if is_open(kept, piece) and piece["status"] in ("working", "waiting", "asking"):
        round_over(kept, piece)


def _in_short(words: str) -> str:
    """Why an agent says it changed nothing. There is no work of its own that these words could speak for, and
    without them the next one, and the person, begin where it began."""
    return cut(" ".join(redact(words).split()), WORDS_MAX)


def is_open(kept: Kept, piece: SwarmPiece) -> bool:
    return kept.status in GOES and piece["status"] not in ("joined", "dropped")


def _still_wanted(kept: Kept, piece: SwarmPiece) -> bool:
    """Whether a result that comes late is looked at: not while the tests it was made for are written anew."""
    return is_open(kept, piece) and not any(
        "correcting" in kept.about(pid) for pid in own_yardsticks(kept, piece)
    )


def reckon(facts: dict[str, Any], one: SwarmTry, used: RunUsed | None, started: bool = True) -> None:
    """What a try cost, once it is over. One that did not say is reckoned at what was set aside for it."""
    if used is not None:
        one["used"] = used
        facts["spent"], facts["counted"] = used["input_tokens"] + used["output_tokens"], True
    elif "spent" not in facts:
        facts["spent"] = facts["share"] if started else 0


def ended(kept: Kept, one: SwarmTry, status: TryStatus, why: Said | None, *, reckoned: bool = False) -> None:
    if not reckoned:
        reckon(kept.held[one["id"]], one, None)
    one["status"], one["ended"] = status, clock.now_iso()
    if why is not None:
        one["reason"], one["reason_code"] = why.text, why.code


def to_judge(kept: Kept, one: SwarmTry) -> bool:
    facts = kept.held[one["id"]]
    return one["status"] == "checking" and "outcome" in facts


def round_over(kept: Kept, piece: SwarmPiece) -> None:
    """The agents at a piece are all back: it is judged, or with nothing to judge it waits for new ones."""
    if kept.running(piece):
        return
    if any(to_judge(kept, t) for t in piece["tries"]):
        if piece["status"] == "asking":  # the answer came by itself
            unask(kept, {piece["id"]})
        piece["status"] = "judging"
        kept.about(piece["id"]).pop("think", None)
    elif piece["status"] == "working":
        piece["status"] = "waiting"


def goes_on(kept: Kept, was: Kept, piece_id: str) -> SwarmPiece:
    """The piece a step looked at, while it is as it was looked at."""
    piece = kept.piece(piece_id)
    if piece is None or piece["status"] != "judging" or kept.place["head"] != was.place["head"]:
        raise Moved
    return piece


def write_down(kept: Kept, seen: Sequence[Seen]) -> None:
    for one in seen:
        found = kept.found(one.id)
        assert found is not None
        its = found[1]
        its["status"] = "passed" if one.why is None else "failed"
        if one.checks:
            its["checks"] = one.checks
        if one.review is not None:
            its["review"] = one.review
        if one.why is not None:
            its["reason"], its["reason_code"] = one.why.text, one.why.code


def went_wrong(kept: Kept, piece_id: str, seen: Sequence[Seen]) -> None:
    """A round in which nothing passed: once more with what was found, and after the last one she thinks."""
    piece = kept.piece(piece_id)
    assert piece is not None
    about = kept.about(piece_id)
    remarks: list[str] = []
    for one in seen:
        if one.why is None:
            continue
        remarks.append(one.why.text)
        if one.review is not None and one.review["remarks"]:
            remarks.append(one.review["remarks"])
        for check in one.checks or []:
            if not check["ok"] and piece["kind"] == "build" and check.get("tail"):
                remarks.append(f"{check['command']} printed:\n{check['tail'][-TAIL_CHARS:]}")
    about["remarks"] = [*about.get("told", []), *dict.fromkeys(remarks)]
    about["begun"] = seen[0].id if len(seen) == 1 else None  # of several nobody says which to go on with
    about["rounds"] = about.get("rounds", 0) + 1
    if tidies(kept, piece) and (about["rounds"] >= TIDIES_MAX or not begun(kept, piece)):
        return drop(kept, piece_id, seen[-1].why or said("swarms.try.nothing"))
    if "mends_of" in about and (about["rounds"] >= kept.place["rounds"] or not begun(kept, piece)):
        return drop(kept, piece_id, seen[-1].why or said("swarms.try.nothing"))  # what it was to mend stands
    if about["rounds"] < kept.place["rounds"]:
        piece["status"] = "waiting"
        last = next((one.why for one in reversed(seen) if one.why is not None), None)
        decide(kept, "repeat", piece_id, last or said("swarms.try.nothing"))
    elif about.get("thought"):
        ask(kept, piece, "")
    else:
        about["think"] = True
    if any(to_judge(kept, t) for t in piece["tries"]):  # one more came in while these were judged
        round_over(kept, piece)


def change_plan(kept: Kept, piece: SwarmPiece, found: replan.Change, attempts_max: int) -> None:
    """Makes what she chose, when it is a plan and fits in what is left; else the person is asked."""
    about = kept.about(piece["id"])
    about.pop("think", None)
    about.pop("begun", None)  # whatever she chose, it is another way
    about["thought"] = True
    left = kept.body["limits"]["tries_max"] - kept.used()["tries"]
    own = own_yardsticks(kept, piece)
    if found.do == "again" and left >= 1:
        about["rounds"], piece["status"] = 0, "waiting"
        decide(kept, "repeat", piece["id"], found.why)
    elif found.do in ("split", "add") and left > 2 * len(found.parts):
        made = replan.with_parts(kept, piece, found.parts, attempts_max)
        if made is None:
            return ask(kept, piece, found.why)
        what, kept.body["pieces"] = made
        mine = kept.piece(piece["id"])
        assert mine is not None
        about["rounds"], mine["status"] = 0, "waiting"
        decide(kept, what, piece["id"], found.why)
    elif found.do == "yardstick" and own and left >= 2:
        for pid in own:
            tests, theirs = kept.piece(pid), kept.about(pid)
            assert tests is not None
            tests["status"] = "waiting"
            theirs |= {"rounds": 0, "correcting": found.why, "remarks": [found.why], "told": [found.why]}
        about["rounds"], piece["status"] = 0, "waiting"
        about.pop("remarks", None)  # they were about the tests that go
        too_late(kept, piece)
    elif found.do == "drop":
        drop(kept, piece["id"], found.why or said("swarms.why.unsaid"))
        decide(kept, "drop", piece["id"], found.why)
    else:
        ask(kept, piece, found.why)
    if is_open(kept, piece) and any(to_judge(kept, t) for t in piece["tries"]):
        round_over(kept, piece)


def decide(
    kept: Kept, what: SwarmChange, piece: str, why: Said | str, lines: tuple[str, str] | None = None
) -> None:
    one: dict[str, Any] = {"at": clock.now_iso(), "what": what, "piece": piece}
    why = why or said("swarms.why.unsaid")
    one["why"] = why if isinstance(why, str) else why.text
    if isinstance(why, Said):
        one["why_code"] = why.code
    if lines is not None:
        one["before"], one["after"] = lines
    kept.body["decisions"].append(one)


def drop(kept: Kept, piece_id: str, why: Said | str) -> None:
    """A piece goes, with what comes after it and the tests that were only for it."""
    gone = plan.needs(kept.pieces, piece_id)
    gone |= {pid for pid, builder in builders(kept).items() if builder["id"] in gone}
    for p in kept.pieces:
        if p["id"] not in gone or p["status"] == "joined":
            continue
        p["status"] = "dropped"
        for one in kept.running(p):
            ended(kept, one, "stopped", said("swarms.try.late"))
        too_late(kept, p)
        told = why if p["id"] == piece_id else said("swarms.piece.with_it")
        p["reason"] = told if isinstance(told, str) else told.text
        if isinstance(told, Said):
            p["reason_code"] = told.code
        else:
            p.pop("reason_code", None)
    if not not_tidied(kept):  # else the whole stays as it was, with what was known of it
        for chapter in kept.body["chapters"]:
            kept.place["checked"].pop(chapter["id"], None)
    unask(kept, gone)


def unask(kept: Kept, pieces: Collection[str]) -> None:
    """The question about one of these is not one any more."""
    if kept.body.get("question", {}).get("piece") not in pieces:
        return
    del kept.body["question"]
    if kept.status == "asking":
        kept.status = "working"
    ask_next(kept)


def ask(kept: Kept, piece: SwarmPiece, why: str) -> None:
    about = kept.about(piece["id"])
    about.pop("think", None)
    piece["status"] = "asking"
    last = next((t for t in reversed(piece["tries"]) if t.get("reason")), None)
    if why:
        piece["reason"] = why
        piece.pop("reason_code", None)
    elif last is not None:
        piece["reason"], piece["reason_code"] = last["reason"], last["reason_code"]
    ask_next(kept)


def ask_next(kept: Kept) -> None:
    """One question at a time, for the first piece that is stuck."""
    piece = next((p for p in kept.pieces if p["status"] == "asking"), None)
    if piece is None or "question" in kept.body or kept.status not in GOES:
        return
    text = said("swarms.ask", piece=piece["title"], why=piece.get("reason_code") or piece.get("reason", ""))
    options = [said(code) for code in OPTIONS]
    kept.body["question"] = {
        "id": clock.mint("swq_"),
        "piece": piece["id"],
        "text": text.text,
        "text_code": text.code,
        "options": [o.text for o in options],
        "options_code": [o.code for o in options],
    }


def finish(kept: Kept, why: Said | None) -> None:
    """Nothing new starts: what is in is laid out and handed over. What did not come is named."""
    kept.status = "finishing"
    kept.body.pop("question", None)
    kept.place.pop("resting", None)
    kept.place.pop("opens", None)
    kept.place["over"] = None if why is None else {"reason": why.text, "reason_code": why.code}
    tell_why(kept, kept.place["over"])
    for p in kept.pieces:
        if p["status"] not in ("joined", "dropped"):
            p["status"] = "dropped"
            too_late(kept, p)
            left = said("swarms.piece.not_reached")
            p.setdefault("reason", left.text)
            if p["reason"] == left.text:
                p["reason_code"] = left.code
    not_tidied(kept)


def tell_why(kept: Kept, why: Mapping[str, Any] | None) -> None:
    for word in ("reason", "reason_code"):
        kept.body.pop(word, None)
    kept.body |= why or {}


def too_late(kept: Kept, piece: SwarmPiece) -> None:
    """Work that nobody judges any more: the piece is in, or gone."""
    for one in piece["tries"]:
        if to_judge(kept, one):
            ended(kept, one, "stopped", said("swarms.try.late"), reckoned=True)


def over(kept: Kept, status: SwarmStatus, why: Said | None) -> None:
    kept.status = status
    kept.body["ended"] = clock.now_iso()
    kept.body.pop("question", None)
    if why is not None:
        kept.body["reason"], kept.body["reason_code"] = why.text, why.code


def over_empty(kept: Kept, own: Said) -> bool:
    """It ends with nothing to hand over, and `own` says why there is nothing. Whether the person ended it."""
    why = said_of(kept.place["over"] or {})
    stopped = why is not None and why.code["code"] in ("swarms.stopped", "swarms.over.answer")
    over(kept, "stopped" if stopped else "failed", own if why is None else both(why, own))
    return stopped


def mend(kept: Kept, chapter: str, broke: list[str], names: Sequence[str] = ()) -> bool:
    """A piece that makes a chapter's checks pass again, after everything that is in; False when there were
    enough of them, and the chapter stays as it is. `names`: what they say has failed."""
    had = [p for p in kept.pieces if kept.about(p["id"]).get("mends") and p["chapter"] == chapter]
    if len(had) >= MENDS_MAX or any(p["status"] == "dropped" for p in had):
        return False
    ids = [c["id"] for c in kept.body["chapters"]]
    upto = ids[: ids.index(chapter) + 1]  # what broke may lie in any of them
    area = [a for p in kept.pieces if p["chapter"] in upto and p["kind"] == "build" for a in p["area"]]
    title = next(c["title"] for c in kept.body["chapters"] if c["id"] == chapter)
    words = said("swarms.why.mend", command=broke[0])
    made = plan.piece(
        plan.new_id(),
        "build",
        cut(said("swarms.mend.title", chapter=title).text, openwork.TITLE_MAX),
        cut(said("swarms.mend.done", commands=", ".join(broke)).text, openwork.TEXT_MAX),
        area,
        [],
        1,
        chapter,
    )
    kept.pieces.append(made)
    kept.about(made["id"]).update(mends=broke, **quoted(names))
    decide(kept, "add", made["id"], words)
    return True


def quoted(names: Sequence[str]) -> dict[str, list[str]]:
    """The names of what failed, as remarks: they are the words of whoever wrote those tests, so they are
    quoted to the one that mends it, and stand in nothing that its reader goes by."""
    parts = [names[at : at + NAMES_EACH] for at in range(0, len(names), NAMES_EACH)]
    told = ["\n".join([FAILS, *part]) for part in parts]
    return {"remarks": told, "told": told} if told else {}


def tidies(kept: Kept, piece: SwarmPiece) -> bool:
    return bool(kept.about(piece["id"]).get("tidies"))


def tidy(kept: Kept, broke: list[str], names: Sequence[str], share: int) -> bool:
    """One piece after everything that is in: who built saw only their own part, and somebody minds the whole.
    It is a chapter of its own, so the person can leave it out. `broke`: the project's checks that fail on the
    whole. False when there is nothing to tidy between, or no room for it in what was signed."""
    limits, used = kept.body["limits"], kept.used()
    built = [p for p in kept.pieces if p["kind"] == "build" and p["status"] == "joined"]
    parts = [p for p in built if "mends_of" not in kept.about(p["id"])]
    room = used["tries"] < limits["tries_max"] and used["minutes"] < limits["minutes_max"]
    if "tidied" in kept.place or len(parts) < 2 or not room:
        return False
    if used["tokens"] + used["held"] + share > limits["tokens_max"]:
        return False
    title, what = said("swarms.tidy.title"), said("swarms.tidy.what")
    chapter: SwarmChapter = {"id": plan.new_chapter(), "title": title.text, "what": what.text}
    done = said("swarms.tidy.done").text
    if broke:
        done += "\n" + said("swarms.tidy.broke", commands=", ".join(broke)).text
    area = [a for p in built for a in p["area"]]
    made = plan.piece(
        plan.new_id(), "build", title.text, cut(done, plan.DONE_MAX), area, [], 1, chapter["id"]
    )
    kept.body["chapters"].append(chapter)
    kept.pieces.append(made)
    kept.about(made["id"]).update(tidies=True, **quoted(names))
    kept.place["tidied"] = made["id"]
    if broke:
        kept.place["leans"] = list(broke)
    decide(kept, "add", made["id"], said("swarms.why.tidy"))
    return True


def not_tidied(kept: Kept) -> bool:
    """Whether the one that tidies was given up just now. Its chapter goes, for nobody would miss it."""
    gone = [p["chapter"] for p in kept.pieces if p["status"] == "dropped" and tidies(kept, p)]
    before = kept.body["chapters"]
    kept.body["chapters"] = [c for c in before if c["id"] not in gone]
    return len(before) > len(kept.body["chapters"])


def mend_work(kept: Kept, piece: SwarmPiece, remarks: str) -> None:
    """A piece that went in with something held against it gets one that mends that, beside whatever comes
    next. It has the same places, so no two write there at once."""
    if kept.status == "finishing" or kept.used()["tries"] >= kept.body["limits"]["tries_max"]:
        return
    made = plan.piece(
        plan.new_id(),
        "build",
        cut(said("swarms.mend_work.title", piece=piece["title"]).text, openwork.TITLE_MAX),
        cut(said("swarms.mend_work.done", done=piece["done_when"]).text, plan.DONE_MAX),
        piece["area"],
        [],
        1,
        piece["chapter"],
    )
    kept.pieces.append(made)
    kept.about(made["id"]).update(mends_of=piece["id"], remarks=[remarks], told=[remarks])
    decide(kept, "add", made["id"], said("swarms.why.mend_work", piece=piece["title"]))


# --- questions to a row -------------------------------------------------------------------------------


def builders(kept: Kept) -> dict[str, SwarmPiece]:
    """Each yardstick's one build, by the yardstick; one that is in and wrote its tests itself, by itself."""
    kinds = {p["id"]: p["kind"] for p in kept.pieces}
    builds = [p for p in kept.pieces if p["kind"] == "build"]
    theirs = {a: p for p in builds for a in p["after"] if kinds.get(a) == "yardstick"}
    return theirs | {p["id"]: p for p in builds if kept.about(p["id"]).get("files")}


def own_yardsticks(kept: Kept, piece: SwarmPiece) -> list[str]:
    return [pid for pid, builder in builders(kept).items() if builder["id"] == piece["id"]]


def yardsticks(kept: Kept) -> dict[str, list[str]]:
    """The files of every yardstick that is in, and the tests of a build that wrote its own, by the piece."""
    return {p["id"]: kept.about(p["id"]).get("files", []) for p in kept.pieces}


def writes_own(kept: Kept, piece: SwarmPiece) -> bool:
    """Whether who builds this writes its tests with it."""
    mends = kept.about(piece["id"]).get("mends") or tidies(kept, piece)
    return piece["kind"] == "build" and not mends and not plan.apart(kept.pieces)


def tests_for(kept: Kept, piece: SwarmPiece) -> list[str]:
    if piece["kind"] == "yardstick":
        return []
    if tidies(kept, piece):  # it may move those that who built a part wrote with it
        apart = [p["id"] for p in kept.pieces if p["kind"] == "yardstick" and p["status"] == "joined"]
        return [f for pid in apart for f in yardsticks(kept).get(pid, [])]
    own = own_yardsticks(kept, piece)
    mends = kept.about(piece["id"]).get("mends")
    built = [pid for pid, p in builders(kept).items() if p["status"] == "joined"]
    return [f for pid in (built if mends else own) for f in yardsticks(kept).get(pid, [])]


def commands(kept: Kept, of: Collection[str] | None, there: Collection[str] | None = None) -> list[str]:
    """How the tests of these yardsticks run, each kind in one command; None: of all whose work is in.
    `there`: only those among these files."""
    if of is None:
        of = [pid for pid, p in builders(kept).items() if p["status"] == "joined"]
    by_way: dict[str, list[str]] = {}
    for pid in of:
        run = [f for f in yardsticks(kept).get(pid, []) if is_test(f) and (there is None or f in there)]
        way = kept.about(pid).get("way") or plan.fitting(kept.body["test_with"], run) if run else None
        if way is not None:
            by_way.setdefault(way, []).extend(run)
    return [plan.command(way, sorted(set(files))) for way, files in by_way.items()]


def beside(kept: Kept, piece: SwarmPiece) -> list[SwarmPiece]:
    """What the other agents of the plan do: nothing that is left to one of them is missing here."""
    if piece["kind"] != "build":
        return []
    mine = {piece["id"], kept.about(piece["id"]).get("mends_of")}
    others = [p for p in kept.pieces if p["kind"] == "build" and p["id"] not in mine]
    return [p for p in others if p["status"] != "dropped" and "mends_of" not in kept.about(p["id"])]


def nobodys(kept: Kept, piece_id: str, path: str) -> bool:
    """Whether a file is in no other open piece's area and is no yardstick's."""
    if any(path in files for files in yardsticks(kept).values()):
        return False
    return not any(
        p["id"] != piece_id and p["status"] not in ("joined", "dropped") and areas.within(path, p["area"])
        for p in kept.pieces
    )


def due(kept: Kept) -> str | None:
    """The chapter that is checked next. While something is still built, the first that is whole, with those
    before it, and that something open stands on: a fault in it would go on into that. Once everything is in,
    the last, which holds all of them; the others are looked at when it is known what that came to."""
    open_ = [p for p in kept.pieces if p["status"] not in ("joined", "dropped")]
    if not open_:
        last = with_work(kept)[-1:]
        return next((c for c in last if c not in kept.place["checked"]), None)
    under = {a for p in open_ for a in stands_on(kept, p)}
    leant_on = {p["chapter"] for p in kept.pieces if p["id"] in under and p["status"] == "joined"}
    for chapter in kept.body["chapters"]:
        if chapter["id"] not in leant_on and chapter["id"] not in kept.place["checked"]:
            continue
        if any(
            p["chapter"] == chapter["id"] and p["status"] not in ("joined", "dropped") for p in kept.pieces
        ):
            return None
        if chapter["id"] not in kept.place["checked"]:
            return str(chapter["id"])
    return None


def stands_on(kept: Kept, piece: SwarmPiece) -> set[str]:
    """Every piece it needs, and those that these need."""
    by_id = {p["id"]: p for p in kept.pieces}
    out: set[str] = set()
    ask = list(piece["after"])
    while ask:
        one = ask.pop()
        if one not in out and one in by_id:
            out.add(one)
            ask += by_id[one]["after"]
    return out


def unchecked(kept: Kept, chapter: str) -> None:
    """What went into a chapter is in every one after it too."""
    ids = [c["id"] for c in kept.body["chapters"]]
    for one in ids[ids.index(chapter) :]:
        kept.place["checked"].pop(one, None)


def with_work(kept: Kept) -> list[str]:
    """The chapters something was built for, in their order. Tests alone are none: they went out again."""
    built = {p["chapter"] for p in kept.pieces if p["kind"] == "build" and p["status"] == "joined"}
    return [c["id"] for c in kept.body["chapters"] if c["id"] in built]


def laid_out(kept: Kept, tree: str) -> tuple[list[Group], list[str]]:
    """The chapters as they are handed over, and those that are not. One that does not stand by itself is one
    with the next that does. `tree`: what the swarm started from."""
    out: list[Group] = []
    pending: list[str] = []
    for chapter in with_work(kept):
        pending.append(chapter)
        found = kept.place["checked"].get(chapter, {})
        if not found.get("ok"):
            continue
        if found["tree"] != tree:
            out.append(Group(tuple(pending), found["commit"], found["checks"]))
        elif out:  # nothing in it that is not in the one before
            out[-1] = replace(out[-1], chapters=(*out[-1].chapters, *pending))
        pending, tree = [], found["tree"]
    return out, pending


def built_after(kept: Kept, piece: SwarmPiece) -> SwarmPiece | None:
    """The build a yardstick's tests are for."""
    return builders(kept).get(piece["id"]) if piece["kind"] == "yardstick" else None


def done_words(kept: Kept, piece: SwarmPiece) -> str:
    """What an agent is told of its piece. Whoever writes tests has to know what the build will be asked for:
    else the two choose different names, and nothing can pass."""
    out = [piece["done_when"]]
    if piece["kind"] == "build" and (checks := kept.place.get("named")):
        out += [
            "",
            "At the end the project is checked as a whole by the commands below. Run those your part can "
            "break, and mend what it breaks in them. A list or map of files that a command brings up to date "
            "is somebody else's to do at the end, unless this piece names it.",
            *[f"- {command}" for command in checks],
        ]
    if (build := built_after(kept, piece)) is not None:
        out += [
            "",
            f"Your tests are for this piece, which another agent builds after you: {build['title']}",
            f"It is done when: {build['done_when']}",
            f"It may change: {', '.join(build['area'])}",
            "Take every name, place and form from there and from the goal.",
        ]
    return "\n".join([*out, "", "The whole goal, of which only your piece is yours:", kept.goal_words()])


def begun(kept: Kept, piece: SwarmPiece) -> tuple[str, str] | None:
    """The work that was sent back, for the next try to go on with: its commit and what that stands on."""
    facts = kept.held.get(kept.about(piece["id"]).get("begun") or "", {})
    head = (facts.get("outcome") or {}).get("head")
    return (head, facts["base"]) if head else None


def asked_before(kept: Kept, piece: SwarmPiece, try_id: str) -> list[str]:
    """What the reader asked for each time a version before this one was sent back, the last time first.
    Several agents at once are one time."""
    out: dict[int, list[str]] = {}
    for one in reversed([t for t in piece["tries"] if t["id"] != try_id]):
        if one["status"] == "passed":
            break
        if one.get("review", {}).get("remarks"):
            out.setdefault(kept.held[one["id"]]["round"], []).append(one["review"]["remarks"])
    first = kept.about(piece["id"]).get("told", []) if "mends_of" in kept.about(piece["id"]) else []
    return [*("\n".join(reversed(words)) for words in out.values()), *first]


def objections(kept: Kept, chapters: Collection[str]) -> list[str]:
    """What the reader still holds against what was built for these chapters, each after its piece's name.
    What another piece mended since is not among it."""
    mended = {kept.about(p["id"]).get("mends_of") for p in kept.pieces if p["status"] == "joined"}
    return [
        f"{piece['title']}: {one['review']['remarks']}"
        for piece in kept.pieces
        if piece["kind"] == "build" and piece["chapter"] in chapters and piece["id"] not in mended
        for one in piece["tries"]
        if one.get("joined") and one.get("review", {}).get("open")
    ]


def order(kept: Kept, try_id: str) -> Order:
    facts = kept.held[try_id]
    told = facts["order"]
    words = told["done_when"] if told["kind"] != "yardstick" else f"{told['done_when']}\n{YARDSTICK}"
    return Order(
        id=try_id,
        space_id=kept.space_id,
        kind=cast("PieceKind", told["kind"]),
        title=told["title"],
        done_when=words,
        repo=Path(kept.place["repo"]),
        base=facts["base"],
        area=tuple(told["area"]),
        tests=tuple(told["tests"]),
        test_with=tuple(told["test_with"]),
        remarks=tuple(told["remarks"]),
        minutes=told["minutes"],
        begun=(told["begun"][0], told["begun"][1]) if told.get("begun") else None,
        writes_tests=told.get("writes_tests", True),
        mends=told.get("mends", False),
    )


def said_of(body: Mapping[str, Any]) -> Said | None:
    return Said(body["reason"], body["reason_code"]) if body.get("reason_code") else None


def both(one: Said, other: Said) -> Said:
    return said("common.sentences", sentences=[one.code, other.code])


def some(files: Sequence[str], most: int = 5) -> str:
    shown = ", ".join(files[:most])
    return shown if len(files) <= most else f"{shown}, …"


def shown_limit(key: str, value: int) -> int:
    return value // plan.MILLION if key == "tokens_max" else value


def message(kept: Kept, title: str) -> str:
    return f"{title.strip()[:72]}\n\nAthena swarm {kept.id}, by Codex. Not reviewed yet."
