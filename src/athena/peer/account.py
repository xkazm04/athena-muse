"""Whose computer is asking: the private network's own answer, never the caller's word (ADR NEXT-ca).

A knock comes without a code, so what stands in for the code is the account: ``tailscale whois`` says which
account the computer behind a socket's address is signed in with, and only this computer's own account may
knock. A computer someone shared in, a tagged one, an answer that did not come or came late: all are "no".
"""

from __future__ import annotations

from collections.abc import Callable

__all__ = ["SameAccount", "nobody", "same_account"]

#: Is the computer behind this overlay address signed in with this computer's own account?
SameAccount = Callable[[str], bool]


def nobody(address: str) -> bool:
    """A host nothing was wired to admits no knock."""
    return False


def same_account(address: str) -> bool:
    raise NotImplementedError("WP1")
