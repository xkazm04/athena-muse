"""The backstop for schedules and night work when Athena has been quit: one Windows Task Scheduler entry,
`Athena\\Schedules`, that starts the desktop app hidden in the tray as they come due.

It is made only after the person said yes, and it follows what is scheduled: its triggers are the
schedules' times and, while a project can run at night, the night's start hour. It is made again when
they change, and it goes when no schedule is on and no project can run at night. When the last schedule
is removed and no open-ended project is left, the yes is forgotten, so the next one is asked about
again; a no is kept, so she does not ask twice.

The entry starts the program the desktop shell named in `ATHENA_SHELL_EXE`. Without that (a daemon run
by hand, a test, a run on a data folder of its own) or off Windows there is nothing to start and
nothing is touched.

An installed copy has an entry of its own beside a development copy's: the name follows the app's identity
(`task_name`). The uninstaller takes it away with `python -m athena.standing.backstop --forget <program>
--identity <identifier>`, and only when it starts that very program.

`reconcile` is called after a change and on every tick of the routine host, so a schedule paused, a
project closed or erased reaches the entry too."""

from __future__ import annotations

import argparse
import hashlib
import logging
import os
import re
import subprocess
import sys
import threading
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any
from xml.sax.saxutils import escape, unescape

from athena import identity
from athena.codes import said
from athena.contracts import BackstopState, Routine
from athena.errors import ApiError
from athena.standing import night, schedules
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

SHELL_ENV = "ATHENA_SHELL_EXE"
#: A name of its own, so a test can stand in for Windows without changing `sys` for everyone.
PLATFORM: str = sys.platform
#: The development copy's entry; another identity stands behind it (`task_name`).
TASK_NAME = "Athena\\Schedules"
#: What the person said (`yes`, `no`, or nothing yet).
ANSWER_KEY = "standing.backstop"
#: The digest of the entry Windows holds, as Athena last made it; empty when she made none.
TASK_KEY = "standing.task"
#: What Windows would not do, as `<code>\n<why>`, and the digest it would not take (tried once, not
#: every tick).
PROBLEM_KEY = "standing.problem"
REFUSED_KEY = "standing.refused"
TIMEOUT_S = 30
#: Task Scheduler takes 48 triggers; past this many times of day the entry wakes her on an interval.
TIMES_MAX = 40
#: A date long past: a trigger's start only fixes its time of day.
_START = "2026-01-01"

_LOCK = threading.Lock()


@dataclass(frozen=True)
class Ran:
    code: int
    err: str = ""
    out: str = ""


def run_schtasks(args: list[str]) -> Ran:
    """`schtasks <args>`, with no window of its own."""
    try:
        done = subprocess.run(
            ["schtasks", *args],
            capture_output=True,
            timeout=TIMEOUT_S,
            check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError) as e:
        return Ran(-1, type(e).__name__)
    said_in = "oem" if os.name == "nt" else "utf-8"
    err, out = (text.decode(said_in, "replace") for text in (done.stderr, done.stdout))
    return Ran(done.returncode, err, out)


#: What runs a command; a test puts its own here, so no test touches the computer's tasks.
RUNNER: Callable[[list[str]], Ran] = run_schtasks


def task_name(who: str | None = None, name: str = TASK_NAME) -> str:
    """An entry's name for this copy of Athena, or for the copy `who`."""
    who = who or identity.current()
    if who == identity.DEVELOPMENT:
        return name
    return f"{name} {re.sub(r'[^A-Za-z0-9.-]', '-', who)}"


def app_exe() -> str:
    return os.environ.get(SHELL_ENV, "").strip()


def available() -> bool:
    return PLATFORM == "win32" and bool(app_exe())


def _calendar(time: str) -> str:
    return (
        "    <CalendarTrigger>\n"
        f"      <StartBoundary>{_START}T{time}:00</StartBoundary>\n"
        "      <ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay>\n"
        "    </CalendarTrigger>\n"
    )


def _interval(minutes: int) -> str:
    return (
        "    <TimeTrigger>\n"
        f"      <Repetition><Interval>PT{minutes}M</Interval></Repetition>\n"
        f"      <StartBoundary>{_START}T00:00:00</StartBoundary>\n"
        "    </TimeTrigger>\n"
    )


def task_xml(exe: str, on: list[Routine], night_at: str | None = None) -> str:
    """The entry for these schedules and the night's start (`night_at`, HH:00, when a project can run at
    night): a daily trigger per time of day, and one repeating at the shortest interval any of the other
    schedules has (Task Scheduler repeats within a day at most)."""
    times = sorted({r["at"] for r in on if "at" in r} | ({night_at} if night_at else set()))
    every = [r["cadence_s"] // 60 for r in on if "at" not in r]
    if len(times) > TIMES_MAX:
        times, every = [], [*every, schedules.EVERY_MIN]
    triggers = "".join(_calendar(t) for t in times)
    if every:
        triggers += _interval(min(*every, 24 * 60))
    return (
        '<?xml version="1.0" encoding="UTF-16"?>\n'
        '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">\n'
        "  <RegistrationInfo>\n"
        "    <Description>Starts Athena in the tray for the schedules and night work you set. Athena "
        "removes this entry when nothing needs it.</Description>\n"
        "  </RegistrationInfo>\n"
        f"  <Triggers>\n{triggers}  </Triggers>\n"
        '  <Principals>\n    <Principal id="Author">\n'
        "      <LogonType>InteractiveToken</LogonType>\n"
        "      <RunLevel>LeastPrivilege</RunLevel>\n"
        "    </Principal>\n  </Principals>\n"
        "  <Settings>\n"
        "    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\n"
        "    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>\n"
        "    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>\n"
        "    <StartWhenAvailable>true</StartWhenAvailable>\n"
        "    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>\n"
        "  </Settings>\n"
        '  <Actions Context="Author">\n'
        "    <Exec>\n"
        f"      <Command>{escape(exe)}</Command>\n"
        "      <Arguments>--background</Arguments>\n"
        "    </Exec>\n"
        "  </Actions>\n"
        "</Task>\n"
    )


def first_line(text: str) -> str:
    for line in text.splitlines():
        if line.strip():
            return line.strip()[:200]
    return ""


def _fail(daemon: Daemon, code: str, ran: Ran) -> None:
    daemon.settings.set(PROBLEM_KEY, f"{code}\n{first_line(ran.err) or f'exit {ran.code}'}")
    log.warning("the Task Scheduler entry could not be changed (%s, exit %s)", code, ran.code)


def _make(daemon: Daemon, xml: str, mark: str) -> None:
    assert daemon.data_dir is not None
    folder = daemon.data_dir / "standing"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "task.xml"
    path.write_text(xml, encoding="utf-16")
    ran = RUNNER(["/Create", "/TN", task_name(), "/XML", str(path), "/F"])
    if ran.code != 0:
        daemon.settings.set(REFUSED_KEY, mark)
        _fail(daemon, "standing.backstop.refused", ran)
        return
    daemon.settings.set(TASK_KEY, mark)
    daemon.settings.set(REFUSED_KEY, "")
    daemon.settings.set(PROBLEM_KEY, "")


def _drop(daemon: Daemon) -> None:
    daemon.settings.set(REFUSED_KEY, "")
    if not daemon.settings.get(TASK_KEY):
        daemon.settings.set(PROBLEM_KEY, "")
        return
    if RUNNER(["/Query", "/TN", task_name()]).code == 0:  # not there: the person removed it themselves
        ran = RUNNER(["/Delete", "/TN", task_name(), "/F"])
        if ran.code != 0:
            _fail(daemon, "standing.backstop.kept", ran)
            return
    daemon.settings.set(TASK_KEY, "")
    daemon.settings.set(PROBLEM_KEY, "")


def _night_start(daemon: Daemon) -> str | None:
    """HH:00 of the night's start, while some project can run at night."""
    if not night.projects(daemon):
        return None
    return f"{int(Params(daemon.settings).number('night_from_hour')):02d}:00"


def reconcile(daemon: Daemon, *, again: bool = False) -> None:
    """Makes the entry match the answer and what is scheduled. `again` makes it anew even when nothing
    changed (at start, and when the person answers): they may have removed it themselves."""
    if not available() or daemon.data_dir is None:
        return
    with _LOCK:
        agreed = daemon.settings.get(ANSWER_KEY) == "yes"
        if agreed and not schedules.held(daemon) and not night.open_projects(daemon):
            daemon.settings.set(ANSWER_KEY, "")  # it went with the last thing that was scheduled
            agreed = False
        on = schedules.active(daemon) if agreed else []
        night_at = _night_start(daemon) if agreed else None
        if not on and night_at is None:
            _drop(daemon)
            return
        xml = task_xml(app_exe(), on, night_at)
        mark = hashlib.sha256(xml.encode("utf-8")).hexdigest()
        if not again and mark in (daemon.settings.get(TASK_KEY), daemon.settings.get(REFUSED_KEY)):
            return
        _make(daemon, xml, mark)


def answer(daemon: Daemon, agree: Any) -> None:
    """The person's yes or no to the entry."""
    if not isinstance(agree, bool):
        raise ApiError("bad_request", "agree is true or false")
    if not available():
        raise ApiError("bad_request", said("standing.backstop.unavailable"))
    daemon.settings.set(ANSWER_KEY, "yes" if agree else "no")
    reconcile(daemon, again=True)


def state(daemon: Daemon) -> BackstopState:
    out: BackstopState = {"available": available(), "registered": bool(daemon.settings.get(TASK_KEY))}
    given = daemon.settings.get(ANSWER_KEY)
    if given == "yes" or given == "no":
        out["answer"] = "yes" if given == "yes" else "no"
    code, _, why = daemon.settings.get(PROBLEM_KEY).partition("\n")
    if code:
        words = said(code, why=why)
        out["problem"] = words.text
        out["problem_code"] = words.code
    return out


def _as_said(text: str) -> str:
    """`text` as `schtasks` prints it: in the console's own letters, the nearest one for a letter it lacks."""
    return text.encode("oem", "replace").decode("oem", "replace") if os.name == "nt" else text


def _same(one: str, other: str) -> bool:
    """Two spellings of one file, such as Windows' short names."""
    try:
        return os.path.samefile(one, other)
    except OSError:
        return False


def forget(program: str, who: str) -> bool:
    """Takes the entry of the copy `who` away when `program` is what it starts; True when it did. One that
    starts something else stays: it is not this copy's."""
    name = task_name(who)
    found = RUNNER(["/Query", "/TN", name, "/XML"])
    command = re.search(r"<Command>(.*?)</Command>", found.out, re.DOTALL) if found.code == 0 else None
    if command is None:
        return False
    starts = unescape(command[1], {"&quot;": '"'}).strip().strip('"')
    if starts.casefold() != _as_said(program).casefold() and not _same(starts, program):
        return False
    return RUNNER(["/Delete", "/TN", name, "/F"]).code == 0


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Takes Athena's Task Scheduler entry away.")
    parser.add_argument("--forget", required=True, metavar="PROGRAM", help="only when it starts this program")
    parser.add_argument("--identity", required=True, help="the app identifier of the copy it belongs to")
    args = parser.parse_args(argv)
    print("taken away" if forget(args.forget, args.identity) else "nothing of this copy's was there")


if __name__ == "__main__":
    main()
