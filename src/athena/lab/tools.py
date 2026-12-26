"""What a design may use beside the model that thinks: who looks things up and who draws (ADR NEXT-a).

Each is there or says why not, in words and with what changes it; one that is missing is never the same as
one that found nothing. Whether a tool can work is asked of this computer alone, so a lab can be read at any
moment; that it did not work when it was tried is remembered on the desk (`lab/desk.py`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena import engine as engine_mod
from athena import pictures, web
from athena.codes import Said, said, sentence
from athena.contracts import EngineId, LabTool, LabToolName, LabTools
from athena.engine import DEFAULT_MODELS, EngineError
from athena.keys import KeyStore
from athena.lab.desk import Tool
from athena.lab.prompts import Have
from athena.lab.store import Kept

if TYPE_CHECKING:
    from athena.app import Daemon


def wire(daemon: Daemon, space_id: str, kept: Kept) -> LabTools:
    return {
        "pictures": _shown(no_pictures(daemon, kept)),
        "search": _shown(no_search(daemon, space_id)),
    }


def _shown(why: Said | None) -> LabTool:
    return {"on": True} if why is None else {"on": False, "why": why.text, "why_code": why.code}


# --- drawing ---------------------------------------------------------------------------------------------


def drawer(daemon: Daemon) -> Tool:
    return daemon.lab.tool(f"pictures:{pictures.generator(daemon)}")


def _pictures_max(daemon: Daemon) -> int:
    """How many pictures one design may have; 0 when none are wanted."""
    params = daemon.usage.params
    return int(params.number("lab_pictures_max")) if params.on("lab_pictures") else 0


def no_pictures(daemon: Daemon, kept: Kept) -> Said | None:
    """Why nothing is drawn for this design now; None when it can be."""
    most = _pictures_max(daemon)
    if not most:
        return said("lab.pictures.off")
    if (why := pictures.why_none(daemon)) is not None:
        return why
    if daemon.data_dir is None:
        return said("pictures.nowhere")
    if kept.get("drawn", 0) >= most:
        return said("lab.pictures.full", n=most)
    return drawer(daemon).off


def drawing_waits(daemon: Daemon) -> bool:
    """Whether the plan that draws is nearly used up: asked before every picture, and told in `wire`."""
    tool = drawer(daemon)
    tool.waits = said("lab.pictures.held") if _plan_waits(daemon, pictures.generator(daemon)) else None
    return tool.waits is not None


# --- looking things up -----------------------------------------------------------------------------------


def _own(daemon: Daemon, space_id: str) -> EngineId:
    return engine_mod.would_run(daemon, KeyStore(daemon.data_dir), space_id)[0]


def searcher(daemon: Daemon, own: EngineId) -> Tool:
    return daemon.lab.tool(f"search:{web.who_searches(daemon, own)}")


def no_search(daemon: Daemon, space_id: str) -> Said | None:
    """Why nothing is looked up for a design now; None when it can be."""
    if not int(daemon.usage.params.number("lab_lookups_max")):
        return said("lab.search.off")
    try:
        own = _own(daemon, space_id)
    except EngineError as e:
        return said("search.failed", why=sentence(e.reason) or e.reason)
    return web.no_search(daemon, own) or searcher(daemon, own).off


def searching_waits(daemon: Daemon, space_id: str) -> bool:
    """Whether the plan that searches is nearly used up. Only what she looks up of her own accord waits."""
    try:
        return _plan_waits(daemon, web.who_searches(daemon, _own(daemon, space_id)))
    except EngineError:  # the call says it better
        return False


def _plan_waits(daemon: Daemon, name: str) -> bool:
    engine_id = engine_mod.known(name)
    if engine_id is None:
        return False
    return daemon.usage.acting.hold(daemon, engine_id, DEFAULT_MODELS[engine_id]) is not None


# --- what a call is told ---------------------------------------------------------------------------------


def have(daemon: Daemon, space_id: str, name: str, kept: Kept) -> Have:
    """What the next call may ask of her tools. `name`: the project's."""
    no = no_search(daemon, space_id)
    return Have(
        draws=no_pictures(daemon, kept) is None,
        lookups=0 if no is not None else int(daemon.usage.params.number("lab_lookups_max")),
        no_search="" if no is None else no.text,
        missing=missing(daemon, space_id, kept),
        name=name,
    )


def missing(daemon: Daemon, space_id: str, kept: Kept) -> tuple[LabToolName, ...]:
    """The tools the person could connect and has not switched off, each while she has not asked about it
    in this design."""
    if daemon.settings.local_only():
        return ()
    params, asked = daemon.usage.params, kept.get("offered", [])
    out: list[LabToolName] = []
    wanted = bool(_pictures_max(daemon)) and params.on("pictures_generate")
    if wanted and "pictures" not in asked and pictures.why_none(daemon) is not None:
        out.append("pictures")
    if params.number("lab_lookups_max") and web.reading_on(daemon) and "search" not in asked:
        try:
            if web.no_search(daemon, _own(daemon, space_id)) is not None:
                out.append("search")
        except EngineError:  # nothing runs here yet, and that is said elsewhere
            pass
    return tuple(out)
