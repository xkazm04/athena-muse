"""A page's character (ADR NEXT-a, lumen.md): kept on its space, set by the person through POST /spaces/{id}
and by Athena through `Spaces.set_character`, which never overwrites the person's; checked strictly."""

from __future__ import annotations

import json
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import CHARACTER_PRESETS, CHARACTER_WHY_MAX, HUE_MAX, CharacterPreset
from athena.errors import ApiError
from athena.needs import lifecycle
from athena.spaces import character_of


def _look(start: CharacterPreset = "celebration", **over: Any) -> dict[str, Any]:
    """A preset's axes and hue as a character, with `over` on top."""
    p = CHARACTER_PRESETS[start]
    return {**p["axes"], "preset": start, "hue": p["hue"], **over}


def _project(client: TestClient) -> str:
    made = client.post("/spaces", json={"name": "Our wedding"})
    assert made.status_code == 201, made.text
    return str(made.json()["id"])


def test_a_character_round_trips_through_the_route_as_the_persons(client: TestClient) -> None:
    space = _project(client)
    assert "character" not in client.get(f"/spaces/{space}").json()  # omitted: none chosen
    sent = _look(warmth="cool", by="athena", why="A wedding is warm.")  # `by` and `why` are not taken
    r = client.post(f"/spaces/{space}", json={"character": sent})
    assert r.status_code == 200, r.text
    want = {**_look(warmth="cool"), "by": "person"}
    assert r.json()["character"] == want
    assert client.get(f"/spaces/{space}").json()["character"] == want
    assert next(s for s in client.get("/spaces").json()["spaces"] if s["id"] == space)["character"] == want
    # a patch without it keeps it; null clears it
    assert client.post(f"/spaces/{space}", json={"name": "Our big day"}).json()["character"] == want
    cleared = client.post(f"/spaces/{space}", json={"character": None}).json()
    assert "character" not in cleared and cleared["name"] == "Our big day"


def test_set_character_never_overwrites_the_persons(client: TestClient, daemon: Daemon) -> None:
    space = _project(client)
    hers = _look("journey", why="  A trip   goes somewhere. ")
    set_ = daemon.spaces.set_character(space, hers)
    assert set_ is not None
    assert set_["character"] == {**_look("journey"), "by": "athena", "why": "A trip goes somewhere."}
    again = daemon.spaces.set_character(space, _look("ledger"))  # her own she may change
    assert again is not None and again["character"]["preset"] == "ledger" and "why" not in again["character"]

    client.post(f"/spaces/{space}", json={"character": _look("home")})
    before = daemon.spaces.get(space)
    assert daemon.spaces.set_character(space, _look("venture", why="Money.")) is None
    after = daemon.spaces.get(space)
    assert after == before and after["character"]["preset"] == "home"  # nothing written, not even `updated`

    client.post(f"/spaces/{space}", json={"character": None})  # cleared, none is the person's any more
    assert daemon.spaces.set_character(space, _look("venture")) is not None
    with pytest.raises(ApiError) as gone:
        daemon.spaces.set_character("spc_00000000", _look())
    assert gone.value.error == "unknown_ref"


def test_a_need_kept_as_a_project_keeps_its_character(client: TestClient, daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    assert daemon.spaces.set_character(need, _look(why="A celebration.")) is not None
    assert (
        next(n for n in client.get("/needs").json()["needs"] if n["id"] == need)["character"]["by"]
        == "athena"
    )
    kept = client.post(f"/needs/{need}/keep", json={"life": "static", "name": "Wedding"}).json()["space"]
    assert kept["id"] == need and kept["character"] == {**_look(), "by": "athena", "why": "A celebration."}


@pytest.mark.parametrize(
    ("bad", "says"),
    [
        (_look(warmth="hot"), "A page's warmth is one of warm, neutral, cool, not “hot”."),
        (_look(voice=None), "A page's voice is one of sans, serif, round, mono, not “None”."),
        ({k: v for k, v in _look().items() if k != "tempo"}, "A page's tempo is one of calm, even, brisk"),
        (_look(preset="gala"), "There is no preset “gala”; the presets are celebration, journey,"),
        (_look(preset=["case"]), "There is no preset “['case']”"),
        (_look(hue=HUE_MAX + 1), f"A page's hue is a whole number from 0 to {HUE_MAX}."),
        (_look(hue=True), "A page's hue is a whole number"),
        (_look(font="Comic"), "A page's character has no font."),
        ("celebration", "A page's character is its preset, its six axes and a hue."),
    ],
)
def test_a_bad_character_is_refused_with_its_reason_and_nothing_is_written(
    client: TestClient, bad: Any, says: str
) -> None:
    space = _project(client)
    r = client.post(f"/spaces/{space}", json={"name": "Renamed", "character": bad})
    assert r.status_code == 400
    body = r.json()
    assert body["error"] == "bad_request" and body["reason"].startswith(says), body["reason"]
    assert body["reason_code"]["code"].startswith("character.")
    still = client.get(f"/spaces/{space}").json()
    assert still["name"] == "Our wedding" and "character" not in still


def test_athenas_reason_is_one_short_sentence(daemon: Daemon) -> None:
    assert "why" not in character_of(_look(why="Kept by the person? No."), "person")
    for why in ("", "   ", 3, "x" * (CHARACTER_WHY_MAX + 1)):
        with pytest.raises(ApiError) as refused:
            character_of(_look(why=why), "athena")
        assert refused.value.code is not None and refused.value.code["code"] == "character.why"
    assert character_of(_look(why="x" * CHARACTER_WHY_MAX), "athena")["why"] == "x" * CHARACTER_WHY_MAX


def test_a_kept_character_that_no_longer_checks_reads_as_none(client: TestClient, daemon: Daemon) -> None:
    space = _project(client)
    for stored in (json.dumps({**_look(), "by": "person", "material": "chrome"}), "not json", "[1]"):
        daemon.store.run("UPDATE spaces SET character = ? WHERE id = ?", (stored, space))
        assert "character" not in client.get(f"/spaces/{space}").json(), stored
    # one that does not read is no person's, so Athena may set hers over it
    assert daemon.spaces.set_character(space, _look()) is not None
