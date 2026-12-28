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
from typing import Any, Literal

from athena import language
from athena.buildup import plan as plans
from athena.buildup import rules
from athena.calls import call_model, first_object, json_values
from athena.connectors._fence import cut_text, wrap_untrusted
from athena.contracts import (
    ASK_TEXT_MAX,
    BUILDUP_TITLE_MAX,
    OPTION_LABEL_MAX,
    PART_LABEL_MAX,
    Answer,
    BuildUpPlan,
    Locale,
    PartGlyph,
    PartSourceKind,
    Profile,
    Question,
)
from athena.engine import Engine, EngineError
from athena.own import words as own_words

if typing.TYPE_CHECKING:
    from athena.app import Daemon

PLAN_HEADING = "## Reading a request into a build-up plan"
SOFTWARE_HEADING = "## When the request is for software"
ONLY_PLAN_HEADING = "## This one is only planned"
WORDS_HEADING = "## Reading the person's own words as an answer"
GOLDEN_LINE = "Earlier golden path: "  # a grown build-up's earlier replay, which the scripted engine reads
KEEP_KEY = "keep"  # a grown plan: the questions whose earlier answers still hold
REPAIRS = 1
#: Where software is built (idea.py): still to be asked, or nowhere, because it is only planned.
Where = Literal["ask", "nowhere"]
#: What the plan is told of a project it grows that was not built up, at most.
PROJECT_HEADING = "## The project this grows, as it stands"
PROJECT_BRIEF_CHARS = 1500
PROJECT_FACTS = 20
PROJECT_FACT_CHARS = 240
PROJECT_SCHEDULES = 12

_SCHEMA = f"""{{
  "reading": "one or two plain sentences: how you read the request",
  "title": "at most {BUILDUP_TITLE_MAX} characters, a question when the request is one",
  "title_key": "optional: the title's key words, exactly as they stand in it (the date, the thing)",
  "request": "the request as you restate it, in the person's terms",
  "domain": "plain words, like Money & tax",
  "profile": {{"stakes": 0-3, "reversibility": 0-2, "unknowns": 0-2, "parties": 0-3, "sensitivity": 0-2,
    "recurrence": "one_off | recurring | ongoing", "horizon": "hours | weeks | months",
    "expertise": "novice | practitioner | expert", "evidence": ["the dominant kind first", ...]}},
  "intake": "{" | ".join(rules.INTAKES)}",
  "archetype": "{" | ".join(rules.ARCHETYPES)}",
  "questions": [{{"id": "goal", "module": "{" | ".join(rules.MODULES)}",
    "kind": "choice | multi | scale | assume", "ask": "at most {ASK_TEXT_MAX} characters",
    "short": "its name in a list", "why": "Why I ask: what the answer changes",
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
  "done": ["what done means, one to three lines"]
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
- Read what a connected account can give instead of asking for it.
- Plain words throughout, never technical vocabulary."""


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
    lines = [RULES, ""]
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
    for attempt in range(REPAIRS + 1):
        text = call_model(daemon, engine, space_id, messages, "design", "buildup:plan")
        if where == "ask" and (found := plans.software(first_object(text, "software"))) is not None:
            return found, []
        raw = first_object(text, "questions")
        result = plans.read(raw, profile=profile, connected=connected)
        if result.plan is not None:
            return result, keep_of(raw)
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


def words_messages(
    question: Question, suggest: list[str], text: str, locale: Locale = "en"
) -> list[dict[str, Any]]:
    many = "one or more values" if rules.takes_many(question) else "exactly one value"
    lines = [
        WORDS_HEADING,
        "The person answered a question in their own words. Read which options their words choose.",
        f"Question: {question['ask']}",
        f"Kind: {question['kind']} ({many})",
        "Options (value: label); a locked one is never chosen:",
    ]
    for o in question["options"]:
        lock = f" [locked: {o['locked']}]" if "locked" in o else ""
        lines.append(f"- {o['value']}: {o['label']}{lock}")
    lines.append("Suggested: " + ", ".join(suggest))
    lines.append(
        'Answer with one JSON object only: {"values": ["an option value", ...], "line": "one plain sentence: '
        'how you read their words"}'
    )
    if (words := language.json_lines(locale)) is not None:  # ADR 0089: her line in the person's language
        lines.append(words)
    return [{"role": "system", "content": "\n".join(lines)}, {"role": "user", "content": text}]


def check_values(question: Question, values: list[str]) -> str | None:
    """Why these values are not an answer to the question; None when they are."""
    by_value = {o["value"]: o for o in question["options"]}
    if not values:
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


def read_words(
    daemon: Daemon, engine: Engine, space_id: str, question: Question, suggest: list[str], text: str
) -> tuple[list[str], str]:
    """The options the person's words choose, and her line about it; EngineError when the engine fails
    or its answer is not an answer to the question."""
    answer = call_model(
        daemon,
        engine,
        space_id,
        words_messages(question, suggest, text, language.of(daemon.settings)),
        "design",
        "buildup:words",
    )
    found = next((v for v in json_values(answer, "values") if isinstance(v, dict) and "values" in v), None)
    values = found.get("values") if found is not None else None
    if not isinstance(values, list) or not all(isinstance(v, str) for v in values):
        raise EngineError("She could not read your words as one of the options; choose one, or say it again")
    values = list(dict.fromkeys(values))
    if rules.takes_many(question):
        values += [o["value"] for o in question["options"] if o.get("required") and o["value"] not in values]
    why = check_values(question, values)
    if why is not None:
        raise EngineError(
            f"She read your words as an answer she cannot take ({why}); choose one, or say it again"
        )
    line = found.get("line") if found is not None else None
    return values, " ".join(line.split())[:240] if isinstance(line, str) else ""
