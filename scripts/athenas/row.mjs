// The row in which the person chooses her form, as pictures: in every window and every light, at rest, under a
// hand, with somebody on her way to the stage, with few forms, from right to left. Run it after new films or
// after a change to the row (lumen/meeting/Seats.tsx), and look at what it made.
//   node scripts/athenas/row.mjs <folder>                                             everything
//   node scripts/athenas/row.mjs <folder> --light day --size 1280x720 --state near    a part of it
//   node scripts/athenas/row.mjs <folder> --stage                                     with her on the stage
// The page is lumen/meeting/seats/testing/row.html: the dev server has it, no build does. Starts a dev server
// of its own (--port, 1433) and ends it. Needs Chrome and Playwright (PLAYWRIGHT_FROM).
import fs from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || `${process.cwd()}/`)("playwright");
const { values: arg, positionals } = parseArgs({
  allowPositionals: true,
  options: { light: { type: "string" }, size: { type: "string" }, state: { type: "string" }, stage: { type: "boolean" }, line: { type: "string", default: "0.58" }, port: { type: "string", default: "1433" } },
});
const folder = positionals[0];
if (!folder) {
  console.error("Where should the pictures go? node scripts/athenas/row.mjs <folder>");
  process.exit(1);
}

const LIGHTS = arg.light?.split(",") ?? ["night", "dusk", "day"];
const SIZES = arg.size?.split(",") ?? ["1280x720", "1920x1080", "2560x1440"];

/** What is asked of the page, and the seat a hand goes to. Flock is on the stage when nothing else is said. */
const STATES = {
  rest: {},
  near: { hand: "sky" },
  kept: { hand: "flock" },
  last: { hand: "first" },
  tried: { ask: { tried: "eclipse" } },
  nobody: { ask: { chosen: "" } },
  five: { ask: { count: 5 }, hand: "stone" },
  two: { ask: { count: 2 } },
  mirrored: { ask: { lang: "ar" }, hand: "glass" },
  calm: { ask: { calm: 1 }, hand: "stone" },
  missing: { without: "breath" },
};
const states = arg.state?.split(",") ?? Object.keys(STATES);

const app = fileURLToPath(new URL("../../apps/desktop/", import.meta.url));
const address = `http://localhost:${arg.port}/src/lumen/meeting/seats/testing/row.html`;

async function serve() {
  const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", arg.port, "--strictPort"], { cwd: app, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 100; i++) {
    if (vite.exitCode !== null) throw new Error("The dev server did not start: is the port taken?");
    if (await fetch(address).then((r) => r.ok, () => false)) return vite;
    await new Promise((done) => setTimeout(done, 200));
  }
  vite.kill();
  throw new Error("The dev server did not answer.");
}

async function takeAll(browser) {
  for (const size of SIZES) {
    const [width, height] = size.split("x").map(Number);
    for (const light of LIGHTS)
      for (const state of states) {
        const { ask = {}, hand, without } = STATES[state];
        const page = await browser.newPage({ viewport: { width, height } });
        page.on("pageerror", (e) => {
          console.error("ERROR", state, e.message);
          process.exitCode = 1;
        });
        if (without) await page.route(`**/films/${without}-*.webp`, (r) => r.abort());
        await page.goto(`${address}?${new URLSearchParams({ light, line: arg.line, chosen: "flock", ...(arg.stage ? { stage: 1 } : {}), ...ask })}`);
        // the first page in each light takes its time: the graphics card gets to know her
        await page.waitForFunction(() => window.rowPage?.still());
        if (hand) {
          await page.hover(`[data-card="${hand}"]`);
          await page.waitForTimeout(1100);
        }
        const file = `${folder}/${state}-${light}-${size}.png`;
        await page.screenshot({ path: file });
        console.log(file);
        await page.close();
      }
  }
}

fs.mkdirSync(folder, { recursive: true });
const vite = await serve();
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });
try {
  await takeAll(browser);
} finally {
  await browser.close();
  vite.kill();
}
