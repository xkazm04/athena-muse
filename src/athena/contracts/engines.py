"""Group `engines`: the engines, their keys and probes, and the voice."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId, Phrase

#: Where the model key rests (ADR 0033): the environment, the OS seal (DPAPI or the keystore), a file
#: (the owner-only file seal, or a plain file the seal could not take), the process only, or nowhere.
#: `locked` (ADR 0059): a seal that cannot be read now; a key may rest there, so it is not `absent`.
KeySource = Literal["env", "sealed", "file", "memory", "absent", "locked"]
#: Whose key (ADR 0033 as amended): Meta's for Muse, Anthropic's for the Claude API, OpenAI's (ADR 0083).
KeyProvider = Literal["meta", "anthropic", "openai"]
#: The same and who only draws (ADR 0229).
KeyOwner = Literal["meta", "anthropic", "openai", "leonardo"]
EngineSource = Literal["env", "setting", "default"]  # who decided the engine turns run on
#: `refused`: a rule says no here (local-only, or an address off its manifest), with the reason (ADR 0034).
#: `planned`: this version has no adapter for it yet; the reason names who builds it (ADR 0083).
#: `no_pass`: the trial, before an invitation was taken on this computer.
EngineReadiness = Literal["ready", "no_key", "no_pass", "not_installed", "refused", "simulated", "planned"]
#: Whether a plan engine's program is signed in (ADR 0083), read by its program; `unknown` until read.
PlanSignIn = Literal["signed_in", "signed_out", "unknown"]
#: Where a model list came from: asked of the provider, or Athena's own list when it cannot be asked.
ModelListSource = Literal["provider", "declared"]
#: An engine's manifest (ADR 0034): where the words go, who pays, how it signs in, what its adapter does.
EngineDestination = Literal["device", "cloud"]
#: The person's key, their CLI plan, our key as a gift to them, or nothing.
EngineBilling = Literal["own_key", "plan", "gift", "none"]
EngineAuth = Literal["api_key", "cli_sign_in", "invitation", "none"]
EngineCapability = Literal["tools", "streaming", "usage", "cancellation", "structured_output"]


class Health(TypedDict):
    ok: bool
    version: str


class EngineStatus(TypedDict):
    engine: EngineId
    model: str
    key: KeySource
    simulated: bool
    #: Plain words: why this engine cannot run here, so the next turn stops instead (ADR 0032).
    blocked: NotRequired[str]


class Probe(TypedDict):
    ok: bool
    model: NotRequired[str]
    latency_ms: NotRequired[int]
    error: NotRequired[str]
    error_code: NotRequired[Phrase]  # on a candidate's probe, where the registry knows the words


class EngineOption(TypedDict):
    """One engine as Settings offers it, read without calling it (a key on file, a program on PATH)."""

    id: EngineId
    readiness: EngineReadiness
    reason: NotRequired[str]  # plain words: why it cannot be chosen, and the fix
    reason_code: NotRequired[Phrase]
    # Its manifest (ADR 0034), as declared: read, never measured.
    provider: str  # who receives the words ("Meta", "Anthropic, through Claude Code")
    version: int  # the manifest's version
    destination: EngineDestination
    billing: EngineBilling
    auth: EngineAuth
    capabilities: list[EngineCapability]  # what Athena's adapter does, in a fixed order
    hosts: list[str]  # the only hosts Athena may call for it (beside this computer); [] for none
    sign_in: NotRequired[PlanSignIn]  # an engine that signs in through its program (ADR 0083)
    #: ADR 0095: plain words, why `sign_in` is not `signed_in` and the fix; omitted when it is.
    sign_in_reason: NotRequired[str]
    sign_in_reason_code: NotRequired[Phrase]


class EngineModel(TypedDict):
    id: str  # what the provider calls it
    label: str
    default: NotRequired[bool]  # the one Athena uses when none is chosen
    note: NotRequired[str]  # plain words: what it is good at, what it costs (est.)


class EngineModels(TypedDict):
    """GET /engines/{id}/models (ADR 0083)."""

    engine: EngineId
    models: list[EngineModel]
    source: ModelListSource
    #: ADR 0095: why the list is Athena's own (`declared`) or empty, in plain words.
    reason: NotRequired[str]


class CandidateProbeBody(TypedDict):
    """POST /engines/{id}/probe (ADR 0083, ADR 0095): try an engine before choosing it, answering a
    `CandidateProbe`. Nothing is chosen or stored; local-only and the manifest's hosts hold as for a
    turn."""

    model: NotRequired[str]
    #: ADR 0095: a key not yet stored, for an engine on the person's key: used for this call only, and
    #: never stored, logged or answered.
    key: NotRequired[str]
    #: ADR 0095: say what would leave this computer, and send nothing.
    preview: NotRequired[bool]
    #: ADR 0113: the person's own first message, in place of the test sentence, at most MEETING_TEXT_MAX
    #: characters. Everything that goes with it stands in `sent`, before and after.
    text: NotRequired[str]


class ProbeSent(TypedDict):
    """ADR 0095: what a candidate probe sends, or would, in the words the setup shows before it does. Its
    words come with their codes, so the person reads them in their own language before they sign."""

    to: str  # who receives it, and where
    to_code: NotRequired[Phrase]
    credential: str  # what signs the call in, in plain words; never the key
    credential_code: NotRequired[Phrase]
    text: str  # the exact words that leave this computer
    framing: str  # what goes with them
    framing_code: NotRequired[Phrase]
    characters: int
    tokens: int  # est.
    cost: str  # in plain words, est.
    cost_code: NotRequired[Phrase]
    cost_usd: NotRequired[float]  # est.: the most it may cost before the call, what it counted after
    not_sent: str
    not_sent_code: NotRequired[Phrase]
    kept: NotRequired[str]  # what a service of ours in between keeps of it: the trial alone has one
    kept_code: NotRequired[Phrase]
    left: bool  # the call was made to a provider off this computer (even one that then failed)


class CandidateProbe(Probe):
    """ADR 0095: a candidate probe's answer. `ok` with `preview`: the call would be made now."""

    engine: EngineId
    sent: ProbeSent
    reply: NotRequired[str]  # the start of the answer
    sign_in: NotRequired[PlanSignIn]  # a plan engine's, read again for this probe
    sign_in_reason: NotRequired[str]


# --- the first meeting (ADR 0113) ----------------------------------------------------------------
#: Characters of what the person says to her in the first meeting, sent to the engine in one call.
MEETING_TEXT_MAX = 600
#: Characters of what the window tells her about the meeting so far (`MeetingAskBody.about`).
MEETING_ABOUT_MAX = 1200


class MeetingAskBody(TypedDict):
    """POST /meeting/ask: what the person said in the first meeting that no prepared line answers. It runs on
    the engine they chose, never on another, through the spend hold (surface `probe`, tag `meeting`), with no
    tool, no file and no memory. Nothing of it is stored but its ledger row."""

    text: str
    about: NotRequired[str]  # where the meeting is and what was said so far, in plain words


class MeetingAnswer(TypedDict):
    """One or two sentences, ready to be read aloud."""

    text: str
    ms: int  # how long the engine took
    engine: EngineId
    model: str
    simulated: bool


#: Who draws for Athena, by the setting `pictures_generator`; `none`: nobody can now.
MeetingDrawer = Literal["codex", "openai", "leonardo", "scripted", "none"]


class MeetingDraws(TypedDict):
    """GET /meeting/drawing: who would draw her now. `codex` draws on the person's plan; Leonardo says a price
    only afterwards, so it has none here."""

    by: MeetingDrawer
    usd: NotRequired[float]  # at most, est., where one is known
    why: NotRequired[str]
    why_code: NotRequired[Phrase]


class MeetingPicture(TypedDict):
    """POST /meeting/drawing: a picture of herself, drawn in fixed words that hold nothing of the person's.
    The last one lies under GET /meeting/picture."""

    engine: EngineId
    ms: int
    simulated: bool
    mime: str
    usd: NotRequired[float]
    usd_estimated: NotRequired[bool]  # false: what the maker itself says it cost
    credits: NotRequired[float]  # the same on an older plan of Leonardo's


class EngineChoiceBody(TypedDict):
    engine: EngineId
    model: NotRequired[str]  # the engine's default when omitted: choosing without one drops the last
    #: ADR 0055: switch even where a project that follows Settings holds it for a replay; recorded.
    override: NotRequired[bool]


class KeySources(TypedDict):
    """Where each provider's key rests; never the key."""

    meta: KeySource
    anthropic: KeySource
    openai: KeySource  # ADR 0083


class EngineKeyBody(TypedDict):
    """POST /engine/key: a provider's key, sealed and never sent back (ADR 0033). DELETE takes the
    provider as `?provider=`. Both default to `meta`."""

    key: str
    provider: NotRequired[KeyProvider]


class LocalOnlyBody(TypedDict):
    """POST /settings/local-only: on keeps every turn on this computer (ADR 0034)."""

    local_only: bool


# --- voice (spark llm-tooling-wiring) --------------------------------------------------------------
# Athena writes every word; a voice only hears the person and reads her words out. Hearing and speaking
# are chosen apart. An absent value is an omitted key, never null.
#: `chatgpt` = the person's ChatGPT plan, through the Codex program: the audio goes to OpenAI. Refused
#: under local-only. Athena never moves a side from `on_device` to `chatgpt` by herself.
VoiceEngine = Literal["off", "on_device", "chatgpt"]
#: Read from the files or the program itself, never from a stored flag. `absent` = not downloaded (or the
#: Codex program is not installed), `broken` = there but it failed its check, `refused` = local-only is on.
VoiceState = Literal["off", "absent", "installing", "ready", "broken", "refused"]
VoiceDirection = Literal["hear", "speak"]
VoiceMoment = Literal["heard", "said", "ended"]
VOICE_SAY_MAX = 1200  # characters one `say` may hold
#: Characters of her spoken line on a turn (`SpokenEvent`): about 31 s of speech (est., from 1,200 characters
#: measured at 63 s of speech on this computer, docs/features/voice.md).
SPOKEN_MAX = 600
VOICE_HEAR_MAX_S = 60  # seconds of speech one `hear` may hold


class VoiceSide(TypedDict):
    engine: VoiceEngine
    state: VoiceState
    reason: NotRequired[str]  # plain words: why it is not ready, and the fix
    size_mb: NotRequired[int]  # on_device: what the download is, before and while it runs
    progress: NotRequired[int]  # installing: whole percent


class VoiceName(TypedDict):
    id: str
    label: str


class VoiceFiles(TypedDict):
    """What one side needs to work on this computer, whichever engine it has now (ADR 0112): so a window
    can show the size of the download before the side is chosen."""

    state: VoiceState  # absent, installing, ready or broken
    size_mb: int  # the download


class VoiceHere(TypedDict):
    hear: VoiceFiles
    speak: VoiceFiles


class VoiceStatus(TypedDict):
    """GET /voice, and the answer of POST /settings/voice and of POST and DELETE /voice/install."""

    hear: VoiceSide
    speak: VoiceSide
    voice: str  # the chosen voice's id for the speaking engine; "" while speaking is off
    voices: list[VoiceName]  # the speaking engine's voices; [] while speaking is off
    rate: int  # percent of normal speed, 80 to 120; on-device only
    here: NotRequired[VoiceHere]  # ADR 0112


class VoiceBody(TypedDict):
    """POST /settings/voice: any of them; an omitted one keeps what is stored."""

    hear: NotRequired[VoiceEngine]
    speak: NotRequired[VoiceEngine]
    voice: NotRequired[str]
    rate: NotRequired[int]


class VoiceInstallBody(TypedDict):
    """POST /voice/install starts the on-device download of one side. DELETE with `?side=` cancels a
    running one, else removes the files."""

    side: VoiceDirection
    size_mb: int  # the size the person was shown (VoiceSide.size_mb); any other is refused, nothing fetched


#: ADR 0112: what a window hears and speaks with by itself while a conversation with her is open. `ears`:
#: finds speech, judges whether a thought is whole, writes it down. `voice`: says words nobody recorded, as
#: soon as they are there. Both run in the window; no sound leaves the computer and none is kept.
LivePart = Literal["ears", "voice"]


class LiveFiles(TypedDict):
    """One part's files, read from the disk each time as a `VoiceSide` is."""

    state: VoiceState  # absent, installing, ready or broken
    reason: NotRequired[str]  # plain words: why it is not ready, and the fix
    size_mb: int  # the download
    progress: NotRequired[int]  # installing: whole percent
    #: false: there is no public address to download it from yet. It works where its files are there.
    offered: bool


class LiveStatus(TypedDict):
    """GET /voice/live, and the answer of POST and DELETE /voice/live/install. The files of a part that is
    `ready` are served at /voice/live/{part}/{name}."""

    ears: LiveFiles
    voice: LiveFiles


class LiveInstallBody(TypedDict):
    """POST /voice/live/install starts one part's download. DELETE with `?part=` cancels a running one,
    else removes the files."""

    part: LivePart
    size_mb: int  # the size the person was shown; any other is refused, nothing fetched


class VoiceHeard(TypedDict):
    """POST /voice/hear (body: a 16 kHz mono 16-bit WAV, at most VOICE_HEAR_MAX_S; on-device hearing
    only). `heard: false` with `text: ""` = nobody spoke. An engine that failed is an error, never this."""

    text: str
    heard: bool
    sound: NotRequired[bool]  # heard: false only. false = silence; true = a sound with no words in it


class VoiceSayBody(TypedDict):
    """POST /voice/say answers a WAV (on-device speaking only); POST /voice/session/{id}/say queues a line
    in a `speak` session and answers VoiceQueued."""

    text: str


class VoiceSessionNew(TypedDict):
    """POST /voice/session, for the `chatgpt` engine. `sdp` is the window's WebRTC offer. A `hear`
    session listens until the window says the person has finished; a `speak` session reads the lines it
    is given, in order, and its offer must carry a silent track."""

    side: VoiceDirection
    sdp: str


class VoiceSession(TypedDict):
    session_id: str
    sdp: str  # the answer for the window's RTCPeerConnection


class VoiceQueued(TypedDict):
    say_id: str


class VoiceSessionEnded(TypedDict):
    """DELETE /voice/session/{id}. Ending one that has ended answers the same."""

    session_id: str
    ended: bool  # always true


class VoiceSessionFinishing(TypedDict):
    """POST /voice/session/{id}/finish: the person has finished speaking (let go of the key). `heard` and
    `ended` follow on `/events`. On a session that has ended it changes nothing."""

    session_id: str


class VoiceNote(TypedDict):
    """A session's moment, on `/events` as `voice_session`. Protocol. `hear`: at most one `heard`, with
    everything said, then `ended`. They come after the window's `finish`, at the longest a session may
    listen, or when it fails, with what was heard until then; after the window's DELETE only `ended`
    comes. The window never plays a `hear` session's audio: it holds the engine's own reply. `speak`: one
    `said` per queued line, in order; `ended` after the window's DELETE or a failure. `said.exact: false`
    = the voice did not say her words as written: the window stops the audio and marks the line. Nothing
    follows `ended`."""

    session_id: str
    what: VoiceMoment
    text: NotRequired[str]  # heard: the person's words
    say_id: NotRequired[str]  # said
    exact: NotRequired[bool]  # said
    reason: NotRequired[str]  # ended by a failure: plain words
