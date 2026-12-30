"""What Athena prepares behind a lab, off the person's way (ADR 0101): the next questions, drafts ahead,
the person's own words read as changes, things looked up, and pictures.

A lab has at most one call of each kind under way (`lab/desk.py`). None holds `busy.turn`, so an answer never
waits for one. Each is written for the design of one moment (`session.Basis`) and lands through `lab/session`,
which checks every part against the design as it stands then; what the person did meanwhile is seen when the
call ends, and it looks again. So a call that ends always leaves a lab that needs nothing, a `trouble`, or
`held`: the plan is nearly used up, which is no failure.

**The questions** are asked for while fewer than `lab_asks_ready` wait behind the one the person reads, or an
open clash has none. One alone while none is ready, since the person is waiting for it, else at most
`ASKS_AT_ONCE` in one call: writing one takes about as long as reading one (measured, think-lab.md), and a
later one knows more answers. Such a call also says which of those that wait a later step has settled. What
the person asked to decide is written before any other and alone, whatever the plan has left: they wait.
**Drafts** follow what the person touched: after their step she first goes over what it left behind (the
reasons of ties whose points got new words, lines that speak of what is gone, two that cannot both hold), then
drafts for those areas and for the ones she never drafted for, in one call, and then rests. An empty answer
is a right answer. Now and then one idea is due, by rule (`_idea_due`), and that call is told so.
**Look-ups** (`lab/lookup.py`) are named by her drafts or asked for by the person, **pictures**
(`lab/drawing.py`) follow the areas, and what one shows is said by a small call when nobody has; both look
again whenever another call has ended, and a picture begins only when no other is under way.

Everything here is called outside a transaction, after the commit it follows, and answers at once; only `say`
waits, since the person does."""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable, Iterable
from typing import TYPE_CHECKING, Any

from athena import admission
from athena.codes import Said, said
from athena.consult import run as consult_run
from athena.consult.packet import lab_ref
from athena.contracts import LAB_LOOSE, LAB_WORDS_MAX, LabDoingWhat, LabMoved, LabRound
from athena.engine import EngineError
from athena.errors import ApiError
from athena.lab import beside, calls, drawing, lookup, pictured, prompts, reading, session, tools
from athena.lab import changes as lab
from athena.lab.changes import alive
from athena.lab.desk import Call
from athena.lab.store import PERSONS, Kept, Labs

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

ASKS_AT_ONCE = 2

#: One idea of hers is due once so many areas are kept, fewer than so many of hers are open, and the person
#: took so many steps since they last got one, or more of them when they refused two in a row.
IDEA_AREAS_MIN = 3
IDEAS_OPEN_MAX = 3
IDEA_STEPS = 4
IDEA_STEPS_REFUSED = 8

#: Starts a call's work; a test puts one that works at once, or when it says so.
RUNNER: Callable[[Callable[[], None]], None] = lambda work: threading.Thread(  # noqa: E731
    target=work, name="athena-lab", daemon=True
).start()


# --- the doors -------------------------------------------------------------------------------------------


def after(daemon: Daemon, space_id: str, *, afresh: bool = False, undone: bool = False) -> None:
    """The person moved the design: what she prepares follows it. `afresh`: they said something themselves,
    so the questions, the drafts and the page under way were written without having heard them; `undone`:
    they took a step back, so what is under way, a look-up too, was begun for a design that is gone. It ends
    and begins again. A picture goes on either way: it changes nothing."""
    if afresh or undone:
        kinds: tuple[LabDoingWhat, ...] = ("map", "reach", "lookup") if undone else ()
        _overtaken(daemon, space_id, ("asks", "drafts", "sheet", *kinds))
    daemon.lab.moved(space_id)
    _clear(daemon, space_id)
    _prepare(daemon, space_id)


def _overtaken(daemon: Daemon, space_id: str, kinds: tuple[LabDoingWhat, ...]) -> None:
    """Ends calls that the person's next step made pointless, and they say so: nobody pressed Stop."""
    daemon.lab.cancel(space_id, kinds, said("lab.overtaken"))


def think(daemon: Daemon, space_id: str) -> None:
    """Prepares what the lab needs now, whatever that is: nothing when it needs nothing, and nothing twice.
    The window calls it when it opens a lab and after a change of settings, so it also tries again what went
    wrong before, and takes back the question about a tool that is there by now."""
    if not daemon.lab.doing(space_id):
        daemon.lab.moved(space_id)
    daemon.lab.again()
    session.connected(daemon, space_id)
    _clear(daemon, space_id, retry=True)
    _prepare(daemon, space_id)


def stop(daemon: Daemon, space_id: str) -> None:
    """Ends what runs for this lab, and what was still to be looked up or asked because the person wanted it;
    nothing starts until they do something."""
    daemon.lab.rest(space_id)
    kept = session.stand(daemon, space_id).kept
    reads = (kept.get("offer") or {}).get("reach_due")
    if reads or kept.get("lookups") or kept.get("wishes") or kept.get("sheet_due") or beside.due(kept):
        with session.noting(daemon, space_id) as kept:
            kept["lookups"], kept["wishes"] = [], []
            kept.pop("sheet_due", None)
            (kept.get("offer") or {}).pop("reach_due", None)
            beside.rest(kept)
    session.tell(daemon, space_id)


def sheet(daemon: Daemon, space_id: str) -> None:
    """The person wants the design on one page. It is written once all they said is on the map and she has
    gone over what that left behind."""
    admission.admit(daemon, space_id, session.DOING)
    if all(
        k == LAB_LOOSE or not alive(a)
        for k, a in session.stand(daemon, space_id).kept["design"]["areas"].items()
    ):
        raise ApiError("bad_request", said("lab.sheet_empty"))
    with session.noting(daemon, space_id) as kept:
        kept["sheet_due"] = True
    daemon.lab.moved(space_id)
    _clear(daemon, space_id, retry=True)
    _prepare(daemon, space_id)


def say(
    daemon: Daemon,
    space_id: str,
    text: Any,
    about: list[str],
    ask_id: str | None,
    option_id: str | None = None,
    *,
    first: bool = False,
    there: str = "",
) -> LabMoved:
    """The person's own words, read by one model call as changes and answered, while they wait. With
    `option_id` they picked that one and said something beside it: the pick is made first, and stands also
    when the words could not be read. `first`: what they would change is offered this time, whatever
    the way is. `there`: what the tool beside the design says of it; told fenced, since it is not theirs."""
    admission.admit(daemon, space_id, session.DOING)
    words = text.strip() if isinstance(text, str) else ""
    if not 1 <= len(words) <= LAB_WORDS_MAX:
        raise ApiError("bad_request", said("lab.words", most=LAB_WORDS_MAX))
    now = session.stand(daemon, space_id)
    design = now.kept["design"]
    if not all(alive(design["areas"].get(k)) or alive(design["points"].get(k)) for k in about):
        raise ApiError("unknown_ref", said("lab.about_gone"))
    ask = next((a for a in now.kept["asks"] if a["id"] == ask_id), None)
    if ask_id is not None and ask is None:
        # it left while they wrote, settled by what they had said before: these words count all the same
        ask = session.asked_lately(daemon, space_id, ask_id) if option_id is None else None
        if ask is None:
            raise ApiError("unknown_ref", said("lab.ask_gone"))
        ask_id = None
    daemon.lab.moved(space_id)
    call = daemon.lab.begin(space_id, "words")
    if call is None:
        raise ApiError("space_busy", said("lab.words.busy"))
    if option_id is not None:
        try:
            session.answer(daemon, space_id, str(ask_id), option_id)
        except ApiError:
            daemon.lab.end(space_id, call)
            raise
        now, ask_id, ask = session.stand(daemon, space_id), None, None
        design = now.kept["design"]
        about = [k for k in about if alive(design["areas"].get(k)) or alive(design["points"].get(k))]
    moved: LabMoved | None = None
    try:
        session.tell(daemon, space_id)
        have, wishes = tools.have(daemon, space_id, now.name, now.kept), _wishes(now.kept)
        wished = [w["what"] for w in wishes]
        told = (
            words if ask_id is None else consult_run.fenced(daemon, "lab", lab_ref(space_id, ask_id), words)
        )
        talks = _talks(daemon)
        write, read = (prompts.talk, reading.talk) if talks else (prompts.words, reading.words)
        messages = write(now.kept, now.rounds, told, about, ask, have=have, wished=wished, there=there)
        got = calls.read(
            daemon, space_id, call, "words", messages,
            lambda answer: read(answer, design, now.basis.rev), tag="lab-talk" if talks else "",
        )  # fmt: skip
        if not daemon.lab.on(space_id, call):
            raise _ended(daemon, space_id, now.basis)
        if not got.usable:
            raise ApiError("engine_unavailable", said("lab.words.unread"))
        answers = None if got.still_open else ask_id
        # told by number, the questions that wait first and then the wishes no question is there for
        stay = {a["id"] for n, a in enumerate(now.kept["asks"], 1) if n not in got.over}
        settled = [w["id"] for n, w in enumerate(wishes, len(now.kept["asks"]) + 1) if n in got.over]
        wanted = [q for raw, _ in got.look_up if (q := lookup.clean(raw, now.name))] if have.lookups else []
        later = _later(got, about, there) if talks else None
        moves = bool(got.changes or got.took or later)
        moved = session.words(
            daemon, space_id, words, got.reply, got.changes, now.basis, answers,
            stay if moves or got.refused else None, took=got.took, refused=got.refused, ideas=got.ideas,
            decide=got.decide, settled=settled, steps=got.steps, look_up=wanted[0] if wanted else "",
            wants=got.wants, fork=got.fork, counts_on=got.counts_on,
            way="ask" if first or session.asks_first(now.kept) else "do", later=later,
            wide=got.wide,
        )  # fmt: skip
    except EngineError as e:
        if not daemon.lab.on(space_id, call):
            raise _ended(daemon, space_id, now.basis) from None
        raise ApiError("engine_unavailable", e.reason) from None
    finally:
        daemon.lab.end(space_id, call)
        session.tell(daemon, space_id)
        if moved is None:  # they did something, so a rest is over, though it was not taken
            _prepare(daemon, space_id)
    if got.decide and not wishes:  # they wait for that question, so what is being written goes after it
        _overtaken(daemon, space_id, ("asks",))
    after(daemon, space_id, afresh=moves)
    if got.look_up and not wanted:  # she said she would, and cannot
        why = tools.no_search(daemon, space_id) or said("lab.trouble.query")
        calls.failed(daemon, space_id, "lookup", why)
    return {**moved, "lab": session.view(daemon, space_id)}


def _later(got: reading.Read, about: Iterable[str] = (), there: str = "") -> dict[str, Any] | None:
    """What the call that puts their words on the map is told beside them; None when nothing goes there."""
    if got.nothing:
        return None
    return {"about": list(about), "ideas": got.ideas_asked, **({"there": there} if there else {})}


def _ended(daemon: Daemon, space_id: str, basis: session.Basis) -> ApiError:
    """Why the person's words were not taken: a step back ended them, or their Stop."""
    if session.stand(daemon, space_id).basis.undone != basis.undone:
        return ApiError("space_busy", said("lab.words.overtaken"))
    return ApiError("engine_unavailable", said("lab.words.stopped"))


# --- one kind of call, begun and ended -------------------------------------------------------------------


#: One look at the lab and at most one call for it: whether to look again. The set is what it was told, or
#: what failed, since it began; it starts empty each time the lab moved.
Step = Callable[["Daemon", str, Call, set[Any]], bool]
#: What she prepares, in the order it is begun.
KINDS: tuple[LabDoingWhat, ...] = ("map", "reach", "asks", "beside", "drafts", "sheet", "lookup", "picture")


def _prepare(daemon: Daemon, space_id: str, kinds: tuple[LabDoingWhat, ...] = KINDS) -> None:
    """Begins what the lab needs and is not under way. All are on the desk before one starts its work, so a
    picture sees that something else goes first."""
    if not admission.admitted(daemon, space_id):
        return
    if kinds is KINDS and not _calls(daemon, space_id):
        session.held(daemon, space_id, None)
    begun = [call for what in kinds if (call := _begin(daemon, space_id, what)) is not None]
    if begun:
        session.tell(daemon, space_id)
    for call in begun:
        RUNNER(lambda call=call: _work(daemon, space_id, call))  # type: ignore[misc]


def _calls(daemon: Daemon, space_id: str) -> bool:
    """Whether anything is needed that the plan or the budget could hold back."""
    if any(_needs(daemon, space_id, what) for what in KINDS if what != "picture"):
        return True
    return bool(drawing.unsaid(daemon, space_id, session.stand(daemon, space_id).kept, set()))


def _needs(daemon: Daemon, space_id: str, what: LabDoingWhat) -> Any:
    """What there is to do of this kind now; nothing, in whatever form, when there is none."""
    kept = session.stand(daemon, space_id).kept
    if what == "map":
        return session.unput(kept)
    if what == "sheet":  # not while a call that may still move the design is under way
        moves = any(d["what"] in ("map", "drafts") for d in daemon.lab.doing(space_id))
        return kept.get("sheet_due") and not session.unput(kept) and not moves
    if what == "reach":
        return not session.unput(kept) and (kept.get("offer") or {}).get("reach_due")
    if what == "beside":
        return beside.due(kept)
    if what == "asks":
        return (
            _short(daemon, kept, set())[0] or _turn_due(daemon, session.stand(daemon, space_id)) is not None
        )
    if what == "drafts":
        return not session.unput(kept) and (_owed(daemon, kept) or _left(kept))
    if what == "lookup":
        return lookup.due(daemon, space_id, kept)
    return drawing.due(daemon, space_id, kept, set()) or drawing.unsaid(daemon, space_id, kept, set())


def _begin(daemon: Daemon, space_id: str, what: LabDoingWhat) -> Call | None:
    needed = _needs(daemon, space_id, what)
    if not needed or _waits(daemon, space_id, what, needed):
        return None
    return daemon.lab.begin(space_id, what)


def _waits(daemon: Daemon, space_id: str, what: LabDoingWhat, needed: Any) -> bool:
    """Whether the plan or the budget holds back what is needed: what she prepares by herself, and never what
    the person asked for. A picture is drawn on a plan of its own; saying what one shows is a call of hers."""
    if what == "lookup":
        return lookup.waits(daemon, space_id, needed)
    if what in ("map", "reach", "sheet", "beside"):
        return False
    if what == "asks" and any(not w.get("hers") for w in _wishes(session.stand(daemon, space_id).kept)):
        return False
    if what == "picture" and isinstance(needed, pictured.Scene):
        return False
    return calls.held(daemon, space_id)


def _work(daemon: Daemon, space_id: str, call: Call) -> None:
    """Looks and calls until the lab needs nothing more of this kind, and sees what the person did in the
    meantime before it ends. Then what follows from it is begun."""
    desk, what = daemon.lab, call.doing["what"]
    step, done, told = _STEPS[what], False, set[Any]()
    try:
        while not done:
            seen = desk.moves(space_id, what)
            wanted = desk.on(space_id, call) and admission.admitted(daemon, space_id)
            if not wanted or not step(daemon, space_id, call, told):
                done, told = desk.end(space_id, call, seen), set()
    except EngineError as e:
        if desk.on(space_id, call):  # else it was stopped, and that is no trouble
            calls.failed(daemon, space_id, what, e)
    except ApiError:  # the project was closed or erased meanwhile: it takes nothing
        log.info("a lab's %s were not wanted any more", what)
    except Exception:
        log.exception("a lab's %s failed", what)
        if what != "picture":
            calls.failed(daemon, space_id, what, _could_not(what))
    finally:
        desk.end(space_id, call)
        session.tell(daemon, space_id)
    if what == "map":  # all else waited for it
        _prepare(daemon, space_id)
    elif what in ("asks", "drafts"):
        _prepare(daemon, space_id, ("sheet", "lookup", "picture"))
    elif what in ("sheet", "lookup"):
        _prepare(daemon, space_id, ("picture",))


def _could_not(what: LabDoingWhat) -> Said:
    if what == "lookup":
        return said("lab.trouble.lookup")
    if what == "map":
        return said("lab.trouble.map")
    if what == "reach":
        return said("lab.trouble.reach")
    if what == "sheet":
        return said("lab.trouble.sheet")
    if what == "beside":
        return said("lab.trouble.beside")
    return said("lab.trouble.drafts") if what == "drafts" else said("lab.trouble.asks")


def _clear(daemon: Daemon, space_id: str, *, retry: bool = False) -> None:
    """Forgets the last trouble: what went wrong is tried again (`retry`), or the person moved on."""
    if "trouble" in session.stand(daemon, space_id).kept:
        with session.noting(daemon, space_id) as kept:
            kept.pop("trouble", None)
            session.again(kept, retry=retry)
        session.tell(daemon, space_id)


# --- the next questions ----------------------------------------------------------------------------------


def _wishes(kept: Kept) -> list[dict[str, Any]]:
    """What the person asked to decide, or she said is ripe, and no question is there for yet, the oldest
    first."""
    return [w for w in kept.get("wishes", []) if not w.get("failed")]


def _talks(daemon: Daemon) -> bool:
    """Whether she talks and asks on the canvas only what is ripe, or keeps questions ready ahead."""
    return int(daemon.usage.params.number("lab_asks_ready")) == 0


def _turn_due(daemon: Daemon, now: session.Stand) -> int | None:
    """The person's step after which it is her turn to speak by herself, 0 for their first sentence; None when
    it is not. Words of theirs were answered as they were read."""
    kept = now.kept
    if not _talks(daemon) or kept["asks"] or _wishes(kept):
        return None
    last = next((r for r in now.rounds if r["source"] in PERSONS and not r.get("taken_back")), None)
    if last is None:
        designed = any(alive(a) and k != LAB_LOOSE for k, a in kept["design"]["areas"].items())
        return None if designed else 0
    due = last["source"] in ("answer", "idea", "offer") and last["n"] > kept.get("spoken", 0)
    return last["n"] if due else None


def _short(daemon: Daemon, kept: Kept, told: set[str]) -> tuple[int, list[str]]:
    """How many questions there is room for now, and the open clashes that have none: not those she was just
    told of (`told`), nor those whose question the person put away. None while what they said is still to be
    put on the map: its options would change a design that is about to change."""
    if session.unput(kept):
        return 0, []
    answered = (kept.get("offer") or {}).get("asked") or {}  # what came of their answer waits for them
    has = {a.get("clash") for a in [*kept["asks"], *kept["skipped"], answered]} | told
    clashes = [k for k, c in kept["design"]["clashes"].items() if c["state"] == "open" and k not in has]
    missing = (
        0 if _talks(daemon) else 1 + int(daemon.usage.params.number("lab_asks_ready")) - len(kept["asks"])
    )
    return max(missing, 1 if clashes or _wishes(kept) else 0), clashes


def _asks(daemon: Daemon, space_id: str, call: Call, told: set[Any]) -> bool:
    now = session.stand(daemon, space_id)
    design = now.kept["design"]
    room, clashes = _short(daemon, now.kept, told)
    wish = next(iter(_wishes(now.kept)), None)
    asked_for = wish is not None and not wish.get("hers")
    if not room and _turn_due(daemon, now) is None:
        return False
    if not asked_for and calls.held(daemon, space_id):
        return False
    if not room:
        return _turn(daemon, space_id, call, now)
    n = min(room, ASKS_AT_ONCE) if now.kept["asks"] and wish is None else 1
    first = now.kept.get("first_name")
    have = tools.have(daemon, space_id, now.name, now.kept)
    if wish is not None:  # that question alone: a clash or a tool that is missing has its turn after it
        room, clashes, have = 1, [], have._replace(missing=())
    older = _older(daemon, space_id, now.kept, first=wish is not None)
    messages = prompts.asks(
        now.kept, now.rounds, n, clashes,
        name=first == now.name, have=have, older=bool(older), wish=wish["what"] if wish else "",
        hers=wish is not None and not asked_for,
    )  # fmt: skip
    got = calls.read(
        daemon, space_id, call, "asks", messages,
        lambda answer: reading.asks(answer, design, now.basis.rev, clashes, have.missing),
    )  # fmt: skip
    if not daemon.lab.on(space_id, call):
        return False
    told |= set(clashes)
    over = [older[k] for k in got.over if k in older]
    added = session.ready(
        daemon, space_id, got.asks[:room], now.basis.rev,
        undone=now.basis.undone, name=got.name, over=over, wish=wish["id"] if wish else "",
    )  # fmt: skip
    stands = session.stand(daemon, space_id)
    if added or stands.basis.rev != now.basis.rev:
        return True
    if wish is not None:  # it is said and not tried again by itself; what else is needed goes on
        session.unmet(daemon, space_id, wish["id"])
        calls.failed(daemon, space_id, "asks", _could_not("asks"))
        return True
    if not stands.kept["asks"]:
        calls.failed(daemon, space_id, "asks", _could_not("asks"))
    return False


def _turn(daemon: Daemon, space_id: str, call: Call, now: session.Stand) -> bool:
    """She speaks by herself: first of all, when all there is is the person's sentence, which she reads as
    their words, and after they decided something on the canvas. Whether to look again."""
    step, design = _turn_due(daemon, now), now.kept["design"]
    first = now.kept.get("first_name") == now.name
    have = tools.have(daemon, space_id, now.name, now.kept)._replace(lookups=0, no_search="")
    messages = prompts.talk(now.kept, now.rounds, None, [], None, have=have, name=first)
    got = calls.read(
        daemon, space_id, call, "asks", messages,
        lambda answer: reading.talk(answer, design, now.basis.rev), tag="lab-turn",
    )  # fmt: skip
    if not daemon.lab.on(space_id, call):
        return False
    if not got.usable:
        calls.failed(daemon, space_id, "asks", _could_not("asks"))
        return False
    if step:
        landed = session.spoke(
            daemon, space_id, step, got.reply, got.wants, got.fork, now.basis, got.counts_on
        )
        return landed is not None or session.stand(daemon, space_id).basis.rev != now.basis.rev
    try:
        session.words(
            daemon, space_id, now.kept["sentence"], got.reply, [], now.basis,
            wants=got.wants, fork=got.fork, counts_on=got.counts_on, name=got.name,
            later={"about": [], "ideas": 0},
        )  # fmt: skip
    except ApiError:  # they took a step back or closed it meanwhile
        return True
    _prepare(daemon, space_id, ("map",))
    return True


# --- what they said, put on the map; and the page ---------------------------------------------------------


def _map(daemon: Daemon, space_id: str, call: Call, _told: set[Any]) -> bool:
    """All they said and that is not on the map yet, in one call. What cannot be put there is kept."""
    now = session.stand(daemon, space_id)
    rows, design = session.unput(now.kept), now.kept["design"]
    if not rows:
        return False
    which, ideas = [x["round"] for x in rows], max(x["ideas"] for x in rows)
    messages = prompts.onto(now.kept, now.rounds, rows, have=tools.have(daemon, space_id, now.name, now.kept))
    try:
        got = calls.read(
            daemon, space_id, call, "map", messages,
            lambda answer: reading.onto(answer, design, now.basis.rev, ideas),
        )  # fmt: skip
        if got.usable:
            if daemon.lab.on(space_id, call):
                session.put(daemon, space_id, which, got.changes, got.ideas, now.basis, wide=got.wide)
                return True
            return False
        why: Said | EngineError = _could_not("map")
    except EngineError as e:
        why = e
    if daemon.lab.on(space_id, call):  # else it was ended, and begins again when it is needed
        session.not_put(daemon, space_id, which)
        calls.failed(daemon, space_id, "map", why)
    return False


def _reach(daemon: Daemon, space_id: str, call: Call, _told: set[Any]) -> bool:
    """What something new would touch, gone through once. The offer waits and can be answered without it."""
    now = session.stand(daemon, space_id)
    offer, design = now.kept.get("offer") or {}, now.kept["design"]
    if not offer.get("reach_due"):
        return False
    new = [c["id"] for p in offer["parts"] for c in p["changes"] if c["do"] == "point_add"]
    try:
        got = calls.read(
            daemon, space_id, call, "reach", prompts.reach(now.kept, offer),
            lambda answer: reading.reach(answer, design, new),
        )  # fmt: skip
        why: Said | EngineError | None = None if got.usable else _could_not("reach")
    except EngineError as e:
        why = e
    if not daemon.lab.on(space_id, call):
        return False
    if why is None:
        session.reached(daemon, space_id, offer["id"], got.reach or {}, now.basis)
    with session.noting(daemon, space_id) as kept:  # not tried again by herself
        if (waits := kept.get("offer")) and waits["id"] == offer["id"]:
            waits.pop("reach_due", None)
    if why is not None:
        calls.failed(daemon, space_id, "reach", why)
    return False


def _sheet(daemon: Daemon, space_id: str, call: Call, _told: set[Any]) -> bool:
    now = session.stand(daemon, space_id)
    design = now.kept["design"]
    if not now.kept.get("sheet_due"):
        return False
    told = [
        now.kept["sentence"],
        *(str(r.get(k, "")) for r in now.rounds for k in ("said", "reply", "answer")),
    ]
    try:
        got = calls.read(
            daemon, space_id, call, "sheet", prompts.sheet(now.kept, now.rounds),
            lambda answer: reading.sheet(answer, design, now.kept["sentence"], told),
        )  # fmt: skip
        why: Said | EngineError | None = None if got.sheet else _could_not("sheet")
    except EngineError as e:
        why = e
    if not daemon.lab.on(space_id, call):
        return False
    if why is None:
        session.paged(daemon, space_id, got.sheet or {}, design)
        return False
    with session.noting(daemon, space_id) as kept:  # asked for once more by the person, not by herself
        kept.pop("sheet_due", None)
    calls.failed(daemon, space_id, "sheet", why)
    return False


def _older(daemon: Daemon, space_id: str, kept: Kept, *, first: bool = False) -> dict[int, str]:
    """The questions behind the first, or with it, that were written before the person's last step, by number
    from 1. One about a clash is never settled in passing."""
    step = Labs(daemon.store).stepped(space_id)
    return {
        n: a["id"]
        for n, a in enumerate(kept["asks"], 1)
        if (n > 1 or first) and a["basis_rev"] < step and a["kind"] != "clash"
    }


# --- drafting ahead --------------------------------------------------------------------------------------


def _owed(daemon: Daemon, kept: Kept) -> list[str]:
    """The areas she drafts for now: those the person touched since she last did, and those she never
    drafted for. None while it is off, while as many drafts wait as the person lets wait, or while they want
    to be asked first and have not answered what she offered."""
    params, design = daemon.usage.params, kept["design"]
    if not params.on("lab_ahead") or (session.asks_first(kept) and kept.get("offer")):
        return []
    most = int(params.number("lab_drafts_max"))
    if most and sum(p["state"] == "draft" for p in design["points"].values()) >= most:
        return []
    been, owed = set(kept.get("drafted", [])), kept.get("owed", {})
    areas = [k for k, a in design["areas"].items() if alive(a) and k != LAB_LOOSE]
    return [k for k in areas if k in owed or k not in been]


def _doubted(kept: Kept) -> list[str]:
    """The reasons to look at again. Not while an offer waits: what it changes would leave more of them."""
    return [] if session.asks_first(kept) and kept.get("offer") else lab.doubted(kept["design"])


def _left(kept: Kept) -> bool:
    """Whether the person's steps left something behind that she goes over also when no drafts are owed."""
    if session.asks_first(kept) and kept.get("offer"):
        return False
    changed = {k for k, m in kept.get("moved", {}).items() if m["was"]}
    others = any(alive(p) for k, p in kept["design"]["points"].items() if k not in changed)
    return bool(changed and others) or bool(_doubted(kept))


def _idea_due(kept: Kept, rounds: list[LabRound]) -> bool:
    """Whether the next drafts are to bring an idea of hers. A step taken back counts for nothing, and after a
    step she had none for, the next one has to come first."""
    design = kept["design"]
    if sum(a["state"] == "kept" and k != LAB_LOOSE for k, a in design["areas"].items()) < IDEA_AREAS_MIN:
        return False
    if sum(i["state"] == "open" for i in design["ideas"].values()) >= IDEAS_OPEN_MAX:
        return False
    standing = [r for r in rounds if r["source"] not in ("undo", "again") and not r.get("taken_back")]
    steps = 0
    for r in standing:  # the newest first, to the one that last brought them any
        if any(c["id"] in design["ideas"] and c["what"] == "new" for c in r["changed"]):
            break
        steps += r["source"] in PERSONS
    refused = [no for r in standing for no in _refused(r, design["ideas"])][:2]
    wanted = IDEA_STEPS_REFUSED if refused == [True, True] else IDEA_STEPS
    return steps >= wanted and _step(rounds) > kept.get("no_idea", 0)


def _refused(r: LabRound, ideas: dict[str, Any]) -> list[bool]:
    """What the person said to ideas of hers in this round, on the canvas or in their own words: for each,
    whether they refused it. Those they took come first, so a round with both is no refusal in a row."""
    if r["source"] == "idea":
        return [not r.get("taken")]
    return [c["what"] == "out" for c in r["changed"] if c["id"] in ideas and c["what"] != "new"]


def _step(rounds: list[LabRound]) -> int:
    """The number of the person's newest step that stands; 0 for none."""
    return next((r["n"] for r in rounds if r["source"] in PERSONS and not r.get("taken_back")), 0)


def _drafts(daemon: Daemon, space_id: str, call: Call, _told: set[Any]) -> bool:
    now = session.stand(daemon, space_id)
    design = now.kept["design"]
    areas, doubted, left = _owed(daemon, now.kept), _doubted(now.kept), _left(now.kept)
    if session.unput(now.kept) or not (areas or left) or calls.held(daemon, space_id):
        return False
    if left:  # that alone and first: drafts beside it would rest on lines that may go
        areas = []
    if daemon.lab.about(call, design["areas"][areas[0]]["name"] if len(areas) == 1 else None):
        session.tell(daemon, space_id)
    have = tools.have(daemon, space_id, now.name, now.kept)
    idea, bare = bool(areas) and _idea_due(now.kept, now.rounds), pictured.bare(now.kept)
    moved = now.kept.get("moved", {})
    clashes = lab.open_clashes(design) if left else []  # what they changed may have settled one
    most = int(daemon.usage.params.number("lab_drafts_step")) if _talks(daemon) else None
    messages = prompts.drafts(
        now.kept, now.rounds, areas,
        have=have, bare=bare, idea=idea, doubted=doubted, clashes=clashes, most=most,
    )  # fmt: skip
    got = calls.read(
        daemon, space_id, call, "drafts", messages,
        lambda answer: reading.drafts(
            answer, design, now.basis.rev, idea=idea, moved=moved, doubted=doubted, clashes=clashes, most=most
        ),
    )  # fmt: skip
    if not daemon.lab.on(space_id, call):
        return False
    if not got.usable:
        calls.failed(daemon, space_id, "drafts", _could_not("drafts"))
        return False
    if not areas:  # she only went over what is there: nothing is owed, or the person wants no drafts
        got.changes = [c for c in got.changes if not c["do"].endswith("_add")]
    if got.changes or got.ideas:
        rev, undone = now.basis
        session.add(daemon, space_id, "draft", got.changes, got.ideas, basis_rev=rev, undone=undone)
    if have.lookups:
        wanted = lookup.hers(now.kept, now.rounds, now.name, got.look_up, have.lookups)
        session.look_up(daemon, space_id, wanted, now.basis, most=have.lookups)
    if have.draws:
        session.scenes(daemon, space_id, got.scenes)
    none = _step(now.rounds) if idea and not got.ideas else None
    session.drafted(daemon, space_id, areas, now.basis, no_idea=none, doubted=doubted)
    return True


_STEPS: dict[LabDoingWhat, Step] = {
    "map": _map,
    "reach": _reach,
    "sheet": _sheet,
    "beside": beside.step,
    "asks": _asks,
    "drafts": _drafts,
    "lookup": lookup.step,
    "picture": drawing.step,
}
