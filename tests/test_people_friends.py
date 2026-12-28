"""Which friends' Athenas are there now (ADR 0118): who is a friend, what proves that they are there, and what
a question costs and leaves alone. Each person is a whole daemon; what is asked travels over real sockets."""

from __future__ import annotations

import json
import socket
import time
from collections.abc import Callable, Iterator
from datetime import datetime, timedelta
from typing import Any

import pytest

from athena import clock
from athena.contracts import FriendItem, FriendsAnswer
from athena.people import delivery, friends, links, members, roster, streams
from athena.people.friends import Friends
from peer_kit import Two, two
from people_net_kit import Person, join_by_bundles, people, shared, typed

__all__ = ["people", "two"]

MINUTE = timedelta(minutes=1)
ROUND_DUE = timedelta(seconds=delivery.HELLO_S + 1)  # the delivery tries everyone again, news or not


class Clock:
    """The real time, moved on by the test."""

    def __init__(self) -> None:
        self.ahead = timedelta(0)
        self.real = clock.now

    def __call__(self) -> datetime:
        return self.real() + self.ahead


@pytest.fixture
def later(monkeypatch: pytest.MonkeyPatch) -> Clock:
    made = Clock()
    monkeypatch.setattr(clock, "now", made)
    return made


@pytest.fixture
def pair(people: Callable[..., Person], later: Clock) -> Iterator[tuple[Person, Person, str]]:
    """Olga, and Ada who is in her project. Each knows the other's address, and nothing is delivered any more
    by itself: only what a test asks for goes between them."""
    olga, ada = people("olga"), people("ada")
    _, share = shared(olga, "Lumen")
    join_by_bundles(olga, ada, share)
    alone(olga, ada)
    yield olga, ada, share


def alone(*people: Person) -> None:
    for person in people:
        running = delivery.deliverer_of(person.daemon)
        assert running is not None and person.host is not None
        running.close()
        person.host.reconcile()
        assert person.host.bound is not None
    for person in people:  # as after a start, once the last parcel in hand arrived
        person.daemon.friends = Friends()


def shares_nothing(person: Person, *, listens: bool) -> None:
    """Every shared project is gone from this computer. Its listener then closes at the next tick, unless
    something else holds it up (a paired phone; here the beacon)."""
    assert person.host is not None
    person.host.beacon = listens
    person.store.run("DELETE FROM people_projects")
    person.store.run("DELETE FROM people_offers")
    person.host.reconcile()  # the tick, now: whether she listens is no race with the question
    assert (person.host.bound is not None) is listens


def seen(answer: FriendsAnswer) -> dict[str, FriendItem]:
    typed("FriendsAnswer", answer)
    for item in answer["items"]:
        typed("FriendItem", item)
        for project in item["projects"]:
            typed("FriendProject", project)
    assert answer["online"] == sum(i["state"] == "online" for i in answer["items"])
    return {i["name"]: i for i in answer["items"]}


def look(person: Person) -> dict[str, FriendItem]:
    return seen(person.get("/people/friends"))


def ask(person: Person) -> dict[str, FriendItem]:
    return seen(person.post("/people/friends/ask"))


def told(person: Person) -> list[str]:
    heard: list[str] = []
    person.daemon.events.listen(lambda e: heard.append(e["type"]) if e["type"] == "friends" else None)
    return heard


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Each parcel that went out to an address."""
    made: list[str] = []
    real = delivery.call

    def counted(url: str, *args: Any, **kw: Any) -> Any:
        made.append(url)
        return real(url, *args, **kw)

    monkeypatch.setattr(delivery, "call", counted)
    return made


# --- whether they are there ---------------------------------------------------------------------------


def test_a_friend_is_online_while_their_athena_answers(
    pair: tuple[Person, Person, str], later: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada, share = pair
    news, hers = told(olga), told(ada)
    before = look(olga)["Ada"]
    assert before["state"] == "away"  # after a start nobody answered yet: that they did once is no proof
    assert before["projects"] == [{"space_id": olga.space_of(share), "name": "Album"}]
    assert news == []

    assert ask(olga)["Ada"]["state"] == "online"
    assert news == ["friends"] and look(olga)["Ada"]["heard"]
    # Ada was written to, which only Olga's Athena can do: she is there for Ada too, who asked nobody.
    assert look(ada)["Olga"]["state"] == "online" and hers == ["friends"]

    assert ada.host is not None
    ada.host.close()
    monkeypatch.setattr(friends, "ASK_S", 0.4)  # Windows takes two seconds to say that nobody listens
    later.ahead += MINUTE
    assert ask(olga)["Ada"]["state"] == "away" and news == ["friends", "friends"]
    later.ahead += MINUTE
    assert ask(olga)["Ada"]["state"] == "away" and news == ["friends", "friends"]  # still away is no news


def test_an_answer_stands_for_two_rounds(pair: tuple[Person, Person, str], later: Clock) -> None:
    olga, _, _ = pair
    ask(olga)
    later.ahead += 2 * MINUTE
    assert look(olga)["Ada"]["state"] == "online"
    later.ahead += MINUTE
    assert look(olga)["Ada"]["state"] == "away"
    olga.daemon.usage.params.set("friends_ask_min", 10)
    assert look(olga)["Ada"]["state"] == "online"
    assert olga.get("/people/friends")["every_s"] == 600


def test_nobody_is_asked_twice_in_a_round(
    pair: tuple[Person, Person, str], later: Clock, calls: list[str]
) -> None:
    olga, ada, _ = pair
    ask(olga)
    ask(olga)
    ask(ada)  # Olga's question was enough for Ada
    assert calls == [f"http://127.0.0.1:{ada.port}"]
    later.ahead += MINUTE
    look(olga)
    assert len(calls) == 1  # to look asks nobody
    ask(olga)
    assert len(calls) == 2


def test_no_answer_costs_the_delivery_nothing(
    pair: tuple[Person, Person, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada, share = pair
    assert ada.host is not None
    ada.host.close()
    monkeypatch.setattr(friends, "ASK_S", 0.4)
    before = links.link(olga.store, share, ada.fp)
    ask(olga)
    after = links.link(olga.store, share, ada.fp)
    assert (
        (after.tries, after.next_at, after.why)
        == (before.tries, before.next_at, before.why)
        == (0, None, None)
    )


def test_what_is_new_goes_along_with_the_question(pair: tuple[Person, Person, str]) -> None:
    olga, ada, share = pair
    olga.post(f"/people/projects/{share}/requests", {"text": "Shall we meet?"})
    streams.publish_all(olga.daemon)
    ask(olga)
    [asked] = ada.get(f"/spaces/{ada.space_of(share)}/records?kind=request")["records"]
    assert asked["body"]["what"] == "Shall we meet?"


def test_one_who_does_not_answer_holds_up_nobody(
    people: Callable[..., Person], later: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(friends, "ASK_S", 0.4)
    olga, ada, xu = people("olga"), people("ada"), people("xu")
    _, share = shared(olga)
    join_by_bundles(olga, ada, share)
    join_by_bundles(olga, xu, share, "Xu")
    alone(olga, ada, xu)
    with socket.create_server(("127.0.0.1", 0)) as deaf:  # takes the call and says nothing
        olga.store.run(
            "UPDATE people_members SET reach = ? WHERE fp = ?", (f"127.0.0.1:{deaf.getsockname()[1]}", ada.fp)
        )
        started = time.monotonic()
        found = ask(olga)
        assert time.monotonic() - started < 3
    assert {n: i["state"] for n, i in found.items()} == {"Xu": "online", "Ada": "away"}
    assert list(found) == ["Xu", "Ada"]  # who is there stands first


# --- who is a friend ------------------------------------------------------------------------------------


def test_with_nobody_there_is_nobody_and_no_key_is_made(people: Callable[..., Person]) -> None:
    olga = people("olga", overlay=False)
    assert ask(olga) == look(olga) == {}
    assert not (olga.root / "olga" / "people").exists()


def test_friends_are_those_parcels_go_between(people: Callable[..., Person]) -> None:
    olga, ada, xu, ben = (people(n, overlay=False) for n in ("olga", "ada", "xu", "ben"))
    _, share = shared(olga)
    join_by_bundles(olga, ada, share)
    join_by_bundles(olga, xu, share, "Xu")
    made = olga.post("/people/invites", {"share_id": share, "role": "viewer"})
    ben.post("/people/offers/import", {"envelope": made["envelope"]})
    ben.post(f"/people/offers/{made['invite_id']}/accept", {"name": "Ben"})
    assert set(look(olga)) == {"Ada", "Xu"}  # an invitation is no friend yet
    assert set(look(ada)) == {"Olga"}  # nothing goes between Ada's computer and Xu's
    assert look(ben) == {}
    olga.delete(f"/people/projects/{share}/members/{xu.fp}")
    assert set(look(olga)) == {"Ada"}


def test_one_friend_in_two_projects_is_one(people: Callable[..., Person]) -> None:
    olga, ada = people("olga", overlay=False), people("ada", overlay=False)
    for project, name in (("Album", "Ada"), ("Garden", "Ada Berg")):
        _, share = shared(olga, project=project)
        join_by_bundles(olga, ada, share, name)
    [(name, found)] = look(olga).items()
    assert name == "Ada Berg"  # as they named themselves last
    assert [p["name"] for p in found["projects"]] == ["Album", "Garden"]


def test_a_friend_without_an_address_is_known_by_file_only(
    people: Callable[..., Person], calls: list[str]
) -> None:
    olga, ada = people("olga"), people("ada", overlay=False)
    _, share = shared(olga)
    join_by_bundles(olga, ada, share)
    found = ask(olga)["Ada"]
    assert (found["state"], calls) == ("by_file", [])
    assert found["heard"]  # when the file came


def test_a_friend_that_refuses_is_named_so_and_left_to_the_delivery(
    pair: tuple[Person, Person, str], later: Clock, calls: list[str]
) -> None:
    olga, ada, share = pair
    shares_nothing(ada, listens=True)
    assert ask(olga)["Ada"]["state"] == "refused" and len(calls) == 1
    held = links.link(olga.store, share, ada.fp)
    assert held.refused and held.next_at  # the delivery tries again, at its own pace
    later.ahead += MINUTE
    assert ask(olga)["Ada"]["state"] == "refused" and len(calls) == 1


def test_a_refusal_stands_while_nobody_answers_and_ends_when_they_are_heard(
    pair: tuple[Person, Person, str], later: Clock
) -> None:
    olga, ada, share = pair
    assert olga.host is not None
    kept = [tuple(r) for r in ada.store.query("SELECT * FROM people_projects")]
    shares_nothing(ada, listens=True)
    assert ask(olga)["Ada"]["state"] == "refused"
    shares_nothing(ada, listens=False)
    later.ahead += ROUND_DUE
    assert delivery.Deliverer(olga.host, olga.daemon).round().unreachable == 1
    assert look(olga)["Ada"]["state"] == "refused"  # not away: she said no, and nothing since
    held = links.link(olga.store, share, ada.fp)
    assert (held.why, held.tries) == ("unknown_member", 2)
    assert olga.standing(share)["Ada"]["state"] == "refused"

    marks = ", ".join("?" * len(kept[0]))
    ada.store.run(f"INSERT INTO people_projects VALUES ({marks})", kept[0])
    assert ada.host is not None
    ada.host.reconcile()
    later.ahead += ROUND_DUE
    assert delivery.Deliverer(olga.host, olga.daemon).round().exchanged == 1
    assert look(olga)["Ada"]["state"] == "online"


def test_who_stopped_listening_before_a_question_never_refused(
    pair: tuple[Person, Person, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada, _ = pair
    monkeypatch.setattr(friends, "ASK_S", 0.4)
    shares_nothing(ada, listens=False)
    assert ask(olga)["Ada"]["state"] == "away"  # nobody is told of an erased project (ADR 0066)


def test_the_persons_other_computer_is_no_friend(two: Two) -> None:
    space = two.desk.spaces.create({"name": "Album"})["id"]
    share = streams.share(two.desk, space, "Olga")
    two.look(two.desk)
    assert two.desk.settings.get(friends.OWN_KEY) == ""  # the laptop shares nothing and has no key to name
    mine, laptop = roster.keys_for(two.desk), roster.keys_for(two.laptop)
    made = members.invite(two.desk.store, mine, share, "contributor", 7)
    members.import_offer(two.laptop.store, laptop.fingerprint, made["envelope"])
    members.accept_offer(two.laptop.store, laptop, made["invite_id"], "Olga's laptop")
    two.desk.store.run(
        "INSERT INTO people_members(share_id, fp, name, pub, role, state, added, rank) "
        "VALUES (?, ?, 'Olga''s laptop', ?, 'contributor', 'active', ?, 1)",
        (share, laptop.fingerprint, laptop.public_b64, clock.now_iso()),
    )
    assert [i["name"] for i in two.desk.friends.view(two.desk)["items"]] == ["Olga's laptop"]
    two.look(two.desk)
    assert json.loads(two.desk.settings.get(friends.OWN_KEY)) == [laptop.fingerprint]
    assert two.desk.friends.view(two.desk)["items"] == []
    two.peers(two.laptop).close()
    two.look(two.desk)
    assert two.desk.friends.view(two.desk)["items"] == []  # it is still theirs when it is off


def test_a_computer_names_its_key_only_as_a_key(two: Two) -> None:
    hear = two.peers(two.desk).presence.readers[-1]
    for bad in (None, 7, "ada", "F" * 64, "0" * 63, ["0" * 64]):
        hear("dev_bbbbbbbbbbbb", 200, {"person": bad})
    hear("dev_bbbbbbbbbbbb", 0, None)
    assert two.desk.settings.get(friends.OWN_KEY) == ""
