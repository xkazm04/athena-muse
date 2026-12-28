// Pictures of the lab's canvas by itself (apps/desktop/bench/canvas.html): no daemon, no model, a few seconds.
//
//   node scripts/canvas_look.mjs OUT --look boards                         the four designs, night, dusk and day, all of each
//   node scripts/canvas_look.mjs OUT --look boards --design clinic --light day --size 1280x720
//   node scripts/canvas_look.mjs OUT --look boards --zoom 0.5,1            and at these zooms, at the weightiest decision
//   node scripts/canvas_look.mjs OUT --look boards --pick                  and with that decision looked at
//   node scripts/canvas_look.mjs OUT --look boards --count                 counts too: what overlaps, letters too small, ms a frame
//   node scripts/canvas_look.mjs OUT --look boards --rtl --letters 1.3     read from right to left, and with letters at 130 %
//
// `open({ port })` is for a script of your own: `page.eval`, `page.drag`, `page.wheel`, `page.shot` (lab_try_look.mjs).

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { hands } from "./lab_try_look.mjs";
import { Page, ROOT, endAll, freePort, sleep, start, startBrowser } from "./stage.mjs";

export async function open({ size = [1440, 900], port } = {}) {
  const at = port ?? (await freePort());
  start(process.execPath, [join(ROOT, "apps/desktop/node_modules/vite/bin/vite.js"), "--port", String(at), "--strictPort"], { cwd: join(ROOT, "apps/desktop") });
  const url = `http://localhost:${at}/bench/canvas.html`;
  for (let i = 0; i < 300 && !(await fetch(url).then((r) => r.ok, () => false)); i++) await sleep(100);
  const base = mkdtempSync(join(tmpdir(), "athena-canvas-look-"));
  const browser = await startBrowser(join(base, "browser"));
  const page = hands(await Page.open(browser, { size }));
  const said = [];
  browser.on((m) => {
    if (m.sessionId !== page.sessionId) return;
    if (m.method === "Runtime.exceptionThrown") said.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") said.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 400));
  });
  const go = async (asks) => {
    await page.send("Page.navigate", { url: `${url}?${new URLSearchParams({ bare: "", ...asks })}` });
    await page.until(`document.querySelector(".lm-cv[data-distance]") && window.bench?.lab`).catch(() => Promise.reject(new Error(`nothing was drawn:\n${[...new Set(said)].join("\n")}`)));
    await page.eval("document.fonts.ready.then(() => true)");
    await page.until(`!document.querySelector(".lm-cv[data-moving]")`);
    await page.still();
    await sleep(150);
  };
  /** Stands at a thing, or at a place, at this zoom. */
  const stand = async (z, of) => {
    await page.eval(`(() => { const b = window.bench, a = b.api(); const el = ${JSON.stringify(of)} && document.querySelector('[data-thing="' + ${JSON.stringify(of)} + '"]'); const r = el?.getBoundingClientRect(); const p = r ? a.under({ clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }) : a.camera(); a.fly({ x: p.x, y: p.y, z: ${z} }, { jump: true }); })()`);
    await sleep(350);
  };
  const end = async () => {
    // asked to close it lets go of its folder; ended by force it holds it a while
    await Promise.race([browser.send("Browser.close").catch(() => null), sleep(3000)]);
    await sleep(600);
    endAll();
    // on a busy computer the browser may hold its folder a while longer; what was looked at is not lost for that
    try {
      rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (e) {
      console.warn(`left behind: ${base} (${e.code})`);
    }
  };
  return { page, go, stand, said, end };
}

/** What can be counted on a page as it stands: names on names, letters under 12 px, things over things. */
export const COUNT = `(() => {
  const box = (e) => e.getBoundingClientRect();
  const on = (r) => r.width > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  const hit = (a, b, by = 1) => a.left < b.right - by && b.left < a.right - by && a.top < b.bottom - by && b.top < a.bottom - by;
  const pairs = (list) => { let n = 0; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (hit(list[i], list[j])) n++; return n; };
  const walk = document.createTreeWalker(document.querySelector(".lm-cv"), NodeFilter.SHOW_TEXT);
  const small = [], words = [];
  while (walk.nextNode()) {
    const t = walk.currentNode, e = t.parentElement;
    if (!t.data.trim() || !e.checkVisibility({ opacityProperty: true }) || +getComputedStyle(e).opacity === 0) continue;
    const range = document.createRange(); range.selectNodeContents(t);
    const r = range.getBoundingClientRect();
    if (!on(r)) continue;
    const k = e.closest(".lm-cv__world") ? window.bench.api().camera().z : (() => { const p = e.closest(".lm-cv__pins > *"); const m = p && /scale\\(([\\d.]+)\\)/.exec(p.style.transform); return m ? +m[1] : 1; })();
    const px = parseFloat(getComputedStyle(e).fontSize) * (e.matches(".lm-lm-marked") ? 1 : k);
    words.push(t.data);
    if (px < 11.95) small.push([Math.round(px * 10) / 10, t.data.slice(0, 40)]);
  }
  const things = [...document.querySelectorAll(".lm-lm-thing")].map(box).filter(on);
  const said = [...document.querySelectorAll(".lm-lm-name > *, .lm-lm-head .lm-lm-turned > *, .lm-lm-head > .lm-lm-marked")].filter((e) => on(box(e)));
  const labels = said.map(box);
  const over = said.flatMap((a, i) => said.slice(i + 1).filter((b) => a.closest(".lm-cv__pins > *") !== b.closest(".lm-cv__pins > *") && hit(box(a), box(b))).map((b) => a.innerText.slice(0, 24) + " / " + b.innerText.slice(0, 24)));
  // what stands free of her panel and the line below, and can be read
  const free = { left: 0, top: 0, right: innerWidth - window.bench.api().view().insets.right, bottom: innerHeight - window.bench.api().view().insets.bottom };
  const inside = (r) => r.width > 0 && r.left >= free.left - 1 && r.top >= free.top - 1 && r.right <= free.right + 1 && r.bottom <= free.bottom + 1;
  const { scene } = window.bench, z = window.bench.api().camera().z;
  const unread = [], unnamed = [], cut = [];
  for (const a of scene.areas) {
    const head = document.querySelector('[data-area="' + a.id + '"] .lm-lm-turned > *');
    if (!head || !inside(box(head))) unnamed.push(a.name);
    const top = [...a.things].sort((x, y) => scene.things.get(y).weight - scene.things.get(x).weight)[0];
    const name = top && (document.querySelector('[data-name="' + top + '"] > *') ?? [...document.querySelectorAll('[data-thing="' + top + '"] *')].find((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) * z > 11.95));
    if (top && (!name || !inside(box(name)))) unread.push(scene.things.get(top).name);
  }
  // a calm look says few names: each one in its own row, over no card and no branch of another area
  const calm = document.querySelector('[data-look="branches"]'), astray = [], per = {};
  if (calm) {
    unread.length = 0;
    for (const e of document.querySelectorAll(".lm-lm-name[data-name]")) {
      const t = scene.things.get(e.dataset.name), r = box(e.firstElementChild);
      if (!t.area) continue;
      per[t.area] = (per[t.area] ?? 0) + 1;
      if ([...document.querySelectorAll("[data-thing]")].some((c) => scene.things.get(c.dataset.thing)?.area !== t.area && hit(box(c), r))) astray.push(t.name + " / a card");
      const limbs = [...document.querySelectorAll(".lm-br-limb")];
      limbs.forEach((p, i) => {
        if (scene.areas[i]?.id === t.area) return;
        const m = p.getScreenCTM().inverse();
        for (let x = r.left; x <= r.right; x += 4) for (let y = r.top; y <= r.bottom; y += 4) if (p.isPointInFill(new DOMPoint(x, y).matrixTransform(m))) return void astray.push(t.name + " / a branch");
      });
    }
    for (const [a, n] of Object.entries(per)) if (n > 1) astray.push(a + " has " + n);
  }
  // more words than room, and no sign that there are more
  for (const e of document.querySelectorAll(".lm-lm-far > *, [data-thing] :is(b, span)")) if (e.textContent.trim() && on(box(e)) && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 4) && e.clientHeight && getComputedStyle(e).overflow !== "visible" && !/ellipsis/.test(getComputedStyle(e).textOverflow) && getComputedStyle(e).webkitLineClamp === "none") cut.push(e.textContent.slice(0, 40));
  return { areas: scene.areas.length, astray, unnamed, unread, cut, zoom: Math.round(window.bench.api().camera().z * 1000) / 1000, boxed: document.querySelectorAll(".lm-lm-name[data-name]").length, things: things.length, thingsOnThings: pairs(things), labels: labels.length, labelsOnLabels: over.length, over, textsOnScreen: words.length, lettersUnder12: small.length, smallest: small.sort((a, b) => a[0] - b[0]).slice(0, 5), nodes: document.querySelectorAll(".lm-cv *").length };
})()`;

/** Ms between frames while the canvas is moved and zoomed for two seconds: the middle, the slowest twentieth, the slowest. */
export const FRAMES = `new Promise((done) => {
  const a = window.bench.api(); a.whole(true);
  const c = a.camera(); const at = []; const t0 = performance.now();
  const step = (now) => {
    at.push(now);
    const t = (now - t0) / 2000;
    if (t >= 1) { const d = at.slice(1).map((v, i) => v - at[i]).sort((x, y) => x - y); return done({ frames: d.length, middle: +d[d.length >> 1].toFixed(1), slow: +d[Math.floor(d.length * 0.95)].toFixed(1), slowest: +d[d.length - 1].toFixed(1) }); }
    a.fly({ x: c.x + Math.sin(t * 6.283) * 900, y: c.y + Math.sin(t * 12.566) * 500, z: c.z * Math.exp(Math.sin(t * 3.1416) * 1.5) }, { jump: true });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
})`;

async function run() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: { look: { type: "string", multiple: true }, design: { type: "string", multiple: true }, light: { type: "string", multiple: true }, size: { type: "string", default: "1440x900" }, zoom: { type: "string" }, pick: { type: "boolean" }, count: { type: "boolean" }, signs: { type: "boolean" }, panel: { type: "boolean" }, rtl: { type: "boolean" }, letters: { type: "string" }, port: { type: "string" } },
  });
  const out = resolve(positionals[0] ?? "runs/canvas-look");
  mkdirSync(out, { recursive: true });
  const { page, go, stand, said, end } = await open({ size: v.size.split("x").map(Number), port: v.port && Number(v.port) });
  try {
    for (const look of v.look ?? ["plain"])
      for (const design of v.design ?? ["clinic", "bakery", "train", "school"])
        for (const light of v.light ?? ["night", "dusk", "day"]) {
          const name = `${look}-${design}-${light}${v.size === "1440x900" ? "" : `-${v.size}`}${v.panel ? "-panel" : ""}${v.rtl ? "-rtl" : ""}${v.letters ? `-${v.letters}` : ""}`;
          await go({ design, look, light, ...(v.signs ? { signs: "" } : {}), ...(v.panel ? { panel: "" } : {}), ...(v.rtl ? { rtl: "" } : {}), ...(v.letters ? { letters: v.letters } : {}) });
          await page.shot(join(out, `${name}-all.png`));
          if (v.count) console.log(name, JSON.stringify(await page.eval(COUNT)));
          const heavy = await page.eval(`(() => { const l = window.bench.lab; const n = {}; for (const k of l.links) n[k.on] = (n[k.on] ?? 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]; })()`);
          for (const z of v.zoom?.split(",") ?? []) {
            await page.eval("window.bench.api().whole(true)");
            await sleep(200);
            await stand(Number(z), heavy);
            await page.shot(join(out, `${name}-${z}.png`));
            if (v.count) console.log(name, z, JSON.stringify(await page.eval(COUNT)));
          }
          if (v.pick) {
            await page.eval("window.bench.api().whole(true)");
            await page.eval(`window.bench.pick(${JSON.stringify(heavy)})`);
            await sleep(500);
            await page.shot(join(out, `${name}-picked.png`));
            await stand(0.7, heavy);
            await sleep(300);
            await page.shot(join(out, `${name}-picked-near.png`));
          }
          if (v.count && light === (v.light ?? ["night"])[0]) console.log(name, "frames", JSON.stringify(await page.eval(FRAMES)));
        }
  } finally {
    for (const line of new Set(said)) console.log("console:", line);
    await end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  run().then(
    () => process.exit(0),
    (e) => {
      console.error(e.message);
      endAll();
      process.exit(1);
    },
  );
