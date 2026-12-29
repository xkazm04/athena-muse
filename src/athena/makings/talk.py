"""What the person says in their own words (ADR 0192): one model call reads it, and what it found is taken
into the making as it stands by then. One may go on talking while she draws, and press an option while she
reads: what the person did later wins over what was read out of their earlier words."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import replace
from typing import TYPE_CHECKING, Any

from athena.codes import Said, said
from athena.engine import EngineError
from athena.makings import calls, prompts, reading, rounds, session, state, view
from athena.makings.desk import Work
from athena.makings.reading import Heard
from athena.makings.store import Kept
from athena.recipes.format import NEVER_BOTH, against

if TYPE_CHECKING:
    from athena.app import Daemon


def say(daemon: Daemon, space_id: str, value: Any) -> None:
    """Answers at once; she reads it beside."""
    words = session.words_of(value)
    with (
        session.handing(daemon, space_id) as begun,
        session.step(daemon, space_id, "say", words=words) as (kept, n, _),
    ):
        work = Work("talk", n)
        begun.append((work, lambda: _read(daemon, space_id, work, words)))
        session.begin(daemon, space_id, kept, work)
        session.line(kept, "you", words, n)


def _read(daemon: Daemon, space_id: str, work: Work, words: str) -> None:
    _, kept = session.stand(daemon, space_id)
    offers, shown = dict(state.offers(kept)), state.newest(kept)
    messages = prompts.talk(_told(daemon, kept, shown), words)
    try:
        heard = calls.read(
            daemon,
            space_id,
            work,
            "making-talk",
            messages,
            lambda answer: reading.talk(answer, offers, len(shown)),
        )
    except EngineError as e:
        session.fail(daemon, space_id, work, session.of_engine(e))
        return
    if heard is None:
        session.fail(daemon, space_id, work, said("makings.trouble.unread"))
        return
    if heard.begins:
        heard = _said_only(heard, shown[heard.begins - 1]["chosen"], kept["chosen"])
    _taken(daemon, space_id, work, words, heard, kept, shown)


def _told(daemon: Daemon, kept: Kept, shown: list[dict[str, Any]]) -> dict[str, Any]:
    """What the call is told of this making."""
    hers = kept.get("kept", {}).get("picture_id")
    pictures = [
        (
            p["chosen"],
            p.get("being", "") + (" They kept this one." if state.id_of(p["picture"]) == hers else ""),
        )
        for p in shown
    ]
    asking, drawing = kept["asking"], view.draws(daemon, kept)
    return {
        "chosen": kept["chosen"],
        "who": kept.get("who", ""),
        "pictures": pictures,
        "draws": drawing["by"] != "none",
        "billed": "usd" in drawing,
        "talk": [(s["by"], s["text"]) for s in kept["said"][:-1]],
        "asking": said(f"makings.ask.{asking}").text if state.as_field(asking) or asking == "who" else asking,
    }


#: So many answers of the picture they point at may be what the person said has to stay. A model that gives
#: more of them back only reads the picture out: taken as decided, every later picture would be the same one.
STAYS_MAX = 2


def _said_only(heard: Heard, picture: Mapping[str, Any], chosen: Mapping[str, Any]) -> Heard:
    again = [f for f, v in heard.chosen.items() if f not in chosen and v == picture.get(f)]
    if len(again) <= STAYS_MAX:
        return heard
    return replace(heard, chosen={f: v for f, v in heard.chosen.items() if f not in again})


def _taken(
    daemon: Daemon,
    space_id: str,
    work: Work,
    words: str,
    heard: Heard,
    was: Kept,
    shown: list[dict[str, Any]],
) -> None:
    """`was`: the making the words were read against, and `shown` the pictures they could point at."""
    begins = state.id_of(shown[heard.begins - 1]["picture"]) if heard.begins else None
    with session.handing(daemon, space_id) as begun, session.changing(daemon, space_id) as kept:
        if not session.wanted(daemon, space_id, work) or state.closed(kept, work.id) is None:
            raise session.Nothing
        if begins and state.picture(kept, begins) is None:
            begins = None  # it was taken back meanwhile
        wanted = {"wish": heard.wish, "said": words, **({"like": begins} if begins else {})}

        def change(making: Kept, pressed: frozenset[str]) -> Said | None:
            return _apply(making, heard, was, pressed, wanted if begins or heard.wish else None)

        no = change(kept, session.also_before(daemon, space_id, kept, work.step, change))
        session.line(kept, "athena", heard.reply, work.step)
        if no is not None:
            session.line(kept, "athena", no, work.step)
        session.note(
            daemon,
            space_id,
            "read",
            reply=heard.reply,
            chosen=heard.chosen,
            who=heard.who,
            look=heard.look,
            draw=heard.draw,
            like=begins,
            wish=heard.wish,
        )
        if heard.draw:
            rounds.at_her_word(daemon, space_id, kept, work.step, begun)


def _apply(
    kept: Kept, heard: Heard, was: Kept, pressed: frozenset[str], wanted: dict[str, Any] | None
) -> Said | None:
    """What the words decide, in the making as it stands or as it stood before a later step. What the person
    `pressed` since these words is theirs. Answers what she says when one of two that exclude each other had
    to give way, and the words did not settle it themselves."""
    news, no = False, None
    for field, value in sorted(heard.chosen.items(), key=lambda x: NEVER_BOTH.get(x[0], "") == x[1]):
        if field in pressed:
            continue
        gone = against(field, value, kept["chosen"])
        if gone in pressed:  # pressed after these words: that one is the later
            no = said(f"makings.says.gives_way.{field}")
            continue
        no = session.gives_way(kept, field, value) or no
        news = state.decide(kept, field, value) or news
        if value is None and field not in kept["put"]:
            kept["put"].append(field)  # hers to decide: it is not asked about
    if heard.who is not None and "who" not in pressed:
        news = _who(kept, heard) or news
    if wanted is not None:
        kept["next"] = wanted
    _asks_next(kept, heard, was, news=news or wanted is not None)
    return no


def _who(kept: Kept, heard: Heard) -> bool:
    if (kept.get("who", ""), kept.get("look", "")) == (heard.who, heard.look):
        return False
    state.nobody(kept)
    if heard.who:
        kept["who"], kept["look"] = heard.who, heard.look
    elif "who" not in kept["put"]:
        kept["put"].append("who")
    return True


def _asks_next(kept: Kept, heard: Heard, was: Kept, *, news: bool) -> None:
    """She stays with her question until it is answered, one way or the other. Another one than hers comes
    only when these words speak of it."""
    asking = kept["asking"]
    one = state.as_field(asking) or (asking if asking == "who" else None)
    if asking != was["asking"] and (one is None or state.is_open(kept, one)):
        return  # she asks something else by now, and these words do not answer it
    given = one is not None and (
        not state.is_open(kept, one) or (heard.who == "" if one == "who" else one in heard.chosen)
    )
    wanted = heard.ask if heard.ask and heard.ask != asking and state.is_open(kept, heard.ask) else None
    if kept["step"] == "talk":
        if given or wanted:
            state.onward(kept, wanted)
    elif wanted and wanted not in kept["put"]:
        state.ask(kept, wanted)
    elif news or (one is not None and given):
        state.ask(kept, "draw")
