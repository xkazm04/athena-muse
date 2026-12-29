// Pictures of the lab's views, taken the way a person meets them: `up()` of lab_try.mjs, one page, one browser.
//
//   node scripts/lab_try_look.mjs OUT                          every design in every view, 1440x900, dark
//   node scripts/lab_try_look.mjs OUT --view cards --design "Lighthouse keepers" --size 1280x720 --theme light
//   node scripts/lab_try_look.mjs OUT --data DIR               the designs of another data folder (it is copied)
//   node scripts/lab_try_look.mjs OUT --keep                   leaves it up and prints the address
//
// The engine is always the scripted one here: looking never costs anything. For a walk of your own import
// `open` and drive the page: `page.eval`, `page.click(x, y)`, `page.move`, `page.drag`, `page.key`, `page.type`,
// `page.wheel`, `page.shot(file)`.

import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { address, up } from "./lab_try.mjs";
import { Page, closeBrowser, endAll, forget, sleep, startBrowser, throwaway } from "./stage.mjs";

const KEYS = { Enter: 13, Escape: 27, Tab: 9, Delete: 46, Backspace: 8, F2: 113, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35, " ": 32 };

/** A person's hands on `page`. */
export function hands(page) {
  const mouse = (type, x, y, more = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, button: "none", ...more });
  return Object.assign(page, {
    move: (x, y) => mouse("mouseMoved", x, y),
    /** `held`: keys that are down meanwhile (1 Alt, 2 Ctrl, 8 Shift). */
    async click(x, y, times = 1, held = 0) {
      await mouse("mouseMoved", x, y, { modifiers: held });
      for (let n = 1; n <= times; n++) {
        await mouse("mousePressed", x, y, { button: "left", buttons: 1, clickCount: n, modifiers: held });
        await mouse("mouseReleased", x, y, { button: "left", clickCount: n, modifiers: held });
      }
    },
    /** `over` is awaited before the button is let go. */
    async drag([x, y], [tx, ty], steps = 12, held = 0, over = async () => {}) {
      await mouse("mouseMoved", x, y, { modifiers: held });
      await mouse("mousePressed", x, y, { button: "left", buttons: 1, clickCount: 1, modifiers: held });
      for (let i = 1; i <= steps; i++) {
        await mouse("mouseMoved", x + ((tx - x) * i) / steps, y + ((ty - y) * i) / steps, { button: "left", buttons: 1, modifiers: held });
        await sleep(16);
      }
      await over();
      await mouse("mouseReleased", tx, ty, { button: "left", clickCount: 1, modifiers: held });
    },
    wheel: (x, y, deltaY, deltaX = 0, modifiers = 0) => page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX, deltaY, modifiers }),
    async key(key, modifiers = 0) {
      const code = KEYS[key] ?? key.toUpperCase().charCodeAt(0);
      const text = key === "Enter" ? "\r" : key.length === 1 && !modifiers ? key : undefined;
      await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: code, modifiers, text });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, windowsVirtualKeyCode: code, modifiers });
    },
    type: (text) => page.send("Input.insertText", { text }),
    /** The middle of the first element that matches, in px. */
    at: (selector) => page.eval(`(() => { const b = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; })()`),
    /** The middle of the first button, link or marked thing whose words hold `words`. */
    named: (words) =>
      page.eval(`(() => { const e = [...document.querySelectorAll("button, a, [role=button], [role=treeitem], [data-rove]")].find((x) => x.checkVisibility() && (x.innerText || x.getAttribute("aria-label") || "").includes(${JSON.stringify(words)})); const b = e?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; })()`),
    async shot(file) {
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(file, Buffer.from(data, "base64"));
    },
  });
}

/** { d, page, go, end }: the app up on a copy of `data` (or the invented designs), and a page of it. `go(design,
 *  view)` opens one. `said` holds what the console complained about. */
export async function open({ data, size = [1440, 900], theme = "dark", ports, lang = "en", large = false, dist } = {}) {
  const base = throwaway("athena-lab-look-");
  const folder = join(base, "data");
  if (data) cpSync(resolve(data), folder, { recursive: true });
  const d = await up({ data: folder, scripted: true, ports, dist });
  await fetch(`${d.url}/settings/look`, { method: "POST", headers: { authorization: `Bearer ${d.token}`, "content-type": "application/json" }, body: JSON.stringify({ theme, palette: theme === "light" ? "pearl" : theme === "dusk" ? "dune" : "lumen", ...(large ? { type_scale: "large" } : {}) }) });
  if (lang !== "en") await fetch(`${d.url}/settings/locale`, { method: "POST", headers: { authorization: `Bearer ${d.token}`, "content-type": "application/json" }, body: JSON.stringify({ locale: lang }) });
  const browser = await startBrowser(join(base, "browser"));
  const page = hands(await Page.open(browser, { size }));
  const said = [];
  browser.on((m) => {
    if (m.sessionId !== page.sessionId) return;
    if (m.method === "Runtime.exceptionThrown") said.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") said.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 400));
  });
  let loaded = false;
  const go = async (design, view = "canvas") => {
    const id = d.designs[design] ?? Object.entries(d.designs).find(([name]) => name.startsWith(design))?.[1];
    if (!id) throw new Error(`no design called ${design}: ${Object.keys(d.designs).join(", ")}`);
    // one page for all of it: a page left behind keeps its stream open, and a browser has few to give
    if (!loaded) await page.send("Page.navigate", { url: address(d, `&view=${view}#p/${id}/use`) });
    else await page.eval(`location.hash = "#p/${id}/use"`);
    await page.until(`document.title && location.hash.includes(${JSON.stringify(id)})`);
    await page.until(`document.querySelector(".lm-lab")`).catch(async () => {
      throw new Error(`the design was not drawn; the page says: ${(await page.eval("document.body.innerText")).slice(0, 300)}\n${[...new Set(said)].join("\n")}`);
    });
    if (loaded) {
      await sleep(300);
      await page.until(`document.querySelector(".lm-lab-switch")`);
      await page.eval(`document.querySelector(".lm-lab-switch > [data-view=${view}]").click()`);
    }
    loaded = true;
    await page.settle();
    await page.still().catch(() => said.push("motion that should end was still running after 30 s"));
    // the canvas says that it moves until it rests
    await page.until(`!document.querySelector(".lm-cv[data-moving]")`).catch(() => said.push("a view was still moving after 30 s"));
    await page.eval("document.fonts.ready.then(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)))).then(() => true)");
  };
  const end = async () => {
    await closeBrowser(browser);
    endAll();
    await sleep(500);
    await forget(base);
  };
  return { d, page, go, said, end };
}

async function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { view: { type: "string", multiple: true }, design: { type: "string", multiple: true }, data: { type: "string" }, size: { type: "string", default: "1440x900" }, theme: { type: "string", default: "dark" }, keep: { type: "boolean" } },
  });
  const out = resolve(positionals[0] ?? "runs/lab-try/shots");
  mkdirSync(out, { recursive: true });
  const { d, page, go, said, end } = await open({ data: values.data, size: values.size.split("x").map(Number), theme: values.theme });
  for (const design of values.design ?? Object.keys(d.designs))
    for (const view of values.view ?? ["canvas", "cards"]) {
      await go(design, view);
      const file = join(out, `${design.toLowerCase().replace(/[^\w]+/g, "-")}-${view}-${values.size}-${values.theme}.png`);
      await page.shot(file);
      console.log(file);
    }
  for (const line of new Set(said)) console.log(`! ${line}`);
  if (values.keep) console.log(`up at ${address(d)}`);
  else await end();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  run().catch((e) => {
    console.error(e.message);
    endAll();
    process.exit(1);
  });
