"""What an answer and a page came to on the trial, by this computer's own ledger (est.). It is what a person
asks of a sum they cannot weigh yet: how far does it reach?"""

from __future__ import annotations

from statistics import median

from athena.contracts import TrialCost, TrialView
from athena.store import Store

#: So many of the newest are looked at.
LAST = 40
#: What the making of a page is on the ledger, from what it stands on to the last reader.
PAGE = ("stand", "page", "page_mend", "page_live", "page_read")

#: An answer is one turn, and the ledger holds its calls: those that ended while it ran, in its project.
_ANSWERS = """
SELECT t.cost_usd AS usd FROM turns AS t
WHERE t.role = 'athena' AND t.cost_usd > 0 AND t.duration_ms IS NOT NULL AND EXISTS (
  SELECT 1 FROM ledger AS l WHERE l.space_id = t.space_id AND l.engine = 'athena_trial' AND l.surface = 'turn'
  AND l.ts <= t.created
  AND l.ts >= strftime('%Y-%m-%dT%H:%M:%SZ', t.created, '-' || (t.duration_ms / 1000 + 2) || ' seconds'))
ORDER BY t.created DESC LIMIT ?
"""


def _middle(found: list[float]) -> TrialCost | None:
    return {"n": len(found), "usd": round(median(found), 6)} if found else None


def add(store: Store, view: TrialView) -> None:
    if "read" not in view:
        return
    answers = _middle([float(r["usd"]) for r in store.query(_ANSWERS, (LAST,))])
    if answers is not None:
        view["question"] = answers
    pages = store.query(
        "SELECT SUM(cost_usd) AS usd FROM ledger WHERE engine = 'athena_trial'"
        f" AND surface IN ({','.join('?' * len(PAGE))}) GROUP BY space_id"
        " HAVING usd > 0 AND SUM(surface = 'page' AND ok) > 0 ORDER BY MAX(id) DESC LIMIT ?",
        (*PAGE, LAST),
    )
    if (made := _middle([float(r["usd"]) for r in pages])) is not None:
        view["page"] = made
