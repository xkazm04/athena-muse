"""A build-up from the sentence to the signature (ADR 0080, ADR 0091).

`start` keeps the sentence; the first `say` has the engine write the plan (`reading.write_plan`), which
the door (`plan.read`) checks and completes; then the person answers, has Athena decide or assume, or
answers in their own words (`say` with a question), and each answer prunes what no longer applies.
Every read computes the wire view from what is kept (`view`). `sign` takes the revision the person saw,
creates the project (or updates the one it grows), keeps its brief, its record kinds and its workspace
spec, makes it the active project, and on a real engine arranges the report again when the project already
keeps records.

A sentence that asks for software gets no plan at first: she asks where it is built (ADR 0104, idea.py),
and what follows is a folder's onboarding (adopt.py), or a plan that promises nothing built.
"""

from __future__ import annotations

import json
import logging
import typing
from collections.abc import Iterable, Iterator, Mapping
from typing import Any, cast

from athena import admission
from athena import engine as engine_mod
from athena.buildup import behind, reading, rules
from athena.buildup import blueprint as bp
from athena.buildup import plan as plans
from athena.buildup.store import BuildUps, Kept, brief_of
from athena.clock import mint, now_iso
from athena.codes import said
from athena.consult import run as consult_run
from athena.consult import store as consult_store
from athena.contracts import (
    BRIEF_MAX,
    BUILDUP_SENTENCE_MAX,
    NAME_MAX,
    Answer,
    AnswerSource,
    BuildUp,
    BuildUpHeard,
    BuildUpPlan,
    BuildUpSigned,
    EngineId,
    KindPayload,
    PlanTwin,
    Profile,
    Question,
    RecordKind,
    WorkspaceSpec,
)
from athena.develop import decisions, playbook
from athena.develop.history import put_state
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.needs import lifecycle
from athena.report import vocab
from athena.settings import ACTIVE_SPACE_KEY
from athena.twins import propose

if typing.TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

NOTE_MAX = 600  # the person's own words on an answer
PAYLOAD_MAX = 20_000  # what a registered kind sends, as JSON
MORE_MAX = 2  # questions her reading of somebody's own words may add to one talk
CHUNK_WORDS = 4  # her narration streams a few words at a time


def store(daemon: Daemon) -> BuildUps:
    return BuildUps(daemon.store)


def _plan(kept: Kept) -> BuildUpPlan | None:
    return cast("BuildUpPlan | None", kept.get("plan"))


def _answers(kept: Kept) -> list[Answer]:
    return cast("list[Answer]", kept.get("answers", []))


def _current(plan: BuildUpPlan, answers: list[Answer]) -> Question | None:
    given = bp.given_of(answers)
    return next((q for q in bp.applicable(plan, given) if q["id"] not in given), None)


def _twin(daemon: Daemon, kept: Kept) -> PlanTwin | None:
    """The twin its paper proposes: the plan's, as long as the project it grows has none of its own."""
    plan, grows = _plan(kept), kept.get("grows")
    if grows and kept.get("state") != "signed" and daemon.twins.of_space(grows) is not None:
        return None
    return plan.get("twin") if plan is not None else None


def _onboards(kept: Kept) -> bool:
    """It sets up work in a folder: one the person pointed at, or one its signature makes."""
    return bool(kept.get("adopts") or kept.get("makes"))


def unplaced(kept: Kept) -> bool:
    """It asks for software and the person has not said yet where that is built (ADR 0104)."""
    return bool(kept.get("software")) and not _onboards(kept) and not kept.get("only_plan")


def _settle(kept: Kept) -> None:
    plan = _plan(kept)
    if kept.get("state") == "signed":
        return
    if plan is None:
        kept["state"] = "reading"
    else:
        kept["state"] = "asking" if _current(plan, _answers(kept)) is not None else "ready"


def view(daemon: Daemon, kept: Kept) -> BuildUp:
    """The build-up as the wire carries it, computed from what is kept."""
    plan, answers = _plan(kept), _answers(kept)
    out: dict[str, Any] = {
        "id": kept["id"],
        "sentence": kept["sentence"],
        "state": kept["state"],
        "rev": kept["rev"],
        "answers": answers,
        "blueprint": {"parts": [], "links": []},
        "carry": [],
        "engine": kept["engine"],
        "simulated": kept["simulated"],
        "created": kept["created"],
        "updated": kept["updated"],
    }
    for key in ("last", "grows", "adopts", "reuses", "space_id", "stopped", "page_space", "says"):
        if kept.get(key) is not None:
            out[key] = kept[key]
    if "page_space" not in out and kept.get("grows") and not _onboards(kept):
        out["page_space"] = kept["grows"]  # its page is there already
    if kept.get("heard"):
        out["heard"] = kept["heard"]
    if kept.get("software"):
        from athena.buildup import idea  # here: idea is built on this module

        idea.place_of(daemon, kept, out)
    if plan is None:
        return cast("BuildUp", out)
    signed = kept["state"] == "signed"
    blue = bp.blueprint(plan, answers, signed=signed)
    picture = bp.picture(plan, answers, blue, engine_mod.LABELS[cast("EngineId", kept["engine"])])
    how = {a["question"]: a["source"] for a in answers}
    for qid, why in kept.get("decided", {}).items():
        q = bp.question_of(plan, qid)
        if q is not None and how.get(qid) == "athena":
            picture["does"].append(f"{why}: {q.get('short') or q['ask']}")
    shown = {**plan, "develop": bp.develop_of(plan, answers)}  # their answer about afterwards stands
    if _twin(daemon, kept) is None:
        shown.pop("twin", None)
    out.update(plan=shown, blueprint=blue, picture=picture, carry=bp.carry(plan, answers))
    current = _current(plan, answers)
    if current is not None and not signed:
        out["current"] = current["id"]
        if heard := _just_heard(kept):
            shown["questions"] = [
                {**q, "heard": heard} if q["id"] == current["id"] else q for q in plan["questions"]
            ]
    drafting = behind.drafting(kept)
    if drafting:
        out["drafting"] = True
    if kept["state"] in ("ready", "signed") and not drafting:
        out["signature"] = bp.signature(plan, answers, blue, kept["rev"])
        if kept.get("brief_kept"):
            out["signature"]["brief_kept"] = True
        behind.on_paper(kept, out["signature"])
    if not signed:
        out["previews"] = bp.previews(plan, answers)
    if _onboards(kept):  # LIFECYCLE.md, 6: a folder's onboarding has its own picture and signature lines
        from athena.buildup import adopt  # here: adopt is built on this module

        adopt.dress(kept, out)
    return cast("BuildUp", out)


def _just_heard(kept: Kept) -> list[dict[str, str]]:
    """What they told last, for the question that comes after it."""
    heard = cast("list[BuildUpHeard]", kept.get("heard", []))
    last = [h for h in heard if h["question"] == kept.get("last", {}).get("question", "")]
    return [{"what": h["what"], "value": h["value"]} for h in last]


# --- starting ------------------------------------------------------------------------------------------


def _engine_id(daemon: Daemon, keys: KeyStore, space_id: str) -> EngineId:
    """The engine that will read: the project's own when it grows one that has one, else Settings'."""
    own = daemon.spaces.engine_of(space_id) if space_id else None
    if own is not None and engine_mod.known(own[0]) is not None:
        return cast("EngineId", engine_mod.known(own[0]))
    try:
        return engine_mod.choose(keys, daemon.settings.engine_choice())
    except EngineError:
        return "scripted"


def _carry(kept: Kept, plan: Any, answers: list[Answer], first: dict[str, str]) -> None:
    """An earlier plan and its answers, for this build-up to start from. Who first gave an answer the
    person did not is kept: carried over, it says so (decided.py), for as long as it is carried."""
    kept["earlier"], kept["memory"] = plan, answers
    gave: dict[str, str] = {a["question"]: a["source"] for a in answers}
    by = {q: first.get(q) if how == "memory" else how for q, how in gave.items()}
    kept["was"] = {q: how for q, how in by.items() if how in ("athena", "assumed")}


def _from_playbook(daemon: Daemon, kept: Kept, reuses: Any) -> None:
    """A build-up that repeats a playbook (ADR NEXT-af): its plan is the earlier one, its answers come in
    as remembered, and the run is counted. What the signature gives the project is kept here, so a
    playbook deleted meanwhile changes nothing."""
    if not isinstance(reuses, str):
        raise ApiError("bad_request", "reuses names a playbook by its id")
    books = playbook.Playbooks(daemon)
    book = books.get(reuses)  # unknown_ref for one that is not there
    shape = {k: book[k] for k in ("intake", "archetype", "parts", "questions", "gates", "locks")}
    _carry(kept, shape, book["answers"], {})
    kept["reuses"] = book["id"]
    kept["playbook"] = {
        "title": book["title"],
        "kinds": book.get("kinds", []),
        "caps": book.get("caps", {}),
    }
    books.ran(book["id"])


def start(daemon: Daemon, keys: KeyStore, sentence: Any, grows: Any = None, reuses: Any = None) -> BuildUp:
    """Keeps the sentence; nothing runs until the first `say`. `grows` names a project to grow: the
    earlier build-up's plan and answers come along, so only what changed is asked. `reuses` names a
    playbook the new project repeats, never together with `grows`."""
    if not isinstance(sentence, str) or not 1 <= len(sentence.strip()) <= BUILDUP_SENTENCE_MAX:
        raise ApiError("bad_request", f"say what you need in 1 to {BUILDUP_SENTENCE_MAX} characters")
    kept: Kept = {"sentence": " ".join(sentence.split()), "state": "reading", "answers": []}
    if grows is not None and reuses is not None:
        raise ApiError("bad_request", "a build-up grows a project or repeats a playbook, not both")
    if grows is not None:
        if not isinstance(grows, str):
            raise ApiError("bad_request", "grows names a project by its id")
        daemon.spaces.get(grows)  # unknown_ref for a project that is not there
        daemon.spaces.ensure_open(grows, "it cannot grow")
        kept["grows"] = grows
        spec = store(daemon).workspace(grows)
        if spec is not None:
            try:
                earlier = store(daemon).get(spec["buildup_id"])
            except ApiError:
                earlier = None
            if earlier is not None and earlier.get("plan") is not None:
                # an answer the person forgot at delivery is asked again, never carried (develop/decisions.py)
                gone = decisions.forgotten(daemon, grows, spec["buildup_id"])
                answers = [a for a in earlier.get("answers", []) if a["question"] not in gone]
                _carry(kept, earlier["plan"], answers, earlier.get("was", {}))
    engine_id = _engine_id(daemon, keys, grows or "")
    kept.update(engine=engine_id, simulated=engine_id == "scripted")
    with daemon.store.tx():
        if reuses is not None:
            _from_playbook(daemon, kept, reuses)
        if grows is None:  # the page she talks about has a place from the first sentence on
            kept["page_space"] = lifecycle.start(daemon, kept["sentence"], talk=True)["id"]
        return view(daemon, store(daemon).create(kept))


# --- what Athena reads -------------------------------------------------------------------------------


def _connected(daemon: Daemon) -> list[str]:
    try:
        listed = daemon.connectors.connections()["connections"]
    except Exception:  # a connector this version names but has not built answers nothing to read
        return []
    return [c["kind"] for c in listed if c.get("status") == "connected"]


def _answer(question: str, values: list[str], source: AnswerSource, **more: Any) -> Answer:
    out: dict[str, Any] = {"question": question, "values": values, "source": source}
    out.update({k: v for k, v in more.items() if v is not None})
    out["at"] = now_iso()
    return cast("Answer", out)


def _settled(
    plan: BuildUpPlan, answers: list[Answer], decided: dict[str, str]
) -> tuple[list[Answer], list[str]]:
    """The answers pruned of those whose question no longer applies, with what Athena decides without
    asking answered whenever its question applies (an answer can bring one back); answers the pruned."""
    answers, pruned = bp.prune(plan, answers)
    while True:
        given = bp.given_of(answers)
        missing = [q for q in bp.applicable(plan, given) if q["id"] in decided and q["id"] not in given]
        if not missing:
            return answers, pruned
        answers = answers + [_answer(q["id"], bp.suggested(q), "athena") for q in missing]
        answers, more = bp.prune(plan, answers)
        pruned += more


def _takes(question: Question, payload: KindPayload) -> bool:
    """Whether what the person did on the stage still speaks of this question: it has material, and every
    item, bucket and verdict the payload names is still there."""
    material = question.get("material")
    if material is None:
        return False
    items = {i["id"] for i in material["items"]} | {o["value"] for o in question["options"]}
    buckets = payload.get("buckets", {})
    verdicts = payload.get("verdicts", {})
    named = [
        *payload.get("order", []),
        *(x for held in buckets.values() for x in held),
        *verdicts,
        *(m["item"] for m in payload.get("marks", [])),
        *payload.get("corrections", {}),
    ]
    return (
        set(named) <= items
        and set(buckets) <= set(material.get("buckets") or ("must", "nice", "off"))
        and set(verdicts.values()) <= set(material.get("verdicts") or ("keep", "borrow", "elsewhere"))
    )


def _apply_plan(kept: Kept, result: plans.Read, keep: list[str], engine: Engine) -> str:
    """The new plan in place; answers that still fit carry over, a grown project's kept answers come from
    its earlier round, and what Athena decides without asking is answered. Answers her summary."""
    plan = cast("BuildUpPlan", result.plan)
    answers: list[Answer] = []
    for a in _answers(kept):  # a plan written again (a corrected profile): what still fits stays
        q = bp.question_of(plan, a["question"])
        if q is not None and reading.check_values(q, a["values"]) is None:
            payload = a.get("payload")
            if payload is not None and not _takes(q, payload):
                a = cast("Answer", {k: v for k, v in a.items() if k != "payload"})
            answers.append(a)
    memory = {a["question"]: a for a in cast("list[Answer]", kept.get("memory", []))}
    for qid in keep:
        q, earlier = bp.question_of(plan, qid), memory.get(qid)
        if (
            q is not None
            and earlier is not None
            and qid not in {a["question"] for a in answers}
            and reading.check_values(q, earlier["values"]) is None
        ):
            payload = earlier.get("payload")
            answers.append(
                _answer(
                    qid,
                    list(earlier["values"]),
                    "memory",
                    note=earlier.get("note"),
                    payload=payload if payload is not None and _takes(q, payload) else None,
                )
            )
    answers, _ = _settled(plan, answers, result.decided)
    kept.update(plan=plan, answers=answers, decided=dict(result.decided), engine=engine.id)
    kept["simulated"] = engine.simulated
    kept.pop("stopped", None)
    kept.pop("last", None)
    _settle(kept)
    asked = [q for q in plan["questions"] if q["id"] not in result.decided]
    ceiling = plan["budget"]["ceiling"]
    line = f"I'll ask {len(asked)} question{'s' if len(asked) != 1 else ''}, within a budget of {ceiling}."
    remembered = sum(1 for a in answers if a["source"] == "memory")
    if remembered:
        line += f" {remembered} answer{'s' if remembered != 1 else ''} carry over from the last round."
    if result.decided:
        n = len(result.decided)
        line += f" I decided {n} myself; you can change {'them' if n > 1 else 'it'}."
    # she says in one sentence that a twin could write there; the paper holds it, and nothing is asked
    says = f"{result.reading} {plan['twin']['why'] if 'twin' in plan else ''}".strip()
    kept["says"] = says
    remember(kept, result.heard, "", kept["sentence"])
    if result.dropped:
        line += f" {len(result.dropped)} changed nothing in the blueprint, so I won't ask."
    return f"{says} {line}".strip()


def remember(kept: Kept, facts: Iterable[Mapping[str, str]], question: str, words: str) -> None:
    """Keeps what they told, each fact by its name: told again, it takes the place of the earlier one."""
    heard = cast("list[BuildUpHeard]", kept.get("heard", []))
    for f in facts:
        heard = [h for h in heard if h["what"].casefold() != f["what"].casefold()]
        heard.append({"what": f["what"], "value": f["value"], "question": question, "words": words})
    kept["heard"] = heard


def _chunks(text: str) -> Iterator[str]:
    words = text.split(" ")
    for i in range(0, len(words), CHUNK_WORDS):
        yield " ".join(words[i : i + CHUNK_WORDS]) + (" " if i + CHUNK_WORDS < len(words) else "")


def say(daemon: Daemon, keys: KeyStore, buildup_id: str, body: dict[str, Any]) -> Iterator[dict[str, Any]]:
    """One reading, as NDJSON events (start, text, the build-up, done; error when the engine stops).
    With nothing, Athena reads the sentence and writes the plan (again after `stopped`); with `profile`,
    the person's correction of how she read it, she writes it again under that profile; with `question`
    and `text`, she reads the person's own words as the answer to that question. Validates first."""
    kept = store(daemon).get(buildup_id)
    if kept["state"] == "signed":
        raise ApiError("bad_request", "this build-up is signed; grow the project to change it")
    question_id, text, raw_profile = body.get("question"), body.get("text"), body.get("profile")
    if (question_id is None) != (text is None):
        raise ApiError("bad_request", "send a question and your words together, or neither")
    profile: Profile | None = None
    if raw_profile is not None:
        try:
            profile = plans.profile_of(raw_profile)
        except plans._Bad as e:
            raise ApiError("bad_request", str(e)) from e
    plan = _plan(kept)
    question: Question | None = None
    if question_id is not None:
        if plan is None:
            raise ApiError("bad_request", "she has not read the sentence yet")
        if (
            not isinstance(question_id, str)
            or not isinstance(text, str)
            or not 1 <= len(text.strip()) <= NOTE_MAX
        ):
            raise ApiError(
                "bad_request", f"send the question's id and your words, 1 to {NOTE_MAX} characters"
            )
        question = bp.question_of(plan, question_id)
        if question is None:
            raise ApiError("unknown_ref", "there is no such question in this build-up")
        if not bp.applies(question, bp.given_of(_answers(kept))):
            raise ApiError("bad_request", "that question does not apply to your answers now")
    elif unplaced(kept):
        raise ApiError("bad_request", said("openwork.idea.first"))
    elif plan is not None and "stopped" not in kept and profile is None:
        raise ApiError("bad_request", "she has read it already: answer, or correct how she read it")
    key = kept.get("grows") or buildup_id
    if daemon.busy.running(key):
        raise ApiError("space_busy", "Athena is still reading this; try again when she is done")
    try:
        engine = engine_mod.for_daemon(daemon, keys, space_id=kept.get("grows") or "", transport=_transport())
    except EngineError as e:
        _stopped(daemon, buildup_id, e.reason)
        raise ApiError("engine_unavailable", e.reason) from e
    if _onboards(kept):
        from athena.buildup import adopt

        return adopt.say(daemon, engine, key, buildup_id, question, cast("str | None", text))
    if question is not None:
        return _words(daemon, engine, key, buildup_id, question, " ".join(cast("str", text).split()))
    return _read(daemon, engine, key, buildup_id, profile)


def _talk(kept: Kept, question: Question) -> reading.Talk:
    """What she knows when she reads somebody's words at this question."""
    plan, answers = _open(kept), _answers(kept)
    settled = {a["question"] for a in answers} | {question["id"]}
    later = [q for q in bp.applicable(plan, bp.given_of(answers)) if q["id"] not in settled]
    room = len(settled) + len(later) - len(kept.get("decided", {})) < behind.TALK_MAX
    more = room and kept.get("added", 0) < MORE_MAX and not kept.get("enough")
    return reading.Talk(kept["sentence"], kept.get("heard", []), later, more)


def _transport() -> Any:
    from athena import routes_turn  # read per request, so a test can inject a mock transport

    return routes_turn.TRANSPORT


def _stopped(daemon: Daemon, buildup_id: str, reason: str) -> Kept:
    with daemon.store.tx():
        kept = store(daemon).get(buildup_id)
        kept["stopped"] = reason
        return store(daemon).put(kept)


def _start_event(engine: Engine) -> dict[str, Any]:
    return {"type": "start", "turn_id": mint("turn_"), "engine": engine.id, "simulated": engine.simulated}


def _read(
    daemon: Daemon, engine: Engine, key: str, buildup_id: str, profile: Profile | None
) -> Iterator[dict[str, Any]]:
    with daemon.busy.turn(key):
        yield _start_event(engine)
        kept = store(daemon).get(buildup_id)
        grows, earlier = kept.get("grows"), kept.get("earlier")
        about = reading.about_project(daemon, grows) if grows and earlier is None else None
        where: reading.Where | None = "nowhere" if kept.get("only_plan") else None
        if where is None and not grows and "reuses" not in kept and kept.get("plan") is None:
            where = "ask"  # a new request, read for the first time
        try:
            result, keep = reading.write_plan(
                daemon,
                engine,
                kept.get("grows") or "",
                kept["sentence"],
                connected=_connected(daemon),
                profile=profile
                if profile is not None
                else cast("Profile | None", (kept.get("plan") or {}).get("profile")),
                earlier=earlier,
                memory=kept.get("memory"),
                about=about,
                repeats="reuses" in kept,
                where=where,
            )
        except EngineError as e:
            _stopped(daemon, buildup_id, e.reason)
            yield {"type": "error", "error": "engine_unavailable", "reason": e.reason}
            return
        with daemon.store.tx():
            kept = store(daemon).get(buildup_id)
            if isinstance(result, plans.Software):  # no plan before she knows where it is built
                kept["software"] = {"name": result.name, "new": result.new}
                kept.update(engine=engine.id, simulated=engine.simulated)
                kept.pop("stopped", None)
                narration = f"{result.reading} Before I plan anything: where is it built?".strip()
            else:
                if result.plan is not None and grows and daemon.twins.of_space(grows) is not None:
                    result.plan.pop("twin", None)  # it has one
                narration = _apply_plan(kept, result, keep, engine)
            kept = store(daemon).put(kept)
        behind.go_on(daemon, kept)
        kept = store(daemon).get(buildup_id)
        for chunk in _chunks(narration):
            yield {"type": "text", "delta": chunk}
        yield {"type": "buildup", "buildup": view(daemon, kept)}
        yield {"type": "done", "waiting": False}


def _words(
    daemon: Daemon, engine: Engine, key: str, buildup_id: str, question: Question, text: str
) -> Iterator[dict[str, Any]]:
    with daemon.busy.turn(key):
        yield _start_event(engine)
        kept = store(daemon).get(buildup_id)
        current = bp.given_of(_answers(kept)).get(question["id"]) or bp.suggested(question)
        try:
            read = reading.read_words(
                daemon,
                engine,
                kept.get("grows") or "",
                question,
                current,
                consult_run.fenced(daemon, "interview", f"{buildup_id}:{question['id']}", text),
                _talk(kept, question),
            )
        except EngineError as e:
            yield {"type": "error", "error": "engine_unavailable", "reason": e.reason}
            return
        try:
            kept = _told(daemon, buildup_id, question["id"], text, read)
        except ApiError as e:
            yield {"type": "error", **e.body()}
            return
        for chunk in _chunks(read.line) if read.line else ():
            yield {"type": "text", "delta": chunk}
        yield {"type": "buildup", "buildup": view(daemon, kept)}
        yield {"type": "done", "waiting": False}


def _told(daemon: Daemon, buildup_id: str, question_id: str, text: str, read: reading.Words) -> Kept:
    """What their own words came to, in one step: the facts are kept, the question is answered by what they
    chose or, when they chose nothing, goes on with what she proposes; what they answered of the later
    questions is not asked any more, nor a part of one, and one question more may follow."""
    with daemon.store.tx():
        kept = store(daemon).get(buildup_id)
        plan = _open(kept)
        question = bp.question_of(plan, question_id)
        if question is None or not bp.applies(question, bp.given_of(_answers(kept))):
            raise ApiError("bad_request", "that question does not apply to your answers now")
        before, facts = _answers(kept), "; ".join(f"{h['what']}: {h['value']}" for h in read.heard)
        theirs = bool(read.values) or question["kind"] == "words"
        given = _answer(
            question_id,
            read.values or bp.suggested(question),
            "note" if theirs else "assumed",
            note=text,
        )
        after = bp.with_answer(before, given)
        settled = {a["question"] for a in before if a["source"] in ("you", "note", "memory")}
        for qid, values in read.answered.items():
            if qid not in settled:
                also = _answer(qid, values, "note", note=_cut(facts or text, NOTE_MAX))
                after = bp.with_answer(after, also)
        for qid, ask in read.rest.items():  # what they told of it already is not asked for again
            if qid not in settled and (q := bp.question_of(plan, qid)) is not None:
                q["ask"] = ask
        if read.next is not None:
            kept["added"] = kept.get("added", 0) + 1
            at = plan["questions"].index(question) + 1
            plan["questions"].insert(at, {**read.next, "id": f"more{kept['added']}"})
        after, pruned = _settled(plan, after, kept.get("decided", {}))
        kept["last"] = bp.change(plan, before, after, question_id, pruned)
        kept.update(answers=after, says=read.line)
        remember(kept, read.heard, question_id, text)
        _settle(kept)
        kept = store(daemon).put(kept)
    return _after_answer(daemon, kept)


# --- answering -----------------------------------------------------------------------------------------


def _payload(raw: Any) -> KindPayload:
    """What the person did in a registered kind, in its typed fields (and `extra`), at most PAYLOAD_MAX."""
    if not isinstance(raw, dict):
        raise ApiError("bad_request", "send the payload as an object")
    if len(json.dumps(raw)) > PAYLOAD_MAX:
        raise ApiError("bad_request", f"the payload is at most {PAYLOAD_MAX} characters as JSON")
    for k, v in raw.items():
        if not _payload_field(str(k), v):
            raise ApiError("bad_request", f"the payload's {str(k)[:32]} is not one this answer takes")
    return cast("KindPayload", raw)


def _texts(v: Any) -> bool:
    return isinstance(v, list) and all(isinstance(x, str) for x in v)


def _fraction(v: Any) -> bool:
    return isinstance(v, int | float) and not isinstance(v, bool) and 0 <= v <= 1


def _payload_field(key: str, v: Any) -> bool:
    """Whether `v` is a KindPayload field of that name, of its type."""
    if key == "order":
        return _texts(v)
    if key == "buckets":
        return isinstance(v, dict) and all(_texts(x) for x in v.values())
    if key == "verdicts":
        return isinstance(v, dict) and all(isinstance(x, str) for x in v.values())
    if key == "marks":
        return isinstance(v, list) and all(
            isinstance(m, dict)
            and isinstance(m.get("item"), str)
            and _fraction(m.get("x"))
            and _fraction(m.get("y"))
            for m in v
        )
    if key == "corrections":
        return isinstance(v, dict) and all(
            isinstance(x, dict) and all(isinstance(y, str) for y in x.values()) for x in v.values()
        )
    if key == "point":
        return _fraction(v)
    return key == "extra" and isinstance(v, dict)


def _open(kept: Kept) -> BuildUpPlan:
    plan = _plan(kept)
    if kept["state"] == "signed":
        raise ApiError("bad_request", "this build-up is signed; grow the project to change it")
    if plan is None:
        raise ApiError("bad_request", "she has not read the sentence yet")
    return plan


def answer(
    daemon: Daemon,
    buildup_id: str,
    question_id: str,
    values: list[str] | None,
    *,
    source: AnswerSource = "you",
    note: str | None = None,
    payload: Any = None,
) -> Kept:
    """Answers or changes one question (`values` None takes Athena's suggestion), prunes the answers
    whose question no longer applies, and keeps what changed in `last`."""
    with daemon.store.tx():
        kept = store(daemon).get(buildup_id)
        plan = _open(kept)
        question = bp.question_of(plan, question_id)
        if question is None:
            raise ApiError("unknown_ref", "there is no such question in this build-up")
        before = _answers(kept)
        if not bp.applies(question, bp.given_of(before)):
            raise ApiError("bad_request", "that question does not apply to your answers now")
        if values is None:
            chosen = bp.suggested(question)
        else:
            chosen = list(dict.fromkeys(values))
            if rules.takes_many(question):
                chosen += [
                    o["value"] for o in question["options"] if o.get("required") and o["value"] not in chosen
                ]
        why = reading.check_values(question, chosen)
        if why is not None:
            raise ApiError("bad_request", why)
        if note is not None and (not isinstance(note, str) or len(note) > NOTE_MAX):
            raise ApiError("bad_request", f"your own words are at most {NOTE_MAX} characters")
        given = _answer(
            question_id,
            chosen,
            source,
            note=" ".join(note.split()) if note else None,
            payload=_payload(payload) if payload is not None else None,
        )
        after, pruned = _settled(plan, bp.with_answer(before, given), kept.get("decided", {}))
        kept["last"] = bp.change(plan, before, after, question_id, pruned)
        kept["answers"] = after
        kept.pop("says", None)
        if question["kind"] == "words" and chosen:  # a quick answer is a fact as well
            told = ", ".join(o["label"] for o in question["options"] if o["value"] in chosen)
            named = {"what": question.get("short") or question["ask"], "value": told}
            remember(kept, [named], question_id, told)
        _settle(kept)
        kept = store(daemon).put(kept)
    return _after_answer(daemon, kept)


def decide_rest(daemon: Daemon, buildup_id: str) -> Kept:
    """Decide the rest for me: every question still open takes Athena's suggestion, as hers."""
    with daemon.store.tx():
        kept = store(daemon).get(buildup_id)
        plan = _open(kept)
        before = answers = _answers(kept)
        last = None
        while (q := _current(plan, answers)) is not None:
            answers = bp.with_answer(answers, _answer(q["id"], bp.suggested(q), "athena"))
            answers, _ = _settled(plan, answers, kept.get("decided", {}))
            last = q["id"]
        if last is None:
            return kept
        kept["last"] = bp.change(plan, before, answers, last, [])
        kept["answers"] = answers
        kept["enough"] = True  # nothing is asked after this, neither by her nor by the trade
        kept.pop("says", None)
        _settle(kept)
        kept = store(daemon).put(kept)
    return _after_answer(daemon, kept)


def _after_answer(daemon: Daemon, kept: Kept) -> Kept:
    """What follows from the answers is started: a folder's first goals (openwork/first.py), or what is done
    behind the talk (behind.py)."""
    if not _onboards(kept):
        behind.go_on(daemon, kept)
        return store(daemon).get(kept["id"])
    from athena.buildup import adopt  # here: adopt is built on this module

    return adopt.after_answer(daemon, kept)


# --- the signature ---------------------------------------------------------------------------------------


def _cut(text: str, n: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= n else text[: n - 1].rstrip(" ,;:.-") + "…"


def _under(theirs: str, plan: BuildUpPlan) -> str:
    """The person's brief, whole, with what a growth adds under it: its request and the "Done when" lines
    not already there, each whole and while BRIEF_MAX has room."""
    there = {" ".join(line.split()).removeprefix("- ").casefold() for line in theirs.splitlines()}
    request = " ".join(plan["request"].split())
    added = [] if request.casefold() in " ".join(theirs.split()).casefold() else [request]
    fresh = [d for d in (" ".join(x.split()) for x in plan["done"]) if d.casefold() not in there]
    # the head goes with its first line, so it never stands alone
    added += [f"Done when:\n- {d}" if i == 0 else f"- {d}" for i, d in enumerate(fresh)]
    out, gap = theirs, "\n\n"
    for line in added:
        if len(out) + len(gap) + len(line) > BRIEF_MAX:
            break
        out, gap = f"{out}{gap}{line}", "\n"
    return out


def _kinds(plan: BuildUpPlan, view_now: BuildUp, had: list[RecordKind]) -> list[RecordKind]:
    """The record kinds the workspace keeps: what is asked and what is promised always, the files it
    reads when a source is a file, readings when the evidence is numbers, and what a signed tile needs to
    be filled at all (`vocab.kind_for`)."""
    kinds: list[RecordKind] = [*had]
    want: list[RecordKind] = ["request", "commitment"]
    if any(p["role"] == "source" and p.get("kind") == "file" for p in view_now["blueprint"]["parts"]):
        want.append("file")
    if "numbers" in plan["profile"]["evidence"]:
        want.append("stat")
    tiles = [p for p in view_now["blueprint"]["parts"] if p["role"] == "tile"]
    want += [k for p in tiles if (k := vocab.kind_for(p.get("glyph", "question")))]
    kinds += [k for k in dict.fromkeys(want) if k not in kinds]
    return kinds


def sign(daemon: Daemon, keys: KeyStore, buildup_id: str, rev: Any, *, twin: bool = True) -> BuildUpSigned:
    """The one signature: on the revision the person was shown (another is 409 `review_stale` and builds
    nothing), creates the project or updates the one it grows, and keeps its workspace spec. The twin its
    paper proposes is made in the same step, unless the person took it off (`twin` false). When it cannot be
    made the project is signed all the same, and a card in it holds the twin for another try."""
    if not isinstance(rev, int) or isinstance(rev, bool):
        raise ApiError("bad_request", "send the revision you signed, as a whole number")
    kept = store(daemon).get(buildup_id)
    if _onboards(kept):
        from athena.buildup import adopt, idea

        if kept.get("adopts"):
            return adopt.sign(daemon, buildup_id, rev)
        return idea.sign(daemon, buildup_id, rev)
    with daemon.store.tx():
        kept = store(daemon).get(buildup_id)
        plan = _open(kept)
        if rev != kept["rev"]:
            raise ApiError(
                "review_stale",
                f"The build-up changed since you saw it (revision {kept['rev']}, not {rev}); nothing was "
                "built. Look again, then sign.",
                status=409,
            )
        if behind.drafting(kept):
            raise ApiError("bad_request", "she is still writing down how it counts; sign when that is there")
        left = _current(plan, _answers(kept))
        if left is not None:
            raise ApiError(
                "bad_request", "a question is still open; answer it, or let Athena decide the rest"
            )
        grows = kept.get("grows")
        if grows:
            daemon.spaces.ensure_open(grows, "it cannot grow")
            theirs = store(daemon).own_brief(kept)  # asked before this signature replaces the last one
            written = brief_of(plan, kept.get("heard", [])) if theirs is None else _under(theirs, plan)
            space = daemon.spaces.update(grows, {"brief": written})
        else:
            theirs = None
            named = {"name": _cut(plan["title"], NAME_MAX), "brief": brief_of(plan, kept.get("heard", []))}
            place = kept.get("page_space")
            if place and daemon.spaces.is_talk(place):  # what the page kept by now stays where it is
                space = daemon.spaces.keep_talk(place, named)
            else:  # a talk begun before its page had a place
                space = daemon.spaces.create(named)
        proposed = _twin(daemon, kept) if twin else None
        if proposed is None:
            plan.pop("twin", None)  # what is kept as signed is the paper as they signed it
        # what this signature wrote of its own: None when the brief is the person's, for good
        kept["brief_signed"] = None if theirs is not None else space["brief"]
        kept["brief_kept"] = theirs is not None
        space_id = space["id"]
        kept["state"] = "signed"
        kept["space_id"] = space_id
        behind.sign(daemon, kept)
        kept = store(daemon).put(kept)
        consult_store.belongs(daemon.store, buildup_id, space_id)
        signed = view(daemon, kept)
        # a repeated playbook gives its kinds of record and limits, never access, a file, a record, a
        # fact or a schedule of the project it came from
        repeated = kept.get("playbook", {})
        had = [*daemon.records.kinds(space_id), *repeated.get("kinds", [])]
        kinds = _kinds(plan, signed, list(dict.fromkeys(had)))
        daemon.records.set_kinds(space_id, {"kinds": kinds})
        if repeated:
            if repeated["caps"]:
                daemon.spend.set_caps(space_id, dict(repeated["caps"]))
            put_state(daemon, space_id, {"reuses": {"id": kept["reuses"], "title": repeated["title"]}})
        spec: WorkspaceSpec = {
            "space_id": space_id,
            "buildup_id": buildup_id,
            "signed": kept["updated"],
            "title": plan["title"],
            "intake": plan["intake"],
            "archetype": plan["archetype"],
            "blueprint": signed["blueprint"],
            "grants": admission.grants(signed["signature"]["grants"]),
            "gates": plan["gates"],
            "locks": plan["locks"],
            "develop": signed["plan"]["develop"],
            "carry": signed["carry"],
            "done": plan["done"],
        }
        if "title_key" in plan:
            spec["title_key"] = plan["title_key"]  # the head's accent
        if "domain" in plan:
            spec["domain"] = plan["domain"]  # the head's role
        store(daemon).put_workspace(spec)
        daemon.settings.set(ACTIVE_SPACE_KEY, space_id)
        made = _make_twin(daemon, space_id, proposed) if proposed is not None else ""
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    daemon.events.publish({"type": "active_space", "space_id": space_id})
    if made:
        daemon.events.publish({"type": "twin_changed", "twin_id": made})
    elif proposed is not None and not propose.waits(daemon, space_id):
        propose.file(daemon, space_id, proposed["why"], proposed["channels"])
    # With no records there is nothing to arrange: the first one composes the page (`on_records_changed`).
    if not kept["simulated"] and any(daemon.records.count(space_id, k) for k in kinds):
        _compose(daemon, keys, space_id, plan)
    out: BuildUpSigned = {"buildup": signed, "space": daemon.spaces.get(space_id), "workspace": spec}
    if made:
        out["twin"] = made
    return out


def _make_twin(daemon: Daemon, space_id: str, twin: PlanTwin) -> str:
    """The signed twin's id, or "" when it could not be made: that never takes the signed project along. It is
    one row, so nothing of a twin that failed is left in the signature's transaction."""
    try:
        return propose.make(daemon, space_id, twin["why"], twin["channels"])
    except Exception as e:
        log.warning("the twin signed with a build-up was not made (%s)", type(e).__name__)
        return ""


def _compose(daemon: Daemon, keys: KeyStore, space_id: str, plan: BuildUpPlan) -> None:
    """The report composes for the question the build-up answers, off this thread, on the project's
    engine; until it does (or if it cannot) the page stands as it was."""
    from athena.report import compose  # imported here: the report reads the records this module sets

    question = compose.signed_question(plan["title"])

    def run() -> None:
        try:
            engine = engine_mod.for_daemon(daemon, keys, space_id=space_id, transport=_transport())
            compose.compose(daemon, engine, space_id, question)
        except (ApiError, EngineError) as e:
            compose.log.warning("the build-up's first report for %s: %s", space_id, e)

    compose.SPAWN(run)


def abandon(daemon: Daemon, buildup_id: str) -> dict[str, Any]:
    kept = store(daemon).get(buildup_id)
    if kept["state"] == "signed":
        raise ApiError("bad_request", "this build-up is signed: it is how the project was made")
    if daemon.busy.running(kept.get("grows") or buildup_id):
        raise ApiError("space_busy", "Athena is still reading this; try again when she is done")
    behind.stop(daemon, buildup_id)
    store(daemon).delete(buildup_id)
    consult_store.forget(daemon.store, buildup_id)
    if kept.get("page_space"):
        drop_place(daemon, kept["page_space"])
    return {"id": buildup_id, "abandoned": True}


def drop_place(daemon: Daemon, space_id: str) -> None:
    """The place of a page nobody signed goes, with all that was kept in it."""
    if not daemon.spaces.is_talk(space_id):
        return
    daemon.spaces.erase(space_id)
    daemon.agents.forget_space(space_id)
    daemon.events.publish({"type": "space_changed", "space_id": space_id, "erased": True})


def workspace(daemon: Daemon, space_id: str) -> WorkspaceSpec:
    daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
    spec = store(daemon).workspace(space_id)
    if spec is None:
        raise ApiError(
            "unknown_ref", "this project was not built up from a sentence, so it has no workspace spec"
        )
    return spec
