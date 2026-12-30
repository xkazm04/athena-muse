"""Look, locale and tone (ADR 0082, ADR 0109): the palette, who decides it and her form are look rows like
the others, the locale reaches both windows on the `settings` event with its direction, and the tone's
writing dials read the stored manner and map back onto it."""

from __future__ import annotations

import itertools
import typing
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import (
    HUE_MAX,
    TONE_DIAL_MAX,
    TONE_DIAL_MIN,
    VOICE_SPEED_MAX,
    VOICE_SPEED_MIN,
    BuiltInForm,
    SettingsView,
)
from athena.manner import DEFAULT_MANNER, DEFAULT_TALKING, manner_of, tone_of, writing_of
from athena.settings import ACCENT_KEY, EFFECTS_KEY, FORM_KEY, LIGHT_BY_KEY, LOCALE_KEY, PALETTE_KEY
from settings_kit import heard
from shape_kit import conforms

# --- the palette ------------------------------------------------------------------------------------------


def test_a_palette_is_chosen_like_any_look_and_both_windows_hear_it(
    client: TestClient, daemon: Daemon
) -> None:
    seen = heard(daemon)
    look = client.post("/settings/look", json={"palette": "pearl"}).json()["look"]
    assert look["palette"] == "pearl" and look["theme"] == "auto"
    assert seen == [{"type": "settings", "look": look}]
    assert client.post("/settings/look", json={"theme": "dark"}).json()["look"]["palette"] == "pearl"


def test_an_unknown_stored_palette_reads_as_lumen(client: TestClient, daemon: Daemon) -> None:
    daemon.settings.set(PALETTE_KEY, "neon")
    assert client.get("/settings").json()["look"]["palette"] == "lumen"


# --- her form, and who decides the light (ADR 0109) -----------------------------------------------------


def test_each_form_is_kept_and_both_windows_hear_it(client: TestClient, daemon: Daemon) -> None:
    assert client.get("/settings").json()["look"]["form"] == "flock"  # until somebody chooses
    seen = heard(daemon)
    for form in typing.get_args(BuiltInForm):
        look = client.post("/settings/look", json={"form": form}).json()["look"]
        assert look["form"] == form and look["palette"] == "lumen"
        assert seen[-1] == {"type": "settings", "look": look}
    assert client.get("/settings").json()["look"]["form"] == typing.get_args(BuiltInForm)[-1]


def test_a_form_that_was_taken_away_reads_as_the_default(client: TestClient, daemon: Daemon) -> None:
    daemon.settings.set(FORM_KEY, "loom")
    assert client.get("/settings").json()["look"]["form"] == "flock"
    client.post("/settings/look", json={"theme": "dark"})  # another row written beside it
    assert daemon.settings.get(FORM_KEY) == "loom"  # kept as it was, so it is back if the form is


def test_the_clock_decides_the_light_and_the_chosen_palette_waits(client: TestClient, daemon: Daemon) -> None:
    client.post("/settings/look", json={"palette": "dune"})
    seen = heard(daemon)
    look = client.post("/settings/look", json={"light_by": "clock"}).json()["look"]
    assert look["light_by"] == "clock" and look["palette"] == "dune"
    assert seen == [{"type": "settings", "look": look}]
    back = client.post("/settings/look", json={"light_by": "hand"}).json()["look"]
    assert back["light_by"] == "hand" and back["palette"] == "dune"
    daemon.settings.set(LIGHT_BY_KEY, "moon")
    assert client.get("/settings").json()["look"]["light_by"] == "hand"


# --- the person's own colour (ADR 0127) -------------------------------------------------------------------


def test_a_colour_of_ones_own_is_a_hue_and_both_windows_hear_it(client: TestClient, daemon: Daemon) -> None:
    assert "accent" not in client.get("/settings").json()["look"]  # the palette's own until somebody chooses
    seen = heard(daemon)
    for hue in (0, 210, HUE_MAX):
        look = client.post("/settings/look", json={"accent": hue}).json()["look"]
        assert look["accent"] == hue and look["palette"] == "lumen"
        assert seen[-1] == {"type": "settings", "look": look}
    # it stays with them through another palette and another form
    look = client.post("/settings/look", json={"palette": "pearl", "form": "stone"}).json()["look"]
    assert look["accent"] == HUE_MAX
    conforms(client.get("/settings").json(), SettingsView)


def test_the_colour_goes_back_to_the_palette(client: TestClient, daemon: Daemon) -> None:
    client.post("/settings/look", json={"accent": 40})
    look = client.post("/settings/look", json={"accent": "own", "theme": "dark"}).json()["look"]
    assert "accent" not in look and look["theme"] == "dark"
    assert "accent" not in client.post("/settings/look", json={"accent": "own"}).json()["look"]


@pytest.mark.parametrize("accent", [-1, HUE_MAX + 1, 40.5, True, "40", "red", None, []])
def test_what_is_no_hue_is_refused_whole(client: TestClient, accent: Any) -> None:
    client.post("/settings/look", json={"accent": 40})
    r = client.post("/settings/look", json={"accent": accent, "theme": "dark"})
    assert r.status_code == 400 and "accent must be a hue from 0 to 359, or own" in r.json()["reason"]
    look = client.get("/settings").json()["look"]
    assert look["accent"] == 40 and look["theme"] == "auto"


@pytest.mark.parametrize("stored", ["", "red", "360", "-4", "4.5", "\u0664\u0660"])
def test_a_stored_colour_nobody_can_read_is_the_palettes_own(
    client: TestClient, daemon: Daemon, stored: str
) -> None:
    daemon.settings.set(ACCENT_KEY, stored)
    assert "accent" not in client.get("/settings").json()["look"]


def test_how_much_is_drawn_is_kept_and_an_unknown_one_reads_as_automatic(
    client: TestClient, daemon: Daemon
) -> None:
    seen = heard(daemon)
    look = client.post("/settings/look", json={"effects": "light"}).json()["look"]
    assert look["effects"] == "light" and seen == [{"type": "settings", "look": look}]
    daemon.settings.set(EFFECTS_KEY, "plain")
    assert client.get("/settings").json()["look"]["effects"] == "auto"


# --- the locale -------------------------------------------------------------------------------------------


def test_a_fresh_daemon_reads_english_left_to_right(client: TestClient) -> None:
    assert client.get("/settings").json()["locale"] == {"locale": "en", "dir": "ltr"}


def test_arabic_reads_right_to_left_and_both_windows_hear_it(client: TestClient, daemon: Daemon) -> None:
    seen = heard(daemon)
    r = client.post("/settings/locale", json={"locale": "ar"})
    assert r.status_code == 200 and r.json()["locale"] == {"locale": "ar", "dir": "rtl"}
    assert seen == [{"type": "settings", "locale": {"locale": "ar", "dir": "rtl"}}]
    assert client.post("/settings/locale", json={"locale": "en"}).json()["locale"]["dir"] == "ltr"


@pytest.mark.parametrize(
    ("body", "said"),
    [
        ({"locale": "fr"}, "locale must be one of en, ar"),
        ({}, "locale must be one of en, ar"),
        ({"locale": "ar", "dir": "rtl"}, "no locale setting called dir"),
    ],
)
def test_a_bad_locale_is_refused_and_nothing_changes(
    client: TestClient, body: dict[str, Any], said: str
) -> None:
    r = client.post("/settings/locale", json=body)
    assert r.status_code == 400 and said in r.json()["reason"]
    assert client.get("/settings").json()["locale"]["locale"] == "en"


def test_an_unknown_stored_locale_reads_as_english(client: TestClient, daemon: Daemon) -> None:
    daemon.settings.set(LOCALE_KEY, "klingon")
    assert client.get("/settings").json()["locale"] == {"locale": "en", "dir": "ltr"}


# --- the tone ---------------------------------------------------------------------------------------------


def test_settings_answers_the_tone_read_from_the_manner(client: TestClient) -> None:
    view = client.get("/settings").json()
    conforms(view, SettingsView)
    assert view["tone"]["writing"] == {"warmth": 1, "brevity": 3, "challenge": 2, "initiative": 1}
    assert view["tone"]["talking"] == DEFAULT_TALKING
    assert view["tone"]["hearing"] == {"mode": "type", "hold_key": "ControlRight"}
    client.post("/settings/manner", json={"warmth": "warm", "length": "detailed", "checkins": "often"})
    writing = client.get("/settings").json()["tone"]["writing"]
    assert writing == {"warmth": 3, "brevity": 1, "challenge": 2, "initiative": 3}


def test_every_manner_reads_as_dials_and_back_unchanged() -> None:
    steps = (
        ("brief", "balanced", "detailed"),
        ("plain", "friendly", "warm"),
        ("rarely", "sometimes", "often"),
        ("off", "sometimes", "often"),
    )
    for length, warmth, challenge, checkins in itertools.product(*steps):
        manner = {"length": length, "warmth": warmth, "challenge": challenge, "checkins": checkins}
        assert manner_of(writing_of(manner)) == manner


def test_a_dial_reads_back_as_the_nearest_step() -> None:
    low = manner_of({"warmth": 0, "brevity": 0, "challenge": 0, "initiative": 0})
    assert low == {"length": "detailed", "warmth": "plain", "challenge": "rarely", "checkins": "off"}
    high = manner_of({"warmth": 4, "brevity": 4, "challenge": 4, "initiative": 4})
    assert high == {"length": "brief", "warmth": "warm", "challenge": "often", "checkins": "often"}
    calm = manner_of({"warmth": 2, "brevity": 3, "challenge": 2, "initiative": 1})  # the setup's default
    assert calm == {"length": "brief", "warmth": "friendly", "challenge": "sometimes", "checkins": "off"}
    with pytest.raises(ValueError, match="a dial runs from 0 to 4"):
        manner_of({"warmth": TONE_DIAL_MAX + 1, "brevity": 2, "challenge": 2, "initiative": TONE_DIAL_MIN})


def test_the_default_tone_is_text_only_at_normal_speed() -> None:
    tone = tone_of(DEFAULT_MANNER)
    assert tone["talking"]["mode"] == "text" and "voice" not in tone["talking"]
    assert VOICE_SPEED_MIN <= tone["talking"]["speed"] <= VOICE_SPEED_MAX
    tone["talking"]["speed"] = 0.9  # a copy: the defaults stay as they are
    assert DEFAULT_TALKING["speed"] == 1.0
