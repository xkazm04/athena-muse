"""A design and the tool its game is built with, kept in step (docs/features/think-lab.md, ADR 0204).

Each decision of the tool stands at places of the map, its tie. A tie keeps what both sides said when they
were last compared, so what has moved since, and on which side, is known without a model and without asking
anybody: `theirs`, `ours`, or `both`. Neither side is ever written over. What moved there is brought here as
words to Athena, who shows what else it changes; what moved here goes there as a proposal, which the person
reads before it goes and confirms there.

Whether two texts mean the same, and where a decision stands on the map, only reading can tell: that is one
kind of call (`beside`), for what was never compared or has moved, when the person asks for it.

Kept with the lab, no part of the design: a step taken back does not touch it, and shows as a move of ours."""

from __future__ import annotations

import hashlib
from collections.abc import Collection, Iterable
from typing import TYPE_CHECKING, Any, cast

from athena import admission
from athena.clock import now_iso
from athena.codes import said
from athena.connectors._fence import shut
from athena.contracts import LAB_WORDS_MAX, Lab, LabBeside, LabDoingWhat, LabFactIs, LabGames, LabMoved
from athena.errors import ApiError
from athena.lab import calls, pof, prompts, reading, session
from athena.lab.changes import Design, alive
from athena.lab.desk import Call
from athena.lab.store import Kept

if TYPE_CHECKING:
    from athena.app import Daemon

AT_ONCE = 16  # decisions in one call: more, and it reads the later ones carelessly
NEW_SHOWN, OLD_SHOWN = 900, 500  # characters of what it says now and said before, told to her

Tie = dict[str, Any]


def _mark(words: str) -> str:
    return hashlib.sha256(words.encode()).hexdigest()[:16]


def _said_there(fact: pof.Fact) -> str:
    return _mark(fact["words"])


def _said_here(design: Design, points: Iterable[str]) -> str:
    rows = [(k, design["points"].get(k)) for k in points]
    return _mark("\n".join(f"{k}:{p['name']}:{p['text']}" if p and alive(p) else f"{k}:" for k, p in rows))


# --- what has moved ---------------------------------------------------------------------------------------


def standing(design: Design, fact: pof.Fact, tie: Tie | None) -> LabFactIs:
    """How a decision and its places stand to each other now."""
    if tie is None:
        return "new" if fact["words"] else "open"
    if not fact["words"] and not tie["points"]:
        return "open"
    there = _said_there(fact) != tie["there"]
    here = _said_here(design, tie["points"]) != tie["here"]
    if tie.get("brought") == _said_there(fact) and here:  # what came from there has arrived
        return "same"
    if there or here:
        return "both" if there and here else "theirs" if there else "ours"
    return cast("LabFactIs", tie["is"])


def _still(kept: Kept) -> None:
    """What was brought and has arrived counts from now on as compared."""
    beside, design = kept["beside"], kept["design"]
    for key, tie in beside["ties"].items():
        fact = beside["facts"].get(key)
        if not fact or tie.get("brought") != _said_there(fact):
            continue
        if tie["points"] and _said_here(design, tie["points"]) != tie["here"]:
            _compared(design, fact, tie, "same")


def _compared(design: Design, fact: pof.Fact, tie: Tie, is_: LabFactIs) -> None:
    for gone in ("says", "words_here", "brought"):
        tie.pop(gone, None)
    here = _said_here(design, tie["points"])
    tie.update({"there": _said_there(fact), "was": fact["words"], "here": here, "is": is_})


#: What the person has something to say to.
APART: frozenset[LabFactIs] = frozenset({"theirs", "ours", "both", "differs", "missing"})
#: What a call reads.
_TO_READ: frozenset[LabFactIs] = frozenset({"new", "theirs", "ours", "both"})


def shown(kept: Kept) -> LabBeside | None:
    """As the wire carries it; None when the design stands beside nothing."""
    beside = kept.get("beside")
    if beside is None:
        return None
    design, facts = kept["design"], []
    for key, fact in beside["facts"].items():
        tie = beside["ties"].get(key)
        is_ = standing(design, fact, tie)
        row = {
            **fact,
            "stands": is_,
            "points": [k for k in (tie or {}).get("points", []) if _here(design, k)],
        }
        if tie and is_ in ("theirs", "both") and tie.get("was"):
            row["was"] = tie["was"]
        if tie and is_ in ("differs", "missing"):
            row |= {k: tie[k] for k in ("says", "words_here") if tie.get(k)}
        facts.append(row)
    head = ("tool", "address", "game", "title", "at", "trouble", "trouble_code")
    out = {k: beside[k] for k in head if k in beside}
    return cast("LabBeside", {**out, "facts": facts})


def _here(design: Design, key: str) -> bool:
    return alive(design["points"].get(key))


# --- the doors -------------------------------------------------------------------------------------------


def _of(daemon: Daemon, space_id: str) -> tuple[Kept, dict[str, Any]]:
    kept = session.stand(daemon, space_id).kept
    if "beside" not in kept:
        raise ApiError("unknown_ref", said("lab.beside.unset"))
    return kept, kept["beside"]


def games(daemon: Daemon, space_id: str, at: Any) -> LabGames:
    session.stand(daemon, space_id)
    where = pof.address(at)
    return cast("LabGames", {"address": where, "games": pof.games(where)})


def connect(daemon: Daemon, space_id: str, at: Any, game: Any) -> Lab:
    """From now on the design stands beside this game. Another game than before begins anew."""
    where, title = pof.address(at), ""
    if not isinstance(game, str):
        raise ApiError("bad_request", said("lab.beside.game"))
    title = next((g["title"] for g in pof.games(where) if g["id"] == game), game)
    facts = pof.read(where, game)
    admission.admit(daemon, space_id, session.DOING)
    with session.noting(daemon, space_id) as kept:
        had = kept.get("beside") or {}
        ties = had.get("ties", {}) if had.get("game") == game else {}
        head = {"tool": pof.NAME, "address": where, "game": game, "title": title, "at": now_iso()}
        kept["beside"] = {**head, "facts": facts, "ties": ties, "due": []}
        _still(kept)
    session.tell(daemon, space_id)
    return session.view(daemon, space_id)


def leave(daemon: Daemon, space_id: str) -> Lab:
    """The design stands alone again; nothing of it changes, and nothing there."""
    mine: tuple[LabDoingWhat, ...] = ("beside",)
    daemon.lab.cancel(space_id, mine)
    with session.noting(daemon, space_id) as kept:
        kept.pop("beside", None)
    session.tell(daemon, space_id)
    return session.view(daemon, space_id)


def look(daemon: Daemon, space_id: str) -> Lab:
    """What stands there now. When it does not answer, what it said last stays, with its hour. The windows
    are told only when something is new."""
    _, had = _of(daemon, space_id)
    facts, trouble = None, None
    try:
        facts = pof.read(had["address"], had["game"])
    except ApiError as e:
        trouble = e
    with session.noting(daemon, space_id) as kept:
        beside = kept.get("beside")
        if beside is None or beside["game"] != had["game"]:
            return session.view(daemon, space_id)
        news = facts is not None and facts != beside["facts"]
        news |= (trouble.reason if trouble else None) != beside.get("trouble")
        for gone in ("trouble", "trouble_code"):
            beside.pop(gone, None)
        if facts is not None:
            beside |= {"facts": facts, "at": now_iso()}
        if trouble is not None:
            beside["trouble"] = trouble.reason
            if trouble.code is not None:
                beside["trouble_code"] = trouble.code
        _still(kept)
    if news:
        session.tell(daemon, space_id)
    return session.view(daemon, space_id)


def _named(beside: dict[str, Any], keys: Collection[str]) -> list[str]:
    if not keys or not set(keys) <= set(beside["facts"]):
        raise ApiError("unknown_ref", said("lab.beside.gone"))
    return [k for k in beside["facts"] if k in keys]


def fits(daemon: Daemon, space_id: str, keys: Collection[str]) -> Lab:
    """The person says both sides are right as they stand."""
    _named(_of(daemon, space_id)[1], keys)
    with session.noting(daemon, space_id) as kept:
        beside = kept["beside"]
        for key in _named(beside, keys):
            tie = beside["ties"].setdefault(key, {"points": []})
            _compared(kept["design"], beside["facts"][key], tie, "same" if tie["points"] else "apart")
    session.tell(daemon, space_id)
    return session.view(daemon, space_id)


def propose(daemon: Daemon, space_id: str, key: str, words: Any) -> Lab:
    """The map is right: these words, as the person read them, are proposed there."""
    text = " ".join(words.split()) if isinstance(words, str) else ""
    if not 1 <= len(text) <= pof.WORDS_MAX:
        raise ApiError("bad_request", said("lab.words", most=pof.WORDS_MAX))
    _, had = _of(daemon, space_id)
    _named(had, [key])
    admission.admit(daemon, space_id, session.DOING)
    pof.propose(had["address"], had["game"], key, text)
    look(daemon, space_id)
    with session.noting(daemon, space_id) as kept:
        beside = kept["beside"]
        tie = beside["ties"].setdefault(key, {"points": []})
        # by what was sent, not by what stands there: a change made there meanwhile shows as theirs
        _compared(kept["design"], {**beside["facts"][key], "words": text}, tie, "same")
    session.tell(daemon, space_id)
    return session.view(daemon, space_id)


def bring(daemon: Daemon, space_id: str, key: str) -> LabMoved:
    """The other side is right: Athena hears what it says now and shows what that changes here."""
    from athena.lab import think  # it prepares what `step` below does

    kept, beside = _of(daemon, space_id)
    _named(beside, [key])
    fact, tie = beside["facts"][key], beside["ties"].get(key) or {"points": []}
    if not fact["words"]:
        raise ApiError("bad_request", said("lab.beside.gone"))
    about = [k for k in tie["points"] if _here(kept["design"], k)]
    was = tie.get("was", "") if tie.get("there") != _said_there(fact) else ""
    before = f"\nBefore, it said: {_told(was, OLD_SHOWN)}" if was else ""
    words = (
        f"“{fact['name']}” is right in {beside['tool']}, where the game is built. "
        "Bring the design in line with it."
    )
    says = f"{_told(fact['words'], NEW_SHOWN)}{before}"
    moved = think.say(daemon, space_id, words[:LAB_WORDS_MAX], about, None, first=True, there=says)
    with session.noting(daemon, space_id) as kept:
        if (now := kept.get("beside")) and key in now["facts"]:
            row = now["ties"].setdefault(key, {"points": [], "there": "", "here": "", "is": "missing"})
            row["brought"] = _said_there(fact)
            _still(kept)
    session.tell(daemon, space_id)
    return {**moved, "lab": session.view(daemon, space_id)}


def _told(text: str, most: int) -> str:
    text = shut(text)
    return text if len(text) <= most else f"{text[: most - 1].rstrip()}…"


# --- read by her -----------------------------------------------------------------------------------------


def compare(daemon: Daemon, space_id: str) -> None:
    """Marks what was never compared, or has moved, to be read. `think.think` begins it."""
    _of(daemon, space_id)
    look(daemon, space_id)
    with session.noting(daemon, space_id) as kept:
        beside = kept["beside"]
        beside["due"] = [
            k for k, f in beside["facts"].items()
            if standing(kept["design"], f, beside["ties"].get(k)) in _TO_READ
            or (beside["ties"].get(k, {}).get("brought") and not beside["ties"][k]["points"])
        ]  # fmt: skip


def due(kept: Kept) -> list[str]:
    return list((kept.get("beside") or {}).get("due", []))


def rest(kept: Kept) -> None:
    if "beside" in kept:
        kept["beside"]["due"] = []


def step(daemon: Daemon, space_id: str, call: Call, _told: set[Any]) -> bool:
    """One call: where some decisions stand on the map, and whether both sides say the same."""
    now = session.stand(daemon, space_id)
    keys = due(now.kept)[:AT_ONCE]
    if not keys:
        return False
    beside, design = now.kept["beside"], now.kept["design"]
    facts = [beside["facts"][k] for k in keys if k in beside["facts"]]
    near = {p for k in keys for p in beside["ties"].get(k, {}).get("points", []) if _here(design, p)}
    got = calls.read(
        daemon, space_id, call, "beside", prompts.beside(now.kept, beside["tool"], facts, near),
        lambda answer: reading.beside(answer, design, [f["key"] for f in facts]),
    )  # fmt: skip
    if not daemon.lab.on(space_id, call):
        return False
    if not got.usable:
        with session.noting(daemon, space_id) as kept:
            rest(kept)
        calls.failed(daemon, space_id, "beside", said("lab.trouble.beside"))
        return False
    with session.noting(daemon, space_id) as kept:
        now_ = kept.get("beside")
        if now_ is None:
            return False
        for fact in facts:
            row = got.beside.get(fact["key"])
            if row is None:
                continue
            tie = {"points": row["points"]}
            # against what she read: whatever moved while she did shows as moved
            _compared(design, fact, tie, row["is"])
            now_["ties"][fact["key"]] = tie | {k: row[k] for k in ("says", "words_here") if row.get(k)}
        now_["due"] = [k for k in now_["due"] if k not in keys]
        more = bool(now_["due"])
    session.tell(daemon, space_id)
    return more
