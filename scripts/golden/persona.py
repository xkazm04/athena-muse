"""Who answers the build-up in a golden walk.

`ScriptedPersona` is the default: no model, no network, a fixed policy (cases.way) that presses every way
out of the question card across the 50 paths, signs every signature, changes nothing after the workspace
is built, and leaves "Did Athena understand what you need?" unanswered (null, never a number).

`ModelPersona` is the later real-engine run's: a small model plays the path's persona, from its request
and the persona line, through the `claude` CLI on the person's own plan (one `-p` call per decision, no
tools, no session kept, run from a temp folder so no project instructions load), as
scripts/parity/persona.py does. It answers with one JSON object per step; an unreadable reply is asked
once more, then the scripted policy stands in and the step records `fallback`. Untried in this session:
`--self-test` checks its JSON parsing without the network.

    python scripts/golden/persona.py --self-test
"""

# ruff: noqa: E501 (page scripts, prompts and report lines read better whole)

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cases import Case, own_words, way

MODEL = "haiku"
TIMEOUT_S = 120
STRIPPED_KEYS = ("ANTHROPIC_API_KEY", "META_API_KEY", "OPENAI_API_KEY")

SYSTEM = (
    "You play a person using a desktop app called Athena to set up a project from one sentence. You are "
    "given who you are and what you asked for. Stay in character. Never mention being an AI or a test. "
    "Reply with exactly one JSON object and nothing else."
)


@dataclass
class Step:
    """What the persona does on one question card."""

    way: str  # cases.WAYS
    values: list[str] = field(default_factory=list)  # "pick": the option values
    words: str | None = None  # "own": what it types
    fallback: bool = False
    raw: str = ""


@dataclass
class Review:
    """The persona's look at the built workspace: whether Athena understood (1-5, null when not asked),
    the answers it would change now that it sees the workspace, and a note."""

    understood: int | None = None
    change: list[str] = field(default_factory=list)
    note: str | None = None
    fallback: bool = False


class ScriptedPersona:
    name = "scripted"

    def __init__(self, case: Case) -> None:
        self.case = case
        self.by_id = {q["id"]: q for q in case.questions}

    def answer(self, q: dict[str, Any], i: int) -> Step:
        """q is the daemon's question (contract shape); i its 1-based place among the cards shown."""
        w = way(self.case.n, i)
        if w == "own":
            golden = self.by_id.get(q["id"])
            words = own_words(golden) if golden else None
            if words is None:
                return Step("pick", list(q["suggest"]))
            return Step("own", words=words)
        if w == "pick":
            return Step("pick", list(q["suggest"]))
        return Step(w)

    def sign_access(self, signature: dict[str, Any]) -> str:
        return "sign"

    def review(self, use_text: str) -> Review:
        return Review()

    def develop(self, suggest: str) -> str:
        return suggest


def _json_in(text: str) -> dict[str, Any] | None:
    text = text.strip()
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        return None
    try:
        value = json.loads(m.group(0))
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


def _call(prompt: str, model: str) -> str:
    exe = shutil.which("claude")
    if not exe:
        raise RuntimeError("the claude CLI is not on PATH")
    env = {k: v for k, v in os.environ.items() if k not in STRIPPED_KEYS}
    args = [exe, "-p", "--model", model, "--output-format", "json", "--tools", ""]
    args += ["--no-session-persistence", "--system-prompt", SYSTEM]
    done = subprocess.run(
        args,
        input=prompt,
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=env,
        cwd=tempfile.gettempdir(),
        timeout=TIMEOUT_S,
    )
    outer = _json_in(done.stdout) or {}
    if outer.get("is_error") or "result" not in outer:
        raise RuntimeError(f"persona call failed: {(done.stdout or done.stderr)[:300]}")
    return str(outer["result"])


def parse_step(value: dict[str, Any], q: dict[str, Any]) -> Step | None:
    """{"way": "pick"|"own"|"assume"|"decide"|"rest", "pick": [option numbers], "words": str}."""
    w = value.get("way")
    if w not in ("pick", "own", "assume", "decide", "rest"):
        return None
    if w == "own":
        words = value.get("words")
        return Step("own", words=words.strip()) if isinstance(words, str) and words.strip() else None
    if w != "pick":
        return Step(w)
    picks = value.get("pick")
    if isinstance(picks, int):
        picks = [picks]
    if not isinstance(picks, list) or not picks:
        return None
    options = q["options"]
    values = []
    for n in picks:
        if not isinstance(n, int) or not 1 <= n <= len(options) or "locked" in options[n - 1]:
            return None
        values.append(options[n - 1]["value"])
    if q["kind"] != "multi" and len(values) != 1:
        return None
    return Step("pick", values)


def parse_review(value: dict[str, Any], question_ids: list[str]) -> Review | None:
    u = value.get("understood")
    if not isinstance(u, int) or not 1 <= u <= 5:
        return None
    change = [c for c in value.get("change", []) if isinstance(c, str) and c in question_ids]
    note = value.get("note") if isinstance(value.get("note"), str) else None
    return Review(understood=u, change=change, note=note)


class ModelPersona(ScriptedPersona):
    """The path's persona played by a model; the scripted policy stands in when a reply is unreadable."""

    name = "model"

    def __init__(self, case: Case, model: str = MODEL) -> None:
        super().__init__(case)
        self.model = model
        self.said: list[str] = []
        self.fallbacks = 0

    def _card(self) -> str:
        return f"WHO YOU ARE: {self.case.persona}\nWHAT YOU TYPED: {self.case.request}\n" + (
            "WHAT YOU SAID SO FAR:\n" + "\n".join(self.said) + "\n" if self.said else ""
        )

    def _ask(self, prompt: str) -> tuple[dict[str, Any] | None, str]:
        raw = ""
        for attempt in range(2):
            try:
                raw = _call(
                    prompt if attempt == 0 else prompt + "\nYour last reply was not valid. JSON only.",
                    self.model,
                )
            except (RuntimeError, subprocess.TimeoutExpired) as e:
                raw = f"<error: {e}>"
                continue
            value = _json_in(raw)
            if value is not None:
                return value, raw
        return None, raw

    def answer(self, q: dict[str, Any], i: int) -> Step:
        lines = [
            f"{n}. {o['label']}" + (f" [locked: {o['locked']}]" if "locked" in o else "")
            for n, o in enumerate(q["options"], 1)
        ]
        suggest = ", ".join(o["label"] for o in q["options"] if o["value"] in q["suggest"])
        prompt = (
            self._card()
            + f"\nATHENA ASKS: {q['ask']}\nWHY SHE ASKS: {q['why']}\nOPTIONS:\n"
            + "\n".join(lines)
            + f"\nSHE SUGGESTS: {suggest} because {q['because']}\n"
            + ("You may choose several. " if q["kind"] == "multi" else "Choose one. ")
            + 'Answer as {"way": "pick", "pick": [numbers]} or {"way": "own", "words": "..."} in your own words, '
            '{"way": "decide"} to let her decide, {"way": "assume"} if you are not sure yet, or {"way": "rest"} '
            "to let her decide every question left."
        )
        value, raw = self._ask(prompt)
        step = parse_step(value, q) if value else None
        if step is None:
            self.fallbacks += 1
            step = super().answer(q, i)
            step.fallback = True
        step.raw = raw
        self.said.append(f"- {q['ask']} -> {step.way} {step.values or step.words or ''}")
        return step

    def sign_access(self, signature: dict[str, Any]) -> str:
        grants = ", ".join(g["label"] for g in signature.get("grants", []))
        prompt = (
            self._card()
            + f"\nATHENA ASKS YOU TO SIGN read-only access to: {grants or 'nothing'}.\n"
            + "Checks: "
            + "; ".join(signature.get("checks", []))
            + "\n"
            + 'Answer {"sign": true} or {"sign": false, "why": "..."}.'
        )
        value, _ = self._ask(prompt)
        if not value or not isinstance(value.get("sign"), bool):
            self.fallbacks += 1
            return "sign"
        return "sign" if value["sign"] else "decline"

    def review(self, use_text: str) -> Review:
        ids = [q["id"] for q in self.case.questions]
        prompt = (
            self._card()
            + "\nTHE WORKSPACE ATHENA BUILT SHOWS:\n"
            + use_text[:4000]
            + "\nDid Athena understand what you need? Answer "
            + '{"understood": 1-5, "change": [question ids you would answer differently now], "note": "..."}. '
            + "Question ids: "
            + ", ".join(ids)
        )
        value, _ = self._ask(prompt)
        review = parse_review(value, ids) if value else None
        if review is None:
            self.fallbacks += 1
            return Review(fallback=True)
        return review


def self_test() -> None:
    q = {
        "kind": "choice",
        "options": [{"value": "a", "label": "A"}, {"value": "b", "label": "B", "locked": "no"}],
    }
    assert parse_step({"way": "pick", "pick": [1]}, q) == Step("pick", ["a"])
    assert parse_step({"way": "pick", "pick": [2]}, q) is None  # locked
    assert parse_step({"way": "pick", "pick": [1, 1]}, q) is None  # one for a choice
    assert parse_step({"way": "own", "words": " mine "}, q) == Step("own", words="mine")
    assert parse_step({"way": "decide"}, q) == Step("decide")
    assert parse_step({"way": "shrug"}, q) is None
    assert parse_review({"understood": 4, "change": ["x", "nope"]}, ["x"]) == Review(4, ["x"], None)
    assert parse_review({"understood": 9}, ["x"]) is None
    assert _json_in('noise {"way": "rest"} noise') == {"way": "rest"}
    print("persona self-test: ok")


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        self_test()
    else:
        print(__doc__)
