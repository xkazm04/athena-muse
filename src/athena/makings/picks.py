"""What is drawn where nobody decided (ADR 0192): one value for every open field. Colour, crop and how much
of the face is seen are another one in each picture of a round, so that it shows a choice and not four times
the same, and the next round goes on where the last one ended. She looks at the person in all of them. Pure,
and the same again for the same making and round."""

from __future__ import annotations

import hashlib
from collections.abc import Mapping, Sequence
from typing import NamedTuple, cast

from athena.contracts import MakingChosen
from athena.makings import words
from athena.recipes.format import FIELDS, NEVER_BOTH, against

#: What an open field is in every picture: she looks at you. The owner's one complaint about the first being
#: made this way was that it did not (2026-12-28).
_PLAIN = {"pose": "front", "eyes": "iris", "heart": "none"}
#: The last picture of every so many has the head turned a little all the same.
TURNED_EACH = 4
_TURNED = ("turned_left", "turned_right")
#: How much of the face is seen, picture by picture: every second one is all sparks, the look the owner chose
#: over the others (2026-12-28).
_FACES = ("matter", "lines", "matter", "plane")
#: Drawn only when the person asks for it.
_ASKED_FOR = frozenset({"looking_up", "looking_down"})
#: What may differ beside the wish in a picture that begins from another one, in this order: never what she is
#: made of, her colour, her eyes or her light.
_BESIDE = ("face", "crop", "pose")


class Pick(NamedTuple):
    chosen: MakingChosen  # every field decided
    who: str
    prompt: str


def _start(seed: str, field: str) -> int:
    return int.from_bytes(hashlib.sha256(f"{seed}/{field}".encode()).digest()[:4], "big")


def _may(field: str, made: Mapping[str, str], offers: Mapping[str, Sequence[str]]) -> list[str]:
    """What an open field may be, out of what the recipe offers there and beside what `made` has."""
    values = offers.get(field) or FIELDS[field]
    return [v for v in values if v not in _ASKED_FOR and against(field, v, made) is None] or list(values)


def filled(chosen: MakingChosen, offers: Mapping[str, Sequence[str]], seed: str, k: int = 0) -> MakingChosen:
    """`chosen` with a value for every field nobody decided. `k`: which picture of the making it is."""
    out = cast("dict[str, str]", dict(chosen))
    for field in FIELDS:
        if field in out:
            continue
        values, by = _may(field, out, offers), k
        if field == "pose" and k % TURNED_EACH == TURNED_EACH - 1:
            values, by = [v for v in values if v in _TURNED] or values, k // TURNED_EACH
        elif field in _PLAIN:
            values = [_PLAIN[field]] if _PLAIN[field] in values else values[:1]
        elif field == "face":
            values = [v for v in _FACES if v in values] or values
        out[field] = values[(_start(seed, field) + by) % len(values)]
    return cast("MakingChosen", {f: out[f] for f in FIELDS})


def being(seed: str, k: int = 0) -> str:
    return words.BEINGS[(_start(seed, "who") + 5 * k) % len(words.BEINGS)]


def afresh(
    n: int,
    chosen: MakingChosen,
    who: str,
    wish: str,
    offers: Mapping[str, Sequence[str]],
    seed: str,
    fixes: Sequence[str] = (),
    after: int = 0,
) -> list[Pick]:
    """`n` new pictures of her. `after`: how many this making asked for before."""
    all_ = [(filled(chosen, offers, seed, k), who or being(seed, k)) for k in range(after + n)]
    out = []
    for k, (made, she) in enumerate(all_[after:], after):
        more = (wish, _way(all_[:k].count((made, she))))  # apart from one that is the same in all else
        out.append(Pick(made, she, words.new(cast("Mapping[str, str]", made), she, fixes=fixes, more=more)))
    return out


def _way(k: int) -> str:
    return words.WAYS[k % len(words.WAYS)]


def from_one(
    n: int,
    base: MakingChosen,
    chosen: MakingChosen,
    who: str,
    wish: str,
    offers: Mapping[str, Sequence[str]],
    seed: str,
    fixes: Sequence[str] = (),
    after: int = 0,
) -> list[Pick]:
    """`n` pictures that begin from one with `base`: the first with what was wished and decided since and
    nothing else, each other one with one open field of its own beside that. `who`: only when it changed."""
    whole = cast("dict[str, str]", filled(_decided_since(base, chosen), offers, seed))
    changed = {f for f in FIELDS if whole[f] != base.get(f)}
    more = _beside(whole, [f for f in _BESIDE if f not in chosen], offers, seed)
    out, shown = [], after // max(1, n) * (n - 1)  # of these, in the rounds before
    for k in range(n):
        field, value = more[(shown + k - 1) % len(more)] if 0 < k <= len(more) else ("", "")
        made, fields = {**whole, field: value} if field else whole, {*changed, *([field] if field else [])}
        prompt = words.differing(made, fields, who=who, wish=wish, fixes=fixes)
        if k and not field:
            prompt = f"{prompt} {_way(k)}"
        out.append(Pick(cast("MakingChosen", dict(made)), who, prompt))
    return out


def _decided_since(base: MakingChosen, chosen: MakingChosen) -> MakingChosen:
    """`base` with what was decided since; what cannot stand beside that is open again."""
    out = cast("dict[str, str]", {**base, **chosen})
    for field in NEVER_BOTH:
        if field in chosen and (gone := against(field, out.get(field), out)) is not None:
            del out[gone]
    return cast("MakingChosen", out)


def _beside(
    whole: Mapping[str, str], open_: Sequence[str], offers: Mapping[str, Sequence[str]], seed: str
) -> list[tuple[str, str]]:
    """Every one thing that could be different in it, one of each field before the second of any."""
    out: list[tuple[int, int, str, str]] = []
    for at, field in enumerate(open_):
        others = [v for v in _may(field, whole, offers) if v != whole[field]]
        turn = _start(seed, field)
        out += [(k, at, field, others[(turn + k) % len(others)]) for k in range(len(others))]
    return [(field, value) for _, _, field, value in sorted(out)]


def from_theirs(
    n: int,
    chosen: MakingChosen,
    who: str,
    wish: str,
    offers: Mapping[str, Sequence[str]],
    seed: str,
    fixes: Sequence[str] = (),
    after: int = 0,
) -> list[Pick]:
    """`n` pictures that begin from one the person brought: the same being, drawn anew as ours are."""
    fresh = afresh(n, chosen, who or words.THEIRS, wish, offers, seed, fixes, after)
    return [p._replace(who=who, prompt=f"{words.ANEW} {p.prompt}") for p in fresh]
