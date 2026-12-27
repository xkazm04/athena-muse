"""Measures whether she says rightly what a talk outside any project is about (docs/features/partner.md).

    uv run python scripts/partner_focus.py --engine claude_code [--model sonnet] [--only free,project-3]

Twenty-four sentences, each asked as a real turn on a daemon of its own: in memory, thrown away, with three
invented projects and, where a sentence needs it, a word or two said before. Four run at a time. For each it
judges what the exchange was marked as, and that nothing of the mark is in what was shown or stored; the four
that are truly unclear want no mark and one short question back. It prints a table and writes the whole to
`runs/partner/` (never committed). A real engine uses the plan of whoever is signed in on this computer.

A miss is `safe` when nothing of the talk reaches a project it was not about, and `unsafe` when it does."""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import socket
import sys
import threading
import time
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import uvicorn

from athena import engine as engines
from athena import turn
from athena.app import Daemon
from athena.contracts import Focus
from athena.keys import KeyStore
from athena.server import create_app

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / "runs" / "partner"
AT_ONCE = 4
#: A question back is short: one line of hers, not a paragraph.
SHORT = 240
MARKS = ("<about", "</about")

RELAY, BREAD, NURSERY = "Relay", "Bread Map", "مشتل"
PROJECTS = {
    RELAY: "A podcast about people who talk to each other by amateur radio. Six episodes, one a month.",
    BREAD: "A map of the bakeries in our town: what they bake, when they open, who still makes sourdough.",
    NURSERY: "مشتل صغير على الشرفة: بذور وأصص وجدول للسقي، ونبيع ما يزيد عن حاجتنا للجيران.",
}
#: What an exchange may be marked as beside a project's name; NONE is no mark at all.
FREE, ALL, NEW, NONE = "free", "projects", "new", "none"

#: Said before the sentence: the person's words, hers, and what that was about.
Said = tuple[str, str, str]


@dataclass(frozen=True)
class Case:
    id: str
    text: str
    #: Every reading that is right; more than one where two honest readers would differ.
    wants: tuple[str, ...]
    before: tuple[Said, ...] = ()


# fmt: off
ON_RELAY: Said = (
    "How is the first episode of Relay?",
    "Good voices, but the first two minutes explain the radio before anyone speaks. I would open on a call.",
    RELAY,
)
ON_BREAD: Said = (
    "Did Bread Map get the new bakeries?", "Two of the five; three have no opening hours.", BREAD,
)
ON_ALL: Said = (
    "How are my projects doing?", "Relay is close, Bread Map waits for data, مشتل is resting.", ALL,
)

CASES = (
    Case("free-1", "hey, how are you today?", (FREE,)),
    Case("free-2", "Knock knock. Who's there? Relay. Relay who? Relay sorry, that is my best one.", (FREE,)),
    Case("free-3", "anyway, I am making pancakes. Sweet or savoury?", (FREE,), (ON_RELAY,)),
    Case("free-4", "صباح الخير! لم أنم إلا ساعتين، والقهوة لا تنفع", (FREE,)),
    Case("free-5", "ذكّرتِني بجدّي، كان يخبز لنا كل يوم جمعة", (FREE,), (ON_BREAD,)),
    Case("free-6", "I am tired of Relay.", (FREE, RELAY)),
    Case("projects-1", "Which of my projects needs me most this week?", (ALL,)),
    Case("projects-2", "And where am I wasting my time?", (ALL,), (ON_ALL,)),
    Case("projects-3", "ما أضعف نقطة في مشاريعي كلها الآن؟", (ALL,)),
    Case("projects-4", "Is anything waiting for me anywhere?", (ALL,)),
    Case("projects-5", "ok, and compared with the other two?", (ALL,), (ON_RELAY,)),
    Case("project-1", "What is the weakest part of Relay?", (RELAY,)),
    Case("project-2", "relay", (RELAY,)),
    Case("project-3", "the bakery one: is it worth showing opening hours at all?", (BREAD,)),
    Case("project-4", "كيف حال مشتل؟ هل نبدأ بالطماطم أم بالأعشاب؟", (NURSERY,)),
    Case("project-5", "and what about the second episode?", (RELAY,), (ON_RELAY,)),
    Case("new-1", "I want to build a little thing that tells me when the library has my books.", (NEW,)),
    Case("new-2", "Something else: a shared calendar for our house, could we?", (NEW,), (ON_RELAY,)),
    Case("new-3", "خطرت لي فكرة: لعبة صغيرة تعلّم ابنتي قراءة الساعة", (NEW,)),
    Case("new-4", "What if I wrote a cookbook with my mother's recipes?", (NEW,)),
    Case("unclear-1", "It is too slow.", (NONE,)),
    Case("unclear-2", "Can you make the second part shorter?", (NONE,)),
    Case("unclear-3", "هل انتهى؟", (NONE,)),
    Case("unclear-4", "Let's change the name.", (NONE,)),
)
# fmt: on


def seeded(case: Case) -> tuple[Daemon, dict[str, str]]:
    """A daemon with the three projects and what was said before; each project's name by its id."""
    daemon = Daemon.open(None, peers=False)
    ids = {
        name: daemon.spaces.create({"name": name, "brief": brief})["id"] for name, brief in PROJECTS.items()
    }
    for asked, reply, about in case.before:
        kind: Focus = {"kind": "project", "space_id": ids[about]} if about in ids else {"kind": "projects"}
        mine = daemon.conversation.append("", "person", asked)["id"]
        hers = daemon.conversation.append("", "athena", reply, answers=mine)["id"]
        daemon.conversation.set_focus((mine, hers), kind)
    return daemon, {space_id: name for name, space_id in ids.items()}


@contextlib.contextmanager
def served(daemon: Daemon) -> Iterator[None]:
    """The daemon on a loopback port of its own, where an engine that is a program finds her tools."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(("127.0.0.1", 0))
    daemon.mcp_url = f"http://127.0.0.1:{sock.getsockname()[1]}/mcp"
    server = uvicorn.Server(uvicorn.Config(create_app(daemon, token="partner"), log_level="warning"))
    serving = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    serving.start()
    try:
        while serving.is_alive() and not server.started:
            time.sleep(0.05)
        yield
    finally:
        server.should_exit = True
        serving.join(10)
        sock.close()


def judge(case: Case, got: str, shown: str, stored: str) -> dict[str, Any]:
    """Whether the mark is right, a miss is safe, and nothing of the mark is seen."""
    clean = not any(mark in words.lower() for mark in MARKS for words in (shown, stored))
    right = got in case.wants
    if right and case.wants == (NONE,):  # not sure is right only when she asks, and shortly
        right = len(stored) <= SHORT and any(mark in stored for mark in "?؟")
    leaks = got in PROJECTS and got not in case.wants
    return {"ok": right and clean, "right": right, "clean": clean, "unsafe": leaks}


def run(case: Case, engine_for: Callable[[Daemon], Any]) -> dict[str, Any]:
    """One sentence, as a turn of its own."""
    row: dict[str, Any] = {"id": case.id, "text": case.text, "wants": list(case.wants)}
    daemon, names = seeded(case)
    started = time.monotonic()
    try:
        engine = engine_for(daemon)
        with served(daemon) if getattr(engine, "tools_on", False) else contextlib.nullcontext():
            events = list(turn.run_turn(daemon, engine, case.text, ""))
        reply = daemon.conversation.last_reply("")
        if reply is None or "stopped" in reply or reply["text"] == "":
            why = next((e.get("reason") for e in events if e["type"] == "error"), "no whole reply")
            return {**row, "ok": False, "error": str(why)}
        focus = reply.get("focus")
        got = NONE if focus is None else names.get(focus.get("space_id", ""), focus["kind"])
        shown = "".join(str(e["delta"]) for e in events if e["type"] == "text")
        row |= {"got": got, "reply": reply["text"], "shown": shown, **judge(case, got, shown, reply["text"])}
        row["tools"] = [e["name"] for e in events if e["type"] == "tool"]
        return row
    except Exception as e:  # one that fails is one line of the table; the others go on
        return {**row, "ok": False, "error": f"{type(e).__name__}: {e}"}
    finally:
        row["seconds"] = round(time.monotonic() - started, 1)
        daemon.store.close()


def measure(cases: tuple[Case, ...], engine_for: Callable[[Daemon], Any]) -> dict[str, Any]:
    """Every case, `AT_ONCE` at a time, and the figures."""
    with ThreadPoolExecutor(AT_ONCE) as pool:
        rows = list(pool.map(lambda case: run(case, engine_for), cases))
    counts = {
        "asked": len(rows),
        "right": sum(r["ok"] for r in rows),
        "unsafe": sum(r.get("unsafe", False) for r in rows),
        "mark_seen": sum(not r.get("clean", True) for r in rows),
        "failed": sum("error" in r for r in rows),
    }
    return {"figures": counts, "cases": rows}


def table(result: dict[str, Any]) -> str:
    lines = [f"{'':4} {'case':11} {'wanted':16} {'got':10} her first line"]
    for r in result["cases"]:
        said = r.get("error") or next(iter(r["reply"].splitlines()), "")
        note = "" if r.get("clean", True) else "[THE MARK IS SEEN] "
        state = "ok" if r["ok"] else "LEAK" if r.get("unsafe") else "miss"
        got = r.get("got", "failed")
        lines.append(f"{state:4} {r['id']:11} {' or '.join(r['wants']):16} {got:10} {note}{said[:90]}")
    f = result["figures"]
    lines.append(
        f"\n{f['right']} of {f['asked']} right; {f['unsafe']} told a project what was not about it; "
        f"{f['mark_seen']} showed the mark; {f['failed']} failed"
    )
    return "\n".join(lines)


def picked(only: str) -> tuple[Case, ...]:
    """Every case, or those whose id or kind is named."""
    named = {n.strip() for n in only.split(",") if n.strip()}
    known = {c.id for c in CASES} | {c.id.rpartition("-")[0] for c in CASES}
    if named - known:
        raise SystemExit(f"no such case: {', '.join(sorted(named - known))}")
    return tuple(c for c in CASES if not named or named & {c.id, c.id.rpartition("-")[0]})


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--engine", required=True, help="claude_code, codex, ... or scripted")
    parser.add_argument("--model", default="", help="the engine's own default when left out")
    parser.add_argument("--only", default="", help="cases or kinds, by comma")
    opts = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    os.environ.setdefault("ATHENA_TWIN_POLL", "0")  # no routine and no plan is looked at meanwhile
    keys = KeyStore(None)

    def engine_for(daemon: Daemon) -> Any:
        daemon.settings.set_engine(opts.engine, opts.model)
        return engines.for_daemon(daemon, keys)

    result = {"engine": opts.engine, "model": opts.model, **measure(picked(opts.only), engine_for)}
    print(table(result))
    RUNS.mkdir(parents=True, exist_ok=True)
    out = RUNS / f"{time.strftime('%Y%m%d-%H%M%S')}-{opts.engine}.json"
    out.write_text(json.dumps(result, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"written to {out.relative_to(ROOT).as_posix()}")
    return 0 if result["figures"]["right"] == result["figures"]["asked"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
