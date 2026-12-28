"""What a turn outside any project has beside an ordinary one, in one place for `turn.py`.

A turn is a talk when the person asked it in core: no project, no need, no stage, no connected
app. `talking` holds what the turn learns about itself while it runs; `frame` and `tools` are what her
instructions and her tools gain; `through` takes the marker that says what the exchange is about out of her
words as they stream; `ended` stamps both turns with it and answers how the exchange is remembered."""

from __future__ import annotations

from collections.abc import Generator
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from athena.contracts import Focus
from athena.partner import balance, begin, focus, handover, looks, marker, sight, voice
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.browser.actions import Dispatched
    from athena.memory import Source

NAMES: frozenset[str] = looks.NAMES | handover.NAMES | begin.NAMES


@dataclass
class Talk:
    """One turn's: what the talk was about before it, and what she says this exchange is about."""

    before: Focus | None
    marker: marker.Marker = field(default_factory=marker.Marker)
    #: Set once her marker was read and named something there is; None: she was not sure.
    now: Focus | None = None
    #: Her marker was looked up: the first one she wrote stands, whatever it named.
    read: bool = False


def begun(daemon: Daemon) -> Talk:
    return Talk(before=focus.current(daemon))


def history(daemon: Daemon) -> tuple[int, int]:
    """How many of the talk's last turns her history holds, and in how many characters."""
    params = Params(daemon.settings)
    return int(params.number("partner_history_turns")), int(params.number("partner_history_chars"))


def frame(daemon: Daemon, talk: Talk, text: str = "") -> str:
    """Her instructions' part for this conversation: how she talks here and says what it is about, the
    projects as far as this talk needs them, the day so far, and a plain fact about its length."""
    parts = (
        voice.section(daemon, talk.before),
        sight.section(daemon, talk.before),
        sight.standing_named(daemon, talk.before, text),
        focus.earlier_today(daemon),
        balance.section(daemon),
    )
    return "\n\n".join(p for p in parts if p)


def tools(daemon: Daemon) -> list[dict[str, Any]]:
    return [*looks.offered(daemon), *handover.offered(daemon), *begin.offered(daemon)]


def act(daemon: Daemon, name: str, args: dict[str, Any], source: Source) -> Dispatched:
    """One of `NAMES`, from a round or through her turn's lease."""
    if name in looks.NAMES:
        return looks.act(daemon, name, args, source)
    if name in handover.NAMES:
        return handover.act(daemon, args, source)
    return begin.act(daemon, args, source)


def through[R](
    daemon: Daemon, talk: Talk, stream: Generator[dict[str, Any], None, R]
) -> Generator[dict[str, Any], None, R]:
    """Her turn's events with the marker taken out of her words, and one `focus` event before the first
    of them once it named something there is."""
    try:
        while True:
            try:
                event = next(stream)
            except StopIteration as stop:
                if rest := talk.marker.end():
                    yield {"type": "text", "delta": rest}
                yield from _said(daemon, talk)
                return stop.value  # type: ignore[no-any-return]
            if event.get("type") != "text":
                if rest := talk.marker.end():
                    yield {"type": "text", "delta": rest}
                yield from _said(daemon, talk)
                yield event
                continue
            shown = talk.marker.feed(str(event.get("delta", "")))
            yield from _said(daemon, talk)
            if shown:
                yield {**event, "delta": shown}
    finally:
        stream.close()


def _said(daemon: Daemon, talk: Talk) -> Generator[dict[str, Any]]:
    """The `focus` event, once: the first marker she wrote stands for the turn."""
    if talk.read or not talk.marker.words:
        return
    talk.read = True
    talk.now = marker.resolve(daemon, talk.marker.words)
    if talk.now is not None:
        yield {"type": "focus", "focus": talk.now}


def ended(daemon: Daemon, talk: Talk, asked_id: str, reply_id: str) -> str | None:
    """Both turns say what they were about. Answers the project whose recall may find the exchange, or
    None: it stays between her and the person."""
    return focus.stamp(daemon, asked_id, reply_id, talk.now)
