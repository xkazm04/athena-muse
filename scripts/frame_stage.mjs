// A page of hers put up to be tried: a daemon on a throwaway folder that serves whatever page is laid there
// (scripts/frame_fixture.py), and a door that brings its tickets to it as the shell does. tests/pages/bridge.test.mjs,
// tests/pages/checks.test.mjs and scripts/frame.mjs stand on it. Nothing here opens the person's app or data.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROOT, cleanEnv, freePort, python, sleep, start } from "./stage.mjs";

/** A folder of this run's own. */
export const throwaway = (name = "frame") => mkdtempSync(join(tmpdir(), `athena-${name}-`));
export const example = () => ({ case: JSON.parse(readFileSync(join(ROOT, "src/athena/pages/example/exam.json"), "utf8")), html: readFileSync(join(ROOT, "src/athena/pages/example/exam.html"), "utf8") });

/** The daemon, and `lay(page)`, which puts another page there: `{ case, html }`, each as the example has it, and with `theme`
 *  a look of the project's own. */
export async function startPage({ data = throwaway(), origin, port = 0, ways = false, real = false, sign = "", engine = "" } = {}) {
  const at = port || (await freePort());
  mkdirSync(join(data, "page"), { recursive: true });
  const child = start(python(), ["-X", "utf8", "scripts/frame_fixture.py", data, "--port", String(at), "--origin", origin, ...(ways ? ["--ways"] : []), ...(engine && !sign ? ["--engine", engine] : []), ...(sign ? ["--sign", "--engine", sign] : real ? ["--real"] : [])], { cwd: ROOT, env: { ...cleanEnv(), PYTHONUNBUFFERED: "1" } });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  for (let i = 0; !/listening on/.test(out); i++) {
    if (child.exitCode !== null || i > 1200) throw new Error(`the daemon did not start:\n${out}`);
    await sleep(100);
  }
  const { space, token } = JSON.parse(/^\{"space".*$/m.exec(out)[0]);
  const url = `http://127.0.0.1:${at}`;
  const ask = async (path, body) => {
    const r = await fetch(`${url}${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
    return r.json();
  };
  for (let i = 0; i < 400; i++) {
    if (await ask("/health").then(() => true, () => false)) break;
    await sleep(25);
  }
  const lay = (page) => {
    writeFileSync(join(data, "page", "case.json"), JSON.stringify(page.case));
    writeFileSync(join(data, "page", "page.html"), page.html);
    writeFileSync(join(data, "page", "drawings.json"), JSON.stringify(page.drawings ?? {}));
    const theme = join(data, "page", "theme.json");
    if (page.theme) writeFileSync(theme, JSON.stringify(page.theme));
    else rmSync(theme, { force: true });
  };
  return { url, token, space, data, child, ask, lay, ticket: async (body = {}) => (await ask(`/spaces/${space}/page/show`, { look: "dark", ...body })).ticket };
}

/** A page of the study (one flat record each, `source.from`, `assumed: true`) as the daemon keeps one. */
export function ofStudy(told, html) {
  // one kept page (tenants) names a kind without its key
  const { stand } = told, kinds = stand.kinds.map((k) => (k.key ? k : { ...k, key: k.name, title: k.fields[0].key }));
  const origin = (from = "") => (/you|by hand/i.test(from) ? "person" : /draft|Athena/i.test(from) ? "model:athena" : /file|photo|bill/i.test(from) ? "file:one" : "person");
  const own = { rev: 1, language: stand.language ?? "en", kinds, values: stand.values ?? [], figures: stand.figures ?? [], lists: (stand.lists ?? []).map((l) => (l.order ? { ...l, order: l.order.map((o) => (typeof o === "string" ? { by: o } : o)) } : l)) };
  const records = told.records.map(({ kind, key, assumed, source, changed, was, turn, sources, ...fields }) => ({
    kind, key, fields,
    source: { origin: origin(source?.from), day: source?.day ?? told.today },
    changed: changed ?? source?.day ?? told.today,
    turn: turn ?? 0,
    ...(assumed ? { guessed: Array.isArray(assumed) ? assumed : Object.keys(fields) } : {}),
    ...(sources ? { sources: Object.fromEntries(Object.entries(sources).map(([k, s]) => [k, { origin: origin(s.from), day: s.day }])) } : {}),
    ...(was ? { was: was.map(({ day, turn: t, fields: f, ...flat }) => ({ day, turn: t ?? 0, fields: f ?? flat })) } : {}),
  }));
  const every = (list) => list.map((x) => (typeof x === "string" ? x : x.key));
  const promise = { bridge: 1, question: stand.question, answer: stand.answer, reads: stand.reads ?? Object.fromEntries(own.kinds.map((k) => [k.key, k.fields.map((f) => f.key)])), figures: every(own.figures), lists: every(own.lists), changes: stand.changes, leaves: stand.leaves ?? [], open: [] };
  return { html, case: { sentence: told.sentence ?? "", day: told.today, began: `${told.today}T08:00:00Z`, own, records, figures: [], lists: [], passed: [], promise, says: { day: told.today, turn: 0, words: [] } } };
}

/** The smallest window there can be around a page: it takes the private line and keeps what it hears. For the bridge's own
 *  tests; the app's frame is lumen/pages/frame/Frame.tsx. */
const HOST = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#222}iframe{border:0;width:1440px;height:768px;display:block}</style><input id="box"><script>
window.show = (src, w = 1440, h = 768) => new Promise((done) => {
  document.querySelector("iframe")?.remove();
  window.heard = []; window.port = null;
  const f = document.createElement("iframe");
  f.sandbox = "allow-scripts"; f.style.width = w + "px"; f.style.height = h + "px";
  const door = (e) => {
    if (e.source !== f.contentWindow || e.data?.type !== "door") return;
    removeEventListener("message", door);
    window.port = e.ports[0];
    port.onmessage = (e) => { const m = JSON.parse(e.data); heard.push(m); Object.defineProperty(m, "raw", { value: typeof e.data }); if (m.type === "ready") done("ready"); };
  };
  addEventListener("message", door);
  setTimeout(() => done("no answer"), 240000); // a page that never comes; how long one takes says only how busy the computer is
  f.src = src; document.body.append(f);
});
window.tell = (m) => port.postMessage(m);
window.of = (type) => heard.filter((m) => m.type === type);
</script>`;

/** The window's own checks (lumen/pages/frame/checks), as one script for a plain page: `checks.opens(eye)`, `checks.look(eye)`, `checks.use(eye)`. */
let built = null;
const checks = () => (built ??= (async () => {
  const at = join(ROOT, "apps/desktop"), vite = createRequire(join(at, "package.json")).resolve("vite"), { build } = createRequire(vite)("esbuild");
  const done = await build({ stdin: { contents: 'export { look, opens } from "./src/lumen/pages/frame/checks/look"; export { tryOut as use } from "./src/lumen/pages/frame/checks/use";', resolveDir: at, loader: "ts" }, bundle: true, write: false, format: "iife", globalName: "checks" });
  return done.outputFiles[0].text;
})());
/** What the checks find on the page that is laid there: `word` is opens, look or use. */
export const check = (w, word, seconds, patience = 1, until = "") => w.page.eval(`(async () => {
  if (!window.checks) await new Promise((done) => { const s = document.createElement("script"); s.src = "/checks.js"; s.onload = done; document.head.append(s); });
  const at = document.createElement("div"); at.style.cssText = "position:fixed;inset:0;overflow:clip"; document.body.append(at);
  try { return await checks.${word}({ at, patience: ${JSON.stringify([patience].flat())}, until: ${JSON.stringify(until)}, show: { look: "dark" }, ticket: (body) => fetch("/ticket", { method: "POST", body: JSON.stringify(body) }).then((r) => (r.ok ? r.text() : Promise.reject(new Error("no ticket")))), address: (t) => "http://design." + t + ".localhost:" + location.port + "/" }${seconds ? `, ${seconds}` : ""}); } finally { at.remove(); }
})()`, (seconds ?? 120) * 1000 + 60_000); // its own end comes first

/** A server for that window and for the pages in it, at one port. `change`: the headers a page is sent with, for a test
 *  that takes a wall down. */
export async function serveHost(door, change = (head) => head) {
  const port = await freePort();
  const server = createServer(async (req, res) => {
    const ticket = /^design\.([\w-]+)\.localhost/.exec(req.headers.host ?? "")?.[1];
    if (req.url === "/checks.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(await checks());
    if (req.url === "/ticket") {
      let body = "";
      for await (const part of req) body += part;
      return void (await door().ticket(JSON.parse(body)).then((t) => res.end(t), (e) => res.writeHead(400).end(String(e))));
    }
    if (!ticket) return void res.writeHead(200, { "content-type": "text/html" }).end(HOST);
    const r = await fetch(`${door().url}/pages/show/${ticket}`, { headers: { Authorization: `Bearer ${door().token}` } });
    const head = Object.fromEntries([...r.headers].filter(([k]) => !["content-length", "server", "date", "connection"].includes(k)));
    res.writeHead(r.status, change(head)).end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((done, failed) => server.once("error", failed).listen(port, "localhost", done));
  return { port, origin: `http://localhost:${port}`, at: (ticket) => `http://design.${ticket}.localhost:${port}/`, close: () => server.close() };
}

/** A browser page with real presses and keys, and `inside(code)`, which runs in the page of hers that stands in it. */
export async function openHost(browser, Page, host, size = [1440, 900]) {
  const page = await Page.open(browser, { size });
  const kids = new Map();
  const off = browser.on((m) => {
    if (m.sessionId !== page.sessionId) return;
    if (m.method === "Target.attachedToTarget") kids.set(m.params.targetInfo.targetId, m.params.sessionId);
    if (m.method === "Target.detachedFromTarget") kids.delete(m.params.targetId);
  });
  await page.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await page.send("Page.navigate", { url: host.origin });
  await page.until("window.show");
  const inside = async (expression, userGesture = false) => {
    for (let i = 0; !kids.size && i < 100; i++) await sleep(20);
    const { result, exceptionDetails } = await browser.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture, allowUnsafeEvalBlockedByCSP: false }, [...kids.values()].at(-1));
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const mouse = (type, x, y, more = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mouseReleased" ? 0 : (more.buttons ?? 0), clickCount: type === "mouseMoved" ? 0 : 1, ...more });
  const press = async (x, y, wait = 30) => {
    await mouse("mouseMoved", x, y);
    await mouse("mousePressed", x, y, { buttons: 1 });
    await mouse("mouseReleased", x, y);
    await sleep(wait);
  };
  /** Where the middle of what `selector` names stands in the window; `top` is where the frame begins. */
  const where = async (selector) => {
    const top = await page.eval(`(() => { const r = document.querySelector("iframe").getBoundingClientRect(); return [r.x, r.y]; })()`);
    const at = await inside(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (!at) throw new Error(`nothing is ${selector}`);
    return [at[0] + top[0], at[1] + top[1]];
  };
  const pressOn = async (selector, wait) => press(...(await where(selector)), wait);
  const KEYS = { Enter: ["Enter", 13, "\r"], Tab: ["Tab", 9], Escape: ["Escape", 27], " ": ["Space", 32, " "], ArrowDown: ["ArrowDown", 40], ArrowUp: ["ArrowUp", 38], ArrowLeft: ["ArrowLeft", 37], ArrowRight: ["ArrowRight", 39], Backspace: ["Backspace", 8], ContextMenu: ["ContextMenu", 93] };
  const key = async (k, modifiers = 0) => {
    const [code, windowsVirtualKeyCode, text] = KEYS[k] ?? [`Key${k.toUpperCase()}`, k.toUpperCase().charCodeAt(0), modifiers ? undefined : k];
    await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: k, code, windowsVirtualKeyCode, modifiers, ...(text ? { text } : {}) });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode, modifiers });
  };
  const type = async (words) => {
    for (const k of words) await key(k);
  };
  const close = async () => {
    off();
    await page.close();
  };
  return { page, inside, mouse, press, pressOn, where, key, type, close, heard: (t) => page.eval(`of(${JSON.stringify(t)})`), tell: (m) => page.eval(`tell(${JSON.stringify(m)}), 1`) };
}
