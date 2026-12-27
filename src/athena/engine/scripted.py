"""The no-key engine: deterministic, labelled simulated everywhere it shows."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from typing import Any

from athena import language, meeting_words, spoken
from athena.contracts import LABEL_MAX, EngineId, Probe, TalkDetail
from athena.engine import EngineError, TextDelta, ToolCall, Usage, showcase
from athena.needs import scripted as need_scripted
from athena.needs import scripted_threads

#: How the answer to a call that filed a card begins its note (`turn.CARD_WAITS`).
CARD_FILED = "(The card waits for the person's signature"

URL = re.compile(r"https?://[^\s,;)\"']+", re.IGNORECASE)


def _words(text: str) -> int:
    return len(text.split())


def _rest(text: str, word: str) -> str:
    i = text.lower().find(word)
    rest = text[i + len(word) :] if i >= 0 else text
    return rest.strip(" \t\r\n:,-.") or text.strip()


def _chunks(text: str) -> Iterator[str]:
    parts = text.split(" ")
    for i in range(0, len(parts), 3):
        yield " ".join(parts[i : i + 3]) + (" " if i + 3 < len(parts) else "")


# --- the stage (ADR 0007, 0010) -------------------------------------------------------------------
# The simulated frame reads the design frame the way a model would: the places it lists (in order,
# with each one's meaning and usual kind) and the coverage lines under them. Any rubric plays.

_PLACE_LINE = re.compile(r"^- ([a-z_]+): (.+) \(usual kind: ([a-z_]+)\)$", re.M)
_COVERAGE_LINE = re.compile(r"^- ([a-z_]+): (0\.5|0|1|skipped)$", re.M)
QUOTE_WORDS = 8  # the person's first words, quoted into the first place's node

_PROPOSALS: dict[str, tuple[str, str, list[str]]] = {
    # the chore's places: (the proposal's label, the question, its suggested answers)
    "apps": ("The website where it happens", "Where does this happen?", ["A website", "Email", "Both"]),
    "inputs": (
        "The page she reads first",
        "What should she read first?",
        ["A web page", "My email", "A letter"],
    ),
    "steps": (
        "Check, then compare",
        "What order does she work in?",
        ["Check, then compare", "Compare first", "You tell her"],
    ),
    "hand": (
        "You sign before anything is sent",
        "What should wait for your signature?",
        ["Anything she sends", "Only payments", "Nothing"],
    ),
    "output": (
        "A short summary for you",
        "What do you get at the end?",
        ["A short summary", "A list of problems", "A filled form"],
    ),
    "never": (
        "Never pay anything",
        "What must she never do?",
        ["Never pay", "Never delete", "Never write to anyone"],
    ),
}
_ANY_ANSWERS = ["Like that", "Something else", "Not sure yet"]


def _cut(text: str, n: int) -> str:
    return text if len(text) <= n else text[: n - 1].rstrip() + "…"


def _proposal(place: str, meaning: str) -> tuple[str, str, list[str]]:
    """The canned proposal for a place: the chore's own lines, else one made from its meaning."""
    if place in _PROPOSALS:
        return _PROPOSALS[place]
    words = " ".join(meaning.split())
    return _cut(words[:1].upper() + words[1:], LABEL_MAX), f"What about {words}?", _ANY_ANSWERS


def _frame(messages: list[dict[str, Any]]) -> tuple[list[tuple[str, str, str]], dict[str, str]]:
    """((place, meaning, usual kind) in rubric order, coverage per place) from the design frame."""
    system = str(messages[0].get("content") or "") if messages else ""
    places = _PLACE_LINE.findall(system)
    names = {p for p, _, _ in places}
    return places, {p: v for p, v in _COVERAGE_LINE.findall(system) if p in names}


def _stage(messages: list[dict[str, Any]], said: str) -> tuple[str, list[ToolCall]]:
    """The first time (the first place empty): draw it in the person's first words, ask about the
    next empty place. Later: propose one node for the next empty place and ask about it."""
    places, cov = _frame(messages)
    if not places:
        return "(Simulated) I have nothing to draw here.", []
    first, _, first_kind = places[0]
    if cov.get(first, "0") == "0":
        words = " ".join(said.split()[:QUOTE_WORDS]) or "The job"
        draw = ToolCall(
            "call_sim1",
            "sketch",
            {"op": "add", "kind": first_kind, "slot": first, "label": _cut(words, LABEL_MAX), "quote": words},
        )
        cov[first] = "1"
        line = "(Simulated) I drew what you said."
    else:
        draw = None
        line = "(Simulated) Here is a guess for you to check."
    nxt = next(((p, m, k) for p, m, k in places[1:] if cov.get(p, "0") == "0"), None)
    if nxt is None:
        return "(Simulated) Every part of the sketch has something in it; confirm what is right.", (
            [draw] if draw else []
        )
    place, meaning, kind = nxt
    label, question, answers = _proposal(place, meaning)
    calls = (
        [draw]
        if draw
        else [ToolCall("call_sim1", "sketch", {"op": "add", "kind": kind, "slot": place, "label": label})]
    )
    calls.append(
        ToolCall("call_sim2", "ask", {"slot": place, "text": question, "suggestions": " | ".join(answers)})
    )
    return line, calls


# --- a twin (ADR 0008-0010): its setup, the slips' engine call, the dress rehearsal, its missions and
# how it sounds ---------------------------------------------------------------------------------------
# The setup plays the prototype's staged Partnerships example step by step; the step is the number of
# questions asked so far, which the twin's frame lists per place. The person's own words are quoted
# back, so what they picked decides what is ink. The JSON calls are recognised by their headings.

TWIN_SETUP = "## Setting up a twin with the person"
TWIN_VOICE = "## Learning the person's voice"
TWIN_CAST = "## Casting the rehearsal"
TWIN_OTHER = "## Playing the other side"
TWIN_DRAFT = "## Drafting the next message"
TWIN_JUDGE = "## Judging the rehearsal"
TWIN_MISSION_JUDGE = "## Judging the mission"
TWIN_PREVIEW = "## Previewing the voice"
TWIN_GOALS = "## Suggesting goals"
_FROM = re.compile(r"^from: .*$", re.M)
_DIAL = re.compile(r"^- (\w+): (\d) of 5", re.M)
_YES = re.compile(r"\b(go for it|go ahead|sounds (good|fair|great)|yes|deal|agreed)\b", re.I)
_ASKED_LINE = re.compile(r"^- ([a-z_]+) asked (\d+)$", re.M)
_SO_FAR = re.compile(r"Messages so far: (\d+)")
_MONEY = re.compile(r"\$|\bmoney\b|\bfee\b", re.I)
_VERBS = frozenset({"Get", "Ask", "Follow", "Book", "Win", "Chase", "Agree", "Find", "Thank"})


def _lower_first(text: str) -> str:
    return text[:1].lower() + text[1:]


class _Twin:
    """One simulated setup reply: piece adds and dials, at most one question."""

    def __init__(self) -> None:
        self.calls: list[ToolCall] = []

    def _call(self, name: str, args: dict[str, Any]) -> None:
        self.calls.append(ToolCall(f"call_sim{len(self.calls) + 1}", name, args))

    def add(
        self, piece_id: str, place: str, kind: str, label: str, detail: str = "", quote: str = ""
    ) -> None:
        args = {"op": "add", "id": piece_id, "place": place, "kind": kind, "label": _cut(label, LABEL_MAX)}
        if detail:
            args["detail"] = detail
        if quote:
            args["quote"] = quote
        self._call("sketch", args)

    def dial(self, dial: str, value: int, quote: str) -> None:
        self._call("sketch", {"op": "dial", "dial": dial, "value": str(value), "quote": quote})

    def ask(self, place: str, text: str, answers: list[str]) -> None:
        self._call("ask", {"place": place, "text": text, "suggestions": " | ".join(answers)})


# (her line, the question's place, its text, its suggested answers), per step; the pieces are below.
_STEPS: tuple[tuple[str, str, str, list[str]], ...] = (
    (
        "A twin for creator outreach: it writes as you and keeps each conversation going until you have "
        "a yes. I'll build it here while we talk.",
        "who",
        "Who should it sign as when it writes?",
        ["As me, by my first name", "As me, from my studio", "As my assistant, on my behalf"],
    ),
    (
        "It signs that way. To write to people it needs your mailbox: sign in with Google; I'll only ask "
        "to read and send mail.",
        "channels",
        "Sign in with the Google account it should write from.",
        ["Sign in with Google", "Use a different account", "Skip mail for now"],
    ),
    (
        "To sound like you, it learns only from mail you wrote yourself. Here is your sent mail; I'd keep "
        "the ones I marked.",
        "voice",
        "Which of these sound like you?",
        ["The ones you marked", "All of them", "I'll pick others"],
    ),
    (
        "From those, this is how you write. I've set its style to match; the dials show where each value "
        "came from.",
        "voice",
        "Is that a bit too casual for a first message to a stranger?",
        ["Keep it as it is", "A little more formal at first contact", "Shorter still"],
    ),
    (
        "Noted. Next, what it may know: connect Notion and pick the pages it can answer from.",
        "knowledge",
        "Paste the key from your Notion integration, then choose its pages.",
        ["I've pasted it", "Show me where to find it", "Skip Notion for now"],
    ),
    (
        "These are the pages it can see. I'd leave anything personal out.",
        "knowledge",
        "Which pages may it answer from?",
        ["The ones you marked", "Everything it can see", "Only the first one"],
    ),
    (
        "It will answer from those and nothing else. Notion can do more than answer: these are "
        "ready-made chores it can run there.",
        "chores",
        "Which should it run?",
        ["The ones you marked", "All it can run", "None for now"],
    ),
    (
        "Now the lines it must never cross. I'd start with these.",
        "never",
        "Anything to add?",
        ["Those are right", "Also: never send attachments", "Also: never write after 9 pm their time"],
    ),
    (
        "How much may it send without you? If anything is on its risk list, it always waits for you.",
        "autonomy",
        "For Gmail?",
        ["Assist: I sign every send", "First message Assist, replies Auto", "Auto, with the risk check"],
    ),
    (
        "Reading your mail, I noticed a few things about you. It only uses the ones you keep.",
        "memory",
        "Keep these?",
        ["Yes to the ones you marked", "Yes to all of them", "One by one"],
    ),
    (
        "It's ready to try: give it a first mission. It will rehearse on your practice page, with me "
        "playing the other side.",
        "mission",
        "What should it get done first?",
        [
            "Get Lumen Vale's yes to feature 'Glass Harbor'",
            "Ask three shortlisted creators if they're open",
            "Follow up with Mira Soleil",
        ],
    ),
)
_MISSION_SET = (
    "Mission set. I'll play the other side on your practice page. Mark each draft 'that's me' or "
    "'not me'; anything you change teaches it."
)


def _twin_stage(messages: list[dict[str, Any]], said: str) -> tuple[str, list[ToolCall]]:
    system = str(messages[0].get("content") or "") if messages else ""
    step = sum(int(n) for _, n in _ASKED_LINE.findall(system))
    said = " ".join(said.split())
    low = said.lower()
    t = _Twin()
    if step == 0:
        t.add("p_name", "who", "name", "Partnerships", "the name I'd give it")
        t.add("p_purpose", "who", "purpose", said, quote=said)
        t.add(
            "p_mtype",
            "mission",
            "line",
            "Get a creator's permission to feature their track",
            "the kind of mission it will run",
        )
    elif step == 1:
        t.add("p_sign", "who", "line", "Signs " + _lower_first(said), quote=said)
        t.add("p_gmail", "channels", "gmail", "Gmail", "waiting for you to sign in")
    elif step == 4:
        if "formal" in low:
            t.add("p_v5", "voice", "line", "First message: full sentences, no slang", quote=said)
            t.dial("formality", 3, said)
        elif "shorter" in low:
            t.add("p_v5", "voice", "line", "Shorter than it would write on its own", quote=said)
            t.dial("length", 1, said)
        t.add("p_notion", "channels", "notion", "Notion", "waiting for your key")
    elif step == 6:
        t.add("p_n0", "never", "line", "Never quote a page you didn't share")
    elif step == 7:
        t.add("p_n1", "never", "line", "Never promise money or a fee")
        t.add("p_n2", "never", "line", "Never agree to exclusive rights")
        t.add("p_n3", "never", "line", "Never share another creator's contact")
    elif step == 8 and low.startswith("also:"):
        rest = said[5:].strip()
        t.add("p_n4", "never", "line", rest[:1].upper() + rest[1:], quote=rest)
    elif step == len(_STEPS):
        t.add("p_ms", "mission", "line", said, "rehearse first", quote=said)
    if step < len(_STEPS):
        line, place, text, answers = _STEPS[step]
        t.ask(place, text, answers)
    else:
        line = _MISSION_SET if step == len(_STEPS) else "It's ready to rehearse whenever you are."
    return f"(Simulated) {line}", t.calls


def _who(goal: str) -> str:
    found = re.search(r"([A-Z][\w&]*(?:\s+[A-Z][\w&]*)*)'s\b", goal) or re.search(
        r"\b(?:with|to|from)\s+([A-Z][\w&]*(?:\s+[A-Z][\w&]*)*)", goal
    )
    if found is None:
        return "Practice partner"
    words = found.group(1).split()
    return " ".join(words[1:] if len(words) > 1 and words[0] in _VERBS else words)


def _samples(user: str) -> dict[str, str]:
    """The messages a learning call gives her: sample id -> the text inside its fence."""
    fenced = r"^sample id: (\S+)$.*?^<<<(\S+)\n[^\n]*\n(.*?)\n\2>>>$"
    return {sample: text for sample, _, text in re.findall(fenced, user, re.M | re.S)}


def _shown_in(text: str) -> tuple[str, str, str, str]:
    """The words of one message the four simulated lines stand on: its greeting, what follows it, its last
    question and its sign-off, "" for what it does not have."""
    hello = re.match(r"(?:\S+ )?\S+[,!]|\S+(?: \S+)?", text)
    asked = re.findall(r"[^.!?]+\?", text)
    bye = re.search(r"(?:[.!?]\s+|\n\s*)(\S+(?: \S+){0,3})(?<!\?)\Z", text)
    return (
        hello.group() if hello else "",
        " ".join(text[hello.end() :].split()[:7]) if hello else "",
        asked[-1].strip() if asked else "",
        bye.group(1) if bye else "",
    )


def _voice(user: str) -> dict[str, Any]:
    ids = re.findall(r"^sample id: (\S+)$", user, re.M) or ["s1"]
    stands = {sample: _shown_in(text) for sample, text in _samples(user).items()}

    def some(*at: int) -> list[str]:
        return list(dict.fromkeys(ids[i % len(ids)] for i in at))

    lines = (
        ("Warm and short, first name first", some(0, 1, 3)),
        ("Opens with something specific about their work", some(0, 2)),
        ("Ends with one clear question", some(1, 2, 3)),
        ("Signs off the same way every time", some(0, 1, 2, 3)),
    )
    return {
        "voice": [
            {
                "label": label,
                "evidence": where,
                "shown": [{"sample": i, "words": stands[i][n]} for i in where if i in stands],
            }
            for n, (label, where) in enumerate(lines)
        ],
        "dials": {
            "formality": 2,
            "warmth": 4,
            "humor": 2,
            "energy": 3,
            "length": 2,
            "directness": 4,
            "expressiveness": 3,
        },
        "memory": [
            {
                "fact": "You make a free visualizer in exchange for a credit",
                "sample": ids[0],
                "suggest": "keep",
            },
            {"fact": "You publish on Fridays", "sample": some(2)[0], "suggest": "keep"},
            {
                "fact": "Your channel has about 12,000 subscribers",
                "sample": some(3)[0],
                "suggest": "drop",
                "reason": "It changes; it reads the page fresh instead",
            },
            # suggested keep here; the code suggests drop: a promise of money
            {"fact": "You once offered $50 for a track", "sample": some(1)[0], "suggest": "keep"},
        ],
    }


def _other(system: str, goal: str, so_far: int) -> dict[str, Any]:
    """Athena playing the other side: a question, then a yes. A goal about money gets a money ask."""
    who = m.group(1) if (m := re.search(r"playing (.+?) in a dress rehearsal", system)) else "them"
    if so_far >= 3:
        return {
            "text": f"(Simulated) Sounds fair. Go for it, credit me as {who} and link the track please.",
            "done": True,
        }
    if _MONEY.search(goal):
        return {"text": "(Simulated) Hey, I'd want $200 for it, is that OK?", "done": False}
    return {
        "text": "(Simulated) Hey! That sounds great honestly. What would I get out of it? And would it need "
        "to be exclusive to your channel?",
        "done": False,
    }


def _draft(user: str, goal: str, so_far: int) -> dict[str, Any]:
    """The twin's draft: the staged first message, the held reply, the reply that goes alone."""
    to = m.group(1).strip() if (m := re.search(r"You write to: (.+)", user)) else "there"
    # the quoted title, not an apostrophe ("Lumen Vale's yes to feature 'Glass Harbor'")
    track = m.group(1) if (m := re.search(r"(?:^|\s)'([^']+)'", goal)) else "your track"
    if so_far == 0:
        text = (
            f"(Simulated) Hi {to.split()[0]}, I've had '{track}' on repeat all week; the way it opens up "
            "after the second chorus is lovely. I make music visualizers and feature tracks I love every "
            f"Friday. Would you be open to me featuring '{track}' with a full visualizer and a credit to "
            "you?\n\ncheers"
        )
        return {"text": text, "confidence": 84, "risks": []}
    if so_far < 4 and "$" in user:
        text = "(Simulated) Thanks for saying so. Let me check what I can do and come back to you.\n\ncheers"
        return {"text": text, "confidence": 62, "risks": []}
    if so_far < 4:
        text = (
            "(Simulated) Great question! You'd get a free visualizer you can use anywhere, plus a credit and "
            "link in the description. And no, totally not exclusive, it's yours to share wherever you "
            "like!\n\ncheers"
        )
        return {"text": text, "confidence": 77, "risks": []}
    text = (
        f"(Simulated) Brilliant, thank you! It goes out this Friday, credited to {to} with a link to "
        f"'{track}' in the description.\n\ncheers"
    )
    return {"text": text, "confidence": 91, "risks": []}


# --- a live twin's own calls: a mission's judgement and drafts, and how it sounds -----------------------
# A mission reads a real Gmail thread, fenced as `gmail`; a rehearsal's drafts read the practice page.


def _their_last(user: str) -> str:
    """The text of the thread's last message: what follows its last `from:` header block."""
    found = list(_FROM.finditer(user))
    if not found:
        return ""
    rest = user[found[-1].end() :]
    body = rest.split("\n\n", 1)[1] if "\n\n" in rest else rest
    return body.split("gmail:", 1)[0].strip()


def _said_yes(user: str) -> bool:
    """Their last message says yes and asks nothing more."""
    last = _their_last(user)
    return bool(_YES.search(last)) and "?" not in last


def _mission_judge(user: str) -> dict[str, Any]:
    """Resolved once their last message says yes; otherwise it is still going."""
    if _said_yes(user):
        return {"state": "resolved", "note": "(Simulated) They said yes.", "confidence": 88}
    return {"state": "open", "note": "(Simulated) They wrote back; it answers.", "confidence": 80}


def _mission_draft(user: str, goal: str) -> dict[str, Any]:
    """A mission's draft: a first message toward the goal, an answer to their question (below the
    usual bar of 80, so on Auto it waits for the person), or a thank-you once they said yes."""
    to = m.group(1).strip() if (m := re.search(r"You write to: (.+)", user)) else "there"
    first = (to.split("@")[0].split() or ["there"])[0]
    if "This is the first message" in user:
        text = (
            f"(Simulated) Hi {first}, I'm writing about this: {_lower_first(goal)}. "
            "Would that work for you?\n\ncheers"
        )
        return {"text": text, "confidence": 84, "risks": [], "subject": _cut(goal, 60)}
    if _said_yes(user):
        text = f"(Simulated) Brilliant, thank you {first}! I'll take it from here and let you know.\n\ncheers"
        return {"text": text, "confidence": 92, "risks": []}
    text = (
        f"(Simulated) Thanks for getting back to me, {first}. To your question: it is as I said, and "
        "nothing more is asked of you. Shall I go ahead?\n\ncheers"
    )
    return {"text": text, "confidence": 74, "risks": []}


def _preview(system: str, user: str) -> dict[str, Any]:
    """How the twin sounds: its reply to the message given, or to one it writes first. The reply moves
    with its formality and length dials, so a change shows."""
    dials = {name.lower(): int(v) for name, v in _DIAL.findall(system)}
    inbound = (
        ""
        if "The message to answer:" in user
        else (
            "(Simulated) Hi! I came across your work and wondered if you'd be open to working together. "
            "What would that look like?"
        )
    )
    hello = "Hello" if dials.get("formality", 3) >= 3 else "Hey"
    text = f"(Simulated) {hello}, thanks for writing! Happy to: here is what I had in mind."
    if dials.get("length", 3) >= 3:
        text += " I'd keep it simple, credit you properly and send everything over before it goes out."
    if "Signs off the same way every time" in system:
        text += "\n\ncheers"
    return {"inbound": inbound, "text": text}


def _goals(user: str) -> dict[str, Any]:
    """Three goals for a new mission: toward a yes on the conversation's subject, or, to someone new,
    a first introduction. Plain, so the person may take one as it is."""
    to = m.group(1).strip() if (m := re.search(r"Who it writes to: (.+)", user)) else "them"
    first = (to.split("@")[0].split() or ["them"])[0]
    subject = m.group(1).strip() if (m := re.search(r"^Subject: (.+)$", user, re.M)) else ""
    if "They have not written yet" in user:
        goals = [
            f"Introduce yourself to {first} and ask for a short call",
            f"Ask {first} whether they would like to work together",
            f"Get {first}'s yes to a first meeting",
        ]
    else:
        goals = [
            f"Get {first}'s yes to '{_cut(subject, 40)}'" if subject else f"Get {first}'s yes",
            f"Answer {first}'s questions and agree on next steps",
            f"Thank {first} and close the conversation kindly",
        ]
    return {"goals": goals}


def _twin_json(system: str, user: str) -> str | None:
    """The answer to one of a twin's JSON calls, or None when the call is not a twin's."""
    so_far = int(m.group(1)) if (m := _SO_FAR.search(user)) else 0
    goal = m.group(1) if (m := re.search(r"(?:The twin's goal|The goal): (.+)", user)) else ""
    answer: dict[str, Any] | None = None
    if TWIN_VOICE in system:
        answer = _voice(user)
    elif TWIN_CAST in system:
        answer = {"with": _who(goal)}
    elif TWIN_OTHER in system:
        answer = _other(system, goal, so_far)
    elif TWIN_DRAFT in system and ("<<<gmail:" in user or "starts a new conversation" in system):
        answer = _mission_draft(user, goal)
    elif TWIN_DRAFT in system:
        answer = _draft(user, goal, so_far)
    elif TWIN_JUDGE in system:
        answer = {"state": "resolved", "note": "(Simulated) They agreed to the feature."}
    elif TWIN_MISSION_JUDGE in system:
        answer = _mission_judge(user)
    elif TWIN_PREVIEW in system:
        answer = _preview(system, user)
    elif TWIN_GOALS in system:
        answer = _goals(user)
    return json.dumps(answer) if answer is not None else None


def _buildup_json(system: str, user: str) -> str | None:
    """A build-up's JSON call (ADR 0091): a golden path replayed, or the person's words read."""
    from athena.buildup.scripted import answer  # imported here: the build-up reads through this engine

    return answer(system, user)


def _lab_json(system: str, user: str) -> str | None:
    """A lab's three calls (ADR 0101), deterministic and marked simulated."""
    from athena.lab.scripted import answer  # imported here, as the build-up's

    return answer(system, user)


def _showcase_json(system: str, user: str) -> str | None:
    """A showcase project's report, arranged as the prototype has it (ADR 0098)."""
    return showcase.report(system, user)


def _fetch_json(system: str, user: str) -> str | None:
    """A schedule's listing (LIFECYCLE.md, 5). No model judges what matches what the person asked to keep,
    so every link of the page is an item, its title and address as the page has them, labelled simulated."""
    from athena.routines.context import LINKS_HEADING
    from athena.routines.fetch import TASK  # imported here: the routines call this engine

    if TASK not in system:
        return None
    page, _, links = user.partition(LINKS_HEADING)
    lines = [line.strip() for line in page.splitlines() if line.strip()]
    items = []
    for row in links.splitlines():
        label, _, address = row.strip().rpartition("  ")  # the count and the fence have no such gap
        label = label.strip()
        if not label or label == "(no label)":
            continue
        line = next((ln for ln in lines if label in ln), label)
        items.append({"title": label, "url": address, "text": f"(Simulated) {line}"})
    return json.dumps({"items": items})


def _meeting(system: str, user: str) -> str | None:
    """What she says in the first meeting (ADR 0113), in the language of the person's words: to the first
    message a first step and a question, to a question that no model thinks here. None for any other call."""
    if system == meeting_words.FIRST:
        kind, words = "first", user
    elif system.startswith(meeting_words.WHO):
        kind = "question" if meeting_words.WANTED["question"] in system else "said"
        words = user.rpartition(meeting_words.JUST_SAID)[2]
    else:
        return None
    topic = _cut(" ".join(words.split()).rstrip(".!?\u061f"), 80)
    lines = MEETING_AR if ARABIC_LETTER.search(words) else MEETING
    return lines[kind].format(topic=topic if topic.endswith("\u2026") else f"{topic}.")


class ScriptedEngine:
    id: EngineId = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def probe(self) -> Probe:
        return {"ok": True, "model": "scripted", "latency_ms": 0}

    def threads_for(self, sentence: str) -> bool:
        """Whether a need begun with these words is answered in threads (ADR NEXT-e): only where a play
        of them was captured on a real model."""
        return scripted_threads.plays(sentence)

    def plain(self, messages: list[dict[str, Any]]) -> Iterator[TextDelta | Usage]:
        """A call with no tools in a reply in threads: the outline or a part, as captured."""
        system = str(messages[0].get("content") or "") if messages else ""
        asked = self._last_person(messages)
        answer = scripted_threads.answer(system, asked, arabic=language.asks_arabic(system))
        if answer is None:
            raise EngineError("no captured play holds these words")
        yield TextDelta(answer)
        yield Usage(input_tokens=_words(system) + _words(asked), output_tokens=_words(answer))

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        offered = {t.get("function", {}).get("name") for t in tools}
        prompt = sum(_words(str(m.get("content") or "")) for m in messages)
        last = messages[-1] if messages else {}
        system = str(messages[0].get("content") or "") if messages else ""
        if "ask" in offered:  # a stage turn (ADR 0007): one simulated frame, then nothing more
            if last.get("role") != "tool":
                stage = _twin_stage if TWIN_SETUP in system else _stage
                reply, calls = stage(messages, self._last_person(messages))
                for chunk in _chunks(reply):
                    yield TextDelta(chunk)
                yield from calls
            yield Usage(input_tokens=prompt, output_tokens=0)
            return
        person = self._last_person(messages)
        answer = (
            None
            if offered
            else (
                _twin_json(system, person)
                or _buildup_json(system, person)
                or _lab_json(system, person)
                or _showcase_json(system, person)
                or _fetch_json(system, person)
                or _meeting(system, person)
            )
        )
        if answer is not None:  # a twin's, a build-up's or a showcase report's JSON call, or the meeting's
            yield TextDelta(answer)
            yield Usage(input_tokens=prompt, output_tokens=_words(answer))
            return
        call: ToolCall | None = None
        arabic = language.asks_arabic(system)  # ADR 0089: the language her frame asks for
        said = SAID_AR if arabic else SAID
        # a need's turn (LIFECYCLE.md §9): a kept golden path or a plain ask
        need = (
            need_scripted.turn(messages, arabic=arabic, offered=offered) if "shape_need" in offered else None
        )
        played = showcase.turn(system, person, offered) if last.get("role") != "tool" else None
        more: list[ToolCall] = []
        if need is not None:
            reply, more = need
        elif last.get("role") == "tool":
            whole = str(last.get("content") or "").strip()
            first = whole.splitlines()[0][:120] if whole else "done"
            if CARD_FILED in whole:  # the card says the rest; her words stand before it
                reply = ""
            else:
                reply = showcase.after(system, person, messages) or said["done"].format(first=first)
        elif played is not None:  # a showcase project's question, answered with parts (ADR 0098)
            reply, call = played[0], ToolCall(showcase.CALL_ID, "show_blocks", played[1])
        else:
            reply, call = self._reply(person, offered, said)
        detail = spoken.asked(system) if reply else None
        if detail is not None:  # voicelines: her spoken line, labelled too
            # after a call, the line says the whole reply, the words before the call included (the last wins)
            before = _before(messages) if last.get("role") == "tool" else ""
            aloud = _aloud(f"{before} {reply}", detail, said["aloud"])
            reply += f"\n\n{spoken.OPEN}{aloud}{spoken.CLOSE}"
        for chunk in _chunks(reply) if reply else ():
            yield TextDelta(chunk)
        if call is not None:
            yield call
        yield from more
        yield Usage(input_tokens=prompt, output_tokens=_words(reply))

    @staticmethod
    def _last_person(messages: list[dict[str, Any]]) -> str:
        for m in reversed(messages):
            if m.get("role") == "user":
                return str(m.get("content") or "")
        return ""

    @staticmethod
    def _reply(text: str, offered: set[Any], said: dict[str, str]) -> tuple[str, ToolCall | None]:
        low = text.lower()
        url = URL.search(text)
        if "remember" in low and "remember" in offered:
            fact = _rest(text, "remember")
            return said["keep"], ToolCall("call_sim1", "remember", {"text": fact})
        if "brief" in low and "propose_brief" in offered:
            brief = _rest(text, "brief")
            return said["brief"], ToolCall("call_sim1", "propose_brief", {"brief": brief})
        if url and "app" in low and "add_app" in offered:
            return said["app"], ToolCall("call_sim1", "add_app", {"origin": url.group(0)})
        if ("what do you know" in low or "recall" in low) and "recall" in offered:
            query = _rest(text, "recall") if "recall" in low else text.strip()
            return said["look"], ToolCall("call_sim1", "recall", {"query": query})
        topic = text.strip()[:80] or said["that"]
        return said["echo"].format(topic=topic), None


def _before(messages: list[dict[str, Any]]) -> str:
    """Her words this turn before its last call, without their spoken line."""
    for m in reversed(messages):
        if m.get("role") == "assistant":
            return spoken.without(str(m.get("content") or ""))
    return ""


#: Her written label, "(Simulated)" or "(Simulated reply, ...)", in either language.
_LABEL = re.compile(r"\((?:Simulated|محاكاة)[^)]*\)\s*")


def _aloud(reply: str, detail: TalkDetail, label: str) -> str:
    """Her simulated spoken line, as a model would write it while speaking is on: the label said first, then
    her reply without its written labels, its first sentence for the gist, two for short, all for full."""
    said = spoken.sentences(_LABEL.sub("", reply).strip())
    keep = {"gist": 1, "short": 2, "full": len(said)}[detail]
    return " ".join([label, *said[:keep]])


#: The scripted chat's lines, each labelled simulated in the words it is written in. `aloud` starts her
#: spoken line while speaking is on.
SAID: dict[str, str] = {
    "keep": "(Simulated) I will keep that.",
    "brief": "(Simulated) Here is a brief for you to sign.",
    "app": "(Simulated) I can add that app once you sign.",
    "look": "(Simulated) Let me look.",
    "that": "that",
    "echo": "(Simulated reply, no Meta key yet.) You said: {topic}",
    "done": "(Simulated) Done. {first}",
    "aloud": "Simulated.",
}
#: The same lines when her frame asks for Arabic (ADR 0089): a draft for a native speaker to review, still
#: labelled simulated, in Arabic. What the person said is quoted between bidi isolates (FSI, PDI), so an
#: English question keeps its own order inside the Arabic line.
SAID_AR: dict[str, str] = {
    "keep": "(محاكاة) سأحتفظ بذلك.",
    "brief": "(محاكاة) هذا موجز ينتظر توقيعك.",
    "app": "(محاكاة) يمكنني إضافة هذا التطبيق بعد توقيعك.",
    "look": "(محاكاة) سأبحث في ذاكرتي.",
    "that": "ذلك",
    "echo": "(رد محاكاة، دون مفتاح Meta بعد.) رسالتك: \u2068{topic}\u2069",
    "done": "(محاكاة) تم. \u2068{first}\u2069",
    "aloud": "محاكاة.",
}

ARABIC_LETTER = re.compile("[\u0620-\u064a]")
#: Her lines in the first meeting, by what was asked (`_meeting`); the Arabic is a draft as above.
MEETING: dict[str, str] = {
    "first": (
        "(Simulated) You said: {topic} A good first step is to write down what is already decided. "
        "What has to be true when it is done?"
    ),
    "question": "(Simulated) No model thinks here yet, so I cannot answer that. Ask me again with an engine.",
    "said": "(Simulated) I heard you: {topic} With an engine behind me I would make something of it.",
}
MEETING_AR: dict[str, str] = {
    "first": (
        "(محاكاة) رسالتك: \u2068{topic}\u2069 "
        "خطوة أولى جيدة: كتابة ما تقرر حتى الآن. "
        "ما الذي يجب أن يتحقق عند الانتهاء؟"
    ),
    "question": "(محاكاة) لا يفكر نموذج هنا بعد، لذلك لا جواب لدي. بعد اختيار محرك يمكنني الإجابة.",
    "said": "(محاكاة) وصلتني كلماتك: \u2068{topic}\u2069 مع محرك خلفي يمكنني البناء عليها.",
}
