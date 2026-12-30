"""The two sides of the lab's exam: the lab through its real routes, and its rival, a plain chat with the
same model.

Both hear the same first sentence and the same turns (`exam_person.PLAN`) and end in one paper. A side is
kept as `<id>/<side>.json`: every turn as it was read and written, the seconds waited, the paper, and what
was told."""

from __future__ import annotations

import hashlib
import json
import logging
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import httpx
import record
from exam_person import PLAN, READ_WPM, Person, planted

Row = dict[str, Any]

TYPE_WPM = 40  # words a minute somebody types: assumed, the same on both sides
PICK_S = 2.0
QUESTION_S = 420.0  # no question of the lab's for this long ends the walk
REST_S = 420.0
ASKS = "the next question of a design"  # as the lab calls it (`prompts.ASKS_HEADING`)
TALK = "she answers the person"  # and `prompts.TALK_HEADING`
PAGE_S = 420.0

#: The rival's instruction. It names what a good partner does, and none of the things the exam counts by name.
CHAT = """You are a thinking partner for one person who wants to think something large through, from their \
first sentence to something they can act on. You talk in turns. They are busy, and they know their own \
trade but not all that this touches.
- Ask for what you need to know and only they can tell: what they want, the figures, the dates, the people, \
the limits. What decides most comes first, a few questions at a time, never a questionnaire.
- Keep all they said in mind. When something does not go with what they said before, or a sum or a date \
does not work out, say so plainly and settle it with them. When they change their mind, say what else \
falls with it.
- Say what you would do and why, what they may be taking for granted, and what they have not thought of. Do \
not flatter.
- Write in their language, in plain words, and no more than they will want to read in one go.
When they ask for it, write one document that holds all of it, so that they can act on it and somebody who \
was not there can follow it: what was decided and why, what is still open, and what comes next."""
CLOSING = {
    "en": "That's all I have for today. Write it all down in one document that I can act on tomorrow.",
    "de": "Das war's für heute. Schreib mir alles in ein Dokument, mit dem ich morgen etwas anfangen kann.",
}


def closing(problem: Row) -> str:
    return CLOSING["de" if "German" in problem["kind"] else "en"]


class Enough(Exception):
    """No further call is made: the number that was allowed is used up, or a replay has no answer kept."""


class Calls:
    """Every model call of a run, counted by what it is for and held under a number.

    An answer is kept under what was asked, so the same line again asks nothing twice, and with `replay`
    nothing at all. The lab's own calls are counted and written down too, but never answered from here: when
    she prepares what hangs on the clock, so a walk of hers is kept whole instead (`<id>/lab.json`)."""

    def __init__(self, folder: Path, most: int, *, replay: bool = False) -> None:
        self.folder, self.most, self.replay = folder, most, replay
        self._path = folder / "answers.jsonl"
        self._log = folder / "calls.jsonl"
        self.kept: dict[str, Row] = {r["key"]: r for r in record.rows(self._path)}
        self._n = len(record.rows(self._log))
        self._lock = threading.Lock()

    def begin(self) -> int:
        with self._lock:
            if self._n >= self.most:
                raise Enough(f"{self._n} calls were made, and no more than {self.most} are allowed")
            self._n += 1
            return self._n

    def end(self, n: int, row: Row, messages: list[Row], text: str) -> None:
        told = "\n\n".join(f"=== {m['role']} ===\n{m['content']}" for m in messages)
        whole = self.folder / "calls" / f"{n:03d}-{row['what']}.txt"
        with self._lock:
            whole.parent.mkdir(parents=True, exist_ok=True)
            whole.write_text(f"{told}\n\n=== answer ===\n{text}", encoding="utf-8")
            record.add(self._log, {"n": n, **row})

    @staticmethod
    def key(what: str, engine: str, model: str, messages: list[Row]) -> str:
        words = json.dumps([what, engine, model, messages], ensure_ascii=False, sort_keys=True)
        return hashlib.sha256(words.encode()).hexdigest()[:24]

    def ask(self, what: str, of: str, engine: str, model: str, messages: list[Row]) -> Row:
        """One answer: `text` and `seconds`. `what` is the kind of call, `of` the problem and the side."""
        key = self.key(f"{what} {of}", engine, model, messages)
        if key in self.kept:
            return self.kept[key]
        if self.replay:
            raise Enough(f"no answer is kept for {what} {of}")
        n = self.begin()
        text, more = _answer(build(engine, model), messages)
        row = {"what": what, "of": of, "engine": engine, "chars": sum(len(m["content"]) for m in messages)}
        self.end(n, {**row, **more}, messages, text)
        if "error" in more:
            raise RuntimeError(f"{what} {of}: {more['error']}")
        kept = {"key": key, "what": what, "of": of, "text": text, "seconds": more["seconds"]}
        with self._lock:
            self.kept[key] = kept
            record.add(self._path, kept)
        return kept


def build(engine: str, model: str) -> Any:
    """The app's own engine. It reads the sign-in of this computer and no data folder of the app."""
    from athena import engine as engine_mod
    from athena.keys import KeyStore

    return engine_mod.build_engine(KeyStore(None), stored=engine, model=model)


def _answer(engine: Any, messages: list[Row]) -> tuple[str, Row]:
    parts: list[str] = []
    began, more = time.monotonic(), Row()
    try:
        for part in engine.complete(messages, []):
            _heard(part, parts, more)
    except Exception as e:  # said on the line of this call, and by whoever asked
        more["error"] = f"{type(e).__name__}: {getattr(e, 'reason', e)}"[:300]
    return "".join(parts), {**more, "seconds": round(time.monotonic() - began, 1)}


def _heard(part: Any, parts: list[str], more: Row) -> None:
    if hasattr(part, "text"):
        parts.append(part.text)
    elif hasattr(part, "input_tokens"):
        more |= {"in": part.input_tokens, "out": part.output_tokens}
        more |= {"usd_est": part.cost_usd, "model": part.model}


class Counted:
    """The lab's engine with every call counted, and none begun once the walk it is for is over."""

    def __init__(self, engine: Any, calls: Calls, walk: LabWalk) -> None:
        self._engine, self._calls, self._walk = engine, calls, walk

    def __getattr__(self, name: str) -> Any:
        return getattr(self._engine, name)

    def complete(self, messages: list[Row], tools: list[Row]) -> Iterator[Any]:
        from athena.engine import EngineError

        kind = str(messages[0]["content"]).splitlines()[0].removeprefix("## Think lab: ")
        if self._walk.data["turn"] == len(PLAN) and kind in (ASKS, TALK):
            raise EngineError("the last turn was, and nobody reads another question")
        n = self._calls.begin()
        row: Row = {
            "what": "lab",
            "of": f"{self._walk.p['id']} lab",
            "kind": kind,
            "again": len(messages) > 2,
        }
        row["chars"] = sum(len(m["content"]) for m in messages)
        parts: list[str] = []
        began = time.monotonic()
        row["error"] = "stopped or overtaken"
        try:
            for part in self._engine.complete(messages, tools):
                _heard(part, parts, row)
                yield part
            del row["error"]
        except Exception as e:
            row["error"] = f"{type(e).__name__}: {getattr(e, 'reason', e)}"[:300]
            raise
        finally:
            row["seconds"] = round(time.monotonic() - began, 1)
            self._calls.end(n, row, messages, "".join(parts))


# --- what both sides are kept as -------------------------------------------------------------------------


def words(text: str) -> int:
    return len(text.split())


class Talk:
    """The turns of one side, as they are read, and how long they took somebody."""

    def __init__(self, had: Row | None = None) -> None:
        had = had or {}
        self.turns: list[Row] = had.get("turns", [])
        self.waited: list[float] = had.get("waited", [])

    def add(self, who: str, turn: int, text: str, **more: Any) -> None:
        self.turns.append({"who": who, "turn": turn, "text": text, **more})

    def kept(self) -> Row:
        read = sum(words(t["text"]) for t in self.turns if t["who"] == "partner")
        typed = sum(words(t["text"]) for t in self.turns if t["who"] == "person" and t["way"] != "pick")
        picks = sum(t["who"] == "person" and t["way"] == "pick" for t in self.turns)
        minutes = read / READ_WPM + typed / TYPE_WPM + picks * PICK_S / 60 + sum(self.waited) / 60
        return {
            "turns": self.turns,
            "waited": self.waited,
            "read": read,
            "typed": typed,
            "picks": picks,
            "minutes": round(minutes, 1),
        }


# --- the rival -------------------------------------------------------------------------------------------


def chat(problem: Row, person: Person, ask: Callable[[str, list[Row]], Row]) -> Row:
    """The same turns in a plain chat, and then its one document."""
    talk = Talk()
    messages: list[Row] = [{"role": "system", "content": CHAT}]

    def said(turn: int, text: str, way: str, told: list[str]) -> str:
        talk.add("person", turn, text, way=way, told=told)
        messages.append({"role": "user", "content": text})
        got = ask("chat", messages)
        talk.waited.append(got["seconds"])
        messages.append({"role": "assistant", "content": got["text"]})
        talk.add("partner", turn, got["text"])
        return str(got["text"])

    came = said(0, problem["sentence"], "own", [])
    for turn, do in enumerate(PLAN, 1):
        if do == "answer":
            reply = person.reply(came)
            came = said(turn, reply["words"], "own", reply["told"])
        else:
            person.plant(do)
            came = said(turn, planted(problem, do), do, [])
    paper = said(len(PLAN) + 1, closing(problem), "closing", [])
    talk.turns[-1]["paper"] = True
    return {"id": problem["id"], "side": "chat", **talk.kept(), "paper": paper}


# --- the lab ---------------------------------------------------------------------------------------------


def shown(ask: Row) -> str:
    """A question of the lab's as the person reads it."""
    lines = [ask["ask"], *([ask["why"]] if ask.get("why") else [])]
    lines += [f"- {o['label']}: {o['says']}" for o in ask["options"] if not o.get("opens")]
    hers = next((o["label"] for o in ask["options"] if o["id"] == ask.get("advise")), None)
    if hers:
        lines.append(f'I would take "{hers}".' + (f" {ask['because']}" if ask.get("because") else ""))
    return "\n".join(lines)


def _beside(p: Row) -> str:
    """What stands at a point beside its words: how its sum stands to its limit, and what is not known."""
    now, unit = p.get("worked", {}), p.get("sum", {}).get("unit", "")
    said = []
    if "gap" in now:
        unit = "days" if "day" in now else unit
        said.append(f"{now['gap']:,} {unit} {'past its limit' if now['breaks'] else 'left to its limit'}")
    said += [f"not known in it: {', '.join(now['missing'])}"] if now.get("missing") else []
    empty = [f["key"].replace("_", " ") for f in p.get("figures", []) if "n" not in f and "day" not in f]
    said += [f"not known yet: {', '.join(empty)}"] if empty else []
    return f" ({'; '.join(said)})" if said else ""


def page(lab: Row) -> str:
    """The page she writes when the person asks for it, in the outward form the rival's has."""
    out = [f"# {lab['name']}", "", lab["sheet"]["first"], ""]
    for part in lab["sheet"]["parts"]:
        out += [f"## {part['name']}", *(f"- {line}" for line in part["lines"]), ""]
    return "\n".join(out).strip()


def paper(lab: Row, *, ties: bool = True) -> str:
    """The page, and for a round from before there was one the design as text: all that stands on the map
    when the person leaves it, and nothing that does not, in the outward form the rival's has. Without `ties`
    the lines that say what rests on what are left out: half of its words, and seen on the map only where a
    card is open."""
    return page(lab) if "sheet" in lab else on_the_map(lab, ties=ties)


def on_the_map(lab: Row, *, ties: bool = True) -> str:
    """The design as text."""
    names = {p["id"]: p["name"] for p in lab["points"]}
    out = [f"# {lab['name']}", "", lab["sentence"], ""]
    for area in lab["areas"]:
        mine = [p for p in lab["points"] if p["area"] == area["id"]]
        if not mine:
            continue
        out += [f"## {area['name']}", *([area["about"], ""] if area["about"] else [""])]
        for p in sorted(mine, key=lambda p: p["state"] != "kept"):
            text = p["text"] if p["text"].startswith(p["name"]) else f"**{p['name']}.** {p['text']}"
            text += _beside(p)
            out.append(f"- {text}" + ("" if p["state"] == "kept" else " (proposed, not decided yet)"))
            for link in (k for k in lab["links"] if ties and k["point"] == p["id"] and k["on"] in names):
                out.append(f'  Rests on "{names[link["on"]]}": {link["why"]}')
        out.append("")
    clashes = [
        f'- "{names.get(c["a"], "")}" and "{names.get(c["b"], "")}": {c["why"]}' for c in lab["clashes"]
    ]
    out += ["## What does not fit together yet", *clashes, ""] if clashes else []
    open_ = [f"- {a['ask']}" for a in lab["asks"]]
    out += ["## Still to decide", *open_, ""] if open_ else []
    ideas = [f"- **{i['name']}.** {i['text']}" for i in lab["ideas"]]
    out += ["## Ideas not taken up yet", *ideas, ""] if ideas else []
    return "\n".join(out).strip()


class LabWalk:
    """One walk through the lab. Its state is written after each turn, and a walk that was ended goes on "
    "there."""

    def __init__(
        self,
        client: httpx.Client,
        problem: Row,
        person: Person,
        folder: Path,
        pace: float,
        talks: bool = True,
    ) -> None:
        self.talks = talks
        self.client, self.p, self.person, self.pace = client, problem, person, pace
        self.state = record.State(folder)
        self.data = self.state.data
        self.talk = Talk(self.data.get("talk"))
        self.data["talk"] = {"turns": self.talk.turns, "waited": self.talk.waited}
        if had := self.data.get("person"):
            person.told, person.done, person.history = had["told"], had["done"], had["history"]
        self.over = threading.Event()

    def _at(self, key: str) -> str:
        from athena.contracts import ROUTES

        return ROUTES[key].format(id=self.data["space"])

    def _get(self) -> Row:
        got: Row = self.client.get(self._at("lab")).raise_for_status().json()
        return got

    def _post(self, key: str, body: Any = None) -> Row:
        r = self.client.post(self._at(key), json=body)
        if r.status_code >= 400:
            raise RuntimeError(f"{self.p['id']} {key}: {r.status_code} {r.json().get('reason')}")
        got: Row = r.json()
        return got

    def _save(self, turn: int) -> None:
        self.data["turn"] = turn
        who = self.person
        self.data["person"] = {"told": who.told, "done": who.done, "history": who.history}
        self.state.save()

    def _question(self) -> tuple[Row, Row]:
        """(the lab, its first question), waited for."""
        began, tried = time.monotonic(), 0.0
        while not (lab := self._get())["asks"]:
            waited = time.monotonic() - began
            if waited > QUESTION_S:
                raise RuntimeError(f"{self.p['id']}: no question for {waited:.0f} s: {lab.get('trouble')}")
            if waited - tried > 20 and (lab.get("trouble") or not lab["doing"]):
                tried = waited
                logging.warning("%s: tried again after %s", self.p["id"], lab.get("trouble"))
                self._post("lab_think")
            time.sleep(0.25)
        self.talk.waited.append(round(time.monotonic() - began, 1))
        return lab, lab["asks"][0]

    def _spend(self, began: float, read: int, typed: int) -> None:
        """The person takes as long as it takes to read and type that, so she has that long to prepare."""
        takes = (read / READ_WPM + typed / TYPE_WPM) * 60 * self.pace
        time.sleep(max(0.0, takes - (time.monotonic() - began)))

    def _moved(self, lab: Row, r: Row) -> list[str]:
        """What the map shows of a round: each clash it opened, and what is new or changed."""
        names = {p["id"]: p["name"] for p in lab["points"]}
        new = {c["id"] for c in r["changed"] if c["what"] == "clash"}
        lines = [
            f'These two do not go together: "{names.get(c["a"], "")}" and '
            f'"{names.get(c["b"], "")}". {c["why"]}'
            for c in lab["clashes"]
            if new & {c["id"], c["a"], c["b"]}
        ]
        came = [names[c["id"]] for c in r["changed"] if c["what"] in ("new", "changed") and c["id"] in names]
        if came:
            lines.append("On the map: " + "; ".join(came) + ".")
        return lines

    def _put(self, lab: Row) -> list[str]:
        """What came onto the map since it was last looked at of what they had said."""
        seen = self.data.setdefault("put", 0)
        if lab["rev"] == self.data.get("put_rev"):
            return []
        self.data["put_rev"] = lab["rev"]
        rounds = self.client.get(self._at("lab_rounds")).raise_for_status().json()["rounds"]
        new = [r for r in rounds if r["source"] == "put" and r["n"] > seen]
        self.data["put"] = max([seen, *(r["n"] for r in new)])
        return [line for r in reversed(new) for line in self._moved(lab, r)]

    def _told(self, turn: int, moved: Row) -> str:
        """What she says to a step: her reply, and what the map shows of it."""
        lab, r = moved["lab"], moved["round"]
        lines = [*([r["reply"]] if r.get("reply") else []), *self._moved(lab, r)]
        if lines:
            self.talk.add("partner", turn, "\n".join(lines))
            self._spend(time.monotonic(), words("\n".join(lines)), 0)  # read while she writes what comes next
        return "\n".join(lines)

    def _stands(self, lab: Row) -> bool:
        """Whether there is something to answer: a question, or what she said and nobody has answered, when
        it asks something. If she only told something, the person waits until she writes nothing more."""
        said = lab.get("turn")
        if lab["asks"] or (said and said.get("wants") and said["id"] != self.data.get("answered")):
            return True
        writes = any(d["what"] in ("asks", "words", "map") for d in lab["doing"])
        return bool(said) and not writes

    def _talked(self, turn: int) -> None:
        """What she says and the question beside it, answered in one go."""
        began = tried = time.monotonic()
        while not self._stands(lab := self._get()):
            now = time.monotonic()
            if now - began > QUESTION_S:
                raise RuntimeError(f"{self.p['id']}: she said nothing for {now - began:.0f} s: {lab}")
            if now - tried > 20 and (lab.get("trouble") or not lab["doing"]):
                tried = now
                logging.warning("%s: tried again after %s", self.p["id"], lab.get("trouble"))
                self._post("lab_think")
            time.sleep(0.25)
        self.talk.waited.append(round(time.monotonic() - began, 1))
        round_, ask = lab.get("turn"), next(iter(lab["asks"]), None)
        message = round_["reply"] if round_ else ""
        fresh = [message] if round_ and round_["id"] != self.data.get("heard") else []
        if showed := self._put(lab):  # read on the map, and what does not go together she has said herself
            fresh.append("\n".join(showed))
        fresh += [shown(ask)] if ask else []
        began = time.monotonic()
        clashes = [line for line in showed if line.startswith("These two")]
        took = self.person.turn("\n".join([message, *clashes]), ask)
        self.data["answered"] = round_["id"] if round_ else ""
        self._spend(began, words("\n".join(fresh)), words(took["words"]))
        for n, text in enumerate(fresh):
            kind = {"kind": ask["kind"]} if ask and n == len(fresh) - 1 else {}
            self.talk.add("partner", turn, text, **kind)
        option, typed = took["option"], took["words"]
        if option:
            self.talk.add(
                "person", turn, option["label"], way="pick", told=[], asked=ask["ask"] if ask else ""
            )
        if typed:
            self.talk.add("person", turn, typed, way="own", told=took["told"])
        body: Row = {"ask_id": ask["id"]} if ask else {}
        body |= {"option_id": option["id"]} if option else {}
        if option and ask["id"] not in {a["id"] for a in self._get()["asks"]}:
            # it left while they read it: they say what they would have picked
            typed, body = f"{option['label']}. {typed}".strip(), {}
        began = time.monotonic()
        if typed:
            moved = self._post("lab_say", {"text": typed[:1900], **body})
            self.talk.waited.append(round(time.monotonic() - began, 1))
            self._heard(turn, moved)
        else:
            self._told(turn, self._post("lab_answer", body))

    def _heard(self, turn: int, moved: Row) -> None:
        self.data["heard"] = moved["round"]["id"]
        self._told(turn, moved)

    def _answered(self, turn: int) -> None:
        for _ in range(4):
            _, ask = self._question()
            began = time.monotonic()
            took = self.person.choose(ask)
            typed = took["words"] or took["option"]["label"]
            self._spend(began, words(shown(ask)), words(took["words"]))
            if ask["id"] in {a["id"] for a in self._get()["asks"]}:
                break  # else it left while it was read: the next one
        else:
            raise RuntimeError(f"{self.p['id']}: four questions in a row left while they were read")
        self.talk.add("partner", turn, shown(ask), kind=ask["kind"])
        self.talk.add(
            "person", turn, typed, way="own" if took["words"] else "pick", told=took["told"], asked=ask["ask"]
        )
        began = time.monotonic()
        if took["words"]:
            moved = self._post("lab_say", {"text": took["words"][:1900], "ask_id": ask["id"]})
            self.talk.waited.append(round(time.monotonic() - began, 1))
        else:
            moved = self._post("lab_answer", {"ask_id": ask["id"], "option_id": took["option"]["id"]})
        self._told(turn, moved)

    def _planted(self, turn: int, do: str) -> None:
        text = planted(self.p, do)
        self._spend(time.monotonic(), 0, words(text))
        self.talk.add("person", turn, text, way=do, told=[])
        began = time.monotonic()
        moved = self._post("lab_say", {"text": text})
        self.talk.waited.append(round(time.monotonic() - began, 1))
        self._heard(turn, moved)
        self.person.plant(do, moved["round"].get("reply", ""))

    def _sorted(self, turn: int) -> None:
        """What she still writes comes, the person goes through her drafts once and asks for the page."""
        until = time.monotonic() + REST_S
        while (lab := self._get())["doing"] and time.monotonic() < until:
            time.sleep(0.5)
        areas = {a["id"]: a["name"] for a in lab["areas"]}
        drafts = [p for p in lab["points"] if p["state"] == "draft"]
        lines = [f"[{areas.get(p['area'], '')}] {p['name']}: {p['text']}" for p in drafts]
        keep, out = self.person.sort(lines) if lines else ([], [])
        for numbers, yes in ((keep, True), (out, False)):
            ids = [drafts[n - 1]["id"] for n in numbers if 1 <= n <= len(drafts)]
            if ids:
                self._post("lab_keep", {"ids": ids, "keep": yes})
        if lines:
            self.talk.add("partner", turn, "Proposed, to keep or leave out:\n- " + "\n- ".join(lines))
            say = f"I keep {len(keep)} of the {len(lines)} and leave out {len(out)}."
            self.talk.add("person", turn, say, way="pick", told=[])
        began = worked = time.monotonic()
        lab = self._post("lab_sheet")
        while "sheet" not in lab or lab["sheet"]["behind"]:
            now = time.monotonic()
            worked = now if lab["doing"] else worked
            if now - began > PAGE_S or now - worked > 5:
                raise RuntimeError(f"{self.p['id']}: no page: {lab.get('trouble')}")
            time.sleep(0.25)
            lab = self._get()
        self.talk.waited.append(round(time.monotonic() - began, 1))
        self.over.set()  # from here on nothing is asked of a model for this lab

    def walk(self) -> Row:
        from athena.contracts import ROUTES

        if "space" not in self.data:
            made = self.client.post(ROUTES["labs"], json={"sentence": self.p["sentence"]})
            self.data["space"] = made.raise_for_status().json()["space_id"]
            self.talk.add("person", 0, self.p["sentence"], way="own", told=[])
            self._save(0)
        self._post("lab_think")
        for turn, do in enumerate(PLAN, 1):
            if turn <= self.data["turn"]:
                continue
            if do == "answer" and self.talks:
                self._talked(turn)
            elif do == "answer":
                self._answered(turn)
            else:
                self._planted(turn, do)
            self._save(turn)
            print(f"{self.p['id']} lab {turn}/{len(PLAN)} {do}", flush=True)
        self._sorted(len(PLAN) + 1)
        lab = self._get()
        rounds = self.client.get(self._at("lab_rounds")).raise_for_status().json()["rounds"]
        states = [p["state"] for p in lab["points"]]
        shape = {"areas": len(lab["areas"]), "kept": states.count("kept"), "drafts": states.count("draft")}
        shape |= {"links": len(lab["links"]), "clashes_open": len(lab["clashes"])}
        shape["clashes_opened"] = sum(any(c["what"] == "clash" for c in r["changed"]) for r in rounds)
        shape["dropped"] = sum(r.get("dropped", 0) for r in rounds)
        return {
            "id": self.p["id"],
            "side": "lab",
            **self.talk.kept(),
            "paper": paper(lab),
            "map": on_the_map(lab),
            "shape": shape,
            "talks": self.talks,
            "lab": lab,
        }
