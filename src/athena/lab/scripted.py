"""The scripted engine's answers in a lab (ADR 0101): questions, drafts, words, scenes and what pages say by
rule, deterministic and marked simulated. The engine recognises the calls by their headings (lab/prompts.py);
what it answers is read and checked like a model's (lab/reading.py). It cannot search or draw itself: a scene
and a thing to look up are named only where the call offers them."""

from __future__ import annotations

import json
import re
from typing import Any

from athena.lab.plain import shortened
from athena.lab.prompts import (
    ASK_FIRST,
    ASKS_HEADING,
    BESIDE_HEADING,
    DRAFTS_HEADING,
    NAME_IT,
    ONTO_HEADING,
    PAGES_HEADING,
    REACH_HEADING,
    SCENES_HEADING,
    SHEET_HEADING,
    TALK_HEADING,
    WORDS_HEADING,
)

MARK = "(Simulated)"
_AREA = re.compile(r'^AREA (?!a_loose )(\S+) "(.*?)"', re.M)
_LOOSE = re.compile(r"^AREA a_loose .*\n((?:  .*\n?)*)", re.M)
_POINT = re.compile(r"^  (p_\S+) \[(kept|draft)(?:, told)?\] (.+?)(?: \(found on a page\)|: .*)?$", re.M)
_FACT = re.compile(r"^(\S+) \([^,]*, (.+?): .*?\) \[\w+\]: (.*)$", re.M)
_CLASH = re.compile(r"^(c_\d+): (p_\S+) against (p_\S+): ", re.M)
_WANTED = re.compile(r"^Write (?:the )?(\d) question", re.M)
_ABOUT = re.compile(r"is about the clash (c_\d+)")
_SAYS = re.compile(r"^THE PERSON SAYS: (\".*\")$", re.M)
_POINTS_AT = re.compile(r"^They point at: (\S+)", re.M)
_ASKED = re.compile(
    r'^(?:You asked |\d+\. )?"', re.M
)  # every question told or waiting: a number for the next one

#: A reason to look at again: by rule every one still holds.
_DOUBTED = re.compile(r"^(p_\S+>p_\S+): ", re.M)
_LOOK_AGAIN = re.compile(r"^(c_\d+): .* AGAINST ", re.M)
_FOR = re.compile(r"for the area (a_\S+)")
_BARE = re.compile(r"^These have no scene yet: (a_\S+)", re.M)
_WISH = re.compile(r"^The person asked to decide this next: (\".*?\")\. ", re.M)
_DRAWS, _LOOKS_UP, _IDEA_DUE = "\nPICTURES\n", 'add "look_up"', "one idea is due now"
#: What the person's words hold when they want something to choose from.
_IDEAS, _DECIDE = re.compile(r"\bideas\b", re.I), re.compile(r"\bdecide\b\s*(.*)", re.I)

#: What the person's words hold when they want to be led over the design.
_SHOW_ME = re.compile(r"\b(?:tell me about|walk me through|show me around)\b|جولة|حدثيني عن", re.I)
_ARABIC = re.compile("[\u0621-\u064a]")

#: Her ideas that wait, as that call is told of them, and the words that take one or refuse it.
_WAITS = re.compile(r"^(i_\d+) (.+?): .*\n  its changes: (\[.*\])$", re.M)
_TAKE, _REFUSE = re.compile(r"\btake\b", re.I), re.compile(r"\brefuse\b|^ ?(?:and )?(?:no|not)\b", re.I)

#: What a design could hold beside what is there, one after another.
_SECTIONS = ("Who comes", "What they do", "What it takes", "What it costs", "Who looks after it", "The start")
_CARDS_IN_ORDER = 3


def _free(names: list[str], base: str, n: int = 1) -> str:
    """`base` with the first number from `n` on that is not taken."""
    taken = {x.casefold() for x in names}
    while f"{base} {n}".casefold() in taken:
        n += 1
    return f"{base} {n}"


def _point(key: str, area: str, name: str) -> dict[str, Any]:
    text = f"{MARK} A decision made by rule, to show how a point reads."
    return {"do": "point_add", "id": key, "area": area, "name": name, "text": text}


def _area(key: str, name: str, about: str, user: str) -> dict[str, Any]:
    row = {"do": "area_add", "id": key, "name": name, "about": about}
    return {**row, "draw": f"{MARK} A quiet place for: {name}"} if _DRAWS in user else row


def _option(key: str, label: str, changes: list[dict[str, Any]]) -> dict[str, Any]:
    return {"id": key, "label": label, "says": f"{MARK} What it gives and what it costs.", "changes": changes}


def _clash_ask(clash: str, a: str, b: str) -> dict[str, Any]:
    def way(key: str) -> list[dict[str, Any]]:
        return [{"do": "point_change", "id": key, "text": f"{MARK} It gives way to the other point."}]

    options = [
        _option("first", "The first gives way", way(a)),
        _option("second", "The second gives way", way(b)),
    ]
    why = f"{MARK} Both cannot hold."
    return {"ask": f"{MARK} Which of the two gives way?", "why": why, "clash": clash, "options": options}


def _wished(wish: str, user: str, areas: list[tuple[str, str]], points: list[str]) -> dict[str, Any]:
    """The question the person asked for: about a look three to see, about anything else two points."""
    ask = {"ask": f"{MARK} You decide: {wish}?", "why": f"{MARK} You asked for it.", "advise": "o1"}
    if "look" in wish.lower():
        looks = ("Soft pencil, pale paper", "Cut paper in loud colours", "Dark ink and one lamp")
        options = [_option(f"o{n}", x, [{"do": "look", "words": f"{x}."}]) for n, x in enumerate(looks, 1)]
        if _DRAWS in user:
            options = [{**o, "draw": f"{MARK} The same place in every one"} for o in options]
        return {**ask, "options": options}
    here = areas[-1][0] if areas else "a_new"
    opened = [] if areas else [_area(here, "The start", f"{MARK} A section", user)]
    options = [
        _option(f"o{n}", label, [*opened, _point(f"way_{n}", here, _free(points, label))])
        for n, label in enumerate(("One way", "Another way"), 1)
    ]
    return {**ask, "options": options}


def _idea(user: str, areas: list[str], points: list[str]) -> dict[str, Any]:
    """An idea that adds a point in the first two areas."""
    n = 1
    while f"An idea by rule {n}" in user:
        n += 1
    changes = [
        _point(f"idea_{n}_{k}", area, _free(points, "Of an idea", k)) for k, area in enumerate(areas[:2], 1)
    ]
    text = f"{MARK} Others do it one way. This one does it another way."
    return {"name": f"An idea by rule {n}", "text": text, "changes": changes}


def beside(user: str) -> dict[str, Any]:
    """By rule: a decision stands at the point that shares its name; every third such one differs."""
    design, _, listed = user.partition("DECISIONS IN ")
    points = {name.casefold(): key for key, _, name in _POINT.findall(design)}
    rows: list[dict[str, Any]] = []
    for key, name, words in _FACT.findall(listed):
        here = points.get(name.casefold())
        row: dict[str, Any] = {
            "key": key,
            "points": [here] if here else [],
            "is": "same" if here else "missing",
        }
        if here and len(rows) % 3 == 0:
            row |= {
                "is": "differs",
                "says": f"{MARK} One side says it otherwise.",
                "words": f"{MARK} {words}",
            }
        rows.append(row)
    return {"decisions": rows}


def asks(user: str) -> dict[str, Any]:
    areas, points = _AREA.findall(user), [name for _, _, name in _POINT.findall(user)]
    wanted, asked = _WANTED.search(user), len(_ASKED.findall(user))
    told = _ABOUT.search(user)
    if wish := _WISH.search(user):
        return {"asks": [_wished(json.loads(wish.group(1)), user, areas, points)]}
    out: list[dict[str, Any]] = []
    for key, a, b in _CLASH.findall(user):
        if told and key == told.group(1):
            out.append(_clash_ask(key, a, b))
    sections = [s for s in _SECTIONS if s.casefold() not in {name.casefold() for _, name in areas}]
    for n in range(asked + 1, asked + 1 + int(wanted.group(1) if wanted else 1) - len(out)):
        if len(areas) >= _CARDS_IN_ORDER and "have not proposed one" in user and not out:
            keys = [key for key, _ in areas]
            sentence = [
                {"words": "It begins", "areas": keys[:1]},
                {"words": "and goes on", "areas": keys[1:]},
            ]
            yes = _option("yes", "Yes, in this order", [{"do": "order", "sentence": sentence, "under": []}])
            ask = {"ask": f"{MARK} Shall the cards stand in this order?", "why": f"{MARK} There are enough."}
            out.append({**ask, "options": [yes, _option("later", "Not yet", [])], "advise": "yes"})
            continue
        section = sections[(n - 1) % len(sections)] if sections else ""
        here = "a_new" if section else areas[-1][0]
        opened = [_area(here, section, f"{MARK} A section", user)] if section else []
        options = [
            _option(size, label, [*opened, _point(f"{size}_{n}", here, _free(points, label, n))])
            for size, label in (("small", "Kept small"), ("large", "Made large"))
        ]
        about = section.lower() or areas[-1][1]
        ask = {"ask": f"{MARK} Question {n}: small or large, for {about}?", "why": f"{MARK} It is by rule."}
        out.append({**ask, "options": options, "advise": "small", "because": f"{MARK} It is by rule."})
    return {"asks": out}


def drafts(user: str) -> dict[str, Any]:
    """One draft in the first area named, resting on its first kept point, while the design holds none; and an
    idea when one is due."""
    points, areas = _POINT.findall(user), _AREA.findall(user)
    kept = [key for key, state, _ in points if state == "kept"]
    due: dict[str, Any] = (
        {"ideas": [_idea(user, [key for key, _ in areas], [n for _, _, n in points])]}
        if _IDEA_DUE in user
        else {}
    )
    due["holds"] = [*_DOUBTED.findall(user), *_LOOK_AGAIN.findall(user)]
    if not areas or not kept or any(state == "draft" for _, state, _ in points):
        return {"changes": [], **due}
    named = re.search(r"Draft for these areas: (\S+)", user, re.M)
    name = _free([n for _, _, n in points], "A draft of hers")
    draft = _point("draft", named.group(1) if named else areas[0][0], name)
    link = {"do": "link", "point": "p_draft", "on": kept[0], "why": f"{MARK} It follows from it."}
    out: dict[str, Any] = {"changes": [draft, link], **due}
    if _LOOKS_UP in user.lower() and "Looked up already" not in user:
        out["look_up"] = [{"query": "how sections are usually made", "for": draft["area"]}]
    if bare := _BARE.search(user):
        out["draw"] = {bare.group(1): f"{MARK} A quiet place"}
    return out


def scenes(user: str) -> dict[str, Any]:
    return {"draw": {key: f"{MARK} A quiet place for: {name}" for key, name in _AREA.findall(user)}}


def pages(user: str) -> dict[str, Any]:
    """One find from the first page, where it was looked up for, else in the last area."""
    points, areas = _POINT.findall(user), [key for key, _ in _AREA.findall(user)]
    reply = f"{MARK} I read what I found."
    if not areas:
        return {"said": reply, "changes": []}
    area = m.group(1) if (m := _FOR.search(user)) and m.group(1) in areas else areas[-1]
    find = _point("find", area, _free([n for _, _, n in points], "Found on a page"))
    return {"said": reply, "changes": [{**find, "pages": [1]}]}


def _about_ideas(user: str, said: str) -> dict[str, Any] | None:
    """The ideas that wait, taken or refused as each part of what was said has it: those it names, else the
    first. What follows "but" is the difference to the first one taken."""
    waits = _WAITS.findall(user)
    took: list[str] = []
    refused: list[str] = []
    for part in re.split(r"[,;.]", said) if waits else []:
        into = took if _TAKE.search(part) else refused if _REFUSE.search(part) else None
        if into is not None:
            named = [key for key, name, _ in waits if re.search(rf"{re.escape(name)}\b", part, re.I)]
            into += [k for k in named or [waits[0][0]] if k not in (*took, *refused)]
    if not took and not refused:
        return None
    out: dict[str, Any] = {"said": f"{MARK} So it is.", "changes": [], "took": took, "refused": refused}
    if took and (m := re.search(r"\bbut\b\s*(.+)", said, re.I)):
        its = json.loads(next(changes for key, _, changes in waits if key == took[0]))
        new = next((c["id"] for c in its if c["do"] == "point_add"), "")
        out["changes"] = [{"do": "point_change", "id": new, "text": f"{MARK} But {m.group(1)}"[:600]}]
    return {**out, "still_open": True}


def _several(said: list[str], last: str, points: list[tuple[str, str, str]], at: str) -> list[dict[str, Any]]:
    """Things said with ";" between them, each a change of its own: "without" and a point's name takes that
    one out, the first of the others rewords the point they point at, and each further one is a new point,
    resting on that one."""
    named = {name.casefold(): key for key, _, name in points}
    about = at if at.startswith("p_") else ""
    out: list[dict[str, Any]] = []
    reworded = not about
    for n, words_ in enumerate(said, 1):
        gone = named.get(words_[8:].casefold()) if words_.lower().startswith("without ") else None
        if gone:
            out.append({"do": "point_out", "id": gone, "why": f"{MARK} You did not want it."})
        elif not reworded:
            reworded = True
            out.append({"do": "point_change", "id": about, "text": f"{MARK} {words_}"[:600]})
        else:
            new = _point(f"said_{n}", at if at.startswith("a_") else last, shortened(words_, 40))
            out.append({**new, "text": f"{MARK} {words_}"[:600]})
            if about:
                why = f"{MARK} You said them together."
                out.append({"do": "link", "point": new["id"], "on": about, "why": why})
    return out


def _led(said: str, areas: list[tuple[str, str]], points: list[tuple[str, str, str]]) -> dict[str, Any]:
    """Three sentences over the design, each with its step: its first area, a point, and all of it."""
    (area, its_name), (point, _, name) = areas[0], points[-1]
    if _ARABIC.search(said):
        told = f"(محاكاة) يبدأ التصميم من «{its_name}». ثم يأتي القرار «{name}». وهذا هو التصميم كله."
    else:
        told = f"{MARK} It begins with {its_name}. Then comes this decision: {name}. And this is all of it."
    steps = [
        {"ids": [area], "near": "area"},
        {"ids": [point], "near": "near"},
        {"ids": [], "near": "whole"},
    ]
    return {"said": told, "steps": steps, "changes": [], "still_open": True}


def _turn(user: str, areas: list[str]) -> dict[str, Any]:
    """A turn she takes by herself: the first one opens an area with a fact and a sum over it."""
    said = f"{MARK} This is how I see it, and I would begin small."
    more = {"wants": [f"{MARK} What may it cost?", f"{MARK} Until when?"], "changes": []}
    if areas:
        return {"said": said, **more, "fork": "small or large"}
    fact = {**_point("told", "a_start", "What you told"), "fact": True}
    fact["figures"] = [{"key": "price", "n": 100, "unit": "EUR"}, {"key": "more", "unit": "EUR"}]
    whole = {
        **_point("whole", "a_start", "What it comes to"),
        "sum": {"rule": "p_told.price * 2", "most": "150"},
    }
    changes = [_area("a_start", "The start", f"{MARK} A section", user), fact, whole]
    out = {**more, "said": f"{said} It comes to {{p_whole}}, {{p_whole.over}} too much.", "changes": changes}
    return {**out, "name": "By rule"} if NAME_IT in user else out


def words(user: str) -> dict[str, Any]:
    """What the person said, kept as a point where they pointed, else in the last area; several when there
    is a ";" between them (`_several`); an idea when they say "ideas", what they want to decide when they say
    "decide", and an idea that waits when they take or refuse it; three sentences that lead over the
    design when they ask to be told about it (`_led`)."""
    said = json.loads(m.group(1)) if (m := _SAYS.search(user)) else ""
    areas, points = [key for key, _ in _AREA.findall(user)], _POINT.findall(user)
    at = m.group(1) if (m := _POINTS_AT.search(user)) else ""
    name = _free([n for _, _, n in points], "In your words")
    text = f"{MARK} {' '.join(said.split())}"[:600]
    if not said:
        return _turn(user, areas)
    if points and _SHOW_ME.search(said):
        return _led(said, _AREA.findall(user), points)
    if areas and _IDEAS.search(said):
        idea = _idea(user, areas, [n for _, _, n in points])
        return {"said": f"{MARK} Here is one to choose.", "changes": [], "ideas": [idea]}
    if wish := _DECIDE.search(" ".join(said.split())):
        what = wish.group(1).split(".")[0].strip() or "what comes next"
        return {"said": f"{MARK} That question comes next.", "changes": [], "decide": what}
    if (judged := _about_ideas(user, " ".join(said.split()))) is not None:
        return judged
    if (
        areas
        and (m := _LOOSE.search(user))
        and at in (loose := [k for k, _, _ in _POINT.findall(m.group(1))])
    ):
        to = [{"do": "point_move", "id": k, "area": areas[i % len(areas)]} for i, k in enumerate(loose)]
        return {"said": f"{MARK} Each could stand here.", "changes": to}
    reply = f"{MARK} I {'would keep' if ASK_FIRST in user else 'kept'} what you said as a point."
    several = [x for raw in said.split(";") if (x := " ".join(raw.split()))]
    if areas and len(several) > 1:
        return {"said": reply, "changes": _several(several, areas[-1], points, at)}
    if at.startswith("p_"):
        return {"said": reply, "changes": [{"do": "point_change", "id": at, "text": text}]}
    opened = [] if areas else [_area("a_words", "Your words", "What you said", user)]
    area = at or (areas[-1] if areas else "a_words")
    if _LOOKS_UP in user and (m := re.match(r"look up (.+)", " ".join(said.split()), re.I)):
        return {"said": f"{MARK} I look it up.", "changes": [], "look_up": m.group(1)}
    changes = [*opened, {**_point("words", area, name), "text": text}]
    return {"said": reply, "changes": changes, **_wide(user)}


def talk(user: str) -> dict[str, Any]:
    """Her answer alone, as `words` gives it: the rest is made by `onto`."""
    out = words(user)
    ideas, only = len(out.pop("ideas", [])), out.pop("changes", [])
    if "This is the beginning" in user:
        out["said"] = f"{MARK} This is how I see it, and I would begin small. Twice 100 is {{=100 * 2}}."
    began = "This is the beginning" in user
    return {**out, **({"ideas": ideas} if ideas else {}), "nothing": not (only or ideas or began)}


def onto(user: str) -> dict[str, Any]:
    """What was said, on the map, by the same rule as `words`."""
    made = words(user)
    return {k: v for k, v in made.items() if k in ("changes", "ideas", "wide")}


def _wide(user: str) -> dict[str, Any]:
    """By rule: what is called new is wide, where a large design asks for it."""
    told = _SAYS.search(user)
    wide = '"wide":true' in user and told and re.search(r"\bnew\b", told.group(1), re.IGNORECASE)
    return {"wide": True} if wide else {}


def reach(user: str) -> dict[str, Any]:
    """By rule: the new thing touches points from all over the design, each fourth in the same way."""
    there, _, brings = user.partition("WHAT IS NEW, ")
    new = re.search(r"^(p_\S+) ", brings, re.M)
    points = [(key, name) for key, _, name in _POINT.findall(there)]
    by = new.group(1) if new else ""
    ways = ("changes", "again", "helps", "clash")
    spread = points[:: max(1, len(points) // 14)][:14]
    hits = [
        {"id": key, "by": by, "how": ways[n % 4], "why": f"{MARK} It is felt at {name}."}
        for n, (key, name) in enumerate(spread)
    ]
    needs = [
        {"id": f"p_need_{n}", "under": by, "name": f"What it needs {n}", "text": f"{MARK} Nobody named it."}
        for n in (1, 2)
    ]
    says = f"{MARK} It touches {len(hits)} decisions."
    return {"says": says, "ask": f"{MARK} How far may it go?", "hits": hits, "new": needs}


def sheet(user: str) -> dict[str, Any]:
    """A page that names the first points, and by rule one line of each kind it has to have."""
    names = [name for _, _, name in _POINT.findall(user)][:4] or ["Nothing yet"]
    parts = [{"kind": "decided", "name": "What holds", "lines": [f"{MARK} {name}." for name in names]}]
    for kind, name in (
        ("sums", "The sums"),
        ("checks", "To look at"),
        ("steps", "Next"),
        ("wrong", "When to stop"),
    ):
        parts.append({"kind": kind, "name": name, "lines": [f"{MARK} A line by rule."]})
    return {"first": f"{MARK} This is what it comes to.", "parts": parts}


def answer(system: str, user: str) -> str | None:
    """The JSON a lab's call is answered with, or None when the call is not a lab's."""
    made_by = {
        ASKS_HEADING: asks,
        DRAFTS_HEADING: drafts,
        WORDS_HEADING: words,
        TALK_HEADING: talk,
        ONTO_HEADING: onto,
        SHEET_HEADING: sheet,
        PAGES_HEADING: pages,
        BESIDE_HEADING: beside,
        REACH_HEADING: reach,
        SCENES_HEADING: scenes,
    }
    for heading, made in made_by.items():
        if system.startswith(heading):
            return json.dumps(made(user), ensure_ascii=False)
    return None
