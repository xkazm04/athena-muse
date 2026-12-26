"""What Athena prepares behind a lab, off the person's way (ADR NEXT-a): the next questions, drafts ahead,
and the person's own words read as changes.

A lab has at most one call of each kind under way (`lab/desk.py`). None holds `busy.turn`, so an answer never
waits for one. Each is written for the design of one moment (`session.Basis`) and lands through `lab/session`,
which checks every part against the design as it stands then; what the person did meanwhile is seen when the
call ends, and it looks again. So a call that ends always leaves a lab that needs nothing, or a `trouble`.

**The questions** are asked for while fewer than `lab_asks_ready` wait behind the one the person reads, or an
open clash has none. One alone while none is ready, since the person is waiting for it, else at most
`ASKS_AT_ONCE` in one call: writing one takes about as long as reading one (measured, think-lab.md), and a
later one knows more answers.
**Drafts** follow what the person touched: after their step she drafts for those areas and for the ones she
never drafted for, in one call, and then rests. An empty answer is a right answer.

Everything here is called outside a transaction, after the commit it follows, and answers at once; only `say`
waits, since the person does."""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from athena import admission
from athena import engine as engine_mod
from athena.codes import Said, said
from athena.contracts import LAB_WORDS_MAX, LabDoingWhat, LabMoved, LabTrouble
from athena.drafts.author import call_model, keep_failed
from athena.engine import Engine, EngineError
from athena.engine.cli import CLI_TIMEOUT_S, CallLimits, call_limits
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.lab import prompts, reading, session
from athena.lab.changes import alive
from athena.lab.desk import Call
from athena.lab.reading import Read
from athena.lab.store import Kept

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

Messages = list[dict[str, Any]]
ASKS_AT_ONCE = 2

#: Starts a call's work; a test puts one that works at once, or when it says so.
RUNNER: Callable[[Callable[[], None]], None] = lambda work: threading.Thread(  # noqa: E731
    target=work, name="athena-lab", daemon=True
).start()


def engine_for(daemon: Daemon, space_id: str) -> Engine:
    return engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)


# --- the doors -------------------------------------------------------------------------------------------


def after(daemon: Daemon, space_id: str, *, afresh: bool = False) -> None:
    """The person moved the design: what she prepares follows it. `afresh`: they took a step back, or said
    something themselves, so what is under way was written for a design that is gone, or without having heard
    them; it ends and begins again."""
    if afresh:
        daemon.lab.cancel(space_id)
    daemon.lab.moved(space_id)
    _clear(daemon, space_id)
    _prepare(daemon, space_id)


def think(daemon: Daemon, space_id: str) -> None:
    """Starts preparing when no question is ready and none is under way, and again after a failure."""
    kept = session.stand(daemon, space_id).kept
    if kept["asks"] and "trouble" not in kept:
        return
    if not daemon.lab.doing(space_id):
        daemon.lab.moved(space_id)
        _clear(daemon, space_id)
    _prepare(daemon, space_id)


def stop(daemon: Daemon, space_id: str) -> None:
    """Ends what runs for this lab; nothing starts until the person does something."""
    daemon.lab.rest(space_id)
    session.tell(daemon, space_id)


def say(daemon: Daemon, space_id: str, text: Any, about: list[str], ask_id: str | None) -> LabMoved:
    """The person's own words, read by one model call as changes, while they wait."""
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
        raise ApiError("unknown_ref", said("lab.ask_gone"))
    daemon.lab.moved(space_id)
    call = daemon.lab.begin(space_id, "words")
    if call is None:
        raise ApiError("space_busy", said("lab.words.busy"))
    moved: LabMoved | None = None
    try:
        session.tell(daemon, space_id)
        messages = prompts.words(now.kept, now.rounds, words, about, ask)
        got = _read(
            daemon, space_id, call, "words", messages,
            lambda answer: reading.words(answer, design, now.basis.rev),
        )  # fmt: skip
        if not daemon.lab.on(space_id, call):
            raise _ended(daemon, space_id, now.basis)
        if not got.usable:
            raise ApiError("engine_unavailable", said("lab.words.unread"))
        answers = None if got.still_open else ask_id
        stay = {a["id"] for n, a in enumerate(now.kept["asks"], 1) if n not in got.over}
        moved = session.words(
            daemon, space_id, words, got.reply, got.changes, now.basis, answers, stay if got.changes else None
        )
    except EngineError as e:
        if not daemon.lab.on(space_id, call):
            raise _ended(daemon, space_id, now.basis) from None
        raise ApiError("engine_unavailable", e.reason) from None
    finally:
        daemon.lab.end(space_id, call)
        session.tell(daemon, space_id)
        if moved is None:  # they did something, so a rest is over, though it was not taken
            _prepare(daemon, space_id)
    after(daemon, space_id, afresh=bool(got.changes))
    return {**moved, "lab": session.view(daemon, space_id)}


def _ended(daemon: Daemon, space_id: str, basis: session.Basis) -> ApiError:
    """Why the person's words were not taken: a step back ended them, or their Stop."""
    if session.stand(daemon, space_id).basis.undone != basis.undone:
        return ApiError("space_busy", said("lab.words.overtaken"))
    return ApiError("engine_unavailable", said("lab.words.stopped"))


# --- one kind of call, begun and ended -------------------------------------------------------------------


def _prepare(daemon: Daemon, space_id: str) -> None:
    _start(daemon, space_id, "asks", _asks)
    _start(daemon, space_id, "drafts", _drafts)


#: One look at the lab and at most one call for it: whether to look again.
Step = Callable[["Daemon", str, Call, set[str]], bool]


def _start(daemon: Daemon, space_id: str, what: LabDoingWhat, step: Step) -> None:
    """Begins that kind's work when the lab needs it and none is under way."""
    if not admission.admitted(daemon, space_id):
        return
    kept = session.stand(daemon, space_id).kept
    needed = _short(daemon, kept, set())[0] if what == "asks" else _owed(daemon, kept)
    if not needed or _held(daemon, space_id, what):
        return
    call = daemon.lab.begin(space_id, what)
    if call is None:
        return
    _clear(daemon, space_id, what)
    session.tell(daemon, space_id)
    RUNNER(lambda: _work(daemon, space_id, call, step))


def _work(daemon: Daemon, space_id: str, call: Call, step: Step) -> None:
    """Looks and calls until the lab needs nothing more of this kind, and sees what the person did in the
    meantime before it ends."""
    desk, what = daemon.lab, call.doing["what"]
    done, told = False, set[str]()
    try:
        while not done:
            seen = desk.moves(space_id)
            if not step(daemon, space_id, call, told):
                done, told = desk.end(space_id, call, seen), set()
    except EngineError as e:
        if desk.on(space_id, call):  # else it was stopped, and that is no trouble
            _failed(daemon, space_id, what, e.reason)
    except ApiError:  # the project was closed or erased meanwhile: it takes nothing
        log.info("a lab's %s were not wanted any more", what)
    except Exception:
        log.exception("a lab's %s failed", what)
        _failed(daemon, space_id, what, _could_not(what))
    finally:
        desk.end(space_id, call)
        session.tell(daemon, space_id)


def _could_not(what: LabDoingWhat) -> Said:
    return said("lab.trouble.drafts") if what == "drafts" else said("lab.trouble.asks")


def _clear(daemon: Daemon, space_id: str, what: LabDoingWhat | None = None) -> None:
    """Forgets the last trouble, or only one with that kind of call."""
    had = session.stand(daemon, space_id).kept.get("trouble")
    if had is not None and what in (None, had["what"]):
        session.trouble(daemon, space_id, None)


def _failed(daemon: Daemon, space_id: str, what: LabDoingWhat, why: Said | str) -> None:
    """Kept with the lab until the person moves on or it is tried again. A question that did not come is
    said before drafts that did not: the person waits for the one."""
    trouble: LabTrouble = {"what": what, "reason": why if isinstance(why, str) else why.text}
    if isinstance(why, Said) and why.code is not None:
        trouble["reason_code"] = why.code
    try:
        had = session.stand(daemon, space_id).kept.get("trouble")
        if had is None or had["what"] == what or what == "asks":
            session.trouble(daemon, space_id, trouble)
    except ApiError:  # erased meanwhile
        return
    session.tell(daemon, space_id)


def _held(daemon: Daemon, space_id: str, what: LabDoingWhat) -> bool:
    """Whether nothing is prepared ahead now, since the plan or the budget is nearly used up
    (`usage/acting.py`): asked before every call, and kept with its reason. What the person says themselves is
    read all the same."""
    try:
        runs = engine_mod.would_run(daemon, KeyStore(daemon.data_dir), space_id)
    except EngineError:  # the call says it better
        return False
    hold = daemon.usage.acting.hold(daemon, *runs)
    if hold is None:
        return False
    budget = hold["reason"] == "budget_reached"
    _failed(daemon, space_id, what, said("lab.held.budget") if budget else said("lab.held.plan"))
    return True


# --- one call --------------------------------------------------------------------------------------------


def _read(
    daemon: Daemon,
    space_id: str,
    call: Call,
    what: LabDoingWhat,
    messages: Messages,
    read: Callable[[str], Read],
) -> Read:
    """One model call read, and once more with what was wrong when it could not be used. What the person said
    is asked again also when a part of it fitted nowhere: her reply speaks of all of it."""
    engine = engine_for(daemon, space_id)
    tag = f"lab-{what}"
    with call_limits(CallLimits(CLI_TIMEOUT_S, call.cancel)):
        answer = call_model(daemon, engine, space_id, messages, "design", tag)
        got = read(answer)
        _note(space_id, tag, got, False)
        if got.usable and not (what == "words" and got.left_out):
            return got
        _keep(daemon, space_id, answer)
        if not got.problems:
            return got
        second = call_model(
            daemon, engine, space_id, prompts.repair(messages, answer, got.problems), "design", tag
        )
        again = read(second)
        _note(space_id, tag, again, True)
    if not again.usable:
        _keep(daemon, space_id, second)
        return got
    return again if not got.usable or again.left_out <= got.left_out else got


def _note(space_id: str, tag: str, got: Read, repaired: bool) -> None:
    """One line for each answer, with what the walk counts (scripts/lab_walk.py)."""
    counts = {
        "tag": tag,
        "usable": got.usable,
        "repair": repaired,
        "held": got.held,
        "left_out": got.left_out,
        "problems": got.problems,
    }
    log.info(
        "%s for %s: %s, %d of %d changes did not fit%s",
        tag, space_id, "read" if got.usable else "not usable", got.left_out, got.held,
        ", asked again" if repaired else "", extra={"lab": counts},
    )  # fmt: skip


def _keep(daemon: Daemon, space_id: str, answer: str) -> None:
    """The raw answer that could not be used, beside the project's files, and erased with them."""
    if daemon.data_dir is not None and admission.admitted(daemon, space_id):
        keep_failed(daemon.data_dir / "spaces" / space_id / "lab", answer)


# --- the next questions ----------------------------------------------------------------------------------


def _short(daemon: Daemon, kept: Kept, told: set[str]) -> tuple[int, list[str]]:
    """How many questions there is room for now, and the open clashes that have none: not those she was just
    told of (`told`), nor those whose question the person put away."""
    has = {a.get("clash") for a in [*kept["asks"], *kept["skipped"]]} | told
    clashes = [k for k, c in kept["design"]["clashes"].items() if c["state"] == "open" and k not in has]
    missing = 1 + int(daemon.usage.params.number("lab_asks_ready")) - len(kept["asks"])
    return max(missing, 1 if clashes else 0), clashes


def _asks(daemon: Daemon, space_id: str, call: Call, told: set[str]) -> bool:
    now = session.stand(daemon, space_id)
    design = now.kept["design"]
    room, clashes = _short(daemon, now.kept, told)
    if not room or _held(daemon, space_id, "asks"):
        return False
    n = min(room, ASKS_AT_ONCE) if now.kept["asks"] else 1
    first = now.kept.get("first_name")
    messages = prompts.asks(now.kept, now.rounds, n, clashes, name=first == now.name)
    got = _read(
        daemon, space_id, call, "asks", messages,
        lambda answer: reading.asks(answer, design, now.basis.rev, clashes),
    )  # fmt: skip
    if not daemon.lab.on(space_id, call):
        return False
    told |= set(clashes)
    added = session.ready(
        daemon, space_id, got.asks[:room], now.basis.rev, undone=now.basis.undone, name=got.name
    )
    stands = session.stand(daemon, space_id)
    if added or stands.basis.rev != now.basis.rev:
        return True
    if not stands.kept["asks"]:
        _failed(daemon, space_id, "asks", _could_not("asks"))
    return False


# --- drafting ahead --------------------------------------------------------------------------------------


def _owed(daemon: Daemon, kept: Kept) -> list[str]:
    """The areas she drafts for now: those the person touched since she last did, and those she never
    drafted for. None while it is off, or while as many drafts wait as the person lets wait."""
    params, design = daemon.usage.params, kept["design"]
    if not params.on("lab_ahead"):
        return []
    most = int(params.number("lab_drafts_max"))
    if most and sum(p["state"] == "draft" for p in design["points"].values()) >= most:
        return []
    been, owed = set(kept.get("drafted", [])), kept.get("owed", {})
    return [k for k, a in design["areas"].items() if alive(a) and (k in owed or k not in been)]


def _drafts(daemon: Daemon, space_id: str, call: Call, told: set[str]) -> bool:
    now = session.stand(daemon, space_id)
    design = now.kept["design"]
    areas = _owed(daemon, now.kept)
    if not areas or _held(daemon, space_id, "drafts"):
        return False
    if daemon.lab.about(call, design["areas"][areas[0]]["name"] if len(areas) == 1 else None):
        session.tell(daemon, space_id)
    got = _read(
        daemon, space_id, call, "drafts", prompts.drafts(now.kept, now.rounds, areas),
        lambda answer: reading.drafts(answer, design, now.basis.rev),
    )  # fmt: skip
    if not daemon.lab.on(space_id, call):
        return False
    if not got.usable:
        _failed(daemon, space_id, "drafts", _could_not("drafts"))
        return False
    if got.changes or got.ideas:
        rev, undone = now.basis
        session.add(daemon, space_id, "draft", got.changes, got.ideas, basis_rev=rev, undone=undone)
    session.drafted(daemon, space_id, areas, now.basis)
    return True
