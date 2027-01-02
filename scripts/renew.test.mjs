// The helper that carries Athena to a newer version (renew.mjs): node --test scripts/renew.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { goesOn, ownFolder, plan, runsAlready } from "../apps/desktop/scripts/app.mjs";
import { carry, Checkout, freshEnv, hers, unfinished, working, World } from "./renew.mjs";

const root = fs.mkdtempSync(join(tmpdir(), "athena-renew-test-"));
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

// --- every step, and a crash at every point of every step ------------------------------------------------------------------

class Crash extends Error {}
const broken = (rule) => {
  throw new Error(`rule broken: ${rule}`);
};

/** A computer in memory. `trait`: what the new version is like. `crashes`: after how many small steps the helper dies,
 *  one number for each of its lives. */
class Computer {
  constructor(way, trait, crashes) {
    Object.assign(this, { way, trait, crashes: [...crashes], steps: 0, head: "old", data: "old", copy: "", app: true, daemon: "old", closed: false });
    this.order = { id: "r", from: "old", to: "new", way, step: "ending" };
    this.words = ["before"]; // what the person said; none may be lost without a word
    this.kept = [];
  }
  /** One small thing done to the world; the helper can die right after it. */
  did(what = () => {}) {
    what();
    this.steps++;
    if (this.steps === this.crashes[0]) {
      this.crashes.shift();
      this.steps = 0;
      throw new Crash();
    }
  }
  read() {
    return structuredClone(this.order);
  }
  write(o) {
    this.did(() => (this.order = structuredClone(o)));
  }
  shell() {
    return this.app;
  }
  /** What a start of the service does in the folder as it is. */
  serve() {
    this.daemon = null;
    if (this.head.startsWith("half")) return; // it does not start
    if (this.head === "new" && this.trait === "dies early") return;
    if (this.head === "old" && this.data === "new") return; // ADR 0174: refused
    if (this.head === "new" && this.data === "old") [this.copy, this.data] = [JSON.stringify(this.words), "new"];
    this.daemon = this.head;
    this.words.push(`said to ${this.head}`);
  }
  end(o, { app = false }) {
    this.did(() => (this.daemon = null));
    if (app) this.did(() => (this.app = false));
    return this.closed ? "closed" : "";
  }
  move(o, from, target, again) {
    if (this.daemon) broken("nothing moves under a service that runs");
    if (o.way === "whole" && this.app) broken("nothing moves under an app that runs");
    if (this.head.startsWith("half")) {
      if (!again) broken("half a move is only met by one who knows of it");
      this.did(() => (this.head = this.at));
    }
    if (this.head === target) return true;
    if (this.head !== from) return false;
    if (this.trait === (target === "new" ? "refuses" : "refuses back")) return false;
    this.at = from;
    this.did(() => (this.head = `half ${target}`));
    this.did(() => (this.head = target));
    return true;
  }
  packages() {
    if (this.daemon || this.app) broken("packages change under nobody");
    this.did();
    return !(this.trait === "packages" && this.head === "new");
  }
  start(o) {
    if (o.way === "whole" && !this.app) this.did(() => ((this.app = true), this.serve()));
    else if (this.app && !this.daemon) this.did(() => this.serve());
  }
  well(o, version) {
    this.did();
    if (this.trait === "closed" && !this.crossed) {
      this.crossed = true;
      this.app = false;
      this.daemon = null;
      return "closed";
    }
    if (this.head === "new" && this.trait === "falls") this.daemon = null;
    return this.daemon === version;
  }
}
/** The names `carry` uses that are fields above. */
const worldOf = (c) => ({
  read: () => c.read(),
  write: (o) => c.write(o),
  shell: () => c.shell(),
  end: (o, how) => c.end(o, how),
  copy: (o) => o.copy ?? c.copy,
  move: (...a) => c.move(...a),
  packages: () => c.packages(),
  data: (o) => {
    if (c.copy === (o.copy ?? "")) return {};
    if (c.head !== "old") broken("the older version puts the data back");
    c.did(() => {
      c.kept.push(...c.words);
      [c.words, c.data] = [JSON.parse(c.copy), "old"];
    });
    return { lost: "kept.db" };
  },
  start: (o) => c.start(o),
  well: (o, v) => c.well(o, v),
});

/** Who goes on after the helper died: the service the shell started again, or the person's next start of the app. */
function nextStart(c) {
  if (c.app && !c.daemon) c.serve();
  if (c.app && c.daemon) {
    if (c.order.step === "ending") c.order = null; // `Renewal._follow`
    return;
  }
  // nobody is up: a person starts her (`goesOn` in app.mjs)
  if (c.order.step === "ending") {
    c.app = true;
    c.serve();
    c.order = null;
  } else if (/starting$/.test(c.order.step)) {
    c.app = true;
    c.serve();
  } else c.app = false;
}

async function walk(way, trait, crashes, power) {
  const c = new Computer(way, trait, crashes);
  let resumed = false;
  for (let life = 0; life < 12 && c.order && !c.order.ended; life++) {
    try {
      await carry(worldOf(c), resumed);
      if (!c.order.ended) nextStart(c); // the person had closed her
    } catch (e) {
      if (!(e instanceof Crash)) throw e;
      if (power) [c.app, c.daemon] = [false, null];
      nextStart(c);
    }
    resumed = true;
  }
  return c;
}

const TRAITS = ["good", "dies early", "falls", "packages", "refuses", "refuses back", "closed"];
for (const way of ["light", "whole"])
  for (const trait of TRAITS)
    test(`${way}, ${trait}: two crashes anywhere end in a version that stands`, async () => {
      const ends = new Set();
      let crashed = 0;
      for (let first = 0; first < 40; first++)
        for (let second = 0; second < 60; second++) {
          const power = second % 2 === 1; // the whole computer goes, and not only the helper
          const c = await walk(way, trait, [first, second >> 1].filter(Boolean), power);
          const how = `${way} ${trait} ${first} ${second >> 1} ${power}: ${JSON.stringify(c.order)} ${c.head} ${c.data} ${c.daemon}`;
          crashed += Number(c.crashes.length === 0);
          const ended = c.order ? c.order.ended : "nothing";
          assert.ok(ended, how);
          ends.add(ended);
          assert.equal(c.daemon, c.head, `she runs, and what is checked out: ${how}`);
          assert.equal(c.data, c.head, how);
          assert.equal(c.head, ended === "done" ? "new" : "old", how);
          for (const said of ["before", "said to new"].slice(0, c.data === "old" && c.copy ? 2 : 1))
            assert.ok([...c.words, ...c.kept].includes(said), `what was said is kept: ${how}`);
        }
      assert.ok(crashed > 20, "the crashes were reached");
      const expected = { good: "done", closed: "done", "refuses back": "done", refuses: "refused", packages: way === "light" ? "done" : "failed" };
      assert.ok(ends.has(expected[trait] ?? "failed"), [...ends].join());
    });

test("a folder that does not go back is said, and she is started as it is", async () => {
  const c = new Computer("whole", "refuses back", []);
  const world = worldOf(c);
  world.well = (o, version) => version === "old"; // the new one does not answer
  await carry(world);
  assert.equal(c.order.ended, "stuck");
  assert.equal(c.app, true);
});

test("whoever closed her while she ended finds her closed, and nothing moved", async () => {
  const c = new Computer("whole", "good", []);
  c.closed = true;
  await carry(worldOf(c));
  assert.deepEqual([c.order.ended, c.order.why, c.head, c.app], ["refused", "closed", "old", false]);
});

// --- the folder --------------------------------------------------------------------------------------------------------

const git = (at, ...args) => execFileSync("git", ["-c", "user.name=x", "-c", "user.email=x@x", "-c", "core.autocrlf=false", ...args], { cwd: at, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function repository(name) {
  const repo = join(root, name);
  fs.mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "core.autocrlf", "false");
  const put = (files) => {
    for (const [path, text] of Object.entries(files)) {
      const at = join(repo, path);
      if (text === null) fs.rmSync(at);
      else {
        fs.mkdirSync(join(at, ".."), { recursive: true });
        fs.writeFileSync(at, text);
      }
    }
  };
  put({ "a.py": "one\n", "b.py": "one\n", "gone.py": "one\n", "mine.md": "one\n" });
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "one");
  const from = git(repo, "rev-parse", "HEAD");
  put({ "a.py": "two\n", "deep/new.py": "two\n", "b.py": "two\n", "gone.py": null });
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "two");
  const to = git(repo, "rev-parse", "HEAD");
  git(repo, "reset", "-q", "--hard", from);
  const folder = join(root, `${name}-data`);
  fs.mkdirSync(folder);
  const read = (path) => (fs.existsSync(join(repo, path)) ? fs.readFileSync(join(repo, path), "utf8") : null);
  return { repo, from, to, put, read, folder, checkout: new Checkout(repo, folder), clean: () => git(repo, "status", "--porcelain") };
}

test("it goes there and back, and what the person changed beside it stays", async () => {
  const r = repository("there");
  r.put({ "mine.md": "mine\n", "notes.txt": "mine too\n" });
  assert.equal(await r.checkout.move(r.from, r.to, false, false), true);
  assert.equal(git(r.repo, "rev-parse", "main"), r.to);
  assert.deepEqual([r.read("a.py"), r.read("mine.md"), r.read("notes.txt")], ["two\n", "mine\n", "mine too\n"]);
  assert.equal(await r.checkout.move(r.to, r.from, true, false), true);
  assert.equal(git(r.repo, "rev-parse", "main"), r.from);
  assert.deepEqual([r.read("a.py"), r.read("gone.py"), r.read("mine.md"), r.read("notes.txt")], ["one\n", "one\n", "mine\n", "mine too\n"]);
});

test("a change of the person's in the way is never overwritten, there or back", async () => {
  const r = repository("mine");
  r.put({ "a.py": "mine\n" });
  assert.equal(await r.checkout.move(r.from, r.to, false, false), false);
  assert.deepEqual([r.read("a.py"), git(r.repo, "rev-parse", "HEAD")], ["mine\n", r.from]);
  r.put({ "a.py": "one\n" });
  assert.equal(await r.checkout.move(r.from, r.to, false, false), true);
  r.put({ "a.py": "mine again\n" });
  assert.equal(await r.checkout.move(r.to, r.from, true, false), false);
  assert.deepEqual([r.read("a.py"), git(r.repo, "rev-parse", "HEAD")], ["mine again\n", r.to]);
});

test("another branch, or a version made meanwhile, is left alone", async () => {
  const r = repository("other");
  git(r.repo, "checkout", "-q", "-b", "side");
  assert.equal(await r.checkout.move(r.from, r.to, false, false), false);
  git(r.repo, "checkout", "-q", "main");
  git(r.repo, "commit", "-q", "--allow-empty", "-m", "mine");
  const mine = git(r.repo, "rev-parse", "HEAD");
  assert.equal(await r.checkout.move(r.from, r.to, false, true), false);
  assert.equal(git(r.repo, "rev-parse", "HEAD"), mine);
});

test("a move cut off in the middle is finished, and a file that is neither is set aside", async () => {
  const r = repository("half");
  // git writes the files first, then its list of them, then the branch: here it died among the files
  r.put({ "a.py": "two\n", "deep/new.py": "two\n", "b.py": "tw", "mine.md": "mine\n" });
  fs.writeFileSync(join(r.repo, ".git", "index.lock"), "");
  assert.equal(await r.checkout.move(r.from, r.to, false, true, Date.now() - 60_000), true);
  assert.deepEqual([r.read("a.py"), r.read("b.py"), r.read("gone.py"), r.read("deep/new.py"), r.read("mine.md")], ["two\n", "two\n", null, "two\n", "mine\n"]);
  assert.equal(r.clean(), "M mine.md");
  const aside = fs.readdirSync(join(r.folder, "aside"));
  assert.deepEqual(aside.map((n) => fs.readFileSync(join(r.folder, "aside", n), "utf8")), ["tw"]);
});

test("cut off after the files and the list, before the branch, and on the way back", async () => {
  const r = repository("late");
  git(r.repo, "read-tree", "-u", "--reset", r.to);
  assert.equal(await r.checkout.move(r.from, r.to, false, true), true);
  assert.equal(r.clean(), "");
  r.put({ "a.py": "one\n", "gone.py": "one\n" }); // on the way back, among the files
  assert.equal(await r.checkout.move(r.to, r.from, true, true), true);
  assert.deepEqual([git(r.repo, "rev-parse", "main"), r.clean(), r.read("deep/new.py")], [r.from, "", null]);
});

test("a file the power cut emptied is written again, and one the person changed since is not", async () => {
  const r = repository("power");
  git(r.repo, "reset", "-q", "--hard", r.to);
  r.put({ "a.py": "\0\0\0\0", "b.py": "mine\n" });
  assert.equal(await r.checkout.move(r.from, r.to, false, true), true);
  assert.deepEqual([r.read("a.py"), r.read("b.py")], ["two\n", "mine\n"]);
});

test("a lock of somebody else's git is not taken away", async () => {
  const r = repository("locked");
  const lock = join(r.repo, ".git", "index.lock");
  fs.writeFileSync(lock, "");
  assert.equal(await r.checkout.move(r.from, r.to, false, true, Date.now() + 60_000), false);
  assert.ok(fs.existsSync(lock));
  fs.rmSync(lock);
});

// --- which processes are hers --------------------------------------------------------------------------------------------

test("only what she started counts as hers, by number and by time", () => {
  const p = (pid, parent, name, born) => ({ pid, parent, name, born });
  const all = [
    p(1, 0, "explorer.exe", 1), p(10, 1, "node.exe", 100), // the launcher
    p(11, 10, "node.exe", 101), p(12, 11, "cargo.exe", 102), p(13, 12, "athena-desktop.exe", 103), p(14, 11, "node.exe", 102),
    p(20, 13, "uv.exe", 104), p(21, 20, "python.exe", 105), p(22, 21, "python.exe", 106),
    p(30, 13, "msedge.exe", 200), p(31, 30, "node.exe", 201), // a browser she opened, and what runs in it
    p(32, 13, "node.exe", 210), // a program of the person's, opened from her
    p(40, 22, "claude.exe", 300), p(50, 1, "node.exe", 90), p(51, 10, "node.exe", 50), // older than its "parent"
  ];
  const marks = { app: { pid: 10, at: 100 }, shell: { pid: 13, at: 107 }, daemon: { pid: 22, at: 107 } };
  const found = (m) => hers(all, m, 999).map((x) => x.pid).sort((a, b) => a - b);
  assert.deepEqual(found(marks), [10, 11, 12, 13, 14, 20, 21, 22]);
  // the launcher's number belongs to another program by now, which was born after it was written down
  assert.deepEqual(found({ ...marks, app: { pid: 50, at: 80 - 5000 } }), [13, 20, 21, 22]);
  assert.deepEqual(found({ daemon: { pid: 30, at: 999 } }), [], "a number that is a browser's now");
  assert.deepEqual(hers(all, marks, 11).some((x) => x.pid === 11), false, "never itself");
});

test("the next start gets the person's environment, however often she renewed herself", () => {
  const sep = process.platform === "win32" ? ";" : ":";
  const repo = join(root, "repo");
  const bin = join(root, "bin");
  const given = { PATH: [join(repo, ".venv", "Scripts"), bin, bin, join(root, "other")].join(sep), CARGO_HOME: "c", CARGO_MANIFEST_DIR: "x" };
  Object.assign(given, { RUST_RECURSION_COUNT: "3", TAURI_ENV_DEBUG: "1", VIRTUAL_ENV: "v", META_API_KEY: "k", ATHENA_RENEWS: "7", ATHENA_ENGINE: "muse", RENEW_ORDER: "o" });
  const env = freshEnv(given, repo);
  assert.deepEqual(env, { PATH: [bin, join(root, "other")].join(sep), CARGO_HOME: "c", META_API_KEY: "k", ATHENA_ENGINE: "muse" });
  assert.deepEqual(freshEnv(env, repo), env);
});

// --- the next start --------------------------------------------------------------------------------------------------------

test("a start in the middle has the renewal finished first, once", () => {
  const data = join(root, "data");
  const folder = join(data, "renewal");
  const repo = join(root, "repo");
  const begun = [];
  const start = (env = {}) => goesOn(data, repo, env, (f) => begun.push(f));
  assert.equal(start(), true, "no data yet");
  assert.equal(fs.existsSync(data), false);
  fs.mkdirSync(folder, { recursive: true });
  const order = (more) => fs.writeFileSync(join(folder, "order.json"), JSON.stringify({ id: "r", repo, step: "moving", ...more }));
  assert.equal(start(), true);
  assert.equal(JSON.parse(fs.readFileSync(join(folder, "app.json"), "utf8")).pid, process.pid);
  assert.deepEqual(begun, []);
  order({});
  assert.equal(start(), false);
  assert.equal(begun.length, 1);
  assert.equal(start({ RENEW_ORDER: "r" }), true, "it is the one the renewal started");
  order({ step: "starting" });
  assert.equal(start(), true, "it only has to be watched");
  assert.equal(begun.length, 2);
  fs.writeFileSync(join(folder, "lock"), JSON.stringify({ pid: process.pid, token: "t" }));
  assert.equal(start(), false, "somebody is at it");
  assert.equal(begun.length, 2);
  for (const over of [{ step: "ending" }, { ended: "done" }, { begun: 6 }, { repo: join(root, "else") }]) {
    order(over);
    assert.equal(unfinished(folder, repo), null, JSON.stringify(over));
  }
});

test("she comes back in the tray through every layer that starts her, on the person's own data", () => {
  assert.deepEqual(plan(["--background"], {}).args, ["dev", "--", "--", "--background"]);
  const app = join(root, "app");
  fs.mkdirSync(join(app, "src-tauri"), { recursive: true });
  fs.writeFileSync(join(app, "src-tauri", "tauri.conf.json"), JSON.stringify({ identifier: "ai.x" }));
  assert.equal(ownFolder({ APPDATA: "a" }, app, "win32"), join("a", "ai.x"));
  assert.equal(ownFolder({ APPDATA: "a", ATHENA_DATA_DIR: "b" }, app, "win32"), null);
});

test("a start by Windows does nothing where she runs already, whoever started her", async () => {
  const data = join(root, "runs");
  const folder = join(data, "renewal");
  fs.mkdirSync(folder, { recursive: true });
  const app = (more) => fs.writeFileSync(join(folder, "app.json"), JSON.stringify({ pid: process.pid, at: Date.now(), ...more }));
  assert.equal(await runsAlready(data, {}, true), false);
  app({});
  assert.equal(await runsAlready(data, {}, true), true);
  assert.equal(await runsAlready(data, {}, false), true);
  assert.equal(await runsAlready(data, { RENEW_ORDER: "r" }, true), false, "the renewal has ended the last one");
  app({ at: 1000 }); // from before the computer started again: the number is another program's
  assert.equal(await runsAlready(data, {}, true), false);
  const other = createServer((_, answer) => answer.end("{}"));
  await new Promise((done) => other.listen(0, "127.0.0.1", done));
  fs.writeFileSync(join(data, "daemon.json"), JSON.stringify({ port: other.address().port, token: "t" }));
  assert.equal(await runsAlready(data, {}, true), true);
  assert.equal(await runsAlready(data, {}, false), false, "the shell uses that one, as ever");
  await new Promise((done) => other.close(done));
  assert.equal(await runsAlready(data, {}, true), false);
});

test("one helper at a time, and one nobody has heard of is replaced", async () => {
  const folder = join(root, "lock");
  fs.mkdirSync(folder);
  const [one, two] = [new World(folder), new World(folder)];
  assert.equal(await one.take(), true);
  assert.equal(await two.take(), false);
  assert.equal(working(folder, Date.now() + 61_000), false);
  one.leave();
  assert.equal(await two.take(), true);
  two.leave();
  fs.writeFileSync(join(folder, "lock"), JSON.stringify({ pid: 2 ** 22 + 1, token: "dead" }));
  assert.equal(working(folder), false);
});

test("the app is started with what it is to be told, and with nothing where there is nothing to tell", async () => {
  const repo = join(root, "with a space & more");
  const folder = join(root, "start", "renewal");
  const scripts = join(repo, "apps", "desktop", "scripts");
  for (const one of [scripts, folder]) fs.mkdirSync(one, { recursive: true });
  const told = join(root, "told.json");
  fs.writeFileSync(join(scripts, "app.mjs"), `import { renameSync, writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(told + ".new")}, JSON.stringify({ args: process.argv.slice(2), order: process.env.RENEW_ORDER }));
renameSync(${JSON.stringify(told + ".new")}, ${JSON.stringify(told)});
console.log("said");`);
  for (const hidden of [false, true]) {
    fs.rmSync(told, { force: true });
    await new World(folder).start({ id: "r", repo, way: "whole", hidden });
    for (let n = 0; n < 300 && !fs.existsSync(told); n++) await new Promise((done) => setTimeout(done, 100));
    assert.deepEqual(JSON.parse(fs.readFileSync(told, "utf8")), { args: hidden ? ["--background"] : [], order: "r" });
  }
  assert.match(fs.readFileSync(join(folder, "app.log"), "utf8"), /said/);
});
