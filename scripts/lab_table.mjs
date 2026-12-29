// One design of Think lab on a table, for somebody who tries its map the way a person would: the real window over a real
// daemon on a throwaway folder and the scripted engine, so no model is asked. It stays open and keeps what is done to it.
//
//   node scripts/lab_table.mjs <clinic|bakery|train|school> <port> [mouse|keys]
//
// Every act is one line of curl and answers with the path of a new picture of the window (1440 x 900, what the person sees):
//   curl -s localhost:PORT/job   -d '{"n":3}'                      says which job begins now: its acts are counted for you
//   curl -s localhost:PORT/look
//   curl -s localhost:PORT/point -d '{"at":[300,200]}'             the mouse rests there
//   curl -s localhost:PORT/click -d '{"at":[300,200]}'             "times":2 for a double click, "hold":900 to keep it pressed that many ms
//   curl -s localhost:PORT/drag  -d '{"from":[300,200],"to":[500,200]}'
//                                                                  "alt":true, "ctrl":true, "shift":true for a key held meanwhile;
//                                                                  "hold":1 for a picture before the button is let go
//   curl -s localhost:PORT/wheel -d '{"at":[300,200],"by":300}'    "ctrl":true for a pinch
//   curl -s localhost:PORT/type  -d '{"words":"Hello"}'            into what is being written in
//   curl -s localhost:PORT/key   -d '{"name":"Enter"}'             Escape, Tab, Insert, F2, ArrowDown, f ...; "alt", "ctrl", "shift"
//   curl -s localhost:PORT/wait  -d '{"s":3}'
//   curl -s localhost:PORT/end   -d '{}'                           closes it, writes the count and ends all it started
//
// A table for `keys` takes no act of the mouse. The pictures and the count (`log.json`) stay in a new folder under
// `runs/lab-table/`. Several tables run beside each other: only the port is yours to choose, the rest is any free one.
// The window is built once for the files as they are, and every table keeps the one it began with while they change.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { ask } from "./lab_try.mjs";
import { open } from "./lab_try_look.mjs";
import { ROOT, endAll, forget, sleep, start, throwaway } from "./stage.mjs";

const DESIGNS = ["clinic", "bakery", "train", "school"];
const [design, port, hand = "mouse"] = process.argv.slice(2);
if (!DESIGNS.includes(design) || !(Number(port) > 0) || !["mouse", "keys"].includes(hand)) {
  console.error("node scripts/lab_table.mjs <clinic|bakery|train|school> <port> [mouse|keys]");
  process.exit(2);
}
const held = (x) => (x.alt ? 1 : 0) + (x.ctrl ? 2 : 0) + (x.shift ? 8 : 0);
/** The longest a view may take to come to rest before it is pictured as it is: she may be leading over the map. */
const REST_MS = 5000;

const RUNS = join(ROOT, "runs", "lab-table");
const DESKTOP = join(ROOT, "apps", "desktop");
const began = Date.now();
const made = throwaway("athena-lab-table-");
let table = null;
let server = null;
/** Nothing stays behind, whichever way it ends. */
const close = async (code) => {
  server?.close();
  await table?.end().catch(() => null);
  endAll();
  await forget(made);
  process.exit(code);
};

/** Until neither the map nor a motion that ends by itself moves any more. */
async function rest(page) {
  const stands = `[...document.querySelectorAll("[data-twig], .lm-cv__world")].map((e) => e.style.transform).join() + document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity).length`;
  let was = null;
  let still = 0;
  await sleep(120);
  for (const until = Date.now() + REST_MS; Date.now() < until && still < 3; await sleep(60)) {
    const now = await page.eval(stands);
    still = now === was ? still + 1 : 0;
    was = now;
  }
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** The window built from the files as they are. Tables that start together wait for the first of them to build it. */
async function built() {
  const files = ["index.html", "athena.html", "vite.config.ts", "package.json"];
  for (const folder of ["src", "public", "scripts"])
    for (const f of readdirSync(join(DESKTOP, folder), { recursive: true, withFileTypes: true })) if (f.isFile()) files.push(join(f.parentPath, f.name).slice(DESKTOP.length + 1));
  const seen = files.sort().map((f) => [f, statSync(join(DESKTOP, f)).size, statSync(join(DESKTOP, f)).mtimeMs]);
  const dist = join(RUNS, "windows", createHash("sha256").update(JSON.stringify(seen)).digest("hex").slice(0, 12));
  mkdirSync(join(RUNS, "windows"), { recursive: true });
  const turn = `${dist}.pid`;
  while (!existsSync(dist)) {
    try {
      writeFileSync(turn, String(process.pid), { flag: "wx" });
    } catch {
      try {
        const by = Number(readFileSync(turn, "utf8"));
        // empty for the moment between its making and its writing
        if (by && !alive(by)) rmSync(turn, { force: true });
      } catch {
        // the one who had it is done
      }
      await sleep(200);
      continue;
    }
    const child = start(process.execPath, [join(DESKTOP, "node_modules/vite/bin/vite.js"), "build", "--outDir", `${dist}-${process.pid}`, "--logLevel", "error"], { cwd: DESKTOP });
    let told = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (b) => (told += b));
    const code = await new Promise((done) => child.once("close", done));
    try {
      if (code) throw new Error(`the window was not built:\n${told}`);
      renameSync(`${dist}-${process.pid}`, dist);
    } finally {
      rmSync(turn, { force: true });
    }
  }
  return dist;
}

async function sit() {
  // the port first: a table that cannot be reached starts nothing
  server = createServer();
  await new Promise((done, failed) => server.once("error", failed).listen(Number(port), "127.0.0.1", done));
  const [name] = Object.keys(ask("lay", join(made, "data"), "--design", design));
  table = await open({ data: join(made, "data"), size: [1440, 900], dist: await built() });
  const { page, said } = table;
  await table.go(name, "canvas");
  await page.until(`document.querySelector('[data-twig="heart"]')?.style.transform`);

  const shots = join(RUNS, `${design}-${hand}-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${port}`);
  mkdirSync(shots, { recursive: true });
  let n = 0;
  let job = 0;
  const log = [];
  const picture = async () => {
    await rest(page);
    const file = join(shots, `${String(++n).padStart(3, "0")}.png`);
    await page.shot(file);
    return [file, ...said.splice(0).map((b) => `(the window complained: ${b.slice(0, 200)})`)].join("\n");
  };
  const mouse = {
    point: ({ at }) => page.move(...at),
    click: async ({ at, times = 1, hold = 0, ...x }) => {
      if (!hold) return page.click(...at, times, held(x));
      let shown;
      await page.drag(at, at, 1, held(x), async () => {
        await sleep(hold);
        shown = await picture();
      });
      return `while it was pressed: ${shown}`;
    },
    drag: async ({ from, to, hold, ...x }) => {
      let shown;
      await page.drag(from, to, 24, held(x), async () => {
        if (hold) shown = await picture();
      });
      return shown && `before it was let go: ${shown}`;
    },
    wheel: ({ at, by, ctrl }) => page.wheel(at[0], at[1], by, 0, ctrl ? 2 : 0),
  };
  const acts = {
    job: ({ n: k }) => {
      if (!(k > 0)) throw new Error('say which: {"n":3}');
      job = k;
      return `job ${k}`;
    },
    look: () => {},
    wait: ({ s = 1 }) => sleep(Math.min(60, s) * 1000),
    ...mouse,
    type: ({ words }) => page.type(words),
    key: (x) => page.key(x.name, held(x)),
  };
  const count = () => {
    const out = {};
    for (const l of log) {
      if (["look", "job", "wait"].includes(l.what)) continue;
      const of = (out[l.job] ??= { acts: 0, points: 0 });
      if (l.what === "point") of.points++;
      else of.acts++;
    }
    return out;
  };

  // one act after the other, also when two are sent at once
  let before = Promise.resolve();
  const act = async (what, body) => {
    try {
      const x = body ? JSON.parse(body) : {};
      if (!Object.hasOwn(acts, what)) throw new Error(`there is: ${Object.keys(acts).join(", ")}, end`);
      if (hand === "keys" && Object.hasOwn(mouse, what)) throw new Error("this table is for the keyboard alone");
      const told = await acts[what](x);
      const text = [typeof told === "string" ? told : "", await picture()].filter(Boolean).join("\n");
      log.push({ at: new Date().toISOString().slice(11, 19), job, what, ...x, shot: n });
      return text;
    } catch (e) {
      return `that did not work: ${e.message}`;
    }
  };
  server.on("request", async (q, a) => {
    let body = "";
    for await (const c of q) body += c;
    const what = q.url.slice(1).split("?")[0];
    before = before.then(async () => {
      if (what !== "end") return void a.end(`${await act(what, body)}\n`);
      writeFileSync(join(shots, "log.json"), JSON.stringify({ design, hand, count: count(), log }, null, 1));
      a.end(`closed; acts by job: ${JSON.stringify(count())}\n${join(shots, "log.json")}\n`, () => void close(0));
    });
  });
  console.log(`${name} is on the table at ${port}, after ${((Date.now() - began) / 1000).toFixed(0)} s: ${await picture()}`);
}

sit().catch(async (e) => {
  console.error(e.code === "EADDRINUSE" ? `port ${port} is taken: choose another` : e.message);
  await close(1);
});
