"""One model call of a making (ADR 0192): read, asked for once more with what was wrong, and kept when it
could not be used."""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from athena import admission
from athena import engine as engine_mod
from athena.calls import call_model, keep_failed
from athena.engine.cli import CallLimits, call_limits
from athena.keys import KeyStore
from athena.makings import prompts
from athena.makings.desk import Work
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

FOLDER = "making"  # under spaces/<id>/: answers that could not be used, and her earlier versions


def limits(daemon: Daemon, work: Work) -> CallLimits:
    """What ends a call early: the person's own limit for an answer, and their Stop."""
    seconds = Params(daemon.settings).number("answer_max_s")
    return CallLimits(seconds, cancel=work.cancel, named=True)


def read[T](
    daemon: Daemon,
    space_id: str,
    work: Work,
    tag: str,
    messages: list[dict[str, Any]],
    reader: Callable[[str], T | str],
) -> T | None:
    """What the model answered as `reader` takes it, which says in a text what is wrong. None when the second
    answer cannot be used either. EngineError when there is none."""
    engine = engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)
    asked = messages
    with call_limits(limits(daemon, work)):
        for _ in range(2):
            answer = call_model(daemon, engine, space_id, asked, "design", tag)
            got = reader(answer)
            if not isinstance(got, str):
                return got
            log.info("%s for %s could not be used: %s", tag, space_id, got)
            if daemon.data_dir is not None and admission.admitted(daemon, space_id):
                keep_failed(daemon.data_dir / "spaces" / space_id / FOLDER, answer)
            asked = prompts.repair(messages, answer, got)
    return None
