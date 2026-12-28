"""Whether reading a picture a second time is worth its price (ADR NEXT-in): twenty invented papers, drawn
here and made as hard to read as a phone makes them, each read twice.

    uv run --no-sync python scripts/papers_twice.py                          # simulated, calls nobody
    uv run --no-sync python scripts/papers_twice.py --engine claude_code     # 40 calls on the person's plan

It says how many lines the first reading got wrong, how many of those the second reading would have asked
about, how many right lines it would have asked about for nothing, and what the second reading cost in money
and time. Turn `athena.intake.look.READ_TWICE` on when it finds most of the wrong lines and asks about few
right ones. The papers are in English: this script has no Arabic letters to draw with.
"""

from __future__ import annotations

import argparse
import math
import random
import sys
import tempfile
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import pypdfium2 as pdfium

from athena import admission
from athena import engine as engine_mod
from athena.app import Daemon
from athena.engine import EngineError, TextDelta, Usage
from athena.engine.scripted import ScriptedEngine
from athena.intake import compare, draw, look
from athena.keys import KeyStore
from athena.turn import execute

PAPERS = 20
NAMES = ("Rana Haddad", "Omar Said", "Lena Vogt", "Tomas Hruby", "Aisha Karim", "Piet de Boer")
DRUGS = ("Amoxicillin", "Metformin", "Lisinopril", "Levothyroxine", "Ibuprofen")
SUBJECTS = ("Anatomy", "Pharmacology", "Physiology", "Statistics", "Biochemistry")


def paper(r: random.Random, kind: int) -> list[str]:
    def day() -> str:
        return f"{r.randint(1, 12):02d}/{r.randint(1, 12):02d}/2026"

    def money() -> str:
        return f"{r.randint(1, 9)},{r.randint(0, 999):03d}.{r.randint(0, 99):02d}"

    who = r.choice(NAMES)
    if kind == 0:
        return [
            "Riverside Clinic",
            f"Dear {who},",
            f"Your visit is on {day()} at {r.randint(8, 17)}:{r.choice(('00', '15', '45'))}.",
            f"Room {r.randint(1, 40)}, floor {r.randint(1, 6)}. Reference {r.randint(100000, 999999)}.",
            f"Please bring the letter of {day()}.",
        ]
    if kind == 1:
        return [
            f"Patient: {who}",
            *(
                f"{d} {r.choice((5, 10, 25, 50, 500))} mg, {r.randint(1, 3)} x daily"
                for d in r.sample(DRUGS, 4)
            ),
            f"Next review {day()}",
        ]
    if kind == 2:
        lines = [f"Item {r.randint(1000, 9999)}  {r.randint(1, 12)} pcs  {money()}" for _ in range(6)]
        return [
            f"Invoice {r.randint(10000, 99999)}",
            f"Bill to {who}",
            *lines,
            f"Total {money()}",
            f"Due {day()}",
        ]
    return ["Examinations", *(f"{s}  {day()}  Hall {r.choice('ABCDEF')}{r.randint(1, 9)}" for s in SUBJECTS)]


def drawn(lines: list[str], r: random.Random, hard: int) -> bytes:
    """The paper as a photo of it: turned a little, small, pale and grainy, more so with `hard` (0 to 3)."""
    turn = math.radians(r.uniform(-1.5, 1.5) * hard)
    c, s = math.cos(turn), math.sin(turn)
    text = [f"{0.3 + 0.08 * hard:.2f} g BT /F 13 Tf"]
    for n, line in enumerate(lines):
        x, y = 60, 780 - 26 * n
        safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        text.append(
            f"{c:.4f} {s:.4f} {-s:.4f} {c:.4f} {x * c - y * s:.1f} {x * s + y * c:.1f} Tm ({safe}) Tj"
        )
    body = ("\n".join([*text, "ET"])).encode("latin-1")
    objects = (
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Count 1/Kids[3 0 R]>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F 5 0 R>>>>/Contents 4 0 R>>",
        b"<</Length %d>>stream\n" % len(body) + body + b"\nendstream",
        b"<</Type/Font/Subtype/Type1/BaseFont/Times-Roman>>",
    )
    pdf = b"%PDF-1.4\n" + b"".join(b"%d 0 obj\n%b\nendobj\n" % (i, o) for i, o in enumerate(objects, 1))
    doc = pdfium.PdfDocument(pdf + b"trailer<</Size 6/Root 1 0 R>>\n%%EOF")
    try:
        bitmap = doc[0].render(scale=(2.0, 1.4, 1.15, 1.0)[hard], grayscale=True)
        grain = 9 * hard
        grey = bytes(max(0, min(255, p + r.randint(-grain, grain))) for p in bytes(bitmap.buffer))
        return draw.png(bitmap.width, bitmap.height, bitmap.stride, grey)
    finally:
        doc.close()


def simulated(truth: dict[bytes, list[str]], r: random.Random) -> Callable[..., Any]:
    """A reader that slips now and then, for trying the script out: it proves nothing about reading twice."""

    def see(_: Any, picture: bytes, *__: Any) -> Any:
        lines = [x.replace("5", "6", 1) if r.random() < 0.15 else x for x in truth[picture]]
        yield TextDelta("\n".join(lines))
        yield Usage(1600, 100, 0.0)

    return see


def main() -> int:
    ask = argparse.ArgumentParser()
    ask.add_argument("--engine", default="scripted")
    ask.add_argument("--keep", type=Path, help="write the papers into this folder, to look at them")
    given = ask.parse_args()
    r = random.Random(20261228)
    papers = [(paper(r, n % 4), n // 4 % 4) for n in range(PAPERS)]
    pictures = [drawn(lines, r, hard) for lines, hard in papers]
    if given.keep:
        given.keep.mkdir(parents=True, exist_ok=True)
        for n, data in enumerate(pictures, 1):
            (given.keep / f"paper{n:02d}.png").write_bytes(data)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        daemon = Daemon.open(Path(folder))
        daemon.gate.set_executor(lambda card: execute(daemon, card))
        space = daemon.spaces.create({"name": "Papers"})["id"]
        engine: Any = ScriptedEngine()
        if given.engine == "scripted":
            truth = {p: lines for p, (lines, _) in zip(pictures, papers, strict=True)}
            ScriptedEngine.see = simulated(truth, random.Random(7))  # type: ignore[method-assign]
        else:
            engine = engine_mod.one_of(daemon, KeyStore(None), given.engine)
        daemon.gate.resolve(admission.ask(daemon, space, look.source(engine.id))["id"], "approve")
        wrong = found = right = asked = 0
        seconds = [0.0, 0.0]
        read = 0
        for n, (picture, (lines, _hard)) in enumerate(zip(pictures, papers, strict=True), 1):
            readings: list[list[str]] = []
            try:
                for k, words in enumerate((look.FIRST, look.SECOND)):
                    start = time.perf_counter()
                    stop = threading.Event()
                    readings.append(look._copied(daemon, engine, space, picture, "image/png", words, stop))
                    seconds[k] += time.perf_counter() - start
            except EngineError as e:
                print(f"paper {n}: not read: {e.reason}")
                continue
            read += 1
            first, second = readings
            slips = set(compare.differing(first, lines))
            differ = set(compare.differing(first, second))
            wrong, found = wrong + len(slips), found + len(slips & differ)
            right, asked = right + len(first) - len(slips), asked + len(differ - slips)
            for i in sorted(slips):
                print(f"paper {n}: read {first[i]!r}{'' if i in differ else '  (the second reading agrees)'}")
        costs = [
            row["cost_usd"] or 0.0 for row in daemon.store.query("SELECT cost_usd FROM ledger ORDER BY rowid")
        ]
        daemon.store.close()
    kind = "SIMULATED, it proves nothing" if given.engine == "scripted" else f"{engine.id}, {engine.model}"
    print(f"\n{kind}: {read} of {PAPERS} papers, {wrong + right} lines")
    print(f"wrong at the first reading: {wrong}; of these the second would ask about {found}")
    print(f"right lines it would ask about for nothing: {asked} of {right}")
    print(
        f"first reading {seconds[0] / max(read, 1):.1f} s a paper, "
        f"the second {seconds[1] / max(read, 1):.1f} s"
    )
    print(f"cost of all {len(costs)} calls: ${sum(costs):.4f} (est.), about half of it the second reading")
    return 0 if read else 1


if __name__ == "__main__":
    sys.exit(main())
