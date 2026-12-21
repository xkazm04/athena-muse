"""The tone (ADR 0082, 3 and 4; ADR 0090, 2 and 3): how Athena writes, talks and hears, kept in Settings
rows, answered in `GET /settings` and set by `POST /settings/tone`.

- **Writing** is four dials of TONE_DIAL_MIN to TONE_DIAL_MAX, one row each (`WRITING_ROWS`). Storing
  dials stores all four (a body that names some keeps the others as they read now) and writes the manner
  they map to (`manner.manner_of`) beside them, in one transaction, so her instructions and
  `POST /settings/manner` keep working and a client that knows only the manner sees no change.
- **Reading the dials.** The stored dials are answered only while the stored manner still maps from them.
  Before any dial is stored, or once the manner was changed on its own (`POST /settings/manner`), the
  dials read from the manner (`manner.writing_of`), so the two never disagree.
- **Talking and hearing** are read and written only by `voice_of` and `set_voice`, the one seam the voice
  feature's merge changes.
- **A body** names any of writing, talking and hearing; an unknown part or setting, an empty body or part,
  or one bad value refuses the whole body, and nothing is written.

A row that is missing or holds a value the contract does not know reads as its default, as every Settings
row does (`settings.py`).
"""

from __future__ import annotations

import math
import re
import typing
from collections.abc import Iterable, Mapping
from typing import TYPE_CHECKING, Any, cast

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
    WritingTone,
)
from athena.errors import ApiError
from athena.manner import DEFAULT_HEARING, DEFAULT_TALKING, manner_of, writing_of

if TYPE_CHECKING:
    from athena.settings import Settings

#: The tone's rows in the `settings` table: the wire key and the stored key.
WRITING_ROWS: dict[str, str] = {
    "warmth": "tone_warmth",
    "brevity": "tone_brevity",
    "challenge": "tone_challenge",
    "initiative": "tone_initiative",
}
TALKING_ROWS: dict[str, str] = {
    "mode": "tone_talk_mode",
    "voice": "tone_talk_voice",  # "" for none chosen
    "speed": "tone_talk_speed",
    "detail": "tone_talk_detail",
    "delivery": "tone_talk_delivery",
}
HEARING_ROWS: dict[str, str] = {"mode": "tone_hear_mode", "hold_key": "tone_hold_key"}
PARTS: dict[str, dict[str, str]] = {"writing": WRITING_ROWS, "talking": TALKING_ROWS, "hearing": HEARING_ROWS}

TALK_MODES: tuple[str, ...] = typing.get_args(TalkMode)
TALK_DETAILS: tuple[str, ...] = typing.get_args(TalkDetail)
TALK_DELIVERIES: tuple[str, ...] = typing.get_args(TalkDelivery)
HEAR_MODES: tuple[str, ...] = typing.get_args(HearMode)
#: A voice's short id (`heart`), up to 40 characters.
VOICE_ID = re.compile(r"[a-z][a-z0-9_]{0,39}")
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


def _speed(raw: str) -> float:
    try:
        speed = float(raw)
    except ValueError:
        return DEFAULT_TALKING["speed"]
    ok = math.isfinite(speed) and VOICE_SPEED_MIN <= speed <= VOICE_SPEED_MAX
    return speed if ok else DEFAULT_TALKING["speed"]


# --- the seam: talking and hearing ------------------------------------------------------------------


def voice_of(settings: Settings) -> tuple[TalkingTone, HearingTone]:
    """How Athena talks and what hears the person: the only code that reads them (ADR 0090, 3).

    Until the voice feature (built on the `ltw-voice` branch, now on main: `Settings.voice()` over the rows
    `voice_speak`, `voice_hear`, `voice_name` and `voice_rate`, with `voice/manifest.py`'s
    `DEVICE_VOICES` and `RATES`) is merged, they are this module's own rows (`TALKING_ROWS`,
    `HEARING_ROWS`), each missing or unknown row reading as `DEFAULT_TALKING` or `DEFAULT_HEARING`.
    At the merge this reads that feature's choice instead:

    - talking `mode`: speaking `off` reads `text`; speaking on (`on_device`, or `chatgpt`) reads
      `summaries` or `talk`, which of the two kept in `tone_talk_mode` (`summaries` when it says neither);
    - `voice`: `af_heart`, `af_bella`, `bf_emma`, `bm_george` read `heart`, `bella`, `emma`, `george`;
    - `speed`: a rate of 80 to 120 reads 0.8 to 1.2 (rate / 100);
    - hearing `mode`: `on_device` reads `whisper`, `chatgpt` (the cloud service: audio leaves the
      computer) reads `system`, `off` reads `type`;
    - `detail`, `delivery` and `hold_key` stay this module's rows.
    """
    talking: TalkingTone = {
        "mode": cast(
            "TalkMode", _one_of(settings.get(TALKING_ROWS["mode"]), TALK_MODES, DEFAULT_TALKING["mode"])
        ),
        "speed": _speed(settings.get(TALKING_ROWS["speed"])),
        "detail": cast(
            "TalkDetail",
            _one_of(settings.get(TALKING_ROWS["detail"]), TALK_DETAILS, DEFAULT_TALKING["detail"]),
        ),
        "delivery": cast(
            "TalkDelivery",
            _one_of(settings.get(TALKING_ROWS["delivery"]), TALK_DELIVERIES, DEFAULT_TALKING["delivery"]),
        ),
    }
    voice = settings.get(TALKING_ROWS["voice"])
    if VOICE_ID.fullmatch(voice):
        talking["voice"] = voice
    key = settings.get(HEARING_ROWS["hold_key"])
    hearing: HearingTone = {
        "mode": cast(
            "HearMode", _one_of(settings.get(HEARING_ROWS["mode"]), HEAR_MODES, DEFAULT_HEARING["mode"])
        ),
        "hold_key": key if HOLD_KEY.fullmatch(key) else DEFAULT_HEARING["hold_key"],
    }
    return talking, hearing


def set_voice(
    settings: Settings, talking: Mapping[str, Any] | None, hearing: Mapping[str, Any] | None
) -> tuple[TalkingTone, HearingTone]:
    """Writes the talking and hearing settings each body names (None: that part is left as it is), all or
    none: the only code that writes them (ADR 0090, 3). A `voice` of null or "" clears the choice.

    At the voice feature's merge this writes that feature's rows instead, mapped as `voice_of` reads
    them: talking `text` writes speaking `off`, `summaries` and `talk` speaking `on_device` (and which of
    the two to `tone_talk_mode`); `heart`, `bella`, `emma`, `george` write `af_heart`, `af_bella`,
    `bf_emma`, `bm_george`; a speed of 0.8 to 1.2 writes a rate of 80 to 120 (round(speed * 100));
    hearing `whisper` writes `on_device`, `system` writes `chatgpt` (audio leaves the computer), `type`
    writes `off`. `detail`, `delivery` and `hold_key` stay this module's rows."""
    rows = _talking_rows(talking) if talking is not None else {}
    if hearing is not None:
        rows |= _hearing_rows(hearing)
    with settings.tx():
        for key, value in rows.items():
            settings.set(key, value)
    return voice_of(settings)


# --- writing ----------------------------------------------------------------------------------------


def set_tone(settings: Settings, body: Mapping[str, Any]) -> Tone:
    """POST /settings/tone: any of writing, talking and hearing, all or none (the module's rules)."""
    unknown = sorted(set(body) - set(PARTS))
    if unknown:
        raise ApiError("bad_request", f"the tone has no part called {unknown[0]}; send {_listed(PARTS)}")
    if not body:
        raise ApiError("bad_request", f"send {_listed(PARTS)}")
    # Every part is checked before anything is written: one bad value refuses the whole body.
    dials = _writing_dials(body["writing"]) if "writing" in body else None
    talking, hearing = body.get("talking"), body.get("hearing")
    if "talking" in body:
        _talking_rows(talking)
    if "hearing" in body:
        _hearing_rows(hearing)
    with settings.tx():
        if dials is not None:
            merged = cast("WritingTone", {**writing(settings), **dials})
            for wire, value in merged.items():
                settings.set(WRITING_ROWS[wire], str(value))
            settings.set_manner(dict(manner_of(merged)))
        if talking is not None or hearing is not None:
            set_voice(settings, talking, hearing)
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


def _talking_rows(raw: object) -> dict[str, str]:
    """The talking body as the rows it writes (key -> stored text); raises on the first bad value."""
    rows: dict[str, str] = {}
    for wire, value in _part("talking", raw).items():
        if wire == "mode":
            text = _choice("talking", wire, value, TALK_MODES)
        elif wire == "detail":
            text = _choice("talking", wire, value, TALK_DETAILS)
        elif wire == "delivery":
            text = _choice("talking", wire, value, TALK_DELIVERIES)
        elif wire == "voice":
            if value is None or value == "":
                text = ""
            elif isinstance(value, str) and VOICE_ID.fullmatch(value):
                text = value
            else:
                raise ApiError(
                    "bad_request",
                    "talking voice is a voice's short id (lowercase letters, digits and _, up to 40, "
                    'such as "heart"), or null to clear it',
                )
        else:  # speed: a number, not a bool, finite and within the range
            number = isinstance(value, int | float) and not isinstance(value, bool) and math.isfinite(value)
            if not number or not VOICE_SPEED_MIN <= value <= VOICE_SPEED_MAX:
                raise ApiError(
                    "bad_request", f"talking speed is a number from {VOICE_SPEED_MIN} to {VOICE_SPEED_MAX}"
                )
            text = repr(float(value))
        rows[TALKING_ROWS[wire]] = text
    return rows


def _hearing_rows(raw: object) -> dict[str, str]:
    """The hearing body as the rows it writes (key -> stored text); raises on the first bad value."""
    rows: dict[str, str] = {}
    for wire, value in _part("hearing", raw).items():
        if wire == "mode":
            text = _choice("hearing", wire, value, HEAR_MODES)
        elif isinstance(value, str) and HOLD_KEY.fullmatch(value):  # hold_key
            text = value
        else:
            raise ApiError(
                "bad_request",
                'hearing hold_key is a key as KeyboardEvent.code names it, such as "ControlRight"',
            )
        rows[HEARING_ROWS[wire]] = text
    return rows
