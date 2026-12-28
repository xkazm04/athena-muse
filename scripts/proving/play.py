"""Two days with Athena, through her own daemon and its own routes: the sentence, her questions, the
signature, one file, her page; the day after a changed fact and "What should I do first?", her page again and
her answer.

Each step is written down when it is done (`record.State`), and the daemon keeps its own folder, so a run that
was ended goes on where it stood. What a person says is decided in `person.py`; everything she files is
signed."""

from __future__ import annotations

import contextlib
import json
import os
import subprocess
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

import cards as people
import record
from person import Act, Person

HERE = Path(__file__).resolve().parent
DAY_S = 86_400
UP_S = 90.0
#: One reading or one turn with a real model; needs.md measured 11 s for a turn in the middle.
ANSWER_S = 900.0
#: Her page is taken once no model is under way and none has begun for this long.
QUIET_S = {True: 0.6, False: 4.0}  # by simulated or not
QUESTIONS_MAX = 24
#: How she says that she could not take somebody's own words as an answer (buildup/reading.py, read_words):
#: no fault of the engine, and the person is still there.
REFUSED = "choose one, or say it again"
#: The person's keys and choices: none of them reaches a daemon of the proving ground.
_KEYS = (
    "META_API_KEY ANTHROPIC_API_KEY OPENAI_API_KEY ATHENA_ENGINE ATHENA_MODEL META_MODEL META_BASE_URL "
    "ANTHROPIC_BASE_URL OPENAI_BASE_URL ATHENA_LOCAL_URL ATHENA_LOCAL_MODEL ATHENA_CLAUDE_TOOLS ATHENA_TOKEN "
    "ATHENA_DATA_DIR VIRTUAL_ENV"
)
LEFT_OUT = _KEYS.split()

#: Takes her page as the person sees it: (address, token, project, where to write) -> its blocks of text.
Take = Callable[[str, str, str, Path], list[dict[str, Any]]]


class NotReached(Exception):
    """The person did not get to the end of the day. Never a pass, and said with where it ended."""


class EngineFailed(Exception):
    """A model did not answer. Never a pass either, and no fault of the page."""


@dataclass(frozen=True)
class Stage:
    app: Path  # the checkout under test
    work: Path  # throwaway folders stand here
    engine: str
    model: str
    seed: int
    today: date  # the second day, which is the real one
    window: str  # the origin her page is opened from

    @property
    def simulated(self) -> bool:
        return self.engine == "scripted"

    def back(self, day: date) -> int:
        """How far her clock goes back for `day`. A run taken up on a later day keeps its own days."""
        return (date.today() - day).days


def python(app: Path) -> str:
    return str(app / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python"))


def environment(stage: Stage) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k.upper() not in LEFT_OUT}
    env |= {
        "ATHENA_ENGINE": stage.engine,
        "ATHENA_TWIN_POLL": "0",  # no routine of hers runs by itself
        "ATHENA_EXTRA_ORIGINS": stage.window,
        "CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK": "1",  # another model never answers unseen
        "PYTHONDONTWRITEBYTECODE": "1",
    }
    if stage.model:
        env["ATHENA_MODEL"] = stage.model
    return env


def end_tree(process: subprocess.Popen[bytes]) -> None:
    """Closes its input, which asks it to close by itself; then the tree goes, by the id this run was
    given."""
    if process.stdin is not None:
        with contextlib.suppress(OSError):
            process.stdin.close()
    with contextlib.suppress(subprocess.TimeoutExpired):
        process.wait(timeout=12)
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True)
    else:
        process.kill()
    process.wait(timeout=10)


class Daemon:
    """The product's server on a folder of its own, `back` days before today."""

    def __init__(self, stage: Stage, folder: Path, calls: Path, back: int, card: Path | None = None) -> None:
        if back < 0:
            raise ValueError("a simulated day is never after today")
        self.data = folder / "data"
        self.data.mkdir(parents=True, exist_ok=True)
        (self.data / "daemon.json").unlink(missing_ok=True)  # an earlier one's address
        argv = [python(stage.app), "-X", "utf8", str(HERE / "launch.py"), "serve", "--app", str(stage.app)]
        argv += ["--data", str(self.data), "--calls", str(calls), "--back", str(-back * DAY_S)]
        argv += ["--beside", str(card)] if card is not None else []
        self._log = (folder / "daemon.log").open("ab")
        self.process = subprocess.Popen(
            argv,
            cwd=folder,
            env=environment(stage),
            stdin=subprocess.PIPE,
            stdout=self._log,
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        try:
            self._answers(folder)
        except BaseException:
            self.close()
            raise

    def _answers(self, folder: Path) -> None:
        until = time.monotonic() + UP_S
        while time.monotonic() < until and self.process.poll() is None:
            with contextlib.suppress(OSError, ValueError):
                said = json.loads((self.data / "daemon.json").read_text(encoding="utf-8"))
                self.url, self.token = f"http://127.0.0.1:{said['port']}", said["token"]
                self.get("/engine")  # with its own token: the daemon that answers is the one started here
                return
            time.sleep(0.1)
        raise NotReached(
            f"the daemon did not start: {(folder / 'daemon.log').read_text('utf-8', 'replace')[-600:]}"
        )

    def ask(self, method: str, path: str, body: Any = None) -> bytes:
        request = urllib.request.Request(
            self.url + path,
            data=None if body is None else json.dumps(body).encode(),
            method=method,
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=ANSWER_S) as answer:
                return bytes(answer.read())
        except urllib.error.HTTPError as e:
            said = e.read().decode("utf-8", "replace")[:300]
            raise (EngineFailed if "engine_unavailable" in said else NotReached)(
                f"{method} {path}: {said}"
            ) from e

    def get(self, path: str) -> Any:
        return json.loads(self.ask("GET", path))

    def post(self, path: str, body: Any) -> Any:
        return json.loads(self.ask("POST", path, body))

    def stream(self, path: str, body: Any) -> list[dict[str, Any]]:
        events = [json.loads(line) for line in self.ask("POST", path, body).splitlines() if line.strip()]
        for e in events:
            if e["type"] == "error":
                raise EngineFailed(str(e.get("reason") or e.get("error")))
        return events

    def close(self) -> None:
        end_tree(self.process)
        self._log.close()


class Play:
    """One person's two days with her."""

    def __init__(self, stage: Stage, card: people.Card, raw: Path, folder: Path, take: Take) -> None:
        self.stage, self.card, self.raw, self.folder, self.take = stage, card, raw, folder, take
        self.state = record.State(folder)
        self.work = stage.work / card["id"]
        self.data = self.state.data
        self.d: Daemon

    def run(self) -> None:
        for day in record.DAYS:
            paper = self.folder / f"day{day}.json"
            if paper.exists():
                continue
            card = self.raw if day == 0 and "sentence" not in self.data["done"] else None
            self.work.mkdir(parents=True, exist_ok=True)
            back = self.stage.back(self.stage.today) + 1 - day
            self.d = Daemon(self.stage, self.work, self.folder / "calls.jsonl", back, card)
            try:
                record.write(paper, self.day0() if day == 0 else self.day1())
            finally:
                self.d.close()
        if (clock := self.work / "clock.txt").exists():
            (self.folder / "clock.txt").write_bytes(clock.read_bytes())

    # --- the first day --------------------------------------------------------------------------------

    def day0(self) -> record.Row:
        self.build_up()
        person = self.person()
        for name, words in person.then():
            self.turn(0, name, words)
        self.data["told_by_end"] = person.told_by_end()
        self.state.save()
        return self.paper(0)

    def person(self) -> Person:
        return Person(
            self.card, self.stage.seed, self.data.setdefault("told", []), self.data.get("useless", 0)
        )

    def build_up(self) -> None:
        def sentence() -> str:
            self.state.say(0, self.card["opening"])
            return str(self.d.post("/buildups", {"sentence": self.card["opening"]})["id"])

        at = f"/buildups/{self.state.do('sentence', sentence)}"
        b = self.d.get(at)
        if b["state"] == "signed" and "space" not in self.data:  # ended between the signature and its record
            self.data |= {"space": b["space_id"], "build_up_said": len(self.data["said"])}
        while "space" not in self.data:
            if "plan" not in b:
                if "place" in b:  # she took it for a program and asks for a folder: only the plan is wanted
                    self.data["software"] = True
                    self.d.post(f"{at}/folder", {"how": "none"})
                self.d.stream(f"{at}/say", {})
            elif "current" in b:
                self.one_question(at, b)
            elif b.get("drafting"):  # what the signature will say is still being written
                time.sleep(QUIET_S[self.stage.simulated])
            else:
                self.data["space"] = self.d.post(f"{at}/sign", {"rev": b["rev"]})["space"]["id"]
                self.data["build_up_said"] = len(self.data["said"])  # the chat hears these in one message
                self.state.save()
                return
            b = self.d.get(at)

    def one_question(self, at: str, b: dict[str, Any]) -> None:
        person = self.person()
        acts = self.data.setdefault("acts", [])
        if len(acts) >= QUESTIONS_MAX:
            raise NotReached(f"still asking after {QUESTIONS_MAX} questions")
        q = next(q for q in b["plan"]["questions"] if q["id"] == b["current"])
        act: Act = person.answer(q, q["suggest"])
        here = f"{at}/answers/{q['id']}"
        refused = None
        if act.way == "own":
            try:
                self.d.stream(f"{at}/say", {"question": q["id"], "text": act.text})
            except EngineFailed as e:
                if REFUSED not in str(e):
                    raise
                refused = str(e)  # their words are gone; they press what she proposes
                self.d.ask("PUT", here, {"values": q["suggest"]})
        elif act.way == "pick":
            self.d.ask("PUT", here, {"values": act.values})
        elif act.way == "leave":
            self.d.post(f"{at}/decide-rest", {})
        else:
            self.d.post(f"{here}/{act.way}", {})
        if act.text:
            self.state.say(0, act.text, q["ask"] if act.way == "pick" else None)
        acts.append({"question": q["id"], "ask": q["ask"], "way": act.way, "again": act.again})
        if refused is not None:
            acts[-1]["refused"] = refused
        self.data["useless"] = person.useless
        self.state.save()

    # --- talking --------------------------------------------------------------------------------------

    def turn(self, day: int, name: str, words: str) -> str:
        """One message in the project, her whole answer, and everything she filed signed."""
        space = self.data["space"]

        def said() -> dict[str, Any]:
            # there already when the run was ended between her answer and its being written down
            reply = self.replied(space, words)
            if reply is None:
                events = self.d.stream("/run", {"text": words, "space_id": space})
                reply = "".join(e["delta"] for e in events if e["type"] == "text")
            self.state.say(day, words)
            return {"reply": reply, "signed": self.sign(space)}

        return str(self.state.do(f"{day}:{name}", said)["reply"])

    def replied(self, space: str, words: str) -> str | None:
        turns = self.d.get(f"/conversation?space_id={space}")["turns"]
        asked = {t["id"] for t in turns if t["role"] == "person" and t["text"] == words}
        for t in turns:
            if t.get("answers") in asked and "stopped" not in t:
                return str(t["text"])
        return None

    def sign(self, space: str) -> list[dict[str, Any]]:
        """The person signs what she filed; what cannot be done is written down and goes on waiting."""
        out = []
        for card in self.d.get("/cards?state=waiting")["cards"]:
            if card["space_id"] != space:
                continue
            row = {"action": card["action"], "label": card["label"]}
            try:
                row["state"] = self.d.post(f"/decisions/{card['id']}", {"verdict": "approve"})["state"]
            except NotReached as e:
                row["state"] = f"refused: {e}"[:300]
            out.append(row)
        return out

    def quiet(self) -> None:
        """Until no call is under way and none has begun for a while: her page writes itself after the last
        word."""
        until, wait = time.monotonic() + ANSWER_S, QUIET_S[self.stage.simulated]
        log = self.folder / "calls.jsonl"
        pid = json.loads((self.d.data / "daemon.json").read_text(encoding="utf-8"))["pid"]
        while time.monotonic() < until:
            mine = [r for r in record.rows(log) if r["pid"] == pid]
            open_ = {r["begin"] for r in mine if "begin" in r} - {r["end"] for r in mine if "end" in r}
            if not self.stage.simulated and any(r.get("simulated") for r in mine):
                raise EngineFailed("a script answered in the place of the model")
            if not open_ and (not log.exists() or time.time() - log.stat().st_mtime > wait):
                return
            time.sleep(0.1)
        raise NotReached("her page was still being written")

    def paper(self, day: int, answer: str | None = None) -> record.Row:
        time.sleep(QUIET_S[self.stage.simulated])  # what a signature sets off begins a moment after it
        self.quiet()
        blocks = self.take(self.d.url, self.d.token, self.data["space"], self.folder / f"day{day}")
        out: record.Row = {"page": blocks}
        if answer is not None:
            out["answer"] = answer
        return out

    # --- the day after --------------------------------------------------------------------------------

    def day1(self) -> record.Row:
        person = self.person()
        reply = ""
        for name, words in person.tomorrow():
            reply = self.turn(1, name, words)
        return self.paper(1, reply)
