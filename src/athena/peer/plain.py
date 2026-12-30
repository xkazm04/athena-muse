"""Connecting two computers in the words a person reads, and which computer a person means by a name. Shared
by the command line (``peer/cli.py``) and the tools of a connected app (``links/tools.py``), so both say the
same. The desktop has words of its own, in two languages.
"""

from __future__ import annotations

import ipaddress
import unicodedata
from collections.abc import Iterable, Mapping
from datetime import datetime
from typing import Any

from athena.peer.connect import NOT_COMPUTERS

__all__ = ["CHECKS", "Unclear", "address_of", "check_line", "computer_of", "others", "shown", "standing"]

#: What each line of the check is about.
CHECKS: dict[str, str] = {
    "hello_out": "This computer reaches {name}",
    "hello_back": "{name} reaches this computer",
    "build": "Both have the same Athena",
    "memory": "What one remembers, the other does too",
    "message": "Athena on {name} answers a message",
    "apps": "Apps {name} offers",
    "work": "{name} works on your projects",
}
_WENT = {"works": "works", "failed": "does not work", "not_ready": "not ready"}


class Unclear(Exception):
    """No computer goes by that name, or more than one does. The text says which there are."""


def shown(name: object) -> str:
    """Another computer's name for itself, as one line with nothing in it that cannot be seen."""
    kept = "".join(c if unicodedata.category(c)[0] != "C" else " " for c in str(name))
    return " ".join(kept.split()) or "a computer"


def others(peers: object) -> list[dict[str, Any]]:
    """The computers in the answer of ``GET /devices/overlay``: ``{name, address, online}``."""
    return [
        {"name": shown(p["name"]), "address": str(p["ip"]), "online": p.get("online") is True}
        for p in (peers if isinstance(peers, list) else [])
        if isinstance(p, dict) and p.get("name") and p.get("ip")
        if str(p.get("os") or "").lower() not in NOT_COMPUTERS
    ]


def _listed(names: Iterable[str]) -> str:
    return ", ".join(names)


def address_of(said: str, found: list[dict[str, Any]]) -> str:
    """The address of the computer a person names, among :func:`others`; an address stays what it is."""
    try:
        return str(ipaddress.ip_address(said))
    except ValueError:
        pass
    same = [c for c in found if c["name"].casefold() == said.casefold()]
    if len(same) == 1:
        return str(same[0]["address"])
    if same:
        raise Unclear(
            f"More than one computer is called {shown(said)}: {_listed(c['address'] for c in same)}"
        )
    if not found:
        raise Unclear("There is no other computer of yours on the private network")
    raise Unclear(f"No computer is called {shown(said)}. There are: {_listed(c['name'] for c in found)}")


def computer_of(said: str | None, rows: Iterable[Mapping[str, Any]]) -> Mapping[str, Any]:
    """The connected computer a person means, among the ``peers`` of ``GET /devices``; with none said, the
    only one."""
    found = [r for r in rows if r.get("kind") == "pc"]
    if not found:
        raise Unclear("No other computer is connected yet")
    same = (
        found
        if said is None
        else [r for r in found if said == r["peer_id"] or shown(r["name"]).casefold() == said.casefold()]
    )
    if len(same) == 1:
        return same[0]
    if said is not None and not same:
        names = _listed(shown(r["name"]) for r in found)
        raise Unclear(f"No connected computer is called {shown(said)}. Connected: {names}")
    named = _listed(f"{shown(r['name'])} ({r['peer_id']})" for r in same)
    raise Unclear(f"Say which computer you mean: {named}")


def _until(stamp: object) -> str:
    try:
        return f" until {datetime.fromisoformat(str(stamp)).astimezone():%H:%M}"
    except ValueError:
        return ""


def standing(connect: Mapping[str, Any]) -> str:
    """Where connecting stands, and what the person has to do next."""
    name, state = shown(connect.get("name")), connect.get("state")
    if state == "asking":
        until = _until(connect.get("expires_at"))
        return f"{name} has not answered yet. Open Athena there. This computer keeps asking{until}."
    if state == "wire_mismatch":
        if connect.get("older") == "here":
            return f"Athena on this computer is older than on {name}. Update it here, then connect again."
        return f"Athena on {name} is older than on this computer. Update it there, then connect again."
    return {
        "waiting_there": f"{name} shows the request now. Approve it there, in Athena's window.",
        "waiting_here": f"{name} said yes. Approve it here too, in Athena's window on this computer.",
        "connected": f"Connected with {name}.",
        "declined": f"The request was declined on {name}.",
        "expired": f"Nobody approved it in time on {name}. Connect again when you are ready.",
    }.get(str(state), f"Connecting with {name} stands at a step this version does not know.")


def check_line(line: Mapping[str, Any], name: str) -> str:
    """One line of the check: what it is about, how it went, and why."""
    about = CHECKS.get(str(line["what"]), str(line["what"])).format(name=shown(name))
    why = f". {line['reason']}" if line.get("reason") else ""
    return f"{about}: {_WENT.get(str(line['state']), str(line['state']))}{why}"
