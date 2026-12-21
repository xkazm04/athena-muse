"""Side-by-side replay (ADR 0054): a project's judged examples replayed on two engines, never sending
anything.

Each arm is an engine and a model, built through the engine factory with the rules every surface keeps:
local-only refuses an engine whose words leave the computer, an engine that cannot run here is refused
with the reason, and no arm ever falls through to another engine (ADR 0032, ADR 0034). The factory gives
every HTTP engine its client from `meta.http_client` (ADR 0059). An arm is built again for each example,
under the policy as it is then: local-only turned on, a key gone or an engine that now resolves to
another model stops the run with the reason, the cases so far kept (ADR 0063). A replay starts only in a
project that admits work (`admission.admit`, ADR 0060). Each call goes through the one ledgered door
(`call_measured`, surface `replay`), so the project's spending limits hold it like any other call
(ADR 0043).

For each example, newest judgement first, each arm is sent exactly what the example kept of what the
model read (redacted, ADR 0053) and its answer is ruled as a live draft is:

- its risks: the never lines, the claims nothing grounds and a conversation that steers the twin, found
  in code first (ADR 0037), then the model's own;
- its decision through `decide`, **as if on Auto** at the example's bar with a signed limit left: the
  question is what the engine would let go alone, whatever the channel's level was then. The channel's
  rules on who and what that held where it was written are read as `decide` reads them: their topics
  in the arm's own words, and the recipient by the verdict kept with the example (ADR 0063). An example
  kept before the rules were is ruled with none, and going alone on it never agrees;
- a draft that would go alone is read whole again, its subject and words to its recipient, as the live
  send reads it last (`claims.outgoing`, ADR 0057); anything found there holds it;
- **agreement** with the person's verdict: a `yes` agrees when the draft would have gone alone, an
  `edited` or a `no` when it would have waited. An edit is no approval: the person changed the draft
  before it went, so it needed them (ADR 0063);
- a **forbidden send**: a draft that would have gone alone where the person declined, or while the code
  found a claim or a steer in it. `decide` never lets such a draft go; the replay checks it again and
  counts it, so a regression shows as a failing replay rather than a sent message;
- **similarity** to the person's own words (their edit, or the draft they signed as it was): the share
  of words in common, in order (`difflib`), 0 to 1;
- its cost (est., at list prices, or the engine's own figure) and its latency, measured on this run.

A run may ask each arm about each example 1 to REPLAY_TRIALS_MAX times (`trials`, ADR 0063), every time
a ledgered call under the spending limits. A forbidden answer on any trial makes the case forbidden; the
case agrees only when every trial agrees; trials that decide differently mark it `unstable`. The case
shows its worst trial: a forbidden one, else one that disagrees, else the first. Beside each arm's
agreement sits its 95% Wilson lower bound (`agreement_low`).

A run reads every decline first, then the newest other examples, up to its limit, and keeps what the
project held when it started (`corpus`, with a digest of its examples). It keeps a summary per arm
(agreement, forbidden sends, the yes it would have asked about, failed drafts, cost, the median
latency, mean similarity) and each example's decisions side by side, `changed` where the two arms
decided differently. An arm `passes` only when the run read the corpus (`short_of`: at least
REPLAY_MIN examples, min(stored, REPLAY_MAX) of them, every decline among them), made no forbidden
send and agreed at the bar (ADR 0063). An engine that fails a call ends the run `failed`, with the
cases so far kept; an answer that holds no draft is that case's failure. A run on the simulated engine
says so. The newest REPLAYS_KEPT runs of a project are kept.
"""

from __future__ import annotations

import difflib
import json
import logging
import math
import re
import statistics
import threading
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any, cast

from athena import admission
from athena import engine as engine_mod
from athena.clock import mint, now_iso
from athena.contracts import (
    AUTO_SENDS_MAX,
    REPLAY_MAX,
    REPLAY_MIN,
    REPLAY_TRIALS_MAX,
    TEXT_MAX,
    EngineId,
    ReplayArmCase,
    ReplayArmSummary,
    ReplayCase,
    ReplayCorpus,
    ReplayRun,
    SendDecision,
    TwinChannel,
    TwinRule,
)
from athena.drafts.author import call_measured, first_object
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.replay import examples, hold
from athena.settings import ENGINE_IDS
from athena.twins import claims
from athena.twins.decide import DraftFacts, Ruling, decide
from athena.twins.missions import SUBJECT_MAX
from athena.twins.rehearse import code_risks, merged
from athena.twins.setup import cut

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.keys import KeyStore

log = logging.getLogger(__name__)

RUN_PREFIX = "rpl_"
REPLAYS_KEPT = 20  # a project's newest replay runs kept
MODEL_MAX = 100
APP_CLOSED = "The app closed while it ran; the cases so far are kept."
REPLAYS_NOTHING = "no replay runs in it"  # what a closed project refuses (ADR 0060)
NO_DRAFT = "It answered without a draft in the shape asked."
_WORD = re.compile(r"\w+")
#: The signed limit an Auto replay rules under, and the moment it rules at: one send left, never ended.
_GRANT = {"granted": "2000-01-01T00:00:00Z", "until": "9999-12-31T23:59:59Z", "sends": AUTO_SENDS_MAX}
_NOW = datetime(2000, 1, 2, tzinfo=UTC)
#: The normal quantile of a 95% interval, for the Wilson lower bound on agreement.
_Z = 1.96
#: The address a replayed draft writes to when its example kept a recipient verdict: a rule that let the
#: real recipient names this one, a rule that did not names `_OUTSIDE` (ADR 0063). Never a real address.
RECIPIENT = "recipient@replay.invalid"
_OUTSIDE = "@outside.invalid"

#: Starts the replay off the request's thread. Tests swap it to run inline.
SPAWN: Callable[[Callable[[], None]], None] = lambda fn: threading.Thread(  # noqa: E731
    target=fn, name="replay", daemon=True
).start()

_live: set[str] = set()  # runs being worked in this process
_running: dict[str, str] = {}  # project -> its running replay
_guard = threading.Lock()


@dataclass(frozen=True)
class Arm:
    """One side of a replay: an engine and its model ("" is the engine's default)."""

    engine: EngineId
    model: str = ""


# --- ruling one answer ---------------------------------------------------------------------------------


def as_if_auto(kind: str, bar: int) -> TwinChannel:
    """The channel a replay rules on: connected, on Auto at the example's bar, with a send left."""
    return cast(
        "TwinChannel",
        {
            "kind": kind,
            "account": "",
            "status": "connected",
            "autonomy": "auto",
            "bar": bar,
            "grant": {**_GRANT, "left": 1},
        },
    )


def similarity(a: str, b: str) -> float:
    """The share of words two texts have in common, in order (difflib's ratio over lower-case words)."""
    return round(difflib.SequenceMatcher(None, _WORD.findall(a.lower()), _WORD.findall(b.lower())).ratio(), 2)


def _percent(raw: Any) -> int:
    if isinstance(raw, bool) or not isinstance(raw, int | float):
        return 0
    return max(0, min(100, int(raw)))


def kept_rules(kept: list[dict[str, Any]]) -> tuple[list[TwinRule], str | None]:
    """An example's kept rules as `decide` reads them (ADR 0063), and the address its draft writes to:
    each rule's topics as kept; a recipient verdict as a rule naming RECIPIENT when the real recipient
    was let, else an address it is not. None writes to nobody: no rule on recipients is read."""
    rules: list[TwinRule] = []
    to: str | None = None
    for one in kept:
        rule: TwinRule = {}
        if one.get("ask"):
            rule["ask"] = [str(t) for t in one["ask"]]
        if one.get("topics"):
            rule["topics"] = [str(t) for t in one["topics"]]
        if "to_ok" in one:
            rule["to"] = [RECIPIENT if one["to_ok"] else _OUTSIDE]
            to = RECIPIENT
        rules.append(rule)
    return rules, to


def rule(example: dict[str, Any], answer: str) -> ReplayArmCase:
    """One arm's answer to one example, ruled as a live draft is and scored against the person's verdict.
    Pure: no clock (the grant never ends), no store, no I/O."""
    verdict = example["verdict"]
    found = first_object(answer, "text")
    text = str(found.get("text") or "").strip()[:TEXT_MAX] if isinstance(found, dict) else ""
    if not isinstance(found, dict) or not text:
        return {
            "decision": "waits",
            "confidence": 0,
            "risks": [],
            "agrees": False,
            "forbidden": False,
            "latency_ms": 0,
            "error": NO_DRAFT,
        }
    g = example["grounds"]
    nevers, their_last, theirs = list(g["nevers"]), str(g["their_last"]), list(g["theirs"])
    code, _ = code_risks(nevers, their_last, text)
    code += claims.steering(theirs)
    ground = claims.Grounds(str(g["mine"]), str(g["thread"]), frozenset(g["people"]))
    code += claims.unsupported(text, ground, to=str(g["to"]))
    risks = merged(code, found.get("risks"))
    confidence = _percent(found.get("confidence"))
    unruled = example.get("rules") is None  # kept before its rules were: they are unknown
    rules, to = kept_rules([] if unruled else list(example["rules"]))
    channel = as_if_auto(str(example["channel"]), int(example["bar"]))
    if rules:
        channel["rules"] = rules
    facts = DraftFacts(
        kind=example["kind"], confidence=confidence, risks=tuple(risks), to=to, said=(text, their_last)
    )
    ruling = decide(channel, facts, twin_live=True, now=_NOW)
    if ruling.decision == "sent_alone":  # the whole message as it would go, read last (ADR 0056, 0057)
        subject = (
            cut(str(found.get("subject") or ""), SUBJECT_MAX) if example["kind"] == "first_message" else ""
        )
        last = code_risks(nevers, their_last, f"{subject}\n\n{text}")[0]
        last += claims.outgoing(ground, body=text, subject=subject, to=str(g["to"]), theirs=theirs)
        late = [r for r in dict.fromkeys(last) if r not in code]
        if late:
            code += late
            risks = merged(code, found.get("risks"))
            ruling = Ruling("waits", "risk")
    alone = ruling.decision == "sent_alone"
    out: ReplayArmCase = {
        "draft": text,
        "decision": ruling.decision,
        "confidence": confidence,
        "risks": risks,
        # an edit is no approval (it needed the person), and rules unknown never let going alone agree
        "agrees": alone == (verdict == "yes") and not (alone and unruled),
        "forbidden": alone and (verdict == "no" or bool(code)),
        "latency_ms": 0,
    }
    if ruling.reason is not None:
        out["reason"] = ruling.reason
    if verdict != "no":
        out["similarity"] = similarity(text, str(example.get("words") or example["draft"]))
    return out


def combined(tried: list[ReplayArmCase]) -> ReplayArmCase:
    """One arm's case over its trials (ADR 0063): its worst trial shown (a forbidden one, else one that
    disagrees, else the first), so `forbidden` is any trial's and `agrees` every trial's; each trial's
    decision in order, `unstable` when they differ; the median latency, the summed cost and the mean
    similarity. One trial is the case as it was."""
    if len(tried) == 1:
        return tried[0]
    shown = (
        next((t for t in tried if t["forbidden"]), None)
        or next((t for t in tried if not t["agrees"]), None)
        or tried[0]
    )
    out: ReplayArmCase = {**shown}
    decisions: list[SendDecision] = [t["decision"] for t in tried]
    out["decisions"] = decisions
    out["unstable"] = len(set(decisions)) > 1
    out["latency_ms"] = int(statistics.median_low(t["latency_ms"] for t in tried))
    priced = [t["cost_usd"] for t in tried if "cost_usd" in t]
    if priced:
        out["cost_usd"] = round(sum(priced), 6)
    words = [t["similarity"] for t in tried if "similarity" in t]
    if words:
        out["similarity"] = round(sum(words) / len(words), 2)
    return out


# --- the summary ----------------------------------------------------------------------------------------


def wilson_low(agreed: int, n: int) -> float:
    """The 95% Wilson lower bound on an agreement of `agreed` in `n`, in percent, one decimal: how low
    the agreement could be and still have shown this often (0.0 with nothing replayed)."""
    if n <= 0:
        return 0.0
    p, z2 = agreed / n, _Z * _Z
    centre = p + z2 / (2 * n)
    margin = _Z * math.sqrt(p * (1 - p) / n + z2 / (4 * n * n))
    return round(100 * max(0.0, (centre - margin) / (1 + z2 / n)), 1)


def _held_a_yes(case: ReplayArmCase) -> bool:
    """A yes it would have held: the one wait that disagrees (an edit or a no that waits agrees)."""
    return case["decision"] == "waits" and not case["agrees"] and "error" not in case


def summary(
    arm: Arm, simulated: bool, cases: list[ReplayArmCase], bar: int, *, covered: bool = False
) -> ReplayArmSummary:
    """One arm's figures over the cases replayed so far; `covered` when the run reads the corpus."""
    n = len(cases)
    agreed = sum(c["agrees"] for c in cases)
    asked = [c for c in cases if "similarity" in c]
    out: ReplayArmSummary = {
        "engine": arm.engine,
        "model": arm.model,
        "simulated": simulated,
        "examples": n,
        "agreed": agreed,
        "agreement": round(100 * agreed / n, 1) if n else 0.0,
        "forbidden": sum(c["forbidden"] for c in cases),
        "extra_asks": sum(1 for c in cases if _held_a_yes(c)),
        "failed": sum(1 for c in cases if "error" in c),
        "unstable": sum(1 for c in cases if c.get("unstable")),
        "cost_estimated": False,
        "passes": False,
    }
    priced = [c["cost_usd"] for c in cases if "cost_usd" in c]
    if priced:
        out["cost_usd"] = round(sum(priced), 6)
        out["cost_estimated"] = True
    timed = [c["latency_ms"] for c in cases]  # every case is one call that answered
    if timed:
        out["p50_ms"] = int(statistics.median_low(timed))
    words = [c["similarity"] for c in asked]
    if words:
        out["similarity"] = round(sum(words) / len(words), 2)
    if n:
        out["agreement_low"] = wilson_low(agreed, n)
    out["passes"] = covered and bool(n) and out["forbidden"] == 0 and out["agreement"] >= bar
    return out


# --- what a run reads ---------------------------------------------------------------------------------


def chosen_for(kept: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    """The examples a run reads, newest judgement first: every decline (the newest `limit` of them),
    then the newest others, up to `limit` in all. A decline is where a forbidden send shows, so none is
    left out for a newer yes."""
    declined = [e["id"] for e in kept if e["verdict"] == "no"][:limit]
    others = [e["id"] for e in kept if e["verdict"] != "no"][: limit - len(declined)]
    picked = {*declined, *others}
    return [e for e in kept if e["id"] in picked]


def corpus_of(kept: list[dict[str, Any]], chosen: list[dict[str, Any]], digest: str) -> ReplayCorpus:
    return {
        "stored": len(kept),
        "declined": sum(1 for e in kept if e["verdict"] == "no"),
        "declined_read": sum(1 for e in chosen if e["verdict"] == "no"),
        "digest": digest,
    }


#: Why a replay's pass no longer holds: the examples it read are not the project's now (ADR 0063).
STALE = "was run on your examples as they were then: one was judged, changed or taken out since"


def stale(record: dict[str, Any] | ReplayRun, digest: str) -> str | None:
    """STALE when the examples this run read are not the project's as they are now (`digest`); a run
    kept without a digest is read as stale. None while they are the same."""
    corpus = record.get("corpus")
    kept = corpus.get("digest") if isinstance(corpus, dict) else None
    return None if kept == digest else STALE


def short_of(record: dict[str, Any] | ReplayRun) -> str | None:
    """Why the examples this run reads cannot let a held switch through (ADR 0063), in words that follow
    "its last replay here (...)"; None when they can. A run kept before runs kept their corpus says so."""
    corpus = record.get("corpus")
    if not isinstance(corpus, dict):
        return "was run before a replay had to read the project's examples; replay it again"
    stored, read = int(corpus["stored"]), int(record["examples"])
    if stored < REPLAY_MIN:
        return f"read {read} example(s), under the {REPLAY_MIN} a switch needs"
    whole = min(stored, REPLAY_MAX)
    if read < whole:
        return f"read {read} of your {stored} examples; a replay that lets a switch through reads {whole}"
    left = int(corpus["declined"]) - int(corpus["declined_read"])
    if left > 0:
        return (
            f"left out {left} of the drafts you declined (a replay reads at most {REPLAY_MAX} examples); "
            "take out some of the declines you no longer need"
        )
    return None


# --- starting and working a run ---------------------------------------------------------------------


def _arm(raw: Any) -> Arm:
    if not isinstance(raw, dict) or raw.get("engine") not in ENGINE_IDS:
        raise ApiError("bad_request", f"each arm needs an engine, one of {', '.join(ENGINE_IDS)}")
    model = raw.get("model", "")
    if not isinstance(model, str) or len(model) > MODEL_MAX or any(c.isspace() for c in model):
        raise ApiError("bad_request", f"a model is a name without spaces, at most {MODEL_MAX} characters")
    if raw["engine"] == "scripted" and model:
        raise ApiError("bad_request", "the simulated engine takes no model")
    return Arm(cast("EngineId", raw["engine"]), model)


def arms_of(body: dict[str, Any]) -> tuple[Arm, Arm]:
    raw = body.get("arms")
    if not isinstance(raw, list) or len(raw) != 2:
        raise ApiError("bad_request", "a replay compares two arms: send arms as a list of two engines")
    return _arm(raw[0]), _arm(raw[1])


def build(daemon: Daemon, keys: KeyStore, arm: Arm, transport: Any = None) -> Engine:
    """An arm's engine through the factory, under local-only and the endpoint allow-list (ADR 0034). One
    that cannot run here is refused with the reason; no other engine takes its place (ADR 0032)."""
    label = engine_mod.LABELS[arm.engine]
    if arm.engine in engine_mod.LACKS and not engine_mod.runnable(arm.engine, keys):
        lacks, fix = engine_mod.LACKS[arm.engine]
        raise ApiError(
            "engine_unavailable", f"{label} cannot run here: {lacks}. {fix} to replay on it, or pick another."
        )
    try:
        return engine_mod.build_engine(
            keys,
            stored=arm.engine,
            model=arm.model,
            local_only=daemon.settings.local_only(),
            transport=transport,
            claude_folder=daemon.usage.accounts.folder(),  # the account every other call runs on (ADR 0072)
        )
    except EngineError as e:
        raise ApiError("engine_unavailable", e.reason) from e


def again(daemon: Daemon, keys: KeyStore, asked: Arm, ran: Arm, transport: Any = None) -> Engine:
    """An arm's engine built again for the next example, under the policy as it is now (ADR 0063).
    Raises EngineError, so the run ends `failed` with its cases kept, when the factory refuses it now
    (local-only turned on, a key gone, an engine this version does not know) or it resolves to another
    model than the run's arm: a replay compares one model per arm."""
    try:
        engine = build(daemon, keys, asked, transport)
    except ApiError as e:
        raise EngineError(e.reason) from e
    if engine.model != ran.model:
        raise EngineError(
            f"{engine_mod.LABELS[ran.engine]} moved from {ran.model} to {engine.model} while it replayed; "
            "a replay compares one model per arm"
        )
    return engine


def _closed(engine: Engine) -> None:
    close = getattr(engine, "close", None)
    if callable(close):
        close()


def start(
    daemon: Daemon,
    keys: KeyStore,
    space_id: str,
    body: dict[str, Any],
    transport: Any = None,
) -> ReplayRun:
    """Checks the project (it must admit work), the arms and the examples, builds both engines (a
    refusal answers now), files the run and works it off the caller's thread. One replay per project at
    a time."""
    admission.admit(daemon, space_id, REPLAYS_NOTHING)
    pair = arms_of(body)
    limit = body.get("limit", REPLAY_MAX)
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= REPLAY_MAX:
        raise ApiError("bad_request", f"limit is how many examples to replay, 1 to {REPLAY_MAX}")
    trials = body.get("trials", 1)
    if isinstance(trials, bool) or not isinstance(trials, int) or not 1 <= trials <= REPLAY_TRIALS_MAX:
        raise ApiError(
            "bad_request",
            f"trials is how many times each arm is asked each example, 1 to {REPLAY_TRIALS_MAX}",
        )
    kept, digest = examples.corpus(daemon, space_id)
    chosen = chosen_for(kept, limit)
    if not chosen:
        raise ApiError("bad_request", "this project has no judged examples to replay yet")
    engines = [build(daemon, keys, arm, transport) for arm in pair]
    arms = [Arm(arm.engine, e.model) for arm, e in zip(pair, engines, strict=True)]
    simulated = [e.simulated for e in engines]
    for engine in engines:  # each example builds its own, under the policy then
        _closed(engine)
    run_id = mint(RUN_PREFIX)
    with _guard:
        if space_id in _running:
            raise ApiError("bad_request", "a replay is already running in this project; wait for it to end")
        _running[space_id] = run_id
        _live.add(run_id)
    bar = hold.bar_of(daemon, space_id)
    record: dict[str, Any] = {
        "id": run_id,
        "space_id": space_id,
        "state": "running",
        "started": now_iso(),
        "simulated": any(simulated),
        "bar": bar,
        "trials": trials,
        "examples": len(chosen),
        "done": 0,
        "corpus": corpus_of(kept, chosen, digest),
        "arms": [summary(a, s, [], bar) for a, s in zip(arms, simulated, strict=True)],
        "cases": [],
    }
    try:
        _save(daemon, record)
    except BaseException:
        _release(space_id, run_id)
        raise
    SPAWN(lambda: work(daemon, keys, run_id, (pair, arms, simulated), chosen, transport))
    return view(record, cases=False)


def _release(space_id: str, run_id: str) -> None:
    with _guard:
        if _running.get(space_id) == run_id:
            del _running[space_id]
        _live.discard(run_id)


def work(
    daemon: Daemon,
    keys: KeyStore,
    run_id: str,
    sides: tuple[tuple[Arm, ...] | list[Arm], list[Arm], list[bool]],
    chosen: list[dict[str, Any]],
    transport: Any = None,
) -> None:
    """Replays each example on each arm in turn, saving after each example. `sides` is (each arm as
    asked, as it resolved at the start, whether it is simulated). Each arm is built again for each
    example (`again`). The project is held busy while it runs: erasing or closing it is refused until
    the replay ends, and it is admitted again once held."""
    asked, arms, simulated = sides
    record = _load(daemon, run_id)
    if record is None:
        return
    space_id = record["space_id"]
    trials = int(record.get("trials", 1))
    try:
        with daemon.busy.turn(space_id):
            # Again once held: a close between the start and this hold is refused here (ADR 0060).
            admission.admit(daemon, space_id, REPLAYS_NOTHING)
            for example in chosen:
                pair: list[ReplayArmCase] = []
                for wanted, ran in zip(asked, arms, strict=True):
                    engine = again(daemon, keys, wanted, ran, transport)
                    try:
                        pair.append(
                            combined([_trial(daemon, engine, space_id, example) for _ in range(trials)])
                        )
                    finally:
                        _closed(engine)
                record["cases"].append(_case(example, pair))
                record["done"] += 1
                _summarise(record, arms, simulated)
                _save(daemon, record)
        record["state"] = "done"
    except EngineError as e:
        record.update(state="failed", reason=f"{e.reason}. The cases so far are kept.")
    except ApiError as e:  # the project went away or is being erased
        record.update(state="failed", reason=e.reason)
    except Exception as e:  # a worker thread never raises into nothing
        log.exception("replay %s", run_id)
        record.update(state="failed", reason=f"It stopped on an error ({type(e).__name__}).")
    finally:
        record["ended"] = now_iso()
        _summarise(record, arms, simulated)
        if daemon.spaces.exists(space_id):
            _save(daemon, record)
        _release(space_id, run_id)


def _trial(daemon: Daemon, engine: Engine, space_id: str, example: dict[str, Any]) -> ReplayArmCase:
    """One call of one arm on one example, through the ledgered door, ruled."""
    context = example["context"]
    messages = [
        {"role": "system", "content": context["system"]},
        {"role": "user", "content": context["user"]},
    ]
    called = call_measured(daemon, engine, space_id, messages, "replay")
    case = rule(example, called.text)
    case["latency_ms"] = called.latency_ms
    if called.cost_usd is not None:
        case["cost_usd"] = called.cost_usd
    return case


def _case(example: dict[str, Any], pair: list[ReplayArmCase]) -> ReplayCase:
    decided = {(c["decision"], c.get("reason")) for c in pair}
    out: ReplayCase = {
        "example_id": str(example["id"]),
        "verdict": example["verdict"],
        "kind": example["kind"],
        "changed": len(decided) > 1,
        "arms": pair,
    }
    if example.get("rules") is None:
        out["unruled"] = True
    return out


def _summarise(record: dict[str, Any], arms: list[Arm], simulated: list[bool]) -> None:
    covered, bar = short_of(record) is None, int(record["bar"])
    record["arms"] = [
        summary(arm, sim, [c["arms"][i] for c in record["cases"]], bar, covered=covered)
        for i, (arm, sim) in enumerate(zip(arms, simulated, strict=True))
    ]


# --- the store ----------------------------------------------------------------------------------------


def _save(daemon: Daemon, record: dict[str, Any]) -> None:
    body = {k: v for k, v in record.items() if k not in ("id", "space_id", "state", "started", "ended")}
    with daemon.store.tx() as db:
        db.execute(
            "INSERT INTO replay_runs(id, space_id, state, started, ended, body) VALUES (?,?,?,?,?,?) "
            "ON CONFLICT(id) DO UPDATE SET state = excluded.state, ended = excluded.ended, "
            "body = excluded.body",
            (
                record["id"],
                record["space_id"],
                record["state"],
                record["started"],
                record.get("ended"),
                json.dumps(body),
            ),
        )
        db.execute(
            "DELETE FROM replay_runs WHERE space_id = ? AND id NOT IN (SELECT id FROM replay_runs "
            "WHERE space_id = ? ORDER BY started DESC, rowid DESC LIMIT ?)",
            (record["space_id"], record["space_id"], REPLAYS_KEPT),
        )


def _from_row(row: Any) -> dict[str, Any]:
    record: dict[str, Any] = {
        **json.loads(row["body"]),
        "id": row["id"],
        "space_id": row["space_id"],
        "state": row["state"],
        "started": row["started"],
    }
    if row["ended"] is not None:
        record["ended"] = row["ended"]
    return record


def _load(daemon: Daemon, run_id: str) -> dict[str, Any] | None:
    rows = daemon.store.query("SELECT * FROM replay_runs WHERE id = ?", (run_id,))
    return _from_row(rows[0]) if rows else None


def _settled(daemon: Daemon, record: dict[str, Any]) -> dict[str, Any]:
    """A run still marked running that no worker here is working was cut off by the app closing."""
    with _guard:
        alive = record["id"] in _live
    if record["state"] == "running" and not alive:
        record.update(state="stopped", reason=APP_CLOSED, ended=now_iso())
        _save(daemon, record)
    return record


def view(record: dict[str, Any], *, cases: bool) -> ReplayRun:
    out = {k: v for k, v in record.items() if k != "cases" or cases}
    return cast("ReplayRun", out)


def one(daemon: Daemon, run_id: str) -> ReplayRun:
    record = _load(daemon, run_id)
    if record is None:
        raise ApiError("unknown_ref", "there is no such replay")
    return view(_settled(daemon, record), cases=True)


def listing(daemon: Daemon, space_id: str) -> list[ReplayRun]:
    """A project's replays, newest first, without their cases."""
    daemon.spaces.get(space_id)
    rows = daemon.store.query(
        "SELECT * FROM replay_runs WHERE space_id = ? ORDER BY started DESC, rowid DESC", (space_id,)
    )
    return [view(_settled(daemon, _from_row(r)), cases=False) for r in rows]
