"""What stands in the bar of a made-up life while `home_fixture.py` serves it: what she can think with, the
person's other computers, and their friends (ADR 0118). All of it is invented.

Nothing here reaches anything of the person's. The programs are a stand-in that prints what Claude Code and
Codex were captured printing, with made-up figures, so neither is started. The other computers exist only in
this process: their hello is made up here, no overlay is ever found, and so nothing listens. The friends have
no address, so nothing goes out to them, and who of them is there is a list. What is written into the folder
(the readings of the plans, an account, a project shared with a friend) does nothing by itself when the folder
is opened another way: no plan is watched then, and a friend is known by file only. What this computer's keys
have spent is what the ledger says, which `home_ledger.py` fills from the figures here, and what the plans
were used before now is in `home_readings.py`."""

from __future__ import annotations

import json
import os
import threading
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from pathlib import Path
from typing import Any

from home_setup import MadeUpHost, asks, install

from athena import clock
from athena.app import Daemon
from athena.connectors.seal import MemorySeal
from athena.engine.cli import CliCall, CliResult
from athena.peer.overlay import Overlay
from athena.people import roster, streams
from athena.people.friends import Friends, _Friend
from athena.people.keys import Keys
from athena.usage.accounts import DEFAULT_ID, mark, source_of
from athena.usage.pace import Point, outlook
from athena.usage.readers import Programs

HOUR = timedelta(hours=1)
CAPTURED = Path(__file__).resolve().parent.parent / "tests/fixtures"
MODEL = "claude-opus-5-5"
ON_PACE_PCT = 10.0  # the settings `pace_band_pct` and, below, `poll_min` as they come
EVERY = timedelta(minutes=15)
CLAUDE, STUDIO_CLAUDE, CHATGPT = "robin@home.example", "studio@home.example", "made-up-chatgpt-account"
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


@dataclass(frozen=True)
class Limit:
    """One limit of a plan: used so far, how much of it a day at the pace of late, when it starts again."""

    ident: str  # session, week or week:<model>
    used: float
    a_day: float
    hours: float

    @property
    def length(self) -> timedelta:
        return timedelta(hours=5) if self.ident == "session" else timedelta(days=7)

    def at(self, when: datetime, filled: datetime) -> tuple[int, datetime]:
        """How much is used at `when`, and the reset it counts to. Before and after this window there were
        others, each from nothing."""
        ends, a_second = filled + timedelta(hours=self.hours), self.a_day / 86400
        this = True
        while when < ends - self.length:
            ends, this = ends - self.length, False
        while when >= ends:
            ends, this = ends + self.length, False
        if this:
            used = self.used - a_second * (filled - when).total_seconds()
        else:
            used = a_second * (when - (ends - self.length)).total_seconds()
        return round(min(100.0, max(0.0, used))), ends


@dataclass(frozen=True)
class Plan:
    account: str
    limits: tuple[Limit, ...]


@dataclass(frozen=True)
class Computer:
    name: str
    kind: str = "pc"
    on: bool = True
    seen: timedelta = timedelta(0)  # how long ago it last called here
    ways: Callable[[datetime], list[dict[str, Any]]] | None = None  # None: an Athena too old to tell


@dataclass(frozen=True)
class Someone:
    name: str
    projects: tuple[str, ...]
    there: bool = False
    heard: timedelta | None = None  # how long ago their words last came
    by_file: bool = False


@dataclass(frozen=True)
class Around:
    claude: tuple[Plan, ...]  # the computer's own account first; the last one is in use
    codex: Plan | None = None
    keys: tuple[dict[str, Any], ...] = ()  # this computer's: what `home_ledger.py` has them spend
    computers: tuple[Computer, ...] = ()
    asking: str = ""  # a device that waits to be let in
    friends: tuple[Someone, ...] = ()


# --- the lives ------------------------------------------------------------------------------------------


def _key(provider: str, spent: float, budget: float | None, ahead: float) -> dict[str, Any]:
    out: dict[str, Any] = {"provider": provider, "spent_usd": spent, "held_usd": 0.0, "forecast_usd": ahead}
    return out if budget is None else out | {"budget_usd": budget, "used_pct": round(spent / budget * 100, 6)}


def _month_of(key: dict[str, Any], now: datetime) -> dict[str, Any]:
    said = {k: v for k, v in key.items() if k != "provider"}
    return said | {"month": f"{now.astimezone(UTC):%Y-%m}", "cost_estimated": True}


def _told(
    ident: str, engine: str, plan: Plan | None, filled: datetime, now: datetime, **more: Any
) -> dict[str, Any]:
    """One way as another computer says it in its hello (`usage/across.py`)."""
    out: dict[str, Any] = {"id": ident, "engine": engine, "state": "ok", "in_use": False} | more
    if plan is not None:
        out["who"] = mark(engine, plan.account)  # type: ignore[arg-type]
        read = filled - timedelta(minutes=4) + (now - filled) // EVERY * EVERY
        out["windows"] = [_read(limit, read, filled) for limit in plan.limits]
    return out


def _read(limit: Limit, read: datetime, filled: datetime) -> dict[str, Any]:
    """A limit as another computer read it once an hour, with the outlook it works out from that."""
    used, ends = limit.at(read, filled)
    length_s = int(limit.length.total_seconds())
    hours = [(read - back * HOUR, *limit.at(read - back * HOUR, filled)) for back in range(24, -1, -1)]
    ahead = outlook([Point(at, u) for at, u, e in hours if e == ends], ends, length_s, ON_PACE_PCT)
    out = {
        "id": limit.ident,
        "used_pct": used,
        "resets_at": clock.iso(ends),
        "length_s": length_s,
        "read_at": clock.iso(read),
        "pace": ahead.pace,
    }
    if ahead.unused_pct is not None:
        out["unused_pct"] = round(ahead.unused_pct, 1)
    return out | ({"run_out_at": clock.iso(ahead.run_out_at)} if ahead.run_out_at is not None else {})


HOME_PLAN = Plan(
    CLAUDE, (Limit("session", 38, 190, 1.9), Limit("week", 62, 9, 40), Limit("week:fable", 17, 2, 40))
)
GPT_PLAN = Plan(CHATGPT, (Limit("week", 81, 10.5, 72),))
FULL_PLAN = Plan(STUDIO_CLAUDE, (Limit("session", 71, 310, 0.7), Limit("week", 97, 11, 19)))
SPARE_PLAN = Plan(CLAUDE, (Limit("session", 12, 60, 3.2), Limit("week", 34, 5, 100)))
QUIET_GPT = Plan(CHATGPT, (Limit("week", 47, 6, 88),))


def month(filled: datetime) -> Around:
    """Two plans and a key; a laptop that is on, a phone; five friends, three of them there."""

    def laptop(now: datetime) -> list[dict[str, Any]]:
        return [
            _told(source_of(DEFAULT_ID), "claude_code", HOME_PLAN, filled, now),
            _told("plan:codex", "codex", GPT_PLAN, filled, now, in_use=True, model="gpt-5.5-codex"),
        ]

    return Around(
        claude=(HOME_PLAN,),
        codex=GPT_PLAN,
        keys=(_key("anthropic", 11.4, 20.0, 13.1),),
        computers=(
            Computer("Laptop", ways=laptop),
            Computer("Phone", kind="phone", seen=timedelta(minutes=20)),
        ),
        friends=(
            Someone("Jana", ("Dinners", "Japan in May"), there=True),
            Someone("Petr", ("Dinners",), there=True),
            Someone("Klára", ("The studio's site",), there=True),
            Someone("Tomáš", ("Japan in May",), heard=timedelta(days=3)),
            Someone("Martin", ("The studio's site",), heard=timedelta(days=9), by_file=True),
        ),
    )


def years(filled: datetime) -> Around:
    """Every provider and every way; five other devices; two dozen friends."""

    def laptop(now: datetime) -> list[dict[str, Any]]:
        return [
            _told(source_of(DEFAULT_ID), "claude_code", SPARE_PLAN, filled, now),
            _told("plan:codex", "codex", QUIET_GPT, filled, now, in_use=True, model="gpt-5.5-codex"),
        ]

    def studio(now: datetime) -> list[dict[str, Any]]:
        meta = _month_of(_key("meta", 2.35, 10.0, 2.7), now)
        return [
            _told("plan:muse_code", "muse_code", None, filled, now, state="unread"),
            _told("key:meta", "muse", None, filled, now, spent=meta),
            _told("local", "local", None, filled, now, in_use=True, model="qwen3-coder-30b"),
        ]

    house, away = ("Dinners", "Allotment"), timedelta(days=1)
    return Around(
        claude=(SPARE_PLAN, FULL_PLAN),
        codex=QUIET_GPT,
        keys=(_key("anthropic", 6.4, None, 7.2), _key("openai", 41.2, 50.0, 47.0)),
        computers=(
            Computer("Laptop", ways=laptop),
            Computer("Studio PC", ways=studio),
            Computer("Attic PC", on=False, seen=3 * away),
            Computer("Phone", kind="phone", seen=timedelta(minutes=6)),
            Computer("Tablet", kind="phone", seen=11 * away),
        ),
        asking="Kitchen tablet (simulated)",
        friends=(
            Someone("Jana", ("Dinners", "Japan in May"), there=True),
            Someone("Petr", house, there=True),
            Someone("Lucie", ("Allotment",), there=True),
            Someone("Klára", ("The studio's site",), there=True),
            Someone("Lenka", ("Choir bookings",), there=True),
            Someone("Father Marek", ("Choir bookings",), there=True),
            Someone("Eva", ("Letters to the council",), there=True),
            Someone("Tomáš", ("Japan in May",), heard=3 * HOUR),
            Someone("Ondřej", ("Thesis on river towns",), heard=9 * HOUR),
            Someone("Dr. Veselá", ("Thesis on river towns",), heard=away),
            Someone("Ms. Králová", ("Letters to the council",), heard=2 * away),
            Someone("Martin", ("The studio's site",), heard=9 * away, by_file=True),
            Someone("Grandma", ("Dinners",), heard=20 * away, by_file=True),
            *(
                Someone(name, ("Choir bookings",), heard=n * 5 * HOUR)
                for n, name in enumerate(
                    (
                        "Alžběta",
                        "Božena",
                        "Cyril",
                        "Dorota",
                        "František",
                        "Hedvika",
                        "Ignác",
                        "Karolína",
                        "Ludvík",
                    ),
                    start=1,
                )
            ),
            Someone("سامي", ("Dinners",), heard=6 * away),
        ),
    )


def evening(_: datetime) -> Around:
    """The first evening: one plan, no other computer, nobody."""
    return Around(claude=(Plan(CLAUDE, (Limit("session", 21, 110, 3.4), Limit("week", 8, 6, 151))),))


#: The studio's Claude accounts: name, how much of a week is used, how much of it a day, and its hours left.
TEAMS = (
    ("Studio", 71, 9.0, 52),
    ("Research", 28, 3.5, 90),
    ("Support", 9, 1.5, 120),
    ("Archive", 3, 0.4, 30),
)


def sample(filled: datetime) -> Around:
    """The month, a device that waits to be let in (`sample_world.py`), and as many accounts as a small studio
    has: five Claude plans, a key of Anthropic on each of five computers, and one of each other."""

    def keyed(*keys: tuple[Any, ...]) -> Callable[[datetime], list[dict[str, Any]]]:
        engines = {"anthropic": "claude_api", "openai": "openai_api"}
        return lambda now: [
            _told(f"key:{k[0]}", engines[k[0]], None, filled, now, spent=_month_of(_key(*k), now))
            for k in keys
        ]

    def team(now: datetime, name: str, used: float, a_day: float, hours: float) -> dict[str, Any]:
        limits = (Limit("session", used / 2, 40, 2.4), Limit("week", used, a_day, hours))
        plan = Plan(f"{name.lower()}@studio.example", limits)
        more = {"in_use": True, "model": MODEL} if name == "Studio" else {}
        return _told(source_of(f"acc_{name.lower()}"), "claude_code", plan, filled, now, name=name, **more)

    def studio(now: datetime) -> list[dict[str, Any]]:
        muse = Plan("made-up-muse-account", (Limit("week", 22, 3, 70),))
        keys = keyed(("anthropic", 31.6, 40.0, 38.2), ("openai", 12.7, 25.0, 15.0))
        plans = [team(now, *one) for one in TEAMS]
        return [*plans, _told("plan:muse_code", "muse_code", muse, filled, now), *keys(now)]

    calm = month(filled)
    laptop, *rest = calm.computers
    own = laptop.ways or keyed()
    return replace(
        calm,
        asking="Kitchen tablet (simulated)",
        computers=(
            replace(laptop, ways=lambda now: own(now) + keyed(("anthropic", 4.1, 10.0, 5.2))(now)),
            *rest,
            Computer("Studio PC", ways=studio),
            Computer("Workshop PC", ways=keyed(("anthropic", 0.9, None, 1.1))),
            Computer("Kitchen PC", ways=keyed(("anthropic", 7.4, 15.0, 9.0))),
        ),
    )


LIVES = {"evening": evening, "month": month, "years": years, "many": years, "sample": sample}
#: The sample for a picture: nobody asks to be let in, which a notice on every page would tell.
LIVES["sample_quiet"] = lambda filled: replace(sample(filled), asking="")


# --- the programs ---------------------------------------------------------------------------------------


#: Whom an account is that somebody adds in a made-up life, and how long signing in to it takes there.
ADDED = Plan("robin.two@home.example", (Limit("session", 4, 30, 4.1), Limit("week", 2, 1, 160)))
SIGNS_IN_S = 12.0


class Printed(Programs):
    """Claude Code and Codex as they were captured printing, with a life's figures."""

    def __init__(self, around: Around, filled: datetime) -> None:
        super().__init__(run=self.answer, launch=self.signs_in)
        self.around, self.filled = around, filled
        self.life: set[str] = set()  # the folders of the life's own accounts
        self.signed: set[str] = set()  # those of accounts somebody added since, once they are signed in
        self.when: datetime | None = None  # another moment than now: when the life was filled
        self.said = {
            n: json.loads((CAPTURED / f"usage_{n}.json").read_text("utf-8")) for n in ("claude", "codex")
        }

    def claude(self) -> str | None:
        return "claude"

    def codex(self) -> str | None:
        return "codex" if self.around.codex is not None else None

    def signs_in(self, call: CliCall, closed: Callable[[], None]) -> bool:
        """No window opens in a made-up life: an account somebody added is signed in after a moment."""
        folder = call.env.get("CLAUDE_CONFIG_DIR", "")
        if not folder:
            return False

        def done() -> None:
            self.signed.add(folder)
            closed()

        timer = threading.Timer(SIGNS_IN_S, done)
        timer.daemon = True
        timer.start()
        return True

    def answer(self, call: CliCall) -> CliResult:
        now = self.when or clock.now()
        if call.argv[1] == "app-server":
            return self._prints(self._codex(now))
        # the computer's own account has no folder named; the life's one other is the one in use
        folder = (call.env or {}).get("CLAUDE_CONFIG_DIR", "")
        added = bool(folder) and folder not in self.life
        plan = ADDED if added else self.around.claude[-1 if folder else 0]
        if added and folder not in self.signed:
            return self._prints({"loggedIn": False, "authMethod": "none", "result": ""})
        if call.argv[1] == "auth":
            return self._prints(
                {"loggedIn": True, "authMethod": "claude.ai", "email": plan.account, "planTier": "Max"}
            )
        lines = ["You are currently using your subscription to power your Claude Code usage", ""]
        for limit in plan.limits:
            used, ends = limit.at(now, self.filled)
            of = {"session": "session", "week": "week (all models)"}.get(
                limit.ident, f"week ({limit.ident.removeprefix('week:').capitalize()})"
            )
            hour = f"{ends.hour % 12 or 12}:{ends.minute:02}{'am' if ends.hour < 12 else 'pm'}"
            lines.append(
                f"Current {of}: {used}% used · resets {MONTHS[ends.month - 1]} {ends.day}, {hour} (UTC)"
            )
        return self._prints(self.said["claude"] | {"result": "\n".join(lines)})

    def _codex(self, now: datetime) -> dict[str, Any]:
        assert self.around.codex is not None
        used, ends = self.around.codex.limits[0].at(now, self.filled)
        said: dict[str, Any] = json.loads(json.dumps(self.said["codex"]))
        said["result"]["rateLimits"]["primary"] |= {"usedPercent": used, "resetsAt": int(ends.timestamp())}
        said["result"]["rateLimits"]["planType"] = "Plus"
        said["result"]["accountId"] = self.around.codex.account
        return said

    @staticmethod
    def _prints(answer: dict[str, Any]) -> CliResult:
        return CliResult([json.dumps(answer)], "", 0)


def _plans(daemon: Daemon, around: Around, filled: datetime, again: bool) -> None:
    """Both plans watched and read since long ago (`home_readings.py`), and Claude in use."""
    import home_ledger  # they stand beside this file, which a test loads by its path
    import home_readings

    usage = daemon.usage
    programs = Printed(around, filled)
    usage.accounts.programs = programs
    for plan in () if again else around.claude[1:]:
        rows = usage.accounts.add({"label": plan.account.split("@")[0].capitalize()})
        programs.life.add(rows[-1]["folder"])
        usage.accounts.use(rows[-1]["id"])
    if again:
        names = {plan.account.split("@")[0].capitalize() for plan in around.claude[1:]}
        for one in usage.accounts.rows():
            if "folder" in one:
                own = one["label"] in names
                (programs.life if own else programs.signed).add(one["folder"])
    kept = usage.params.get
    watched = {"watch.claude_code": "on", "watch.codex": "on" if around.codex is not None else "off"}
    usage.params.get = lambda key: watched.get(key) or kept(key)  # type: ignore[method-assign]
    if not again:
        programs.when = filled
        home_readings.put(daemon, around, filled)
        home_ledger.whose(daemon, filled)
        usage.plans.poll(daemon, force=True, now=filled)
        programs.when = None
    usage.acting.runs = lambda _daemon: {"claude_code": MODEL}  # type: ignore[method-assign]
    usage.acting.holding = lambda d, now=None: [  # type: ignore[method-assign]
        held for held in [usage.acting.hold(d, "claude_code", MODEL, now)] if held is not None
    ]
    # The ledger's own sums against a made-up budget, which the page can change. Whatever keys the person has
    # here stay out of it: no seal of this computer is opened, and nobody is asked what they billed.
    usage.money._seal = MemorySeal()
    ours, summed = {k["provider"] for k in around.keys}, usage.money.view
    for key in around.keys:
        if "budget_usd" in key and not again:
            usage.params.set(f"budget_usd.{key['provider']}", key["budget_usd"])
    usage.money.view = lambda daemon, now=None: [  # type: ignore[method-assign]
        k | {"real": {"state": "no_key", "tried": False}}
        for k in summed(daemon, now)
        if k["provider"] in ours
    ]


# --- the computers --------------------------------------------------------------------------------------


def _computers(daemon: Daemon, around: Around, folder: Path, filled: datetime, again: bool) -> None:
    moment: datetime | None = None
    host = MadeUpHost(
        folder / "made-up-computers",
        probe=lambda: Overlay(host.network),
        seal=MemorySeal(),
        now=lambda: moment or datetime.now(UTC),
    )
    host.network = "up" if around.computers else "absent"
    if not again:
        host.identity.rename("Desk")
    held = {row.peer_id for row in host.registry.rows()}
    named: dict[str, Computer] = {}
    for n, computer in enumerate(around.computers):
        peer_id, token = f"dev_{n:012x}", f"made-up-{n}"
        moment = filled - computer.seen
        if not again:
            host.registry.admit(
                peer_id,
                name=computer.name,
                kind=computer.kind,
                grants=["chat", "work"] if computer.kind == "pc" else ["chat"],
                token=token,
                expires_days=None,
            )
            host.registry.touch(peer_id)
        elif peer_id not in held:  # the person took it out in an earlier run
            continue
        if computer.kind == "pc":
            named[token] = computer
            host.keys.keep(peer_id, "http://127.0.0.1:9", token)  # never asked: the hello is made up
    moment = None

    def hello(_url: str, token: str) -> tuple[int, dict[str, Any] | None]:
        computer = named[token]
        if not computer.on:
            return 0, None
        said = {"ok": True, "name": computer.name}
        return 200, said if computer.ways is None else said | {"usage": computer.ways(clock.now())}

    host.presence.hello = hello
    host.presence.overlay = frozenset
    daemon.peers = host
    if around.asking and around.asking not in {row.name for row in host.registry.rows()}:
        asks(host, host.pairings.open_window("phone"), around.asking, stays=timedelta(days=1))
    install(daemon, host, lambda token, name: named.update({token: Computer(name)}))


# --- the friends ------------------------------------------------------------------------------------------


class MadeUp(Friends):
    """Friends who are there by a list. Asking them asks nobody."""

    def __init__(self, there: frozenset[str], by_file: frozenset[str]) -> None:
        super().__init__()
        self.there, self.by_file = there, by_file

    def _friends(self, daemon: Daemon) -> dict[str, _Friend]:
        found = super()._friends(daemon)
        for fp, friend in found.items():
            friend.ways = [] if fp in self.by_file else [("", "")]
        return found

    def _ask(self, daemon: Daemon, share_id: str, fp: str, url: str) -> None:  # type: ignore[override]
        (self.met if fp in self.there else self.missed)(daemon, fp)


def _friends(daemon: Daemon, around: Around, ids: dict[str, str], filled: datetime, again: bool) -> None:
    keys = {f.name: Keys(sha256(f"made up {f.name}".encode()).digest()) for f in around.friends}
    for project in () if again else dict.fromkeys(p for f in around.friends for p in f.projects):
        share = streams.share(daemon, ids[project], "Robin")
        for friend in (f for f in around.friends if project in f.projects):
            who = keys[friend.name]
            daemon.store.run(
                "INSERT INTO people_members(share_id, fp, name, pub, role, state, added, rank) "
                "VALUES (?, ?, ?, ?, 'contributor', 'active', ?, 1)",
                (share, who.fingerprint, friend.name, who.public_b64, clock.iso(filled - 20 * 24 * HOUR)),
            )
            heard = clock.iso(filled - (friend.heard or timedelta(minutes=2)))
            daemon.store.run(
                "INSERT INTO people_links(share_id, fp, heard) VALUES (?, ?, ?)",
                (share, who.fingerprint, heard),
            )
    daemon.friends = MadeUp(
        frozenset(keys[f.name].fingerprint for f in around.friends if f.there),
        frozenset(keys[f.name].fingerprint for f in around.friends if f.by_file),
    )


#: So many devices in all, so that the page of the devices can be looked at with more than a life has.
DEVICES = int(os.environ.get("ATHENA_MADE_UP_DEVICES") or 0)
MORE = (
    Computer("Workshop PC"),
    Computer("Old laptop", on=False, seen=timedelta(days=40)),
    Computer("Travel phone", kind="phone", seen=timedelta(days=9)),
    Computer("Kitchen PC"),
    Computer("Garage PC", on=False, seen=timedelta(days=120)),
    Computer("Work phone", kind="phone"),
    Computer("Drawing tablet", kind="phone", seen=timedelta(days=5)),
    Computer("Cottage laptop", on=False, seen=timedelta(days=16)),
    *(Computer(f"Reading room {n}") for n in range(1, 13)),
)


def put(
    daemon: Daemon, life: str, ids: dict[str, str], folder: Path, *, filled: datetime | None = None
) -> None:
    """Puts a life's surroundings into a daemon that is about to be served. `filled`: the moment they were put
    there before, for a folder that is opened again: its rows are left as the person left them, and only what
    lives in the process is put back."""
    again = filled is not None
    filled = filled or clock.now().replace(microsecond=0)
    around = LIVES[life](filled)
    more = DEVICES - 1 - len(around.computers) - bool(around.asking)
    around = replace(around, computers=around.computers + MORE[: max(0, more)])
    _plans(daemon, around, filled, again)
    _computers(daemon, around, folder, filled, again)
    if around.friends:
        roster.keys_for(daemon)
        _friends(daemon, around, ids, filled, again)
