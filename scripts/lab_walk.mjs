// One walk through a design on the canvas with a real mouse and real keys, in the real window over a throwaway daemon and
// the scripted engine: no model is asked. Under a minute.
//
//   node scripts/lab_walk.mjs                      walks, and says what did not hold
//   node scripts/lab_walk.mjs --out DIR            and takes a picture after each step
//   node scripts/lab_walk.mjs --look pages --size 1280x720 --theme light --lang ar --large --only move,back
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
    /** What does not stand where `to` has it, once the daemon had its time: a step of the design comes back through it. */
    astray: async (to) => {
      for (const until = Date.now() + 5000; ; await sleep(60)) {
        const off = w.moved(to, await w.places());
        if (!off.length || Date.now() > until) return off;
      }
    },
    /** Presses the button with exactly these words of the catalog, in whichever language is on. */
    press: async (key) => {
      const words = await page.eval(`import("/src/lumen/locale/t.ts").then((m) => m.t(${JSON.stringify(key)}))`);
      const at = await page.eval(`(() => { const e = [...document.querySelectorAll("button")].find((x) => x.checkVisibility() && x.innerText.trim() === ${JSON.stringify(words)}); const b = e?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; })()`);
      if (!at) throw new Error(`no button says ${words}`);
      await page.click(...at);
    },
    /** The screen of a thing, an area's name or what else matches. */
    box: (sel) => page.eval(`(() => { const b = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return b && { x: b.x, y: b.y, w: b.width, h: b.height }; })()`),
    middle: async (sel) => {
      const b = await w.box(sel);
      if (!b) throw new Error(`${sel} is not there`);
      return [b.x + b.w / 2, b.y + b.h / 2];
    },
    /** To where one sees all of it. */
    whole: async () => {
      await w.press("lab.map.all");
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
    lab: () => fetch(`${d.url}/labs/${w.id}`, { headers: { authorization: `Bearer ${d.token}` } }).then((r) => r.json()),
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
      await w.page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Shift", windowsVirtualKeyCode: 16, modifiers: SHIFT });
      for (const id of ids) {
        const [x, y] = await w.middle(`[data-thing="${id}"]`);
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await w.page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1, modifiers: SHIFT });
      }
      await w.page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Shift", windowsVirtualKeyCode: 16 });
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
      const [x, y] = await w.middle("[data-area] .lm-lm-turned > *");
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
        const off = await w.astray(to);
        const now = await w.places();
        w.holds("it stands where it was before", !off.length, off.map((id) => [id, to[id], "now", now[id]]));
      }
      await w.redo();
      w.holds("and there again", !(await w.astray(w.after[0])).length);
      await w.undo();
      await w.astray(w.first);
    },
  ],
  [
    "pick, and read it beside its card",
    async (w) => {
      const id = await w.page.eval(`[...document.querySelectorAll("[data-thing]")].map((e) => e.dataset.thing).filter((id) => id.startsWith("p_"))[3]`);
      await w.page.click(...(await w.middle(`[data-thing="${id}"]`)));
      await w.rest();
      const bar = await w.box(".lm-lm-own .lm-lm-bar");
      const card = await w.box(`[data-thing="${id}"]`);
      const hits = (a, b) => !!a && !!b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      w.holds("a bar stands at it, and not on it", bar && !hits(bar, card), { bar, card });
      w.holds("what is not tied to it steps back", (await w.page.eval(`document.querySelectorAll('.lm-lm-thing [data-lit="dim"]').length`)) > 0);
      if (w.shot) await w.shot("picked");
      await w.press("lab.map.read");
      await w.page.until(`document.querySelector(".lm-lab-page")`);
      await w.rest();
      const [page, now] = [await w.box(".lm-lab-page"), await w.box(`[data-thing="${id}"]`)];
      w.holds("its page is beside it, and not over it", !hits(page, now), { page, now });
      if (w.shot) await w.shot("read");
      await w.page.key("Escape");
      await w.rest();
      w.holds("the page is closed", !(await w.box(".lm-lab-page")));
      w.holds("the keyboard is on the card", (await w.page.eval(`document.activeElement.dataset.thing ?? document.activeElement.className`)) === id);
      await w.page.key("Escape");
      await w.whole();
    },
  ],
  [
    "write one",
    async (w) => {
      const had = Object.keys(await w.places());
      const at = await w.page.eval(`(() => { const [W, H] = [innerWidth, innerHeight]; for (let y = 120; y < H - 200; y += 24) for (let x = 60; x < W * 0.6; x += 24) { const free = [[0, 0], [150, 0], [0, 90], [150, 90]].every(([a, b]) => { const e = document.elementFromPoint(x + a, y + b); return e?.closest(".lm-cv") && !e.closest("[data-thing], [data-area], [data-heart], button, [data-panel]"); }); if (free) return [x, y]; } return null; })()`);
      if (!at) throw new Error("no free ground to write on");
      for (const n of [1, 2]) for (const type of ["mousePressed", "mouseReleased"]) await w.page.send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", clickCount: n });
      await w.page.until(`document.activeElement?.tagName === "TEXTAREA"`);
      await w.page.send("Input.insertText", { text: "A lantern to take along" });
      if (w.shot) await w.shot("writing");
      await w.page.key("Enter");
      await w.page.until(`[...document.querySelectorAll("[data-thing]")].length >= ${had.length}`);
      await w.rest();
      const now = await w.places();
      w.wrote = Object.keys(now).find((id) => !had.includes(id));
      w.holds("nothing else moved for it", !w.moved(Object.fromEntries(had.map((id) => [id, now[id]])), now).length);
      w.holds("the keyboard is on the new one", (await w.page.eval(`document.activeElement.dataset.thing`)) === w.wrote);
    },
  ],
  [
    "to another area and back",
    async (w) => {
      const areaOf = async () => (await w.lab()).points.find((p) => p.id === w.wrote)?.area;
      const [was, from] = [await areaOf(), await w.places()];
      const to = await w.page.eval(`[...document.querySelectorAll("[data-area]")].map((e) => e.dataset.area).find((a) => a !== ${JSON.stringify(was)})`);
      await w.page.drag(await w.middle(`[data-thing="${w.wrote}"]`), await w.middle(`[data-area="${to}"] .lm-lm-turned > *`));
      await w.rest();
      await sleep(300);
      w.holds("it belongs to the other area", (await areaOf()) === to, { was, to, now: await areaOf() });
      await w.undo();
      await sleep(300);
      const off = await w.astray(from);
      w.holds("one step back: where it was, in the area it was in", (await areaOf()) === was && !off.length, off);
    },
  ],
  [
    "find one",
    async (w) => {
      await w.page.key("f", CTRL);
      await w.page.until(`document.activeElement?.tagName === "INPUT"`);
      await w.page.send("Input.insertText", { text: "lantern" });
      await w.rest();
      if (w.shot) await w.shot("finding");
      await w.page.key("Enter");
      await w.rest();
      const b = await w.box(`[data-thing="${w.wrote}"]`);
      w.holds("it is in sight", b && b.x >= 0 && b.y >= 0, b);
      await w.page.key("Escape");
      await w.page.key("Escape");
      await w.whole();
    },
  ],
  [
    "to the list and back",
    async (w) => {
      const was = await w.places();
      await w.press("lab.map.view.list");
      await w.page.until(`document.querySelector(".lm-lab-card")`);
      await w.press("lab.map.view.canvas");
      await w.page.until(`document.querySelector("[data-thing]")`);
      await w.rest();
      w.holds("everything stands where it was", !w.moved(was, await w.places()).length, w.moved(was, await w.places()));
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
      await w.press("lab.map.tidy");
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
  const { values } = parseArgs({ options: { out: { type: "string" }, look: { type: "string", default: "branches" }, size: { type: "string", default: "1440x900" }, theme: { type: "string", default: "dark" }, only: { type: "string" }, lang: { type: "string", default: "en" }, large: { type: "boolean" }, ports: { type: "string" } } });
  const begun = Date.now();
  const app = await open({ size: values.size.split("x").map(Number), theme: values.theme, lang: values.lang, large: values.large, ports: values.ports?.split(",").map(Number) });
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
      // what has just slid under a resting pointer takes no press for a while
      await sleep(750);
      const at = Date.now();
      w.shot = values.out ? (what) => w.page.shot(join(values.out, `${String(i + 1).padStart(2, "0")}-${what}.png`)) : null;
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
