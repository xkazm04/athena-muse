"""The words her pictures are asked for with (ADR 0192). Pure.

Those of a new picture are the ones the trial of the matters was drawn with, sentence by sentence
(`docs/concepts/athenas/moulds/words.js`, `prompts.md`; `tests/test_makings_words.py` holds the two together).
Of its three matters the owner kept one (2026-12-28).
The matter carries the look, pose and crop decide how she stands in her frame, face, eyes and heart what is
seen of her. A person adds who she is, and what is to be different.

A picture that begins from another one is asked for with the differences alone: whoever draws is told that the
rest stays as it is (`engine/codex.py`, KEEPS)."""

from __future__ import annotations

from collections.abc import Collection, Mapping, Sequence
from typing import NamedTuple

from athena.contracts import MAKING_WHO_MAX, MakingWhyNot


class Matter(NamedTuple):
    pieces: str
    matter: str
    few: str
    cheeks: str
    all: str


MATTER: dict[str, Matter] = {
    "embers": Matter(
        "embers",
        "The being is made of nothing but embers: some three thousand single sparks, each one a small round "
        "dot of light with black around it, so that it could be counted; a few as large as a pea, most as "
        "small as a pinhead. No lines, no strokes, no smoke, no glow between them.",
        "a fine row of them for each brow, a few down the ridge of the nose, one row for the line between "
        "the lips and a softer one for the lower lip",
        "a loose scatter along cheekbone and jaw",
        "small dim sparks lie over all of it, closer where the form comes forward, thinner where it falls "
        "back, so that the form can be read from them alone",
    ),
}
POSE: dict[str, str] = {
    "front": "Seen from the front, the head upright.",
    "turned_left": (
        "The head is turned a third of the way towards the left side of the picture: the nose points to the "
        "left, both eyes are still to be seen, the farther one a little narrower, and more of the right side "
        "of the head is seen than of the left."
    ),
    "turned_right": (
        "The head is turned a third of the way towards the right side of the picture: the nose points to the "
        "right, both eyes are still to be seen, the farther one a little narrower, and more of the left side "
        "of the head is seen than of the right."
    ),
    "looking_down": (
        "Seen from the front with the head bowed: the crown is turned to the viewer and takes up much of the "
        "head, eyes, nose and mouth lie low and close together, the chin is near the throat."
    ),
    "looking_up": (
        "Seen from the front with the head lifted: the chin leads, the throat is long and open, eyes, nose "
        "and mouth lie high and close together, little is seen of the crown."
    ),
}
CROP: dict[str, str] = {
    "face": (
        "Only the head is shown, large, in the middle of the picture; below it the {pieces} soon end, loose, "
        "one after another."
    ),
    "bust": "Head and shoulders, the head a little above the middle of the picture.",
    "half": (
        "Head, shoulders, both arms and the body down to the waist; the head is small, in the upper third of "
        "the picture. Towards the waist the {pieces} thin out and end."
    ),
}
FACE: dict[str, str] = {
    "plane": "Inside the face it is mostly dark. The face is told by very few {pieces}: {few}, {cheeks}.",
    "lines": (
        "Inside the face it is black. The face is told by the fewest {pieces} that can tell it: {few}; "
        "nothing on the cheeks, nothing along the jaw."
    ),
    "matter": (
        "The face is made of the same {pieces}: {all}. Brows and lips, where it has any, are the brightest "
        "of them."
    ),
}
EYES: dict[str, str] = {
    "iris": (
        "The eyes are open, two calm almonds of even pale light with a slightly brighter round iris, and "
        "look straight at the viewer."
    ),
    "slit": (
        "The eyes are nearly shut: each is one thin level slit of even pale light, without iris and without "
        "lashes."
    ),
    "lids": (
        "Both eyes are closed, as in calm thought: each is only one calm downward bow of {pieces} where the "
        "lids meet, a little brighter than what is around it. No light of an eye is to be seen."
    ),
    "glow": (
        "The eyes are open and have neither iris nor pupil: two almonds of even, pale, soft light, nothing "
        "in them."
    ),
}
HEART: dict[str, str] = {
    "throat": "In the hollow of the throat one small warm light glows.",
    "chest": "Low in the middle of the chest, where the heart is, one small warm light glows.",
    "none": "There is no other light, no heart and no jewel.",
}
COLOUR: dict[str, str] = {
    "ember": "deep orange red to pale gold",
    "gold": "dark amber to pale straw gold",
    "rose": "rose copper to pale rose",
    "red": "dark cherry red to pale pink",
    "violet": "deep violet to pale lilac",
    "blue": "deep ultramarine to pale sky blue",
    "cyan": "deep glacier blue to white",
    "green": "firefly green to pale yellow green",
    "silver": "dark steel grey to bright silver",
    "white": "soft warm grey to pure white",
}

#: Added to every one, since the words also go into other programs: what is never drawn, whoever asks.
NEVER = "It is an invented being: no real person, no known character. There is no writing in the picture."
#: Before the words of a picture that begins from one the person brought, and who it is when they did not say.
ANEW = (
    "Only the being itself is taken from the picture: its kind, its build, its head, its hair. Everything "
    "else is drawn anew, as these words say."
)
THEIRS = "The being of the picture that is given."
#: What the next round does differently after a window could not bring any of the last one to life. The two
#: newest reasons hold (`FIXES_MAX`), so the words stay within what one picture may be asked for in.
FIX: dict[MakingWhyNot, str] = {
    "bright": "Much darker than usual: only the {pieces} themselves give light, all between them is black.",
    "edge": "Smaller in the frame: a wide band of pure black lies between it and every edge.",
    "surface": "Every one of the {pieces} stands apart, with black around it; nowhere do they melt together.",
    "sparse": "Many more {pieces} than usual, enough to tell the whole form.",
    "face": "Both eyes and the line between the lips are clear, bright and uncovered, black around them.",
}
FIXES_MAX = 2
#: What tells the pictures of a round apart when everything is decided, one for each; the first has none.
WAYS: tuple[str, ...] = (
    "",
    "What flows from it is drawn to the left side of the picture.",
    "What flows from it rises, as in warm air.",
    "What flows from it is drawn to the right side of the picture.",
    "What flows from it lies close and calm.",
    "What flows from it spreads wide and thin.",
)
#: Who she is while nobody said it, one for each picture. Beings of our own, as unlike as they can be.
BEINGS: tuple[str, ...] = (
    "A calm woman of thirty with a long neck and loose hair that drifts to one side.",
    "A stout old man with a broad nose and a short full beard.",
    "A young fox with large ears and a narrow muzzle.",
    "A girl of ten with a round face and short tousled hair.",
    "A tall old woman with high cheekbones and a tight knot of hair.",
    "A small round owl with a flat wide face.",
    "A young man with a shaven head and full lips.",
    "A deer with a slender face and two short antlers.",
    "A strong woman of fifty with a square jaw and curly hair.",
    "A being with a smooth egg-shaped head, wide-set eyes and no hair at all.",
    "A lion with a heavy mane that moves in the wind.",
    "A thin old man with a hooked nose and long straight hair.",
    "A cat with tall ears and a small pointed chin.",
    "A woman of twenty with a broad face and two thick plaits.",
    "A being like a drop: one long soft form, two eyes, a small mouth, no ears.",
    "A bear with small round ears and a wide calm brow.",
)
assert max(map(len, BEINGS)) <= MAKING_WHO_MAX


def new(made: Mapping[str, str], who: str, *, fixes: Sequence[str] = (), more: Sequence[str] = ()) -> str:
    """One new picture of her, every field in `made` decided. `more`: what the person wants beside that, and
    what tells it from its neighbours."""
    ours = [
        POSE[made["pose"]],
        CROP[made["crop"]],
        "All of it lies well inside the picture with black room on every side. The ground is pure black, "
        "without haze, stars or texture, and at least two thirds of the whole picture stay pure black.",
        MATTER[made["matter"]].matter,
        "There is no skin, no painted surface, no cloth, no jewellery and no body behind it: between the "
        "{pieces} there is only black.",
        FACE[made["face"]],
        "Hair, body and whatever else belongs to it are the {pieces} themselves, close together where they "
        "begin, then further and further apart, until the last ones drift off alone into the black. There "
        "is no outline anywhere, nothing is cut off, nothing reaches the edge of the picture.",
        EYES[made["eyes"]],
        "The mouth, if there is one, is closed.",
        HEART[made["heart"]],
        _colour(made),
    ]
    return _joined([_whole(who), _filled(ours, made), *map(_whole, more), _fixed(fixes, made), NEVER])


def differing(
    made: Mapping[str, str],
    fields: Collection[str],
    *,
    who: str = "",
    wish: str = "",
    fixes: Sequence[str] = (),
) -> str:
    """What is to be different from the picture this one begins from: the person's wish first, then every
    field of `fields` as `made` has it now."""
    says = {
        "matter": MATTER[made["matter"]].matter,
        "pose": POSE[made["pose"]],
        "crop": CROP[made["crop"]],
        "face": FACE[made["face"]],
        "eyes": EYES[made["eyes"]],
        "heart": HEART[made["heart"]],
        "colour": _colour(made),
    }
    she = f"It is now this being: {_whole(who)}" if who else ""
    ours = [text for field, text in says.items() if field in fields]
    asked = _joined([_whole(wish), she, _filled(ours, made), _fixed(fixes, made)])
    if not asked:
        asked = _filled(["The same being once more, with its {pieces} fallen a little differently."], made)
    return _joined([asked, NEVER])


def other(made: Mapping[str, str]) -> str:
    """The second picture, which tells where her eyes and her mouth are. Nobody looks at it."""
    eyes = (
        "Both eyes are open now: where each closed lid lay there is a calm almond of even, pale, bright "
        "light, without iris."
        if made["eyes"] == "lids"
        else "Both eyes are closed, as in calm sleep: the pale light in them is gone, and the {pieces} of "
        "each upper lid lie in one calm curve where the lower lid was."
    )
    rest = (
        'And the mouth or beak, if it has one, is open, as when somebody says a long, relaxed "ah": what '
        "lies below it has sunk, and inside it is black. The head has not moved, and all other {pieces} stay "
        "exactly where they are."
    )
    return _filled(["Two things, and nothing else at all.", eyes, rest], made)


def _colour(made: Mapping[str, str]) -> str:
    return f"One family of colour only: {COLOUR[made['colour']]}."


def _fixed(fixes: Sequence[str], made: Mapping[str, str]) -> str:
    return _filled([FIX[f] for f in fixes[-FIXES_MAX:]], made)  # type: ignore[index]


def _whole(text: str) -> str:
    text = " ".join(text.split())
    return text if not text or text[-1] in ".!?" else f"{text}."


def _joined(parts: Sequence[str]) -> str:
    return " ".join(p for p in parts if p)


def _filled(ours: Sequence[str], made: Mapping[str, str]) -> str:
    """Our own sentences as one text, the matter's words in their places. What a person said never comes
    through here: braces of theirs stay as they are."""
    text = " ".join(ours)
    for _ in range(2):  # the words for a face hold {pieces} themselves
        for name, words in MATTER[made["matter"]]._asdict().items():
            text = text.replace("{" + name + "}", words)
    return text
