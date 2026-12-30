"""Group `platform`: the look, the language, Athena's manner and tone, and the settings view."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId
from athena.contracts.engines import EngineOption, EngineSource, KeySources

# Settings (ADR 0012): the look both windows paint, and how the engine is chosen.
ThemeChoice = Literal["auto", "dark", "light"]  # auto follows the system
TypeScale = Literal["standard", "large", "largest"]  # each step is larger letters, headings too
MotionChoice = Literal["system", "calm"]  # calm stills every animation, whatever the system asks
#: ADR 0082: the palette over the one token layer; Pearl and Dune are the UAE looks of the setup.
Palette = Literal["lumen", "pearl", "dune"]
#: ADR 0109: who decides the palette. `hand`: `Look.palette`, as chosen. `clock`: each window goes by the
#: time of its own computer (Pearl by day, Dune at dusk, Lumen at night), and `palette` waits behind it.
LightBy = Literal["hand", "clock"]
#: ADR 0120: how much the main window draws. `auto`: each window measures how fast its own computer draws
#: and goes by that. `full`, `light`: that much, whatever the computer.
Effects = Literal["auto", "full", "light"]
#: ADR 0109: the Athenas that come with the app. Each id is a folder of
#: `apps/desktop/public/athenas/beings/` and a row of the window's `meeting/forms.ts`. Taking one away in
#: these three places is all it needs: a stored form that is gone reads as the default.
BuiltInForm = Literal[
    "flock",
    "breath",
    "narrator",
    "stone",
    "sky",
    "glass",
    "eclipse",
    "frost",
    "ink",
    "battoulah",
    "first",
    "paper",
    "constellation",
    "ridge",
]
#: ADR 0192: who Athena is on the screen: a BuiltInForm, or the id of a package on this computer, `x-` and
#: twelve hex digits. One that is not here any more stays chosen, and a window shows the default meanwhile.
AthenaForm = BuiltInForm | str
#: ADR 0082: the language of the app's own words; the direction follows from it.
Locale = Literal["en", "ar"]
TextDirection = Literal["ltr", "rtl"]
# Athena's own manner (ADR 0040): how she speaks to the person, never a twin's voice.
MannerLength = Literal["brief", "balanced", "detailed"]
MannerWarmth = Literal["plain", "friendly", "warm"]
MannerChallenge = Literal["rarely", "sometimes", "often"]  # how willing she is to push back
MannerCheckins = Literal["off", "sometimes", "often"]  # about the work; never an emotional check-in


# --- settings (ADR 0012) --------------------------------------------------------------------------


class Look(TypedDict):
    """How both windows are painted. An unknown stored value reads as its default."""

    theme: ThemeChoice
    type_scale: TypeScale
    motion: MotionChoice
    palette: Palette  # ADR 0082
    light_by: LightBy  # ADR 0109
    form: AthenaForm  # ADR 0109
    accent: NotRequired[int]  # ADR 0127: an OKLCH hue, 0 to HUE_MAX; omitted: the palette's own
    effects: Effects  # ADR 0120


class LookBody(TypedDict):
    """POST /settings/look: any of the eight; an omitted one keeps what is stored. `accent: "own"`
    gives the colour back to the palette."""

    theme: NotRequired[ThemeChoice]
    type_scale: NotRequired[TypeScale]
    motion: NotRequired[MotionChoice]
    palette: NotRequired[Palette]
    light_by: NotRequired[LightBy]
    form: NotRequired[AthenaForm]
    accent: NotRequired[int | Literal["own"]]
    effects: NotRequired[Effects]


#: Characters of the name Athena calls the person by.
PERSON_NAME_MAX = 40


class Person(TypedDict):
    """What Athena calls the person (ADR 0110): the person's own setting, never a memory she drew. It
    stands in her instructions and on the screen."""

    name: str  # "" until they say one


class PersonBody(TypedDict):
    """POST /settings/person: letters, marks, spaces, hyphens, apostrophes and full stops, at most
    PERSON_NAME_MAX. An empty name takes it away."""

    name: str


class LocaleView(TypedDict):
    """The language of the app's own words (ADR 0082) and the direction it reads in, derived from it:
    `rtl` for Arabic. Her replies follow the person's words, not this."""

    locale: Locale
    dir: TextDirection


class LocaleBody(TypedDict):
    """POST /settings/locale."""

    locale: Locale


class Manner(TypedDict):
    """How Athena speaks to the person (ADR 0040). An unknown stored value reads as its default
    (brief, plain, sometimes, off). She never starts an emotional check-in, whatever these say."""

    length: MannerLength
    warmth: MannerWarmth
    challenge: MannerChallenge
    checkins: MannerCheckins


class MannerBody(TypedDict):
    """POST /settings/manner: any of the four; an omitted one keeps what is stored."""

    length: NotRequired[MannerLength]
    warmth: NotRequired[MannerWarmth]
    challenge: NotRequired[MannerChallenge]
    checkins: NotRequired[MannerCheckins]


class MemorySettings(TypedDict):
    """How long an exchange is kept (ADR 0039). Facts are never swept by this."""

    episode_days: NotRequired[int]  # 1 to EPISODE_DAYS_MAX; omitted keeps every exchange


class MemorySettingsBody(TypedDict):
    """POST /settings/memory: days, or null to keep every exchange."""

    episode_days: int | None


# --- tone: how Athena writes, talks and hears (ADR 0082) --------------------------------------------
# The voice itself is ADR 0069's (GET /voice, POST /settings/voice): talking and hearing map onto it.

TONE_DIAL_MIN = 0
TONE_DIAL_MAX = 4
VOICE_SPEED_MIN = 0.8  # the prototype's pace: slow 0.8, normal 1.0, fast 1.2
VOICE_SPEED_MAX = 1.2

#: Text only, summaries read aloud, or talking both ways.
TalkMode = Literal["text", "summaries", "talk"]
TalkDetail = Literal["gist", "short", "full"]  # how much of a reply she reads aloud
TalkDelivery = Literal["plain", "friendly", "warm"]
#: What hears the person: Whisper on this computer, the system's speech service (its audio goes to
#: the system vendor's cloud), or the keyboard.
HearMode = Literal["whisper", "system", "type"]


class WritingTone(TypedDict):
    """Four dials, each TONE_DIAL_MIN to TONE_DIAL_MAX. Until the setup track stores them, they read
    from Athena's manner (ADR 0040) as ADR 0082 maps it."""

    warmth: int
    brevity: int
    challenge: int
    initiative: int


class TalkingTone(TypedDict):
    mode: TalkMode
    voice: NotRequired[str]  # a voice id of GET /voice's `voices` (ADR 0069); omitted while speaking is off
    speed: float  # VOICE_SPEED_MIN to VOICE_SPEED_MAX
    detail: TalkDetail
    delivery: TalkDelivery


class HearingTone(TypedDict):
    mode: HearMode
    hold_key: str  # the hold-to-talk key, as KeyboardEvent.code names it ("ControlRight")


class Tone(TypedDict):
    writing: WritingTone
    talking: TalkingTone
    hearing: HearingTone


class WritingToneBody(TypedDict):
    warmth: NotRequired[int]
    brevity: NotRequired[int]
    challenge: NotRequired[int]
    initiative: NotRequired[int]


class TalkingToneBody(TypedDict):
    mode: NotRequired[TalkMode]
    voice: NotRequired[str]
    speed: NotRequired[float]
    detail: NotRequired[TalkDetail]
    delivery: NotRequired[TalkDelivery]


class HearingToneBody(TypedDict):
    mode: NotRequired[HearMode]
    hold_key: NotRequired[str]


class ToneBody(TypedDict):
    """POST /settings/tone: any part of any of the three; an omitted one keeps what is stored."""

    writing: NotRequired[WritingToneBody]
    talking: NotRequired[TalkingToneBody]
    hearing: NotRequired[HearingToneBody]


class SettingsView(TypedDict):
    """GET /settings: everything the Settings page reads in one answer."""

    look: Look
    person: Person  # ADR 0110
    locale: LocaleView  # ADR 0082
    tone: Tone  # ADR 0082: writing read from `manner` until the dials are stored
    manner: Manner
    memory: MemorySettings
    engine: EngineId  # the engine the next turn runs on
    source: EngineSource
    choice: NotRequired[EngineId]  # the stored choice; omitted when none was made
    model: NotRequired[str]  # the model the next turn runs on `engine`; always sent
    #: The model chosen with `choice`; omitted when the engine's default runs.
    choice_model: NotRequired[str]
    #: Why `engine` cannot run here: the next turn stops on these words, no other engine takes it
    #: (ADR 0032). Omitted when it can run.
    blocked: NotRequired[str]
    #: While on, no engine whose words leave this computer is built, on any surface (ADR 0034).
    local_only: bool
    keys: KeySources  # where each provider's key rests (ADR 0033)
    engines: list[EngineOption]
    data_dir: NotRequired[str]  # where this daemon keeps its files; omitted when nothing is on disk
    #: Projects that may be open at once (the usage setting `projects_max`); closed ones do not count.
    projects_max: int


#: How this copy stands against the newest release. `development`: it runs from the source, so nothing is
#: asked. `off`: the setting `update_check` is off. `local_only`: Local-only keeps it all on this computer.
#: `unread`: nothing was asked yet. `failed`: the last question got no usable answer.
UpdateState = Literal["development", "off", "local_only", "unread", "current", "newer", "failed"]


class UpdateView(TypedDict):
    """GET /updates and POST /updates/check. A field without a value is left out, never null."""

    version: str  # the version that is running
    state: UpdateState
    #: The newest release read, `X.Y.Z`; with `newer`, and with `current` unless no version is out at all.
    latest: NotRequired[str]
    url: NotRequired[str]  # that release's own page; only with `newer`
    checked_at: NotRequired[str]  # when an answer was last asked for, whether or not one came
