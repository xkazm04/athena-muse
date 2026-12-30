"""Group `renewal`: Athena brings herself up to date (ADR NEXT-ub)."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

#: `off`: nobody said yes. `cannot`: this copy of her is not one she can renew (`reason`). `current`: nothing
#: newer. `trying`: the newer version is made ready and tried apart, on a copy of the data. `waiting`: it is
#: ready, and she waits until what works now has ended. `switching`: she ends and starts again. `held`:
#: something stands in the way (`reason`), and she looks again. `failed`: it did not start or did not pass, the
#: version from before runs, and that one is not tried again.
RenewalState = Literal["off", "cannot", "current", "trying", "waiting", "switching", "held", "failed"]


class RenewalView(TypedDict):
    """GET /renewal, and what POST answers."""

    state: RenewalState
    on: bool
    #: The address new versions come from, without anything secret in it: the yes is for this one alone.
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
    """POST /renewal: one of the two."""

    on: NotRequired[bool]
    origin: NotRequired[str]  # with `on` true: the address that was read
    now: NotRequired[bool]  # look now, and do not wait for the usual hours between two
