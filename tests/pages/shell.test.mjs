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
// the drawings leave the list its place in the first view
const PAGE = `<style>.art{width:640px;height:230px;padding:0;border-radius:0}.tiny{width:150px;height:100px}</style><script>
const { el } = athena; window.A = athena;
const line = (o) => el("button", { class: "line", "data-opens": "record:order:" + o.key, "data-record": "order:" + o.key }, el("b", o.what));
athena.notes({ kind: "note", text: "text", day: "day", who: "who", writers: ["Front desk", "Workshop"], asks: "What comes to mind?" });
athena.views({
  home: () => el("main", el("h1", "What comes"), el("div", { class: "art" }, athena.scene("scene")), el("div", { class: "tiny" }, athena.scene("small")), el("section", { "data-list": "orders" }, athena.shown("orders").slice(0, 1).map(line)), el("p", athena.shown("orders").in_words)),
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
const FIELDS = PAGE.replace("orders: () =>", `kitchen: () => el("section", el("h1", "Kitchen"), el("form", { onsubmit: (e) => e.preventDefault() }, el("input", { name: "name", "aria-label": "Name" }), el("button", "Add"))), orders: () =>`)
  .replace("{ orders: \"Orders\"", '{ kitchen: "Kitchen", orders: "Orders"').replace('places: ["orders"', 'places: ["kitchen", "orders"');
test("what is typed in a place is there again, whichever way one leaves it, and the check goes back to look", async () => {
  await show({ html: FIELDS });
  await w.pressOn(place("kitchen"), 700);
  const typed = () => w.inside(`document.querySelector('.p-main [name="name"]')?.value ?? null`);
  await w.pressOn('[name="name"]', 60);
  for (const k of "ab") await w.key(k);
  for (const to of [place("home"), place("orders"), '.p-foot [data-opens="record:note:first"]']) {
    await w.pressOn(to, 700);
    assert.equal(await typed(), null);
    await w.pressOn(place("kitchen"), 700);
    assert.equal(await typed(), "ab", to);
  }
  const said = async (html) => {
    d.lay({ case: CASE, html });
    return (await check(w, "use", 400, 6, "typing")).found.find((f) => f.check === "typing");
  };
  assert.equal((await said(FIELDS)).ok, "yes");
  assert.match((await said(FIELDS.replace('{ name: "name", "aria-label"', '{ id: "f" + Math.random(), "aria-label"'))).line, /Name.*then/); // a field with another name each time is really lost
});
test("the window hears at once where the page stands, and that the corners beside its places are free", async () => {
  await show({ kase: CASE, html: PAGE, trial: "today" });
  assert.deepEqual((await w.heard("view")).map(({ at, places }) => [at, places]), [["home", true]]);
});
test("a sign in the page's own link at the foot stays small, and nothing it holds moves the places out of sight", async () => {
  const html = PAGE.replace(/foot: \(\) => .*"The first note"\)/, `foot: () => el("button", { type: "button", id: "tall", "data-opens": "notes" }, "The first talk", el("svg", { viewBox: "0 0 16 16" }, el("path", { d: "m6 3.5 4.5 4.5L6 12.5" })), el("i", { style: "display:block;height:300px" }))`);
  assert.notEqual(html, PAGE);
  await show({ kase: CASE, html, trial: "today" });
  assert.equal(await w.inside(`document.querySelector("#tall svg").getBoundingClientRect().height`), 16);
  await w.inside(`document.querySelector("#p-text").focus(), document.querySelector("#tall").scrollIntoView({ block: "end" }), 1`);
  assert.equal(await w.inside(`document.querySelector(".p-top").getBoundingClientRect().top`), 0);
});
test("words a day field could not read stay, also when a button beside it writes something else", async () => {
  const kase = { ...CASE, records: CASE.records.map((r) => (r.key === "first" ? { ...r, fields: { ...r.fields, day: "2027-01-20" }, guessed: ["day"] } : r)) };
  const html = PAGE.replace("notes: () =>", `notes: () => el("form", { id: "f", onsubmit: (e) => e.preventDefault() }, el("button", { type: "button", id: "right", onclick: () => athena.keep("note", "first") }, "That day is right"), athena.field("day", { label: "Another day", id: "other", value: athena.get("note", "first").day, onchange: (day) => athena.put("note", "first", { day }) })), all_notes: () =>`);
  await show({ kase, html, trial: "today" });
  await w.pressOn(place("notes"), 700);
  await w.pressOn("#other", 60);
  await w.inside(`document.querySelector("#other").select()`);
  for (const k of "xy") await w.key(k);
  await w.pressOn("#right", 300);
  assert.match(await w.inside(`document.querySelector("#other").value`), /^xy$/);
  assert.equal(await w.inside(`A.get("note", "first").assumed ?? null`), null);
});
test("a page's plain rules for its own elements leave what the frame draws as it is", async () => {
  const BROAD = `<style>*{letter-spacing:2px;margin:3px}div{padding:9px;display:block}input,select,textarea{background:#fff;color:#000;border:3px solid red;min-height:70px;width:100%}button,button:hover{background:#0a0;color:#fff;min-height:80px;padding:30px;text-transform:uppercase;border-radius:0}a{color:red}h1{font-size:90px}h2{color:red}ul,li,p,span,dl,dt,dd{font-size:30px;line-height:3}nav{display:block}form{display:block;padding:40px}svg{width:90px;height:90px}button::after{content:"!"}</style>`;
  const worn = () => w.inside(`(() => { const all = [...document.querySelectorAll(".a-view, .p-main, .inner, .p-top, .p-top *, .p-foot, .p-foot *, .a-way, .a-way *, .a-plain, .a-plain *")]; const skip = /^(perspective-origin|transform-origin)$/;
    return all.flatMap((e) => ["", "::before", "::after"].map((p) => { const s = getComputedStyle(e, p || null); return e.tagName + "." + (e.getAttribute("class") ?? "") + p + " " + [...s].filter((n) => (e.matches(".a-view, .p-main, .inner") ? /^(display|width|height|margin|padding|grid)/ : /^[^-]|^-w/).test(n) && !skip.test(n)).map((n) => n + ":" + s.getPropertyValue(n)).join(";"); })); })()`);
  const looks = async (html) => {
    await show({ html });
    const home = await worn();
    await w.pressOn(place("orders"), 700);
    await w.pressOn('[data-opens="record:order:bell"]', 900);
    for (const x of [3, 6]) {
      await w.mouse("mouseMoved", x, 60); // nothing is under the hand
      await sleep(350);
    }
    return [...home, ...(await worn())];
  };
  const [as, broad] = [await looks(PAGE), await looks(BROAD + PAGE)];
  assert.equal(as.length, broad.length);
  for (const [i, was] of as.entries()) if (was !== broad[i]) { const a = was.split(";"), b = broad[i].split(";"); assert.fail(`${was.split(" ")[0]}: ${b.flatMap((x, n) => (x === a[n] ? [] : [`${a[n]} -> ${x}`])).slice(0, 6).join("; ")}`); }
  await show({ html: `<style>:root{--send:rgb(1,2,3);--ink-2:rgb(4,5,6)}</style>` + PAGE });
  assert.deepEqual(await w.inside(`[getComputedStyle(document.querySelector("#p-quick .send")).backgroundColor, getComputedStyle(document.querySelector('.p-top [data-opens="orders"]')).color]`), ["rgb(1, 2, 3)", "rgb(4, 5, 6)"]);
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
test("what could not be kept stands in the writing line again, before what is typed since", async () => {
  await show();
  await w.pressOn("#p-text", 60);
  for (const k of "abc") await w.key(k);
  await w.key("Enter");
  await sleep(150);
  assert.equal(await w.inside(`document.querySelector("#p-text").value`), "");
  for (const k of "de") await w.key(k);
  await w.tell({ type: "answer", id: (await w.heard("act"))[0].id, what: "not_sent", failed: true });
  await sleep(150);
  assert.equal(await w.inside(`document.querySelector("#p-text").value`), "abc de");
  await w.key("Enter");
  await sleep(150);
  const acts = await w.heard("act");
  assert.equal(acts.at(-1).put[0].fields.text, "abc de");
  await w.tell({ type: "answer", id: acts.at(-1).id, what: "kept", rows: [], removed: [] });
  await sleep(150);
  assert.equal(await w.inside(`document.querySelector("#p-text").value`), "");
});
const GIVEN = PAGE.replace("orders: () =>", `orders_: () => null, orders: () => el("section", el("h1", "Orders"), el("details", { id: "new" }, el("summary", "Write one"), el("form", { id: "f", onsubmit: (e) => { e.preventDefault(); const t = e.target.elements.words.value; e.target.reset(); athena.put("note", null, { text: t }); } }, el("input", { name: "words", "aria-label": "Words" }), el("button", "Add"))), el("input", { id: "own", "aria-label": "Text", value: athena.get("note", "first").text, onchange: (e) => athena.put("note", "first", { text: e.target.value }) })), was_: () =>`);
test("a form that could not be kept is open again with its words, also after another place; a no gives the record back", async () => {
  await show({ html: GIVEN });
  const answer = async (more) => (await w.tell({ type: "answer", id: (await w.heard("act")).at(-1).id, what: "not_sent", ...more }), await sleep(150));
  const held = () => w.inside(`[document.querySelector("#new").open, document.querySelector("#f input").value, document.querySelector("#own").value]`);
  await w.pressOn(place("orders"), 700);
  const first = (await held())[2];
  await w.pressOn("#new summary", 200);
  for (const k of "abc") await w.key(k);
  await w.key("Enter");
  await sleep(150);
  assert.deepEqual((await held()).slice(1), ["", first]);
  await w.pressOn(place("notes"), 700);
  await answer({ failed: true });
  await w.pressOn(place("orders"), 700);
  assert.deepEqual(await held(), [true, "abc", first]);
  // a field that writes itself
  await w.pressOn("#own", 60);
  await w.inside(`document.querySelector("#own").select()`);
  for (const k of "xy") await w.key(k);
  await w.key("Enter");
  await sleep(150);
  await answer({ failed: true });
  assert.equal((await held())[2], "xy");
  // the person said no: nothing is typed again
  await w.pressOn("#own", 60);
  await w.key("z");
  await w.key("Enter");
  await sleep(150);
  await answer({});
  assert.equal((await held())[2], first);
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
test("another version may come only while nobody is at the page: no press, no word that is not given, no other place", async () => {
  await show();
  let held;
  const busy = async () => {
    const before = (await w.heard("quiet")).length;
    await w.tell({ type: "quiet" });
    await sleep(120);
    const all = await w.heard("quiet");
    assert.equal(all.length, before + 1);
    held = all.at(-1).held;
    return all.at(-1).busy;
  };
  assert.equal(await busy(), false);
  await w.pressOn(place("orders"), 700);
  assert.equal(await busy(), true); // just now
  await sleep(3000);
  assert.equal(await busy(), true); // another place
  assert.equal(held, false); // which holds nothing back that they wished for themselves
  await w.inside(`A.back(), 1`);
  await sleep(700);
  assert.equal(await busy(), false);
  await w.pressOn("#p-text", 60);
  for (const k of "ab") await w.key(k);
  await w.inside(`document.activeElement.blur(), 1`);
  await sleep(3200);
  assert.equal(await busy(), true); // half a line
  assert.equal(held, true);
  await w.pressOn("#p-text", 60);
  await w.key("Enter");
  await sleep(3200);
  assert.equal(await busy(), true); // it is on its way
  await w.tell({ type: "answer", id: (await w.heard("act")).at(-1).id, what: "kept", rows: [], removed: [] });
  await w.inside(`document.activeElement.blur(), 1`);
  await sleep(200);
  assert.equal(await busy(), false);
});
test("a list says its own sentence, and what nobody has told is not none", async () => {
  await show();
  assert.deepEqual(await w.inside(`[A.shown("orders").in_words, A.shown("dear").length, A.shown("dear").in_words, A.shown("dear").why]`), ["2 orders on their way", 0, "Nobody has said what is dear", "The most is not told yet"]);
});
const moved = (r, day, turn, fields) => ({ ...r, changed: day, turn, fields: { ...r.fields, ...fields }, was: [{ day: r.changed, turn: r.turn, fields: r.fields }] });
test("what is new since they were last here comes from the records, and what they do now is no news", async () => {
  const [shop, wheel, bell, note] = CASE.records, kase = { ...CASE, visit: { day: "2027-01-08", turn: 4 }, records: [{ ...shop, turn: 2 }, moved({ ...wheel, turn: 3 }, "2027-01-10", 7, { cost: 1300, came: undefined }), bell, { ...note, turn: 6, changed: "2027-01-09" }, moved({ kind: "value", key: "most", fields: { value: 100 }, source: note.source, changed: "2027-01-01", turn: 1 }, DAY, 8, { value: 200 })] };
  await show({ kase });
  const since = () => w.inside("A.since()");
  assert.deepEqual(await since(), { day: "2027-01-08", changes: [{ kind: "value", key: "most", day: DAY, what: "The most: 200" }, { kind: "order", key: "wheel", day: "2027-01-10", what: "Cost: €1,300, Came: empty" }, { kind: "note", key: "first", day: "2027-01-09", what: "new" }] });
  await show();
  assert.deepEqual(await since(), { day: "", changes: [] });
});
test("after an act that was not done: the same rules, nothing written, no press needed", async () => {
  const told = { kind: "value", key: "most", fields: { value: 1000 }, source: CASE.records[0].source, changed: DAY, turn: 1 };
  await show({ kase: { ...CASE, records: [...CASE.records, told] } });
  assert.deepEqual(await w.inside(`(() => { const a = A.after([["order", "bell", { cost: 5000 }], ["order", null, { what: "Lamp", cost: 9 }], ["value", "most", { value: 2000 }]]), b = A.after(["order", "wheel", null]);
    return [a.shown("dear").map((r) => r.what), a.shown("orders").in_words, a.value("most"), b.shown("orders").map((r) => r.what), A.shown("dear").map((r) => r.what), A.value("most"), A.list("order").length]; })()`),
  [["Bells"], "3 orders on their way", 2000, ["Bells"], ["A wheel"], 1000, 2]);
  assert.deepEqual([(await w.heard("act")).length, (await w.heard("unpressed")).length], [0, 0]);
  assert.match(await w.inside(`(() => { try { A.after(["order", "bell", { price: 1 }]); } catch (e) { return e.message; } })()`), /has no field "price"/);
});
test("her words stand while what they rest on does, and come back with the Undo", async () => {
  const line = (id, rests_on, held) => ({ id, name: "The wheel", line: "Dear, and here since Friday.", rests_on, held });
  const kase = { ...CASE, lines: [line("card:order:wheel", ["order:wheel.cost"], { "order:wheel.cost": 1250.5 }), line("fact:whole", ["order:bell"], { "order:bell": { from: "corvin", what: "Bells" } })] };
  const html = PAGE.replace("home: () => el(\"main\",", 'home: () => el("main", el("button", { id: "dearer", onclick: () => athena.put("order", "wheel", { cost: 1300 }) }, "Dearer"), el("button", { id: "undo", onclick: () => athena.undo() }, "Undo"),');
  await show({ kase, html, trial: "today" });
  const says = () => w.inside(`[A.says("card:order:wheel")?.name, A.says("fact:whole")?.name, A.says("month:2027-01")]`);
  assert.deepEqual(await says(), ["The wheel", "The wheel", null]);
  await w.pressOn("#dearer", 300);
  assert.deepEqual(await says(), [null, "The wheel", null]);
  await w.pressOn("#undo", 300);
  assert.deepEqual(await says(), ["The wheel", "The wheel", null]);
  // closed and opened again they are held against what stood there when they were written, never against what stood there on opening
  const cost = (n) => ({ ...kase, records: kase.records.map((r) => (r.key === "wheel" ? { ...r, fields: { ...r.fields, cost: n } } : r)) });
  for (const trial of ["today", undefined]) for (const [n, name] of [[1300, undefined], [1250.5, "The wheel"]]) {
    await show({ kase: cost(n), html, ...(trial ? { trial } : {}) });
    assert.equal((await says())[0] ?? undefined, name, `${trial} ${n}`);
  }
});
test("somebody who must not know: the page can leave them out, their record says it, a key is no way round, and the check speaks", async () => {
  const people = kind("person", "Person", "name", field("name", "words"), field("asked", "choice", { choices: ["not asked", "said yes"], start: "not asked" }));
  const kase = { ...CASE, own: { ...CASE.own, kinds: [...CASE.own.kinds, people], lists: [...CASE.own.lists, { key: "to_ask", label: "Still to ask", kind: "person", where: [{ field: "asked", is: "not asked" }] }] },
    records: [...CASE.records, row("person", "gran", { name: "Grandma", asked: "not asked" }), row("person", "jo", { name: "Aunt Jo", asked: "not asked" })],
    promise: { ...CASE.promise, reads: { ...CASE.promise.reads, person: ["name", "asked"] }, lists: [...CASE.promise.lists, "to_ask"], kept_from: [{ who: "Grandma", what: "the book", until: "2027-05-08" }] } };
  const html = PAGE.replace("home: () => el(\"main\",", `home: () => el("main", el("button", { id: "mail", onclick: () => athena.propose({ what: "Ask", to: "gran", words: "Hello", checks: [] }) }, "Ask"), el("button", { id: "gran", "data-opens": "record:person:gran" }, "Her"), el("section", { "data-list": "to_ask" }, athena.shown("to_ask").map((p) => el("p", { "data-record": "person:" + p.key }, p.name))),`);
  await show({ kase, html });
  assert.deepEqual(await w.inside("A.kept_from"), [{ who: "Grandma", what: "the book", until: "2027-05-08", kind: "person", key: "gran" }]);
  await w.pressOn("#mail", 200);
  assert.equal((await w.heard("propose"))[0].to, "Grandma"); // the window refuses by the name
  await w.pressOn("#gran", 700);
  assert.equal(await words(".a-secret"), "Must not know of this until 8 May 2027: the book");
  const speaks = async () => (await check(w, "look", 60, 4)).found.find((f) => f.check === "kept_from");
  d.lay({ case: kase, html });
  assert.match((await speaks()).line, /Grandma must not know of the book and is on "Still to ask"/);
  d.lay({ case: { ...kase, records: kase.records.map((r) => (r.key === "gran" ? { ...r, fields: { name: "Grandma" } } : r)) }, html });
  assert.equal((await speaks()).ok, "yes");
});
test("the shell passes the checks: a list that is shortened beside its own sentence too", async () => {
  d.lay({ case: CASE, html: PAGE, drawings: DRAWN });
  for (const word of ["look", "use"]) assert.deepEqual((await check(w, word, 400, 6)).found.filter((f) => f.ok !== "yes"), [], word);
});

test("a day she had in mind and that went by is not given as the day of the thing, and its plain record offers it", async () => {
  const fields = { what: "Lights", from: "corvin", came: "2027-01-08" };
  const theirs = { sources: { what: { origin: "person", day: "2027-01-04" } }, source: { origin: "model", day: "2027-01-04" }, changed: "2027-01-04" };
  const change = { ...CASE.promise.changes, order: [...CASE.promise.changes.order, "came", "from"] };
  const kase = { ...CASE, promise: { ...CASE.promise, changes: change }, records: [...CASE.records, row("order", "lights", fields, { ...theirs, guessed: ["from", "came"] })] };
  await show({ kase });
  const given = () => w.inside(`(({ came, assumed, source }) => ({ came, assumed, ideas: source.ideas }))(A.get("order", "lights"))`);
  assert.deepEqual(await given(), { assumed: ["from"], ideas: { came: { day: "2027-01-08", words: "I had Fri 8 Jan in mind" } } });
  await w.inside(`A.open("record:order:lights")`);
  await sleep(700);
  assert.match(await words(".a-plain dl"), /Came I had Fri 8 Jan in mind Keep that day/);
  await w.pressOn(".a-days button", 700);
  assert.deepEqual(await given(), { came: "2027-01-08", assumed: ["from"] }); // theirs from now on, and only that
  assert.equal(await has(".a-idea"), false);
  // a form that gives every field empties nothing they were never shown
  await show({ kase, html: PAGE.replace("home: () =>", `lights: () => el("button", { id: "whole", onclick: () => athena.put("order", "lights", { from: "corvin", came: "" }) }, "Whole form"), home: () =>`) });
  await w.inside(`A.open("lights:x")`);
  await sleep(700);
  await w.pressOn("#whole", 700);
  const act = (await w.page.eval(`of("act")`)).at(-1);
  assert.deepEqual(act.put, [{ kind: "order", key: "lights", fields: { from: "corvin" } }]);
});
