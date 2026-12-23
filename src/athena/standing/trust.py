"""The signature that lets a schedule read its site (LIFECYCLE.md, 2 and 5: a signature is asked when she
would read something that needs a grant).

A schedule may name a page on a site its project does not trust. The routine is then there but reads
nothing, and one `site_trust` card per project and site waits for the person. Signing it trusts that
site for that project (ADR 0014's trust list), so her browser may open and read it; a hand that changes
something there still files its own card. The card is filed by the daemon and offered to no model and no
outside client as a tool.

Declined, the schedules stay and read nothing; adding one again asks again. Removing the last schedule
that wanted the site takes the card with it, and takes back the trust the signature gave."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.browser import sites
from athena.codes import said
from athena.contracts import ActionName, Card, Routine

if TYPE_CHECKING:
    from athena.app import Daemon

ACTION: ActionName = "site_trust"


def _wanting(daemon: Daemon, space_id: str, origin: str) -> list[Routine]:
    """The project's schedules that read `origin`."""
    return [
        r
        for r in daemon.routines.of_space(space_id)
        if r["kind"] == "fetch" and sites.origin_of(r.get("url", "")) == origin
    ]


def waiting(daemon: Daemon, space_id: str, origin: str) -> Card | None:
    """The card that would trust `origin` for this project, while it waits."""
    for card in daemon.gate.list("waiting"):
        if card["action"] == ACTION and card["space_id"] == space_id and card["args"].get("origin") == origin:
            return card
    return None


def ask(daemon: Daemon, space_id: str, origin: str, url: str, name: str) -> Card:
    """Files the card for the schedule `name`, or answers the one already waiting for this site."""
    found = waiting(daemon, space_id, origin)
    if found is not None:
        return found
    args = {"origin": origin, "url": url, "schedule": name}
    return daemon.gate.file(
        space_id, ACTION, args, said("cards.site.trust", site=sites.host_of(origin), name=name)
    )


def moved(daemon: Daemon, routine: Routine, url: str) -> None:
    """The schedule's page is at `url` now, on a site the project does not trust: one card asks for it,
    and signing it moves the schedule there. None while one waits for that site, none once declined."""
    space_id, origin, was = routine["space_id"], sites.origin_of(url), routine.get("url", "")
    if waiting(daemon, space_id, origin) is not None:
        return
    for card in daemon.gate.list("declined"):
        args = card["args"]
        if card["action"] == ACTION and args.get("routine") == routine["id"] and args.get("origin") == origin:
            return
    args = {"origin": origin, "url": url, "schedule": routine["name"], "was": was, "routine": routine["id"]}
    label = said(
        "standing.moved.card",
        to=sites.host_of(origin),
        name=routine["name"],
        was=sites.host_of(sites.origin_of(was)),
    )
    daemon.gate.file(space_id, ACTION, args, label)


def _moving(daemon: Daemon, space_id: str, args: dict[str, Any]) -> list[Routine]:
    """The schedule a card for a moved page would move: still there, still at the address it left."""
    return [
        r
        for r in daemon.routines.of_space(space_id)
        if r["id"] == args.get("routine") and r.get("url") == args.get("was")
    ]


def trust(daemon: Daemon, space_id: str, origin: str, url: str, name: str) -> None:
    """Puts the site on the project's trust list, for a signature just given. `name`: what needs it."""
    site = daemon.sites.add(space_id, origin, "", url, name, for_schedule=True)
    sites.publish(daemon, space_id, site)
    sites.refresh(daemon, space_id)  # whether she is signed in there, when her browser is open


def sign(daemon: Daemon, card: Card) -> str:
    """A signed `site_trust`. Checked again: a card may outlive its schedules or its project."""
    from athena.routines import fetch
    from athena.standing import backstop, schedules

    space_id, args = card["space_id"], card["args"]
    schedules.open_project(daemon, space_id)
    origin, url = sites.probe_address(str(args.get("url", "")))
    moves = _moving(daemon, space_id, args) if "routine" in args else []
    wanted = moves if "routine" in args else _wanting(daemon, space_id, origin)
    if origin != args.get("origin") or not wanted:
        raise _set_aside()
    trust(daemon, space_id, origin, url, str(args.get("schedule", "")))
    for routine in moves:
        fetch.follow(daemon, space_id, routine["id"], str(args.get("was", "")), url)
        revoke(daemon, space_id, sites.origin_of(str(args.get("was", ""))))  # nothing reads it now
    backstop.reconcile(daemon)
    return _done(origin)


def signed(daemon: Daemon, card: Card) -> str | None:
    """What a signed card did, when the site is trusted; None when it is not (it never ran)."""
    origin = str(card["args"].get("origin", ""))
    return _done(origin) if daemon.sites.trusted(card["space_id"], origin) else None


def withdraw(daemon: Daemon, space_id: str, origin: str) -> None:
    """Takes the waiting card away once no schedule of the project reads its site, and the card for a
    moved page once its schedule is gone."""
    for card in daemon.gate.list("waiting"):
        args = card["args"]
        if card["action"] != ACTION or card["space_id"] != space_id:
            continue
        if "routine" in args:
            needed = bool(_moving(daemon, space_id, args))
        else:
            needed = args.get("origin") != origin or bool(_wanting(daemon, space_id, origin))
        if not needed:
            daemon.gate.withdraw(card["id"], said("standing.trust.unneeded").text)


def unmoved(daemon: Daemon, routine: Routine) -> None:
    """The page answers at its own address again: the card for where it had gone is taken away."""
    for card in daemon.gate.list("waiting"):
        if card["action"] == ACTION and card["args"].get("routine") == routine["id"]:
            daemon.gate.withdraw(card["id"], said("standing.moved.back").text)


def revoke(daemon: Daemon, space_id: str, origin: str) -> None:
    """Takes back the trust a schedule was given, once no routine of the project reads its site. A site
    trusted in onboarding is never touched."""
    if not any(sites.origin_of(r.get("url", "")) == origin for r in daemon.routines.of_space(space_id)):
        daemon.sites.release(space_id, origin)


def start(daemon: Daemon) -> None:
    """Hears its cards decided, so the schedules waiting on one say where they stand now."""

    def hear(event: Any) -> None:
        card = event.get("card")
        if event.get("type") != "card_resolved" or card["action"] != ACTION:
            return
        found = _wanting(daemon, card["space_id"], str(card["args"].get("origin", "")))
        moves = card["args"].get("routine")
        found += [
            r for r in daemon.routines.of_space(card["space_id"]) if r["id"] == moves and r not in found
        ]
        for routine in found:
            daemon.routines.publish(routine)

    daemon.events.listen(hear)


def _done(origin: str) -> str:
    return said("standing.trust.done", site=sites.host_of(origin)).text


def _set_aside() -> Exception:
    from athena.gate import SetAside

    return SetAside(said("standing.trust.unneeded").text)
