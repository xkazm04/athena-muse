// What Athena says on the canvas, met with a real mouse and real keys, in the real window over a throwaway daemon and the
// scripted engine: no model is asked. From an empty design over three questions to looking again. Under a minute.
//
//   node scripts/lab_says_walk.mjs                    walks, and says what did not hold
//   node scripts/lab_says_walk.mjs --out DIR          and takes a picture after each step
//   node scripts/lab_says_walk.mjs --look pages --size 1280x720 --theme light --ports 1463,1464

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { open } from "./lab_try_look.mjs";
import { endAll, sleep } from "./stage.mjs";

const DESIGN = "Just begun";
const CTRL = 2;
/** The box where one writes to her. */
const ASK = '.lm-dock input[type="text"]';

function walker(app) {
  const { page, d } = app;
  const id = Object.entries(d.designs).find(([n]) => n.startsWith(DESIGN))[1];
  const ask = async (path, body) => {
    const r = await fetch(`${d.url}/labs/${id}${path}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { authorization: `Bearer ${d.token}`, "content-type": "application/json" } });
    if (!r.ok) throw new Error(`${path}: ${await r.text()}`);
    return r.json();
  };
  const w = {
    ...app,
    faults: [],
    holds: (what, ok, more) => void (ok || w.faults.push(`${w.step}: ${what}${more === undefined ? "" : ` (${JSON.stringify(more)})`}`)),
    rest: async () => {
      await sleep(180);
      await page.until(`!document.querySelector(".lm-cv[data-moving]") && !document.querySelector(".lm-lm-all")?.getAnimations({ subtree: true }).some((a) => a.playState === "running")`);
      await sleep(60);
    },
    lab: () => ask(""),
    ask,
    /** Where each card stands in the world, and the camera: px a pointed answer may not change. */
    stands: () => page.eval(`JSON.stringify([...document.querySelectorAll("[data-thing], .lm-cv__world")].map((e) => e.style.transform))`),
    words: (sel) => page.eval(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`),
    count: (sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
    /** Presses the first button in `scope` that says `words`, with the mouse. */
    press: async (scope, words) => {
      const find = `(() => { const e = [...document.querySelectorAll(${JSON.stringify(scope)})].find((x) => x.checkVisibility() && (x.innerText + " " + (x.getAttribute("aria-label") ?? "")).includes(${JSON.stringify(words)})); if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`;
      await page.until(find);
      const [x, y] = await page.eval(find);
      await page.move(x + 3, y + 2);
      await sleep(30);
      await page.click(x, y);
    },
    /** Answers the question on show, with the mouse on the answer for a moment before. */
    answer: async (n, look) => {
      await page.until(`document.querySelectorAll(".lm-dc-opts button").length > ${n}`);
      const [x, y] = await page.eval(`(() => { const b = document.querySelectorAll(".lm-dc-opts button")[${n}].getBoundingClientRect(); return [b.x + b.width / 2, b.y + 12]; })()`);
      const was = (await w.lab()).rounds;
      await page.move(x, y);
      await sleep(350);
      await look?.();
      await page.click(x, y);
      for (let i = 0; i < 100 && (await w.lab()).rounds === was; i++) await sleep(60);
      await page.until(`document.querySelector("[data-thing]")`);
      await w.rest();
    },
  };
  return w;
}

const STEPS = [
  [
    "from nothing",
    async (w) => {
      const { sentence } = await w.lab();
      w.holds("the person's own sentence stands there", (await w.words(".lm-lab-begin__said")) === sentence);
      w.holds("and nothing else is drawn", !(await w.count("[data-thing], [data-area], .lm-cv")));
    },
  ],
  [
    "the first question",
    async (w) => {
      await w.page.eval(`(() => { const own = Element.prototype.animate; window.__ends = []; Element.prototype.animate = function (k, h) { if (this.closest(".lm-cv") && h?.fill === "backwards") window.__ends.push((h.delay ?? 0) + h.duration); return own.call(this, k, h); }; })()`);
      await w.answer(0);
      const ends = await w.page.eval("window.__ends");
      w.holds("it grows, and is there in 1.2 s", ends.length > 2 && Math.max(...ends) <= 1200, ends);
      w.holds("the area is there", (await w.count("[data-area]")) === 1);
      return `${ends.length} things grew in ${Math.max(...ends)} ms`;
    },
  ],
  [
    "the second, with a ghost",
    async (w) => {
      await w.page.until(`document.querySelector("[data-ask-sign], [data-ask-card]")`);
      const was = await w.stands();
      let said = "";
      await w.answer(1, async () => {
        w.holds("what would come stands there", (await w.count('.lm-say-ghost[data-how="new"]')) > 0);
        w.holds("nothing else moved", (await w.stands()) === was);
        said = await w.words('[data-heard="does"]');
        w.holds("it is heard", !!said);
      });
      return said;
    },
  ],
  ["the third", (w) => w.answer(0)],
  [
    "she asks first",
    async (w) => {
      await w.press(".lm-lab-way__one", "Ask me first");
      const box = await w.page.at(ASK);
      await w.page.click(...box);
      await w.page.type("A lamp that turns; A boat below; A book for the nights");
      await w.page.key("Enter");
      await w.page.until(`document.querySelectorAll(".lm-say-part").length > 1`);
      await w.rest();
      const before = (await w.lab()).points.length;
      await w.press(".lm-say-part button", "Take");
      for (let i = 0; i < 60 && (await w.lab()).points.length === before; i++) await sleep(60);
      w.holds("one is taken at its ghost", (await w.lab()).points.length === before + 1);
      const left = (await w.lab()).offer?.parts.length ?? 0;
      await sleep(300);
      await w.press(".lm-offer__leave", "Leave");
      for (let i = 0; i < 60 && ((await w.lab()).offer?.parts.length ?? 0) === left; i++) await sleep(60);
      w.holds("one is left in the list", ((await w.lab()).offer?.parts.length ?? 0) === left - 1 && (await w.lab()).points.length === before + 1);
      await sleep(250);
      await w.press(".lm-offer__leave", "Leave");
      await w.press(".lm-lab-way__one", "Change it directly");
    },
  ],
  [
    "looking again",
    async (w) => {
      // two that rest on the first one
      const { points } = await w.lab();
      const [on, a, b] = points;
      w.on = on;
      const rests = points.filter((p) => p.id !== on.id).slice(0, 2);
      await w.ask("/hand", { changes: rests.map((p) => ({ do: "link", point: p.id, on: on.id, why: "Tied by hand." })) });
      await sleep(400);
      await w.press(".lm-lm-corner button", "All of it");
      await w.rest();
      const [x, y] = await w.page.at(`[data-thing="${on.id}"]`);
      await w.page.click(x, y);
      await w.page.key("F2");
      await w.page.until(`document.activeElement?.matches("input, textarea")`);
      await w.page.key("a", CTRL);
      await w.page.type("Quite another beginning");
      await w.page.key("Enter");
      await w.page.until(`[...document.querySelectorAll(".lm-lab-foot__drafts")].some((e) => e.textContent.includes("2 to look at again"))`);
      await w.page.key("Escape");
      await w.press(".lm-lab-foot__drafts", "look at again");
      await w.page.until(`document.querySelector(".lm-say-walk") && getComputedStyle(document.querySelector(".lm-say-walk")).visibility === "visible"`);
      await w.rest();
      const why = await w.words(".lm-say-walk");
      w.holds("the reason names what changed, with the words before and now", why.includes("Quite another beginning") && why.includes("Before") && why.includes("Now"), why);
      await w.shot?.("looking-again-first");
      await w.press(".lm-say-walk button", "It still holds");
      await w.page.until(`document.querySelector(".lm-say-walk__head > span")?.textContent === "The last one"`);
      await w.rest();
      await w.press(".lm-say-walk button", "It still holds");
      await w.page.until(`document.querySelector(".lm-say-below")?.textContent.includes("Nothing is left")`);
      await w.rest();
      return `${a.name}, ${b.name}`;
    },
  ],
  [
    "Ctrl+Z three times",
    async (w) => {
      const waits = () => w.page.eval(`[...document.querySelectorAll(".lm-lab-foot__drafts")].map((e) => /(\\d+) to look/.exec(e.textContent)?.[1]).find(Boolean) ?? "0"`);
      for (const n of ["1", "2", "0"]) {
        await w.page.key("z", CTRL);
        for (let i = 0; i < 50 && (await waits()) !== n; i++) await sleep(60);
        w.holds(`${n} wait again`, (await waits()) === n, await waits());
      }
      w.holds("the old words stand there", (await w.lab()).points.find((p) => p.id === w.on.id)?.name === w.on.name);
    },
  ],
];

async function run() {
  const { values } = parseArgs({ options: { out: { type: "string" }, look: { type: "string", default: "branches" }, size: { type: "string", default: "1440x900" }, theme: { type: "string", default: "dark" }, ports: { type: "string" } } });
  const begun = Date.now();
  const app = await open({ size: values.size.split("x").map(Number), theme: values.theme, ports: values.ports?.split(",").map(Number) });
  const w = walker(app);
  if (values.out) mkdirSync(values.out, { recursive: true });
  w.shot = values.out ? (name) => w.page.shot(join(values.out, `${name}.png`)) : undefined;
  try {
    await app.go(DESIGN, `canvas&look=${values.look}`);
    const walked = Date.now();
    for (const [i, [name, step]] of STEPS.entries()) {
      w.step = name;
      const at = Date.now();
      const said = await step(w);
      console.log(`${String(Date.now() - at).padStart(6)} ms  ${name}${said ? `: ${said}` : ""}`);
      await w.shot?.(`${i + 1}-${name.replace(/\W+/g, "-")}`);
    }
    console.log(`${Math.round((Date.now() - walked) / 1000)} s on the way, ${Math.round((Date.now() - begun) / 1000)} s with the start`);
  } catch (e) {
    w.faults.push(`${w.step ?? "start"}: ${e.message}`);
    await w.shot?.("broken");
  }
  for (const line of new Set(app.said)) w.faults.push(`the console: ${line}`);
  for (const f of w.faults) console.log(`! ${f}`);
  await app.end();
  process.exitCode = w.faults.length ? 1 : 0;
}

run().catch((e) => {
  console.error(e.message);
  endAll();
  process.exitCode = 1;
});
