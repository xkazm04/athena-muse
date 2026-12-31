"""Whether an agent may begin now, and the record of how hard this computer worked (ADR 0217). The
readings are played: nothing here depends on this machine's load."""

from __future__ import annotations

import json
import subprocess
import sys
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.runs import process
from athena.runs.process import ceiling
from athena.server import create_app
from athena.vitals.load import KEPT_DAYS
from athena.vitals.probe import CpuTimes, Memory, Probe, Readers
from athena.vitals.room import AGENT_MB, CHARGED_S, Room

MB = 1 << 20
AT = datetime(2026, 12, 31, 10, 0, 1, tzinfo=UTC)


@dataclass
class At:
    """An agent's program that works, with what it has in memory."""

    cwd: Path
    agent: str | None = "codex"
    mb: int | None = 0

    def in_memory(self) -> int | None:
        return None if self.mb is None else self.mb * MB


class Computer:
    """A computer of 64,000 MB whose readings a test sets, and the daemon on it."""

    def __init__(self, folder: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        self.ram, self.cpu, self.seconds, self.at = 40.0, 10.0, 0.0, AT
        self.programs: list[At] = []
        self._times = [0.0, 0.0]
        monkeypatch.setattr(clock, "now", lambda: self.at)
        monkeypatch.setattr(ceiling, "working", lambda: list(self.programs))
        self.daemon = Daemon.open(folder / "data")
        self.daemon.room = self.room = Room(lambda: self.seconds)
        self.room.bind(self.daemon)
        self.data = (folder / "data").resolve()
        service = self.room.service
        assert service is not None
        service.sampler.probe = Probe(
            folder,
            readers=Readers(memory=self._memory, cpu=self._cpu),
            disk=lambda _: 200_000,
            nvidia_smi="nvidia-smi",
            run=lambda argv, timeout: None,
        )
        self.sampler, self.params = service.sampler, self.daemon.usage.params

    def _memory(self) -> Memory:
        return Memory(64_000, round(64_000 * (100 - self.ram) / 100))

    def _cpu(self) -> CpuTimes:
        self._times[0] += 100 - self.cpu
        self._times[1] += 100
        return CpuTimes(*self._times)

    def reads(self, times: int = 1, **figures: float) -> None:
        """So many readings, five seconds apart."""
        for name, value in figures.items():
            setattr(self, name, value)
        for _ in range(times):
            self.seconds += 5
            self.at += timedelta(seconds=5)
            self.sampler.sample()

    def why(self) -> str | None:
        why = self.room.why()
        return None if why is None else why.code["code"]

    def run(self, run_id: str, agent: str = "codex") -> At:
        self.daemon.store.run(
            "INSERT INTO agent_runs(id, space_id, status, started, night, body, place)"
            " VALUES (?, 's', 'running', ?, NULL, ?, '{}')",
            (run_id, clock.now_iso(), json.dumps({"agent": agent})),
        )
        program = At(self.data / "box" / "01" / run_id, agent)
        self.programs.append(program)
        return program

    def ends(self, run_id: str) -> None:
        self.daemon.store.run("UPDATE agent_runs SET status = 'review' WHERE id = ?", (run_id,))
        self.programs = [one for one in self.programs if run_id not in one.cwd.parts]

    def rows(self) -> list[dict[str, Any]]:
        return [dict(row) for row in self.daemon.store.query("SELECT * FROM work_load ORDER BY at")]

    def client(self) -> TestClient:
        return TestClient(create_app(self.daemon, "t"), headers={"Authorization": "Bearer t"})


@pytest.fixture
def pc(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Computer]:
    made = Computer(tmp_path, monkeypatch)
    yield made
    made.daemon.store.close()


# --- the lines the person set -------------------------------------------------------------------------------


def test_nothing_is_held_before_a_reading_and_the_defaults_are_the_old_lines(pc: Computer) -> None:
    pc.ram = 99
    assert pc.room.held() is None
    pc.reads(ram=91.9)
    assert pc.why() is None
    pc.reads(ram=92)
    assert pc.why() == "vitals.memory"
    pc.reads(ram=85)
    assert pc.why() == "vitals.memory"
    pc.reads(ram=84.9)
    assert pc.why() is None


def test_the_lines_and_the_way_back_follow_the_setting(pc: Computer) -> None:
    pc.params.set("room_ram_pct", 75)
    pc.params.set("room_cpu_pct", 80)
    pc.reads(ram=75)
    held = pc.room.held()
    assert held is not None and held.text == "Waiting for room: memory is 75% full (goes on below 69%)."
    pc.reads(ram=70)
    assert pc.why() == "vitals.memory"
    pc.reads(ram=69)
    assert pc.why() is None
    pc.reads(1, cpu=50)  # the first is a difference to nothing
    pc.reads(2, cpu=80)
    assert pc.why() is None
    pc.reads()
    assert pc.why() == "vitals.processors"
    pc.reads(cpu=63)
    assert pc.why() == "vitals.processors"
    pc.reads(cpu=62)
    assert pc.why() is None


def test_a_changed_setting_counts_at_once_with_no_new_reading(pc: Computer) -> None:
    pc.reads(4, ram=80, cpu=85)
    assert pc.why() is None
    pc.params.set("room_ram_pct", 75)
    assert pc.why() == "vitals.memory"
    pc.params.set("room_ram_pct", 85)  # 80 is above the way back of 85, and nobody held it at 85
    assert pc.why() is None
    pc.params.set("room_cpu_pct", 80)
    assert pc.why() == "vitals.processors"


# --- what a start is charged --------------------------------------------------------------------------------


def test_five_starts_in_a_minute_do_not_each_believe_the_same_free_memory(pc: Computer) -> None:
    pc.params.set("room_ram_pct", 70)
    pc.reads(ram=60)  # 6,400 MB below the line: three agents of 2,000 fit, and the fourth start crosses it
    begun = 0
    for n in range(5):
        if pc.room.held() is None:
            pc.run(f"agrun_{n}")
            begun += 1
    assert begun == 4 and AGENT_MB == 2000
    assert pc.why() == "vitals.begun"
    pc.reads()
    assert pc.why() == "vitals.begun"  # they have nothing yet, and are charged all the same


def test_a_charge_goes_as_the_reading_shows_it(pc: Computer) -> None:
    pc.params.set("room_ram_pct", 70)
    program = pc.run("agrun_1")
    pc.reads(ram=60)
    assert pc.room._owed() == AGENT_MB
    program.mb = 1500
    pc.reads()
    assert pc.room._owed() == AGENT_MB - 1500
    program.mb = 2100
    pc.reads()
    assert pc.room._owed() == 0
    program.mb = 300  # its tests are over: it has shown once what it takes
    pc.reads()
    assert pc.room._owed() == 0


def test_a_start_that_stays_small_is_charged_no_longer_than_ten_minutes(pc: Computer) -> None:
    pc.run("agrun_1").mb = 100
    pc.reads()
    assert pc.room._owed() == AGENT_MB - 100
    pc.seconds += CHARGED_S
    assert pc.room._owed() == 0


def test_an_agent_is_charged_the_largest_of_its_last_ones_with_all_they_started(pc: Computer) -> None:
    for n, sizes in enumerate([(900, 3000), (200, 100)]):
        name = f"agrun_{n}"
        pc.run(name).mb = sizes[0]
        beside = At(pc.data / "box" / "01" / f"{name}.scratch", None, sizes[1])  # its tests
        pc.programs.append(beside)
        pc.reads()
        pc.programs.remove(beside)
        pc.ends(name)
        pc.reads()
    assert pc.room._owed() == 0
    pc.run("agrun_9")
    pc.run("agrun_8", "claude_code")  # of which none was seen
    assert pc.room._owed() == 3900 + AGENT_MB
    pc.ends("agrun_8")
    pc.ends("agrun_9")
    for n in range(5):  # small ones since: the large one is forgotten
        pc.run(f"agrun_s{n}").mb = 500
        pc.reads()
        pc.ends(f"agrun_s{n}")
    pc.run("agrun_10")
    assert pc.room._owed() == 500


def test_a_try_of_a_swarm_is_charged_as_a_run_is(pc: Computer) -> None:
    pc.reads()
    pc.room.began("swt_1", "codex")
    pc.programs = [At(pc.data / "box" / "02" / "swt_1", mb=700)]
    pc.reads()
    assert pc.room._owed() == AGENT_MB - 700
    pc.room.ended("swt_1")
    assert pc.room._owed() == 0


# --- the record ---------------------------------------------------------------------------------------------


def test_a_row_a_minute_with_the_means_and_the_most(pc: Computer) -> None:
    pc.run("agrun_1").mb = 1000
    pc.programs += [At(pc.data / "x", None, 24), At(Path("C:/elsewhere") / "data", mb=9000)]
    pc.reads(6, ram=60, cpu=50)
    pc.reads(5, ram=70, cpu=50)  # to 10:00:56
    assert pc.rows() == []
    pc.reads()
    (row,) = pc.rows()
    assert row == {
        "at": "2026-12-31T10:00:00Z",
        "ram": pytest.approx((6 * 60 + 5 * 70) / 11, abs=0.1),
        "cpu": 50.0,
        "runs": 1,
        "agents": 1,
        "agents_mb": 1024,
        "waited": 0,
    }


def test_only_somebody_who_wanted_to_begin_has_waited(pc: Computer) -> None:
    pc.reads(ram=40)
    assert pc.room.held() is None  # it began
    pc.reads(12, ram=95)
    assert pc.room.why() is not None  # somebody only looked
    pc.reads(12)
    assert pc.room.held() is not None
    pc.reads(12)
    assert [row["waited"] for row in pc.rows()] == [0, 0, 1]


def test_rows_go_after_fourteen_days(pc: Computer) -> None:
    pc.reads(13)
    assert len(pc.rows()) == 1
    pc.at += timedelta(days=KEPT_DAYS)
    pc.reads(13)
    assert [row["at"][:10] for row in pc.rows()] == ["2027-01-14"]


def test_the_load_is_answered_by_the_minute_and_a_week_by_ten(pc: Computer) -> None:
    pc.reads(13 * 12, ram=95)
    client = pc.client()
    day = client.get("/load").json()
    assert [p["at"][11:16] for p in day["points"]] == [f"10:{n:02}" for n in range(13)]
    assert day["points"][0]["ram_pct"] == 95.0 and "waited" not in day["points"][0]
    assert (day["ram_limit"], day["cpu_limit"], day["at_once"]) == (92, 90, 1)
    assert day["held_code"]["code"] == "vitals.memory" and day["held"].startswith("Waiting for room")
    week = client.get("/load?hours=168").json()
    assert [p["at"][11:16] for p in week["points"]] == ["10:00", "10:10"]
    for asked in ("0", "169", "x", "-1", "²"):
        assert client.get("/load", params={"hours": asked}).status_code == 400
    assert TestClient(create_app(pc.daemon, "t")).get("/load").status_code == 401


def test_a_figure_that_could_not_be_read_is_left_out_and_never_zero(pc: Computer) -> None:
    pc.run("agrun_1").mb = None
    pc.sampler.probe.readers = Readers()
    pc.reads(13)
    (point,) = pc.client().get("/load").json()["points"]
    assert point == {"at": "2026-12-31T10:00:00Z", "runs": 1, "agents": 1}
    assert pc.why() is None


def test_the_report_reads_the_rows_and_changes_nothing(pc: Computer) -> None:
    pc.daemon.spaces.create({"name": "Poof"})
    space = pc.daemon.store.query("SELECT id FROM spaces WHERE name = 'Poof'")[0]["id"]
    pc.run("agrun_1")
    pc.daemon.store.run("UPDATE agent_runs SET space_id = ?", (space,))
    pc.reads(24, ram=50, cpu=85)
    pc.reads(24, ram=70, cpu=50)
    pc.reads(24, ram=95, cpu=50)
    pc.room.held()
    pc.reads(12)
    script = Path(__file__).parents[1] / "scripts" / "load_report.py"
    line = [sys.executable, str(script), "--data", str(pc.data), "--until", clock.iso(pc.at)]
    before = pc.rows()
    done = subprocess.run(line, capture_output=True, text=True, encoding="utf-8", check=False)
    assert done.returncode == 0, done.stderr
    told = " ".join(done.stdout.split())
    assert "under 60 % 29 %" in told and "60 to 80 % 29 %" in told and "over 80 % 43 %" in told
    assert "Waited for room 1 of 7 minutes" in told and "Poof 1" in told
    assert pc.rows() == before


# --- who asks, and when it is read --------------------------------------------------------------------------


def test_a_daemon_with_no_other_device_reads_itself_while_it_is_served(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon = Daemon.open(tmp_path / "data")
    service = daemon.room.service
    assert daemon.peers is None and service is not None
    seen: list[str] = []
    monkeypatch.setattr(service.sampler, "start", lambda: seen.append("start"))
    monkeypatch.setattr(service.sampler, "stop", lambda: seen.append("stop"))
    monkeypatch.setattr("athena.twins.poller.interval", lambda: 3600.0)
    with TestClient(create_app(daemon, "t")):
        assert seen == ["start"]
    assert seen == ["start", "stop"]


def test_the_limit_on_the_processors_is_taken_from_the_setting_at_once(
    pc: Computer, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[float] = []
    monkeypatch.setattr(ceiling, "set", asked.append)
    answer = pc.client().post("/usage/settings", json={"key": "work_cpu_pct", "value": 60})
    assert answer.status_code == 200 and set(asked) == {60.0}


def test_the_record_names_no_project_and_stays_out_of_a_bundle() -> None:
    from athena.export import KEPT_OUT, TABLES

    assert "work_load" in KEPT_OUT and "work_load" not in TABLES
    assert process.ceiling._pct == 100.0  # no test left a limit behind
