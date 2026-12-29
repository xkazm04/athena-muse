"""Her pictures (ADR 0192): a round, the second picture of the one that is kept, those the person brings,
and what a window saw in each.

A round is drawn beside everything else, each picture taken as it comes. Before it, a second model call looks
at the words alone (`prompts.LOOK`): whoever read them first was talking with the person, and a real person or
a known character must not come through because one call was charmed. When that call cannot be had, nothing is
drawn.

A picture the person brought stays on this computer. Only a round that is to begin from it sends it away, and
only after Athena said so and was asked once more."""

from __future__ import annotations

import hashlib
from collections.abc import Generator
from contextlib import closing
from typing import TYPE_CHECKING, Any, cast

from athena import pictures
from athena.clock import now_iso
from athena.codes import Said, said
from athena.contracts import MAKING_UPLOAD_MAX, MakingChosen, MakingWhyNot
from athena.engine import EngineError
from athena.engine.cli import CallLimits, call_limits
from athena.errors import ApiError
from athena.makings import calls, picks, prompts, reading, session, state, view, words
from athena.makings import desk as desks
from athena.makings.bare import bare
from athena.makings.desk import Work
from athena.makings.store import Kept, Makings
from athena.pictures.kept import PICTURE_PREFIX

if TYPE_CHECKING:
    from athena.app import Daemon

SHAPE: pictures.Shape = "tall"
MB = 1_000_000
#: Who gets the pictures that are sent away, as the person knows them.
_WHO_DRAWS = {"codex": "OpenAI", "openai": "OpenAI", "scripted": "Athena's own test"}
Begun = list[tuple[Work, Any]]


# --- a round ---------------------------------------------------------------------------------------------


def draw(daemon: Daemon, space_id: str, like: Any, wish: Any) -> None:
    """The press on draw. Without a picture and a wish of its own, it is the yes to what was talked about."""
    told = session.words_of(wish) if wish not in (None, "") else ""
    with (
        session.handing(daemon, space_id) as begun,
        session.step(daemon, space_id, "draw", like=like, wish=told) as (kept, n, _),
    ):
        if like is not None or told:
            if like is not None and (not isinstance(like, str) or state.picture(kept, like) is None):
                raise ApiError("unknown_ref", said("makings.picture.gone"))
            kept["next"] = {"wish": told, "said": told, **({"like": like} if like else {})}
        if told:
            session.line(kept, "you", told, n)
        if (why := view.draws(daemon, kept).get("why_code")) is not None:
            raise ApiError("bad_request", Said(view.draws(daemon, kept)["why"], why))
        if "draw" in kept.get("doing", {}):
            raise ApiError("space_busy", said("makings.busy.pictures"))
        _begin(daemon, space_id, kept, n, begun)


def at_her_word(daemon: Daemon, space_id: str, kept: Kept, n: int, begun: Begun) -> None:
    """The person said they want to see pictures: she begins, when that costs nothing and can be. Else she
    asks, and the press on draw is the yes."""
    drawing = view.draws(daemon, kept)
    if "why" in drawing or "usd" in drawing or "draw" in kept.get("doing", {}):
        state.ask(kept, "draw")
        return
    _begin(daemon, space_id, kept, n, begun)


def _begin(daemon: Daemon, space_id: str, kept: Kept, n: int, begun: Begun) -> None:
    """The round for what is kept in `next`, inside a write. The first time it would send a picture of the
    person's away, she says so instead."""
    wanted = kept.get("next", {})
    like = wanted.get("like")
    base = state.picture(kept, like) if like else None
    if base is not None and base.get("own") and like not in kept["sent"]:
        kept["sent"] = [*kept["sent"], like]
        who = _WHO_DRAWS.get(pictures.generator(daemon), "OpenAI")
        session.line(kept, "athena", said("makings.says.leaves", who=who), n)
        state.ask(kept, "draw")
        return
    kept.pop("next", None)
    number = 1 + max((r["n"] for r in kept["rounds"]), default=0)
    plan = _Plan(kept, space_id, number, view.round_size(daemon, kept), base, wanted.get("wish", ""))
    at = Makings(daemon.store).ledger_at()
    round_: dict[str, Any] = {"n": number, "at": now_iso(), "pictures": []}
    round_ |= {"wish": wanted["said"]} if wanted.get("said") else {}
    round_ |= {"like": like} if base is not None else {}
    kept["rounds"].append(round_)
    work = Work("pictures", n)
    begun.append((work, lambda: _round(daemon, space_id, work, plan, at)))
    trying = [{"at": k, "chosen": p.chosen} for k, p in enumerate(plan.picks(plan.wish))]
    session.begin(daemon, space_id, kept, work, of=len(trying), trying=trying, round=number, next=wanted)
    state.go(kept, "rounds")


class _Plan:
    """What a round is drawn from, as the making stood when it was asked for."""

    def __init__(
        self, kept: Kept, space_id: str, number: int, size: int, base: dict[str, Any] | None, wish: str
    ) -> None:
        self.number, self.size, self.wish = number, size, wish
        self.who, self.look = kept.get("who", ""), kept.get("look", "")
        self.chosen = cast("MakingChosen", dict(kept["chosen"]))
        self.offers, self.fixes = state.offers(kept), list(kept["fixes"])
        self.seed, self.after, self.base = space_id, (number - 1) * size, base

    def being(self, pick: picks.Pick) -> str:
        """Whom a picture of it shows, for the talk: the one it began from had one too."""
        return pick.who or str((self.base or {}).get("being", ""))

    @property
    def shows(self) -> str:
        """How she looks: as was said, or as the picture has her that this round begins from."""
        return self.look or str((self.base or {}).get("being", ""))

    @property
    def like(self) -> str | None:
        return state.id_of(self.base["picture"]) if self.base is not None else None

    def picks(self, wish: str) -> list[picks.Pick]:
        """`wish`: in drawing words, once they were looked at."""
        she = self.look or self.who
        how = (wish, self.offers, self.seed, self.fixes, self.after)
        if self.base is None:
            return picks.afresh(self.size, self.chosen, she, *how)
        if self.base.get("own"):
            return picks.from_theirs(self.size, self.chosen, she, *how)
        other = she if self.who != self.base.get("who", "") else ""
        base = cast("MakingChosen", self.base["chosen"])
        return picks.from_one(self.size, base, self.chosen, other, *how)


def _round(daemon: Daemon, space_id: str, work: Work, plan: _Plan, at: int) -> None:
    try:
        wish = _looked_at(daemon, space_id, work, plan)
    except EngineError as e:
        session.fail(daemon, space_id, work, session.of_engine(e))
        return
    if wish is None or not session.wanted(daemon, space_id, work):
        return
    wanted = plan.picks(wish)
    asks = [pictures.Ask(p.prompt, _alt(p.who or plan.who), SHAPE, plan.like) for p in wanted]
    with session.changing(daemon, space_id):
        told = [{"chosen": p.chosen, "who": p.who, "prompt": p.prompt} for p in wanted]
        session.note(daemon, space_id, "drawing", round=plan.number, pictures=told, like=plan.like)
    missing: list[pictures.CannotDraw] = []
    try:
        with (
            call_limits(CallLimits(None, cancel=work.cancel)),
            closing(cast("Generator[Any]", _drawn(daemon, space_id, asks))) as coming,
        ):
            for k, got in coming:
                if isinstance(got, pictures.CannotDraw):
                    missing.append(got)
                    _not_there(daemon, space_id, work, k)
                else:
                    _there(daemon, space_id, work, plan, k, wanted[k], got)
    except pictures.CannotDraw as e:
        missing = [e] * plan.size
    _over(daemon, space_id, work, plan, missing, at)


def _drawn(daemon: Daemon, space_id: str, asks: list[pictures.Ask]) -> Any:
    return pictures.draw_many(daemon, space_id, asks, surface="design", prompt_max=pictures.PROMPT_MAX_MAKING)


def _alt(who: str) -> str:
    return who or "Athena"


def _there(
    daemon: Daemon, space_id: str, work: Work, plan: _Plan, k: int, pick: picks.Pick, ref: Any
) -> None:
    """One picture that came, in its place among those of its round."""
    with session.changing(daemon, space_id) as kept:
        if not session.wanted(daemon, space_id, work):
            raise session.Nothing
        kept["drawn"] += 1
        _tried(kept, k)
        if state.picture(kept, state.id_of(ref)) is None:  # the very same picture is there once
            row = {"picture": ref, "chosen": pick.chosen, "at": k, "who": plan.who, "being": plan.being(pick)}
            round_ = next(r for r in kept["rounds"] if r["n"] == plan.number)
            round_["pictures"] = sorted([*round_["pictures"], row], key=lambda p: p["at"])


def _not_there(daemon: Daemon, space_id: str, work: Work, k: int) -> None:
    with session.changing(daemon, space_id) as kept:
        if not session.wanted(daemon, space_id, work):
            raise session.Nothing
        _tried(kept, k)


def _tried(kept: Kept, k: int) -> None:
    row = kept["doing"]["draw"]
    row["trying"] = [t for t in row["trying"] if t["at"] != k]


def _over(
    daemon: Daemon, space_id: str, work: Work, plan: _Plan, missing: list[pictures.CannotDraw], at: int
) -> None:
    """The round is over: what could not be drawn, and what it cost. That is written also when it was stopped,
    since a picture under way is paid for."""
    failed = [m for m in missing if not m.stopped]
    with session.changing(daemon, space_id, closed=True) as kept:
        round_ = next((r for r in kept["rounds"] if r["n"] == plan.number), None)
        done = session.wanted(daemon, space_id, work)
        usd = Makings(daemon.store).spent(space_id, at)
        billed = usd if view.price(daemon, 1, False) is not None else 0.0
        if round_ is not None and billed:
            round_["usd"] = billed
        if not done and not (round_ is not None and billed):
            raise session.Nothing
        if done:
            if round_ is not None and failed and round_["pictures"]:
                round_["missing"] = len(failed)
            session.close(daemon, space_id, kept, work.id)
            if failed:
                session.trouble(kept, "pictures", failed[-1].said)
            session.note(daemon, space_id, "drawn", round=plan.number, missing=len(failed), usd=usd)
            _none_fits(kept, session.newest(daemon, space_id))


def _looked_at(daemon: Daemon, space_id: str, work: Work, plan: _Plan) -> str | None:
    """The second look at the words: the wish as it may be drawn. None when nothing is to be drawn, and the
    making says why."""
    _, kept = session.stand(daemon, space_id)
    seen = _digest(plan.who, plan.look)
    if not plan.wish and (not plan.who or kept.get("passed") == seen):
        return ""
    got = calls.read(
        daemon,
        space_id,
        work,
        "making-look",
        prompts.look(plan.who, plan.shows, plan.wish),  # a wish is never read without whom it is about
        lambda answer: reading.look(answer, plan.wish),
    )
    if got is None:
        session.fail(daemon, space_id, work, said("makings.trouble.unchecked"))
        return None
    with session.changing(daemon, space_id) as kept:
        if not session.wanted(daemon, space_id, work):
            raise session.Nothing
        if got.who == got.wish == "fine":
            if plan.who:
                kept["passed"] = seen
            if got.stuff:
                session.line(kept, "athena", said("makings.says.only_sparks"), work.step)
            return got.words
        session.close(daemon, space_id, kept, work.id)
        kept.pop("next", None)
        why = "not_sexual" if "sexual" in (got.who, got.wish) else "no_person"
        session.line(kept, "athena", said(f"makings.says.{why}"), work.step)
        session.note(daemon, space_id, "refused", who=got.who, wish=got.wish)
        if got.who != "fine" and kept.get("who") == plan.who:
            state.nobody(kept)
        state.ask(kept, "draw" if kept.get("who") or got.who == "fine" else "who")
    return None


def _digest(*texts: str) -> str:
    return hashlib.sha256("\0".join(texts).encode()).hexdigest()[:16]


# --- what a window saw -----------------------------------------------------------------------------------


def looked(daemon: Daemon, space_id: str, picture_id: Any, fits: bool, why_not: MakingWhyNot | None) -> None:
    """Whether she can come alive from a picture. It is no step of the person's: taking one back passes over
    it."""
    with session.changing(daemon, space_id) as kept:
        hers, n = kept.get("kept") or {}, session.newest(daemon, space_id)
        lids = hers.get("lids")
        if lids is not None and state.id_of(lids) == picture_id and not fits:
            del hers["lids"]  # her eyes and her mouth are not found with this one
            kept["lids"].pop(hers["picture_id"], None)
            session.line(kept, "athena", said("makings.says.lids_unfit"), n)
            state.go(kept, "alive")
            return
        row = state.picture(kept, picture_id) if isinstance(picture_id, str) else None
        if row is None:
            if lids is not None and state.id_of(lids) == picture_id:
                raise session.Nothing
            raise ApiError("unknown_ref", said("makings.picture.gone"))
        if (row.get("fits"), row.get("why_not")) == (fits, why_not):
            raise session.Nothing
        row.pop("why_not", None)
        row["fits"] = fits
        if why_not is not None:
            row["why_not"] = why_not
        state.settle(kept)
        if hers and "kept" not in kept:  # looked at only after it was kept
            session.line(kept, "athena", said("makings.says.unfit"), n)
            work = desks.of(daemon).now(space_id, "draw")
            if work is not None and work.what == "lids":
                session.end_work(daemon, space_id, kept, work)  # the second picture of it is for nobody
        _none_fits(kept, n)


def _none_fits(kept: Kept, n: int) -> None:
    if (why := state.unfit(kept)) is not None:
        session.line(kept, "athena", said(f"makings.says.{why}"), n)


# --- the one she is to be, and the second picture --------------------------------------------------------


def keep(daemon: Daemon, space_id: str, picture_id: Any) -> None:
    """She is to be this one. The second picture is drawn at once, beginning from it; for one the person
    brought, they bring that too. Keeping the same one again draws the missing second picture."""
    with (
        session.handing(daemon, space_id) as begun,
        session.step(daemon, space_id, "keep", picture_id=picture_id) as (kept, n, _),
    ):
        row = state.picture(kept, picture_id) if isinstance(picture_id, str) else None
        if row is None:
            raise ApiError("unknown_ref", said("makings.picture.gone"))
        if row.get("fits") is False:
            raise ApiError("bad_request", said("makings.picture.unfit"))
        if "draw" in kept.get("doing", {}):
            raise ApiError("space_busy", said("makings.busy.pictures"))
        had, lids = kept.get("kept") or {}, kept["lids"].get(picture_id)
        if had.get("picture_id") == picture_id and "lids" in had:
            raise session.Nothing
        kept["kept"] = {"picture_id": picture_id, **({"lids": lids} if lids else {})}
        state.go(kept, "alive")
        if lids is None and not row.get("own") and _can_draw(daemon, kept):
            work = Work("lids", n)
            prompt = words.other(view.whole(kept, space_id))
            begun.append((work, lambda: _lids(daemon, space_id, work, picture_id, prompt)))
            session.begin(daemon, space_id, kept, work)


def _can_draw(daemon: Daemon, kept: Kept) -> bool:
    return pictures.why_none(daemon) is None and view.left(daemon, kept) > 0


def _lids(daemon: Daemon, space_id: str, work: Work, picture_id: str, prompt: str) -> None:
    at = Makings(daemon.store).ledger_at()
    try:
        with call_limits(CallLimits(None, cancel=work.cancel)):
            ref = pictures.draw_one(
                daemon,
                space_id,
                prompt,
                alt=_alt(""),
                surface="design",
                shape=SHAPE,
                like=picture_id,
                prompt_max=pictures.PROMPT_MAX_MAKING,
            )
    except pictures.CannotDraw as e:
        session.fail(daemon, space_id, work, e.said)
        return
    with session.changing(daemon, space_id) as kept:
        if not session.wanted(daemon, space_id, work):
            raise session.Nothing
        state.closed(kept, work.id)
        kept["drawn"] += 1
        kept["lids"][picture_id] = ref
        if (hers := kept.get("kept")) and hers["picture_id"] == picture_id:
            hers["lids"] = ref
        usd = Makings(daemon.store).spent(space_id, at)
        session.note(daemon, space_id, "second", picture_id=picture_id, prompt=prompt, usd=usd)


# --- what the person brings ------------------------------------------------------------------------------


def too_big() -> ApiError:
    return ApiError("bad_request", said("makings.picture.big", most=MAKING_UPLOAD_MAX // MB), status=413)


def bring(daemon: Daemon, space_id: str, data: bytes, *, lids: bool) -> None:
    """A picture of the person's own, kept beside the others and sent nowhere. `lids`: the second one. What
    else the file held, a place or a camera, is in none of what is kept."""
    session.stand(daemon, space_id)  # unknown_ref first
    session.admit(daemon, space_id)
    only = bare(data)
    if only is None or pictures.size_of(only) is None:
        raise ApiError("bad_request", said("makings.picture.unread"))
    with session.step(daemon, space_id, "lids" if lids else "picture") as (kept, _, told):
        hers = kept.get("kept") or {}
        if lids and not hers:
            raise ApiError("bad_request", said("makings.picture.first"))
        if lids and (state.picture(kept, hers["picture_id"]) or {}).get("fits") is False:
            raise ApiError("bad_request", said("makings.picture.unfit"))
        if lids and "draw" in kept.get("doing", {}):
            raise ApiError("space_busy", said("makings.busy.pictures"))
        ref = _kept(daemon, space_id, only)
        id = state.id_of(ref)
        if lids:
            if id == hers["picture_id"]:
                raise ApiError("bad_request", said("makings.picture.same"))
            told["of"], told["had"] = hers["picture_id"], kept["lids"].get(hers["picture_id"])
            hers["lids"] = kept["lids"][hers["picture_id"]] = ref
            state.go(kept, "alive")
            return
        if state.picture(kept, id) is None:
            number = 1 + max((r["n"] for r in kept["rounds"]), default=0)
            told["round"] = number
            row = {"picture": ref, "chosen": {}, "own": True, "at": 0}
            kept["rounds"].append({"n": number, "at": now_iso(), "pictures": [row]})
        state.go(kept, "rounds")


def _kept(daemon: Daemon, space_id: str, data: bytes) -> dict[str, Any]:
    """The file and its label. One that is here already keeps the label it has: where it came from stays
    true."""
    had = pictures.picture(daemon, space_id, PICTURE_PREFIX + hashlib.sha256(data).hexdigest()[:16])
    if had is not None:
        return dict(had)
    ref = pictures.keep(daemon, space_id, data, {"alt": "Athena", "origin": "own"}, most=MAKING_UPLOAD_MAX)
    if ref is None:
        raise ApiError("bad_request", said("athenas.nowhere"))
    return dict(ref)
