"""A page for the person is opened by a program in between, so the browser is no child of the service."""

from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import pytest

from athena import in_browser


@pytest.mark.parametrize(
    "url", ["", "calc.exe", "file:///C:/a.exe", "ms-settings:", r"C:\Windows\explorer.exe"]
)
def test_nothing_but_a_web_page_is_opened(url: str, monkeypatch: pytest.MonkeyPatch) -> None:
    def started(*_: Any, **__: Any) -> None:
        raise AssertionError("something was started")

    monkeypatch.setattr(subprocess, "Popen", started)
    monkeypatch.setattr(in_browser.webbrowser, "open", started)
    with pytest.raises(ValueError):
        in_browser.show(url)


@pytest.mark.skipif(sys.platform != "win32", reason="Windows keeps the line from a program to its parent")
def test_what_was_opened_outlives_the_end_of_everything_the_service_started(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The real program in between, opening a stand-in for a browser: a script that runs without a window."""
    alive, stop = tmp_path / "alive", tmp_path / "stop"
    page = tmp_path / "browser.py"
    page.write_text(
        "import pathlib, sys, time\n"
        f"alive, stop = pathlib.Path({str(alive)!r}), pathlib.Path({str(stop)!r})\n"
        "end = time.time() + 60\n"
        "while time.time() < end and not stop.exists():\n"
        "    alive.write_text(str(time.time()))\n"
        "    time.sleep(0.1)\n",
        encoding="utf-8",
    )
    opens = in_browser._ASK.replace(
        "os.startfile(sys.argv[1])", "os.startfile(sys.executable, 'open', sys.argv[1], None, 0)"
    )
    assert opens != in_browser._ASK
    service = subprocess.Popen(
        [
            sys.executable,
            "-c",
            f"import subprocess, sys, time; subprocess.Popen([sys.executable, '-c', {opens!r}, {str(page)!r}]"
            ", creationflags=subprocess.CREATE_NO_WINDOW).wait(); print('asked', flush=True); time.sleep(60)",
        ],
        stdout=subprocess.PIPE,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    try:
        assert service.stdout is not None
        assert service.stdout.readline().strip() == b"asked"
        for _ in range(200):  # a busy computer starts it late
            if alive.exists():
                break
            time.sleep(0.1)
        # what it says of a program that ended by itself meanwhile does not matter: the service has to be gone
        subprocess.run(["taskkill", "/PID", str(service.pid), "/T", "/F"], capture_output=True)
        service.wait(timeout=10)
        before = alive.read_text()
        time.sleep(1)
        assert alive.read_text() != before, "it was ended with the service"
    finally:
        stop.touch()
        service.kill()
        time.sleep(0.3)
    assert os.path.exists(alive)
