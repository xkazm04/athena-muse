"""Group `projects`: an Athena of one's own, made by talking (ADR 0192): the recipe, one making of it."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.athenas import (
    AthenaCard,
    AthenaColour,
    AthenaCrop,
    AthenaEyes,
    AthenaFace,
    AthenaHeart,
    AthenaMatter,
    AthenaPose,
    RecipeId,
)
from athena.contracts.base import Phrase
from athena.contracts.records import PictureRef

#: The one switch of it all (ADR 0192). Off, nothing in the app leads to a making and its limits stand in
#: no list of settings; what was made already goes on working. Its own code and tests do not look at it.
MAKING_OPEN = False

RECIPE_FORMAT = "athena-recipe/1"
MAKING_WHO_MAX = 300  # who she is, in the person's words
MAKING_WORDS_MAX = 1000  # what the person says at once
MAKING_UPLOAD_MAX = 20_000_000  # bytes of a picture the person brings

#: The steps a recipe may name, and there are no others.
RecipeStep = Literal["talk", "rounds", "alive", "day", "finish"]
RecipeKind = Literal["athena"]
MakingStep = Literal["talk", "rounds", "alive", "day", "finish", "done"]
#: What is decided one by one, each out of its list. The person's own words (`who`) are apart.
MakingField = Literal["matter", "colour", "pose", "crop", "face", "eyes", "heart"]
#: Why she cannot come alive from a picture: it is too bright, she runs over its edge, she is one lit surface
#: instead of pieces, there are too few pieces, or no eyes and mouth were found.
MakingWhyNot = Literal["bright", "edge", "surface", "sparse", "face"]
#: `pictures`: a round. `lids`: the same picture with closed eyes and an open mouth, which tells where
#: they are.
MakingDoingWhat = Literal["talk", "pictures", "lids"]
#: Who draws: the person's ChatGPT plan through Codex, their own OpenAI key, nobody (they bring pictures).
MakingDrawer = Literal["codex", "openai", "scripted", "none"]


class Recipe(TypedDict):
    id: RecipeId
    kind: RecipeKind
    version: int
    steps: list[RecipeStep]


class RecipeList(TypedDict):
    """GET /recipes."""

    recipes: list[Recipe]
    draws: MakingDraws  # as a making that begins now would find it


class MakingChosen(TypedDict):
    """What is decided so far; the rest is omitted, and Athena picks it when a round is drawn."""

    matter: NotRequired[AthenaMatter]
    colour: NotRequired[AthenaColour]
    pose: NotRequired[AthenaPose]
    crop: NotRequired[AthenaCrop]
    face: NotRequired[AthenaFace]
    eyes: NotRequired[AthenaEyes]
    heart: NotRequired[AthenaHeart]


class MakingOption(TypedDict):
    value: str  # one of the field's list, or `any`: Athena decides, and the field stays open
    label: str
    label_code: NotRequired[Phrase]
    says: NotRequired[str]
    says_code: NotRequired[Phrase]


class MakingAsk(TypedDict):
    """What Athena asks now. Words of the person's answer it as well as an option does."""

    id: str  # a field of the talk, `who`, `draw`, `round`, `alive`, `day` or `name`
    text: str
    text_code: NotRequired[Phrase]
    field: NotRequired[MakingField]  # what an option decides; omitted when she asks for words
    options: list[MakingOption]
    advise: NotRequired[str]  # the value she would take


class MakingPicture(TypedDict):
    """One picture of a round. `fits` is there once a window has looked at it."""

    picture: PictureRef
    chosen: MakingChosen  # what it was drawn with; empty for one the person brought
    own: NotRequired[bool]  # the person brought it
    fits: NotRequired[bool]
    why_not: NotRequired[MakingWhyNot]


class MakingRound(TypedDict):
    n: int
    at: str  # ISO 8601 UTC
    pictures: list[MakingPicture]
    wish: NotRequired[str]  # what the person said was to be different
    like: NotRequired[str]  # the picture_id this round began from
    missing: NotRequired[int]  # pictures that could not be drawn
    usd: NotRequired[float]  # what it cost, when it was billed


class MakingKept(TypedDict):
    picture_id: str
    #: The hidden second picture, once it is there: the same with closed eyes and an open mouth. She cannot
    #: come alive without it, since eyes found in one picture alone were sure and wrong for some.
    lids: NotRequired[PictureRef]


class MakingSaid(TypedDict):
    by: Literal["you", "athena"]
    text: str
    text_code: NotRequired[Phrase]  # a line she says by rule; never on the person's words or a model's
    at: str


class MakingDoing(TypedDict):
    what: MakingDoingWhat
    since: str
    n: NotRequired[int]  # pictures: how many are there already
    of: NotRequired[int]  # pictures: how many there will be
    trying: NotRequired[list[MakingChosen]]  # pictures: what those not there yet are drawn with


class MakingDraws(TypedDict):
    """Who draws, and what the next round takes. `why`: why nobody does; own pictures always work."""

    by: MakingDrawer
    pictures: int  # of the next round
    left: int  # pictures this making may still draw
    usd: NotRequired[float]  # what the next round costs at most, on a key
    usd_second: NotRequired[float]  # the same for the second picture, which is drawn when one is kept
    why: NotRequired[str]
    why_code: NotRequired[Phrase]


class MakingTrouble(TypedDict):
    what: MakingDoingWhat
    reason: str
    reason_code: NotRequired[Phrase]


class Making(TypedDict):
    """One Athena being made, a project of its own. `rev` grows with everything here."""

    space_id: str
    recipe: RecipeId
    version: int
    rev: int
    step: MakingStep
    chosen: MakingChosen
    rounds: list[MakingRound]
    said: list[MakingSaid]  # oldest first, the last forty
    draws: MakingDraws
    words: str  # the drawing words as they stand, for a drawing program elsewhere
    words_lids: NotRequired[str]  # the same for the second picture, once one is kept
    can_undo: bool
    who: NotRequired[str]
    ask: NotRequired[MakingAsk]
    doing: NotRequired[MakingDoing]
    #: She reads what the person said last; true also beside `doing`, since one may talk while she draws.
    reading: NotRequired[bool]
    trouble: NotRequired[MakingTrouble]
    kept: NotRequired[MakingKept]
    day: NotRequired[bool]  # with a form for the day or without; omitted until the person said
    card: NotRequired[AthenaCard]  # herself, from the moment she is alive


class MakingNew(TypedDict):
    """POST /makings. `like`: an Athena here or in the catalogue whose answers it begins with."""

    recipe: RecipeId
    like: NotRequired[str]


class MakingSayBody(TypedDict):
    words: str


class MakingChooseBody(TypedDict):
    field: MakingField | Literal["who"]  # `who` takes `any` alone: anything else about her is said in words
    value: str


class MakingDrawBody(TypedDict):
    """Another round. `like`: a picture of this making it is to begin from."""

    like: NotRequired[str]
    wish: NotRequired[str]


class MakingLookedBody(TypedDict):
    """What a window saw in a picture."""

    picture_id: str
    fits: bool
    why_not: NotRequired[MakingWhyNot]


class MakingKeepBody(TypedDict):
    picture_id: str


class MakingDayBody(TypedDict):
    want: bool


class MakingFinishBody(TypedDict):
    name: str
    line: NotRequired[str]
    wear: NotRequired[bool]  # she is worn from now on
