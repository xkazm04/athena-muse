"""Athena's two engine calls in a build-up (ADR 0091): writing the plan from the sentence, and reading the
person's own words as an answer. Each is one call with no tools, ledgered on the `design` surface, whose
JSON answer passes the door (plan.py, or the answer's checks here) before anything is kept. A plan the
door refuses gets one repair round with the problems; a second refusal stops the reading with them.

A new project's sentence may ask for software. That is answered with its name and no plan, because where it
is built is settled first (ADR 0104, idea.py).

An engine that cannot run, or a call that fails, raises EngineError with the reason: the build-up stops
there and says why, and nothing switches to another engine (ADR 0006, ADR 0032)."""

from __future__ import annotations

import json
import typing
from typing import Any, Literal, NamedTuple

from athena import language, told
from athena.buildup import plan as plans
from athena.buildup import rules
from athena.buildup.mend import mend
from athena.calls import call_model, first_object, json_values
from athena.connectors._fence import cut_text, wrap_untrusted
from athena.contracts import (
    ASK_TEXT_MAX,
    BUILDUP_TITLE_MAX,
    OPTION_LABEL_MAX,
    PART_LABEL_MAX,
    TWIN_WHY_MAX,
    Answer,
    BuildUpHeard,
    BuildUpPlan,
    ChannelKind,
    Locale,
    PartGlyph,
    PartSourceKind,
    Profile,
    ProfileEvidence,
    ProfileExpertise,
    ProfileHorizon,
    ProfileRecurrence,
    Question,
)
from athena.engine import Engine, EngineError
from athena.own import words as own_words
from athena.pages import can

if typing.TYPE_CHECKING:
    from athena.app import Daemon

PLAN_HEADING = "## Reading a request into a build-up plan"
SOFTWARE_HEADING = "## When the request is for software"
ONLY_PLAN_HEADING = "## This one is only planned"
TALK_HEADING = "## How the talk goes"
FACTS_MIN = 2  # questions for bare facts in a talk about something new
WORDS_HEADING = "## Reading the person's own words as an answer"
GOLDEN_LINE = "Earlier golden path: "  # a grown build-up's earlier replay, which the scripted engine reads
KEEP_KEY = "keep"  # a grown plan: the questions whose earlier answers still hold
REPAIRS = 1
LINE_MAX = 400  # what she says about somebody's own words
#: Where software is built (idea.py): still to be asked, or nowhere, because it is only planned.
Where = Literal["ask", "nowhere"]
#: What the plan is told of a project it grows that was not built up, at most.
PROJECT_HEADING = "## The project this grows, as it stands"
PROJECT_BRIEF_CHARS = 1500
PROJECT_FACTS = 20
PROJECT_FACT_CHARS = 240
PROJECT_SCHEDULES = 12


def _of(literal: Any) -> str:
    """The values the door takes, as the schema names them: what it refuses it must have been told."""
    return " | ".join(typing.get_args(literal))


_SCHEMA = f"""{{
  "reading": "one or two plain sentences to the person: what you understood",
  "heard": [{{"what": "a fact they told, by its name", "value": "its day, sum or number, as they said it"}}],
  "title": "at most {BUILDUP_TITLE_MAX} characters, a question when the request is one",
  "title_key": "optional: the title's key words, exactly as they stand in it (the date, the thing)",
  "request": "the request as you restate it, in the person's terms",
  "domain": "plain words, like Money & tax",
  "profile": {{"stakes": 0-3, "reversibility": 0-2, "unknowns": 0-2, "parties": 0-3, "sensitivity": 0-2,
    "recurrence": "{_of(ProfileRecurrence)}", "horizon": "{_of(ProfileHorizon)}",
    "expertise": "{_of(ProfileExpertise)}",
    "evidence": ["one or more of {_of(ProfileEvidence)}: the dominant first, each once"]}},
  "intake": "{" | ".join(rules.INTAKES)}",
  "archetype": "{" | ".join(rules.ARCHETYPES)}",
  "questions": [{{"id": "goal", "module": "{" | ".join(rules.MODULES)}",
    "kind": "choice | multi | scale | assume | words", "ask": "at most {ASK_TEXT_MAX} characters",
    "short": "its name in a list", "why": "what the answer changes on the page, one sentence",
    "statement": "assume only: what you will assume", "ends": ["scale only: one end", "the other"],
    "suggest": ["the suggested option's value; for multi every value you suggest"],
    "because": "why you suggest it",
    "when": [{{"question": "an earlier question's id", "op": "is | has | not",
      "value": "one of its values"}}],
    "options": [{{"value": "an_id", "label": "at most {OPTION_LABEL_MAX} characters", "detail": "optional",
      "says": "what you say once it is chosen", "required": "multi only: always chosen",
      "adds": ["part ids"], "drops": ["part ids"],
      "changes": [{{"part": "a part id", "label": "new words", "gate": true}}],
      "locked": "only if it breaks a rule: the rule in plain words"}}]}}],
  "parts": [{{"id": "an_id", "role": "source | tile | output", "label": "at most {PART_LABEL_MAX} characters",
    "detail": "optional", "kind": "sources: {" | ".join(typing.get_args(PartSourceKind))}",
    "glyph": "tiles: {" | ".join(typing.get_args(PartGlyph))}",
    "gate": "outputs: true when it waits for a signature",
    "when": [{{"question": "...", "op": "is", "value": "..."}}]}}],
  "gates": ["what always waits for the person's signature, in plain words"],
  "locks": ["each rule a locked option names"],
  "develop": {{"path": "close | reuse | grow", "why": "one sentence"}},
  "done": ["what done means, one to three lines"],
  "twin": {{"why": "at most {TWIN_WHY_MAX} characters", "channels": ["{_of(ChannelKind)}"]}}
}}"""

RULES = f"""{PLAN_HEADING}
You turn one sentence into the plan of a project the person and you build up together: a few questions,
each of which visibly changes a blueprint of what you will read (sources), the panels of the workspace
(tiles) and what the person gets (outputs). Answer with one JSON object only, in this shape:

{_SCHEMA}

Rules:
- Score the profile from the sentence. At most `2 + stakes + reversibility + unknowns + min(parties, 2) +
  sensitivity` questions (2 to 9): a ceiling, not a target. Ask fewer when you can.
- Every question must change the blueprint: at least two of its options give different parts (they add,
  drop or change a part), or a later part or question depends on its answer. Colour is not a question.
- Order the questions by module: {", ".join(rules.MODULES)}. A question may depend on an earlier answer
  (`when`).
- A question of module `after` asks how the project lives on once it is delivered; its option values are
  `close`, `reuse` or `grow`, and the person's pick decides that path.
- A part without `when` that no option adds is there from the first sketch; a part an option adds
  appears when that option is chosen; options apply in question order.
- Suggest one option per question (several for multi, each required one among them), with the reason.
- Sending, publishing, paying or moving money, submitting a filing, merging or deploying, changing
  another system, sharing personal data and inviting or scheduling people always wait for the person's
  signature: draw them as outputs with `gate`. An option that would do one on its own is locked, with
  the rule. Never rank or score people, never diagnose, treat or give legal advice, and children's data
  never leaves this computer: an option that would is locked, with the rule.
- `twin` only when the project means writing to other people as the person, in their name and voice, time
  and again (answering an inbox, chasing invoices, reaching out). It proposes a twin, a clone of theirs that
  writes those once they have set it up. Leave the key out when you only read, plan, count or remind, and
  when one message is sent once. `why`: one plain sentence to the person, what it would write and to whom;
  say it nowhere else and ask nothing about it. `channels`: only those their words name, else [].
- Read what a connected account can give instead of asking for it.
- Plain words throughout, never technical vocabulary."""

TALK = f"""{TALK_HEADING}
The person sees one question at a time, beside a page that changes with every answer. You talk as a good
friend who happens to know the trade: no praise, no jargon, no exclamation marks.

- `heard`: every fact their sentence tells already (a day, a sum, a number, a name, what may not happen), as
  they said it. Nothing you worked out or suppose. Never ask for what stands there.
- **Three or four questions**, no more: one or two are added later from what they tell. Ask only what
  changes the page: what an ordinary
  day with this looks like, what decides whether it goes well, what is fixed. What you can sensibly assume
  you assume, without a question.
- **Two of them, at least, ask for the figures without which nothing can be worked out**: the days, the
  amounts, how many there are in all. These are of kind `words`: only the person can know the answer. Ask
  plainly, several of one sort at once ("Which days are fixed, and what does each cost?"). No `suggest`, no
  `because`; `options` only for two to four likely answers of a few words, without `adds`, else [].
  Never more than two of them one after the other. First the thing itself, then the figures.
- At most two may ask what a page hangs on and people forget to say, and only when the answer changes it,
  in your own words and about their own things: which days or things are not theirs to move; when two want
  the same evening, which goes first; who else acts on this, and whether they open the page or hear it
  from the person; what the person does with it on an ordinary day, and where they are then; what must
  never be missed, however small; which kinds of things there are. What you can work out by playing an
  ordinary day through you propose instead: as a question of kind `assume`, or not at all.
- When two things they said do not go together, that is a question.
- A question of module `after` only when they spoke of what comes later.

{{can}}

When what they want hangs on something a page cannot do, say so in `reading` in one plain sentence, and let
a question be how it works all the same, with ways through that a page can do as its options."""


def talk_rules() -> str:
    return TALK.replace("{can}", can.text())


SOFTWARE = f"""{SOFTWARE_HEADING}
Software is files in a folder, so where it is built is settled before anything is planned. When what the
person wants to have in the end is software that somebody has to write or change (an app, a website, a
game, a script, a browser extension), write no plan. Answer with this JSON object only:

{{"reading": "one or two plain sentences: what you understood they want to have",
  "software": {{"name": "a short name, at most {BUILDUP_TITLE_MAX} characters", "new": true or false}}}}

`new` is false when they speak of software of theirs that is there already. A request to choose, compare,
buy, set up, plan, watch, review or write about software is not one for software, and neither is one for
a document, a table, a schedule, a picture or work in services that exist: for those, write the plan."""

ONLY_PLAN = f"""{ONLY_PLAN_HEADING}
The request is for software, and the person chose to plan it here without building it. Plan the thinking:
what it should do, for whom, what comes first, what it would take. What they get is that, a brief or a
decision, never the software: nowhere say or draw that it is built, runs or is delivered."""


def about_project(daemon: Daemon, space_id: str) -> str:
    """What a project that was not built up is, for the plan that grows it: its name, its brief, its kinds of
    record with their counts, its schedules' names and the facts signed into its own memory, fenced as
    outside text (a record or a fact may hold a stranger's words). Nothing of core or of another project."""
    space = daemon.spaces.get(space_id)
    lines = [f"Name: {space['name']}"]
    if space["brief"]:
        lines.append("Brief:\n" + cut_text(space["brief"], PROJECT_BRIEF_CHARS))
    kinds = [f"{kind} ({daemon.records.count(space_id, kind)})" for kind in daemon.records.kinds(space_id)]
    if kinds:
        lines.append("Kinds of record it keeps, with how many: " + ", ".join(kinds))
    held = own_words.held(daemon, space_id)
    if held is not None:
        mine = [f"{name} ({n})" for name, n in own_words.counts(held)]
        lines.append("What it keeps that is its own, with how many: " + ", ".join(mine or ["nothing yet"]))
        counted = [x["label"] for x in (*held.own["figures"], *held.own["lists"])]
        if counted:
            lines.append("What it works out from that: " + ", ".join(counted))
    schedules = [r["name"] for r in daemon.routines.of_space(space_id)]
    if schedules:
        lines.append(
            "Its schedules: " + cut_text("; ".join(schedules[:PROJECT_SCHEDULES]), PROJECT_BRIEF_CHARS)
        )
    facts = daemon.memory.page(space_id, "fact", PROJECT_FACTS)["rows"]
    if facts:
        lines.append("Facts kept about it:")
        lines += [f"- {cut_text(f['line'], PROJECT_FACT_CHARS)}" for f in facts]
    return wrap_untrusted("\n".join(lines), "project")


def _frame(
    *,
    connected: list[str],
    profile: Profile | None,
    earlier: BuildUpPlan | None,
    memory: list[Answer] | None,
    about: str | None = None,
    repeats: bool = False,
    where: Where | None = None,
    locale: Locale = "en",
) -> str:
    # what a project keeps on asking in a later round is only what changed: no talk from the beginning
    lines = [RULES, "", talk_rules() if earlier is None and about is None else can.text(), ""]
    if where is not None:
        lines += [SOFTWARE if where == "ask" else ONLY_PLAN, ""]
    if (words := language.json_lines(locale)) is not None:  # ADR 0089: her questions in the person's language
        lines += [words, ""]
    lines.append("Connected accounts you can read: " + (", ".join(connected) if connected else "none") + ".")
    if profile is not None:
        lines += [
            "",
            "The person corrected how you read the request. Use this profile as given:",
            json.dumps(profile, ensure_ascii=False),
        ]
    if about is not None:
        lines += [
            "",
            PROJECT_HEADING,
            "This build-up grows a project that was not built up before. The person's sentence says what its",
            "next round is for: ask only what that round changes.",
            about,
        ]
    if earlier is not None:
        opening = (
            "This build-up repeats a project kept as a playbook. Ask what the person's sentence changes:"
            if repeats
            else "This build-up grows a project that was built up before. Ask only what changed:"
        )
        lines += [
            "",
            opening + " keep the",
            f"ids of parts and questions that still hold, and list under `{KEEP_KEY}` the questions whose",
            "earlier answer still holds; they are not asked again.",
            "The earlier plan:",
            json.dumps(earlier, ensure_ascii=False),
            "Its answers:",
            json.dumps([{"question": a["question"], "values": a["values"]} for a in memory or []]),
        ]
        if "example" in earlier:
            lines.append(GOLDEN_LINE + earlier["example"]["id"])
    lines += ["", told.today()]  # else "by Friday" is reckoned from whatever day the model takes for today
    return "\n".join(lines)


def plan_messages(
    sentence: str,
    *,
    connected: list[str],
    profile: Profile | None = None,
    earlier: BuildUpPlan | None = None,
    memory: list[Answer] | None = None,
    about: str | None = None,
    repeats: bool = False,
    where: Where | None = None,
    locale: Locale = "en",
) -> list[dict[str, Any]]:
    frame = _frame(
        connected=connected,
        profile=profile,
        earlier=earlier,
        memory=memory,
        about=about,
        repeats=repeats,
        where=where,
        locale=locale,
    )
    return [{"role": "system", "content": frame}, {"role": "user", "content": sentence}]


def keep_of(raw: Any) -> list[str]:
    """A grown plan's `keep`: the question ids whose earlier answers it keeps."""
    found = raw.get(KEEP_KEY) if isinstance(raw, dict) else None
    return [k for k in found if isinstance(k, str)] if isinstance(found, list) else []


def write_plan(
    daemon: Daemon,
    engine: Engine,
    space_id: str,
    sentence: str,
    *,
    connected: list[str],
    profile: Profile | None = None,
    earlier: BuildUpPlan | None = None,
    memory: list[Answer] | None = None,
    about: str | None = None,
    repeats: bool = False,
    where: Where | None = None,
) -> tuple[plans.Read | plans.Software, list[str]]:
    """The plan, and for a grown one the questions it keeps; or, while `where` it is built is still to be
    asked, that the request is for software. EngineError when the engine fails or the door refuses the plan
    after the repair round."""
    messages = plan_messages(
        sentence,
        connected=connected,
        profile=profile,
        earlier=earlier,
        memory=memory,
        about=about,
        repeats=repeats,
        where=where,
        locale=language.of(daemon.settings),
    )
    new = earlier is None and about is None and not engine.simulated
    first: tuple[plans.Read, list[str]] | None = None  # good but for the questions it does not ask
    for attempt in range(REPAIRS + 1):
        text = call_model(daemon, engine, space_id, messages, "design", "buildup:plan")
        if where == "ask" and (found := plans.software(first_object(text, "software"))) is not None:
            return found, []
        raw = first_object(text, "questions")
        result = plans.read(mend(raw), profile=profile, connected=connected)
        if result.plan is not None:
            facts = sum(q["kind"] == "words" for q in result.plan["questions"])
            if not new or facts >= FACTS_MIN or attempt == REPAIRS:
                return result, keep_of(raw)
            first = (result, keep_of(raw))
            few = f"it asks {facts} question(s) of kind `words`; at least {FACTS_MIN} must ask for figures"
            result = result._replace(problems=[few])
        elif first is not None:
            return first
        if attempt == REPAIRS:
            raise EngineError(
                "She could not write a plan under the schema: " + "; ".join(result.problems[:3])
            )
        messages = [
            *messages,
            {"role": "assistant", "content": text},
            {
                "role": "user",
                "content": "That plan was refused: "
                + "; ".join(result.problems)
                + ". Answer with the corrected JSON object only.",
            },
        ]
    raise EngineError("She could not write a plan")  # pragma: no cover - the loop returns or raises


class Talk(NamedTuple):
    """What she is told of the talk when she reads somebody's own words."""

    sentence: str
    heard: list[BuildUpHeard]
    later: list[Question]  # the questions that apply and are still open, after this one
    more: bool  # whether she may still add a question of her own


def words_messages(
    question: Question, suggest: list[str], text: str, locale: Locale = "en", talk: Talk | None = None
) -> list[dict[str, Any]]:
    many = "one or more values" if rules.takes_many(question) else "exactly one value"
    if question["kind"] == "words":
        many = "one value or none"
    lines = [
        WORDS_HEADING,
        "You are Athena, making a page of their own with somebody. They answered your question in their own",
        "words. Read all of it: words that choose none of the options are as good an answer as any.",
    ]
    if talk is not None:
        lines.append(f"What they first said: {json.dumps(talk.sentence, ensure_ascii=False)}")
        if talk.heard:
            lines.append(
                "What you know by now: " + "; ".join(f"{h['what']}: {h['value']}" for h in talk.heard)
            )
    lines += [
        f"Question: {question['ask']}",
        f"Kind: {question['kind']} ({many})",
        "Options (value: label); a locked one is never chosen:",
        *_offered(question),
        "Suggested: " + ", ".join(suggest),
    ]
    if talk is not None and talk.later:
        lines.append("You would ask next:")
        for q in talk.later:
            lines.append(f"* {q['id']} ({q['kind']}): {q['ask']}")
            lines += [f"  - {o['value']}: {o['label']}" for o in q["options"] if "locked" not in o]
    lines += [
        "",
        can.text(),
        "",
        "Answer with one JSON object only:",
        '{"values": ["an option value", ...], "heard": [{"what": "...", "value": "..."}], "line": "...",',
        ' "open": true or false, "answered": {"a later question": ["its values"]},',
        ' "rest": {"a later question": "..."}, "next": null}',
        "- `values`: the options their words choose, [] when they choose none. Never one they did not mean.",
        "- `heard`: every fact in these words, asked for or not: a day, a sum, a number, a name, a habit,",
        "  what must not happen. Each by its name in a few words, its value as they said it. Nothing you",
        "  worked out yourself.",
        "  What puts right something you know already has the same name as there.",
        "- `open`: true when your question is still not answered by what they said.",
        "- `line`: one or two short sentences to them, no question, no praise: what you understood; when it",
        "  is still open, say what is, and what you go on with until they say otherwise, your suggestion.",
        "  When what they want is something a page cannot do, say so here plainly.",
        "- `answered`: which of the later questions these words answer too; for one of kind words that they",
        "  have told already, []. Those are not asked any more. Leave out what they do not answer.",
        "- `rest`: a later question of kind words they have told a part of, asked anew: only for the part",
        "  you still do not know, never again for what they said. {} when there is none.",
    ]
    if talk is not None and talk.more:
        lines += [
            "- `next`: only when two things they said do not go together, or when a page cannot do what they",
            '  want and they must choose how it works all the same: {"ask": "one question", "why": "what the',
            '  answer changes on the page", "options": ["two to four short answers a page can hold"]}.',
            "  Else null.",
        ]
    if (words := language.json_lines(locale)) is not None:  # ADR 0089: her line in the person's language
        lines.append(words)
    lines += ["", told.today()]
    return [{"role": "system", "content": "\n".join(lines)}, {"role": "user", "content": text}]


def _offered(question: Question) -> list[str]:
    out = []
    for o in question["options"]:
        lock = f" [locked: {o['locked']}]" if "locked" in o else ""
        out.append(f"- {o['value']}: {o['label']}{lock}")
    return out


def check_values(question: Question, values: list[str]) -> str | None:
    """Why these values are not an answer to the question; None when they are."""
    by_value = {o["value"]: o for o in question["options"]}
    if not values:
        if question["kind"] == "words":  # their words are the answer, or it stays open
            return None
        return "choose at least one option"
    for v in values:
        if v not in by_value:
            return f"{v[:32]} is not one of the options"
        if "locked" in by_value[v]:
            return str(by_value[v]["locked"])
    if not rules.takes_many(question) and len(values) != 1:
        return "choose exactly one option"
    if len(set(values)) != len(values):
        return "choose each option once"
    return None


class Words(NamedTuple):
    """What somebody's own words came to. Words that choose nothing are no error: `values` is empty."""

    values: list[str]
    line: str  # what she says to them
    heard: tuple[dict[str, str], ...]
    answered: dict[str, list[str]]  # later questions they answered too
    rest: dict[str, str]  # later questions they told a part of, asked for the rest alone
    next: Question | None  # one more question, not in the plan yet


def _next(raw: Any, module: Any) -> Question | None:
    """A question she adds, when it is whole; one that is not is not asked."""
    if not isinstance(raw, dict):
        return None
    given = [o for o in raw["options"] if isinstance(o, str)] if isinstance(raw.get("options"), list) else []
    return more(raw.get("ask"), raw.get("why"), given, module)


def more(ask: Any, why: Any, options: list[str], module: Any) -> Question | None:
    """A question for the person's own words, from what a model gave; None when it cannot be asked."""
    ask, why = (" ".join(x.split()) if isinstance(x, str) else "" for x in (ask, why))
    if not 1 <= len(ask) <= ASK_TEXT_MAX or not 1 <= len(why) <= plans.TEXT_MAX:
        return None
    labels = [x for x in (" ".join(o.split()) for o in options) if 1 <= len(x) <= OPTION_LABEL_MAX]
    return {
        "id": "",
        "module": module,
        "kind": "words",
        "ask": ask,
        "why": why,
        "suggest": [],
        "because": "",
        "options": [{"value": f"o{i}", "label": x} for i, x in enumerate(labels[: plans.QUICK_MAX], 1)],
    }


def _chosen(question: Question, raw: Any) -> list[str]:
    """The values of an answer that hold for this question; [] when they are no answer to it."""
    values = list(dict.fromkeys(v for v in raw if isinstance(v, str))) if isinstance(raw, list) else []
    there = {o["value"] for o in question["options"] if "locked" not in o}
    values = [v for v in values if v in there]
    if values and rules.takes_many(question):
        values += [o["value"] for o in question["options"] if o.get("required") and o["value"] not in values]
    return values if check_values(question, values) is None else []


def read_words(
    daemon: Daemon,
    engine: Engine,
    space_id: str,
    question: Question,
    suggest: list[str],
    text: str,
    talk: Talk | None = None,
) -> Words:
    """What the person's own words tell and choose. EngineError only when the engine fails: an answer of hers
    that cannot be read is as if the words chose nothing, since they are kept either way."""
    answer = call_model(
        daemon,
        engine,
        space_id,
        words_messages(question, suggest, text, language.of(daemon.settings), talk),
        "design",
        "buildup:words",
    )
    found = next((v for v in json_values(answer, "values") if isinstance(v, dict) and "values" in v), None)
    if found is None:
        return Words([], "", (), {}, {}, None)
    line, later = found.get("line"), {q["id"]: q for q in talk.later} if talk is not None else {}
    answered: dict[str, list[str]] = {}
    for qid, values in found["answered"].items() if isinstance(found.get("answered"), dict) else ():
        q = later.get(qid)
        if q is not None and ((held := _chosen(q, values)) or q["kind"] == "words"):
            answered[qid] = held
    rest = found["rest"] if isinstance(found.get("rest"), dict) else {}
    asks = {k: " ".join(v.split()) for k, v in rest.items() if isinstance(v, str)}
    return Words(
        _chosen(question, found.get("values")),
        " ".join(line.split())[:LINE_MAX] if isinstance(line, str) else "",
        plans.heard(found.get("heard")),
        answered,
        {
            k: v
            for k, v in asks.items()
            if k in later
            and k not in answered
            and later[k]["kind"] == "words"
            and 1 <= len(v) <= ASK_TEXT_MAX
        },
        _next(found.get("next"), question["module"]) if talk is not None and talk.more else None,
    )
