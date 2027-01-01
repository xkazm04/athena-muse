// Does the first meeting still look exactly as it did? Every step of it, by night, dusk and day, at two sizes, kept
// as pictures and later compared point by point. Time and chance are the script's own, so the same code gives the
// same picture; nothing outside the page is asked (apps/desktop/bench/meeting-same.tsx).
//
//   node scripts/meeting_same.mjs keep    <folder>        before a change
//   node scripts/meeting_same.mjs compare <folder>        after it: exit 1 and the names when a point has moved
//   ... --only night,1280x720,candour                     some of them: lights, sizes, steps, en or ar
//   ... --letters largest                             the text size (standard, large, largest)
//   ... --sign letter                                     which way to sign (button, letter, join; page/sign/registry.ts)
//   ... --port 1530                                       the dev server's port; a free one when it is left out
//   ... --out <folder>                                    where `compare` writes the pictures that differ

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { inflateSync } from "node:zlib";
import { ROOT, cleanEnv, endAll, endTree, freePort, sleep, start, startBrowser } from "./stage.mjs";

const LIGHTS = ["night", "dusk", "day"];
const SIZES = ["1440x900", "1280x720"];
/** One picture of the page's time, in ms. */
const TICK = 1000 / 60;
/** The same page twice differs by this much, of 255, in a few points of a window: the card mixes them. */
const NOISE = 1;
/** So often a step that differs is played once more. */
const AGAIN = 4;

// ---- time and chance, in the page ------------------------------------------------------------------

/** Put into the page before anything of it runs. `__pass(ms)` lets time go by: what is due happens, what is on its way
 *  from the disk is waited for, and what moves by a stylesheet stands where it has to at that moment. */
export const CLOCK = `(() => {
  const real = { set: window.setTimeout.bind(window), frame: window.requestAnimationFrame.bind(window) };
  const BEGAN = Date.UTC(2026, 11, 28, 17, 0, 0);
  let now = 0, ids = 1, pending = 0, seed = 7;
  let due = new Map(), frames = new Map();
  performance.now = () => now;
  const D = Date;
  window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(BEGAN + now); } static now() { return BEGAN + now; } };
  Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.setTimeout = (f, ms = 0, ...a) => (due.set(ids, { at: now + Math.max(0, +ms || 0), f: () => f(...a), n: ids }), ids++);
  window.setInterval = (f, ms = 0, ...a) => { const id = ids++, every = Math.max(4, +ms || 0); const next = () => due.set(id, { at: now + every, f: () => { next(); f(...a); }, n: id }); next(); return id; };
  window.clearTimeout = window.clearInterval = (id) => void due.delete(id);
  window.requestAnimationFrame = (f) => (frames.set(ids, f), ids++);
  window.cancelAnimationFrame = (id) => void frames.delete(id);
  window.requestIdleCallback = (f) => window.setTimeout(() => f({ didTimeout: false, timeRemaining: () => 50 }), 1);
  window.cancelIdleCallback = window.clearTimeout;
  // no sound card and no microphone: her words are written
  window.AudioContext = class { constructor() { throw new Error("none here"); } };
  const wait = (p) => { pending++; const end = () => void pending--; p.then(end, end); return p; };
  const fetched = window.fetch.bind(window);
  window.fetch = (...a) => wait(fetched(...a));
  for (const name of ["arrayBuffer", "blob", "json", "text"]) { const was = Response.prototype[name]; Response.prototype[name] = function () { return wait(was.call(this)); }; }
  const bitmap = window.createImageBitmap.bind(window);
  window.createImageBitmap = (...a) => wait(bitmap(...a));
  for (const name of ["append", "appendChild"]) for (const T of [Element, Node]) {
    const was = Object.hasOwn(T.prototype, name) && T.prototype[name];
    if (was) T.prototype[name] = function (...a) { for (const e of a) if (e instanceof HTMLScriptElement && e.src) wait(new Promise((r) => { e.addEventListener("load", r); e.addEventListener("error", r); })); return was.apply(this, a); };
  }
  // her films come back from a worker, one answer for each question
  const W = window.Worker;
  window.Worker = class extends W { constructor(at, how) { super(at, how); this.asks = String(at).includes("unpack"); if (this.asks) this.addEventListener("message", () => void pending--); } postMessage(...a) { if (this.asks) pending++; return super.postMessage(...a); } };
  // the caret comes and goes by a clock of the browser's
  document.addEventListener("DOMContentLoaded", () => { const s = new CSSStyleSheet(); s.replaceSync("* { caret-color: transparent !important }"); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; });
  // the kit asks a card that compiles beside the page again and again, by a clock that stands
  const ext = WebGL2RenderingContext.prototype.getExtension;
  WebGL2RenderingContext.prototype.getExtension = function (name) { return name === "KHR_parallel_shader_compile" ? null : ext.call(this, name); };
  const channel = new MessageChannel(), turns = [];
  channel.port1.onmessage = () => turns.shift()?.();
  const turn = () => new Promise((r) => { turns.push(r); channel.port2.postMessage(0); });
  const quiet = async () => { for (let i = 0; i < 3 || pending; i++) { if (pending) await new Promise((r) => real.set(r, 1)); await turn(); } };
  const began = new WeakMap();
  const styles = () => {
    for (const a of document.getAnimations()) {
      if (a.playState === "finished") continue;
      if (!began.has(a)) { began.set(a, now); a.pause(); }
      const t = now - began.get(a), end = a.effect?.getComputedTiming().endTime ?? 0;
      if (t >= end) a.finish(); else a.currentTime = t;
    }
  };
  window.__quiet = quiet;
  // the browser reports a resting hand again whenever something changes under it, at a moment of its own choosing
  window.__hand = 0;
  for (const type of ["pointermove", "mousemove", "pointerover", "mouseover", "pointerout", "mouseout", "pointerenter", "mouseenter", "pointerleave", "mouseleave"])
    window.addEventListener(type, (e) => { if (!window.__hand) e.stopImmediatePropagation(); }, true);
  const drawn = async (n) => { while (n--) await new Promise(real.frame); };
  // a hand arrives with a picture of the screen, not with the page's time
  window.__felt = async () => { await drawn(2); await quiet(); };
  // what was drawn while it moved is drawn once more where it stands: a letter keeps the smoothing of its way otherwise
  window.__still = async () => {
    await quiet();
    const root = document.querySelector("#root");
    root.style.contentVisibility = "hidden";
    await drawn(2);
    root.style.contentVisibility = "";
    await drawn(3);
  };
  window.__pass = async (ms, until) => {
    const seen = until && new Function("return " + until);
    for (const end = now + ms; now < end - 0.01; ) {
      now += ${TICK};
      styles();
      for (;;) {
        const next = [...due].filter(([, x]) => x.at <= now).sort((a, b) => a[1].at - b[1].at || a[1].n - b[1].n)[0];
        if (!next) break;
        due.delete(next[0]);
        next[1].f();
        await turn();
      }
      const mine = frames; frames = new Map();
      for (const f of mine.values()) f(now);
      await quiet();
      if (seen && seen()) { styles(); return true; }
    }
    styles();
    return !seen;
  };
})();`;

// ---- pictures ----------------------------------------------------------------------------------------

/** The points of a PNG as the browser writes it: 8 bits a channel, 3 or 4 channels, not interlaced. */
export function pointsOf(png) {
  let at = 8;
  let head = null;
  const parts = [];
  while (at < png.length) {
    const size = png.readUInt32BE(at);
    const kind = png.toString("latin1", at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + size);
    if (kind === "IHDR") head = { w: body.readUInt32BE(0), h: body.readUInt32BE(4), n: body[9] === 6 ? 4 : 3 };
    if (kind === "IDAT") parts.push(body);
    at += size + 12;
  }
  const { w, h, n } = head;
  const raw = inflateSync(Buffer.concat(parts));
  const line = w * n;
  const out = Buffer.alloc(line * h);
  for (let y = 0; y < h; y++) {
    const way = raw[y * (line + 1)];
    for (let i = 0; i < line; i++) {
      const a = i >= n ? out[y * line + i - n] : 0;
      const b = y ? out[(y - 1) * line + i] : 0;
      const c = y && i >= n ? out[(y - 1) * line + i - n] : 0;
      let add = 0;
      if (way === 1) add = a;
      else if (way === 2) add = b;
      else if (way === 3) add = (a + b) >> 1;
      else if (way === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * line + i] = raw[y * (line + 1) + 1 + i] + add;
    }
  }
  return { w, h, n, out };
}

/** How many points differ, by how much at most, and where. Null: none. */
export function differ(a, b) {
  if (a.equals(b)) return null;
  const [x, y] = [pointsOf(a), pointsOf(b)];
  if (x.w !== y.w || x.h !== y.h || x.n !== y.n) return { points: Infinity, most: 255, box: "another size" };
  let [points, most, l, t, r, d] = [0, 0, x.w, x.h, 0, 0];
  for (let i = 0; i < x.w * x.h; i++) {
    let far = 0;
    for (let k = 0; k < x.n; k++) far = Math.max(far, Math.abs(x.out[i * x.n + k] - y.out[i * x.n + k]));
    if (!far) continue;
    points++;
    most = Math.max(most, far);
    const [px, py] = [i % x.w, Math.floor(i / x.w)];
    [l, t, r, d] = [Math.min(l, px), Math.min(t, py), Math.max(r, px), Math.max(d, py)];
  }
  return points ? { points, most, box: `${l},${t} to ${r},${d}` } : null;
}

// ---- the meeting, step by step --------------------------------------------------------------------------

const ASKS = `document.querySelector(".lm-mt-foot[data-on]") && (!document.querySelector(".lm-mt-deck") || document.querySelector(".lm-mt-deck[data-hang='down']"))`;
const DECK = (kind) => `document.querySelector(".lm-mt-deck[data-deck='${kind}'][data-hang='down']")`;

/** What is done at a step, and the pictures that are taken there. Every one begins where the meeting is taken up again. */
const STEPS = {
  async ears(p) {
    await p.pass(2500);
    await p.take("asleep");
    await p.key("Enter");
    await p.pass(1500);
    await p.take("begins");
    await p.until(ASKS, 40_000);
    await p.pass(2500);
    await p.take("asks");
  },
  async name(p) {
    await p.begin();
    await p.type("Tomas");
    await p.pass(900);
    await p.take("written");
  },
  async engine(p) {
    await p.begin();
    await p.click("[data-card='claude'] .lm-mt-go");
    await p.pass(4000);
    await p.take("one");
    await p.click("[data-card='muse'] .lm-mt-link");
    await p.pass(5000);
    await p.take("key");
    // the first key is refused here, the second one works (apps/desktop/bench/meeting-same.tsx)
    for (const said of ["refused", "two"]) {
      await p.click("#lm-mt-key");
      await p.type("not-a-key");
      await p.key("Enter");
      await p.pass(4000);
      await p.take(said);
    }
    await p.click("[data-card='chatgpt'] .lm-mt-go");
    await p.pass(4000);
    await p.take("three");
  },
  async sign(p) {
    await p.begin();
    await p.click(".lm-mt-sign__under .lm-mt-link");
    await p.pass(700);
    await p.take("whole");
    await p.click(".lm-mt-paper__head button");
    await p.pass(700);
    await p.hold("Enter", 1600, [620, () => p.take("held")]);
    await p.pass(700);
    await p.take("signed");
    await p.pass(5000);
    await p.take("opens");
    await p.until(ASKS, 40_000);
    await p.pass(1500);
    await p.take("thinks");
  },
  async draw(p) {
    await p.begin();
    await p.click("[data-card='chatgpt'] .lm-mt-go");
    await p.pass(4000);
    await p.take("plan");
    await p.click("[data-card='leonardo'] .lm-mt-go");
    await p.pass(4000);
    for (const said of ["refused", "both"]) {
      await p.click("#lm-mt-key");
      await p.type("not-a-key");
      await p.key("Enter");
      await p.pass(4000);
      await p.take(said);
    }
    await p.click("[data-card='self']");
    await p.pass(9000);
    await p.take("draws");
    await p.until("document.querySelector('.lm-mt-portrait[data-here]')", 40_000);
    await p.until(ASKS, 40_000);
    await p.pass(3000);
    await p.take("drawn");
  },
  async pace(p) {
    await p.begin();
  },
  async voice(p) {
    await p.begin();
    await p.click("[data-card] .lm-mt-voice__hear");
    await p.pass(900);
    await p.take("heard");
  },
  async light(p) {
    await p.begin();
  },
  async form(p) {
    await p.begin();
  },
  async manner(p) {
    await p.begin();
    await p.key("ArrowRight");
    await p.pass(1200);
    await p.take("moved");
  },
  async candour(p) {
    await p.begin();
    await p.key("Tab");
    await p.over(".lm-mt-card:nth-child(1)");
    await p.pass(1400);
    await p.take("told");
    await p.say("hmm, the blue one");
    await p.pass(500);
    await p.take("said");
    await p.pass(4000);
    await p.key("Escape");
    await p.key("b");
    // until every label has cooled into its colour
    await p.pass(5000);
    await p.take("blueprint");
  },
  async hear(p) {
    await p.begin();
  },
  async summary(p) {
    await p.wakes();
    await p.pass(9000);
    await p.take("sums");
    await p.pass(9000);
    await p.take("goes-on");
  },
  async next(p) {
    await p.wakes();
    await p.pass(6000);
    await p.take("ends");
  },
};

/** A page of its own storage, with the clock in it before anything else. */
async function open(browser, url, [width, height]) {
  const { browserContextId } = await browser.send("Target.createBrowserContext");
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId, width, height });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const said = [];
  const off = browser.on((m) => {
    // she is missing on every picture then, and the page goes on without her
    if (m.sessionId === sessionId && m.method === "Runtime.consoleAPICalled" && /the stage|left/.test(m.params.args[0]?.value ?? "")) said.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
    if (m.sessionId === sessionId && m.method === "Runtime.exceptionThrown") said.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  });
  for (const d of ["Page", "Runtime"]) await send(`${d}.enable`);
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  // what moves by a stylesheet stands still until the page's own time moves it
  await send("Animation.enable");
  await send("Animation.setPlaybackRate", { playbackRate: 0 });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: CLOCK });
  await send("Page.navigate", { url });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  for (let i = 0; !(await evaluate(`!!window.__pass && !!document.querySelector("#root > *")`).catch(() => false)); i++) {
    if (i > 800) throw new Error(`the page never came: ${said.join("\n") || (await evaluate("document.readyState + ' ' + location.href + ' ' + document.body?.innerHTML.slice(0, 200)").catch(String))}`);
    await sleep(25);
  }
  await evaluate("document.fonts.ready.then(() => __quiet())");
  return {
    send,
    evaluate,
    said,
    async close() {
      off();
      await browser.send("Target.disposeBrowserContext", { browserContextId });
    },
  };
}

function handsOn(page, take) {
  const KEYS = { Enter: [13, "\r"], Tab: [9, ""], Escape: [27, ""], ArrowRight: [39, ""], b: [66, "b"] };
  const press = async (type, key) => {
    await page.send("Input.dispatchKeyEvent", { type, key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: KEYS[key][0], ...(type === "keyDown" && KEYS[key][1] ? { text: KEYS[key][1] } : {}) });
    await page.evaluate("__felt()");
  };
  const middle = (at) => page.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(at)}); if (!e) throw new Error("nothing at " + ${JSON.stringify(at)}); const b = e.getBoundingClientRect(); return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; })()`);
  const mouse = async (type, [x, y], more = {}) => {
    await page.evaluate("void (window.__hand = 1)");
    await page.send("Input.dispatchMouseEvent", { type, x, y, ...more });
    await page.evaluate("__felt().then(() => void (window.__hand = 0))");
  };
  const p = {
    take,
    pass: (ms) => page.evaluate(`__pass(${ms})`),
    async until(what, ms) {
      if (!(await page.evaluate(`__pass(${ms}, ${JSON.stringify(`!!(${what})`)})`))) throw new Error(`never came: ${what}`);
    },
    async key(key) {
      await press("keyDown", key);
      await press("keyUp", key);
      await p.pass(40);
    },
    /** `then`: what is done after so long, while it is held. */
    async hold(key, ms, [at, then] = [0, () => {}]) {
      await press("keyDown", key);
      await p.pass(at);
      await then();
      await p.pass(ms - at);
      await press("keyUp", key);
    },
    async type(text) {
      for (const c of text) {
        await page.send("Input.insertText", { text: c });
        await p.pass(120);
      }
    },
    async say(text) {
      await page.evaluate(`document.querySelector("[data-field=say]").focus()`);
      await page.send("Input.insertText", { text });
      await p.key("Enter");
    },
    async over(at) {
      const to = await middle(at);
      await mouse("mouseMoved", [to[0] - 6, to[1] - 6]);
      await p.pass(40);
      await mouse("mouseMoved", to);
      await p.pass(40);
    },
    async click(at) {
      await p.over(at);
      const to = await middle(at);
      await mouse("mousePressed", to, { button: "left", buttons: 1, clickCount: 1 });
      await mouse("mouseReleased", to, { button: "left", clickCount: 1 });
      await p.pass(40);
    },
    async wakes() {
      await p.pass(1500);
      await p.key("Enter");
    },
    /** From the first picture to the question of this step. */
    async begin() {
      await p.wakes();
      await p.until(ASKS, 60_000);
      await p.pass(3500);
      await p.take("asks");
    },
  };
  return p;
}

async function main() {
  const { values: v, positionals: [what, folder] } = parseArgs({ allowPositionals: true, options: { only: { type: "string" }, port: { type: "string" }, out: { type: "string" }, letters: { type: "string", default: "standard" }, sign: { type: "string", default: "button" }, pages: { type: "string", default: "3" } } });
  if (!["keep", "compare"].includes(what) || !folder) throw new Error("keep <folder> or compare <folder>");
  const only = v.only?.split(",") ?? [];
  const some = (all) => (all.some((x) => only.includes(x)) ? all.filter((x) => only.includes(x)) : all);
  const jobs = [];
  for (const size of some(SIZES)) for (const light of some(LIGHTS)) for (const step of some(Object.keys(STEPS))) if (!only.includes("ar")) jobs.push({ size, light, step, locale: "en" });
  // and once from right to left
  if (!only.length || only.includes("ar")) for (const step of some(Object.keys(STEPS))) jobs.push({ size: SIZES[1], light: some(LIGHTS)[0], step, locale: "ar" });
  const base = resolve(folder);
  const out = v.out ? resolve(v.out) : join(base, "differs");
  mkdirSync(base, { recursive: true });
  const port = v.port ? Number(v.port) : await freePort();
  const profile = mkdtempSync(join(tmpdir(), "athena-same-"));
  const vite = start(process.execPath, [join(ROOT, "apps/desktop/node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort"], { cwd: join(ROOT, "apps/desktop"), env: cleanEnv() });
  let browser;
  let [taken, wrong, noisy] = [0, 0, 0];
  const twice = [];
  const began = Date.now();
  try {
    for (let i = 0; !(await fetch(`http://localhost:${port}/bench/meeting-same.html`).then((r) => r.ok, () => false)); i++) {
      if (vite.exitCode !== null || i > 600) throw new Error("the dev server did not start");
      await sleep(100);
    }
    // words and cards are drawn by the processor: a graphics card smooths an edge differently from one time to the next
    browser = await startBrowser(profile, { flags: ["--disable-gpu-rasterization", "--disable-partial-raster", "--num-raster-threads=1", "--default-tile-width=2048", "--default-tile-height=2048", "--max-untiled-layer-width=2048", "--max-untiled-layer-height=2048"] });
    const one = async (job, again = 0) => {
      const { size, light, step, locale } = job;
      const changed = [];
      const page = await open(browser, `http://localhost:${port}/bench/meeting-same.html?at=${step}&light=${light}&locale=${locale}&letters=${v.letters}&sign=${v.sign}`, size.split("x").map(Number)).catch((e) => e);
      if (page instanceof Error) {
        if (again < AGAIN) return one(job, again + 1);
        wrong++;
        return console.log(`BROKEN ${size} ${light} ${locale} ${step}: ${page.message}`);
      }
      const take = async (name) => {
        await page.evaluate("__still()");
        const { data } = await page.send("Page.captureScreenshot", { format: "png" });
        const picture = Buffer.from(data, "base64");
        const file = `${size}-${light}-${locale}-${step}-${name}.png`;
        taken++;
        if (what === "keep") return writeFileSync(join(base, file), picture);
        const old = join(base, file);
        const d = existsSync(old) ? differ(readFileSync(old), picture) : { points: "all", most: "-", box: "it was never kept" };
        if (d && d.most > NOISE) changed.push({ file, picture, ...d });
        else if (d) noisy++;
      };
      try {
        await STEPS[step](handsOn(page, take));
      } catch (e) {
        if (again < AGAIN) {
          await page.close();
          return one(job, again + 1);
        }
        wrong++;
        console.log(`BROKEN ${size} ${light} ${locale} ${step}: ${e.message.split("\n")[0]}`);
        await take("broken");
      }
      for (const text of page.said) console.log(`ERROR ${size} ${light} ${locale} ${step}: ${text.split("\n")[0]}`);
      wrong += page.said.length;
      await page.close();
      // a real change is there every time
      if (changed.length && again < AGAIN) return one(job, again + 1);
      for (const { file, picture, points, most, box } of changed) {
        wrong++;
        mkdirSync(out, { recursive: true });
        writeFileSync(join(out, file), picture);
        console.log(`CHANGED ${file}: ${points} points, by at most ${most} of 255, in ${box}`);
      }
      if (again && !changed.length) twice.push(`${size} ${light} ${locale} ${step}`);
    };
    // the first one alone: the dev server puts the modules together for it
    await one(jobs.shift());
    await Promise.all(Array.from({ length: Number(v.pages) }, async () => {
      for (let job; (job = jobs.shift()); ) await one(job);
    }));
  } finally {
    if (browser?.pid) endTree(browser.pid);
    endAll();
    await sleep(500);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // the browser lets go of its files a moment later
    }
  }
  console.log(`${taken} pictures in ${Math.round((Date.now() - began) / 1000)} s, ${what === "keep" ? `kept, ${wrong} faults` : wrong ? `${wrong} changed or broken` : `all the same${noisy ? ` (${noisy} with points that are 1 of 255 off, the graphics card's own noise)` : ", point by point"}`}`);
  if (twice.length) console.log(`the same only when it was looked at again: ${twice.join(", ")}`);
  return wrong ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
