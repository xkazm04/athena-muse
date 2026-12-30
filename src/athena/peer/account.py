"""Whose computer is asking: the private network's own answer, never the caller's word (ADR 0201).

A knock comes without a code, so what stands in for the code is the account: ``tailscale whois`` says which
account the computer behind a socket's address is signed in with, and only this computer's own account may
knock. A computer someone shared in, a tagged one, an answer that did not come or came late: all are "no".

A yes is kept for :data:`YES_TTL_S`, a no never. The client is a program, so it is asked for one caller at a
time: who still waits after :data:`TURN_S` is told no, and a flood starts no crowd of programs.
"""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable
from typing import Any

from athena.peer import overlay
from athena.peer.classify import peer_class

__all__ = ["TURN_S", "YES_TTL_S", "SameAccount", "nobody", "same_account"]

#: Is the computer behind this overlay address signed in with this computer's own account?
SameAccount = Callable[[str], bool]

YES_TTL_S = 30.0
TURN_S = 1.0

_turn = threading.Lock()
_yes: dict[str, float] = {}  # address -> when that yes is too old; read and written in `_turn`


def nobody(address: str) -> bool:
    """A host nothing was wired to admits no knock."""
    return False


def same_account(address: str) -> bool:
    if peer_class(address) != "overlay":  # loopback above all: there is nobody to ask about it
        return False
    if not _turn.acquire(timeout=TURN_S):
        return False
    try:
        now = time.monotonic()
        for old in [known for known, until in _yes.items() if until <= now]:
            del _yes[old]
        if address in _yes:
            return True
        if not _ask(address):
            return False
        _yes[address] = time.monotonic() + YES_TTL_S
        return True
    finally:
        _turn.release()


def _ask(address: str) -> bool:
    binary = overlay._find_tailscale()
    if binary is None:
        return False
    mine = overlay.parse_status(overlay._run([binary, "status", "--json"]) or "")
    if not mine.logged_in or mine.user is None:
        return False
    # an address nobody has exits 1 and prints no JSON
    asked = _object(overlay._run([binary, "whois", "--json", address]))
    node, profile = asked.get("Node"), asked.get("UserProfile")
    if not isinstance(node, dict) or not isinstance(profile, dict) or node.get("Tags"):
        return False
    return overlay.user_id(profile.get("ID")) == mine.user


def _object(text: str | None) -> dict[str, Any]:
    try:
        data = json.loads(text or "")
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}
