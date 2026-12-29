"""How a figure is said that was signed without `round`: "13 weeks left" for 13.57. The page's twin is
`pages/frame/spoken.js`; both are held to the table `tests/pages/spoken.json`.

Only what comes out of a division and is counted in whole ones is rounded. What somebody entered stands as
they entered it, and money and whatever keeps somebody safe is never rounded here. And it never changes
what is true: no "not enough" turns into enough and nothing into none, or the finer number stands. The
time that is left is said shorter, and what is needed in it as more: the harder truth. Where nobody can
tell which way is harder, it is the nearest one, with "about"."""

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any, NamedTuple

FAR = 0.1  # how far a rounded number may be from the exact one, as a part of it
#: What may stand before a number that is not exact; the first is the one we write.
ABOUT: dict[str, tuple[str, ...]] = {
    "en": ("about", "around", "roughly", "approximately", "almost", "nearly", "some"),
    "ar": ("نحو", "حوالي", "قرابة", "تقريبا", "تقريبًا"),
    "cs": ("asi", "zhruba", "přibližně", "kolem", "okolo", "skoro", "téměř"),
    "de": ("etwa", "ungefähr", "rund", "circa", "ca.", "fast", "knapp", "gut"),
    "fr": ("environ", "presque", "près de"),
    "it": ("circa", "quasi"),
    "nl": ("ongeveer", "circa", "bijna"),
}
#: What is counted in whole ones, by its unit; a kind of the project is one too. Hours, litres and rates are
#: measured.
COUNTED = {
    "en": (
        "day days weekday weekdays week weeks month months year years morning mornings evening "
        "evenings night nights weekend weekends person people guest guests piece pieces"
    ),
    "ar": (
        "يوم يوما يومًا أيام أسبوع أسبوعا أسبوعًا أسابيع شهر شهرا شهرًا أشهر شهور سنة سنوات مساء "
        "أمسية أمسيات ليلة ليالي شخص شخصا شخصًا أشخاص ضيف ضيوف قطعة قطع"
    ),
    "cs": (
        "den dny dní dnů týden týdny týdnů měsíc měsíce měsíců rok roky let večer večery večerů "
        "víkend víkendy víkendů osoba osoby osob lidé lidí host hosté hostů kus kusy kusů"
    ),
    "de": (
        "tag tage tagen woche wochen monat monate monaten jahr jahre jahren abend abende abenden "
        "wochenende wochenenden person personen leute gäste stück teile"
    ),
    "fr": (
        "jour jours semaine semaines mois an ans soir soirs soirée soirées personne personnes "
        "invités pièce pièces"
    ),
    "it": (
        "giorno giorni settimana settimane mese mesi anno anni sera sere persona persone ospiti pezzo pezzi"
    ),
    "nl": (
        "dag dagen week weken maand maanden jaar avond avonden weekend weekenden persoon personen "
        "mensen gasten stuk stuks"
    ),
}
RATE = "a an per in of out pro za na par al alla im von op لكل في من كل"
OPS = ("plus", "minus", "times", "divide")
_CURRENCY = re.compile(r"(^|[^A-Za-z])[A-Z]{3}([^A-Za-z]|$)|[$€£¥]|Kč")

type _Any = Mapping[str, Any]


class Near(NamedTuple):
    n: float
    digits: int
    about: bool


def _number(v: Any) -> bool:
    return isinstance(v, int | float) and not isinstance(v, bool) and math.isfinite(v)


def _by(rows: Any, key: Any) -> Any:
    return next((x for x in rows or [] if x["key"] == key), None)


def _parts(rule: Any) -> list[Any]:
    """The parts of a rule that are rules; a figure's key among them is that figure's rule."""
    if not isinstance(rule, dict):
        return []
    return [x for op in OPS if isinstance(rule.get(op), list) for x in rule[op]]


def _rule(own: _Any, given: Any, seen: tuple[str, ...]) -> tuple[dict[str, Any] | None, tuple[str, ...]]:
    if isinstance(given, str):
        rule = None if given in seen else (_by(own.get("figures"), given) or {}).get("rule")
        seen = (*seen, given)
    else:
        rule = given
    return (rule if isinstance(rule, dict) else None), seen


def _divided(own: _Any, given: Any, seen: tuple[str, ...] = ()) -> bool:
    rule, seen = _rule(own, given, seen)
    if rule is None:
        return False
    return isinstance(rule.get("divide"), list) or any(_divided(own, x, seen) for x in _parts(rule))


def _field(own: _Any, kind: Any, path: str) -> Any:
    """A field of a kind by its name; `piece.places` is asked of the kind that `piece` points to."""
    first, _, rest = str(path).partition(".")
    f = _by((_by(own.get("kinds"), kind) or {}).get("fields"), first)
    return _field(own, f.get("kind"), rest) if rest and f else f


def _reads(own: _Any, rule: dict[str, Any]) -> list[Any]:
    """The fields a rule reads its number from, or the value: what says whether it is money."""
    if isinstance(rule.get("value"), str):
        return [_by(own.get("values"), rule["value"])]
    if isinstance(rule.get("sum"), str):
        return [_field(own, rule["sum"], p) for p in rule.get("of") or []]
    if isinstance(rule.get("pick"), str):
        return [_field(own, rule.get("from"), rule.get("take") or rule.get("of") or "")]
    if isinstance(rule.get("told"), str):
        return [_by(own.get("values"), rule["told"])]
    if isinstance(rule.get("own"), str):
        kind, _, path = rule["own"].partition(".")
        return [_field(own, kind, path)]
    return []


def _money(own: _Any, given: Any, seen: tuple[str, ...] = ()) -> int:
    """How often money stands in it: once in a sum of money, not at all in the weeks that it lasts."""
    rule, seen = _rule(own, given, seen)
    if rule is None:
        return 0
    each = [_money(own, x, seen) for x in _parts(rule)]
    if isinstance(rule.get("divide"), list):
        return each[0] - sum(each[1:]) if each else 0
    if isinstance(rule.get("times"), list):
        return sum(each)
    if each:
        return next((x for x in each if x), 0)
    return sum(1 for f in _reads(own, rule) if f and f.get("type") == "money")


def _share(own: _Any, rule: dict[str, Any]) -> bool:
    of = [x for op in ("divide", "times") if isinstance(rule.get(op), list) for x in rule[op]]
    return any(
        x == 100
        or (isinstance(x, dict) and (_by(own.get("values"), x.get("value")) or {}).get("unit") == "%")
        for x in of
    )


def _added(own: _Any, key: str) -> bool:
    """A sum or a difference: a half in it is what somebody entered (half a day of leave), and stands."""
    rule, _ = _rule(own, key, ())
    return rule is not None and any(isinstance(rule.get(op), list) for op in ("plus", "minus"))


def harder(own: _Any, given: Any, seen: tuple[str, ...] = ()) -> int:
    """The way of the harder truth: -1 for time there still is, and what it leaves; 1 for what has to be done
    in it; 0 unknown."""
    rule, seen = _rule(own, given, seen)
    if rule is None:
        return 0
    if "days_to" in rule:
        return -1
    if _share(own, rule):
        return 0  # of that time a part may be what is lost or what is left
    each = [harder(own, x, seen) for x in _parts(rule)]
    if isinstance(rule.get("divide"), list) or isinstance(rule.get("minus"), list):
        return (each[0] if each else 0) or -next((x for x in each[1:] if x), 0)
    return next((x for x in each if x), 0)


def _careful(own: _Any, given: Any, seen: tuple[str, ...] = ()) -> bool:
    rule, seen = _rule(own, given, seen)
    if rule is None:
        return False
    return any(f and f.get("careful") for f in _reads(own, rule)) or any(
        _careful(own, x, seen) for x in _parts(rule)
    )


def _counted(own: _Any, spec: _Any) -> bool:
    unit = (spec.get("unit") or "").strip().lower()
    words = unit.split()
    if not words:
        return False
    if any(unit == (k.get(n) or "").lower() for k in own.get("kinds") or [] for n in ("name", "plural")):
        return True
    if len(words) > 2 or "/" in unit or any(w in RATE.split() for w in words):
        return False
    return any(w in COUNTED.get(own.get("language") or "", "").split() for w in (words[0], words[-1]))


def loose(own: _Any, key: str) -> bool:
    """Whether a figure may be said with fewer digits than it has."""
    spec = _by(own.get("figures"), key)
    if (
        spec is None
        or not _counted(own, spec)
        or not _divided(own, key)
        or _CURRENCY.search(spec.get("unit") or "")
    ):
        return False
    return _money(own, key) == 0 and not _careful(own, key)


def beside(own: _Any, key: str, values: Mapping[str, Any], figures: Mapping[str, Any]) -> list[float]:
    """What stands beside a figure and is counted in the same thing: whoever reads it compares the two."""
    spec = _by(own.get("figures"), key)
    if spec is None:
        return []
    unit = spec.get("unit") or ""
    there: list[Any] = [
        values.get(v["key"]) for v in own.get("values") or [] if (v.get("unit") or "") == unit
    ]
    others = [f["key"] for f in own["figures"] if f["key"] != key and (f.get("unit") or "") == unit]
    return [n for n in [*there, *(figures.get(k) for k in others)] if _number(n)]


def _sign(x: float) -> int:
    return (x > 0) - (x < 0)


def near(n: Any, others: Sequence[float] = (), way: int = 0) -> Near:
    """The number as it is said: as few digits as leave it near enough, and on the same side of none and of
    each of `others`."""
    if not _number(n) or float(n).is_integer():
        return Near(n, 0, False)
    size = abs(n)
    for digits in range(7):
        p = 10**digits
        close = math.floor(size * p + 0.5) / p
        if abs(close - size) <= 1e-9 * max(1, size):
            return Near(-close if n < 0 else close, digits, False)
        said = (-close if n < 0 else close) if not way else (math.floor if way < 0 else math.ceil)(n * p) / p
        if abs(said - n) <= FAR * size and said and all(_sign(said - o) == _sign(n - o) for o in others):
            return Near(said, digits, not way)
    return Near(n, 20, False)


def put(text: str, name: str, number: str, about: bool, language: str) -> str:
    """Puts a number in the place of `{name}`, with the word for "about" where it is one and the sentence has
    none yet."""
    words, out = ABOUT.get(language, ()), ""
    before, *rest = text.split("{" + name + "}")
    out = before
    for after in rest:
        sofar = out.lower().rstrip()
        there = sofar.endswith("≈") or any(sofar == w or sofar.endswith((f" {w}", f"({w}")) for w in words)
        if about and not there:
            first = re.search(r"(^|[.!?؟:]\s+)$", out)
            about_ = word(language)
            out += about_[0].upper() + about_[1:] if first else about_
        out += number + after
    return out


def said(own: _Any, key: str, values: Mapping[str, Any], figures: Mapping[str, Any]) -> Near | None:
    """How a figure is said today, or None where it is said as it is. `values`: what is told; `figures`: what
    each figure is, by its key."""
    n = figures.get(key)
    if n is None or not _number(n) or not loose(own, key) or (float(n * 2).is_integer() and _added(own, key)):
        return None
    now = near(n, beside(own, key, values, figures), harder(own, key))
    return None if now.n == n else now


def word(language: str) -> str:
    """What goes before a number that is not exact."""
    words = ABOUT.get(language)
    return f"{words[0]} " if words else "≈"
