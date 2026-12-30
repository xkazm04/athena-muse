// The views of Think lab, to be tried by hand: the real window in your browser over the real daemon, on a data folder
// of its own. The app's own data is never opened.
//
//   node scripts/lab_try.mjs                 the designs that were made for trying, on the engine they were made with.
//                                            It uses your plan when you answer; what you do stays for the next time
//   node scripts/lab_try.mjs --fresh         starts over from the designs as they were made
//   node scripts/lab_try.mjs --from DIR      other designs to start from: a data folder, which is copied
//   node scripts/lab_try.mjs --scripted      three invented designs and simulated answers; no model is asked
//   node scripts/lab_try.mjs --no-open       prints the address and opens no browser
//   node scripts/lab_try.mjs --view cards      opens on that view: canvas or cards
//
// Ctrl+C ends it. `up()` is for a script that drives the page itself (see `scripts/stage.mjs`).

import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ROOT, WIN, cleanEnv, endAll, freePort, python, serve, sleep, start } from "./stage.mjs";

const TRY = join(ROOT, "runs", "lab-try");
const SCRIPT = join("scripts", "lab_try.py");

/** The checkout this working copy belongs to: the designs made for trying stand in its vault, not in git. */
const main = () => dirname(resolve(ROOT, spawnSync("git", ["rev-parse", "--git-common-dir"], { cwd: ROOT, encoding: "utf8" }).stdout.trim()));
const MADE = () => join(main(), ".spark", "Spark", "studies", "lab-walks", "data");

/** The person's environment without keys and engine choices: the folder says which engine a design goes on with. */
function env(scripted) {
  const { ATHENA_ENGINE: _, ...rest } = cleanEnv();
  return scripted ? { ...rest, ATHENA_ENGINE: "scripted" } : rest;
}

export function ask(what, data, ...more) {
  const { status, stdout, stderr } = spawnSync(python(), [SCRIPT, what, data, ...more], { cwd: ROOT, env: env(true), encoding: "utf8" });
  if (status !== 0) throw new Error(`${what} did not work:\n${stderr}`);
  return JSON.parse(stdout.trim().split("\n").at(-1));
}

/** The app over `data`: { url, token, origin, designs: {name: id} }. With `scripted` the folder is made when it is
 *  not there; `ports` are for the daemon and the window, any two free ones when not given; `dist` is a window built
 *  before, instead of one that follows the files. End it with `endAll()` of stage.mjs. */
export async function up({ data, scripted = false, ports, dist }) {
  const designs = scripted && !existsSync(data) ? ask("seed", data) : ask("list", data);
  const [port, window] = ports ?? [await freePort(), await freePort()];
  const origin = `http://localhost:${window}`;
  const token = randomBytes(24).toString("base64url");
  let said = "";
  const hear = (child) => {
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (b) => (said += b));
    return child;
  };
  if (dist) await serve(dist, window);
  const vite = dist
    ? null
    : hear(
        start(process.execPath, [join(ROOT, "apps/desktop/node_modules/vite/bin/vite.js"), "--port", String(window), "--strictPort"], {
          cwd: join(ROOT, "apps/desktop"),
          env: { ...env(true), VITE_ATHENA_SHOWCASE: "1" },
        }),
      );
  const daemon = hear(
    start(python(), [SCRIPT, "serve", data, "--port", String(port), "--origin", origin, ...(scripted ? ["--scripted"] : [])], {
      cwd: ROOT,
      env: { ...env(scripted), ATHENA_TOKEN: token, PYTHONUNBUFFERED: "1" },
    }),
  );
  const url = `http://127.0.0.1:${port}`;
  const there = (at, headers = {}) => fetch(at, { headers }).then((r) => r.ok, () => false);
  for (let i = 0; !((await there(`${url}/health`, { Authorization: `Bearer ${token}` })) && (await there(origin))); i++) {
    if ((vite?.exitCode ?? null) !== null || daemon.exitCode !== null || i > 600) throw new Error(`it did not start:\n${said.replaceAll(token, "(token)")}`);
    await sleep(100);
  }
  return { url, token, origin, designs, pid: daemon.pid };
}

/** The window's address on one place of it. */
export const address = (d, hash = "#lab") => `${d.origin}/?daemon=${encodeURIComponent(d.url)}&token=${d.token}${hash}`;

async function run() {
  const { values } = parseArgs({ options: { from: { type: "string" }, fresh: { type: "boolean" }, scripted: { type: "boolean" }, "no-open": { type: "boolean" }, view: { type: "string" }, takes: { type: "boolean" } } });
  const from = values.from ? resolve(values.from) : MADE();
  const scripted = !!values.scripted;
  const data = join(TRY, scripted ? "scripted" : "data");
  if (values.fresh || values.from) rmSync(data, { recursive: true, force: true });
  mkdirSync(TRY, { recursive: true });
  if (!scripted && !existsSync(data)) {
    if (!existsSync(from)) throw new Error("the designs made for trying are not there yet; try --scripted, or name a folder with --from");
    cpSync(from, data, { recursive: true });
  }
  const d = await up({ data, scripted });
  const at = address(d, `${values.view ? `&view=${values.view}` : ""}${values.takes ? "&takes" : ""}#lab`);
  console.log(`\n  ${Object.keys(d.designs).length} designs: ${Object.keys(d.designs).join(", ")}`);
  console.log(`  ${scripted ? "Simulated answers, no model is asked." : "Real answers: your plan is used when you answer or say something."}`);
  console.log(`  Open ${at}\n  Ctrl+C ends it.\n`);
  if (!values["no-open"]) spawn(...(WIN ? ["rundll32", ["url.dll,FileProtocolHandler", at]] : [process.platform === "darwin" ? "open" : "xdg-open", [at]]), { stdio: "ignore", detached: true }).unref();
  const end = () => {
    endAll();
    process.exit(0);
  };
  process.on("SIGINT", end);
  process.on("SIGTERM", end);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  run().catch((e) => {
    console.error(e.message);
    endAll();
    process.exit(1);
  });
