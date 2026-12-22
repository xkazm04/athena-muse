"""The tone is stored (ADR 0082, 3 and 4; ADR 0090, 2 and 3): `POST /settings/tone` takes any of writing,
talking and hearing, all or none. Storing the writing dials writes the manner they map to in the same
transaction, and the stored dials are read back only while the manner still maps from them. Talking and
hearing are read and written through one seam, `tone.voice_of` and `tone.set_voice`, onto the voice's own
choice (ADR 0069), stored once (ADR 0096)."""

from __future__ import annotations

from collections.abc import Mapping
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import manner, tone
from athena.app import Daemon
from athena.contracts import SettingsView
from athena.errors import ApiError
from athena.manner import DEFAULT_HEARING, DEFAULT_MANNER, DEFAULT_TALKING, manner_of, tone_of, writing_of
from shape_kit import conforms
from test_manner import system
from test_settings import heard

SRC = Path(__file__).resolve().parents[1] / "src" / "athena"
#: Every dial away from what the default manner reads (1, 3, 2, 1), and off the manner's own steps.
DIALS = {"warmth": 0, "brevity": 4, "challenge": 3, "initiative": 2}


def rows(daemon: Daemon) -> dict[str, str]:
    """Every tone, manner and voice row stored, by key."""
    found = daemon.store.query("SELECT key, value FROM settings")
    keep = ("tone_", "manner_", "voice_")
    return {str(r["key"]): str(r["value"]) for r in found if str(r["key"]).startswith(keep)}


# --- before anything is stored --------------------------------------------------------------------------


def test_before_anything_is_stored_the_tone_reads_the_manner_and_the_defaults(
    client: TestClient, daemon: Daemon
) -> None:
    view = client.get("/settings").json()
    conforms(view, SettingsView)
    assert view["tone"] == tone_of(DEFAULT_MANNER) == tone.tone(daemon.settings)
    assert view["tone"]["writing"] == {"warmth": 1, "brevity": 3, "challenge": 2, "initiative": 1}
    assert (view["tone"]["talking"], view["tone"]["hearing"]) == (DEFAULT_TALKING, DEFAULT_HEARING)
    assert rows(daemon) == {}


# --- writing ----------------------------------------------------------------------------------------------


def test_the_dials_are_stored_and_write_the_manner_they_map_to(client: TestClient, daemon: Daemon) -> None:
    seen = heard(daemon)
    r = client.post("/settings/tone", json={"writing": DIALS})
    assert r.status_code == 200
    view = r.json()
    conforms(view, SettingsView)
    assert view["tone"]["writing"] == DIALS  # read back as stored, not as the manner's steps
    assert (
        view["manner"]
        == manner_of(DIALS)
        == {
            "length": "brief",
            "warmth": "plain",
            "challenge": "often",
            "checkins": "sometimes",
        }
    )
    assert rows(daemon) == {
        "tone_warmth": "0",
        "tone_brevity": "4",
        "tone_challenge": "3",
        "tone_initiative": "2",
        "manner_length": "brief",
        "manner_warmth": "plain",
        "manner_challenge": "often",
        "manner_checkins": "sometimes",
    }
    assert client.get("/settings").json()["tone"]["writing"] == DIALS
    assert seen == []  # the `settings` event carries the look and the locale only
    text = system(daemon)  # her next turn reads the manner the dials wrote
    assert f"- {manner.CHALLENGE['often']}" in text and f"- {manner.CHECKINS['sometimes']}" in text


def test_a_later_manner_wins_and_the_dials_read_from_it(client: TestClient) -> None:
    client.post("/settings/tone", json={"writing": DIALS})
    after = client.post("/settings/manner", json={"warmth": "warm"}).json()
    assert after["tone"]["writing"] == writing_of(after["manner"])
    assert after["tone"]["writing"] == {"warmth": 3, "brevity": 3, "challenge": 3, "initiative": 2}
    # once the manner maps from the stored dials again, they read as stored
    back = client.post("/settings/manner", json={"warmth": "plain"}).json()
    assert back["tone"]["writing"] == DIALS


def test_a_partial_writing_body_keeps_the_other_dials_as_they_read(client: TestClient) -> None:
    first = client.post("/settings/tone", json={"writing": {"warmth": 4}}).json()
    # the other three as the default manner reads them
    assert first["tone"]["writing"] == {"warmth": 4, "brevity": 3, "challenge": 2, "initiative": 1}
    assert first["manner"] == {**DEFAULT_MANNER, "warmth": "warm"}
    second = client.post("/settings/tone", json={"writing": {"initiative": 0}}).json()
    assert second["tone"]["writing"] == {"warmth": 4, "brevity": 3, "challenge": 2, "initiative": 0}
    client.post("/settings/manner", json={"length": "detailed"})  # changed on its own: dials read from it
    third = client.post("/settings/tone", json={"writing": {"challenge": 4}}).json()
    assert third["tone"]["writing"] == {"warmth": 3, "brevity": 1, "challenge": 4, "initiative": 1}
    assert third["manner"] == {
        "length": "detailed",
        "warmth": "warm",
        "challenge": "often",
        "checkins": "off",
    }


def test_talking_or_hearing_alone_leaves_the_dials_and_the_manner(client: TestClient, daemon: Daemon) -> None:
    client.post("/settings/tone", json={"writing": DIALS})
    before = rows(daemon)
    view = client.post("/settings/tone", json={"hearing": {"mode": "whisper"}}).json()
    assert view["tone"]["writing"] == DIALS and view["manner"] == manner_of(DIALS)
    assert {k: v for k, v in rows(daemon).items() if k != "voice_hear"} == before


def test_stored_dials_that_do_not_read_are_read_from_the_manner(daemon: Daemon) -> None:
    daemon.settings.set("tone_warmth", "0")  # one dial alone is not a set of dials
    assert tone.writing(daemon.settings) == writing_of(DEFAULT_MANNER)
    for key, value in (("tone_brevity", "4"), ("tone_challenge", "2"), ("tone_initiative", "7")):
        daemon.settings.set(key, value)
    assert tone.writing(daemon.settings) == writing_of(DEFAULT_MANNER)  # 7 is past the last dial
    daemon.settings.set("tone_initiative", "1")
    assert tone.writing(daemon.settings) == {"warmth": 0, "brevity": 4, "challenge": 2, "initiative": 1}


# --- talking and hearing ------------------------------------------------------------------------------------


def test_talking_and_hearing_are_stored_and_read_back(client: TestClient) -> None:
    body = {
        "talking": {"mode": "talk", "voice": "af_bella", "speed": 1.15, "detail": "full", "delivery": "warm"},
        "hearing": {"mode": "system", "hold_key": "AltRight"},
    }
    view = client.post("/settings/tone", json=body).json()
    conforms(view, SettingsView)
    assert view["tone"]["talking"] == body["talking"] and view["tone"]["hearing"] == body["hearing"]
    assert view["manner"] == DEFAULT_MANNER  # talking writes no manner
    some = client.post("/settings/tone", json={"talking": {"speed": 0.8}}).json()["tone"]
    assert some["talking"] == {**body["talking"], "speed": 0.8} and some["hearing"] == body["hearing"]
    for clear in (None, ""):
        client.post("/settings/tone", json={"talking": {"voice": "bm_george"}})
        cleared = client.post("/settings/tone", json={"talking": {"voice": clear}}).json()["tone"]
        assert cleared["talking"]["voice"] == "af_heart", clear  # while speaking is on, the engine's first
    whole = client.post(
        "/settings/tone", json={"talking": {"speed": 1}, "hearing": {"hold_key": "F8"}}
    ).json()
    assert whole["tone"]["talking"]["speed"] == 1.0 and whole["tone"]["hearing"]["hold_key"] == "F8"


def test_every_part_at_once_is_one_write(client: TestClient, daemon: Daemon) -> None:
    body = {
        "writing": DIALS,
        "talking": {"mode": "summaries", "voice": "emma"},
        "hearing": {"mode": "whisper", "hold_key": "ControlLeft"},
    }
    t = client.post("/settings/tone", json=body).json()["tone"]
    assert t["writing"] == DIALS
    assert t["talking"] == {**DEFAULT_TALKING, "mode": "summaries", "voice": "bf_emma"}  # ADR 0090's short id
    assert t["hearing"] == {"mode": "whisper", "hold_key": "ControlLeft"}


def test_unknown_stored_tone_rows_read_as_their_defaults(daemon: Daemon) -> None:
    for key, value in (
        ("tone_talk_mode", "sing"),
        ("tone_talk_detail", "everything"),
        ("tone_talk_delivery", ""),
        ("tone_hold_key", "Control Right"),
        # the rows the tone kept before the voice was merged are read by nothing
        ("tone_talk_voice", "heart"),
        ("tone_talk_speed", "1.2"),
        ("tone_hear_mode", "whisper"),
    ):
        daemon.settings.set(key, value)
    assert tone.voice_of(daemon.settings) == (DEFAULT_TALKING, DEFAULT_HEARING)
    daemon.voice.choose({"speak": "on_device"})
    assert tone.voice_of(daemon.settings)[0]["mode"] == "summaries"  # neither of the two, so the first


# --- one source of truth (ADR 0096) -------------------------------------------------------------------------


def test_the_tone_reads_what_the_voice_holds_and_writes_it_once(client: TestClient, daemon: Daemon) -> None:
    client.post("/settings/voice", json={"hear": "on_device", "speak": "on_device", "voice": "bm_george"})
    client.post("/settings/voice", json={"rate": 90})
    t = client.get("/settings").json()["tone"]
    assert t["talking"] == {**DEFAULT_TALKING, "mode": "summaries", "voice": "bm_george", "speed": 0.9}
    assert t["hearing"]["mode"] == "whisper"
    client.post(
        "/settings/tone", json={"talking": {"mode": "talk", "speed": 1.1}, "hearing": {"mode": "type"}}
    )
    status = client.get("/voice").json()
    assert (status["speak"]["engine"], status["hear"]["engine"], status["rate"]) == ("on_device", "off", 110)
    assert status["voice"] == "bm_george"
    assert set(rows(daemon)) == {"voice_hear", "voice_speak", "voice_name", "voice_rate", "tone_talk_mode"}
    client.post("/settings/tone", json={"talking": {"mode": "text"}})
    assert client.get("/voice").json()["speak"]["engine"] == "off"
    assert client.get("/settings").json()["tone"]["talking"]["mode"] == "text"
    client.post("/settings/tone", json={"talking": {"mode": "talk"}})  # the choice of the two was kept
    assert client.get("/settings").json()["tone"]["talking"]["mode"] == "talk"


def test_speaking_on_keeps_the_engine_that_speaks(client: TestClient) -> None:
    client.post("/settings/voice", json={"speak": "chatgpt"})
    t = client.post("/settings/tone", json={"talking": {"mode": "summaries"}}).json()["tone"]
    assert client.get("/voice").json()["speak"]["engine"] == "chatgpt"
    assert t["talking"]["voice"] == "account"
    refused = client.post("/settings/tone", json={"talking": {"voice": "af_heart"}})
    assert refused.status_code == 400 and "voice must be one of account" in refused.json()["reason"]


def test_a_voice_chosen_while_speaking_is_off_waits_for_speaking(client: TestClient) -> None:
    t = client.post("/settings/tone", json={"talking": {"mode": "text", "voice": "bella"}}).json()["tone"]
    assert "voice" not in t["talking"] and client.get("/voice").json()["voice"] == ""
    t = client.post("/settings/tone", json={"talking": {"mode": "summaries"}}).json()["tone"]
    assert t["talking"]["voice"] == "af_bella"


def test_a_tone_change_is_told_and_ends_what_was_live(client: TestClient, daemon: Daemon) -> None:
    ended: list[tuple[str, tuple[str, ...]]] = []
    daemon.voice.realtime.end_all = lambda why, sides: ended.append((why, tuple(sides)))  # type: ignore[method-assign]
    seen = heard(daemon)
    client.post("/settings/tone", json={"hearing": {"mode": "whisper"}})
    voiced = [e for e in seen if e["type"] == "voice"]
    assert len(voiced) == 1 and voiced[0]["voice"]["hear"]["engine"] == "on_device"
    assert [sides for _, sides in ended] == [("hear",)]
    seen.clear()
    client.post("/settings/tone", json={"writing": {"warmth": 3}, "hearing": {"hold_key": "F8"}})
    assert [e for e in seen if e["type"] == "voice"] == []  # nothing the voice holds changed


def test_local_only_refuses_chatgpt_through_the_tone_too(client: TestClient, daemon: Daemon) -> None:
    daemon.settings.set_local_only(True)
    seen = heard(daemon)
    r = client.post("/settings/tone", json={"writing": {"warmth": 4}, "hearing": {"mode": "system"}})
    assert r.status_code == 503 and "Local-only is on" in r.json()["reason"]
    assert rows(daemon) == {} and seen == []
    assert client.post("/settings/tone", json={"hearing": {"mode": "whisper"}}).status_code == 200


# --- refusals ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("body", "said"),
    [
        ({}, "send writing, talking or hearing"),
        ({"pace": {"warmth": 1}}, "the tone has no part called pace"),
        ({"writing": 3}, "writing is an object with any of warmth, brevity, challenge or initiative"),
        ({"writing": {}}, "send writing with any of"),
        ({"writing": {"tone": 2}}, "writing has no setting called tone"),
        ({"writing": {"warmth": 5}}, "writing warmth is a whole number from 0 to 4"),
        ({"writing": {"brevity": -1}}, "writing brevity is a whole number from 0 to 4"),
        ({"writing": {"challenge": True}}, "a whole number"),
        ({"writing": {"initiative": 2.5}}, "a whole number"),
        ({"writing": {"warmth": "2"}}, "a whole number"),
        ({"talking": None}, "talking is an object"),
        ({"talking": {}}, "send talking with any of"),
        ({"talking": {"pitch": 1}}, "talking has no setting called pitch"),
        ({"talking": {"mode": "sing"}}, "talking mode must be one of text, summaries, talk"),
        ({"talking": {"voice": "Heart"}}, "talking voice is one of the voices GET /voice lists"),
        ({"talking": {"voice": "h" * 41}}, "af_heart, af_bella, bf_emma, am_michael, bm_george, account"),
        ({"talking": {"voice": 7}}, "talking voice is one of"),
        ({"talking": {"mode": "talk", "voice": "account"}}, "voice must be one of af_heart"),
        ({"talking": {"speed": 1.3}}, "talking speed is a number from 0.8 to 1.2"),
        ({"talking": {"speed": 0.79}}, "from 0.8 to 1.2"),
        ({"talking": {"speed": True}}, "from 0.8 to 1.2"),
        ({"talking": {"speed": "fast"}}, "from 0.8 to 1.2"),
        ({"talking": {"detail": "all"}}, "talking detail must be one of gist, short, full"),
        ({"talking": {"delivery": "loud"}}, "talking delivery must be one of plain, friendly, warm"),
        ({"hearing": {"mode": "ears"}}, "hearing mode must be one of whisper, system, type"),
        ({"hearing": {"hold_key": "Control Right"}}, "KeyboardEvent.code"),
        ({"hearing": {"hold_key": ""}}, "KeyboardEvent.code"),
        ({"hearing": {"hold_key": None}}, "KeyboardEvent.code"),
        ({"hearing": {"hold_key": "1Key"}}, "KeyboardEvent.code"),
        # a good part beside a bad one: nothing is written
        (
            {"writing": {"warmth": 4}, "talking": {"mode": "talk"}, "hearing": {"mode": "ears"}},
            "hearing mode",
        ),
        ({"writing": {"warmth": 9}, "talking": {"mode": "talk"}}, "writing warmth"),
    ],
)
def test_a_bad_body_is_refused_whole_and_nothing_is_written(
    client: TestClient, daemon: Daemon, body: dict[str, Any], said: str
) -> None:
    seen = heard(daemon)
    r = client.post("/settings/tone", json=body)
    assert r.status_code == 400 and r.json()["error"] == "bad_request"
    assert said in r.json()["reason"], r.json()["reason"]
    assert rows(daemon) == {} and seen == []
    assert client.get("/settings").json()["tone"] == tone_of(DEFAULT_MANNER)


def test_a_speed_that_is_not_a_finite_number_is_refused(client: TestClient, daemon: Daemon) -> None:
    for raw in ('{"talking": {"speed": NaN}}', '{"talking": {"speed": Infinity}}', '["writing"]', "nope"):
        r = client.post("/settings/tone", content=raw, headers={"Content-Type": "application/json"})
        assert r.status_code == 400, raw
    assert rows(daemon) == {}


# --- the seam ---------------------------------------------------------------------------------------------


def test_the_seam_reads_and_writes_talking_and_hearing(daemon: Daemon) -> None:
    assert tone.voice_of(daemon.settings) == (DEFAULT_TALKING, DEFAULT_HEARING)
    talking, hearing = tone.set_voice(daemon.settings, {"mode": "summaries", "voice": "george"}, None)
    assert (
        talking == {**DEFAULT_TALKING, "mode": "summaries", "voice": "bm_george"}
        and hearing == DEFAULT_HEARING
    )
    talking, hearing = tone.set_voice(daemon.settings, None, {"mode": "whisper", "hold_key": "F8"})
    assert talking["voice"] == "bm_george" and hearing == {"mode": "whisper", "hold_key": "F8"}
    assert tone.set_voice(daemon.settings, None, None) == tone.voice_of(daemon.settings)  # writes nothing
    before = rows(daemon)
    with pytest.raises(ApiError, match="hearing mode"):  # a good talking body beside a bad hearing one
        tone.set_voice(daemon.settings, {"mode": "talk"}, {"mode": "ears"})
    with pytest.raises(ApiError, match="Local-only"):  # the voice's own no, before anything is written
        tone.set_voice(daemon.settings, {"mode": "talk"}, {"mode": "system"}, refuse=_local_only)
    assert rows(daemon) == before
    assert set(before) == {"tone_talk_mode", "tone_hold_key", "voice_speak", "voice_name", "voice_hear"}


def _local_only(body: Mapping[str, Any]) -> None:
    if "chatgpt" in body.values():
        raise ApiError("engine_unavailable", "Local-only is on")


def test_only_the_seam_names_the_tone_rows() -> None:
    """Talking and hearing are read and written by `voice_of` and `set_voice` alone (ADR 0090, 3)."""
    names = list(tone.TONE_ROWS.values())
    for path in SRC.rglob("*.py"):
        if path.name == "tone.py" and path.parent == SRC:
            continue
        text = path.read_text(encoding="utf-8")
        assert not [n for n in names if n in text], path.relative_to(SRC)
        assert "TONE_ROWS" not in text, path.relative_to(SRC)


def test_the_tone_survives_a_reopen(tmp_path: Path) -> None:
    first = Daemon.open(tmp_path)
    tone.set_tone(first.settings, {"writing": DIALS, "talking": {"mode": "talk", "speed": 0.9}})
    first.store.close()
    again = Daemon.open(tmp_path)
    try:
        t = tone.tone(again.settings)
        assert t["writing"] == DIALS and t["talking"]["mode"] == "talk" and t["talking"]["speed"] == 0.9
        assert again.settings.manner() == manner_of(DIALS)
    finally:
        again.store.close()
