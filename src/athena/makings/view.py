"""A making as a window reads it (`contracts.Making`, ADR 0192): what is kept of it, with what stands
elsewhere, who draws and what it costs, and herself on the shelf."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Literal, cast

from athena import pictures
from athena.codes import Said, said
from athena.contracts import (
    Making,
    MakingAsk,
    MakingDoing,
    MakingDrawer,
    MakingDraws,
    MakingField,
    MakingOption,
    MakingPicture,
    MakingRound,
    MakingSaid,
)
from athena.makings import alive, desk, picks, session, state, words
from athena.makings.store import Kept, Makings
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

SAID_SHOWN = 40  # lines of the talk, the newest; the contract says so
#: What a picture and a round hold for the daemon alone.
_ASIDE = frozenset({"at", "who", "being"})
_ROUND = ("n", "at", "wish", "like", "missing", "usd")


def left(daemon: Daemon, kept: Kept) -> int:
    most = int(Params(daemon.settings).number("making_pictures_max"))
    return max(0, most - int(kept["drawn"]))


def round_size(daemon: Daemon, kept: Kept) -> int:
    """Pictures of the next round. One of those allowed is always left for the second picture, without which
    none of them could come alive."""
    return max(0, min(int(Params(daemon.settings).number("making_pictures_round")), left(daemon, kept) - 1))


def full(daemon: Daemon) -> Said:
    return said("makings.full", n=int(Params(daemon.settings).number("making_pictures_max")))


def draws(daemon: Daemon, kept: Kept) -> MakingDraws:
    """Who draws, and what the next round takes. On a key the sum is that of the dearer way, a round that
    begins from a picture, as soon as there is one to begin from."""
    why, n = pictures.why_none(daemon, changes=True), round_size(daemon, kept)
    second = price(daemon, 1, True) if why is None and left(daemon, kept) else None
    by: MakingDrawer = "none" if why is not None else cast("MakingDrawer", pictures.generator(daemon))
    out: MakingDraws = {"by": by, "pictures": 0 if why is not None else n, "left": left(daemon, kept)}
    if second is not None:  # also when no round is left: the one picture kept back for it costs too
        out["usd_second"] = second
    if why is None and not n:
        why = full(daemon)
    if why is not None:
        out["why"], out["why_code"] = why.text, why.code
        return out
    usd = price(daemon, n, bool(state.pictures(kept)))
    if usd is not None:
        out["usd"] = usd
    return out


def price(daemon: Daemon, n: int, given: bool) -> float | None:
    return pictures.price_of(daemon, n, shape="tall", like="given" if given else None)


def first(daemon: Daemon) -> MakingDraws:
    """The same before there is a making: what the first round of one would find."""
    return draws(daemon, {"drawn": 0, "rounds": []})


def making(daemon: Daemon, space_id: str) -> Making:
    rev, kept = session.stand(daemon, space_id)
    recipe, drawing = state.recipe_of(kept), draws(daemon, kept)
    out: Making = {
        "space_id": space_id,
        "recipe": recipe.id,
        "version": recipe.version,
        "rev": rev,
        "step": kept["step"],
        "chosen": kept["chosen"],
        "rounds": [_round(r) for r in kept["rounds"]],
        "said": [_line(row) for row in kept["said"][-SAID_SHOWN:]],
        "draws": drawing,
        "words": _words(kept, space_id),
        "can_undo": Makings(daemon.store).last(space_id) is not None,
    }
    if kept.get("who"):
        out["who"] = kept["who"]
    if (asked := _ask(daemon, kept, drawing)) is not None:
        out["ask"] = asked
    doing = kept.get("doing", {})
    if "talk" in doing:
        out["reading"] = True
    if (row := doing.get("draw") or doing.get("talk")) is not None:
        out["doing"] = _doing(row, kept)
    if "trouble" in kept:
        out["trouble"] = kept["trouble"]
    if (hers := kept.get("kept")) is not None:
        out["kept"] = hers
        out["words_lids"] = words.other(whole(kept, space_id))
    if "day" in kept:
        out["day"] = kept["day"]
    if (card := alive.card(daemon, kept)) is not None:
        out["card"] = card
    return out


def whole(kept: Kept, space_id: str) -> dict[str, str]:
    """How the kept picture was made; what nobody said of one the person brought is taken as a round would."""
    row = state.picture(kept, kept["kept"]["picture_id"])
    made = state.made_of(kept, row) if row is not None else kept["chosen"]
    return cast("dict[str, str]", picks.filled(cast("Any", made), state.offers(kept), space_id))


def _words(kept: Kept, space_id: str) -> str:
    """The words for a picture of her as things stand, with one value for what is open."""
    made = picks.filled(kept["chosen"], state.offers(kept), space_id)
    who = kept.get("look") or kept.get("who") or picks.being(space_id)
    return words.new(cast("dict[str, str]", made), who, fixes=kept["fixes"])


def _line(row: dict[str, Any]) -> MakingSaid:
    return cast("MakingSaid", {k: v for k, v in row.items() if k != "step"})


def _round(row: dict[str, Any]) -> MakingRound:
    out = {k: row[k] for k in _ROUND if k in row}
    shown = [cast("MakingPicture", {k: v for k, v in p.items() if k not in _ASIDE}) for p in row["pictures"]]
    return cast("MakingRound", {**out, "pictures": shown})


def _doing(row: dict[str, Any], kept: Kept) -> MakingDoing:
    out: MakingDoing = {"what": row["what"], "since": row["since"]}
    if row["what"] == "pictures":
        out["of"], out["trying"] = row["of"], [t["chosen"] for t in row["trying"]]
        out["n"] = next(len(r["pictures"]) for r in kept["rounds"] if r["n"] == row["round"])
    return out


# --- what she asks ---------------------------------------------------------------------------------------

#: What the person is told elsewhere in the app, by the step a making waits in. `alive` is told apart below.
_WAITS = {"rounds": "makings.waits.round", "day": "makings.ask.day", "finish": "makings.ask.name"}


def waiting(daemon: Daemon, space_id: str, kept: Kept) -> Said | None:
    """What a making waits on the person with, after Athena did something for it, or could not. None while
    she works, when all is done, and in the talk, which waits on nobody: they left it at their own word. It
    writes nothing, so work the daemon was closed on (`session.stand`) is only seen here to be over."""
    if desk.of(daemon).all(space_id):
        return None
    step = kept["step"]
    if step in ("talk", "rounds") and not state.pictures(kept):
        lost = kept.get("trouble") or kept.get("doing", {}).get("draw") or {}
        return said("makings.waits.draw") if lost.get("what") == "pictures" else None
    if step == "alive":
        return said("makings.waits.alive" if "lids" in kept["kept"] else "makings.waits.lids")
    return said(_WAITS[step]) if step in _WAITS else None


def _ask(daemon: Daemon, kept: Kept, drawing: MakingDraws) -> MakingAsk | None:
    id = kept["asking"]
    if not id:
        return None
    if id == "round" and not state.pictures(kept):
        return None  # the first ones are being drawn: there is nothing to choose from yet
    text = _asked(daemon, kept, drawing, id)
    out: MakingAsk = {"id": id, "text": text.text, "text_code": text.code, "options": []}
    if (field := state.as_field(id)) is not None:
        out["field"] = field
        out["options"] = [_option(field, value) for value in (*state.offers(kept)[field], session.ANY)]
    elif id == "who":  # said in words, or left to her
        out["options"] = [_option("who", session.ANY)]
    return out


def _asked(daemon: Daemon, kept: Kept, drawing: MakingDraws, id: str) -> Said:
    if id == "draw":
        if "why" in drawing:
            return said("makings.ask.draw.none")
        if "usd" in drawing:
            return said("makings.ask.draw.usd", usd=drawing["usd"])
        return said("makings.ask.draw")
    if id == "round":
        return _priced("makings.ask.round", drawing)
    if id == "alive":
        code = _alive(kept, drawing)
        return _priced(code, drawing) if code == "makings.ask.alive.again" else said(code)
    return said(f"makings.ask.{id}")


def _priced(code: str, drawing: MakingDraws) -> Said:
    """What she offers, with what the second picture costs that its yes brings with it."""
    usd = drawing.get("usd_second")
    return said(f"{code}.usd", usd=usd) if usd is not None else said(code)


def _alive(kept: Kept, drawing: MakingDraws) -> str:
    hers = kept.get("kept", {})
    if "lids" in hers:
        return "makings.ask.alive"
    if kept.get("doing", {}).get("draw", {}).get("what") == "lids":
        return "makings.ask.alive.drawing"
    row = state.picture(kept, hers.get("picture_id", ""))
    can = drawing["by"] != "none" and drawing["left"] > 0 and row is not None and not row.get("own")
    return "makings.ask.alive.again" if can else "makings.ask.alive.bring"


def _option(field: MakingField | Literal["who"], value: str) -> MakingOption:
    code = "makings.ask.any" if value == session.ANY else f"makings.ask.{field}.{value}"
    label = said(code)
    out: MakingOption = {"value": value, "label": label.text, "label_code": label.code}
    if field in (_DIFFERS if value == session.ANY else _EXPLAINED):
        says = said(f"{code}.says")
        out["says"], out["says_code"] = says.text, says.code
    return out


#: The fields whose options say more than their name, and those that differ from picture to picture while they
#: are left to her (`picks.py`).
_EXPLAINED = frozenset({"eyes", "face"})
_DIFFERS = frozenset({"who", "colour", "crop", "face"})
