// The window of the app under test, held open for a run: run.py names a project of one of its daemons on a line of
// input, and gets the page of it back as its words (paper.mjs), with pictures by night and by day beside them.
//
//   node scripts/proving/page.mjs --app <checkout> --dist <folder for the built window> --profile <folder>
//
// The window is built once from that checkout and served on the first free port of 1500 to 1509, which the daemons
// are told to answer. It ends when its input closes, and takes the browser with it.

import { existsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Page, SHOWN, endAll, serve, sleep, startBrowser, windowUrl } from "../stage.mjs";
import { READ } from "./paper.mjs";

const PORTS = Array.from({ length: 10 }, (_, i) => 1500 + i);
const SIZE = [1440, 900];

export async function firstFree(open) {
  for (const port of PORTS) {
    const there = await fetch(`http://localhost:${port}`).then(() => true, () => false);
    if (there) continue;
    try {
      return [port, await open(port)];
    } catch {
      continue; // taken in the meantime
    }
  }
  throw new Error("no port from 1500 to 1509 is free");
}

async function look(d, theme) {
  const answer = await fetch(`${d.url}/settings/look`, { method: "POST", headers: { authorization: `Bearer ${d.token}`, "content-type": "application/json" }, body: JSON.stringify({ theme }) });
  if (!answer.ok) throw new Error(`the look was refused: ${answer.status}`);
}

/** Her page of one project: its blocks, and its pictures at `out`. */
async function take(browser, origin, { url, token, space, out }) {
  const d = { origin, url, token };
  await look(d, "dark");
  const page = await Page.open(browser, { size: SIZE });
  try {
    await page.send("Page.navigate", { url: windowUrl(d, `#p/${space}/use`) });
    await page.until(SHOWN, 60_000);
    const picture = async (file) => {
      await page.settle(800);
      await page.still().catch(() => null); // a page that never rests is still a page
      await page.eval("document.fonts.ready.then(() => true)");
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(file, Buffer.from(data, "base64"));
    };
    await picture(`${out}.png`);
    const blocks = await page.eval(READ);
    if (!blocks.length) throw new Error("the reader found nothing on it (paper.mjs)"); // a page it does not know is no empty paper
    await look(d, "light");
    await sleep(300);
    await picture(`${out}-day.png`);
    return blocks;
  } finally {
    await page.close();
  }
}

async function main() {
  const { values } = parseArgs({ options: { app: { type: "string" }, dist: { type: "string" }, profile: { type: "string" } } });
  const [app, dist] = [resolve(values.app), resolve(values.dist)];
  if (!existsSync(join(dist, "index.html"))) {
    const desktop = join(app, "apps", "desktop");
    const built = spawnSync(process.execPath, [join(desktop, "node_modules/vite/bin/vite.js"), "build", "--outDir", dist, "--logLevel", "error"], { cwd: desktop, encoding: "utf8" });
    if (built.status !== 0) throw new Error(`the window did not build:\n${built.stderr || built.stdout}`);
  }
  const [port, server] = await firstFree((p) => serve(dist, p));
  const browser = await startBrowser(resolve(values.profile));
  const origin = `http://localhost:${port}`;
  const say = (row) => process.stdout.write(JSON.stringify(row) + "\n");
  say({ ready: origin });
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    const asked = JSON.parse(line);
    take(browser, origin, asked).then((blocks) => say({ id: asked.id, blocks }), (e) => say({ id: asked.id, error: String(e.message ?? e) }));
  });
  lines.on("close", async () => {
    server.close();
    // the program that was started hands over to another one and ends: only the browser itself can end all of it
    await Promise.race([browser.send("Browser.close").catch(() => null), sleep(3000)]);
    await sleep(500);
    endAll();
    process.exit(0);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    process.stderr.write(`${e.message}\n`);
    endAll();
    process.exit(1);
  });
