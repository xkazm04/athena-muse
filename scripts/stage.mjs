// The app put up to be looked at or measured, without the Tauri shell: the seeded showcase (ADR 0098) behind
// the real daemon, the window in a headless Edge or Chrome, and that browser driven over the DevTools protocol
// with nothing to install. `scripts/look.mjs` and `scripts/perf/probe.mjs` stand on it.
//
// Everything it starts has a free port and a temporary folder of its own, and is ended with it: the person's
// app, data and browser are never touched. No model key reaches the daemon and the engine is the scripted one.

import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, readFileSync, mkdtempSync, statSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createTcp } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ENGINE_ENV } from "../apps/desktop/scripts/app.mjs";
import { builtPolicy } from "../apps/desktop/scripts/policy.mjs";

export const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
export const WIN = process.platform === "win32";
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const mb = (bytes) => Math.round((bytes / 1024 / 1024) * 10) / 10;

// ---- what is started, and ended --------------------------------------------------------------------

const children = [];
export function start(command, args, options) {
  const child = spawn(command, args, { windowsHide: true, ...options });
  children.push(child);
  return child;
}
/** Ends a process this run started, and everything under it. */
export function endTree(pid) {
  if (WIN) spawnSync("taskkill", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore" });
  else process.kill(pid, "SIGTERM");
}
export function endAll() {
  for (const child of children.splice(0)) if (child.exitCode === null) endTree(child.pid);
}

/** Browsers of this run that are still open: one is not always under the process that started it. */
const browsers = new Set();
const folders = new Set();
/** A throwaway folder of this run in the system's own place for them. It goes with the run, also when that ends halfway: by an
 *  error, by Ctrl+C, or asked to end. Killed outright nothing can be done any more. */
export function throwaway(prefix) {
  if (!folders.size) {
    process.once("exit", () => {
      if (!folders.size) return;
      endAll();
      for (const pid of browsers) endTree(pid);
      // Windows lets go of the files of what was ended a moment later
      for (const folder of folders)
        try {
          rmSync(folder, { recursive: true, force: true, maxRetries: 12, retryDelay: 100 });
        } catch (e) {
          console.warn(`left behind: ${folder} (${e.code})`);
        }
    });
    for (const s of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) if (s !== "SIGBREAK" || WIN) process.once(s, () => process.exit(130));
  }
  const folder = mkdtempSync(join(tmpdir(), prefix));
  folders.add(folder);
  return folder;
}

/** The environment without the person's keys, engine choices and addresses, on the scripted engine. */
export function cleanEnv() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !ENGINE_ENV.includes(k.toUpperCase())));
  return { ...env, ATHENA_ENGINE: "scripted" };
}

export const python = () => join(ROOT, ".venv", ...(WIN ? ["Scripts", "python.exe"] : ["bin", "python"]));

/** A loopback port nobody holds now, so that several of these can run beside each other. */
export function freePort() {
  return new Promise((done, failed) => {
    const probe = createTcp();
    probe.once("error", failed).listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });
}

/** Until the daemon answers: it says its address a moment before it takes a connection. */
async function answers(url, token) {
  for (let i = 0; i < 400; i++) {
    if (await fetch(`${url}/health`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.arrayBuffer(), () => null)) return;
    await sleep(10);
  }
  throw new Error(`the daemon never answered at ${url}`);
}

/** The script that fills `data`, and what it takes: a made-up life, the sample world with something on every page, or the showcase. */
export const seedOf = (data, life) => (life === "asking" ? ["scripts/sample_world.py", data] : life === "sample" ? ["scripts/sample_world.py", data, "--quiet"] : life === "front" || life === "sign" ? [`scripts/${life}_fixture.py`, data] : life ? ["scripts/home_fixture.py", data, life] : ["scripts/showcase_fixture.py", data]);

/** `scale`: that many projects more, with years of use in them (scripts/scale_fixture.py). `life`: a made-up life of
 *  scripts/home_fixture.py (evening, month, years, many) in the showcase's place, with its computers and plans. */
export async function startDaemon(data, window, { scale = 0, life = "" } = {}) {
  const origin = `http://localhost:${window}`;
  const port = await freePort();
  const child = start(python(), [...seedOf(data, life), "--serve", String(port), "--origin", origin, ...(scale ? ["--scale", String(scale)] : [])], {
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
  const made = JSON.parse(/^\{"(?:projects|life)".*$/m.exec(out)[0]);
  const projects = made.projects ?? made.spaces;
  const { pid } = JSON.parse(readFileSync(join(data, "daemon.json"), "utf8"));
  const d = { url: url.searchParams.get("daemon"), token: url.searchParams.get("token"), projects, pid, origin };
  await answers(d.url, d.token);
  return d;
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
/** The built window at `port`. `door`: the daemon it brings the tickets of her pages to, as the shell does
 *  (src-tauri/src/pages.rs): a page stands at `design.<ticket>.localhost` of the same port. */
export function serve(dist, port, door = null) {
  const server = createServer((req, res) => {
    const ticket = /^design\.([0-9a-f]{48})\.localhost(:|$)/.exec(req.headers.host ?? "")?.[1];
    if (ticket) {
      const shut = () => res.writeHead(404, { "content-security-policy": "default-src 'none'; sandbox" }).end();
      if (!door || req.url !== "/") return void shut();
      return void fetch(`${door.url}/pages/show/${ticket}`, { headers: { Authorization: `Bearer ${door.token}` } }).then(async (r) => {
        if (!r.ok) return shut();
        const head = Object.fromEntries([...r.headers].filter(([k]) => !["content-length", "server", "date", "connection"].includes(k)));
        res.writeHead(200, head).end(Buffer.from(await r.arrayBuffer()));
      }, shut);
    }
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = join(dist, path === "/" ? "index.html" : path);
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    const head = { "content-type": TYPES[extname(file)] ?? "application/octet-stream" };
    if (extname(file) === ".html") head["content-security-policy"] = builtPolicy(readFileSync(file, "utf8")).replace("http://*.localhost", `http://*.localhost:${port}`); // as Tauri sends it, whose pages stand at port 80
    res.writeHead(200, head);
    createReadStream(file).pipe(res);
  });
  return new Promise((done, failed) => server.once("error", failed).listen(port, "localhost", () => done(server)));
}

export function browserPath() {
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

/** How long the browser may take over one answer. */
const ANSWER_MS = 90_000;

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
  send(method, params = {}, sessionId = undefined, ms = ANSWER_MS) {
    const id = ++this.#id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((done, failed) => {
      // a page that stopped answering fails the run and says at what, instead of holding it for good
      const late = setTimeout(() => {
        this.#waiting.delete(id);
        failed(new Error(`no answer in ${ms / 1000} s: ${method} ${String(params.expression ?? "").slice(0, 160)}`));
      }, ms);
      const over = (f) => (value) => (clearTimeout(late), f(value));
      this.#waiting.set(id, [over(done), over(failed)]);
    });
  }
  on(f) {
    this.#hear.add(f);
    return () => this.#hear.delete(f);
  }
}

/** `gpu: false` draws with the processor alone, as a computer without a graphics card does. `flags`: more of
 *  the browser's own switches. */
export async function startBrowser(profile, { gpu = true, flags = [] } = {}) {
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
    ...(gpu ? [] : ["--disable-gpu"]),
    ...flags,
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
      if (cdp.pid) browsers.add(cdp.pid);
      return cdp;
    }
    await sleep(100);
  }
  throw new Error("the browser did not start");
}

/** Closes the browser and waits until its processes are gone: before that they hold their folder. */
export async function closeBrowser(cdp, most = 8000) {
  const alive = () => {
    try {
      process.kill(cdp.pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  await Promise.race([cdp.send("Browser.close").catch(() => null), sleep(3000)]);
  for (const until = Date.now() + most; cdp.pid && alive() && Date.now() < until; ) await sleep(50);
  if (cdp.pid && !alive()) browsers.delete(cdp.pid);
}

/** Removes a throwaway folder of this run. Windows lets go of a closed browser's files a moment later; `rmSync` alone does not wait. */
export async function forget(folder, most = 20000) {
  for (const until = Date.now() + most; ; await sleep(250))
    try {
      rmSync(folder, { recursive: true, force: true });
      return void folders.delete(folder);
    } catch (e) {
      if (Date.now() > until) return console.warn(`left behind: ${folder} (${e.code})`);
    }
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

/** The page is told another window has the keyboard. A headless page always believes it has it. */
const AWAY = "Document.prototype.hasFocus = () => false;";

let plain = false;
/** How much the pages opened from here on draw (ADR 0120): `full`, `light` or `plain`. Left to itself a
 *  window goes by its own pictures, and a headless one that draws without a graphics card would not stay the same. */
export async function drawn(d, tier) {
  plain = tier === "plain";
  const answer = await fetch(`${d.url}/settings/look`, { method: "POST", headers: { authorization: `Bearer ${d.token}`, "content-type": "application/json" }, body: JSON.stringify({ effects: plain ? "auto" : tier }) });
  if (!answer.ok) throw new Error(`--tier takes full, light or plain: ${await answer.text()}`);
}
/** A window that knows its computer draws no more than that. */
const PLAIN = `try { localStorage.setItem("athena.tier", JSON.stringify({ tier: "plain", fell: 2, at: Date.now() })) } catch {}`;

export class Page {
  /** A page of its own storage and cache. `css` is added to it; `away` leaves it without the keyboard;
   *  `slow` makes its processor that many times slower, as a weak computer's is. */
  static async open(browser, { css = null, away = false, size = [1440, 900], slow = 1 } = {}) {
    const [width, height] = size;
    const { browserContextId } = await browser.send("Target.createBrowserContext");
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId, width, height });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new Page();
    Object.assign(page, { browser, browserContextId, sessionId, requests: [] });
    for (const domain of ["Page", "Runtime", "Network", "Performance"]) await page.send(`${domain}.enable`);
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    if (slow > 1) await page.send("Emulation.setCPUThrottlingRate", { rate: slow });
    const style = css ? `document.addEventListener("DOMContentLoaded",()=>{const s=new CSSStyleSheet();s.replaceSync(${JSON.stringify(css)});document.adoptedStyleSheets=[...document.adoptedStyleSheets,s]});` : "";
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: WATCH + (away ? AWAY : "") + (plain ? PLAIN : "") + style });
    page.off = browser.on((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === "Network.requestWillBeSent" && m.params.request.method !== "OPTIONS")
        page.requests.push({ id: m.params.requestId, url: m.params.request.url, method: m.params.request.method, at: m.params.timestamp });
      const r = m.params && page.requests.findLast((x) => x.id === m.params.requestId);
      if (r && m.method === "Network.loadingFinished") Object.assign(r, { bytes: m.params.encodedDataLength, ms: (m.params.timestamp - r.at) * 1000 });
    });
    return page;
  }
  send(method, params, ms = undefined) {
    return this.browser.send(method, params, this.sessionId, ms);
  }
  /** `ms`: for what takes longer than any other answer. */
  async eval(expression, ms = undefined) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, ms);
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
  /** What this page asked of the daemon `d`, without the shell's own files. */
  calls(d, from = 0) {
    return this.requests.slice(from).filter((r) => r.url.startsWith(`${d.url}/`) && !r.url.includes("/events?"));
  }
  /** Until the motion that ends by itself has ended. */
  async still() {
    await this.until(`document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity)`);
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

// ---- where to look ----------------------------------------------------------------------------------

export const windowUrl = (d, hash, file = "") => `${d.origin}/${file}?daemon=${encodeURIComponent(d.url)}&token=${d.token}${hash}`;
/** The main window has drawn its place. */
export const SHOWN = `document.querySelector(".lm-bar") && document.querySelector(".lm-panel, .lm-dock, .lm-av [data-hang='down']")`;

/** Her small window (athena.html), in place of the main one. */
export const HER = { file: "athena.html", shown: `document.querySelector(".lm-small input")` };

/** The showcase's places by name, each with its address. */
export const placesOf = (d) => {
  if (d.projects.front) return [["front", `#p/${d.projects.front}/use`], ["home", "#home"], ["settings", "#settings"]];
  const [relay, , papertrail, forma, vinohrady] = Object.values(d.projects);
  return [
    ["home", "#home"],
    ["projects", "#projects"],
    ["use-relay", `#p/${relay}/use`],
    ["use-forma", `#p/${forma}/use`],
    ["use-vinohrady", `#p/${vinohrady}/use`],
    ["develop", `#p/${papertrail}/develop`],
    ["project", `#projects/${relay}`],
    ["athena", "#athena"],
    ["athena-days", "#athena/days"],
    ["athena-project", `#athena/projects/${relay}`],
    ["devices", "#devices"],
    ["monitoring", "#monitoring"],
    ["lab", "#lab"],
    ["twin", `#projects/${relay}/twin`],
    ["settings", "#settings"],
    ["avatar", "#avatar"],
    ["avatar-light", "#avatar/light"],
    ["avatar-colour", "#avatar/colour"],
  ];
};
