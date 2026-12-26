// Does Think lab's canvas fit, and can it be read? The real shell on simulated labs, in a headless browser:
// each lab at every window, with the question's panel open and small, in both languages, with normal and
// large text, on the overview, inside each area and on each point and idea. It counts what is cut, on top of
// something else, outside its place or under the app's smallest letters, and names each fault.
//
//   node scripts/lab_fit.mjs                        all of it (about seven minutes)
//   node scripts/lab_fit.mjs --size 1280x720 --lab whole --lang en --text large --panel small   any part of it
//   node scripts/lab_fit.mjs --overview             the canvases only, no steps in
//   node scripts/lab_fit.mjs --with drawn           with pictures; also `extra`, `full`, `arabic` (testing/variants.ts)
//   node scripts/lab_fit.mjs --when whole           what gives way at each window, and when
//
// Exit 1 when there is a fault. The page is `lumen/lab/testing/lab.html`: the dev server has it, no build does.
// No daemon, no model, nothing of the person's.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Page, ROOT, cleanEnv, endAll, endTree, freePort, sleep, start, startBrowser } from "./stage.mjs";

const { values: arg } = parseArgs({
  options: { size: { type: "string" }, lab: { type: "string" }, lang: { type: "string" }, text: { type: "string" }, panel: { type: "string" }, with: { type: "string", default: "" }, when: { type: "string" }, overview: { type: "boolean", default: false } },
});
const some = (given, all) => (given ? given.split(",") : all);
const SIZES = some(arg.size, ["1280x720", "1366x768", "1440x900", "1600x900", "1920x1080", "2560x1440"]);
const LABS = some(arg.when ?? arg.lab, ["empty", "first", "proposal", "ordered", "whole"]);
const LANGS = some(arg.lang, ["en", "ar"]);
const TEXTS = some(arg.text, ["normal", "large"]);
const PANELS = some(arg.panel, ["open", "small"]);
const WITH = arg.with.split(",").filter(Boolean);

/** Runs in the page: walks one canvas and answers its faults. */
const walk = async (deep) => {
  const faults = new Set();
  const counts = { pages: 0, scrolled: 0, least: 99 };
  const tick = () => new Promise((done) => setTimeout(done));
  const stage = document.querySelector(".lm-lab");
  const floor = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--fs-xs")) || 12;
  const lab = window.labPage.lab();
  const said = (text) => (text.length > 42 ? `${text.slice(0, 40)}..` : text);

  /** Every line of words that is seen, once: the text itself, not the boxes around it. */
  const lines = (root) => {
    const out = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const seen = new Map();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      const text = node.textContent.trim();
      if (!text) continue;
      if (!seen.has(el)) seen.set(el, !el.closest(".lm-lab-sr, .lm-lab-face, [hidden]") && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
      if (!seen.get(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0)) continue;
      // a face's own box is higher than its letters: in a tight line the letters keep to the line
      const style = getComputedStyle(el);
      const slack = Math.max(0, (range.getClientRects()[0].height - (parseFloat(style.lineHeight) || Infinity)) / 2);
      out.push({ el, text, box: { left: box.left, right: box.right, top: box.top + slack, bottom: box.bottom - slack }, rects: [...range.getClientRects()], size: parseFloat(style.fontSize) });
    }
    return out;
  };
  const inside = (a, b, by = 1) => a.left >= b.left - by && a.right <= b.right + by && a.top >= b.top - by && a.bottom <= b.bottom + by;
  const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;

  const check = (where) => {
    counts.pages += 1;
    const say = (what) => faults.add(`${where}: ${what}`);
    const win = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    const place = stage.querySelector(".lm-lab-place").getBoundingClientRect();
    const page = stage.querySelector(".lm-lab-page");
    const body = page?.querySelector(".lm-lab-page__body");
    const scrolls = page?.hasAttribute("data-scroll");
    if (scrolls) counts.scrolled += 1;
    if (scrolls && page.dataset.kind === "area") say("a card's page scrolls");
    if (!inside(place, win) || !inside(stage.getBoundingClientRect(), win)) say("the canvas is outside the window");

    // what is read now: the open page, else the canvas; and always the line under it
    const root = page ?? stage.querySelector(".lm-lab-canvas, .lm-lab-begin");
    // what a long page has scrolled out of sight is not drawn
    const view = scrolls ? body.getBoundingClientRect() : null;
    const words = lines(root).filter((w) => !view || !body.contains(w.el) || inside(w.box, view, 0));
    const foot = lines(stage.querySelector(".lm-lab-foot"));
    for (const w of [...words, ...foot]) {
      counts.least = Math.min(counts.least, w.size);
      if (w.size < floor - 0.01) say(`letters of ${w.size} px under the floor of ${floor}: ${said(w.text)}`);
      const host = w.el.closest(".lm-lab-foot") ? stage.querySelector(".lm-lab-under") : scrolls && w.el.closest(".lm-lab-page__body") ? null : (body && w.el.closest(".lm-lab-page__body")) || root;
      if (host && !inside(w.box, host.getBoundingClientRect(), 1.5)) say(`outside its place: ${said(w.text)}`);
      const card = w.el.closest(".lm-lab-card");
      if (card && !inside(w.box, card.getBoundingClientRect())) say(`outside its card: ${said(w.text)}`);
      // a box that hides what does not fit in it
      for (let el = w.el; el && el !== stage; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1) say(`cut at the side: ${said(w.text)}`);
        if (style.overflowY !== "visible" && !(el === body && scrolls) && el.scrollHeight > el.clientHeight + 1) say(`cut below: ${said(w.text)}`);
      }
    }
    const rows = [...words, ...foot].flatMap((w) => w.rects.map((r) => ({ text: w.text, el: w.el, r })));
    rows.sort((a, b) => a.r.top - b.r.top);
    rows.forEach((a, i) => {
      for (let j = i + 1; j < rows.length && rows[j].r.top < a.r.bottom - 3; j++) if (a.el !== rows[j].el && over(a.r, rows[j].r)) say(`on top of each other: ${said(a.text)} / ${said(rows[j].text)}`);
    });
    const boxes = (sel) => [...stage.querySelectorAll(sel)].map((el) => ({ name: el.textContent.trim().slice(0, 24) || sel, r: el.getBoundingClientRect() }));
    const parts = [...(page ? [] : boxes(".lm-lab-card, .lm-lab-part, .lm-lab-lead")), ...boxes(".lm-lab-foot, .lm-lab-dock")];
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => over(a.r, b.r) && say(`boxes on top of each other: ${a.name} / ${b.name}`)));
    for (const c of page ? [] : boxes(".lm-lab-card")) if (!inside(c.r, place)) say(`a card outside the canvas: ${c.name}`);
    const panel = stage.querySelector(".lm-lab-dock .lm-dc, .lm-lab-foot__pill > *");
    if (panel && !inside(panel.getBoundingClientRect(), win)) say("the question is outside the window");

    // nothing is left out without a word: what a card does not show, it counts
    if (!page && lab.areas.length) {
      const canvas = stage.querySelector(".lm-lab-canvas");
      for (const a of lab.areas) {
        const card = canvas.querySelector(`[data-card="${a.id}"]`);
        const names = lab.points.filter((p) => p.area === a.id);
        const shown = names.filter((p) => canvas.querySelector(`[data-rove="${p.id}"]`)?.getClientRects().length).length;
        const more = card.querySelector(".lm-lab-more");
        const counted = more?.getClientRects().length ? Number(/\d+/.exec(more.textContent)?.[0] ?? (names.length - shown <= 2 ? names.length - shown : 0)) : 0;
        if (shown + counted !== names.length) say(`${a.name}: ${names.length} points, ${shown} shown and ${counted} counted`);
      }
    }
  };

  const letters = stage.querySelector(".lm-lab-canvas");
  // plan.ts counts how high each card stands: one line may break a hair sooner, a second card off is a wrong measure
  const off = (letters ? window.labPage.heights() : []).filter((c) => Math.abs(c.counted - c.stands) > 1);
  if (off.length > 1) faults.add(`the whole: ${off.length} cards stand at another height than counted: ${off[0].id} ${off[0].counted} and ${Math.round(off[0].stands)}`);

  const press = async (el) => {
    el.click();
    await tick();
  };
  const out = () => press(stage.querySelector(".lm-lab-out"));
  check("the whole");
  if (deep) {
    const members = (id) => stage.querySelector(`.lm-lab-canvas [data-rove="${id}"]`);
    for (const a of lab.areas) {
      await press(members(a.id));
      check(a.name);
      for (const p of [...lab.points.filter((x) => x.area === a.id), ...lab.ideas]) {
        const on = stage.querySelector(`.lm-lab-page [data-rove="${p.id}"]`);
        if (!on) {
          if (p.area) faults.add(`${a.name}: ${p.name} is not on its page`);
          continue;
        }
        await press(on);
        check(`${a.name} / ${p.name}`);
        await out();
      }
      await out();
      if (stage.querySelector(".lm-lab-page")) return { faults: [`${a.name}: the way out does not lead back`], ...counts };
    }
  }
  const fit = window.labPage.fit();
  return {
    faults: [...faults],
    ...counts,
    canvas: letters && {
      px: Math.round(parseFloat(getComputedStyle(letters).fontSize) * 10) / 10,
      panel: stage.hasAttribute("data-docked") ? "open" : "small",
      ideas: letters.hasAttribute("data-counted") ? "counted" : "by name",
      groups: letters.hasAttribute("data-bare") ? "without names" : "named",
      left: fit.hidden.size,
      cards: Object.keys(fit.more).length,
    },
  };
};

const profile = mkdtempSync(join(tmpdir(), "athena-lab-fit-"));
let browser;
const began = Date.now();
let [pages, scrolled, faults] = [0, 0, 0];
try {
  const port = await freePort();
  // a server that does not follow edits: the code as it stood at the start, so a file saved meanwhile moves nothing
  const serve = `import { createServer } from "vite"; await (await createServer({ server: { port: ${port}, strictPort: true, hmr: false, watch: null } })).listen();`;
  const vite = start(process.execPath, ["--input-type=module", "-e", serve], { cwd: join(ROOT, "apps/desktop"), env: cleanEnv() });
  let log = "";
  for (const stream of [vite.stdout, vite.stderr]) stream.on("data", (b) => (log += b));
  const origin = `http://localhost:${port}`;
  for (let i = 0; !(await fetch(origin).then((r) => r.ok, () => false)); i++) {
    if (vite.exitCode !== null || i > 300) throw new Error(`the dev server did not start:\n${log}`);
    await sleep(100);
  }
  browser = await startBrowser(profile);

  for (const size of SIZES) {
    const page = await Page.open(browser, { size: size.split("x").map(Number) });
    const errors = [];
    const off = browser.on((m) => {
      if (m.sessionId !== page.sessionId) return;
      if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    });
    await page.send("Page.navigate", { url: `${origin}/src/lumen/lab/testing/lab.html?lab=whole&calm=1` });
    await page.until(`document.querySelector(".lm-lab-canvas[data-set]")`, 60_000);
    // every face the pages use, so none comes in halfway
    await page.eval(`Promise.all([...document.fonts].map((f) => f.load().catch(() => null))).then(() => 1)`);
    const found = [];
    const of = { pages: 0, least: 99 };
    for (const lab of LABS)
      for (const lang of LANGS)
        for (const text of TEXTS)
          for (const panel of arg.when ? ["auto"] : PANELS) {
            await page.eval(`labPage.show(${JSON.stringify({ lab, lang, large: text === "large", panel, with: WITH })})`);
            // the sizes are read by an observer, after the frame
            await page.eval("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))))");
            const name = `${size} ${lab}, ${lang}, ${text} text, panel ${panel}`;
            const r = await page.eval(`(${walk})(${!arg.overview && !arg.when})`);
            of.pages += r.pages;
            of.least = Math.min(of.least, r.least);
            scrolled += r.scrolled;
            found.push(...r.faults.map((f) => `${name}: ${f}`));
            if (arg.when && r.canvas) {
              const c = r.canvas;
              console.log(`${name.replace(", panel auto", "")}: letters ${c.px} px, panel ${c.panel}, ideas ${c.ideas}, groups ${c.groups}, ${c.left ? `${c.left} points counted on ${c.cards} cards` : "every point named"}`);
            }
          }
    found.push(...new Set(errors.map((e) => `${size}: the page said: ${e.split("\n")[0]}`)));
    pages += of.pages;
    faults += found.length;
    console.log(`${size}: ${of.pages} pages, ${found.length} faults, smallest letters ${of.least} px`);
    for (const f of found.slice(0, 40)) console.log(`  ${f}`);
    if (found.length > 40) console.log(`  and ${found.length - 40} more`);
    off();
    await page.close();
  }
} finally {
  if (browser?.pid) endTree(browser.pid);
  endAll();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  } catch {
    // the browser still holds a file of its own profile; the system's temp folder is emptied by itself
  }
}
console.log(`${pages} pages, ${faults} faults, ${scrolled} long points read on by scrolling, ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(faults ? 1 : 0);
