"""She recalls what matters: the fixed set (tests/memory_recall_set.json), words found through their
forms and marks, a name over a common stem, facts with places of their own, and the time it takes over
5,000 memories."""

from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

from athena import recall_terms, turn
from athena.app import Daemon
from athena.engine import ToolCall
from memory_kit import branch

__all__ = ["branch"]


SET = json.loads((Path(__file__).parent / "memory_recall_set.json").read_text(encoding="utf-8"))


def _ids(daemon: Daemon, query: str, space: str = "") -> list[str]:
    return [r["id"] for r in daemon.memory.recall(space, query)]


def test_the_set_is_what_it_says() -> None:
    assert len(SET["memories"]) >= 80 and len(SET["questions"]) >= 40
    assert {q["lang"] for q in SET["questions"]} == {"en", "cs", "ar"}
    assert any(not q["find"] for q in SET["questions"])


def test_the_fixed_set_is_found_at_eight(daemon: Daemon) -> None:
    """A floor under the measured rate (docs/features/memory.md), over every question."""
    ids = {}
    for m in SET["memories"]:
        write = daemon.memory.write_fact if m["kind"] == "fact" else daemon.memory.append_episode
        ids[write("", m["text"])["id"]] = m["key"]
    hit = asked = 0
    for q in SET["questions"]:
        if q["find"]:
            asked += 1
            got = [ids[i] for i in _ids(daemon, q["q"])][:8]
            hit += all(k in got for k in q["find"])
    assert hit / asked >= 0.85, f"{hit}/{asked}"


@pytest.mark.parametrize(
    ("kept", "asked"),
    [
        ("Moje sestra bydlí v Ostravě", "co víš o mé sestře"),
        ("The dentist is Dr. Kovar", "when are the dentists open"),
        ("السيارة تويوتا بيضاء", "ما نوع سيارتي"),
        ("أحب القهوة بالهيل", "قهوتي"),
        ("سنزور أسوان في الشتاء", "متى نسافر لأسوان"),
        ("المُحَاسِبُ كَرِيمٌ", "محاسبي"),
        ("المحاسب كريم", "المُحَاسِب"),
        ("اسوان في الصعيد", "أسوان"),
        ("Žlutý kůň", "zluty kun"),
    ],
)
def test_a_word_is_found_through_its_forms_and_marks(daemon: Daemon, kept: str, asked: str) -> None:
    daemon.memory.write_fact("", "Something else entirely")
    row = daemon.memory.write_fact("", kept)
    assert _ids(daemon, asked) == [row["id"]]


def test_common_words_use_up_none_of_the_places(daemon: Daemon, branch: str) -> None:
    row = daemon.memory.write_fact("", "The heron nests by the weir")
    daemon.memory.write_fact("", "What do you think about this and that")
    question = "can you please tell me what you know about all of that and if there is something of a heron"
    assert _ids(daemon, question) == [row["id"]]
    assert _ids(daemon, "can you tell me how to do it") == []


@pytest.mark.parametrize(
    ("text", "searched"),
    [
        # a common word of another language than the text's
        ("Tom also takes them on Wednesdays", "tom takes wednesdays"),
        ("ask jen and tom when they are coming", "ask jen tom coming"),
        ("who is tim", "tim"),
        ("I've seen Tom's garden", "seen tom garden"),
        ("Jim?", "jim"),
        # of the same language: the capital inside the sentence
        ("does Can play on Sunday", "can play sunday"),
        ("kdo je Tom", "tom"),
        ("Tom má ve středu trénink", "tom středu trénink"),
        ("متى تأتي آن", "تأتي آن"),
        # and none of these is a name
        ("Can you tell me how", ""),
        ("v tom je ten problém", "problém"),
        ("Tím to končí", "končí"),
        ("Jen si říkám, že Vám děkuju", "říkám děkuju"),
        ("A co Ty?", ""),
        ("What Is My Plan For Today", "plan today"),
        ("I've done it", ""),
    ],
)
def test_a_name_does_not_fall_to_a_common_word(text: str, searched: str) -> None:
    assert [t.word for t in recall_terms.terms(text)] == searched.split()


def test_tom_is_found(daemon: Daemon) -> None:
    daemon.memory.write_fact("", "Pepper goes to the vet on Monday")
    row = daemon.memory.write_fact("", "Tom takes the drops at eight")
    assert _ids(daemon, "what did I say about Tom") == [row["id"]]


def test_a_name_beats_a_common_stem(daemon: Daemon) -> None:
    for i in range(12):
        daemon.memory.write_fact("", f"Planting note {i}: the plants and the planter")
    named = daemon.memory.write_fact("", "Planck is the neighbour's cat")
    assert _ids(daemon, "planting by Planck")[0] == named["id"]


def test_facts_and_exchanges_have_places_of_their_own(daemon: Daemon, branch: str) -> None:
    facts = {daemon.memory.write_fact("", f"heron fact {i}")["id"] for i in range(10)}
    talk = {daemon.memory.append_episode("", f"Person: heron {i}\nAthena: heron")["id"] for i in range(10)}
    got = _ids(daemon, "heron")
    assert len(facts.intersection(got)) == 8 and len(talk.intersection(got)) == 8


def test_a_kept_fact_uses_no_place_in_what_is_found(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Pond"})["id"]
    core = [daemon.memory.write_fact("", f"heron at the pond {i}")["id"] for i in range(3)]
    for i in range(12):
        daemon.memory.write_fact(space, f"heron heron heron {i}")
    frame, items = turn._frame(daemon, space, "heron", [])
    assert set(core) <= {i["id"] for i in items if i["how"] == "found"}, frame


def test_a_project_never_recalls_anothers_memory_or_core_exchanges(daemon: Daemon, branch: str) -> None:
    mine = daemon.spaces.create({"name": "Pond"})["id"]
    other = daemon.spaces.create({"name": "Attic"})["id"]
    daemon.memory.write_fact(other, "المُحَاسِب في العلية heron")
    daemon.memory.append_episode("", "Person: المُحَاسِب heron\nAthena: heron")
    for query in ("heron", "محاسب"):
        assert _ids(daemon, query, mine) == []
        assert turn.dispatch(daemon, mine, ToolCall("c", "recall", {"query": query})).result == (
            "Nothing found."
        )


def test_recall_over_five_thousand_memories_is_quick(daemon: Daemon) -> None:
    words = [w for m in SET["memories"] for w in m["text"].split()]
    with daemon.store.tx():
        for i in range(5000):
            text = " ".join(words[(i * 7 + k * 13) % len(words)] for k in range(20))
            (daemon.memory.write_fact if i % 2 else daemon.memory.append_episode)("", text)
    took = []
    for q in SET["questions"]:
        start = time.perf_counter()
        daemon.memory.recall("", q["q"])
        took.append(time.perf_counter() - start)
    median = sorted(took)[len(took) // 2]
    print(f"recall over 5,000: median {median * 1000:.1f} ms, worst {max(took) * 1000:.1f} ms")
    assert median < 0.030
