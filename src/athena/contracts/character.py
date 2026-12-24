"""Group `conversation`: a page's character, the look a need's page takes."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.settings import Palette

# --- a page's character, and a reply in three threads (ADR NEXT-a, lumen.md; ADR NEXT-e, needs.md) -----

#: Where a look started: one preset per kind of situation (a first proposal the owner reviews case by case).
CharacterPreset = Literal[
    "celebration", "journey", "ledger", "case", "home", "care", "study", "workshop", "venture", "play"
]
CharacterWarmth = Literal["warm", "neutral", "cool"]
#: The heading face: Geist, Instrument Serif, Outfit, Geist Mono.
CharacterVoice = Literal["sans", "serif", "round", "mono"]
CharacterDensity = Literal["airy", "even", "compact"]
CharacterShape = Literal["soft", "even", "crisp"]
CharacterMaterial = Literal["glass", "paper", "velvet", "grid"]
CharacterTempo = Literal["calm", "even", "brisk"]
CharacterBy = Literal["athena", "person"]
CHARACTER_WHY_MAX = 160  # Athena's one sentence on why a page wears its look


class CharacterAxes(TypedDict):
    warmth: CharacterWarmth
    voice: CharacterVoice
    density: CharacterDensity
    shape: CharacterShape
    material: CharacterMaterial
    tempo: CharacterTempo


class Character(CharacterAxes):
    """How a need's or a project's page wears Lumen: one core look, tailored on six axes and a hue. The
    preset names where it started; the axes are what it wears (ADR NEXT-a, lumen.md)."""

    preset: CharacterPreset
    hue: int  # 0..HUE_MAX
    by: CharacterBy  # who set it last; Athena never overwrites the person's
    why: NotRequired[str]  # Athena's one sentence, at most CHARACTER_WHY_MAX; omitted on the person's
    #: COMPOSITION.md 7: the palette the page wears (the wedding turns light); omitted: the person's palette.
    palette: NotRequired[Palette]


class CharacterPresetDef(TypedDict):
    axes: CharacterAxes
    hue: int
    palette: NotRequired[Palette]  # omitted: the person's palette


#: Each preset's axes, hue and palette, which the window reads too (a first proposal the owner reviews).
CHARACTER_PRESETS: dict[CharacterPreset, CharacterPresetDef] = {
    "celebration": {
        "axes": {
            "warmth": "warm",
            "voice": "serif",
            "density": "airy",
            "shape": "soft",
            "material": "velvet",
            "tempo": "calm",
        },
        "hue": 345,
        "palette": "pearl",  # COMPOSITION.md 7: light, with subtle pink gradients
    },
    "journey": {
        "axes": {
            "warmth": "warm",
            "voice": "round",
            "density": "even",
            "shape": "soft",
            "material": "glass",
            "tempo": "even",
        },
        "hue": 190,
    },
    "ledger": {
        "axes": {
            "warmth": "cool",
            "voice": "sans",
            "density": "compact",
            "shape": "crisp",
            "material": "paper",
            "tempo": "brisk",
        },
        "hue": 215,
    },
    "case": {
        "axes": {
            "warmth": "cool",
            "voice": "serif",
            "density": "even",
            "shape": "crisp",
            "material": "paper",
            "tempo": "calm",
        },
        "hue": 230,
    },
    "home": {
        "axes": {
            "warmth": "warm",
            "voice": "round",
            "density": "airy",
            "shape": "soft",
            "material": "paper",
            "tempo": "calm",
        },
        "hue": 95,
    },
    "care": {
        "axes": {
            "warmth": "neutral",
            "voice": "round",
            "density": "airy",
            "shape": "soft",
            "material": "glass",
            "tempo": "calm",
        },
        "hue": 165,
    },
    "study": {
        "axes": {
            "warmth": "neutral",
            "voice": "serif",
            "density": "even",
            "shape": "even",
            "material": "paper",
            "tempo": "calm",
        },
        "hue": 40,
    },
    "workshop": {
        "axes": {
            "warmth": "cool",
            "voice": "mono",
            "density": "compact",
            "shape": "crisp",
            "material": "grid",
            "tempo": "brisk",
        },
        "hue": 250,
    },
    "venture": {
        "axes": {
            "warmth": "neutral",
            "voice": "sans",
            "density": "even",
            "shape": "even",
            "material": "glass",
            "tempo": "brisk",
        },
        "hue": 30,
    },
    "play": {
        "axes": {
            "warmth": "warm",
            "voice": "round",
            "density": "even",
            "shape": "soft",
            "material": "velvet",
            "tempo": "brisk",
        },
        "hue": 290,
    },
}
