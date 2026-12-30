"""She comes back after Windows started again: one Task Scheduler entry of her own, `Athena\\Start`, that
starts her launcher hidden, a minute after this person signs in.

It is there only while the yes to renewing counts (`Renewal.renews`), and beside the entry for schedules
(`standing/backstop.py`), which starts the shell alone: in a source copy that leaves its window blank. The
entry starts a Python without a console and that starts node without one, so nothing is seen. When she runs
already, the launcher does nothing (`app.mjs`). Windows is asked through `backstop.RUNNER`, and only where the
shell named its program: no test and no run on data of its own makes a real one."""

from __future__ import annotations

import hashlib
import logging
import os
import subprocess
import sys
import threading
from pathlib import Path
from typing import TYPE_CHECKING
from xml.sax.saxutils import escape

from athena.codes import Said, said
from athena.engine.cli import which
from athena.standing import backstop

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

TASK_NAME = "Athena\\Start"
#: The digest of the entry as it was last made, the one Windows would not take, and what it said.
TASK_KEY, REFUSED_KEY, PROBLEM_KEY = "renewal_start.task", "renewal_start.refused", "renewal_start.problem"
SCRIPT = "start.pyw"
#: What the entry runs: a renewal that was cut off is finished by its own copy of the helper, whatever state
#: the folder is in, and then she is started. A folder that is gone starts nothing.
START = """# Written by Athena: starts her after a sign-in (src/athena/renewal/at_sign_in.py).
import json, os, subprocess, sys
node, folder, app = sys.argv[1:4]
no = subprocess.DEVNULL
flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
try:
    with open(os.path.join(folder, "order.json"), encoding="utf-8") as f:
        order = json.load(f)
except (OSError, ValueError):
    order = {"ended": "none"}
helper = os.path.join(folder, "renew.mjs")
if not order.get("ended") and order.get("step") != "ending" and os.path.isfile(helper):
    more = {"stdin": no, "stdout": no, "stderr": no, "creationflags": flags}
    subprocess.run([node, helper, folder, "--hidden"], cwd=folder, **more)
if os.path.isfile(app):
    with open(os.path.join(folder, "app.log"), "ab") as said:
        subprocess.Popen([node, app, "--background"], cwd=os.path.dirname(os.path.dirname(app)), stdin=no,
                         stdout=said, stderr=said, creationflags=flags)
"""

_LOCK = threading.Lock()


def _user() -> str:
    name = os.environ.get("USERNAME", "")
    domain = os.environ.get("USERDOMAIN", "")
    return f"{domain}\\{name}" if domain else name


def task_xml(python: str, arguments: str, user: str) -> str:
    who = f"<UserId>{escape(user)}</UserId>"
    return (
        '<?xml version="1.0" encoding="UTF-16"?>\n'
        '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">\n'
        "  <RegistrationInfo>\n"
        "    <Description>Starts Athena in the tray after you sign in, so that her work goes on. Athena "
        "removes this entry when you no longer let her renew herself.</Description>\n"
        "  </RegistrationInfo>\n"
        f"  <Triggers>\n    <LogonTrigger>{who}<Delay>PT1M</Delay></LogonTrigger>\n  </Triggers>\n"
        '  <Principals>\n    <Principal id="Author">\n'
        f"      {who}\n"
        "      <LogonType>InteractiveToken</LogonType>\n"
        "      <RunLevel>LeastPrivilege</RunLevel>\n"
        "    </Principal>\n  </Principals>\n"
        "  <Settings>\n"
        "    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\n"
        "    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\n"
        "    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\n"
        "    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>\n"
        "  </Settings>\n"
        '  <Actions Context="Author">\n'
        "    <Exec>\n"
        f"      <Command>{escape(python)}</Command>\n"
        f"      <Arguments>{escape(arguments)}</Arguments>\n"
        "    </Exec>\n"
        "  </Actions>\n"
        "</Task>\n"
    )


def _python() -> Path:
    """This Python itself, not the launcher in the working copy, and the one of the two without a console."""
    return Path(getattr(sys, "_base_executable", None) or sys.executable).with_name("pythonw.exe")


def reconcile(daemon: Daemon, root: Path, wanted: bool, *, again: bool = False) -> None:
    """Makes the entry, or takes it away. `again` makes it anew even when nothing changed: the person may have
    removed it. What Windows would not take is asked again only then, or when it would be another entry."""
    if not backstop.available() or daemon.data_dir is None:
        return
    settings, name = daemon.settings, backstop.task_name(name=TASK_NAME)
    with _LOCK:
        if not wanted:
            settings.set(REFUSED_KEY, "")
            settings.set(PROBLEM_KEY, "")
            if settings.get(TASK_KEY) and backstop.RUNNER(["/Query", "/TN", name]).code == 0:
                ran = backstop.RUNNER(["/Delete", "/TN", name, "/F"])
                if ran.code != 0:  # the next look tries again
                    log.warning("the entry that starts her was not taken away (exit %s)", ran.code)
                    return
            settings.set(TASK_KEY, "")
            return
        folder = daemon.data_dir.resolve() / "renewal"
        node, python = which("node"), _python()
        if node is None or not python.is_file():
            settings.set(PROBLEM_KEY, "node" if node is None else python.name)
            return
        app = root / "apps" / "desktop" / "scripts" / "app.mjs"
        arguments = subprocess.list2cmdline(["-I", str(folder / SCRIPT), node, str(folder), str(app)])
        xml = task_xml(str(python), arguments, _user())
        mark = hashlib.sha256((xml + START).encode("utf-8")).hexdigest()
        if not again and mark in (settings.get(TASK_KEY), settings.get(REFUSED_KEY)):
            return
        folder.mkdir(parents=True, exist_ok=True)
        (folder / SCRIPT).write_text(START, encoding="utf-8")
        path = folder / "start.xml"
        path.write_text(xml, encoding="utf-16")
        ran = backstop.RUNNER(["/Create", "/TN", name, "/XML", str(path), "/F"])
        if ran.code != 0:
            settings.set(REFUSED_KEY, mark)
            settings.set(PROBLEM_KEY, backstop.first_line(ran.err) or f"exit {ran.code}")
            log.warning("Windows did not make the entry that starts her (exit %s)", ran.code)
            return
        settings.set(TASK_KEY, mark)
        settings.set(REFUSED_KEY, "")
        settings.set(PROBLEM_KEY, "")


def problem(daemon: Daemon) -> Said | None:
    """Why she does not come back by herself after a restart, though the yes stands."""
    if backstop.PLATFORM != "win32":
        return said("renewal.no_start_here")
    why = daemon.settings.get(PROBLEM_KEY)
    return said("renewal.no_start", why=why) if why else None
