"""The pictures of a design (ADR NEXT-a): one for each kept area, and one for each look a question offers.

They are drawn one at a time and only while she is on nothing else for this lab, since a picture takes half a
minute and no answer waits for it. A picture is kept beside the design (`lab/pictured.py`): it makes no round,
a step back loses none, and it is exported and erased with the project's files. One that fails is no trouble
of the person's: it is tried again the next time she draws, three times in all, and a generator that fails
every time says so in `Lab.tools`."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from athena import pictures
from athena.engine.cli import call_limits
from athena.lab import calls, pictured, session, tools
from athena.lab.desk import Call
from athena.lab.pictured import Scene
from athena.lab.store import Kept

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: Said with every scene, whatever draws it.
RULES = (
    "Nothing is written in it: no letters, no numbers, no signs. "
    "No real person, no known character, no brand."
)


def prompt(scene: Scene) -> str:
    draw, look = scene.draw.rstrip(" ."), scene.look.rstrip(" .")
    return f"{draw}. How it looks: {look}. {RULES}"


def due(daemon: Daemon, space_id: str, kept: Kept, skip: set[Any]) -> Scene | None:
    """The next picture to draw: not one that failed a moment ago (`skip`), nor one tried often enough."""
    if tools.no_pictures(daemon, kept) is not None:
        waits = tools.drawer(daemon).waits  # a plan that ran low is asked again each time
        if waits is None or tools.drawing_waits(daemon) or tools.no_pictures(daemon, kept) is not None:
            return None
    for scene in pictured.to_draw(kept):
        if scene not in skip and not daemon.lab.worn(space_id, scene.draw, scene.look):
            return scene
    return None


def step(daemon: Daemon, space_id: str, call: Call, told: set[Any]) -> bool:
    """One picture. `told`: the scenes that failed since she began."""
    desk = daemon.lab
    if desk.give_way(space_id, call):
        return False
    scene = due(daemon, space_id, session.stand(daemon, space_id).kept, told)
    if scene is None or tools.drawing_waits(daemon):
        return False
    if desk.about(call, scene.about):
        session.tell(daemon, space_id)
    tool = tools.drawer(daemon)
    try:
        with call_limits(calls.limits(call)):
            picture = pictures.draw_one(daemon, space_id, prompt(scene), alt=scene.draw, surface="design")
    except pictures.CannotDraw as e:
        if not desk.on(space_id, call):  # it was stopped, and that is no failure
            return False
        log.info("lab: a picture was not drawn: %s", e)
        told.add(scene)
        desk.tried(space_id, scene.draw, scene.look)
        tool.failed(e.said, stands=e.stands)
        return True
    tool.worked()
    with session.noting(daemon, space_id) as kept:
        row = {"draw": scene.draw, "look": scene.look, "area": scene.area, "picture": picture}
        kept["pictures"] = [*kept.get("pictures", []), row]
        kept["drawn"] = kept.get("drawn", 0) + 1
    session.tell(daemon, space_id)
    return desk.on(space_id, call)
