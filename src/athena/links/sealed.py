"""Where a connected app's token rests: the operating system's seal (`connectors/seal.py`), one entry per
link under `<data>/links/sealed`. The daemon writes it when the link is made and destroys it when the link
ends; only the bridge the app starts ever reads it. It is never in the database (which holds the token's
SHA-256), the config, a log, an argument or an answer.

The ticked tools rest beside the token, so the bridge can still list them while Athena is closed. They
decide nothing: the daemon checks its own row on every call.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from athena.connectors.seal import MemorySeal, SealPort, select_seal

LINK_ID = re.compile(r"lnk_[0-9a-f]{12}\Z")


@dataclass(frozen=True, repr=False)
class Sealed:
    """A link's token and the tools it was given. It has no repr, so the token is in no traceback."""

    token: str
    tools: tuple[str, ...]


def seal_for(data_dir: Path | None) -> SealPort:
    """The seal links rest in; in memory with no data folder. Raises SealUnavailable."""
    return MemorySeal() if data_dir is None else select_seal(data_dir / "links" / "sealed")


def _name(link_id: str) -> str:
    return f"link.{link_id}"


def put(seal: SealPort, link_id: str, kept: Sealed) -> None:
    seal.seal(_name(link_id), json.dumps({"token": kept.token, "tools": list(kept.tools)}))


def get(seal: SealPort, link_id: str) -> Sealed | None:
    """The link's entry; None when there is none (it was revoked or declined) or it does not read."""
    raw = seal.unseal(_name(link_id))
    if raw is None:
        return None
    try:
        data = json.loads(raw)
        return Sealed(str(data["token"]), tuple(str(t) for t in data["tools"]))
    except (ValueError, KeyError, TypeError):
        return None


def drop(seal: SealPort, link_id: str) -> None:
    seal.destroy(_name(link_id))
