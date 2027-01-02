// A look at one place of the app, in one line: the seeded showcase in a headless browser, opened there, waited
// for until its reads and its entrance motion are over, and a picture written. Says what the console said and
// which words do not fit. The window comes from the dev server, so it is the code as it stands, unbuilt.
//
//   node scripts/look.mjs use-relay                 one place (any of the names below); several give several
//   node scripts/look.mjs use-relay --size 1280x800 --theme dark --locale ar
//   node scripts/look.mjs use-relay --palette pearl --tier light   Lumen's palette, and how much is drawn (full, light, plain)
//   node scripts/look.mjs use-relay --letters largest              the text size (standard, large, largest)
//   node scripts/look.mjs her                       her small window
//   node scripts/look.mjs '#athena/projects/{relay}'  any address; {relay} is that project's id
//   node scripts/look.mjs home --css '.lm-bar { opacity: .5 }'   a rule, or a file of them, tried on the page
//   node scripts/look.mjs home --out FILE.png       else runs/look/<place>-<size>-<theme>-<locale>.png
//   node scripts/look.mjs '#projects' --life years   in a made-up life (evening, month, years, many, sample, asking) in place of the showcase
//   node scripts/look.mjs front --life front         a project with a page of its own (scripts/front_fixture.py); ATHENA_FRONT_PAGE=<folder> lays another one
//   node scripts/look.mjs '#projects/{sign}' --life sign --press .lm-sigcard   what waits for a signature, as long as agents write it (scripts/sign_fixture.py)
//   node scripts/look.mjs '#projects' --press '.lm-x' --name open   what is clicked
//                                                   before the picture (--press again for more), and its name
//                                                   (settings such as the language are the app's: looks at one kept app
//                                                   that differ in them go one after the other)
//   node scripts/look.mjs --keep                    leaves the app up (run it in the background): the next looks
//                                                   use it and skip the start, and an edit shows at the next look
//   node scripts/look.mjs --stop                    ends that one
//
// Places: home, lab, use-relay, use-forma, use-vinohrady, develop, project, athena, athena-days, athena-project, projects, twin, settings, avatar, avatar-light, avatar-colour,
// her.
// Exit 1 when the page threw or logged an error, or was still reading something after 30 s: the picture is of an
// unread page then, and it says which part. What is started, and that it touches nothing of the person's
// and costs nothing, is `scripts/stage.mjs`.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { HER, Page, ROOT, SHOWN, cleanEnv, drawn, endAll, endTree, freePort, placesOf, sleep, start, startBrowser, startDaemon, windowUrl } from "./stage.mjs";

const OUT = join(ROOT, "runs", "look");
const KEPT = join(OUT, "kept.json");
const THEMES = ["auto", "light", "dark"];

/** `1280x800` as [1280, 800]. */
export function sizeOf(text) {
  const found = /^(\d{2,4})x(\d{2,4})$/.exec(text);
  if (!found) throw new Error(`--size takes WIDTHxHEIGHT, such as 1280x800, not ${text}`);
  return [Number(found[1]), Number(found[2])];
}

/** The [name, address] of a place asked for by name or by address. */
export function placeOf(asked, d) {
  if (asked.startsWith("#")) {
    const ids = Object.fromEntries(Object.entries(d.projects).map(([name, id]) => [name.split(" ")[0].toLowerCase(), id]));
    const hash = asked.replace(/\{(\w+)\}/g, (_, name) => {
      if (!ids[name]) throw new Error(`no project called ${name}: ${Object.keys(ids).join(", ")}`);
      return ids[name];
    });
    return [asked.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, ""), hash];
  }
  const places = [...placesOf(d), ["her", ""]];
  const found = places.find(([name]) => name === asked);
  if (!found) throw new Error(`no place called ${asked}: ${places.map(([name]) => name).join(", ")}, or an address that starts with #`);
  return found;
}

// In the page: words wider than what holds them. `cut` hides the rest with no sign of it, `out` runs over its
// neighbours or past the window. An ellipsis is a sign, and a box one pixel wide is words for a screen reader.
// Words drawn in an SVG are not judged: they have no box of their own.
const MISFITS = `(() => {
  const found = [];
  for (const el of document.querySelectorAll("body *")) {
    const words = [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()).map((n) => n.data.trim()).join(" ");
    if (!words || !(el instanceof HTMLElement) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const css = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || css.display === "inline") continue;
    const wide = el.scrollWidth > el.clientWidth + 1;
    const hides = css.overflowX === "hidden" || css.overflowX === "clip";
    const signed = css.textOverflow === "ellipsis" || css.webkitLineClamp !== "none";
    const kind = wide && hides && !signed ? "cut" : (wide && css.overflowX === "visible") || box.right > innerWidth + 1 || box.left < -1 ? "out" : null;
    if (kind) found.push({ kind, words: words.slice(0, 60), at: el.tagName.toLowerCase() + (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\\s+/).join(".") : ""), by: Math.max(el.scrollWidth - el.clientWidth, Math.round(box.right - innerWidth), Math.round(-box.left)) });
  }
  return found;
})()`;

/** What the console said, each thing once with how often, the token left out. The showcase is served with the
 * multi-device surface off, so what a page asks of `/devices` is refused there and says nothing about the page. */
export function heard(said, token) {
  const times = new Map();
  for (const [kind, text] of said) {
    if (/status of 404.*\/devices\b/.test(text)) continue;
    const line = `${kind}: ${text.replaceAll(token, "(token)").split("\n").slice(0, 6).join("\n    ")}`;
    times.set(line, (times.get(line) ?? 0) + 1);
  }
  return [...times].map(([line, n]) => (n > 1 ? `${line} (${n} times)` : line));
}

const READ_MS = 30_000;
// In the page: what still says that it is being read or loaded, by its tag and class.
const BUSY = `[...document.querySelectorAll('[aria-busy="true"]')].map((el) => el.tagName.toLowerCase() + [...el.classList].map((c) => "." + c).join(""))`;

/** Until every part of the page was read and moves no more: a part that came may read again. After `ms` it answers with
 *  what is still busy, as the error it is, else with "". */
export async function unread(page, ms = READ_MS) {
  const end = Date.now() + ms;
  for (;;) {
    let busy = await page.eval(BUSY);
    while (busy.length && Date.now() < end) {
      await sleep(50);
      busy = await page.eval(BUSY);
    }
    if (busy.length) return `still being read after ${ms / 1000} s, so this is no picture of the page: ${[...new Set(busy)].join(", ")}`;
    await page.settle();
    if (!(await page.eval(BUSY)).length) return "";
  }
}

export async function up(base, life) {
  const window = await freePort(), door = join(base, "door.json");
  const vite = start(process.execPath, [join(ROOT, "apps/desktop/node_modules/vite/bin/vite.js"), "--port", String(window), "--strictPort"], {
    cwd: join(ROOT, "apps/desktop"),
    env: { ...cleanEnv(), ATHENA_PAGE_DOOR: door },
  });
  let said = "";
  for (const stream of [vite.stdout, vite.stderr]) stream.on("data", (b) => (said += b));
  const d = await startDaemon(join(base, "data"), window, { life });
  writeFileSync(door, JSON.stringify({ url: d.url, token: d.token })); // where a page in its closed frame is brought from
  for (let i = 0; !(await fetch(d.origin).then((r) => r.ok, () => false)); i++) {
    if (vite.exitCode !== null || i > 300) throw new Error(`the window's dev server did not start:\n${said}`);
    await sleep(100);
  }
  return d;
}

/** The app an earlier `--keep` left up, if it still answers. */
export async function kept() {
  if (!existsSync(KEPT)) return null;
  const d = JSON.parse(readFileSync(KEPT, "utf8"));
  const there = await Promise.all([d.origin, `${d.url}/health`].map((at) => fetch(at).then((r) => r.ok, () => false)));
  return there.every(Boolean) ? d : null;
}

/** The theme, the palette, how much is drawn and the language are the daemon's settings: each look sets all, so none inherits the last one's. */
export async function dress(d, { theme, locale, palette, tier, letters }) {
  await drawn(d, tier);
  for (const [path, body] of [["/settings/look", { theme, palette, type_scale: letters, light_by: "hand" }], ["/settings/locale", { locale }]]) {
    const answer = await fetch(d.url + path, { method: "POST", headers: { authorization: `Bearer ${d.token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!answer.ok) throw new Error(`${path} said ${answer.status}: ${await answer.text()}`);
  }
}

/** Presses with the mouse, as a hand does: what lies over an element takes the press from it, and that is said. */
export async function tap(page, sel) {
  const at = await page.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const b = el.getBoundingClientRect();
    const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
    const over = document.elementFromPoint(x, y);
    const free = !!over && (el.contains(over) || over.contains(el) && getComputedStyle(el).pointerEvents === "none");
    return { x, y, over: free ? "" : over ? over.tagName.toLowerCase() + [...over.classList].map((c) => "." + c).join("") : "nothing" };
  })()`);
  if (!at) return `nothing to press at ${sel}`;
  if (at.over) return `${sel} cannot be pressed: ${at.over} is there instead`;
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  return "";
}

async function look(browser, d, [name, hash], { css, size, theme, locale, out, press, named }) {
  const page = await Page.open(browser, { css, size });
  const said = [];
  const off = browser.on((m) => {
    if (m.sessionId !== page.sessionId) return;
    const p = m.params;
    if (m.method === "Runtime.exceptionThrown") said.push(["error", p.exceptionDetails.exception?.description ?? p.exceptionDetails.text]);
    if (m.method === "Runtime.consoleAPICalled" && (p.type === "error" || p.type === "warning"))
      said.push([p.type, p.args.map((a) => a.value ?? a.description ?? "").join(" ")]);
    if (m.method === "Log.entryAdded" && (p.entry.level === "error" || p.entry.level === "warning")) said.push([p.entry.level, `${p.entry.text} ${p.entry.url ?? ""}`.trim()]);
  });
  await page.send("Log.enable");
  const her = name === "her";
  await page.send("Page.navigate", { url: windowUrl(d, hash, her ? HER.file : "") });
  await page.until(her ? HER.shown : SHOWN).catch(async () => said.push(["error", `nothing was drawn in 30 s; the page says: ${(await page.eval("document.body.innerText")).slice(0, 200)}`]));
  const wait = async () => {
    const late = await unread(page);
    if (late) said.push(["error", late]);
  };
  await page.settle();
  await wait();
  await page.still().catch(() => said.push(["warning", "motion that should end was still running after 30 s"]));
  for (const sel of press ?? []) {
    const why = await tap(page, sel);
    if (why) said.push(["error", why]);
    await sleep(400);
    await page.settle();
    await wait();
    await page.still().catch(() => undefined);
  }
  await page.eval("document.fonts.ready.then(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)))).then(() => true)");
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  const file = out ? resolve(out) : join(OUT, `${[name, named].filter(Boolean).join("-")}-${size.join("x")}-${theme}-${locale}.png`);
  writeFileSync(file, Buffer.from(data, "base64"));
  const misfits = await page.eval(MISFITS);
  off();
  await page.close();
  const inside = relative(ROOT, file);
  console.log(`${name}: ${inside.startsWith("..") ? file : inside.replaceAll("\\", "/")}`);
  const lines = heard(said, d.token);
  for (const line of lines) console.log(`  ${line}`);
  for (const m of misfits.slice(0, 20)) console.log(`  words ${m.kind === "cut" ? "cut" : "out of their box"} by ${m.by}px: "${m.words}" ${m.at}`);
  if (misfits.length > 20) console.log(`  and ${misfits.length - 20} more`);
  if (!lines.length && !misfits.length) console.log("  nothing said on the console, every word fits");
  return lines.some((line) => line.startsWith("error"));
}

async function main() {
  const { values: v, positionals: places } = parseArgs({
    allowPositionals: true,
    options: { size: { type: "string", default: "1440x900" }, theme: { type: "string", default: "auto" }, locale: { type: "string", default: "en" }, palette: { type: "string", default: "lumen" }, tier: { type: "string", default: "full" }, letters: { type: "string", default: "standard" }, css: { type: "string" }, life: { type: "string" }, press: { type: "string", multiple: true }, name: { type: "string" }, out: { type: "string" }, keep: { type: "boolean" }, stop: { type: "boolean" } },
  });
  if (!places.length && !v.keep && !v.stop) throw new Error("name a place, such as home, use-relay, settings or her");
  mkdirSync(OUT, { recursive: true });
  const standing = await kept();
  if (v.stop) {
    if (standing) endTree(standing.keeper);
    if (existsSync(KEPT)) {
      const { base } = JSON.parse(readFileSync(KEPT, "utf8"));
      rmSync(KEPT);
      await clear(base);
    }
    console.log(standing ? "ended" : "nothing was left up");
    return 0;
  }
  if (!THEMES.includes(v.theme)) throw new Error(`--theme takes one of: ${THEMES.join(", ")}`);
  if (v.out && places.length > 1) throw new Error("--out names one picture: ask for one place");
  if (v.keep && standing) throw new Error("one is up already: look at it, or end it with --stop");
  const size = sizeOf(v.size);
  const css = v.css && !v.css.includes("{") ? readFileSync(v.css, "utf8") : (v.css ?? null);
  const base = mkdtempSync(join(tmpdir(), "athena-look-"));
  let browser;
  let failed = false;
  const down = async () => {
    // Edge's launcher hands over to another process and ends, so the browser itself is what is ended.
    if (browser?.pid) endTree(browser.pid);
    endAll();
    for (let i = 0; browser?.pid && alive(browser.pid) && i < 100; i++) await sleep(100);
    await clear(base);
  };
  try {
    const d = standing ?? (await up(base, v.life));
    const asked = places.map((p) => placeOf(p, d));
    if (asked.length) {
      await dress(d, v);
      browser = await startBrowser(join(base, "profile"));
      for (const place of asked) failed = (await look(browser, d, place, { css, size, theme: v.theme, locale: v.locale, out: v.out, press: v.press, named: v.name })) || failed;
    }
    if (v.keep) {
      writeFileSync(KEPT, JSON.stringify({ ...d, keeper: process.pid, base }));
      console.log(`up, until node scripts/look.mjs --stop: ${windowUrl(d, "#home")}`);
      await new Promise((done) => ["SIGINT", "SIGTERM"].forEach((s) => process.on(s, done)));
      rmSync(KEPT, { force: true });
    }
  } finally {
    await down();
  }
  return failed ? 1 : 0;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Removes the folder this run made, and no other. What was just ended lets go of its files a moment later, and Windows
 *  refuses until then in more words than rmSync tries again for. */
export async function clear(base) {
  for (let i = 0; ; i++) {
    await sleep(500);
    try {
      return rmSync(base, { recursive: true, force: true });
    } catch (e) {
      if (i >= 40) return console.error(`left behind: ${base} (${e.code ?? e.message})`);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(e.message ?? String(e));
      endAll();
      process.exit(2);
    },
  );
