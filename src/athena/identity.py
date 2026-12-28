"""Which Athena this is. The desktop shell hands its app identifier to the service (`ATHENA_IDENTITY`): a
development copy is `ai.athena.meta`, an installed one `ai.athena.desktop` (ADR NEXT-wpa). What Athena keeps
outside her data folder is named by it, so the two on one computer never touch each other's."""

from __future__ import annotations

import os

ENV = "ATHENA_IDENTITY"
#: The one that came first: a service run by hand is it too, and its names stay as they were.
DEVELOPMENT = "ai.athena.meta"


def current() -> str:
    return os.environ.get(ENV, "").strip() or DEVELOPMENT
