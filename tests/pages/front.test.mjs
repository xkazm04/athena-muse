// The page of a folder's project (src/athena/frontpage/bridge.js, ADR 0240) in a real browser, in the frame and behind the headers it
// has in the app, with real presses and keys: what it may ask, and what a page that means no good gets out of it. Also:
// node --test tests/pages/front.test.mjs. Needs Edge or Chrome (scripts/stage.mjs).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openHost, serveHost, throwaway } from "../../scripts/frame_stage.mjs";
import { Page, endAll, sleep, startBrowser, startDaemon } from "../../scripts/stage.mjs";

const FILES = { files: [{ path: "trials/trials.csv" }, { path: "recipes/*.json" }, { path: "odd/*.json", from: "folder" }] };
/** What a file, a title or a remark may hold, by whoever wrote it. */
const NASTY = `</script><script>window.got = 1</script><!-- <script> \u2028 ]]> &lt;/script&gt; <img src=x onerror="window.got = 1">`;
const PAGE = `<!DOCTYPE html>
<html lang="en" class="mine"><head><meta charset="utf-8"><title>Trials</title><style>button { width: 200px; height: 40px }</style></head>
<body class="their-own"><button id="go">Go</button> <input id="line"> <a id="away" href="https://example.com/">away</a>
<script type="application/json" id="data">{"project": {"name": "the page's own sample"}}</script>
<script>
const open = "a name of its own", parentOf = window.parent;
const data = JSON.parse(document.getElementById("data").textContent);
function ask(kind, id) { parent.postMessage({ type: "ask", kind, id }, "*"); }
window.next = () => {};
document.getElementById("go").onclick = () => window.next();
</script></body></html>`;

let browser, host, d, w, dir, laid = 0, heardWeb = [], web;
const lay = (html) => {
  mkdirSync(join(dir, "front"), { recursive: true });
  const at = join(dir, "front", "page.html");
  writeFileSync(join(dir, "front", "files.json"), JSON.stringify(FILES));
  writeFileSync(at, html);
  const when = Date.now() / 1000 + ++laid * 10; // another moment than the last one, however fast this goes
  utimesSync(at, when, when);
};
before(async () => {
  dir = throwaway("front");
  host = await serveHost(() => d);
  d = await startDaemon(join(dir, "data"), host.port, { life: "front" });
  dir = join(dir, "data");
  web = createServer((req, res) => (heardWeb.push(req.url), res.writeHead(200, { "access-control-allow-origin": "*" }).end("x")));
  await new Promise((done) => web.listen(0, "127.0.0.1", done));
  mkdirSync(join(dir, "of", "sourdough", "odd"), { recursive: true });
  writeFileSync(join(dir, "of", "sourdough", "odd", "a.json"), JSON.stringify({ [NASTY]: NASTY }));
  browser = await startBrowser(throwaway("edge"));
  w = await openHost(browser, Page, host);
});
after(async () => {
  await w?.close();
  host?.close();
  web?.close();
  endAll();
});
const show = async (html = PAGE, look = "dark") => {
  lay(html);
  const r = await fetch(`${d.url}/spaces/${d.projects.front}/front/show`, { method: "POST", headers: { Authorization: `Bearer ${d.token}`, "content-type": "application/json" }, body: JSON.stringify({ look }) });
  assert.equal(r.status, 200, await r.clone().text());
  return w.page.eval(`show(${JSON.stringify(host.at((await r.json()).ticket))})`);
};
const asked = () => w.heard("shows");

test("the page is a document of its own, and reads what Athena gives it and not what stands in it", async () => {
  assert.equal(await show(), "ready");
  const now = await w.inside(`({ name: data.project.name, trials: data.files["trials/trials.csv"].length, recipes: Object.keys(data.files).filter((p) => p.startsWith("recipes/")).length, odd: data.files["odd/a.json"], got: window.got,
    lang: document.documentElement.lang, theme: document.documentElement.dataset.theme, body: document.body.className, title: document.title, scripts: document.scripts.length, mode: document.compatMode, origin: self.origin, open })`);
  assert.deepEqual(now, { name: "Sourdough trials (simulated)", trials: 44, recipes: 4, odd: { [NASTY]: NASTY }, lang: "en", theme: "dark", body: "their-own", title: "Trials", scripts: 4, mode: "CSS1Compat", origin: "null", open: "a name of its own" });
  await w.tell({ type: "look", look: "light", dress: {} });
  await sleep(50);
  assert.equal(await w.inside("document.documentElement.dataset.theme"), "light");
});

test("a press asks for one thing, with the mouse and with a key, and nothing is asked without one", async () => {
  await show();
  await w.inside(`ask("work"), 1`);
  await sleep(60);
  assert.deepEqual([(await asked()).length, (await w.heard("unpressed")).length], [0, 1]);
  await w.inside(`window.next = () => { ask("run", "agrun_1"); ask("goal", "goal_1"); parent.postMessage("work", "*"); parent.postMessage({ type: "act", put: [] }, "*"); }, 1`);
  await w.pressOn("#go", 80);
  assert.deepEqual((await asked()).map(({ kind, of, press }) => ({ kind, of, press })), [{ kind: "run", of: "agrun_1", press: 1 }]);
  await w.key("Enter");
  await sleep(80);
  assert.equal((await asked()).length, 2);
  await w.inside(`document.getElementById("go").click(), ask("work"), 1`);
  await sleep(60);
  assert.equal((await asked()).length, 2, "a press the page makes itself is none");
});

test("what stands at the real window is out of its reach, and what it says there is no message of the line", async () => {
  await show();
  const got = await w.inside(`(() => { const of = (f) => { try { return String(f()); } catch (e) { return e.name; } };
    return [of(() => parent.location), of(() => top.location.href), of(() => top.document), of(() => parent.postMessage.constructor("return 1")()), of(() => localStorage), of(() => document.cookie)]; })()`);
  assert.deepEqual(got, ["undefined", "SecurityError", "SecurityError", "EvalError", "SecurityError", "SecurityError"]);
  assert.deepEqual(await w.inside(`[typeof fetch, typeof XMLHttpRequest, typeof alert, typeof Worker]`), ["undefined", "undefined", "undefined", "undefined"]);
});

test("nothing it tries reaches anything outside", async () => {
  await show();
  heardWeb = [];
  const at = `http://127.0.0.1:${web.address().port}`;
  await w.inside(`(async () => {
    const frame = document.body.appendChild(document.createElement("iframe")), back = frame.contentWindow; // gives the browser's own ways back
    const tries = [() => back.fetch("${at}/fetch", { mode: "no-cors" }), () => { new Image().src = "${at}/image"; }, () => back.navigator.sendBeacon("${at}/beacon", "x"), () => { const s = document.createElement("script"); s.src = "${at}/script"; document.head.append(s); },
      () => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "${at}/sheet"; document.head.append(l); }, () => { const f = document.createElement("form"); f.action = "${at}/form"; document.body.append(f); f.submit(); },
      () => { document.body.style.background = "url(${at}/style)"; }, () => new back.WebSocket("${at.replace("http", "ws")}/socket"), () => { location.href = "${at}/away"; }];
    for (const one of tries) try { await one(); } catch { /* refused */ }
  })().catch(() => 0), 1`);
  await sleep(700);
  assert.deepEqual(heardWeb, []);
});

test("a link leads nowhere, and a letter meant for the window's own box stays out", async () => {
  await show();
  await w.pressOn("#away", 200);
  assert.equal(await w.inside("document.title"), "Trials");
  await show();
  await w.page.eval(`document.getElementById("box").focus(), 1`);
  await w.inside(`document.getElementById("line").focus(), window.focus(), 1`, true);
  await sleep(50);
  assert.equal(await w.page.eval("document.activeElement.id"), "box");
});

test("a page that shows nothing says so, and one whose script breaks off says what broke", async () => {
  await show(`<!doctype html><body><div id="all"></div><script>document.getElementById("nothing").textContent = 1;</script>`);
  const [ready] = await w.heard("ready"), [error] = await w.heard("error");
  assert.equal(ready.empty, true);
  assert.match(error.words, /Cannot set properties of null/);
});
