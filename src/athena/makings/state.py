"""How a making stands, and what comes next in it (ADR 0192). Pure: everything here works on what is kept
of one making and calls nobody.

`kept` holds: `recipe` (the whole recipe it began with, so it goes on with that one), `step`; `chosen`, `who`
(in the person's words) and `look` (the same for somebody who draws); `asking` (the id of what she asks now),
`put` (every question she put in the talk, in order); `rounds`, `drawn` (pictures drawn, second ones too),
`fixes` (why the last pictures would not come alive), `next` (what the person wants different, while she waits
for their yes), `sent` (own pictures she may send away to draw from); `kept` (the picture she is to be, and
the second one), `lids` (every second picture there is, by the first); `day`, `called` (her name and line),
`named` (the project's name as the making gave it), `her_id` and `her` (her manifest and her picture's file as
they lie on the shelf), `alive` (the picture she came alive from); `said`; and what is under way: `doing` by
slot, and `trouble`.

A picture of a round holds, beside what the window reads: `at`, its place in the round, `who`, the words it
was drawn for, and `being`, whom it shows. A line of the talk holds the `step` that brought it."""

from __future__ import annotations

from collections import Counter
from copy import deepcopy
from typing import Any, cast

from athena.contracts import MakingChosen, MakingField, MakingStep, MakingWhyNot
from athena.makings import words
from athena.makings.desk import Work
from athena.makings.store import Kept
from athena.recipes import format as recipes
from athena.recipes.format import FIELDS, FIXED, against

#: What a step taken back restores. Her pictures are not here, nor what a window saw in them: what was drawn
#: stays, and so does what was learned from it.
_TAKEN_BACK = (
    "step",
    "chosen",
    "who",
    "look",
    "asking",
    "put",
    "next",
    "sent",
    "kept",
    "day",
    "called",
    "named",
    "her",
    "alive",
)


def begun(recipe: recipes.Read, her_id: str, name: str) -> Kept:
    first = recipe.step("talk").asks[0].id  # type: ignore[union-attr]  # a recipe has its talk, with a question
    return {
        "recipe": recipe.raw,
        "step": "talk",
        "chosen": dict(FIXED),
        "asking": first,
        "put": [first],
        "rounds": [],
        "drawn": 0,
        "lids": {},
        "fixes": [],
        "sent": [],
        "named": name,
        "her_id": her_id,
        "said": [],
    }


def recipe_of(kept: Kept) -> recipes.Read:
    return recipes.of(kept["recipe"])


def before(kept: Kept) -> dict[str, Any]:
    """As it is now, apart from what is changed after."""
    return deepcopy({k: kept[k] for k in _TAKEN_BACK if k in kept})


def as_before(kept: Kept, was: dict[str, Any]) -> Kept:
    """The making with everything a step can change as `was` has it. The second picture is the one there is
    now: it may have come in the meantime, or been found not to fit."""
    out = {**{k: v for k, v in kept.items() if k not in _TAKEN_BACK}, **deepcopy(was)}
    hers = out.get("kept")
    if hers is not None:
        hers.pop("lids", None)
        if (lids := kept["lids"].get(hers["picture_id"])) is not None:
            hers["lids"] = lids
    return out


def restore(kept: Kept, was: dict[str, Any], n: int) -> None:
    """Takes the person's step `n` back: how everything stood before it, without the lines it brought."""
    out = as_before(kept, was)
    kept.clear()
    kept.update(out)
    kept["said"] = [s for s in kept["said"] if s.get("step") != n]


# --- what may be answered, and what is asked next --------------------------------------------------------


def offers(kept: Kept) -> dict[str, tuple[str, ...]]:
    """The values each field takes in this making: those its own recipe offers, every one for a field the
    recipe does not ask about. What was decided from the start is not among them."""
    recipe = recipe_of(kept)
    return {
        f: (q.options if (q := recipe.question(f)) else values)
        for f, values in FIELDS.items()
        if f not in FIXED
    }


def is_open(kept: Kept, id: str) -> bool:
    return not kept.get("who") if id == "who" else id not in kept["chosen"]


def ask(kept: Kept, id: str) -> None:
    kept["asking"] = id
    if id not in kept["put"] and (id in FIELDS or id == "who"):
        kept["put"].append(id)


def onward(kept: Kept, wanted: str | None = None) -> None:
    """What she asks once the last thing is answered: in the talk the one wanted, or the next open one of
    those the recipe puts first, until she has put as many as it allows; then whether to draw. What was said
    before she asked for it is not made up for by another question."""
    talk = recipe_of(kept).step("talk")
    assert talk is not None
    if kept["step"] != "talk":
        ask(kept, _OWN_ASK.get(kept["step"], ""))
        return
    order = [*([wanted] if wanted else []), *(q.id for q in talk.asks[: talk.most])]
    left = [id for id in order if id not in kept["put"] and is_open(kept, id)]
    ask(kept, left[0] if left and len(kept["put"]) < talk.most else "draw")


#: What she asks in a step beside the talk; nothing when all is done.
_OWN_ASK: dict[str, str] = {"rounds": "round", "alive": "alive", "day": "day", "finish": "name"}


def go(kept: Kept, step: MakingStep) -> None:
    kept["step"] = step
    ask(kept, _OWN_ASK.get(step, ""))


def after_alive(kept: Kept) -> None:
    """The first of what comes after that is not said yet."""
    if "day" not in kept and recipe_of(kept).step("day") is not None:
        go(kept, "day")
    elif "called" not in kept:
        go(kept, "finish")
    else:
        go(kept, "done")


def settle(kept: Kept) -> None:
    """After every write: a step whose ground is gone gives way. No picture is there to choose from when the
    first round was stopped before any came; and she is not to be one a window found she cannot come alive
    from, unless she did."""
    if (hers := kept.get("kept")) is not None:
        row = picture(kept, hers["picture_id"])
        came = hers["picture_id"] == kept.get("alive") and kept["step"] != "alive"
        if not came and (row is None or row.get("fits") is False):
            del kept["kept"]
            if kept["step"] != "rounds":
                go(kept, "rounds")
    if kept["step"] == "rounds" and not pictures(kept) and "draw" not in kept.get("doing", {}):
        kept["step"] = "talk"
        ask(kept, "draw")


# --- her pictures ----------------------------------------------------------------------------------------


def id_of(ref: dict[str, Any]) -> str:
    return str(ref["src"]).rpartition("/")[2]


def pictures(kept: Kept) -> list[dict[str, Any]]:
    return [p for r in kept["rounds"] for p in r["pictures"]]


def picture(kept: Kept, picture_id: str) -> dict[str, Any] | None:
    return next((p for p in pictures(kept) if id_of(p["picture"]) == picture_id), None)


def newest(kept: Kept) -> list[dict[str, Any]]:
    """The pictures the person has before them: those of the last round that has any."""
    return next((r["pictures"] for r in reversed(kept["rounds"]) if r["pictures"]), [])


def made_of(kept: Kept, row: dict[str, Any]) -> dict[str, str]:
    """What this picture shows, as far as anybody knows: of one the person brought, what is decided."""
    return dict(row["chosen"] or kept["chosen"])


def unfit(kept: Kept) -> MakingWhyNot | None:
    """Why none of the newest round's pictures can come alive, once a window looked at all of them; None
    while one can, or was not looked at. Said once for a round."""
    round_ = kept["rounds"][-1] if kept["rounds"] else None
    if round_ is None or round_.get("told") or not round_["pictures"] or "draw" in kept.get("doing", {}):
        return None
    if round_["pictures"][0].get("own") or any(p.get("fits") is not False for p in round_["pictures"]):
        return None
    round_["told"] = True
    whys = Counter(p.get("why_not", "face") for p in round_["pictures"])
    why = cast("MakingWhyNot", whys.most_common(1)[0][0])
    kept["fixes"] = [*(f for f in kept["fixes"] if f != why), why][-words.FIXES_MAX :]
    return why


# --- what is under way -----------------------------------------------------------------------------------


def opened(kept: Kept, work: Work, since: str, **more: Any) -> None:
    row = {"id": work.id, "what": work.what, "step": work.step, "since": since, **more}
    kept.setdefault("doing", {})[work.slot] = row


def closed(kept: Kept, id: str) -> dict[str, Any] | None:
    """Work that ended, however it did: what it was, or None when it is not under way any more. A round that
    has no picture goes."""
    for slot, row in list(kept.get("doing", {}).items()):
        if row["id"] == id:
            del kept["doing"][slot]
            if not kept["doing"]:
                del kept["doing"]
            if row["what"] == "pictures":
                kept["rounds"] = [r for r in kept["rounds"] if r["pictures"] or r["n"] != row["round"]]
            return cast("dict[str, Any]", row)
    return None


def decide(kept: Kept, field: str, value: str | None) -> bool:
    """One field decided, or open again; whether that is news. An earlier answer that cannot stand beside it
    is open again: the later one holds (`session.gives_way` says so)."""
    had, gone = kept["chosen"].get(field), against(field, value, kept["chosen"])
    chosen = {k: v for k, v in kept["chosen"].items() if k not in (field, gone)}
    if value is not None:
        chosen[field] = value
    kept["chosen"] = cast("MakingChosen", {f: chosen[f] for f in FIELDS if f in chosen})
    return bool(had != value)


def nobody(kept: Kept) -> bool:
    """Who she is, open again; whether that is news."""
    kept.pop("look", None)
    return kept.pop("who", None) is not None


def as_field(value: Any) -> MakingField | None:
    """What can be decided; None for anything else."""
    can = isinstance(value, str) and value in FIELDS and value not in FIXED
    return cast("MakingField", value) if can else None
