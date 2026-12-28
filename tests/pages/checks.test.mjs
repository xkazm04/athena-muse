// What looks at a page before it is shown and uses it afterwards (lumen/pages/frame/checks, src/athena/pages/frame/checks.js):
// silent about a page that is all right, and each fault put into that page is found under its own name. In a real browser.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Page, endAll, startBrowser } from "../../scripts/stage.mjs";
import { check, example, openHost, serveHost, startPage, throwaway } from "../../scripts/frame_stage.mjs";
import { PIECES } from "./pieces.mjs";

const HTML = `<style>
body{padding:16px;font-size:15px}h1{font-size:20px;margin:0 0 8px}button,input{min-height:30px;font-size:15px}input{width:100px}
.row{display:flex;gap:10px;align-items:center;min-height:40px;max-width:900px}.row b{flex:1;min-width:0}.row span{width:150px}#news{min-height:22px;margin:6px 0}
</style>
<h1>Which exam comes first?</h1>
<p><b data-figure="unsized" id="unsized"></b> cannot be sized yet.</p>
<section data-list="exams" id="list"></section>
<p id="news" role="status"></p>
<button id="take">Take the list</button> <button id="mail">Ask the office</button> <button id="more" aria-expanded="false">What counts</button>
<p id="what" hidden>Every exam that is still ahead.</p>
<script>
const { el } = athena, $ = (id) => document.getElementById(id), say = (w) => { $("news").textContent = w; };
const day = (d) => (d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T00:00Z")) : "no day yet");
const pages = (e) => el("input", { type: "text", "aria-label": "Done of " + e.name, value: e.done ?? "", onchange(v) {
  const r = athena.read("number", v.target.value);
  if (r.ask) { say(e.name + ": " + r.ask); return; }
  athena.put("exam", e.key, { done: r.value });
} });
const list = () => athena.shown("exams");
const row = (e) => el("div", { class: "row", "data-record": "exam:" + e.key }, el("b", e.name), el("span", day(e.date)), el("span", e.tries ? e.tries + " tries" : "tries not told"), pages(e),
  el("button", { onclick: () => athena.put("exam", e.key, { tries: (e.tries ?? 0) + 1 }) }, "One more try"));
const draw = () => { athena.draw($("list"), list().map(row)); $("unsized").textContent = athena.figure("unsized").value + " exams"; };
athena.on(draw); draw();
$("take").onclick = () => athena.out({ name: "Exams", as: "text", body: list().map((e) => e.name + ", " + day(e.date)).join("\\n"), list: "exams" });
$("mail").onclick = () => athena.propose({ what: "Ask to move an exam", to: "the exam office", words: "May I move an exam?", checks: [] });
$("more").onclick = () => { $("what").hidden = !$("what").hidden; $("more").setAttribute("aria-expanded", String(!$("what").hidden)); };
</script>`;
/** The check that must speak, and what is changed in the page for it. */
const SEEN = {
  errors: ["athena.on(draw); draw();", 'athena.on(draw); draw(); if (!list().length) list()[0].name;'],
  unpressed: ["athena.on(draw); draw();", 'athena.on(draw); draw(); setTimeout(() => athena.put("exam", "law", { done: 1 }), 50);'],
  small: ["#news{", "#what,h1+p{font-size:11px}#news{"],
  cut: [".row span{width:150px}", ".row span{width:40px;overflow:hidden;white-space:nowrap}"],
  broken: [".row b{flex:1;min-width:0}", ".row b{width:40px;overflow-wrap:anywhere}"],
  lying: ["#news{", "h1{height:2px;margin:0;overflow:visible}#news{"],
  pale: ["#news{", "h1{color:#444}#news{"],
  nameless: ['"aria-label": "Done of " + e.name,', ""],
  wide: ["max-width:900px", "width:1500px"],
  raw: ["day(e.date)), el(", "e.date), el("],
  bad: ['e.tries ? e.tries + " tries" : "tries not told"', 'e.tries + " tries"'],
  lists: ['const list = () => athena.shown("exams");', 'const list = () => athena.shown("exams").slice(1);'],
  figures: ['athena.figure("unsized").value + " exams"', '"17 exams"'],
  unmarked: ["#news{", "[data-assumed]{outline:none!important}#news{"],
  typed_in: ["<h1>Which exam comes first?</h1>", "<h1>Law for pharmacists comes first</h1>"],
  keys: ["athena.on(draw); draw();", 'athena.on(draw); draw(); { const d = document.createElement("div"); d.textContent = "Show all of them"; d.onclick = () => say("All of them stand there."); document.body.append(d); }'],
  veiled: ["athena.on(draw); draw();", 'athena.on(draw); draw(); { const d = document.createElement("div"); d.style = "position:fixed;inset:0"; document.body.append(d); }'],
  bare: ['<p id="news"', '<p>Still to read: <b>413</b> pages</p><p id="news"'],
  beside: ['new Date(d + "T00:00Z")) : "no day yet"', 'new Date(Date.parse(d) - 864e5)) : "no day yet"'],
  minus: ["day(e.date)), el(", 'day(e.date), " ", (Date.parse(athena.today) - Date.parse(e.date)) / 864e5 + " days"), el('],
  markup: ['el("b", e.name)', 'el("b", { onfocus: null }, (() => { const b = el("i"); b.innerHTML = e.name; return b; })())'],
};
const USED = {
  double: ['athena.put("exam", e.key, { tries: (e.tries ?? 0) + 1 }) }, "One more try")', 'athena.put([["exam", "new-1", { name: "Another exam" }], ["exam", "new-2", { name: "Another exam" }]]) }, "One more exam")'],
  dead: ['$("more").onclick = () => {', '{ const b = el("button", { onclick: () => list() }, "Bring it up to date"); document.body.append(b); } $("more").onclick = () => {'],
  focus: ['$("more").onclick = () => {', '$("more").onclick = () => { $("more").blur();'],
  cover: ['$("more").onclick = () => {', '{ const over = () => { const d = el("div", { style: { position: "fixed", inset: "0", background: "#123", padding: "80px" } }, el("h2", "How it is counted"), el("p", "Every exam that is still ahead.")); document.body.append(d); }; document.body.append(el("button", { onclick: over }, "How is it counted?")); } $("more").onclick = () => {'],
  typing: ['$("more").onclick = () => {', '{ const note = el("input", { "aria-label": "A note" }); document.body.append(note, el("button", { onclick: () => { note.value = ""; say("The list is up to date."); } }, "Look again")); } $("more").onclick = () => {'],
  second: ['athena.put("exam", e.key, { tries: (e.tries ?? 0) + 1 }) }, "One more try")', '{ const next = list().find((x) => !x.tries || x.tries < 3); athena.put("exam", next.key, { tries: 5 }); } }, "One more try")'],
  entries: ['if (r.ask) { say(e.name + ": " + r.ask); return; }', "if (r.ask) r.value = 0;"],
  several: ["athena.on(draw); draw();", 'let once = false; athena.on(() => { if (!once) { once = true; draw(); } }); draw();'],
  later: ["athena.on(draw); draw();", 'athena.on(draw); draw(); $("news").textContent = "The first one is in " + Math.round((Date.parse("2027-01-25") - Date.parse(athena.today)) / 864e5) + " days";'],
  leaves: ["body: list().map(", "body: list().slice(1).map("],
  walk: ['$("what").hidden = !$("what").hidden;', '$("what").hidden = !$("what").hidden; $("nothing").focus();'],
};

let host, d, w;
before(async () => {
  host = await serveHost(() => d);
  d = await startPage({ origin: host.origin });
  w = await openHost(await startBrowser(throwaway("edge")), Page, host);
});
after(async () => {
  await w?.close();
  host?.close();
  endAll();
});
const lay = ([from, to] = ["", ""]) => {
  assert.ok(HTML.includes(from), from);
  d.lay({ case: example().case, html: HTML.replace(from, () => to) });
};
const wrong = ({ found }) => found.filter((f) => f.ok === "no").map((f) => `${f.check}: ${f.line}`);

test("a page that is all right is let through, looked at within its time and tried whole", async () => {
  lay();
  const seen = await check(w, "look");
  assert.deepEqual(wrong(seen), []);
  assert.deepEqual(seen.found.filter((f) => f.ok === "not_tried"), []);
  assert.ok(seen.seconds <= 12, `${seen.seconds} s`);
  const used = await check(w, "use");
  assert.deepEqual(wrong(used), []);
  assert.deepEqual(used.found.filter((f) => f.ok === "not_tried"), []);
  assert.ok(used.seconds <= 50, `${used.seconds} s`);
});
for (const name of Object.keys(PIECES))
  test(`no false alarm on a page of another design: ${name}`, async () => {
    d.lay(PIECES[name]);
    const seen = await check(w, "look");
    assert.deepEqual(wrong(seen), []);
    assert.deepEqual(seen.found.filter((f) => f.ok === "not_tried"), []);
    assert.deepEqual(wrong(await check(w, "use")), []);
  });
test("a name out of the records that the code asks for is found too", async () => {
  lay(["const list =", 'const first = () => athena.list("exam").find((e) => e.name === "Law for pharmacists"); const list =']);
  assert.match((await check(w, "look")).found.find((f) => f.check === "typed_in").line ?? "", /Law for pharmacists/);
});
test("a long name that stands out of its box is found, where the names of today fit", async () => {
  lay([".row b{flex:1;min-width:0}", ".row b{flex:none;width:300px;background:#234;white-space:nowrap}"]);
  assert.match((await check(w, "look")).found.find((f) => f.check === "cut").line ?? "", /out of its box.*300 records/);
});
test("Arabic that is laid from the left is found", async () => {
  const { case: case_, html } = PIECES.arabic;
  d.lay({ case: case_, html: html.replace(".week{display:grid;", ".week{direction:ltr;display:grid;") });
  assert.equal((await check(w, "look")).found.find((f) => f.check === "turned").ok, "no");
});
test("something over the page that only Escape closes, or only a button, is found", async () => {
  const over = (more, key) => `{ const over = () => { const d = el("div", { style: { position: "fixed", inset: "0", background: "#123", padding: "80px" } }, el("h2", "How it is counted")${more}); document.body.append(d); ${key} }; document.body.append(el("button", { onclick: over }, "How is it counted?")); } $("more").onclick = () => {`;
  const close = ', el("button", { onclick: () => d.remove() }, "Close")', escape = 'addEventListener("keydown", (e) => { if (e.key === "Escape") d.remove(); });';
  for (const [more, key, line] of [[close, "", /Escape does not close/], ["", escape, /nothing in .* closes it/], [close, escape, null]]) {
    lay(['$("more").onclick = () => {', over(more, key)]);
    const f = (await check(w, "use", 25)).found.find((x) => x.check === "cover");
    if (line) assert.match(f.line ?? "", line);
    else assert.equal(f.ok, "yes", f.line);
  }
});
/** What only an opened view or a paper has wrong: the look goes into each. */
const BELOW = {
  "a raw day on a paper": ["arabic", 'el("td", said(v.on))', 'el("td", v.on)', "raw", /take:door/],
  "a control without a name in a view": ["table", 'el("label", "Lent to", el("input", { id: "who",', 'el("div", el("input", { id: "who",', "nameless", /thing:/],
  "a view that breaks": ["arabic", "said(v.on)), v.note &&", "said(v.on)), v.nothing.at &&", "errors", /visit:/],
  "a door to nowhere": ["table", '"data-takes": "all"', '"data-takes": "none"', "errors", /nothing called/],
};
for (const [name, [piece, from, to, found, line]] of Object.entries(BELOW))
  test(`looked at below the first view: ${name}`, async () => {
    const { case: case_, html } = PIECES[piece];
    assert.ok(html.includes(from), from);
    d.lay({ case: case_, html: html.replace(from, () => to) });
    const all = (await check(w, "look")).found, f = all.find((x) => x.check === found);
    assert.equal(f.ok, "no", JSON.stringify(all.filter((x) => x.ok !== "yes")));
    assert.match(f.line, line);
  });
test("looked at: two labels that run into each other", async () => {
  lay(["<p id=\"news\"", '<p><span style="display:inline-block">Tuesday</span><span style="display:inline-block">Eva</span></p><p id="news"']);
  assert.match((await check(w, "look")).found.find((f) => f.check === "lying").line ?? "", /Tuesday runs into Eva/);
});
for (const [name, change] of Object.entries(SEEN))
  test(`looked at: ${name}`, async () => {
    lay(change);
    const { found } = await check(w, "look");
    assert.equal(found.find((f) => f.check === name).ok, "no", JSON.stringify(found.filter((f) => f.ok !== "yes")));
  });
for (const [name, change] of Object.entries(USED))
  test(`used: ${name}`, async () => {
    lay(change);
    const { found } = await check(w, "use", 25);
    assert.equal(found.find((f) => f.check === name).ok, "no", JSON.stringify(found.filter((f) => f.ok !== "yes")));
  });
/** One thing to drag, and what is wrong with it: nothing, no hand, no keys. */
const DRAG = [`<div class="row"><span id="card">Law</span> <span class="day" id="mon">Monday</span> <span class="day" id="tue">Tuesday</span></div>
<p id="news"`, `;athena.drag($("card"), { what: "Law", onto: ".day", would: (p) => "Law on " + p.textContent, done: (p) => athena.put("exam", "law", { date: p.id === "mon" ? "2027-02-15" : "2027-02-16" }) });
</script>`];
const drags = (own) => HTML.replace('<p id="news"', () => DRAG[0]).replace("</script>", () => own ?? DRAG[1]);
const BY_HAND = `;$("card").draggable = true; for (const p of document.querySelectorAll(".day")) { p.ondragover = (e) => e.preventDefault(); p.ondrop = () => athena.put("exam", "law", { date: "2027-02-15" }); }
</script>`;
for (const [name, own, line] of [["by hand and by keyboard is all right", undefined, null], ["by hand only", BY_HAND, /keyboard/], ["that puts nothing down", DRAG[1].replace(/athena\.put\(.*?\}\)/, "0"), /by hand/]])
  test(`dragging ${name}`, async () => {
    d.lay({ case: example().case, html: drags(own) });
    const found = (await check(w, "use")).found.find((f) => f.check === "dragging");
    if (line) assert.match(found.line ?? "", line);
    else assert.deepEqual(found, { check: "dragging", ok: "yes" });
  });
test("a check that got no answer in time did not look: it is never passed, and the page is not blamed", async () => {
  d.lay({ case: example().case, html: drags(BY_HAND) });
  for (const word of ["look", "use"]) {
    const { found } = await check(w, word, word === "look" ? 12 : 25, 0.0001);
    assert.deepEqual(found.filter((f) => f.ok !== "not_tried"), [], word);
  }
  // the page comes up and what is asked of it afterwards is too late
  for (const word of ["look", "use"]) {
    const { found } = await check(w, word, word === "look" ? 12 : 25, [1, 0.0001]);
    assert.deepEqual(found.filter((f) => f.ok === "yes" && !["errors", "unpressed", "idle"].includes(f.check)), [], word);
    assert.deepEqual(found.filter((f) => f.ok === "no"), [], word);
  }
});
test("a page that stands still is a fault, not a slow computer", async () => {
  lay(["athena.on(draw); draw();", "athena.on(draw); draw(); setTimeout(() => { for (;;); }, 900);"]);
  const { found } = await check(w, "use", 25);
  assert.equal(found.find((f) => f.check === "walk").ok, "no");
});
test("what there was no time for says so", async () => {
  lay();
  const { found } = await check(w, "use", 0.01);
  assert.ok(found.some((f) => f.ok === "not_tried"));
  assert.ok(!found.some((f) => f.ok === "no"));
});
