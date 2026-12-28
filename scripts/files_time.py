"""How long a file takes to be read, from the drop to its last line: a PDF of 100 pages and a table of 20,000
lines, both made here (docs/features/files.md).

    uv run --no-sync python scripts/files_time.py [--runs 7]
"""

from __future__ import annotations

import argparse
import statistics
import sys
import tempfile
import time
from pathlib import Path

sys.path[0:0] = [str(Path(__file__).resolve().parents[1] / d) for d in ("src", "tests")]

import files_kit as kit  # noqa: E402
from athena.app import Daemon  # noqa: E402
from athena.intake import reading  # noqa: E402


def main() -> None:
    ask = argparse.ArgumentParser()
    ask.add_argument("--runs", type=int, default=7)
    runs = ask.parse_args().runs
    line = "On day {} of the course the class meets in hall {} at nine and reads chapter {} of the book."
    pdf = [[line.format(p * 40 + n, n, p) for n in range(40)] for p in range(100)]
    cells = {f"{c}{r}": r * k if k else f"Item {r}" for r in range(1, 20_001) for k, c in enumerate("ABCDEF")}
    files = {
        "a line of text": ("one.txt", b"one line"),
        "a PDF of 100 pages": ("course.pdf", kit.pdf(pdf)),
        "a table of 20,000 lines, 6 columns": ("items.xlsx", kit.xlsx({"Items": cells})),
        "the same as .csv": ("items.csv", "".join(f"Item {r},{r},{r * 2}\n" for r in range(20_000)).encode()),
    }
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        daemon = Daemon.open(Path(folder))
        space = daemon.spaces.create({"name": "Timing"})["id"]
        for what, (name, data) in files.items():
            took: list[float] = []
            for _ in range(runs):
                start = time.perf_counter()
                item = kit.settled(daemon, kit.put(daemon, space, name, data))
                took.append(time.perf_counter() - start)
                total = reading.parts(daemon, space, item["id"])["total"]
                daemon.files.remove(space, item["id"])
            low, high = min(took), max(took)
            print(
                f"{what}: median {statistics.median(took):.2f} s ({low:.2f} to {high:.2f}, {runs} runs), "
                f"{len(data) / 1e6:.2f} MB, {total} parts, {item['reading']}"
            )
        daemon.intake.shutdown()
        daemon.store.close()


if __name__ == "__main__":
    main()
