"""One model call of a lab, whatever it is for (ADR NEXT-a): the engine, whether it may run now, the answer
read and asked for once more, and what is kept when it did not work."""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from athena import admission
from athena import engine as engine_mod
from athena.codes import Said, said, sentence
from athena.contracts import LabDoingWhat, LabHeld, LabTrouble
from athena.drafts.author import call_model, keep_failed
from athena.engine import Engine, EngineError
from athena.engine.cli import CLI_TIMEOUT_S, CallLimits, call_limits
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.lab import prompts, session
from athena.lab.desk import Call
from athena.lab.reading import Read

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

Messages = list[dict[str, Any]]


def engine_for(daemon: Daemon, space_id: str) -> Engine:
    return engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)


def limits(call: Call) -> CallLimits:
    """What ends a tool's work or a model's early: the clock every program has here, and the person's Stop."""
    return CallLimits(CLI_TIMEOUT_S, call.cancel)


def held(daemon: Daemon, space_id: str) -> bool:
    """Whether nothing is prepared ahead now, since the plan or the budget is nearly used up
    (`usage/acting.py`): asked before every call, and kept with its reason, which goes once there is room. No
    failure. What the person says themselves is read all the same."""
    try:
        runs = engine_mod.would_run(daemon, KeyStore(daemon.data_dir), space_id)
    except EngineError:  # the call says it better
        return False
    hold = daemon.usage.acting.hold(daemon, *runs)
    why: LabHeld | None = None
    if hold is not None:
        budget = hold["reason"] == "budget_reached"
        words = said("lab.held.budget") if budget else said("lab.held.plan")
        why = {"reason": words.text, "reason_code": words.code}
    session.held(daemon, space_id, why)
    return why is not None


def failed(daemon: Daemon, space_id: str, what: LabDoingWhat, why: Said | EngineError) -> None:
    """Kept with the lab until the person moves on or it is tried again. A question that did not come is
    said before anything else that did not: the person waits for that one. An engine's own reason has its code
    where the registry knows the sentence."""
    if isinstance(why, Said):
        trouble: LabTrouble = {"what": what, "reason": why.text, "reason_code": why.code}
    else:
        trouble = {"what": what, "reason": why.reason}
        if (code := getattr(why, "code", None) or sentence(why.reason)) is not None:
            trouble["reason_code"] = code
    try:
        had = session.stand(daemon, space_id).kept.get("trouble")
        if had is None or had["what"] == what or what == "asks":
            session.trouble(daemon, space_id, trouble)
    except ApiError:  # erased meanwhile
        return
    session.tell(daemon, space_id)


def read(
    daemon: Daemon,
    space_id: str,
    call: Call,
    what: LabDoingWhat,
    messages: Messages,
    reader: Callable[[str], Read],
    *,
    tag: str = "",
) -> Read:
    """One model call read, and once more with what was wrong when it could not be used. What the person said
    is asked again also when a part of it fitted nowhere: her reply speaks of all of it. `tag`: what the
    ledger and the log call it, when it is not the one call of its kind."""
    engine = engine_for(daemon, space_id)
    tag = tag or f"lab-{what}"
    with call_limits(limits(call)):
        answer = call_model(daemon, engine, space_id, messages, "design", tag)
        got = reader(answer)
        _note(space_id, tag, got, False)
        if got.usable and not got.short:
            return got
        _keep(daemon, space_id, answer)
        if not got.problems:
            return got
        second = call_model(
            daemon, engine, space_id, prompts.repair(messages, answer, got.problems), "design", tag
        )
        again = reader(second)
        _note(space_id, tag, again, True)
    if not again.usable:
        _keep(daemon, space_id, second)
        return got
    better = (again.short, again.left_out) <= (got.short, got.left_out)
    return again if better or not got.usable else got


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
