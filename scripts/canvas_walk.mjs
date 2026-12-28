// One walk over the lab's canvas with a real mouse and real keys: drags, picks, writes, finds, and checks what came of it.
// No daemon, no model, under a minute. Says each step; the first that is not so ends it with exit 1.
//
//   node scripts/canvas_walk.mjs [OUT] [--look plain] [--design clinic] [--light night] [--size 1440x900] [--port N]
//   with OUT a picture of each step is left there

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { open } from "./canvas_look.mjs";
import { endAll, sleep } from "./stage.mjs";

const SHIFT = 8;
const CTRL = 2;
const ALT = 1;

async function walk() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: { look: { type: "string", default: "plain" }, design: { type: "string", default: "clinic" }, light: { type: "string", default: "night" }, size: { type: "string", default: "1440x900" }, port: { type: "string" } },
  });
  const out = positionals[0] && resolve(positionals[0]);
  if (out) mkdirSync(out, { recursive: true });
  const begun = Date.now();
  const { page, go, stand, said, end } = await open({ size: v.size.split("x").map(Number), port: v.port && Number(v.port) });
  let step = 0;
  const so = async (what, is) => {
    if (!is) {
      if (out) await page.shot(join(out, "not-so.png"));
      throw new Error(`not so: ${what}`);
    }
    console.log(`ok  ${what}`);
    if (out) await page.shot(join(out, `${String(++step).padStart(2, "0")}.png`));
  };
  const mouse = (type, x, y, more = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, button: "none", ...more });
  const drag = async ([x, y], [tx, ty], { modifiers = 0, hold } = {}) => {
    await mouse("mouseMoved", x, y, { modifiers });
    await mouse("mousePressed", x, y, { button: "left", buttons: 1, clickCount: 1, modifiers });
    for (let i = 1; i <= 10; i++) await mouse("mouseMoved", x + ((tx - x) * i) / 10, y + ((ty - y) * i) / 10, { button: "left", buttons: 1, modifiers });
    await hold?.();
    await mouse("mouseReleased", tx, ty, { button: "left", clickCount: 1, modifiers });
    await sleep(120);
  };
  const css = (id) => `[data-thing=${JSON.stringify(id)}]`;
  const at = (id) => page.at(css(id));
  const places = () => page.eval("Object.fromEntries(window.bench.places)");
  const picked = () => page.eval("window.bench.picked");
  const camera = () => page.eval("window.bench.api().camera()");
  const here = () => page.eval("document.activeElement?.dataset.thing ?? document.activeElement?.dataset.area ?? document.activeElement?.className");
  const near = (a, b, by = 2) => Math.abs(a[0] - b[0]) <= by && Math.abs(a[1] - b[1]) <= by;
  /** A free place of the ground, with room for a card. */
  const free = () => page.eval(`(() => { const is = (x, y) => document.elementFromPoint(x, y)?.matches(".lm-cv, .lm-cv__ground"); for (let y = 120; y < innerHeight - 200; y += 12) for (let x = 60; x < innerWidth - 360; x += 12) if ([0, 60, 120].every((d) => is(x + d, y) && is(x + d, y + 60))) return [x, y]; })()`);
  try {
    await go({ design: v.design, look: v.look, light: v.light });
    // a decision with something under it, and one alone in the same area
    const [heavy, under] = await page.eval(`(() => { const l = window.bench.lab, a = Object.fromEntries(l.points.map((p) => [p.id, p.area])); const n = {}; for (const k of l.links) if (a[k.on] === a[k.point]) (n[k.on] ??= []).push(k.point); return Object.entries(n).sort((x, y) => y[1].length - x[1].length)[0].flat(); })()`);
    await stand(0.5, heavy);

    // ---- moving ----
    let from = await at(heavy);
    await drag(from, [from[0] + 90, from[1] - 60], { modifiers: CTRL, hold: async () => so("a dragged card is under the hand before anything is told", near(await at(heavy), [from[0] + 90, from[1] - 60]) && !(heavy in (await places()))) });
    let put = await places();
    await so("let go it stands there, what hangs under it came along, and it was not pressed", near(await at(heavy), [from[0] + 90, from[1] - 60]) && Object.keys(put).length > 1 && (await picked()).length === 0);
    from = await at(heavy);
    await drag(from, [from[0] + 140, from[1] + 40], { modifiers: CTRL, hold: () => page.key("Escape") });
    await so("Escape puts it back", near(await at(heavy), from) && JSON.stringify(await places()) === JSON.stringify(put));
    const [area, ...head] = await page.eval(`(() => { for (const e of document.querySelectorAll("[data-area]")) for (const c of [e, ...e.querySelectorAll("*")]) { const r = c.getBoundingClientRect(), p = [r.x + Math.min(20, r.width / 2), r.y + r.height / 2]; if (document.elementFromPoint(...p)?.closest("[data-area]") === e) return [e.dataset.area, ...p]; } return [null]; })()`);
    if (area) await drag(head, [head[0] + 30, head[1] + 20], { modifiers: CTRL });
    await so("an area is moved by its name", area && area in (await places()));

    // ---- picking ----
    const [a, b] = [await at(heavy), await at(under)];
    await page.click(...a);
    await mouse("mousePressed", ...b, { button: "left", buttons: 1, clickCount: 1, modifiers: SHIFT });
    await mouse("mouseReleased", ...b, { button: "left", clickCount: 1, modifiers: SHIFT });
    await sleep(100);
    await so("a press and one with Shift pick two, and the bar is there", (await picked()).join() === [heavy, under].join() && (await page.named("Ask Athena")) !== null);
    await page.click(...(await page.named("Ask Athena")));
    await so("the bar tells which", (await page.eval("window.bench.heard.at(-1)[1]")).join() === [heavy, under].join());
    const ground = await free();
    await page.click(...ground);
    await so("a press on the ground lets go of them", (await picked()).length === 0);
    await drag(ground, [Math.min(ground[0] + 700, v.size.split("x")[0] - 60), ground[1] + 480], { modifiers: SHIFT });
    await so("a frame picks what it touches", (await picked()).length > 1);
    await page.click(...(await free()));

    // ---- writing ----
    const spot = await free();
    const many = await page.eval("window.bench.lab.points.length");
    await page.click(...spot, 2);
    await sleep(300);
    await page.type("Somebody asks at the door");
    const goes = () => page.eval(`document.querySelector(".lm-lm-field__foot > span").textContent`);
    const was = await goes();
    await page.key("Tab");
    await so("a new thought is written on the ground, and Tab gives it another area", (await goes()) !== was);
    await page.key("Enter");
    await sleep(200);
    await so("Enter keeps it in the design", (await page.eval("window.bench.lab.points.at(-1).name")) === "Somebody asks at the door" && (await page.eval("window.bench.lab.points.length")) === many + 1);
    await page.click(...(await at(under)), 2);
    await sleep(300);
    await page.type(", changed");
    await page.key("Enter");
    await sleep(200);
    await so("twice on a card its words are changed there", (await page.eval(`window.bench.lab.points.find((p) => p.id === ${JSON.stringify(under)}).name`)).endsWith(", changed"));

    // ---- finding ----
    const view = await camera();
    await page.key("f", CTRL);
    await page.type("asks at the door");
    await sleep(150);
    await page.key("Enter");
    await page.until(`!document.querySelector(".lm-cv[data-moving]") && window.bench.api().camera().z > 0.9`);
    await so("a decision is found by typing and flown to", (await page.eval("document.querySelector('[data-hit=now]')?.dataset.thing")) === (await page.eval("window.bench.lab.points.at(-1).id")));
    await page.key("Escape");
    await sleep(1200);
    const back = await camera();
    await so("Escape gives the view back", Math.abs(back.x - view.x) < 1 && Math.abs(back.z - view.z) < 0.001);

    // ---- keys alone ----
    await page.eval(`document.querySelector(${JSON.stringify(css(heavy))}).focus()`);
    await page.key("ArrowDown", ALT);
    const tied = await here();
    await so("Alt and Down goes to what rests on it", await page.eval(`window.bench.lab.links.some((l) => l.on === ${JSON.stringify(heavy)} && l.point === ${JSON.stringify(tied)})`));
    const x = await page.eval(`new DOMMatrix(getComputedStyle(document.activeElement).transform).m41`);
    for (let i = 0; i < 3; i++) await page.key("ArrowRight", SHIFT);
    const early = (await places())[tied]?.x;
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Shift", windowsVirtualKeyCode: 16 });
    await sleep(100);
    const late = (await places())[tied]?.x;
    await so("Shift and the arrows move it, told once when Shift is let go", early !== late && Math.abs(late - x - 48) < 0.5);
    await page.key("ArrowDown");
    await page.key("Enter");
    await sleep(100);
    await so("Enter looks at what the arrows went to", (await picked()).join() === (await here()));
    await page.key("Z");
    await sleep(1100);
    await so("Z shows the whole", (await camera()).z < 0.35);
    const noise = [...new Set(said)];
    await so(`the page complained about nothing${noise.length ? `, but: ${noise.join(" | ")}` : ""}`, !noise.length);
    console.log(`${((Date.now() - begun) / 1000).toFixed(1)} s`);
  } finally {
    await end();
  }
}

walk().then(
  () => process.exit(0),
  (e) => {
    console.error(e.message);
    endAll();
    process.exit(1);
  },
);
