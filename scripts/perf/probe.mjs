// Measures the built app without the Tauri shell: the seeded showcase (ADR 0098) behind the real daemon, the
// production build of the window in a headless Edge or Chrome, driven over the DevTools protocol with nothing
// to install. It is what `/lens-scan`'s performance lens runs (`.claude/lens-scan/config.md`, "Probes").
//
//   node scripts/perf/probe.mjs                     every part; a table, and the raw readings in runs/perf/
//   node scripts/perf/probe.mjs --only boot,idle    some of them: boot, her, idle, routes, soak, daemon
//   node scripts/perf/probe.mjs --dist DIR          a build already made (else one is made in a temporary folder)
//   node scripts/perf/probe.mjs --css FILE          a sheet added to every page: what a rule costs, before writing it
//   node scripts/perf/probe.mjs --only idle --places home,use-relay --seconds 15
//   node scripts/perf/probe.mjs --only idle --away  the same with the person in another window
//   node scripts/perf/probe.mjs --lens FEATURE:METRIC   one JSON line {metric, feature, samples} for the lens
//   node scripts/perf/probe.mjs --rows              the Running cost lens's rows, as `/lens-scan` reads them
//
// Everything it starts is on ports of its own and in a temporary folder, and is ended with it: the person's
// app, data and browser are never touched. No model key reaches the daemon and the engine is the scripted
// one, so a run costs nothing. The readings are this computer's, taken headless: compare two runs made here,
// side by side, and never with another machine's. CPU is a share of ONE core.

import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { cpus, tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ENGINE_ENV } from "../../apps/desktop/scripts/app.mjs";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const WIN = process.platform === "win32";
const PARTS = ["boot", "her", "idle", "routes", "soak", "daemon"];
const PORTS = { daemon: 8890, window: 4199 };
const arg = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? null : (process.argv[at + 1] ?? "");
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// ---- numbers ---------------------------------------------------------------------------------------

/** Nearest-rank percentile, as the lens computes it. */
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}
const median = (values) => percentile(values, 50);
const r1 = (n) => (n === null ? null : Math.round(n * 10) / 10);
const mb = (bytes) => r1(bytes / 1024 / 1024);

// ---- what is started, and ended --------------------------------------------------------------------

const children = [];
function start(command, args, options) {
  const child = spawn(command, args, { windowsHide: true, ...options });
  children.push(child);
  return child;
}
/** Ends a process this run started, and everything under it. */
function endTree(pid) {
  if (WIN) spawnSync("taskkill", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore" });
  else process.kill(pid, "SIGTERM");
}
function endAll() {
  for (const child of children.splice(0)) if (child.exitCode === null) endTree(child.pid);
}

/** The environment without the person's keys, engine choices and addresses, on the scripted engine. */
function cleanEnv() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !ENGINE_ENV.includes(k.toUpperCase())));
  return { ...env, ATHENA_ENGINE: "scripted" };
}

const python = () => join(ROOT, ".venv", ...(WIN ? ["Scripts", "python.exe"] : ["bin", "python"]));

/** Until the daemon answers: it says its address a moment before it takes a connection. */
async function answers(url, token) {
  for (let i = 0; i < 400; i++) {
    if (await fetch(`${url}/health`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.arrayBuffer(), () => null)) return;
    await sleep(10);
  }
  throw new Error(`the daemon never answered at ${url}`);
}

async function startDaemon(data) {
  const origin = `http://localhost:${PORTS.window}`;
  const child = start(python(), ["scripts/showcase_fixture.py", data, "--serve", String(PORTS.daemon), "--origin", origin], {
    cwd: ROOT,
    env: { ...cleanEnv(), PYTHONUNBUFFERED: "1" },
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  for (let i = 0; i < 1200; i++) {
    if (child.exitCode !== null) throw new Error(`the daemon did not start:\n${out}`);
    if (/listening on/.test(out)) break;
    await sleep(100);
  }
  const address = /open (http\S+)/.exec(out)?.[1];
  if (!address) throw new Error(`the daemon gave no address:\n${out}`);
  const url = new URL(address);
  const projects = JSON.parse(/^\{"projects".*$/m.exec(out)[0]).projects;
  const { pid } = JSON.parse(readFileSync(join(data, "daemon.json"), "utf8"));
  const d = { url: url.searchParams.get("daemon"), token: url.searchParams.get("token"), projects, pid, origin };
  await answers(d.url, d.token);
  return d;
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
function serve(dist) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = join(dist, path === "/" ? "index.html" : path);
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  return new Promise((done, failed) => server.once("error", failed).listen(PORTS.window, "localhost", () => done(server)));
}

function browserPath() {
  if (process.env.ATHENA_PERF_BROWSER) return process.env.ATHENA_PERF_BROWSER;
  const roots = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const names = ["Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"];
  const found = [
    ...names.flatMap((n) => roots.map((r) => join(r, n))),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((p) => existsSync(p));
  if (!found) throw new Error("no Edge or Chrome found: name one in ATHENA_PERF_BROWSER");
  return found;
}

// ---- the DevTools protocol -------------------------------------------------------------------------

class Cdp {
  #id = 0;
  #waiting = new Map();
  #hear = new Set();
  constructor(ws) {
    this.ws = ws;
    ws.addEventListener("message", (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id) {
        const [done, failed] = this.#waiting.get(msg.id) ?? [];
        this.#waiting.delete(msg.id);
        if (msg.error) failed?.(new Error(`${msg.error.message}`));
        else done?.(msg.result);
      } else for (const f of this.#hear) f(msg);
    });
  }
  static open(url) {
    return new Promise((done, failed) => {
      const ws = new WebSocket(url);
      ws.addEventListener("open", () => done(new Cdp(ws)));
      ws.addEventListener("error", () => failed(new Error("the browser did not answer")));
    });
  }
  send(method, params = {}, sessionId = undefined) {
    const id = ++this.#id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((done, failed) => this.#waiting.set(id, [done, failed]));
  }
  on(f) {
    this.#hear.add(f);
    return () => this.#hear.delete(f);
  }
}

async function startBrowser(profile) {
  const child = start(browserPath(), [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--window-size=1440,900",
    "about:blank",
  ]);
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  for (let i = 0; i < 300; i++) {
    const at = /DevTools listening on (ws:\S+)/.exec(err)?.[1];
    if (at) {
      const cdp = await Cdp.open(at);
      const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
      cdp.pid = processInfo.find((p) => p.type === "browser")?.id;
      return cdp;
    }
    await sleep(100);
  }
  throw new Error("the browser did not start");
}

/** Counted in the page from its first script: long tasks, layout shifts, frames asked for, fetches. */
const WATCH = `(() => {
  const p = (window.__perf = { long: [], raf: 0, shift: 0, paints: [] });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => p.long.push([e.startTime, e.duration]))).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (p.shift += e.value))).observe({ type: "layout-shift", buffered: true });
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => (p.raf++, raf(f));
  try { localStorage.setItem("athena.firstRun.skipped", "1"); } catch {}
})();`;

/** `--away`: the page is told another window has the keyboard. A headless page always believes it has it. */
const AWAY = process.argv.includes("--away") ? "Document.prototype.hasFocus = () => false;" : "";

class Page {
  static async open(browser, css) {
    const { browserContextId } = await browser.send("Target.createBrowserContext");
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId, width: 1440, height: 900 });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new Page();
    Object.assign(page, { browser, browserContextId, sessionId, requests: [] });
    for (const domain of ["Page", "Runtime", "Network", "Performance"]) await page.send(`${domain}.enable`);
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const style = css ? `document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent=${JSON.stringify(css)};document.head.append(s)});` : "";
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: WATCH + AWAY + style });
    page.off = browser.on((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === "Network.requestWillBeSent" && m.params.request.method !== "OPTIONS")
        page.requests.push({ id: m.params.requestId, url: m.params.request.url, method: m.params.request.method, at: m.params.timestamp });
      const r = m.params && page.requests.findLast((x) => x.id === m.params.requestId);
      if (r && m.method === "Network.loadingFinished") Object.assign(r, { bytes: m.params.encodedDataLength, ms: (m.params.timestamp - r.at) * 1000 });
    });
    return page;
  }
  send(method, params) {
    return this.browser.send(method, params, this.sessionId);
  }
  async eval(expression) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  async until(expression, ms = 30_000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await this.eval(`!!(${expression})`).catch(() => false)) return;
      await sleep(25);
    }
    throw new Error(`never became true: ${expression}`);
  }
  /** Nothing asked of the daemon for `quiet` ms, or `cap` ms gone. */
  async settle(quiet = 600, cap = 8000) {
    const end = Date.now() + cap;
    let count = -1;
    let since = Date.now();
    while (Date.now() < end) {
      if (this.requests.length !== count) [count, since] = [this.requests.length, Date.now()];
      else if (Date.now() - since > quiet) return;
      await sleep(50);
    }
  }
  /** The daemon's routes this page called, without the shell's own files. */
  calls(from = 0) {
    return this.requests.slice(from).filter((r) => r.url.includes(`:${PORTS.daemon}`) && !r.url.includes("/events?"));
  }
  async heap() {
    await this.send("HeapProfiler.collectGarbage");
    const { metrics } = await this.send("Performance.getMetrics");
    const of = (name) => metrics.find((m) => m.name === name)?.value ?? 0;
    return { heapMb: mb(of("JSHeapUsedSize")), nodes: of("Nodes"), listeners: of("JSEventListeners") };
  }
  async metrics() {
    const { metrics } = await this.send("Performance.getMetrics");
    return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  }
  async close() {
    this.off();
    await this.browser.send("Target.disposeBrowserContext", { browserContextId: this.browserContextId });
  }
}

// ---- processes -------------------------------------------------------------------------------------

/** CPU seconds used so far by each of the browser's processes. */
const browserCpu = async (browser) => (await browser.send("SystemInfo.getProcessInfo")).processInfo;

/** What processes of `kind` used between two readings: only those alive in both, since a closed page's goes. */
const usedBy = (kind, before, after) =>
  after.filter((p) => p.type === kind).reduce((sum, p) => {
    const was = before.find((b) => b.id === p.id);
    return was ? sum + p.cpuTime - was.cpuTime : sum;
  }, 0);

/** {cpu: seconds, mb: private memory, threads} of one process. */
function processOf(pid) {
  if (WIN) {
    const script = `$p=Get-Process -Id ${Number(pid)}; "$($p.TotalProcessorTime.TotalSeconds.ToString([cultureinfo]::InvariantCulture)) $($p.PrivateMemorySize64) $($p.Threads.Count)"`;
    const [cpu, bytes, threads] = String(spawnSync("powershell.exe", ["-NoProfile", "-Command", script]).stdout).trim().split(" ").map(Number);
    return { cpu, mb: mb(bytes), threads };
  }
  const [cpu, kb] = String(spawnSync("ps", ["-o", "cputimes=,rss=", "-p", String(pid)]).stdout).trim().split(/\s+/).map(Number);
  return { cpu, mb: r1(kb / 1024), threads: null };
}

// ---- the parts -------------------------------------------------------------------------------------

const windowUrl = (d, hash, file = "") => `${d.origin}/${file}?daemon=${encodeURIComponent(d.url)}&token=${d.token}${hash}`;
const SHOWN = `document.querySelector(".lm-bar") && document.querySelector(".lm-panel, .lm-dock")`;

/** Her window (athena.html), in place of the main one. */
const HER = { file: "athena.html", shown: `document.querySelector(".her-app")` };

/** Opened cold, as a first window is: its own storage and cache. Answers what it took. */
async function boot(browser, d, hash, css, { file = "", shown = SHOWN } = {}) {
  const page = await Page.open(browser, css);
  await page.send("Page.navigate", { url: windowUrl(d, hash, file) });
  await page.until(shown);
  const shownMs = await page.eval("performance.now()");
  await page.settle();
  const [long, fcp] = await page.eval(`[window.__perf.long, performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null]`);
  const m = await page.metrics();
  return {
    page,
    reading: {
      shownMs: r1(shownMs),
      fcpMs: r1(fcp),
      blockingMs: r1(long.reduce((sum, [, dur]) => sum + Math.max(0, dur - 50), 0)),
      scriptMs: r1(m.ScriptDuration * 1000),
      layoutMs: r1((m.LayoutDuration + m.RecalcStyleDuration) * 1000),
      calls: page.calls().length,
    },
  };
}

async function coldBoots(browser, d, css, runs, hash, options) {
  const readings = [];
  let first = null;
  for (let i = 0; i < runs; i++) {
    const { page, reading } = await boot(browser, d, hash, css, options);
    readings.push(reading);
    first ??= { ...(await page.heap()), routes: page.calls().map((r) => new URL(r.url)).map((u) => u.pathname + u.search) };
    await page.close();
  }
  return { runs, ...summary(readings), ...first, samples: readings.map((r) => r.shownMs), blocking: readings.map((r) => r.blockingMs) };
}

/** Each figure's median and p95 over the readings. */
function summary(readings) {
  const out = {};
  for (const key of Object.keys(readings[0])) {
    const values = readings.map((r) => r[key]).filter((v) => typeof v === "number");
    out[key] = { p50: r1(median(values)), p95: r1(percentile(values, 95)) };
  }
  return out;
}

/** A page left alone: what the processor still does, in percent of one core, and which animations run. */
async function idle(browser, d, hash, css, seconds, window) {
  const others = new Set((await browserCpu(browser)).map((p) => p.id));
  const { page } = await boot(browser, d, hash, css, window);
  await sleep(4000); // the entrance motion ends, and then whatever else ends by itself (a seal's few calls)
  await page.until(`document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity)`);
  const raf0 = await page.eval("window.__perf.raf");
  const calls0 = page.requests.length;
  const [before, m0, own0] = [await browserCpu(browser), await page.metrics(), processOf(d.pid)];
  const t0 = Date.now();
  await sleep(seconds * 1000);
  const [after, m1] = [await browserCpu(browser), await page.metrics()];
  const wall = (Date.now() - t0) / 1000;
  const own1 = processOf(d.pid);
  const share = (kind) => r1((usedBy(kind, before, after) / wall) * 100);
  const running = await page.eval(`document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity)
    .map((a) => (a.animationName ?? "") + " " + (a.effect.target?.className?.baseVal ?? a.effect.target?.className ?? "")).slice(0, 40)`);
  const blurs = await page.eval(`[...document.querySelectorAll("*")].filter((e) => { const c = getComputedStyle(e); return (c.backdropFilter && c.backdropFilter !== "none") || /blur/.test(c.filter); }).length`);
  // the page's own process: the heaviest one that came with it
  const own = after.filter((p) => p.type === "renderer" && !others.has(p.id)).map((p) => processOf(p.id).mb);
  const reading = {
    away: await page.eval(`document.documentElement.hasAttribute("data-away")`),
    windowMb: own.length ? Math.max(...own) : null,
    rendererPct: share("renderer"),
    gpuPct: share("GPU"),
    daemonPct: r1(((own1.cpu - own0.cpu) / wall) * 100),
    mainThreadMsPerS: r1(((m1.TaskDuration - m0.TaskDuration) * 1000) / wall),
    rafPerS: r1(((await page.eval("window.__perf.raf")) - raf0) / wall),
    callsPerMin: r1(((page.requests.length - calls0) * 60) / wall),
    blurs,
    endless: running,
    ...(await page.heap()),
  };
  await page.close();
  return reading;
}

/** One window walked over its places: each move's time to a quiet page, long tasks and calls. */
async function routes(browser, d, css, passes) {
  const list = placesOf(d);
  const { page } = await boot(browser, d, "#home", css);
  const seen = Object.fromEntries(list.map(([name]) => [name, []]));
  for (let pass = 0; pass < passes; pass++) {
    for (const [name, hash] of list) {
      const from = page.requests.length;
      // The time from the address changing to the second frame painted with the new place on it.
      const ms = await page.eval(`(async () => { const t = performance.now(); window.__perf.long = []; location.hash = ${JSON.stringify(hash)};
        await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(() => d()))); return performance.now() - t; })()`);
      await page.settle(400);
      const long = await page.eval("window.__perf.long.reduce((s, [, d]) => s + Math.max(0, d - 50), 0)");
      const calls = page.calls(from);
      const count = {};
      for (const c of calls) count[`${c.method} ${new URL(c.url).pathname}`] = (count[`${c.method} ${new URL(c.url).pathname}`] ?? 0) + 1;
      seen[name].push({ paintMs: ms, blockingMs: long, calls: calls.length, repeated: Object.values(count).filter((n) => n > 1).reduce((a, n) => a + n - 1, 0), slowestMs: Math.max(0, ...calls.map((c) => c.ms ?? 0)), bytes: calls.reduce((s, c) => s + (c.bytes ?? 0), 0) });
    }
  }
  const out = Object.fromEntries(Object.entries(seen).map(([name, r]) => [name, summary(r)]));
  await page.close();
  return out;
}

/** The same walk many times over: what the window keeps that it should have let go. */
async function soak(browser, d, css, laps) {
  const { page } = await boot(browser, d, "#home", css);
  const lap = async () => {
    for (const [, hash] of [...placesOf(d), ["home", "#home"]]) {
      await page.eval(`location.hash = ${JSON.stringify(hash)}`);
      await page.settle(150, 2500);
    }
  };
  await lap();
  const marks = [await page.heap()];
  for (let i = 0; i < laps; i++) {
    await lap();
    if (i % 3 === 2 || i === laps - 1) marks.push(await page.heap());
  }
  await page.close();
  return { laps, marks };
}

const placesOf = (d) => {
  const [relay, , papertrail, forma, vinohrady] = Object.values(d.projects);
  return [
    ["home", "#home"],
    ["use-relay", `#p/${relay}/use`],
    ["use-forma", `#p/${forma}/use`],
    ["use-vinohrady", `#p/${vinohrady}/use`],
    ["develop", `#p/${papertrail}/develop`],
    ["project", `#projects/${relay}`],
    ["memory", `#projects/${relay}/memory`],
    ["book", "#athena"],
    ["chores", "#chores"],
    ["twins", "#twins"],
    ["settings", "#settings"],
  ];
};

/** What a page's own reads take of the daemon, one after another, and together as a window sends them. */
async function daemonReads(d, runs) {
  const relay = Object.values(d.projects)[0];
  const paths = ["/health", "/spaces", "/settings", "/engine", "/cards?state=waiting", "/cards?state=resolved", "/ledger", `/spaces/${relay}/memory`, `/spaces/${relay}/report`, `/spaces/${relay}/since`, `/spaces/${relay}/routines`, `/spaces/${relay}/records`, `/conversation?space_id=${relay}`, "/chores", "/usage", "/needs"];
  const get = async (path) => {
    const t = performance.now();
    const res = await fetch(d.url + path, { headers: { Authorization: `Bearer ${d.token}` } });
    const bytes = (await res.arrayBuffer()).byteLength;
    return { status: res.status, bytes, ms: performance.now() - t };
  };
  const out = {};
  for (const path of paths) {
    await get(path);
    const all = [];
    for (let i = 0; i < runs; i++) all.push(await get(path));
    out[path.replaceAll(relay, "{id}")] = { status: all[0].status, kb: r1(all[0].bytes / 1024), p50: r1(median(all.map((a) => a.ms))), p95: r1(percentile(all.map((a) => a.ms), 95)) };
  }
  const together = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    await Promise.all(paths.slice(1).map(get));
    together.push(performance.now() - t);
  }
  return { reads: out, together: { p50: r1(median(together)), p95: r1(percentile(together, 95)) }, process: processOf(d.pid) };
}

/** The daemon from nothing to listening, with an empty folder and no window. */
async function daemonStarts(base, runs) {
  const samples = [];
  for (let i = 0; i < runs; i++) {
    const data = join(base, `start-${i}`);
    mkdirSync(data);
    const t = performance.now();
    const child = start(python(), ["-m", "athena.server", "--data", data, "--no-peer"], { cwd: ROOT, env: cleanEnv() });
    let out = "";
    child.stdout.on("data", (b) => (out += b));
    child.stderr.on("data", (b) => (out += b));
    while (!/listening on/.test(out)) {
      if (child.exitCode !== null) throw new Error(out);
      await sleep(5);
    }
    samples.push(r1(performance.now() - t));
    endTree(child.pid);
  }
  return { p50: median(samples), p95: percentile(samples, 95), samples };
}

// ---- the run ---------------------------------------------------------------------------------------

async function main() {
  const lens = arg("lens"); // "<feature>:<metric>"
  const rows = process.argv.includes("--rows");
  if (lens && !LENS[lens.split(":")[1]]) throw new Error(`No reading for ${lens}. Use FEATURE:METRIC with one of: ${Object.keys(LENS).join(", ")}.`);
  const wanted = (arg("only") ?? (lens ? LENS[lens.split(":")[1]].part : rows ? "boot,idle,daemon" : PARTS.join(","))).split(",");
  const unknown = wanted.filter((p) => !PARTS.includes(p));
  if (unknown.length) throw new Error(`Unknown part: ${unknown.join(", ")}. Use any of: ${PARTS.join(", ")}.`);
  const css = arg("css") ? readFileSync(arg("css"), "utf8") : null;
  const base = mkdtempSync(join(tmpdir(), "athena-perf-"));
  const out = { at: new Date().toISOString(), head: String(spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT }).stdout).trim(), cores: cpus().length, cpu: cpus()[0]?.model, css: arg("css") };
  const say = (text) => console.error(text);
  let server;
  let browser;
  try {
    let dist = arg("dist") ? resolve(arg("dist")) : null;
    if (!dist) {
      dist = join(base, "dist");
      say("building the window…");
      const vite = join(ROOT, "apps/desktop/node_modules/vite/bin/vite.js");
      const built = spawnSync(process.execPath, [vite, "build", "--outDir", dist, "--logLevel", "error"], { cwd: join(ROOT, "apps/desktop"), encoding: "utf8" });
      if (built.status !== 0) throw new Error(built.stderr || built.stdout);
    }
    say("seeding the showcase…");
    const d = await startDaemon(join(base, "data"));
    if (wanted.includes("daemon")) {
      say("daemon…");
      out.daemon = { ...(await daemonReads(d, 30)), start: await daemonStarts(base, 7) };
    }
    if (wanted.some((p) => p !== "daemon")) {
      server = await serve(dist);
      browser = await startBrowser(join(base, "profile"));
      const { gpu } = await browser.send("SystemInfo.getInfo").catch(() => ({ gpu: null }));
      out.gpu = gpu?.devices?.[0]?.deviceString || gpu?.auxAttributes?.glRenderer || "unknown";
      const relay = `#p/${Object.values(d.projects)[0]}/use`;
      const runs = Number(arg("runs") ?? 20);
      if (wanted.includes("boot")) {
        say("cold boots…");
        out.boot = { home: await coldBoots(browser, d, css, runs, "#home"), use: await coldBoots(browser, d, css, runs, relay) };
      }
      if (wanted.includes("her")) {
        say("her window…");
        out.her = await coldBoots(browser, d, css, Math.min(runs, 8), "", HER);
      }
      if (wanted.includes("idle")) {
        out.idle = {};
        const seconds = Number(arg("seconds") ?? 20);
        const asked = (arg("places") ?? "home,use-relay,settings,her").split(",");
        for (const [name, hash, window] of [...placesOf(d), ["her", "", HER]].filter(([n]) => asked.includes(n))) {
          say(`idle on ${name}…`);
          out.idle[name] = await idle(browser, d, hash, css, seconds, window);
        }
      }
      if (wanted.includes("routes")) {
        say("walking the places…");
        out.routes = await routes(browser, d, css, Number(arg("passes") ?? 5));
      }
      if (wanted.includes("soak")) {
        say("soaking…");
        out.soak = await soak(browser, d, css, Number(arg("laps") ?? 12));
      }
    }
    mkdirSync(join(ROOT, "runs", "perf"), { recursive: true });
    const file = join(ROOT, "runs", "perf", `${out.at.replace(/[:.]/g, "-")}.json`);
    writeFileSync(file, JSON.stringify(out, null, 2));
    if (lens) {
      const [feature, metric] = lens.split(":");
      console.log(JSON.stringify({ metric, feature, samples: LENS[metric].samples(out, feature) }));
    } else if (rows) console.log(JSON.stringify(rowsOf(out)));
    else console.log(JSON.stringify(out, null, 2));
  } finally {
    // Edge's launcher hands over to another process and ends, so the browser itself is what is ended.
    if (browser?.pid) endTree(browser.pid);
    server?.close();
    endAll();
    await sleep(1500);
    try {
      rmSync(base, { recursive: true, force: true, maxRetries: 12, retryDelay: 500 });
    } catch {
      say(`left behind: ${base}`);
    }
  }
}

/** The place each feature of the map is measured on. */
const BOOTS = { "lumen-shell": "home", "project-use-ui": "use" };
const RESTS = { "lumen-shell": "home", "project-use-ui": "use-relay", "settings-ui": "settings", "her-window-and-shared-ui": "her" };

const bootOf = (o, feature) => {
  if (!BOOTS[feature]) throw new Error(`no start is measured for ${feature}: ${Object.keys(BOOTS).join(", ")}`);
  return o.boot[BOOTS[feature]];
};

/** Which part answers a performance metric, and its raw readings. */
const LENS = {
  startupMs: { part: "boot", samples: (o, f) => bootOf(o, f).samples },
  blockingMs: { part: "boot", samples: (o, f) => bootOf(o, f).blocking },
  // the script's heap after each stretch of the walk, collected first
  memoryMb: { part: "soak", samples: (o) => o.soak.marks.map((m) => m.heapMb) },
  // one resting place is one pass
  idleWakeups: { part: "idle", samples: (o) => Object.values(o.idle).map((i) => i.rafPerS) },
};

/** The Running cost lens's rows: what each place takes at rest, and what the daemon's reads and start take. */
function rowsOf(o) {
  const rows = [];
  const add = (feature, metric, value, evidence) => rows.push({ feature, metric, value, evidence: `${evidence} (scripts/perf/probe.mjs --rows)` });
  for (const [feature, place] of Object.entries(RESTS)) {
    const at = o.idle[place];
    add(feature, "idleCpuPct", r1(at.rendererPct + at.gpuPct), `${place} left alone: page ${at.rendererPct}% + drawing ${at.gpuPct}%`);
    add(feature, "idleGpuProcessPct", at.gpuPct, `${place} left alone: the browser's drawing process`);
    if (at.windowMb !== null) add(feature, "windowMb", at.windowMb, `${place}: private memory of the page's own process`);
    add(feature, "endlessAnimations", at.endless.length, `${place}: document.getAnimations(), running without end`);
  }
  for (const [feature, place] of Object.entries(BOOTS)) {
    const seen = o.boot[place].routes;
    add(feature, "repeatedReads", seen.length - new Set(seen).size, `${place} opened cold: ${seen.length} reads, ${new Set(seen).size} different`);
  }
  const reads = Object.entries(o.daemon.reads);
  const read = (feature, end) => {
    const [path, m] = reads.find(([p]) => p.endsWith(end));
    add(feature, "slowestReadMs", m.p50, `${path} p50, p95 ${m.p95}`);
  };
  read("records-and-report", "/report");
  read("standing-projects", "/since");
  read("engines", "/settings");
  read("chores-and-bench", "/chores");
  add("wire-contract", "daemonStartMs", o.daemon.start.p50, `an empty folder to "listening", n=${o.daemon.start.samples.length}, p95 ${o.daemon.start.p95}`);
  add("wire-contract", "daemonMb", o.daemon.process.mb, "private memory after the reads");
  return rows;
}

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replaceAll("\\", "/")).replace(/^\/?/, "/")))
  main().then(
    () => process.exit(0),
    (e) => {
      console.error(e.stack ?? String(e), e.cause ?? "");
      endAll();
      process.exit(1);
    },
  );
