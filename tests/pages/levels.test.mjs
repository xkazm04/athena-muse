// The levels of a page in the real bridge (src/athena/pages/frame/bridge.js): views and the way back, what is typed and not
// given yet, papers, the ring. In a real browser with real presses and keys: node --test tests/pages/levels.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { Page, ROOT, endAll, sleep, startBrowser } from "../../scripts/stage.mjs";
import { openHost, serveHost, startPage, throwaway } from "../../scripts/frame_stage.mjs";

const DAY = "2027-01-11";
const step = (key, fields, more = {}) => ({ kind: "step", key, fields, source: { origin: "person", day: DAY }, changed: DAY, turn: 1, ...more });
const CASE = {
  sentence: "", day: DAY, began: `${DAY}T08:00:00Z`,
  own: {
    rev: 1, language: "en", region: "GB", values: [], figures: [],
    kinds: [{ key: "step", name: "step", plural: "steps", title: "name", fields: [["name", "words"], ["who", "words"], ["note", "words"], ["day", "day"], ["place", "number"]].map(([key, type]) => ({ key, label: key, type })) }],
    lists: [{ key: "all", label: "all steps", kind: "step", where: [] }],
  },
  records: [step("one", { name: "Dig", place: 1 }), step("two", { name: "Pour", place: 2, note: "slowly" }), step("drafted", { name: "Paint", place: 3, note: "as drafted" }, { guessed: ["note"] })],
  figures: [], lists: [], passed: [], says: { day: DAY, turn: 0, words: [] },
  promise: { bridge: 1, question: "What is next?", answer: "all", reads: { step: ["name", "who", "note", "day", "place"] }, figures: [], lists: ["all"], changes: { step: ["name", "who", "note", "day", "place", "+", "-"] }, leaves: [], open: [], views: [{ name: "home" }, { name: "step", of: "step" }, { name: "deep" }], papers: ["wall", "chat", "days", "money"] },
};
const PAGE = `<style>small{color:rgb(1,2,3)}.row{padding:10px}.long{height:2400px}</style><script>
const { el } = athena; window.made = [];
athena.views({
  home() { made.push("home"); return el("main", el("h1", "The path"), el("div", { class: "rows" }, athena.list("step").sort((a, b) => a.place - b.place).map((s) => el("div", { class: "row", "data-record": "step:" + s.key, "data-opens": "step:" + s.key, "data-moves": s.key }, s.name))),
    el("button", { id: "dead", "data-opens": "nowhere:1" }, "Dead"), el("button", { "data-takes": "wall" }, "For the wall"), el("button", { "data-takes": "chat" }, "To the chat"), el("button", { "data-takes": "days" }, "Days"), el("button", { "data-takes": "money" }, "Money"),
    el("button", { id: "swap", onclick: () => athena.put([["step", "one", { place: 2 }], ["step", "two", { place: 1 }]]) }, "Swap"), el("div", { class: "long" })); },
  step(key) { const s = athena.get("step", key); made.push(key); return el("section", { "data-opened": true }, el("h1", s.name), el("small", { id: "small" }, "small"),
    el("input", { id: "who", "aria-label": "Who", value: s.who ?? "", onchange: (e) => athena.put("step", key, { who: e.target.value }) }),
    el("input", { id: "note", "aria-label": "Note", value: s.note ?? "", onchange: (e) => athena.put("step", key, { note: e.target.value }) }),
    el("button", { id: "deeper", "data-opens": "deep:x" }, "Deeper"), el("button", { id: "other", onclick: () => athena.put("step", "one", { note: "pressed" }) }, "Other"),
    el("form", { id: "new", onsubmit: (e) => { e.preventDefault(); athena.put("step", null, { name: e.target.n.value }); } }, el("input", { name: "n", "aria-label": "New" }), el("button", "Add")),
    el("details", { id: "add" }, el("summary", "Write"), el("form", { onsubmit: (e) => { e.preventDefault(); athena.put("step", key, { note: e.target.w.value }); } }, el("input", { name: "w", "aria-label": "What" }), el("button", "Keep")))); },
  deep() { return el("section", el("h2", "Deeper still"), el("button", { "data-opens": "step:two" }, "And back")); },
}, { home: "The path", step: "A step" });
athena.papers({
  wall: () => ({ name: "For the wall", as: "print", why: "Hangs beside the door.", body: el("div", el("h1", "All steps"), athena.shown("all").map((s) => el("p", s.name))) }),
  chat: () => ({ name: "To the chat", as: "text", body: "Hello, we dig on 2027-01-12." }),
  days: () => ({ name: "Days", as: "calendar", days: [{ title: "Dig", day: "2027-01-12", time: "08:00" }] }),
  money: () => ({ name: "Money", as: "table", head: ["What", "How much"], rows: [["Sand", 1250.5]] }),
});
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
const show = async (html = PAGE, body = {}) => {
  d.lay({ case: CASE, html });
  assert.equal(await w.page.eval(`show(${JSON.stringify(host.at(await d.ticket(body)))})`), "ready");
  await sleep(150);
};
beforeEach(() => show());
const SETTLED = 650; // the movement is over
const at = async () => (await w.inside(`document.querySelector(".a-view").dataset.view + "/" + (document.querySelector(".a-view").dataset.depth ?? 0)`));
const val = (id) => w.inside(`document.getElementById(${JSON.stringify(id)}).value`);
const focus = () => w.inside(`(document.activeElement.id || document.activeElement.name || document.activeElement.className || document.activeElement.dataset.opens || document.activeElement.textContent)`);
const into = async (key = "two") => w.pressOn(`[data-opens="step:${key}"]`, SETTLED);
const elsewhere = async (rows, removed = []) => (await w.tell({ type: "records", rows, removed }), await sleep(120));
const TWO = { name: "Pour", place: 2, note: "slowly" };
const errors = async () => (await w.heard("error")).map((e) => e.words);

test("a press opens, the way back is named, and the window is told where the page stands", async () => {
  await into();
  assert.equal(await at(), "step/1");
  assert.deepEqual(await w.inside(`(() => { const v = document.querySelector(".a-view"), b = document.activeElement; return [v.getAttribute("role"), v.getAttribute("aria-label"), b.tagName, b.getAttribute("aria-label"), b.textContent, b.closest("nav").getAttribute("aria-label")]; })()`), ["region", "Pour", "BUTTON", "Back: The path", "The path", "Back"]);
  assert.equal((await w.heard("view")).at(-1).at, "step:two");
  await w.pressOn(".a-way button", SETTLED);
  assert.deepEqual([await at(), (await w.heard("view")).at(-1).at], ["home/0", "home"]);
});

test("on the way back the focus is where it was pressed and what was scrolled stays scrolled", async () => {
  await w.inside(`document.querySelector(".a-view").scrollTop = 40; 1`);
  await into();
  await w.key("Escape");
  await sleep(SETTLED);
  assert.deepEqual([await w.inside(`document.activeElement.dataset.opens`), await w.inside(`document.querySelector(".a-view").scrollTop`)], ["step:two", 40]);
  await into();
  await w.pressOn("#deeper", SETTLED);
  assert.equal(await at(), "deep/2");
  await w.key("Escape");
  await sleep(SETTLED);
  assert.deepEqual([await at(), await focus()], ["step/1", "deeper"]);
});

test("a view that is open below is gone back to, not opened a second time", async () => {
  await into();
  await w.pressOn("#deeper", SETTLED);
  await w.pressOn(`[data-view=deep] [data-opens]`, SETTLED);
  assert.equal(await at(), "step/1");
});

test("a view whose record is gone gives way to the one below, and nothing is told as broken", async () => {
  await into();
  await elsewhere([], ["step:two"]);
  assert.equal(await at(), "home/0");
  assert.deepEqual(await errors(), []);
});

test("a name with no view does nothing, and is told", async () => {
  await w.pressOn("#dead", SETTLED);
  assert.equal(await at(), "home/0");
  assert.match((await errors()).join(), /nothing called "nowhere:1" opens/);
});

test("typed words outlive a change elsewhere, with the focus and the cursor", async () => {
  await into();
  await w.pressOn("#who");
  await w.type("Zoe");
  await elsewhere([step("one", { name: "Dig deep", place: 1 })]);
  assert.deepEqual([await val("who"), await focus(), await w.inside("document.activeElement.selectionStart")], ["Zoe", "who", 3]);
  assert.equal((await w.heard("act")).length, 0); // half a word is not given because the field was drawn again
  await sleep(1100); // long after the last key as well
  await elsewhere([step("one", { name: "Dig", place: 1 })]);
  assert.equal(await focus(), "who");
  await w.key("Tab");
  await sleep(200);
  assert.deepEqual((await w.heard("act")).map((a) => a.put), [[{ kind: "step", key: "two", fields: { who: "Zoe" } }]]); // and given once when it is left
});

test("the same field changed elsewhere while it is typed in: both are shown", async () => {
  await into();
  await w.pressOn("#who");
  await w.type("Zoe");
  await elsewhere([step("two", { ...TWO, who: "Petra" })]);
  assert.equal(await val("who"), "Zoe");
  assert.deepEqual(await w.inside(`(() => { const n = document.querySelector("[data-now]"); return [n.textContent, document.getElementById("who").getAttribute("aria-describedby") === n.id]; })()`), ["It says now: Petra", true]);
});

test("typed words outlive another view and a press on another button, which is taken", async () => {
  await into();
  await w.pressOn(`#new input`);
  await w.type("Wat");
  await w.pressOn("#deeper", SETTLED);
  await w.key("Escape");
  await sleep(SETTLED);
  assert.equal(await w.inside(`document.querySelector("#new input").value`), "Wat");
  await w.pressOn("#other", 200);
  assert.equal(await w.inside(`document.querySelector("#new input").value`), "Wat");
  assert.deepEqual((await w.heard("act")).at(-1).put, [{ kind: "step", key: "one", fields: { note: "pressed" } }]);
});

test("a field that is left by pressing a button is written, and the button is pressed all the same", async () => {
  await into();
  await w.pressOn("#who");
  await w.type("Zoe");
  await w.pressOn("#other", 300);
  assert.deepEqual((await w.heard("act")).map((a) => a.put.map((r) => [r.key, r.fields])), [[["two", { who: "Zoe" }]], [["one", { note: "pressed" }]]]);
});

test("a form that was given is empty again, and what it held is a record", async () => {
  await into();
  await w.pressOn(`#new input`);
  await w.type("Water");
  await w.key("Enter");
  await sleep(200);
  assert.deepEqual([await w.inside(`document.querySelector("#new input").value`), await w.inside(`athena.get("step", "water").name`)], ["", "Water"]);
});

test("writing opens on a press with the focus in it, outlives a change elsewhere and closes when it was given", async () => {
  await into();
  const open = () => w.inside(`document.getElementById("add").open`);
  await w.pressOn("#add summary", 100);
  assert.deepEqual([await open(), await focus()], [true, "w"]);
  await w.type("Sand");
  await elsewhere([step("one", { name: "Dig", note: "x", place: 1 })]);
  assert.deepEqual([await open(), await w.inside(`document.querySelector("[name=w]").value`)], [true, "Sand"]);
  await w.key("Enter");
  await sleep(200);
  assert.deepEqual([await open(), await w.inside(`athena.get("step", "two").note`), await focus()], [false, "Sand", "Write"]);
});

test("what came from outside while somebody wrote is there as soon as it was given", async () => {
  await into();
  await w.pressOn("#add summary", 100);
  await w.type("Sand");
  await w.tell({ type: "carried", rows: [step("one", { name: "Changed", place: 1 })], removed: [] });
  await sleep(200);
  assert.equal(await w.inside(`athena.get("step", "one").name`), "Dig");
  await w.key("Enter");
  await sleep(300);
  assert.equal(await w.inside(`athena.get("step", "one").name`), "Changed");
});

test("Escape closes the writing first, then goes one level up, and does nothing at home", async () => {
  await into();
  await w.pressOn("#add summary", 100);
  await w.key("Escape");
  await sleep(100);
  assert.deepEqual([await w.inside(`document.getElementById("add").open`), await at()], [false, "step/1"]);
  await w.key("Escape");
  await sleep(SETTLED);
  assert.equal(await at(), "home/0");
  await w.key("Escape");
  await sleep(100);
  assert.equal(await at(), "home/0");
  assert.deepEqual(await errors(), []);
});

test("athena.open and athena.back, and the same from the window", async () => {
  await w.inside(`athena.open("step:one"); 1`);
  await sleep(SETTLED);
  assert.equal(await at(), "step/1");
  await w.inside(`athena.back(); 1`);
  await sleep(SETTLED);
  assert.equal(await at(), "home/0");
  await w.tell({ type: "open", to: "step:two" });
  await sleep(SETTLED);
  assert.equal(await at(), "step/1");
  await w.tell({ type: "back" });
  await sleep(SETTLED);
  assert.equal(await at(), "home/0");
});

test("what is pressed grows into what it opens, and nothing moves for whoever wants it still", async () => {
  // the names stand on both ends while the browser moves one into the other
  await w.inside(`window.moves = []; const old = Element.prototype.animate; Element.prototype.animate = function (...a) { moves.push([this.dataset.moves, a[0][0].translate]); return old.apply(this, a); };
    window.grown = []; new MutationObserver((l) => { for (const m of l) if (m.target.style?.viewTransitionName === "opened") grown.push(m.target.dataset.opens ?? (m.target.hasAttribute("data-opened") ? "what it opens" : "?")); }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["style"] }); 1`);
  await w.pressOn("#swap", 100);
  const moved = await w.inside("moves");
  assert.deepEqual(moved.map((m) => m[0]).sort(), ["one", "two"]);
  await sleep(700);
  await into("one");
  assert.deepEqual(await w.inside("grown.slice(0, 2)"), ["step:one", "what it opens"]);
  await w.tell({ type: "look", look: "dark", dress: { calm: "1" } });
  await w.inside(`grown.length = 0; moves.length = 0; 1`);
  await w.pressOn(".a-way button", 100);
  await sleep(700);
  await w.pressOn("#swap", 100);
  assert.deepEqual([await at(), await w.inside("[grown, moves]")], ["home/0", [[], []]]);
});

test("a press in the middle of the movement is not lost", async () => {
  await w.pressOn(`[data-opens="step:two"]`, 120);
  await w.pressOn("#other", 300);
  assert.equal((await w.heard("act")).length, 1);
});

test("a page's own style wins over the look, however short its selector", async () => {
  await into();
  assert.equal(await w.inside(`getComputedStyle(document.getElementById("small")).color`), "rgb(1, 2, 3)");
});

test("a paper is shown whole with its day in the reader's form, and given only at a press", async () => {
  await w.pressOn(`[data-takes="wall"]`, SETTLED);
  assert.equal(await at(), "take/1");
  const sheet = `document.querySelector(".a-sheet").shadowRoot`;
  assert.deepEqual(await w.inside(`[${sheet}.querySelector(".a-foot").innerText.split("\\n"), [...${sheet}.querySelectorAll("p")].map((p) => p.textContent)]`), [["For the wall", "11 January 2027"], ["Dig", "Pour", "Paint"]]);
  assert.ok(await w.inside(`(() => { const r = document.querySelector(".a-sheet").getBoundingClientRect(); return r.bottom <= innerHeight + 60 && r.width > 400; })()`));
  assert.equal((await w.heard("out")).length, 0);
  await w.pressOn(".a-take [data-main]", 100);
  const [out] = await w.heard("out");
  assert.deepEqual([out.as, out.name], ["print", "For the wall"]);
  assert.match(out.body, /All steps[\s\S]*Dig[\s\S]*11 January 2027/);
  assert.match(out.sheet, /^<div class="sheet"[\s\S]*<h1>All steps<\/h1>/);
  await w.key("Escape");
  await sleep(SETTLED);
  assert.deepEqual([await at(), await focus()], ["home/0", "For the wall"]);
});

test("a message, a calendar and a table are shown whole, days as people write them", async () => {
  for (const [name, says, sent] of [["chat", /Hello, we dig on Tue 12 Jan\./, (o) => o.body], ["days", /12 January 2027\s*08:00\s*Dig/, (o) => o.days[0].day], ["money", /What\s*How much\s*Sand\s*1,250.5/, (o) => o.rows[0][1]]]) {
    await w.pressOn(`[data-takes="${name}"]`, SETTLED);
    assert.match(await w.inside(`document.querySelector(".a-words").innerText`), says);
    await w.pressOn(".a-take [data-main]", 100);
    assert.ok(sent((await w.heard("out")).at(-1)));
    await w.key("Escape");
    await sleep(SETTLED);
  }
  assert.deepEqual((await w.heard("out")).map((o) => o.as), ["text", "calendar", "table"]);
});

test("a list says how many of those it shows are drafts", async () => {
  assert.deepEqual(await w.inside(`[athena.shown("all").length, athena.shown("all").drafts, Object.keys(athena.shown("all")).length]`), [3, 1, 3]);
});

// what is drawn around an element, whichever way a page or the look does it
const ringOf = `(() => { const s = getComputedStyle(document.activeElement), clear = /^rgba\\(.*, 0\\)$|^transparent$/.test(s.outlineColor); return document.activeElement === document.body ? "nothing has the focus" : s.outlineStyle === "none" || s.outlineWidth === "0px" || clear ? "none" : "ring"; })()`;
test("what was pressed with a pointer keeps no ring, also where the frame set the focus; the keyboard has one", async () => {
  const seen = {};
  await w.pressOn("#swap", 700);
  seen.pressed = await w.inside(ringOf);
  await into();
  seen.opened = await w.inside(ringOf);
  await w.pressOn("#who", 60);
  seen.field = await w.inside(ringOf);
  await w.pressOn("#add summary", 100);
  seen.writing = await w.inside(ringOf);
  await w.pressOn(".a-way button", SETTLED);
  seen.back = await w.inside(ringOf);
  assert.deepEqual(seen, { pressed: "none", opened: "none", field: "none", writing: "none", back: "none" });
  await w.key("Tab");
  assert.equal(await w.inside(ringOf), "ring");
  await w.key("Enter");
  await sleep(SETTLED);
  assert.deepEqual([await at(), await w.inside(ringOf)], ["step/1", "ring"]);
  await w.key("Escape");
  await sleep(SETTLED);
  assert.equal(await w.inside(ringOf), "ring");
});
test("a page's own ring is not drawn after a press either", async () => {
  await show(`<style>button:focus{outline:4px solid red}</style>${PAGE}`);
  await w.pressOn("#swap", 700);
  assert.equal(await w.inside(ringOf), "none");
});

test("by keyboard alone: in, write, give, out", async () => {
  await w.press(1300, 740); // nothing is there; the keyboard is the page's now
  await w.key("Tab");
  assert.equal(await w.inside(`document.activeElement.dataset.opens + "/" + document.activeElement.getAttribute("role")`), "step:one/button");
  await w.key("Tab");
  await w.key(" ");
  await sleep(SETTLED);
  assert.equal(await at(), "step/1");
  await w.key("Tab");
  await w.type("Zoe");
  await w.key("Tab");
  await sleep(150);
  assert.deepEqual([await w.inside(`athena.get("step", "two").who`), await focus()], ["Zoe", "note"]);
  await w.key("Escape");
  await sleep(SETTLED);
  assert.deepEqual([await at(), await w.inside(`document.activeElement.dataset.opens`)], ["home/0", "step:two"]);
});

test("the row that was pressed goes, and what stands in its place has the keyboard, however the page draws", async () => {
  for (const [how, wanted] of [["box.replaceChildren(...rows())", "Done Pour"], ["athena.draw(box, rows())", "Done Pour"], ["box.replaceChildren(...rows()); document.getElementById('top').focus()", "top"]]) {
    await show(`<button id="top">top</button><div id="r"></div><script>const { el } = athena, box = document.getElementById("r");
      const rows = () => athena.list("step").map((s) => el("p", { "data-record": "step:" + s.key }, el("button", { onclick: () => athena.remove("step", s.key) }, "Done " + s.name)));
      const paint = () => { ${how}; }; athena.on(paint); paint();</script>`);
    await w.pressOn('[data-record="step:one"] button', 200);
    assert.equal(await w.inside("document.activeElement.textContent"), wanted, how);
  }
});

test("a page that draws itself keeps what is typed and the writing that is open", async () => {
  await show(`<div id="r"></div><script>const { el } = athena, box = document.getElementById("r");
    const paint = () => athena.draw(box, athena.list("step").map((s) => el("details", { id: "d" + s.key, "data-record": "step:" + s.key }, el("summary", s.name), el("form", { onsubmit: (e) => { e.preventDefault(); athena.put("step", s.key, { note: e.target.w.value }); } }, el("input", { name: "w", "aria-label": "w", value: "" }), el("input", { name: "v", "aria-label": "v" }), el("button", "Keep")))));
    athena.on(paint); paint();</script>`);
  await w.pressOn("#dtwo summary", 100);
  await w.type("Sand");
  await w.pressOn("#dtwo [name=v]");
  await elsewhere([step("one", { name: "Dig deep", place: 1 })]);
  assert.deepEqual(await w.inside(`[document.getElementById("dtwo").open, document.querySelector("#dtwo [name=w]").value]`), [true, "Sand"]);
  await w.pressOn("#dtwo button", 150);
  assert.deepEqual(await w.inside(`[document.getElementById("dtwo").open, document.querySelector("#dtwo [name=w]").value, athena.get("step", "two").note]`), [false, "", "Sand"]);
});

test("CALLS.md tells every call there is, and no other; and the look has every name it tells", async () => {
  const told = readFileSync(join(ROOT, "src/athena/pages/CALLS.md"), "utf8"), look = ["look.css", "paper.css", "shell.css", "checks.js"].map((f) => readFileSync(join(ROOT, "src/athena/pages/frame", f), "utf8")).join("\n"), bridge = readFileSync(join(ROOT, "src/athena/pages/frame/bridge.js"), "utf8");
  const names = (text, what) => [...new Set([...text.matchAll(what)].map((m) => m[1]))].sort();
  assert.deepEqual(names(told, /\bathena\.(\w+)/g), await w.inside(`Object.keys(athena).sort()`));
  for (const name of names(told, /(--[a-z][\w-]*)/g)) if (name !== "--c") assert.ok(look.includes(`${name}:`) || look.includes(`var(${name},`), name);
  for (const name of names(told, /\b(data-[a-z]+)/g)) assert.ok(look.includes(`[${name}`) || bridge.includes(`[${name}`), name);
});
