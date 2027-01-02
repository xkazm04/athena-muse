// Carries Athena from one version of her checkout to a newer one, and back when that one does not stand (ADR 0212).
//   node renew.mjs <data folder>/renewal
// The daemon writes `order.json` there, starts this from a copy beside it, and ends; nobody else starts it by hand. It
// outlives her, and every step is written down before it is begun, so a new one goes on where one that died was.
//
// In that folder: `order.json` what to do and how far it is; `hold` what the shell is asked ("wait", "quit"), true only
// while it is touched; `lock` whose helper works; `app.json` and `running.json` which processes are hers; `window`
// whether she was in the tray; `aside/` files set aside; `renew.log`, `app.log`.
//
// It imports nothing of the checkout: that moves under it.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import { connect } from "node:net";
import { uptime } from "node:os";
import { join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const S = 1000;
const MIN = 60 * S;
/** How long each thing may take. An order can name others (`limits`), which the tests and the seam do. */
export const LIMITS = {
  ends: 90 * S, // the service to end by itself, with its runs written down
  quits: 40 * S, // the app after it was asked to
  ports: 30 * S,
  light: 3 * MIN, // the new service to answer, started by the shell
  whole: 25 * MIN, // the app to build and answer
  packages: 20 * MIN, // one try of one installer
  steady: 20 * S, // it answers so long, one process, before it counts
  falls: 3, // so often it may answer and go again
  look: S,
};
/** The window's dev server (vite.config.ts, tauri.conf.json). */
const DEV_PORT = 1420;
/** Whoever holds the lock touches it every BEAT; untouched for STALE it is nobody's. */
const BEAT = 2 * S;
const STALE = 60 * S;
/** A helper that was cut off is started again so often. */
const BEGINS = 6;
const LOG_MAX = 1_000_000;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// --- the steps ---------------------------------------------------------------------------------------------------------

/** What an order ends as. `refused`: the folder would not move, nothing of the new version ran. `failed`: the version
 *  from before runs again. `stuck`: she could not go back either. */
export const ENDS = ["done", "refused", "failed", "stuck"];

/**
 * Walks an order to its end. Each step can be done again from its beginning, which is what happens after a crash:
 * `resumed` says that somebody began it before. `world` is everything outside (tests put their own).
 */
export async function carry(world, resumed = false) {
  let o = await world.read();
  if (!o || o.ended) return o;
  const to = async (step, more = {}) => {
    o = { ...o, ...more, step };
    await world.write(o);
  };
  // With whoever began it gone, nobody knows how much of her runs: all of her ends before anything is moved.
  if (resumed && o.way === "light" && (o.step !== "starting" || !world.shell())) await to(o.step, { way: "whole" });
  const whole = () => o.way === "whole";
  while (!o.ended) {
    const again = resumed;
    resumed = false;
    switch (o.step) {
      case "ending":
        if ((await world.end(o, { gently: !again, app: whole() })) === "closed") {
          await to("ending", { ended: "refused", why: "closed" }); // the person closed her: she stays closed
          break;
        }
        await to("moving", { copy: await world.copy(o) });
        break;
      case "moving":
        await world.end(o, { app: whole() });
        if (await world.move(o, o.from, o.to, again)) await to(whole() ? "packages" : "starting");
        else await to("back_starting", { why: "refused" });
        break;
      case "packages":
        await world.end(o, { app: true });
        if (await world.packages(o)) await to("starting");
        else await to("back_ending", { why: "packages" });
        break;
      case "starting": {
        await world.start(o);
        const stands = await world.well(o, o.to);
        if (stands === "closed") return o; // not seen to stand yet: whoever starts her next goes on here
        if (stands) await to("starting", { ended: "done" });
        else await to("back_ending", { why: "start" });
        break;
      }
      case "back_ending": // whatever the way there was: on the way back all of her ends
        if (!whole()) await to("back_ending", { way: "whole" });
        await world.end(o, { app: true });
        await to("back_moving");
        break;
      case "back_moving":
        await world.end(o, { app: true });
        if (await world.move(o, o.to, o.from, again)) await to("back_packages");
        else await to("back_starting", { stuck: true });
        break;
      case "back_packages":
        await world.end(o, { app: true });
        await world.packages(o); // what cannot be put back is said by the start that fails
        await to("back_data");
        break;
      case "back_data":
        await world.end(o, { app: true });
        await to("back_starting", await world.data(o));
        break;
      case "back_starting": {
        await world.start(o);
        await world.well(o, o.stuck ? o.to : o.from);
        await to("back_starting", { ended: o.stuck ? "stuck" : o.why === "refused" ? "refused" : "failed" });
        break;
      }
      default:
        await to(o.step, { ended: "stuck", why: "order" });
    }
  }
  return o;
}

// --- git ---------------------------------------------------------------------------------------------------------------

/** What `cmd` is given to start the app. The places come in by the environment, so that no sign in them is read as one of
 *  `cmd`'s. The arguments, which are words of ours, stand in the line: Windows has no empty variable, and `cmd` leaves the
 *  name of one that is not there as it is. On 2 January 2027 an app started without any got `%RENEW_ARGS%`, and ended. */
export const startLine = (args) => ['start "" /b "%RENEW_NODE%" "%RENEW_APP%"', ...args, '1>>"%RENEW_LOG%" 2>&1'].join(" ");

/** Runs one program; `{ code, out, err }`, and code -1 when it could not be started or took too long. */
export function run(command, args, { cwd, env, limit = 2 * MIN, input, shell = false, log } = {}) {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, env, shell, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      endTree(child.pid);
    }, limit);
    child.stdout.on("data", (b) => out.push(b));
    child.stderr.on("data", (b) => err.push(b));
    const over = (code, more = "") => {
      clearTimeout(timer);
      const said = { code: late ? -1 : code, out: Buffer.concat(out).toString("utf8"), err: Buffer.concat(err).toString("utf8") + more };
      if (log) log(`${command} ${args.join(" ")}: ${late ? "took too long" : code}${code ? `\n${(said.err || said.out).slice(-2000)}` : ""}`);
      done(said);
    };
    child.on("error", (e) => over(-1, String(e.message)));
    child.on("close", (code) => over(code ?? -1));
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });
}

function endTree(pid) {
  if (process.platform === "win32") spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => {});
  else kill(pid);
}

function kill(pid) {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // it is gone
  }
}

const list = (text) => text.split("\0").filter(Boolean);

/** Moves a checkout between two commits, one an ancestor of the other, and nothing of the person's with it. */
export class Checkout {
  constructor(repo, folder, log = () => {}) {
    Object.assign(this, { repo, folder, log });
  }

  async git(args, input) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
    const set = ["core.hooksPath=" + join(this.folder, "no-hooks"), "core.fsmonitor=false", "core.longpaths=true", "core.quotepath=false"];
    set.push("submodule.recurse=false", "merge.autoStash=false", "gc.auto=0", "maintenance.auto=false");
    const all = ["--literal-pathspecs", ...set.flatMap((x) => ["-c", x]), ...args];
    return run("git", all, { cwd: this.repo, env: { ...env, GIT_TERMINAL_PROMPT: "0" }, input });
  }

  async ask(...args) {
    const said = await this.git(args);
    if (said.code !== 0) throw new Error(`git ${args[0]}: ${said.err.trim().slice(0, 300)}`);
    return said.out;
  }

  /** True once `target` is checked out. `again`: somebody was cut off in the middle of this. */
  async move(from, target, back, again, since = 0) {
    try {
      await this.unlock(again, since);
      const on = (await this.git(["symbolic-ref", "-q", "HEAD"])).out.trim();
      let head = (await this.ask("rev-parse", "HEAD")).trim();
      if (on !== "refs/heads/main" || (head !== from && head !== target)) {
        this.log(`the folder is at ${head.slice(0, 8)} on ${on || "no branch"}: it is not moved`);
        return false;
      }
      if (again) await this.settle(head, head === from ? target : from, head === target);
      if (head === target) return true;
      const how = back ? ["reset", "--keep", target] : ["merge", "--ff-only", "--no-autostash", "--quiet", target];
      const said = await this.git(how);
      if (said.code !== 0) this.log(`git ${how[0]}: ${said.err.trim().slice(0, 1000)}`);
      head = (await this.ask("rev-parse", "HEAD")).trim();
      return head === target;
    } catch (e) {
      this.log(String(e.message));
      return false;
    }
  }

  /** Waits for a git of somebody else's; one that was cut off with us left its lock behind. */
  async unlock(again, since) {
    const lock = resolve(this.repo, (await this.ask("rev-parse", "--git-path", "index.lock")).trim());
    for (let n = 0; n < (again ? 3 : 30) && fs.existsSync(lock); n++) await sleep(S);
    if (again && fs.existsSync(lock) && fs.statSync(lock).mtimeMs >= since) fs.rmSync(lock, { force: true });
  }

  /** The files that differ between the two, put back to what `head` says after a move that was cut off. A file that is
   *  neither the one nor the other was half written, or is somebody's: it is set aside first. `whole`: git had
   *  finished, so only a file the power cut emptied is put back. */
  async settle(head, other, whole) {
    const [here, there] = [await this.blobs(head), await this.blobs(other)];
    const paths = list(await this.ask("diff", "--name-only", "--no-renames", "-z", head, other));
    const files = whole ? [] : paths.filter((p) => fs.lstatSync(join(this.repo, p), { throwIfNoEntry: false })?.isFile());
    const said = files.length ? await this.git(["hash-object", "--stdin-paths"], files.join("\n") + "\n") : { code: 0, out: "" };
    if (said.code !== 0) throw new Error(`git hash-object: ${said.err.trim().slice(0, 300)}`);
    const hashes = said.out.split("\n");
    const now = new Map(files.map((p, n) => [p, hashes[n]]));
    const back = [];
    for (const path of paths) {
      const at = join(this.repo, path);
      const want = here.get(path);
      const stat = fs.lstatSync(at, { throwIfNoEntry: false });
      if (whole) {
        if (want && stat?.isFile() && emptied(at)) back.push(path);
        continue;
      }
      const has = now.get(path);
      if (has === want) continue;
      if (has && has !== there.get(path)) this.aside(path);
      back.push(path);
    }
    if (whole && !back.length) return;
    const feed = (of) => of.join("\0");
    if (!whole && paths.length) await this.git(["reset", "-q", "--pathspec-from-file=-", "--pathspec-file-nul", head], feed(paths));
    const kept = back.filter((p) => here.has(p));
    if (kept.length) await this.git(["checkout", "-f", "--pathspec-from-file=-", "--pathspec-file-nul", head], feed(kept));
    for (const path of back) if (!here.has(path)) fs.rmSync(join(this.repo, path), { force: true });
  }

  async blobs(commit) {
    const out = new Map();
    for (const line of list(await this.ask("ls-tree", "-r", "-z", commit))) {
      const [meta, path] = line.split("\t");
      out.set(path, meta.split(" ")[2]);
    }
    return out;
  }

  aside(path) {
    const folder = join(this.folder, "aside");
    fs.mkdirSync(folder, { recursive: true });
    const name = `${Date.now()}-${path.replaceAll("/", "_").slice(-120)}`;
    fs.copyFileSync(join(this.repo, path), join(folder, name));
    this.log(`${path} was neither of the two versions: kept as aside/${name}`);
  }
}

/** Whether a power cut left nothing in a file: no bytes, or only zeros. */
function emptied(file) {
  const bytes = fs.readFileSync(file);
  return bytes.every((b) => b === 0);
}

// --- which processes are hers ------------------------------------------------------------------------------------------

const RUNS_HER = /^(node|cargo|uv|python[\d.]*|athena-[a-z]+|cmd|sh)(\.exe)?$/i;
const SERVICE = /^(uv|python[\d.]*|athena-daemon)(\.exe)?$/i;

/**
 * Hers among `all` (`{pid, parent, name, born}`), from what she wrote down: `app` the launcher, `shell` the app itself,
 * `daemon` the service, each `{pid, at}` with when that was written. A number Windows gave to another program since was
 * born later than that. Below the app only the service counts: a browser it opened is the person's.
 */
export function hers(all, marks, self = process.pid) {
  const at = new Map(all.map((p) => [p.pid, p]));
  const found = new Map();
  const mark = (m) => {
    const p = m && at.get(m.pid);
    return p && p.born <= m.at + 2 * S && RUNS_HER.test(p.name) ? p : undefined;
  };
  const [app, shell, daemon] = [mark(marks.app), mark(marks.shell), mark(marks.daemon)];
  const under = (p, may) => {
    if (found.has(p.pid) || p.pid === self) return;
    found.set(p.pid, p);
    for (const c of all) if (c.parent === p.pid && c.born >= p.born && may.test(c.name)) under(c, may);
  };
  if (shell) under(shell, SERVICE); // first, so that nothing else below it is taken in from the app
  if (app) under(app, RUNS_HER);
  if (daemon && !found.has(daemon.pid) && daemon.pid !== self) found.set(daemon.pid, daemon);
  return [...found.values()].map(({ pid, born }) => ({ pid, born }));
}

/** Every process of this computer. Throws when they cannot be listed: then nobody is ended and nothing is moved. */
export async function processes() {
  if (process.platform === "win32") {
    const ask =
      "Get-CimInstance Win32_Process | ForEach-Object { '{0}|{1}|{2}|{3}' -f $_.ProcessId, $_.ParentProcessId, " +
      "$(if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } else { 0 }), $_.Name }";
    const said = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", ask], { limit: 90 * S });
    if (said.code !== 0 || !said.out.trim()) throw new Error("the processes could not be listed");
    return said.out.split(/\r?\n/).filter(Boolean).map((line) => {
      const [pid, parent, born, ...name] = line.split("|");
      return { pid: Number(pid), parent: Number(parent), born: Number(born), name: name.join("|") };
    });
  }
  const said = await run("ps", ["-eo", "pid=,ppid=,lstart=,comm="], { env: { ...process.env, LC_ALL: "C" }, limit: 30 * S });
  if (said.code !== 0) throw new Error("the processes could not be listed");
  return said.out.split("\n").filter((l) => l.trim()).map((line) => {
    const [, pid, parent, born, name] = /^\s*(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\S+\s+\S+\s+\S+)\s+(.*)$/.exec(line);
    return { pid: Number(pid), parent: Number(parent), born: Date.parse(born), name: name.split("/").pop() };
  });
}

/** Whether that process is there. */
function lives(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

/** Whether the launcher written down in this folder is there. */
export function launched(folder) {
  const app = readJson(join(folder, "app.json"));
  return Boolean(app && sinceBoot(app.at) && lives(app.pid));
}

/** A number written down before the computer started again names nobody of hers now. */
const sinceBoot = (at) => at > Date.now() - uptime() * S;

// --- files ---------------------------------------------------------------------------------------------------------------

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** Written whole or not at all. On Windows a reader can hold the name for a moment. */
export function writeWhole(file, text) {
  const part = `${file}.${process.pid}.part`;
  const fd = fs.openSync(part, "w");
  fs.writeSync(fd, text);
  fs.fsyncSync(fd);
  fs.closeSync(fd);
  for (let n = 0; ; n++) {
    try {
      fs.renameSync(part, file);
      return;
    } catch (e) {
      if (n > 40) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

/** Whether a helper works in this folder now. */
export function working(folder, now = Date.now()) {
  const lock = readJson(join(folder, "lock"));
  const stat = fs.statSync(join(folder, "lock"), { throwIfNoEntry: false });
  return Boolean(lock && stat && lives(lock.pid) && now - stat.mtimeMs < STALE);
}

/** The order somebody has to finish before this checkout is started again, or null. */
export function unfinished(folder, repo) {
  const o = readJson(join(folder, "order.json"));
  if (!o || o.ended || o.step === "ending") return null; // nothing was moved yet: she looks anew
  if ((o.begun ?? 0) >= BEGINS) return null; // it breaks each time: she starts as she is, and says so
  return resolve(o.repo).toLowerCase() === resolve(repo).toLowerCase() ? o : null;
}

/** The environment for a fresh start: without what uv, cargo, tauri and pnpm put there for the last one, which would grow
 *  with every renewal (a path has an end, and rustup counts how deep it is). */
export function freshEnv(env, repo) {
  const theirs = /^(CARGO(?!_HOME$)|RUST_RECURSION_COUNT|RUSTUP_TOOLCHAIN|TAURI_|VIRTUAL_ENV|UV_RUN_|UV$|npm_|PNPM_SCRIPT|INIT_CWD|NODE_PATH|RENEW_|PYTHON)/i;
  const hers = /^ATHENA_(RENEWS|SHELL_EXE|IDENTITY|PACKAGED|TOKEN)$/i;
  const out = {};
  for (const [name, value] of Object.entries(env)) {
    if (theirs.test(name) || hers.test(name)) continue;
    if (name.toUpperCase() !== "PATH") {
      out[name] = value;
      continue;
    }
    const seen = new Set();
    const inside = resolve(repo).toLowerCase() + sep;
    const parts = value.split(process.platform === "win32" ? ";" : ":").filter((p) => {
      const key = p.toLowerCase().replace(/[\\/]+$/, "");
      if (!key || seen.has(key) || (resolve(p) + sep).toLowerCase().startsWith(inside)) return false;
      return seen.add(key);
    });
    out[name] = parts.join(process.platform === "win32" ? ";" : ":");
  }
  return out;
}

const taken = (port) =>
  new Promise((done) => {
    const socket = connect({ port, host: "localhost" });
    socket.on("connect", () => (socket.destroy(), done(true)));
    socket.on("error", () => done(false));
  });

// --- the real world ------------------------------------------------------------------------------------------------------

/** The newest copy of the data from before an upgrade (`athena.copies`): its name and when it was made. */
function newestCopy(data) {
  const folder = join(data, "copies");
  if (!fs.existsSync(folder)) return "";
  const found = fs.readdirSync(folder).filter((n) => /^athena-v\d+-\d{4}-\d\d-\d\d\.db$/.test(n));
  return found.map((n) => `${fs.statSync(join(folder, n)).mtimeMs}|${n}`).sort().pop() ?? "";
}

const setAside = (data) => {
  const folder = join(data, "copies");
  return fs.existsSync(folder) ? fs.readdirSync(folder).filter((n) => /^athena-replaced-.*\.db$/.test(n)) : [];
};

export class World {
  constructor(folder) {
    this.folder = folder;
    this.token = randomBytes(8).toString("hex");
    this.holding = "";
  }

  file(name) {
    return join(this.folder, name);
  }

  log = (text) => {
    const file = this.file("renew.log");
    if ((fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) > LOG_MAX) fs.renameSync(file, this.file("renew.log.1"));
    fs.appendFileSync(file, `${new Date().toISOString()} ${text}\n`);
  };

  limit(o, name) {
    return o.limits?.[name] ?? LIMITS[name];
  }

  // one helper at a time ------------------------------------------------------------------------------------------------

  async take() {
    if (working(this.folder)) return false;
    writeWhole(this.file("lock"), JSON.stringify({ pid: process.pid, token: this.token }));
    await sleep(300);
    if (!this.mine()) return false;
    this.beat = setInterval(() => this.touch(), BEAT);
    return true;
  }

  mine() {
    return readJson(this.file("lock"))?.token === this.token;
  }

  touch() {
    // The computer slept, and another one took over meanwhile: this one does nothing more.
    if (!this.mine()) process.exit(9);
    const now = new Date();
    for (const name of ["lock", ...(this.holding ? ["hold"] : [])]) {
      try {
        fs.utimesSync(this.file(name), now, now);
      } catch {
        // the next beat
      }
    }
  }

  leave() {
    clearInterval(this.beat);
    this.release();
    fs.rmSync(this.file("lock"), { force: true });
  }

  /** What the shell is asked: "wait" starts nothing, "quit" ends the app. */
  hold(word) {
    if (this.holding === word) return;
    this.holding = word;
    writeWhole(this.file("hold"), word);
  }

  release() {
    this.holding = "";
    fs.rmSync(this.file("hold"), { force: true });
  }

  // what `carry` asks ---------------------------------------------------------------------------------------------------

  read() {
    return readJson(this.file("order.json"));
  }

  write(o) {
    if (!this.mine()) process.exit(9);
    this.log(`${o.step}${o.ended ? `, ended: ${o.ended}` : ""}${o.why ? ` (${o.why})` : ""}`);
    writeWhole(this.file("order.json"), JSON.stringify(o));
  }

  /** Ends the service, and with `app` all of her. `gently`: the service ends by itself. */
  async end(o, { gently = false, app = false }) {
    let closed = gently && app && this.shell();
    const running = readJson(this.file("running.json"));
    const marks = { app: readJson(this.file("app.json")), shell: running && { pid: running.shell, at: running.at }, daemon: running && { pid: running.daemon, at: running.at } };
    const key = JSON.stringify(marks);
    if (this.ended === `${app}${key}`) return; // nothing was started since it was looked at
    const there = (all, those) => those.filter((h) => all.some((p) => p.pid === h.pid && p.born === h.born));
    let all = await processes();
    const mine = hers(all, marks);
    // Written down: once a launcher is gone, nobody could say what it started. Those of an earlier look are in it.
    const known = new Map([...(o.hers ?? []), ...mine].map((h) => [`${h.pid} ${h.born}`, h]));
    o.hers = [...known.values()];
    this.write(o);
    const service = o.hers.filter((h) => h.pid === running?.daemon);
    this.hold("wait");
    if (gently) {
      const until = Date.now() + this.limit(o, "ends");
      while (service.some((h) => lives(h.pid)) && Date.now() < until) await sleep(this.limit(o, "look") / 4);
    }
    if (app) this.hold("quit");
    const those = app ? o.hers : service;
    if (app) {
      const until = Date.now() + this.limit(o, "quits");
      while (those.some((h) => lives(h.pid)) && Date.now() < until) await sleep(this.limit(o, "look") / 4);
    }
    for (let n = 0; ; n++) {
      all = await processes();
      const left = there(all, those);
      if (!left.length) break;
      closed = false; // it hung: she was not closed by anybody
      if (n > 5) throw new Error(`${left.length} of her programs could not be ended`);
      this.log(`ending ${left.length} of her programs that did not end by themselves`);
      left.forEach((h) => kill(h.pid));
      await sleep(this.limit(o, "look"));
    }
    if (app) {
      const until = Date.now() + this.limit(o, "ports");
      const port = o.devPort ?? DEV_PORT;
      while ((await taken(port)) && Date.now() < until) await sleep(this.limit(o, "look"));
      const window = fs.statSync(this.file("window"), { throwIfNoEntry: false });
      if (window) {
        closed = false; // the shell says that it ended because it was asked to
        o.hidden = fs.readFileSync(this.file("window"), "utf8").trim() === "hidden";
        fs.rmSync(this.file("window"), { force: true });
      }
      delete o.hers;
      this.hold("wait"); // no shell is left to ask; one started now by somebody waits
    }
    this.ended = `${app}${key}`;
    return closed ? "closed" : "";
  }

  /** Whether the app that runs the service is there. */
  shell() {
    const running = readJson(this.file("running.json"));
    return Boolean(running && sinceBoot(running.at) && lives(running.shell));
  }

  copy(o) {
    return o.copy ?? newestCopy(o.data);
  }

  async move(o, from, target, again) {
    const at = o.moved ?? Date.now();
    if (!o.moved) this.write(Object.assign(o, { moved: at }));
    return new Checkout(o.repo, this.folder, this.log).move(from, target, target === o.from, again, at);
  }

  async packages(o) {
    const env = freshEnv(process.env, o.repo);
    const limit = this.limit(o, "packages");
    const tries = async (command, args, more = {}) => {
      for (const wait of [0, 5, 20]) {
        await sleep((wait * this.limit(o, "look")) | 0);
        const said = await run(command, args, { cwd: o.repo, env: { ...env, ...more }, limit, shell: process.platform === "win32", log: this.log });
        if (said.code === 0) return true;
      }
      return false;
    };
    // --frozen: a lock file written anew would stand in the way of the next one
    return (await tries("uv", ["sync", "--frozen"])) && (await tries("pnpm", ["install", "--frozen-lockfile"], { CI: "true" }));
  }

  /** Puts the data back when the newer version had brought it up to date, which the older one would refuse. */
  async data(o) {
    if (newestCopy(o.data) === (o.copy ?? "")) return {};
    const before = o.aside ?? setAside(o.data);
    this.write(Object.assign(o, { aside: before }));
    const env = freshEnv(process.env, o.repo);
    const args = ["run", "--frozen", "python", "-m", "athena.store", "restore", o.data, "--yes"];
    const said = await run("uv", args, { cwd: o.repo, env, limit: 10 * MIN, log: this.log });
    this.log(said.out.trim());
    const lost = setAside(o.data).filter((n) => !before.includes(n)).sort()[0];
    return said.code === 0 && lost ? { lost } : { lost: lost ?? "", unrestored: true };
  }

  async start(o) {
    this.ended = "";
    if (o.way === "whole" && !(await this.up()) && !this.launched()) {
      const app = join(o.repo, "apps", "desktop", "scripts", "app.mjs");
      const args = o.hidden ? ["--background"] : [];
      const env = { ...freshEnv(process.env, o.repo), RENEW_ORDER: o.id };
      fs.rmSync(this.file("app.json"), { force: true });
      if (process.platform === "win32") {
        // Through `cmd`, which ends at once: a child of Node's own would end with this helper, and a detached one would
        // have no console, so that each program it starts opened a window.
        const more = { RENEW_NODE: process.execPath, RENEW_APP: app, RENEW_LOG: this.file("app.log") };
        spawn("cmd", ["/d", "/s", "/c", `"${startLine(args)}"`], { cwd: join(o.repo, "apps", "desktop"), env: { ...env, ...more }, windowsVerbatimArguments: true, windowsHide: true, stdio: "ignore" }).on("error", (e) => this.log(e.message));
      } else {
        const out = fs.openSync(this.file("app.log"), "a");
        spawn(process.execPath, [app, ...args], { cwd: join(o.repo, "apps", "desktop"), env, detached: true, stdio: ["ignore", out, out] }).on("error", (e) => this.log(e.message)).unref();
      }
    }
    this.release();
  }

  launched() {
    return launched(this.folder);
  }

  /** The version that answers, and which process it is. */
  async up() {
    const at = readJson(join(resolve(this.folder, ".."), "daemon.json"));
    if (!at) return null;
    try {
      const said = await fetch(`http://127.0.0.1:${at.port}/renewal`, { headers: { authorization: `Bearer ${at.token}` }, signal: AbortSignal.timeout(5 * S) });
      return said.ok ? { version: (await said.json()).version, pid: at.pid } : null;
    } catch {
      return null;
    }
  }

  /** Whether that version answers, and goes on answering. */
  async well(o, commit) {
    const whole = o.way === "whole";
    const until = Date.now() + this.limit(o, whole ? "whole" : "light");
    let [pid, since, falls, seen] = [0, 0, 0, false];
    const patient = Date.now() + this.limit(o, "quits"); // so long the launcher has to say that it is there
    while (Date.now() < until) {
      const now = await this.up();
      if (now && commit.startsWith(now.version)) {
        if (now.pid !== pid) [pid, since] = [now.pid, Date.now()];
        seen = true;
        if (Date.now() - since >= this.limit(o, "steady")) return true;
      } else if (pid) {
        pid = 0;
        this.log("it answered and does not any more");
        if (++falls >= this.limit(o, "falls")) return false;
      }
      if (whole && Date.now() > patient && !this.launched()) {
        // The app is gone. Before it ever answered that is a failure; after, somebody closed her.
        this.log(seen ? "she was closed" : "the app ended before she answered");
        return seen;
      }
      if (!whole && !this.shell()) {
        this.log("she was closed");
        return "closed";
      }
      await sleep(this.limit(o, "look"));
    }
    this.log("she did not answer in time");
    return false;
  }
}

async function main(folder, word) {
  const world = new World(resolve(folder));
  if (!(await world.take())) return;
  try {
    const o = world.read();
    if (!o || o.ended) return;
    let resumed = Boolean(o.begun);
    // started at a sign-in, where nobody asked for a window
    world.write({ ...o, begun: (o.begun ?? 0) + 1, ...(word === "--hidden" ? { hidden: true } : {}) });
    for (let n = 0; n < 5; n++) {
      try {
        await carry(world, resumed);
        return;
      } catch (e) {
        world.log(`stopped: ${e.stack ?? e}`);
        await sleep(10 * S * (n + 1));
        resumed = true;
      }
    }
    process.exitCode = 1; // the order stands: the next start goes on with it
  } finally {
    world.leave();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main(process.argv[2], process.argv[3]);
