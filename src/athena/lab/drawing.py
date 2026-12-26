"""The pictures of a design (ADR NEXT-a): one for each kept area, and one for each look a question offers.

They are drawn one at a time and only while she is on nothing else for this lab, since a picture takes half a
minute and no answer waits for it. A picture is kept beside the design (`lab/pictured.py`): it makes no round,
a step back loses none, and it is exported and erased with the project's files. One that fails is no trouble
of the person's: it is tried again the next time she draws, three times in all, and a generator that fails
every time says so in `Lab.tools`.

An area opened while nothing could draw, or by a call that forgot it, has no scene. Once nothing else is to be
drawn, one small call to the project's engine says what such pictures show (`unsaid`): it is she who prepares
it, so the plan and the budget hold it back, and an area it brings none for is tried like a picture."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from athena import pictures
from athena.engine import EngineError
from athena.engine.cli import call_limits
from athena.lab import calls, pictured, prompts, reading, session, tools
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


def _can(daemon: Daemon, kept: Kept) -> bool:
    """Whether anything is drawn for this design now. A plan that ran low is asked again each time."""
    if tools.no_pictures(daemon, kept) is None:
        return True
    waits = tools.drawer(daemon).waits
    return waits is not None and not tools.drawing_waits(daemon) and tools.no_pictures(daemon, kept) is None


def due(daemon: Daemon, space_id: str, kept: Kept, skip: set[Any]) -> Scene | None:
    """The next picture to draw: not one that failed a moment ago (`skip`), nor one tried often enough."""
    for scene in pictured.to_draw(kept) if _can(daemon, kept) else ():
        if scene not in skip and not daemon.lab.worn(space_id, scene.draw, scene.look):
            return scene
    return None


def unsaid(daemon: Daemon, space_id: str, kept: Kept, skip: set[Any]) -> list[str]:
    """The kept areas nobody said a scene for, as many as one call is asked for: none she just got nothing
    for (`skip`), nor one asked for often enough."""
    areas = kept["design"]["areas"]
    bare = [k for k in pictured.bare(kept) if areas[k]["state"] == "kept" and k not in skip]
    asked = [k for k in bare if not daemon.lab.worn(space_id, "scene", k)]
    return asked[: prompts.SCENES_ASKED] if _can(daemon, kept) else []


def step(daemon: Daemon, space_id: str, call: Call, told: set[Any]) -> bool:
    """One picture, or what some are to show. `told`: the scenes that failed since she began, and the areas
    that got none."""
    desk = daemon.lab
    if desk.give_way(space_id, call):
        return False
    kept = session.stand(daemon, space_id).kept
    scene = due(daemon, space_id, kept, told)
    bare = unsaid(daemon, space_id, kept, told) if scene is None else []
    if not (scene or bare) or tools.drawing_waits(daemon):
        return False
    if scene is None:
        return not calls.held(daemon, space_id) and _say(daemon, space_id, call, told, kept, bare)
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


def _say(daemon: Daemon, space_id: str, call: Call, told: set[Any], kept: Kept, areas: list[str]) -> bool:
    """What the pictures of these areas show, said in one call."""
    desk, design = daemon.lab, kept["design"]
    if desk.about(call, design["areas"][areas[0]]["name"] if len(areas) == 1 else None):
        session.tell(daemon, space_id)
    scenes: dict[str, str] = {}
    try:
        got = calls.read(
            daemon, space_id, call, "picture", prompts.scenes(kept, areas),
            lambda answer: reading.scenes(answer, design), tag="lab-scenes",
        )  # fmt: skip
        scenes = {k: v for k, v in got.scenes.items() if k in areas}
    except EngineError as e:
        if desk.on(space_id, call):
            log.info("lab: nothing was said for %d pictures: %s", len(areas), e)
    if not desk.on(space_id, call):  # it was stopped, and that is no failure
        return False
    session.scenes(daemon, space_id, scenes)
    for area in (a for a in areas if a not in scenes):
        told.add(area)
        desk.tried(space_id, "scene", area)
    return True
