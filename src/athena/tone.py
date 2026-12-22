"""The tone (ADR 0082, 3 and 4; ADR 0090, 2 and 3; ADR 0096): how Athena writes, talks and hears, answered
in `GET /settings` and set by `POST /settings/tone`.

- **Writing** is four dials of TONE_DIAL_MIN to TONE_DIAL_MAX, one row each (`WRITING_ROWS`). Storing
  dials stores all four (a body that names some keeps the others as they read now) and writes the manner
  they map to (`manner.manner_of`) beside them, in one transaction, so her instructions and
  `POST /settings/manner` keep working and a client that knows only the manner sees no change.
- **Reading the dials.** The stored dials are answered only while the stored manner still maps from them.
  Before any dial is stored, or once the manner was changed on its own (`POST /settings/manner`), the
  dials read from the manner (`manner.writing_of`), so the two never disagree.
- **Talking and hearing** are read and written only by `voice_of` and `set_voice`. Whether she speaks, in
  which voice, at what pace, and what hears the person are the voice's own choice (ADR 0069,
  `Settings.voice()`), stored once; the tone keeps only what the voice has no setting for (`TONE_ROWS`).
- **A body** names any of writing, talking and hearing; an unknown part or setting, an empty body or part,
  or one bad value refuses the whole body, and nothing is written.

A row that is missing or holds a value the contract does not know reads as its default, as every Settings
row does (`settings.py`).
"""

from __future__ import annotations

import math
import re
import typing
from collections.abc import Callable, Iterable, Mapping
from typing import Any, cast

from athena.contracts import (
    TONE_DIAL_MAX,
    TONE_DIAL_MIN,
    VOICE_SPEED_MAX,
    VOICE_SPEED_MIN,
    HearingTone,
    HearMode,
    TalkDelivery,
    TalkDetail,
    TalkingTone,
    TalkMode,
    Tone,
    VoiceEngine,
    WritingTone,
)
from athena.errors import ApiError
from athena.manner import DEFAULT_HEARING, DEFAULT_TALKING, manner_of, writing_of
from athena.settings import VOICE_ROWS, Settings
from athena.voice import manifest as voice_manifest

#: The tone's rows in the `settings` table: the wire key and the stored key.
WRITING_ROWS: dict[str, str] = {
    "warmth": "tone_warmth",
    "brevity": "tone_brevity",
    "challenge": "tone_challenge",
    "initiative": "tone_initiative",
}
#: What each part of a body may name.
PARTS: dict[str, tuple[str, ...]] = {
    "writing": tuple(WRITING_ROWS),
    "talking": ("mode", "voice", "speed", "detail", "delivery"),
    "hearing": ("mode", "hold_key"),
}
#: What the tone keeps itself, because the voice (ADR 0069) has no setting for it: which of `summaries` and
#: `talk` was chosen while speaking is on, how much of a reply is read and how, and the hold-to-talk key.
#: Speaking, the voice, the pace and what hears the person are the voice's rows (`Settings.voice()`).
TONE_ROWS: dict[str, str] = {
    "talk_mode": "tone_talk_mode",
    "detail": "tone_talk_detail",
    "delivery": "tone_talk_delivery",
    "hold_key": "tone_hold_key",
}
#: What hears the person, as the tone names it and as the voice does: `system` is the cloud lane, the
#: ChatGPT plan through Codex (the audio leaves the computer).
HEAR_ENGINES: dict[HearMode, VoiceEngine] = {"whisper": "on_device", "system": "chatgpt", "type": "off"}
HEAR_OF: dict[VoiceEngine, HearMode] = {engine: mode for mode, engine in HEAR_ENGINES.items()}
#: The voice's row for its voice, written here only while speaking is off (`Settings.set_voice` refuses a
#: voice then): the choice is kept for when speaking is on again.
_VOICE_ROW = VOICE_ROWS["voice"]

TALK_MODES: tuple[str, ...] = typing.get_args(TalkMode)
TALK_DETAILS: tuple[str, ...] = typing.get_args(TalkDetail)
TALK_DELIVERIES: tuple[str, ...] = typing.get_args(TalkDelivery)
HEAR_MODES: tuple[str, ...] = typing.get_args(HearMode)
#: Every voice any engine offers (`af_heart`, ..., `account`), by the voice's own id.
VOICE_IDS: tuple[str, ...] = tuple(
    v["id"] for engine in ("on_device", "chatgpt") for v in voice_manifest.voices(engine)
)
#: ADR 0090's short spelling of a voice on this computer (`heart` for `af_heart`), still taken on a write.
SHORT_VOICES: dict[str, str] = {v.id.partition("_")[2]: v.id for v in voice_manifest.DEVICE_VOICES}
#: A key as `KeyboardEvent.code` names it (`ControlRight`, `F8`, `KeyM`), up to 32 characters.
HOLD_KEY = re.compile(r"[A-Za-z][A-Za-z0-9]{0,31}")


def _listed(names: Iterable[str]) -> str:
    """`a, b or c`."""
    *rest, last = names
    return f"{', '.join(rest)} or {last}" if rest else last


# --- reading ----------------------------------------------------------------------------------------


def tone(settings: Settings) -> Tone:
    """The tone `GET /settings` answers: the dials (see `writing`), and talking and hearing through the
    seam."""
    talking, hearing = voice_of(settings)
    return {"writing": writing(settings), "talking": talking, "hearing": hearing}


def writing(settings: Settings) -> WritingTone:
    """The stored dials while the stored manner maps from them; else the dials the manner reads as."""
    manner = settings.manner()
    stored = _stored_dials(settings)
    return stored if stored is not None and manner_of(stored) == manner else writing_of(manner)


def _stored_dials(settings: Settings) -> WritingTone | None:
    """The four stored dials, or None unless every one reads as a whole number of the dial's range."""
    dials: dict[str, int] = {}
    for wire, key in WRITING_ROWS.items():
        raw = settings.get(key)
        if not raw.isdecimal() or not TONE_DIAL_MIN <= int(raw) <= TONE_DIAL_MAX:
            return None
        dials[wire] = int(raw)
    return cast("WritingTone", dials)


def _one_of(raw: str, allowed: tuple[str, ...], default: str) -> str:
    return raw if raw in allowed else default


# --- the seam: talking and hearing ------------------------------------------------------------------


def voice_of(settings: Settings) -> tuple[TalkingTone, HearingTone]:
    """How Athena talks and what hears the person: the only code that reads them (ADR 0090, 3; ADR 0096).

    Read from the voice's choice (`Settings.voice()`, ADR 0069), stored once:

    - talking `mode`: speaking `off` reads `text`; speaking on (`on_device` or `chatgpt`) reads `summaries` or
      `talk`, which of the two kept in `tone_talk_mode` (`summaries` when it says neither);
    - `voice`: the voice's own id (`af_heart`), omitted while speaking is off;
    - `speed`: the rate of 80 to 120 as 0.8 to 1.2 (rate / 100);
    - hearing `mode`: `on_device` reads `whisper`, `chatgpt` reads `system`, `off` reads `type`;
    - `detail`, `delivery` and `hold_key` are the tone's own rows (`TONE_ROWS`).
    """
    chosen = settings.voice()
    kept = settings.get(TONE_ROWS["talk_mode"])
    mode: TalkMode = "text" if chosen["speak"] == "off" else ("talk" if kept == "talk" else "summaries")
    talking: TalkingTone = {
        "mode": mode,
        "speed": chosen["rate"] / 100,
        "detail": cast(
            "TalkDetail", _one_of(settings.get(TONE_ROWS["detail"]), TALK_DETAILS, DEFAULT_TALKING["detail"])
        ),
        "delivery": cast(
            "TalkDelivery",
            _one_of(settings.get(TONE_ROWS["delivery"]), TALK_DELIVERIES, DEFAULT_TALKING["delivery"]),
        ),
    }
    if chosen["voice"]:
        talking["voice"] = chosen["voice"]
    key = settings.get(TONE_ROWS["hold_key"])
    hearing: HearingTone = {
        "mode": HEAR_OF[chosen["hear"]],
        "hold_key": key if HOLD_KEY.fullmatch(key) else DEFAULT_HEARING["hold_key"],
    }
    return talking, hearing


#: Asked before anything is written, with the voice's part of the body: the voice's own refusals that do
#: not depend on the body's shape (local-only's no to ChatGPT, `Voice.refuse`).
Refuse = Callable[[Mapping[str, Any]], None]


def set_voice(
    settings: Settings,
    talking: Mapping[str, Any] | None,
    hearing: Mapping[str, Any] | None,
    refuse: Refuse | None = None,
) -> tuple[TalkingTone, HearingTone]:
    """Writes the talking and hearing settings each body names (None: that part is left as it is), all or
    none: the only code that writes them (ADR 0090, 3; ADR 0096). What the voice holds goes through
    `Settings.set_voice`, mapped as `voice_of` reads it: talking `text` writes speaking `off`; `summaries` and
    `talk` keep a speaking side that is on as it is, else turn on `on_device`; a speed of 0.8 to 1.2 writes a
    rate of 80 to 120 (round(speed * 100)); hearing `whisper` writes `on_device`, `system` writes `chatgpt`,
    `type` writes `off`. A voice is the voice's own id or ADR 0090's short one (`heart`); while speaking is
    off it is kept for when speaking is on again, and null or "" clears it (the engine's first then reads).
    The caller tells the voice part that its choice changed (`Voice.settled`)."""
    rows, body = _voice_writes(settings, talking, hearing)
    if refuse is not None:
        refuse(body)
    with settings.tx():
        for key, value in rows.items():
            settings.set(key, value)
        if body:
            settings.set_voice(body)
    return voice_of(settings)


def _voice_writes(
    settings: Settings, talking: Mapping[str, Any] | None, hearing: Mapping[str, Any] | None
) -> tuple[dict[str, str], dict[str, Any]]:
    """The tone rows (key -> stored text) and the voice body the two parts write; raises on the first bad
    value, before anything is written."""
    rows: dict[str, str] = {}
    body: dict[str, Any] = {}
    now = settings.voice()
    if talking is not None:
        part = _part("talking", talking)
        for wire, value in part.items():
            if wire == "mode":
                mode = _choice("talking", wire, value, TALK_MODES)
                if mode == "text":
                    body["speak"] = "off"
                else:
                    body["speak"] = now["speak"] if now["speak"] != "off" else "on_device"
                    rows[TONE_ROWS["talk_mode"]] = mode
            elif wire == "detail":
                rows[TONE_ROWS["detail"]] = _choice("talking", wire, value, TALK_DETAILS)
            elif wire == "delivery":
                rows[TONE_ROWS["delivery"]] = _choice("talking", wire, value, TALK_DELIVERIES)
            elif wire == "speed":
                body["rate"] = _rate(value)
        if "voice" in part:
            voice = _voice_id(part["voice"])
            if voice and body.get("speak", now["speak"]) != "off":
                body["voice"] = voice  # the voice checks it against its engine's own list
            else:
                rows[_VOICE_ROW] = voice  # kept, or cleared, for when speaking is on
    if hearing is not None:
        for wire, value in _part("hearing", hearing).items():
            if wire == "mode":
                body["hear"] = HEAR_ENGINES[cast("HearMode", _choice("hearing", wire, value, HEAR_MODES))]
            elif isinstance(value, str) and HOLD_KEY.fullmatch(value):  # hold_key
                rows[TONE_ROWS["hold_key"]] = value
            else:
                raise ApiError(
                    "bad_request",
                    'hearing hold_key is a key as KeyboardEvent.code names it, such as "ControlRight"',
                )
    return rows, body


def _rate(speed: object) -> int:
    """The voice's rate for a speed: a number, not a bool, finite and within the range."""
    number = isinstance(speed, int | float) and not isinstance(speed, bool) and math.isfinite(speed)
    if not number or not VOICE_SPEED_MIN <= cast("float", speed) <= VOICE_SPEED_MAX:
        say = f"talking speed is a number from {VOICE_SPEED_MIN} to {VOICE_SPEED_MAX}"
        raise ApiError("bad_request", say)
    return round(cast("float", speed) * 100)


def _voice_id(value: object) -> str:
    """The voice's own id for a voice named in the tone ("" to clear), or why it is not one."""
    if value is None or value == "":
        return ""
    if isinstance(value, str) and value in VOICE_IDS:
        return value
    if isinstance(value, str) and value in SHORT_VOICES:
        return SHORT_VOICES[value]
    raise ApiError(
        "bad_request",
        f"talking voice is one of the voices GET /voice lists ({', '.join(VOICE_IDS)}), or null to clear it",
    )


# --- writing ----------------------------------------------------------------------------------------


def set_tone(settings: Settings, body: Mapping[str, Any], refuse: Refuse | None = None) -> Tone:
    """POST /settings/tone: any of writing, talking and hearing, all or none (the module's rules). `refuse` is
    the voice's own no (`set_voice`), asked before anything is written."""
    unknown = sorted(set(body) - set(PARTS))
    if unknown:
        raise ApiError("bad_request", f"the tone has no part called {unknown[0]}; send {_listed(PARTS)}")
    if not body:
        raise ApiError("bad_request", f"send {_listed(PARTS)}")
    # Every part is checked before anything is written: one bad value refuses the whole body.
    dials = _writing_dials(body["writing"]) if "writing" in body else None
    talking, hearing = body.get("talking"), body.get("hearing")
    if "talking" in body and talking is None:
        _part("talking", talking)
    if "hearing" in body and hearing is None:
        _part("hearing", hearing)
    voiced = talking is not None or hearing is not None
    if voiced:
        _voice_writes(settings, talking, hearing)
    with settings.tx():
        if dials is not None:
            merged = cast("WritingTone", {**writing(settings), **dials})
            for wire, value in merged.items():
                settings.set(WRITING_ROWS[wire], str(value))
            settings.set_manner(dict(manner_of(merged)))
        if voiced:
            set_voice(settings, talking, hearing, refuse)
    return tone(settings)


def _part(name: str, raw: object) -> Mapping[str, Any]:
    """One part of the body: an object naming at least one of its settings, and none it does not have."""
    allowed = PARTS[name]
    if not isinstance(raw, dict):
        raise ApiError("bad_request", f"{name} is an object with any of {_listed(allowed)}")
    unknown = sorted(set(raw) - set(allowed))
    if unknown:
        raise ApiError("bad_request", f"{name} has no setting called {unknown[0]}; send {_listed(allowed)}")
    if not raw:
        raise ApiError("bad_request", f"send {name} with any of {_listed(allowed)}")
    return cast("Mapping[str, Any]", raw)


def _writing_dials(raw: object) -> dict[str, int]:
    dials: dict[str, int] = {}
    for wire, value in _part("writing", raw).items():
        if (
            isinstance(value, bool)
            or not isinstance(value, int)
            or not TONE_DIAL_MIN <= value <= TONE_DIAL_MAX
        ):
            raise ApiError(
                "bad_request", f"writing {wire} is a whole number from {TONE_DIAL_MIN} to {TONE_DIAL_MAX}"
            )
        dials[wire] = value
    return dials


def _choice(part: str, wire: str, value: object, allowed: tuple[str, ...]) -> str:
    if not isinstance(value, str) or value not in allowed:
        raise ApiError("bad_request", f"{part} {wire} must be one of {', '.join(allowed)}")
    return value
