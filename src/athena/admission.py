"""Project admission (ADR 0060): the one check every door that starts work in a project passes.

A project that is not there (erased, or never was) is refused `unknown_ref`; a closed one is refused
`space_closed`, naming what was refused. Core is always open. Reading what a project keeps, exporting
it, correcting it and erasing it never come here: they stay open on a closed project.

The doors: a turn (`turn.validate`), a signed card (`turn.execute`), a twin's mission, a routine run,
an agent connecting and an outside host's lease check the phase on their own (ADR 0049). The doors
added here: every MCP tool call, checked again at dispatch with its lease; a twin's rehearsal, its
going live and every model call its routes make; and a report's composition, asked for or triggered
by a change in its records.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.mcp import Lease

GONE = "that project is not there"
LEASE_ENDED = "this lease has ended"


def admit(daemon: Daemon, space_id: str, doing: str) -> None:
    """Raises ApiError("unknown_ref") when the project is not there, ApiError("space_closed") naming
    `doing` (what is refused, in plain words) when it is closed. Answers nothing when it may work."""
    if not daemon.spaces.exists(space_id):
        raise ApiError("unknown_ref", GONE)
    daemon.spaces.ensure_open(space_id, doing)


def admitted(daemon: Daemon, space_id: str) -> bool:
    """Whether work may start in the project now (`admit` without the reason)."""
    try:
        admit(daemon, space_id, "nothing starts in it")
    except ApiError:
        return False
    return True


def tool_refusal(daemon: Daemon, lease: Lease) -> str | None:
    """Why a tool call through `lease` may not run now, in plain words; None when it may. Asked at
    dispatch, after the request was read: a lease revoked, ended or dropped by a close or an erase
    since the door checked it is refused, and so is a project closed or erased in that time."""
    if daemon.mcp.get(lease.token) is not lease:
        return LEASE_ENDED
    try:
        admit(daemon, lease.space_id, "no tool runs in it")
    except ApiError as e:
        return e.reason
    return None
