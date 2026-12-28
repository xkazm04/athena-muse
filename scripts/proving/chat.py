"""The other arm: a plain chat with the same model through the same engine class, hearing the same words.

What the person said to her is read from the record and said again in its order: the sentence, all that was
answered while the project was built up in one message, then each message as it was. A chat asks other
questions than she does, so an answer that was a pick among her options carries her question before it; the
person's own words are the same in both, and a test compares them."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import record
from launch import PLAIN
from play import ANSWER_S, HERE, EngineFailed, NotReached, Stage, environment, python


def messages(said: list[dict[str, Any]], after_build_up: int) -> list[tuple[int, str, list[str]]]:
    """(day, the message, the person's words in it), from what was said to her. `after_build_up`: how many of
    the first things said belong to the build-up, the sentence among them."""
    first, answers, rest = said[:1], said[1:after_build_up], said[after_build_up:]
    out = [(s["day"], s["text"], [s["text"]]) for s in first]
    if answers:
        lines = [f"{s['about']} {s['text']}" if "about" in s else s["text"] for s in answers]
        out.append((0, "\n".join(lines), [s["text"] for s in answers]))
    return out + [(s["day"], s["text"], [s["text"]]) for s in rest]


def ask(stage: Stage, engine: str, model: str, talk: list[dict[str, str]], calls: Path) -> dict[str, Any]:
    """One answer, through the engine of the app under test in a process of its own."""
    work = stage.work / "say"
    work.mkdir(parents=True, exist_ok=True)
    argv = [python(stage.app), "-X", "utf8", str(HERE / "launch.py"), "say", "--app", str(stage.app)]
    argv += ["--data", str(work), "--calls", str(calls), "--engine", engine, "--model", model]
    calls.parent.mkdir(parents=True, exist_ok=True)
    # engine and model are named above; hers in the environment would be taken for the judge's too
    env = {k: v for k, v in environment(stage).items() if k not in ("ATHENA_ENGINE", "ATHENA_MODEL")}
    done = subprocess.run(
        argv,
        input=json.dumps(talk).encode(),
        capture_output=True,
        cwd=work,
        env=env,
        timeout=ANSWER_S,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if done.returncode != 0:
        raise EngineFailed(done.stderr.decode("utf-8", "replace")[-400:])
    out: dict[str, Any] = json.loads(done.stdout)
    if "error" in out:
        raise EngineFailed(out["error"])
    return out


def play(stage: Stage, hers: Path, folder: Path) -> None:
    """The chat's two days, from what was said in `hers`. An answer that stands is not asked for again, unless
    the words before it have changed."""
    given = record.read(hers / "state.json")
    if given is None or "space" not in given or not (hers / "day1.json").exists():
        raise NotReached("the talk with her did not come to its end, so there is nothing to say to a chat")
    built = given["build_up_said"]
    state = record.State(folder)
    talk: list[dict[str, str]] = [{"role": "system", "content": PLAIN}]
    state.data["said"] = []
    last: dict[int, str] = {}
    for n, (day, words, said) in enumerate(messages(given["said"], built)):
        talk.append({"role": "user", "content": words})
        kept = state.data["done"].get(str(n))
        if kept is None or kept["words"] != words:
            answer = ask(stage, stage.engine, stage.model, talk, folder / "calls.jsonl")
            for later in [k for k in state.data["done"] if int(k) >= n]:
                del state.data["done"][later]
            kept = state.data["done"][str(n)] = {"words": words, "reply": answer["text"]}
            state.save()
        for text in said:
            state.say(day, text)
        talk.append({"role": "assistant", "content": kept["reply"]})
        last[day] = kept["reply"]
    state.save()
    for day in record.DAYS:
        record.write(folder / f"day{day}.json", {"answer": last[day]})
