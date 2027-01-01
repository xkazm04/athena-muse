// The page a project added from a folder has of its own (ADR 0240), walked in the app's window with a real mouse: it opens, a press
// in it opens a signature, a run and the work view, the way back leads back, and what it may not do does nothing.
//
//   node scripts/front.mjs                      the invented bakery of scripts/front_fixture.py
//   node scripts/front.mjs --page <folder>      a page that lies there with files.json and data.json: pictures alone, by night and day
//   node scripts/front.mjs --out <folder>       where the pictures go, else runs/front/
// In a headless browser on a throwaway folder, without the shell: what the walls hold in the app itself, scripts/frame.mjs tries.

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { clear, dress, unread, up } from "./look.mjs";
import { Page, ROOT, SHOWN, endAll, endTree, sleep, startBrowser, windowUrl } from "./stage.mjs";

const { values: opt } = parseArgs({ options: { page: { type: "string" }, out: { type: "string", default: join(ROOT, "runs", "front") }, name: { type: "string", default: "front" } } });
mkdirSync(opt.out, { recursive: true });
if (opt.page) process.env.ATHENA_FRONT_PAGE = opt.page;
const base = mkdtempSync(join(tmpdir(), "athena-front-"));
const done = [];
let browser, failed = false;
const say = (what, ok, more = "") => {
  done.push({ what, ok, more });
  failed ||= !ok;
  console.log(`${ok ? "yes" : "NO "} ${what}${more ? `: ${more}` : ""}`);
};

/** The window at the project, with what the frame in it says on the console. */
async function open(d, size, { palette = "lumen", theme = "dark", locale = "en" } = {}) {
  await dress(d, { theme, locale, palette, tier: "plain", letters: "standard" });
  const page = await Page.open(browser, { size });
  const kids = new Map(), said = [];
  browser.on((m) => {
    if (m.sessionId === page.sessionId && m.method === "Target.attachedToTarget" && m.params.targetInfo.type === "iframe") {
      kids.set(m.params.targetInfo.targetId, m.params.sessionId);
      void browser.send("Runtime.enable", {}, m.params.sessionId).catch(() => undefined);
      void browser.send("Log.enable", {}, m.params.sessionId).catch(() => undefined);
    }
    if (m.sessionId === page.sessionId && m.method === "Target.detachedFromTarget") kids.delete(m.params.targetId);
    if (m.method === "Runtime.exceptionThrown" && [...kids.values()].includes(m.sessionId)) said.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Log.entryAdded" && [...kids.values()].includes(m.sessionId) && m.params.entry.level === "error") said.push(m.params.entry.text);
  });
  await page.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  const began = Date.now();
  await page.send("Page.navigate", { url: windowUrl(d, `#p/${d.projects.front}/use`) });
  await page.until(SHOWN);
  await page.until(`document.querySelector('.lm-front__page[data-state="open"]') || document.querySelector(".lm-front__line")`);
  const took = Date.now() - began;
  await unread(page);
  const inside = async (expression) => {
    const r = await browser.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, [...kids.values()].at(-1));
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const at = async (x, y) => {
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    await sleep(600);
  };
  const middle = `(e) => { e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }`;
  return {
    page, inside, said, took,
    press: async (selector) => at(...(await page.eval(`(${middle})(document.querySelector(${JSON.stringify(selector)}))`))),
    pressIn: async (selector) => {
      const [x, y] = await inside(`(${middle})(document.querySelector(${JSON.stringify(selector)}))`), top = await page.eval(`(() => { const r = document.querySelector(".lm-front__page iframe").getBoundingClientRect(); return [r.x, r.y]; })()`);
      await at(x + top[0], y + top[1]);
    },
    picture: async (name) => {
      await page.still().catch(() => undefined);
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(opt.out, `${opt.name}-${name}.png`), Buffer.from(data, "base64"));
    },
  };
}

try {
  const d = await up(base, "front");
  browser = await startBrowser(join(base, "profile"));
  for (const [name, size, look] of [["night", [1440, 900], {}], ["day", [1440, 900], { palette: "pearl", theme: "light" }], ["small", [1280, 720], {}]]) {
    const w = await open(d, size, look), line = await w.page.eval(`document.querySelector(".lm-front__line")?.innerText ?? ""`);
    say(`it opens, ${name}`, !line, line ? [line, ...w.said.slice(0, 4)].join(" | ") : `${w.took} ms from the address to something on it`);
    if (!line) {
      const wide = await w.inside(`document.documentElement.scrollWidth - innerWidth`);
      say(`nothing is thrown or refused in it, ${name}`, !w.said.length, w.said.slice(0, 4).join(" | "));
      say(`it is no wider than its place, ${name}`, wide <= 0, `${wide} px`);
      say(`it wears the light of the window, ${name}`, (await w.inside("document.documentElement.dataset.theme")) === (look.theme ?? "dark"));
    }
    await w.picture(name);
    await w.page.close();
  }
  if (!opt.page) {
    const w = await open(d, [1440, 900]);
    const sheet = `!!document.querySelector(".lm-sheet, .lm-signing, [data-sheet]")`, switched = `document.querySelector('.lm-front__switch [aria-pressed="true"]')?.textContent`;
    await w.inside(`ask("run", data.runs[0].id), ask("work"), 1`);
    await sleep(400);
    say("without a press nothing opens", (await w.page.eval(switched)) === "Page" && !(await w.page.eval(sheet)));
    await w.pressIn("#mine button");
    say("a press on a piece that needs the person opens its signature", await w.page.eval(sheet));
    await w.picture("signature");
    await w.page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(600);
    say("and closed, the page stands as it was", (await w.page.eval(switched)) === "Page" && !(await w.page.eval(sheet)));
    await w.pressIn("#goal");
    say("a goal opens in the work view", (await w.page.eval(switched)) === "Work" && (await w.page.eval(`!!document.querySelector(".ow-goal[data-led][data-open]")`)));
    await w.picture("goal");
    await w.press('.lm-front__switch button[aria-pressed="false"]');
    await w.page.until(`document.querySelector('.lm-front__page[data-state="open"]')`);
    say("one press leads back to the page", (await w.page.eval(switched)) === "Page");
    await w.pressIn("#work");
    say("the page leads to the work view", (await w.page.eval(switched)) === "Work");
    await w.press('.lm-front__switch button[aria-pressed="false"]');
    await w.page.until(`document.querySelector('.lm-front__page[data-state="open"]')`);
    await w.inside(`document.querySelector("#mine button").onclick = () => parent.postMessage({ type: "ask", kind: "run", id: "agrun_of_somebody" }, "*"), 1`);
    await w.pressIn("#mine button");
    say("a run that is not this project's is refused in words", (await w.page.eval(switched)) === "Page" && /not part of this project/.test(await w.page.eval(`document.querySelector(".lm-front__in .lm-page__note").innerText`)));
    await w.picture("refused");
    await w.press(".lm-front__told .lm-front__quiet");
    await w.page.until(`document.querySelector('.lm-front__page[data-state="open"]')`);
    await sleep(300);
    say("the one before stands again, with Undo", /First page/.test(await w.inside("document.body.innerText")) && (await w.page.eval(`document.querySelector(".lm-front__told").innerText`)).includes("Undo"));
    await w.picture("before");
    await w.inside(`setTimeout(() => { for (let i = 0; i < 2000; i++) top.postMessage({ type: "ask", kind: "work" }, "*"); }, 0), 1`);
    await w.page.until(`document.querySelector(".lm-front__line")`);
    say("one that floods is closed, and the work view stands", /without a pause/.test(await w.page.eval(`document.querySelector(".lm-front__line").innerText`)) && !(await w.page.eval(`!!document.querySelector("iframe")`)));
    await w.picture("flooded");
    await w.page.close();
  }
} catch (e) {
  say("it was walked to its end", false, e.stack ?? String(e));
} finally {
  if (browser?.pid) endTree(browser.pid);
  endAll();
  await clear(base);
}
process.exit(failed ? 1 : 0);
