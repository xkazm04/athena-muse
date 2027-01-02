"""Daemon-held settings both windows agree on (ADR 0012).

One key/value row each in the `settings` table. A row that is missing or holds a value the contract
does not know reads as its default, so an old or hand-edited database never fails a window's start.
The engine row is the exception: an unknown engine is kept and stops the turn (ADR 0059).
"""

from __future__ import annotations

import typing
from collections.abc import Callable
from contextlib import AbstractContextManager
from typing import TYPE_CHECKING, Any, TypedDict, cast

from athena import person
from athena.athenas.manifest import is_id
from athena.codes import said
from athena.contracts import (
    EPISODE_DAYS_MAX,
    HUE_MAX,
    BuiltInForm,
    Effects,
    EngineId,
    LightBy,
    Locale,
    LocaleView,
    Look,
    Manner,
    MannerChallenge,
    MannerCheckins,
    MannerLength,
    MannerWarmth,
    MemorySettings,
    MotionChoice,
    Palette,
    Person,
    ThemeChoice,
    TypeScale,
    VoiceEngine,
)
from athena.errors import ApiError
from athena.manner import DEFAULT_MANNER
from athena.store import Store
from athena.voice import manifest as voice_manifest

if TYPE_CHECKING:
    import sqlite3

ACTIVE_SPACE_KEY = "active_space_id"
ENGINE_KEY = "engine"
ENGINE_MODEL_KEY = "engine_model"  # the model chosen with it; "" or no row: the engine's default
LOCAL_ONLY_KEY = "local_only"
THEME_KEY = "theme"
TYPE_SCALE_KEY = "type_scale"
MOTION_KEY = "motion"
PALETTE_KEY = "palette"  # ADR 0082
LIGHT_BY_KEY = "light_by"  # ADR 0109
FORM_KEY = "form"  # ADR 0109
ACCENT_KEY = "accent"  # ADR 0127: a hue in digits; no row: the palette's own colour
OWN_ACCENT = "own"  # on the wire: gives the colour back to the palette
EFFECTS_KEY = "effects"  # ADR 0120
PERSON_NAME_KEY = "person_name"  # ADR 0110: no row until they gave a name
LOCALE_KEY = "locale"  # ADR 0082
EPISODE_DAYS_KEY = "episode_days"  # ADR 0039: how long an exchange is kept; missing = for good

DEFAULT_LOOK: Look = {
    "theme": "auto",
    "type_scale": "standard",
    "motion": "system",
    "palette": "lumen",
    "light_by": "hand",
    "form": "flock",
    "effects": "auto",
}
DEFAULT_LOCALE: Locale = "en"
LOCALES: tuple[str, ...] = typing.get_args(Locale)
RTL: frozenset[str] = frozenset({"ar"})  # the locales that read right to left

# The look's rows: the wire key, the stored key and the values the contract allows. A form that was
# taken away (ADR 0109) reads as the default like any value the contract does not know. The form's row may
# also hold the id of a package (ADR 0192): chosen only while she is here, read back even when she is gone.
LOOK_ROWS: dict[str, tuple[str, tuple[str, ...]]] = {
    "theme": (THEME_KEY, typing.get_args(ThemeChoice)),
    "type_scale": (TYPE_SCALE_KEY, typing.get_args(TypeScale)),
    "motion": (MOTION_KEY, typing.get_args(MotionChoice)),
    "palette": (PALETTE_KEY, typing.get_args(Palette)),
    "light_by": (LIGHT_BY_KEY, typing.get_args(LightBy)),
    "form": (FORM_KEY, typing.get_args(BuiltInForm)),
    "effects": (EFFECTS_KEY, typing.get_args(Effects)),
}
ENGINE_IDS: tuple[str, ...] = typing.get_args(EngineId)

# Athena's manner (ADR 0040), one row each: the wire key, the stored key and the values allowed.
MANNER_ROWS: dict[str, tuple[str, tuple[str, ...]]] = {
    "length": ("manner_length", typing.get_args(MannerLength)),
    "warmth": ("manner_warmth", typing.get_args(MannerWarmth)),
    "challenge": ("manner_challenge", typing.get_args(MannerChallenge)),
    "checkins": ("manner_checkins", typing.get_args(MannerCheckins)),
}

# The voice (ADR 0069), one row each. The rows hold what was chosen, never whether it can run.
VOICE_ENGINES: tuple[str, ...] = typing.get_args(VoiceEngine)
VOICE_ROWS = {"hear": "voice_hear", "speak": "voice_speak", "voice": "voice_name", "rate": "voice_rate"}


def _not_here(_: str) -> None:
    """Until a shelf is there to ask: no package is on this computer."""
    raise ApiError("unknown_ref", said("athenas.none"))


class VoiceChoice(TypedDict):
    hear: VoiceEngine
    speak: VoiceEngine
    voice: str  # the speaking engine's voice; "" while speaking is off
    rate: int


class Settings:
    def __init__(self, store: Store) -> None:
        self._store = store
        self._on_local_only: list[Callable[[bool], None]] = []
        self._wearable: Callable[[str], None] = _not_here

    def on_form(self, ask: Callable[[str], None]) -> None:
        """`ask` is given the id of a package before it is stored as the form, and raises why she cannot be
        worn (`athenas.shelf`)."""
        self._wearable = ask

    def get(self, key: str, default: str = "") -> str:
        rows = self._store.query("SELECT value FROM settings WHERE key = ?", (key,))
        return str(rows[0]["value"]) if rows else default

    def set(self, key: str, value: str) -> None:
        self._store.run(
            "INSERT INTO settings(key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )

    def tx(self) -> AbstractContextManager[sqlite3.Connection]:
        """One transaction over several rows (the tone writes its dials and the manner together); `set`
        and the other writers called inside it join it."""
        return self._store.tx()

    def active_space(self) -> str:
        """`active_space_id`; "" (core) when unset. The caller checks the space still exists."""
        return self.get(ACTIVE_SPACE_KEY, "")

    def look(self) -> Look:
        """The stored look; each unknown or missing row reads as its default."""

        def row(wire: str) -> str:
            key, allowed = LOOK_ROWS[wire]
            value = self.get(key)
            known = value in allowed or (wire == "form" and is_id(value))
            return value if known else str(DEFAULT_LOOK[wire])  # type: ignore[literal-required]

        look: Look = {
            "theme": cast("ThemeChoice", row("theme")),
            "type_scale": cast("TypeScale", row("type_scale")),
            "motion": cast("MotionChoice", row("motion")),
            "palette": cast("Palette", row("palette")),
            "light_by": cast("LightBy", row("light_by")),
            "form": row("form"),
            "effects": cast("Effects", row("effects")),
        }
        accent = self.get(ACCENT_KEY)
        if accent.isascii() and accent.isdigit() and int(accent) <= HUE_MAX:
            look["accent"] = int(accent)
        return look

    def set_look(self, body: dict[str, Any]) -> Look:
        """Writes the rows the body names, all or none: one bad value refuses the whole body."""
        unknown = sorted(set(body) - {*LOOK_ROWS, "accent"})
        if unknown:
            raise ApiError("bad_request", f"Settings has no look called {unknown[0]}")
        if not body:
            raise ApiError("bad_request", f"send {', '.join(LOOK_ROWS)} or accent")
        rows = {wire: value for wire, value in body.items() if wire != "accent"}
        accent = body.get("accent", OWN_ACCENT)
        if accent != OWN_ACCENT and (type(accent) is not int or not 0 <= accent <= HUE_MAX):
            raise ApiError("bad_request", f"accent must be a hue from 0 to {HUE_MAX}, or {OWN_ACCENT}")
        for wire, value in rows.items():
            allowed = LOOK_ROWS[wire][1]
            if wire == "form" and is_id(value):
                self._wearable(cast("str", value))
            elif value not in allowed:
                raise ApiError("bad_request", f"{wire} must be one of {', '.join(allowed)}")
        with self._store.tx():
            for wire, value in rows.items():
                self.set(LOOK_ROWS[wire][0], cast("str", value))
            if "accent" in body:
                self._set_accent(accent)
        return self.look()

    def _set_accent(self, accent: int | str) -> None:
        if accent == OWN_ACCENT:
            self._store.run("DELETE FROM settings WHERE key = ?", (ACCENT_KEY,))
        else:
            self.set(ACCENT_KEY, str(accent))

    def person(self) -> Person:
        """What Athena calls the person (ADR 0110); "" until they gave a name."""
        return person.read(self.get(PERSON_NAME_KEY))

    def set_person(self, body: dict[str, Any]) -> Person:
        """`{name}`, by the rules in `person.checked`; an empty one takes the name away."""
        unknown = sorted(set(body) - {"name"})
        if unknown:
            raise ApiError("bad_request", f"Settings keeps no {unknown[0]} of the person")
        if name := person.checked(body.get("name")):
            self.set(PERSON_NAME_KEY, name)
        else:
            self._store.run("DELETE FROM settings WHERE key = ?", (PERSON_NAME_KEY,))
        return self.person()

    def locale(self) -> LocaleView:
        """The language of the app's own words and its direction (ADR 0082); unknown reads as English."""
        value = self.get(LOCALE_KEY)
        locale = cast("Locale", value if value in LOCALES else DEFAULT_LOCALE)
        return {"locale": locale, "dir": "rtl" if locale in RTL else "ltr"}

    def set_locale(self, body: dict[str, Any]) -> LocaleView:
        unknown = sorted(set(body) - {"locale"})
        if unknown:
            raise ApiError("bad_request", f"Settings has no locale setting called {unknown[0]}")
        if body.get("locale") not in LOCALES:
            raise ApiError("bad_request", f"locale must be one of {', '.join(LOCALES)}")
        self.set(LOCALE_KEY, cast("str", body["locale"]))
        return self.locale()

    def manner(self) -> Manner:
        """How Athena speaks to the person (ADR 0040); each unknown or missing row reads as its
        default. Read only into her own instructions, never by a twin."""

        def row(wire: str) -> str:
            key, allowed = MANNER_ROWS[wire]
            value = self.get(key)
            return value if value in allowed else str(DEFAULT_MANNER[wire])  # type: ignore[literal-required]

        return {
            "length": cast("MannerLength", row("length")),
            "warmth": cast("MannerWarmth", row("warmth")),
            "challenge": cast("MannerChallenge", row("challenge")),
            "checkins": cast("MannerCheckins", row("checkins")),
        }

    def set_manner(self, body: dict[str, Any]) -> Manner:
        """Writes the rows the body names, all or none: one bad value refuses the whole body."""
        unknown = sorted(set(body) - set(MANNER_ROWS))
        if unknown:
            raise ApiError("bad_request", f"Athena's manner has no setting called {unknown[0]}")
        if not body:
            raise ApiError("bad_request", "send length, warmth, challenge or checkins")
        for wire, value in body.items():
            allowed = MANNER_ROWS[wire][1]
            if value not in allowed:
                raise ApiError("bad_request", f"{wire} must be one of {', '.join(allowed)}")
        with self._store.tx():
            for wire, value in body.items():
                self.set(MANNER_ROWS[wire][0], cast("str", value))
        return self.manner()

    def episode_days(self) -> int | None:
        """How many days an exchange is kept (ADR 0039); None keeps every one. A row that does not
        read as a whole number from 1 to EPISODE_DAYS_MAX keeps every one (never sweeps by mistake)."""
        raw = self.get(EPISODE_DAYS_KEY)
        if not raw.isdigit():
            return None
        days = int(raw)
        return days if 1 <= days <= EPISODE_DAYS_MAX else None

    def memory(self) -> MemorySettings:
        days = self.episode_days()
        return {} if days is None else {"episode_days": days}

    def set_memory(self, body: dict[str, Any]) -> MemorySettings:
        """`{episode_days}`: a whole number of days from 1 to EPISODE_DAYS_MAX, or null to keep every
        exchange. Facts are never swept by this."""
        unknown = sorted(set(body) - {"episode_days"})
        if unknown or "episode_days" not in body:
            raise ApiError(
                "bad_request", "send episode_days: a number of days, or null to keep every exchange"
            )
        days = body["episode_days"]
        if days is None:
            self._store.run("DELETE FROM settings WHERE key = ?", (EPISODE_DAYS_KEY,))
            return self.memory()
        if isinstance(days, bool) or not isinstance(days, int) or not 1 <= days <= EPISODE_DAYS_MAX:
            raise ApiError("bad_request", f"episode_days must be a whole number from 1 to {EPISODE_DAYS_MAX}")
        self.set(EPISODE_DAYS_KEY, str(days))
        return self.memory()

    def engine_choice(self) -> str:
        """The engine chosen in Settings as stored, or "" when none was. Unlike the look's rows, a value
        this version does not know is answered as it is, not as the default: the engine module stops
        the turn on it with the reason (ADR 0059), so a downgrade never hands it to another provider."""
        return self.get(ENGINE_KEY)

    def engine_model(self) -> str:
        """The model chosen with the engine in Settings, or "" for that engine's default (ADR NEXT-u).
        It belongs to that choice alone: with no engine chosen here there is no model either."""
        return self.get(ENGINE_MODEL_KEY).strip() if self.engine_choice() else ""

    def set_engine(self, engine: str, model: str = "") -> None:
        """Stores the engine and its model together, so a model never follows to another engine. The
        caller checks both."""
        with self.tx():
            self.set(ENGINE_KEY, engine)
            self.set(ENGINE_MODEL_KEY, model)

    def local_only(self) -> bool:
        """Local-only (ADR 0034): on keeps every turn on this computer. Off when the row is missing
        or holds anything but "1"."""
        return self.get(LOCAL_ONLY_KEY) == "1"

    def set_local_only(self, on: bool) -> None:
        self.set(LOCAL_ONLY_KEY, "1" if on else "0")
        for hear in self._on_local_only:
            hear(on)

    def on_local_only(self, hear: Callable[[bool], None]) -> None:
        """`hear` is called each time local-only is set, after it is stored: what is live and leaves the
        computer has to end, not only what starts next."""
        self._on_local_only.append(hear)

    def voice(self) -> VoiceChoice:
        """What was chosen for hearing and for speaking; both off until chosen. A row that does not read
        is off, or the voice's default."""

        def engine(side: str) -> VoiceEngine:
            value = self.get(VOICE_ROWS[side])
            return cast("VoiceEngine", value) if value in VOICE_ENGINES else "off"

        speak = engine("speak")
        rate = self.get(VOICE_ROWS["rate"])
        low, high = voice_manifest.RATES
        return {
            "hear": engine("hear"),
            "speak": speak,
            "voice": voice_manifest.chosen_voice(speak, self.get(VOICE_ROWS["voice"])),
            "rate": int(rate)
            if rate.isdecimal() and low <= int(rate) <= high
            else voice_manifest.DEFAULT_RATE,
        }

    def set_voice(self, body: dict[str, Any]) -> VoiceChoice:
        """Writes the rows the body names, all or none: one bad value refuses the whole body."""
        self.check_voice(body)
        with self._store.tx():
            for wire, value in body.items():
                self.set(VOICE_ROWS[wire], str(value))
        return self.voice()

    def check_voice(self, body: dict[str, Any]) -> None:
        """Raises for a body `set_voice` would not take."""
        unknown = sorted(set(body) - set(VOICE_ROWS))
        if unknown:
            raise ApiError("bad_request", f"the voice has no setting called {unknown[0]}")
        if not body:
            raise ApiError("bad_request", "send hear, speak, voice or rate")
        for side in ("hear", "speak"):
            if side in body and body[side] not in VOICE_ENGINES:
                raise ApiError("bad_request", f"{side} must be one of {', '.join(VOICE_ENGINES)}")
        speak = cast("VoiceEngine", body.get("speak", self.voice()["speak"]))
        offered = [v["id"] for v in voice_manifest.voices(speak)]
        if "voice" in body and body["voice"] not in offered:
            say = f"voice must be one of {', '.join(offered)}" if offered else "turn speaking on first"
            raise ApiError("bad_request", say)
        low, high = voice_manifest.RATES
        rate = body.get("rate", low)
        if isinstance(rate, bool) or not isinstance(rate, int) or not low <= rate <= high:
            raise ApiError("bad_request", f"rate must be a whole number from {low} to {high}")
