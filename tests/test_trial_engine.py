"""The trial's engine: Claude in Anthropic's format at our service, each call signed, on its own three models,
and every refusal a stop in words with a code. The real daemon against the stand-in gateway."""

from __future__ import annotations

import json
from typing import Any

import pytest

from athena import calls
from athena import engine as engine_mod
from athena.app import Daemon
from athena.contracts import EngineId
from athena.engine import EngineError, TextDelta, athena_trial, candidate
from athena.engine.athena_trial import AthenaTrialEngine
from athena.engine.ending import Told
from athena.engine.manifest import MANIFESTS
from athena.engine.prices import PRICES
from athena.keys import KeyStore
from athena.trial import wire
from contract_kit import _py_keys
from trial_app_kit import Gateway, Person, gateway, person

__all__ = ["gateway", "person"]

ASKED = [{"role": "system", "content": "Be Athena."}, {"role": "user", "content": "Hello"}]


def engine(person: Person, model: str = "") -> AthenaTrialEngine:
    made = engine_mod.build_engine(KeyStore(person.daemon.data_dir), stored="athena_trial", model=model)
    assert isinstance(made, AthenaTrialEngine)
    made._wait = lambda _s: None  # a retry waits for nothing here
    return made


def says(made: AthenaTrialEngine) -> str:
    return "".join(p.text for p in made.complete(ASKED, []) if isinstance(p, TextDelta))


def stop(made: AthenaTrialEngine) -> str:
    with pytest.raises(Told) as e:
        says(made)
    return e.value.code["code"]


# --- a call -----------------------------------------------------------------------------------------------


def test_a_turn_runs_on_it_and_every_call_is_signed_once(person: Person, gateway: Gateway) -> None:
    person.takes()
    person.chooses()
    for _ in range(2):  # the stand-in refuses a number used twice and any signature that does not fit
        events = person.asks()
        assert events[0]["engine"] == "athena_trial" and events[0]["simulated"] is False
        assert "Here is a thought." in "".join(e.get("delta", "") for e in events)
        assert events[-1]["type"] == "done"
    sent = gateway.calls()
    assert len({s.headers["athena-once"] for s in sent}) == len(sent) >= 2
    body = sent[0].json()
    assert (body["model"], body["stream"], body["max_tokens"]) == ("claude-sonnet-5-6", True, 16000)
    assert "x-api-key" not in sent[0].headers  # nothing here is a key of Anthropic's


def test_a_repeated_call_is_signed_anew(person: Person, gateway: Gateway) -> None:
    person.takes()
    gateway.refusals["messages"] = ["busy", "busy"]
    made = engine(person)
    assert stop(made) == "trial.refused.busy"
    sent = gateway.calls()
    assert len(sent) == 3 and len({s.body for s in sent}) == 1
    assert len({s.headers["athena-once"] for s in sent}) == 3


@pytest.mark.parametrize("word", sorted(set(wire.REFUSALS) - set(wire.PASSING)))
def test_a_final_refusal_is_not_tried_again_and_says_what_it_is(
    person: Person, gateway: Gateway, word: str
) -> None:
    person.takes()
    gateway.refusals["messages"] = [word]
    assert stop(engine(person)) == f"trial.refused.{word}"
    assert len(gateway.calls()) == 1


def test_a_pause_is_waited_for_a_moment(person: Person, gateway: Gateway) -> None:
    """The next call may run in another of our accounts."""
    person.takes()
    gateway.refusals["messages"] = ["paused"]
    made = engine(person)
    waited: list[float] = []

    def wait(seconds: float) -> None:
        waited.append(seconds)
        gateway.refusals.clear()

    made._wait = wait
    assert "thought" in says(made) and waited == [1.0]


def test_a_longer_wait_than_a_turn_is_held_for_stops_at_once(person: Person, gateway: Gateway) -> None:
    person.takes()
    gateway.refusals["messages"], gateway.retry_after = ["paused"], "300"
    assert stop(engine(person)) == "trial.refused.paused" and len(gateway.calls()) == 1


def test_a_service_that_is_not_there_is_named_as_ours(person: Person, gateway: Gateway) -> None:
    person.takes()
    gateway.down = True
    assert stop(engine(person)) == "trial.unreachable"


def test_our_key_in_trouble_is_not_the_persons_key(person: Person, gateway: Gateway) -> None:
    person.takes()
    gateway.anthropic = (401, {"type": "error", "error": {"type": "authentication_error", "message": "no"}})
    with pytest.raises(Told) as e:
        says(engine(person))
    assert e.value.code["code"] == "trial.upstream" and "key" not in e.value.reason
    # any other error of Anthropic's reads as it does on a key of one's own
    long = {"type": "invalid_request_error", "message": "prompt is too long: 1 tokens"}
    gateway.anthropic = (400, {"type": "error", "error": long})
    assert stop(engine(person)) == "engines.too_long"


@pytest.mark.parametrize(
    ("error", "code"),
    [
        ({"type": "athena_trial", "code": "paused", "message": "x"}, "trial.refused.paused"),
        ({"type": "athena_trial", "code": "never heard of", "message": "x"}, "engines.answer.errored"),
        ({"type": "api_error", "message": "x"}, "engines.answer.errored"),
    ],
)
def test_an_answer_stopped_on_its_way_says_by_whom(
    person: Person, gateway: Gateway, error: dict[str, Any], code: str
) -> None:
    person.takes()
    gateway.breaks_with = error
    assert stop(engine(person)) == code


def test_its_check_costs_nothing(person: Person, gateway: Gateway) -> None:
    person.takes()
    assert engine(person).probe()["ok"] is True
    gateway.refusals["pass"] = ["stopped"]
    assert engine(person).probe() == {
        "ok": False,
        "error": "Your free trial was ended. If that is a mistake, write to us.",
    }
    assert gateway.calls() == [] and "***" in repr(engine(person))


# --- which model does what --------------------------------------------------------------------------------


def test_each_kind_of_work_has_its_model(person: Person, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ATHENA_MODEL", "muse-spark-1.3")  # another engine's: no work goes on it by itself
    person.takes()
    made = engine(person)
    assert made.model == "claude-sonnet-5-6"
    assert calls.on_part(made, "writer").model == "claude-sonnet-5-6"
    assert calls.on_part(made, "reader").model == "claude-opus-5-6"
    assert calls.smaller(made).model == "claude-haiku-5-5"
    assert set(athena_trial.MODELS) <= set(PRICES)  # each can be counted


def test_a_model_the_service_does_not_take_is_said_before_anything_is_sent(
    person: Person, gateway: Gateway
) -> None:
    person.takes()
    with pytest.raises(EngineError, match="has no model claude-fable-5-2"):
        engine(person, "claude-fable-5-2")
    listed = person.client.get("/engines/athena_trial/models").json()
    assert [m["id"] for m in listed["models"]] == list(athena_trial.MODELS)
    assert listed["source"] == "declared" and gateway.calls() == []


# --- what it is, and who may say yes to it ----------------------------------------------------------------


def test_the_manifest_names_us_and_anthropic() -> None:
    m = MANIFESTS["athena_trial"]
    assert "our service" in m.provider and "Anthropic" in m.provider
    assert (m.destination, m.billing, m.auth) == ("cloud", "gift", "invitation")


def test_local_only_refuses_it(person: Person, gateway: Gateway) -> None:
    person.takes()
    person.chooses()
    person.client.post("/settings/local-only", json={"local_only": True})
    got = person.client.post("/run", json={"text": "hello", "space_id": ""})
    assert got.status_code == 503 and "Local-only is on" in got.json()["reason"]
    [option] = [o for o in person.client.get("/settings").json()["engines"] if o["id"] == "athena_trial"]
    assert option["readiness"] == "refused" and gateway.calls() == []


def test_without_a_pass_it_cannot_be_chosen(person: Person) -> None:
    [option] = [o for o in person.client.get("/settings").json()["engines"] if o["id"] == "athena_trial"]
    assert (option["readiness"], option["reason_code"]["code"]) == ("no_pass", "trial.no_pass")
    got = person.client.post("/settings/engine", json={"engine": "athena_trial"})
    assert got.status_code == 503 and got.json()["reason_code"]["code"] == "trial.no_pass"


def test_a_pass_is_never_used_unless_it_was_chosen(person: Person, gateway: Gateway) -> None:
    """Neither the default nor in the place of an engine that cannot run (ADR 0032)."""
    person.takes()
    person.asks()  # nothing is chosen: the simulated engine answers
    person.daemon.settings.set_engine("claude_api")  # chosen, and there is no key
    got = person.client.post("/run", json={"text": "hello", "space_id": ""})
    assert got.status_code == 503 and "no Anthropic key" in got.json()["reason"]
    assert gateway.calls() == []


# --- the first message ------------------------------------------------------------------------------------


def test_the_first_message_says_where_it_goes_and_what_we_keep(person: Person, gateway: Gateway) -> None:
    person.takes()
    first = person.client.post(
        "/engines/athena_trial/probe", json={"text": "I want to sell my car.", "preview": True}
    ).json()
    sent = first["sent"]
    assert set(sent) <= set(_py_keys("ProbeSent")) and first["ok"] is True
    assert sent["to"] == "Our service, then Anthropic"
    assert "never a word" in sent["kept"] and sent["kept_code"]["code"] == "engines.sent.kept.trial"
    assert sent["cost_code"]["code"] == "engines.sent.cost.gift" and gateway.calls() == []
    tried = person.client.post("/engines/athena_trial/probe", json={"text": "I want to sell my car."}).json()
    assert tried["ok"] is True and tried["sent"]["cost_code"]["code"] == "engines.sent.cost.gift_counted"
    assert "sell my car" in json.dumps(gateway.calls()[0].json())


def test_a_first_message_that_is_refused_has_its_code(person: Person, gateway: Gateway) -> None:
    person.takes()
    gateway.refusals["messages"] = ["used_up"]
    tried = person.client.post("/engines/athena_trial/probe", json={"text": "I want to sell my car."}).json()
    assert tried["ok"] is False and tried["error_code"]["code"] == "trial.refused.used_up"


def test_no_other_engine_says_something_is_kept_in_between() -> None:
    keys = KeyStore(None)
    others: list[EngineId] = [e for e in MANIFESTS if e != "athena_trial"]
    assert all("kept" not in candidate.record(e, "a-model", keys, typed=False) for e in others)


def test_a_seat_of_anthropics_is_the_same_maker_as_the_trials(person: Person) -> None:
    from athena.consult import seats

    assert seats._thought_by("athena_trial") == "anthropic" == seats._thought_by("claude_api")


# --- while there is no service ----------------------------------------------------------------------------


def test_while_the_address_is_empty_nothing_of_it_shows(
    disk: Daemon, person: Person, monkeypatch: pytest.MonkeyPatch
) -> None:
    person.takes()
    person.chooses()
    monkeypatch.delenv("ATHENA_TRIAL_URL")
    ask = person.client.get
    view = ask("/trial").json()
    assert view == {"offered": False, "state": "none", "in_use": False, "plan_offered": False, "grants": []}
    settings = ask("/settings").json()
    assert "athena_trial" not in [o["id"] for o in settings["engines"]]
    assert not [s for s in ask("/usage/settings").json()["settings"] if s["key"].startswith("trial")]
    assert "athena_trial" not in [u["engine"] for u in ask("/spend").json()["unmetered"]]
    assert [w for w in ask("/usage/across").json()["ways"] if w["kind"] == "trial"] == []
    assert disk.usage.acting.after_poll(disk) == []
    for method, path in (("post", "ask"), ("post", "code"), ("post", "plan"), ("delete", "")):
        got = getattr(person.client, method)(
            f"/trial/{path}".rstrip("/"), **({"json": {}} if method == "post" else {})
        )
        assert got.status_code == 404 and got.json()["reason_code"]["code"] == "trial.not_offered"
    # a choice kept from before stops with why, and no other engine takes its place
    assert "has no free trial" in ask("/engine").json()["blocked"]
    refused = person.client.post("/settings/engine", json={"engine": "nothing"}).json()["reason"]
    assert "athena_trial" not in refused
