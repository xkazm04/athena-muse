"""Whether a finished piece that waits needs the person, or goes on without them (ADR 0240). Decided here
once, from the code of why it waits and never from its words: the work view, a project's own page and an app
that looks after the project all say what this says.

A piece needs them when nothing will move it unless they do something. With no word that finished work goes in
by itself, that is every one of them: each waits for a signature. With that word she goes on herself where she
looks again, where it follows the piece beneath, and where she has what the second reader holds mended. A
reason nobody has sorted here counts as the person's: said once too often is better than never."""

from __future__ import annotations

import json

from athena.contracts import Roadmap
from athena.runs.store import Run

#: It follows another piece, has its turn tomorrow, or she looks again after a while.
_GOES_ON = frozenset(
    {
        "openwork.versions.stuck",
        "runs.merge_busy",
        "runs.merge_moved",
        "runs.merge_order",
        "runs.merge_order_checking",
        "runs.merged_stopped",
        "runs.waits_away",
        "runs.waits_moving",
        "runs.waits_sent",
        "runs.waits_unsure",
        "runs.word_day",
    }
)
#: She tries these again a few times, and then leaves the piece to the person.
_TRIED_AGAIN = frozenset(
    {"runs.merged_broke", "runs.merged_setup", "runs.merged_too_long", "runs.merged_unknown"}
)
#: What the second reader holds: hers to have mended where the person agreed to that (ADR 0239).
_HELD = frozenset({"runs.waits_objections", "runs.waits_whole"})


def needs_you(run: Run, road: Roadmap, given: bool) -> bool:
    """`given`: the person's word that finished work goes in stands for this project."""
    if run.status != "review" or run.body.get("merging") or "sent" in run.place:
        return False
    if not given:
        return True
    code = run.body.get("waits_code", {}).get("code")
    if code is None or code in _GOES_ON:  # without one she has not come to it yet
        return False
    if code in _TRIED_AGAIN:
        return bool(json.loads(run.place.get("put", "{}")).get("held"))
    if code in _HELD and road.get("mends") and road["priorities"]:
        return _turned_down(run, road)
    return True


def _turned_down(run: Run, road: Roadmap) -> bool:
    """Whether the person dropped the goal that was to mend it, or took it off: it is not written again."""
    return "to_mend" in run.place and not any(
        goal.get("mends") == run.id and goal["status"] != "dropped" for goal in road["goals"]
    )
