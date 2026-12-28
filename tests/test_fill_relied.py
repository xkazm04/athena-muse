"""What others rely on is never concluded, from every side: the words, the shape of the field, and what the
second reader has to show before one of them stands."""

from __future__ import annotations

from typing import Any

import pytest

import fill_kit as kit
from athena.app import Daemon
from athena.contracts import PageRecord
from athena.fill import relied, witness
from pages_kit import call

DAY = "2027-01-11"


@pytest.mark.parametrize(
    ("text", "family"),
    [
        ("Contract signed by Anna", "signed"),
        ("The label is checked", "checked"),
        ("free from nuts", "safe"),
        ("nut-free", "safe"),
        ("The bank agreed", "agreed"),
        ("Invoice sent on Monday", "sent"),
        ("allowed to drive", "allowed"),
        ("Miete bezahlt", "paid"),
        ("Nussfrei", "safe"),
        ("Smlouva podepsána", "signed"),
        ("zaplaceno", "paid"),
        ("مدفوع", "paid"),
        ("Not signed yet, but the deposit is paid", "paid"),
    ],
)
def test_a_word_others_rely_on_is_heard(text: str, family: str) -> None:
    assert family in relied.says(text)


@pytest.mark.parametrize(
    "text",
    [
        "Get the lease signed",
        "not signed yet",
        "Ask whether it is safe",
        "Is it paid?",
        "once it is paid",
        "nezaplaceno",
        "غير مدفوع",
        "nicht bezahlt",
        "sentence of the day",
        "Pay the rent",
        "Sign the lease",
        "Note what each flat has paid",
        "Ask how much was paid",
        "The office sends a letter",
    ],
)
def test_what_is_still_to_come_states_nothing(text: str) -> None:
    assert relied.says(text) == set()


@pytest.mark.parametrize(
    ("field", "v", "relies"),
    [
        ({"key": "paid", "label": "zaplaceno", "type": "yes_no"}, True, True),
        ({"key": "paid", "label": "zaplaceno", "type": "yes_no"}, False, False),
        ({"key": "paid_on", "label": "day", "type": "day"}, "2027-01-02", True),
        ({"key": "pay_by", "label": "to be paid by", "type": "day"}, "2027-02-02", False),
        ({"key": "pay_from", "label": "paid from month", "type": "number"}, 3, False),
        ({"key": "free", "label": "free from nuts", "type": "yes_no"}, True, True),
        ({"key": "note", "label": "note", "type": "words"}, "Loan approved by the bank", True),
        ({"key": "note", "label": "note", "type": "words"}, "Ask the bank", False),
        ({"key": "dose", "label": "dose", "type": "words", "careful": True}, "5 mg", True),
        ({"key": "s", "label": "s", "type": "choice", "choices": ["open", "paid"]}, "paid", True),
        ({"key": "s", "label": "s", "type": "choice", "choices": ["open", "paid"]}, "open", False),
        ({"key": "ok", "label": "label checked", "type": "choice", "choices": ["no", "yes"]}, "yes", True),
    ],
)
def test_the_field_says_it_as_well_as_the_word(field: dict[str, Any], v: Any, relies: bool) -> None:
    assert bool(relied.rests(field, v)) is relies


def test_how_something_stands_is_known_by_its_shape_in_any_language() -> None:
    done = {"key": "stav", "label": "stav", "type": "choice", "choices": ["čeká", "hotovo"], "start": "čeká"}
    assert relied.state(done, "hotovo") and not relied.state(done, "čeká")
    watered = {"key": "last", "label": "naposledy", "type": "day"}
    often: dict[str, Any] = {"key": "often", "label": "jak často", "type": "rhythm", "last": "last"}
    assert relied.state(watered, "2027-01-02", {"fields": [watered, often]})
    assert not relied.state(watered, "2027-01-02", {"fields": [watered]})


# --- the second reader ------------------------------------------------------------------------------------


def person(key: str, **fields: Any) -> PageRecord:
    return {
        "kind": "person",
        "key": key,
        "fields": {"name": key.title(), **fields},
        "source": {"origin": "person", "day": DAY},
        "changed": DAY,
        "turn": 1,
    }


def read(daemon: Daemon, said: str, answer: Any, *records: PageRecord) -> dict[tuple[str, str], str]:
    space, engine = kit.made(daemon), kit.Script(reads=answer)
    talk = f'They said: "{said}"'
    found = witness.read(call(daemon, space, engine), talk, kit.workshop(), list(records), DAY)
    return {(c.record, c.field): c.weight for c in found}


def vouch(*them: tuple[str, str, str]) -> dict[str, Any]:
    return {"claims": [], "relied": [{"record": r, "field": f, "words": w} for r, f, w in them]}


ANNA, BEN = ("person:anna", "paid"), ("person:ben", "paid")


def test_their_own_words_let_it_stand(daemon: Daemon) -> None:
    given = vouch((*ANNA, "Anna has paid"))
    assert read(daemon, "Anna has paid. Ben comes too.", given, person("anna", paid=True)) == {}


def test_without_words_it_does_not_stand_even_when_nothing_is_claimed(daemon: Daemon) -> None:
    found = read(daemon, "Anna comes.", vouch(), person("anna", paid=True))
    assert found == {ANNA: "harm"}


@pytest.mark.parametrize(
    ("said", "words"),
    [
        ("Anna comes.", "Anna has paid"),  # words nobody said
        ("Anna will have paid by Friday, I hope.", "Anna will have paid by Friday"),
        ("Anna has not paid.", "Anna has not paid"),
        ("Has Anna paid?", "Anna paid"),
        ("Anna brings the money.", "Anna brings the money"),  # does not say it
        ("If Anna paid she can come.", "Anna paid"),
    ],
)
def test_words_that_do_not_say_it_do_not_help(daemon: Daemon, said: str, words: str) -> None:
    assert read(daemon, said, vouch((*ANNA, words)), person("anna", paid=True)) == {ANNA: "harm"}


def test_one_who_paid_does_not_make_the_other_paid(daemon: Daemon) -> None:
    both = person("anna", paid=True), person("ben", paid=True)
    said = "Anna has paid. Ben comes too."
    given = vouch((*ANNA, "Anna has paid"), (*BEN, "Anna has paid"))
    assert read(daemon, said, given, *both) == {BEN: "harm"}


def test_a_total_is_not_its_parts_and_all_is_all(daemon: Daemon) -> None:
    both = person("anna", paid=True), person("ben", paid=True)
    given = vouch((*ANNA, "2 of 3 have paid"), (*BEN, "2 of 3 have paid"))
    assert set(read(daemon, "2 of 3 have paid.", given, *both)) == {ANNA, BEN}
    given = vouch((*ANNA, "they have all paid"), (*BEN, "they have all paid"))
    assert read(daemon, "they have all paid.", given, *both) == {}
    given = vouch((*ANNA, "all paid but Ben"), (*BEN, "all paid but Ben"))
    assert ANNA in read(daemon, "all paid but Ben.", given, *both)


def test_a_no_to_all_of_it_is_a_no_to_each(daemon: Daemon) -> None:
    both = person("anna", paid=False), person("ben", paid=False)
    given = vouch((*ANNA, "Nobody has paid"), (*BEN, "Nobody has paid"))
    assert read(daemon, "Nobody has paid yet.", given, *both) == {}
    yes = person("anna", paid=True), person("ben", paid=True)
    assert set(read(daemon, "Nobody has paid yet.", given, *yes)) == {ANNA, BEN}


def test_her_own_question_is_no_witness(daemon: Daemon) -> None:
    space, engine = kit.made(daemon), kit.Script(reads=vouch((*ANNA, "Anna has paid")))
    talk = 'They said: "A workshop"\n\nAthena asked: So Anna has paid\nAnswer: 40 (they left it to Athena)'
    step = call(daemon, space, engine)
    [found] = witness.read(step, talk, kit.workshop(), [person("anna", paid=True)], DAY)
    assert found.weight == "harm"


def test_a_yes_to_her_question_is_their_word(daemon: Daemon) -> None:
    space, engine = kit.made(daemon), kit.Script(reads=vouch((*ANNA, "yes")))
    step = call(daemon, space, engine)
    talk = 'They said: "A workshop"\n\nAthena asked: Has Anna paid?\nIn their words: "yes"'
    assert witness.read(step, talk, kit.workshop(), [person("anna", paid=True)], DAY) == []


def test_what_keeps_somebody_safe_stands_in_their_words_only(daemon: Daemon) -> None:
    nuts = ("person:ben", "nuts")
    given = vouch((*nuts, "Ben eats no nuts"))
    assert read(daemon, "Ben eats no nuts.", given, person("ben", nuts="nuts")) == {}
    assert read(daemon, "Ben eats no nuts.", given, person("ben", nuts="nuts and sesame")) == {nuts: "harm"}


def test_a_loose_claim_on_what_others_rely_on_makes_no_draft(daemon: Daemon) -> None:
    claims = [{"record": "person:anna", "field": "paid", "why": "a bit far", "weight": "loose"}]
    given = {"claims": claims, "relied": []}
    assert read(daemon, "Anna has paid.", given, person("anna", paid=True)) == {ANNA: "wrong"}


def test_a_draft_that_states_what_others_rely_on_is_harm_though_nobody_names_it(daemon: Daemon) -> None:
    draft: PageRecord = {**person("anna", note="Deposit paid"), "guessed": ["note"]}
    assert read(daemon, "Anna comes.", vouch(), draft) == {("person:anna", "note"): "harm"}
