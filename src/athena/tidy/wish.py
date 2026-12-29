"""Whether a line may hold always: a wish about what she does, whenever, and not somebody's habit or a thing
done once (ADR 0187). What holds always is before her in every turn, so there a wrong one costs most.

Her model says which line is one. Code asks for a sign of it in the words: that something is never to be,
that it is for every time, that she is spoken to, or that it is about how she writes. The signs are English,
Czech and Arabic. In a text of another language the model's word stands."""

from __future__ import annotations

import re

from athena.recall_terms import plain

_ENGLISH = r"""
\b(?:no|not|never|nobody|nothing|none|without|avoid|refuse[sd]?|cannot|dont|wont|cant)\b | n['\u2019]t\b
| \b(?:you|your|yourself|athena)\b
| (?:^|[.!?:;,]\s*)(?:please\s+)?(?:\w+\s+me\b|(?:use|say|speak|answer|call|explain|suggest)\b)
| \b(?:answers?|repl(?:y|ies)|sentences|wording|tone|language|english|units)\b
"""
_CZECH = r"""
\b(?:ne|bez|nikdy|nikdo|nic|zadn\w+|nechci|nechce\w*|nesm\w+|nem\w+|nepis\w*|nepouziv\w*|nerik\w*|nedavej\w*)\b
| \b(?:ty|tvoje|tvuj|tve|athen\w+)\b
| (?:^|[.!?:;,]\s*)(?:prosim\s+)?\w+\s+(?:mi|me)\b | \b(?:zeptej|ptej)\s+se\b
| \b(?:odpovid\w+|odpoved\w*|pouzivej|uvadej|pis|mluv|rikej|vykej|tykej|vety|vetach)\b
"""
_ARABIC = r"""
\b(?:لا|بلا|بدون|دون|ليس|ابدا|لن|تجنب\w*|ممنوع)\b
| \b(?:انت|ردودك|ردك|جوابك|اجاباتك|كلامك)\b
| \b(?:اجبني|جاوبني|كلمني|نادني|اسالني|اخبرني|خاطبني|استخدمي?|اختصري?|اكتبي?\ لي|اعطني|قل\ لي)\b
"""
#: For every time. It counts too where they said it and her line left it out.
_EVERY = re.compile(
    plain(r"""
    \b(?:always|whenever|normally|(?:every|each|any)\ time|from\ (?:now|here)\ on|as\ the\ norm)\b
    | \b(?:vzdy|vzdycky|pokazde|kdykoli\w*|normalne|(?:od\ ted|odted)\w*)\b
    | \b(?:دائما|دوما|كلما|عادة|في\ كل\ مرة)\b | من\ الان\ فصاعدا | من\ اليوم\ فصاعدا
    """),
    re.X,
)
_SIGNS = {k: re.compile(plain(v), re.X) for k, v in (("en", _ENGLISH), ("cs", _CZECH), ("ar", _ARABIC))}
#: What tells the language of a line; the most frequent small words, none of them in two.
_SMALL = {
    "en": "the a an and of to is are in on for with i my we it that be put so at before her his she he they",
    "cs": "se si je jsou na ve pro z ze s k jako kdyz pred po uz az ale nebo ja muj moje chce chodim nas dej",
}
#: What the person does themselves, whatever follows: "I do the money on Friday, never later".
_OWN = re.compile(
    r"^\W*i\s+(?!(?:do\s+not|don|won|want|need|prefer|would|will|wish|like|refuse|hate|normally|can)\b)"
)


def _language(text: str) -> str | None:
    if re.search(r"[\u0621-\u064a]", text):
        return "ar"
    if re.search("[ěščřžůňťď]", text.casefold()):
        return "cs"
    words = re.findall(r"\w+", plain(text.casefold()))
    count = {k: sum(w in small.split() for w in words) for k, small in _SMALL.items()}
    best = max(count, key=lambda k: count[k])
    return best if count[best] and count["en"] != count["cs"] else None


def may_be(fact: str, said: str) -> bool:
    """Whether this line, kept from these words of theirs, may hold always."""
    language = _language(fact) or _language(said)
    if language is None:
        return True
    text = plain(fact.casefold())
    if language == "en" and _OWN.match(text):
        return False
    return bool(_SIGNS[language].search(text) or _EVERY.search(f"{text}\n{plain(said.casefold())}"))
