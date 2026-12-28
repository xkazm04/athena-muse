"""Making a page from the talk to its first day of use, and the only place that calls the steps. W1.3 builds
it; until then nothing is begun, and the page answers as it stands.

The order that was measured: `stand.stand` behind the talk (what the page stands on), `buildup.trade.missing`
(what is still missing), `fill.run.rows` (the first records), then `write.draw` with `fill.witness.read` and
`live.likely` beside it, `promise.check` and at most `page_mends` times `write.mend`, `live.after` with the
page shown to nobody on five days, `read.read`, `write.mend` and `read.read` once more. Each step is a plain
function: it takes a `calls.Call` and what it needs, and answers what it found."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageCheckedBody, PageView
from athena.pages import store, versions

if TYPE_CHECKING:
    from athena.app import Daemon


def write(daemon: Daemon, space_id: str, *, anew: bool = False) -> PageView:
    """Begins the first page, or a whole new one, and answers at once; what comes of it is told by
    `page_changed` (W1.3)."""
    return store.view(daemon, space_id)


def stop(daemon: Daemon, space_id: str) -> PageView:
    """Ends what runs; the last good page stands, and what was found so far stays for the next try (W1.3)."""
    return store.view(daemon, space_id)


def checked(daemon: Daemon, space_id: str, n: int, body: PageCheckedBody) -> PageView:
    """What the window found when it showed version `n` to nobody, and once more when it had used it. Then it
    comes into use if every check passed: what was not tried did not. Else it stays the new one, with what
    was found, for the run to mend (W1.3)."""
    with daemon.store.tx():
        page = versions.version(daemon, space_id, n)
        used = versions.used(daemon, space_id)
        names = {f["check"] for f in body.get("used", [])}
        looked = body["found"] if "found" in body else [f for f in page["found"] if f["check"] not in names]
        found = [*looked, *body.get("used", [])]
        versions.found(daemon, space_id, n, found)
        # looked at and used, and not behind the page in use, which the person may have chosen since
        ready = bool(looked and body.get("used")) and (used is None or n > used["n"])
        if not ready or any(f["ok"] != "yes" for f in found):
            return store.view(daemon, space_id)
    return versions.use(daemon, space_id, n)
