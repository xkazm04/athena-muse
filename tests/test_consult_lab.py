"""A question of Think lab put to other makers' models (consult.md): what leaves of a design, when nothing
does, and that what they answer stays theirs until the person sends it. No model is called."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.consult import packet, run
from athena.contracts import LAB_WORDS_MAX
from athena.errors import ApiError
from athena.lab import calls, session, think
from athena.lab.store import Labs
from consult_kit import Makers, said
from consult_kit import makers as makers
from lab_kit import area, ask, begun, bring, clashing, option, out, point, reword

WHEN = ask(
    "When does the Moonrise Bakery open?",
    option("six", reword("p_bread", "Bread at six.")),
    option("noon", out("p_rolls"), point("p_lunch", "Lunch at noon")),
    advise="six",
    because="ONLY-ATHENA-SAYS-SO",
    why="WHY-SHE-ASKS",
)


@pytest.fixture(autouse=True)
def quiet(monkeypatch: pytest.MonkeyPatch) -> None:
    """Nothing is prepared behind these labs."""
    monkeypatch.setattr(think, "RUNNER", lambda work: None)


def waiting(daemon: Daemon, *asks: dict[str, Any], sentence: str = "") -> tuple[str, list[str]]:
    space = begun(daemon, sentence) if sentence else begun(daemon)
    ids = bring(daemon, space, *asks)
    return space, [packet.lab_ref(space, i) for i in ids]


def press(client: TestClient, ref: str, status: int = 201) -> Any:
    made = client.post("/consults", json={"surface": "lab", "ref": ref})
    assert made.status_code == status, made.text
    return made.json()


def read(daemon: Daemon, ref: str) -> packet.Asked:
    asked = packet.read(daemon, "lab", ref)
    assert isinstance(asked, packet.Asked)
    return asked


def test_a_question_goes_with_its_answers_what_each_would_change_and_what_bears_on_it(
    client: TestClient, daemon: Daemon, makers: Makers
) -> None:
    _, (ref,) = waiting(daemon, WHEN)
    makers.allow("openai")
    makers.says["codex"] = said("six")
    c = press(client, ref)
    assert c["state"] == "done" and c["agree"] == {"six": 1} and c["surface"] == "lab"
    assert "- six: Take six (It means six. Changes: Bread at five: Bread at six.)" in c["sent"]
    assert "- noon: Take noon (It means noon. Adds: Lunch at noon. Takes out: Rolls at six.)" in c["sent"]
    assert "Already decided:\n- The oven: Bread at five. Bread at five, decided." in c["sent"]
    assert "\n\n".join(m["content"] for m in makers.calls[0][3]) == c["sent"]


def test_nothing_private_leaves_a_lab(client: TestClient, daemon: Daemon, makers: Makers) -> None:
    """The project's name, the sentence it began with, a page she read, a draft, her advice and her why."""
    space, (ref,) = waiting(daemon, WHEN, sentence="Moonrise Bakery. PRIVATE-SENTENCE for my street.")
    kept = Labs(daemon.store).get(space)
    points = kept["design"]["points"]
    points["p_bread"]["sources"] = [{"url": "https://example.com/PRIVATE-PAGE", "title": "PRIVATE-PAGE"}]
    points["p_draft"] = {**points["p_rolls"], "id": "p_draft", "name": "HER-DRAFT", "state": "draft"}
    Labs(daemon.store).put(space, kept)
    assert daemon.spaces.get(space)["name"] == "Moonrise Bakery"
    makers.allow("openai")
    sent = press(client, ref)["sent"]
    assert "When does the this project open?" in sent
    for private in (
        "Moonrise",
        "PRIVATE",
        "HER-DRAFT",
        "ONLY-ATHENA",
        "WHY-SHE",
        space,
        str(daemon.data_dir),
    ):
        assert private not in sent
    # not one word of which answer is hers, in any other form
    kept["asks"][0]["advise"] = "noon"
    Labs(daemon.store).put(space, kept)
    assert packet.sent(read(daemon, ref), "", "en") == sent


def test_what_would_change_comes_first_then_what_is_tied_to_it_then_its_area(daemon: Daemon) -> None:
    space, (ref,) = waiting(daemon, ask("Rolls?", option("late", reword("p_rolls", "Late.")), option("no")))
    session.hand(
        daemon,
        space,
        [
            area("a_shop", "The shop"),
            point("p_far", "A blue door", "a_shop"),
            point("p_near", "Open at six", "a_shop"),
            {"do": "link", "point": "p_near", "on": "p_rolls", "why": "They sell them."},
        ],
    )
    names = [line.split(": ")[1].split(".")[0] for line in read(daemon, ref).decided]
    assert names == ["Rolls at six", "Open at six", "Bread at five"]


def test_a_question_that_touches_nothing_goes_with_what_was_decided_last(daemon: Daemon) -> None:
    fresh = ask("Who sells?", option("a", area("a_new", "The shop")), option("b"))
    _, (ref,) = waiting(daemon, fresh)
    assert [d.split(": ")[1].split(".")[0] for d in read(daemon, ref).decided] == [
        "Rolls at six",
        "Bread at five",
    ]


def test_a_clash_goes_with_both_decisions(daemon: Daemon) -> None:
    space = begun(daemon)
    kept = Labs(daemon.store).get(space)
    clash = {"id": "c_1", "a": "p_bread", "b": "p_rolls", "why": "", "state": "open"}
    kept["design"]["clashes"]["c_1"] = clash
    Labs(daemon.store).put(space, kept)
    (key,) = bring(daemon, space, ask("Which gives way?", *clashing()["ways"], kind="clash", clash="c_1"))
    assert [d.split(": ")[1].split(".")[0] for d in read(daemon, packet.lab_ref(space, key)).decided] == [
        "Bread at five",
        "Rolls at six",
    ]


def test_however_large_the_design_no_more_leaves_than_was_said(daemon: Daemon) -> None:
    space, (ref,) = waiting(daemon, WHEN)
    more = [point(f"p_{n}", f"Decision {n}") | {"text": f"{n} " + "word " * 40} for n in range(60)]
    session.hand(daemon, space, more)
    body = packet.messages(read(daemon, ref), "", "en")[1]["content"]
    assert (
        len(body) <= packet.PACKET_MAX and "- noon: Take noon" in body and "Bread at five, decided." in body
    )


def test_nothing_is_asked_about_a_question_that_was_answered_or_put_away(
    client: TestClient, daemon: Daemon, makers: Makers
) -> None:
    space, refs = waiting(daemon, WHEN, ask("What sign?", option("a"), option("b")))
    makers.allow("openai")
    answered, away = (ref.split(":")[1] for ref in refs)
    session.answer(daemon, space, answered, "six")
    client.post(f"/labs/{space}/answer", json={"ask_id": away, "skip": True})
    for ref in (*refs, packet.lab_ref(space, "q_none"), packet.lab_ref("sp_none", answered), "nothing"):
        assert packet.read(daemon, "lab", ref) is None
        assert press(client, ref, 404)["reason_code"]["code"] == "consult.gone"
    assert makers.calls == []


def test_a_question_about_this_computers_tools_stays_here(
    client: TestClient, daemon: Daemon, makers: Makers
) -> None:
    _, (ref,) = waiting(daemon, ask("Shall I look things up?", option("yes"), option("no"), kind="tool"))
    makers.allow("openai")
    assert press(client, ref, 400)["reason_code"]["code"] == "consult.tool"
    found = client.get("/consults", params={"surface": "lab", "ref": ref}).json()
    assert found["off_code"]["code"] == "consult.tool" and "would_send" not in found
    assert makers.calls == []


def test_an_answer_of_theirs_is_no_step_and_reaches_her_fenced_once_the_person_sends_it(
    client: TestClient, daemon: Daemon, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    space, (ref,) = waiting(daemon, WHEN)
    makers.allow("openai")
    makers.says["codex"] = said("six", better="Open whenever the bread is out")
    before = Labs(daemon.store).get(space)
    c = press(client, ref)
    client.post(f"/consults/{c['id']}/take", json={"seat": "codex", "took": True})
    assert Labs(daemon.store).get(space) == before
    seen: list[str] = []

    def heard(*args: Any, **_: Any) -> Any:
        seen.append(args[4][-1]["content"])
        raise ApiError("engine_unavailable", "enough was heard")

    monkeypatch.setattr(calls, "read", heard)
    url, about = f"/labs/{space}/say", ref.split(":")[1]
    client.post(url, json={"text": "Open whenever the bread is out, not on Monday", "ask_id": about})
    client.post(url, json={"text": "At six", "ask_id": about})
    assert "<<<\\nOpen whenever the bread is out\\n>>>" in seen[0]
    assert run.FENCE_NOTE in seen[0] and run.FENCE_NOTE not in seen[1]
    assert LAB_WORDS_MAX >= packet.BETTER_MAX  # what is taken always fits the field


def test_it_is_erased_with_its_project(client: TestClient, daemon: Daemon, makers: Makers) -> None:
    space, (ref,) = waiting(daemon, WHEN)
    makers.allow("openai")
    c = press(client, ref)
    daemon.spaces.erase(space)
    assert client.get(f"/consults/{c['id']}").status_code == 404
