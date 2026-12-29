"""What Athena does behind the talk of a build-up (ADR 0138), so that nobody waits for it while there is
still something to answer: she reads the talk once as somebody of the trade (`trade`), which may add a
question or two, and once everything is answered she writes down what the page stands on (`pages/stand.py`):
what she keeps, how each figure counts, how a word was read. Then the paper says it and the person signs it.

While one of them is needed and not there, the build-up says `drafting` and offers no signature. A changed
answer has the second one done again. When one fails, the paper goes without it: the project can always be
signed. The scripted engine asks nobody, and a project that grows keeps what it has; neither runs here."""

from __future__ import annotations

import contextlib
import json
import logging
import textwrap
import threading
from collections.abc import Callable
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena import engine as engine_mod
from athena.buildup import blueprint as bp
from athena.buildup import reading, trade
from athena.calls import Call
from athena.contracts import AccessSignature, Answer, AppEvent, BuildUpPlan, OwnSet
from athena.engine import EngineError
from athena.engine.cli import CallLimits
from athena.errors import ApiError
from athena.fill.talk import HERS
from athena.keys import KeyStore
from athena.operations import digest
from athena.own import past
from athena.spend import Budget
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.buildup.store import Kept

log = logging.getLogger(__name__)

#: She reads the talk as somebody of the trade once this few questions are open: most is said by then, and
#: the reading (10 to 18 s in the study) is done while they answer the rest.
TRADE_AT = 2
#: The questions of a talk, those of the trade among them: what the trade would ask beyond it is said as open.
TALK_MAX = 5
WORKED_MAX = 3  # figures worked out on the paper
WORKED_PARTS = 6  # a longer sum is no example any more

#: Starts the work; a test puts one that works at once.
RUNNER: Callable[[Callable[[], None]], None] = lambda work: threading.Thread(  # noqa: E731
    target=work, name="athena-behind-the-talk", daemon=True
).start()

#: What runs now, by build-up, with its Stop. What was running when the app closed is not here any more, so
#: whoever opens the build-up again starts it again (`go_on`).
_running: dict[tuple[int, str], threading.Event] = {}
_lock = threading.Lock()


def today() -> str:
    return past.day_of(clock.now_iso())


def engine_for(daemon: Daemon, space_id: str) -> engine_mod.Engine:
    """The engine these calls run on (a seam for tests)."""
    return engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)


def works(kept: Kept) -> bool:
    """Whether anything is done behind this talk: it makes a new project, with a real engine."""
    if kept.get("simulated") or kept.get("grows") or kept.get("adopts") or kept.get("makes"):
        return False
    return kept.get("plan") is not None and bool(kept.get("page_space")) and kept["state"] != "signed"


def talk(kept: Kept) -> str:
    """The talk as it is told to whoever reads it: what was asked, what they said, and who settled it. Each
    answer stands on one line behind its mark, whatever is in it: the filling takes only such a line for the
    person's own words (`fill/talk.py`)."""
    plan = cast("BuildUpPlan", kept["plan"])
    lines = [
        f'They said: "{_line(kept["sentence"])}"',
        f"What Athena understood: {_line(plan['request'])}",
        "",
    ]
    who = dict(zip(("athena", "assumed", "memory"), HERS, strict=True))
    for a in cast("list[Answer]", kept.get("answers", [])):
        q = bp.question_of(plan, a["question"])
        if q is None:
            continue
        chosen = ", ".join(o["label"] for o in q["options"] if o["value"] in a["values"])
        lines.append(f"Athena asked: {_line(q['ask'])}")
        if chosen:
            lines.append(_line(f"Answer: {chosen} {who.get(a['source'], '')}"))
        if a.get("note"):
            lines.append(f'In their words: "{_line(a["note"])}"')
        if not chosen and not a.get("note"):
            lines.append("Answer: none yet; it stays open")
        lines.append("")
    settled = {a["question"] for a in cast("list[Answer]", kept.get("answers", []))}
    applies = bp.applicable(plan, bp.given_of(kept.get("answers", [])))
    if still := [q["ask"] for q in applies if q["id"] not in settled]:
        lines.append("Athena asks next: " + " | ".join(still))
    facts = kept.get("heard", [])
    if facts:
        lines.append("Facts they told: " + "; ".join(f"{h['what']}: {h['value']}" for h in facts))
    lines.append("What always waits for their word: " + "; ".join(plan["gates"] or ["whatever leaves"]))
    return "\n".join(lines).strip()


def _line(text: str) -> str:
    return " ".join(text.split())


def _basis(kept: Kept) -> str:
    return digest([talk(kept), missing(kept)])


def missing(kept: Kept) -> list[trade.Missing]:
    """What the trade would still want to know, once the person answered what they were asked: a question they
    left to her stays open."""
    given = {a["question"]: a for a in cast("list[Answer]", kept.get("answers", []))}
    out: list[trade.Missing] = []
    for m in kept.get("trade", {}).get("missing", []):
        qid = m.get("question")
        if qid is not None:
            a = given.get(qid)
            if a is None or a["values"] or a.get("note"):
                continue
        one = cast("trade.Missing", {k: v for k, v in m.items() if k != "question"})
        out.append({**one, "then": "say"} if m["then"] == "ask" else one)
    return out


def drafting(kept: Kept) -> bool:
    """Everything is answered, and what the paper says is still being written."""
    if not works(kept) or kept["state"] != "ready":
        return False
    return "missing" not in kept.get("trade", {}) or kept.get("stood", {}).get("for") != _basis(kept)


def writing(daemon: Daemon, kept: Kept) -> bool:
    """She writes its paper right now. One that was cut off by the end of the app is not written by anybody
    until the person opens it, so it is not said to be."""
    with _lock:
        return drafting(kept) and (id(daemon.store), kept["id"]) in _running


def go_on(daemon: Daemon, kept: Kept) -> None:
    """Starts what is due now, if it does not run yet. Called after each answer, and by whoever looks at the
    build-up, so nothing stays undone after the app was closed."""
    if not works(kept):
        return
    answered = {a["question"] for a in kept.get("answers", [])}
    applies = bp.applicable(kept["plan"], bp.given_of(kept.get("answers", [])))
    left = sum(q["id"] not in answered for q in applies)
    if "missing" not in kept.get("trade", {}):
        if left <= TRADE_AT:
            _run(daemon, kept["id"], _trade)
    elif left == 0 and kept.get("stood", {}).get("for") != _basis(kept):
        _run(daemon, kept["id"], _stand)


def stop(daemon: Daemon, buildup_id: str) -> None:
    with _lock:
        running = _running.get((id(daemon.store), buildup_id))
    if running is not None:
        running.set()


def _run(daemon: Daemon, buildup_id: str, step: Callable[[Daemon, Kept, Call], None]) -> None:
    key, pressed = (id(daemon.store), buildup_id), threading.Event()
    with _lock:
        if key in _running:
            return
        _running[key] = pressed

    def work() -> None:
        from athena.buildup import session

        try:
            kept = session.store(daemon).get(buildup_id)
            if not works(kept):
                return
            space = str(kept["page_space"])
            clock_s = float(Params(daemon.settings).number("page_call_s"))
            limits = CallLimits(timeout_s=clock_s, cancel=pressed)
            step(daemon, kept, Call(daemon, space, engine_for(daemon, space), Budget(space), limits))
        except Exception:  # said as not there, so that the paper never waits for it
            log.exception("what is done behind the talk failed")
            _without(daemon, buildup_id, step)
        finally:
            with _lock:
                _running.pop(key, None)
        if not pressed.is_set():
            _next(daemon, buildup_id)

    RUNNER(work)


def _without(daemon: Daemon, buildup_id: str, step: Callable[[Daemon, Kept, Call], None]) -> None:
    from athena.buildup import session

    with contextlib.suppress(ApiError):  # thrown away meanwhile: nothing waits any more
        with daemon.store.tx():
            now = session.store(daemon).get(buildup_id)
            if not works(now):
                return
            if step is _trade:
                now["trade"] = {"missing": []}
            else:
                now["stood"] = {"for": _basis(now)}
            session.store(daemon).put(now)
        _tell(daemon, now)


def _tell(daemon: Daemon, kept: Kept) -> None:
    """Whoever looks at it reads it again; whoever went away is told once its paper waits for them."""
    waits = kept["state"] == "ready" and not drafting(kept)
    said: AppEvent = {"type": "buildup_changed", "buildup_id": kept["id"]}
    daemon.events.publish({**said, "waits": True} if waits else said)


def _next(daemon: Daemon, buildup_id: str) -> None:
    from athena.buildup import session

    try:
        go_on(daemon, session.store(daemon).get(buildup_id))
    except ApiError:
        return


def _trade(daemon: Daemon, kept: Kept, call: Call) -> None:
    """What the trade would ask: up to `trade_asks` questions into the talk, the rest onto the paper."""
    from athena.buildup import session

    try:
        found = trade.missing(call, talk(kept), today())
    except EngineError as e:
        log.info("the talk was not read as the trade would: %s", e.reason)
        found = []
    with daemon.store.tx():
        now = session.store(daemon).get(kept["id"])
        if not works(now):
            return
        plan = cast("BuildUpPlan", now["plan"])
        most = int(Params(daemon.settings).number("trade_asks"))
        applies = bp.applicable(plan, bp.given_of(now.get("answers", [])))
        asked = sum(q["id"] not in now.get("decided", {}) for q in applies)
        room = 0 if now.get("enough") else max(0, min(most, TALK_MAX - asked))
        told: list[dict[str, Any]] = []
        for m in found:
            one: dict[str, Any] = dict(m)
            question = (
                reading.more(m["ask"], m["changes"], m.get("options", []), "quality")
                if (m["then"] == "ask" and room > 0)
                else None
            )
            if question is not None:
                room -= 1
                question["id"] = one["question"] = f"trade{len(plan['questions'])}"
                name = m["what"] if len(m["what"]) <= 40 else m["what"].split(",")[0]
                question["short"] = textwrap.shorten(name, 40, placeholder="").rstrip(" ,;:")
                plan["questions"].append(question)
            elif m["then"] == "guess" and plan["profile"]["sensitivity"] == 2:
                one["then"] = "say"  # health, money, children: nothing is supposed about these
            told.append(one)
        now["trade"] = {"missing": told}
        session._settle(now)
        session.store(daemon).put(now)
    _tell(daemon, now)


def _stand(daemon: Daemon, kept: Kept, call: Call) -> None:
    """What the page stands on, kept in the page's own space, and what the paper says of it."""
    from athena.buildup import session
    from athena.fill import run as fill
    from athena.own import kinds
    from athena.pages import stand
    from athena.pages import store as pages

    basis, day = _basis(kept), today()
    words, lacks, space = talk(kept), missing(kept), str(kept["page_space"])
    made: dict[str, Any] = {"for": basis}
    try:
        stood = stand.stand(call, words, day, lacks)
        try:
            filled = fill.rows(call, words, stood.own, day, lacks)
        except EngineError as e:  # the paper says how it counts all the same, and signing fills it once more
            log.info("what was said was not put into the page yet: %s", e.reason)
            filled = None
        with daemon.store.tx():
            line = pages.open_change(daemon, space, by="athena", words=kept["sentence"])
            kinds.put_set(daemon, space, stood.own, by="athena", words=kept["sentence"], change=line)
            # `put_set` alone knows what the older names became
            own = kinds.of(daemon, space)
            # on a line of its own; what others rely on waits for a second reader and their own words
            if filled is not None:
                secret = stood.promise.get("kept_from")
                fill.put(daemon, space, filled, words, missing=lacks, kept_from=secret)
        made |= {"own": own, "promise": stood.promise, "worked": _worked(daemon, space, own, day)}
    except (EngineError, ApiError) as e:
        log.info("what the page stands on was not written down: %s", e.reason)
    with daemon.store.tx():
        now = session.store(daemon).get(kept["id"])
        if not works(now):
            return
        now["stood"] = made
        for part in ("own", "promise"):
            if part in made:
                now["plan"][part] = made[part]
            else:  # an earlier one that the talk has overtaken is not signed
                now["plan"].pop(part, None)
        session.store(daemon).put(now)
    _tell(daemon, now)


def _worked(daemon: Daemon, space_id: str, own: OwnSet, day: str) -> list[str]:
    """Two or three of the figures as the person's own records make them: "Turns: 45 = 18 + 12 + 15"."""
    from athena.own import figures, kinds

    named = {f["key"]: f for f in own["figures"]}
    out = []
    for v in figures.figures(own, kinds.records(daemon, space_id), day):
        parts, value = v.get("parts", []), v.get("value")
        if not 2 <= len(parts) <= WORKED_PARTS or not isinstance(value, int | float) or "of" in v:
            continue
        if abs(sum(parts) - value) > 0.005:  # what was told as a total has more behind it than these
            continue
        figure = named[v["key"]]
        total = f"{_n(value)} {figure.get('unit', '')}".rstrip()
        out.append(f"{figure['label']}: {total} = {' + '.join(map(_n, parts))}")
    return out[:WORKED_MAX]


def _n(value: float) -> str:
    return f"{value:.2f}".rstrip("0").rstrip(".")


def on_paper(kept: Kept, signature: AccessSignature) -> None:
    """What the paper says beyond the plan: what is kept, how it counts, who must not know of what, what was
    read how, and what is usual or not counted. How it counts is never cut short: `sign` signs every figure
    that counts something."""
    own = cast("OwnSet | None", kept["plan"].get("own"))
    if own is not None:
        signature["keeps"] = [k["plural"] for k in own["kinds"]]
        signature["counts"] = [f["says"] for f in own["figures"] if "none" not in f["rule"]]
        if worked := kept.get("stood", {}).get("worked"):
            signature["worked"] = worked
        if secret := kept["plan"].get("promise", {}).get("kept_from"):
            signature["kept_from"] = secret
        if own.get("readings"):
            signature["readings"] = [f"{r['word']}: {r['read']}" for r in own["readings"]]
    lacks = missing(kept)
    if usual := [f"{m['what']}: {m['guess']} ({m['usual']})" for m in lacks if m["then"] == "guess"]:
        signature["usual"] = usual
    if uncounted := [f"{m['what']}. {m['changes']}" for m in lacks if m["then"] != "guess"]:
        signature["uncounted"] = uncounted


def sign(daemon: Daemon, kept: Kept) -> None:
    """The person's signature on how it counts: every sentence they were shown is signed today, and what
    stands in the page becomes valid. In the transaction of the signature."""
    from athena.fill import run as fill
    from athena.own import kinds
    from athena.pages import run as pages

    own = cast("OwnSet | None", kept["plan"].get("own"))
    if own is None:
        return
    signed: OwnSet = json.loads(json.dumps(own))
    for one in (*signed["figures"], *signed.get("readings", [])):
        one["signed"] = today()
    kinds.put_set(daemon, str(kept["space_id"]), signed, by="person", words=kept["sentence"])
    kept["plan"]["own"] = kinds.of(daemon, str(kept["space_id"]))
    fill.sign(daemon, str(kept["space_id"]))
    pages.sign(daemon, str(kept["space_id"]), kept["plan"].get("promise"))  # and its page is written
