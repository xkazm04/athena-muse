"""Why setting up the person's devices came to a stop (`athena.peer.setup`), for `GET /devices`."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "devices.setup.not_installed": (
        "Tailscale was to be installed, and after {n} minute it is not here. Windows may have asked "
        "something nobody answered, or the download did not come through. Try that step again.",
        "Tailscale was to be installed, and after {n} minutes it is not here. Windows may have asked "
        "something nobody answered, or the download did not come through. Try that step again.",
    ),
    "devices.setup.not_signed_in": (
        "The sign-in to Tailscale was started, and after {n} minute this computer is not signed in. Its "
        "page in the browser may still wait for you. If it is gone, try that step again.",
        "The sign-in to Tailscale was started, and after {n} minutes this computer is not signed in. Its "
        "page in the browser may still wait for you. If it is gone, try that step again.",
    ),
}
