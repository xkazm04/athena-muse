"""`begin`: she offers to begin something new, a one-off page or a project. It shows a button only."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.browser.actions import Dispatched
from athena.contracts import BEGIN_TEXT_MAX

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAMES: frozenset[str] = frozenset({"begin"})

TOOL: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "begin",
        "description": "Offer the person a button that opens something new: a page (answered once, then "
        "forgotten unless they keep it) or a project (kept, with its own memory and work). Offer it when "
        "what they want deserves a place of its own, not for every question, and answer the question first. "
        "Nothing opens until they press it, so never say it was started. A second offer in a turn replaces "
        "the first.",
        "parameters": {
            "type": "object",
            "properties": {
                "what": {"type": "string", "enum": ["page", "project"], "description": "What it opens"},
                "text": {
                    "type": "string",
                    "description": "What it starts from: what the person wants, in one or two sentences "
                    f"they could have written, at most {BEGIN_TEXT_MAX} characters",
                },
            },
            "required": ["what", "text"],
        },
    },
}


def offered(daemon: Daemon) -> list[dict[str, Any]]:
    return [TOOL]


def act(daemon: Daemon, args: dict[str, Any], source: Source) -> Dispatched:
    """Answers with one `begin` event among its events."""
    what, text = args.get("what"), args.get("text")
    if what not in ("page", "project"):
        return Dispatched("Say what it opens: page or project. No button is shown.", refused=True)
    text = " ".join(text.split()) if isinstance(text, str) else ""
    if not 1 <= len(text) <= BEGIN_TEXT_MAX:
        return Dispatched(
            f"Say what it starts from in 1 to {BEGIN_TEXT_MAX} characters. No button is shown.", refused=True
        )
    return Dispatched(
        f"A button that opens this {what} stands under your reply. Nothing has started: it opens only if "
        "they press it.",
        [{"type": "begin", "what": what, "text": text}],
    )
