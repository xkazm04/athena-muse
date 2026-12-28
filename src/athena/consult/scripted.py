"""A seat on the simulated engine: no model, the same answer to the same question every time, and every reason
marked simulated. GPT and Muse agree on every other question, Claude has one of its own to offer, so that
each way it can look is seen without a call."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from typing import Any

from athena.contracts import KeyProvider
from athena.engine import TextDelta, ToolCall, Usage
from athena.engine.scripted import ScriptedEngine
from athena.language import asks_arabic

_ANSWER = re.compile(r"^- ([^\s:]+): (.+)$", re.M)
WORDS = {
    "why": "(Simulated) It is the smallest step that still tells you something.",
    "warning": "(Simulated) It takes longer than it looks.",
    "better": "(Simulated) Start with one week, then decide",
}
WORDS_AR = {
    "why": "(محاكاة) إنها أصغر خطوة تخبرك بشيء مفيد.",
    "warning": "(محاكاة) قد تستغرق وقتًا أطول مما تبدو.",
    "better": "(محاكاة) ابدأ بأسبوع واحد ثم قرّر",
}


class SeatEngine(ScriptedEngine):
    def __init__(self, maker: KeyProvider) -> None:
        self.maker = maker

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        system, asked = str(messages[0]["content"]), str(messages[-1]["content"])
        listed = asked.split("\n\nAlready decided:", 1)[0].split("Answers (id: answer):", 1)[-1]
        ids = [m.group(1) for m in _ANSWER.finditer(listed)]
        apart = len(asked.split("\n", 2)[1]) % 2  # by the question's own words: some agree, some differ
        n = {"openai": 1, "meta": 1 + apart, "anthropic": 0}[self.maker]
        words = WORDS_AR if asks_arabic(system) else WORDS
        out = {"pick": ids[n % len(ids)] if ids else "none", "why": words["why"]}
        if self.maker == "meta":
            out["warning"] = words["warning"]
        if self.maker == "anthropic":
            out["better"] = words["better"]
        yield TextDelta(json.dumps(out, ensure_ascii=False))
        yield Usage(input_tokens=len(asked.split()), output_tokens=len(words["why"].split()))
