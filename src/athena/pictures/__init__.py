"""Pictures for a decision (COMPOSITION.md 2, 4; the owner, 23 Dec): a specific supplier's own pictures,
read from its website, and realistic generated pictures for a general choice (a cake's size and type), by
situation. Every picture says where it came from: the page's address, or generated with what it was asked
to draw. Each is kept under its space and served by GET /spaces/{id}/pictures/{picture_id}.

A stub with its final signatures until the detail package fills it: nothing is read or generated and no
picture is kept, so every caller gets none. The detail package owns this module; panel and overview call it.
"""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING

from starlette.routing import BaseRoute

from athena.contracts import PictureRef

if TYPE_CHECKING:
    from athena.app import Daemon


def from_site(daemon: Daemon, space_id: str, url: str, *, limit: int) -> list[PictureRef]:
    """At most `limit` of the pictures on a site's page, read through `web.read` (so robots.txt and
    `pages_read_max` hold), each kept and labelled with the page's address. None while `read_sites` or
    `pictures_site` is off."""
    return []


def generate(daemon: Daemon, space_id: str, prompt: str, *, n: int) -> list[PictureRef]:
    """At most `n` realistic pictures for a general choice, drawn by the provider `pictures_generator`
    names (its key from `athena.keys`, OpenAI images first), each kept and labelled generated with its
    prompt; none, with a code, when no provider is available (the default: `none`). At most
    `pictures_generated_max` for one item; none while `pictures_generate` is off. Tests use a scripted
    provider that writes a small labelled picture."""
    return []


def path_of(daemon: Daemon, space_id: str, picture_id: str) -> Path | None:
    """Where a kept picture of this space is on disk; None when it is not one of its pictures."""
    return None


def routes(daemon: Daemon) -> list[BaseRoute]:
    """GET /spaces/{id}/pictures/{picture_id}: its bytes with their media type. Planned
    (`routes_planned`) until served here."""
    return []
