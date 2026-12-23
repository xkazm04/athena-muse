"""The scripted engine's calls in a reply in threads (ADR NEXT-e): for the golden paths played on Sonnet
(23 Dec 2026), the outline and each part's lines as Sonnet answered them, every line labelled simulated;
for a plain ask, an outline of no parts. Any other words are answered in one run, as before.

The plays are kept in `threads_played.json`, as captured: the outline call's answer and each part's
answer by its title, and for a path whose ask was answered the redrawn outline too."""

from __future__ import annotations

import functools
import json
import re
from pathlib import Path
from typing import Any

from athena.buildup import golden
from athena.needs import scripted as need_scripted

PLAYED = Path(__file__).with_name("threads_played.json")
LABEL = "(Simulated) "
LABEL_AR = "(محاكاة) "
_FILL = re.compile(r"Fill the (\w+) “(.+)” now\.")
_PERSON = "Person: "
_ANSWERED = "## They just answered"


@functools.cache
def played() -> dict[str, dict[str, Any]]:
    return dict(json.loads(PLAYED.read_text(encoding="utf-8")))


def plays(sentence: str) -> bool:
    """Whether a need begun with these words is answered in threads: a captured path, or a plain ask."""
    return sentence.strip() in need_scripted.PLAIN or _play(sentence) is not None


def _play(sentence: str) -> dict[str, Any] | None:
    path = golden.find(sentence)
    return played().get(path["id"]) if path is not None else None


def _first(asked: str) -> str:
    """The person's first words in the conversation a thread's call reads."""
    for line in asked.splitlines():
        if line.startswith(_PERSON):
            return line[len(_PERSON) :]
    return ""


def answer(system: str, asked: str, *, arabic: bool = False) -> str | None:
    """A thread's answer, as Sonnet gave it, labelled; None when it is not a thread's call or no play
    holds these words."""
    from athena.needs import threads  # imported here: the threads run on this engine

    label = LABEL_AR if arabic else LABEL
    first = _first(asked)
    if system.startswith(threads.OUTLINE_FRAME[:40]):
        if first.strip() in need_scripted.PLAIN:
            return json.dumps({"slots": []})
        play = _play(first)
        if play is None:
            return None
        raw = play["redraw"] if _ANSWERED in asked and "redraw" in play else play["outline"]
        return json.dumps(_labelled_outline(json.loads(raw), label), ensure_ascii=False)
    found = _FILL.search(asked)
    if system.startswith(threads.BUILD_FRAME[:40]) and found is not None:
        play = _play(first)
        part = (play or {}).get("parts", {}).get(found.group(2))
        if part is None:
            return None
        return json.dumps(_labelled_lines(json.loads(part), label), ensure_ascii=False)
    return None


def _labelled_outline(outline: dict[str, Any], label: str) -> dict[str, Any]:
    look = outline.get("character")
    if isinstance(look, dict) and isinstance(look.get("why"), str):
        outline["character"] = {**look, "why": label + look["why"]}
    return outline


def _labelled_lines(lines: dict[str, Any], label: str) -> dict[str, Any]:
    """Each line's words begun with the label: a checklist's items, a timeline's steps, a table's first
    cell."""
    for key in ("items", "steps"):
        for line in lines.get(key) or []:
            if isinstance(line, dict) and isinstance(line.get("text"), str):
                line["text"] = label + line["text"]
    for row in lines.get("rows") or []:
        if isinstance(row, list) and row and isinstance(row[0], str):
            row[0] = label + row[0]
    return lines
