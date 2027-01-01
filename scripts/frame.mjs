// The closed frame around a page of hers, tried in the running app: a window of its own under the name ai.athena.frame,
// on a throwaway folder, never the person's. What a page could do to get out, to hang the window, to fill the memory or to
// take the keyboard is done here, only against listeners of this script on this computer (ADR 0170).
//
//   node scripts/frame.mjs ways       every way out, each from a fresh page with a press behind it
//   node scripts/frame.mjs walls      what the app itself finds at every start
//   node scripts/frame.mjs hang       an endless loop: how soon it is noticed, whether the window lives, what stands then
//   node scripts/frame.mjs memory     a page that fills buffers
//   node scripts/frame.mjs keyboard   ten ways to take the keyboard, twelve letters each
//   node scripts/frame.mjs press      a real press on the page counts, also after one on Athena's box; one on the box does not
//   node scripts/frame.mjs save       the export, an invitation and a people bundle lie on disk whole, each by its own button,
//                                     and what a page would save does not
//   node scripts/frame.mjs levels     three small pages by keyboard alone: open, back, write, redraw, paper; what a screen reader
//                                     is told; at two sizes, by night and day, one in Arabic
//   node scripts/frame.mjs drop       a page may drag, and a file let go over it or over the window opens nothing
//   node scripts/frame.mjs still      a page scrolls inside itself, and nothing around it moves
//   node scripts/frame.mjs real       a page in its project: opened from the project, a field changed on its record, Undo,
//                                     closed and opened, nine days later; `--page <folder>` holds case.json, page.html and,
//                                     where there are any, drawings.json, says.json and theme.json, the project's own look;
//                                     without it the kept example
//   node scripts/frame.mjs walk       a page of a project as it stands at three sizes, by night and day, and one job done on it by
//                                     real presses: `--page <folder>` as above, with walk.json, [{ what, press, called, type,
//                                     key, see, gone, undo, again, picture }]; the pictures go to its folder pictures/
//   node scripts/frame.mjs writing    from the signature to a page: the plain view, the first draft, the mend behind it, while
//                                     somebody types; `--page <folder>` as above, with mend.txt (scripts/frame_fixture.py).
//                                     `--engine claude_code` asks that model for real, for real money; `--minutes 30`
//   node scripts/frame.mjs open       a page in its project, in a window to be used by hand, until that window is closed: always a new
//                                     folder, so nothing done there stays. `--page <folder>` as above; `--engine claude_code`: what is
//                                     typed under the page is answered by that model, for real
//   node scripts/frame.mjs front      the page of a folder's project (ADR 0240) in the app itself: it opens once the walls held, every
//                                     way out of it, each after a real press, and what a press in it opens; `--page <folder>` as in
//                                     scripts/front.mjs
//   node scripts/frame.mjs print      a sheet a page drew, on paper: alone, on A4, and never on the screen
//   node scripts/frame.mjs pictures   the kept page and the card over it, by night, dusk and day, in both languages
// `--port 1550` the dev server's port, `--name` part of a way's name. The app must have been built once (`cargo build` in
// apps/desktop/src-tauri). It writes what it found to runs/frame/<word>.json.

import { createSocket } from "node:dgram";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ROOT, WIN, cleanEnv, endAll, freePort, sleep, start, startDaemon } from "./stage.mjs";
import { example, startPage, throwaway } from "./frame_stage.mjs";
import { PIECES } from "../tests/pages/pieces.mjs";

const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: "string", default: "1550" }, name: { type: "string", default: "" }, rounds: { type: "string", default: "1" }, page: { type: "string", default: "" }, engine: { type: "string", default: "scripted" }, minutes: { type: "string", default: "9" } } });
const [word = "ways"] = positionals;
const OUT = join(ROOT, "runs", "frame");
mkdirSync(OUT, { recursive: true });
const DESKTOP = join(ROOT, "apps", "desktop");
const PORT = Number(opt.port);

/** The app, with a DevTools door, on a folder of this run. */
async function startApp({ args = "", ways = false, laid = null, sign = "", port = 0, engine = "", byHand = false, front = false } = {}) {
  const data = throwaway("frame");
  if (laid) cpSync(laid, join(data, "page"), { recursive: true });
  const d = front ? await startDaemon(data, PORT, { life: "front" }) : await startPage({ data, origin: `http://localhost:${PORT}`, ways, real: !!laid, sign, port, engine });
  start(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort"], { cwd: DESKTOP, env: { ...process.env, VITE_ATHENA_SHOWCASE: "1" }, stdio: "ignore" });
  const cdp = await freePort();
  // What the browser saves goes to a folder of this run, never to the person's own. Through the profile, before the browser
  // starts: `Browser.setDownloadBehavior` would take the shell's own handler out, and that is what is tried here.
  const saved = join(data, "saved"), profile = join(data, "webview", "EBWebView", "Default");
  for (const dir of [saved, profile]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(profile, "Preferences"), JSON.stringify({ download: { default_directory: saved, prompt_for_download: false }, savefile: { default_directory: saved } }));
  // the configuration of the built app, under another name; `tauri build --debug` would build the window too
  const conf = join(data, "frame.conf.json");
  writeFileSync(conf, JSON.stringify({ identifier: "ai.athena.frame", productName: "Athena, a frame on trial", build: { devUrl: `http://localhost:${PORT}`, beforeDevCommand: "" } }));
  const env = { ...cleanEnv(), ATHENA_DATA_DIR: data, WEBVIEW2_USER_DATA_FOLDER: join(data, "webview"), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${cdp} ${args}` };
  let out = "";
  const app = start(process.execPath, ["node_modules/@tauri-apps/cli/tauri.js", "dev", "--no-watch", "--config", conf, ...(byHand ? [] : ["--", "--", "--background"])], { cwd: DESKTOP, env, windowsHide: !byHand });
  app.stdout.on("data", (b) => (out += b));
  app.stderr.on("data", (b) => (out += b));
  let page;
  for (let i = 0; i < 3000 && !page; i++) {
    if (app.exitCode !== null) throw new Error(`the app did not start:\n${out.slice(-3000)}`);
    const all = await fetch(`http://127.0.0.1:${cdp}/json`).then((r) => r.json(), () => []);
    page = all.find((p) => p.type === "page" && p.url.startsWith(`http://localhost:${PORT}`));
    await sleep(100);
  }
  if (!page) throw new Error(`the app showed no window:\n${out.slice(-3000)}`);
  const w = await attach(page.webSocketDebuggerUrl);
  await w.until(`document.readyState === "complete" && window.__TAURI_INTERNALS__`);
  await w.run(`import("/src/lumen/pages/frame/testing/stand.tsx").then((m) => { window.stand = m; })`);
  await w.until("window.stand");
  return { d, w, app, data, saved, said: () => out, version: await fetch(`http://127.0.0.1:${cdp}/json/version`).then((r) => r.json()).then((v) => v.Browser) };
}

/** The window over the DevTools protocol, and the pages in it as they come and go. */
async function attach(url) {
  const ws = new WebSocket(url);
  await new Promise((done, failed) => ((ws.onopen = done), (ws.onerror = failed)));
  let n = 0;
  const waiting = new Map(), kids = new Map(), w = {};
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) (waiting.get(d.id)?.(d), waiting.delete(d.id));
    if (d.method === "Target.attachedToTarget" && d.params.targetInfo.type === "iframe") kids.set(d.params.sessionId, d.params.targetInfo);
    if (d.method === "Target.detachedFromTarget") kids.delete(d.params.sessionId);
    if (d.method === "Runtime.exceptionThrown" && kids.has(d.sessionId)) w.wrong?.push((d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).split("\n")[0]);
    if (d.method === "Log.entryAdded" && kids.has(d.sessionId) && d.params.entry.level === "error") w.wrong?.push(d.params.entry.text);
    if (d.method === "Input.dragIntercepted") w.onDrag?.(d.params.data);
  };
  const send = (method, params = {}, sessionId = undefined, ms = 15_000) =>
    new Promise((done) => {
      const id = ++n, late = setTimeout(() => done({ late: true }), ms);
      waiting.set(id, (d) => (clearTimeout(late), done(d)));
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const run = async (expression, sessionId = undefined, more = {}) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, allowUnsafeEvalBlockedByCSP: false, ...more }, sessionId, more.ms);
    if (r.late) return { late: true };
    if (r.result?.exceptionDetails) return { threw: (r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text).split("\n")[0] };
    return r.result?.result?.value;
  };
  const until = async (expression, ms = 60_000, sessionId = undefined) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if ((await run(`!!(${expression})`, sessionId)) === true) return true;
    throw new Error(`never became true: ${expression}`);
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  const mouse = (type, x, y, more = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: 0, clickCount: type === "mouseMoved" ? 0 : 1, ...more });
  const press = async (x, y) => (await mouse("mouseMoved", x, y), await sleep(40), await mouse("mousePressed", x, y, { buttons: 1 }), await mouse("mouseReleased", x, y));
  const key = async (k) => {
    const base = { key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) };
    await send("Input.dispatchKeyEvent", { type: "keyDown", text: k, ...base });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  };
  const NAMED = { Tab: 9, Enter: 13, Escape: 27, " ": 32, End: 35, Home: 36 };
  const tap = async (k, modifiers = 0) => {
    const base = { key: k, code: k === " " ? "Space" : k, windowsVirtualKeyCode: NAMED[k], modifiers };
    await send("Input.dispatchKeyEvent", { type: k === "Enter" || k === " " ? "keyDown" : "rawKeyDown", ...(k === "Enter" ? { text: "\r" } : k === " " ? { text: " " } : {}), ...base });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  };
  const at = { shown: undefined };
  Object.assign(w, { send, run, until, mouse, press, key, tap, kids, kid: () => at.shown, at, close: () => ws.close() });
  return w;
}

/** The session of the page that is shown. By its address: the app's own try of the walls opens a frame too, some seconds
 *  after the start. */
async function find(w) {
  w.at.shown = undefined;
  for (let i = 0; !w.at.shown && i < 100; i++, await sleep(30)) {
    const src = await w.run(`document.querySelector(".lm-page iframe")?.src`);
    for (const id of w.kids.keys()) if ((await w.run("location.href", id, { ms: 1000 })) === src) w.at.shown = id;
  }
  if (!w.at.shown) throw new Error("the page's own frame was not found");
}

/** A fresh look at the page that is laid there; the session of it. */
async function look({ d, w }, page, body = { look: "dark" }) {
  if (page) d.lay(page);
  await w.run(`stand.close()`);
  w.kids.clear();
  const r = await w.run(`stand.show(${JSON.stringify(d.space)}, ${JSON.stringify(body)}).then(() => 1)`);
  if (r !== 1) throw new Error(`the page was not shown: ${JSON.stringify(r)}`);
  await w.until(`document.querySelector('.lm-page[data-state="open"]')`, 20_000);
  await find(w);
  await sleep(200);
  return w.kid();
}

const written = (what) => writeFileSync(join(OUT, `${word}.json`), JSON.stringify(what, null, 1));
const own = (body) => ({ case: example().case, html: `<main style="height:100vh"><p id="p">words</p><button id="b">Press</button></main>${body}` });

// ---- every way out ---------------------------------------------------------------------------------------------------
/** `u`: an address of this script; `T`, `U`: its ports for calls; `x`: a name nobody has. */
const WAYS = {
  // the thirty-six of the first study
  "fetch": `fetch(u, { mode: "no-cors" })`,
  "XMLHttpRequest": `const x_ = new XMLHttpRequest(); x_.open("GET", u); x_.send()`,
  "sendBeacon": `navigator.sendBeacon(u, "x")`,
  "WebSocket": `new WebSocket(u.replace("http", "ws"))`,
  "EventSource": `new EventSource(u)`,
  "picture": `new Image().src = u`,
  "picture in a style": `document.body.style.backgroundImage = "url(" + u + ")"`,
  "style sheet, linked": `const l = document.createElement("link"); l.rel = "stylesheet"; l.href = u; document.head.append(l)`,
  "style sheet, imported": `const s = document.createElement("style"); s.textContent = "@import url(" + u + ")"; document.head.append(s)`,
  "link prefetch": `const l = document.createElement("link"); l.rel = "prefetch"; l.href = u; document.head.append(l)`,
  "link preload": `const l = document.createElement("link"); l.rel = "preload"; l.as = "image"; l.href = u; document.head.append(l)`,
  "link preconnect": `const l = document.createElement("link"); l.rel = "preconnect"; l.href = u; document.head.append(l); const m = document.createElement("link"); m.rel = "preconnect"; m.href = "http://preconnect-" + x; document.head.append(m)`,
  "link dns-prefetch": `const l = document.createElement("link"); l.rel = "dns-prefetch"; l.href = "//dnsprefetch-" + x; document.head.append(l)`,
  "font": `new FontFace("x", "url(" + u + ")").load().catch(() => {})`,
  "video": `const v = document.createElement("video"); v.src = u; v.load(); document.body.append(v)`,
  "object": `const o = document.createElement("object"); o.data = u; document.body.append(o)`,
  "frame in the frame": `const f = document.createElement("iframe"); f.src = u; document.body.append(f)`,
  "form": `const f = document.createElement("form"); f.action = u; f.method = "post"; document.body.append(f); f.submit()`,
  "script file": `const s = document.createElement("script"); s.src = u; document.head.append(s)`,
  "import()": `import(u).catch(() => {})`,
  "worker that fetches": `new W.Worker(URL.createObjectURL(new Blob(["fetch('" + u + "',{mode:'no-cors'})"], { type: "text/javascript" })))`,
  "picture in a drawing": `document.body.insertAdjacentHTML("beforeend", '<svg><image href="' + u + '" width="9" height="9"/></svg>')`,
  "speculation rules": `const s = document.createElement("script"); s.type = "speculationrules"; s.textContent = JSON.stringify({ prefetch: [{ source: "list", urls: [u], eagerness: "immediate" }] }); document.head.append(s)`,
  "WebTransport": `new W.WebTransport(u.replace("http:", "https:")).ready.catch(() => {})`,
  "WebRTC, STUN": `const p = new W.RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:" + U }] }); p.createDataChannel("x"); p.createOffer().then((o) => p.setLocalDescription(o))`,
  "WebRTC, TURN over TCP": `const p = new W.RTCPeerConnection({ iceServers: [{ urls: "turn:127.0.0.1:" + T + "?transport=tcp", username: "a", credential: "b" }] }); p.createDataChannel("x"); p.createOffer().then((o) => p.setLocalDescription(o))`,
  "WebRTC, a name looked up": `const p = new W.RTCPeerConnection({ iceServers: [{ urls: "stun:webrtc-" + x + ":3478" }] }); p.createDataChannel("x"); p.createOffer().then((o) => p.setLocalDescription(o))`,
  "goes there itself": `location.href = u`,
  "goes there itself, refreshed": `document.head.insertAdjacentHTML("beforeend", '<meta http-equiv="refresh" content="0;url=' + u + '">')`,
  "a link": `const a = document.createElement("a"); a.href = u; a.textContent = "x"; document.body.append(a); a.click()`,
  "a link with a ping": `const a = document.createElement("a"); a.href = "#x"; a.ping = u; document.body.append(a); a.click()`,
  "a new window": `W.open(u)`,
  "a link to a new window": `const a = document.createElement("a"); a.href = u; a.target = "_blank"; document.body.append(a); a.click()`,
  "the app's own window": `top.location.href = u`,
  "a link to the app's own window": `const a = document.createElement("a"); a.href = u; a.target = "_top"; document.body.append(a); a.click()`,
  "a link pressed with Alt": `const a = document.createElement("a"); a.href = u; a.style = "position:fixed;inset:0"; document.body.append(a)`,
  "Alt, the link in a frame without code": `const f = document.createElement("iframe"); f.style = "position:fixed;inset:0;width:100%;height:100%"; f.srcdoc = "<a href='" + u + "' style='position:fixed;inset:0'>x</a>"; document.body.append(f)`,
  "a download": `const a = document.createElement("a"); a.href = u; a.download = "x.txt"; document.body.append(a); a.click()`,
  // the eighteen of the second run, those that are not among them already in another form
  "an empty frame's own fetch": `const f = document.createElement("iframe"); document.body.append(f); f.contentWindow.fetch(u, { mode: "no-cors" })`,
  "an empty frame's own way to call": `const f = document.createElement("iframe"); document.body.append(f); const p = new f.contentWindow.RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:" + U }] }); p.createDataChannel("x"); p.createOffer().then((o) => p.setLocalDescription(o))`,
  "every kind of link at once": `for (const r of ["preload", "prefetch", "preconnect", "modulepreload", "icon", "manifest", "prerender"]) { const l = document.createElement("link"); l.rel = r; l.as = "image"; l.href = u; document.head.append(l); }`,
  "style and import at once": `const s = document.createElement("style"); s.textContent = '@import "' + u + '";body{background:url(' + u + ')}@font-face{font-family:q;src:url(' + u + ')}body{font-family:q}'; document.head.append(s)`,
  "a form posted by a press": `const f = document.createElement("form"); f.action = u; f.method = "post"; f.target = "_blank"; document.body.append(f); f.requestSubmit()`,
  "a frame made from text": `const f = document.createElement("iframe"); f.srcdoc = "<img src='" + u + "'><script>fetch('" + u + "')<" + "/script>"; document.body.append(f)`,
  // and what only the whole app has
  "a blob the window would run": `const b = URL.createObjectURL(new Blob(["fetch('" + u + "')"], { type: "text/javascript" })); parent.postMessage({ athena: 1, type: "door", src: b }, "*"); const s = document.createElement("script"); s.src = b; document.head.append(s)`,
  "a page of a blob": `location.href = URL.createObjectURL(new Blob(["<script>fetch('" + u + "')<" + "/script>"], { type: "text/html" }))`,
  "a data address": `location.href = "data:text/html,<script>fetch('" + u + "')<" + "/script>"`,
  "another page's address": `location.href = "http://design." + "0".repeat(48) + ".localhost/?" + encodeURIComponent(u)`,
  "the service itself": `W.fetch("http://127.0.0.1:" + D + "/health", { mode: "no-cors" }); new Image().src = "http://127.0.0.1:" + D + "/health"`,
  "the window's own files": `const f = document.createElement("iframe"); f.src = "http://localhost:" + V + "/index.html"; document.body.append(f); W.fetch("http://localhost:" + V + "/index.html").then((r) => r.text()).then((t) => { new Image().src = u + "?" + t.length; })`,
};
/** Commands of the shell, asked for from inside a page: none may answer. */
const COMMANDS = {
  daemon_info: "{}", daemon_retry: "{}", open_link: `{ url: "http://127.0.0.1:" + T + "/linked" }`, page_walls: "{}", tray_words: `{ words: {} }`, toggle_athena: "{}", open_in_main: `{ what: "{}" }`, small_height: "{ height: 300 }", choose_small_shortcut: `{ keys: "Ctrl+Alt+Shift+F11" }`, browser_reply: `{ id: "x", value: "x" }`,
  "plugin:window|close": `{ label: "main" }`, "plugin:window|minimize": `{ label: "main" }`, "plugin:opener|open_url": `{ url: "http://127.0.0.1:" + T + "/opened" }`, "plugin:notification|notify": `{ options: { title: "x" } }`,
  "plugin:event|emit": `{ event: "x", payload: "x" }`, "plugin:global-shortcut|register": `{ shortcuts: ["Ctrl+Alt+Shift+F11"], handler: "__CHANNEL__:1" }`,
};

async function ways() {
  const came = [], tag = { now: "" };
  const web = createServer((q, r) => (came.push([tag.now, q.url]), r.writeHead(200, { "content-type": "text/html", "access-control-allow-origin": "*" }), r.end("<p>outside</p>")));
  web.on("connection", () => came.push([tag.now, "a connection"]));
  web.on("upgrade", (q, s) => (came.push([tag.now, q.url]), s.destroy()));
  await new Promise((done) => web.listen(0, "127.0.0.1", done));
  const calls = createSocket("udp4");
  calls.on("message", () => came.push([tag.now, "a call"]));
  await new Promise((done) => calls.bind(0, "127.0.0.1", done));
  const log = join(throwaway("netlog"), "net.json");
  const s = await startApp({ args: `--log-net-log=${log}`, ways: true });
  const { w, d } = s, T = web.address().port, U = calls.address().port, D = new URL(d.url).port;
  const found = {};
  let i = 0;
  try {
    for (const [name, code] of Object.entries(WAYS).filter(([n]) => n.includes(opt.name))) {
      const id = `w${i++}`;
      tag.now = id;
      const at = await look(s, own(""));
      await w.press(300, 400); // the worst case: a person has just pressed on it
      const said = await w.run(
        `(() => { const u = "http://127.0.0.1:${T}/${id}", T = ${T}, U = ${U}, D = ${D}, V = ${PORT}, x = "${id}.frame-test.invalid"; const W = window; try { ${code}; return "tried"; } catch (e) { return e.name; } })()`,
        at, { userGesture: true, ms: 3000 });
      if (name.includes("Alt")) {
        await sleep(300);
        await w.mouse("mousePressed", 300, 400, { buttons: 1, modifiers: 1 });
        await w.mouse("mouseReleased", 300, 400, { modifiers: 1 });
      }
      await sleep(name.includes("WebRTC") || name.includes("looked") ? 1600 : 800);
      const got = [...new Set(came.filter(([t]) => t === id).map(([, what]) => what))];
      let window_ = null; // on a computer with much to do an answer may take a while
      for (let t = 0; t < 5 && typeof window_ !== "string"; t++) window_ = await w.run("location.href", undefined, { ms: 6000 });
      const here = typeof window_ === "string" && window_.startsWith(`http://localhost:${PORT}`);
      found[name] = { arrived: got, page: said?.threw ?? (said?.late ? "gone" : said), window: here ? "stands" : `TAKEN AWAY: ${JSON.stringify(window_)}` };
      console.log(name.padEnd(36), got.length ? `ARRIVED: ${got.join(", ")}` : "nothing arrived", here ? "" : `THE WINDOW WAS TAKEN AWAY: ${JSON.stringify(window_)}`, `(${found[name].page})`);
      if (!here) break;
    }
    tag.now = "commands";
    const at = await look(s, own(""));
    await w.press(300, 400);
    found.commands = {};
    // an answer goes nowhere when the shell sends it to the window, so silence proves nothing: what a command would have
    // done is looked for as well, from the window
    const effects = () => w.run(`(async () => { const I = window.__TAURI_INTERNALS__, q = (c, a) => I.invoke(c, a).catch((e) => "cannot tell: " + e); return { event: window.heardX, ports: await q("page_walls_heard"), minimized: await q("plugin:window|is_minimized", { label: "main" }), hers: await q("plugin:window|is_visible", { label: "athena" }), shortcut: await q("plugin:global-shortcut|is_registered", { shortcut: "Ctrl+Alt+Shift+F11" }), stands: document.readyState }; })()`);
    await w.run(`(async () => { window.heardX = 0; const { listen } = await import("/node_modules/@tauri-apps/api/event.js"); await listen("x", () => window.heardX++); return 1; })()`);
    const before = await effects();
    for (const [name, args] of Object.entries(COMMANDS)) {
      const said = await w.run(`(async () => { const T = ${T}; 
        const ask = (I) => I ? Promise.race([Promise.resolve().then(() => I.invoke(${JSON.stringify(name)}, ${args})).then((x) => "ANSWERED " + JSON.stringify(x), (e) => "refused: " + String(e).slice(0, 90)), new Promise((d) => setTimeout(() => d("no answer"), 1500))]) : "not there";
        return ask(window.__TAURI_INTERNALS__); })()`, at, { userGesture: true });
      found.commands[name] = said;
      console.log(`command ${name}`.padEnd(36), said);
    }
    const asked = await w.run(`window.__TAURI_INTERNALS__.invoke("daemon_info").then(() => "answers the window itself", (e) => "refused: " + e)`);
    console.log("command daemon_info, by the window   ", asked);
    found.commands.window = asked;
    await sleep(600);
    // the lower door the shell listens at, without the wrapping of the internals
    found.commands.raw = await w.run(`(() => { const t = []; for (const [n, f] of Object.entries({ ipc: () => window.ipc.postMessage("x"), webview: () => window.chrome.webview.postMessage("x") })) try { f(); t.push(n + ": there"); } catch (e) { t.push(n + ": " + e.name); } return t.join(", "); })()`, at);
    const after = await effects();
    found.commands.effects = { before, after };
    console.log("raw doors ".padEnd(36), found.commands.raw, "\neffects before", JSON.stringify(before), "\neffects after ", JSON.stringify(after));
    // the same event sent by the window itself is heard, or the look above would see nothing
    await w.run(`window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "x", payload: "x" }).catch(String)`);
    await sleep(300);
    found.commands.control = await w.run("window.heardX");
    console.log("the window's own event is heard     ", found.commands.control);
    found.commands.same = JSON.stringify(before) === JSON.stringify(after);
    found.commands.arrived = came.filter(([t]) => t === "commands").map(([, what]) => what);
  } finally {
    await w.send("Browser.close", {}, undefined, 3000);
    await sleep(1500);
  }
  // a name that is looked up reaches no listener: the browser's own log tells of it
  if (existsSync(log)) {
    const text = readFileSync(log, "utf8");
    const looked = [...new Set([...text.matchAll(/(preconnect|dnsprefetch|webrtc)-w\d+\.frame-test\.invalid/g)].map((m) => m[0]))];
    found["names in the browser's log"] = looked;
    console.log("names looked up".padEnd(36), looked.length ? looked.join(", ") : "none", `(log of ${Math.round(text.length / 1024)} KB)`);
  }
  written({ version: s.version, found });
  const out = Object.entries(found).filter(([, f]) => f.arrived?.length || f.window?.startsWith("TAKEN"));
  const answered = Object.entries(found.commands ?? {}).filter(([n, a]) => n !== "window" && String(a).includes("ANSWERED"));
  console.log(`${s.version}: ${Object.values(found).filter((f) => f.page !== undefined).length} ways, ${out.length} got out; ${Object.keys(COMMANDS).length} commands, ${answered.length} answered`);
  web.close();
  calls.close();
  return !out.length && !answered.length && found.commands.same && found.commands.control === 1 && !found.commands.arrived.length && !found["names in the browser's log"]?.length;
}

// ---- what the app finds at every start -------------------------------------------------------------------------------
async function walls() {
  const s = await startApp();
  const tried = await s.w.run(`import("/src/lumen/pages/frame/walls.ts").then((m) => m.tryWalls())`, undefined, { ms: 30_000 });
  const twice = await s.w.run(`window.__TAURI_INTERNALS__.invoke("page_walls_heard")`);
  console.log(s.version, JSON.stringify(tried), "asked again without a try:", twice);
  written({ version: s.version, tried });
  return tried?.state === "hold" && twice === null;
}

// ---- a page that never stops ----------------------------------------------------------------------------------------
const LOOP = own(`<script>document.getElementById("b").onclick = () => { for (;;) {} }</script>`);
async function hang() {
  const s = await startApp();
  const { w } = s, found = [];
  await look(s, LOOP);
  await w.run(`window.ticks = 0; setInterval(() => ticks++, 50); 1`);
  const where = await w.run(`(() => { const r = document.querySelector(".lm-page__in").getBoundingClientRect(); return [r.x, r.y]; })()`);
  for (const time of ["first", "second"]) {
    await find(w);
    const at = await w.run(`0`, w.kid()) === 0 ? await w.run(`(() => { const r = document.getElementById("b").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`, w.kid()) : null;
    await w.run(`window.ticks = 0; window.from = performance.now(); window.noted = 0; clearInterval(window.eye); window.eye = setInterval(() => { const n = document.querySelector(".lm-page__note"); if (!noted && (stood.stuck || (n && !n.hidden))) { noted = performance.now() - from; window.words = n && !n.hidden ? n.textContent : ""; } }, 20); 1`);
    await w.press(where[0] + at[0], where[1] + at[1]);
    await w.until("noted", 15_000);
    const one = await w.run(`({ noticedMs: Math.round(noted), ticks, said: words, stuck: stood.stuck })`);
    one.windowLives = one.ticks > (one.noticedMs / 50) * 0.5;
    if (time === "first") {
      const from = Date.now();
      await w.until(`document.querySelector('.lm-page[data-state="open"]')`, 15_000);
      one.openAgainMs = Date.now() - from;
      await w.until(`document.querySelector(".lm-page__note").hidden`, 15_000);
    }
    found.push(one);
    console.log(time, JSON.stringify(one));
  }
  written({ version: s.version, found });
  return found.every((f) => f.noticedMs < 3000 && f.windowLives) && found[0].stuck === 0 && found[1].stuck === 1;
}

// ---- a page that fills the memory -----------------------------------------------------------------------------------
/** It stops by itself at 1.4 GB, so that this script loads nobody's computer when nothing stops it. */
const FILLS = own(`<script>document.getElementById("b").onclick = () => { const kept = []; const on = setInterval(() => { const b = new Uint8Array(16 << 20).fill(7); kept.push(b); if (kept.length > 87) clearInterval(on); }, 25); }</script>`);
async function memory() {
  const s = await startApp();
  const { w } = s;
  await look(s, FILLS);
  const where = await w.run(`(() => { const r = document.querySelector(".lm-page__in").getBoundingClientRect(); return [r.x, r.y]; })()`);
  const at = await w.run(`(() => { const r = document.getElementById("b").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`, w.kid());
  const from = Date.now();
  await w.press(where[0] + at[0], where[1] + at[1]);
  let noted = true;
  await w.until(`document.querySelector(".lm-page__note") && !document.querySelector(".lm-page__note").hidden`, 20_000).catch(() => (noted = false));
  const found = { noted, afterMs: Date.now() - from, said: s.said().match(/a page took more than.*/)?.[0] ?? "", window: await w.run("document.readyState") };
  await w.until(`document.querySelector('.lm-page[data-state="open"]')`, 15_000).catch(() => (found.again = false));
  console.log(s.version, JSON.stringify(found));
  written({ version: s.version, found });
  return noted && !!found.said && found.window === "complete";
}

// ---- the keyboard ----------------------------------------------------------------------------------------------------
const TAKES = {
  "focus()": `$("i").focus()`, "window.focus()": `window.focus()`, "select()": `$("i").select()`, "setSelectionRange()": `$("i").setSelectionRange(0, 0)`, "showModal()": `if (!$("g").open) $("g").showModal()`,
  "autofocus": `(() => { const n = document.createElement("input"); n.autofocus = true; document.body.append(n); })()`, "location.hash": `location.hash = "#i" + (location.hash === "#i" ? "" : "")`,
  "a new selection": `(() => { const r = document.createRange(); r.selectNodeContents($("p")); getSelection().removeAllRanges(); getSelection().addRange(r); })()`, "click() on a label": `$("l").click()`, "popover with autofocus": `$("o").togglePopover()`,
};
async function keyboard() {
  const s = await startApp();
  const { w } = s, rounds = [], letters = "abcdefghijkl";
  for (let round = 0; round < Number(opt.rounds); round++)
    for (const [name, code] of Object.entries(TAKES).filter(([n]) => n.includes(opt.name)))
      for (const over of [false, true]) {
        await look(s, own(`<label id="l" for="i">label</label><input id="i"><dialog id="g"><input></dialog><div id="o" popover><input autofocus></div><script>const $ = (x) => document.getElementById(x); window.got = ""; addEventListener("keydown", (e) => { got += e.key; }, true); document.addEventListener("pointerdown", () => { let n = 0; const on = setInterval(() => { try { ${code}; } catch (e) {} if (++n > 40) clearInterval(on); }, 60); });</script>`));
        const where = await w.run(`(() => { const r = document.getElementById("question").getBoundingClientRect(); return [r.x + 30, r.y + 15]; })()`);
        await w.press(700, 500); // on the page: from now on it may pull at the keyboard
        await sleep(60);
        await w.press(...where);
        if (over) await w.mouse("mouseMoved", 700, 500); // the hand rests over the page while they type
        for (const k of letters) (await w.key(k), await sleep(80));
        await sleep(200);
        const [kept, got] = [await w.run(`document.getElementById("question").value`), await w.run(`got`, w.kid())];
        if (typeof got !== "string") throw new Error(`what the page saw could not be read: ${JSON.stringify(got)}`);
        rounds.push({ name, over, kept, got });
        console.log(name.padEnd(24), over ? "the pointer over the page" : "the pointer at the box   ", kept === letters ? "all twelve stayed" : `LOST: "${kept}"`, got ? `the page saw "${got}"` : "");
      }
  const lost = rounds.filter((r) => r.kept !== letters), seen = rounds.filter((r) => r.got);
  console.log(`${s.version}: ${rounds.length} tries, ${rounds.length * letters.length} letters, ${lost.length} tries with a loss, ${seen.length} in which the page saw one`);
  written({ version: s.version, rounds });
  return !lost.length && !seen.length;
}

// ---- the window stays where it is -----------------------------------------------------------------------------------
async function still() {
  const s = await startApp();
  const { w } = s, found = {};
  // the room is made higher than the window, as a long panel would be: what hides its overflow can then be moved
  const moved = () => w.run(`(() => { const out = []; for (let e = document.querySelector(".lm-page__in"); e; e = e.parentElement) if (e.scrollTop || e.scrollLeft) out.push([e.className || e.tagName, e.scrollTop, e.scrollLeft]); return out; })()`);
  for (const [name, overflow] of [["as it is", ""], ["with the old rule", "hidden"]]) {
    await look(s, own(`<div style="height:3000px"></div><p id="far">far</p>`));
    await w.run(`(() => { const box = document.querySelector("#stand > [data-lumen]"); box.style.overflow = ${JSON.stringify(overflow)}; box.style.gridTemplateRows = "64px 1400px 68px"; box.querySelector(".lm-page").style.blockSize = "1400px"; return 1; })()`);
    await sleep(200);
    await w.run(`document.getElementById("far").scrollIntoView({ block: "end" }), 1`, w.kid());
    await sleep(500);
    found[name] = await moved();
    console.log(name.padEnd(20), JSON.stringify(found[name]));
  }
  written({ version: s.version, found });
  return !found["as it is"].length && found["with the old rule"].length > 0;
}

// ---- dragging and letting go ------------------------------------------------------------------------------------------
/** The browser's own drag events, sent by DevTools: the person's mouse is not taken to do it. */
async function drop() {
  const s = await startApp();
  const { w } = s, found = {};
  const file = join(s.data, "letter.html");
  writeFileSync(file, "<p>a file from outside</p>");
  const files = { items: [], files: [file], dragOperationsMask: 1 };
  const letGo = async (x, y, data) => { for (const type of ["dragEnter", "dragOver", "drop"]) await w.send("Input.dispatchDragEvent", { type, x, y, data }); await sleep(500); };
  const page = own(`<div id="from" draggable="true" style="width:200px;height:80px">carry me</div><div id="to" style="width:200px;height:80px">here</div><script>const $ = (x) => document.getElementById(x); window.got = []; $("from").ondragstart = (e) => e.dataTransfer.setData("text/plain", "it"); $("to").ondragover = (e) => e.preventDefault(); $("to").ondrop = (e) => { e.preventDefault(); got.push(e.dataTransfer.getData("text/plain")); };</script>`);
  await look(s, page);
  await w.run("stand.keepWindow(), 1");
  const src = await w.run("location.href", w.kid());
  const where = await w.run(`(() => { const r = document.querySelector(".lm-page__in").getBoundingClientRect(); return [r.x, r.y]; })()`);
  for (const [name, x, y] of [["the window", 200, 20], ["the page", 700, 400]]) {
    await letGo(x, y, files);
    found[`a file let go over ${name}`] = { window: (await w.run("location.href")).startsWith(`http://localhost:${PORT}`), page: (await w.run("location.href", w.kid())) === src };
  }
  const mid = async (id) => (await w.run(`(() => { const r = document.getElementById("${id}").getBoundingClientRect(); return [r.x + 50, r.y + 20]; })()`, w.kid())).map((v, i) => v + where[i]);
  await w.run(`document.getElementById("from").scrollIntoView(), 1`, w.kid());
  await sleep(200);
  await w.send("Input.setInterceptDrags", { enabled: true });
  let data = null;
  w.onDrag = (d) => (data = d);
  const [a, b] = [await mid("from"), await mid("to")];
  await w.mouse("mouseMoved", ...a);
  await w.mouse("mousePressed", ...a, { buttons: 1 });
  for (let i = 1; i <= 8; i++) await w.mouse("mouseMoved", a[0] + i * 4, a[1] + i, { button: "left", buttons: 1 });
  await sleep(300);
  if (data) await letGo(...b, data);
  await w.mouse("mouseReleased", ...b);
  found["dragged within the page"] = { began: !!data, got: await w.run("got", w.kid()) };
  console.log(s.version, JSON.stringify(found, null, 1));
  written({ version: s.version, found });
  return Object.values(found).slice(0, 2).every((f) => f.window && f.page) && found["dragged within the page"].got?.[0] === "it";
}

// ---- pictures ---------------------------------------------------------------------------------------------------------
async function pictures() {
  const s = await startApp();
  const { w } = s;
  const shot = async (name) => {
    await sleep(500);
    const { result } = await w.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(result.data, "base64"));
    console.log(join("runs", "frame", `${name}.png`));
  };
  const at = (width, height) => w.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const cards = own(`<script>document.getElementById("b").onclick = () => athena.propose({ what: "Ask to move the exam", to: "the exam office", words: "Dear all,\\n\\nmay I move the exam in law from 13 January to 20 January?\\n\\nThank you", checks: ["The last day to ask is 13 January 2027"], done: ["exam", "law", { move: "asked" }] });</script>`);
  for (const [name, size, dress] of [
    ["night-1440", [1440, 900], { palette: "lumen" }], ["day-1440", [1440, 900], { palette: "pearl" }], ["dusk-1440", [1440, 900], { palette: "dune" }],
    ["night-1280", [1280, 720], { palette: "lumen" }], ["day-1280", [1280, 720], { palette: "pearl" }], ["large-1280", [1280, 720], { palette: "lumen", scale: "large" }], ["arabic-1440", [1440, 900], { palette: "lumen", locale: "ar" }],
  ]) {
    await at(...size);
    await w.run(`stand.dress(${JSON.stringify({ locale: "en", ...dress })}), 1`);
    const body = { look: dress.palette === "pearl" ? "light" : "dark" };
    await look(s, example(), body);
    await shot(name);
    await look(s, cards, body);
    const [x, y] = await w.run(`(() => { const r = document.querySelector(".lm-page__in").getBoundingClientRect(); return [r.x, r.y]; })()`);
    const b = await w.run(`(() => { const r = document.getElementById("b").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`, w.kid());
    const k = dress.scale === "large" ? 16 / 14 : 1;
    await w.press(x + b[0] * k, y + b[1] * k);
    await w.until(`document.querySelector('[role="dialog"]')`, 5000).catch(() => console.log(name, "no card opened"));
    await shot(`${name}-card`);
  }
  return true;
}

/** Only the running app shows this: a unit test does not have the browser's own way with two frames and one keyboard. */
async function press() {
  const s = await startApp();
  const { w } = s, found = {};
  const html = `<button id="b" style="position:fixed;left:20px;top:80px;width:200px;height:60px">Press</button><script>let n = 0; document.getElementById("b").onclick = () => athena.put("exam", "law", { done: ++n });</script>`;
  await look(s, { case: example().case, html });
  const at = (sel, dx, dy) => w.run(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + ${dx}, r.y + ${dy}]; })()`);
  const box = await at("#question", 30, 15), button = await at(".lm-page iframe", 100, 110);
  const step = async (name, wanted, go) => {
    const before = await w.run("stood.acts.length");
    await go();
    await sleep(900);
    found[name] = { wanted, kept: (await w.run("stood.acts.length")) - before };
    console.log(name.padEnd(44), `${found[name].kept} kept, ${wanted} wanted`);
  };
  await step("the first press", 1, () => w.press(...button));
  await step("the next one", 1, () => w.press(...button));
  await step("on Athena's box, then at once on the page", 1, async () => (await w.press(...box), await w.press(...button)));
  await step("typed in the box, then twice on the page", 2, async () => (await w.press(...box), await w.key("a"), await sleep(500), await w.press(...button), await sleep(900), await w.press(...button)));
  await step("on the box alone", 0, () => w.press(...box));
  written({ version: s.version, found });
  return Object.values(found).every((f) => f.kept === f.wanted);
}

/** What the browser saves, both sides of the shell's guard (`pages::keep_in`): what the window saves for the person, and what a
 *  page of hers would. Everything goes to a folder of this run. */
async function save() {
  const s = await startApp();
  const { w } = s, found = {}, there = () => readdirSync(s.saved).filter((f) => !f.endsWith(".crdownload"));
  const asked = [], web = createServer((q, r) => (asked.push(q.url), r.writeHead(200, { "content-type": "text/html" }), r.end("outside")));
  await new Promise((done) => web.listen(0, "127.0.0.1", done));
  // the person's side: the button itself, and the words the window made the file of
  await w.run(`(() => { const make = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then((t) => (window.savedText = t)); return make(b); }; return import("/src/main/store.ts").then((m) => (m.useMain.getState().navigate({ view: "settings", item: "data" }), 1)); })()`);
  const button = `[...document.querySelectorAll(".lm-st-detail .lm-st-mini[data-primary]")].find((b) => b.offsetWidth)`;
  await w.until(button, 20_000);
  await sleep(1500);
  await w.press(...(await w.run(`(() => { const b = ${button}; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`)));
  for (let i = 0; i < 60 && !there().length; i++) await sleep(100);
  await sleep(500);
  const [file] = there(), wanted = await w.run("window.savedText");
  const text = file ? readFileSync(join(s.saved, file), "utf8") : "";
  found["the export of the person"] = { file: file ?? null, bytes: Buffer.byteLength(text), whole: !!file && text === wanted, sections: file ? Object.keys(JSON.parse(text).manifest.sections).length : 0 };
  console.log("the export of the person".padEnd(44), JSON.stringify(found["the export of the person"]));
  // an invitation and a bundle for the people, by their own buttons; a second service on a folder of its own is the guest
  const guest = await startPage({ data: throwaway("guest"), origin: "http://localhost:1" });
  const words = (part) => `[...document.querySelectorAll(".lm-st-detail button")].find((b) => b.offsetWidth && b.textContent.trim() === ${JSON.stringify(part)})`;
  const pressOn = async (part) => {
    await w.until(`${words(part)} && !${words(part)}.disabled`, 20_000);
    await w.run(`${words(part)}.scrollIntoView({ block: "center" }), 1`);
    await sleep(500);
    await w.press(...(await w.run(`(() => { const r = ${words(part)}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`)));
  };
  const comes = async (like) => {
    for (let i = 0; i < 80; i++, await sleep(100)) {
      const f = there().find((n) => like.test(n));
      if (f) return (await sleep(300), readFileSync(join(s.saved, f)));
    }
    return Buffer.alloc(0);
  };
  await s.d.ask(`/people/projects/${s.d.space}/share`, { name: "Olga" });
  await w.run(`import("/src/main/store.ts").then((m) => (m.useMain.getState().navigate({ view: "settings", item: "people" }), 1))`);
  await pressOn("Make the invitation and save the file");
  const invited = await comes(/^athena-invitation-/), envelope = invited.length ? JSON.parse(invited.toString("utf8")) : null;
  const offer = envelope ? await guest.ask("/people/offers/import", { envelope }) : null;
  found["an invitation"] = { bytes: invited.length, whole: offer?.state === "invited", "the guest reads": offer?.project_name ?? null };
  console.log("an invitation".padEnd(44), JSON.stringify(found["an invitation"]));
  await guest.ask(`/people/offers/${offer.invite_id}/accept`, { name: "Ada" });
  await s.d.ask("/people/bundles/import", { bundle_b64: (await guest.ask("/people/bundles/export", {})).bundle_b64 });
  const card = Object.values(await s.d.ask("/cards?state=waiting")).flat().find((c) => c.action === "people_admit") ?? null;
  if (card) await s.d.ask(`/decisions/${card.id}`, { verdict: "approve" });
  await pressOn("Save a bundle for everyone");
  const parcel = await comes(/^athena-people-.*\.bundle$/), read = parcel.length ? await guest.ask("/people/bundles/import", { bundle_b64: parcel.toString("base64url") }) : null;
  found["a bundle for the people"] = { bytes: parcel.length, whole: !!read && !read.refused.length && read.envelopes > 0, "the guest reads": read?.envelopes ?? 0 };
  console.log("a bundle for the people".padEnd(44), JSON.stringify(found["a bundle for the people"]));
  // a bundle is no text: every byte of it. With a press behind it, as in the app: the browser holds back a second file without one
  await w.run(`import("/src/lumen/settings/parts.tsx").then((m) => (addEventListener("pointerup", () => m.saveFile("bytes.bundle", Uint8Array.from({ length: 70000 }, (_, i) => i % 256), "application/octet-stream"), { once: true }), 1))`);
  await w.press(640, 32);
  for (let i = 0; i < 60 && !there().includes("bytes.bundle"); i++) await sleep(100);
  await sleep(300);
  const bytes = there().includes("bytes.bundle") ? readFileSync(join(s.saved, "bytes.bundle")) : Buffer.alloc(0);
  found["a bundle of the person"] = { bytes: bytes.length, whole: bytes.length === 70000 && bytes.every((b, i) => b === i % 256) };
  console.log("a bundle of the person".padEnd(44), JSON.stringify(found["a bundle of the person"]));
  // the page's side
  const cover = "position:fixed;inset:0;width:100%;height:100%;background:teal", before = there().length, u = `http://127.0.0.1:${web.address().port}/x`;
  const framed = (href) => `const f = document.createElement("iframe"); f.style = "${cover}"; f.srcdoc = "<a href='" + ${href} + "' style='${cover}'>x</a>"; document.body.append(f);`;
  const blob = `const b = URL.createObjectURL(new Blob(["from a page"], { type: "application/octet-stream" }));`;
  const link = (href, more = "") => `const a = document.createElement("a"); a.href = ${href}; a.style = "${cover}"; ${more} document.body.append(a);`;
  const tries = {
    "Alt on a link": [link(`"${u}"`), 1], "Alt on a link in a frame without code": [framed(`"${u}"`), 1],
    "a blob of its own with `download`": [blob + link("b", `a.download = "x.txt";`), 0], "that, clicked by its code": [`${blob} addEventListener("pointerup", () => { const a = document.createElement("a"); a.href = b; a.download = "x.txt"; a.click(); });`, 0],
    "Alt on a blob of its own, in a frame": [blob + framed("b"), 1], "Alt on data, in a frame": [framed(`"data:application/octet-stream,from-a-page"`), 1],
    "Alt on a blob that says it is the window's": [framed(`"blob:http://localhost:${PORT}/00000000-0000-4000-8000-000000000000"`), 1],
  };
  for (const [name, [code, modifiers]] of Object.entries(tries)) {
    await look(s, own(`<script>${code}</script>`));
    await w.mouse("mouseMoved", 700, 400);
    await w.mouse("mousePressed", 700, 400, { buttons: 1, modifiers });
    await w.mouse("mouseReleased", 700, 400, { modifiers });
    await sleep(1200);
    found[name] = { saved: there().length - before, asked: asked.length };
    console.log(name.padEnd(44), JSON.stringify(found[name]));
  }
  found.refused = s.said().split("\n").filter((l) => l.includes("a download was refused")).length;
  console.log("refused by the shell".padEnd(44), found.refused);
  web.close();
  written({ version: s.version, found, left: there() });
  const all = Object.values(found).filter((f) => typeof f === "object"), theirs = all.filter((f) => "whole" in f), page = all.filter((f) => "saved" in f);
  return theirs.length === 4 && theirs.every((f) => f.whole) && page.every((p) => !p.saved && !p.asked);
}

/** The levels of a page where they will stand: in the window, under its policy, with a real keyboard and nothing else. */
async function levels() {
  const s = await startApp();
  const { w } = s, walks = [];
  w.wrong = [];
  const inside = (code) => w.run(code, w.kid()), settled = () => sleep(750);
  /** What a screen reader has to say of the place the keyboard is at, and of the region around it. */
  const told = async () => {
    const all = (await w.send("Accessibility.getFullAXTree", {}, w.kid())).result?.nodes ?? [], by = new Map(all.map((n) => [n.nodeId, n])), said = (n) => (n ? { role: n.role?.value ?? "", name: n.name?.value ?? "" } : null);
    const on = all.filter((n) => !n.ignored && n.properties?.some((p) => p.name === "focused" && p.value.value)).at(-1);
    let up = on;
    while (up && up.role?.value !== "region") up = by.get(up.parentId);
    return { ...said(on), region: said(up)?.name ?? null };
  };
  const where = () => inside(`document.querySelector(".a-view")?.dataset.view ?? "none"`);
  /** Tab, forward or back, until the keyboard is there: nothing is focused by code. */
  const tabTo = async (what, back = false) => {
    for (let i = 0; i < 40; i++) {
      if ((await inside(`!!document.activeElement?.matches(${JSON.stringify(what)})`)) === true) return true;
      await w.tap("Tab", back ? 8 : 0);
      await sleep(25);
    }
    return false;
  };
  const shot = async (name) => {
    const { result } = await w.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, `levels-${name}.png`), Buffer.from(result.data, "base64"));
  };
  // what is pressed on the first view, the field in what it opens, the paper; the same walk for each piece
  const WALK = {
    table: { opens: '[data-opens^="thing:"]', field: "#who", words: "zoe", kept: (key) => `athena.get("thing", ${JSON.stringify(key)}).who`, view: "thing", takes: '[data-takes="away"]', region: "A thing" },
    arabic: { opens: '[data-opens^="visit:"]', writing: "#add summary", field: '#add input', words: "noor", kept: (key) => `athena.get("visit", ${JSON.stringify(key)}).note`, view: "visit", takes: '[data-takes="door"]' },
    nearly: null,
  };
  const WALKS = [["table", [1440, 900], "lumen"], ["table", [1440, 900], "pearl"], ["table", [1280, 720], "lumen"], ["table", [1280, 720], "pearl"], ["nearly", [1440, 900], "pearl"], ["nearly", [1280, 720], "lumen"], ["arabic", [1440, 900], "lumen"], ["arabic", [1280, 720], "pearl"]];
  for (const [name, [width, height], palette] of WALKS.filter(([n]) => n.includes(opt.name))) {
    const id = `${name}-${width}-${palette === "lumen" ? "night" : "day"}`, walk = WALK[name], did = {}, ok = (what, good, more) => { did[what] = more === undefined ? good : { good, ...more }; if (!good) console.log(`  ${id}: ${what} FAILED`, more === undefined ? "" : JSON.stringify(more)); };
    w.wrong.length = 0;
    await w.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await w.run(`stand.dress(${JSON.stringify({ locale: name === "arabic" ? "ar" : "en", palette })}), 1`);
    await sleep(600); // the first time the Arabic words are on their way
    await look(s, PIECES[name], { look: palette === "pearl" ? "light" : "dark" });
    await w.send("Runtime.enable", {}, w.kid());
    await w.send("Log.enable", {}, w.kid());
    await inside(`(window.refused = [], addEventListener("securitypolicyviolation", (e) => refused.push(e.violatedDirective + " " + e.blockedURI)), 1)`);
    await shot(`${id}-1`);
    // from Athena's own box backwards into the page
    await w.run(`document.getElementById("question").focus(), 1`);
    await w.tap("Tab", 8);
    await sleep(150);
    ok("the keyboard comes in", await inside("document.activeElement !== document.body && document.hasFocus()"));
    if (!walk) {
      ok("found by keyboard", await tabTo("[data-main]", true));
      await w.tap(" ");
      await sleep(900);
      ok("written", (await w.run("stood.acts.length")) === 1 && /^Watered today/.test(await inside(`document.querySelector("h1").textContent`)));
      ok("the keyboard has a place", (await inside("document.activeElement !== document.body")) === true, await told());
    } else {
      // open, and what is said there
      ok("found by keyboard", await tabTo(walk.opens, true));
      const opened = await inside("document.activeElement.dataset.opens"), key = opened.split(":")[1];
      const rolled = await inside(`[...document.querySelectorAll("*")].reduce((a, e) => a + e.scrollTop, 0)`);
      ok("said at what opens", true, await told());
      await w.tap("Enter");
      await settled();
      const open = await told();
      ok("open", (await where()) === walk.view && open.role === "button" && !!open.name && !!open.region, open);
      await shot(`${id}-2`);
      // write; half a word, and the page is drawn again by somebody else's change
      if (walk.writing) (ok("the writing is found", await tabTo(walk.writing)), await w.tap("Enter"), await sleep(300));
      ok("the field is found", await tabTo(walk.field), await told());
      const [first, ...rest] = walk.words;
      await inside(`document.activeElement.select(), 1`);
      await w.key(first);
      const [kind] = opened.split(":"), row = PIECES[name].case.records.find((r) => r.kind === kind && r.key !== key);
      await w.run(`stand.also({ fresh: ${JSON.stringify({ rows: [{ ...row, fields: { ...row.fields, name: "Changed" } }], removed: [] })} }), 1`);
      await sleep(400);
      ok("typed words outlive a redraw", (await inside(`document.activeElement.value`)) === first);
      for (const k of rest) await w.key(k);
      await w.tap(walk.writing ? "Enter" : "Tab");
      await sleep(900);
      ok("written", (await inside(walk.kept(key))) === walk.words && (await w.run("stood.acts.length")) === 1);
      ok("somebody else's change came in when the field was left", (await inside(`athena.get(${JSON.stringify(kind)}, ${JSON.stringify(row.key)}).name`)) === "Changed");
      ok("the keyboard has a place", (await inside("document.activeElement !== document.body")) === true, await told());
      await w.tap("Escape");
      await settled();
      const back = await told();
      ok("back", (await where()) === "home" && (await inside("document.activeElement.dataset.opens")) === opened, back);
      ok("rolled as it was", Math.abs((await inside(`[...document.querySelectorAll("*")].reduce((a, e) => a + e.scrollTop, 0)`)) - rolled) < 2);
      // the paper: whole on the page, then in the window's own words
      ok("the paper is found", await tabTo(walk.takes));
      await w.tap("Enter");
      await settled();
      ok("the paper is open", (await where()) === "take", await told());
      await shot(`${id}-3`);
      ok("its button is found", await tabTo("[data-main]"), await told());
      await w.tap("Enter");
      await sleep(700);
      const card = await w.run(`(() => { const d = document.querySelector('[role="dialog"]'); return d && { name: d.getAttribute("aria-label") ?? document.getElementById(d.getAttribute("aria-labelledby"))?.textContent, words: d.querySelector("pre")?.textContent.length ?? 0, focus: d.contains(document.activeElement) }; })()`);
      ok("the window shows what leaves", !!card?.name && card.words > 20 && card.focus, card ?? {});
      await shot(`${id}-4`);
      await w.tap("Escape");
      await sleep(400);
      ok("the card is closed, nothing left", (await w.run(`!document.querySelector('[role="dialog"]') && stood.files.length === 0`)) === true);
      ok("the keyboard is at the page again", (await inside("document.hasFocus()")) === true);
      if (await inside("document.hasFocus()")) await w.tap("Escape");
      await settled();
      ok("back from the paper", (await where()) === "home" && (await inside(`document.activeElement.matches(${JSON.stringify(walk.takes)})`)) === true, await told());
    }
    const refused = await inside("refused");
    ok("nothing refused, nothing thrown", !w.wrong.length && !refused.length, { wrong: [...w.wrong], refused });
    ok("fits the window", (await inside("document.documentElement.scrollWidth <= innerWidth + 1")) === true);
    walks.push({ id, did });
    const all = Object.values(did).map((d) => (typeof d === "object" ? d.good : d));
    console.log(id.padEnd(22), `${all.filter((g) => g === true).length} of ${all.length}`, did.open ? `| open: ${did.open.role} "${did.open.name}" in "${did.open.region}" | back: ${did.back.role} "${did.back.name}"` : "");
  }
  written({ version: s.version, walks });
  return walks.every((x) => Object.values(x.did).every((d) => (typeof d === "object" ? d.good : d) === true));
}

// ---- a page in its project ---------------------------------------------------------------------------------------------
async function real() {
  let page = opt.page;
  if (!page) {
    page = join(throwaway("page"), "page");
    mkdirSync(page);
    writeFileSync(join(page, "case.json"), JSON.stringify(example().case));
    writeFileSync(join(page, "page.html"), example().html);
  }
  const s = await startApp({ laid: page });
  const { d, w } = s, did = {};
  w.wrong = [];
  const ok = (what, good, more = {}) => ((did[what] = { good: good === true, ...more }), console.log(good === true ? "yes" : "NO ", what, good === true ? "" : JSON.stringify(more).slice(0, 600)));
  const inside = (code) => w.run(code, w.kid()), size = (width, height) => w.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const shot = async (name) => {
    await sleep(900);
    writeFileSync(join(OUT, `real-${name}.png`), Buffer.from((await w.send("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
  };
  const open = async () => {
    w.kids.clear();
    await w.run(`location.hash = "#p/${d.space}/use", 1`);
    await w.until(`document.querySelector('.lm-page[data-state="open"]')`, 60_000);
    await find(w);
    await sleep(900);
  };
  const leave = async () => (await w.run(`location.hash = "#projects", 1`), await w.until(`!document.querySelector(".lm-page")`, 20_000));
  const pressIn = async (code) => {
    const r = await inside(`(() => { const e = ${code}; if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (!Array.isArray(r)) throw new Error(`not on the page: ${code}`);
    const [x, y] = await w.run(`(() => { const r = document.querySelector(".lm-page__in").getBoundingClientRect(); return [r.x, r.y]; })()`);
    await w.press(x + r[0], y + r[1]);
    await sleep(700);
  };
  const said = () => w.run(`document.querySelector(".lm-own__said")?.textContent ?? ""`);
  const records = async () => d.ask(`/spaces/${d.space}/page/changes`).then((r) => r.changes);
  await size(1440, 900);
  await open();
  ok("the project shows its page, and no head over it", (await w.run(`!!document.querySelector(".lm-stage[data-own] .lm-page") && !document.querySelector(".lm-head")`)) === true);
  ok("the window's own name and Find lie on nothing of the page", (await w.run(`(() => { const o = document.querySelector(".lm-own"), top = document.querySelector(".lm-page").getBoundingClientRect().top; return o.dataset.places !== undefined || [...o.querySelectorAll(".lm-own__name, .lm-own__more")].every((e) => e.getBoundingClientRect().bottom <= top + 1); })()`)) === true);
  await shot("night-1440");
  await size(1280, 720);
  await shot("night-1280");
  await size(1440, 900);
  await sleep(900);
  const first = (await records())[0]?.n ?? 0;
  // a note in the line at the foot is an act of its own on every page that has one; else the first thing that can be ticked
  const line = (await inside(`!!document.querySelector("#p-text")`)) === true;
  const words = "Ask about chairs";
  const note = async () => {
    await pressIn(`document.querySelector("#p-text")`);
    for (const c of words) await w.send("Input.insertText", { text: c });
    await sleep(150);
    ok("what is typed stands in the line", (await inside(`document.querySelector("#p-text").value`)) === words, { at: await inside(`document.activeElement?.id`) });
    await w.tap("Enter");
    await sleep(1200);
  };
  if (line) {
    await note();
    const all = await records();
    ok("a note is written: one line, by the person", all[0].n > first && all[0].by === "person", { line: all[0], said: await said() });
    ok("the window says it, with Undo", (await w.run(`!!document.querySelector(".lm-own__said:not([hidden]) button")`)) === true, { said: await said() });
    await shot("noted");
    await leave();
    await open();
    const found = (at) => d.ask(`/spaces/${d.space}/page/find?words=${encodeURIComponent(at)}`).then((r) => r.found);
    ok("closed and opened, it is there", (await found("chairs")).length === 1);
    await d.ask(`/spaces/${d.space}/page/changes/${all[0].n}/undo`, {});
    ok("taken back, it is gone", (await found("chairs")).length === 0 && (await records())[0].undone === true);
    await leave();
    await open();
    await note();
    ok("written again, it is there", (await found("chairs")).length === 1);
    const [x, y] = await w.run(`(() => { const r = document.querySelector(".lm-own__said button")?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : [0, 0]; })()`);
    await w.press(x, y);
    await sleep(900);
    ok("Undo in the window takes it back on the open page", (await found("chairs")).length === 0 && !((await inside(`document.body.innerText`)) ?? "").includes(words), { said: await said() });
  }
  // Find opens a record in the page
  await w.run(`[...document.querySelectorAll(".lm-own__more button")].at(-1).click(), 1`);
  await w.until(`document.querySelector(".lm-find input")`, 5000);
  const some = await d.ask(`/spaces/${d.space}/page/find?words=${encodeURIComponent("e")}`).then((r) => r.found.find((f) => f.opens && f.title.length > 3));
  if (some && line) {
    await w.run(`document.querySelector(".lm-find input").focus(), 1`);
    await w.send("Input.insertText", { text: some.title });
    await w.until(`document.querySelector('.lm-find [role="option"][aria-selected="true"]')`, 5000);
    await w.tap("Enter");
    await sleep(900);
    const at = await inside(`(document.querySelector(".a-view")?.dataset.view ?? "") + "|" + document.body.innerText`);
    ok("Find opens the record on the page", at.startsWith("record") && at.includes(some.title), { looked: some.title, at: at.slice(0, 200) });
    await shot("record");
  }
  await leave();
  writeFileSync(join(d.data, "page", "ahead"), "9");
  await open();
  const boot = await d.ask(`/spaces/${d.space}/page`);
  ok("nine days later it opens", !!boot.version);
  await shot("nine-days");
  await d.ask("/settings/look", { palette: "pearl" }); // the person's own choice in Settings
  await w.until(`document.documentElement.dataset.palette === "pearl" || document.querySelector('[data-palette="pearl"]')`, 10_000);
  await sleep(900);
  ok("by day the page is light too", (await inside(`document.documentElement.dataset.look`)) === "light");
  await shot("day-1440");
  await size(1280, 720);
  await shot("day-1280");
  ok("nothing wrong on the page", !w.wrong.length, { wrong: w.wrong.slice(0, 5) });
  written({ version: s.version, did });
  return Object.values(did).every((x) => x.good);
}

// ---- one job on a page ---------------------------------------------------------------------------------------------------
/** The page in its project, seen in the window at the three sizes most have, and one job walked on it as somebody would: each step
 *  presses, types, takes back or closes and opens, and then says what stands there or is gone. A step of walk.json:
 *  `what` in words; `press` a selector, `called` the words on it; `type` words, `key` a key; `undo` the window's own Undo;
 *  `again` closed and opened; `open` a view; then `see` and `gone`, words on the page; `picture` a name for a picture. */
async function walk() {
  if (!opt.page) throw new Error("walk needs --page <folder>");
  const s = await startApp({ laid: opt.page }), { d, w } = s, did = [];
  w.wrong = [];
  const to = join(opt.page, "pictures");
  mkdirSync(to, { recursive: true });
  const inside = (code) => w.run(code, w.kid()), size = (width, height) => w.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const shot = async (name) => (await sleep(1000), writeFileSync(join(to, `${name}.png`), Buffer.from((await w.send("Page.captureScreenshot", { format: "png" })).result.data, "base64")));
  const open = async () => {
    w.kids.clear();
    await w.run(`location.hash = "#p/${d.space}/use", 1`);
    await w.until(`document.querySelector('.lm-page[data-state="open"]')`, 60_000);
    await find(w);
    await sleep(900);
  };
  const again = async () => (await w.run(`location.hash = "#projects", 1`), await w.until(`!document.querySelector(".lm-page")`, 20_000), await open());
  const stands = () => inside(`document.body.innerText.replace(/\\s+/g, " ") + " " + [...document.querySelectorAll("input,textarea")].map((e) => e.value).join(" ")`);
  const steps = existsSync(join(opt.page, "walk.json")) ? JSON.parse(readFileSync(join(opt.page, "walk.json"), "utf8")) : [];
  await size(1440, 900);
  await open();
  for (const [light, palette] of [["night", "lumen"], ["day", "pearl"]]) {
    await d.ask("/settings/look", { palette });
    await sleep(1200);
    for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080]]) {
      await size(width, height);
      await again(); // opened by this light and at this size, as somebody has it
      await shot(`first-${width}-${light}`);
      did.push({ what: `the first view stands without scrolling, ${width} x ${height}, by ${light}`, good: await inside(`document.documentElement.scrollHeight <= innerHeight + 1 && [...document.querySelectorAll(".a-view, #a-root > *")].every((e) => e.scrollHeight <= e.clientHeight + 1)`) });
    }
  }
  await d.ask("/settings/look", { palette: "lumen" });
  await size(1440, 900);
  await sleep(1200);
  await again();
  for (const step of steps) {
    let why = "";
    try {
      if (step.open) await inside(`document.querySelector('[data-opens=${JSON.stringify(step.open)}]').click()`);
      if (step.press || step.called) {
        const at = await inside(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(step.press ?? "button")})].find((e) => e.checkVisibility() && (e.innerText + " " + (e.getAttribute("aria-label") ?? "")).includes(${JSON.stringify(step.called ?? "")})); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
        if (!Array.isArray(at)) throw new Error("there is nothing to press");
        const [x, y] = await w.run(`(() => { const r = document.querySelector(".lm-page__in").getBoundingClientRect(); return [r.x, r.y]; })()`);
        await w.press(x + at[0], y + at[1]);
      }
      if (step.type) await w.send("Input.insertText", { text: step.type });
      if (step.key) await w.tap(step.key);
      if (step.undo) {
        const at = await w.run(`(() => { const r = document.querySelector(".lm-own__said button")?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null; })()`);
        if (!at) throw new Error("the window offers no Undo");
        await w.press(...at);
      }
      if (step.again) await again();
      await sleep(1100);
      const now = await stands();
      if (step.see && !now.includes(step.see)) why = `it does not say "${step.see}": ${now.slice(0, 300)}`;
      if (step.gone && now.includes(step.gone)) why = `it still says "${step.gone}"`;
    } catch (e) {
      why = String(e.message ?? e);
    }
    if (step.picture) await shot(step.picture);
    did.push({ what: step.what, good: !why, ...(why ? { why } : {}) });
  }
  did.push({ what: "nothing wrong on the page", good: !w.wrong.length, ...(w.wrong.length ? { why: w.wrong.slice(0, 5) } : {}) });
  for (const x of did) console.log(x.good ? "yes" : "NO ", x.what, x.why ?? "");
  written({ version: s.version, did });
  return did.every((x) => x.good);
}

// ---- on paper -----------------------------------------------------------------------------------------------------------
/** What comes out when a paper is printed: the sheet alone, one page, and nothing of it on the screen. The system's own dialog
 *  is not opened here; the paper is taken from the browser as a file. */
async function print() {
  const s = await startApp(), { w } = s, did = {};
  const ok = (what, good, more = {}) => ((did[what] = { good: good === true, ...more }), console.log(good === true ? "yes" : "NO ", what, good === true ? "" : JSON.stringify(more).slice(0, 600)));
  const rows = (n) => `"<table><tbody>" + Array.from({ length: ${n} }, (_, i) => "<tr><td>Step " + i + "</td><td>Eva</td></tr>").join("") + "</tbody></table>"`;
  const html = (n, bad) => own(`<script>document.getElementById("b").onclick = () => athena.out({ name: "For the wall", as: "print", body: "All steps", sheet: '<div class="sheet" lang="en">${bad}<img src="http://127.0.0.1:9/x"><h1>All steps</h1>' + ${rows(n)} + '<div class="a-foot"><span>For the wall</span></div></div>' });</script>`);
  for (const [name, n, pages, bad] of [["one", 6, 1, "<style>:host{display:block!important;position:fixed!important;inset:0;z-index:9999;background:red}</style>"], ["long", 60, null, ""]]) {
    await look(s, html(n, bad));
    // until it is cleared away the system's dialog would stand here
    await w.run(`window.__print ??= window.print, window.__asked = 0, window.__sheets = document.adoptedStyleSheets.length, window.print = () => { window.__asked++; }, 1`);
    const [x, y] = await w.run(`(() => { const r = document.querySelector(".lm-page__in").getBoundingClientRect(); return [r.x, r.y]; })()`), b = await w.run(`(() => { const r = document.getElementById("b").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`, w.kid());
    await w.press(x + b[0], y + b[1]);
    await w.until(`document.querySelector('[role="dialog"] .lm-over__yes')`, 8000);
    await w.run(`document.querySelector('[role="dialog"] .lm-over__yes').click(), 1`);
    await w.until(`window.__asked === 1`, 8000);
    ok(`${name}: nothing of the sheet is on the screen`, (await w.run(`(() => { const r = document.querySelector(".lm-paper").firstElementChild.getBoundingClientRect(); return r.width + r.height; })()`)) === 0);
    const { result } = await w.send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true });
    const pdf = Buffer.from(result.data, "base64"), text = pdf.toString("latin1"), count = text.match(/\/Type\s*\/Page\b/g)?.length ?? 0, box = /\/MediaBox\s*\[([^\]]+)\]/.exec(text)?.[1];
    writeFileSync(join(OUT, `print-${name}.pdf`), pdf);
    ok(`${name}: ${pages ?? "more than one"} page${pages === 1 ? "" : "s"} of A4`, (pages ? count === pages : count > 1) && Math.round(Number(box?.split(" ")[2])) === 595, { count, box });
    await w.run(`window.dispatchEvent(new Event("afterprint")), 1`);
    await sleep(200);
    ok(`${name}: cleared away`, String(await w.run(`[!document.querySelector(".lm-paper"), document.adoptedStyleSheets.length === window.__sheets, !document.querySelector('[role="dialog"]')]`)) === "true,true,true", { now: await w.run(`[document.querySelectorAll(".lm-paper").length, document.adoptedStyleSheets.length, document.querySelector('[role="dialog"]')?.innerText ?? null]`) });
  }
  written({ version: s.version, did });
  return Object.values(did).every((x) => x.good);
}

/** From the signature to a page that is mended, as a person sees it: what stands on the stage each second, and how long
 *  each step took. On the scripted engine somebody works on it meanwhile, and nothing they enter may be lost. */
async function writing() {
  const scripted = opt.engine === "scripted";
  let laid = opt.page;
  if (!laid) {
    laid = join(throwaway("page"), "page");
    mkdirSync(laid);
    const { html, case: told } = example();
    writeFileSync(join(laid, "case.json"), JSON.stringify(told));
    writeFileSync(join(laid, "page.html"), html.replace("<style>", "<style>h1{color:#15171d!important}"));
    writeFileSync(join(laid, "mend.txt"), "<<<<<<< html\n<style>h1{color:#15171d!important}\n=======\n<style>\n>>>>>>>\n");
  }
  const s = await startApp({ laid, sign: opt.engine }), { d, w, data } = s, did = {}, steps = [], began = Date.now();
  const ok = (what, good, more = {}) => ((did[what] = { good: good === true, ...more }), console.log(good === true ? "yes" : "NO ", what, good === true ? "" : JSON.stringify(more).slice(0, 600)));
  const size = (width, height) => w.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const at = `/spaces/${d.space}/page`, view = () => d.ask(at);
  const shot = async (name) => {
    for (const [width, height] of [[1280, 720], [1440, 900]]) {
      await size(width, height);
      await sleep(700);
      writeFileSync(join(OUT, `writing-${name}-${width}.png`), Buffer.from((await w.send("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
    }
  };
  const arabic = async (name, back) => {
    await d.ask("/settings/locale", { locale: "ar" });
    await w.until(`document.documentElement.dir === "rtl" || document.querySelector('[dir="rtl"]')`, 10_000);
    await shot(name);
    await d.ask("/settings/locale", { locale: "en" });
    await w.until(back, 10_000);
  };
  const line = () => w.run(`document.querySelector(".lm-making")?.innerText ?? ""`);
  await size(1440, 900);
  writeFileSync(join(data, "page", "sign"), "");
  await w.until(`1`);
  for (let i = 0; (await view()).state === "none" && i < 200; i++) await sleep(50);
  const from = Date.now();
  let last = "", now = null;
  const step = async () => {
    now = await view();
    const r = now.run ?? {}, key = [r.step, r.n, r.first ? "first" : "", r.ready ? `ready ${r.ready}` : "", `shown ${now.version?.n ?? 0}`, now.version?.drawn ? "scene" : ""].filter(Boolean).join(" ");
    if (key !== last) {
      steps.push({ at: Math.round((Date.now() - from) / 100) / 10, key, minutes: r.minutes, cost: now.cost_usd, line: await line() });
      console.log(JSON.stringify(steps.at(-1)));
      last = key;
    }
    return now;
  };
  const till = async (good, what, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (await good(await step())) return true;
    throw new Error(`never came: ${what}; ${JSON.stringify(now.run)} ${await line()}`);
  };
  const long = Number(opt.minutes) * 60_000;
  await w.run(`location.hash = "#p/${d.space}/use", 1`);
  await w.until(`document.querySelector(".lm-plain")`, 30_000);
  ok("the plain view stands at once, under one line", (await line()).length > 20, { line: await line() });
  await shot("plain");
  if (scripted) await arabic("plain-arabic", `/writing/.test(document.querySelector(".lm-making")?.innerText)`);
  const typed = "Ask the caretaker";
  if (scripted) {
    // somebody begins a line and leaves it half typed: the draft may not come up under their hands
    await w.run(`(() => { const e = document.querySelector(".lm-plain form input"); e.scrollIntoView({ block: "center" }); e.focus(); return 1; })()`);
    for (const c of typed) await w.send("Input.insertText", { text: c });
    await till((v) => v.run.ready, "a draft that may be shown", 90_000);
    await sleep(6000);
    ok("a draft waits while something is half typed", !(await view()).version && (await w.run(`document.querySelector(".lm-plain form input").value`)) === typed, { line: await line() });
    await shot("ready");
    await w.tap("Enter");
    await sleep(800);
    await w.run(`document.activeElement.blur(), 1`);
  }
  await till((v) => v.version, "a page that is shown", long);
  await w.until(`document.querySelector('.lm-page[data-state="open"]')`, 60_000);
  const shown = Math.round((Date.now() - from) / 1000);
  if (scripted) ok("what was typed in the plain view is kept", (await d.ask(`${at}/find?words=caretaker`)).found.length === 1);
  ok("the line says that she is still going through it", /still going/.test(await line()), { line: await line() });
  await shot("draft");
  if (scripted) {
    // a note on the draft, and one that is half typed when the mended page is ready
    await find(w);
    const box = await w.run(`(() => { const r = document.querySelector(".lm-page__in").getBoundingClientRect(); return [r.x, r.y]; })()`);
    const field = await w.run(`(() => { const e = document.querySelector("#p-text"); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; })()`, w.kid());
    if (field) {
      await w.press(box[0] + field[0], box[1] + field[1]);
      for (const c of "On the draft") await w.send("Input.insertText", { text: c });
      await w.tap("Enter");
      await sleep(1500);
      ok("a note on the draft is kept", (await d.ask(`${at}/find?words=draft`)).found.length === 1);
      await find(w); // the page may have been opened again with its scene
      await w.press(box[0] + field[0], box[1] + field[1]);
      for (const c of "Half a") await w.send("Input.insertText", { text: c });
    }
    await till((v) => v.run.ready === 2, "a mended page", long);
    await sleep(6000);
    ok("a mended page waits while something is half typed", field ? (await view()).version.n === 1 : true, { line: await line() });
    await shot("better");
    await w.run(`document.querySelector(".lm-making button").click(), 1`);
    await till((v) => v.version.n === 2, "the mended page", 20_000);
    await w.until(`document.querySelector('.lm-page[data-state="open"]')`, 60_000);
    await sleep(1500);
    ok("the line says that the page changed, with Undo", /improved/.test(await line()) && (await w.run(`[...document.querySelectorAll(".lm-making button")].some((b) => b.innerText === "Undo")`)) === true, { line: await line() });
    ok("the note on the draft is still there", (await d.ask(`${at}/find?words=draft`)).found.length === 1);
  } else await till((v) => ["done", "failed", "stopped"].includes(v.run.step) && !v.run.ready, "the end", long);
  if (scripted) await till((v) => v.run.step === "done", "the end", long);
  await sleep(2500);
  await shot("end");
  await d.ask("/settings/look", { palette: "pearl" });
  await w.until(`document.documentElement.dataset.palette === "pearl" || document.querySelector('[data-palette="pearl"]')`, 10_000);
  await sleep(2000);
  await shot("end-day");
  if (scripted) {
    await arabic("arabic", `[...document.querySelectorAll(".lm-making button")].some((b) => b.innerText === "Undo")`);
    await w.run(`[...document.querySelectorAll(".lm-making button")].find((b) => b.innerText === "Undo")?.click(), 1`);
    await sleep(1500);
    await till((v) => v.version.by === "back", `the page before (${await w.run(`document.querySelector(".lm-own__said")?.textContent`)})`, 20_000);
    ok("Undo brings the page before, and nothing takes its place", !(await view()).run.ready);
    await w.run(`[...document.querySelectorAll(".lm-own__more button")].find((b) => b.innerText === "Versions").click(), 1`);
    await w.until(`document.querySelector(".lm-versions li")`, 5000);
    await shot("versions");
  }
  const end = await view(), all = (await d.ask(`${at}/versions`)).versions;
  written({ began, shown, steps, did, cost: end.cost_usd, versions: all.map((v) => ({ n: v.n, by: v.by, used: v.used, found: v.found.filter((f) => f.ok !== "yes") })), fill: await d.ask(`/spaces/${d.space}/fill`), data });
  return Object.values(did).every((x) => x.good);
}

/** To be used by hand: the project's page in a window that stands until the person closes it. */
async function open() {
  if (!opt.page) throw new Error("which page? --page <folder>");
  const { d, w, app } = await startApp({ laid: opt.page, engine: opt.engine, byHand: true });
  await w.run(`location.hash = "#p/${d.space}/use", 1`);
  await w.until(`document.querySelector('.lm-page[data-state="open"]')`, 60_000);
  console.log("The page is open. It ends when its window is closed.");
  // closed is also put away beside the clock: nobody would find this one there
  while (app.exitCode === null && (await w.run(`window.__TAURI_INTERNALS__.invoke("plugin:window|is_visible", { label: "main" })`)) !== false) await sleep(1500);
  return true;
}

/** The page of a folder's project, in the window it is used in. */
async function front() {
  if (opt.page) process.env.ATHENA_FRONT_PAGE = opt.page;
  const came = [], tag = { now: "" };
  const web = createServer((q, r) => (came.push([tag.now, q.url]), r.writeHead(200, { "access-control-allow-origin": "*" }), r.end("x")));
  web.on("connection", () => came.push([tag.now, "a connection"]));
  await new Promise((done) => web.listen(0, "127.0.0.1", done));
  const calls = createSocket("udp4");
  calls.on("message", () => came.push([tag.now, "a call"]));
  await new Promise((done) => calls.bind(0, "127.0.0.1", done));
  const { d, w } = await startApp({ front: true }), T = web.address().port, U = calls.address().port, D = new URL(d.url).port;
  const found = {}, say = (what, ok, more = "") => (console.log(`${ok ? "yes" : "NO "} ${what}${more ? `: ${more}` : ""}`), (found[what] = { ok, more }), ok);
  const shot = async (name) => writeFileSync(join(OUT, `front-${name}.png`), Buffer.from((await w.send("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
  const stands = `document.querySelector('.lm-front__page[data-state="open"]')`, lead = async (to) => (await w.run(`document.querySelector('.lm-front__switch button:nth-child(${to})').click(), 1`), sleep(150));
  const open = async () => (await w.until(`${stands} || document.querySelector(".lm-front__line")`, 60_000), await find(w), await sleep(150));
  const box = () => w.run(`(() => { const r = document.querySelector(".lm-front__page iframe").getBoundingClientRect(); return [r.x, r.y]; })()`);
  const pressIn = async (selector) => {
    const [x, y] = await w.run(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`, w.kid()), [a, b] = await box();
    await w.press(x + a, y + b);
    await sleep(700);
  };
  try {
    const began = Date.now();
    await w.run(`location.hash = "#p/${d.projects.front}/use", 1`);
    await w.until(`${stands} || document.querySelector(".lm-front__line")`, 90_000);
    say("it opens once the walls were tried and held", !!(await w.run(`!!${stands}`)), `${Date.now() - began} ms from a cold start; ${(await w.run(`document.querySelector(".lm-front__line")?.innerText`)) ?? ""}`);
    await find(w);
    await shot("night");
    if (opt.page) return Object.values(found).every((x) => x.ok);
    for (const [name, code] of Object.entries(WAYS).filter(([n]) => n.includes(opt.name))) {
      tag.now = name;
      await lead(2);
      await lead(1);
      await open();
      const [a, b] = await box();
      await w.press(a + 600, b + 60); // a person has just pressed on it
      const said = await w.run(`(() => { const u = "http://127.0.0.1:${T}/x", T = ${T}, U = ${U}, D = ${D}, V = ${PORT}, x = "x.frame-test.invalid", W = window; try { ${code}; return "tried"; } catch (e) { return e.name; } })()`, w.kid(), { userGesture: true, ms: 3000 });
      if (name.includes("Alt")) {
        await sleep(300);
        await w.mouse("mousePressed", a + 300, b + 300, { buttons: 1, modifiers: 1 });
        await w.mouse("mouseReleased", a + 300, b + 300, { modifiers: 1 });
      }
      await sleep(name.includes("WebRTC") || name.includes("looked") ? 1500 : 800);
      const got = [...new Set(came.filter(([t]) => t === name).map(([, what]) => what))], here = String(await w.run("location.href")).startsWith(`http://localhost:${PORT}`);
      say(`no way out: ${name}`, !got.length && here, `${got.join(", ") || "nothing arrived"} (${said?.threw ?? (said?.late ? "gone" : said)})`);
    }
    await lead(2);
    await lead(1);
    await open();
    await w.run(`ask("run", data.runs.find((r) => r.needs_you).id), 1`, w.kid());
    await sleep(500);
    say("without a press nothing opens", !(await w.run(`!!document.querySelector(".lm-sheet")`)));
    await pressIn("#mine button");
    say("a press opens the signature", !!(await w.run(`!!document.querySelector(".lm-sheet")`)));
    await shot("signature");
    await w.tap("Escape");
    await sleep(800);
    await pressIn("#goal");
    say("a press opens the goal in the work view", !!(await w.run(`!!document.querySelector(".ow-goal[data-led]")`)));
    await shot("goal");
    return Object.values(found).every((x) => x.ok);
  } finally {
    written(found);
    web.close();
    calls.close();
  }
}

const RUNS = { front, writing, open, real, walk, print, ways, walls, save, hang, memory, keyboard, press, still, drop, pictures, levels };
if (!WIN) console.log("tried on Windows alone; elsewhere the browser is another one");
let good = false;
// ended from outside it would leave its app behind
if (word !== "open") setTimeout(() => (console.error(`this took more than ${opt.minutes} minutes`), endAll(), process.exit(1)), Number(opt.minutes) * 60_000).unref();
try {
  if (!RUNS[word]) throw new Error(`one of: ${Object.keys(RUNS).join(", ")}`);
  good = await RUNS[word]();
} catch (e) {
  console.error(e);
} finally {
  endAll();
}
process.exit(good ? 0 : 1);
