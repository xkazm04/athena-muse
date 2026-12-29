// The mind map of the lab (apps/desktop/bench/says.html) on the four invented designs, looked at and measured in a real
// window with her panel beside it: no daemon, no model.
//
//   node scripts/lab_mind_look.mjs OUT [--design clinic] [--light night] [--size 1440x900] [--lang ar] [--with panel] [--with offer=0] [--with clash]
//        [--shots] [--pace]
//
// At each depth, with one decision read, with her question open and each of its answers pointed at, it counts words that lie on each other, words drawn larger than their place
// was counted, and letters under 13 px. "Whole map" is pressed at each depth too: there only the size does not count. All of it has to be 0. `--pace` moves the ground and counts pictures a second.

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { hands } from "./lab_try_look.mjs";
import { Page, ROOT, closeBrowser, endAll, forget, freePort, sleep, start, startBrowser, throwaway } from "./stage.mjs";

/** The bench page in a window of its own; `said` is what the page complained of. */
export async function open({ size = [1440, 900], port } = {}) {
  const at = port ?? (await freePort());
  start(process.execPath, [join(ROOT, "apps/desktop/node_modules/vite/bin/vite.js"), "--port", String(at), "--strictPort"], { cwd: join(ROOT, "apps/desktop") });
  const url = `http://localhost:${at}/bench/says.html`;
  for (let i = 0; i < 300 && !(await fetch(url).then((r) => r.ok, () => false)); i++) await sleep(100);
  const base = throwaway("athena-mind-look-");
  const browser = await startBrowser(join(base, "browser"));
  const page = hands(await Page.open(browser, { size }));
  const said = [];
  browser.on((m) => {
    if (m.sessionId !== page.sessionId) return;
    if (m.method === "Runtime.exceptionThrown") said.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") said.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 400));
  });
  const end = async () => {
    await closeBrowser(browser);
    endAll();
    await forget(base);
  };
  return { page, url, said, end };
}

async function looks() {
const many = { type: "string", multiple: true };
const { values: v, positionals } = parseArgs({
  allowPositionals: true,
  options: { design: many, light: many, size: many, lang: many, with: many, port: { type: "string", default: "1450" }, shots: { type: "boolean" }, pace: { type: "boolean" } },
});
const out = resolve(positionals[0] ?? "runs/lab-mind");
mkdirSync(out, { recursive: true });

/** Px the browser may round. */
const ROUND = 1.5;
const COUNT = `(() => {
  const z = document.querySelector(".lm-cv__world").getBoundingClientRect && +/scale\\((?:-[\\d.]+, )?([\\d.]+)\\)/.exec(document.querySelector(".lm-cv__world").style.transform)[1];
  const words = [], wide = [], small = [];
  for (const n of document.querySelectorAll("[data-twig]:not([data-gone])")) {
    const parts = [n.querySelector(":scope > .lm-mind-name"), n.querySelector(":scope > .lm-mind-about"), n.querySelector(":scope > .lm-mind-takes"), n.querySelector(":scope > .lm-mind-more:not([data-less])"), n.querySelector(":scope > .lm-mind-note")].filter((e) => e && +getComputedStyle(e).opacity > 0.01 && +getComputedStyle(n).opacity > 0.01);
    for (const e of parts) {
      let r;
      if (e.className === "lm-mind-note") r = e.getBoundingClientRect();
      else {
        const range = document.createRange(); range.selectNodeContents(e);
        const all = [...range.getClientRects()].filter((b) => b.width);
        r = { left: Math.min(...all.map((b) => b.left)), right: Math.max(...all.map((b) => b.right)), top: Math.min(...all.map((b) => b.top)), bottom: Math.max(...all.map((b) => b.bottom)) };
        const own = e.getBoundingClientRect(), lines = parseFloat(getComputedStyle(e).lineHeight);
        if (r.left < own.left - ${ROUND} || r.right > own.right + ${ROUND}) wide.push(n.dataset.twig + " " + (own.left - r.left).toFixed(1) + " " + (r.right - own.right).toFixed(1));
        // the letters of a line reach out of a tight one: the line itself is what was given room
        const top = own.top, bottom = own.bottom; r = { ...r, top, bottom };
        const px = parseFloat(getComputedStyle(e).fontSize) * z;
        if (px < 13) small.push(px.toFixed(1) + " " + e.textContent.slice(0, 20));
      }
      words.push({ of: n.dataset.twig, l: r.left, r: r.right, t: r.top, b: r.bottom });
    }
  }
  // where the map brings one, no words stand under a bar
  const barred = [];
  // where not all of it finds room, the middle and her question do
  const cut = [...new Set(words.filter((w) => /^(heart|ask:)/.test(w.of)).filter((w) => w.l < 0 || w.r > innerWidth || w.t < 0 || w.b > innerHeight).map((w) => w.of))];
  for (const bar of document.querySelectorAll(".lm-mind-bar:not([data-idle]), .lm-mind-small:not([data-idle])")) { const b = bar.getBoundingClientRect(); for (const w of words) if (w.l >= 0 && w.r <= innerWidth && w.t >= 0 && w.b <= innerHeight && w.l < b.right && b.left < w.r && w.t < b.bottom && b.top < w.b) barred.push(w.of); }
  // what is folded away must not shine through
  const ghosts = [...document.querySelectorAll("[data-twig][data-gone]")].filter((n) => +getComputedStyle(n).opacity > 0.01).map((n) => n.dataset.twig);
  const over = [];
  words.forEach((a, i) => { for (const b of words.slice(i + 1)) if (a.of !== b.of && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) over.push(a.of + " / " + b.of); });
  return { z: +z.toFixed(2), there: new Set(words.map((w) => w.of)).size, over, wide, small, ghosts, barred, cut };
})()`;
const WHOLE = `document.querySelector('.lm-mind-bar output ~ button ~ button').click()`;
const DEPTH = (d) => `document.querySelectorAll(".lm-mind-row button")[${d - 1}].click()`;

let bad = 0;
for (const size of v.size ?? ["1440x900"]) {
  const { page, said, end } = await open({ size: size.split("x").map(Number), port: Number(v.port) });
  try {
    for (const lang of v.lang ?? ["en"])
      for (const design of v.design ?? ["clinic", "bakery", "train", "school"])
        for (const light of v.light ?? ["night"]) {
          await page.send("Page.navigate", { url: `http://localhost:${v.port}/bench/says.html?${new URLSearchParams({ design, light, lang })}${(v.with ?? []).map((w) => `&${w}`).join("")}` });
          await page.until(`document.querySelector(".lm-mind .lm-cv[data-distance]") && window.bench?.lab`).catch(() => Promise.reject(new Error(`nothing was drawn:\n${said.join("\n")}`)));
          await page.eval("document.fonts.ready.then(() => true)");
          await sleep(700);
          const name = [design, light, size, lang, ...(v.with ?? [])].join("-");
          // until nothing moves any more: a busy computer takes longer than the 460 ms
          const still = () => page.eval(`new Promise((done) => { const at = () => [...document.querySelectorAll("[data-twig]")].map((e) => e.style.transform).join() + document.querySelector(".lm-cv__world").style.transform; let was = "", same = 0; const look = () => { const now = at(); same = now === was ? same + 1 : 0; was = now; same > 12 ? done(true) : requestAnimationFrame(look); }; look(); })`);
          const look = async (at) => {
            await still();
            const c = await page.eval(COUNT);
            // by hand it may be small; that the areas and the middle keep 12 px is in far.test.ts
            if (/whole/.test(at)) c.small = [];
            const wrong = c.over.length + c.wide.length + c.small.length + c.ghosts.length + (/opens|depth|whole/.test(at) ? c.barred.length : 0) + (at === "opens" ? c.cut.length : 0);
            if (wrong) bad++;
            console.log(name, at, wrong ? JSON.stringify(c) : `${c.there} there at ${c.z}, nothing on anything`);
            if (v.shots) await page.shot(join(out, `${name}-${at}.png`));
          };
          await look("opens");
          for (const d of [2, 3, 1]) {
            await page.eval(DEPTH(d));
            await sleep(650);
            await look(`depth-${d}`);
            // the smallest it gets by the person's own hand
            await page.eval(WHOLE);
            await sleep(900);
            await look(`whole-${d}`);
          }
          await page.eval(`document.querySelector('[data-kind="one"]:not([data-gone]) > .lm-mind-name').click()`);
          await sleep(650);
          await look("read");
          const point = (i, on) => `(() => { const o = document.querySelectorAll(".lm-mind-option")[${i}]; o?.dispatchEvent(new PointerEvent("pointer${on ? "over" : "out"}", { bubbles: true })); return !!o; })()`;
          if (await page.eval(`(() => { const a = document.querySelector('[data-kind="ask"]:not([data-gone]) > .lm-mind-name'); a?.click(); return !!a; })()`)) {
            await sleep(650);
            await look("asks");
            for (let i = 0; await page.eval(point(i, true)); i++) {
              await sleep(700);
              await look(`answer-${i}`);
              await page.eval(point(i, false));
              await sleep(250);
            }
          }
          // eight decisions of different areas, seen from afar: their names lie on nothing, and are large enough
          await page.eval(`[...document.querySelectorAll(".lm-mind-row button")][2].click()`);
          await sleep(900);
          await page.eval(`(() => { const { lab, lead } = window.bench; const ids = lab.areas.flatMap((a) => lab.points.filter((p) => p.area === a.id).slice(-1)).slice(0, 8).map((p) => p.id); lead().begin("hers"); lead().show(ids, "near"); })()`);
          await page.until(`document.querySelector(".lm-mind-lit[data-on]")`);
          await sleep(1800);
          await page.until(`document.querySelector(".lm-mind-lit[data-on]")`);
          if (v.shots) writeFileSync(join(out, `${name}-lit.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
          const lit = await page.eval(`(() => { const box = (e) => e.getBoundingClientRect(); const names = [...document.querySelectorAll(".lm-mind-lit span:not([hidden])")]; const all = [...names, ...document.querySelectorAll('[data-twig]:is([data-kind="area"], [data-kind="heart"]) > .lm-mind-name')]; const hits = names.flatMap((n) => all.filter((m) => m !== n).filter((m) => { const [a, b] = [box(n), box(m)]; return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).map((m) => n.textContent + " / " + m.textContent)); const areas = [...document.querySelectorAll('[data-kind="area"] > .lm-mind-name')].map((e) => parseFloat(getComputedStyle(e).fontSize) * box(e).height / e.offsetHeight); return { marks: document.querySelectorAll(".lm-mind-lit i").length, names: names.length, hits, area: +Math.min(...areas).toFixed(1), z: document.querySelector(".lm-mind-words output").textContent }; })()`);
          bad += lit.hits.length ? 1 : 0;
          console.log(name, "eight lit from afar", JSON.stringify(lit));
          await page.eval("window.bench.lead().back()");
          await sleep(900);
          if (v.pace) {
            await page.eval(DEPTH(3));
            await sleep(700);
            const ms = await page.eval(`new Promise((done) => { const el = document.querySelector(".lm-cv"), at = []; const step = (t) => { at.push(t); el.dispatchEvent(new WheelEvent("wheel", { deltaX: 9, deltaY: Math.sin(at.length / 9) * 14, bubbles: true, cancelable: true })); at.length < 150 ? requestAnimationFrame(step) : done(at.slice(1).map((x, i) => x - at[i])); }; requestAnimationFrame(step); })`);
            const sorted = [...ms].sort((a, b) => a - b);
            console.log(name, `moving with everything unfolded: ${(1000 / (ms.reduce((a, b) => a + b) / ms.length)).toFixed(0)} pictures a second, 95 of 100 under ${sorted[Math.floor(sorted.length * 0.95)].toFixed(1)} ms`);
          }
        }
    if (said.length) console.log(said.slice(0, 6).join("\n"));
  } finally {
    await end();
  }
}
endAll();
console.log(bad ? `${bad} pictures with something wrong` : "nothing lies on anything");
process.exit(bad ? 1 : 0);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await looks();
