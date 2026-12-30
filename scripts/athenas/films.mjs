// Films of her forms waking up, for the row of seats in which a person chooses one (ADR 0109).
// Each is taken from the living being itself, so a seat never promises what the stage does not show. When a
// being changed, she gets a new film with one command.
//   node scripts/athenas/films.mjs                      all of them, by night, at dusk and by day
//   node scripts/athenas/films.mjs stone sky            only these
//   node scripts/athenas/films.mjs stone --light day    in one light
//   node scripts/athenas/films.mjs --look <folder>      changes nothing in the app: the row asleep and awake, as pictures
// Writes public/athenas/films/<form>-<light>.webp, and films.json beside the seats (lumen/meeting), which says
// how a film is laid out and at which of its moments she rests. Needs Chrome and Playwright (PLAYWRIGHT_FROM).
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { APP, BENCH_PAGE } from "./places.mjs";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || `${process.cwd()}/`)("playwright");

const LIGHTS = ["night", "dusk", "day"];

/** One moment, how many there are, and how many stand side by side. */
const FILM = { width: 288, height: 352, columns: 6, moments: 36, rest: 23 };

/**
 * Where to look at each of them, chosen by eye so that all of them read as one family in a row: `x` stands in
 * the middle of the seat, `eyes` and `chin` are heights, all in points of her own picture. Every pair of eyes
 * comes to the same height and every head to the same size; `size` and `down` (px of the film) make up for a
 * head that is larger or smaller than her face says. `from`: the first second of waking in which there is
 * something of her to see. `rest`: she is all there. Only for some of them: `reach`: she is seen this much
 * further to the sides than the others before she fades out; `foot`: she ends so many px under the middle of
 * the film; `top`: what rises above the film grows thin over so many px; `gain`: her light is so much stronger
 * than on the stage.
 */
const SEATS = {
  flock: { x: 962, eyes: 330, chin: 490, top: 40, from: 1.45, rest: 3.85 },
  glass: { x: 500, eyes: 635, chin: 995, from: 1.25, rest: 3.7 },
  narrator: { x: 565, eyes: 738, chin: 915, size: 0.53, down: 20, reach: 1.35, from: 0.7, rest: 4.2 },
  sky: { x: 562, eyes: 480, chin: 795, from: 1.05, rest: 3.7 },
  stone: { x: 535, eyes: 512, chin: 815, from: 0.8, rest: 3.8 },
  eclipse: { x: 545, eyes: 630, chin: 985, size: 1.06, from: 0.75, rest: 3.7 },
  breath: { x: 480, eyes: 665, chin: 880, size: 0.78, top: 70, from: 0.95, rest: 3.8 },
  battoulah: { x: 600, eyes: 470, chin: 775, from: 0.7, rest: 3.8 },
  frost: { x: 480, eyes: 560, chin: 918, from: 0.75, rest: 3.7 },
  paper: { x: 560, eyes: 530, chin: 846, from: 0.7, rest: 3.8 },
  constellation: { x: 610, eyes: 543, chin: 783, size: 0.86, from: 1.2, rest: 3.8 },
  ridge: { x: 500, eyes: 700, chin: 1000, size: 1.12, gain: 1.9, from: 0.9, rest: 3.8 },
  ink: { x: 610, eyes: 655, chin: 935, size: 0.84, foot: 148, gain: 1.5, from: 0.9, rest: 3.8 },
  first: { x: 572, eyes: 350, chin: 580, size: 0.96, from: 1.2, rest: 3.7 },
};

function asked(argv) {
  const args = [...argv];
  const take = (name) => {
    const i = args.indexOf(name);
    return i < 0 ? null : args.splice(i, 2)[1];
  };
  const light = take("--light");
  const look = take("--look");
  const unknown = args.filter((n) => !SEATS[n]);
  if (unknown.length || (light && !LIGHTS.includes(light))) {
    console.error(`Unknown: ${[...unknown, light].filter(Boolean).join(", ")}. There are: ${Object.keys(SEATS).join(", ")}; lights: ${LIGHTS.join(", ")}.`);
    process.exit(1);
  }
  return { who: args.length ? args : Object.keys(SEATS), lights: light ? [light] : LIGHTS, look };
}

async function openBench(browser) {
  const page = await browser.newPage();
  page.on("pageerror", (e) => {
    console.error("ERROR", e.message);
    process.exitCode = 1;
  });
  await page.goto(BENCH_PAGE);
  await page.waitForFunction("window.BENCH && BENCH.ready");
  for (const part of [new URL("matter/film.js", APP), new URL("films.page.js", import.meta.url)]) await page.addScriptTag({ path: fileURLToPath(part) });
  return page;
}

const bytes = (dataUrl) => Buffer.from(dataUrl.split(",")[1], "base64");

/** The moment of rest, for every film there is. A film that was not taken now keeps its line. */
function writeList(taken) {
  const file = new URL("../../apps/desktop/src/lumen/meeting/films.json", import.meta.url);
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).rest : {};
  const rest = {};
  for (const form of Object.keys(SEATS)) {
    const lights = LIGHTS.filter((l) => old[form]?.[l] !== undefined || taken.has(`${form}-${l}`));
    if (lights.length) rest[form] = Object.fromEntries(lights.map((l) => [l, FILM.rest]));
  }
  const { width, height, columns, moments } = FILM;
  fs.writeFileSync(file, `${JSON.stringify({ width, height, columns, moments, rest }, null, 2)}\n`);
}

async function takeFilms(page, who, lights) {
  const folder = new URL("films/", APP);
  fs.mkdirSync(folder, { recursive: true });
  const taken = new Set();
  let sum = 0;
  for (const form of who) {
    const sizes = [];
    for (const light of lights) {
      const film = bytes(await page.evaluate(([form, seat, light, film]) => window.FILMS.take(form, seat, light, film), [form, SEATS[form], light, FILM]));
      fs.writeFileSync(new URL(`${form}-${light}.webp`, folder), film);
      taken.add(`${form}-${light}`);
      sizes.push(`${light} ${Math.round(film.length / 1024)} KB`);
      sum += film.length;
    }
    console.log(form.padEnd(10), sizes.join(", "));
  }
  writeList(taken);
  console.log(`${taken.size} films, ${(sum / 1024 / 1024).toFixed(1)} MB`);
}

async function takeLook(page, who, lights, folder) {
  fs.mkdirSync(folder, { recursive: true });
  for (const light of lights) {
    const picture = await page.evaluate(([who, seats, light, film]) => window.FILMS.look(who, seats, light, film), [who, SEATS, light, FILM]);
    fs.writeFileSync(`${folder}/row-${light}.png`, bytes(picture));
    console.log(`${folder}/row-${light}.png`);
  }
}

const { who, lights, look } = asked(process.argv.slice(2));
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });
try {
  const page = await openBench(browser);
  await (look ? takeLook(page, who, lights, look) : takeFilms(page, who, lights));
} finally {
  await browser.close();
}
