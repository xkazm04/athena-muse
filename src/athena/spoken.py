"""Her spoken line (voicelines): what she says aloud beside what she writes, once speaking is on.

Her text follows the writing tone (`manner.instructions`); what she says aloud follows the talking tone
(`tone.voice_of`): her own line for the ear, shorter and more direct than her text. While speaking is on,
one section of a chat turn's instructions asks for it after her reply, between OPEN and CLOSE, worded by
the tone's `detail` and `delivery`. Speaking off adds nothing, so her instructions are exactly what they
were. Only a chat turn the person asked asks for one: a stage's or a chore's turn writes for its own
frame, and a connected app reads her words, never hears them.

The turn takes the line out of her words as they stream (`Split`), so it is never shown or kept as text,
and sends it once as a `spoken` event before `done`. Without one, the window reads her text as before.

What is never in a spoken line, whatever the model wrote (`clean`): a draft or a quoted message, code, an
address, anything shaped like a key or a token. A sentence holding one is dropped whole, so the voice
never says half of it; her text on screen keeps it.
"""

from __future__ import annotations

import re
from collections.abc import Generator
from typing import TYPE_CHECKING, Any, cast

from athena.contracts import SPOKEN_MAX, TalkDelivery, TalkDetail, TalkingTone

if TYPE_CHECKING:
    from athena.settings import Settings

HEADING = "## Said aloud"
OPEN = "<spoken>"
CLOSE = "</spoken>"

#: How much she says aloud, by the talking tone's `detail`.
DETAIL: dict[TalkDetail, str] = {
    "gist": "Say only the gist, in one short sentence.",
    "short": "Say it in one to three short sentences: the answer first, then what matters most.",
    "full": "Say everything in your reply that matters, in short spoken sentences.",
}
#: How she says it, by the talking tone's `delivery`.
DELIVERY: dict[TalkDelivery, str] = {
    "plain": "Say it plainly: no greeting, no filler, no softening.",
    "friendly": "Say it in a friendly, easy way, as to a colleague.",
    "warm": "Say it warmly, as someone who cares how the work goes, without flattery.",
}
ASK = (
    f"The person hears you as well as reads you. After your reply, write what you say aloud between {OPEN} "
    f"and {CLOSE}: your own line for the ear, not a copy of your reply."
)
EAR = (
    "Make it shorter and more direct than your reply, in plain spoken words: no lists, headings, symbols, "
    "brackets or markdown; numbers, dates and money as a person says them."
)
NEVER = (
    "Never put a draft, a quoted message, code, a web or email address, or anything like a key or a token in "
    "it: say that it is on screen instead."
)
KEEP = "Write your reply as you would without it; the line comes once, at the very end."


def lines(talking: TalkingTone) -> str | None:
    """The section asking for her spoken line, worded by the talking tone; None while speaking is off."""
    if talking["mode"] == "text":
        return None
    said = (ASK, DETAIL[talking["detail"]], DELIVERY[talking["delivery"]], EAR, NEVER, KEEP)
    return HEADING + "\n" + "\n".join(f"- {line}" for line in said)


def section(settings: Settings) -> str | None:
    """The section for a chat turn now, from the talking tone as the voice holds it (ADR 0096)."""
    from athena.tone import voice_of  # read when asked: the scripted engine imports this module

    return lines(voice_of(settings)[0])


def asked(system: str) -> TalkDetail | None:
    """The detail a frame asks a spoken line in, or None when it asks for none: what the scripted engine
    reads, the way a model would."""
    if HEADING not in system:
        return None
    for detail, line in DETAIL.items():
        if line in system:
            return detail
    return "short"


# --- out of her words, as they stream -----------------------------------------------------------------

_BLOCK = re.compile(re.escape(OPEN) + r".*?(?:" + re.escape(CLOSE) + r"|\Z)", re.S | re.I)


def without(reply: str) -> str:
    """Her reply with every spoken block taken out: what is kept as her words."""
    return _BLOCK.sub("", reply).strip()


def _partial(buf: str, tag: str) -> int:
    """How many characters at the end of `buf` could begin `tag`."""
    low = buf.lower()
    for k in range(min(len(tag) - 1, len(buf)), 0, -1):
        if low.endswith(tag[:k]):
            return k
    return 0


class Split:
    """Her words as they stream, with the spoken block taken out. `feed` answers what may show now; a part
    that could still begin the block waits for the next delta. The last block she wrote is `line`."""

    def __init__(self) -> None:
        self.inside = False
        self.held = ""
        self.block: list[str] = []
        self.line = ""

    def feed(self, delta: str) -> str:
        buf, self.held, out = self.held + delta, "", []
        while buf:
            if not self.inside:
                at = buf.lower().find(OPEN)
                if at >= 0:
                    out.append(buf[:at])
                    buf, self.inside, self.block = buf[at + len(OPEN) :], True, []
                    continue
                k = _partial(buf, OPEN)
                out.append(buf[: len(buf) - k])
                self.held = buf[len(buf) - k :]
                break
            at = buf.lower().find(CLOSE)
            if at >= 0:
                self.block.append(buf[:at])
                self._close()
                buf = buf[at + len(CLOSE) :]
                continue
            k = _partial(buf, CLOSE)
            self.block.append(buf[: len(buf) - k])
            self.held = buf[len(buf) - k :]
            break
        return "".join(out)

    def _close(self) -> None:
        said = "".join(self.block).strip()
        if said:
            self.line = said
        self.inside, self.block = False, []

    def end(self) -> str:
        """Her words are over for now (a tool runs, or the reply ended): what was held shows, and a block
        left open is her line."""
        held, self.held = self.held, ""
        if self.inside:
            self.block.append(held)
            self._close()
            return ""
        return held


def through[R](
    stream: Generator[dict[str, Any], None, R], split: Split
) -> Generator[dict[str, Any], None, R]:
    """Passes a turn's events through, with her spoken block taken out of her words, and answers what the
    stream returned. A text event with nothing left to show is not sent."""
    try:
        while True:
            try:
                event = next(stream)
            except StopIteration as stop:
                if rest := split.end():
                    yield {"type": "text", "delta": rest}
                return cast("R", stop.value)
            if event.get("type") == "text":
                if shown := split.feed(str(event.get("delta", ""))):
                    yield {**event, "delta": shown}
                continue
            if rest := split.end():
                yield {"type": "text", "delta": rest}
            yield event
    finally:
        stream.close()


# --- what never goes in it ------------------------------------------------------------------------------

#: Whole blocks: a fenced block, a quoted line (`>`).
_FENCE = re.compile(r"```.*?(?:```|\Z)", re.S)
_QUOTED_LINE = re.compile(r"^[ \t]*>.*$", re.M)
#: Within a sentence, as the window's readout holds them back (`readout.ts`), with a shorter quotation: a
#: spoken line has no room for anyone else's words, so a quotation of a few words is held back too.
_HELD = (
    re.compile(r"`[^`\n]*`"),
    re.compile(r"\bhttps?://\S+|\bwww\.\S+|\b[\w.+-]+@[\w-]+\.[\w.-]+\b", re.I),
    re.compile(
        r"\b(?:sk|pk|rk)-[\w-]{8,}|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{8,}|\bgithub_pat_\w{8,}"
        r"|\bxox[abprs]-[\w-]{8,}|\bAKIA[0-9A-Z]{12,}|\bAIza[\w-]{20,}|\beyJ[\w-]{10,}\.[\w-]+(?:\.[\w-]*)?"
    ),
    # a long run of letters and digits with no space: a key, a hash, an id
    re.compile(r"(?<![\w/+=-])(?=[\w/+=-]*\d)(?=[\w/+=-]*[A-Za-z])[\w/+=-]{24,}(?![\w/+=-])"),
)
_QUOTE = re.compile(r"[“\"«„][^”\"»“\n]{24,}[”\"»“]")
#: What stands where something was held back, so the sentence around it is dropped whole.
_MARK = "\x00"
#: A sentence ends at a stop, a question or an exclamation before a space, or at a new line.
_ENDS = re.compile("[.!?\u2026]+[\"')\\]\u201d\u2019]*(?=\\s|\\Z)|\n+")


def sentences(text: str) -> list[str]:
    """The sentences of `text`, each on one line."""
    out: list[str] = []
    start = 0
    for m in _ENDS.finditer(text):
        if said := " ".join(text[start : m.end()].split()):
            out.append(said)
        start = m.end()
    if rest := " ".join(text[start:].split()):
        out.append(rest)
    return out


def clean(line: str) -> str:
    """Her spoken line as it may be heard: a sentence holding a draft, a quote, code, an address or a key
    dropped whole, markdown flattened, and at most SPOKEN_MAX characters, ended at a sentence."""
    text = _QUOTED_LINE.sub(_MARK, _FENCE.sub(_MARK, line))
    # a quotation that ended its sentence still ends it, so only that sentence goes
    text = _QUOTE.sub(lambda m: _MARK + (m.group(0)[-2] if m.group(0)[-2] in ".!?…" else ""), text)
    for pattern in _HELD:
        text = pattern.sub(_MARK, text)
    text = re.sub(r"(\*\*|__)(.+?)\1", r"\2", text)
    text = re.sub(r"^[ \t]*(?:#{1,6}|[-*•]|\d+[.)])[ \t]+", "", text, flags=re.M)
    said = sentences(text)
    kept: list[str] = []
    for i, sentence in enumerate(said):
        # a sentence held back goes, and so does the one that introduces it ("Here is the draft:")
        if _MARK in sentence or (sentence.endswith(":") and i + 1 < len(said) and _MARK in said[i + 1]):
            continue
        if len(" ".join([*kept, sentence])) > SPOKEN_MAX:
            break
        kept.append(sentence)
    return " ".join(kept)
