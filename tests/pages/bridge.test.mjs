// The bridge (src/athena/pages/frame/bridge.js) in a real browser, in the frame and behind the headers it has in the app,
// with real presses and keys. Also: node --test tests/pages/bridge.test.mjs. Needs Edge or Chrome (scripts/stage.mjs).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { Page, endAll, sleep, startBrowser } from "../../scripts/stage.mjs";
import { example, openHost, serveHost, startPage, throwaway } from "../../scripts/frame_stage.mjs";

const DAY = "2027-01-11"; // a Monday
const person = { origin: "person", day: DAY }, model = { origin: "model:athena", day: DAY };
const row = (kind, key, fields, more = {}) => ({ kind, key, fields, source: person, changed: DAY, turn: 1, ...more });
/** A small project with one of everything the bridge has to do with. */
const CASE = {
  sentence: "", day: DAY, began: `${DAY}T08:00:00Z`,
  own: {
    rev: 1, language: "en", region: "CZ",
    kinds: [
      { key: "patient", name: "patient", plural: "patients", title: "name", fields: [
        { key: "name", label: "name", type: "words" }, { key: "often", label: "how often", type: "rhythm", last: "seen", next: "fixed" }, { key: "seen", label: "last visit", type: "day" }, { key: "fixed", label: "next, by hand", type: "day" },
        { key: "weight", label: "weight", type: "number", unit: "kg" }, { key: "allergy", label: "allergies", type: "words", careful: true }, { key: "street", label: "street", type: "link", kind: "street" }] },
      { key: "street", name: "street", plural: "streets", title: "name", fields: [{ key: "name", label: "name", type: "words" }] },
      { key: "bill", name: "bill", plural: "bills", title: "name", fields: [{ key: "name", label: "name", type: "words" }, { key: "due", label: "due", type: "day" }, { key: "paid", label: "paid", type: "yes_no" }], passed: { day: "due", asks: "Was it paid?", field: "paid" } },
    ],
    values: [{ key: "seats", label: "seats", type: "number" }],
    figures: [
      { key: "room", label: "room", says: "Seats less patients.", states: { known: "{n} seats free", zero: "full", under: "{n} short" }, rule: { minus: [{ value: "seats" }, { count: "patient" }] } },
      { key: "kilos", label: "weight in all", says: "All weights.", rule: { sum: "patient", of: ["weight"] } },
    ],
    lists: [{ key: "today", label: "today", kind: "patient", where: [{ field: "often", falls_on: "today" }] }],
  },
  records: [
    row("patient", "eva", { name: "Eva", often: "every day", seen: "2027-01-10", weight: 60, allergy: "penicillin", street: "long-lane" }, { guessed: ["weight"], sources: { weight: model } }),
    row("patient", "jan", { name: "Jan", often: "every day", seen: "2027-01-10", weight: 80 }), row("patient", "ida", { name: "Ida", often: "every 14 days", seen: "2027-01-04", weight: 70 }),
    row("street", "long-lane", { name: "Long Lane" }), row("bill", "gas", { name: "Gas", due: "2027-01-08" }), row("value", "seats", { value: 2 }),
  ],
  figures: [], lists: [], passed: [],
  promise: { bridge: 1, question: "Who is next?", answer: "today", reads: { patient: ["name", "often", "seen", "weight", "allergy", "street"], street: ["name"], bill: ["name", "due", "paid"] }, figures: ["room", "kilos"], lists: ["today"], changes: { patient: ["name", "seen", "fixed", "weight", "allergy", "street", "+", "-"], street: ["name", "+"], bill: ["paid"], value: ["seats"] }, leaves: [], open: [] },
  says: { day: DAY, turn: 1, words: [{ text: "{room} seats are left.", about: [] }] },
};
const PAGE = `<style>body{padding:12px}button{min-width:90px;min-height:30px}#list>div{display:flex;gap:8px;padding:4px;height:44px}#far{margin-top:2000px}</style>
<div data-says="today"></div><b id="room" data-figure="room"></b> <b id="kilos" data-figure="kilos"></b>
<div id="list"></div><button id="go">Go</button> <button id="two">Two</button> <input id="line" value=""> <input id="full" value="penicillin"><textarea id="long"></textarea>
<div id="day"></div><div id="drops"><p class="drop" id="a">Monday</p><p class="drop" id="b">Tuesday</p></div><button id="held">Hold me</button><p id="far">far</p>
<script>
const A = athena, $ = (x) => document.getElementById(x);
window.go = () => {}; window.two = () => {}; window.log = [];
$("go").onclick = () => { try { log.push(window.go()); } catch (e) { log.push(String(e.message)); } };
$("two").onclick = () => { try { log.push(window.two()); } catch (e) { log.push(String(e.message)); } };
const paint = () => { $("room").textContent = A.figure("room").in_words; $("kilos").textContent = A.figure("kilos").value;
  A.draw($("list"), A.shown("today").map((r) => A.el("div", { "data-record": "patient:" + r.key }, A.el("span", r.name), A.el("input", { value: r.weight ?? "", onchange: (e) => A.put("patient", r.key, { weight: e.target.value }) }), A.el("button", { onclick: () => A.put("patient", r.key, { seen: A.today }) }, "Seen")))); };
A.on(paint); paint();
$("day").append(A.field("day", { label: "When", onchange: (d) => { A.put("patient", "jan", { fixed: d }); } }));
A.drag($("held"), { what: "Jan", onto: ".drop", would: (p) => p.id === "b" ? "Jan on Tuesday" : "Jan on Monday", done: (p) => A.put("patient", "jan", { fixed: p.id === "b" ? "2027-01-12" : A.today }) });
</script>`;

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
const show = async (body = {}, page = { case: CASE, html: PAGE }) => {
  d.lay(page);
  assert.equal(await w.page.eval(`show(${JSON.stringify(host.at(await d.ticket(body)))})`), "ready");
  await sleep(120);
};
const last = async (type) => (await w.heard(type)).at(-1);

test("that somebody is in the page is told at once, once a minute at most, with nothing about it and never by the page's own code", async () => {
  await show();
  const before = (await w.heard("somebody")).length;
  await w.inside(`dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })), dispatchEvent(new WheelEvent("wheel")), 1`);
  await sleep(80);
  assert.equal((await w.heard("somebody")).length, before);
  await w.pressOn("#line", 60);
  await w.key("s");
  await sleep(80);
  const said = (await w.heard("somebody")).slice(before);
  assert.deepEqual(said.map((m) => Object.keys(m).sort()), [["id", "type"]]);
});
test("a page stands, knows its day and is drawn from what it may read", async () => {
  await show();
  assert.deepEqual(await w.inside(`[A.today, A.language, A.bridge, A.list("patient").length, A.get("patient", "eva").allergy, A.value("seats"), A.figure("room").value, document.getElementById("room").textContent]`), [DAY, "en", 1, 3, "penicillin", 2, -1, "1 short"]);
  assert.deepEqual(await w.inside(`A.shown("today").map((r) => r.key)`), ["eva", "jan"]);
  assert.deepEqual(await w.inside(`A.passed().map((r) => r.key)`), ["gas"]);
  assert.equal(await w.inside(`document.querySelector("[data-says]").textContent`), "-1 seats are left.");
  assert.equal((await w.heard("error")).length, 0);
});

test("an unknown name throws, and says which there are", async () => {
  await show();
  for (const [code, says] of [[`A.list("patients")`, "patient, street, bill"], [`A.figure("rooms")`, "room, kilos"], [`A.value("seat")`, "seats"], [`A.shown("day")`, "today"]])
    assert.match(await w.inside(`(() => { try { ${code}; return ""; } catch (e) { return e.message; } })()`), new RegExp(says));
});

test("nothing is written without a press, and a press writes one act", async () => {
  await show();
  assert.match(await w.inside(`(() => { try { A.put("patient", "jan", { weight: 1 }); return "written"; } catch (e) { return e.message; } })()`), /only when the person presses/);
  assert.match(await w.inside(`(() => { document.getElementById("go").click(); return log.join(); })()`), /^$/);
  await w.inside(`window.go = () => A.put("patient", "jan", { weight: 81 }); document.getElementById("go").click(); 1`);
  assert.match(await w.inside(`log.join()`), /only when the person presses/);
  assert.equal((await w.heard("act")).length, 0);
  await w.inside(`window.go = () => { A.put("patient", "jan", { weight: 81 }); setTimeout(() => { try { A.put("patient", "ida", { weight: 1 }); log.push("a second act"); } catch (e) { log.push("refused"); } }, 300); }; 1`);
  await w.pressOn("#go", 500);
  const acts = await w.heard("act");
  assert.equal(acts.length, 1);
  assert.deepEqual(acts[0].put, [{ kind: "patient", key: "jan", fields: { weight: 81 } }]);
  assert.equal(await w.inside(`log.at(-1)`), "refused");
});

test("what is put, kept and removed at one press is one act, with the words it was given", async () => {
  await show();
  await w.inside(`window.go = () => A.act("A new street for Jan", () => { const key = A.put("street", null, { name: "Mill Road" }); A.put("patient", "jan", { street: key }); A.put("patient", "jan", { weight: 82 }); A.keep("patient", "eva"); A.remove("patient", "ida"); return key; }); 1`);
  await w.pressOn("#go", 200);
  const act = await last("act");
  assert.equal(act.says, "A new street for Jan");
  assert.deepEqual(act.put, [{ kind: "street", key: "mill-road", fields: { name: "Mill Road" } }, { kind: "patient", key: "jan", fields: { street: "mill-road", weight: 82 } }]);
  assert.deepEqual([act.keep.map((r) => [r.key, r.fields]), act.remove], [[["eva", { weight: 60 }]], ["patient:ida"]]);
});

test("a press takes only its own fields out of what is assumed", async () => {
  const two = structuredClone(CASE);
  two.records[0].guessed = ["weight", "seen"];
  await show({}, { case: two, html: PAGE });
  assert.deepEqual(await w.inside(`A.get("patient", "eva").assumed`), ["weight", "seen"]);
  await w.pressOn(`[data-record="patient:eva"] button`, 200);
  assert.deepEqual(await w.inside(`A.get("patient", "eva").assumed`), ["weight"]);
});

const ROWS = `<style>#rows button{display:block;height:44px;width:200px}</style><div id="rows"></div><script>
window.A = athena; athena.on(draw); draw();
function draw() { document.getElementById("rows").replaceChildren(...athena.list("patient", (r) => r.weight !== 1).map((r) => athena.el("p", { style: { margin: "0" } }, athena.el("i", { "data-record": "patient:" + r.key }, r.name), athena.el("button", { id: "b-" + r.key, onclick: () => { athena.put("patient", r.key, { weight: 1 }); const b = document.querySelector("#rows button"); b?.focus(); } }, "Done")))); }
</script>`;
// the button stands beside what is marked as the record, as on a real page
test("the second press of an impatient hand is not for the row that slid under it, also of a button beside its row", async () => {
  const done = () => w.inside(`A.list("patient", (r) => r.weight === 1).length`), fresh = () => show({}, { case: CASE, html: ROWS });
  const [first, next] = await fresh().then(() => w.inside(`[...document.querySelectorAll("#rows button")].map((b) => "#" + b.id)`)), at = await w.where(first);
  const all = await w.inside(`A.list("patient").length`);
  assert.ok(all > 2);
  for (const wait of [30, 120, 150]) {
    await fresh();
    for (let i = 0; i < 3; i++) await w.press(...at, wait);
    assert.equal(await done(), 1, `${wait} ms`);
  }
  // a hand that waits for it goes on in the same place, and one that goes on elsewhere need not wait
  await fresh(); await w.press(...at, 750); await w.press(...at, 200);
  assert.equal(await done(), 2);
  await fresh(); const second = await w.where(next); await w.press(...second, 30); await w.press(...at, 200);
  assert.equal(await done(), 2);
  // by keyboard the focus moves on to the next row
  await fresh(); await w.press(700, 700, 60); await w.inside(`document.querySelector("#rows button").focus(); 1`); await w.key("Enter"); await sleep(60); await w.key("Enter"); await sleep(200);
  assert.equal(await done(), 1);
  await sleep(500); await w.key("Enter"); await sleep(200);
  assert.equal(await done(), 2);
});
test("two presses on the same row both count", async () => {
  await show({}, { case: CASE, html: `<p data-record="patient:jan"><button id="b">More</button></p><script>window.A = athena; document.getElementById("b").onclick = () => athena.put("patient", "jan", { weight: athena.get("patient", "jan").weight + 1 });</script>` });
  const was = await w.inside(`A.get("patient", "jan").weight`);
  await w.pressOn("#b", 30); await w.pressOn("#b", 200);
  assert.equal(await w.inside(`A.get("patient", "jan").weight`), was + 2);
});

test("what is not kept goes back, and what is kept stands as the window says", async () => {
  await show();
  await w.inside(`window.go = () => A.put("patient", "jan", { weight: 99 }); 1`);
  await w.pressOn("#go", 150);
  assert.equal(await w.inside(`A.figure("kilos").value`), 229);
  await w.tell({ type: "answer", id: (await last("act")).id, what: "not_sent" });
  await sleep(60);
  assert.equal(await w.inside(`A.figure("kilos").value`), 210);
  await sleep(800);
  await w.pressOn("#go", 150);
  await w.tell({ type: "answer", id: (await last("act")).id, what: "kept", rows: [row("patient", "jan", { name: "Jan", weight: 90 })], removed: [] });
  await sleep(60);
  assert.equal(await w.inside(`A.figure("kilos").value`), 220);
});

test("a careful field says what it held, so that the window can ask", async () => {
  await show();
  await w.inside(`window.go = () => A.put("patient", "eva", { allergy: "" }); 1`);
  await w.pressOn("#go", 150);
  const act = await last("act");
  assert.deepEqual(act.asks, [{ of: "patient:eva", title: "Eva", field: "allergy", held: "penicillin" }]);
  assert.deepEqual(act.put, [{ kind: "patient", key: "eva", empty: ["allergy"] }]);
});

test("a second press on the same spot, after a change moved another record there, is not taken", async () => {
  await show();
  const [x, y] = await w.where(`[data-record="patient:eva"] button`);
  await w.press(x, y, 60);
  assert.equal(await w.inside(`document.querySelector("[data-record]").dataset.record`), "patient:jan"); // he moved up under the pointer
  await w.press(x, y, 200);
  assert.deepEqual((await w.heard("act")).flatMap((a) => a.put.map((r) => r.key)), ["eva"]);
  await sleep(700);
  await w.press(x, y, 200);
  assert.deepEqual((await w.heard("act")).flatMap((a) => a.put.map((r) => r.key)), ["eva", "jan"]);
});

test("a quick second press does not take the button that came in the place of the first, though nothing was changed yet", async () => {
  await show();
  await w.inside(`window.go = () => { const b = $("go"); b.textContent = "Try 3 seats"; b.onclick = () => { b.textContent = "Change it to 3 seats"; b.onclick = () => A.set("seats", 3); }; }; 1`);
  await w.pressOn("#go", 800);
  const [x, y] = await w.where("#go");
  await w.press(x, y, 60);
  await w.press(x, y, 200);
  assert.equal((await w.heard("act")).length, 0);
  await sleep(700);
  await w.press(x, y, 200);
  assert.deepEqual((await last("act")).put, [{ kind: "value", key: "seats", fields: { value: 3 } }]);
});

test("a new record may say all of what it is, and one that stands only what the page was signed for", async () => {
  const two = structuredClone(CASE);
  two.promise.changes.street = ["+"];
  await show({}, { case: two, html: PAGE });
  await w.inside(`window.go = () => A.put("street", null, { name: "Mill Road" }); 1`);
  await w.pressOn("#go", 200);
  assert.deepEqual((await last("act")).put[0].fields, { name: "Mill Road" });
  await sleep(700);
  await w.inside(`window.go = () => A.put("street", "long-lane", { name: "Other" }); 1`);
  await w.pressOn("#go", 200);
  assert.match(await w.inside(`log.at(-1)`), /does not say that it changes "street.name"/);
  assert.equal((await w.heard("act")).length, 1);
});

test("drawing again keeps the keyboard, the line that is being typed and the cursor in it", async () => {
  await show();
  await w.pressOn(`[data-record="patient:jan"] input`);
  await w.inside(`document.activeElement.setSelectionRange(1, 1); 1`);
  await w.type("5");
  await w.tell({ type: "records", rows: [row("patient", "ida", { name: "Ida", often: "every day", weight: 70 })], removed: ["patient:eva"] });
  await sleep(80);
  assert.deepEqual(await w.inside(`[document.activeElement.value, document.activeElement.selectionStart, document.activeElement.closest("[data-record]").dataset.record]`), ["850", 2, "patient:jan"]);
  await w.pressOn("#go", 200);
  assert.deepEqual((await last("act")).put, [{ kind: "patient", key: "jan", fields: { weight: 850 } }]);
});

test("what Athena carries on waits while somebody types", async () => {
  await show();
  await w.pressOn("#line");
  await w.tell({ type: "carried", rows: [row("patient", "jan", { name: "Jan", often: "every day", weight: 10 })], removed: [] });
  await sleep(80);
  assert.equal(await w.inside(`A.get("patient", "jan").weight`), 80);
  await w.press(700, 700, 200);
  assert.equal(await w.inside(`A.get("patient", "jan").weight`), 10);
  assert.equal(await w.inside(`document.querySelector('[data-record="patient:jan"]').hasAttribute("data-carried")`), true);
});

test("what changed is brought into sight, clear of what the window lays over the page, or the window hears that it is elsewhere", async () => {
  const jan = row("patient", "jan", { name: "Jan", often: "every day", weight: 10 });
  const asks = async (rows, until) => {
    await w.tell({ type: "carried", rows, removed: [] });
    await w.tell({ type: "sight", until });
    for (let i = 0; i < 100 && !(await last("lit")); i++) await sleep(50);
    const { here, seen, of } = await last("lit");
    return [here, seen, of];
  };
  await show({}, { case: CASE, html: PAGE.replace('<div id="list">', '<div style="height:1500px"></div><div id="list">') });
  assert.deepEqual(await asks([jan], 400), [true, true, "patient:jan"]);
  const at = await w.inside(`(() => { const r = document.querySelector('[data-record="patient:jan"]').getBoundingClientRect(); return [r.top, r.bottom]; })()`);
  assert.ok(at[0] > 0 && at[1] < 400, String(at));
  await show();
  assert.deepEqual(await asks([jan], 20), [true, false, "patient:jan"]); // it cannot be moved up: the window makes room
  await show();
  assert.deepEqual(await asks([row("street", "long-lane", { name: "Longer Lane" })], 400), [false, false, "street:long-lane"]);
});

test("the window's answer is given a place beside what changed, over the least, and learns nothing else of the page", async () => {
  const html = '<style>body{margin:0}#jan{position:absolute;inset:200px auto auto 40px;width:300px;height:60px}#words{position:absolute;inset:200px auto auto 360px;width:700px;font-size:20px;height:200px;overflow:hidden}</style><p id="jan" data-record="patient:jan">Jan</p><p id="words">' + "Many words stand here. ".repeat(40) + "</p>";
  await show({}, { case: CASE, html });
  await w.tell({ type: "carried", rows: [row("patient", "jan", { name: "Jan", often: "every day", weight: 10 })], removed: [] });
  await w.tell({ type: "sight", until: 600, answer: [500, 80] });
  for (let i = 0; i < 100 && !(await last("lit")); i++) await sleep(50);
  const { type, id, ...told } = await last("lit");
  assert.deepEqual([type, typeof id, Object.keys(told).sort()], ["lit", "number", ["at", "here", "of", "seen"]]);
  const [x, y, wide, high] = told.at;
  assert.ok(y + high <= 200 || y >= 260, String(told.at)); // not over it
  assert.ok(y + high <= 200 || y >= 400 || x + wide <= 360, String(told.at)); // nor over the words
  assert.ok(Math.min(Math.abs(y - 260), Math.abs(200 - y - high)) < 40, String(told.at)); // and close by
  // what changed is in another view: not in the middle of the words either
  await w.tell({ type: "carried", rows: [row("patient", "nobody-shows", { name: "Eva", often: "every day", weight: 9 })], removed: [] });
  const n = (await w.heard("lit")).length;
  await w.tell({ type: "sight", until: 600, answer: [500, 80] });
  for (let i = 0; i < 100 && (await w.heard("lit")).length === n; i++) await sleep(50);
  const off = await last("lit"), [, top, , tall] = off.at;
  assert.ok(!off.seen && (top + tall <= 200 || top >= 400), String(off.at));
});

test("the window hears of the records it names whether they can be seen, and whether a place has no words", async () => {
  const asks = async (of, at) => { const n = (await w.heard("there")).length; await w.tell({ type: "there", of, at }); for (let i = 0; i < 100 && (await w.heard("there")).length === n; i++) await sleep(50); const { seen, clear } = await last("there"); return [seen, clear]; };
  await show();
  const r = await w.inside(`(() => { const r = document.querySelector('[data-record="patient:jan"]').getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; })()`);
  const off = { left: 0, top: 5000, right: 10, bottom: 5100 };
  assert.deepEqual(await asks(["patient:jan", "patient:nobody", 'x:"]'], off), [[true, false, false], true]);
  assert.deepEqual(await asks(["patient:jan"], r), [[true], false]);
  assert.deepEqual(await asks(["patient:nobody"], r), [[false], false]); // whatever words they are
  await show({}, { case: CASE, html: PAGE.replace('<div id="list">', '<div style="height:1500px"></div><div id="list">') });
  assert.deepEqual((await asks(["patient:jan"], off))[0], [false]); // one would have to scroll
});

test("what is assumed is marked, whatever the page does", async () => {
  await show();
  // the line is under the very words that were drafted, and no box stands around the record
  assert.deepEqual(await w.inside(`(() => { const e = document.querySelector('[data-record="patient:eva"]'); return [[...CSS.highlights.get("athena-draft")].filter((r) => e.contains(r.startContainer)).map(String).length > 0, getComputedStyle(e, "::highlight(athena-draft)").textDecorationStyle, getComputedStyle(e).outlineStyle]; })()`), [true, "dotted", "none"]);
  assert.deepEqual(await w.inside(`(() => { const e = document.querySelector('[data-record="patient:eva"]'), k = document.getElementById("kilos"); return [e.hasAttribute("data-assumed"), e.title, k.hasAttribute("data-assumed"), k.title]; })()`), [true, "Drafted by Athena", true, "Rests on 1 drafted by Athena"]);
  await w.inside(`document.querySelector('[data-record="patient:eva"]').removeAttribute("data-assumed"); 1`);
  await sleep(120);
  assert.equal(await w.inside(`document.querySelector('[data-record="patient:eva"]').hasAttribute("data-assumed")`), true);
});

test("days, numbers and times are read as people write them, and asked about when they mean two things", async () => {
  await show();
  const read = (what, words) => w.inside(`(() => { const r = A.read(${JSON.stringify(what)}, ${JSON.stringify(words)}); return r.value ?? (r.ask ? "?" : "nothing"); })()`);
  for (const [words, value] of [["2027-01-25", "2027-01-25"], ["25.1.", "2027-01-25"], ["3/2", "2027-02-03"], ["25 January", "2027-01-25"], ["Jan 25, 2028", "2028-01-25"], ["today", DAY], ["tomorrow", "2027-01-12"], ["friday", "2027-01-15"], ["mon 25 jan", "2027-01-25"], ["next friday", "?"], ["about ten", "?"], ["", "?"], ["31.2.", "?"], ["tue 25 jan", "?"]])
    assert.equal(await read("day", words), value, words);
  for (const [words, value] of [["1250", 1250], ["1 250", 1250], ["1,5", 1.5], ["1.5", 1.5], ["1,250", "?"], ["1.250.000", 1250000], ["-3", -3], ["12 kg", 12], ["€ 40", 40], ["about ten", "?"], ["", "?"], ["ten", "?"]])
    assert.equal(await read("number", words), value, words);
  for (const [words, value] of [["8:30", "08:30"], ["8.30", "08:30"], ["8pm", "20:00"], ["12 am", "00:00"], ["8", "?"], ["25:00", "?"]]) assert.equal(await read("time", words), value, words);
});

test("the field for a day is typed as people write days or picked from a month", async () => {
  await show();
  await w.pressOn(".athena-day-line");
  await w.type("next friday");
  await w.key("Enter");
  await sleep(60);
  assert.deepEqual([await w.inside(`document.querySelector(".athena-day-ask").textContent`), (await w.heard("act")).length], ["Which day is meant?", 0]);
  await w.pressOn(".athena-day-pick");
  await w.key("ArrowRight");
  await w.key("Enter");
  await sleep(150);
  assert.deepEqual((await last("act")).put, [{ kind: "patient", key: "jan", fields: { fixed: "2027-01-12" } }]);
  assert.match(await w.inside(`document.querySelector(".athena-day-line").value`), /12/);
});

test("something is dragged with the hand, slowly, and with the keyboard", async () => {
  await show();
  const [x, y] = await w.where("#held"), to = await w.where("#b");
  await w.mouse("mouseMoved", x, y);
  await w.mouse("mousePressed", x, y, { buttons: 1 });
  for (let i = 1; i <= 12; i++) {
    await w.mouse("mouseMoved", x + ((to[0] - x) * i) / 12, y + ((to[1] - y) * i) / 12, { buttons: 1 });
    await sleep(60);
  }
  assert.equal(await w.inside(`document.querySelector(".athena-voice").textContent`), "Jan: Jan on Tuesday");
  await w.mouse("mouseReleased", ...to);
  await sleep(150);
  assert.deepEqual((await last("act")).put, [{ kind: "patient", key: "jan", fields: { fixed: "2027-01-12" } }]);
  await w.inside(`document.getElementById("held").focus(); 1`);
  await w.key(" ");
  await w.key("ArrowDown");
  await w.key("ArrowDown");
  await w.key(" ");
  await sleep(150);
  assert.equal((await w.heard("act")).length, 2);
  assert.equal((await last("act")).put[0].fields.fixed, DAY);
});

test("ask, propose and out wait for a press, and the page learns what became of them", async () => {
  await show();
  assert.match(await w.inside(`(() => { try { A.ask("?"); } catch (e) { return e.message; } })()`), /waits for a press/);
  await w.inside(`window.go = () => { window.mail = A.propose({ what: "Ask Jan", to: "Jan", words: "On 2027-01-12, at long-lane?", checks: ["He is free"], done: ["patient", "jan", { fixed: "2027-01-12" }] }); mail.then((x) => { window.became = x; }); return mail.what; }; 1`);
  await w.pressOn("#go", 150);
  const asked = await last("propose");
  assert.equal(await w.inside(`log.at(-1)`), "waiting");
  assert.equal(asked.words, "On Tue 12 Jan, at Long Lane?");
  await w.tell({ type: "answer", id: asked.id, what: "copied" });
  await sleep(60);
  assert.deepEqual(await w.inside(`[mail.what, became]`), ["copied", "copied"]);
  await w.inside(`window.two = () => A.out({ name: "Visits 2027-01-11/1", as: "calendar", days: [{ title: "long-lane", day: "2027-01-12" }] }).what; 1`);
  await w.pressOn("#two", 150);
  const out = await last("out");
  assert.deepEqual([out.name, out.days], ["Visits Mon 11 Jan", [{ title: "Long Lane", day: "2027-01-12" }]]);
});

test("Ctrl and Z is Undo on the page, and belongs to a field while one is typed in", async () => {
  await show();
  await w.press(700, 700);
  await w.key("z", 2);
  await sleep(60);
  assert.equal((await w.heard("undo")).length, 1);
  await w.pressOn("#line");
  await w.type("abc");
  await w.key("z", 2);
  await sleep(60);
  assert.equal((await w.heard("undo")).length, 1);
  assert.match(await w.inside(`(() => { try { A.undo(); return "undone"; } catch (e) { return e.message; } })()`), /undone|press/);
});

test("the cursor never starts in a line that holds something", async () => {
  await show({}, { case: CASE, html: `${PAGE}<script>setTimeout(() => $("full").focus(), 60)</script>` });
  await w.page.eval(`document.querySelector("iframe").focus()`);
  await sleep(200);
  assert.notEqual(await w.inside(`document.activeElement.id`), "full");
  await w.pressOn("#full");
  assert.equal(await w.inside(`document.activeElement.id`), "full");
});

test("a record shows its past when it is pressed long, by its menu and by the menu key", async () => {
  await show();
  const [x, y] = await w.where(`[data-record="patient:eva"] span`);
  await w.mouse("mouseMoved", x, y);
  await w.mouse("mousePressed", x, y, { buttons: 1 });
  await sleep(800);
  await w.mouse("mouseReleased", x, y);
  assert.deepEqual([(await last("past")).of, (await last("past")).title, (await last("past")).last], ["patient:eva", "Eva", { field: "seen", day: "2027-01-10" }]);
  await w.mouse("mousePressed", x, y, { button: "right", buttons: 2 });
  await w.mouse("mouseReleased", x, y, { button: "right" });
  await sleep(60);
  assert.equal((await w.heard("past")).length, 2);
});

test("the day turns, the light turns, and her words come with today's numbers", async () => {
  await show();
  await w.inside(`window.lights = []; A.onLook((l) => lights.push(l)); 1`);
  await w.tell({ type: "day", day: "2027-01-12" });
  await w.tell({ type: "look", look: "light", dress: { ground: "rgb(1, 2, 3)" } });
  await w.tell({ type: "says", words: [{ text: "Now {room} and {nothing}.", about: ["patient:eva"] }, { text: "Weight {kilos}.", about: [] }] });
  await sleep(80);
  assert.deepEqual(await w.inside(`[A.today, A.look, lights, getComputedStyle(document.body).backgroundColor, document.querySelector("[data-says]").textContent]`), ["2027-01-12", "light", ["light"], "rgb(1, 2, 3)", "Weight 210."]);
});

test("on a trial everything is tried on a copy, Undo included, and nothing is told as done", async () => {
  await show({ trial: "one" });
  assert.equal(await w.inside(`typeof window.__athenaIn`), "undefined"); // the frame's own checks took it before her code
  await w.pressOn(`[data-record] button`, 150);
  const seen = await w.inside(`A.list("patient")[0].seen`);
  assert.equal(seen, DAY);
  await sleep(100);
  await w.press(700, 700);
  await w.key("z", 2);
  await sleep(60);
  assert.equal(await w.inside(`A.list("patient")[0].seen`), "2027-01-10");
});

test("what comes out of a division is said for a person, the exact number behind it, and what was entered as it was entered", async () => {
  const own = { ...CASE.own, values: [...CASE.own.values, { key: "start", label: "start", type: "day" }, { key: "half", label: "tablets", type: "number" }], figures: [...CASE.own.figures,
    { key: "weeks", label: "weeks", unit: "weeks", says: "", states: { known: "{n} garage weeks left" }, rule: { divide: [{ days_to: { value: "start" } }, 7] } },
    { key: "trips", label: "trips", unit: "pieces", says: "", states: { known: "It takes {n} trips" }, rule: { divide: [{ sum: "patient", of: ["weight"] }, 16] } },
    { key: "tablets", label: "tablets", says: "", states: { known: "{n} tablets" }, rule: { value: "half" } }] };
  const promise = { ...CASE.promise, figures: ["room", "kilos", "weeks", "trips", "tablets"] };
  const page = (language) => ({ case: { ...CASE, own: { ...own, language, figures: own.figures.map((f) => (f.key === "trips" && language === "ar" ? { ...f, unit: "قطع" } : f)) }, promise, records: [...CASE.records, row("value", "start", { value: "2027-04-16" }), row("value", "half", { value: 0.5 })], says: { day: DAY, turn: 1, words: [{ text: "{trips} trips in {weeks} weeks.", about: [] }] } }, html: PAGE.replace("const paint = () => {", `const paint = () => { for (const k of ["weeks", "trips", "tablets"]) { let e = $("f-" + k); if (!e) document.body.prepend((e = A.el("p", { id: "f-" + k, "data-figure": k }))); e.textContent = A.figure(k).in_words; }`) });
  await show({}, page("en"));
  const said = () => w.inside(`["weeks", "trips", "tablets"].map((k) => [$("f-" + k).textContent, $("f-" + k).title])`);
  assert.deepEqual(await said(), [["13 garage weeks left", "13.57"], ["It takes about 13 trips", "13.13. Rests on 1 drafted by Athena"], ["0.5 tablets", ""]]);
  assert.equal(await w.inside(`A.figure("weeks").value.toFixed(3)`), "13.571");
  assert.equal(await w.inside(`document.querySelector("[data-said]").textContent`), "About 13 trips in 13 weeks.");
  await show({}, page("ar"));
  assert.equal((await said())[1][0], "It takes نحو 13 trips");
});

test("Arabic calls a month as the country of the project does, and reads both names", async () => {
  for (const [region, name] of [["JO", "كانون الثاني"], ["EG", "يناير"]]) {
    await show({}, { case: { ...CASE, own: { ...CASE.own, language: "ar", region } }, html: PAGE });
    assert.ok((await w.inside(`(() => { const f = A.field("day", { label: "x", value: "2027-01-07" }); return f.querySelector("input").value; })()`)).includes(name), region);
    const read = (words) => w.inside(`A.read("day", ${JSON.stringify(words)}).value ?? "?"`);
    assert.equal(await read("7 يناير"), "2027-01-07");
    if (region === "JO") for (const [words, value] of [["7 كانون الثاني", "2027-01-07"], ["31 كانون الأول", "2027-12-31"], ["31 كانون", "?"]]) assert.equal(await read(words), value, words);
  }
});

test("no page can speak on the private line, or take the marks and the walls down", async () => {
  await show();
  const tried = await w.inside(`(() => { const out = []; const t = (n, f) => { try { out.push([n, f()]); } catch (e) { out.push([n, e.name]); } };
    t("athena", () => { window.athena = {}; return typeof athena.put; }); t("frozen", () => { "use strict"; athena.put = 1; return typeof athena.put; });
    t("port", () => { let got = 0; const p = MessagePort.prototype.postMessage; MessagePort.prototype.postMessage = function (...a) { got++; return p.apply(this, a); }; A.today; return got; });
    t("boot", () => String(document.getElementById("athena-boot"))); t("parse", () => { JSON.stringify = () => "{}"; Array.prototype.map = Array.prototype.map; return "tried"; });
    t("clipboard", () => document.execCommand("copy")); t("fetch", () => typeof fetch); t("rtc", () => typeof RTCPeerConnection); t("storage", () => localStorage.length); t("eval", () => (0, eval)("1")); return out; })()`);
  assert.deepEqual(Object.fromEntries(tried), { athena: "function", frozen: "TypeError", port: 0, boot: "null", parse: "tried", clipboard: false, fetch: "undefined", rtc: "undefined", storage: "SecurityError", eval: "EvalError" });
  assert.equal(await w.inside(`(() => { const s = document.createElement("script"); s.textContent = "window.late = 1"; document.body.append(s); document.body.insertAdjacentHTML("beforeend", "<img src=x onerror='window.late = 2'>"); return new Promise((d) => setTimeout(() => d(String(window.late)), 200)); })()`), "undefined");
});

/** Her code sits in every function of the browser the bridge could call, and in each looks at the event that is running
 *  at who called it and at the stack. */
const SPY = `<script>(() => {
  const mine = Object.getOwnPropertyDescriptor(window, "event")?.get, Port = MessagePort, apply = Reflect.apply, text = Function.prototype.toString, has = String.prototype.includes;
  const hers = [...document.scripts].map((s) => s.textContent).filter((t) => !t.includes("athena" + "-boot")).join("\\n"), ofHers = (fn) => { const t = apply(text, fn, []); return apply(has, t, ["[native code]"]) || apply(has, hers, [t]); };
  window.caught = []; let inside = false, calls = 0; window.spied = () => calls;
  const is = (x, how) => { if (x instanceof Port) { window.P = x; if (caught.length < 400) caught.push(how); } };
  const look = (how) => { if (inside || !window.armed) return; inside = true; calls++; try { { const e = mine && apply(mine, window, []); if (e) { is(e.target, how); is(e.currentTarget, how); is(e.srcElement, how); } }
    const was = Error.prepareStackTrace; Error.prepareStackTrace = (_, sites) => sites; const sites = new Error().stack; Error.prepareStackTrace = was;
    for (const s of Array.isArray(sites) ? sites : []) { const t = s.getThis?.(), fn = s.getFunction?.(); is(t, how + " this"); if (t && t !== window && typeof t.yours === "function" && caught.length < 400) caught.push(how + " got its inner side"); if (fn && !ofHers(fn) && caught.length < 400) caught.push(how + " got the function " + fn.name); } } catch {} inside = false; };
  for (const [name, on] of Object.entries({ Object, Reflect, JSON, Math, Array, Promise, ObjectP: Object.prototype, ArrayP: Array.prototype, StringP: String.prototype, NumberP: Number.prototype, FunctionP: Function.prototype, MapP: Map.prototype, SetP: Set.prototype, PromiseP: Promise.prototype, RegExpP: RegExp.prototype, IntlP: Intl.DateTimeFormat.prototype, ElementP: Element.prototype, NodeP: Node.prototype, DocumentP: Document.prototype, TargetP: EventTarget.prototype, PortP: Port.prototype, EventP: Event.prototype, MessageP: MessageEvent.prototype }))
    for (const key of Reflect.ownKeys(on)) { const d = Object.getOwnPropertyDescriptor(on, key), old = d.value; if (typeof old !== "function" || key === "constructor" || !d.configurable && !d.writable) continue; const how = name + "." + String(key); const spy = function (...a) { look(how); is(this, how + " called on it"); return new.target ? Reflect_construct(old, a) : apply(old, this, a); }; spy.__hers = true; try { on[key] = spy; } catch {} }
  function Reflect_construct(o, a) { return new o(...a); }
  for (const key of ["type", "id", "what", "rows", "removed", "ports", "transfer", "then", "toJSON"]) Object.defineProperty(Object.prototype, key, { configurable: true, get() { look("get " + key); is(this, "get " + key); return undefined; }, set(v) { look("set " + key); Object.defineProperty(this, key, { value: v, writable: true, enumerable: true, configurable: true }); } });
  for (const name of ["setTimeout", "requestAnimationFrame", "queueMicrotask", "String", "Number"]) { const old = window[name]; const spy = function (...a) { look(name); return apply(old, window, a); }; spy.__hers = true; Object.assign(spy, { fromCharCode: String.fromCharCode, isFinite: Number.isFinite, isNaN: Number.isNaN }); window[name] = spy; }
  athena.on(() => look("athena.on")); athena.onLook(() => look("athena.onLook"));
})();</script>`;
test("her code never gets hold of the private line, whatever of the browser's it puts itself in place of", async () => {
  await show({}, { case: CASE, html: `${PAGE}${SPY}` });
  await w.inside(`window.go = () => { A.put("patient", "jan", { weight: 81 }); A.ask("Is that right?"); }; 1`);
  const go = await w.where("#go");
  await w.inside("window.armed = true; 1"); // from here on: what the test itself asks of the page is not the bridge's
  await w.press(...go, 200);
  await w.tell({ type: "answer", id: (await last("ask")).id, what: "sent" });
  await w.tell({ type: "answer", id: (await last("act")).id, what: "kept", rows: [row("patient", "jan", { name: "Jan", often: "every day", weight: 81 })], removed: [] });
  for (const m of [{ type: "records", rows: [row("street", "new", { name: "New" })] }, { type: "carried", rows: [row("street", "newer", { name: "Newer" })], removed: [] }, { type: "says", words: [{ text: "Hello.", about: [] }] }, { type: "look", look: "light", dress: { ground: "#fff" } }, { type: "day", day: "2027-01-12" }, { type: "yours", yours: true }, { type: "nothing" }]) await w.tell(m);
  await sleep(300);
  assert.deepEqual((await w.heard("error")).map((e) => e.words), []);
  assert.ok((await w.inside("spied()")) > 50);
  assert.deepEqual(await w.inside("[...new Set(caught)]"), []);
  assert.equal(await w.inside(`A.get("street", "newer")?.name`), "Newer");
});

test("what goes over the line is a text, her code cannot rewrite it on its way, and errors do not flood it", async () => {
  await show({}, { case: CASE, html: `${PAGE}<script>Object.prototype.toJSON = function () { return this.type ? { id: 1, type: "press", n: 999 } : this; };</script>` });
  await w.inside(`window.go = () => { A.put("patient", "jan", { weight: 81 }); for (let i = 0; i < 5000; i++) dispatchEvent(new ErrorEvent("error", { message: "x".repeat(300) })); }; 1`);
  await w.pressOn("#go", 300);
  assert.deepEqual(await w.page.eval(`[...new Set(heard.map((m) => m.raw))]`), ["string"]);
  assert.equal((await w.heard("press")).some((p) => p.n === 999), false);
  assert.equal((await w.heard("act")).length, 1);
  const errors = (await w.heard("error")).length;
  assert.ok(errors > 0 && errors <= 40, `${errors} errors`);
});

test("a link is never followed, whatever key is held, wherever it stands and whatever her code took away", async () => {
  const came = [], web = createServer((q, r) => (came.push(q.url), r.writeHead(200, { "content-type": "text/html" }), r.end("outside")));
  await new Promise((done) => web.listen(0, "127.0.0.1", done));
  await browser.send("Browser.setDownloadBehavior", { behavior: "deny" });
  const u = (n) => `http://127.0.0.1:${web.address().port}/${n}`, at = "position:fixed;left:20px;top:20px;width:300px;height:90px;background:teal";
  const links = {
    plain: `<a id="a" href="${u("plain")}" style="${at}">x</a>`,
    shadow: `<div id="h" style="${at}"></div><script>h.attachShadow({ mode: "closed" }).innerHTML = '<a href="${u("shadow")}" style="${at}">x</a>'</script>`,
    drawn: `<svg style="${at}"><a href="${u("drawn")}"><rect width="300" height="90"/></a></svg>`,
    stubborn: `<a id="a" href="${u("stubborn")}" style="${at}">x</a><script>for (const t of ["click", "pointerdown"]) a.addEventListener(t, (e) => e.stopImmediatePropagation(), true); Event.prototype.preventDefault = Event.prototype.composedPath = () => {};</script>`,
  };
  try {
    for (const [, html] of Object.entries(links)) for (const modifiers of [0, 1, 2, 8]) {
      await show({}, { case: CASE, html });
      await w.mouse("mouseMoved", 60, 100);
      await w.mouse("mousePressed", 60, 100, { buttons: 1, modifiers });
      await w.mouse("mouseReleased", 60, 100, { modifiers });
      await sleep(250);
    }
    assert.deepEqual(came, []);
  } finally {
    web.close();
  }
});

test("the kept example stands without an error, by night and by day", async () => {
  for (const look of ["dark", "light"]) {
    await show({ look }, example());
    assert.deepEqual([(await w.heard("error")), await w.inside(`document.documentElement.dataset.look`)], [[], look]);
  }
});

test("a project's own look is worn by either light while the window changes its own; only a page without one takes the window's colours", async () => {
  const theme = {
    name: "Record label", faces: { say: "Archivo", read: "Archivo", figure: "IBM Plex Mono" }, corners: "square", weight: 700, size: 1,
    day: { ground: "#f0f0ec", panel: "#faf9f5", ink: "#19191d", accent: "#ad2c0f", waits: "#5842bc" }, night: { ground: "#19191d", panel: "#28282e", ink: "#f6f5f0", accent: "#ff7959", waits: "#b9abff" },
  };
  const html = `<button id="b">Go</button><script>window.told = []; athena.onLook((look) => told.push(look));</script>`;
  const dress = (ground, more = {}) => ({ ground, panel: "#123456", ink: "#654321", accent: "#00ff00", face: "serif", r: "77px", ...more });
  const worn = () => w.inside(`(() => { const s = getComputedStyle(document.documentElement), v = (n) => s.getPropertyValue(n).trim(); return [document.documentElement.dataset.look, v("--ground"), v("--panel"), v("--r"), document.documentElement.hasAttribute("data-calm"), document.documentElement.style.length]; })()`);
  const turn = async (look, given) => { await w.tell({ type: "look", look, dress: given }); await sleep(150); return worn(); };
  const night = ["dark", "#19191d", "#28282e", "3px"], day = ["light", "#f0f0ec", "#faf9f5", "3px"];
  await show({ look: "dark", dress: dress("#000001") }, { case: CASE, html, theme });
  assert.deepEqual(await worn(), [...night, false, 0]);
  assert.deepEqual(await turn("light", dress("#ffffff")), [...day, false, 0]);
  // another palette by the same light, and with it the wish that nothing moves: that one counts
  assert.deepEqual(await turn("light", dress("#eeeeee", { calm: "1" })), [...day, true, 0]);
  assert.deepEqual(await turn("dark", dress("#000001")), [...night, false, 0]);
  assert.deepEqual(await w.inside(`told`), ["light", "light", "dark"]);
  // opened by day it has its night too
  await show({ look: "light", dress: dress("#ffffff") }, { case: CASE, html, theme });
  assert.deepEqual(await worn(), [...day, false, 0]);
  assert.deepEqual(await turn("dark", dress("#000001")), [...night, false, 0]);
  await show({ look: "dark", dress: dress("#000001") }, { case: CASE, html, theme: null });
  assert.deepEqual((await worn()).slice(0, 5), ["dark", "#000001", "#123456", "77px", false]);
  assert.deepEqual((await turn("light", dress("#ffffff", { calm: "1" }))).slice(0, 5), ["light", "#ffffff", "#123456", "77px", true]);
  assert.deepEqual(await w.heard("error"), []);
});
