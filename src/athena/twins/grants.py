"""Auto is a signed limit (ADR 0036): a channel on Auto sends alone only until a time and only so many
messages, both set by the person when they choose Auto.

The limit lives on the channel's row as `grant` (`AutoGrant`). `made` builds one from the person's
hours and sends (pure); `in_force` says whether a stored row's Auto stands at all: a row stored with
Auto before limits existed has none, and reads as Review until the person sets Auto again. `reserve`
spends one send at the moment a message goes alone and answers which limit it was spent from (its
`granted`, the limit's id), read and written in one transaction so two missions can never both spend
the last one, and so a caller can record the send in that same transaction (ADR 0056); `give_back`
returns it to that limit only when Gmail or Notion refused the message.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, cast

from athena.app import Daemon
from athena.clock import iso
from athena.contracts import (
    AUTO_HOURS_DEFAULT,
    AUTO_HOURS_MAX,
    AUTO_SENDS_DEFAULT,
    AUTO_SENDS_MAX,
    AutoGrant,
    ChannelKind,
    TwinChannel,
    WaitReason,
)
from athena.errors import ApiError
from athena.twins.decide import grant_ended


def limits(body: dict[str, Any]) -> tuple[int, int]:
    """The hours and sends a request for Auto asks for, bounded; the defaults when it names none."""
    hours, sends = body.get("hours", AUTO_HOURS_DEFAULT), body.get("sends", AUTO_SENDS_DEFAULT)
    if isinstance(hours, bool) or not isinstance(hours, int) or not 1 <= hours <= AUTO_HOURS_MAX:
        raise ApiError("bad_request", f"Auto holds for a whole number of hours from 1 to {AUTO_HOURS_MAX}")
    if isinstance(sends, bool) or not isinstance(sends, int) or not 1 <= sends <= AUTO_SENDS_MAX:
        raise ApiError(
            "bad_request", f"Auto sends alone a whole number of messages from 1 to {AUTO_SENDS_MAX}"
        )
    return hours, sends


def made(now: datetime, hours: int, sends: int) -> AutoGrant:
    """A new limit, signed at `now`: Auto for `hours` and for `sends` messages."""
    return {"granted": iso(now), "until": iso(now + timedelta(hours=hours)), "sends": sends, "left": sends}


def has_auto(row: dict[str, Any]) -> bool:
    """Whether a stored channel row names Auto anywhere: its level or either side of its split."""
    split = row.get("split") or {}
    return row.get("autonomy") == "auto" or "auto" in split.values()


def stored(row: dict[str, Any]) -> AutoGrant | None:
    """The row's limit when it is a whole one; None for a row without (stored before limits)."""
    grant = row.get("grant")
    if not isinstance(grant, dict):
        return None
    if not all(isinstance(grant.get(k), str) for k in ("granted", "until")):
        return None
    if not all(
        isinstance(grant.get(k), int) and not isinstance(grant.get(k), bool) for k in ("sends", "left")
    ):
        return None
    return cast("AutoGrant", {k: grant[k] for k in ("granted", "until", "sends", "left")})


def unspent(channel: TwinChannel) -> TwinChannel:
    """The channel as it was before one send was spent: what a retry of the same message is ruled on,
    since its first try already spent its send. Pure; a channel without a limit is as it is."""
    grant = channel.get("grant")
    if grant is None:
        return channel
    back = cast("AutoGrant", {**grant, "left": min(grant["sends"], grant["left"] + 1)})
    return cast("TwinChannel", {**channel, "grant": back})


def reserve(daemon: Daemon, twin_id: str, kind: ChannelKind, now: datetime) -> tuple[WaitReason | None, str]:
    """Spends one send of the channel's limit for a message about to go alone: (None, the limit's id)
    when spent, else (why the limit no longer holds, ""): the message must wait instead. Read and
    written in one transaction, joined to the caller's when there is one."""
    with daemon.store.tx():
        row = daemon.twins.one("channels", twin_id, kind)
        grant = stored(row) if row is not None else None
        ended = grant_ended(grant, now)
        if ended is not None or row is None or grant is None:
            return ended or "auto_expired", ""
        grant["left"] -= 1
        _save(daemon, twin_id, kind, row, grant)
        return None, grant["granted"]


def take(daemon: Daemon, twin_id: str, kind: ChannelKind, now: datetime) -> WaitReason | None:
    """`reserve`, when the caller needs only whether it was spent."""
    return reserve(daemon, twin_id, kind, now)[0]


def give_back(daemon: Daemon, twin_id: str, kind: ChannelKind, granted: str) -> None:
    """Returns one send the service refused (nothing went), to the same limit only: a limit set
    again since is a new one and is left as it is."""
    with daemon.store.tx():
        row = daemon.twins.one("channels", twin_id, kind)
        grant = stored(row) if row is not None else None
        if row is None or grant is None or grant["granted"] != granted or grant["left"] >= grant["sends"]:
            return
        grant["left"] += 1
        _save(daemon, twin_id, kind, row, grant)


def _save(daemon: Daemon, twin_id: str, kind: ChannelKind, row: dict[str, Any], grant: AutoGrant) -> None:
    body = {k: v for k, v in row.items() if k != "id"}
    body["grant"] = dict(grant)
    daemon.twins.save("channels", twin_id, daemon.twins.row(twin_id)["space_id"], kind, body)
