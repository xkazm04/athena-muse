"""One model call and what comes out of it (`athena.calls`): how long it may run and that a stop ends it,
reading JSON out of its answer, and the last answers that could not be used."""

from __future__ import annotations

import json
import sys
import threading
import time
from pathlib import Path

import pytest

from athena import calls
from athena.engine import EngineError, cli


def test_the_default_limits_hold_and_are_set_for_one_thread_only() -> None:
    assert cli.current_limits() == cli.CallLimits(cli.CLI_TIMEOUT_S, None) and cli.CLI_TIMEOUT_S == 300.0
    with cli.call_limits(cli.CallLimits(None, threading.Event())):
        assert cli.current_limits().timeout_s is None
    assert cli.current_limits() == cli.CallLimits(cli.CLI_TIMEOUT_S, None)  # reset


def test_a_call_past_its_limit_is_stopped_and_a_stop_kills_the_whole_tree() -> None:
    sleep = cli.CliCall(
        [sys.executable, "-c", "import time; time.sleep(30)"], None, cli.child_env(), Path.cwd()
    )
    started = time.monotonic()
    with cli.call_limits(cli.CallLimits(0.3, None)), pytest.raises(EngineError) as info:
        cli.run_cli(sleep)
    assert "longer than 0.3 seconds" in info.value.reason and time.monotonic() - started < 10

    # A wrapper whose child holds the pipe: only a tree kill ends the read.
    nested = "import subprocess, sys; subprocess.run([sys.executable, '-c', 'import time; time.sleep(30)'])"
    cancel = threading.Event()
    threading.Timer(0.3, cancel.set).start()
    started = time.monotonic()
    with cli.call_limits(cli.CallLimits(None, cancel)), pytest.raises(EngineError) as info:
        list(cli.stream_cli(cli.CliCall([sys.executable, "-c", nested], None, cli.child_env(), Path.cwd())))
    assert info.value.reason == cli.STOPPED and time.monotonic() - started < 10


def test_every_unusable_answer_is_kept_the_newest_three(tmp_path: Path) -> None:
    folder = tmp_path / "work"
    for n in range(1, calls.FAILED_KEPT + 2):
        assert calls.keep_failed(folder, f"answer {n}").name == f"failed-{n}.txt"
    kept = {p.name: p.read_text(encoding="utf-8") for p in folder.iterdir()}
    assert kept == {f"failed-{n}.txt": f"answer {n}" for n in (2, 3, 4)}


def test_an_answer_is_read_through_a_fence_and_words_around_it() -> None:
    assert calls.first_object('Here it is:\n```json\n{"plan": 1}\n```\nDone.', "plan") == {"plan": 1}


def test_a_fenced_snippet_does_not_hide_the_answer_outside_the_fence() -> None:
    body = json.dumps({"plan": {"steps": ["a", "b"]}})
    answer = f'For example:\n```json\n{{"title": "a snippet"}}\n```\nThe plan:\n{body}\n'
    assert calls.first_object(answer, "plan") == json.loads(body)


def test_an_answer_one_closing_bracket_short_is_read_whole() -> None:
    assert calls.first_object('{"plan": {"steps": ["a", "b"]}', "plan") == {"plan": {"steps": ["a", "b"]}}


def test_the_repair_message_quotes_the_text_around_the_break() -> None:
    why = calls.json_error('{"plan": {"a": 1}}, "world": {"b": 2}}')
    assert why is not None and '"world"' in why and ">>" in why


def test_closed_balances_only_what_is_left_open() -> None:
    assert calls.closed('{"a": "x}", "b": [1, {"c": 2}') == '{"a": "x}", "b": [1, {"c": 2}]}'
    assert calls.closed('{"a": 1}') is None  # nothing open
    assert calls.closed('{"a": "cut') is None  # ends inside a string
    assert calls.closed('{"a": 1]') is None  # a wrong closer is not guessed at
    assert calls.closed('{"q": "\\"}"') == '{"q": "\\"}"}'
