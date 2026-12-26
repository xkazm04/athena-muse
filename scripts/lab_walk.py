"""Walks a lab on a real engine through its real routes, the way a person would (Think lab, ADR NEXT-a).

    uv run python scripts/lab_walk.py --engine claude_code --model sonnet
    uv run python scripts/lab_walk.py --engine codex --subject tools --rounds 12
    uv run python scripts/lab_walk.py --engine codex --from tests/fixtures/lab_lighthouse.json --rounds 6
    uv run python scripts/lab_walk.py --engine codex --subject tools --rounds 6 --search 2 --pictures 3
    uv run python scripts/lab_walk.py --engine scripted --wait 0 --search 4 --pictures 8

It serves a throwaway daemon on `--port`, tells it an invented subject and answers by rule: mostly what she
advises, now and then something else, its own words, a question put away, drafts kept and one step taken back.
It reads each question for `--wait` seconds first. Nobody judges the questions here: the whole walk is printed
to be read.

With `--search N` at most N things are looked up, the last of them for the person, who asks for it in their
own words; with `--pictures N` Codex draws at most N. On the scripted engine both are simulated and reach no
network. At the end the walk waits until she is on nothing any more, so what the last step called for, such as
an idea that was due, is told too.

Every prompt and raw answer, each picture, the walk and its figures are kept under `runs/lab/` (never
committed). A real engine uses the plan of whoever is signed in on this computer."""

from __future__ import annotations

import argparse
import json
import logging
import os
import shutil
import statistics
import sys
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import uvicorn

os.environ.setdefault("ATHENA_TWIN_POLL", "0")  # no routine and no plan is looked at while it walks

from athena import pictures, web
from athena.app import Daemon
from athena.contracts import ROUTES
from athena.engine import TextDelta
from athena.lab import calls as lab_calls
from athena.lab import lookup
from athena.server import create_app

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / "runs" / "lab"
TOKEN = "walk"
GIVE_UP_S = 400.0  # no question for this long is a stop
REST_S = 900.0  # what is still under way after the last step is waited for this long

#: Invented subjects, not all of them games: the sentence, and what the person says of their own accord.
SUBJECTS = {
    "train": (
        "I want to design a calm game about a night train. Every passenger boards with a secret, and what "
        "the player writes in the train's logbook changes what happens the next night.",
        [
            "Nobody can ever be thrown off the train, and there is no way to lose.",
            "I want to play it with my daughter, she is nine and reads slowly.",
        ],
    ),
    "tools": (
        "I want to design a shared tool shed for our street. Anyone can borrow a drill or a ladder, and it "
        "has to work without somebody sitting there.",
        [
            "Nobody pays anything, ever. No deposit and no fine either.",
            "Half of the people here are over seventy and some have no phone.",
        ],
    ),
    "roof": (  # in Arabic: a garden the neighbours of one house share on its roof
        "أريد أن أصمّم حديقة مشتركة على سطح بنايتنا. "
        "يزرع فيها الجيران ما يأكلونه، ويجب أن تبقى حيّة حين نسافر في الصيف.",
        ["لا أحد يدفع شيئًا، ومن لا يملك وقتًا يبقى مرحّبًا به."],
    ),
    "large": (
        "I want to design an idle game about keepers of lighthouses who collect sea creatures. What the "
        "player writes should change how fights go.",
        [
            "Creatures that are sent out too often should be lost for good. That is what gives it weight.",
            "I want no trading and nothing that is bought with money.",
        ],
    ),
}  # fmt: skip
#: What they ask her to look up, instead of the first thing they would say.
LOOK_UP = {
    "train": "Look up how sleeping cars were heated at night around the year 1900.",
    "tools": "Look up how other tool libraries deal with a drill that comes back broken.",
    "roof": "ابحثي كم من الوزن يحتمل سطح بناية سكنية عادية.",
    "large": "Look up how many years a lighthouse lamp of the old kind burned before it was changed.",
}
SMALL = ("pick", "pick", "other", "say", "pick", "skip", "pick", "own", "keep", "pick", "undo", "pick")
LARGE = ("pick", "say", "other", "skip", "undo", "pick")


class Recorded:
    """An engine as it is, with every prompt and raw answer written down and timed."""

    def __init__(self, engine: Any, folder: Path, calls: list[dict[str, Any]]) -> None:
        self._engine, self._folder, self._calls = engine, folder, calls

    def __getattr__(self, name: str) -> Any:
        return getattr(self._engine, name)

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        n = len(self._calls) + 1
        kind = str(messages[0]["content"]).splitlines()[0].removeprefix("## Think lab: ")
        call: dict[str, Any] = {"n": n, "kind": kind, "chars": sum(len(m["content"]) for m in messages)}
        call["asked_again"] = len(messages) > 2
        self._calls.append(call)
        told = "\n\n".join(f"=== {m['role']} ===\n{m['content']}" for m in messages)
        (self._folder / f"{n:02d}-prompt.txt").write_text(told, encoding="utf-8")
        parts: list[str] = []
        began = time.monotonic()
        try:
            for chunk in self._engine.complete(messages, tools):
                if isinstance(chunk, TextDelta):
                    parts.append(chunk.text)
                yield chunk
        finally:
            call |= {"seconds": round(time.monotonic() - began, 1), "answered": len("".join(parts))}
            (self._folder / f"{n:02d}-answer.txt").write_text("".join(parts), encoding="utf-8")


class Heard(logging.Handler):
    """What the daemon says about each answer it read (`lab/calls.py`)."""

    def __init__(self) -> None:
        super().__init__()
        self.answers: list[dict[str, Any]] = []

    def emit(self, record: logging.LogRecord) -> None:
        if (counts := getattr(record, "lab", None)) is not None:
            self.answers.append(counts)


class Walk:
    def __init__(self, client: httpx.Client, space: str, words: list[str], wait: float, out: Path) -> None:
        self.client, self.space, self.words, self.wait = client, space, list(words), wait
        self.out = (out / "walk.txt").open("w", encoding="utf-8")
        self.ready: list[bool] = []
        self.waited: list[float] = []
        self.said: list[float] = []
        self.troubles: list[str] = []
        self.first = 0.0
        self.lab: dict[str, Any] = {}
        self.told = 0  # the rounds read so far
        self.offered: dict[str, str] = {}  # her ideas told so far, by name
        self.looks_up = ""  # said instead of the first of `words`

    def tell(self, line: str = "") -> None:
        print(line, flush=True)
        self.out.write(line + "\n")
        self.out.flush()

    def get(self) -> dict[str, Any]:
        self.lab = self.client.get(ROUTES["lab"].format(id=self.space)).raise_for_status().json()
        return self.lab

    def post(self, key: str, body: Any = None) -> dict[str, Any]:
        r = self.client.post(ROUTES[key].format(id=self.space), json=body)
        if r.status_code >= 400:
            self.troubles.append(f"{key}: {r.status_code} {r.json().get('reason')}")
            self.tell(f"   !! {self.troubles[-1]}")
            return {}
        made: dict[str, Any] = r.json()
        self.lab = made.get("lab", made)
        return made

    def question(self) -> dict[str, Any] | None:
        """The first question, waited for; a trouble met on the way is told and tried again."""
        began, told = time.monotonic(), ""
        while not self.get()["asks"]:
            trouble = self.lab.get("trouble")
            if trouble and trouble["reason"] != told:
                told = trouble["reason"]
                self.troubles.append(f"{trouble['what']}: {told}")
                self.tell(f"   !! {self.troubles[-1]}")
                self.post("lab_think")
            if time.monotonic() - began > GIVE_UP_S:
                return None
            time.sleep(0.25)
        self.waited.append(time.monotonic() - began)
        first: dict[str, Any] = self.lab["asks"][0]
        return first

    def show(self, n: int, act: str, ask: dict[str, Any]) -> None:
        self.tell(f"\n{n}. [{ask['kind']}] {ask['ask']}   ({len(self.lab['asks'])} ready)")
        self.tell(f"   why: {ask['why']}")
        for o in ask["options"]:
            mark = "*" if o["id"] == ask.get("advise") else " "
            self.tell(f" {mark} {o['label']}: {o['says']}")
            for c in o["changes"]:
                self.tell(f"      {change(c)}")
            if o.get("draw"):
                self.tell(f"      draw: {o['draw']}")
        if ask.get("because"):
            self.tell(f"   she would take *: {ask['because']}")
        self.tell(f"   -> {act}")

    def step(self, n: int, act: str) -> bool:
        ask = self.question()
        if ask is None:
            self.tell(f"\n{n}. no question came for {GIVE_UP_S:.0f} s: a stop")
            return False
        if n == 1:
            self.first = self.waited[-1]
        time.sleep(self.wait)
        ask = next((a for a in self.get()["asks"] if a["id"] == ask["id"]), self.lab["asks"][0])
        self.drafted()
        if ask["kind"] == "order" and act in ("own", "skip"):
            act = "pick"  # nobody answers that one halfway
        self.show(n, act, ask)
        drafts = [p["id"] for p in self.lab["points"] if p["state"] == "draft"]
        if act == "keep" and drafts:
            half = drafts[: max(1, len(drafts) // 2)]
            moved = self.post("lab_keep", {"ids": half, "keep": True})
        elif act == "undo":
            moved = self.post("lab_undo")
        elif act == "skip":
            moved = self.post("lab_answer", {"ask_id": ask["id"], "skip": True})
        elif act in ("say", "own"):
            if act == "say" and self.looks_up:
                body, self.looks_up = {"text": self.looks_up}, ""
            else:
                body = {"text": self.words.pop(0)} if act == "say" and self.words else self.own(ask)
            self.tell(f'   says: "{body["text"]}"')
            began = time.monotonic()
            moved = self.post("lab_say", body)
            self.said.append(time.monotonic() - began)
        else:
            moved = self.post("lab_answer", {"ask_id": ask["id"], "option_id": self.choice(ask, act)})
        if moved:
            self.moved(moved["round"])
        if act not in ("keep", "say"):  # those leave the question that was read
            self.ready.append(bool(self.lab["asks"]))
        return True

    def drafted(self) -> None:
        """What she drafted since the last step."""
        rounds = self.client.get(ROUTES["lab_rounds"].format(id=self.space)).json()["rounds"]
        self.get()  # after the rounds, so nothing they name is missing
        points = {p["id"]: p for p in [*self.lab["points"], *self.lab["out"]]}
        hers = {"draft": "she drafts", "page": "she found"}
        for r in (r for r in reversed(rounds) if r["n"] > self.told and r["source"] in hers):
            self.tell()
            if r.get("reply"):
                self.tell(f"   she says: {r['reply']}")
            for c in (c for c in r["changed"] if not c["id"].startswith("i_")):
                p = points.get(c["id"], {"name": c["id"], "text": ""})
                self.tell(f"   ... {hers[r['source']]}, {c['what']}: {p['name']}: {p.get('text', '')}")
                if p.get("like"):
                    self.tell(f"         the known example: {p['like']}")
                for s in p.get("sources", []):
                    self.tell(f"         from {s['title']} ({s['url']})")
        self.told = max([self.told, *(r["n"] for r in rounds)])
        self.ideas()

    def ideas(self) -> None:
        """Her ideas that were not told yet, each with what it would change."""
        for i in (i for i in self.lab["ideas"] if i["id"] not in self.offered):
            self.offered[i["id"]] = i["name"]
            self.tell(f"   ... her idea: {i['name']}: {i['text']}")
            for c in i["changes"]:
                self.tell(f"         {change(c)}")

    @staticmethod
    def choice(ask: dict[str, Any], act: str) -> str:
        ids = [o["id"] for o in ask["options"] if not o.get("opens")]
        advised = str(ask.get("advise", ids[0]))
        if act == "other" and ask["kind"] not in ("order", "tool"):
            return str(next(i for i in ids if i != advised))
        return advised

    @staticmethod
    def own(ask: dict[str, Any]) -> dict[str, Any]:
        """An answer of their own between two options."""
        first, second = (o["label"] for o in ask["options"][:2])
        words = f'Mostly "{second}", but start with "{first}" in the first month.'
        if any("\u0600" <= c <= "\u06ff" for c in ask["ask"]):
            words = f"غالبًا «{second}»، لكن نبدأ بـ«{first}» في الشهر الأول."
        return {"text": words, "ask_id": ask["id"]}

    def rest(self) -> None:
        """Until she is on nothing, and what came meanwhile."""
        began = time.monotonic()
        while self.get()["doing"] and time.monotonic() - began < REST_S:
            time.sleep(0.5)
        self.tell(f"\nat rest after {time.monotonic() - began:.0f} s")
        self.drafted()

    def moved(self, r: dict[str, Any]) -> None:
        names = {x["id"]: x["name"] for k in ("areas", "points", "out", "ideas") for x in self.lab.get(k, [])}
        names |= self.offered  # one just taken or refused is in no list any more
        if r.get("answer"):
            self.tell(f"   takes: {r['answer']}")
        if r.get("reply"):
            self.tell(f"   she says: {r['reply']}")
        for c in r["changed"]:
            self.tell(f"   {c['what']}: {names.get(c['id'], c['id'])}")
        if r.get("dropped"):
            self.tell(f"   {r['dropped']} did not fit any more")
        self.ideas()


class Tools:
    """Her searches, the pages read and the pictures, timed; what is drawn is copied beside the walk."""

    def __init__(self, out: Path) -> None:
        self.out = out
        self.searches: list[dict[str, Any]] = []
        self.drawn: list[dict[str, Any]] = []
        self._search, self._read, self._draw = web.search, web.read, pictures.draw_one
        web.search, web.read, pictures.draw_one = self.search, self.read, self.draw

    def search(self, daemon: Daemon, engine: Any, query: str, **how: Any) -> list[web.Found]:
        row: dict[str, Any] = {"query": query, "read": []}
        self.searches.append(row)
        began = time.monotonic()
        try:
            found = self._search(daemon, engine, query, **how)
        except web.CannotSearch as e:
            row["failed"] = str(e)
            raise
        row |= {"seconds": round(time.monotonic() - began, 1), "found": found}
        return found

    def read(self, daemon: Daemon, space_id: str, url: str) -> web.Page | None:
        began = time.monotonic()
        page = self._read(daemon, space_id, url)
        told = {"url": url, "seconds": round(time.monotonic() - began, 1)}
        self.searches[-1]["read"].append({**told, "characters": len(page["text"]) if page else None})
        return page

    def draw(self, daemon: Daemon, space_id: str, prompt: str, **how: Any) -> Any:
        row: dict[str, Any] = {"prompt": prompt}
        self.drawn.append(row)
        began = time.monotonic()
        try:
            picture = self._draw(daemon, space_id, prompt, **how)
        except pictures.CannotDraw as e:
            row["failed"] = str(e)
            raise
        kept = pictures.path_of(daemon, space_id, picture["src"].rpartition("/")[2])
        name = f"picture-{len(self.drawn):02d}.png"
        if kept is not None:
            shutil.copyfile(kept, self.out / name)
            row["bytes"] = kept.stat().st_size
        size = [picture.get("width"), picture.get("height")]
        row |= {"seconds": round(time.monotonic() - began, 1), "file": name, "size": size}
        return picture


def at_most(n: int) -> None:
    """She names no more than `n` things to look up in the whole walk."""
    named, real = [0], lookup.hers

    def hers(*args: Any) -> list[tuple[str, str]]:
        out = real(*args)[: max(0, n - named[0])]
        named[0] += len(out)
        return out

    lookup.hers = hers  # type: ignore[assignment]


def simulated() -> None:
    """A search and a drawer for the engine that has none: one invented page and flat pictures."""
    page: web.Page = {
        "url": "https://simulated.example/page",
        "title": "(Simulated) A page",
        "text": "(Simulated) Two hours is the usual limit.",
        "pictures": [],
        "read_at": "",
    }
    web.no_search = lambda *_: None
    web.search = lambda *_, **__: [{"url": page["url"], "title": page["title"]}]
    web.read = lambda *_: page
    pictures.DRAW = pictures.scripted


def change(c: dict[str, Any]) -> str:
    """One change on one line."""
    at = c.get("id") or c.get("point") or c.get("a") or ""
    more = c.get("name") or c.get("words") or c.get("why") or ""
    text = c.get("text") or c.get("about") or ""
    if c["do"] == "link":
        return f"link {at} on {c['on']}: {c['why']}"
    if c["do"] == "clash":
        ways = " / ".join(w["label"] for w in c.get("ways", []))
        return f"clash {at} against {c['b']}: {c['why']} Asks: {c.get('ask')} ({ways})"
    if c["do"] == "order":
        said = " / ".join(f"{p['words']} {p['areas']}" for p in c["sentence"])
        return f"order: {said}; under: {c['under']}"
    return f"{c['do']} {at} {more}{': ' + text if text else ''}"


def grown(client: httpx.Client, daemon: Daemon, space: str, path: Path) -> None:
    """The large design, brought in as one answer for each of its parts."""
    from athena.lab import session

    for n, part in enumerate(json.loads(path.read_text(encoding="utf-8"))["rounds"], 1):
        yes = {"id": "yes", "label": "Yes, like this", "says": "", "changes": part}
        no = {"id": "no", "label": "No", "says": "", "changes": []}
        ask = {
            "kind": "choice",
            "ask": f"Part {n} of the design: like this?",
            "why": "",
            "options": [yes, no],
        }
        rev = session.view(daemon, space)["rev"]
        (made,) = session.ready(daemon, space, [ask], rev)
        session.answer(daemon, space, made, "yes")


def figures(
    walk: Walk, calls: list[dict[str, Any]], answers: list[dict[str, Any]], rounds: list[Any], tools: Tools
) -> dict[str, Any]:
    held, left = (sum(a[k] for a in answers) for k in ("held", "left_out"))
    late = sum(r.get("dropped", 0) for r in rounds)
    out: dict[str, Any] = {
        "seconds until the first question": round(walk.first, 1),
        "the next question was ready": f"{sum(walk.ready)} of {len(walk.ready)}",
        "seconds waited for a question": [round(w, 1) for w in walk.waited],
        "seconds for their own words": [round(s, 1) for s in walk.said],
        "changes that did not fit": f"{left} of {held} when read, {late} more when they landed",
        "asked again": f"{sum(a['repair'] for a in answers)} of {len(answers)} answers",
        "troubles": walk.troubles,
        "searches": tools.searches,
        "pictures": tools.drawn,
    }
    for kind in dict.fromkeys(c["kind"] for c in calls):
        mine = [c for c in calls if c["kind"] == kind and "seconds" in c]
        out[kind] = {
            "calls": len(mine),
            "prompt characters": spread([c["chars"] for c in mine]),
            "answer characters": spread([c["answered"] for c in mine]),
            "seconds": spread([c["seconds"] for c in mine]),
        }
    out["problems"] = [p for a in answers for p in a["problems"]]
    return out


def spread(values: list[float]) -> str:
    return f"{min(values)} to {max(values)}, middle {statistics.median(values):g}" if values else "none"


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--engine", default="scripted")
    parser.add_argument("--model", default="", help="the engine's own default when left out")
    parser.add_argument("--subject", choices=("train", "tools", "roof"), default="train")
    parser.add_argument("--from", dest="source", type=Path, help="a large design to start from")
    parser.add_argument("--rounds", type=int, default=12)
    parser.add_argument("--wait", type=float, default=12.0, help="seconds the person reads a question")
    parser.add_argument("--ready", type=int, help="questions kept ready, for this walk")
    parser.add_argument("--search", type=int, default=0, metavar="N", help="at most N look-ups")
    parser.add_argument("--searcher", default="engine", help="who searches: engine, claude_code or codex")
    parser.add_argument("--pictures", type=int, default=0, metavar="N", help="Codex draws at most N")
    parser.add_argument("--port", type=int, default=5480)
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    subject = "large" if args.source else args.subject
    out = RUNS / f"{time.strftime('%Y%m%d-%H%M%S')}-{args.engine}-{subject}"
    out.mkdir(parents=True)
    calls: list[dict[str, Any]] = []
    heard = Heard()
    logging.getLogger("athena.lab.calls").addHandler(heard)
    logging.getLogger("athena.lab.calls").setLevel(logging.INFO)
    if args.engine == "scripted" and (args.search or args.pictures):
        simulated()
    tools = Tools(out)
    real = lab_calls.engine_for
    lab_calls.engine_for = lambda daemon, space: Recorded(real(daemon, space), out, calls)  # type: ignore[assignment]

    daemon = Daemon.open(out / "data", peers=False)
    daemon.settings.set_engine(args.engine, args.model)
    params = daemon.usage.params
    if args.ready:
        params.set("lab_asks_ready", args.ready)
    if args.search:
        at_most(args.search - 1)
    else:
        params.set("lab_lookups_max", 0)
    params.set("search_with", args.searcher)
    params.set("lab_pictures", bool(args.pictures))
    if args.pictures:
        params.set("lab_pictures_max", args.pictures)
        params.set("pictures_generator", "codex")
    config = uvicorn.Config(
        create_app(daemon, token=TOKEN), host="127.0.0.1", port=args.port, log_level="warning"
    )
    server = uvicorn.Server(config)
    serving = threading.Thread(target=server.run, daemon=True)
    serving.start()
    while not server.started:
        time.sleep(0.05)
    headers = {"Authorization": f"Bearer {TOKEN}"}
    sentence, words = SUBJECTS[subject]
    with httpx.Client(base_url=f"http://127.0.0.1:{args.port}", headers=headers, timeout=700) as client:
        space = client.post(ROUTES["labs"], json={"sentence": sentence}).raise_for_status().json()["space_id"]
        if args.source:
            grown(client, daemon, space, args.source)
        walk = Walk(client, space, words, args.wait, out)
        walk.looks_up = LOOK_UP[subject] if args.search else ""
        walk.tell(f'{args.engine} {args.model or "(its own model)"}: "{sentence}"')
        walk.post("lab_think")
        plan = LARGE if args.source else SMALL
        steps = [plan[n % len(plan)] for n in range(args.rounds)]
        done = sum(1 for n, act in enumerate(steps, 1) if walk.step(n, act))
        walk.rest()
        lab = walk.get()
        rounds = client.get(ROUTES["lab_rounds"].format(id=space)).json()["rounds"]
        walk.tell(f"\n--- {lab['name']}: {len(lab['areas'])} areas, {len(lab['points'])} points")
        for a in lab["areas"]:
            walk.tell(f"{a['name']} [{a['state']}]: {a['about']}")
            if "picture" in a:
                walk.tell(f"   shows: {a['picture'].get('prompt')}")
            for p in (p for p in lab["points"] if p["area"] == a["id"]):
                walk.tell(f"   [{p['state']}] {p['name']}: {p['text']}")
        for i in lab["ideas"]:
            walk.tell(f"idea: {i['name']}: {i['text']}")
        walk.tell(f"tools: {lab['tools']}")
        walk.tell(f"\n{done} of {args.rounds} rounds")
        walk.post("lab_stop")
        told = figures(walk, calls, heard.answers, rounds, tools)
        walk.tell(json.dumps(told, indent=1, ensure_ascii=False))
        (out / "figures.json").write_text(json.dumps(told, indent=1, ensure_ascii=False), encoding="utf-8")
    server.should_exit = True
    serving.join(10)
    for thread in threading.enumerate():  # a call that was stopped still writes its line in the ledger
        if thread.name == "athena-lab":
            thread.join(10)
    daemon.store.close()
    shutil.rmtree(out / "data", ignore_errors=True)
    print(f"kept in {out}")
    return 0 if done == args.rounds else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
