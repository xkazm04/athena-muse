"""Both arms in one form: headings, lines, points and rows of words, no maker's name, nothing that says which
is which. A page comes as blocks already (`paper.mjs`); a chat's answer is Markdown and is read into blocks
here."""

from __future__ import annotations

import re
from typing import Any

Block = dict[str, Any]

_NAMES = re.compile(r"\b(?:Athena|Claude(?: Code)?|ChatGPT|Codex|OpenAI|Anthropic|Gemini|Copilot)\b")
_LABEL = re.compile(r"\((?:Simulated|simulated)[^)]*\)\s*")
_MARKS = re.compile(r"(\*\*|__|`)")
_LINK = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_SPOKEN = re.compile(r"<[a-z_-]+>|</[a-z_-]+>")


def _bare(text: str) -> str:
    text = _LINK.sub(r"\1", _MARKS.sub("", _SPOKEN.sub("", _LABEL.sub("", text))))
    text = re.sub(r"(?<!\w)[*_](\S[^*_]*)[*_](?!\w)", r"\1", text)
    return " ".join(_NAMES.sub("the assistant", text).split())


def from_markdown(text: str) -> list[Block]:
    out: list[Block] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or re.fullmatch(r"[-*_ ]{3,}|\|?[\s:|-]+\|?|```\w*", line):
            continue
        if line.startswith("|"):
            block: Block = {"k": "row", "cells": [_bare(c) for c in line.strip("|").split("|")]}
        elif m := re.match(r"#{1,6}\s+(.*)", line):
            block = {"k": "h", "t": _bare(m.group(1))}
        elif m := re.match(r"(?:[-*+]|(\d+)[.)])\s+(.*)", line):
            words = _bare(re.sub(r"^\[[ xX]\]\s*", "", m.group(2)))
            block = {"k": "li", "t": f"{m.group(1)}. {words}" if m.group(1) else words}
        elif re.fullmatch(r"\*\*[^*]+\*\*:?", line):
            block = {"k": "h", "t": _bare(line)}
        else:
            block = {"k": "p", "t": _bare(line.lstrip("> "))}
        if block.get("t") or any(block.get("cells", [])):
            out.append(block)
    return out


def blocks(day: dict[str, Any]) -> list[Block]:
    """What one person has at the end of one day: her page and then her answer, or the chat's answer alone."""
    page = [{**b, "t": _bare(b["t"])} for b in day.get("page", [])]
    return [b for b in page if b["t"]] + from_markdown(day.get("answer", ""))


def text(found: list[Block]) -> str:
    """The paper in words, for the checks and for the judge."""
    lines = []
    for b in found:
        words = " | ".join(b["cells"]) if b["k"] == "row" else b["t"]
        lines.append({"h": f"\n{words}", "li": f"- {words}"}.get(b["k"], words))
    return "\n".join(lines).strip()
