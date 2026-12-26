"""What is done to a lab, by the person and by Athena (ADR NEXT-a, docs/features/think-lab.md).

Every write takes the lab as it stands inside one transaction, changes its design through `lab/changes.py`
alone, appends its round, moves `rev` one on and commits; the windows are told after that. Nothing here
calls a model or starts one: a pick applies the changes its option already carries, and what a model wrote
comes in through `ready`, `add` and `words` with the `Basis` it was written for.

**The questions ready** (`asks`) always fit the design as it stands. After each round the ones behind stay,
unless a point or an area's name they would change was changed or taken out meanwhile, or fewer than two of
their options would still do something; an option that would do nothing any more goes alone. What left is
kept with the round, so taking that round back gives it back.

**What comes late.** `at_rev` tells what changed since a call began, but not across an undo, which gives rows
back with the revision they had. So what was written before an undo and lands after it is dropped whole.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Iterable, Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING, Any, Literal, NamedTuple, cast

from athena import admission, pictures
from athena.clock import mint, now_iso
from athena.codes import Said, said
from athena.contracts import (
    LAB_SENTENCE_MAX,
    Lab,
    LabAsk,
    LabChanged,
    LabMoved,
    LabRound,
    LabSourceOf,
    LabSummary,
    LabTool,
    LabTools,
    LabTrouble,
)
from athena.errors import ApiError
from athena.lab import changes as lab
from athena.lab.changes import Applied, Design, alive
from athena.lab.reading import NAME_MAX, OPTIONS_MIN, homed
from athena.lab.store import PERSONS, Body, Kept, Labs
from athena.lab.view import wire

if TYPE_CHECKING:
    from athena.app import Daemon

#: A question as it is kept: `contracts.LabAsk` without `touches`, which are counted at each read.
Ask = dict[str, Any]

ROUND_PREFIX = "r_"
ASK_PREFIX = "q_"
#: What a closed project refuses here (`refusals.doing.lab`).
DOING = "its design no longer changes"
_ENDS = re.compile("[.!?](?=\\s|$)|[\u3002\uff1f\uff01\u061f\n]")  # where a sentence ends, in any script


class _Nothing(Exception):
    """What Athena brought changes nothing: no round, no revision."""


class Basis(NamedTuple):
    """The design a call was written for."""

    rev: int
    undone: int  # the newest undo's number; 0 for none


class Stand(NamedTuple):
    """A lab as one moment has it, for a call that is to be written."""

    name: str
    kept: Kept
    rounds: list[LabRound]  # newest first
    basis: Basis


# --- a lab, made and read --------------------------------------------------------------------------------


def name_of(sentence: str) -> str:
    """A lab's first name: the first words of what the person said, never cut inside one."""
    whole = " ".join(sentence.split())
    words = " ".join(_ENDS.split(sentence.strip())[0].split()) or whole
    if len(words) <= NAME_MAX:
        return words
    head = words[: NAME_MAX - 1]
    if words[NAME_MAX - 1] != " " and " " in head:
        head = head.rsplit(" ", 1)[0]
    return head.rstrip(" ,;:-") + "…"


def start(daemon: Daemon, sentence: Any) -> Lab:
    """A project of its own with an empty design. Nothing is asked until `think`."""
    text = sentence.strip() if isinstance(sentence, str) else ""
    if not 1 <= len(text) <= LAB_SENTENCE_MAX:
        raise ApiError("bad_request", said("lab.sentence", most=LAB_SENTENCE_MAX))
    kept: Kept = {
        "rev": 1,
        "sentence": text,
        "design": lab.empty(),
        "asks": [],
        "skipped": [],
        "ideas_made": 0,
        "first_name": name_of(text),
    }
    with daemon.store.tx():
        space_id = daemon.spaces.create({"name": kept["first_name"], "brief": text})["id"]
        Labs(daemon.store).create(space_id, kept)
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    _tell(daemon, space_id, 1)
    return view(daemon, space_id)


def view(daemon: Daemon, space_id: str) -> Lab:
    """The lab as a window reads it."""
    name, kept, rounds, last = Labs(daemon.store).read(space_id)
    design = kept["design"]
    ideas = {k: _idea_shown(design, i) for k, i in design["ideas"].items()}
    return wire(
        space_id,
        name,
        kept["sentence"],
        kept["rev"],
        {**design, "ideas": ideas},
        [_ask_shown(design, a) for a in kept["asks"]],
        daemon.lab.doing(space_id),
        rounds,
        tools(daemon),
        last=last,
        trouble=kept.get("trouble"),
    )


def _ask_shown(design: Design, ask: Ask) -> LabAsk:
    options = [{**o, "touches": lab.touches(design, o["changes"])} for o in ask["options"]]
    touched = list(dict.fromkeys(p for o in options for p in o["touches"]))
    return cast("LabAsk", {**ask, "options": options, "touches": touched})


def _idea_shown(design: Design, idea: dict[str, Any]) -> dict[str, Any]:
    shown = {k: v for k, v in idea.items() if k != "basis_rev"}  # the daemon's alone
    return {**shown, "touches": lab.touches(design, idea["changes"])}


def tools(daemon: Daemon) -> LabTools:
    """What a design may use beside the model. Neither is built yet, so each says why not."""
    return {
        "pictures": _off(pictures.why_none(daemon) or said("lab.pictures.none")),
        "search": _off(said("lab.search.none")),
    }


def _off(why: Said) -> LabTool:
    return {"on": False, "why": why.text, "why_code": why.code}


def listed(daemon: Daemon) -> list[LabSummary]:
    """Every lab, the one that moved last first."""
    return [
        {
            "space_id": row.space_id,
            "name": row.name,
            "sentence": row.kept["sentence"],
            "areas": sum(alive(a) for a in row.kept["design"]["areas"].values()),
            "points": sum(alive(p) for p in row.kept["design"]["points"].values()),
            "updated": row.updated,
        }
        for row in Labs(daemon.store).all()
    ]


def rounds(daemon: Daemon, space_id: str) -> list[LabRound]:
    """Every round, newest first."""
    labs = Labs(daemon.store)
    labs.get(space_id)  # unknown_ref first
    return labs.rounds(space_id)


def stand(daemon: Daemon, space_id: str) -> Stand:
    """Everything a call is written from, of one moment."""
    labs = Labs(daemon.store)
    with daemon.store.tx():
        name, kept, _, _ = labs.read(space_id)
        return Stand(name, kept, labs.rounds(space_id), _basis(labs, space_id, kept["rev"]))


def _basis(labs: Labs, space_id: str, rev: int) -> Basis:
    return Basis(rev, labs.newest(space_id, "undo"))


# --- one write -------------------------------------------------------------------------------------------


def tell(daemon: Daemon, space_id: str) -> None:
    """The windows hear that what she is on changed, or a failure: the same revision, read again."""
    rows = daemon.store.query("SELECT rev FROM labs WHERE space_id = ?", (space_id,))
    if rows:
        _tell(daemon, space_id, rows[0]["rev"])


def _tell(daemon: Daemon, space_id: str, rev: int) -> None:
    daemon.events.publish({"type": "lab_changed", "space_id": space_id, "lab_rev": rev})


@contextmanager
def _changing(daemon: Daemon, space_id: str) -> Iterator[tuple[Labs, Kept]]:
    """The lab as it stands, already at its next revision, written back when the block ends and told once
    it is committed. A refusal inside leaves everything as it was."""
    with daemon.store.tx():
        admission.admit(daemon, space_id, DOING)
        labs = Labs(daemon.store)
        kept = labs.get(space_id)
        kept["rev"] += 1
        yield labs, kept
        labs.put(space_id, kept)
    _tell(daemon, space_id, kept["rev"])


def _moved(daemon: Daemon, space_id: str, round_: LabRound) -> LabMoved:
    return {"lab": view(daemon, space_id), "round": round_}


def trouble(daemon: Daemon, space_id: str, why: LabTrouble | None) -> None:
    """What she was on failed, or (None) is tried again. The design has not moved."""
    labs = Labs(daemon.store)
    with daemon.store.tx():
        kept = labs.get(space_id)
        kept.pop("trouble", None)
        if why is not None:
            kept["trouble"] = why
        labs.note(space_id, kept)


def _told(
    labs: Labs, space_id: str, source: LabSourceOf, changed: list[LabChanged], **more: str | bool
) -> LabRound:
    """A round as the wire carries it."""
    head: LabRound = {
        "id": mint(ROUND_PREFIX),
        "n": labs.next_n(space_id),
        "at": now_iso(),
        "source": source,
        "changed": changed,
    }
    return cast("LabRound", {**head, **more})


def _round(
    labs: Labs,
    space_id: str,
    kept: Kept,
    source: LabSourceOf,
    made: Applied,
    *,
    changes: Iterable[Any] = (),
    asked: Ask | None = None,
    over: Collection[str] = (),
    **more: str | bool,
) -> LabRound:
    """The design with what was made of it, the questions that still fit it, and the round appended. `over`:
    waiting questions that leave with this round, though their changes would still fit."""
    waiting = [a for a in kept["asks"] if asked is None or a["id"] != asked["id"]]
    queue = [a for a in waiting if a["id"] not in over]
    kept["asks"], left = _requeued(kept["design"], made.design, queue, kept["skipped"], kept["rev"])
    left += [a for a in waiting if a["id"] in over]
    kept["design"] = made.design
    told = _told(labs, space_id, source, made.changed, **more)
    if made.dropped:
        told["dropped"] = len(made.dropped)
    body: Body = {
        "round": told,
        "changes": list(changes),
        "before": made.before,
        "dropped": made.dropped,
        "left": left,
    }
    if asked is not None:
        body["asked"] = asked
    if source in PERSONS:  # she drafts for what the person touched (lab/think.py)
        kept.setdefault("owed", {}).update(dict.fromkeys(_areas(made), kept["rev"]))
    labs.add_round(space_id, kept["rev"], body)
    return told


def _areas(made: Applied) -> list[str]:
    """The areas a round touched that still stand."""
    areas, points = made.design["areas"], made.design["points"]
    named = [
        points[c["id"]]["area"] if c["id"] in points else c["id"] for c in made.changed if c["what"] != "out"
    ]
    return [k for k in dict.fromkeys(named) if alive(areas.get(k))]


# --- the questions ready ---------------------------------------------------------------------------------


def _turn(ask: Ask) -> int:
    """What is asked first: an open clash, then an order for the cards, which more answers would overtake."""
    return 0 if "clash" in ask else 1 if ask["kind"] == "order" else 2


def _same(words: str) -> str:
    return " ".join(words.split()).casefold()


def _does(design: Design, changes: list[Any], basis_rev: int) -> bool:
    """Whether at least one of these changes still fits. "Not yet" has none and is an answer as it is."""
    if not changes:
        return True
    listed = homed(design, changes)
    made = lab.apply(design, listed, "answer", basis_rev + 1, basis_rev=basis_rev)
    return len(made.dropped) < len(listed)


def _fitted(was: Design, now: Design, ask: Ask) -> Ask | None:
    """The question as it fits `now`, itself when nothing about it changed since `was`; None when it goes."""
    clash = ask.get("clash")
    if clash is not None and now["clashes"].get(clash, {}).get("state") != "open":
        return None
    written = [c for o in ask["options"] for c in o["changes"]]
    renames = [c.get("id") for c in written if isinstance(c, dict) and c.get("do") == "area_change"]
    rows = [now["points"].get(key) for key in lab.touches(was, written)]
    rows += [now["areas"].get(key) for key in renames if key in was["areas"]]  # else the option adds it
    if any(not alive(row) or row["at_rev"] > ask["basis_rev"] for row in rows):
        return None
    options = [o for o in ask["options"] if _does(now, o["changes"], ask["basis_rev"])]
    if len(options) < OPTIONS_MIN:
        return None
    if len(options) == len(ask["options"]):
        return ask
    fits = {**ask, "options": options}
    if fits.get("advise") not in {o["id"] for o in options}:
        fits = {k: v for k, v in fits.items() if k not in ("advise", "because")}
    return fits


def _requeued(
    was: Design, now: Design, queue: list[Ask], skipped: list[dict[str, Any]], rev: int
) -> tuple[list[Ask], list[Ask]]:
    """The questions ready after a round, and those that left or lost an option, as they were. A clash the
    round opened brings its own question when it came with ways out; an open clash is asked first."""
    stay: list[Ask] = []
    left: list[Ask] = []
    for ask in queue:
        fits = _fitted(was, now, ask)
        if fits is not ask:
            left.append(ask)
        if fits is not None:
            stay.append(fits)
    away = {_same(s["ask"]) for s in skipped}
    new = [
        made
        for key, clash in now["clashes"].items()
        if key not in was["clashes"] and clash["state"] == "open"
        if (made := _from_clash(now, clash, rev)) is not None and _same(made["ask"]) not in away
    ]
    return sorted([*new, *stay], key=_turn), left


def _from_clash(design: Design, clash: dict[str, Any], rev: int) -> Ask | None:
    """The question a clash's ways out make, when at least two of them stand."""
    options: list[dict[str, Any]] = []
    for n, way in enumerate(clash.get("ways") or [], 1):
        if not isinstance(way, dict) or not isinstance(way.get("changes"), list):
            continue
        label, says = (" ".join(str(way.get(k) or "").split()) for k in ("label", "says"))
        key = str(way.get("id") or "")
        if not key or any(o["id"] == key for o in options):
            key = f"{key or 'way'}_{n}"
        if label and _does(design, way["changes"], rev):
            options.append({"id": key, "label": label, "says": says, "changes": way["changes"]})
    if len(options) < OPTIONS_MIN:
        return None
    asks = clash.get("ask")
    return {
        "id": mint(ASK_PREFIX),
        "kind": "clash",
        "ask": asks or clash["why"],
        "why": clash["why"] if asks else "",  # never the same sentence twice
        "options": options,
        "basis_rev": rev,
        "clash": clash["id"],
    }


# --- the person's moves ----------------------------------------------------------------------------------


def answer(
    daemon: Daemon, space_id: str, ask_id: str, option_id: str | None = None, *, skip: bool = False
) -> LabMoved:
    """An option's own changes, at once; or the question put away, a round that changes nothing."""
    with _changing(daemon, space_id) as (labs, kept):
        ask = next((a for a in kept["asks"] if a["id"] == ask_id), None)
        if ask is None:
            raise ApiError("unknown_ref", said("lab.ask_gone"))
        if skip:
            trace = {"id": ask["id"], "ask": ask["ask"], "at": now_iso()}
            kept["skipped"].append({**trace, "clash": ask["clash"]} if "clash" in ask else trace)
            made = Applied(kept["design"], [], {})
            told = _round(labs, space_id, kept, "answer", made, asked=ask, ask=ask["ask"])
        else:
            option = next((o for o in ask["options"] if o["id"] == option_id), None)
            if option is None:
                raise ApiError("unknown_ref", said("lab.option_gone"))
            # No `basis_rev`: a question that waits fits the design as it stands, so nothing here is stale,
            # and an option may move a point and then reword it.
            wanted = homed(kept["design"], option["changes"])
            made = lab.apply(kept["design"], wanted, "answer", kept["rev"], settles=ask.get("clash"))
            told = _round(
                labs, space_id, kept, "answer", made,
                changes=option["changes"], asked=ask, ask=ask["ask"], answer=option["label"],
            )  # fmt: skip
        if ask["kind"] == "order" and made.design["order"] is None:
            kept["put_off"] = told["n"]
    return _moved(daemon, space_id, told)


def words(
    daemon: Daemon,
    space_id: str,
    said_: str,
    reply: str,
    changes: list[Any],
    basis: Basis,
    ask_id: str | None = None,
    stay: Collection[str] | None = None,
) -> LabMoved:
    """The person's own words, read by a model as changes; they answer that question when it still waits.
    `stay`: the waiting questions that still make sense beside them, which no rule could tell; the others
    leave, and so does one that came while the words were read. None: all may stay."""
    with _changing(daemon, space_id) as (labs, kept):
        if labs.newest(space_id, "undo") != basis.undone:
            raise ApiError("space_busy", said("lab.words.overtaken"))
        ask = next((a for a in kept["asks"] if a["id"] == ask_id), None)
        wanted = homed(kept["design"], changes)
        settles = ask.get("clash") if ask else None
        made = lab.apply(kept["design"], wanted, "words", kept["rev"], basis_rev=basis.rev, settles=settles)
        more = {"ask": ask["ask"]} if ask else {}
        over = [] if stay is None else [a["id"] for a in kept["asks"] if a["id"] not in stay]
        told = _round(
            labs, space_id, kept, "words", made,
            changes=changes, asked=ask, over=over, said=said_, reply=reply, **more,
        )  # fmt: skip
    return _moved(daemon, space_id, told)


def keep(daemon: Daemon, space_id: str, ids: list[str], *, keep: bool) -> LabMoved:
    """The person keeps drafts, or leaves them out. An area's id means all of its drafts."""
    with _changing(daemon, space_id) as (labs, kept):
        made = lab.keep(kept["design"], ids, kept["rev"], keep=keep)
        if not made.changed:
            raise ApiError("unknown_ref", said("lab.draft_gone"))
        told = _round(labs, space_id, kept, "keep", made)
    return _moved(daemon, space_id, told)


def idea(daemon: Daemon, space_id: str, idea_id: str, *, take: bool) -> LabMoved:
    """An idea taken into the design, or refused."""
    with _changing(daemon, space_id) as (labs, kept):
        design = kept["design"]
        row = design["ideas"].get(idea_id)
        if row is None or row["state"] != "open":
            raise ApiError("unknown_ref", said("lab.idea_gone"))
        wanted = homed(design, row["changes"]) if take else []
        made = lab.apply(design, wanted, "idea", kept["rev"], basis_rev=row["basis_rev"])
        _put_idea(made, {**row, "state": "taken" if take else "refused"})
        told = _round(labs, space_id, kept, "idea", made, changes=wanted, idea=row["name"], taken=take)
    return _moved(daemon, space_id, told)


def _put_idea(made: Applied, row: dict[str, Any]) -> None:
    """An idea's row into the design just made, and what was there before into its `before`, like any other
    row, so taking the round back gives the idea back."""
    ideas = made.design["ideas"]
    made.before.setdefault("ideas", {}).setdefault(row["id"], ideas.get(row["id"]))
    ideas[row["id"]] = row


def undo(daemon: Daemon, space_id: str) -> LabMoved:
    """Takes back the person's newest round that stands and every round after it, newest first. What it
    answered is the first question again; questions written for a design that had it leave."""
    with _changing(daemon, space_id) as (labs, kept):
        last = labs.last(space_id)
        if last is None:
            raise ApiError("bad_request", said("lab.nothing_back"))
        was, design = kept["design"], kept["design"]
        gone = labs.standing_since(space_id, last["n"])
        back: list[Ask] = []
        for _, body in gone:
            design = lab.take_back(design, body["before"])
            back = [*body["left"], *back]
            labs.mark_back(space_id, body)
        since, first = gone[-1]  # the person's own round, and the design it made
        asked: Ask | None = first.get("asked")
        if asked is not None:  # put away by that round, or answered by it: neither holds now
            kept["skipped"] = [s for s in kept["skipped"] if s["id"] != asked["id"]]
        queue: dict[str, Ask] = {}
        for ask in [*([asked] if asked else []), *back, *kept["asks"]]:
            if ask["basis_rev"] < since:
                queue.setdefault(ask["id"], ask)  # the oldest: as it was before the round
        fits = [f for a in queue.values() if (f := _fitted(design, design, a)) is not None]
        fits.sort(key=lambda a: (asked is None or a["id"] != asked["id"], _turn(a)))
        kept["asks"], kept["design"] = fits, design
        told = _told(labs, space_id, "undo", _between(was, design), of=last["id"])
        labs.add_round(
            space_id,
            kept["rev"],
            {"round": told, "changes": [], "before": {}, "dropped": [], "left": []},
        )
    return _moved(daemon, space_id, told)


def _between(was: Design, now: Design) -> list[LabChanged]:
    """What an undo moved on the canvas: `new` is back, `out` is gone, and a clash open again marks both of
    its points. A point that round had added is `out` and in no list any more."""
    out: dict[str, LabChanged] = {}
    for name in ("areas", "points"):
        for key in {**was[name], **now[name]}:
            old, new = was[name].get(key), now[name].get(key)
            if old != new and (alive(old) or alive(new)):
                what: Literal["new", "changed", "out"] = (
                    "out" if not alive(new) else "changed" if alive(old) else "new"
                )
                out[key] = {"id": key, "what": what}
    for key, clash in now["clashes"].items():
        if clash["state"] == "open" and was["clashes"].get(key, {}).get("state") != "open":
            for point in (clash["a"], clash["b"]):
                out[point] = {"id": point, "what": "clash"}
    return list(out.values())


# --- what Athena brings ----------------------------------------------------------------------------------


def _late(labs: Labs, space_id: str, undone: int | None) -> bool:
    """Whether an undo came after what this was written for."""
    return undone is not None and labs.newest(space_id, "undo") != undone


def ready(
    daemon: Daemon,
    space_id: str,
    asks: Iterable[Ask],
    basis_rev: int,
    *,
    undone: int | None = None,
    name: str = "",
) -> list[str]:
    """Questions written for the design at `basis_rev`, put behind the ones that wait: each only as it fits
    the design as it stands now, and none in the words of one waiting or put away. Answers the ids they
    were given. No round: the design does not move. With `name`, the project is called that, once, while it
    still has the name made by rule."""
    added: list[str] = []
    named = False
    try:
        with _changing(daemon, space_id) as (labs, kept):
            if _late(labs, space_id, undone):
                raise _Nothing
            words = {_same(a["ask"]) for a in [*kept["asks"], *kept["skipped"]]}
            for raw in asks:
                ask = {**raw, "id": mint(ASK_PREFIX), "basis_rev": basis_rev}
                fits = _fitted(kept["design"], kept["design"], ask)
                if fits is None or _same(fits["ask"]) in words:
                    continue
                words.add(_same(fits["ask"]))
                kept["asks"].append(fits)
                added.append(fits["id"])
            if not added:
                raise _Nothing
            kept["asks"].sort(key=_turn)
            if name and (first := kept.pop("first_name", None)) is not None:
                named = daemon.spaces.get(space_id)["name"] == first
                if named:
                    daemon.spaces.update(space_id, {"name": name})
    except _Nothing:
        pass
    if named:
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return added


def add(
    daemon: Daemon,
    space_id: str,
    source: Literal["draft", "page"],
    changes: Iterable[Any],
    ideas: Iterable[dict[str, Any]] = (),
    *,
    basis_rev: int | None = None,
    undone: int | None = None,
) -> LabRound | None:
    """Athena's own round: drafts or finds, and ideas (`{name, text, changes}`) kept apart until the person
    takes one. None, and nothing written, when nothing of it fits."""
    wanted = list(changes)
    try:
        with _changing(daemon, space_id) as (labs, kept):
            if _late(labs, space_id, undone):
                raise _Nothing
            wanted = homed(kept["design"], wanted)
            made = lab.apply(kept["design"], wanted, source, kept["rev"], basis_rev=basis_rev)
            had = kept["ideas_made"]
            for one in ideas:
                kept["ideas_made"] += 1  # never given again, not even after an undo took the idea out
                _put_idea(
                    made,
                    {
                        "id": f"i_{kept['ideas_made']}",
                        "name": one["name"],
                        "text": one["text"],
                        "state": "open",
                        "changes": one["changes"],
                        "basis_rev": kept["rev"] if basis_rev is None else basis_rev,
                    },
                )
            if len(made.dropped) == len(wanted) and kept["ideas_made"] == had:
                raise _Nothing
            told = _round(labs, space_id, kept, source, made, changes=wanted)
    except _Nothing:
        return None
    return told


def drafted(daemon: Daemon, space_id: str, areas: Collection[str], basis: Basis) -> None:
    """She has been over these areas, and the ones she drafted herself. One the person touched since is still
    owed."""
    labs = Labs(daemon.store)
    with daemon.store.tx():
        kept = labs.get(space_id)
        if _late(labs, space_id, basis.undone):
            return
        hers = [k for k, a in kept["design"]["areas"].items() if a["state"] == "draft"]
        kept["drafted"] = list(dict.fromkeys([*kept.get("drafted", []), *areas, *hers]))
        owed: dict[str, int] = kept.get("owed", {})
        kept["owed"] = {k: rev for k, rev in owed.items() if k not in areas or rev > basis.rev}
        labs.note(space_id, kept)
