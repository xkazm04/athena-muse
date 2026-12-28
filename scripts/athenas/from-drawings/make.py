"""The data of a form that was taken from drawings, made again: `python scripts/athenas/from-drawings/make.py battoulah`.

Everything happens in `runs/from-drawings/<form>/`: `pictures/` holds her two drawings, taken out of
`docs/concepts/athenas/`, `draw/` the drawings that were made for her, `work/` what each step leaves for the
next, `data/` what the app loads. `--out` writes the data somewhere else, for example over the app's own. README.md
says what each step does. Needs numpy, scipy, opencv-python and Pillow, and for Stitches torch.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import io
import os
import re
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ATHENAS = ROOT / "docs" / "concepts" / "athenas"

#: Her drawing by night and by day.
DRAWINGS = {
    "battoulah": ("pictures/battoulah.js", "pictures/battoulah-day.js"),
    "stitches": ("emirates/pictures/battoulah-stitches.webp", "emirates/pictures/battoulah-stitches-day.webp"),
}

#: One line, one step; what stands in one line runs side by side.
STEPS: dict[str, list[list[str]]] = {
    "battoulah": [["face.py areas"], ["face.py"], ["pack.py"]],
    "stitches": [
        ["cuts.py stitches", "cuts.py stitches-day", "hemcuts.py"],
        ["turns.py", "fit.py stitches 240", "fit.py stitches-day 240"],
        ["pack.py"],
    ],
}


def drawing(name: str) -> bytes:
    """A drawing as it is kept: a picture, or one inside a script of the developer page."""
    file = ATHENAS / name
    if file.suffix != ".js":
        return file.read_bytes()
    return base64.b64decode(max(re.findall(r"[A-Za-z0-9+/=]{1000,}", file.read_text("utf-8")), key=len))


def png(data: bytes, to: Path) -> None:
    Image.open(io.BytesIO(data)).convert("RGB").save(to)


def lay_out(form: str, shop: Path) -> None:
    """The workshop, with everything the first step reads."""
    for name in ("pictures", "draw", "work", "data"):
        (shop / name).mkdir(parents=True, exist_ok=True)
    for name, kept in zip((form, f"{form}-day"), DRAWINGS[form], strict=True):
        png(drawing(kept), shop / "pictures" / f"{name}.png")
    for drawn in (HERE / form / "drawn").glob("*.webp"):
        png(drawn.read_bytes(), shop / "draw" / f"{drawn.stem}.png")
    for rows in (HERE / form).glob("*.json.gz"):
        (shop / "work" / rows.stem).write_bytes(gzip.decompress(rows.read_bytes()))


def main() -> int:
    ap = argparse.ArgumentParser(description="Makes the data of a form again from her drawings.")
    ap.add_argument("form", choices=sorted(STEPS))
    ap.add_argument("--out", type=Path, help="the folder for the data (default: runs/from-drawings/<form>/data)")
    args = ap.parse_args()
    shop = ROOT / "runs" / "from-drawings" / args.form
    lay_out(args.form, shop)
    env = {**os.environ, "OUT": (args.out or shop / "data").resolve().as_posix(), "PYTHONWARNINGS": "ignore"}
    for side_by_side in STEPS[args.form]:
        began = time.monotonic()
        running = [subprocess.Popen([sys.executable, str(HERE / args.form / s.split()[0]), *s.split()[1:]], cwd=shop, env=env) for s in side_by_side]
        if any([p.wait() for p in running]):
            return 1
        print(f"{', '.join(side_by_side)}: {time.monotonic() - began:.0f} s", flush=True)
    print(f"written: {env['OUT']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
