"""scripts/look.mjs: a place is asked for by its name, and what it reports carries no token."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "look.mjs"
PROJECTS = "{projects: {'Relay (simulated)': 'spc_1', 'Eldervale (simulated)': 'spc_2'}}"


def node(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["node", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")


def call(expression: str) -> Any:
    """What `expression` gives, with the script's own functions at hand; a refusal as its words."""
    source = f"import {{ heard, placeOf, sizeOf, unread }} from {json.dumps(SCRIPT.as_uri())};"
    tried = f"let r; try {{ r = await {expression} }} catch (e) {{ r = e.message }}"
    done = node("--input-type=module", "-e", f"{source} {tried} console.log(JSON.stringify(r))")
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_a_place_is_a_name_or_an_address_with_a_projects_name_in_it() -> None:
    assert call(f"placeOf('use-relay', {PROJECTS})") == ["use-relay", "#p/spc_1/use"]
    assert call(f"placeOf('her', {PROJECTS})") == ["her", ""]
    assert call(f"placeOf('#projects/{{eldervale}}/memory', {PROJECTS})") == [
        "projects-eldervale-memory",
        "#projects/spc_2/memory",
    ]
    assert "no place called nowhere: home," in call(f"placeOf('nowhere', {PROJECTS})")
    assert "no project called nobody" in call(f"placeOf('#p/{{nobody}}', {PROJECTS})")


def test_a_size_is_two_numbers() -> None:
    assert call("sizeOf('1280x800')") == [1280, 800]
    assert "WIDTHxHEIGHT" in call("sizeOf('wide')")


def test_the_console_is_told_once_without_the_token_and_without_the_absent_devices() -> None:
    said = [
        ["error", "failed http://127.0.0.1:1/events?token=SECRET"],
        ["error", "failed http://127.0.0.1:1/events?token=SECRET"],
        ["error", "the server responded with a status of 404 (Not Found) http://127.0.0.1:1/devices/overlay"],
    ]
    assert call(f"heard({json.dumps(said)}, 'SECRET')") == [
        "error: failed http://127.0.0.1:1/events?token=(token) (2 times)"
    ]


def page(*busy: list[str]) -> str:
    """A page whose busy parts are these at each look, the last of them for good."""
    looks = "eval() { return this.seen.length > 1 ? this.seen.shift() : this.seen[0] }, settle() {}"
    return f"{{seen: {json.dumps(busy)}, {looks}}}"


def test_a_page_that_is_still_read_is_waited_for_and_no_silent_pass_at_the_end() -> None:
    assert call(f"unread({page([])}, 300)") == ""
    assert call(f"unread({page(['div.lm-pp'], ['div.lm-pp'], [])}, 3000)") == ""
    # what came reads something in its turn
    assert call(f"unread({page(['div.lm-pp'], [], ['p.reads'], [])}, 3000)") == ""
    late = call(f"unread({page(['div.lm-pp', 'div.lm-pp'])}, 300)")
    assert "still being read after 0.3 s" in late and late.endswith(": div.lm-pp")


def test_a_look_at_nothing_is_refused_before_anything_starts() -> None:
    done = node(str(SCRIPT))
    assert done.returncode == 2 and "name a place" in done.stderr
