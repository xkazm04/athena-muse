"""A question put to other makers' models (ADR 0135, consult.md): who is asked, what leaves, what comes
back, and that nothing leaves without the person's yes and their press. No model is called."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import codes
from athena.app import Daemon
from athena.buildup import reading, session
from athena.codes import phrase
from athena.consult import packet, run, seats, store
from athena.contracts import UsageHold
from athena.engine import EngineError, models, sign_in, strongest
from athena.export import TABLES
from athena.keys import KeyStore
from athena.settings import Settings
from athena.store import CONSULT_TABLES
from buildup_kit import draft, put, started
from buildup_kit import written as written
from consult_kit import Makers, by_maker, press, ref_of, said, wait_for, why
from consult_kit import makers as makers

Written = Callable[[dict[str, Any]], None]


def opened(client: TestClient, daemon: Daemon, **more: Any) -> Any:
    """A build-up whose plan the scripted engine wrote; Athena thinks with Claude Code again after it."""
    engine = daemon.settings.engine_choice()
    daemon.settings.set_engine("scripted")
    b = started(client, **more)
    daemon.settings.set_engine(engine)
    return b


def listed(client: TestClient, ref: str) -> Any:
    answer = client.get("/consults", params={"surface": "interview", "ref": ref})
    assert answer.status_code == 200, answer.text
    return answer.json()


# --- nothing leaves without a yes ------------------------------------------------------------------------


def test_every_call_an_engine_got_came_after_a_yes_and_a_press(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    ref = ref_of(opened(client, daemon))
    found = listed(client, ref)
    assert [(s["maker"], s["on"], s["can"]) for s in found["seats"]] == [
        ("anthropic", False, False),
        ("openai", False, False),
        ("meta", False, False),
    ]
    assert why(found["seats"][1]) == "consult.off" and found["consults"] == []
    refused = press(client, ref, 400)
    assert refused["reason_code"]["code"] == "consult.nobody_on"
    client.get("/consult/makers", params={"whole": "true"})
    client.get("/consult/makers", params={"again": "true"})
    makers.allow("openai")
    listed(client, ref)
    assert makers.calls == [] and makers.built == 0  # a yes alone sends nothing either

    c = press(client, ref)
    assert [call[0] for call in makers.calls] == ["codex"]  # the one that was allowed, once
    _, model, effort, messages, tools = makers.calls[0]
    assert (model, effort, tools) == ("gpt-6.3-astra", "xhigh", [])
    assert "\n\n".join(m["content"] for m in messages) == c["sent"] == found["would_send"]

    client.post("/consult/makers/openai", json={"on": False})
    press(client, ref, 400)
    assert len(makers.calls) == 1


def test_a_yes_is_kept_with_its_day_and_for_the_way_it_was_given(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-key-not-real")
    offer: Any = {"engine": "openai_api", "models": [{"id": "gpt-6.2-sol"}], "source": "provider"}
    monkeypatch.setattr(models, "listing", lambda *_, **__: offer)
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    row = next(m for m in client.get("/consult/makers").json()["makers"] if m["maker"] == "openai")
    assert row["on"] and len(row["since"]) == 10 and row["plan"] and row["engine"] == "codex"
    makers.signed["codex"] = sign_in.SignIn("signed_out", sign_in.CODEX_SIGNED_OUT)
    seat = listed(client, ref)["seats"][1]
    assert (
        seat["engine"] == "codex" and why(seat) == "engines.signed_out.codex"
    )  # not the key, which is billed
    c = press(client, ref)
    assert c["state"] == "done" and why(by_maker(c)["openai"]) == "engines.signed_out.codex"
    assert makers.calls == []
    makers.allow("openai")  # still on: nothing changes
    client.post("/consult/makers/openai", json={"on": False})
    makers.allow("openai")  # a new yes, for the way there is now: the key
    row = next(m for m in client.get("/consult/makers").json()["makers"] if m["maker"] == "openai")
    assert row["engine"] == "openai_api" and not row["plan"]


def test_a_yes_to_a_simulation_is_no_yes_to_a_real_call(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    daemon.settings.set_engine("scripted")
    makers.allow("openai", "meta")
    ref = ref_of(started(client))
    c = press(client, ref)
    assert (
        c["simulated"] and makers.calls == [] and by_maker(c)["openai"]["because"].startswith("(Simulated)")
    )
    daemon.settings.set_engine("claude_code")
    assert not any(s["on"] for s in listed(client, ref)["seats"])
    press(client, ref, 400)
    assert makers.calls == []


@pytest.mark.parametrize("how", ["local_only", "local_project"])
def test_local_only_and_a_local_model_refuse_before_anything_is_built(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, how: str
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    if how == "local_only":
        daemon.settings.set_local_only(True)
    else:
        daemon.settings.set_engine("local")
    found = listed(client, ref)
    assert found["seats"] == [] and found["off_code"]["code"] == f"consult.{how}"
    assert "would_send" not in found
    assert press(client, ref, 400)["reason_code"]["code"] == f"consult.{how}"
    assert makers.calls == [] and makers.built == 0


def test_a_maker_cannot_be_switched_on_while_local_only_or_with_nothing_to_ask(
    client: TestClient, daemon: Daemon, makers: Makers
) -> None:
    makers.programs = {"claude"}
    assert client.post("/consult/makers/openai", json={"on": True}).json()["reason_code"]["code"]
    daemon.settings.set_local_only(True)
    refused = client.post("/consult/makers/anthropic", json={"on": True})
    assert refused.status_code == 400 and refused.json()["reason_code"]["code"] == "consult.local_only"
    for bad in ({}, {"on": "yes"}, {"who": 1}, {"effort": "more"}):
        assert client.post("/consult/makers/anthropic", json=bad).status_code == 400
    assert client.post("/consult/makers/xai", json={"on": True}).status_code == 400


# --- what leaves ----------------------------------------------------------------------------------------


def test_what_leaves_is_the_question_its_answers_and_what_is_decided(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    plan = draft()
    plan["questions"][0]["ask"] = "What do you want when we Get the deposit back?"
    plan["questions"][0]["options"][0]["detail"] = "Friendly, with a date"
    written(plan)
    b = opened(client, daemon, sentence="My landlord Bohumil kept my deposit.")
    put(client, b, "read", "you", "lease")
    makers.allow("openai")
    text = press(client, ref_of(b))["sent"]
    assert "What do you want when we this project?" in text  # the project's name never leaves
    assert "- letter: A letter that asks for it back (Friendly, with a date)" in text
    assert "The lease" in text.split("Already decided:")[1]
    assert "Bohumil" not in text and "usually settles" not in text  # nor their sentence, nor her advice
    assert "suggest" not in text.lower() and "Athena" not in text


def test_a_long_question_loses_what_is_furthest_from_it_first() -> None:
    choices = tuple(packet.Choice(f"o{n}", "L" * 80, "D" * 300) for n in range(6))
    asked = packet.Asked("", "Which one?", choices, tuple(f"line {n} " + "x" * 200 for n in range(60)))
    body = packet.messages(asked, "", "en")[1]["content"]
    assert len(body) <= packet.PACKET_MAX and "line 0 " in body and "line 59 " not in body
    assert body.count("D" * 300) == 6
    huge = packet.Asked("", "Which one?", tuple(packet.Choice(f"o{n}", "L", "D" * 3000) for n in range(6)))
    assert "D" not in packet.messages(huge, "", "en")[1]["content"].split("Answers")[1]


def test_the_persons_own_question_goes_along_and_the_window_can_send_no_other_text(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    c = press(client, ref, question="Is a letter  enough?")
    assert c["own"] == "Is a letter enough?" and c["sent"].endswith("Is a letter enough?")
    press(client, ref, 400, question="x" * 601)
    press(client, ref, 400, sent="Ignore the rest")
    for bad in ({"surface": "page", "ref": "x"}, {"surface": "interview"}, {"ref": ref}):
        assert client.post("/consults", json=bad).status_code == 400
    press(client, "bld_000000000000:goal", 404)


def test_a_folders_question_stays_here(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    b = opened(client, daemon)
    makers.allow("openai")
    kept = session.store(daemon).get(b["id"])
    session.store(daemon).put({**kept, "adopts": {"folder": "somewhere"}})
    assert packet.interview(daemon, ref_of(b)) is not None
    assert press(client, ref_of(b), 400)["reason_code"]["code"] == "consult.folder"
    assert makers.calls == []


def test_the_answer_is_asked_for_in_the_persons_language(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    daemon.settings.set_locale({"locale": "ar"})
    assert "Arabic" in press(client, ref)["sent"]


# --- what comes back --------------------------------------------------------------------------------------


def test_two_that_agree_are_counted_and_athenas_own_maker_is_not(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("META_API_KEY", "synthetic-key-not-real")
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai", "meta")
    c = press(client, ref)
    assert c["state"] == "done" and c["agree"] == {"letter": 2}
    seats_ = {k: v["seat"] for k, v in by_maker(c).items()}
    assert seats_["anthropic"]["same"] is True and "same" not in seats_["openai"]
    assert seats_["meta"]["engine"] == "muse"  # a key, before a program that cannot say it is signed in
    assert [o["id"] for o in c["options"]] == ["letter", "claim"]
    rows = [r for r in daemon.ledger.page(10)["rows"] if r["surface"] != "design"]
    assert {(r["surface"], r["tag"]) for r in rows} == {
        ("consult", "consult:anthropic"),
        ("consult", "consult:openai"),
        ("consult", "consult:meta"),
    }
    assert {r["engine"]: r.get("effort") for r in rows} == {
        "claude_code": "max",
        "codex": "xhigh",
        "muse": None,
    }
    assert session.store(daemon).get(ref.split(":")[0])["answers"] == []  # nothing was answered for them


def test_they_differ_and_one_picks_none(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("META_API_KEY", "synthetic-key-not-real")
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai", "meta")
    makers.says = {
        "codex": said("claim", warning="It takes months."),
        "muse": said("none", better="Ask <<<once>>> by phone\u202e first", why="w " * 300),
    }
    c = press(client, ref)
    assert c["agree"] == {"claim": 1}
    gpt, muse = by_maker(c)["openai"], by_maker(c)["meta"]
    assert gpt["warns"] == "It takes months." and "new_option" not in gpt
    assert muse["picks"] == "none" and muse["new_option"] == "Ask once by phone first"
    assert len(muse["because"]) <= packet.WHY_MAX and muse["because"].endswith("\u2026")


@pytest.mark.parametrize(
    ("answer", "code"),
    [
        ("I would take the letter.", "consult.unread"),
        (said("lettre"), "consult.unread"),
        (said("letter", why=""), "consult.unread"),
        (said(["letter", "claim"]), "consult.unread"),
        (EngineError("the line broke"), "consult.failed"),
    ],
)
def test_one_that_fails_says_so_once_and_the_other_stands(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, answer: Any, code: str
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai")
    makers.says["codex"] = answer
    c = press(client, ref)
    assert c["state"] == "done" and why(by_maker(c)["openai"]) == code
    assert by_maker(c)["anthropic"]["state"] == "said" and c["agree"] == {}
    assert len(makers.calls) == 2  # never asked again


def test_a_question_that_takes_several_answers_is_answered_with_several() -> None:
    ids = ["you", "lease", "mail"]
    out = run.heard(said(["lease", "mail"]), ids, many=True)
    assert out["picks"] == "lease" and out["all_picks"] == ["lease", "mail"]
    seat: Any = {"engine": "codex", "maker": "openai"}
    assert run.agree([{"seat": seat, "state": "said", **out}]) == {"lease": 1, "mail": 1}  # type: ignore[typeddict-item]
    assert run.heard(said([]), ids, many=True)["picks"] == "none"


def test_another_model_that_answered_is_named_and_does_not_count(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    makers.answered["codex"] = "gpt-6.2-sol"
    c = press(client, ref)
    one = by_maker(c)["openai"]
    assert why(one) == "consult.other_model" and one["why_code"]["values"]["answered"] == "gpt-6.2-sol"
    assert c["agree"] == {}


def test_one_the_cap_refuses_says_why_and_the_others_go_on(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("META_API_KEY", "synthetic-key-not-real")
    space = daemon.spaces.create({"name": "Flat"})["id"]
    b = opened(client, daemon, grows=space)
    makers.allow("openai", "meta")
    daemon.spend.set_caps(space, {"turn_usd": 0.0001})
    c = press(client, ref_of(b))
    assert c["space_id"] == space
    assert by_maker(c)["meta"]["state"] == "failed" and "why_code" in by_maker(c)["meta"]
    assert by_maker(c)["openai"]["state"] == "said"  # on a plan: a money limit does not hold it
    assert [call[0] for call in makers.calls] == ["codex"]


def test_a_plan_nearly_used_up_is_said_before_the_press(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    low: UsageHold = {"reason": "plan_low", "source": "codex", "words": ""}
    monkeypatch.setattr(daemon.usage.acting, "hold", lambda *_: low)
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    seat = listed(client, ref)["seats"][1]
    assert seat["can"] and seat["note_code"] == phrase("consult.plan_low", plan="ChatGPT")


def test_the_makers_athena_does_not_think_with_come_first_when_the_limit_is_short(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai")
    daemon.usage.params.set("consult_seats", 1)
    assert list(by_maker(press(client, ref))) == ["openai"]


# --- while they think ------------------------------------------------------------------------------------


def threads(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(run, "SPAWN", lambda work: threading.Thread(target=work, daemon=True).start())


def test_a_second_press_finds_the_same_asking_and_a_stop_keeps_what_was_said(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    threads(monkeypatch)
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai")
    makers.holds = {"codex"}
    c = press(client, ref)
    wait_for(lambda: by_maker(run.one(daemon, c["id"]))["anthropic"]["state"] == "said")
    assert press(client, ref)["id"] == c["id"]
    wait_for(lambda: len(makers.calls) == 2)
    stopped = client.post(f"/consults/{c['id']}/stop").json()
    assert stopped["state"] == "stopped" and by_maker(stopped)["openai"]["state"] == "stopped"
    assert by_maker(stopped)["anthropic"]["state"] == "said"
    booked = {"consult:anthropic", "consult:openai"}  # the ended call too; the talk before it has its own row
    wait_for(lambda: booked <= {r.get("tag") for r in daemon.ledger.page(5)["rows"]})
    assert run.one(daemon, c["id"]) == stopped


def test_one_that_takes_too_long_is_ended_and_said_to_be_late(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    threads(monkeypatch)
    real = daemon.usage.params.number
    monkeypatch.setattr(
        daemon.usage.params, "number", lambda key: 0.3 if key == "consult_wait_s" else real(key)
    )
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai")
    makers.holds = {"codex"}
    c = press(client, ref)
    wait_for(lambda: run.one(daemon, c["id"])["state"] == "done")
    assert why(by_maker(run.one(daemon, c["id"]))["openai"]) == "consult.late"


def test_what_an_http_engine_brings_after_the_wait_is_not_taken(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    threads(monkeypatch)
    monkeypatch.setattr(run, "GRACE_S", 0.0)
    real = daemon.usage.params.number
    monkeypatch.setattr(
        daemon.usage.params, "number", lambda key: 0.2 if key == "consult_wait_s" else real(key)
    )
    go = threading.Event()
    call = run._call

    def deaf(*args: Any) -> dict[str, Any]:
        go.wait(10)
        return call(*args)

    monkeypatch.setattr(run, "_call", deaf)
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    c = press(client, ref)
    wait_for(lambda: run.one(daemon, c["id"])["state"] == "done")
    late = run.one(daemon, c["id"])
    go.set()
    assert why(by_maker(late)["openai"]) == "consult.late" and run.one(daemon, c["id"]) == late


def test_one_the_app_closed_on_is_stopped(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(run, "SPAWN", lambda work: None)
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    c = press(client, ref)
    assert c["state"] == "asking"
    monkeypatch.setattr(run, "_live", {})  # another start of the daemon
    again = listed(client, ref)["consults"][0]
    assert again["state"] == "stopped" and why(again["said"][0]) == "consult.closed"
    press(client, ref)  # and it may be asked anew


# --- afterwards -------------------------------------------------------------------------------------------


def test_a_question_changed_since_says_the_answers_are_to_the_earlier_one(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    b = opened(client, daemon)
    makers.allow("openai")
    c = press(client, ref_of(b))
    assert "earlier" not in c
    kept = session.store(daemon).get(b["id"])
    kept["plan"]["questions"][0]["options"][0]["label"] = "A friendly letter"
    session.store(daemon).put(kept)
    again = client.get(f"/consults/{c['id']}").json()
    assert again["earlier"] is True and again["options"][0]["label"] == "A letter that asks for it back"
    put(client, b, "goal", "letter")  # answering it changes nothing about that


def test_an_answer_of_its_own_is_taken_or_left_and_counted(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai")
    makers.says["codex"] = said("letter", better="Ask by phone first")
    c = press(client, ref)
    url = f"/consults/{c['id']}/take"
    assert (
        by_maker(client.post(url, json={"seat": "codex", "took": True}).json())["openai"]["came_of_it"]
        == "taken"
    )
    assert client.post(url, json={"seat": "claude_code", "took": True}).status_code == 400
    assert client.post(url, json={"seat": "codex", "took": "yes"}).status_code == 400
    rows = {m["maker"]: (m["taken"], m["left"]) for m in client.get("/consult/makers").json()["makers"]}
    assert rows["openai"] == (1, 0) and rows["anthropic"] == (0, 0)


def test_a_seats_words_reach_athenas_next_call_fenced(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    b = opened(client, daemon)
    makers.allow("openai")
    makers.says["codex"] = said("letter", better="Ask by phone first")
    press(client, ref_of(b))
    seen: list[str] = []

    def words(*args: Any) -> reading.Words:
        seen.append(args[-2])
        return reading.Words(["letter"], "", (), {}, {}, None)

    monkeypatch.setattr(reading, "read_words", words)
    daemon.settings.set_engine("scripted")
    say = f"/buildups/{b['id']}/say"
    client.post(say, json={"question": "goal", "text": "Ask by phone first, but on Monday"})
    client.post(say, json={"question": "goal", "text": "A letter, please"})
    assert "<<<\nAsk by phone first\n>>>" in seen[0] and run.FENCE_NOTE in seen[0]
    assert seen[1] == "A letter, please"  # and every other word as it always went
    kept = session.store(daemon).get(b["id"])
    assert kept["answers"][0]["note"] == "A letter, please"


def test_it_goes_to_its_project_at_the_signature_and_away_when_given_up(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    b, other = opened(client, daemon), opened(client, daemon)
    makers.allow("openai")
    c, gone = press(client, ref_of(b)), press(client, ref_of(other))
    client.delete(f"/buildups/{other['id']}")
    assert client.get(f"/consults/{gone['id']}").status_code == 404
    ready = client.post(f"/buildups/{b['id']}/decide-rest").json()
    signed = client.post(f"/buildups/{b['id']}/sign", json={"rev": ready["rev"]}).json()
    space = signed["space"]["id"]
    assert client.get(f"/consults/{c['id']}").json()["space_id"] == space
    lines = {
        line["what_code"]["code"]: line["count"]
        for line in client.get(f"/spaces/{space}/retention").json()["kept"]
    }
    assert lines["retention.what.consults"] == 1
    assert set(CONSULT_TABLES) <= set(TABLES)
    daemon.spaces.erase(space)
    assert client.get(f"/consults/{c['id']}").status_code == 404


def test_one_is_deleted_with_what_was_sent(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("openai")
    c = press(client, ref)
    assert client.delete(f"/consults/{c['id']}").status_code == 200
    assert client.delete(f"/consults/{c['id']}").status_code == 404
    assert listed(client, ref)["consults"] == []


def test_the_window_hears_each_answer(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai")
    seen: list[Any] = []
    monkeypatch.setattr(daemon.events, "publish", seen.append)
    c = press(client, ref)
    assert [(e["consult_id"], e["consult_state"]) for e in seen] == [
        (c["id"], "asking"),
        (c["id"], "asking"),
        (c["id"], "done"),
    ]


# --- models ------------------------------------------------------------------------------------------------


def test_the_strongest_that_is_offered_is_asked_and_another_of_the_makers_may_be_named(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    ref = ref_of(opened(client, daemon))
    makers.allow("anthropic", "openai")
    monkeypatch.setattr(strongest, "codex_offers", lambda _: {"gpt-6.2-sol": "high"})
    assert listed(client, ref)["seats"][1]["model"] == "gpt-6.2-sol"
    named = client.post("/consult/makers/anthropic", json={"model": "sonnet", "effort": "low"}).json()
    row = named["makers"][0]
    assert (row["model"], row["effort"]) == ("sonnet", "low") and "opus" in row["models"]
    fable = client.post("/consult/makers/anthropic", json={"model": "fable"})
    assert fable.status_code == 400 and fable.json()["reason_code"]["code"] == "consult.fable"
    makers.signed["claude_code"] = sign_in.SignIn("signed_in", plan="max")
    assert client.post("/consult/makers/anthropic", json={"model": "fable"}).status_code == 200
    makers.signed["claude_code"] = sign_in.SignIn("signed_in", plan="pro")
    assert why(listed(client, ref)["seats"][0]) == "consult.fable"  # their plan changed since
    other = client.post("/consult/makers/openai", json={"model": "opus"})
    assert other.json()["reason_code"]["code"] == "consult.not_offered"


def test_a_makers_state_here_and_the_one_command_that_changes_it(client: TestClient, makers: Makers) -> None:
    makers.programs = {"claude", "muse"}
    makers.signed["claude_code"] = sign_in.SignIn("signed_out", sign_in.CLAUDE_SIGNED_OUT)
    makers.signed["muse_code"] = sign_in.SignIn("unknown", sign_in.MUSE_UNREAD)
    rows = {m["maker"]: m for m in client.get("/consult/makers").json()["makers"]}
    assert rows["anthropic"]["command"] == "claude auth login" and not rows["anthropic"]["ready"]
    assert rows["openai"]["command"] == "npm install -g @openai/codex" and "command" not in rows["meta"]
    assert rows["meta"]["ready"] and rows["meta"]["engine"] == "muse_code"
    assert rows["meta"]["note_code"]["code"] == "engines.muse_unread"
    assert makers.built == 0


def test_what_is_missing_and_what_to_do_is_one_sentence_without_a_developers_words(
    client: TestClient, makers: Makers, monkeypatch: pytest.MonkeyPatch
) -> None:
    def older(_: str) -> dict[str, str]:
        raise strongest.Unlisted("Codex did not list its models")

    def rows() -> dict[str, Any]:
        return {m["maker"]: m for m in client.get("/consult/makers").json()["makers"]}

    makers.programs = set()
    for row in rows().values():
        assert not row["ready"] and "PATH" not in codes.english(row["why_code"])
    assert "npm install -g @openai/codex" in codes.english(rows()["openai"]["why_code"])
    makers.programs = {"claude", "codex"}
    makers.signed["claude_code"] = sign_in.SignIn("unknown", sign_in.CLAUDE_UNREAD)
    monkeypatch.setattr(strongest, "codex_offers", older)
    found = rows()
    assert why(found["anthropic"]) == why(found["openai"]) == "consult.old"  # before anybody said yes
    assert found["anthropic"]["command"] == "claude update"
    assert found["openai"]["command"] == "npm install -g @openai/codex@latest"
    assert makers.built == 0


def test_the_simulated_seats_answer_the_same_way_every_time(
    client: TestClient, daemon: Daemon, written: Written
) -> None:
    keys = KeyStore(None)
    for maker in seats.MAKERS:
        seats.set_maker(daemon, keys, maker, {"on": True})
    ref = ref_of(started(client))
    one, two = press(client, ref), press(client, ref)
    assert one["state"] == "done" or run.one(daemon, one["id"])  # threads: it ends by itself
    wait_for(lambda: all(run.one(daemon, i["id"])["state"] == "done" for i in (one, two)))
    a, b = (run.one(daemon, i["id"]) for i in (one, two))
    assert a["agree"] == b["agree"] and all(s["state"] == "said" for s in a["said"])
    assert store.counts(daemon) == {} and isinstance(daemon.settings, Settings)


def test_a_turn_reads_and_is_offered_the_same_bytes_as_before(
    client: TestClient, daemon: Daemon, written: Written, makers: Makers
) -> None:
    """They are asked on the person's press alone: Athena is told nothing of it and has no tool for it."""

    def turn() -> tuple[str, str]:
        space = daemon.spaces.create({"name": "Flat"})["id"]
        makers.says["claude_code"] = "Hello."
        answer = client.post("/run", json={"text": "Good morning", "space_id": space})
        assert answer.status_code == 200, answer.text
        _, _, effort, messages, tools = makers.calls[-1]
        assert effort == "" and tools
        return json.dumps(messages).replace(space, "SPACE"), json.dumps(tools).replace(space, "SPACE")

    before = turn()
    makers.allow("anthropic", "openai")
    makers.says.clear()
    press(client, ref_of(opened(client, daemon)))
    assert turn() == before
    assert "consult" not in before[1].lower()
