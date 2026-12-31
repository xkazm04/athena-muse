"""What more than one part of the contract names: ids, the error words, a phrase as a code, the kinds of
record. It imports nothing else of the contract."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

VERSION = "0.1.0"

# --- ids and caps ---------------------------------------------------------------------------------

SPACE_PREFIX = "spc_"
CORE = ""  # the space of everything outside every project
CORE_ITEM = "core"  # path segment standing in for CORE where an empty segment cannot be written
HUE_MAX = 359
TEXT_MAX = 8000  # one person message

# --- enums ----------------------------------------------------------------------------------------

ErrorWord = Literal[
    "bad_request",
    "unknown_ref",
    "space_busy",
    "unauthorized",
    "engine_unavailable",
    "space_closed",
    "switch_held",  # ADR 0055: the project replays before switching, and the new engine has not passed
    "review_stale",  # ADR 0058: a delivery review's call names words that changed since, or no revision
    "not_signed",  # ADR 0139: nobody signed that this project may read it; `reason_code` names what
    "not_built",  # ADR 0080: the contract names this route, and the track that builds it has not yet
]
#: ADR 0083: `openai_api` (OpenAI's API on the person's key) and `codex` (the Codex CLI on their plan)
#: are planned until the engines track builds them: offered with the reason, never chosen.
#: `athena_trial` is Claude on our key, for an invited person (docs/features/trial.md): chosen, never given.
EngineId = Literal[
    "muse",
    "muse_code",
    "claude_code",
    "claude_api",
    "openai_api",
    "codex",
    "athena_trial",
    "leonardo",  # draws pictures and answers nothing (ADR 0229): on the ledger, never offered to think
    "local",
    "scripted",
]
#: docs/concepts/next-gen-ui/LIFECYCLE.md: answered once; a project that waits; one with more work than time.
NeedLife = Literal["once", "static", "open"]
#: A part of a project's window whose results carry the project's revision (ADR 0050): its records, and
#: its report's arrangement. Report parts in a reply carry the records revision they were counted at.
Region = Literal["records", "report"]

RecordKind = Literal[
    "creator",
    "track",
    "thread",
    "agreement",
    "file",
    "render",
    "release",
    "stat",
    "request",
    "commitment",
    "finding",
    "event",
    "rsvp",
    "note",
    "item",
]
#: What a row of the records may be: a shared kind, or `own`, a record of a kind the project keeps for itself
#: (its body is an `OwnBody`). Every reader that names one of the fifteen passes an own row by.
StoredKind = RecordKind | Literal["own"]
FactSuggest = Literal["keep", "drop"]


# --- shapes ---------------------------------------------------------------------------------------


class Phrase(TypedDict):
    """Words the daemon wrote, as a code the window words through its catalog, in English and Arabic
    alike (the decision "The daemon's words travel as codes", docs/features/arabic.md). A phrase sits
    beside the field it words, named for it with `_code` and in its shape: a phrase beside a string, a
    list of phrases beside a list of strings, a map of phrases beside a map of strings. The field keeps
    the English. Every code is in `athena.codes`; a window that does not know one shows the English."""

    code: str  # a stable dotted name ("develop.sign.grow")
    values: dict[str, PhraseValue]


#: A phrase's value: a number (`n` chooses the plural form; one named `usd` or ending `_usd` is a sum in
#: US dollars), a day as an ISO date, a name, a list of names or phrases, or another phrase.
PhraseValue = int | float | str | list[str | Phrase] | Phrase


class ErrorBody(TypedDict):
    error: ErrorWord
    reason: str
    reason_code: NotRequired[Phrase]


class ExportLeftOut(TypedDict):
    """One thing a bundle does not carry, in plain words."""

    what: str
    why: str


#: Who answered: the person, Athena when asked to decide, Athena's assumption ("Not sure yet", flagged
#: in the signature), the person's own words as Athena read them, or an earlier build-up of the project
#: it grows (asked again only if it changed).
AnswerSource = Literal["you", "athena", "assumed", "note", "memory"]

#: How she changes what the two of them make, a design in Think lab or a project's page: `do` at once, with
#: one step back; `ask` shows it first, in parts.
ChangeWay = Literal["do", "ask"]
