// One movement of the app, filmed and measured: from a place, after some steps, what the last step sets going. It
// writes one sheet with the pictures of it side by side, and says how smooth it was and what it cost.
//
//   node scripts/film.mjs '#projects' --life many --proto two --do 'press:.lm-x'          a press
//   node scripts/film.mjs '#home' --life many --do 'go:#athena'                           one page to another
//   node scripts/film.mjs '#home' --life many --do 'go:#athena' --do 'go:#home'           the last step is filmed, the
//                                                                                         ones before it are the way there
//   ... --at 0,80,160,320,640,1200     the moments of the pictures, in ms after the step
//   ... --ms 1500                      how long it is measured
//   ... --slow 4                       with a processor four times slower, as a weak laptop's
//   ... --dist DIR                  the built app (`vite build --outDir DIR`) and not the dev server, which runs
//                                      every effect twice: only there do `reads`, `twice` and `script` say the truth
//   ... --times 5                      measured that often (each in a page of its own); the middle one is said
//   ... --size 1280x720 --letters largest --palette pearl --locale ar --tier light --name open     as in look.mjs
//
// Steps: `press:<css>` a real mouse press in its middle, `point:<css>` the mouse over it, `key:<name>` a key (Enter,
// Escape, ArrowRight, a letter), `type:<words>`, `go:<#address>`, `wait:<ms>`. It uses the app `look.mjs --keep` left
// up, else starts one. The pictures come from another run than the figures, since taking them costs time.
//
// The figures: `answer` the time from the step until the first picture drawn after it; `pictures` how many were
// drawn a second and the longest time between two; `long` tasks over 50 ms; `layouts`, `styles` how often places and
// rules were worked out; `script` ms of code; `reads` what was asked of the daemon, and which of it twice.
// Headless, on this computer: compare two runs made here, side by side.

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { clear, dress, kept, placeOf, sizeOf, unread, up } from "./look.mjs";
import { Page, ROOT, SHOWN, endAll, endTree, freePort, serve, sleep, startBrowser, startDaemon, windowUrl } from "./stage.mjs";

const OUT = join(ROOT, "runs", "film");
const KEYS = { Enter: ["Enter", 13, "\r"], Escape: ["Escape", 27], Tab: ["Tab", 9], ArrowLeft: ["ArrowLeft", 37], ArrowUp: ["ArrowUp", 38], ArrowRight: ["ArrowRight", 39], ArrowDown: ["ArrowDown", 40], Space: ["Space", 32, " "] };

/** `press:.a` as ["press", ".a"]. */
export function stepOf(text) {
  const [, kind, what] = /^(press|point|key|type|go|wait):(.+)$/s.exec(text) ?? [];
  if (!kind) throw new Error(`--do takes press:, point:, key:, type:, go: or wait:, not ${text}`);
  return [kind, what];
}

/** What a run of picture times (ms) says: how many a second, and the longest wait. */
export function smooth(times) {
  if (times.length < 2) return { fps: 0, longest: 0, dropped: 0 };
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  return { fps: Math.round(((times.length - 1) * 1000) / (times.at(-1) - times[0])), longest: Math.round(Math.max(...gaps)), dropped: gaps.filter((g) => g > 25).length };
}

const middle = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function act(page, d, [kind, what]) {
  if (kind === "wait") return sleep(Number(what));
  if (kind === "go") return page.eval(`void (location.hash = ${JSON.stringify(placeOf(what, d)[1])})`);
  if (kind === "type") return page.send("Input.insertText", { text: what });
  if (kind === "key") {
    const [code, windowsVirtualKeyCode, text] = KEYS[what] ?? [`Key${what.toUpperCase()}`, what.toUpperCase().charCodeAt(0), what];
    const key = { key: what === "Space" ? " " : what, code, windowsVirtualKeyCode };
    await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...key, ...(text ? { text } : {}) });
    return page.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  }
  const at = await page.eval(`(() => { const b = document.querySelector(${JSON.stringify(what)})?.getBoundingClientRect(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  if (!at) throw new Error(`nothing at ${what}`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  if (kind === "point") return;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", clickCount: 1 });
}

/** A page of its own, brought to where the last step begins. */
export async function ready(browser, d, hash, steps, { size, slow, proto }) {
  const page = await Page.open(browser, { size, slow });
  if (proto) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("athena.lumen.proto.projects", ${JSON.stringify(proto)})` });
  await page.send("Page.navigate", { url: windowUrl(d, hash) });
  await page.until(SHOWN);
  const rest = async () => {
    await page.settle();
    await unread(page);
    await page.still().catch(() => undefined);
  };
  await rest();
  for (const step of steps.slice(0, -1)) {
    await act(page, d, step);
    await rest();
  }
  return page;
}

export async function measure(page, d, step, ms) {
  const from = page.requests.length;
  await page.eval(`(() => { const p = window.__perf; p.long = []; p.shift = 0; p.pictures = []; p.on = true;
    const each = (t) => { p.pictures.push(performance.now()); if (p.on) requestAnimationFrame(each); }; requestAnimationFrame(each); })()`);
  const before = await page.metrics();
  const began = await page.eval("performance.now()");
  await act(page, d, step);
  await sleep(ms);
  const after = await page.metrics();
  const { pictures, long, shift } = await page.eval("(window.__perf.on = false, window.__perf)");
  const drawn = pictures.filter((t) => t >= began && t <= began + ms);
  const reads = page.calls(d, from).map((r) => `${r.method} ${new URL(r.url).pathname}${new URL(r.url).search}`);
  const grew = (name, by = 1) => Math.round((after[name] - before[name]) * by);
  return {
    answer: Math.round((drawn[1] ?? drawn[0] ?? began) - began),
    ...smooth(drawn),
    long: long.map(([, took]) => Math.round(took)),
    layouts: grew("LayoutCount"),
    styles: grew("RecalcStyleCount"),
    script: grew("ScriptDuration", 1000),
    work: grew("TaskDuration", 1000),
    shift: Math.round(shift * 1000) / 1000,
    reads: reads.length,
    twice: [...new Set(reads.filter((r, i) => reads.indexOf(r) !== i))],
    asked: reads,
  };
}

/** Its pictures nearest to the moments asked for, as [ms, jpeg]. */
async function pictures(browser, page, d, step, moments) {
  const got = [];
  const off = browser.on((m) => {
    if (m.sessionId !== page.sessionId || m.method !== "Page.screencastFrame") return;
    got.push([m.params.metadata.timestamp * 1000, m.params.data]);
    void page.send("Page.screencastFrameAck", { sessionId: m.params.sessionId }).catch(() => undefined);
  });
  await page.send("Page.startScreencast", { format: "jpeg", quality: 85, everyNthFrame: 1 });
  await sleep(200);
  const began = Date.now();
  await act(page, d, step);
  await sleep(Math.max(...moments) + 300);
  await page.send("Page.stopScreencast");
  off();
  // what is still sends no pictures: the last one before a moment is what stood there
  return moments.map((ms) => [ms, (got.filter(([at]) => at <= began + ms).at(-1) ?? got[0])?.[1]]).filter(([, data]) => data);
}

/** The pictures on one sheet, each with its time. */
async function sheet(browser, shots, [width, height], file) {
  const columns = Math.min(3, shots.length);
  const w = Math.round(1800 / columns);
  const h = Math.round((w * height) / width) + 26;
  const page = await Page.open(browser, { size: [columns * w, Math.ceil(shots.length / columns) * h] });
  const cells = shots.map(([ms, data]) => `<figure><img src="data:image/jpeg;base64,${data}"><figcaption>${ms} ms</figcaption></figure>`).join("");
  const { frameTree } = await page.send("Page.getFrameTree");
  await page.send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: `<style>body{margin:0;display:grid;grid-template-columns:repeat(${columns},${w}px);background:#222;color:#fff;font:15px sans-serif}figure{margin:0}img{width:100%;display:block}figcaption{height:26px;line-height:26px;padding-left:8px}</style>${cells}` });
  await page.eval("Promise.all([...document.images].map((i) => i.decode())).then(() => true)");
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(file, Buffer.from(data, "base64"));
  await page.close();
}

/** The built app in `dist` with a daemon of its own. */
export async function built(dist, base, life) {
  const port = await freePort();
  await serve(resolve(dist), port);
  return startDaemon(join(base, "data"), port, { life });
}

async function main() {
  const one = (fallback) => ({ type: "string", ...(fallback === undefined ? {} : { default: fallback }) });
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: { do: { type: "string", multiple: true }, at: one("0,80,160,320,640,1200"), ms: one("1500"), slow: one("1"), times: one("3"), size: one("1440x900"), theme: one("auto"), locale: one("en"), palette: one("lumen"), tier: one("full"), letters: one("standard"), life: one(), proto: one(), dist: one(), name: one("film") },
  });
  if (positionals.length !== 1 || !v.do?.length) throw new Error("name one place, and with --do what is done there");
  const steps = v.do.map(stepOf);
  const size = sizeOf(v.size);
  mkdirSync(OUT, { recursive: true });
  const base = mkdtempSync(join(tmpdir(), "athena-film-"));
  let browser;
  try {
    const d = v.dist ? await built(v.dist, base, v.life) : ((await kept()) ?? (await up(base, v.life)));
    await dress(d, v);
    browser = await startBrowser(join(base, "profile"));
    const [, hash] = placeOf(positionals[0], d);
    const how = { size, slow: Number(v.slow), proto: v.proto };
    const runs = [];
    for (let i = 0; i < Number(v.times); i++) {
      const page = await ready(browser, d, hash, steps, how);
      runs.push(await measure(page, d, steps.at(-1), Number(v.ms)));
      await page.close();
    }
    const page = await ready(browser, d, hash, steps, { ...how, slow: 1 });
    const shots = await pictures(browser, page, d, steps.at(-1), v.at.split(",").map(Number));
    await page.close();
    const file = join(OUT, `${v.name}.png`);
    await sheet(browser, shots, size, file);
    const said = Object.fromEntries(["answer", "fps", "longest", "dropped", "layouts", "styles", "script", "work", "reads"].map((k) => [k, middle(runs.map((r) => r[k]))]));
    const last = runs.at(-1);
    console.log(`${v.name}: ${relative(ROOT, file).replaceAll("\\", "/")}`);
    console.log(`  ${JSON.stringify({ ...said, shift: last.shift, long: last.long, twice: last.twice })}`);
    console.log(`  asked: ${last.asked.join(", ") || "nothing"}`);
    return 0;
  } finally {
    if (browser?.pid) endTree(browser.pid);
    endAll();
    await sleep(500);
    await clear(base);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(e.message ?? e);
      endAll();
      process.exit(1);
    },
  );
