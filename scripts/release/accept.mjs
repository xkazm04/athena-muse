// The acceptance ladder: an installer is tried on this computer, from an empty folder to nothing left behind, and
// every rung says what it found (docs/features/packaging.md, ADR 0175).
//
//   node scripts/release/accept.mjs <installer> [--upgrade-from <older installer>] [--browser] [--as-administrator] [--spoil <name>] [--report <file>]
//
// The installer's manifest lies beside it, as the build leaves it. A rung is ok, FAILED, or COULD NOT VERIFY when it
// could not be tried; only a ladder with every rung ok ends with 0. Everything happens in a folder of its own with a
// data folder and a browser profile of its own, and is taken away again whatever happens. It refuses to run where an
// Athena is installed: the entry in Windows' list of apps is one per person, not one per folder.
//
// `--browser` adds the rung in which Athena opens a web page: it leaves a tab in a browser that is open already, and
// ends one that it started.
//
// `--as-administrator` is for a computer where everything runs with an administrator's rights, as on GitHub's: the
// browser in the window does not listen to the environment there, and is told by a policy of Windows how the ladder
// can look into the page. The policy names Athena.exe alone and is taken away at the end.
//
// `--spoil` breaks one thing the ladder is there to see, to show that it does: a run with it must fail.

import { spawn } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { createServer as createPages } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { IDENTITY, PROGRAM, filesIn, hostArch, readJson, sha256, sizeOf } from "./cells.mjs";
import { machineOf } from "./pe.mjs";
import { TASK, callerAt, cameFrom, crashOf, found, hasTask, isRunning, startedSince, listenerAt, runningFrom, sleep, system, traces, windowOf } from "./windows.mjs";

/** An installer or uninstaller that takes longer has stopped at something. */
const INSTALL_MS = 10 * 60_000;
/** From the double click to a service that answers: a first start on a slow, emulated runner is most of it. */
const START_MS = 180_000;
/** From closing the window, or ending the uninstaller, to nothing left that runs or lies there. */
const GONE_MS = 60_000;
const READ_MS = 60_000;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { "upgrade-from": { type: "string" }, browser: { type: "boolean" }, "as-administrator": { type: "boolean" }, spoil: { type: "string" }, report: { type: "string" } },
});

/** What `--spoil` can break, each done to the installed tree right after the first installation, or where it is named. */
const SPOILS = {
  byte: (at) => appendFileSync(join(at, "runtime", "LICENSE.txt"), " "),
  missing: (at) => rmSync(join(at, "runtime", "Lib", "site-packages", "athena", "server.py")),
  extra: (at) => writeFileSync(join(at, "runtime", "left.txt"), "not in the manifest"),
  // the runtime is not where the program looks: it must say so, and must not find another Python
  runtime: (at) => renameSync(join(at, "runtime", "python.exe"), join(at, "runtime", "python-away.exe")),
  // the reader of files does not start
  worker: (at) => writeFileSync(join(at, "runtime", "Lib", "site-packages", "athena", "intake", "worker.py"), "raise SystemExit(3)\n"),
  // the module's bytecode is trusted as it is, so without it the source counts
  bridge: (at) => {
    const athena = join(at, "runtime", "Lib", "site-packages", "athena");
    writeFileSync(join(athena, "link_bridge.py"), "raise SystemExit(3)\n");
    rmSync(join(athena, "__pycache__", "link_bridge.cpython-312.pyc"));
  },
};
/** Those done at a rung of their own, by the rung. */
const SPOILS_LATER = ["writes", "forgets", "process", "busy", "foreign", "task", "profile", "data"];

function usage(words) {
  console.error(words);
  process.exit(2);
}
if (process.platform !== "win32") usage("the ladder is for Windows");
if (positionals.length !== 1) usage("node scripts/release/accept.mjs <installer> [--upgrade-from <older installer>] [--browser] [--as-administrator] [--spoil <name>] [--report <file>]");
if (opt.spoil && !Object.hasOwn(SPOILS, opt.spoil) && !SPOILS_LATER.includes(opt.spoil)) usage(`--spoil takes ${[...Object.keys(SPOILS), ...SPOILS_LATER].join(", ")}`);

/** An installer with the manifest that lies beside it. */
function candidate(path) {
  const installer = resolve(path);
  const manifest = installer.replace(/-setup\.exe$/, ".manifest.json");
  for (const f of [installer, manifest]) if (!existsSync(f)) usage(`${f} is not there`);
  const { installer: sum, ...rest } = readJson(manifest);
  return { ...rest, installer, sum, name: basename(installer) };
}
const now = candidate(positionals[0]);
const first = opt["upgrade-from"] ? candidate(opt["upgrade-from"]) : now;
if (first.arch !== now.arch) usage("the older installer is for another processor");

const here = found(traces());
if (here.length) usage(`Athena is installed here, or something of it is left, and the ladder would touch it. Nothing was done.\n${here.join("\n")}`);

const POLICY = "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments";
const ofPolicy = (word, ...more) => system("reg.exe", [word, POLICY, "/v", `${PROGRAM}.exe`, ...more]);
if (opt["as-administrator"] && ofPolicy("query").code === 0) usage(`${POLICY} says something about ${PROGRAM}.exe already. Nothing was done.`);

const host = hostArch();
const emulated = now.arch === "x64" && host === "arm64";
const mode = emulated ? "verified-under-emulation" : "verified-natively";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "athena accept ")));
const at = join(root, "an install", PROGRAM);
const data = join(root, "data");
const profile = join(root, "webview");
const temp = join(root, "temp");
for (const dir of [data, temp]) mkdirSync(dir, { recursive: true });
const python = join(at, "runtime", "python.exe");
const program = join(at, `${PROGRAM}.exe`);
/** What the installers start with: a person's own environment, with nothing of a development copy, and TEMP in here. */
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ATHENA_|PYTHON|VIRTUAL_ENV|UV_|WEBVIEW2_|TAURI_)|_API_KEY$|^(TEMP|TMP)$/i.test(k)));
Object.assign(env, { TEMP: temp, TMP: temp });

// ---- the rungs ---------------------------------------------------------------------------------------------------

const rungs = [];
class NotTried extends Error {}
const must = (is, words) => {
  if (!is) throw new Error(words);
};
/** One rung. It is not tried when one it stands on is not ok. */
async function rung(name, needs, work) {
  const began = Date.now();
  const line = { rung: name, verdict: "ok", said: "" };
  const under = needs.filter((n) => rungs.find((r) => r.rung === n)?.verdict !== "ok");
  try {
    if (under.length) throw new NotTried(`it stands on: ${under.join(", ")}`);
    line.said = (await work()) ?? "";
  } catch (e) {
    line.verdict = e instanceof NotTried ? "COULD NOT VERIFY" : "FAILED";
    line.said = e.message;
  }
  line.seconds = Math.round((Date.now() - began) / 100) / 10;
  rungs.push(line);
  console.log(`${line.verdict.padEnd(16)} ${name} (${line.seconds} s)${line.said ? `: ${line.said}` : ""}`);
}
const several = (words) => `${words.slice(0, 8).join("; ")}${words.length > 8 ? `; and ${words.length - 8} more` : ""}`;
async function until(what, ms, ask) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
    const got = await ask();
    if (got) return got;
  }
  throw new Error(`${what} did not come about in ${ms / 1000} s`);
}

// ---- what a person does ------------------------------------------------------------------------------------------

/** Runs an installer or the uninstaller; what it ended with, and what it said. */
function installing(file, args) {
  return new Promise((done, failed) => {
    // NSIS takes /D= as the rest of the line, unquoted, spaces and all
    const child = spawn(file, args, { env, cwd: temp, windowsVerbatimArguments: true, argv0: `"${file}"` });
    let said = "";
    child.stdout.on("data", (b) => (said += b));
    child.stderr.on("data", (b) => (said += b));
    const late = setTimeout(() => {
      system("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"]);
      failed(new Error(`${basename(file)} did not end in ${INSTALL_MS / 60_000} minutes`));
    }, INSTALL_MS);
    child.on("error", (e) => (clearTimeout(late), failed(e)));
    child.on("exit", (code) => (clearTimeout(late), setTimeout(() => done({ code, said: said.trim() }), 200)));
  });
}

/** What is not as the manifest says in the installed tree. */
function differing(manifest) {
  const wrong = [];
  const listed = new Map(manifest.files.map((f) => [f.path, f]));
  const made = new Map(manifest.made_at_install.map((f) => [f.path, f]));
  const there = new Set(filesIn(at));
  for (const f of there) if (!listed.has(f) && !made.has(f)) wrong.push(`${f} is not in the manifest`);
  for (const f of [...listed.values(), ...made.values()]) {
    const file = join(at, f.path);
    if (!there.has(f.path)) wrong.push(`${f.path} is missing`);
    else if (f.sha256 && (sizeOf(file) !== f.size || sha256(file) !== f.sha256)) wrong.push(`${f.path} is another file`);
    else if (f.machine && machineOf(file) !== f.machine) wrong.push(`${f.path} is for ${machineOf(file)}`);
  }
  return wrong;
}
function tree(manifest) {
  const wrong = differing(manifest);
  must(!wrong.length, several(wrong));
  return `${manifest.files.length} files as in the manifest, ${manifest.files.filter((f) => f.machine).length} programs for ${manifest.arch}`;
}

const freePort = () =>
  new Promise((done, failed) => {
    const probe = createServer();
    probe.once("error", failed).listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });

/** What the page answers to `expression`, over the browser's own debugging door. */
async function inPage(door, expression) {
  const pages = await fetch(`http://127.0.0.1:${door}/json`).then((r) => r.json(), () => []);
  const page = pages.find((p) => p.type === "page" && /^https?:\/\/tauri\.localhost/.test(p.url));
  if (!page) return undefined;
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try {
    return await new Promise((done, failed) => {
      const late = setTimeout(() => done(undefined), 10_000);
      ws.onerror = () => failed(new Error("the page did not answer"));
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
      ws.onmessage = (m) => (clearTimeout(late), done(JSON.parse(m.data).result?.result?.value));
    });
  } catch {
    return undefined;
  } finally {
    ws.close();
  }
}

let app = null;
let service = null;
let door = 0;
let browser = null;
let opened = null;
/** Starts the installed program as a double click does, except that it finds nothing on its path but Windows. */
async function start() {
  door = await freePort();
  const windows = process.env.SystemRoot ?? "C:\\Windows";
  const bare = Object.fromEntries(Object.entries(env).filter(([k]) => !/^path$/i.test(k)));
  // the program's own data folder does not move the browser's: that one lies under the person's local data, by the
  // app's identity, unless the browser is told otherwise
  if (opt.spoil !== "profile") bare.WEBVIEW2_USER_DATA_FOLDER = profile;
  Object.assign(bare, { PATH: join(windows, "System32"), ATHENA_DATA_DIR: data, ATHENA_ENGINE: "scripted", WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${door}` });
  if (opt["as-administrator"]) {
    const put = ofPolicy("add", "/d", `--remote-debugging-port=${door}`, "/f");
    must(put.code === 0, `the policy could not be written: ${put.out}`);
  }
  const since = new Date();
  let last = "";
  app = spawn(program, [], { env: bare, cwd: temp, stdio: ["ignore", "ignore", "pipe"] });
  app.once("error", () => undefined);
  app.stderr.on("data", (b) => (last = `${last}${b}`.slice(-1500)));
  const ended = async () => {
    const code = app.exitCode;
    // Windows writes a crash down a moment after it
    const crash = code > 255 ? await until("a record of the crash", 15_000, () => crashOf(`${PROGRAM}.exe`, since)).catch(() => "Windows wrote nothing down") : "";
    return [`the program ended with ${code === null ? code : `0x${code.toString(16)}`}`, crash, last.trim()].filter(Boolean).join("; ");
  };
  /** How far a start came that did not come to its end. */
  const soFar = async () => {
    const pages = await fetch(`http://127.0.0.1:${door}/json`).then((r) => r.json(), () => null);
    const shook = existsSync(join(data, "daemon.json"));
    return [
      `runs: ${runningFrom(at).map((p) => basename(p.path)).join(", ") || "nothing"}`,
      `the browser's part: ${pages ? pages.map((p) => `${p.type} ${p.url}`).join(", ") || "no page" : "does not answer"}`,
      `the service ${shook ? "is up" : "has not said that it is up"}`,
      `the window: ${windowOf(app.pid) ?? "none"}`,
      last.trim(),
    ].filter(Boolean).join("; ");
  };
  const said = await until("a window with the service behind it", START_MS, async () => {
    if (!app.pid || app.exitCode !== null) throw new Error(await ended());
    return inPage(door, `window.__TAURI_INTERNALS__?.invoke("daemon_info").then((d) => ({ url: d.url, token: d.token }), (e) => ({ why: e.why, words: e.words }))`);
  }).catch(async (e) => {
    throw new Error(app.exitCode === null ? `${e.message} (${await soFar()})` : e.message);
  });
  must(!said.why, `the window says the service is not there (${said.why}): ${said.words}`);
  service = said;
  const port = Number(new URL(said.url).port);
  const answer = await fetch(`${said.url}/health`);
  must(answer.ok, `/health answered ${answer.status}`);
  const owner = listenerAt(port);
  const running = runningFrom(at);
  const answering = running.find((p) => p.pid === owner);
  must(answering?.path.toLowerCase() === python.toLowerCase(), `/health is answered by process ${owner}, which is not ${python}`);
  const title = await until("a window on the screen", START_MS, () => windowOf(app.pid));
  await until("a page with something in it", START_MS, () => inPage(door, `document.body.innerText.trim().length > 0`));
  return `the window "${title}" is there, and /health is answered by the installed ${basename(python)} (process ${owner})`;
}
/** Closes the window as its cross does, and waits until nothing of the installation runs. */
async function close() {
  system("taskkill.exe", ["/PID", String(app.pid)]); // without /F it asks the window to close
  await until("the end of everything that runs from the install folder", GONE_MS, () => runningFrom(at).filter((p) => p.pid !== bridge?.pid).length === 0);
  app = null;
  return "nothing of the app runs on";
}

/** A link in the window, as a click on it: the page is asked for by a browser, and that is no child of Athena's, or
 *  the installer would end it with her, and itself when it was started from there. */
async function opensPage() {
  const since = new Date();
  let caller = null;
  const pages = createPages((ask, answer) => {
    caller ??= callerAt(ask.socket.remotePort);
    answer.setHeader("Content-Type", "text/html");
    answer.end("<title>Athena's ladder</title><p>Athena's acceptance ladder opened this page. It can be closed.");
  });
  await new Promise((done) => pages.listen(0, "127.0.0.1", done));
  try {
    const url = `http://127.0.0.1:${pages.address().port}/`;
    const said = await inPage(door, `window.__TAURI_INTERNALS__.invoke("open_link", { url: ${JSON.stringify(url)} }).then(() => "opened", (e) => String(e))`);
    must(said === "opened", `the window said: ${said}`);
    browser = await until("a browser that asks for the page", START_MS, () => caller);
    await until("a browser that is on its own", 15_000, () => !cameFrom(browser).includes(app.pid)).catch(() => {
      throw new Error(`the browser (process ${browser}) is Athena's child, and would be ended with her`);
    });
    opened = startedSince(browser, since);
    return `process ${browser} asked for it, and is not hers`;
  } finally {
    pages.closeAllConnections();
    pages.close();
  }
}

const asking = async (path, options = {}) => {
  const answer = await fetch(`${service.url}${path}`, { ...options, headers: { Authorization: `Bearer ${service.token}`, ...options.headers } });
  const text = await answer.text();
  must(answer.ok, `${path} answered ${answer.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
};

const WORDS = "Eight chairs for the evening";
/** A PDF of one page with one line. */
function pdf() {
  const draw = `BT /F 12 Tf 60 700 Td (${WORDS}) Tj ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Count 1/Kids[3 0 R]>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F 4 0 R>>>>/Contents 5 0 R>>",
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    `<</Length ${draw.length}>>stream\n${draw}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const places = objects.map((o, i) => {
    const place = out.length;
    out += `${i + 1} 0 obj${o}endobj\n`;
    return place;
  });
  const table = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}`;
  return `${out}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF\n`;
}
let kept = null;
/** A small PDF through the service, whose reader is a program of its own: the same Python, started once more. */
async function reads() {
  const space = await asking("/spaces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Ladder" }) });
  const item = await asking(`/spaces/${space.id}/files?name=chairs.pdf`, { method: "POST", body: pdf() });
  kept = `/spaces/${space.id}/files/${item.id}/read`;
  return readBack();
}
async function readBack() {
  let last = "";
  await until("a file that is read", READ_MS, async () => {
    last = await fetch(`${service.url}${kept}`, { headers: { Authorization: `Bearer ${service.token}` } }).then((r) => r.text());
    return last.includes(WORDS);
  }).catch((e) => {
    throw new Error(`${e.message}: ${last.slice(0, 300)}`);
  });
  return `the line of the PDF came back: "${WORDS}"`;
}

let bridge = null;
let settings = null;
/** The bridge another app keeps open, started by the settings a person pastes there: a link is made for them once. */
async function bridged() {
  if (!settings) {
    const link = await asking("/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label: "Ladder", tools: ["projects_list"] }) });
    settings = JSON.parse((await asking(`/links/${link.id}/config`)).claude_desktop).mcpServers.athena;
  }
  must(settings.command.toLowerCase() === python.toLowerCase(), `the settings start ${settings.command}, not ${python}`);
  bridge = spawn(settings.command, settings.args, { env, cwd: temp });
  let said = "";
  bridge.on("error", (e) => (said += e.message));
  bridge.stdout.on("data", (b) => (said += b));
  bridge.stderr.on("data", (b) => (said += b));
  bridge.stdin.on("error", () => undefined);
  bridge.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "ladder", version: "1" } } })}\n`);
  await until("the bridge's hello", READ_MS, () => {
    must(bridge.pid && bridge.exitCode === null, `the bridge ended with ${bridge.exitCode}: ${said.slice(0, 300)}`);
    return /"serverInfo"/.test(said);
  });
  return "it says hello, and stays open";
}

/** An entry in the Task Scheduler as the app makes it, for the program `starts`; with no hour, it never runs. */
function plant(starts) {
  const file = join(temp, "task.xml");
  const code = "import sys; from pathlib import Path; from athena.standing.backstop import task_xml; Path(sys.argv[2]).write_text(task_xml(sys.argv[1], [], None), encoding='utf-16')";
  const made = spawnedNow(python, ["-I", "-B", "-c", code, starts, file]);
  must(made.code === 0, `the entry could not be written: ${made.out}`);
  const put = system("schtasks.exe", ["/Create", "/TN", TASK, "/XML", file, "/F"]);
  must(put.code === 0 && hasTask(), `the entry could not be made: ${put.out}`);
}
const spawnedNow = (file, args) => system(file, args, { env, cwd: temp });

/** The data folder as it is: every file with what is in it. */
const dataNow = () => new Map(filesIn(data).map((f) => [f, sha256(join(data, f))]));

// ---- the ladder --------------------------------------------------------------------------------------------------

/** The shell makes the browser's usual folder before it hears of another one. An empty one is all that comes of it. */
function dropEmpty() {
  const { profile: usual } = traces();
  if (usual && !readdirSync(usual).length) rmdirSync(usual);
}

async function climb() {
  const install = "installs into a folder with a space";
  if (now.arch === "arm64" && host === "x64") {
    await rung("refuses a computer with another processor, with words", [], async () => {
      const got = await installing(now.installer, ["/S", `/D=${at}`]);
      must(got.code === 2 && /ARM/.test(got.said), `it ended with ${got.code} and said "${got.said}"`);
      must(!existsSync(at) && !found(traces()).length, `it left ${several(found(traces()))}`);
      return got.said;
    });
    await rung(install, [], () => {
      throw new NotTried("this computer cannot run it; it wants one with an ARM64 processor");
    });
    return;
  }

  await rung(install, [], async () => {
    const got = await installing(first.installer, ["/S", `/D=${at}`]);
    must(got.code === 0, `it ended with ${got.code}: ${got.said}`);
    must(existsSync(program), `${program} is not there`);
    SPOILS[opt.spoil]?.(at);
    return first.name;
  });
  await rung("the tree is the manifest's", [install], () => tree(first));
  await rung("Windows lists it", [install], () => listed(first));
  const starts = "starts, and its own Python answers, with nothing but Windows on the path";
  await rung(starts, [install], start);
  const pdfs = "reads a PDF in a process of its own";
  await rung(pdfs, [starts], reads);
  const bridges = "the bridge for other apps starts from the settings she gives";
  await rung(bridges, [starts], bridged);
  await rung("nothing was written into the install folder", [starts], () => {
    if (opt.spoil === "writes") writeFileSync(join(at, "runtime", "Lib", "left.pyc"), "");
    const wrong = differing(first).filter((w) => /not in the manifest|another file/.test(w));
    must(!wrong.length, several(wrong));
  });

  const opens = "a page she opens is in a browser that is not hers";
  if (opt.browser) await rung(opens, [starts], opensPage);

  const over = first === now ? "installs again over a running copy" : `installs over a running ${first.version}`;
  await rung(over, [starts], async () => {
    must(runningFrom(at).length >= 2, "nothing runs to install over");
    const old = runningFrom(at).map((p) => p.pid);
    const stray = join(at, "runtime", "Lib", "site-packages", "of_an_older_version.py");
    writeFileSync(stray, "left = 1\n");
    const got = await installing(now.installer, ["/S"]); // it finds the folder itself, as a person's does
    must(got.code === 0, `it ended with ${got.code}: ${got.said}`);
    must(!existsSync(stray), "a file of the older version is still there");
    const on = runningFrom(at).filter((p) => old.includes(p.pid));
    must(!on.length, `the older one still runs: ${several(on.map((p) => p.path))}`);
    app = bridge = null;
    if (browser) must(isRunning(browser), "the browser with the page went with it");
    return "what ran was ended, and nothing of the older one is left";
  });
  await rung("the tree is the new manifest's", [over], () => tree(now));
  await rung("Windows lists the new one", [over], () => listed(now));
  const again = "starts again with what the person had";
  await rung(again, [over, pdfs], async () => {
    if (opt.spoil === "forgets") for (const f of filesIn(data).filter((f) => f.startsWith("athena.db"))) rmSync(join(data, f));
    await start();
    return readBack();
  });
  const closes = "closing the window ends it";
  await rung(closes, [again], async () => {
    if (opt.spoil === "process") spawn(python, ["-c", "import time; time.sleep(600)"], { env, stdio: "ignore" }).on("error", () => undefined);
    return close();
  });

  await rung("a file another program holds open stops an installation before it changes anything", [closes], async () => {
    const held = openSync(join(at, "runtime", "python312.dll"), "r");
    try {
      if (opt.spoil === "busy") closeSync(held);
      else readSync(held, Buffer.alloc(1));
      const got = await installing(now.installer, ["/S"]);
      must(got.code === 2, `it ended with ${got.code}: ${got.said}`);
      must(/open/.test(got.said), `it did not say why: "${got.said}"`);
      tree(now);
      return got.said;
    } finally {
      if (opt.spoil !== "busy") closeSync(held);
    }
  });

  const foreign = "the uninstaller's word leaves an entry that starts another program";
  await rung(foreign, [over], () => {
    plant(opt.spoil === "foreign" ? program : join(root, "elsewhere", `${PROGRAM}.exe`));
    const got = spawnedNow(python, ["-I", "-B", "-m", "athena.standing.backstop", "--forget", program, "--identity", IDENTITY]);
    must(got.code === 0, got.out);
    must(hasTask(), "it was taken away");
  });
  const removes = "uninstalls, with the bridge open";
  let before = new Map();
  await rung(removes, [over, bridges], async () => {
    await bridged();
    if (app) await close();
    plant(opt.spoil === "task" ? join(root, "elsewhere", `${PROGRAM}.exe`) : program);
    before = dataNow();
    const got = await installing(join(at, "uninstall.exe"), ["/S"]);
    must(got.code === 0, `it ended with ${got.code}: ${got.said}`);
    // it goes on from a copy of itself in TEMP, so that it can take its own file away
    await until("an empty place", GONE_MS, () => !existsSync(at)).catch(() => {
      throw new Error(`still there: ${several(filesIn(at))}`);
    });
    bridge = null;
  });
  await rung("nothing of it is left in Windows", [removes], async () => {
    dropEmpty();
    await until("a clean computer", 10_000, () => !found(traces()).length).catch(() => undefined);
    const left = found(traces());
    must(!left.length, several(left));
    return "no entry among the apps, no shortcut, no scheduled task, no data or browser profile outside the ladder's own folder";
  });
  await rung("what the person had is untouched", [removes], () => {
    if (opt.spoil === "data") rmSync(join(data, [...before.keys()].find((f) => f.endsWith(".db"))));
    const after = dataNow();
    const wrong = [...before].flatMap(([f, sum]) => (after.get(f) === sum ? [] : [`${f} is ${after.has(f) ? "another file" : "gone"}`]));
    must(before.size && !wrong.length, before.size ? several(wrong) : "there was no data to look at");
    return `${before.size} files, each as it was`;
  });
}

function listed(manifest) {
  const { listed: entry, menu } = traces();
  must(entry, "it is not in the list of apps");
  must(entry.DisplayName === PROGRAM && entry.Publisher === "Athena", `it is listed as "${entry.DisplayName}" by "${entry.Publisher}"`);
  must(entry.DisplayVersion === manifest.version, `it is listed as ${entry.DisplayVersion}, not ${manifest.version}`);
  must(entry.InstallLocation.replaceAll('"', "").toLowerCase() === at.toLowerCase(), `it is listed at ${entry.InstallLocation}`);
  must(menu, "it is not in the Start menu");
  return `${entry.DisplayName} ${entry.DisplayVersion}, by ${entry.Publisher}`;
}

/** Takes away whatever this run made; says what it could not. Everything it touches is this run's: there was no Athena. */
async function clean() {
  const wrong = [];
  const step = async (work) => {
    try {
      await work();
    } catch (e) {
      wrong.push(e.message);
    }
  };
  await step(async () => {
    for (const p of runningFrom(root)) system("taskkill.exe", ["/PID", String(p.pid), "/T", "/F"]);
  });
  const uninstaller = join(at, "uninstall.exe");
  if (existsSync(uninstaller))
    await step(async () => {
      await installing(uninstaller, ["/S"]);
      // it works from a copy of itself in TEMP, and what is looked at below is not settled before that copy ends
      await until("the end of the uninstaller", GONE_MS, () => !runningFrom(root).length);
    });
  await step(() => {
    if (hasTask()) system("schtasks.exe", ["/Delete", "/TN", TASK, "/F"]);
  });
  await step(() => {
    if (opt["as-administrator"] && ofPolicy("query").code === 0) must(ofPolicy("delete", "/f").code === 0, `${POLICY} still names ${PROGRAM}.exe`);
  });
  let left = {};
  await step(() => {
    left = traces();
    if (left.listed) system("reg.exe", ["delete", `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PROGRAM}`, "/f"]);
    if (left.remembered) system("reg.exe", ["delete", `HKCU\\Software\\${PROGRAM}\\${PROGRAM}`, "/f"]);
  });
  for (const f of [left.menu, left.desktop]) if (f) await step(() => rmSync(f, { force: true, maxRetries: 20, retryDelay: 500 }));
  await step(() => {
    // the browser's folder was not there before, so what is in it is of this run; anything else is not known here
    if (left.profile && readdirSync(left.profile).every((f) => f === "EBWebView")) {
      rmSync(left.profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
      left.profile = null;
    }
    for (const f of [left.data, left.profile, left.usual]) if (f) wrong.push(`${f} was not there before, and was left to be looked at`);
  });
  await step(async () => {
    for (const p of runningFrom(root)) system("taskkill.exe", ["/PID", String(p.pid), "/T", "/F"]);
    // a browser that only the ladder's page started has its own things in the ladder's TEMP; one that ran before stays
    if (opened) system("taskkill.exe", ["/PID", String(opened), "/T", "/F"]);
    // the browser lets go of its profile a moment after the window
    await until("the end of the ladder's own folder", GONE_MS, () => {
      try {
        rmSync(root, { recursive: true, force: true });
      } catch {
        return false;
      }
      return !existsSync(root);
    }).catch((e) => {
      throw new Error(`${e.message}; still there: ${several(readdirSync(root, { recursive: true }).slice(0, 9)) || "the empty folder"}`);
    });
  });
  return wrong;
}

console.log(`${now.name} (${now.version}, ${now.arch}) on an ${host} computer: ${mode}${opt.spoil ? `, with "${opt.spoil}" spoiled on purpose` : ""}`);
const began = Date.now();
let cleaning = null;
const cleaned = () => (cleaning ??= clean());
process.on("SIGINT", () => void cleaned().then(() => process.exit(130)));
process.on("uncaughtException", (e) => {
  console.error(e.stack);
  void cleaned().then(() => process.exit(1));
});
try {
  await rung("the installer is the one its manifest describes", [], () => {
    must(sha256(now.installer) === now.sum, "its bytes are others");
    must(first === now || sha256(first.installer) === first.sum, "the older one's bytes are others");
  });
  await climb();
} catch (e) {
  rungs.push({ rung: "the ladder itself", verdict: "FAILED", said: e.stack, seconds: 0 });
  console.log(`FAILED           the ladder itself: ${e.stack}`);
} finally {
  await rung("the ladder cleaned up after itself", [], async () => {
    const left = await cleaned();
    must(!left.length, several(left));
  });
}
const bad = rungs.filter((r) => r.verdict !== "ok");
const seconds = Math.round((Date.now() - began) / 1000);
const verdict = bad.length ? `not verified: ${bad.length} of ${rungs.length} rungs` : mode;
if (opt.report) {
  mkdirSync(dirname(resolve(opt.report)), { recursive: true });
  writeFileSync(opt.report, `${JSON.stringify({ installer: now.name, sha256: now.sum, version: now.version, arch: now.arch, host, verdict, on: new Date().toISOString().slice(0, 10), seconds, ...(first === now ? {} : { upgrade_from: first.version }), ...(opt.spoil ? { spoiled: opt.spoil } : {}), rungs }, null, 1)}\n`);
}
console.log(`${verdict}, in ${seconds} s`);
process.exit(bad.length ? 1 : 0);
