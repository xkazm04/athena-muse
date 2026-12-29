// One person's whole way through the app: the first sentence on Home, the talk, the signature, the page she writes, and then
// the days after it, with the clock of the records set on (never the computer's). The built window in a headless browser over
// the app's own service on a folder of this run. The people are invented (scripts/whole_way/<person>.json) and simulated.
//
//   node scripts/whole_way.mjs flat                       with the answers kept from an earlier walk; no model is asked
//   node scripts/whole_way.mjs flat --real                asks the model, on the plan signed in here; `--most 150` over all walks
//   node scripts/whole_way.mjs flat --days 4,8            these days alone, on the folder as it was left before the first of them
//   node scripts/whole_way.mjs flat --at DIR --kept FILE  the folder of the walk (else runs/whole-way/<person>), the answers
//   node scripts/whole_way.mjs flat --days 8 --look       opens the page on that day and does nothing on it
//
// A day: they open the project, look, do what stands under that day in their file, and close the app. After each step there is
// a picture, the words that stand on the page, and what the app said. Before each day the whole folder is kept as `before-<day>`,
// so a day can be walked again after something was mended. Each thing they do is one of:
//   { "say": "..." }     into Athena's box, and her answer waited for (told, asked or wished, as she takes it)
//   { "note": "..." }    into the page's own line for writing
//   { "press": ["Tasks", "/^Done/"] }   one after the other on the page, by its words; "#..." and "[...]" are selectors
//   { "tick": "Electricity", "as": "paid" }   finds the thing by its name, opens it and presses what says so
//   { "take": "yes" }    the first button she offers with her answer that says so
//   { "settle": [{ "hear": "deposit", "yes": true, "value": "..." }] }   what the app asks them after the signature
//   { "undo": true }     takes the last thing back

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { hands } from "./lab_try_look.mjs";
import { Page, ROOT, closeBrowser, endAll, python, serve, sleep, start, startBrowser, windowUrl } from "./stage.mjs";

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { real: { type: "boolean", default: false }, scripted: { type: "boolean", default: false }, look: { type: "boolean", default: false }, days: { type: "string", default: "0,1,2,4,8,14" }, at: { type: "string" }, kept: { type: "string" }, dist: { type: "string" }, most: { type: "string", default: "150" }, count: { type: "string" }, port: { type: "string", default: "1600" }, daemon: { type: "string", default: "8960" }, theme: { type: "string", default: "lumen" } },
});
const [who = "flat"] = positionals;
const HERE = join(ROOT, "scripts", "whole_way");
const person = JSON.parse(readFileSync(join(HERE, `${who}.json`), "utf8"));
const AT = resolve(opt.at ?? join(ROOT, "runs", "whole-way", who));
const DATA = join(AT, "data"), CALLS = join(AT, "calls.jsonl"), KEPT = resolve(opt.kept ?? join(HERE, "kept", `${who}.jsonl`));
const COUNT = resolve(opt.count ?? join(ROOT, "runs", "whole-way", "asked.jsonl"));
const [PORT, DAEMON] = [Number(opt.port), Number(opt.daemon)];
const MIND = join(AT, "window.json");
const BIG = [1440, 900], SMALL = [1280, 720];
/** Where one writes to Athena. */
const BOX = '.lm-dock input[type="text"]';
mkdirSync(AT, { recursive: true });
/** What stands on the window's buttons, in the language of the person (`locale` in their file). */
const KEYS = { start: "partner.begin.project", coming: "partner.writing" };
const shown = (key) => {
  const at = join(ROOT, "apps/desktop/src/lumen/locale"), rx = new RegExp(`"${key.replaceAll(".", "\\.")}": "([^"]*)"`);
  for (const f of readdirSync(at).filter((x) => x.startsWith(`${person.locale ?? "en"}.`))) {
    const [, words] = rx.exec(readFileSync(join(at, f), "utf8")) ?? [];
    if (words) return words.replace(/[….]+$/, "");
  }
  throw new Error(`no words for ${key}`);
};

const dayOf = (n) => {
  const at = new Date(`${person.monday}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + n);
  return at.toISOString().slice(0, 10);
};

/** The window as it stands in the code, built once for a walk. */
function built() {
  if (opt.dist) return resolve(opt.dist);
  const dist = join(AT, "dist"), desktop = join(ROOT, "apps", "desktop");
  const done = spawnSync(process.execPath, [join(desktop, "node_modules/vite/bin/vite.js"), "build", "--outDir", dist, "--emptyOutDir", "--logLevel", "error"], { cwd: desktop, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the window did not build:\n${done.stderr || done.stdout}`);
  return dist;
}

async function service(day) {
  const engine = opt.real ? "claude_code" : opt.scripted ? "scripted" : "kept";
  const args = ["-X", "utf8", "scripts/whole_way.py", DATA, "--at", `${dayOf(day)}T${person.hour ?? "18:30"}`, "--port", String(DAEMON), "--origin", `http://localhost:${PORT}`, "--engine", engine, "--calls", CALLS, "--count", COUNT, "--most", opt.most, "--day", String(day)];
  const child = start(python(), [...args, ...(engine === "kept" ? ["--kept", KEPT] : [])], { cwd: ROOT, env: { ...process.env, PYTHONUNBUFFERED: "1" } });
  let out = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", (b) => (out += b));
  for (let i = 0; !/listening on/.test(out); i++) {
    if (child.exitCode !== null || i > 1200) throw new Error(`the service did not start:\n${out}`);
    await sleep(100);
  }
  const { token } = JSON.parse(/^\{"token".*$/m.exec(out)[0]);
  const url = `http://127.0.0.1:${DAEMON}`;
  const ask = async (path, body) => {
    const r = await fetch(url + path, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
    return r.json();
  };
  for (let i = 0; i < 400 && !(await ask("/health").then(() => true, () => false)); i++) await sleep(25);
  const pid = JSON.parse(readFileSync(join(DATA, "daemon.json"), "utf8")).pid;
  return { url, token, ask, pid, origin: `http://localhost:${PORT}`, said: () => out, end: () => new Promise((done) => (child.once("exit", done), process.kill(pid), setTimeout(done, 8000))) };
}

/** What one has in hand on a day. */
async function open(browser, d, day, n) {
  const size = BIG;
  const page = hands(await Page.open(browser, { size }));
  const kids = new Map(), wrong = [], did = [];
  browser.on((m) => {
    if (m.sessionId === page.sessionId) {
      if (m.method === "Target.attachedToTarget") kids.set(m.params.targetInfo.targetId, m.params.sessionId);
      if (m.method === "Target.detachedFromTarget") kids.delete(m.params.targetId);
      if (m.method === "Runtime.exceptionThrown") wrong.push(m.params.exceptionDetails.exception?.description?.split("\n")[0] ?? m.params.exceptionDetails.text);
      if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") wrong.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
    }
  });
  await page.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  // the window's own days are those of the records too
  const by = new Date(`${dayOf(day)}T${person.hour ?? "18:30"}:00`).getTime() - Date.now();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const D = Date, by = ${by}; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + by); } static now() { return D.now() + by; } }; })();` });
  // a day has a window of its own, but what the window keeps on this computer (what it told already) outlives the day
  if (existsSync(MIND) && day) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `try { if (top === window) for (const [k, v] of Object.entries(${readFileSync(MIND, "utf8")})) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch {}` });
  const w = {
    page, d, did, wrong, n: 0,
    /** Runs in the page of hers that is shown. */
    inside: async (expression, more = {}) => {
      const src = await page.eval(`document.querySelector(".lm-page:not(.lm-ontrial *) iframe")?.src ?? ""`);
      for (const id of [...kids.values()].reverse()) {
        const r = await browser.send("Runtime.evaluate", { expression: `location.href === ${JSON.stringify(src)}`, returnByValue: true, allowUnsafeEvalBlockedByCSP: false }, id, 4000).catch(() => null);
        if (r?.result?.value !== true) continue;
        const { result, exceptionDetails } = await browser.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, allowUnsafeEvalBlockedByCSP: false, ...more }, id, 20_000);
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      }
      return undefined;
    },
    size: async ([width, height]) => (await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }), await sleep(700)),
    shot: async (name, both = false) => {
      const at = join(AT, `day-${day}`);
      mkdirSync(at, { recursive: true });
      const no = String(++w.n).padStart(2, "0");
      for (const s of both ? [SMALL, BIG] : [BIG]) {
        if (both) await w.size(s);
        await sleep(500);
        await page.shot(join(at, `${no}-${name}-${s[0]}.png`));
      }
      const words = (await w.inside("document.body.innerText").catch(() => undefined)) ?? "";
      const app = await page.eval(`[".lm-making", ".lm-onpage", ".lm-own__said:not([hidden])", ".lm-own__more"].flatMap((s) => [...document.querySelectorAll(s)].map((e) => s + ": " + e.innerText.replace(/\\s+/g, " "))).join("\\n")`).catch(() => "");
      writeFileSync(join(at, `${no}-${name}.txt`), `${app}\n\n${words || (await page.eval("document.body.innerText"))}\n`);
    },
    tell: (what, more = {}) => {
      did.push({ what, ...more });
      console.log(`  ${what}${Object.keys(more).length ? ` ${JSON.stringify(more).slice(0, 700)}` : ""}`);
    },
    until: async (good, what, ms) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) {
        const got = await good();
        if (got) return got;
      }
      throw new Error(`never came: ${what}`);
    },
  };
  return w;
}

/** Until nothing of hers is under way any more. */
const quiet = async (w, ms = 25 * 60_000) => {
  let since = Date.now();
  await w.until(async () => {
    const { runs } = await w.d.ask("/pages/runs", {}), reads = await w.page.eval(`!!document.querySelector('.lm-onpage [data-what="reads"]')`);
    if (runs.length || reads) since = Date.now();
    return Date.now() - since > 1500;
  }, "that she is done", ms);
};

/** Presses the field of the talk and types into it; that it holds the words is looked at before they are given. */
async function types(w, words) {
  const { page } = w, field = `(() => { const e = document.activeElement; return /INPUT|TEXTAREA/.test(e?.tagName ?? "") ? e.value : null; })()`;
  if ((await page.eval(field)) === null) {
    const at = await page.at('.lm-iv__talk [data-field="say"], .lm-iv__host [data-field="say"]');
    if (at) await page.click(...at);
    await sleep(400);
  }
  if ((await page.eval(field)) === null) throw new Error("no field to answer in");
  await page.type(words);
  await sleep(300);
  if (!(await page.eval(field))?.includes(words.slice(0, 20))) throw new Error(`the words are not in the field: ${await page.eval(field)}`);
  await page.key("Enter");
}

// ---- the first day: the talk ------------------------------------------------------------------------------------------
async function begins(w) {
  const { page, d } = w, seen = new Set();
  await page.send("Page.navigate", { url: windowUrl(d, "#home") });
  await page.until(`document.querySelector(".lm-dock")`, 60_000);
  await page.settle();
  await sleep(2500);
  await w.shot("home", true);
  // what one has on one's mind goes into the box on Home; what is kept of a walk begins with the talk
  if (opt.real) {
    await page.click(...(await page.at(BOX)));
    await page.type(person.opening);
    await page.key("Enter");
    w.tell("says on Home", { words: person.opening });
    await w.until(() => page.eval(`!!document.querySelector(".lm-hreply .lm-tk__list") && !document.querySelector(".lm-hreply")?.innerText.includes(${JSON.stringify(shown(KEYS.coming))})`), "her reply on Home", 5 * 60_000).catch(() => null);
    await w.until(() => page.named(shown(KEYS.start)), "a way to begin", 90_000).catch(() => null);
    await sleep(1500);
    await w.shot("home-reply", true);
    w.tell("reads", { reply: await page.eval(`document.querySelector(".lm-hreply")?.innerText ?? ""`) });
    const go = await page.named(shown(KEYS.start));
    if (go) await page.click(...go);
    else w.tell("NO PROJECT IS OFFERED ON HOME");
    await sleep(3000);
  }
  if (!(await page.eval(`location.hash.startsWith("#build")`))) {
    await page.eval(`location.hash = "#start"`);
    await page.until(`document.querySelector(".lm-iv__host")`, 20_000);
    await sleep(4000);
    await w.shot("start");
    await types(w, person.opening);
  }
  w.tell("says", { words: person.opening });
  await w.until(async () => page.eval(`location.hash.startsWith("#build")`), "the talk", 60_000);
  const id = (await page.eval("location.hash")).split("/")[1].split("?")[0];
  const now = async () => ((r) => r.buildup ?? r)(await d.ask(`/buildups/${id}`));
  for (let turn = 0; turn < 14; turn++) {
    const b = await w.until(async () => {
      const b = await now();
      if (b.stopped) throw new Error(`the talk stopped: ${JSON.stringify(b.stopped)}`);
      return (b.plan && (!b.current || !seen.has(b.current)) && b) || null;
    }, "a question", 6 * 60_000);
    if (!b.current) break;
    const q = b.plan.questions.find((x) => x.id === b.current);
    seen.add(q.id);
    await w.until(() => page.eval(`document.querySelector(".lm-iv__talk")?.innerText.includes(${JSON.stringify(q.ask.slice(0, 24))})`), "the question on the screen", 40_000).catch(() => w.tell("NOT ON THE SCREEN", { ask: q.ask }));
    await sleep(2500);
    await w.shot(`question-${turn + 1}`);
    const asked = [q.statement, q.ask, q.why, ...q.options.map((o) => o.label)].filter(Boolean).join(" ");
    const knows = person.knows.filter((k) => !k.told && new RegExp(k.hear, "i").test(k.only === "ask" ? q.ask : asked)).slice(0, 2);
    knows.forEach((k) => (k.told = true));
    const says = knows.length ? knows.map((k) => k.say).join(" ") : person.else;
    w.tell("is asked", { ask: q.ask, options: q.options.map((o) => o.label), before: b.says, says });
    await types(w, says);
  }
  await w.until(() => page.eval(`!!document.querySelector(".lm-iv__paper")`), "the paper", 60_000);
  await w.shot("paper-writes");
  const b = await w.until(async () => ((b) => (b.signature && !b.drafting && !b.current ? b : null))(await now()), "the paper to sign", 10 * 60_000);
  await sleep(1500);
  await w.shot("paper", true);
  writeFileSync(join(AT, "paper.json"), JSON.stringify(b, null, 1));
  w.tell("never asked about", { facts: person.knows.filter((k) => !k.told).map((k) => k.say) });
  const hold = await page.at(".lm-iv__sign button");
  await page.move(...hold);
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: hold[0], y: hold[1], button: "left", buttons: 1, clickCount: 1 });
  await sleep(2500);
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: hold[0], y: hold[1], button: "left", clickCount: 1 });
  await w.until(() => page.eval(`location.hash.startsWith("#p/")`), "the project", 60_000);
  const space = (await page.eval("location.hash")).split("/")[1];
  writeFileSync(join(AT, "space.json"), JSON.stringify({ space }));
  await comes(w, space);
}

/** From the signature to a page that is gone through, with a picture whenever what is said changes. */
async function comes(w, space) {
  const { page, d } = w, from = Date.now();
  let last = "";
  await w.until(async () => {
    const line = (await page.eval(`(document.querySelector(".lm-making")?.innerText ?? "") + "|" + (document.querySelector(".lm-fi header")?.innerText ?? "")`)).replace(/\s+/g, " ").replace(/About \d+ minutes?[^|]*/, "");
    const v = await d.ask(`/spaces/${space}/page`), key = `${v.run?.step} ${v.version?.n ?? 0} ${line}`;
    if (key !== last) {
      last = key;
      w.tell(`${Math.round((Date.now() - from) / 1000)} s`, { step: v.run?.step, shown: v.version?.n, line });
      await w.shot(`making-${v.run?.step}`, true);
    }
    return v.run && ["done", "failed", "stopped"].includes(v.run.step) && !v.run.ready;
  }, "the end of the making", 40 * 60_000);
  await sleep(2500);
}

// ---- a day ------------------------------------------------------------------------------------------------------------
/** The middle of what says so on the page, in the window's px; it is brought into sight. */
async function onPage(w, what) {
  const where = await w.inside(`(() => {
    const what = ${JSON.stringify(what)}, rx = /^\\/(.*)\\/$/.exec(what), sel = /^[#.\\[]/.test(what);
    const says = (e) => ((e.innerText || "").trim() || e.getAttribute("aria-label") || e.title || "").replace(/\\s+/g, " ");
    const can = "button, a, summary, input, select, [data-opens], [data-takes], [role=button], [role=tab], [role=checkbox]";
    const all = sel ? [...document.querySelectorAll(what)] : [...document.querySelectorAll(can)].filter((e) => rx ? new RegExp(rx[1], "i").test(says(e)) : says(e).toLowerCase().includes(what.toLowerCase()));
    const seen = all.filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0);
    const e = seen.sort((a, b) => says(a).length - says(b).length)[0];
    if (!e) return null;
    e.scrollIntoView({ block: "center" });
    const r = e.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2, says(e).slice(0, 80)];
  })()`);
  if (!Array.isArray(where)) return null;
  const [x, y] = await w.page.eval(`(() => { const r = [...document.querySelectorAll(".lm-page__in")].find((e) => !e.closest(".lm-ontrial")).getBoundingClientRect(); return [r.x, r.y]; })()`);
  return [x + where[0], y + where[1], where[2]];
}
const pressOn = async (w, what) => {
  const at = await onPage(w, what);
  if (!at) return null;
  await sleep(150);
  await w.page.click(at[0], at[1]);
  await sleep(900);
  return at[2];
};

const DOES = {
  async say(w, { say }, space) {
    const { page, d } = w, from = Date.now(), before = await d.ask(`/spaces/${space}/page`);
    const at = await page.at(BOX);
    await page.click(...at);
    await page.type(say);
    await page.key("Enter");
    await sleep(600);
    await w.shot("says");
    await w.until(async () => !(await page.eval(`!!document.querySelector('.lm-onpage [data-what="reads"]')`)), "her answer", 6 * 60_000);
    await sleep(700);
    const answer = await page.eval(`document.querySelector(".lm-onpage")?.innerText.replace(/\\s+/g, " ") ?? ""`), took = Math.round((Date.now() - from) / 1000);
    await w.shot("answer", true);
    await quiet(w);
    await sleep(1200);
    const after = await d.ask(`/spaces/${space}/page`);
    w.tell("says", { say, answer, seconds: took, page: after.version?.n !== before.version?.n ? { from: before.version?.n, to: after.version?.n, after: Math.round((Date.now() - from) / 1000) } : undefined, box: await page.eval(`document.querySelector(${JSON.stringify(BOX)}).value`), hash: await page.eval("location.hash") });
    if (after.version?.n !== before.version?.n) await w.shot("changed", true);
  },
  async note(w, { note }) {
    if (!(await pressOn(w, "#p-text"))) if (!(await w.inside(`!!document.querySelector("#p-text")`))) return w.tell("NO LINE TO WRITE IN");
    await w.page.type(note);
    await w.page.key("Enter");
    await sleep(1500);
    await w.shot("noted");
    await sleep(3000);
    await quiet(w);
    w.tell("notes", { note, said: await w.page.eval(`document.querySelector(".lm-onpage, .lm-own__said:not([hidden])")?.innerText ?? ""`) });
  },
  async press(w, { press }) {
    for (const what of press) {
      const pressed = await pressOn(w, what);
      w.tell(pressed === null ? "NOT FOUND" : "presses", { what, pressed });
      if (pressed === null) break;
    }
    await sleep(600);
    await w.shot("pressed");
    await sleep(3000);
    await quiet(w);
    await w.shot("pressed-later");
  },
  async type(w, { type, enter }) {
    await w.page.type(type);
    if (enter !== false) await w.page.key("Enter");
    await sleep(900);
  },
  async tick(w, act) {
    const opened = await pressOn(w, act.tick);
    if (opened === null) return w.tell("CANNOT FIND IT", act);
    const pressed = await pressOn(w, `/${act.as}/`);
    w.tell(pressed === null ? "CANNOT TICK IT" : "ticks", { ...act, opened, pressed });
    await w.shot("ticked");
    await sleep(3000);
    await quiet(w);
    await w.shot("ticked-later");
  },
  async take(w, { take }) {
    const at = await w.page.eval(`(() => { const e = [...document.querySelectorAll(".lm-onpage button")].find((b) => new RegExp(${JSON.stringify(take)}, "i").test(b.innerText)); const r = e?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2, e.innerText]; })()`);
    if (!at) return w.tell("SHE OFFERS NO SUCH THING", { take });
    await w.page.click(at[0], at[1]);
    await sleep(1500);
    await quiet(w);
    w.tell("takes", { take: at[2], said: await w.page.eval(`document.querySelector(".lm-onpage")?.innerText ?? ""`) });
    await w.shot("taken");
  },
  async settle(w, { settle }) {
    const { page } = w;
    const open_ = await page.named("question");
    if (!open_) return w.tell("nothing is asked");
    await page.click(...open_);
    await sleep(800);
    for (let i = 0; i < 12; i++) {
      const card = await page.eval(`document.querySelector(".lm-fi-card")?.innerText ?? ""`);
      if (!card) break;
      await w.shot("asked-after");
      const k = settle.find((s) => new RegExp(s.hear, "i").test(card));
      if (!k) {
        const later = await page.named("Later");
        w.tell("is asked after the signature, knows nothing of it", { card: card.replace(/\s+/g, " ") });
        if (!later) break;
        await page.click(...later);
        await sleep(500);
        if (i > settle.length + 4) break;
        continue;
      }
      if (k.value !== undefined) {
        await page.eval(`document.querySelector(".lm-fi-card input")?.focus()`);
        await page.type(String(k.value));
        await page.key("Enter");
      } else await page.eval(`document.querySelectorAll(".lm-fi-card .lm-fi-acts button")[${k.yes ? 0 : 1}].click()`);
      w.tell("is asked after the signature", { card: card.replace(/\s+/g, " "), says: k.value ?? (k.yes ? "yes" : "no") });
      await sleep(1500);
    }
    await page.key("Escape");
    await sleep(500);
  },
  async undo(w) {
    const at = (await w.page.at(".lm-own__said button")) ?? (await w.page.at(".lm-onpage .lm-link"));
    if (!at) return w.tell("NO UNDO IN SIGHT");
    await w.page.click(...at);
    await sleep(1500);
    await w.shot("undone");
  },
  async look() {},
};

async function lives(w, day) {
  const { page, d } = w, { space } = JSON.parse(readFileSync(join(AT, "space.json"), "utf8"));
  await page.send("Page.navigate", { url: windowUrl(d, "#home") });
  await page.until(`document.querySelector(".lm-dock")`, 60_000);
  await page.settle();
  await sleep(2000);
  await w.shot("home");
  await page.eval(`location.hash = "#p/${space}/use"`);
  await page.until(`document.querySelector('.lm-page[data-state="open"], .lm-plain')`, 60_000);
  await sleep(2500);
  await w.shot("opened", true);
  for (const act of opt.look ? [] : (person.days[day] ?? [])) {
    const name = Object.keys(act).find((k) => k in DOES);
    if (!name) throw new Error(`nobody knows how to: ${JSON.stringify(act)}`);
    if (act.why) w.tell(`(${act.why})`);
    try {
      await DOES[name](w, act, space);
    } catch (e) {
      w.tell("IT DID NOT GO", { act, why: e.message });
      await w.shot("did-not-go");
    }
  }
  await quiet(w);
  // home of the page again, as it is left
  await page.eval(`location.hash = "#projects"`);
  await sleep(800);
  await page.eval(`location.hash = "#p/${space}/use"`);
  await page.until(`document.querySelector('.lm-page[data-state="open"], .lm-plain')`, 60_000).catch(() => null);
  await sleep(2000);
  await w.shot("left", true);
  const view = await d.ask(`/spaces/${space}/page`);
  writeFileSync(join(AT, `day-${day}`, "view.json"), JSON.stringify(view, null, 1));
  writeFileSync(join(AT, `day-${day}`, "changes.json"), JSON.stringify(await d.ask(`/spaces/${space}/page/changes`), null, 1));
}

/** The folder as it is before a day, and back to it when the day is walked again. */
const lasts = (day) => join(AT, `before-${day}`);

async function main() {
  const dist = built(), days = opt.days.split(",").map(Number);
  if (days[0] === 0) for (const old of [DATA, CALLS]) rmSync(old, { recursive: true, force: true });
  else if (existsSync(lasts(days[0]))) {
    rmSync(DATA, { recursive: true, force: true });
    cpSync(lasts(days[0]), DATA, { recursive: true });
  }
  let door = null;
  const window_ = await serve(dist, PORT, { get url() { return door.url; }, get token() { return door.token; } });
  const browser = await startBrowser(join(AT, "browser"));
  for (const day of days) {
    if (day) {
      rmSync(lasts(day), { recursive: true, force: true });
      cpSync(DATA, lasts(day), { recursive: true });
    }
    console.log(`day ${day}, ${dayOf(day)}`);
    const d = (door = await service(day));
    if (day === 0 || opt.look) await d.ask("/settings/look", { palette: opt.theme });
    if (day === 0 && person.locale) await d.ask("/settings/locale", { locale: person.locale });
    const w = await open(browser, d, day);
    try {
      await (day ? lives(w, day) : begins(w));
    } catch (e) {
      await w.shot("broke").catch(() => null);
      throw e;
    } finally {
      mkdirSync(join(AT, `day-${day}`), { recursive: true });
      writeFileSync(join(AT, `day-${day}`, "did.json"), JSON.stringify({ day, date: dayOf(day), did: w.did, wrong: w.wrong }, null, 1));
      if (w.wrong.length) console.log(`  the window said: ${[...new Set(w.wrong)].join(" | ").slice(0, 600)}`);
      const mind = await w.page.eval(`JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith("athena."))))`).catch(() => null);
      if (mind) writeFileSync(MIND, mind);
      await w.page.close().catch(() => null);
      await d.end();
    }
  }
  window_.close();
  await closeBrowser(browser);
}

main().then(
  () => (endAll(), process.exit(0)),
  (e) => (console.error(e), endAll(), process.exit(1)),
);
