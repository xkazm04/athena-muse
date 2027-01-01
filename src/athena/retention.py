"""What a project keeps, for how long, and what closing it stopped (ADR 0049).

`close` runs once a project is closed: it revokes its outside agents and ends every lease on it, stops its
routines (each one on is paused; their runs stay), takes this copy out of a project that is on several
computers of the person (ADR 0206), pauses its live twin and withdraws the cards waiting in
it (ADR NEXT-O), and answers what it did. It only ever stops what still runs, so it runs again at no cost:
on every close, the first or a repeated one, and for every closed project at startup (`finish_closes`),
which is how a close cut off before its cleanup finished is finished (ADR 0060). The closed phase is its
record.

`statement` says what the project keeps: `gather` counts each kind of row it holds from the store,
`build` (pure) turns the counts into plain lines with how long each stays. Erasing (`Spaces.erase`)
removes everything but what `ERASE` names: the cost of its model calls, under no project, and the ids
of its facts without their words (ADR 0058).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import TYPE_CHECKING

from athena.codes import Said, codes, said, texts
from athena.contracts import RUNS_KEPT, Card, Retention, RetentionLine
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

_ERASE = said("retention.erase")
_ELSEWHERE = said("retention.elsewhere")
_NOTHING_NEW = said("retention.stopped.nothing_new")
ERASE = _ERASE.text
ELSEWHERE = _ELSEWHERE.text
NOTHING_NEW = _NOTHING_NEW.text
TWIN_CLOSED = "The project is closed."
#: The cards whose owner keeps what it made only on a no: a run's work, a person waiting to join.
_DECLINED = frozenset({"run_merge", "people_admit"})


@dataclass(frozen=True)
class Stopped:
    """What one close did: agents revoked, routines stopped, the twin paused."""

    agents: int = 0
    routines: int = 0
    twin: bool = False
    cards: int = 0

    @property
    def anything(self) -> bool:
        """Whether this close stopped something that still ran."""
        return bool(self.agents or self.routines or self.twin or self.cards)


@dataclass(frozen=True)
class Held:
    """What a project holds, counted from the store, and how long an exchange stays."""

    facts: int = 0
    episodes: int = 0
    trash: int = 0
    past: int = 0
    turns: int = 0
    cards: int = 0
    records: int = 0
    files: int = 0
    drafts: int = 0
    receipts: int = 0
    runs: int = 0
    notes: int = 0
    twin: int = 0
    front: int = 0
    lab: int = 0
    lab_rounds: int = 0
    consults: int = 0
    making: int = 0
    making_steps: int = 0
    episode_days: int | None = None
    withdraws: int = 0  # waiting cards a close would withdraw; 0 once closed


def close(daemon: Daemon, space_id: str) -> Stopped:
    """Ends what a closed project had running: its agents' access (and every lease on it), its routines,
    its live twin and its waiting cards. Stops only what still runs, so running it again stops nothing
    more (ADR 0060)."""
    agents = daemon.agents.close_space(space_id)
    daemon.runs.close_space(space_id)  # a run there ends at once
    daemon.helping.close_space(space_id)  # and what runs there for a paired computer
    daemon.swarms.close_space(space_id)  # and so do several
    if daemon.both.is_on(space_id):  # this copy goes on by itself; the others are theirs to close
        daemon.both.stop(space_id)
    routines = 0
    for routine in daemon.routines.of_space(space_id):
        if routine["state"] == "on":
            daemon.routines.change(routine["id"], {"state": "paused"})
            routines += 1
    twin = False
    twin_id = daemon.twins.of_space(space_id)
    if twin_id is not None and daemon.twins.row(twin_id)["state"] == "live":
        daemon.twins.put(twin_id, state="paused", paused_because=TWIN_CLOSED)
        twin = True
    return Stopped(agents=agents, routines=routines, twin=twin, cards=withdraw_cards(daemon, space_id))


def _withdrawable(daemon: Daemon, space_id: str) -> list[Card]:
    """The project's waiting cards a close withdraws. A twin's send that may have gone stays: it is how
    Athena still looks for that message, and declining it is the person's to do."""
    return [
        c
        for c in daemon.gate.list("waiting", space_id)
        if not (c["action"] == "twin_send" and c["args"].get("pending"))
    ]


def _tell_twin(daemon: Daemon, card: Card) -> None:
    """A twin's card ends as a decline ends it, except that nothing was judged: the person said no to
    the project, not to the draft."""
    from athena.twins import missions, web

    args = {k: v for k, v in card["args"].items() if k != "draft"}
    if card["action"] in missions.TWIN_ACTIONS:
        missions.declined(daemon, {**card, "args": args})
    elif card["action"] == "twin_send_web":
        web.declined(daemon, card)


def withdraw_cards(daemon: Daemon, space_id: str) -> int:
    """Withdraws the cards waiting in a closed project, saying why; reopening brings none back. One
    being signed now is not waiting, so it is left to its run. Answers how many."""
    done = 0
    for _ in range(3):  # a twin told of its draft may file the note of its outcome
        waiting = _withdrawable(daemon, space_id)
        if not waiting:
            break
        for card in waiting:
            tried = bool(card["args"].get("interrupted") or card["args"].get("pending"))
            why = said("retention.card.closed.tried" if tried else "retention.card.closed").text
            if not daemon.gate.withdraw(card["id"], why, declined=card["action"] in _DECLINED):
                continue
            done += 1
            try:
                _tell_twin(daemon, card)
            except ApiError as e:
                log.warning("a twin was not told its card was withdrawn (%s)", e.error)
    return done


def finish_closes(daemon: Daemon) -> int:
    """At startup: `close` for every closed project, so a close the app was cut off in the middle of is
    finished (ADR 0060). A project that fails is logged and left for the next start; the others still
    run. Answers how many projects had something left to stop."""
    finished = 0
    for row in daemon.store.query("SELECT id FROM spaces WHERE phase = 'closed'"):
        try:
            finished += close(daemon, row["id"]).anything
        except Exception:  # one project's cleanup never keeps the daemon from starting
            log.exception("finishing the close of %s", row["id"])
    daemon.agents.set_aside_left(daemon)  # every lease ended with the last run of the app
    return finished


def _count(daemon: Daemon, sql: str, space_id: str) -> int:
    return int(daemon.store.query(sql, (space_id,))[0][0])


def gather(daemon: Daemon, space_id: str) -> Held:
    """The project's rows, counted. ApiError("unknown_ref") for a project not on record."""
    daemon.spaces.get(space_id)  # unknown_ref first

    def rows(table: str, where: str = "") -> int:
        return _count(daemon, f"SELECT COUNT(*) FROM {table} WHERE space_id = ?{where}", space_id)

    return Held(
        facts=rows("memory", " AND kind = 'fact'"),
        episodes=rows("memory", " AND kind = 'episode'"),
        trash=rows("memory_trash"),
        past=rows("memory_was"),
        turns=rows("turns"),
        cards=rows("cards"),
        records=rows("records"),
        files=rows("files"),
        drafts=rows("drafts"),
        receipts=rows("receipts"),
        runs=rows("routine_runs"),
        notes=rows("agent_notes"),
        twin=rows("twins"),
        front=rows("front_pages"),
        lab=rows("labs"),
        lab_rounds=rows("lab_rounds"),
        consults=rows("consults"),
        making=rows("makings"),
        making_steps=rows("making_steps"),
        episode_days=daemon.settings.episode_days(),
        withdraws=0 if daemon.spaces.phase(space_id) == "closed" else len(_withdrawable(daemon, space_id)),
    )


def _line(what: str, count: int, kept: Said) -> RetentionLine:
    named = said(f"retention.what.{what}")
    return {
        "what": named.text,
        "count": count,
        "kept": kept.text,
        "what_code": named.code,
        "kept_code": kept.code,
    }


def build(space_id: str, held: Held, stopped: list[Said]) -> Retention:
    """The statement from the counts alone: each kind the project holds (none listed at 0), how long
    it stays, what was stopped, what is elsewhere and what erasing does. Pure."""
    erased = said("retention.kept.erased")
    exchanges = (
        said("retention.kept.swept", n=held.episode_days)
        if held.episode_days is not None
        else said("retention.kept.deleted")
    )
    if stopped and held.withdraws:  # what a close would do, stated before it (develop's preview)
        stopped = [*stopped, said("retention.stopped.cards", n=held.withdraws)]
    lines = [
        _line("facts", held.facts, said("retention.kept.deleted")),
        _line("episodes", held.episodes, exchanges),
        _line("trash", held.trash, said("retention.kept.trash")),
        _line("past", held.past, said("retention.kept.past")),
        _line("turns", held.turns, erased),
        _line("cards", held.cards, erased),
        _line("records", held.records, erased),
        _line("files", held.files, said("retention.kept.files")),
        _line("drafts", held.drafts, erased),
        _line("receipts", held.receipts, erased),
        _line("runs", held.runs, said("retention.kept.runs", n=RUNS_KEPT)),
        _line("notes", held.notes, erased),
        _line("twin", held.twin, erased),
        _line("front", held.front, erased),
        _line("lab", held.lab, erased),
        _line("lab_rounds", held.lab_rounds, erased),
        _line("consults", held.consults, erased),
        _line("making", held.making, erased),
        _line("making_steps", held.making_steps, erased),
    ]
    return {
        "space_id": space_id,
        "kept": [line for line in lines if line["count"] > 0],
        "stopped": texts(stopped),
        "elsewhere": ELSEWHERE,
        "erase": ERASE,
        "stopped_code": codes(stopped),
        "elsewhere_code": _ELSEWHERE.code,
        "erase_code": _ERASE.code,
    }


def done_said(stopped: Stopped) -> list[Said]:
    """What one close did, with its codes."""
    out = [_NOTHING_NEW]
    if stopped.routines:
        out.append(said("retention.stopped.routines", n=stopped.routines))
    if stopped.agents:
        out.append(said("retention.stopped.agents", n=stopped.agents))
    if stopped.twin:
        out.append(said("retention.stopped.twin"))
    if stopped.cards:
        out.append(said("retention.stopped.cards", n=stopped.cards))
    return out


def done_lines(stopped: Stopped) -> list[str]:
    """What one close did, in plain words."""
    return texts(done_said(stopped))


def standing_lines(daemon: Daemon, space_id: str) -> list[Said]:
    """What stands stopped in a closed project, read from the store; [] for one that is not closed."""
    if daemon.spaces.phase(space_id) != "closed":
        return []
    out = [_NOTHING_NEW, said("retention.standing.agents")]
    paused = sum(1 for r in daemon.routines.of_space(space_id) if r["state"] == "paused")
    if paused:
        out.append(said("retention.standing.routines", n=paused))
    twin_id = daemon.twins.of_space(space_id)
    if twin_id is not None and daemon.twins.row(twin_id)["state"] != "live":
        out.append(said("retention.standing.twin"))
    return out


def statement(daemon: Daemon, space_id: str, stopped: list[Said] | None = None) -> Retention:
    """What the project keeps and for how long; `stopped` says what was just stopped (a close), else
    what stands stopped is read from the store."""
    held = gather(daemon, space_id)
    return build(space_id, held, stopped if stopped is not None else standing_lines(daemon, space_id))
