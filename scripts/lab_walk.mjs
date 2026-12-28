// One walk through a design on the canvas with a real mouse and real keys, in the real window over a throwaway daemon and
// the scripted engine: no model is asked. Under a minute.
//
//   node scripts/lab_walk.mjs                      walks, and says what did not hold
//   node scripts/lab_walk.mjs --out DIR            and takes a picture after each step
//   node scripts/lab_walk.mjs --look pages --size 1280x720 --theme light --only move,undo
//
// A step is [name, async (w) => what one should know of it]. It throws, or calls `w.holds`, for what is not as it should
// be. Add yours to STEPS: they are walked in this order, and each begins where the one before it ended.

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { open } from "./lab_try_look.mjs";
import { endAll, sleep } from "./stage.mjs";

const DESIGN = "Lighthouse keepers";
const [ALT, CTRL, SHIFT] = [1, 2, 8];

/** What one has in hand on the way. */
function walker(app, base) {
  const { page, d } = app;
  const w = {
    ...app,
    faults: [],
    holds: (what, ok, more = "") => void (ok || w.faults.push(`${w.step}: ${what}${more === "" ? "" : ` (${typeof more === "string" ? more : JSON.stringify(more)})`}`)),
    /** Until nothing moves. */
    rest: async () => {
      await sleep(180);
      await page.until(`!document.querySelector(".lm-cv[data-moving]") && !document.querySelector(".lm-lm-all")?.getAnimations({ subtree: true }).some((a) => a.playState === "running")`);
      await sleep(60);
    },
    /** Where each card and the middle stand in the world, by id. */
    places: () => page.eval(`Object.fromEntries([...document.querySelectorAll("[data-thing], [data-heart]")].map((e) => { const m = /translate\\((-?[\\d.e-]+)px,? ?(-?[\\d.e-]*)/.exec(e.style.transform); return [e.dataset.thing ?? "heart", [Math.round(+m[1]), Math.round(+m[2] || 0)]]; }))`),
    /** What does not stand where it did: ids. */
    moved: (was, now, but = []) => Object.keys(was).filter((id) => !but.includes(id) && now[id] && Math.hypot(now[id][0] - was[id][0], now[id][1] - was[id][1]) > 1),
    /** The screen of a thing, an area's name or what else matches. */
    box: (sel) => page.eval(`(() => { const b = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return b && { x: b.x, y: b.y, w: b.width, h: b.height }; })()`),
    middle: async (sel) => {
      const b = await w.box(sel);
      if (!b) throw new Error(`${sel} is not there`);
      return [b.x + b.w / 2, b.y + b.h / 2];
    },
    /** To where one sees all of it. */
    whole: async () => {
      await page.click(...(await page.named("All of it")));
      await w.rest();
    },
    undo: async () => {
      await page.key("z", CTRL);
      await w.rest();
    },
    redo: async () => {
      await page.key("Z", CTRL | SHIFT);
      await w.rest();
    },
    lab: () => fetch(`${d.url}/spaces/${w.id}/lab`, { headers: { authorization: `Bearer ${d.token}` } }).then((r) => r.json()),
    id: d.designs[DESIGN] ?? Object.entries(d.designs).find(([n]) => n.startsWith(DESIGN))[1],
  };
  return Object.assign(w, base);
}

export const STEPS = [
  [
    "open",
    async (w) => {
      await w.whole();
      w.first = await w.places();
      w.after = [w.first];
      w.holds("something is drawn", Object.keys(w.first).length > 5, w.first);
      return `${Object.keys(w.first).length} things`;
    },
  ],
  [
    "move one",
    async (w) => {
      w.one = await w.page.eval(`document.querySelector("[data-thing]").dataset.thing`);
      const [x, y] = await w.middle(`[data-thing="${w.one}"]`);
      await w.page.drag([x, y], [x + 60, y + 130]);
      await w.rest();
      const now = await w.places();
      w.holds("it moved", w.moved(w.first, now).includes(w.one));
      w.after = [now];
    },
  ],
  [
    "move several",
    async (w) => {
      const ids = await w.page.eval(`[...document.querySelectorAll("[data-thing]")].map((e) => e.dataset.thing).filter((id) => id.startsWith("p_") && id !== ${JSON.stringify(w.one ?? "")}).slice(8, 10)`);
      for (const id of ids) {
        const [x, y] = await w.middle(`[data-thing="${id}"]`);
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await w.page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1, modifiers: SHIFT });
      }
      w.holds("both are picked", (await w.page.eval(`document.querySelectorAll("[data-among]").length`)) === 2, ids);
      const [x, y] = await w.middle(`[data-thing="${ids[0]}"]`);
      await w.page.drag([x, y], [x - 90, y + 40]);
      await w.rest();
      const now = await w.places();
      const moved = w.moved(w.after[0], now);
      w.holds("both moved", ids.every((id) => moved.includes(id)), moved);
      w.after.push(now);
      await w.page.key("Escape");
    },
  ],
  [
    "move an area",
    async (w) => {
      const [x, y] = await w.middle("[data-area]");
      await w.page.drag([x, y], [x - 70, y - 60]);
      await w.rest();
      const now = await w.places();
      w.holds("what is in it moved", w.moved(w.after[1], now).length > 0);
      w.after.push(now);
    },
  ],
  [
    "take back three times",
    async (w) => {
      for (const to of [w.after[1], w.after[0], w.first]) {
        await w.undo();
        w.holds("it stands where it was before", !w.moved(to, await w.places()).length, w.moved(to, await w.places()));
      }
      await w.redo();
      w.holds("and there again", !w.moved(w.after[0], await w.places()).length);
      await w.undo();
    },
  ],
  [
    "tidy up and back",
    async (w) => {
      const [x, y] = await w.middle(`[data-thing="${w.one}"]`);
      await w.page.drag([x, y], [x + 40, y + 90]);
      await w.rest();
      const was = await w.places();
      const begun = Date.now();
      await w.page.click(...(await w.page.named("Tidy up")));
      await w.rest();
      const took = Date.now() - begun;
      w.holds("it moved", w.moved(was, await w.places()).length > 0);
      await w.undo();
      w.holds("all of it is back", !w.moved(was, await w.places()).length, w.moved(was, await w.places()));
      await w.undo();
      return `${took} ms with the waiting`;
    },
  ],
  [
    "close and open again",
    async (w) => {
      const [x, y] = await w.middle(`[data-thing="${w.one}"]`);
      await w.page.drag([x, y], [x + 30, y + 110]);
      await w.rest();
      await w.whole();
      const was = await w.places();
      await sleep(700);
      await w.page.send("Page.reload");
      await sleep(400);
      await w.page.until(`document.querySelector("[data-thing]")`);
      await w.rest();
      await w.whole();
      const now = await w.places();
      w.holds("everything stands where it was", !w.moved(was, now).length && Object.keys(was).length === Object.keys(now).length, w.moved(was, now));
    },
  ],
];

async function run() {
  const { values } = parseArgs({ options: { out: { type: "string" }, look: { type: "string", default: "branches" }, size: { type: "string", default: "1440x900" }, theme: { type: "string", default: "dark" }, only: { type: "string" }, ports: { type: "string" } } });
  const begun = Date.now();
  const app = await open({ size: values.size.split("x").map(Number), theme: values.theme, ports: values.ports?.split(",").map(Number) });
  const w = walker(app, { ALT, CTRL, SHIFT });
  if (values.out) mkdirSync(values.out, { recursive: true });
  try {
    await app.go(DESIGN, `canvas&look=${values.look}`);
    await w.page.until(`document.querySelector("[data-thing]")`);
    await w.rest();
    const walked = Date.now();
    for (const [i, [name, step]] of STEPS.entries()) {
      if (values.only && i && !values.only.split(",").some((o) => name.includes(o))) continue;
      w.step = name;
      const at = Date.now();
      const said = await step(w);
      console.log(`${String(Date.now() - at).padStart(6)} ms  ${name}${said ? `: ${said}` : ""}`);
      if (values.out) await w.page.shot(join(values.out, `${String(i + 1).padStart(2, "0")}-${name.replace(/\W+/g, "-")}.png`));
    }
    console.log(`${Math.round((Date.now() - walked) / 1000)} s on the way, ${Math.round((Date.now() - begun) / 1000)} s with the start`);
  } catch (e) {
    w.faults.push(`${w.step ?? "start"}: ${e.message}`);
    if (values.out) await w.page.shot(join(values.out, "broken.png")).catch(() => undefined);
  }
  for (const line of new Set(app.said)) w.faults.push(`the console: ${line}`);
  for (const f of w.faults) console.log(`! ${f}`);
  await app.end();
  process.exitCode = w.faults.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  run().catch((e) => {
    console.error(e.message);
    endAll();
    process.exit(1);
  });
