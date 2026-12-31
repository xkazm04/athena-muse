"""Group `renewal`: Athena brings herself up to date (ADR 0212, ADR 0230)."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

#: `cannot`: this copy of her is not one she can renew (`reason`). `current`: nothing newer. `trying`: the
#: newer version is made ready and tried apart, on a copy of the data. `waiting`: it is ready, and she waits
#: until what works now has ended. `switching`: she ends and starts again. `held`: something stands in the
#: way (`reason`), and she looks again. `failed`: it did not start or did not pass, the version from before
#: runs, and that one is not tried again.
RenewalState = Literal["cannot", "current", "trying", "waiting", "switching", "held", "failed"]


class RenewalView(TypedDict):
    """GET /renewal, and what POST answers."""

    state: RenewalState
    #: The address new versions come from, without anything secret in it.
    origin: NotRequired[str]
    version: str  # the one that runs, as a short commit or a version number
    newer: NotRequired[str]  # the newest known, while it is another one
    commits: NotRequired[int]  # how many versions lie between
    what: NotRequired[list[str]]  # their titles, the newest first, at most 20: words of whoever made them
    looked: NotRequired[str]  # when she last looked
    since: NotRequired[str]  # when this version began to run, once she renewed herself
    was: NotRequired[str]  # the version before it
    until: NotRequired[str]  # `waiting`: when she stops what still works, and goes on with it afterwards
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]


class RenewalBody(TypedDict):
    """POST /renewal: she looks now, and does not wait for the usual hours between two."""

    now: bool  # true
