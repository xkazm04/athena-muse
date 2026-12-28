"""Which friends' Athenas are there now (ADR 0118).

A friend is somebody this Athena exchanges parcels with directly: everyone in a project the person shares, and
the owner of one that is shared with them. Two people who are only in the same project of a third are none to
each other: nothing goes between their computers, so nothing could be known.

Online means that their Athena was there a moment ago: it answered a parcel or brought one, sealed, which
only theirs can do. It is the exchange they make anyway (``delivery.py``); nothing is sent that would tell
what the person does, and nothing of the kind is shown. While a window shows friends it asks for them, and
each is asked at once and briefly. With nobody looking, the deliverer's quarter of an hour is all there is.

When somebody was there is kept in memory only, so a start knows nobody as online until they answered. When
their words last came, a bundle file included, stands in ``people_links``."""

from __future__ import annotations

import json
import logging
import re
import threading
from collections.abc import Iterable, Mapping
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.people import delivery, links, members, roster, sync
from athena.people.wire import FriendItem, FriendProject, FriendsAnswer, FriendState

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.peer.listener import PeerHost

log = logging.getLogger(__name__)

EVERY = "friends_ask_min"  # the setting (`usage/params.py`)
ASK_S = 4.0  # one friend's answer: one whose computer is off costs no more than this
AT_ONCE = 16
ROOM = 64_000  # bytes of what is new that go along with the question; the deliverer takes the rest
#: Asked a little early is asked in time: a window's minute is not to the second.
EARLY = timedelta(seconds=5)
#: How long an answer stands when nobody asks again: two rounds, and what one may take.
LATE = timedelta(seconds=30)
OWN_KEY = "people_own_computers"  # the setting row: this person's other computers, by their key's fingerprint
_FP = re.compile(r"[0-9a-f]{64}", re.ASCII)


@dataclass
class _Friend:
    """One person over every project shared with them."""

    name: str = ""
    added: str = ""
    heard: str | None = None
    refuses: bool = True  # in every one of them
    ways: list[tuple[str, str]] = field(default_factory=list)  # (share, address) where they do not refuse
    projects: list[FriendProject] = field(default_factory=list)


class Friends:
    def __init__(self) -> None:
        self._met: dict[str, datetime] = {}  # when their Athena was there, by fingerprint
        self._missed: dict[str, datetime] = {}  # when it did not answer, after that
        self._told: frozenset[str] = frozenset()  # who was online in the last answer a window got
        self._lock = threading.Lock()
        self._one = threading.Lock()  # one round of questions at a time, whoever asks for it

    # --- what the exchanges show --------------------------------------------------------------------------

    def met(self, daemon: Daemon, fp: str) -> None:
        """Their Athena answered, or brought something itself."""
        with self._lock:
            self._met[fp] = clock.now()
            self._missed.pop(fp, None)
            news = fp not in self._told
        if news:
            daemon.events.publish({"type": "friends"})

    def missed(self, daemon: Daemon, fp: str) -> None:
        """Nobody answered at their address."""
        with self._lock:
            self._missed[fp] = clock.now()
            news = fp in self._told
        if news:
            daemon.events.publish({"type": "friends"})

    def _online(self, fp: str, now: datetime, every: timedelta) -> bool:
        with self._lock:
            met, missed = self._met.get(fp), self._missed.get(fp)
        return met is not None and missed is None and now - met <= 2 * every + LATE

    # --- the person's own computers -----------------------------------------------------------------------

    def join(self, host: PeerHost, daemon: Daemon) -> None:
        """The person's other computers say by which key they are known to people, so that one of them in a
        shared project is not taken for a friend. A computer that shares nothing has no key to name."""

        def mine() -> Mapping[str, Any]:
            if not delivery.shares_anything(daemon.store):
                return {}
            keys = roster.opened(daemon)
            return {"person": keys.fingerprint} if keys is not None else {}

        def hear(peer_id: str, status: int, body: Mapping[str, Any] | None) -> None:
            fp = body.get("person") if body is not None else None
            if not isinstance(fp, str) or not _FP.fullmatch(fp):
                return
            own = self._own(daemon)
            if fp not in own:  # kept: they are still the person's own when they are off
                daemon.settings.set(OWN_KEY, json.dumps(sorted({*own, fp})))
                daemon.events.publish({"type": "friends"})

        host.hello_to_pc.append(mine)
        host.presence.readers.append(hear)

    @staticmethod
    def _own(daemon: Daemon) -> frozenset[str]:
        try:
            kept = json.loads(daemon.settings.get(OWN_KEY) or "[]")
        except ValueError:
            return frozenset()
        return frozenset(fp for fp in kept if isinstance(fp, str)) if isinstance(kept, list) else frozenset()

    # --- who they are ---------------------------------------------------------------------------------------

    def _friends(self, daemon: Daemon) -> dict[str, _Friend]:
        store = daemon.store
        if not delivery.shares_anything(store):
            return {}  # nothing shared: the key is not even asked for
        me = roster.keys_for(daemon).fingerprint
        own = self._own(daemon)
        admit = daemon.peers is not None and daemon.peers.admit_loopback
        out: dict[str, _Friend] = {}
        for row in roster.projects(store):
            share_id, space_id = str(row["share_id"]), str(row["space_id"])
            if roster.my_state(store, share_id, me) != "active":
                continue
            for fp in roster.spoken_to(store, row, me):
                member = roster.member(store, share_id, fp)
                if member is None or member["state"] != "active" or fp in own:
                    continue
                friend, link = out.setdefault(fp, _Friend()), links.link(store, share_id, fp)
                if str(member["added"]) >= friend.added:
                    friend.name, friend.added = str(member["name"]), str(member["added"])
                friend.heard = max((t for t in (friend.heard, link.heard) if t is not None), default=None)
                friend.refuses = friend.refuses and link.refused
                friend.projects.append({"space_id": space_id, "name": members.space_name(store, space_id)})
                reach = delivery.reach_of(store, share_id, fp)
                url = delivery.url_of(reach, admit_loopback=admit) if reach is not None else None
                if url is not None and not link.refused:  # when to try that again is the deliverer's
                    friend.ways.append((share_id, url))
        return out

    @staticmethod
    def _every(daemon: Daemon) -> timedelta:
        return timedelta(minutes=daemon.usage.params.number(EVERY))

    def view(self, daemon: Daemon, now: datetime | None = None) -> FriendsAnswer:
        """Every friend and whether their Athena is there, from what the exchanges showed. Asks nobody."""
        now = now or clock.now()
        every = self._every(daemon)
        items: list[FriendItem] = []
        for fp, friend in self._friends(daemon).items():
            state: FriendState = "away"
            if self._online(fp, now, every):
                state = "online"
            elif friend.refuses:
                state = "refused"
            elif not friend.ways:
                state = "by_file"
            item: FriendItem = {"fp": fp, "name": friend.name, "state": state, "projects": friend.projects}
            if friend.heard is not None:
                item["heard"] = friend.heard
            items.append(item)
        items.sort(key=lambda i: (i["state"] != "online", i["name"].casefold(), i["fp"]))
        online = frozenset(i["fp"] for i in items if i["state"] == "online")
        with self._lock:
            self._told = online
        return {"items": items, "online": len(online), "every_s": int(every.total_seconds())}

    # --- asking -------------------------------------------------------------------------------------------

    def ask(self, daemon: Daemon) -> FriendsAnswer:
        """Asks each friend with an address whether their Athena is there, all at once, then answers how it
        stands. One who was met or asked in this round already is not asked again."""
        if daemon.peers is not None and daemon.data_dir is not None:
            with self._one:
                self._round(daemon, clock.now())
        return self.view(daemon)

    def _round(self, daemon: Daemon, now: datetime) -> None:
        soon = self._every(daemon) - EARLY
        due: list[tuple[str, str, str]] = []
        for fp, friend in self._friends(daemon).items():
            with self._lock:
                last = _latest((self._met.get(fp), self._missed.get(fp)))
            if friend.ways and (last is None or now - last >= soon):
                share_id, url = friend.ways[0]
                due.append((share_id, fp, url))
        if not due:
            return
        with ThreadPoolExecutor(max_workers=min(AT_ONCE, len(due))) as pool:
            list(pool.map(lambda one: self._ask(daemon, *one), due))

    @staticmethod
    def _ask(daemon: Daemon, share_id: str, fp: str, url: str) -> None:
        """One parcel there and back; `delivery.trip` says whom it met. That nobody answered in a moment is no
        failed delivery: when to try that again stays the deliverer's."""
        try:
            made = delivery.trip(daemon, share_id, fp, url, room=ROOM, timeout=ASK_S)
        except Exception as exc:  # one friend's trouble never costs the others their question
            log.warning("asking a friend raised %s", type(exc).__name__)
            return
        if made is not None and made.refused:
            links.failed(daemon.store, share_id, fp, made.why or "", refused=True)
        elif made is not None and made.why is None and sync.has_news(daemon.store, share_id, fp):
            links.nudge(daemon.store)


def _latest(times: Iterable[datetime | None]) -> datetime | None:
    return max((t for t in times if t is not None), default=None)
