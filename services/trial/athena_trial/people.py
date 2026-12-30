"""The people of the trial: the waiting list, invitations, passes given, and an entry erased.

A person's document is kept under the fingerprint of their Google account's number. It has the number and
the address (the owner invites by address), what they have used, and the note they left on the waiting
list, which is the one thing in the store that is in their own words."""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass

from athena_trial import accounts, balance, clock, grants, passes, plans
from athena_trial.contract import PersonState, Standing
from athena_trial.google import Person
from athena_trial.refusal import Refuse
from athena_trial.settings import Settings
from athena_trial.store import Doc, Tx

KIND = "people"
#: The one gift of a person; a second one under this name cannot be given.
GIFT = "gift"


def _never_again(tx: Tx, person_id: str) -> None:
    if tx.get("erased", person_id) is not None:
        raise Refuse("stopped", "This Google account had its trial, and its entry was erased.")


def where(tx: Tx, person_id: str) -> PersonState:
    _never_again(tx, person_id)
    person = tx.get(KIND, person_id)
    if person is None:
        raise Refuse("not_found", "This Google account is not on the list.")
    state: PersonState = person["state"]
    return state


def join(
    tx: Tx, settings: Settings, person_id: str, who: Person, note: str | None, now: float
) -> PersonState:
    """Puts a person on the waiting list. Somebody who is on it can change their note, and nothing else."""
    _never_again(tx, person_id)
    if note is not None and len(note) > settings.note_chars:
        raise Refuse("not_allowed", f"A note has at most {settings.note_chars} characters.")
    person = tx.get(KIND, person_id)
    if person is None:
        person = {
            "state": "waiting",
            "google": who.number,
            "email": who.email,
            "joined": int(now),
            "grants": [],
            "holds": {},
        }
    elif person["state"] != "waiting" or note is None:
        found: PersonState = person["state"]
        return found
    if note is not None:
        person["note"] = note
    tx.put(KIND, person_id, person)
    return "waiting"


def invite(tx: Tx, settings: Settings, person_id: str, now: float) -> None:
    person = tx.get(KIND, person_id)
    if person is None or person["state"] != "waiting":
        raise Refuse("not_found", "Only somebody who waits can be invited.")
    if accounts.packages_left(tx, settings, now) < 1:
        raise Refuse("paused", "The credits left cover no further package.")
    tx.put(KIND, person_id, {**person, "state": "invited", "invited": int(now)})


def stop(tx: Tx, person_id: str) -> bool:
    person = tx.get(KIND, person_id)
    if person is None or person["state"] == "stopped":
        return False
    tx.put(KIND, person_id, {**person, "state": "stopped", "before": person["state"]})
    return True


def start(tx: Tx, person_id: str) -> bool:
    person = tx.get(KIND, person_id)
    if person is None or person["state"] != "stopped":
        return False
    before = person.pop("before")
    tx.put(KIND, person_id, {**person, "state": before})
    return True


def redeem(
    tx: Tx,
    settings: Settings,
    door: str,
    code_fingerprint: str,
    verifier: str,
    public_key: str,
    pass_fingerprint: str,
    now: float,
) -> Standing | None:
    """A code for a pass. None is a wrong code: that has to be written down, so it does not raise."""
    passes.door_open(tx, door, now)
    code = tx.get("codes", code_fingerprint)
    if code is None or code["until"] <= now or not passes.fits(code, verifier):
        passes.wrong_try(tx, settings, door, now)
        return None
    person_id = code["person"]
    person = tx.get(KIND, person_id)
    if person is None or person["state"] == "waiting":
        raise Refuse("not_invited")
    if person["state"] == "stopped":
        raise Refuse("stopped")
    if settings.paused:
        raise Refuse("paused")
    if not any(g["id"] == GIFT for g in person["grants"]):
        person["gift_account"] = accounts.for_new_person(tx, settings, now)
        person["grants"].append(grants.new("gift", GIFT, settings.gift_micro))
    if person.get("pass"):
        tx.drop("passes", person["pass"])
    tx.drop("codes", code_fingerprint)
    person.pop("code", None)
    person |= {"state": "active", "pass": pass_fingerprint}
    tx.put("passes", pass_fingerprint, {"person": person_id, "public_key": public_key, "given": int(now)})
    tx.put(KIND, person_id, person)
    return balance.standing(tx, settings, person, now)


def give_back(tx: Tx, person_id: str) -> None:
    person = tx.get(KIND, person_id)
    if person is not None and person.get("pass"):
        tx.drop("passes", person.pop("pass"))
        tx.put(KIND, person_id, person)


def standing(tx: Tx, settings: Settings, person_id: str, now: float) -> Standing:
    person = tx.get(KIND, person_id)
    if person is None:
        raise Refuse("pass_unknown")
    balance.close_lost(tx, person_id, person, now)
    return balance.standing(tx, settings, person, now)


@dataclass
class Erased:
    """What is left to do once an entry is gone: profiles at Anthropic by account, and words to the owner."""

    profiles: list[tuple[str, str]]
    notes: list[plans.Note]


def erase(tx: Tx, person_id: str, now: float, ended: Collection[str] = (), closed: str = "") -> Erased | None:
    """Takes a person's entry away; their calls follow in `forget_calls`. Calls that still run are spent in
    full: nobody is left to settle them with. Whoever was more than waiting leaves the fingerprint of their
    Google account, so that one person has one trial.

    `ended` are the plans and `closed` the page the payment service has ended. When there is another one by
    now nothing is erased and the answer is None: nobody is left who pays for nothing."""
    person = tx.get(KIND, person_id)
    if person is None:
        return Erased([], [])
    going = {name for name, plan in person.get("plans", {}).items() if plan["status"] != "over"}
    if not going <= set(ended) or person.get("checkout", {}).get("key", "") != closed:
        return None
    balance.close_lost(tx, person_id, person, None)
    notes = plans.erase(tx, person, now)
    for kind, held in (("passes", "pass"), ("codes", "code")):
        if person.get(held):
            tx.drop(kind, person[held])
    tx.drop(KIND, person_id)
    if person["state"] != "waiting" and person.get("before") != "waiting":
        tx.put("erased", person_id, {"on": clock.day(now)})
    profiles: dict[str, Doc] = person.get("profiles", {})
    return Erased([(name, str(p["id"])) for name, p in profiles.items() if p.get("id")], notes)


def forget_calls(tx: Tx, person_id: str, at_most: int = 200) -> int:
    """Deletes calls of somebody who is erased; how many. The accounts' sums stay, they name nobody."""
    found = tx.find("calls", "person", person_id)[:at_most]
    for key, _ in found:
        tx.drop("calls", key)
    return len(found)
