"""One golden path walked through the real app in a browser, on a fresh daemon and data folder.

The stages, each with a screenshot and the on-screen checks (checks.py): the sentence on `#start`; the
build-up through its intake, one question card at a time, answered by the persona through the card's
own controls; the one access signature, held; the workspace in Use (at 1366 x 768, then 1280 x 720 and
1920 x 1080), one panel opened at L1; a turn in the dock; delivered on the step after Use; Develop with its
suggestion, signed. What the screen cannot say (the question the daemon asks, the answers' sources, the
signed workspace) is read back from the daemon's own routes with the run's token.
"""

# ruff: noqa: E501 (page scripts, prompts and report lines read better whole)

from __future__ import annotations

import contextlib
import json
import os
import shutil
import socket
import subprocess
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from cases import Case, changes_before_sign
from checks import CHECK_JS, TEXT_JS
from persona import Review, ScriptedPersona, Step

REPO = Path(__file__).resolve().parents[2]
#: Resolves once every finite animation on the page has ended, or after `ms`.
STILL_JS = """(ms) => Promise.race([
  Promise.all(document.getAnimations()
    .filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => null))),
  new Promise((r) => setTimeout(r, ms)),
]).then(() => true)"""
TOKEN = "golden-walk-token"
LOOPBACK = ("localhost", "127.0.0.1", "[::1]", "::1")
SIZES = {"main": (1366, 768), "small": (1280, 720), "large": (1920, 1080)}
SETTLE_MS = 450


class Blocked(Exception):
    """The walk cannot go on; the message says where and why."""


def port_free(port: int) -> bool:
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        with socket.socket(family, socket.SOCK_STREAM) as s:
            s.settimeout(0.5)
            if s.connect_ex((host, port)) == 0:
                return False
    return True


def wait_free(port: int, wait_s: float = 30.0) -> bool:
    end = time.monotonic() + wait_s
    while not port_free(port):
        if time.monotonic() > end:
            return False
        time.sleep(0.5)
    return True


def kill_tree(proc: subprocess.Popen[bytes] | None) -> None:
    """`uv run` and `pnpm exec` start children: end the whole tree, by the process's own id."""
    if proc is None or proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True)
    else:
        proc.terminate()
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()


@dataclass(frozen=True)
class Lane:
    engine: str  # "scripted" now; a model engine in the real run
    model: str | None
    daemon_port: int
    app_port: int


class Daemon:
    """A daemon of its own for one path: a fresh data folder, the lane's engine, the app's origin."""

    def __init__(self, lane: Lane, data: Path, log: Path) -> None:
        if not wait_free(lane.daemon_port):
            raise Blocked(f"port {lane.daemon_port} is taken; a stale daemon or another program")
        env = {
            **os.environ,
            "ATHENA_ENGINE": lane.engine,
            "ATHENA_TOKEN": TOKEN,
            "ATHENA_EXTRA_ORIGINS": f"http://localhost:{lane.app_port}",
            "ATHENA_TWIN_POLL": "0",
        }
        env.pop("ATHENA_MODEL", None)
        if lane.model:
            env["ATHENA_MODEL"] = lane.model
        self.port = lane.daemon_port
        self._log = log.open("wb")
        uv = shutil.which("uv") or "uv"
        cmd = [uv, "run", "athena-daemon", "--data", str(data), "--port", str(self.port), "--no-peer"]
        self.proc: subprocess.Popen[bytes] = subprocess.Popen(
            cmd, cwd=REPO, env=env, stdout=self._log, stderr=subprocess.STDOUT
        )

    def call(self, method: str, path: str, body: Any = None) -> Any:
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            data=data,
            method=method,
            headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)

    def get(self, path: str) -> Any:
        return self.call("GET", path)

    def ready(self, engine: str) -> dict[str, Any]:
        for _ in range(120):
            if self.proc.poll() is not None:
                break
            try:
                status: dict[str, Any] = self.get("/engine")
            except (OSError, urllib.error.URLError, ValueError):
                time.sleep(0.5)
                continue
            if status.get("engine") != engine:
                raise Blocked(f"the daemon runs {status.get('engine')}, not {engine}")
            return status
        raise Blocked("the daemon did not answer GET /engine within 60 s")

    def stop(self) -> None:
        kill_tree(self.proc)
        self._log.close()


def new_record(case: Case, lane: Lane, persona: str) -> dict[str, Any]:
    return {
        "n": case.n,
        "id": case.id,
        "title": case.title,
        "engine": lane.engine,
        "model": lane.model,
        "simulated": lane.engine == "scripted",
        "persona": persona,
        "end": None,  # the last stage reached
        "blocker": None,
        "budget": case.budget,
        "asked": None,  # question cards put to the person
        "ways": {},  # how each was answered, by way
        "decide_for_me": None,  # Decide for me and Decide the rest, the person's to give
        "athena_alone": None,  # answered by Athena past the budget, never shown
        "changed_before_sign": 0,
        "changed_after_build": None,  # the persona's review asks for changes once the workspace stands
        "signatures": {"held": 0, "declined": 0, "edited": 0},
        "understood": None,  # "Did Athena understand what you need?": the persona's, in a real run
        "t_first_sketch_s": None,  # the sentence sent, to the first question beside the first sketch
        "t_overview_s": None,  # the sentence sent, to the workspace's overview drawn in Use
        "intake": {"want": case.intake, "got": None, "ok": None},
        "archetype": {"want": case.archetype, "got": None, "ok": None},
        "panels": {"want": [], "got": [], "missing": [], "extra": [], "ok": None},
        "develop": {"want": case.develop, "suggested": None, "ok": None, "signed": None},
        "turn": {"ok": None, "s": None},
        "console_errors": [],
        "beyond_loopback": [],
        "http_errors": [],
        "screens": {},  # per stage: small text, cut text, text outside, scrolling, panels
        "questions": [],
        "steps": [],
        "fallbacks": 0,
    }


class Walk:
    def __init__(
        self, case: Case, lane: Lane, browser: Any, out: Path, persona: ScriptedPersona, log: Any
    ) -> None:
        self.case = case
        self.lane = lane
        self.browser = browser
        self.out = out
        self.persona = persona
        self.log = log
        self.rec = new_record(case, lane, persona.name)
        self.t0: float | None = None
        self.started = time.monotonic()
        self.shots = 0

    # ---------- plumbing ----------

    def step(self, name: str) -> None:
        self.rec["end"] = name
        self.rec["steps"].append({"step": name, "s": round(time.monotonic() - self.started, 2)})
        self.log(f"path {self.case.n}: {name}")

    def still(self, ms: int = 2000) -> None:
        """Waits for the page's finite animations (a reflow, a part landing) to end, so a screenshot or a
        check never catches a tile mid-flight; a breathing or shimmering loop is not waited for."""
        with contextlib.suppress(Exception):  # a page that navigates away ends the wait
            self.pg.evaluate(STILL_JS, ms)

    def shot(self, name: str) -> str:
        self.still()
        self.shots += 1
        file = f"{self.shots:02d}-{name}.png"
        try:
            self.pg.screenshot(path=str(self.out / file))
        except Exception as e:  # a screenshot never stops a walk
            self.log(f"path {self.case.n}: screenshot {name} failed: {e}")
        return file

    def check(self, stage: str) -> dict[str, Any]:
        self.still()
        got: dict[str, Any] = self.pg.evaluate(CHECK_JS)
        w, h = self.pg.viewport_size["width"], self.pg.viewport_size["height"]
        got["size"] = f"{w}x{h}"
        got["shot"] = self.shot(f"{stage}-{w}")
        self.rec["screens"][f"{stage}@{w}x{h}"] = got
        return got

    def settle(self, ms: int = SETTLE_MS) -> None:
        self.pg.wait_for_timeout(ms)

    def _on_console(self, m: Any) -> None:
        if m.type == "error":
            self.rec["console_errors"].append(m.text[:300])

    def _on_request(self, req: Any) -> None:
        url: str = req.url
        if url.startswith(("data:", "blob:", "about:")):
            return
        host = url.split("://", 1)[-1].split("/", 1)[0].rsplit(":", 1)[0] if "://" in url else ""
        if host not in LOOPBACK:
            self.rec["beyond_loopback"].append(url[:200])

    def _on_response(self, resp: Any) -> None:
        if resp.status >= 400:
            path = resp.url.split("://", 1)[-1].split("/", 1)[-1][:160]
            self.rec["http_errors"].append(f"{resp.status} {resp.request.method} /{path}")

    # ---------- the walk ----------

    def run(self) -> dict[str, Any]:
        self.out.mkdir(parents=True, exist_ok=True)
        self.d = Daemon(self.lane, self.out / "data", self.out / "daemon.log")
        ctx = None
        try:
            status = self.d.ready(self.lane.engine)
            self.rec["model"] = status.get("model")
            ctx = self.browser.new_context(viewport={"width": SIZES["main"][0], "height": SIZES["main"][1]})
            ctx.add_init_script("try{localStorage.setItem('athena.firstRun.skipped','1')}catch(e){}")
            self.pg = ctx.new_page()
            self.pg.set_default_timeout(20000)
            self.pg.on("console", self._on_console)
            self.pg.on("pageerror", lambda e: self.rec["console_errors"].append(f"pageerror: {str(e)[:300]}"))
            self.pg.on("request", self._on_request)
            self.pg.on("response", self._on_response)
            self.walk()
        except Blocked as e:
            self.block(str(e))
        except Exception as e:
            first = str(e).splitlines()[0][:300] if str(e) else ""
            self.block(f"{type(e).__name__} at {self.rec['end']}: {first}")
        finally:
            self.rec["wall_s"] = round(time.monotonic() - self.started, 1)
            self.rec["fallbacks"] = getattr(self.persona, "fallbacks", 0)
            if ctx is not None:
                ctx.close()
            self.d.stop()
        (self.out / "run.json").write_text(
            json.dumps(self.rec, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        return self.rec

    def block(self, why: str) -> None:
        if self.rec["blocker"] is None:
            self.rec["blocker"] = why
        self.log(f"path {self.case.n}: BLOCKED {why}")
        if hasattr(self, "pg"):
            self.shot("blocked")

    def walk(self) -> None:
        self.start()
        self.buildup()
        self.sign()
        self.use()
        self.turn()
        self.deliver()
        self.develop()
        self.step("done")

    def start(self) -> None:
        app = f"http://localhost:{self.lane.app_port}/?daemon=http://127.0.0.1:{self.lane.daemon_port}&token={TOKEN}"
        self.pg.goto(app + "#start")
        self.pg.wait_for_selector(".jr-startf textarea", timeout=30000)
        self.settle(600)
        self.step("start")
        self.check("start")
        self.pg.fill(".jr-startf textarea", self.case.request)
        self.t0 = time.monotonic()
        self.pg.keyboard.press("Enter")
        self.pg.wait_for_function("() => location.hash.startsWith('#build/')", timeout=20000)
        self.bid = self.pg.evaluate("location.hash").split("/")[-1]
        self.rec["buildup_id"] = self.bid
        self.pg.wait_for_selector(".jr-qcard[data-kind], .jr-problem, .jr-planned", timeout=30000)
        if self.pg.query_selector(".jr-problem, .jr-planned"):
            raise Blocked(
                f"the build-up did not start: {self.pg.inner_text('.jr-problem, .jr-planned')[:200]}"
            )
        self.rec["t_first_sketch_s"] = round(time.monotonic() - self.t0, 2)
        self.settle(700)
        self.step("first-sketch")
        stage = self.pg.query_selector(".jr-stage")
        intake = stage.get_attribute("data-intake") if stage else None
        arch = self.pg.evaluate(
            "() => document.querySelector('[data-archetype]')?.getAttribute('data-archetype') ?? null"
        )
        self.rec["intake"].update(got=intake, ok=intake == self.case.intake)
        self.rec["archetype"].update(got=arch, ok=arch == self.case.archetype)
        self.check("first-sketch")

    # ----- the build-up -----

    def buildup_view(self) -> dict[str, Any]:
        b: dict[str, Any] = self.d.get(f"/buildups/{self.bid}")
        return b

    def wait_rev(self, rev: int, timeout_s: float = 20.0) -> dict[str, Any]:
        end = time.monotonic() + timeout_s
        while True:
            b = self.buildup_view()
            if b["rev"] > rev:
                return b
            if time.monotonic() > end:
                raise Blocked(f"the build-up stayed at revision {rev} for {timeout_s:.0f} s")
            time.sleep(0.15)

    def wait_card(self, q: dict[str, Any]) -> None:
        ask = q["ask"][:40].replace("\\", "\\\\").replace("'", "\\'")
        self.pg.wait_for_function(
            f"() => [...document.querySelectorAll('.jr-qcard[data-kind]')].some(c => c.textContent.includes('{ask}') && !c.getAttribute('aria-busy'))",
            timeout=20000,
        )

    def buildup(self) -> None:
        self.step("build-up")
        shown: list[str] = []
        guard = 0
        while True:
            guard += 1
            if guard > 20:
                raise Blocked("more than 20 question cards")
            b = self.buildup_view()
            if b["state"] != "asking" or "current" not in b:
                break
            plan = b["plan"]
            q = next(x for x in plan["questions"] if x["id"] == b["current"])
            self.wait_card(q)
            self.settle(250)
            i = len(shown) + 1
            shown.append(q["id"])
            self.shot(f"q{i:02d}-{q['id']}")
            step = self.persona.answer(q, i)
            way = self.act(q, step, b["rev"])
            self.rec["ways"][way] = self.rec["ways"].get(way, 0) + 1
            self.rec["questions"].append(
                {"id": q["id"], "module": q["module"], "kind": q["kind"], "way": way}
            )
            if way == "rest":
                break
        b = self.buildup_view()
        if b["state"] == "asking" and "current" in b:
            raise Blocked(f"a question is still open after the walk: {b['current']}")
        if changes_before_sign(self.case.n) and len(shown) >= 2:
            self.change(b, shown[1])
            b = self.buildup_view()
        plan = b["plan"]
        self.rec["asked"] = len(shown)
        self.rec["plan_questions"] = len(plan["questions"])
        self.rec["ceiling"] = plan["budget"]["ceiling"]
        sources = {a["question"]: a["source"] for a in b["answers"]}
        self.rec["answers"] = sources
        # Decide for me on a card and Decide the rest are the person's to give; an answer past the
        # budget that she gives without showing the card is hers alone.
        athena = {qid for qid, s in sources.items() if s == "athena"}
        decided = {q["id"] for q in self.rec["questions"] if q["way"] == "decide"}
        if self.rec["ways"].get("rest", 0):
            self.rec["decide_for_me"], self.rec["athena_alone"] = len(athena), 0
        else:
            self.rec["decide_for_me"], self.rec["athena_alone"] = len(athena & decided), len(athena - decided)
        self.settle(500)
        self.step("ready")
        self.check("ready")

    def act(self, q: dict[str, Any], step: Step, rev: int) -> str:
        """Does the step through the card's controls and waits for the daemon's next revision."""
        card = ".jr-qcard[data-kind]"
        kind = q["kind"]
        way = step.way
        if way == "pick" and kind not in ("choice", "multi", "scale", "assume"):
            way = "decide"  # a registered kind's own material is a later pass; let her decide it
            self.rec.setdefault("kind_fallbacks", []).append(q["id"])
        if way == "pick":
            if kind == "choice":
                self.pg.click(f'{card} .jr-opt[data-v="{step.values[0]}"]')
            elif kind == "multi":
                for el in self.pg.query_selector_all(f"{card} .jr-opt"):
                    v = el.get_attribute("data-v")
                    on = el.get_attribute("data-on") is not None
                    if el.get_attribute("aria-disabled") or el.get_attribute("data-locked") is not None:
                        continue
                    if (v in step.values) != on:
                        el.click()
                        self.settle(120)
                self.pg.click(f"{card} .jr-gobar .jr-go")
            elif kind == "scale":
                idx = [o["value"] for o in q["options"]].index(step.values[0])
                self.pg.locator(f"{card} .jr-stop").nth(idx).click()
                self.pg.click(f"{card} .jr-gobar .jr-go")
            elif kind == "assume":
                first = q["suggest"][0] if q["suggest"] else q["options"][0]["value"]
                if step.values and step.values[0] != first:
                    self.pg.click(f"{card} .jr-assume .jr-btn")
                    self.pg.click(f'{card} .jr-opt[data-v="{step.values[0]}"]')
                else:
                    self.pg.click(f"{card} .jr-assume .jr-go")
            self.wait_rev(rev)
        elif way == "own":
            self.pg.click(".jr-ways button:has-text('In my own words')")
            box = self.pg.wait_for_selector(".jr-note textarea, .jr-note input", timeout=5000)
            box.fill(step.words or "")
            self.pg.click(".jr-note button[type=submit]")
            self.wait_rev(rev, 30.0)
        elif way == "assume":
            self.pg.click(".jr-ways button:has-text('Not sure yet')")
            self.wait_rev(rev)
        elif way == "decide":
            self.pg.click(".jr-ways button:has-text('Decide for me')")
            self.wait_rev(rev)
        elif way == "rest":
            self.pg.click(".lm-suggest button:has-text('Decide the rest')")
            self.wait_rev(rev)
        self.settle(300)
        return way

    def change(self, b: dict[str, Any], qid: str) -> None:
        """Reopens an answer from the list of answers and takes Athena's suggestion there."""
        q = next(x for x in b["plan"]["questions"] if x["id"] == qid)
        name = q.get("short") or ""
        rows = self.pg.locator(".jr-left .jr-dec__b, .jr-decs .jr-dec__b")
        target = None
        for attempt in range(2):
            for i in range(rows.count()):
                label = rows.nth(i).get_attribute("aria-label") or ""
                if (name and name in label) or q["module"] in label.lower():
                    target = rows.nth(i)
                    break
            more = self.pg.locator(".jr-decs .jr-more button")
            if target is not None or attempt or not more.count():
                break
            # a wide intake keeps the earlier answers folded: unfold them, as a person would
            more.first.click()
            self.settle(300)
        if target is None:
            self.rec.setdefault("notes", []).append(f"could not find the answer to {qid} to reopen it")
            return
        target.click()
        self.settle(400)
        self.shot(f"reopen-{qid}")
        before = next((a for a in b["answers"] if a["question"] == qid), None)
        step = Step("pick", list(q["suggest"]))
        self.act(q, step, b["rev"])
        after = next((a for a in self.buildup_view()["answers"] if a["question"] == qid), None)
        if before and after and before["values"] != after["values"]:
            self.rec["changed_before_sign"] += 1

    # ----- the signature -----

    def hold(self) -> None:
        hold = self.pg.wait_for_selector(".lm-sheet .lm-hold:not([disabled])", timeout=10000)
        box = hold.bounding_box()
        if box is None:
            raise Blocked("the hold button has no box")
        self.pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        self.pg.mouse.down()
        self.pg.wait_for_timeout(1500)
        self.pg.mouse.up()

    def sign(self) -> None:
        b = self.buildup_view()
        if "signature" not in b:
            raise Blocked("ready, but no access signature to hold")
        if self.persona.sign_access(b["signature"]) != "sign":
            self.rec["signatures"]["declined"] += 1
            raise Blocked("the persona declined the access signature")
        self.pg.click(".jr-qcard .jr-yn .jr-go, .jr-ready .jr-go")
        self.pg.wait_for_selector(".lm-sheet", timeout=8000)
        self.settle(500)
        self.step("signature")
        self.check("signature")
        self.hold()
        self.pg.wait_for_function("() => /^#p\\/[^/]+\\/use/.test(location.hash)", timeout=20000)
        self.rec["signatures"]["held"] += 1
        self.space = self.pg.evaluate("location.hash").split("/")[1]
        self.rec["space_id"] = self.space

    # ----- Use -----

    def use_ready(self) -> None:
        self.pg.wait_for_selector("[data-lm-panel]", timeout=20000)
        self.pg.wait_for_function(
            "() => ![...document.querySelectorAll('[data-lm-panel]')].some(p => ['loading','pending'].includes(p.getAttribute('data-state')))",
            timeout=20000,
        )

    def use(self) -> None:
        self.use_ready()
        if self.t0 is not None:
            self.rec["t_overview_s"] = round(time.monotonic() - self.t0, 2)
        self.settle(900)
        self.step("use")
        spec = self.d.get(f"/spaces/{self.space}/workspace")
        tiles = [p for p in spec["blueprint"]["parts"] if p["role"] == "tile"]
        self.rec["workspace"] = {
            "archetype": spec["archetype"],
            "tiles": [{"id": p["id"], "label": p["label"], "glyph": p.get("glyph")} for p in tiles],
            "outputs": [p["id"] for p in spec["blueprint"]["parts"] if p["role"] == "output"],
        }
        main = self.check("use")
        got_ids = [p["id"] for p in main["panels"]]
        got_titles = [p["title"] for p in main["panels"]]
        want = [p["id"] for p in tiles]
        labels = {p["id"]: p["label"] for p in tiles}
        missing = [w for w in want if w not in got_ids and labels[w] not in " | ".join(got_titles)]
        extra = [
            p["id"]
            for p in main["panels"]
            if p["id"] not in want and not any(labels[w] in p["title"] for w in want)
        ]
        self.rec["panels"] = {
            "want": want,
            "got": got_ids,
            "missing": missing,
            "extra": extra,
            "ok": not missing,
        }
        review: Review = self.persona.review(self.pg.evaluate(TEXT_JS))
        self.rec["understood"] = review.understood
        if self.persona.name != "scripted":
            self.rec["changed_after_build"] = len(review.change)
            self.rec["review_note"] = review.note
        # L1: the first panel that opens
        opener = self.pg.query_selector("[data-lm-panel] .lm-px")
        if opener:
            opener.click()
            self.settle(700)
            self.check("use-l1")
            self.pg.keyboard.press("Escape")
            self.settle(500)
        for size in ("small", "large"):
            w, h = SIZES[size]
            self.pg.set_viewport_size({"width": w, "height": h})
            self.settle(700)
            self.check("use")
        self.pg.set_viewport_size({"width": SIZES["main"][0], "height": SIZES["main"][1]})
        self.settle(500)

    def turn(self) -> None:
        self.step("turn")
        t = time.monotonic()
        try:
            with self.pg.expect_response(
                lambda r: r.url.endswith("/run") and r.request.method == "POST", timeout=30000
            ) as got:
                self.pg.fill(".lm-ask input", "What should I look at first here?")
                self.pg.keyboard.press("Enter")
            resp = got.value
            resp.body()  # the stream, to its end
            self.settle(1200)
            self.rec["turn"] = {
                "ok": resp.status < 400,
                "s": round(time.monotonic() - t, 2),
                "status": resp.status,
            }
        except Exception as e:
            self.rec["turn"] = {"ok": False, "s": None, "error": str(e).splitlines()[0][:200]}
        self.check("turn")

    def deliver(self) -> None:
        """A path keeps nothing on the scripted engine, and delivering is not suggested for an empty project
        (ADR 0106): it is on the step after Use."""
        self.step("deliver")
        self.pg.click(".lm-stepper .lm-step >> nth=2")
        self.pg.click(".lm-dv-primary", timeout=20000)
        self.pg.wait_for_function("() => /^#p\\/[^/]+\\/develop/.test(location.hash)", timeout=20000)
        self.pg.wait_for_selector(".lm-dv-path", timeout=20000)
        self.settle(1500)

    def develop(self) -> None:
        self.step("develop")
        suggested = self.pg.evaluate(
            "() => [...document.querySelectorAll('.lm-dv-path')].find(p => p.querySelector('.lm-dv-rec'))?.getAttribute('data-path') ?? null"
        )
        self.rec["develop"].update(suggested=suggested, ok=suggested == self.case.develop)
        self.check("develop")
        chosen = self.persona.develop(suggested or self.case.develop)
        if chosen != suggested:
            self.pg.click(f'.lm-dv-path[data-path="{chosen}"]')
            self.settle(400)
        self.pg.click(".lm-sigcard")
        self.pg.wait_for_selector(".lm-sheet", timeout=8000)
        self.settle(400)
        with self.pg.expect_response(
            lambda r: r.url.endswith(f"/spaces/{self.space}/develop") and r.request.method == "POST",
            timeout=20000,
        ) as got:
            self.hold()
        answer = got.value
        self.rec["develop"]["signed"] = (
            answer.json().get("path") if answer.status < 400 else f"refused {answer.status}"
        )
        self.pg.wait_for_selector(".lm-sheet .lm-sg-end[data-over]", timeout=20000)
        self.rec["signatures"]["held"] += 1
        self.settle(1200)
        self.check("developed")
