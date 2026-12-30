"""scripts/film.mjs: what a movement is told by, and what its picture times say."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "film.mjs"


def call(expression: str) -> Any:
    source = f"import {{ smooth, stepOf }} from {json.dumps(SCRIPT.as_uri())};"
    tried = f"let r; try {{ r = {expression} }} catch (e) {{ r = e.message }}"
    done = subprocess.run(
        ["node", "--input-type=module", "-e", f"{source} {tried} console.log(JSON.stringify(r))"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_a_step_is_a_word_and_what_it_is_done_to() -> None:
    assert call("stepOf('press:.lm-x > a:hover')") == ["press", ".lm-x > a:hover"]
    assert call("stepOf('go:#projects/all')") == ["go", "#projects/all"]
    assert "--do takes press:" in call("stepOf('jump:.lm-x')")


def test_how_smooth_it_was_comes_from_the_times_between_two_pictures() -> None:
    assert call("smooth([0, 16, 32, 82, 98])") == {"fps": 41, "longest": 50, "dropped": 1}
    assert call("smooth([5])") == {"fps": 0, "longest": 0, "dropped": 0}
