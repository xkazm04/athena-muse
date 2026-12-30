// One look at a prototype while it is used: opened, waited for, pressed, scrolled, photographed. Finishes in half a minute.
//   node docs/concepts/website/look.mjs a1/index --size 1440x900 --at 0,0.25,0.5 --light day --out hero
//   node docs/concepts/website/look.mjs a1/examples --do "document.querySelector('.x').click()" --wait 1500 --do "..." --out opened
// --at: how far down the page, 0 to 1, one picture for each. --do: what is run in the page, in turn, before the pictures; what it returns is printed.
// Pictures go to runs/website-look/<out>-<n>.jpg. Errors of the page are printed.
// A sandbox that may not open a browser asks for the same look through a file:  the same line with --ask, answered by
//   node docs/concepts/website/look.mjs --answer a3     (left running outside; it looks only at that direction)
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, "../../.."), BOX = join(ROOT, "runs", "website-ask"), OUT = join(ROOT, "runs", "website-look");
const args = process.argv.slice(2), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(BOX, { recursive: true }); mkdirSync(OUT, { recursive: true });

if (args[0] === "--answer") {
  const mine = args[1];
  console.log(`looking for ${mine}`);
  for (;;) {
    for (const f of readdirSync(BOX).filter((x) => x.endsWith(".ask.json"))) {
      const at = join(BOX, f), id = f.replace(".ask.json", "");
      const { tool, list } = JSON.parse(readFileSync(at, "utf8")); rmSync(at);
      const ok = ["look.mjs", "check.mjs"].includes(tool) && Array.isArray(list) && list.every((x) => typeof x === "string") && new RegExp(`^${mine}(/[a-z]+)?$`).test(list[0] ?? "");
      const say = (t) => { writeFileSync(join(BOX, `${id}.tmp`), t); renameSync(join(BOX, `${id}.tmp`), join(BOX, `${id}.said`)); };
      if (!ok) { say(`refused: only ${mine} and its pages`); continue; }
      const p = spawn(process.execPath, [join(HERE, tool), ...list.filter((x) => x !== "--ask"), ...(tool === "check.mjs" && !list.includes("--nobuild") ? ["--nobuild"] : [])], { cwd: ROOT }); let said = "";
      p.stdout.on("data", (d) => (said += d)); p.stderr.on("data", (d) => (said += d));
      const late = setTimeout(() => p.kill(), 110000);
      p.on("close", () => { clearTimeout(late); say(said || "nothing was said"); });
    }
    await sleep(300);
  }
}
if (args.includes("--ask")) {
  const id = `${Date.now()}-${process.pid}`, check = args.includes("--check"), list = args.filter((x) => x !== "--ask" && x !== "--check");
  writeFileSync(join(BOX, `${id}.tmp`), JSON.stringify({ tool: check ? "check.mjs" : "look.mjs", list })); renameSync(join(BOX, `${id}.tmp`), join(BOX, `${id}.ask.json`));
  for (let i = 0; i < 400; i++) { if (existsSync(join(BOX, `${id}.said`))) { console.log(readFileSync(join(BOX, `${id}.said`), "utf8")); rmSync(join(BOX, `${id}.said`)); process.exit(0); } await sleep(300); }
  console.log("nobody answered in two minutes"); process.exit(1);
}

const { Page, closeBrowser, freePort, startBrowser, throwaway } = await import("../../../scripts/stage.mjs");
const { serve } = await import("./build.mjs");
const of = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const at = args[0], [w, h] = of("--size", "1440x900").split("x").map(Number), places = of("--at", "0").split(",").map(Number), light = of("--light", ""), out = of("--out", at.replace("/", "-"));
const port = await freePort(), server = await serve(port), profile = throwaway("athena-look-"), browser = await startBrowser(profile);
const wrong = new Set();
try {
  const page = await Page.open(browser, { size: [w, h] });
  browser.on((m) => { if (m.method === "Runtime.exceptionThrown") wrong.add(m.params.exceptionDetails.exception?.description?.split("\n").slice(0, 2).join(" ") ?? m.params.exceptionDetails.text); if (m.method === "Network.responseReceived" && m.params.response.status >= 400 && !/favicon/.test(m.params.response.url)) wrong.add(`${m.params.response.status} ${new URL(m.params.response.url).pathname}`); });
  await page.send("Page.navigate", { url: `http://127.0.0.1:${port}/${at}.html` });
  await page.until("location.href !== 'about:blank' && document.readyState === 'complete'", 15000);
  if (light) await page.eval(`postMessage({to:'athena-site',light:'${light}',mark:'theta'},'*')`);
  await page.until("[...document.querySelectorAll('canvas[data-alive]')].every((c) => c.dataset.ready || c.dataset.still)", 15000).catch(() => wrong.add("she never came"));
  await sleep(5000);
  for (let i = 1; i < args.length; i++) { if (args[i] === "--do") { const r = await page.eval(args[i + 1]).catch((e) => `threw ${e.message}`); if (r !== undefined && r !== null) console.log(typeof r === "string" ? r : JSON.stringify(r)); await sleep(350); } if (args[i] === "--wait") await sleep(Math.min(8000, Number(args[i + 1]))); }
  for (const [i, p] of places.entries()) {
    if (args.includes("--at")) { await page.eval(`scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * ${p}, behavior: 'instant' })`); await sleep(1600); }
    const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 84 });
    writeFileSync(join(OUT, `${out}-${i}.jpg`), Buffer.from(data, "base64")); console.log(`runs/website-look/${out}-${i}.jpg`);
  }
} catch (e) { wrong.add(e.message); } finally { await closeBrowser(browser); server.close(); try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser lets go of it later */ } }
console.log(wrong.size ? `wrong: ${[...wrong].join(" | ")}` : "no error");
process.exit(0);
