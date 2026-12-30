"""Group `platform`: Athenas beside the fourteen built in (ADR 0192): what a package of one holds, those
on this computer, the catalogue they come from, and how a package comes in and goes out."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

# --- a package -------------------------------------------------------------------------------------------
# A zip of `manifest.json` and `look.webp`. One the owner of the app signed also holds the files its
# `code` names and `signature.json`. A file or a key that is not named here makes it refused.

ATHENA_FORMAT = "athena-package/1"
ATHENA_NAME_MAX = 40
ATHENA_LINE_MAX = 120  # what she says of herself
ATHENA_BY_MAX = 60  # who made her

#: What she is made of. It decides how her picture is taken apart, how she moves and how she wakes up. There
#: is one so far; the key stays in every format, so that another can come.
AthenaMatter = Literal["embers"]
AthenaColour = Literal[
    "ember", "gold", "rose", "red", "violet", "blue", "cyan", "green", "silver", "white"
]  # fmt: skip
AthenaPose = Literal["front", "turned_left", "turned_right", "looking_down", "looking_up"]
AthenaCrop = Literal["face", "bust", "half"]
AthenaFace = Literal["plane", "lines", "matter"]
AthenaEyes = Literal["iris", "slit", "lids", "glow"]
AthenaHeart = Literal["throat", "chest", "none"]
#: The recipes there are. `design`, a project's own page, is reserved: a file of that kind is refused.
RecipeId = Literal["athena"]
#: What stands behind her. `built_in`: one of the fourteen. `signed`: she may bring code, and the owner of the
#: app signed exactly these files. `pictures`: a picture and numbers, drawn by the app's own code.
#: `own_code`: a coding agent on this computer wrote her body here; she cannot leave it.
AthenaTrust = Literal["built_in", "signed", "pictures", "own_code"]
AthenaCame = Literal["built_in", "made_here", "catalogue", "file"]


class AthenaMade(TypedDict):
    """How she was made: the answers, each out of its list, so that somebody else can begin from them. No
    words of the person who made her are here."""

    recipe: RecipeId
    version: int
    matter: AthenaMatter
    colour: AthenaColour
    pose: AthenaPose
    crop: AthenaCrop
    face: AthenaFace
    eyes: AthenaEyes
    heart: AthenaHeart


class AthenaEye(TypedDict):
    """Nine heights each, from the inner to the outer end, in points of her picture."""

    x: list[float]  # its two ends
    crease: list[float]
    rim: list[float]  # the upper lid while it is open
    shut: list[float]
    iris: list[float]  # middle and radius: x, y, r


class AthenaMouth(TypedDict):
    x: list[float]
    seam: list[float]  # nine heights: the closed line
    open: list[float]  # the two ends of the opening
    top: list[float]
    bottom: list[float]
    fall: list[float]  # how far the chin sinks, nine depths
    end: float
    height: float


class AthenaPlaces(TypedDict):
    """Where things are in her picture. All in its points, x to the right and y down."""

    eyes: list[AthenaEye]  # two, the left one of the picture first
    mouth: AthenaMouth
    chin: list[float]
    crown: list[float]
    heart: list[float]


class AthenaManifest(TypedDict):
    """`manifest.json` of a package, as the daemon wrote it again after checking it."""

    format: str  # ATHENA_FORMAT
    id: str  # `x-` and twelve hex digits
    name: str
    line: str  # may be empty
    seed: int  # what is random in her
    day: bool  # she has a form for the day; without it she stands in every light as at night
    width: int  # of her picture
    height: int
    places: AthenaPlaces
    hues: NotRequired[list[int]]  # three, 0 to HUE_MAX: the light behind the app while she is worn
    matter: NotRequired[AthenaMatter]  # of `pictures`; omitted when she brings a body of her own
    made: NotRequired[AthenaMade]
    by: NotRequired[str]
    licence: NotRequired[str]  # an SPDX id
    code: NotRequired[list[str]]  # of `signed` and `own_code`: her files, `being.js` first


# --- on this computer -----------------------------------------------------------------------------------


class AthenaCard(TypedDict):
    """One Athena, as a row or a page shows her."""

    id: str
    trust: AthenaTrust
    came: AthenaCame
    #: Omitted for one built in, whose name and line the window has in the person's language.
    name: NotRequired[str]
    line: NotRequired[str]
    by: NotRequired[str]
    licence: NotRequired[str]
    matter: NotRequired[AthenaMatter]
    made: NotRequired[AthenaMade]
    bytes: NotRequired[int]
    digest: NotRequired[str]  # sha256 over her files: which version this is
    films: NotRequired[list[Literal["night", "dusk", "day"]]]  # those the window has made; omitted when none
    space_id: NotRequired[str]  # the project she was made in, while there is one
    withdrawn: NotRequired[bool]  # taken out of the catalogue after she came here
    broken: NotRequired[str]  # why she cannot be shown
    broken_code: NotRequired[Phrase]


class AthenaShelf(TypedDict):
    """GET /athenas: the fourteen, then the person's own, the newest last. `removed`: those that can be had
    back until Athena closes."""

    athenas: list[AthenaCard]
    removed: list[AthenaCard]


class AthenaOffer(TypedDict):
    """A package that was read and checked and is not installed. It waits under `offer` until it is taken or
    Athena closes."""

    offer: str
    card: AthenaCard
    replaces: NotRequired[bool]  # one with this id is here already, in another version
    here: NotRequired[bool]  # exactly this one is here already


class AthenaSend(TypedDict):
    """POST /athenas/{id}/send: her package as a file on this computer, and the form that asks for it. Nothing
    was sent."""

    path: str
    form_url: str
    card: AthenaCard  # everything the file says about her


# --- the catalogue --------------------------------------------------------------------------------------


#: `shipped`: the list that came with the app, because the catalogue has no address yet. `offline`: the last
#: one that was read, or the shipped one.
CatalogueState = Literal["shipped", "fresh", "offline"]


class CatalogueEntry(TypedDict):
    card: AthenaCard
    here: NotRequired[bool]  # installed, in this version
    newer: NotRequired[bool]  # installed, in an older version


class Catalogue(TypedDict):
    """GET /catalogue: read from its address only by this request, never by itself."""

    state: CatalogueState
    entries: list[CatalogueEntry]
    read: NotRequired[str]  # when it was read, ISO 8601 UTC
    why: NotRequired[str]  # with `offline`
    why_code: NotRequired[Phrase]
