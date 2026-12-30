// Starts the desktop app in a dev mode (ADR 0065). The words combine:
//   inspect    elements carry their source; in a window press ; then i, right-click to copy it
//   empty      a fresh data folder and fresh window storage, as a first-time person starts;
//              model keys and engine choices in the shell are left out, so the first run asks
//   keep-keys  with empty: keep the shell's model keys and engine choices
//   showcase   the five prototype projects on a fresh folder of their own, seeded by
//              scripts/showcase_fixture.py and played by the scripted engine, labelled simulated (ADR 0098);
//              no model key reaches it, and the window opens on the projects, not the first run
//   evening, month, years, many
//              a made-up life of that length (many: three years with fifty open projects) on a fresh folder of its own, to look at Home with (docs/features/home.md),
//              seeded by scripts/home_fixture.py and played like the showcase
//   sample     the sample world (docs/features/sample-world.md): one made-up life with something on every page, in the real
//              window beside the person's own app, under a name, a folder and a browser profile of its own. It stays as it
//              was left; closing the window ends all of it
//   fresh      with sample: throw that life away first and make it again
//   browser    with showcase, empty, sample or a life: the daemon and the window's dev server in a browser instead of the app
//   plan       say what would start, and start nothing
//   --background  starts hidden in the tray, as she was before she renewed herself (scripts/renew.mjs)
//   --own-data from a linked working copy: open the person's own data all the same. Without it such a copy is
//              refused them: builders work side by side in copies, and none of them belongs on that data
// With ATHENA_LIVE_FROM an empty run has her ears and her quick voice from that folder, and downloads neither
// (scripts/live_files.py).
// `pnpm app:inspect`, `pnpm app:empty`, `pnpm app:empty:inspect`, `pnpm app:empty:browser`, `pnpm app:showcase`,
// `pnpm app:showcase:browser`, `pnpm app:month`, `pnpm app:month:browser` and `pnpm app:sample` name the common ones.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launched, readJson, unfinished, working, writeWhole } from "../../../scripts/renew.mjs";

/** The made-up lives of scripts/home_fixture.py. */
export const LIVES = ["evening", "month", "years", "many"];
export const WORDS = ["inspect", "empty", "keep-keys", "showcase", ...LIVES, "sample", "fresh", "browser", "plan"];
/** The one flag: a linked working copy may open the person's own data. */
export const OWN_DATA = "--own-data";
/** The other: the app starts hidden in the tray. */
export const BACKGROUND = "--background";

/** What a first-time person has none of: the shell's engine keys, choices, models and addresses. */
export const ENGINE_ENV = [
  "META_API_KEY",
  "ANTHROPIC_API_KEY",
  "ATHENA_ENGINE",
  "ATHENA_MODEL",
  "META_MODEL",
  "META_BASE_URL",
  "ANTHROPIC_BASE_URL",
  "ATHENA_LOCAL_URL",
  "ATHENA_LOCAL_MODEL",
  "ATHENA_CLAUDE_TOOLS",
];

/** Where empty runs keep their data folders: one per run, the older ones cleared at the next. */
export const EMPTY_ROOT = join(tmpdir(), "athena-empty");
/** Where showcase runs keep theirs, apart from the empty runs' and never a person's own folder. */
export const SHOWCASE_ROOT = join(tmpdir(), "athena-showcase");
/** Where the made-up lives keep theirs. */
export const LIVES_ROOT = join(tmpdir(), "athena-lives");
/** A browser showcase: the daemon's loopback port, and the window's dev server. Of its own too: 1420 is the open app's. */
export const SHOWCASE_PORTS = { daemon: 8793, window: 1423 };
/** A browser's empty run: ports of its own, so that it stands beside an app that is open. */
export const EMPTY_PORTS = { daemon: 8791, window: 1421 };
/** A browser's made-up life, beside both of them. */
export const LIFE_PORTS = { daemon: 8792, window: 1422 };
/** The sample world's one folder: its data, its window's profile and its window's name. It is kept between runs. */
export const SAMPLE_ROOT = join(tmpdir(), "athena-sample");
/** The sample world's daemon and its window's dev server, beside all of the above. */
export const SAMPLE_PORTS = { daemon: 8861, window: 5861 };
/** What the sample's window is to the computer: another app than the person's, so neither shares a thing with the other. */
export const SAMPLE_APP = { identifier: "ai.athena.sample", productName: "Athena, the sample world" };
/** A variable that holds a secret or steers an engine, a service or this app: none reaches the sample
 *  (scripts/sample_walls.py closes the same wall again in the daemon). */
const SECRET = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?)(_|$)|^(ATHENA|VITE|TAURI|ANTHROPIC|CLAUDE|OPENAI|CODEX|META|XAI|GEMINI|GOOGLE|AWS|AZURE|GH|GITHUB|HF)_/i;
/** The sample's window finds this computer and nothing else, by name or through a proxy. */
const NO_WAY_OUT = '--host-resolver-rules="MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE *.localhost , EXCLUDE 127.0.0.1" --no-proxy-server --disable-background-networking --disable-component-update';

const NOT_FROM_A_COPY = [
  "This is a linked working copy, and this would open your own Athena data with the code in it.",
  "Try it on data of its own: pnpm -C apps/desktop app:empty (a first-time person) or app:showcase (five projects),",
  "or name a folder in ATHENA_DATA_DIR.",
  `To open your own data all the same, add ${OWN_DATA}.`,
].join("\n");

/** Whether `folder` is in a linked working copy (`git worktree add`): it has a git folder of its own beside the
 *  shared one. False where git cannot say. */
export function isLinked(folder) {
  try {
    const said = execFileSync("git", ["rev-parse", "--git-dir", "--git-common-dir"], { cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const [own, shared] = said.trim().split(/\r?\n/).map((p) => resolve(folder, p));
    return own !== shared;
  } catch {
    return false;
  }
}

/** A run's id from its start time: sortable, and safe in a folder name and a storage key. */
export function runId(now = new Date()) {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/**
 * What to start for `words`: the Tauri CLI's arguments, the environment, and for an empty run its data
 * folder and the names of the variables left out (never their values). `linked`: this is a linked working
 * copy, which is refused the person's own data. Pure.
 */
export function plan(given, env, { root, now = new Date(), linked = false } = {}) {
  const words = given.filter((w) => w !== OWN_DATA && w !== BACKGROUND);
  const unknown = words.filter((w) => !WORDS.includes(w));
  if (unknown.length) return { error: `Unknown word: ${unknown.join(", ")}. Use any of: ${WORDS.join(", ")}.` };
  const has = (w) => words.includes(w);
  if (has("keep-keys") && !has("empty")) return { error: "keep-keys only goes with empty." };
  if (has("fresh") && !has("sample")) return { error: "fresh only goes with sample: every other one is fresh by itself." };
  const lives = words.filter((w) => LIVES.includes(w));
  const fresh = [...["showcase", "empty", "sample"].filter(has), ...lives];
  if (fresh.length > 1) return { error: `${fresh[0]} starts its own fresh folder; leave out ${fresh.slice(1).join(" and ")}.` };
  if (has("browser") && !fresh.length) return { error: "browser only goes with showcase, empty, sample or a life." };
  const named = Object.entries(env).some(([k, v]) => k.toUpperCase() === "ATHENA_DATA_DIR" && v);
  if (linked && !fresh.length && !named && !given.includes(OWN_DATA)) return { error: NOT_FROM_A_COPY };
  if (has("sample")) return sample(has, env, root ?? SAMPLE_ROOT);
  const args = ["dev"];
  if (has("inspect")) args.push("--config", "src-tauri/tauri.inspect.conf.json");
  if (given.includes(BACKGROUND)) args.push("--", "--", BACKGROUND); // past the CLI and past cargo
  const out = { args, env: { ...env }, dataDir: null, run: null, left: [], fill: null, seed: null, daemon: null, browser: null, sample: null };
  if (fresh.length) {
    out.run = runId(now);
    out.dataDir = join(root ?? rootOf(words), out.run);
    out.env.ATHENA_DATA_DIR = out.dataDir;
    out.env.VITE_ATHENA_EMPTY_RUN = out.run;
    if (!has("keep-keys")) {
      // Windows spells a variable in any case; a copy of the environment keeps the spelling it found.
      for (const name of Object.keys(out.env)) {
        if (ENGINE_ENV.includes(name.toUpperCase())) {
          delete out.env[name];
          out.left.push(name);
        }
      }
    }
  }
  if (has("empty") && env.ATHENA_LIVE_FROM)
    out.fill = { command: "uv", args: ["run", "python", "scripts/live_files.py", "--from", env.ATHENA_LIVE_FROM, "--data", out.dataDir] };
  if (has("empty") && has("browser")) {
    const origin = `http://localhost:${EMPTY_PORTS.window}`;
    out.env.ATHENA_EXTRA_ORIGINS = origin;
    out.daemon = { command: "uv", args: ["run", "athena-daemon", "--data", out.dataDir, "--port", String(EMPTY_PORTS.daemon), "--no-peer"] };
    out.browser = { port: EMPTY_PORTS.window, origin };
  }
  if (has("showcase") || lives.length) {
    out.env.ATHENA_ENGINE = "scripted";
    out.env.VITE_ATHENA_SHOWCASE = "1";
    // no routine of a made-up life runs, or the first of them would change what is on the page
    if (lives.length) out.env.ATHENA_TWIN_POLL = "0";
    // Run from the repository's root, before the window: the five projects through the daemon's own code.
    const what = lives.length ? ["scripts/home_fixture.py", out.dataDir, lives[0]] : ["scripts/showcase_fixture.py", out.dataDir];
    out.seed = { command: "uv", args: ["run", "python", ...what] };
    if (has("browser")) {
      const ports = lives.length ? LIFE_PORTS : SHOWCASE_PORTS;
      const origin = `http://localhost:${ports.window}`;
      out.seed.args.push("--serve", String(ports.daemon), "--origin", origin);
      out.browser = { port: ports.window, origin };
    }
  }
  return out;
}

/** The sample world: the daemon and the dev server run first, and the window finds both. Pure. */
function sample(has, env, root) {
  const origin = `http://localhost:${SAMPLE_PORTS.window}`;
  const left = Object.keys(env).filter((name) => SECRET.test(name));
  const kept = Object.fromEntries(Object.entries(env).filter(([name]) => !left.includes(name)));
  const dataDir = join(root, "data"), conf = join(root, "window.conf.json");
  return {
    args: ["dev", "--no-watch", "--config", conf],
    env: {
      ...kept,
      ATHENA_DATA_DIR: dataDir,
      // Should its daemon end early the window says so: from here the shell finds no other one to start in its place.
      ATHENA_REPO: root,
      VITE_ATHENA_SHOWCASE: "1",
      WEBVIEW2_USER_DATA_FOLDER: join(root, "webview"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: [env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS, NO_WAY_OUT].filter(Boolean).join(" "),
    },
    dataDir,
    run: null,
    left,
    fill: null,
    seed: { command: "uv", args: ["run", "python", "scripts/sample_world.py", dataDir, "--serve", String(SAMPLE_PORTS.daemon), "--origin", origin] },
    daemon: null,
    browser: { port: SAMPLE_PORTS.window, origin },
    sample: { root, conf, fresh: has("fresh"), window: !has("browser"), inspect: has("inspect"), says: { ...SAMPLE_APP, build: { devUrl: origin, beforeDevCommand: "" } } },
  };
}

/** Where the runs of these words keep their folders. */
const rootOf = (words) => (words.includes("showcase") ? SHOWCASE_ROOT : words.includes("empty") ? EMPTY_ROOT : LIVES_ROOT);

/** Clears the data folders of earlier empty runs; one still open by an app is left. */
function clearEarlierRuns(root, keep) {
  let names = [];
  try {
    names = readdirSync(root);
  } catch {
    return;
  }
  for (const name of names) {
    if (name === keep) continue;
    try {
      rmSync(join(root, name), { recursive: true, force: true });
    } catch {
      // an empty app still running holds its folder; the next run tries again
    }
  }
}

/** The folder the shell keeps the person's own data in, or null when this start names another. */
export function ownFolder(env, app, platform = process.platform) {
  if (Object.entries(env).some(([k, v]) => k.toUpperCase() === "ATHENA_DATA_DIR" && v)) return null;
  const { identifier } = JSON.parse(readFileSync(join(app, "src-tauri", "tauri.conf.json"), "utf8"));
  if (platform === "win32") return env.APPDATA ? join(env.APPDATA, identifier) : null;
  if (platform === "darwin") return join(homedir(), "Library", "Application Support", identifier);
  return join(env.XDG_DATA_HOME || join(homedir(), ".local", "share"), identifier);
}

/**
 * Before a start on the person's own data: writes down which process this is, for a renewal of Athena, and has one that
 * was cut off finished first (ADR 0212). False when the app is not to be started here, because that will start it.
 */
export function goesOn(data, repo, env, begin = startHelper) {
  const folder = join(data, "renewal");
  if (!existsSync(data)) return true; // the first start ever
  mkdirSync(folder, { recursive: true });
  const order = unfinished(folder, repo);
  if (order && env.RENEW_ORDER !== order.id) {
    if (working(folder)) {
      console.log("Athena is renewing herself. She opens by herself when that is done.");
      return false;
    }
    const starts = order.step === "starting" || order.step === "back_starting";
    if (!starts) {
      begin(folder);
      console.log("Athena was cut off while she renewed herself. That is finished first; then she opens by herself.");
      return false;
    }
    begin(folder); // it only looks whether she stands
  }
  writeWhole(join(folder, "app.json"), JSON.stringify({ pid: process.pid, at: Date.now() }));
  return true;
}

/** Whether an Athena serves this data now, whoever started her. */
export async function serves(data) {
  const at = readJson(join(data, "daemon.json"));
  if (!at) return false;
  try {
    return (await fetch(`http://127.0.0.1:${at.port}/health`, { signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

/**
 * Whether she runs already, so that this start is one too many: one by Windows after a sign-in does nothing then, and
 * a person hears where she is. A start by a renewal comes after everything of hers has ended.
 */
export async function runsAlready(data, env, background) {
  if (env.RENEW_ORDER) return false;
  if (launched(join(data, "renewal"))) {
    if (!background) console.log("Athena runs already. If you do not see her, open her from the tray, beside the clock.");
    return true;
  }
  return background && (await serves(data));
}

/** The helper that carries on, from the copy that wrote the order, outliving this. */
function startHelper(folder) {
  const helper = join(folder, "renew.mjs");
  if (!existsSync(helper)) copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "scripts", "renew.mjs"), helper);
  const child =
    process.platform === "win32"
      ? spawn("cmd", ["/d", "/s", "/c", '"start "" /b "%RENEW_NODE%" "%RENEW_HELPER%" "%RENEW_FOLDER%" 1>nul 2>&1"'], {
          cwd: folder,
          env: { ...process.env, RENEW_NODE: process.execPath, RENEW_HELPER: helper, RENEW_FOLDER: folder },
          windowsVerbatimArguments: true,
          windowsHide: true, // a console of its own: closing this terminal does not end it
          stdio: "ignore",
        })
      : spawn(process.execPath, [helper, folder], { cwd: folder, detached: true, stdio: "ignore" });
  child.unref();
}

/** Runs one child to its end; answers its exit code. */
function run(command, args, options) {
  return new Promise((done) => {
    const child = spawn(command, args, { ...options, stdio: "inherit" });
    child.on("exit", (code, signal) => done(signal ? 1 : (code ?? 0)));
  });
}

/** Whether something on this computer answers at `port`. */
const taken = (port) =>
  new Promise((done) => {
    const socket = connect(port, "127.0.0.1", () => (socket.destroy(), done(true)));
    socket.on("error", () => done(false));
  });

/** Ends a child with all it started: on Windows ending `uv` or the Tauri CLI alone would leave theirs. */
function endTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
  else child.kill();
}

/** Opens the sample world and stays until its window is closed; answers the exit code. */
async function openSample(p, app, repo) {
  for (const port of Object.values(SAMPLE_PORTS))
    if (await taken(port)) {
      console.error(`Port ${port} is in use. The sample world is open already, or something else has it: close that first.`);
      return 2;
    }
  if (p.sample.fresh) rmSync(p.sample.root, { recursive: true, force: true, maxRetries: 12, retryDelay: 100 });
  mkdirSync(p.sample.root, { recursive: true });
  writeFileSync(p.sample.conf, JSON.stringify(p.sample.says));
  const children = [];
  const begin = (command, args, options) => {
    const child = spawn(command, args, { env: p.env, stdio: "inherit", ...options });
    children.push(child);
    return child;
  };
  const endAll = () => children.splice(0).reverse().forEach(endTree);
  process.once("exit", endAll);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => process.exit(130));
  const ended = (child) => new Promise((done) => (child.once("exit", (code) => done(code ?? 1)), child.once("error", () => done(1))));

  const daemon = begin(p.seed.command, p.seed.args, { cwd: repo, stdio: ["ignore", "pipe", "inherit"] });
  const gone = ended(daemon);
  let said = "";
  const ready = new Promise((done) =>
    daemon.stdout.on("data", (some) => {
      if (!p.sample.window) process.stdout.write(some); // the address to open, for a browser
      said = (said + some).slice(-400);
      if (said.includes("listening on")) done(null);
    }),
  );
  const early = await Promise.race([ready, gone]);
  if (early !== null) return early || 1;
  const vite = join(app, "node_modules", "vite", "bin", "vite.js");
  const pages = begin(process.execPath, [vite, "--port", String(p.browser.port), "--strictPort", ...(p.sample.inspect ? ["--config", "vite.inspect.config.mjs"] : [])], { cwd: app });
  const both = [gone, ended(pages)];
  if (p.sample.window) both.push(ended(begin(process.execPath, [join(app, "node_modules", "@tauri-apps", "cli", "tauri.js"), ...p.args], { cwd: app })));
  return Promise.race(both);
}

async function main() {
  const words = process.argv.slice(2);
  const app = join(dirname(fileURLToPath(import.meta.url)), "..");
  const p = plan(words, process.env, { linked: isLinked(app) });
  if (p.error) {
    console.error(p.error);
    process.exit(2);
  }
  const repo = join(app, "..", "..");
  const kind = words.includes("sample") ? "Sample" : words.includes("showcase") ? "Showcase" : words.includes("empty") ? "Empty" : "Made-up";
  if (words.includes("inspect")) console.log("Inspect mode: in a window press ; then i, then right-click an element.");
  if (p.dataDir) {
    console.log(p.run ? `${kind} run ${p.run}: data in ${p.dataDir}` : `${kind} world: data in ${p.dataDir}`);
    console.log(p.left.length ? `Left out of the environment: ${p.left.join(", ")}` : "No model keys in the environment.");
  }
  if (p.fill) console.log(`${p.fill.command} ${p.fill.args.join(" ")}`);
  const serves = p.seed ?? p.daemon;
  if (serves) console.log(`${serves.command} ${serves.args.join(" ")}`);
  if (p.browser) console.log(`vite --port ${p.browser.port}`);
  if (!p.browser || p.sample?.window) console.log(`tauri ${p.args.join(" ")}`);
  if (words.includes("plan")) return;
  if (p.sample) process.exit(await openSample(p, app, repo));
  if (p.dataDir) {
    clearEarlierRuns(rootOf(words), p.run);
    mkdirSync(p.dataDir, { recursive: true });
  }
  if (p.fill) {
    // it refuses the folder of an Athena somebody uses, which it knows by this name: this one nobody has used yet
    const filled = await run(p.fill.command, p.fill.args, { cwd: repo, env: { ...p.env, ATHENA_DATA_DIR: undefined } });
    if (filled !== 0) process.exit(filled);
  }
  if (p.browser) {
    // The seed serves the folder once it is seeded and prints the window's address; an empty folder is served as it
    // is, under a token of this run. Both stop together.
    if (p.daemon) p.env.ATHENA_TOKEN = randomBytes(24).toString("base64url");
    const daemon = spawn(serves.command, serves.args, { cwd: repo, env: p.env, stdio: "inherit" });
    const vite = join(app, "node_modules", "vite", "bin", "vite.js");
    const window = spawn(process.execPath, [vite, "--port", String(p.browser.port), "--strictPort"], { cwd: app, env: p.env, stdio: "inherit" });
    const stop = (code) => {
      daemon.kill();
      window.kill();
      process.exit(code);
    };
    daemon.on("exit", (code) => stop(code ?? 1));
    window.on("exit", (code) => stop(code ?? 0));
    process.on("SIGINT", () => stop(0));
    if (p.daemon) console.log(`open ${p.browser.origin}/?daemon=${encodeURIComponent(`http://127.0.0.1:${EMPTY_PORTS.daemon}`)}&token=${p.env.ATHENA_TOKEN}`);
    return;
  }
  if (p.seed) {
    const seeded = await run(p.seed.command, p.seed.args, { cwd: repo, env: p.env });
    if (seeded !== 0) process.exit(seeded);
  }
  const own = p.dataDir ? null : ownFolder(p.env, app);
  if (own && !isLinked(app) && (await runsAlready(own, process.env, process.argv.includes(BACKGROUND)))) return;
  if (own && !isLinked(app) && !goesOn(own, repo, process.env)) return;
  const cli = join(app, "node_modules", "@tauri-apps", "cli", "tauri.js");
  const child = spawn(process.execPath, [cli, ...p.args], { cwd: app, env: p.env, stdio: "inherit" });
  child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
