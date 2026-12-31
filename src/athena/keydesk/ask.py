"""`ask_for_key`, the one thing Athena can do about a key (ADR 0223): it opens the masked field in the main
window and answers that the field is shown. She cannot read, count, change or remove a key.

A field that asks for a key is what a thief would build, so nobody else may open it. It is offered to a turn
of hers that the person asked, never to an app, an outside agent or a host, and a turn that read something
from outside is refused, with no card to sign: the page she read may be who asks. She words nothing in the
field; it says in Athena's fixed words whose key it is for, where it is kept and which host it is sent to.

What came of it she reads in her next turns there (`frame`): it works, it could not be checked, or none
came."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Final, Literal

from athena import taint
from athena.browser.actions import Dispatched
from athena.codes import said
from athena.contracts import KeyKind, tool_event
from athena.engine import PROVIDER_NAMES
from athena.errors import ApiError
from athena.keydesk.desk import KINDS, How, KeyDesk, named
from athena.keys import DRAWERS, PROVIDERS

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAME: Final[Literal["ask_for_key"]] = "ask_for_key"
NAMES: frozenset[str] = frozenset({NAME})
#: What the person can always do by themselves.
THEMSELVES = "Tell the person that they can type /key-add in the question box."
TOOL: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": NAME,
        "description": "Open a masked field in which the person gives Athena a key of Meta, Anthropic, "
        "OpenAI or Leonardo. Use it when they want to add or change one. Never ask them to write a key in "
        "the talk. The key goes past you: you see that the field is shown, and in a later turn "
        "whether a key came and works.",
        "parameters": {
            "type": "object",
            "properties": {
                "provider": {"type": "string", "enum": [*PROVIDERS, *DRAWERS], "description": "Whose key"},
                "kind": {
                    "type": "string",
                    "enum": list(KINDS),
                    "description": "model: Athena thinks on it. admin: it reads what the whole organisation "
                    "spent (Anthropic and OpenAI only). drawing: pictures are drawn on it "
                    "(Leonardo only)",
                },
            },
            "required": ["provider", "kind"],
        },
    },
}


def offered() -> list[dict[str, Any]]:
    return [TOOL]


def act(daemon: Daemon, space_id: str, args: dict[str, Any], source: Source) -> Dispatched:
    try:
        ref = named(args.get("kind"), args.get("provider"))
    except ApiError as e:
        return Dispatched(f"No field was opened: {e.reason}", refused=True)
    if (read := taint.read_by(source)) is not None:
        return Dispatched(
            f"No field was opened: {taint.why(read)}, and words from outside may not ask for a key. "
            f"{THEMSELVES}",
            refused=True,
        )
    if not daemon.events.heard():
        return Dispatched(f"No field was opened: no window is there. {THEMSELVES}", refused=True)
    daemon.keydesk.show(daemon, ref, space_id)
    line = said(
        _SHOWN[ref["kind"]],
        provider=PROVIDER_NAMES[ref["provider"]],
    )
    return Dispatched(
        "The field is shown. Say so in a few words and end your answer; you are told later what came of it.",
        [tool_event(NAME, line.text)],
    )


_SHOWN: dict[KeyKind, str] = {
    "model": "keys.shown",
    "admin": "keys.shown.admin",
    "drawing": "keys.shown.drawing",
}
_CAME: dict[How, str] = {
    "works": "saved, and it works",
    "unchecked": "saved, but it could not be checked",
    "refused": "the provider refused the one they gave, and none was saved",
    "closed": "the person closed the field without a key",
}


def frame(desk: KeyDesk, space_id: str, since: str) -> str:
    """The section of her instructions; "" when no field she opened here was answered since `since`."""
    lines = [
        f"- {PROVIDER_NAMES[t.ref['provider']]}, {t.ref['kind']} key: {_CAME[t.how]}"
        for t in desk.told(space_id, since)
    ]
    return "\n".join(["## The key you asked for", *lines]) if lines else ""
