"""One project, whole: its rows, the leases other agents have on it, and the folder its runs worked in. What
the window does on "Erase", and what takes back many projects at once."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import CORE, SpaceErased

if TYPE_CHECKING:
    from athena.app import Daemon


def erase(daemon: Daemon, space_id: str) -> SpaceErased:
    runs = daemon.runs.held(space_id)  # read before the rows go
    swarms = daemon.swarms.held(space_id)
    was_active = daemon.settings.active_space() == space_id
    erased = daemon.spaces.erase(space_id)
    daemon.agents.forget_space(space_id)  # every lease on it ends with it (ADR 0060)
    daemon.helping.close_space(space_id)  # before its folder is settled
    daemon.swarms.forget_space(swarms)
    daemon.runs.forget_space(space_id, runs)
    if "left" in erased and not daemon.spaces.settle(space_id):
        del erased["left"]  # only the runs' folder was waiting
    daemon.events.publish({"type": "space_changed", "space_id": space_id, "erased": True})
    if was_active:
        daemon.events.publish({"type": "active_space", "space_id": CORE})
    return erased
