"""What is done to a making, by the person and by Athena (ADR 0192, docs/features/athenas.md).

Every write takes the making as it stands inside one transaction, moves `rev` one on and commits; the windows
are told after that. A refusal inside leaves everything as it was. A step of the person's is appended with how
everything stood before it, which is all that taking it back needs. Nothing here calls a model or draws: what
she reads and what she draws comes in through `changing` from `talk.py` and `rounds.py`, and only while its
work is still on the desk."""

from __future__ import annotations

import logging
import secrets
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING, Any, NamedTuple

from athena import recipes
from athena.admission import GONE
from athena.athenas.strict import text_of
from athena.clock import now_iso
from athena.codes import Said, phrase, said, sentence
from athena.contracts import MAKING_WORDS_MAX, MakingDoingWhat, MakingTrouble
from athena.engine import EngineError
from athena.errors import ApiError
from athena.makings import desk as desks
from athena.makings import state
from athena.makings.desk import Work
from athena.makings.store import Kept, Makings
from athena.recipes.format import against

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

ANY = "any"


class Nothing(Exception):
    """Nothing would change: no step, no revision, and nobody is told."""


# --- one write -------------------------------------------------------------------------------------------


def admit(daemon: Daemon, space_id: str) -> None:
    if not daemon.spaces.exists(space_id) or not space_id:
        raise ApiError("unknown_ref", GONE)
    if daemon.spaces.phase(space_id) == "closed":
        raise ApiError("space_closed", said("refusals.closed", doing=phrase("makings.doing")))


def tell(daemon: Daemon, space_id: str, rev: int) -> None:
    daemon.events.publish({"type": "making_changed", "space_id": space_id, "making_rev": rev})


@contextmanager
def changing(daemon: Daemon, space_id: str, *, closed: bool = False) -> Iterator[Kept]:
    """The making as it stands, written back at its next revision when the block ends, and told once it is
    committed. `closed`: also in a closed project, where work may still end."""
    with desks.of(daemon).lock(space_id):
        try:
            with daemon.store.tx():
                makings = Makings(daemon.store)
                rev, kept = makings.get(space_id)
                if not closed:
                    admit(daemon, space_id)
                yield kept
                state.settle(kept)
                makings.put(space_id, rev + 1, kept)
        except Nothing:
            return
        tell(daemon, space_id, rev + 1)


class Step(NamedTuple):
    kept: Kept
    n: int
    told: dict[str, Any]  # what the step says of itself, for undo and for whoever tells the way later


@contextmanager
def step(daemon: Daemon, space_id: str, what: str, **told: Any) -> Iterator[Step]:
    """One step of the person's. What stood in the way before is over."""
    with changing(daemon, space_id) as kept:
        makings = Makings(daemon.store)
        n, rev = makings.next_n(space_id), makings.get(space_id)[0]
        was = state.before(kept)
        kept.pop("trouble", None)
        yield Step(kept, n, told)
        makings.add(space_id, n, rev + 1, "you", what, {**told, "before": was})


def note(daemon: Daemon, space_id: str, what: str, **told: Any) -> None:
    """What Athena did, in its place among the steps. Inside `changing`."""
    makings = Makings(daemon.store)
    makings.add(space_id, makings.next_n(space_id), makings.get(space_id)[0] + 1, "athena", what, told)


def also_before(
    daemon: Daemon, space_id: str, kept: Kept, after: int, change: Callable[[Kept, frozenset[str]], object]
) -> frozenset[str]:
    """What Athena made of an earlier step is also true of how things stood before the person's later ones:
    taking one of those back must not lose it. Inside `changing`. `change` is told what the person answered by
    an option since, up to there; so is the caller, of all of them."""
    makings, pressed = Makings(daemon.store), frozenset[str]()
    for later in makings.since(space_id, after):
        was = state.as_before(kept, later.body["before"])
        change(was, pressed)
        makings.amend(later, before=state.before(was))
        if later.what == "choose":
            pressed |= {later.body["field"]}
    return pressed


def line(kept: Kept, by: str, words: Said | str, n: int = 0) -> None:
    """One line of the talk: the person's or a model's as they are, one said by rule with its code. `n`: the
    person's step it goes with, and leaves with."""
    row: dict[str, Any] = {"by": by, "text": words if isinstance(words, str) else words.text, "at": now_iso()}
    if isinstance(words, Said):
        row["text_code"] = words.code
    if n:
        row["step"] = n
    kept["said"].append(row)


def newest(daemon: Daemon, space_id: str) -> int:
    """The person's newest step: what she says by herself goes with that one."""
    last = Makings(daemon.store).last(space_id)
    return last.n if last is not None else 0


def words_of(value: Any) -> str:
    """The person's words on one line, or a refusal: nothing of theirs is cut."""
    words = text_of(value, MAKING_WORDS_MAX + 1) if isinstance(value, str) else ""
    if not 1 <= len(words) <= MAKING_WORDS_MAX:
        raise ApiError("bad_request", said("makings.words", most=MAKING_WORDS_MAX))
    return words


# --- begun, and read -------------------------------------------------------------------------------------


def stand(daemon: Daemon, space_id: str) -> tuple[int, Kept]:
    """The making as it stands. Work the daemon was closed on is over first, and says so."""
    makings = Makings(daemon.store)
    rev, kept = makings.get(space_id)
    if not _cut_off(daemon, space_id, kept):
        return rev, kept
    with changing(daemon, space_id, closed=True) as kept:
        lost = _cut_off(daemon, space_id, kept)
        if not lost:
            raise Nothing
        for id in lost:
            row = close(daemon, space_id, kept, id)
            assert row is not None
            trouble(kept, row["what"], said(f"makings.trouble.closed.{row['what']}"))
            note(daemon, space_id, "cut_off", of=row["what"])
    return makings.get(space_id)


def _cut_off(daemon: Daemon, space_id: str, kept: Kept) -> list[str]:
    """Work that is kept as under way and that nobody does: the one who did went with the last daemon."""
    now = {w.id for w in desks.of(daemon).all(space_id)}
    return [row["id"] for row in kept.get("doing", {}).values() if row["id"] not in now]


def start(daemon: Daemon, recipe_id: Any, made: dict[str, Any] | None = None) -> str:
    """A project of its own, and the first question. `made`: how another Athena was made, every value out of
    our own lists (`alive.made_like`); nothing else of that one ever comes in."""
    recipe = recipes.shipped().get(recipe_id) if isinstance(recipe_id, str) else None
    if recipe is None:
        raise ApiError("bad_request", said("makings.recipe.gone"))
    name = said("makings.name").text
    kept = state.begun(recipe, f"x-{secrets.token_hex(6)}", name)
    if made is not None:
        line(kept, "athena", said("makings.says.like"))
        for field, values in reversed(state.offers(kept).items()):  # of two that exclude each other, the crop
            if made.get(field) in values:
                if (no := gives_way(kept, field, made[field])) is not None:
                    line(kept, "athena", no)
                state.decide(kept, field, made[field])
        kept["put"] = []
        state.onward(kept)
    with daemon.store.tx():
        space_id = daemon.spaces.create({"name": name})["id"]
        Makings(daemon.store).create(space_id, kept)
        told = {"recipe": recipe.id, "version": recipe.version, **({"made": made} if made else {})}
        Makings(daemon.store).add(space_id, 1, 1, "athena", "begun", told)
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    tell(daemon, space_id, 1)
    return space_id


# --- the person's answers --------------------------------------------------------------------------------


def choose(daemon: Daemon, space_id: str, field: Any, value: Any) -> None:
    """One field by an option: a value of its list, or `any`, which leaves it to her. Who she is is said in
    words and takes `any` alone."""
    known = state.as_field(field)
    with step(daemon, space_id, "choose", field=field, value=value) as (kept, n, _):
        no = None
        if known is not None and (value == ANY or value in state.offers(kept)[known]):
            no = gives_way(kept, known, value)
            news = state.decide(kept, known, None if value == ANY else value)
        elif field == "who" and value == ANY:
            news = state.nobody(kept)
        else:
            raise ApiError("bad_request", said("makings.option_gone"))
        asked = kept["asking"] == field
        if not asked and not news and "talk" not in kept.get("doing", {}):
            raise Nothing  # while she reads it is news all the same: it wins over what was said before
        line(kept, "athena", said(f"makings.ask.{field}"), n)
        line(kept, "you", said("makings.ask.any" if value == ANY else f"makings.ask.{field}.{value}"), n)
        if no is not None:
            line(kept, "athena", no, n)
        if field not in kept["put"]:
            kept["put"].append(field)
        moved(kept, asked=asked)


def gives_way(kept: Kept, field: str, value: Any) -> Said | None:
    """What she says when this answer takes an earlier one back; None when nothing stands against it."""
    gone = against(field, value, kept["chosen"])
    return said(f"makings.says.gives_way.{gone}") if gone is not None else None


def moved(kept: Kept, *, asked: bool, wanted: str | None = None) -> None:
    """What she asks after something was decided: in the talk the next thing; later, whether to draw what is
    different now."""
    if kept["step"] == "talk":
        if asked or wanted:
            state.onward(kept, wanted)
    else:
        state.ask(kept, "draw")


# --- work: begun, ended, stopped -------------------------------------------------------------------------


def begin(daemon: Daemon, space_id: str, kept: Kept, work: Work, **more: Any) -> None:
    """Puts work on the desk and into the making. Inside `changing` and `handing`."""
    desk = desks.of(daemon)
    had = desk.now(space_id, work.slot)
    if had is not None and kept.get("doing", {}).get(work.slot, {}).get("id") != had.id:
        desk.end(space_id, had)  # it has brought what it had and is only about to leave
    if not desk.begin(space_id, work):
        raise ApiError("space_busy", said(f"makings.busy.{'talk' if work.slot == 'talk' else 'pictures'}"))
    state.opened(kept, work, now_iso(), **more)


@contextmanager
def handing(daemon: Daemon, space_id: str) -> Iterator[list[tuple[Work, Any]]]:
    """Around a write that begins work: what the block puts into the list is run once the write is
    committed. When it is not, nothing stays on the desk."""
    begun: list[tuple[Work, Any]] = []
    try:
        yield begun
    except BaseException:
        for work, _ in begun:
            desks.of(daemon).end(space_id, work)
        raise
    for work, do in begun:
        desks.RUNNER(lambda work=work, do=do: _run(daemon, space_id, work, do))  # type: ignore[misc]


def _run(daemon: Daemon, space_id: str, work: Work, do: Any) -> None:
    """The work to its end. Whatever happens, it is under way no longer afterwards."""
    try:
        do()
    except ApiError:  # the project was closed or erased meanwhile: it takes nothing
        log.info("the %s of a making was not wanted any more", work.what)
    except Exception:
        log.exception("the %s of a making failed", work.what)
        fail(daemon, space_id, work, said("makings.trouble.unread"))
    finally:
        finish(daemon, space_id, work)


def close(daemon: Daemon, space_id: str, kept: Kept, id: str) -> dict[str, Any] | None:
    """Takes work out of the making, inside `changing`: what it was, or None when it was over already. The
    press that asked for a round of which nothing came is taken back with it, while it is the newest: undo
    would else go back over nothing. What was asked for stays, so that draw tries it again."""
    row = state.closed(kept, id)
    if row is not None and row["what"] == "pictures" and all(r["n"] != row["round"] for r in kept["rounds"]):
        makings = Makings(daemon.store)
        last = makings.last(space_id)
        if last is not None and last.n == row["step"] and last.what == "draw":
            lines = kept["said"]  # what was said about it stays said, and goes with the step before
            state.restore(kept, last.body["before"], last.n)
            makings.amend(last, back=True)
            had = newest(daemon, space_id)
            kept["said"] = [{**s, "step": had} if s.get("step") == last.n else s for s in lines]
        if row["next"]:
            kept["next"] = row["next"]
        state.settle(kept)
        state.ask(kept, "draw")
    return row


def finish(daemon: Daemon, space_id: str, work: Work) -> None:
    """Takes the work out of the making, when it still is there, and off the desk."""
    try:
        with changing(daemon, space_id, closed=True) as kept:
            if close(daemon, space_id, kept, work.id) is None:
                raise Nothing
    except ApiError:  # erased meanwhile
        pass
    finally:
        desks.of(daemon).end(space_id, work)


def wanted(daemon: Daemon, space_id: str, work: Work) -> bool:
    return desks.of(daemon).on(space_id, work)


def trouble(kept: Kept, what: MakingDoingWhat, why: Said | str) -> None:
    """Kept until the person's next step."""
    text, code = (why.text, why.code) if isinstance(why, Said) else (why, sentence(why))
    row: MakingTrouble = {"what": what, "reason": text}
    if code is not None:
        row["reason_code"] = code
    kept["trouble"] = row


def of_engine(e: EngineError) -> Said | str:
    """An engine's own reason, with its code where it has one."""
    code = getattr(e, "code", None)
    return Said(e.reason, code) if code is not None else e.reason


def fail(daemon: Daemon, space_id: str, work: Work, why: Said | str) -> None:
    """The work did not come to anything, and says why; nothing when it was stopped, which is no failure."""
    try:
        with changing(daemon, space_id, closed=True) as kept:
            if not wanted(daemon, space_id, work) or close(daemon, space_id, kept, work.id) is None:
                raise Nothing
            trouble(kept, work.what, why)
            note(daemon, space_id, "failed", of=work.what, why=why if isinstance(why, str) else why.text)
    except ApiError:  # erased meanwhile
        pass


def end_work(daemon: Daemon, space_id: str, kept: Kept, work: Work, why: Said | None = None) -> None:
    """Ends it now, inside `changing`: what it brings from here on is not taken."""
    work.cancel.why = why
    work.cancel.set()
    desks.of(daemon).end(space_id, work)
    close(daemon, space_id, kept, work.id)


def stop(daemon: Daemon, space_id: str) -> None:
    """Ends everything that is under way. Never refused for a closed project: nothing starts."""
    stand(daemon, space_id)  # unknown_ref first
    desk = desks.of(daemon)
    with changing(daemon, space_id, closed=True) as kept:
        works = desk.all(space_id)
        if not works:
            raise Nothing
        for work in works:
            end_work(daemon, space_id, kept, work)
            note(daemon, space_id, "stopped", of=work.what)
