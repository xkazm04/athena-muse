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
  below: ["#news{", "#list{margin-bottom:600px}#news{"],
  raw: ["day(e.date)), el(", "e.date), el("],
  bad: ['e.tries ? e.tries + " tries" : "tries not told"', 'e.tries + " tries"'],
  lists: ['const list = () => athena.shown("exams");', 'const list = () => athena.shown("exams").slice(1);'],
  figures: ['athena.figure("unsized").value + " exams"', '"17 exams"'],
  unmarked: ["#news{", "::highlight(athena-draft){text-decoration:none!important}#news{"],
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
const lay = (...changes) => {
  for (const [from] of changes) assert.ok(HTML.includes(from), from);
  d.lay({ case: example().case, html: changes.reduce((html, [from, to]) => html.replace(from, () => to), HTML) });
};
const wrong = ({ found }) => found.filter((f) => f.ok === "no").map((f) => `${f.check}: ${f.line}`);

// How long it takes says how busy the computer is, so no test here rests on it: each has time to spare, and one that looks for a
// single fault stops where it is found. The time itself is measured apart, with nothing beside it: ATHENA_TIMED=1.
const tried = (word, until) => check(w, word, 400, 6, until);
const fault = async (word, name) => (await tried(word, name)).found.find((f) => f.check === name);

test("a page that is all right is let through and tried whole", async () => {
  lay();
  const seen = await tried("look");
  assert.deepEqual(wrong(seen), []);
  assert.deepEqual(seen.found.filter((f) => f.ok === "not_tried"), []);
  const used = await tried("use");
  assert.deepEqual(wrong(used), []);
  assert.deepEqual(used.found.filter((f) => f.ok === "not_tried"), []);
});
// Whether a page may be shown: checks.opens.
const VIEWS = (n, broken = "") => `<h1>Rooms</h1><script>
const { el } = athena, names = Array.from({ length: ${n} }, (_, i) => "room" + (i + 1));
athena.views({
  home: () => el("main", el("h1", "Rooms"), names.map((r) => el("button", { "data-opens": r }, r))),
  ...Object.fromEntries(names.map((r) => [r, () => { ${broken} return el("section", el("h1", r)); }])),
}, Object.fromEntries(names.map((r) => [r, r])));
</script>`;
test("a page may be shown when it opens, throws nothing, and every place on it comes up, however many there are", async () => {
  lay();
  assert.deepEqual((await tried("opens")).found.filter((f) => f.ok !== "yes"), []);
  d.lay({ case: example().case, html: VIEWS(16) });
  assert.deepEqual((await tried("opens")).found.filter((f) => f.ok !== "yes"), []);
  d.lay({ case: example().case, html: VIEWS(16, 'if (r === "room16") names[99].length;') });
  assert.equal((await tried("opens")).found.find((f) => f.check === "errors").ok, "no");
});
test("a figure that is not the signed one keeps a page back, small words do not, and a notice of the browser is no error", async () => {
  lay(SEEN.figures);
  assert.deepEqual((await tried("opens")).found.filter((f) => f.ok === "no").map((f) => f.check), ["figures"]);
  lay(SEEN.small, ["athena.on(draw); draw();", 'athena.on(draw); draw(); { let n = 0; new ResizeObserver(() => { if (n++ < 3) $("news").style.paddingTop = n * 5 + "px"; }).observe($("news")); }']);
  assert.deepEqual((await tried("opens")).found.filter((f) => f.ok !== "yes"), []);
});
test("that takes 12 seconds to look at and 45 to use, on a computer with nothing else to do", { skip: !process.env.ATHENA_TIMED }, async () => {
  lay();
  const [seen, used] = [await check(w, "look"), await check(w, "use")];
  assert.ok(seen.seconds <= 12 && used.seconds <= 45, `${seen.seconds} s, ${used.seconds} s`);
  assert.deepEqual([...seen.found, ...used.found].filter((f) => f.ok !== "yes"), []);
});
for (const name of Object.keys(PIECES))
  test(`no false alarm on a page of another design: ${name}`, async () => {
    d.lay(PIECES[name]);
    const seen = await tried("look");
    assert.deepEqual(wrong(seen), []);
    assert.deepEqual(seen.found.filter((f) => f.ok === "not_tried"), []);
    assert.deepEqual(wrong(await tried("use")), []);
  });
test("two values given with one press may hold the same word", async () => {
  const kase = structuredClone(example().case);
  kase.own.values.push({ key: "room", label: "The room", type: "words" }, { key: "seat", label: "The seat", type: "words" });
  kase.promise.changes.value = [...(kase.promise.changes.value ?? []), "room", "seat"];
  d.lay({ case: kase, html: `<h1>Where</h1><form id="f"><label>Room <input name="room"></label> <label>Seat <input name="seat"></label> <button>Keep it</button></form><p id="n" role="status"></p><script>
document.getElementById("f").onsubmit = (e) => { e.preventDefault(); const v = (n) => e.target.elements[n].value; for (const n of ["room", "seat"]) if (v(n)) athena.set(n, v(n)); document.getElementById("n").textContent = "Kept."; };
</script>` });
  assert.equal((await tried("use")).found.find((f) => f.check === "double").ok, "yes");
});
test("a card that floats over a page hides words and lies on none, and one that lets them through is found", async () => {
  const over = (ground) => ["#news{", `#over{position:absolute;left:240px;top:0;width:300px;height:200px;padding:8px;${ground}}#news{`];
  const put = ['<p id="news"', '<div id="over"><p style="margin:14px 0">Mon Tue Wed</p><p>Thu Fri Sat</p><p>Sun and more</p></div><p id="news"'];
  const long = ["Which exam comes first?</h1>", "Which exam comes first, and which one can still wait for a while longer than that?</h1>"];
  lay(over("background:#111"), put, long);
  assert.equal((await tried("look")).found.find((f) => f.check === "lying").ok, "yes");
  lay(over(""), put, long);
  assert.equal((await fault("look", "lying")).ok, "no");
});
test("words too near to what is behind them are named with their place, their colours and what is needed", async () => {
  const put = (more) => ['<p id="news"', `${more}<p id="news"`];
  const pale = async (...changes) => (lay(...changes), (await tried("look")).found.find((f) => f.check === "pale"));
  // a name she can write another for, the two colours, how far they stand from each other, and only once for many rows
  const rows = await pale(put(`<div class="late" style="background:#123">${[1, 2, 3].map((n) => `<p style="color:var(--faint)">Row number ${n} waits</p>`).join("")}</div>`));
  assert.equal(rows.ok, "no");
  assert.match(rows.line, /"Row number 1 waits" \(p in div\.late\): --faint #[0-9a-f]{6}, on #112233 is \d\.\d\d:1, 4\.5:1 is needed/);
  assert.doesNotMatch(rows.line, /number 2/);
  // the line that reads and ends where nobody can read it; what stands in a field
  assert.match((await pale(put('<p style="position:relative;width:600px"><i style="position:absolute;inset:0 0 0 300px;background:#eee"></i><span style="position:relative;color:#fff">Half of this line stands on a light ground and half of it does not at all</span></p>'))).line ?? "", /Half of this line.*on #eeeeee/);
  assert.match((await pale(put('<input aria-label="Where" value="The old school" style="width:200px;color:#333;background:#222">'))).line ?? "", /The old school.*on #222222/);
  // a part that is faded fades with its ground: black on white at half is grey on grey
  assert.match((await pale(put('<div style="opacity:.45"><p style="background:#fff;color:#777">It was so last year</p></div>'))).line ?? "", /It was so last year.*faded to/);
});
test("large words need 3:1, and of words over a picture or a run of colours it says that they were not measured", async () => {
  const put = (more) => ['<p id="news"', `${more}<p id="news"`];
  const pale = async (...changes) => (lay(...changes), (await tried("look")).found.find((f) => f.check === "pale"));
  assert.deepEqual(await pale(put('<p style="font-size:24px;color:#777;background:#111">Four of them are left</p>')), { check: "pale", ok: "yes" });
  assert.equal((await pale(put('<p style="font-size:19px;color:#777;background:#111">Four of them are left</p>'))).ok, "no");
  const run = await pale(put('<p style="color:#fff;background:linear-gradient(90deg,#000,#fff)">From night to day</p>'));
  assert.equal(run.ok, "yes");
  assert.match(run.line, /Not measured.*From night to day/);
  // where the best place of the run is not enough, and where the worst one is, nothing is left open
  assert.match((await pale(put('<p style="color:#555;background:repeating-linear-gradient(90deg,#222 0 4px,#333 4px 8px)">Lines behind it</p>'))).line, /too pale.*Lines behind it/);
  assert.deepEqual(await pale(put('<p style="color:#fff;background:repeating-linear-gradient(90deg,#222 0 4px,#333 4px 8px)">Lines behind it</p>')), { check: "pale", ok: "yes" });
  const picture = await pale(put('<div style="position:relative;height:40px"><canvas id="sky" width="300" height="40" style="position:absolute;left:0;top:0"></canvas><p style="position:relative;color:#fff">Over the harbour</p></div>'), ["athena.on(draw); draw();", 'athena.on(draw); draw(); { const c = $("sky").getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, 300, 40); }']);
  assert.equal(picture.ok, "yes");
  assert.match(picture.line, /Not measured.*Over the harbour/);
});
test("a view that was opened is looked at down to its end, and by the other light as well", async () => {
  const views = (css) => `<style>${css}</style><h1>Rooms</h1><script>const { el } = athena;
athena.views({ home: () => el("main", el("h1", "Rooms"), el("button", { "data-opens": "long" }, "All of them")),
  long: () => el("section", el("h1", "All of them"), el("div", { style: { height: "1500px" } }), el("p", { class: "end" }, "This is the last one")) }, { long: "All" });
</script>`;
  const pale = async (css) => (d.lay({ case: example().case, html: views(css) }), (await tried("look")).found.find((f) => f.check === "pale"));
  assert.deepEqual(await pale(""), { check: "pale", ok: "yes" });
  assert.match((await pale(".end{color:var(--rule-3)}")).line ?? "", /This is the last one.*\[long/);
  assert.match((await pale(':root[data-look="light"] .end{color:var(--rule-3)}')).line ?? "", /This is the last one.*\[long, by day\]/);
});
test("a page wears the look that lies beside it", async () => {
  const light = (ground, ink, accent, waits) => ({ ground, ink, accent, waits });
  const theme = { name: "Press", faces: { say: "Archivo", read: "Archivo", figure: "IBM Plex Mono" }, corners: "square", day: light("#f0f0ec", "#19191d", "#ad2c0f", "#5842bc"), night: light("#19191d", "#f6f5f0", "#ff7959", "#b9abff") };
  d.lay({ case: example().case, html: HTML, theme });
  assert.equal(await w.page.eval(`fetch("/ticket", { method: "POST", body: JSON.stringify({ look: "dark" }) }).then((r) => r.text()).then((t) => show("http://design." + t + ".localhost:" + location.port + "/"))`), "ready");
  assert.deepEqual(await w.inside(`[getComputedStyle(document.documentElement).getPropertyValue("--ground"), document.documentElement.hasAttribute("data-own")]`), ["#19191d", true]);
  assert.deepEqual(wrong(await tried("look")), []);
  lay();
  assert.equal(await w.page.eval(`fetch("/ticket", { method: "POST", body: JSON.stringify({ look: "dark" }) }).then((r) => r.text()).then((t) => show("http://design." + t + ".localhost:" + location.port + "/"))`), "ready");
  assert.equal(await w.inside(`document.documentElement.hasAttribute("data-own")`), false);
});
test("a table that was sorted by its heading may stand in another order than its rule, a list of her own may not", async () => {
  const lists = async (more) => (lay(["athena.on(draw); draw();", `athena.on(draw); draw(); document.body.append(${more});`]), (await tried("look")).found.find((f) => f.check === "lists"));
  assert.deepEqual(await lists('athena.table("t", "exams", { columns: ["name", "date"], order: ["name", "z-a"] })'), { check: "lists", ok: "yes" });
  const hers = await lists('el("div", { "data-list": "exams" }, list().reverse().map((e) => el("p", { "data-record": "exam:" + e.key }, e.name)))');
  assert.equal(hers.ok, "no");
  assert.match(hers.line, /another order than its rule/);
});
test("a name out of the records that the code asks for is found too", async () => {
  lay(["const list =", 'const first = () => athena.list("exam").find((e) => e.name === "Law for pharmacists"); const list =']);
  assert.match((await fault("look", "typed_in")).line ?? "", /Law for pharmacists/);
});
test("a long name that stands out of its box is found, where the names of today fit", async () => {
  lay([".row b{flex:1;min-width:0}", ".row b{flex:none;width:300px;background:#234;white-space:nowrap}"]);
  assert.match((await fault("look", "cut")).line ?? "", /out of its box.*300 records/);
});
test("a number typed beside the name of a signed figure is found", async () => {
  lay(['<p id="news"', `<p>Exams I can't size yet: 17</p><p id="news"`]);
  assert.match((await fault("look", "figures")).line ?? "", /17/);
});
test("a month is said by its name, and by its year when it is far", async () => {
  const has = async (words, month) => {
    const page = HTML.replace('<p id="news"', () => `<p>It is lowest in <b data-figure="lowest">${words}</b>.</p><p id="news"`), kase = structuredClone(example().case);
    kase.own.values.push({ key: "lowest", label: "The lowest month", type: "month" });
    kase.own.figures.push({ key: "lowest", label: "The lowest month", says: "The lowest month", rule: { value: "lowest" } });
    kase.records.push({ ...structuredClone(kase.records[0]), kind: "value", key: "lowest", fields: { value: month }, guessed: undefined });
    d.lay({ case: kase, html: page });
    return (await fault("look", "figures")).ok;
  };
  const today = example().case.day, [y, m] = today.split("-").map(Number), at = (n) => new Date(Date.UTC(y, m - 1 + n, 1)), key = (n) => at(n).toISOString().slice(0, 7), name = (n) => new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(at(n));
  assert.equal(await has(name(1), key(1)), "yes");
  assert.equal(await has(name(2), key(1)), "no");
  assert.equal(await has(name(13), key(13)), "no");
  assert.equal(await has(`${name(13)} ${key(13).slice(0, 4)}`, key(13)), "yes");
});
test("a list whose rows slide up under the finger is pressed twice without harm", async () => {
  // "Done" beside the row that names the record: the frame has to find out whose button it is
  lay(['const list = () => athena.shown("exams");', 'const list = () => athena.shown("exams").filter((e) => e.tries !== 9);'], ['{ tries: (e.tries ?? 0) + 1 }', "{ tries: 9 }"], ['el("div", { class: "row", "data-record": "exam:" + e.key }, el("b", e.name)', 'el("div", { class: "row" }, el("b", { "data-record": "exam:" + e.key }, e.name)']);
  assert.deepEqual((await tried("use")).found.filter((f) => f.check === "second").map((f) => [f.ok, f.line]), [["yes", undefined]]);
});
test("a new thing that is written twice, and words that a choice or a refused press beside them takes away", async () => {
  const form = (add, more = "") => ['$("more").onclick = () => {', `{ const name = el("input", { "aria-label": "Name of the exam" }), unit = el("input", { "aria-label": "Pages or tasks" }), sort = el("select", { "aria-label": "Can it be moved" }, el("option", "not looked into"), el("option", "can be moved"));
    const f = el("div", name, unit, sort, el("button", { onclick: () => { ${add} } }, "Add exam")); document.body.append(f); ${more} } $("more").onclick = () => {`];
  const put = (key) => `athena.put("exam", "${key}", { name: name.value });`, asks = 'if (!name.value) { say("What is it called?"); name.focus(); return; }', done = ' name.value = unit.value = ""; say("It stands in the list.");';
  for (const [edit, check_, line] of [
    [form(asks + put("n1") + put("n2") + done), "double", /Add exam/], [form(asks + put("n1") + done, 'sort.addEventListener("change", () => { name.value = ""; });'), "typing", /Can it be moved/],
    [form('if (!name.value) { unit.value = ""; say("What is it called?"); return; }' + put("n1") + done), "typing", /Pages or tasks.*Add exam/], [form(asks + put("n1") + done), null],
  ]) {
    lay(edit);
    const { found } = await tried("use", check_ ?? undefined);
    if (check_) assert.match(found.find((f) => f.check === check_).line ?? "", line, check_);
    else assert.deepEqual(found.filter((f) => ["double", "typing"].includes(f.check)).map((f) => f.ok), ["yes", "yes"]);
  }
});
test("what stands below the first view is named with its size, and a list that scrolls in its own box is not", async () => {
  const find = async (from, to) => { lay([from, to]); const { found } = await tried("look"); return Object.fromEntries(found.map((f) => [f.check, f])); };
  const long = await find('<p id="news"', '<section style="margin-top:560px"><h2>What the paint costs</h2><p>Nothing yet</p></section><p id="news"');
  assert.match(long.below.line, /What the paint costs \[/);
  assert.match(long.room.line, /1440 x 900 \(the page has 768 px of height there and scrolls by \d+ px\): Which exam comes first\? \d+-\d+.* \| 1280 x 720 \(the page has 588 px/);
  const own = await find('<p id="news"', '<div style="height:90px;width:300px;overflow:auto"><h2>Far down</h2><p style="margin-top:900px" data-record="exam:law">Law</p></div><p id="news"');
  assert.equal(own.below.ok, "yes", own.below.line);
  // of many of one kind everybody sees that they go on; what begins further down is not seen at all
  const many = (top) => ['<p id="news"', `<div style="margin-top:${top}px" data-list="exams">${Array.from({ length: 40 }, (_, i) => `<p data-record="exam:x${i}">Exam ${i}</p>`).join("")}</div><p id="news"`];
  const goes = await find(...many(0));
  assert.equal(goes.below.ok, "yes", goes.below.line);
  assert.match(goes.goes.line, /Exam 39 \[1280 x 720\]/);
  assert.match(goes.stands.line, /Exam 0 \[1280 x 720\]/);
  assert.match((await find(...many(900))).below.line, /Exam 0/);
});
test("words on the strokes of a drawing are found, and words in its empty part are not", async () => {
  const page = (top) => HTML.replace('<p id="news"', `<div style="position:relative;width:640px;height:230px"><div style="position:absolute;inset:0" id="art"></div><b style="position:absolute;left:20px;top:${top}px;font-size:30px">1,240 euros</b></div><p id="news"`).replace("athena.on(draw); draw();", '$("art").append(athena.scene("scene")); athena.on(draw); draw();');
  const drawings = { scene: "(p) => { for (let y = 10; y < 100; y += 5) p.line(0, y, 640, y); }" };
  for (const [top, ok] of [[30, "no"], [160, "yes"]]) {
    d.lay({ case: example().case, html: page(top), drawings });
    const f = (await tried("look")).found.find((x) => x.check === "lying");
    assert.equal(f.ok, ok, f.line);
    if (ok === "no") assert.match(f.line, /1,240 euros stands over the drawing/);
  }
});
test("the figures and records a view shows are told, and a mark over other words is no figure", async () => {
  const at = async (...change) => { lay(change); return JSON.parse((await tried("look")).found.find((f) => f.check === "shown").line).home; };
  const all = await at('<p id="news"', '<p id="news"');
  assert.ok(all.includes("figure unsized") && all.includes("record exam:law"), all.join());
  const none = await at('$("unsized").textContent = athena.figure("unsized").value + " exams"', '$("unsized").removeAttribute("data-figure"); $("unsized").textContent = "Some, on a page of their own,"');
  assert.ok(!none.includes("figure unsized") && none.includes("record exam:law"), none.join());
  // the same amount under another figure's name is there too, and a like number of another unit is not
  const own = example().case, f = own.own.figures.find((x) => x.key === "unsized"), like = (key, unit) => ({ ...f, key, unit });
  own.own = { ...own.own, figures: [...own.own.figures.filter((x) => x !== f), like("unsized", "EUR"), like("same", "EUR"), like("hours", "h")] };
  own.promise = { ...own.promise, figures: [...own.promise.figures, "same", "hours"] };
  d.lay({ case: own, html: HTML });
  const twice = JSON.parse((await tried("look")).found.find((x) => x.check === "shown").line).home;
  assert.ok(twice.includes("figure same") && !twice.includes("figure hours"), twice.join());
});
test("a question that is answered and stays under the open ones is found, and a list of everything is not", async () => {
  const page = (rows) => ['athena.on(draw); draw();', `athena.on(draw); draw(); { const s = el("section"), ASK = { a: "How many hours a week?", b: "When is the first one?", c: "Who helps?" }, has = (k) => athena.value(k) !== undefined;
    const row = (k) => el("p", el("b", ASK[k]), " ", el("span", has(k) ? "Told: " + athena.value(k) : "Nobody has said")); const paint = () => athena.draw(s, [el("h2", "Not known yet"), ...(${rows}).map(row)]); document.body.append(s); athena.on(paint); paint(); }`];
  const CASE = example().case, own = CASE.own, values = [["a", "number"], ["b", "day"], ["c", "words"]].map(([key, type]) => ({ key, label: key, type }));
  const told = { ...CASE, own: { ...own, values: [...own.values, ...values] }, promise: { ...CASE.promise, changes: { ...CASE.promise.changes, value: ["a", "b", "c"] } } };
  const find = async (rows, records = []) => { const [from, to] = page(rows); assert.ok(HTML.includes(from)); d.lay({ case: { ...told, records: [...told.records, ...records] }, html: HTML.replace(from, to) }); return fault("look", "answered"); };
  const kept = await find(`Object.keys(ASK)`);
  assert.match(kept.line ?? "", /"Who helps\?" under "Not known yet"/);
  assert.equal((await find(`Object.keys(ASK).filter((k) => !has(k))`)).ok, "yes");
  const a = { kind: "value", key: "a", fields: { value: 6 }, source: { origin: "person", day: CASE.day }, changed: CASE.day, turn: 1 };
  assert.equal((await find(`Object.keys(ASK)`, [a])).ok, "yes");
});
test("a list that is shortened and says so in its own signed sentence is right", async () => {
  const { case: case_ } = example(), own = { ...case_.own, lists: case_.own.lists.map((l) => (l.key === "exams" ? { ...l, states: { known: "More than these are ahead", zero: "None" } } : l)) };
  for (const [head, ok] of [['athena.shown("exams").in_words', "yes"], ['"Exams"', "no"]]) {
    d.lay({ case: { ...case_, own }, html: HTML.replace('const list = () => athena.shown("exams");', 'const list = () => athena.shown("exams").slice(0, 2);').replace("athena.on(draw); draw();", `athena.on(draw); draw(); $("list").before(el("h2", ${head}));`) });
    const f = await fault("look", "lists");
    assert.equal(f.ok, ok, f.line);
  }
});
test("a choice that only dragging reaches is found, and one that a press reaches too is not", async () => {
  const drag = (buttons) => ['$("more").onclick = () => {', `{ const e = list()[0], to = el("p", "It can be moved"), one = el("p", { "data-record": "exam:" + e.key, draggable: "true", tabindex: "0", ondragstart: (x) => x.dataTransfer.setData("text/plain", e.key) }, "Drag " + e.name, ${buttons});
    to.ondragover = (x) => x.preventDefault(); to.ondrop = (x) => { x.preventDefault(); athena.put("exam", x.dataTransfer.getData("text/plain"), { move: "can be moved" }); }; document.body.append(one, to); } $("more").onclick = () => {`];
  const b = (v) => `el("button", { onclick: () => athena.put("exam", e.key, { move: "${v}" }) }, "${v}")`;
  for (const [buttons, ok] of [[b("cannot be moved"), "no"], [`${b("cannot be moved")}, ${b("can be moved")}`, "yes"]]) {
    lay(drag(buttons));
    const f = (await fault("use", "dragging"));
    assert.equal(f.ok, ok, f.line);
  }
});
test("Arabic that is laid from the left is found", async () => {
  const { case: case_, html } = PIECES.arabic;
  d.lay({ case: case_, html: html.replace(".week{display:grid;", ".week{direction:ltr;display:grid;") });
  assert.equal((await fault("look", "turned")).ok, "no");
});
test("something over the page that only Escape closes, or only a button, is found", async () => {
  const over = (more, key) => `{ const over = () => { const d = el("div", { style: { position: "fixed", inset: "0", background: "#123", padding: "80px" } }, el("h2", "How it is counted")${more}); document.body.append(d); ${key} }; document.body.append(el("button", { onclick: over }, "How is it counted?")); } $("more").onclick = () => {`;
  const close = ', el("button", { onclick: () => d.remove() }, "Close")', escape = 'addEventListener("keydown", (e) => { if (e.key === "Escape") d.remove(); });';
  for (const [more, key, line] of [[close, "", /Escape does not close/], ["", escape, /nothing in .* closes it/], [close, escape, null]]) {
    lay(['$("more").onclick = () => {', over(more, key)]);
    const f = (await fault("use", "cover"));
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
    const all = (await tried("look")).found, f = all.find((x) => x.check === found);
    assert.equal(f.ok, "no", JSON.stringify(all.filter((x) => x.ok !== "yes")));
    assert.match(f.line, line);
  });
test("looked at: two labels that run into each other", async () => {
  lay(["<p id=\"news\"", '<p><span style="display:inline-block">Tuesday</span><span style="display:inline-block">Eva</span></p><p id="news"']);
  assert.match((await fault("look", "lying")).line ?? "", /Tuesday runs into Eva/);
});
for (const [name, change] of Object.entries(SEEN))
  test(`looked at: ${name}`, async () => {
    lay(change);
    const { found } = await tried("look", name);
    assert.equal(found.find((f) => f.check === name).ok, "no", JSON.stringify(found.filter((f) => f.ok !== "yes")));
  });
for (const [name, change] of Object.entries(USED))
  test(`used: ${name}`, async () => {
    lay(change);
    const { found } = await tried("use", name);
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
    const found = (await fault("use", "dragging"));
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
test("and it is one still when the time was over before everything was tried", async () => {
  lay(["athena.on(draw); draw();", "athena.on(draw); draw(); setTimeout(() => { for (;;); }, 900);"]);
  // On a busy computer the page is not up before a short time is over, and then nothing was seen to stand still: it gets more.
  let found;
  for (const seconds of [4, 6, 9, 13]) {
    ({ found } = await check(w, "use", seconds));
    if (/stopped answering/.test(found.find((f) => f.check === "walk").line)) break;
  }
  assert.ok(found.some((f) => f.ok === "not_tried"));
  assert.match(found.find((f) => f.check === "walk").line, /stopped answering/);
});
test("what there was no time for says so", async () => {
  lay();
  const { found } = await check(w, "use", 0.01);
  assert.ok(found.some((f) => f.ok === "not_tried"));
  assert.ok(!found.some((f) => f.ok === "no"));
});
