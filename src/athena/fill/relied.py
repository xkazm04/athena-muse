"""The words others rely on: safe, checked, allowed, agreed, signed, paid, sent. Somebody eats, drives, pays
or says no because of one, so none is ever concluded, not even as a draft. This says where one stands, in the
languages the lists below hold; for any other language the shape of the field says it (`state`), and the
second reader."""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from athena.own import rules

#: What is said, by what others take from it. The words, English, German, Czech and Arabic.
#: "~" stands for any ending.
WORDS: dict[str, tuple[str, ...]] = {
    "safe": (
        "safe", "safely", "harmless", "free of", "free from", "sicher", "unbedenklich", "frei von",
        "bezpečn~", "neškodn~", "آمن~", "خال من", "خالية من",
    ),
    "checked": (
        "checked", "verified", "inspected", "tested", "confirmed", "geprüft~", "überprüft~", "kontrolliert~",
        "bestätigt~", "zkontrolov~", "ověřen~", "potvrzen~", "prověřen~", "تم التحقق", "مؤكد~", "مفحوص~",
        "تم فحص~",
    ),
    "allowed": (
        "allowed", "permitted", "licensed", "authorised", "authorized", "approved", "cleared", "granted",
        "erlaubt~", "genehmigt~", "zugelassen~", "bewilligt~", "povolen~", "dovolen~", "schválen~", "مسموح~",
        "مصرح~", "مرخص~", "تمت الموافقة",
    ),
    "agreed": (
        "agreed", "accepted", "promised", "reserved", "booked", "vereinbart~", "zugesagt~", "einverstanden",
        "abgemacht~", "gebucht~", "reserviert~", "dohodnut~", "domluven~", "slíben~", "přijat~",
        "rezervován~", "متفق~", "اتفق~", "موافق~", "وافق~", "محجوز~",
    ),
    "signed": ("signed", "unterschrieben~", "unterzeichnet~", "podepsán~", "podepsan~", "موقع~", "وقع~"),
    "paid": (
        "paid", "transferred", "settled", "refunded", "bezahlt~", "überwiesen~", "beglichen~", "zaplacen~",
        "zaplatil~", "uhrazen~", "převeden~", "مدفوع~", "دفعت", "سدد~", "تم الدفع",
    ),
    "sent": (
        "sent", "posted", "submitted", "delivered", "handed in", "filed", "gesendet~", "geschickt~",
        "abgeschickt~", "eingereicht~", "geliefert~", "odeslán~", "poslán~", "poslal~", "doručen~", "podán~",
        "أرسل~", "ارسل~", "مرسل~", "تم التسليم",
    ),
    "insured": (
        "insured", "vaccinated", "registered", "versichert~", "geimpft~", "pojištěn~", "očkován~", "مؤمن~",
    ),
}  # fmt: skip
#: Before such a word it says the thing is not so, or not yet, or only perhaps.
_NOT = (
    "not", "no", "never", "nobody", "none", "without", "yet", "to be", "be", "get", "getting", "have to",
    "needs", "need", "must", "should", "shall", "will", "would", "can", "could", "may", "might", "if",
    "whether", "unless", "until", "till", "once", "before", "when", "maybe", "perhaps", "probably", "likely",
    "hope", "hopes", "hoping", "think", "thinks", "ask", "asks", "waiting", "wants", "almost", "nearly",
    "what each", "how much", "how many",
    "nicht", "nie", "kein", "keine", "ohne", "noch", "wenn", "falls", "ob", "bis", "bevor", "sobald",
    "vielleicht", "wahrscheinlich", "muss", "müssen", "soll", "sollte", "wird", "hoffe", "ne", "není",
    "nebyl", "nebyla", "nebylo", "nejsou", "nikdo", "bez", "jestli", "zda", "pokud", "až", "než", "možná",
    "asi", "snad", "musí", "má být", "bude", "غير", "لم", "ليس", "ليست", "لا", "لن", "إذا", "هل", "ربما",
    "قبل", "يجب", "سوف", "بدون",
)  # fmt: skip
#: What says that something is not certain, wherever it stands in the sentence.
_PERHAPS = (
    "maybe", "perhaps", "probably", "likely", "hope", "hopes", "hoping", "think", "thinks", "guess", "should",
    "if", "unless", "until", "vielleicht", "wahrscheinlich", "hoffe", "glaube", "wohl", "sollte", "wenn",
    "falls", "možná", "asi", "snad", "doufám", "myslím", "pokud", "jestli", "ربما", "أظن", "أعتقد", "إذا",
    "آمل",
)  # fmt: skip
#: A choice nobody has made yet begins so.
_NEUTRAL = re.compile(
    r"(?:not|un\w+|no|none|open|to do|to be|planned|waiting|nicht|noch|kein|offen|geplant|ne\w+|zatím|"
    r"otevřen\w*|plánov\w*|غير|لم|ليس|لا|مفتوح)\b",
    re.I,
)
YES = frozenset({"yes", "ja", "ano", "نعم", "oui", "sí", "si"})
#: So many words before a relied word are looked at.
_REACH = 4


def _any(words: tuple[str, ...]) -> str:
    return "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True))


_SAID = {
    family: re.compile(
        rf"(?<!\w)(?:ال|و)?(?:{_any(w)})(?!\w)".replace("\\~", "\\w*").replace("~", r"\w*"), re.I
    )
    for family, w in WORDS.items()
}
#: "Nut-free", "nussfrei".
_FREE = re.compile(r"\w-free(?!\w)|\w{3}frei(?!\w)", re.I)
_DENIED = re.compile(rf"(?:(?<!\w)(?:{_any(_NOT)})(?!\w)|n['\u2019]t(?!\w))", re.I)
_UNSURE = re.compile(rf"(?<!\w)(?:{_any(_PERHAPS)})(?!\w)|\?|؟", re.I)
#: "Paid from month": what is meant to begin, and nothing that was done.
_SINCE = re.compile(r"(?<!\w)(?:(?:paid|insured)\W+from|bezahlt ab|placen\w* od)(?!\w)", re.I)
_ENDS = re.compile(r"[.;:!\n]+|(?<=[?؟])|,\s+(?:but|aber|ale|لكن)\s")


def _clauses(text: str) -> list[str]:
    return [c for c in _ENDS.split(text) if c and c.strip()]


def says(text: str) -> set[str]:
    """What the text states as a fact that others rely on. "Not signed yet", "get it signed", "once it is
    paid" and "is it safe?" state nothing."""
    out: set[str] = set()
    for clause in _clauses(text):
        if clause.rstrip().endswith(("?", "؟")):
            continue
        for family, said in (*_SAID.items(), ("safe", _FREE)):
            for m in said.finditer(clause):
                before = " ".join(clause[: m.start()].split()[-_REACH:])
                after = " ".join(clause[m.end() :].split()[:1])
                if not _DENIED.search(before) and after.strip(",").casefold() not in ("yet?", "nicht"):
                    out.add(family)
    return out


def unsure(text: str) -> bool:
    """Whether it says so only perhaps."""
    return bool(_UNSURE.search(text))


def neutral(field: Mapping[str, Any]) -> str | None:
    """What a choice says before anybody has said anything; None where every choice says something."""
    if "start" in field:
        return str(field["start"])
    choices = field.get("choices") or []
    return choices[0] if choices and _NEUTRAL.match(choices[0]) else None


def _named(field: Mapping[str, Any]) -> set[str]:
    """What the field itself speaks of: its key is written in English whatever the page's language."""
    words = str(field["key"]).replace("_", " "), str(field.get("label", "")).rstrip("?؟ ")
    return set().union(*(says(_SINCE.sub("", w)) for w in words))


def rests(field: Mapping[str, Any], v: Any) -> set[str]:
    """What others would rely on if `v` stood in this field. `careful`: it keeps somebody safe."""
    if rules.empty(v):
        return set()
    out = {"careful"} if field.get("careful") else set()
    kind = field["type"]
    if kind == "yes_no":
        return out | (_named(field) if rules.same(v, True) else set())
    if kind == "choice":
        if v == neutral(field):
            return out
        return out | says(str(v)) | (_named(field) if str(v).strip().casefold() in YES else set())
    held = says(str(v)) if kind == "words" else set()
    return out | held | _named(field)


def state(field: Mapping[str, Any], v: Any, own: Mapping[str, Any] | None = None) -> bool:
    """Whether `v` says how something stands: done, agreed, over. Nobody can suppose that, in any language:
    the field has a word for "nobody has said", a yes or no, or holds the day something was last done.
    `own`: the kind the field belongs to."""
    if rules.empty(v):
        return False
    if field["type"] == "yes_no":
        return True
    if field["type"] == "choice":
        return neutral(field) is not None and v != neutral(field)
    return any(f.get("last") == field["key"] for f in (own or {}).get("fields", []))


def same(a: Any, b: Any) -> bool:
    """Whether two values say the same; nothing said is not a no."""
    return rules.empty(a) == rules.empty(b) and rules.same(a, b)
