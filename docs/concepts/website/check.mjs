// Opens the prototypes in a headless browser, at a desk's and at a phone's width, writes pictures to runs/website-check and says
// what is wrong: errors, a page wider than its window, letters under 13 px, words the site does not use, a living Athena that never came.
//   node docs/concepts/website/check.mjs a            every page of one direction (none: the three of the second round)
//   node docs/concepts/website/check.mjs a/try --light day --sizes 1440x900
// A canvas for alive() carries data-alive. What may be wider than the window (a row that scrolls sideways) sits in [data-wide].
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Page, ROOT, closeBrowser, freePort, sleep, startBrowser, throwaway } from "../../../scripts/stage.mjs";
import { build, serve } from "./build.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { light: { type: "string", default: "" }, sizes: { type: "string", default: "1440x900,390x844" }, nobuild: { type: "boolean", default: false } } });
const PAGES = ["index", "athenas", "examples", "try"];
const wanted = (positionals.length ? positionals : ["a1", "a2", "a3"]).flatMap((p) => (p.includes("/") ? [p] : PAGES.map((q) => `${p}/${q}`)));
const NOT = /\b(tokens?|connectors?|OAuth|LLMs?|prompts?|agentic|seamless(ly)?|unleash|supercharge|revolutionary|testimonials?|marketplace|API)\b/i;
const out = join(ROOT, "runs", "website-check");
mkdirSync(out, { recursive: true });
if (!values.nobuild) build();
const port = await freePort();
const server = await serve(port);
const profile = throwaway("athena-site-");
const browser = await startBrowser(profile, { flags: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let bad = 0;
const LOOK = `(() => {
  const w = innerWidth, e = document.documentElement;
  const wide = [...document.body.querySelectorAll('*')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.right > w + 1 && !x.closest('[data-wide]') && getComputedStyle(x).position !== 'fixed'; }).slice(0, 3).map((x) => x.tagName + '.' + x.className);
  const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), small = new Set(); let n;
  while ((n = t.nextNode())) { const p = n.parentElement; if (!n.data.trim() || !p.offsetParent || p.closest('script,style')) continue; const s = parseFloat(getComputedStyle(p).fontSize); if (s < 13) small.add(s + 'px ' + n.data.trim().slice(0, 30)); }
  return { over: e.scrollWidth - w, wide, small: [...small].slice(0, 4), text: document.body.innerText, high: e.scrollHeight };
})()`;
async function look(at, size) {
    const page = await Page.open(browser, { size }), errors = [];
    const off = browser.on((m) => {
      if (m.sessionId !== page.sessionId) return;
      if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description?.split("\n")[0] ?? m.params.exceptionDetails.text);
      if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
      if (m.method === "Network.responseReceived" && m.params.response.status >= 400 && !m.params.response.url.endsWith("favicon.ico")) errors.push(`${m.params.response.status} ${new URL(m.params.response.url).pathname}`);
    });
    await page.send("Page.navigate", { url: `http://127.0.0.1:${port}/${at}.html` });
    await page.until("location.href !== 'about:blank' && document.readyState === 'complete' && document.fonts.status === 'loaded'", 20000).catch(() => errors.push("never finished loading"));
    if (values.light) await page.eval(`postMessage({to:'athena-site',light:'${values.light}',mark:'theta'},'*')`);
    await page.until("[...document.querySelectorAll('canvas[data-alive]')].every((c) => c.dataset.ready || c.dataset.still)", 25000).catch(() => errors.push("she never came"));
    await sleep(7500); // she wakes in 3.2 s, and four pages share one graphics card
    const said = await page.eval(LOOK);
    const faults = [...new Set(errors), ...(said.over > 1 ? [`${said.over}px wider than the window: ${said.wide.join(", ")}`] : []), ...said.small.map((s) => `small letters: ${s}`)];
    const word = NOT.exec(said.text);
    if (word) faults.push(`word: ${word[0]}`);
    const name = `${at.replace("/", "-")}-${size[0]}${values.light ? `-${values.light}` : ""}`;
    const shot = async (clip, tail) => {
      const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 82, ...(clip ? { clip, captureBeyondViewport: true } : {}) }, 60000);
      writeFileSync(join(out, `${name}${tail}.jpg`), Buffer.from(data, "base64"));
    };
    await shot(null, "");
    await shot({ x: 0, y: 0, width: size[0], height: Math.min(said.high, 14000), scale: size[0] > 800 ? 0.6 : 0.8 }, "-full");
    console.log(`${faults.length ? "FAULT" : "ok   "} ${name} (${said.high} px high)${faults.map((f) => `\n        ${f}`).join("")}`);
    bad += faults.length;
    off?.();
    await page.close();
}
try {
  const jobs = wanted.flatMap((at) => values.sizes.split(",").map((s) => [at, s.split("x").map(Number)]));
  await Promise.all(Array.from({ length: 4 }, async () => { for (let job; (job = jobs.shift()); ) await look(...job); })); // four at once
} finally {
  await closeBrowser(browser);
  server.close();
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser lets go of it later */ }
}
console.log(`${bad} faults; pictures in runs/website-check`);
process.exit(bad ? 1 : 0);
