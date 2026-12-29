// One walk through designs on the map with a real mouse and real keys, in the real window over a throwaway daemon and the
// scripted engine: no model is asked. About a minute.
//
//   node scripts/lab_walk.mjs                      walks, and says what did not hold
//   node scripts/lab_walk.mjs --out DIR            and takes a picture after each step
//   node scripts/lab_walk.mjs --size 1280x720 --theme light --lang ar --large --only move,back --ports 1450,1451
//
// A step is [name, async (w) => what one should know of it]. It throws, or calls `w.holds`, for what is not as it should
// be. Add yours to STEPS: they are walked in this order, and each begins where the one before it ended.

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { open } from "./lab_try_look.mjs";
import { endAll, sleep } from "./stage.mjs";

const [LARGE, EMPTY] = ["Lighthouse keepers", "Just begun"];
const [CTRL, SHIFT] = [2, 8];
/** The box where one writes to her. */
const ASK = '.lm-dock input[type="text"]';

/** What one has in hand on the way. */
function walker(app) {
  const { page, d } = app;
  const told = async (path, body) => {
    const r = await fetch(`${d.url}/labs/${w.id}${path}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { authorization: `Bearer ${d.token}`, "content-type": "application/json" } });
    if (!r.ok) throw new Error(`${path}: ${await r.text()}`);
    return r.json();
  };
  const w = {
    ...app,
    faults: [],
    told,
    holds: (what, ok, more = "") => void (ok || w.faults.push(`${w.step}: ${what}${more === "" ? "" : ` (${typeof more === "string" ? more : JSON.stringify(more)})`}`)),
    /** To another design. */
    to: async (design) => {
      w.id = Object.entries(d.designs).find(([n]) => n.startsWith(design))[1];
      await app.go(design);
      await w.rest();
    },
    /** Until nothing moves: the camera, and the branches that make room. */
    rest: async () => {
      const stands = () => page.eval(`[...document.querySelectorAll("[data-twig], .lm-cv__world")].map((e) => e.style.transform).join()`);
      let was = null;
      let still = 0;
      for (const until = Date.now() + 8000; Date.now() < until && still < 4; await sleep(60)) {
        const now = await stands();
        still = now === was ? still + 1 : 0;
        was = now;
      }
    },
    /** Until `what` holds, asked again and again. */
    until: async (what, most = 6000) => {
      for (const end = Date.now() + most; Date.now() < end; await sleep(60)) if (await what()) return true;
      return false;
    },
    /** The words of the catalog, in whichever language is on. */
    t: (key, vars = {}) => page.eval(`import("/src/lumen/locale/t.ts").then((m) => m.t(${JSON.stringify(key)}, ${JSON.stringify(vars)}))`),
    /** Where each one stands on the map, by id, in whole px of the world. */
    places: () => page.eval(`Object.fromEntries([...document.querySelectorAll("[data-twig]:not([data-gone])")].map((e) => { const m = /translate\\((-?[\\d.e-]+)px, (-?[\\d.e-]+)px\\)/.exec(e.style.transform); return [e.dataset.twig, [Math.round(+m[1]), Math.round(+m[2])]]; }))`),
    /** Ids of what does not stand where it did, against the middle. */
    moved: (was, now) => {
      const by = [now.heart[0] - was.heart[0], now.heart[1] - was.heart[1]];
      return Object.keys(was).filter((id) => !now[id] || Math.hypot(now[id][0] - was[id][0] - by[0], now[id][1] - was[id][1] - by[1]) > 2);
    },
    /** What does not stand where `to` has it, once the daemon had its time: a step of the design comes back through it. */
    astray: async (to) => {
      await w.until(async () => !w.moved(to, await w.places()).length, 5000);
      return w.moved(to, await w.places());
    },
    count: (sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
    words: (sel) => page.eval(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`),
    /** Presses the button in `scope` that has exactly these words of the catalog, on the screen or for a screen reader. */
    press: async (key, scope = "", vars) => {
      const words = await w.t(key, vars);
      const find = `(() => { const e = [...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find((x) => x.checkVisibility() && [x.innerText, ...[...x.children].map((y) => y.textContent)].some((y) => y.trim() === ${JSON.stringify(words)})); const b = e?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; })()`;
      if (!(await w.until(() => page.eval(find)))) throw new Error(`no button says ${words}`);
      await page.click(...(await page.eval(find)));
    },
    name: (id) => `[data-twig="${id}"] > .lm-mind-name`,
    box: (sel) => page.eval(`(() => { const b = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return b && { x: b.x, y: b.y, w: b.width, h: b.height }; })()`),
    middle: async (sel) => {
      const b = await w.box(sel);
      if (!b) throw new Error(`${sel} is not there`);
      return [b.x + b.w / 2, b.y + b.h / 2];
    },
    /** Whether all of it is on the map, free of its bars. */
    inSight: async (sel) => {
      const [b, map, foot] = [await w.box(sel), await w.box(".lm-cv"), await w.box(".lm-lab-under")];
      if (!b || b.x < map.x || b.y < map.y || b.x + b.w > map.x + map.w || b.y + b.h > foot.y + 2) return false;
      return page.eval(`(() => { const r = ${JSON.stringify(b)}; return ![...document.querySelectorAll(".lm-mind-bar:not([data-idle]), .lm-mind-small:not([data-idle])")].some((e) => { const b = e.getBoundingClientRect(); return r.x < b.right && b.left < r.x + r.w && r.y < b.bottom && b.top < r.y + r.h; }); })()`);
    },
    /** What of the open note is not where a hand and an eye reach it: its name under the bar at the top, every button over the line. */
    outOfReach: () =>
      page.eval(`(() => {
        const note = document.querySelector(".lm-mind-note");
        if (!note) return ["no note is open"];
        const name = note.closest("[data-twig]").querySelector(":scope > .lm-mind-name");
        const [bar, foot] = [document.querySelector(".lm-mind-bar:not(.lm-mind-said)").getBoundingClientRect(), document.querySelector(".lm-lab-under").getBoundingClientRect()];
        const out = (e) => { const b = e.getBoundingClientRect(); return b.top < bar.bottom - 1 || b.bottom > foot.top + 1 || b.left < 0 || b.right > innerWidth; };
        const covered = (e) => { const b = e.getBoundingClientRect(); const at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !e.contains(at); };
        return [name, ...note.querySelectorAll(".lm-mind-acts > button")].filter((e) => out(e) || covered(e)).map((e) => e.textContent);
      })()`),
    onIt: () => page.eval(`document.activeElement?.closest("[data-twig]")?.dataset.twig ?? null`),
    key: async (key, how = 0) => {
      await page.key(key, how);
      await w.rest();
    },
    undo: () => w.key("z", CTRL),
    redo: () => w.key("Z", CTRL | SHIFT),
    lab: () => told(""),
  };
  return w;
}

export const STEPS = [
  [
    "open",
    async (w) => {
      await w.to(LARGE);
      // the first time the map's own code comes later than the page, on a busy computer much later
      w.holds("the map is there", await w.until(() => w.count('[data-twig="heart"]'), 30000));
      await w.rest();
      const { areas, points } = await w.lab();
      const now = await w.places();
      w.holds("every area is there", areas.every((a) => now[a.id]));
      w.holds("and not every decision", points.some((p) => !now[p.id]));
      w.holds("her panel is folded", !(await w.count(".lm-lab-dock")));
      w.holds("the middle is in sight", await w.inSight(w.name("heart")));
      // between the bars of a window 720 px high there is no room for the middle and a question far from it at a size one
      // can read: there the word under the map that leads to her question is enough
      const low = (await w.box(".lm-cv")).h < 800;
      const asks = await w.inSight('[data-kind="ask"] > .lm-mind-name');
      w.holds(low ? "her question is in sight, or the way to it" : "and so is her question, whole", asks || (low && (await w.page.eval(`!!document.querySelector(".lm-lab-foot__pill button")?.checkVisibility()`))));
      const under = await w.page.eval(`(() => {
        const row = document.querySelector(".lm-mind-bar:not(.lm-mind-said)").getBoundingClientRect();
        const names = [...document.querySelectorAll('[data-twig]:not([data-gone]) > .lm-mind-name')];
        return names.filter((e) => { const b = e.getBoundingClientRect(); return b.left < row.right && row.left < b.right && b.top < row.bottom && row.top < b.bottom; }).map((e) => e.textContent);
      })()`);
      w.holds(`no name lies under the row over the map (${under.join(", ")})`, !under.length);
      return `${Object.keys(now).length} names`;
    },
  ],
  [
    "where to in words, and where she leads",
    async (w) => {
      const { areas } = await w.lab();
      const say = async (words) => {
        await w.page.click(...(await w.page.at(ASK)));
        await w.page.type(words);
        await w.page.key("Enter");
      };
      // what can be read of the map, against her words, the line under it, the bars and the small map
      const over = () => w.page.eval(`(() => {
        const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, e }; };
        const map = box(document.querySelector(".lm-cv")), foot = box(document.querySelector(".lm-lab-under"));
        const seen = (e) => { for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.opacity === "0" || s.visibility === "hidden" || s.display === "none") return false; } return true; };
        const names = [...document.querySelectorAll("[data-twig]:not([data-gone]) > :is(.lm-mind-name, .lm-mind-about, .lm-mind-more:not([data-less]), .lm-mind-note), .lm-mind-lit span:not([hidden])")].filter(seen).map(box)
          .map((b) => ({ ...b, l: Math.max(b.l, map.l), r: Math.min(b.r, map.r), t: Math.max(b.t, map.t), b: Math.min(b.b, map.b, foot.t) })).filter((b) => b.r - b.l > 1 && b.b - b.t > 1);
        const on = [...document.querySelectorAll(".lm-lab-her, .lm-lab-note, .lm-mind-small:not([data-idle])")].filter(seen).map(box);
        const hits = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
        const out = [];
        on.forEach((a, i) => { for (const b of [...names, ...on.slice(i + 1)]) if (hits(a, b) && !a.e.contains(b.e) && !b.e.contains(a.e)) out.push(a.e.className + " / " + b.e.textContent.slice(0, 30)); });
        for (const a of names.filter((n) => n.e.closest(".lm-mind-lit"))) for (const b of names) if (b !== a && hits(a, b)) out.push(a.e.textContent + " / " + b.e.textContent.slice(0, 30));
        return out;
      })()`);
      await say(await w.t("lab.mind.whole"));
      const all = await w.t("lab.wish.whole");
      w.holds("the whole map, at once and without her", await w.until(async () => (await w.words(".lm-lab-note"))?.includes(all)), await w.words(".lm-lab-note"));
      await w.rest();
      w.holds("every area is in sight", (await Promise.all(areas.map((a) => w.inSight(w.name(a.id))))).every(Boolean));
      w.holds("with nothing on words", !(await over()).length, await over());
      await say((await w.page.eval("document.documentElement.lang")) === "ar" ? "جولة" : "Walk me through it");
      w.holds("her answer stands there in writing", await w.until(() => w.count(".lm-lab-her"), 15000));
      const found = new Set();
      for (let i = 0; i < 9; i++) {
        await sleep(700);
        await w.rest();
        for (const x of await over()) found.add(x);
        if (w.shot && i % 4 === 0) await w.shot(`led-${i}`);
      }
      w.holds("and lies on no words, wherever she goes", !found.size, [...found]);
      await w.page.eval(`document.querySelector(".lm-lab-her > button").click()`);
      await w.press("lab.mind.depth.1");
      await w.page.send("Page.reload");
      await sleep(600);
      await w.page.until(`document.querySelector('[data-twig="heart"]')?.style.transform`);
      await w.rest();
    },
  ],
  [
    "unfold and fold",
    async (w) => {
      const was = Object.keys(await w.places()).length;
      await w.press("lab.mind.depth.3");
      await w.rest();
      const { points } = await w.lab();
      const now = await w.places();
      w.holds("everything is there", points.every((p) => now[p.id]));
      w.holds("everything has a level and a name for a screen reader", await w.page.eval(`[...document.querySelectorAll('[data-twig]:not([data-gone]) > [role="treeitem"]')].every((e) => +e.getAttribute("aria-level") > 0 && (e.getAttribute("aria-label") || e.textContent.trim()))`));
      await w.press("lab.mind.depth.1");
      await w.rest();
      w.holds("and folded again", Object.keys(await w.places()).length === was);
      return `${Object.keys(now).length} names`;
    },
  ],
  [
    "move a branch, and take it back",
    async (w) => {
      const { areas } = await w.lab();
      const ids = await w.page.eval(`(${JSON.stringify(areas.map((a) => a.id))}).filter((id) => { const b = document.querySelector('[data-twig="' + id + '"] > .lm-mind-name').getBoundingClientRect(); return b.y > 150 && b.bottom < innerHeight - 260 && b.x > 60 && b.right < innerWidth - 60; })`);
      const [one] = ids;
      const [first, [x, y]] = [await w.places(), await w.middle(w.name(one))];
      await w.page.drag([x, y], [x + 30, y + 60]);
      await w.rest();
      const then = await w.places();
      const moved = w.moved(first, then);
      const kids = new Set((await w.lab()).points.filter((p) => p.area === one).map((p) => p.id));
      w.holds("it moved with what hangs on it, and nothing else did", moved.includes(one) && moved.every((id) => id === one || kids.has(id)) && moved.length > 1, moved);
      await w.undo();
      w.holds("it stands where it was", !(await w.astray(first)).length);
      await w.redo();
      w.holds("and there again", !(await w.astray(then)).length);
      await w.press("lab.map.tidy");
      await w.rest();
      w.holds("tidied up it stands where it was", !(await w.astray(first)).length);
      await w.undo();
      w.holds("and one step takes that back", !(await w.astray(then)).length);
      await w.undo();
      await w.astray(first);
    },
  ],
  [
    "along the branches with the keyboard alone",
    async (w) => {
      const flip = await w.page.eval(`document.documentElement.dir === "rtl"`);
      await w.page.eval(`document.querySelector('[data-twig="heart"] > [role="treeitem"]').focus()`);
      await w.key(flip ? "ArrowLeft" : "ArrowRight");
      const area = await w.onIt();
      await w.key("ArrowDown");
      const next = await w.onIt();
      w.holds("from the middle to an area, and to the one below", (await w.lab()).areas.some((a) => a.id === area) && next && next !== area, [area, next]);
      await w.key(flip ? "ArrowLeft" : "ArrowRight");
      const one = await w.onIt();
      await w.key("Enter");
      const text = await w.words(`[data-twig="${one}"] > .lm-mind-note`);
      w.holds("it is read where it stands", !!text, text);
      w.holds("its name is in sight, whole", await w.inSight(w.name(one)));
      w.holds("and every button of its note", !(await w.outOfReach()).length, await w.outOfReach());
      await w.key("Escape");
      w.holds("closed, with the keyboard on its name", !(await w.count(".lm-mind-note")) && (await w.onIt()) === one);
      w.one = one;
    },
  ],
  [
    "other words, and back",
    async (w) => {
      const was = (await w.lab()).points.find((p) => p.id === w.one).name;
      await w.page.key("F2");
      await w.page.until(`document.activeElement?.tagName === "TEXTAREA"`);
      await w.page.key("a", CTRL);
      await w.page.type("Quite another beginning");
      await w.page.key("Enter");
      const nameIs = (name) => w.until(async () => (await w.lab()).points.find((p) => p.id === w.one)?.name === name);
      w.holds("it says the new words", await nameIs("Quite another beginning"));
      await w.rest();
      await w.key("Escape");
      await w.undo();
      w.holds("and the old ones after a step back", await nameIs(was));
    },
  ],
  [
    "write a decision and an area",
    async (w) => {
      const area = (await w.lab()).points.find((p) => p.id === w.one).area;
      await w.page.eval(`document.querySelector('[data-twig="${area}"] > [role="treeitem"]').focus()`);
      for (const [text, where] of [["A lantern to take along", "points"], ["What the harbour needs", "areas"]]) {
        await w.page.key("Insert");
        await w.page.until(`document.activeElement?.tagName === "TEXTAREA"`);
        await w.page.type(text);
        await w.page.key("Enter");
        w.holds(`${text} is there`, await w.until(async () => (await w.lab())[where].some((p) => p.name === text)));
        await w.rest();
        const id = (await w.lab())[where].find((p) => p.name === text)?.id;
        // the field stays open for the next thought; Enter with nothing in it ends it, on what was written last. A new area
        // can stand further from the middle, where one writes, than a low window is high
        w.holds("it is in sight, and one writes on", (where === "areas" || (await w.inSight(w.name(id)))) && (await w.page.eval(`document.activeElement?.tagName === "TEXTAREA" && !document.activeElement.value`)), [text, await w.box(w.name(id)), await w.box(".lm-mind-note")]);
        await w.key("Enter");
        w.holds("and one is taken to it", (await w.onIt()) === id && (await w.inSight(w.name(id))), [await w.onIt(), id]);
        await w.page.eval(`document.querySelector('[data-twig="heart"] > [role="treeitem"]').focus({ preventScroll: true })`);
      }
    },
  ],
  [
    "read a long one",
    async (w) => {
      const long = Array.from({ length: 5 }, (_, i) => `Sentence ${i + 1} of many says how the lamp is lit in the evening, who climbs the stairs, and what is written down after it.`).join(" ");
      const one = (await w.lab()).points.find((p) => p.name === "A lantern to take along");
      await w.told("/hand", { changes: [{ do: "point_change", id: one.id, text: long }] });
      await w.page.eval(`document.querySelector('[data-twig="${one.id}"] > [role="treeitem"]').focus()`);
      await w.key("Enter");
      await w.until(async () => (await w.words(".lm-mind-note"))?.includes("Sentence 5"));
      await w.rest();
      w.holds("its name and every button are in sight", !(await w.outOfReach()).length, await w.outOfReach());
      const scrolls = await w.count(".lm-mind-rolls[data-scroll]");
      if (scrolls) {
        const zoom = await w.words(".lm-mind-words output");
        await w.page.wheel(...(await w.middle(".lm-mind-rolls")), 2000);
        w.holds("its words scroll to their end, and the map does not move", (await w.until(() => w.page.eval(`(() => { const e = document.querySelector(".lm-mind-rolls"); return e.scrollTop > 0 && e.scrollTop + e.clientHeight >= e.scrollHeight - 2; })()`))) && zoom === (await w.words(".lm-mind-words output")));
      }
      if (w.shot) await w.shot("long");
      await w.press("lab.map.move", ".lm-mind-note");
      await sleep(300);
      await w.rest();
      w.holds("and so they are with a list among them", !(await w.outOfReach()).length, await w.outOfReach());
      if (w.shot) await w.shot("list");
      await w.key("Escape");
      return scrolls ? "it scrolls" : "all of it has room";
    },
  ],
  [
    "find one",
    async (w) => {
      await w.page.key("f", CTRL);
      await w.page.until(`document.activeElement?.closest(".lm-mind-find")`);
      await w.page.type("lantern");
      await w.rest();
      await w.key("Enter");
      const id = (await w.lab()).points.find((p) => p.name === "A lantern to take along").id;
      w.holds("it is in sight", await w.inSight(w.name(id)));
      if (w.shot) await w.shot("finding");
      await w.key("Escape");
      w.holds("the field is gone", !(await w.count(".lm-mind-find")));
    },
  ],
  [
    "every way to open one",
    async (w) => {
      const counts = () => w.page.eval(`[...document.querySelectorAll(".lm-lab-foot__now > .lm-lab-foot__drafts")].map((b) => { const r = b.getBoundingClientRect(); return [b.innerText.split("\\n")[0], r.x + r.width / 2, r.y + r.height / 2]; })`);
      const { out } = await w.lab();
      let ways = 0;
      /** Its name and all that can be done with it are there, wherever one came from. */
      const whole = async (how) => {
        ways++;
        await w.page.until(`document.querySelector(".lm-mind-n[data-open] .lm-mind-acts")`).catch(() => undefined);
        await w.rest();
        const id = await w.page.eval(`document.querySelector(".lm-mind-n[data-open]")?.dataset.twig ?? null`);
        w.holds(`${how}: one is open, its name in sight`, !!id && (await w.inSight(w.name(id))), id);
        w.holds(`${how}: with every button`, !(await w.outOfReach()).length, await w.outOfReach());
      };
      // the counts, also one right after the other, while the map is still on its way to the first
      for (const depth of [1, 3])
        for (const wait of [40, 1200]) {
          await w.key("Escape");
          await w.key("Escape");
          await w.press(`lab.mind.depth.${depth}`, ".lm-mind-row");
          await sleep(wait);
          const all = (await counts()).slice(0, out.length ? -1 : undefined);
          for (const [, [from]] of [...all, ...all.slice(0, 1)].entries()) {
            const [, x, y] = (await counts()).find(([word]) => word === from);
            await w.page.click(x, y);
            await sleep(wait);
            if (wait > 1000) await whole(`${from}, unfolded ${depth}`);
          }
          await whole(`one count after the other, ${wait} ms apart, unfolded ${depth}`);
        }
      // a name in a card, and back
      const link = `document.querySelector(".lm-mind-note li > button")`;
      if (await w.page.eval(`!!${link}`)) {
        const was = await w.page.eval(`document.querySelector(".lm-mind-n[data-open]").dataset.twig`);
        await w.page.eval(`${link}.click()`);
        await whole("a name in a card");
        await w.press("lab.says.back", ".lm-mind-bar");
        await whole("back");
        w.holds("back is where one was", (await w.page.eval(`document.querySelector(".lm-mind-n[data-open]")?.dataset.twig`)) === was);
      }
      await w.key("Escape");
      await w.press("lab.mind.whole");
      await w.rest();
      const { points } = await w.lab();
      for (const p of points.filter((_, i) => i % Math.ceil(points.length / 4) === 0)) {
        await w.page.key("f", CTRL);
        await w.page.until(`document.activeElement?.closest(".lm-mind-find")`);
        await w.page.type(p.name);
        await w.rest();
        await w.key("Enter");
        await w.press("lab.map.stand", ".lm-mind-find");
        await w.key("Enter");
        await whole(`found and read: ${p.name}`);
        await w.key("Escape");
      }
      return `${ways} ways`;
    },
  ],
  [
    "through the drafts",
    async (w) => {
      const drafts = async () => (await w.lab()).points.filter((p) => p.state === "draft").length;
      const n = await drafts();
      w.holds("some wait", n > 0);
      await w.press("lab.drafts", ".lm-lab-foot", { n });
      await w.page.until(`document.querySelector(".lm-mind-why")`);
      await w.rest();
      const id = await w.page.eval(`document.querySelector(".lm-mind-why").closest("[data-twig]").dataset.twig`);
      w.holds("the first is open, and its name in sight", await w.inSight(w.name(id)));
      w.holds("with every button", !(await w.outOfReach()).length, await w.outOfReach());
      if (w.shot) await w.shot("draft");
      // what has just slid under a resting pointer takes no press for a while
      await sleep(800);
      await w.press("lab.says.walk.keep", ".lm-mind-note");
      const stateIs = (state) => w.until(async () => (await w.lab()).points.find((p) => p.id === id)?.state === state);
      w.holds("it is kept", await stateIs("kept"));
      // she may write new ones meanwhile: those are left out, until the walk says that none is left
      const done = await w.t("lab.says.walk.done.drafts");
      const ended = async () => (await w.words(".lm-mind-said"))?.includes(done);
      for (let more = 0; more < 4 && !(await w.until(ended, 1500)); more++) {
        await sleep(800);
        await w.press("lab.says.walk.leave", ".lm-mind-note");
      }
      w.holds("it says that none is left", await w.until(ended), await w.words(".lm-mind-said"));
      return `${n} waited`;
    },
  ],
  [
    "to the list and back",
    async (w) => {
      const was = await w.places();
      await w.press("lab.map.view.list");
      await w.page.until(`document.querySelector(".lm-lab-card")`);
      await w.press("lab.map.view.canvas");
      await w.page.until(`document.querySelector("[data-twig]")`);
      await w.rest();
      w.holds("everything stands where it was", !w.moved(was, await w.places()).length, w.moved(was, await w.places()));
    },
  ],
  [
    "close and open again",
    async (w) => {
      await w.press("lab.mind.depth.2");
      await w.rest();
      const was = await w.places();
      await sleep(1200);
      await w.page.send("Page.reload");
      await sleep(600);
      await w.page.until(`document.querySelector('[data-twig="heart"]')?.style.transform`);
      await w.rest();
      const now = await w.places();
      w.holds("everything stands where it was, folded as it was", !w.moved(was, now).length && Object.keys(was).length === Object.keys(now).length, [Object.keys(was).length, Object.keys(now).length, w.moved(was, now)]);
    },
  ],
  [
    "from nothing",
    async (w) => {
      await w.to(EMPTY).catch(() => undefined);
      await w.page.until(`document.querySelector(".lm-lab-begin__said")`);
      w.holds("the person's own sentence stands there", (await w.words(".lm-lab-begin__said")) === (await w.lab()).sentence);
      await w.page.until(`document.querySelectorAll(".lm-dc-opts button").length`);
      await w.page.click(...(await w.page.at(".lm-dc-opts button")));
      await w.page.until(`document.querySelector('[data-twig="heart"]')`);
      await w.rest();
      w.holds("the first answer gives the map its first area", (await w.lab()).areas.length === 1 && Object.keys(await w.places()).length > 1);
    },
  ],
  [
    "her question, answered on the map",
    async (w) => {
      // the panel stood open while there was no map
      if (await w.count(".lm-lab-dock")) await w.page.click(...(await w.page.at(".lm-lab-dock .lm-dc-head button, .lm-lab-dock button")));
      await w.rest();
      await w.page.click(...(await w.middle('[data-kind="ask"]:not([data-gone]) > .lm-mind-name')));
      await w.rest();
      w.holds("her question is in sight with its answers", await w.inSight(".lm-mind-note"));
      w.holds("and with what one says instead", !(await w.outOfReach()).length, await w.outOfReach());
      const rounds = (await w.lab()).rounds;
      const at = await w.middle(".lm-mind-option:nth-child(2) > b");
      const question = await w.middle('[data-kind="ask"]:not([data-gone]) > .lm-mind-name');
      await w.page.move(...at);
      await sleep(400);
      await w.rest();
      const said = await w.words(".lm-mind-said");
      w.holds("the answer is marked", (await w.count(".lm-mind-option[data-meant]")) === 1);
      w.holds("what would come stands on the map", (await w.count('[data-sign="comes"]:not([data-gone])')) > 0);
      const now = await w.middle('[data-kind="ask"]:not([data-gone]) > .lm-mind-name');
      w.holds("it is said, and the question stays under the hand", !!said && Math.hypot(now[0] - question[0], now[1] - question[1]) < 2, [said, question, now]);
      if (w.shot) await w.shot("pointed");
      const had = new Set([...(await w.lab()).points, ...(await w.lab()).areas].map((x) => x.id));
      await w.page.click(...(await w.middle(".lm-mind-option:nth-child(2) > b")));
      w.holds("it is taken", await w.until(async () => (await w.lab()).rounds > rounds));
      await w.rest();
      await sleep(600);
      const lab = await w.lab();
      const came = [...lab.areas, ...lab.points].map((x) => x.id).filter((id) => !had.has(id));
      const seen = await Promise.all(came.map((id) => w.inSight(w.name(id))));
      w.holds("and the map is where something came", !came.length || seen.some(Boolean), came);
      return said;
    },
  ],
  [
    "she asks first",
    async (w) => {
      const { ways } = { ways: await w.t("lab.way.ask") };
      await w.page.click(...(await w.page.named(ways)));
      await w.page.click(...(await w.page.at(ASK)));
      await w.page.type("A lamp that turns; A boat below; A book for the nights");
      await w.page.key("Enter");
      await w.page.until(`document.querySelectorAll(".lm-mind-takes").length > 1`);
      await w.rest();
      await sleep(1200);
      w.holds("what would come is in sight, one after the other", await w.page.eval(`[...document.querySelectorAll(".lm-mind-takes")].every((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; })`));
      const points = (await w.lab()).points.length;
      const parts = (await w.lab()).offer.parts.length;
      if (w.shot) await w.shot("offered");
      await w.press("lab.offer.take", ".lm-mind-takes");
      w.holds("one is taken where it would stand", await w.until(async () => (await w.lab()).points.length === points + 1));
      await w.rest();
      for (let left = parts - 1; left; left--) {
        await w.press("lab.offer.leave", ".lm-mind-takes");
        w.holds("one is left", await w.until(async () => ((await w.lab()).offer?.parts.length ?? 0) === left - 1));
        await w.rest();
      }
      w.holds("nothing else came", (await w.lab()).points.length === points + 1);
      await w.page.click(...(await w.page.named(await w.t("lab.way.do"))));
    },
  ],
  [
    "looking again",
    async (w) => {
      const { points } = await w.lab();
      const [on] = points;
      const rests = points.filter((p) => p.id !== on.id).slice(0, 2);
      await w.told("/hand", { changes: rests.map((p) => ({ do: "link", point: p.id, on: on.id, why: "Tied by hand." })) });
      await w.press("lab.mind.depth.3");
      await w.rest();
      await w.page.click(...(await w.middle(w.name(on.id))));
      await w.rest();
      await w.page.key("F2");
      await w.page.until(`document.activeElement?.tagName === "TEXTAREA"`);
      await w.page.key("a", CTRL);
      await w.page.type("Quite another beginning");
      await w.page.key("Enter");
      await w.until(async () => (await w.lab()).points.find((p) => p.id === on.id).name === "Quite another beginning");
      await w.rest();
      await w.press("lab.map.again", ".lm-lab-foot", { n: rests.length });
      await w.page.until(`document.querySelector(".lm-mind-why")`);
      await w.rest();
      const line = await w.page.eval(`(() => { const all = [...document.querySelectorAll(".lm-lab-foot__now button, .lm-lab-foot__now .lm-lab-foot__words, .lm-lab-foot__mind button")].filter((e) => e.checkVisibility()).map((e) => [e.textContent, e.getBoundingClientRect()]).filter(([, b]) => b.width > 1); return all.flatMap(([x, a], i) => all.slice(i + 1).filter(([, b]) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).map(([y]) => x + " / " + y)); })()`);
      w.holds("nothing in the line under the map lies on anything", !line.length, line);
      const why = await w.words(".lm-mind-why");
      w.holds("the reason names what changed", why.includes("Quite another beginning"), why);
      if (w.shot) await w.shot("again");
      for (const _ of rests) {
        w.holds("every button is in sight", !(await w.outOfReach()).length, await w.outOfReach());
        await w.press("lab.says.walk.holds", ".lm-mind-note");
        await sleep(400);
        await w.rest();
      }
      const done = await w.t("lab.says.walk.done.again");
      w.holds("it says that nothing is left", await w.until(async () => (await w.words(".lm-mind-said"))?.includes(done)));
      return why;
    },
  ],
];

async function run() {
  const { values } = parseArgs({ options: { out: { type: "string" }, size: { type: "string", default: "1440x900" }, theme: { type: "string", default: "dark" }, only: { type: "string" }, lang: { type: "string", default: "en" }, large: { type: "boolean" }, ports: { type: "string" } } });
  const begun = Date.now();
  const app = await open({ size: values.size.split("x").map(Number), theme: values.theme, lang: values.lang, large: values.large, ports: values.ports?.split(",").map(Number) });
  const w = walker(app);
  if (values.out) mkdirSync(values.out, { recursive: true });
  const walked = Date.now();
  try {
    for (const [i, [name, step]] of STEPS.entries()) {
      if (values.only && i && !values.only.split(",").some((o) => name.includes(o))) continue;
      w.step = name;
      // what has just slid under a resting pointer takes no press for a while
      await sleep(750);
      const at = Date.now();
      const file = (what) => join(values.out, `${String(i + 1).padStart(2, "0")}-${what}.png`);
      w.shot = values.out ? (what) => w.page.shot(file(what)) : null;
      const said = await step(w);
      console.log(`${String(Date.now() - at).padStart(6)} ms  ${name}${said ? `: ${said}` : ""}`);
      if (values.out) await w.page.shot(file(name.replace(/\W+/g, "-")));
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
