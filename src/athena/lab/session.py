"""What is done to a lab, by the person and by Athena (ADR 0101, docs/features/think-lab.md).

Every write takes the lab as it stands inside one transaction, changes its design through `lab/changes.py`
alone, appends its round, moves `rev` one on and commits; the windows are told after that. Nothing here
calls a model or starts one: a pick applies the changes its option already carries, and what a model wrote
comes in through `ready`, `add` and `words` with the `Basis` it was written for.

**The questions ready** (`asks`) always fit the design as it stands. After each round the ones behind stay,
unless a point or an area's name they would change was changed or taken out meanwhile, or fewer than two of
their options would still do something; an option that would do nothing any more goes alone. What left is
kept with the round, so taking that round back gives it back.

**What she would change** (`offer`, lab/offers.py) is kept while the person wants to be asked first (`way`).
What came of their words or of her own accord then makes one offer of parts and leaves the design alone;
`settle` takes and leaves them. Each round weighs the offer again, and keeps it as it was before, so
taking the round back gives it back.

**What comes late.** `at_rev` tells what changed since a call began, but not across an undo, which gives rows
back with the revision they had. So what was written before an undo and lands after it is dropped whole.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Iterable, Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING, Any, Literal, NamedTuple, cast, get_args

from athena import admission
from athena.clock import mint, now_iso
from athena.codes import said
from athena.contracts import (
    LAB_LOOSE,
    LAB_SENTENCE_MAX,
    ChangeWay,
    Lab,
    LabAsk,
    LabChanged,
    LabEnded,
    LabHeld,
    LabMoved,
    LabOffer,
    LabReworked,
    LabRound,
    LabSheet,
    LabSourceOf,
    LabStep,
    LabSummary,
    LabTrouble,
    PictureRef,
)
from athena.errors import ApiError
from athena.lab import changes as lab
from athena.lab import offers, pictured, sums, tools
from athena.lab.changes import Applied, Design, alive
from athena.lab.lists import followed, homed, in_numbers, joined, taken
from athena.lab.plain import shortened
from athena.lab.reading import NAME_MAX, OPTIONS_MIN
from athena.lab.store import THEIRS, Body, Kept, Labs
from athena.lab.view import wire

if TYPE_CHECKING:
    from athena.app import Daemon

#: A question as it is kept: `contracts.LabAsk` without `touches`, which are counted at each read.
Ask = dict[str, Any]

ROUND_PREFIX = "r_"
ASK_PREFIX = "q_"
LOOKUP_PREFIX = "l_"
WISH_PREFIX = "w_"
ASKED_LATELY = 6  # steps in which a question that left is still known to the words said to it
COUNTS_KEPT = 40  # what she named as counted on, remembered: the newest
LEFT_MAX = 40  # parts of her offers that the person did not want, remembered: the newest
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
    return shortened(words, NAME_MAX)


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
    name, kept, rounds, last, turn = Labs(daemon.store).read(space_id)
    design = kept["design"]
    ideas = {k: _idea_shown(design, i) for k, i in design["ideas"].items()}
    areas = {
        k: {**_pictured(a, pictured.of_area(kept, k)), "hue": lab.hue_worn(a)}
        for k, a in design["areas"].items()
    }
    shown = wire(
        space_id,
        name,
        kept["sentence"],
        kept["rev"],
        {**design, "areas": areas, "ideas": ideas},
        [_ask_shown(kept, a) for a in kept["asks"]],
        daemon.lab.doing(space_id),
        rounds,
        tools.wire(daemon, space_id, kept),
        last=last,
        turn=turn,
        trouble=kept.get("trouble"),
    )
    if "held" in kept:
        shown["held"] = kept["held"]
    if asks_first(kept):
        shown["way"] = "ask"
    if offer := kept.get("offer"):
        shown["offer"] = cast("LabOffer", offers.shown(design, offer))
    if "beside" in kept:
        from athena.lab import beside  # it works through this module

        if now := beside.shown(kept):
            shown["beside"] = now
    if sheet := kept.get("sheet"):
        written = {k: v for k, v in sheet.items() if k != "of"}
        shown["sheet"] = cast("LabSheet", {**written, "behind": sheet["of"] != lab.mark_of(design)})
    return shown


def _pictured(row: dict[str, Any], picture: PictureRef | None) -> dict[str, Any]:
    return row if picture is None else {**row, "picture": picture}


def _ask_shown(kept: Kept, ask: Ask) -> LabAsk:
    design = kept["design"]
    options = [
        {
            **_pictured(o, pictured.of_option(kept, o)),
            "changes": in_numbers(design, o["changes"], kept["sentence"]),
            "touches": lab.touches(design, o["changes"]),
        }
        for o in ask["options"]
    ]
    touched = list(dict.fromkeys(p for o in options for p in o["touches"]))
    return cast("LabAsk", {**ask, "options": options, "touches": touched})


def _idea_shown(design: Design, idea: dict[str, Any]) -> dict[str, Any]:
    shown = {k: v for k, v in idea.items() if k != "basis_rev"}  # the daemon's alone
    return {
        **shown,
        "changes": in_numbers(design, idea["changes"]),
        "touches": lab.touches(design, idea["changes"]),
    }


def listed(daemon: Daemon) -> list[LabSummary]:
    """Every lab, the one that moved last first."""
    return [
        {
            "space_id": row.space_id,
            "name": row.name,
            "sentence": row.kept["sentence"],
            "areas": sum(alive(a) and k != LAB_LOOSE for k, a in row.kept["design"]["areas"].items()),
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


def asked_lately(daemon: Daemon, space_id: str, ask_id: str) -> Ask | None:
    """A question that left the queue in one of the last steps, as it was: they may still be reading it."""
    labs = Labs(daemon.store)
    bodies = labs.standing_since(space_id, labs.next_n(space_id) - ASKED_LATELY)
    asks = (a for _, body in bodies for a in body["left"])
    return next((a for a in asks if a["id"] == ask_id), None)


def stand(daemon: Daemon, space_id: str) -> Stand:
    """Everything a call is written from, of one moment."""
    labs = Labs(daemon.store)
    with daemon.store.tx():
        name, kept, *_ = labs.read(space_id)
        return Stand(name, kept, labs.rounds(space_id), _basis(labs, space_id, kept["rev"]))


def _basis(labs: Labs, space_id: str, rev: int) -> Basis:
    return Basis(rev, labs.newest(space_id, "undo", "again"))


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


@contextmanager
def noting(daemon: Daemon, space_id: str) -> Iterator[Kept]:
    """What is kept beside the design, changed: no round and no revision, and nobody is told."""
    labs = Labs(daemon.store)
    with daemon.store.tx():
        kept = labs.get(space_id)
        yield kept
        labs.note(space_id, kept)


def trouble(daemon: Daemon, space_id: str, why: LabTrouble | None) -> None:
    """What she was on failed, or (None) is tried again. The design has not moved."""
    with noting(daemon, space_id) as kept:
        kept.pop("trouble", None)
        if why is not None:
            kept["trouble"] = why


def again(kept: Kept, *, retry: bool) -> None:
    """What the person asked to have looked up, or to decide, and did not get is tried once more, or
    forgotten: they moved on. What they said is tried once more either way: it is never forgotten."""
    kept["unput"] = [{k: v for k, v in x.items() if k != "failed"} for x in kept.get("unput", [])]
    for what in ("lookups", "wishes"):
        rows = kept.get(what, [])
        if retry:
            kept[what] = [{k: v for k, v in x.items() if k != "failed"} for x in rows]
        else:
            kept[what] = [x for x in rows if not x.get("failed")]


def held(daemon: Daemon, space_id: str, why: LabHeld | None) -> None:
    """Why she prepares nothing for now, or (None) that she may again. Told only when that is news."""
    if stand(daemon, space_id).kept.get("held") == why:
        return
    with noting(daemon, space_id) as kept:
        kept.pop("held", None)
        if why is not None:
            kept["held"] = why
    tell(daemon, space_id)


def _told(labs: Labs, space_id: str, source: LabSourceOf, changed: list[LabChanged], **more: Any) -> LabRound:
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
    settled: Collection[str] = (),
    offer: offers.Offer | None = None,
    put: Iterable[dict[str, Any]] = (),
    **more: Any,
) -> LabRound:
    """The design with what was made of it, the questions that still fit it, and the round appended. `over`:
    waiting questions that leave with this round, though their changes would still fit; `settled`: what the
    person wanted to decide and no question need be written for any more; `offer`: takes the place of the one
    that waits, which is else weighed again; `put`: what they said that this round puts on the map."""
    waiting = [a for a in kept["asks"] if asked is None or a["id"] != asked["id"]]
    queue = [a for a in waiting if a["id"] not in over]
    kept["asks"], left = _requeued(kept["design"], made.design, queue, kept["skipped"], kept["rev"])
    left += [a for a in waiting if a["id"] in over]
    was, kept["design"] = kept["design"], made.design
    told = _told(labs, space_id, source, _told_before(was, made, kept["sentence"]), **more)
    if anew := _reworked(was, made.design):
        told["worked"] = anew
    if ended := _ended(was, made.design):
        told["ended"] = ended
    waited = kept.get("offer")
    if offer is not None or made.before:
        now_ = offer or waited
        kept["offer"], gone = offers.fitted(made.design, now_, kept["rev"])
        if names := [n for p in gone if (n := offers.named(made.design, p))]:
            told["overtook"] = names
        if now_ is not None and kept["offer"] is None:
            _asked_again(kept, now_)
    if made.dropped:
        told["dropped"] = len(made.dropped)
    body: Body = {
        "round": told,
        "changes": list(changes),
        "before": made.before,
        "dropped": made.dropped,
        "left": left,
    }
    if waited is not None:
        body["offer"] = waited
    if asked is not None:
        body["asked"] = asked
    if put:
        body["put"] = put
    if done := [w for w in kept.get("wishes", []) if w["id"] in settled]:
        kept["wishes"], body["settled"] = [w for w in kept["wishes"] if w not in done], done
    if source == "hand":  # what is done by hand is done: she adds nothing to it until the talk comes to it
        opened = [c["id"] for c in made.changed if c["what"] == "new" and c["id"] in made.design["areas"]]
        kept["drafted"] = list(dict.fromkeys([*kept.get("drafted", []), *opened]))
    elif source in THEIRS:  # she drafts for what the person touched (lab/think.py)
        kept.setdefault("owed", {}).update(dict.fromkeys(_areas(made), kept["rev"]))
    if source in THEIRS and source != "keep":  # what may leave lines behind that are no longer true
        moved = kept.setdefault("moved", {})
        for c in told["changed"]:
            row = was["points"].get(c["id"])
            if c["what"] in ("new", "changed", "out"):
                first = moved.get(c["id"], {}).get("was") or (row and f"{row['name']}: {row['text']}") or ""
                moved[c["id"]] = {"rev": kept["rev"], "was": first}
    labs.add_round(space_id, kept["rev"], body)
    return told


def _told_before(was: Design, made: Applied, sentence: str) -> list[LabChanged]:
    """What changed, and with it what a text with numbers worked out in it said until then."""
    out: list[LabChanged] = []
    now, sep = sums.worked(was), sums.style(was, sentence)
    for c in made.changed:
        row = was["points"].get(c["id"]) if c["what"] in ("changed", "out") else None
        if row and sums.braced(row["text"]):
            c = {**c, "was": {"name": row["name"], "text": sums.filled(row["text"], was, now, sep)}}
        out.append(c)
    return out


def _reworked(was: Design, now: Design) -> list[LabReworked]:
    """The sums that were there and come out otherwise."""
    before, after = sums.worked(was), sums.worked(now)
    return [{"id": k, "was": before[k], "now": v} for k, v in after.items() if k in before and before[k] != v]


def _ended(was: Design, now: Design) -> list[LabEnded]:
    """The clashes that were open and that she said are settled, with what settled them."""
    return [
        {"a": x["a"], "b": x["b"], "why": x["over"]}
        for k, x in now["clashes"].items()
        if "over" in x and was["clashes"].get(k, {}).get("state") == "open"
    ]


def _asked_again(kept: Kept, offer: offers.Offer) -> None:
    """The question an offer answered comes back, first, when nothing of the offer was taken."""
    asked: Ask | None = None if offer.get("took") else offer.get("asked")
    if asked is None or (fits := _fitted(kept["design"], kept["design"], asked)) is None:
        return
    kept["asks"] = [fits, *(a for a in kept["asks"] if _same(a["ask"]) != _same(fits["ask"]))]


def _areas(made: Applied) -> list[str]:
    """The areas a round touched that still stand."""
    areas, points = made.design["areas"], made.design["points"]
    named = [
        points[c["id"]]["area"] if c["id"] in points else c["id"] for c in made.changed if c["what"] != "out"
    ]
    return [k for k in dict.fromkeys(named) if alive(areas.get(k))]


# --- the questions ready ---------------------------------------------------------------------------------


def _turn(ask: Ask) -> int:
    """What is asked first: an open clash, then what the person asked to decide, then an order for the cards,
    which more answers would overtake."""
    if "clash" in ask:
        return 0
    return 1 if ask.get("asked_for") else 2 if ask["kind"] == "order" else 3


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
    *,
    took: Collection[str] = (),
    refused: Collection[str] = (),
    ideas: Iterable[dict[str, Any]] = (),
    decide: str = "",
    settled: Collection[str] = (),
    look_up: str = "",
    steps: Iterable[LabStep] = (),
    wants: Collection[str] = (),
    fork: str = "",
    counts_on: str = "",
    name: str = "",
    way: ChangeWay = "do",
    later: dict[str, Any] | None = None,
    wide: bool = False,
) -> LabMoved:
    """The person's own words, read by a model as changes; they answer that question when it still waits.
    `stay`: the waiting questions that still make sense beside them, which no rule could tell; the others
    leave, and so does one that came while the words were read. None: all may stay. `took` and `refused`: the
    ideas that waited and that they said so of; the changes of one they took are made before `changes`, which
    win. `ideas`: what they asked for to choose from, as in `add`. `decide`: what they want to decide next,
    and `settled`: the earlier such wishes that these words answer. `look_up`: what they asked to have looked
    up. `steps`: where the map goes with each sentence of her reply, among what stands after this round.
    `wants` and `fork`: what she asked for, and what she said is ripe to decide. `counts_on`: what she named
    as looked at by nobody. `name`: as in `ready`.
    Everything here goes with this round when it is taken back.
    `later`: she only answered, and what they said is put on the map by a call of its own (`put`), which is
    told what is in here: `about`, `ideas`, how many they asked for, and `ask`, the question they answered.

    `way`: how they wanted it when they said it. With `ask`, then or now, what the words would change and the
    ideas they took make an offer, and the design is as it was; an idea they refused is refused, since that
    changes nothing they decided. A question answered so waits with the offer. `wide`: they brought something
    new that much would have to answer for, so it is offered too, and gone through (`put`)."""
    with _changing(daemon, space_id) as (labs, kept):
        if labs.newest(space_id, "undo", "again") != basis.undone:
            raise ApiError("space_busy", said("lab.words.overtaken"))
        ask = next((a for a in kept["asks"] if a["id"] == ask_id), None)
        wide = wide or _gone_through(kept)
        asking = wide or way == "ask" or asks_first(kept)
        gone = [] if stay is None else [a["id"] for a in kept["asks"] if a["id"] not in stay]
        had = kept["design"]["ideas"]  # one they took or refused on the canvas meanwhile stays as it is
        yes, no = ([had[k] for k in keys if had[k]["state"] == "open"] for keys in (took, refused))
        settles = ask.get("clash") if ask else None
        offer: offers.Offer | None = None
        first = taken(kept["design"], yes, kept["rev"])
        would = followed(first, changes, kept["rev"], basis_rev=basis.rev, settles=settles)
        reply, wants = _whole(reply, would, kept["sentence"], wants)
        if asking:
            made = lab.apply(kept["design"], [], "words", kept["rev"])
            parts, made.dropped = offers.made(
                kept["design"], changes, "words", basis.rev, kept["rev"], ideas=yes
            )
            if parts:
                offer = _offered(kept, "words", basis.rev, parts, said=said_, reply=reply)
                offer |= {"asked": ask or _still_asked(kept), "over": gone, "settled": list(settled)}
                _to_go_through(offer, wide)
                gone, settled = [], ()
            yes = []
        else:
            made = would
        for row in yes:
            _put_idea(made, {**row, "state": "taken"})
            made.changed.append({"id": row["id"], "what": "kept"})
        for row in no:
            _put_idea(made, {**row, "state": "refused"})
            made.changed.append({"id": row["id"], "what": "out"})
        _offer(kept, made, ideas, basis.rev)
        more: dict[str, Any] = {"ask": ask["ask"]} if ask else {}
        if shown := _shown(made.design, steps):
            more["steps"] = shown
        if wants:
            more["wants"] = wants
        told = _round(
            labs, space_id, kept, "words", made,
            changes=[] if asking else [*(c for row in yes for c in row["changes"]), *changes],
            asked=ask, over=gone, settled=settled, offer=offer, said=said_, reply=reply, **more,
        )  # fmt: skip
        if later is not None:
            entry = {"round": told["id"], "rev": kept["rev"], "said": said_, "reply": reply, "way": way}
            kept["unput"] = [*kept.get("unput", []), {**entry, **later, **({"ask": ask} if ask else {})}]
        if decide:
            wish = {"id": mint(WISH_PREFIX), "what": decide, "rev": kept["rev"]}
            kept["wishes"] = [*kept.get("wishes", []), wish]
        _counts(kept, told, counts_on)
        _to_decide(kept, "" if decide else fork)
        if look_up:
            _to_look_up(kept, [(look_up, "")], kept["rev"])
        named = _name(daemon, space_id, kept, name)
    if named:
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return _moved(daemon, space_id, told)


def unput(kept: Kept) -> list[dict[str, Any]]:
    """What they said that is still to be put on the map, the oldest first; not what could not be."""
    return [x for x in kept.get("unput", []) if not x.get("failed")]


def put(
    daemon: Daemon,
    space_id: str,
    rounds_: Collection[str],
    changes: list[Any],
    ideas: Iterable[dict[str, Any]],
    basis: Basis,
    *,
    wide: bool = False,
) -> LabRound | None:
    """What they said in those rounds, on the map: a round of its own, which goes when the words are taken
    back. While they want to be asked first it makes an offer instead, as `words` does, and also when it is
    something new that much would have to answer for (`wide`), or is said to such an offer: then she goes
    through what it touches (lab/think.py). None when nothing of it belongs there, or when they took a step
    back meanwhile."""
    nothing: list[str] = []
    try:
        with _changing(daemon, space_id) as (labs, kept):
            if _late(labs, space_id, basis.undone):
                raise _Nothing
            rows = [x for x in kept.get("unput", []) if x["round"] in rounds_]
            if not rows:
                raise _Nothing
            design, rev = kept["design"], kept["rev"]
            offer: offers.Offer | None = None
            wide = wide or _gone_through(kept)
            asking = wide or asks_first(kept) or any(x["way"] == "ask" for x in rows)
            wanted = homed(design, changes)
            made = lab.apply(design, [] if asking else wanted, "put", rev, basis_rev=basis.rev)
            if asking:
                parts, made.dropped = offers.made(design, wanted, "words", basis.rev, rev)
                if parts:
                    last = rows[-1]
                    offer = _offered(kept, "words", basis.rev, parts, said=last["said"], reply=last["reply"])
                    asked = next((x["ask"] for x in reversed(rows) if x.get("ask")), None)
                    offer |= {"asked": asked or _still_asked(kept), "over": [], "settled": []}
                    _to_go_through(offer, wide)
            brought = _offer(kept, made, ideas, basis.rev)
            if not made.before and offer is None and not brought:
                nothing = [x["round"] for x in rows]
                raise _Nothing
            kept["unput"] = [x for x in kept["unput"] if x not in rows]
            told = _round(
                labs, space_id, kept, "put", made, changes=[] if asking else wanted, offer=offer, put=rows
            )
    except _Nothing:
        if nothing:
            with noting(daemon, space_id) as kept:
                kept["unput"] = [x for x in kept.get("unput", []) if x["round"] not in nothing]
        return None
    return told


def reached(daemon: Daemon, space_id: str, offer_id: str, found: dict[str, Any], basis: Basis) -> None:
    """What the offer that waits touches, as parts of it. The design does not move; nothing is done when they
    answered it, or it was changed, while she looked."""
    try:
        with _changing(daemon, space_id) as (labs, kept):
            offer = kept.get("offer")
            brings = [
                c for p in (offer or {}).get("parts", []) for c in p["changes"] if c["do"] == "point_add"
            ]
            if offer is None or offer["id"] != offer_id or not brings or _late(labs, space_id, basis.undone):
                raise _Nothing
            whole = offers.reached(kept["design"], offer, found, basis.rev, kept["rev"])
            kept["offer"], _ = offers.fitted(kept["design"], whole, kept["rev"])
    except _Nothing:
        return


def not_put(daemon: Daemon, space_id: str, rounds_: Collection[str]) -> None:
    """What they said could not be put on the map. It is kept, and tried again when they go on."""
    with noting(daemon, space_id) as kept:
        rows = kept.get("unput", [])
        kept["unput"] = [{**x, "failed": True} if x["round"] in rounds_ else x for x in rows]


def paged(daemon: Daemon, space_id: str, sheet: dict[str, Any], design: Design) -> None:
    """The page as she wrote it for this design, in the place of an earlier one. The design does not move."""
    with _changing(daemon, space_id) as (_, kept):
        kept["sheet"] = {**sheet, "at": now_iso(), "of": lab.mark_of(design)}
        kept.pop("sheet_due", None)


def _whole(reply: str, made: Applied, sentence: str, wants: Iterable[str]) -> tuple[str, list[str]]:
    """Her turn as they read it: every number worked out from the design it speaks of, and at its end what she
    wants to know; and that by itself."""
    now, sep = sums.worked(made.design), sums.style(made.design, sentence)
    lines = [sums.filled(lab.given(x, made.ids), made.design, now, sep) for x in (reply, *wants)]
    return "\n".join(lines), lines[1:]


def _counts(kept: Kept, told: LabRound, what: str) -> None:
    """What she named goes with its round: taken back it does not count as named (lab/prompts.py)."""
    if what:
        kept["counts_on"] = [*kept.get("counts_on", []), {"what": what, "round": told["id"]}][-COUNTS_KEPT:]


def _to_decide(kept: Kept, fork: str) -> None:
    """The fork she named takes the place of one no question came for. While a question waits for them she
    writes none beside it."""
    kept["wishes"] = [w for w in kept.get("wishes", []) if not w.get("hers")]
    if fork and not kept["asks"] and not kept["wishes"]:
        kept["wishes"].append({"id": mint(WISH_PREFIX), "what": fork, "rev": kept["rev"], "hers": True})


def _name(daemon: Daemon, space_id: str, kept: Kept, name: str) -> bool:
    """The project called `name`, once, while it still has the name made by rule."""
    if not name or (first := kept.pop("first_name", None)) is None:
        return False
    if daemon.spaces.get(space_id)["name"] != first:
        return False
    daemon.spaces.update(space_id, {"name": name})
    return True


def _shown(design: Design, steps: Iterable[LabStep]) -> list[LabStep]:
    """The steps with only what stands in the design. One whose things are all gone is a step to nothing, and
    those at the end are left out; none at all when nothing is shown."""
    out: list[LabStep] = []
    for step in steps:
        ids = [k for k in step["ids"] if _stands(design, k)]
        lost = bool(step["ids"]) and not ids
        # nothing is stepped into without a name
        lost = lost or (not ids and step["near"] == "into")
        out.append({"ids": ids, "near": "near" if lost else step["near"]})
    while out and not out[-1]["ids"] and out[-1]["near"] not in ("whole", "above"):
        out.pop()
    return out


def _stands(design: Design, key: str) -> bool:
    idea = design["ideas"].get(key)
    if idea is not None:
        return bool(idea["state"] == "open")
    return alive(design["areas"].get(key)) or alive(design["points"].get(key))


def asks_first(kept: Kept) -> bool:
    return bool(kept.get("way") == "ask")


def way(daemon: Daemon, space_id: str, chosen: Any) -> Lab:
    """How she changes this design from now on. An offer that waits stays, nothing is applied: no round."""
    if chosen not in get_args(ChangeWay):
        raise ApiError("bad_request", "way must be do or ask")
    if chosen != ("ask" if asks_first(Labs(daemon.store).get(space_id)) else "do"):
        with _changing(daemon, space_id) as (_, kept):
            kept["way"] = chosen
    return view(daemon, space_id)


def _offered(
    kept: Kept, why: Literal["words", "own"], basis_rev: int, parts: list[offers.Part], **said_: str
) -> offers.Offer:
    head = {"id": mint(offers.OFFER_PREFIX), "at": now_iso(), "why": why, "basis_rev": basis_rev}
    return {**head, **said_, "parts": parts}


def _gone_through(kept: Kept) -> bool:
    """Whether she has said the reach of the offer that waits: what is said now is said to it."""
    return bool((kept.get("offer") or {}).get("says"))


def _to_go_through(offer: offers.Offer, wide: bool) -> None:
    if wide and any(c["do"] == "point_add" for p in offer["parts"] for c in p["changes"]):
        offer["reach_due"] = True


def _still_asked(kept: Kept) -> Ask | None:
    """The question of the offer that waits, when a new one takes its place and nothing of it was taken."""
    waited = kept.get("offer") or {}
    return None if waited.get("took") else waited.get("asked")


def settle(daemon: Daemon, space_id: str, take: list[str], leave: list[str]) -> LabMoved:
    """Parts of the offer taken and left, as one round: a part taken with all it needs, a part left with all
    that needs it. What was left is remembered, so she does not bring it again (lab/prompts.py)."""
    with _changing(daemon, space_id) as (labs, kept):
        offer = kept.get("offer")
        waits = {p["id"] for p in offer["parts"]} if offer else set()
        if offer is None or not waits.issuperset([*take, *leave]):
            raise ApiError("unknown_ref", said("lab.part_gone"))
        yes, no = offers.chosen(offer, take, leave)
        done = {p["id"] for p in (*yes, *no)}
        if len(done) < len(yes) + len(no):
            raise ApiError("bad_request", "a part to take needs one to leave")
        first = bool(yes) and not offer.get("took")
        asked: Ask = offer.get("asked") or {}
        design, rev = kept["design"], kept["rev"]
        lines = [{"id": p["id"], "would": offers.would(design, p), "rev": rev} for p in no]
        made = lab.apply(design, [], "offer", rev)
        for n, part in enumerate(yes):
            clash = asked.get("clash") if first and not n else None
            made = joined(made, offers.do(made.design, part, rev, settles=clash))
        for part, state, what in [*((p, "taken", "kept") for p in yes), *((p, "refused", "out") for p in no)]:
            if "idea" in part:
                _put_idea(made, {**design["ideas"][part["idea"]], "state": state})
                made.changed.append(cast("LabChanged", {"id": part["idea"], "what": what}))
        counts: dict[str, Any] = {k: n for k, n in (("took", len(yes)), ("left", len(no))) if n}
        # written together with what was just taken, so that is not newer than they are
        rest = [{**p, "rev": rev} for p in offer["parts"] if p["id"] not in done]
        told = _round(
            labs, space_id, kept, "offer", made,
            changes=[c for p in yes for c in p["changes"]],
            over=offer.get("over", ()) if first else (), settled=offer.get("settled", ()) if first else (),
            offer={**offer, "parts": rest, "took": bool(yes) or bool(offer.get("took"))},
            **counts,
        )  # fmt: skip
        kept["left"] = [*kept.get("left", []), *lines][-LEFT_MAX:]
    return _moved(daemon, space_id, told)


def hand(daemon: Daemon, space_id: str, changes: list[Any]) -> LabMoved:
    """What the person changed by hand, at once and without a model. Refused with the first reason when none
    of it fits; what fits stands when some does not."""
    with _changing(daemon, space_id) as (labs, kept):
        made = lab.apply(kept["design"], changes, "hand", kept["rev"])
        if not made.before:  # tying two points marks neither, and is a change all the same
            raise ApiError("bad_request", made.dropped[0]["why"] if made.dropped else "nothing to change")
        told = _round(labs, space_id, kept, "hand", made, changes=changes)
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


def _offer(kept: Kept, made: Applied, ideas: Iterable[dict[str, Any]], basis_rev: int | None) -> bool:
    """Her ideas (`{name, text, changes}`) beside the design just made, each open until the person takes or
    refuses it, and told with the round as anything new is; whether there was one."""
    # written together with this round, so what the round itself changed is not newer than they are
    rev = kept["rev"] if basis_rev in (None, kept["rev"] - 1) else basis_rev
    had = kept["ideas_made"]
    for one in ideas:
        kept["ideas_made"] += 1  # never given again, not even after an undo took the idea out
        row = {"id": f"i_{kept['ideas_made']}", "name": one["name"], "text": one["text"], "state": "open"}
        _put_idea(made, {**row, "changes": one["changes"], "basis_rev": rev})
        made.changed.append({"id": row["id"], "what": "new"})
    return bool(kept["ideas_made"] > had)


def undo(daemon: Daemon, space_id: str) -> LabMoved:
    """Takes back the person's newest round that stands and every round after it, newest first. What it
    answered is the first question again, and a step that answered none leaves the first as it is; questions
    written for a design that had it leave."""
    with _changing(daemon, space_id) as (labs, kept):
        last = labs.last(space_id)
        if last is None:
            raise ApiError("bad_request", said("lab.nothing_back"))
        was, design = kept["design"], kept["design"]
        had = {k: kept[k] for k in _WAITING if k in kept}
        gone = labs.standing_since(space_id, last["n"])
        back: list[Ask] = []
        wishes: list[dict[str, Any]] = kept.get("wishes", [])
        unput_: list[dict[str, Any]] = kept.get("unput", [])
        for _, body in gone:
            design = lab.take_back(design, body["before"])
            back = [*body["left"], *back]
            wishes = [*body.get("settled", []), *wishes]
            unput_ = [*body.get("put", []), *unput_]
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
        # a step that answered none: what comes back goes behind what waits, and her question stays
        waits = {} if asked else {a["id"]: n for n, a in enumerate(kept["asks"])}
        fits.sort(
            key=lambda a: (asked is None or a["id"] != asked["id"], _turn(a), waits.get(a["id"], len(waits)))
        )
        kept["asks"], kept["design"] = fits, design
        kept["lookups"] = [x for x in kept.get("lookups", []) if x["rev"] < since]
        kept["wishes"] = [x for x in wishes if x["rev"] < since]
        kept["unput"] = [x for x in unput_ if x["rev"] < since]
        kept["left"] = [x for x in kept.get("left", []) if x["rev"] < since]
        kept["offer"], _ = offers.fitted(design, first.get("offer"), kept["rev"])
        if kept["offer"] and (answered := kept["offer"].get("asked")):  # it waits with the offer again
            kept["asks"] = [a for a in kept["asks"] if a["id"] != answered["id"]]
        told = _told(labs, space_id, "undo", _between(was, design), of=last["id"])
        labs.add_round(
            space_id,
            kept["rev"],
            {
                "round": told, "changes": [], "before": {}, "dropped": [], "left": [],
                "again": {
                    "rows": lab.rows_of(was, design), "had": had,
                    "took": [body["round"]["id"] for _, body in gone],
                },
            },
        )  # fmt: skip
    return _moved(daemon, space_id, told)


#: What waits beside the design, as a step back finds it and a step forward gives it back.
_WAITING = ("asks", "skipped", "lookups", "wishes", "unput", "owed", "moved", "drafted", "offer", "left")


def stand_again(daemon: Daemon, space_id: str) -> LabMoved:
    """What the newest step back took away stands again: only while nothing has come after that step, so
    nothing that was written since can be lost."""
    with _changing(daemon, space_id) as (labs, kept):
        newest = labs.newest_body(space_id)
        way = (newest or {}).get("again")
        if newest is None or newest["round"]["source"] != "undo" or not way:
            raise ApiError("bad_request", said("lab.nothing_back"))
        was = kept["design"]
        kept["design"] = design = lab.take_back(was, way["rows"])
        for key in _WAITING:
            if key in way["had"]:
                kept[key] = way["had"][key]
        for round_id in way["took"]:
            if (body := labs.body_of(space_id, round_id)) is not None:
                labs.mark_back(space_id, body, back=False)
        labs.mark_back(space_id, newest)
        told = _told(labs, space_id, "again", _between(was, design), of=newest["round"]["id"])
        labs.add_round(
            space_id, kept["rev"], {"round": told, "changes": [], "before": {}, "dropped": [], "left": []}
        )
    return _moved(daemon, space_id, told)


def _between(was: Design, now: Design) -> list[LabChanged]:
    """What an undo moved on the canvas: `new` is back, `out` is gone, and a clash open again marks both of
    its points. A point or an idea that round had added is `out` and in no list any more."""
    out: dict[str, LabChanged] = {}
    for name in ("areas", "points"):
        for key in {**was[name], **now[name]}:
            old, new = was[name].get(key), now[name].get(key)
            if old != new and (alive(old) or alive(new)):
                what: Literal["new", "changed", "out"] = (
                    "out" if not alive(new) else "changed" if alive(old) else "new"
                )
                out[key] = {"id": key, "what": what}
    for key in {**was["ideas"], **now["ideas"]}:
        stood, stands = (d["ideas"].get(key, {}).get("state") == "open" for d in (was, now))
        if stood != stands:
            out[key] = {"id": key, "what": "new" if stands else "out"}
    for key, clash in now["clashes"].items():
        if clash["state"] == "open" and was["clashes"].get(key, {}).get("state") != "open":
            for point in (clash["a"], clash["b"]):
                out[point] = {"id": point, "what": "clash"}
    return list(out.values())


def spoke(
    daemon: Daemon,
    space_id: str,
    step: int,
    reply: str,
    wants: Collection[str],
    fork: str,
    basis: Basis,
    counts_on: str = "",
) -> LabRound | None:
    """The turn she took by herself after the person's step number `step`: a round that changes nothing. None
    when they have gone on meanwhile."""
    try:
        with _changing(daemon, space_id) as (labs, kept):
            last = labs.last(space_id)
            if _late(labs, space_id, basis.undone) or last is None or last["n"] != step:
                raise _Nothing
            made = lab.apply(kept["design"], [], "draft", kept["rev"])
            whole, wants = _whole(reply, made, kept["sentence"], wants)
            more: dict[str, Any] = {"wants": wants} if wants else {}
            told = _round(labs, space_id, kept, "draft", made, reply=whole, **more)
            _counts(kept, told, counts_on)
            _to_decide(kept, fork)
            kept["spoken"] = step
    except _Nothing:
        return None
    return told


# --- what Athena brings ----------------------------------------------------------------------------------


def _late(labs: Labs, space_id: str, undone: int | None) -> bool:
    """Whether an undo came after what this was written for."""
    return undone is not None and labs.newest(space_id, "undo", "again") != undone


def ready(
    daemon: Daemon,
    space_id: str,
    asks: Iterable[Ask],
    basis_rev: int,
    *,
    undone: int | None = None,
    name: str = "",
    over: Collection[str] = (),
    wish: str = "",
) -> list[str]:
    """Questions written for the design at `basis_rev`, put behind the ones that wait: each only as it fits
    the design as it stands now, and none in the words of one waiting or put away. Answers the ids they
    were given. No round: the design does not move. With `name`, the project is called that, once, while it
    still has the name made by rule. `over`: those waiting that a later step has settled; they leave, but
    never the first, which the person may be reading. `wish`: what the person asked to decide, when that is
    what the question was written for. It goes before those that wait, also in the words of one of them, whose
    place it takes, or of one put away; and it is not taken when the wish is gone by now."""
    added: list[str] = []
    named = False
    try:
        with _changing(daemon, space_id) as (labs, kept):
            if _late(labs, space_id, undone):
                raise _Nothing
            wishes = kept.get("wishes", [])
            if wish and all(w["id"] != wish for w in wishes):
                raise _Nothing
            stay = [a for n, a in enumerate(kept["asks"]) if a["id"] not in over or not (n or wish)]
            words = {_same(a["ask"]) for a in [*kept["asks"], *kept["skipped"]]} if not wish else set()
            for raw in asks:
                ask = {**raw, "id": mint(ASK_PREFIX), "basis_rev": basis_rev}
                asked_for = any(w["id"] == wish and not w.get("hers") for w in wishes)
                fits = _fitted(
                    kept["design"], kept["design"], {**ask, "asked_for": True} if asked_for else ask
                )
                if fits is None or _same(fits["ask"]) in words or not _may_ask(kept, fits):
                    continue
                words.add(_same(fits["ask"]))
                stay = [a for a in stay if _same(a["ask"]) != _same(fits["ask"])]
                stay = [fits, *stay] if wish else [*stay, fits]
                added.append(fits["id"])
            if not added and (wish or len(stay) == len(kept["asks"])):
                raise _Nothing
            if wish:
                kept["wishes"] = [w for w in wishes if w["id"] != wish]
            kept["asks"] = stay
            kept["asks"].sort(key=_turn)
            named = _name(daemon, space_id, kept, name)
    except _Nothing:
        pass
    if named:
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return added


def unmet(daemon: Daemon, space_id: str, wish: str) -> None:
    """No question came of what the person asked to decide. She does not try again by herself (`again`)."""
    with noting(daemon, space_id) as kept:
        rows = kept.get("wishes", [])
        kept["wishes"] = [{**w, "failed": True} if w["id"] == wish else w for w in rows]


def _may_ask(kept: Kept, ask: Ask) -> bool:
    """Whether a question about a tool is the first of its kind in this design; it is then noted."""
    opens = [o["opens"] for o in ask["options"] if o.get("opens")]
    offered = kept.setdefault("offered", [])
    if any(tool in offered for tool in opens):
        return False
    offered += opens
    return True


def connected(daemon: Daemon, space_id: str) -> None:
    """A question whether to connect a tool leaves once that tool is there."""
    here = {k for k, v in tools.wire(daemon, space_id, stand(daemon, space_id).kept).items() if v["on"]}  # type: ignore[index]

    def done(ask: Ask) -> bool:
        return any(o.get("opens") in here for o in ask["options"])

    try:
        with _changing(daemon, space_id) as (_, kept):
            stay = [a for a in kept["asks"] if not done(a)]
            if len(stay) == len(kept["asks"]):
                raise _Nothing
            kept["asks"] = stay
    except _Nothing:
        pass


def _to_look_up(kept: Kept, wanted: Iterable[tuple[str, str]], rev: int) -> None:
    rows = [{"id": mint(LOOKUP_PREFIX), "query": q, "area": area, "rev": rev} for q, area in wanted]
    kept["lookups"] = [*kept.get("lookups", []), *rows]


def look_up(daemon: Daemon, space_id: str, wanted: list[tuple[str, str]], basis: Basis, *, most: int) -> None:
    """What her drafts rest on, each a query and its area, to be looked up. No more than `most` of her own
    wait: the newest, which know the design best."""
    if not wanted:
        return
    with noting(daemon, space_id) as kept:
        if not _late(Labs(daemon.store), space_id, basis.undone):
            _to_look_up(kept, wanted, basis.rev)
            hers = [x["id"] for x in kept["lookups"] if x["area"]][-most:]
            kept["lookups"] = [x for x in kept["lookups"] if not x["area"] or x["id"] in hers]


def scenes(daemon: Daemon, space_id: str, said_: dict[str, str]) -> None:
    """What the pictures of areas show that were opened without a word about it."""
    if said_:
        with noting(daemon, space_id) as kept:
            kept["draws"] = {**said_, **kept.get("draws", {})}  # the first one stands


def add(
    daemon: Daemon,
    space_id: str,
    source: Literal["draft", "page"],
    changes: Iterable[Any],
    ideas: Iterable[dict[str, Any]] = (),
    *,
    basis_rev: int | None = None,
    undone: int | None = None,
    reply: str = "",
    looked_up: str = "",
) -> LabRound | None:
    """Athena's own round: drafts or finds, and ideas (`{name, text, changes}`) kept apart until the person
    takes one. None, and nothing written, when nothing of it fits, unless it has a `reply` to something the
    person asked for. None also when it only made an offer (`_of_her_own`)."""
    wanted = list(changes)
    try:
        with _changing(daemon, space_id) as (labs, kept):
            if _late(labs, space_id, undone):
                raise _Nothing
            if asks_first(kept):
                return _of_her_own(labs, space_id, kept, source, wanted, ideas, basis_rev, reply, looked_up)
            wanted = homed(kept["design"], wanted)
            made = lab.apply(
                kept["design"], wanted, source, kept["rev"], basis_rev=basis_rev, moved=kept.get("moved", {})
            )
            offered = _offer(kept, made, ideas, basis_rev)
            if len(made.dropped) == len(wanted) and not offered and not reply:
                raise _Nothing
            said_: dict[str, Any] = {"reply": reply, "looked_up": looked_up}
            more = {k: v for k, v in said_.items() if v}
            told = _round(labs, space_id, kept, source, made, changes=wanted, **more)
    except _Nothing:
        return None
    return told


def _of_her_own(
    labs: Labs,
    space_id: str,
    kept: Kept,
    source: Literal["draft", "page"],
    changes: list[Any],
    ideas: Iterable[dict[str, Any]],
    basis_rev: int | None,
    reply: str,
    looked_up: str,
) -> LabRound | None:
    """`add` while they want to be asked first: the changes join the offer that waits, or make one, and the
    design is as it was, but for the reasons of ties that are there: those are her words about what the person
    decided, and nobody decides them. A round only for such, for ideas, which wait anyway, and for an answer
    they asked for."""
    design, rev, waited = kept["design"], kept["rev"], kept.get("offer")
    reasons = [c for c in changes if _is_reason(design, c)]
    changes = [c for c in changes if c not in reasons]
    had = waited["parts"] if waited else []
    basis = rev - 1 if basis_rev is None else basis_rev
    parts, dropped = offers.made(design, changes, source, basis, rev, waiting=had)
    unwanted = {x["would"] for x in kept.get("left", [])}
    parts = offers.without(parts, [p["id"] for p in parts if offers.would(design, p) in unwanted])
    if parts:
        offer = waited or _offered(kept, "own", basis, [])
        kept["offer"] = {**offer, "parts": [*had, *parts]}
    made = lab.apply(design, reasons, source, rev, basis_rev=basis_rev)
    brought = _offer(kept, made, ideas, basis_rev) or bool(made.before)
    if not brought and not reply:
        if not parts:
            raise _Nothing
        return None
    made.dropped = dropped
    more: dict[str, Any] = {k: v for k, v in (("reply", reply), ("looked_up", looked_up)) if v}
    return _round(labs, space_id, kept, source, made, **more)


def _is_reason(design: Design, change: Any) -> bool:
    if not isinstance(change, dict) or change.get("do") != "link":
        return False
    return alive(design["links"].get(lab.link_id(str(change.get("point")), str(change.get("on")))))


def drafted(
    daemon: Daemon,
    space_id: str,
    areas: Collection[str],
    basis: Basis,
    *,
    no_idea: int | None = None,
    doubted: Collection[str] = (),
) -> None:
    """She has been over these areas, and the ones she drafted herself. One the person touched since is still
    owed. `no_idea`: the person's step after which one was due and she had none. `doubted`: the reasons she
    was to look at again; what she left as it was holds, unless a point got new words meanwhile."""
    labs = Labs(daemon.store)
    with daemon.store.tx():
        kept = labs.get(space_id)
        if _late(labs, space_id, basis.undone):
            return
        hers = [k for k, a in kept["design"]["areas"].items() if a["state"] == "draft"]
        kept["drafted"] = list(dict.fromkeys([*kept.get("drafted", []), *areas, *hers]))
        owed: dict[str, int] = kept.get("owed", {})
        kept["owed"] = {k: rev for k, rev in owed.items() if k not in areas or rev > basis.rev}
        kept["moved"] = {k: m for k, m in kept.get("moved", {}).items() if m["rev"] > basis.rev}
        links, points = kept["design"]["links"], kept["design"]["points"]
        for key in doubted:
            ends = [points.get(links[key][end]) for end in ("point", "on")] if key in links else []
            if ends and all(p is not None and p["at_rev"] <= basis.rev for p in ends):
                links[key].pop("stale", None)
        if no_idea is not None:
            kept["no_idea"] = no_idea
        labs.note(space_id, kept)
