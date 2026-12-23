"""The scripted engine's turn in a need (ADR 0080 §7): for the golden paths the owner kept, a first pass
drawn from `golden.json` (a few assumed notes, the page's part, the asks that would shape it, how often
and how long), every word labelled simulated; for a few plain asks, words alone.

It offers nothing by name: the daemon's own rule reads how often and how long into the offer."""

from __future__ import annotations

from typing import Any

from athena.buildup import golden
from athena.engine import ToolCall

#: The golden paths the owner kept (LIFECYCLE.md §9), by id.
KEPT: tuple[str, ...] = (
    "art-direction",
    "onsite-shortlist",
    "sell-flat",
    "bug-triage",
    "db-upgrade",
    "newsletter-topics",
    "month-close",
    "mortgage-papers",
    "insurance-renewal",
    "unpaid-invoices",
    "survey-themes",
    "literature-review",
    "product-launch",
    "trade-fair-leads",
    "support-inbox",
    "cafe-stock",
    "staff-rota",
    "job-ad",
    "deposit-dispute",
    "launch-privacy",
    "appointments",
    "claim-appeal",
    "learn-spanish",
    "family-trip",
    "wedding",
    "dinner-plan",
    "community-grant",
    "food-drive",
    "product-video",
)

#: Plain asks: words are the whole answer, with no part, no ask and no offer.
PLAIN: dict[str, str] = {
    "What does APR mean?": "(Simulated) APR is the annual percentage rate: what a loan costs in a year, "
    "interest and fees together.",
    "How many kilometres is five miles?": "(Simulated) Five miles is a little over eight kilometres.",
    "Rewrite this politely: send me the file now": "(Simulated) Could you send me the file when you have a "
    "moment? I need it soon.",
    "Give me another word for robust": "(Simulated) Sturdy, resilient or solid, depending on what you mean.",
    "How many grams are in a pound?": "(Simulated) About 454 grams.",
    "How do you say thank you very much in French?": "(Simulated) Merci beaucoup.",
}

NOTES_MAX = 3
TITLE_MAX = 80
EXCERPT_MAX = 200

_SAID = {
    "first": "(Simulated) Here is a first pass at “{title}”. All of it is assumed until you add your own; "
    "the choices beside it would shape it.",
    "again": "(Simulated) Redrawn with what you told me about “{title}”.",
    "note": "Assumed. To replace it, add: {source}.",
    "part": "First pass",
}
_SAID_AR = {
    "first": "(محاكاة) هذه محاولة أولى لـ«{title}». كل ما فيها مفترض حتى تضيف ما لديك، والخيارات بجانبها "
    "تحدد شكلها.",
    "again": "(محاكاة) أعدت رسمها بما أخبرتني به عن «{title}».",
    "note": "مفترض. لاستبداله أضف: {source}.",
    "part": "محاولة أولى",
}


def _path(sentence: str) -> dict[str, Any] | None:
    found = golden.find(sentence)
    return found if found is not None and found["id"] in KEPT else None


def _asks(path: dict[str, Any], said: list[str]) -> list[dict[str, Any]]:
    """The path's choices that the person has not answered yet. A question it would assume holds facts of
    an invented persona, and the one about afterwards belongs to a project: neither is asked here. The
    daemon holds them to `asks_max` (needs/offer.py)."""
    out = []
    for q in path["questions"]:
        if q["kind"] == "assume" or q["module"] == "after" or any(q["q"] in text for text in said):
            continue
        options = [{"id": o["v"], "label": o["label"]} for o in q["options"]]
        out.append({"id": q["id"], "ask": q["q"], "why": q["why"], "options": options})
    return out


def _pasted(text: str) -> dict[str, str] | None:
    """What the person pasted or attached, as a note in their own words: its first lines."""
    lines = [line.strip() for line in text.splitlines()[1:] if line.strip()]
    if not lines:
        return None
    return {"title": lines[0][:TITLE_MAX], "text": " ".join(lines)[:EXCERPT_MAX]}


def _calls(path: dict[str, Any], said: list[str], words: dict[str, str]) -> list[ToolCall]:
    sources = [s["label"] for s in path["blueprint"]["sources"]] or [path["title"]]
    notes: list[dict[str, Any]] = []
    if len(said) == 1:
        for n, tile in enumerate(path["blueprint"]["tiles"][:NOTES_MAX]):
            body = {"title": tile["label"], "text": words["note"].format(source=sources[n % len(sources)])}
            notes.append({"kind": "note", "body": body})
    elif own := _pasted(said[-1]):
        notes.append({"kind": "note", "body": own, "source": "you"})
    calls = [ToolCall(f"need_sim_{n + 1}", "record_put", args) for n, args in enumerate(notes)]
    part = {
        "kind": "list",
        "title": words["part"],
        "binding": {"kind": "note"},
        "config": {"fields": ["title", "text"]},
    }
    calls.append(ToolCall("need_sim_show", "show_blocks", {"blocks": [part]}))
    shaped = {
        "asks": _asks(path, said),
        "recurrence": path["profile"]["recurrence"],
        "horizon": path["profile"]["horizon"],
    }
    calls.append(ToolCall("need_sim_shape", "shape_need", shaped))
    return calls


def turn(
    messages: list[dict[str, Any]], *, arabic: bool = False, offered: set[Any] | None = None
) -> tuple[str, list[ToolCall]] | None:
    """Her words and calls for a need's completion, or None for a sentence no kept path or plain ask
    tells (the ordinary echo answers it). Only the tools `offered` are called: in a reply in threads her
    run puts nothing and shows nothing (ADR NEXT-e)."""
    said = [str(m.get("content") or "") for m in messages if m.get("role") == "user"]
    if not said:
        return None
    after_calls = messages[-1].get("role") == "tool"
    if plain := PLAIN.get(said[-1].strip()):
        return plain, []
    path = _path(said[0])
    if path is None:
        return None
    words = _SAID_AR if arabic else _SAID
    if after_calls:
        which = "first" if len(said) == 1 else "again"
        return words[which].format(title=path["title"]), []
    calls = _calls(path, said, words)
    return "", [c for c in calls if offered is None or c.name in offered]
