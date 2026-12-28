// What the frame draws around a page (src/athena/pages/frame/{bridge.js,shell.css,pen.js}): the line of places, the plain view of a
// record, the writing line, the drawings. In a real browser with real presses: node --test tests/pages/shell.test.mjs.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Page, endAll, sleep, startBrowser } from "../../scripts/stage.mjs";
import { check, openHost, serveHost, startPage, throwaway } from "../../scripts/frame_stage.mjs";

const DAY = "2027-01-11", field = (key, type, more = {}) => ({ key, label: key[0].toUpperCase() + key.slice(1), type, ...more });
const kind = (key, name, title, ...fields) => ({ key, name, plural: `${name}s`, title, fields });
const row = (k, key, fields, more = {}) => ({ kind: k, key, fields, source: { origin: "person", day: DAY }, changed: DAY, turn: 1, ...more });
const CASE = {
  sentence: "", day: DAY, began: `${DAY}T08:00:00Z`,
  own: {
    rev: 1, language: "en", region: "GB", values: [{ key: "most", label: "The most", type: "number" }], figures: [],
    kinds: [
      kind("order", "Order", "what", field("what", "words"), field("from", "link", { kind: "shop" }), field("cost", "money", { unit: "EUR" }), field("came", "day"), field("whole", "yes_no")),
      kind("shop", "Shop", "name", field("name", "words"), field("street", "words")), kind("note", "Note", "text", field("text", "words"), field("day", "day"), field("who", "words")),
    ],
    lists: [
      { key: "orders", label: "Orders", kind: "order", order: [{ by: "what" }], states: { known: "{n} orders on their way", zero: "Nothing is on its way" } },
      { key: "dear", label: "Dear ones", kind: "order", where: [{ field: "cost", over: { value: "most" } }], states: { known: "{n} are dear", unknown: "Nobody has said what is dear" } },
    ],
  },
  records: [row("shop", "corvin", { name: "Corvin", street: "Mill Road" }), row("order", "wheel", { what: "A wheel", from: "corvin", cost: 1250.5, came: "2027-01-08", whole: false }), row("order", "bell", { what: "Bells", from: "corvin" }), row("note", "first", { text: "Ask about the wheel" })],
  figures: [], lists: [], passed: [], says: { day: DAY, turn: 0, words: [] },
  promise: { bridge: 1, question: "What comes?", answer: "orders", reads: { order: ["what", "from", "cost", "came", "whole"], shop: ["name", "street"], note: ["text", "day", "who"] }, figures: [], lists: ["orders", "dear"], changes: { order: ["cost", "+", "-"], note: ["text", "day", "who", "+"], value: ["most"] }, leaves: [], open: [] },
};
const PAGE = `<style>.art{width:640px;height:230px;padding:0;border-radius:0}</style><script>
const { el } = athena; window.A = athena;
const line = (o) => el("button", { class: "line", "data-opens": "record:order:" + o.key, "data-record": "order:" + o.key }, el("b", o.what));
athena.notes({ kind: "note", text: "text", day: "day", who: "who", writers: ["Front desk", "Workshop"], asks: "What comes to mind?" });
athena.views({
  home: () => el("main", el("h1", "What comes"), el("div", { class: "art" }, athena.scene("scene")), athena.scene("small"), el("section", { "data-list": "orders" }, athena.shown("orders").slice(0, 1).map(line)), el("p", athena.shown("orders").in_words)),
  orders: () => el("section", el("h1", "Orders"), athena.shown("orders").map(line)),
  notes: () => el("section", el("h1", "Notes"), athena.list("note").map((n) => el("p", { "data-record": "note:" + n.key }, n.text))),
  record: (kind, key) => (kind === "note" ? el("section", el("h1", "A note by hand"), el("p", athena.get(kind, key).text)) : null),
}, { orders: "Orders", notes: "Notes" }, { places: ["orders", "notes"], foot: () => el("button", { "data-opens": "record:note:first" }, "The first note") });
</script>`;
const DRAWN = { scene: "(p) => { p.land(150); p.box(100, 60, 200, 150, p.light, 3, 1, p.wall); }", small: "(p) => { p.oval(75, 50, 30, 30, p.gold, 4); }" };

let browser, host, d, w;
before(async () => {
  host = await serveHost(() => d);
  d = await startPage({ origin: host.origin });
  browser = await startBrowser(throwaway("edge"));
  w = await openHost(browser, Page, host);
});
after(async () => {
  await w?.close();
  host?.close();
  endAll();
});
const show = async ({ html = PAGE, kase = CASE, drawings = {}, ...body } = {}) => {
  d.lay({ case: kase, html, drawings });
  assert.equal(await w.page.eval(`show(${JSON.stringify(host.at(await d.ticket(body)))})`), "ready");
  await sleep(200);
};
const words = (sel) => w.inside(`document.querySelector(${JSON.stringify(sel)})?.innerText.replace(/\\s+/g, " ").trim() ?? null`);
const has = (sel) => w.inside(`!!document.querySelector(${JSON.stringify(sel)})`);
const place = (name) => `.p-top nav button[data-opens="${name}"]`;

test("the line of places stands over every view, marks the present one and keeps the keyboard", async () => {
  await show();
  assert.equal(await words(".p-top nav"), "Overview Orders Notes");
  assert.equal(await words('.p-top [aria-current="page"]'), "Overview");
  await w.pressOn(place("orders"), 700);
  assert.deepEqual([await words("h1"), await words('.p-top [aria-current="page"]')], ["Orders", "Orders"]);
  assert.equal(await w.inside(`document.activeElement.innerText`), "Orders");
  await w.pressOn(place("notes"), 700);
  assert.equal(await words("h1"), "Notes");
  await w.key("Escape");
  await sleep(700);
  assert.equal(await words("h1"), "What comes"); // a place lies beside the other, not behind it
});
test("any record opens plainly, with what it names and what names it, unless the page has a better view of it", async () => {
  await show();
  await w.pressOn(place("orders"), 700);
  await w.pressOn('[data-opens="record:order:bell"]', 700);
  assert.equal(await words(".a-plain h1"), "Bells");
  await w.pressOn('.a-plain [data-opens="record:shop:corvin"]', 700);
  assert.equal(await words(".a-plain h1"), "Corvin");
  assert.equal(await words(".a-plain dl"), "Street Mill Road");
  await w.pressOn('.a-plain [data-opens="record:order:wheel"]', 700);
  assert.equal(await words(".a-plain dl"), "Cost €1,250.50 Came 8 January 2027 Whole no");
  assert.equal(await words(".a-way"), "Corvin");
  await w.pressOn('.p-foot [data-opens="record:note:first"]', 700);
  assert.equal(await words("h1"), "A note by hand");
  assert.deepEqual((await w.heard("error")).map((m) => m.words), []);
});
test("the writing line writes one act, and what is half typed is still there in another place", async () => {
  await show();
  await w.pressOn("#p-text", 60);
  for (const k of "abc") await w.key(k);
  await w.pressOn(place("orders"), 700);
  assert.equal(await w.inside(`document.querySelector("#p-text").value`), "abc");
  await w.inside(`{ const s = document.querySelector("#p-who"); s.value = "Workshop"; s.dispatchEvent(new Event("change", { bubbles: true })); } 1`);
  await w.pressOn(place("notes"), 700);
  assert.equal(await w.inside(`document.querySelector("#p-who").value`), "Workshop");
  await w.pressOn("#p-text", 60);
  await w.key("Enter");
  await sleep(200);
  const acts = await w.heard("act");
  assert.equal(acts.length, 1);
  assert.deepEqual([acts[0].says, acts[0].put.map((r) => [r.kind, r.fields])], ["A note", [["note", { text: "abc", day: DAY, who: "Workshop" }]]]);
  assert.equal(await w.inside(`document.querySelector("#p-text").value`), "");
  await w.key("Enter");
  await sleep(200);
  assert.equal((await w.heard("act")).length, 1); // nothing is written of nothing
});
const ink = `(() => { const c = document.querySelector('canvas[data-art="scene"]'); if (!c || !c.width) return null; const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height); let n = 0, sum = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) { n++; sum += data[i] + data[i + 1] + data[i + 2]; } return [n, sum / n / 3, c.width / c.clientWidth]; })()`;
test("a scene is drawn by the frame's pen, by night and by day, and her code cannot bring in one of its own", async () => {
  await show({ drawings: DRAWN });
  const night = await w.inside(ink);
  assert.ok(night[0] > 5000 && night[2] >= 2, String(night));
  assert.equal(await has('canvas[data-art="small"]'), true);
  await w.tell({ type: "look", look: "light", dress: {} });
  await sleep(200);
  const day = await w.inside(ink);
  assert.ok(day[0] > 5000 && Math.abs(day[1] - night[1]) > 20, `${night} ${day}`);
  assert.deepEqual(await w.inside(`[typeof athenaDrawing, typeof athenaPen]`), ["undefined", "undefined"]);
  assert.deepEqual((await w.heard("error")).map((m) => m.words), []);
});
test("where nothing is drawn, or a drawing fails, stands the project's name", async () => {
  await show();
  assert.equal(await words(".a-unlit"), "Page on trial");
  for (const scene of ["(p) => { p.nothing(); }", "(p) => { p.land(150"]) {
    await show({ drawings: { ...DRAWN, scene } });
    assert.deepEqual([await words(".a-unlit"), await has('canvas[data-art="small"]'), await words("h1")], ["Page on trial", true, "What comes"], scene);
  }
  await show({ drawings: { scene: "(p) => {}</script><script>document.title = 1;(p) => {}" } });
  assert.deepEqual([await words(".a-unlit"), await w.inside("document.title")], ["Page on trial", ""]);
});
test("a draft's line is cool, never the colour of what waits, and can be seen by night and by day", async () => {
  await show();
  for (const look of ["dark", "light"]) {
    await w.tell({ type: "look", look, dress: {} });
    await sleep(150);
    const [line, warn, ground] = await w.inside(`(() => { const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), at = (v) => { const e = document.body.appendChild(document.createElement("i")); e.style.color = v; const x = getComputedStyle(e).color; e.remove(); return x; };
      const px = (...all) => { c.clearRect(0, 0, 1, 1); for (const v of all) { c.fillStyle = v; c.fillRect(0, 0, 1, 1); } return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }, g = at("var(--ground)"); return [px(g, getComputedStyle(document.body, "::highlight(athena-draft)").textDecorationColor), px(at("var(--warn)")), px(g)]; })()`);
    const light = (p) => p.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0), [a, b] = [light(line), light(ground)].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 3, `${look}: ${line} on ${ground}`);
    assert.ok(line[2] > line[0] && warn[0] > warn[2], `${look}: ${line}, ${warn}`);
  }
});
test("a page without places, notes and scene stands as it always did", async () => {
  await show({ html: `<script>window.A = athena; athena.views({ home: () => athena.el("main", athena.el("h1", "Bare")) });</script>` });
  assert.deepEqual([await words("h1"), await has(".p-top"), await has(".p-foot"), await has(".a-shell")], ["Bare", false, false, false]);
});
test("a list says its own sentence, and what nobody has told is not none", async () => {
  await show();
  assert.deepEqual(await w.inside(`[A.shown("orders").in_words, A.shown("dear").length, A.shown("dear").in_words, A.shown("dear").why]`), ["2 orders on their way", 0, "Nobody has said what is dear", "The most is not told yet"]);
});
test("the shell passes the checks: a list that is shortened beside its own sentence too", async () => {
  d.lay({ case: CASE, html: PAGE, drawings: DRAWN });
  for (const word of ["look", "use"]) assert.deepEqual((await check(w, word, 400, 6)).found.filter((f) => f.ok !== "yes"), [], word);
});
