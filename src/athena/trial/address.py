"""Where our service for the free trial is. Both stand empty until they exist; while the first one does, no
list, setting, card or route of Athena offers a trial.

For development a variable points at a stand-in on this computer. One that names another computer is not
read, so no shell can lead an installed Athena, and the words of its person, to a service that is not ours."""

from __future__ import annotations

import logging
import os
from urllib.parse import urlsplit

log = logging.getLogger(__name__)

#: The gateway's address, `https://<host>`: calls and what is left. The one line to fill in when it exists.
GATEWAY = ""
#: The page of our site where a person signs in and is handed a one-time code. Without it only a typed code
#: works.
PAGE = ""
GATEWAY_ENV = "ATHENA_TRIAL_URL"
PAGE_ENV = "ATHENA_TRIAL_PAGE"


def _here(raw: str, name: str) -> str:
    """What the variable `name` says, when it stays on this computer; else ""."""
    from athena.engine.manifest import is_loopback  # it reads this module's hosts

    said = raw.strip().rstrip("/")
    if not said:
        return ""
    try:
        parts = urlsplit(said)
        fits = parts.scheme == "http" and is_loopback(parts.hostname or "")
    except ValueError:
        fits = False
    if not fits:
        log.warning("%s does not point at this computer, so it is not used", name)
    return said if fits else ""


def gateway() -> str:
    """The gateway's address, "" while there is none."""
    return _here(os.environ.get(GATEWAY_ENV, ""), GATEWAY_ENV) or GATEWAY


def page() -> str:
    return _here(os.environ.get(PAGE_ENV, ""), PAGE_ENV) or PAGE


def offered() -> bool:
    """Whether there is a trial at all in this version."""
    return bool(gateway())


def hosts() -> tuple[str, ...]:
    """The only host the engine may call beside this computer; none while there is no address."""
    host = urlsplit(GATEWAY).hostname
    return (host,) if host else ()
