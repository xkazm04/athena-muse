// Does Think lab's canvas fit, and can it be read? The real shell on simulated labs, in a headless browser:
// each lab at every window, with the question's panel open and small, in both languages, with normal and
// large text, on the overview, inside each area and on each point and idea. It counts what is cut, on top of
// something else, outside its place or under the app's smallest letters, room left empty beside tight lines, a
// point of the person's that gave way before a draft, and names each fault. Each window is also made smaller
// while its cards still glide.
//
//   node scripts/lab_fit.mjs                        all of it (about ten minutes)
//   node scripts/lab_fit.mjs --size 1280x720 --lab whole --lang en --text large --panel small   any part of it
//   node scripts/lab_fit.mjs --overview             the canvases only, no steps in
//   node scripts/lab_fit.mjs --with drawn           with pictures; also `drafty`, `extra`, `full`, `arabic` (testing/variants.ts)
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
const LABS = some(arg.when ?? arg.lab, ["empty", "first", "proposal", "ordered", "whole", "drafts", "pictures"]);
const LANGS = some(arg.lang, ["en", "ar"]);
const TEXTS = some(arg.text, ["normal", "large"]);
const PANELS = some(arg.panel, ["open", "small"]);
const WITH = arg.with.split(",").filter(Boolean);

/** Runs in the page: walks one canvas and answers its faults. */
const walk = async (deep) => {
  const faults = new Set();
  const counts = { pages: 0, scrolled: 0, least: 99, clear: 99, empty: 0 };
  const tick = () => new Promise((done) => setTimeout(done));
  const stage = document.querySelector(".lm-lab");
  const floor = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--fs-xs")) || 12;
  const lab = window.labPage.lab();
  // what stays on its card whatever goes
  const held = new Set([...lab.clashes.flatMap((c) => [c.a, c.b]), ...(lab.last?.changed ?? []).map((c) => c.id), ...(lab.asks[0]?.touches ?? [])]);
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

  // `every`: the person asked to see every draft
  const check = (where, every = false) => {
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
        // drafts give way first: no kept point is counted while the card still names a draft nothing holds there;
        // and the other way round while every draft is asked for
        const { hidden } = window.labPage.fit();
        const first = (p) => (every ? p.state !== "draft" : p.state === "draft" && !held.has(p.id));
        const free = names.filter((p) => first(p) && !hidden.has(p.id));
        const gone = names.filter((p) => (p.state === "draft") === every && hidden.has(p.id));
        if (gone.length && free.length) say(`${a.name}: "${gone[0].name}" is counted while "${free[0].name}" stands, which gives way first`);
      }
      // the sentence stands clear of its line, whatever its letters: the deepest ones of both scripts
      const rule = canvas.querySelector(".lm-lab-rule")?.getBoundingClientRect().top;
      for (const el of rule ? canvas.querySelectorAll(".lm-lab-part") : []) {
        const mark = el.firstElementChild.appendChild(document.createElement("i"));
        mark.style.cssText = "display:inline-block;inline-size:0;block-size:0";
        const base = mark.getBoundingClientRect().bottom;
        mark.remove();
        const style = getComputedStyle(el);
        const ink = document.createElement("canvas").getContext("2d");
        ink.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const clear = rule - base - ink.measureText(/[\u0600-\u06ff]/.test(el.textContent) ? "\u062c\u062d\u0639\u064a" : "gyjp").actualBoundingBoxDescent;
        counts.clear = Math.min(counts.clear, clear);
        if (clear < 2) say(`the sentence stands ${Math.round(clear * 10) / 10} px over its line: ${said(el.textContent)}`);
      }
      for (const img of canvas.querySelectorAll(".lm-lab-card:not([data-roomy]) img.lm-lab-card__picture")) {
        const r = img.getBoundingClientRect();
        if (img.naturalWidth && Math.abs(r.width / r.height / (img.naturalWidth / img.naturalHeight) - 1) > 0.03) say(`a picture is cut: ${img.closest(".lm-lab-card").textContent.trim().slice(0, 24)}`);
      }
      const left = window.labPage.left();
      if (left?.richer) say(`${left.px} px stay empty where larger letters or more air would fit`);
      if (left?.least && left.air < 4) counts.empty = Math.max(counts.empty, left.px);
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
  /** Every card and name stands where it glided to. */
  const landed = () => Promise.all(letters.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null)));
  check("the whole");
  const before = window.labPage.fit();
  if (before && lab.points.some((p) => p.state === "draft" && before.hidden.has(p.id))) {
    const line = stage.querySelector(".lm-lab-foot__drafts");
    await press(line);
    await landed();
    check("the whole, every draft asked for", true);
    await press(line);
    await landed();
    if ([...window.labPage.fit().hidden].join() !== [...before.hidden].join()) faults.add("the whole: the drafts let go, it does not stand as before");
  }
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
      air: window.labPage.left().air,
      empty: window.labPage.left().px,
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
    const of = { pages: 0, least: 99, clear: 99, empty: 0 };
    const add = (r) => {
      of.pages += r.pages;
      of.least = Math.min(of.least, r.least);
      of.clear = Math.min(of.clear, r.clear);
      of.empty = Math.max(of.empty, r.empty);
    };
    for (const lab of LABS)
      for (const lang of LANGS)
        for (const text of TEXTS)
          for (const panel of arg.when ? ["auto"] : PANELS) {
            // the labs with drafts and pictures are read in Arabic letters too, which reach further over and under a line
            const own = lang === "ar" && (lab === "drafts" || lab === "pictures") ? ["arabic", ...WITH] : WITH;
            await page.eval(`labPage.show(${JSON.stringify({ lab, lang, large: text === "large", panel, with: own })})`);
            // the sizes are read by an observer, after the frame
            await page.eval("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))))");
            const name = `${size} ${lab}, ${lang}, ${text} text, panel ${panel}`;
            const r = await page.eval(`(${walk})(${!arg.overview && !arg.when})`);
            add(r);
            scrolled += r.scrolled;
            found.push(...r.faults.map((f) => `${name}: ${f}`));
            if (arg.when && r.canvas) {
              const c = r.canvas;
              console.log(`${name.replace(", panel auto", "")}: letters ${c.px} px, panel ${c.panel}, ideas ${c.ideas}, groups ${c.groups}, ${c.left ? `${c.left} points counted on ${c.cards} cards` : "every point named"}, ${c.air} px between points, ${c.empty} px empty`);
            }
          }
    // the same window made smaller and larger again while the cards still glide: nothing is measured under way
    if (!arg.when)
      for (const lang of LANGS) {
        const at = { lab: "drafts", lang, large: false, calm: false, with: lang === "ar" ? ["arabic", ...WITH] : WITH };
        await page.eval(`labPage.show(${JSON.stringify({ ...at, panel: "small" })})`);
        await sleep(700);
        const [w, h] = size.split("x").map(Number);
        for (const height of [h - 110, h]) {
          await page.send("Emulation.setDeviceMetricsOverride", { width: w, height, deviceScaleFactor: 1, mobile: false });
          await sleep(140);
        }
        await sleep(900);
        const r = await page.eval(`(${walk})(false)`);
        add(r);
        found.push(...r.faults.map((f) => `${size} drafts, ${lang}, made smaller under way: ${f}`));
        await page.eval(`labPage.show({ calm: true })`);
      }
    found.push(...new Set(errors.map((e) => `${size}: the page said: ${e.split("\n")[0]}`)));
    pages += of.pages;
    faults += found.length;
    console.log(`${size}: ${of.pages} pages, ${found.length} faults, smallest letters ${of.least} px, the sentence ${Math.round(of.clear * 10) / 10} px or more over its line, at most ${of.empty} px empty beside close lines`);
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
