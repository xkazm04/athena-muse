"""What a project keeps that is its own: kinds, values, figures, lists. One field a line, for the
generator gives a line's comment to its field."""

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

OWN_KINDS_MAX = 12
OWN_FIELDS_MAX = 24
OWN_CHOICES_MAX = 20
OWN_FIGURES_MAX = 40
OWN_LISTS_MAX = 20
OWN_READINGS_MAX = 12
OWN_WAS_MAX = 40
OWN_RESERVED = (
    "kind",
    "key",
    "assumed",
    "asked",
    "source",
    "sources",
    "changed",
    "was",
)  # never the key of a field; no kind is called `value` either

OwnFieldType = Literal[
    "words",
    "number",
    "money",
    "day",
    "month",
    "time",
    "yes_no",
    "choice",
    "link",
    "links",
    "numbers",
    "file",
    "rhythm",
]


class OwnField(TypedDict):
    key: str
    label: str
    type: OwnFieldType
    unit: NotRequired[str]  # number: a short word; money: always, the currency
    kind: NotRequired[str]  # link, links: the own kind it points to; kept is the other record's key, alone
    choices: NotRequired[list[str]]  # choice
    start: NotRequired[str]  # choice: what holds until somebody says otherwise ("not paid")
    last: NotRequired[str]  # rhythm: the field beside it that holds the day it was last done
    next: NotRequired[str]  # rhythm: the field that holds a day set by hand; it holds once
    until: NotRequired[str]  # rhythm: the field that holds the last day of all
    begins: NotRequired[str]  # rhythm: the field with the day of its first turn, until one is noted as done
    paused: NotRequired[str]  # rhythm: the yes_no beside it that says "away"
    careful: NotRequired[Literal[True]]  # it keeps somebody safe: the frame asks before it changes or empties
    was: NotRequired[list[str]]  # its older keys: what was kept under them is read as this field
    retired: NotRequired[Literal[True]]  # shown nowhere any more; what it holds stays


#: Asked once, when the day has passed and `field` is empty or still holds its `start`; never on a kind
#: with a rhythm.
class OwnPassed(TypedDict):
    day: str  # the field with the day
    asks: str  # "Was it fired?", in the page's language; {title} is the record's name
    field: str  # what the answer changes: a yes_no or a choice


class OwnKind(TypedDict):
    key: str  # may be a word of the shared kinds too
    name: str
    plural: str
    title: str  # the key of the field that names a record
    fields: list[OwnField]
    passed: NotRequired[OwnPassed]
    done: NotRequired[str]  # the yes_no, or the day field, that says a record is done; other yeses do not
    was: NotRequired[list[str]]
    retired: NotRequired[Literal[True]]


#: Told once for the whole project; kept as the row `value:<key>`, fields {value: x}.
class OwnValue(TypedDict):
    key: str
    label: str
    type: OwnFieldType
    unit: NotRequired[str]
    choices: NotRequired[list[str]]


#: Where one field came from, when that is not where the record came from.
class OwnSource(TypedDict):
    origin: str
    day: str
    at: NotRequired[str]  # the place in the file it was read from (`FilePart.at`), or in the talk


#: The body of a row of kind `own`; the key of the row is `<of>:<key>` ("exam:pharma").
class OwnBody(TypedDict):
    of: str
    fields: dict[str, Any]
    guessed: NotRequired[list[str]]  # the fields nobody told her; a record that has one is a draft
    usual: NotRequired[dict[str, str]]  # a guess that is usual in the trade: field -> where it is usual
    sources: NotRequired[
        dict[str, OwnSource]
    ]  # field -> where it came from, each of them; the store alone writes it
    asked: NotRequired[str]  # the day its passed day was answered for, whatever the answer; `passed` skips it
    was: NotRequired[dict[str, Any]]  # how it was counted while it had no name (`PageRow.was`)
    gone: NotRequired[Literal[True]]  # taken out: shown nowhere, every revision stays, Undo brings it back


#: The grammar stands in the brief; only `own/rules.py` and the frame's `rules.js` read it.
OwnRule = dict[str, Any]


#: What a figure or a list says when its plain sentence would be nonsense ("room for -1 more"). {n} is the
#: number, or how many are on the list; the frame writes it.
class OwnStates(TypedDict):
    known: str
    zero: NotRequired[str]
    under: NotRequired[str]  # below zero; {n} stands without its minus
    unknown: NotRequired[str]


class OwnFigure(TypedDict):
    key: str
    label: str
    unit: NotRequired[str]
    says: str  # the sentence the person signs; what the rule leaves out stands in it
    states: NotRequired[OwnStates]  # always for the figure that answers the page's question
    rule: OwnRule
    signed: NotRequired[str]  # the day its sentence was signed; left out while it is new or changed since


class OwnOrder(TypedDict):
    by: str | list[str]  # a field or a path; of several the first that is filled
    down: NotRequired[Literal[True]]
    first: NotRequired[list[str | bool]]  # these before the others, in this order; true of a yes_no


#: Who or what is on it, in which order; every reader takes it from here.
class OwnList(TypedDict):
    key: str
    label: str
    kind: str
    where: NotRequired[list[OwnRule]]
    order: NotRequired[list[OwnOrder]]
    states: NotRequired[OwnStates]  # when it answers the page's question


#: What holds a day: a day or a rhythm of a kind ("turn.day", "visit.often").
class OwnHeld(TypedDict):
    on: str
    where: NotRequired[list[OwnRule]]


#: The days something is missing on ("Fridays nobody has said yes to"): those of the next ones that
#: nothing of `unless` holds. A day no record speaks of stands on it.
class OwnFreeDays(TypedDict):
    key: str  # never the key of a list of records
    label: str
    days: str  # days of the week, written as a rhythm: "every day", "fri", "sat sun"
    within_days: int  # today is the first of them, as long as it is today
    unless: list[OwnHeld]  # one of them is enough
    states: NotRequired[OwnStates]


#: How a word that can mean two things was read ("glazed": through the glaze firing).
class OwnReading(TypedDict):
    word: str
    read: str
    changes: list[str]  # the keys of the figures and lists it changes
    signed: NotRequired[str]


#: All a page stands on.
class OwnSet(TypedDict):
    rev: int
    language: str
    region: NotRequired[str]  # whose public holidays are no working days ("CZ"); left out while unknown
    kinds: list[OwnKind]
    values: list[OwnValue]
    figures: list[OwnFigure]
    lists: list[OwnList | OwnFreeDays]
    readings: NotRequired[list[OwnReading]]


#: The number of a figure as a sentence says it; the exact one stays in `value`.
class OwnFigureSaid(TypedDict):
    n: float
    about: str  # what goes before it when it is not exact ("about "); `in_words` has it already


class OwnFigureValue(TypedDict):
    id: str  # the key, or "key:record" where the rule makes one for each record
    key: str
    of: NotRequired[str]
    value: NotRequired[float | str | bool | list[str]]  # left out when not known; the window writes the words
    why: NotRequired[str]  # why it is not known, in her own words (`none`)
    why_code: NotRequired[Phrase]  # why it is not known, a sentence of ours
    in_words: NotRequired[
        str
    ]  # the sentence of `states` for what it is now, {n} still in it; `says` is the signed one
    said: NotRequired[OwnFigureSaid]  # when it is said with fewer digits than it has (`pages/spoken.py`)
    told: NotRequired[float]  # a total as it was told, on `day`; `since` is what came to it in single entries
    day: NotRequired[str]
    since: NotRequired[float]
    missing: int
    assumed: int
    records: list[str]  # "kind:key" of the records behind it, each once
    parts: NotRequired[list[float]]  # what each of them brings, in the same order; for the sum on the paper


#: What a signed list holds today; the frame works out any other day itself.
class OwnListed(TypedDict):
    key: str
    records: list[str]  # empty for a list of days
    days: NotRequired[list[str]]  # a list of days: which ones, in order
    in_words: NotRequired[str]
