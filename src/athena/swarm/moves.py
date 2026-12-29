"""What starts now: a rule over the state, and nothing else (docs/concepts/swarms, rules 4 and 6)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from athena.contracts import SwarmLimits, SwarmPiece, SwarmUsed
from athena.swarm import areas

#: This computer, among the devices.
HERE = ""


@dataclass(frozen=True)
class State:
    pieces: Sequence[SwarmPiece]
    limits: SwarmLimits
    used: SwarmUsed
    free: Mapping[str, int]  # places for one agent more, by device; "" is this computer
    share: int  # the tokens set aside for one try


@dataclass(frozen=True)
class Move:
    """These agents start on this piece, one on each device named."""

    piece: str
    devices: tuple[str, ...]


@dataclass(frozen=True)
class Moves:
    now: tuple[Move, ...]
    held: str = ""  # what keeps the next one: `tokens_max`, `minutes_max`, `tries_max` or `room`


def next_moves(state: State) -> Moves:
    """The pieces that can start now, in the plan's order. One whose turn it is and that has no place keeps
    those after it waiting too, so that a piece for several agents is not passed by for ever."""
    joined = {p["id"] for p in state.pieces if p["status"] == "joined"}
    at_work = [p["area"] for p in state.pieces if p["status"] in ("working", "judging")]
    free = {device: n for device, n in state.free.items() if n > 0}
    tries, tokens = state.used["tries"], state.used["tokens"] + state.used["held"]
    out: list[Move] = []
    for p in state.pieces:
        if p["status"] != "waiting" or not joined.issuperset(p["after"]):
            continue
        if any(areas.overlap(p["area"], area) for area in at_work):
            continue
        if state.used["minutes"] >= state.limits["minutes_max"]:
            return Moves(tuple(out), "minutes_max")
        left = min(p["attempts"], state.limits["tries_max"] - tries)
        if left < 1:
            return Moves(tuple(out), "tries_max")
        left = min(left, (state.limits["tokens_max"] - tokens) // max(1, state.share))
        if left < 1:
            return Moves(tuple(out), "tokens_max")
        devices: list[str] = []
        while len(devices) < left and free:
            device = HERE if HERE in free else max(free, key=lambda d: (free[d], d))
            devices.append(device)
            free[device] -= 1
            if not free[device]:
                del free[device]
        if len(devices) < left and (at_work or not devices):  # alone, it takes the places there are
            return Moves(tuple(out), "room")
        out.append(Move(p["id"], tuple(devices)))
        at_work.append(p["area"])
        tries, tokens = tries + len(devices), tokens + len(devices) * state.share
    return Moves(tuple(out))
