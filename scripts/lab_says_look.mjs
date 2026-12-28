// What Athena says on the lab's canvas (apps/desktop/bench/says.html), looked at and counted on the four invented
// designs: no daemon, no model.
//
//   node scripts/lab_says_look.mjs OUT [--look branches] [--design clinic] [--light night] [--size 1440x900] [--shots] [--offer 0]
//
// It points at each answer of the first questions and counts what her card, the ghosts and their names lie over, letters
// under 12 px, and how far anything else moved meanwhile. All of it has to be 0.

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { open as openCanvas } from "./canvas_look.mjs";
import { endAll, sleep } from "./stage.mjs";

const { values: v, positionals } = parseArgs({
  allowPositionals: true,
  options: { look: { type: "string", multiple: true }, design: { type: "string", multiple: true }, light: { type: "string", multiple: true }, size: { type: "string", multiple: true }, port: { type: "string", default: "1461" }, shots: { type: "boolean" }, asks: { type: "string", default: "2" }, lang: { type: "string" }, offer: { type: "string" } },
});
const out = resolve(positionals[0] ?? "runs/lab-says");
mkdirSync(out, { recursive: true });

export const COUNT = `(() => {
  const free = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, of: (e.dataset.thing ?? e.dataset.ghostOf ?? e.textContent).slice(0, 40) }; };
  const all = (sel) => [...document.querySelectorAll(sel)].map(free);
  const hit = (a, b, by = 1) => a.l < b.r - by && b.l < a.r - by && a.t < b.b - by && b.t < a.b - by;
  const things = all(".lm-lm-thing"), names = [...all(".lm-lm-head .lm-lm-turned > *"), ...all(".lm-lm-name > *")];
  // a chip at the window's edge has only that edge: over a crowded table it covers a card, which is counted beside the rest
  const edges = all(".lm-say-edge");
  const hers = [...all(".lm-say-ghost:not([data-how=changed]):not([data-how=again])"), ...all(".lm-say-word"), ...all(".lm-say-part"), ...all(".lm-say-walk"), ...edges, ...all(".lm-say-below:has([data-hint])"), ...all(".lm-say-sign, .lm-say-ask"), ...all(".lm-say-head .lm-lm-turned > *")];
  const over = (list) => hers.flatMap((h) => list.filter((x) => hit(h, x)).map((x) => h.of + " / " + x.of));
  // an area's name on the pages has some empty px under it that reach its first card from far away, as on every page
  const own = hers.flatMap((h, i) => hers.slice(i + 1).filter((x) => hit(h, x, 3)).map((x) => h.of + " / " + x.of)).filter((s) => !s.startsWith("+"));
  const sign = all("[data-ask-sign], [data-ask-card]")[0], ground = document.querySelector(".lm-lab-panel")?.getBoundingClientRect();
  const away = !sign || sign.r > (ground?.left > innerWidth / 2 ? ground.left : innerWidth) || sign.l < 0 || sign.t < 0 || sign.b > innerHeight;
  const edge = ground?.left > innerWidth / 2 ? ground.left : innerWidth, begins = ground && ground.left < innerWidth / 2 ? ground.right : 0;
  const cut = [...all(".lm-say-word"), ...all(".lm-say-part")].filter((w) => w.r > begins + 1 && w.l < edge - 1 && (w.r > edge + 1 || w.l < begins - 1 || w.t < -1 || w.b > innerHeight)).map((w) => w.of);
  const z = +/scale\\((?:-[\\d.]+, )?([\\d.]+)\\)/.exec(document.querySelector(".lm-cv__world").style.transform)[1];
  const small = [];
  for (const e of document.querySelectorAll("[class^=lm-say] span, [class^=lm-say] b, [class^=lm-say] del, [class^=lm-say] button, .lm-say-word")) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
    const pin = e.closest(".lm-cv__pins > *"); const m = pin && /scale\\(([\\d.]+)\\)/.exec(pin.style.transform);
    const px = parseFloat(getComputedStyle(e).fontSize) * (e.closest(".lm-cv__world") ? z : m ? +m[1] : 1);
    if (px < 11.95) small.push([+px.toFixed(1), e.textContent.slice(0, 30)]);
  }
  return { z, away, cut, hers: hers.length, overThings: hers.filter((h) => !edges.includes(h)).flatMap((h) => things.filter((x) => hit(h, x)).map((x) => h.of + " / " + x.of)), edgeOverThings: edges.flatMap((h) => things.filter((x) => hit(h, x)).map((x) => h.of + " / " + x.of)), overNames: over(names), overEachOther: own, small, at: Object.fromEntries([...document.querySelectorAll(".lm-lm-thing, .lm-lm-head")].map((e) => [e.dataset.thing ?? e.dataset.area, e.style.transform])) };
})()`;

let bad = 0, edged = 0;
let seen = 0;
for (const size of v.size ?? ["1440x900", "1280x720"]) {
  const { page, said, end } = await openCanvas({ size: size.split("x").map(Number), port: Number(v.port) });
  try {
    for (const look of v.look ?? ["branches", "islands", "pages"])
      for (const design of v.design ?? ["clinic", "bakery", "train", "school"])
        for (const light of v.light ?? ["night"]) {
          await page.send("Page.navigate", { url: `http://localhost:${v.port}/bench/says.html?${new URLSearchParams({ design, look, light, ...(v.lang ? { lang: v.lang } : {}), ...(v.offer ? { offer: v.offer } : {}) })}` });
          await page.until(`document.querySelector(".lm-cv[data-distance]") && window.bench?.lab`).catch(() => Promise.reject(new Error(said.join("\n"))));
          await page.eval("document.fonts.ready.then(() => true)");
          await sleep(600);
          const name = `${look}-${design}-${light}-${size}`;
          // she asks first: every part stands there at once, with its Take and Leave
          if (v.offer) {
            const now = await page.eval(COUNT);
            const parts = await page.eval(`document.querySelectorAll(".lm-say-part").length`);
            const low = await page.eval(`[...document.querySelectorAll(".lm-say-part button")].filter((e) => e.getBoundingClientRect().height < 31.5).length`);
            seen++;
            if (now.edgeOverThings.length) edged++;
            if (now.overThings.length + now.overNames.length + now.cut.length + now.overEachOther.length + now.small.length + low) (bad++, console.log(name, "offer", low, JSON.stringify({ ...now, at: undefined })));
            console.log(`${name}: ${parts} parts on the ground`);
            if (v.shots) await page.shot(join(out, `${name}-offer.png`));
            continue;
          }
          const asks = Math.min(Number(v.asks), await page.eval("window.bench.lab.asks.length"));
          for (let a = 0; a < asks; a++) {
            await page.eval(`window.bench.ask(${a})`);
            await sleep(250);
            const rest = await page.eval(COUNT);
            const n = await page.eval(`document.querySelectorAll(".lm-lab-opt").length`);
            const lines = [["rest", rest]];
            if (rest.away) (bad++, console.log(name, a, "her question cannot be seen"));
            if (v.shots && a === 0) await page.shot(join(out, `${name}-rest.png`));
            for (let i = 0; i < n; i++) {
              const p = await page.eval(`(() => { const e = document.querySelectorAll(".lm-lab-opt")[${i}]; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
              await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p[0], y: p[1] });
              await sleep(350);
              const now = await page.eval(COUNT);
              now.moved = Object.entries(now.at).filter(([id, t]) => rest.at[id] !== t).length;
              lines.push([`${a}.${i}`, now]);
              if (v.shots && a === 0) await page.shot(join(out, `${name}-${a}${i}.png`));
            }
            await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 4, y: 4 });
            // the way to where it belongs, an answer pointed at there, and back
            const was = await page.eval(`document.querySelector(".lm-cv__world").style.transform`);
            await page.eval(`document.querySelector(".lm-say-where").click()`);
            await sleep(1300);
            const there = await page.eval(COUNT);
            lines.push([`${a} where`, there]);
            if (v.shots && a === 0) await page.shot(join(out, `${name}-where.png`));
            for (let i = 0; i < n; i++) {
              await page.eval(`document.querySelectorAll(".lm-lab-opt")[${i}].focus()`);
              await sleep(350);
              const now = await page.eval(COUNT);
              now.moved = Object.entries(now.at).filter(([id, t]) => there.at[id] && there.at[id] !== t).length;
              lines.push([`${a}.${i} there`, now]);
              if (v.shots && a === 0 && i === 0) await page.shot(join(out, `${name}-where-0.png`));
            }
            await page.key("Escape");
            await sleep(1300);
            const back = await page.eval(`document.querySelector(".lm-cv__world").style.transform`);
            if (back !== was) (bad++, console.log(name, a, `Escape did not bring the view back: ${was} is ${back}`));
            for (const [what, r] of lines) {
              seen++;
              const wrong = r.overThings.length + r.overNames.length + r.cut.length + r.overEachOther.length + r.small.length + (r.moved ?? 0);
              if (r.edgeOverThings.length) edged++;
              if (wrong) (bad++, console.log(name, what, JSON.stringify({ ...r, at: undefined })));
            }
          }
        }
  } finally {
    for (const line of new Set(said)) console.log("console:", line);
    await end();
  }
}
console.log(`${seen} pictures counted, ${bad} with something wrong, ${edged} with a card under a chip at the edge`);
endAll();
process.exit(bad ? 1 : 0);
