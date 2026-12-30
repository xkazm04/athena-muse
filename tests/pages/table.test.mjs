// The one table every page has (src/athena/pages/frame/table.js, `athena.table`), in a real browser, in the frame and with real
// presses and keys: sorted and narrowed in its headings, never past the window, and as it was left. Also:
// node --test tests/pages/table.test.mjs. ATHENA_PICTURES=<folder> lays pictures of it there.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Page, endAll, sleep, startBrowser } from "../../scripts/stage.mjs";
import { check, openHost, serveHost, startPage, throwaway } from "../../scripts/frame_stage.mjs";

const DAY = "2027-01-11", plus = (n) => new Date(Date.parse(DAY) + n * 864e5).toISOString().slice(0, 10);
const field = (key, type, label, more = {}) => ({ key, label, type, ...more });
const row = (kind, key, fields, more = {}) => ({ kind, key, fields, source: { origin: "person", day: DAY }, changed: DAY, turn: 1, ...more });
const GENRES = ["ambient", "breakcore", "drone", "dub", "folk", "liquid", "synthwave"], STATES = ["idea", "recorded", "mixed", "out"];
const FIRST = ["Wide", "Wistful", "Second", "Paper", "Cold", "Low", "Quiet", "Borrowed", "Northern", "Last", "Slow"], THEN = ["Awake", "Harbour", "Weather", "Lanterns", "Signal", "Tide", "Garden", "Machines", "Letters", "Morning", "Static", "Rooms"];
/** All invented. `n` songs: some of them have no cost and no day yet, and one has a long name. */
const songs = (n) => Array.from({ length: n }, (_, i) => row("song", `s${i}`, {
  name: i === 40 ? "What the river said to the bridge on the last evening before the flood came down from the hills" : `${FIRST[i % 11]} ${THEN[(i * 5) % 12]} ${1 + (i % 13)}`, genre: GENRES[(i * i + (i % 3)) % 7], state: STATES[(i * 3) % 4], ...(i % 9 === 4 ? {} : { cost: 12 + ((i * 37) % 400) }), plays: (i * 7919) % 30000, ...(i % 17 === 5 ? {} : { made: plus(-3 - ((i * 13) % 500)) }), loved: i % 5 === 0, ...(i % 3 ? { place: i % 2 ? "loft" : "hall" } : {}),
}, i === 3 ? { guessed: ["cost"] } : {}));
const kase = ({ n = 133, records = songs(n), language = "en", labels = {} } = {}) => ({
  sentence: "", day: DAY, began: `${DAY}T08:00:00Z`,
  own: {
    rev: 1, language, region: language === "ar" ? "AE" : "GB", values: [], figures: [],
    kinds: [
      { key: "song", name: "Song", plural: labels.songs ?? "Songs", title: "name", fields: [field("name", "words", labels.name ?? "Song"), field("genre", "words", labels.genre ?? "Genre"), field("state", "choice", labels.state ?? "State", { choices: STATES }), field("cost", "money", labels.cost ?? "Cost", { unit: "EUR" }), field("plays", "number", labels.plays ?? "Plays"), field("made", "day", labels.made ?? "Made"), field("loved", "yes_no", labels.loved ?? "Loved"), field("place", "link", labels.place ?? "Place", { kind: "place" })] },
      { key: "place", name: "Place", plural: "Places", title: "name", fields: [field("name", "words", "Name")] },
    ],
    lists: [{ key: "out", label: "Out", kind: "song", where: [{ field: "state", is: "out" }], order: [{ by: "plays", down: true }], states: { known: "{n} are out", zero: "Nothing is out" } }],
  },
  records: [...records, row("place", "loft", { name: "The loft" }), row("place", "hall", { name: "Village hall" })],
  figures: [], lists: [], passed: [], says: { day: DAY, turn: 0, words: [] },
  promise: { bridge: 1, question: "Which song is next?", answer: "out", reads: { song: ["name", "genre", "state", "cost", "plays", "made", "loved", "place"], place: ["name"] }, figures: [], lists: ["out"], changes: { song: ["name", "genre", "state", "cost", "plays", "made", "+", "-"] }, leaves: [], open: [], views: [{ name: "home" }, { name: "all" }], papers: ["sheet"] },
});
const COLUMNS = `[{ key: "name", keep: true }, { key: "genre" }, { key: "state" }, { key: "cost", keep: true }, { key: "plays" }, { key: "made" }]`;
/** A page with places, and in the one called "Songs" the table: `table` is all that differs between the tests. */
const page = (table, { style = "", rows = `athena.list("song")`, title = "Songs", home = "Overview", lead = "" } = {}) => `<style>.lead{color:var(--ink-2);margin:0 0 18px}h1{margin-bottom:14px}${style}</style><script>
const { el } = athena; window.A = athena; window.wrong = "";
const rows = () => ${rows};
const table = () => athena.table("songs", rows(), ${table});
athena.views({
  home: () => el("main", el("h1", ${JSON.stringify(home)}), el("p", "Hello.")),
  all: () => el("section", el("h1", ${JSON.stringify(title)}), ${lead ? `el("p", { class: "lead" }, ${JSON.stringify(lead)}),` : ""} table()),
  record: (kind, key) => (kind === "song" ? el("section", el("h1", athena.get(kind, key).name), el("button", { id: "out", onclick: () => athena.put("song", key, { state: "out", cost: 900 }) }, "It is out")) : null),
}, { home: ${JSON.stringify(home)}, all: ${JSON.stringify(title)} }, { places: ["all"] });
athena.papers({ sheet: () => ({ name: "Songs", as: "print", body: el("div", el("h1", "Songs"), table()) }) });
</script>`;
const PLAIN = `{ columns: ${COLUMNS} }`;

let browser, host, d, w;
before(async () => {
  host = await serveHost(() => d);
  d = await startPage({ origin: host.origin });
  browser = await startBrowser(throwaway("edge"));
  w = await openHost(browser, Page, host, [1960, 980]);
});
after(async () => {
  await w?.close();
  host?.close();
  endAll();
});
const show = async (html, { size = [1440, 772], theme, at = "all", kase: of = kase(), ...body } = {}) => {
  d.lay({ case: of, html, theme });
  assert.equal(await w.page.eval(`show(${JSON.stringify(host.at(await d.ticket(body)))}, ${size.join()})`), "ready");
  await sleep(150);
  if (at) await w.pressOn(`.p-top [data-opens="${at}"]`, 700);
};
const words = (sel) => w.inside(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => (e.innerText ?? e.textContent).replace(/\\s+/g, " ").trim())`);
const one = async (sel) => (await words(sel))[0] ?? null;
const has = (sel) => w.inside(`!!document.querySelector(${JSON.stringify(sel)})`);
const names = () => words("tbody tr td:first-of-type > .a-cell");
const column = async (key) => { const i = await w.inside(`[...document.querySelectorAll("thead th")].findIndex((t) => t.querySelector(':scope > [data-key="${key}"]')) + 1`); return words(`tbody tr > td:nth-child(${i}) > .a-cell`); };
const by = (key) => `[data-key="${key}"] > .a-by`, mark = (key) => `[data-key="${key}"] > .a-mark`, box = (key, what) => `[id="a-table-songs:${key}:${what}"]`;
const sorted = () => w.inside(`[...document.querySelectorAll("thead th[aria-sort]")].map((t) => [t.querySelector(".a-h").dataset.key, t.getAttribute("aria-sort")])`);
const said = () => one(".a-table > .a-said");
const faults = async () => (await w.heard("error")).map((m) => m.words);
const at = (sel) => w.inside(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })()`);

if (process.env.ATHENA_PICTURES) test("pictures", async () => {
  const to = process.env.ATHENA_PICTURES; mkdirSync(to, { recursive: true });
  const lay = async (name, size) => { const { data } = await w.page.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: size[0], height: size[1], scale: 1 } }); writeFileSync(join(to, `${name}.png`), Buffer.from(data, "base64")); };
  const both = { label: { name: "Record label", faces: { say: "Archivo", read: "Archivo", figure: "IBM Plex Mono" }, corners: "square", weight: 700, size: 1, day: { ground: "#f0f0ec", panel: "#faf9f5", ink: "#19191d", accent: "#ad2c0f", waits: "#5842bc" }, night: { ground: "#19191d", panel: "#28282e", ink: "#f6f5f0", accent: "#ff7959", waits: "#b9abff" } },
    bakehouse: { name: "Bakehouse", faces: { say: "Fraunces", read: "Figtree", figure: "Figtree" }, corners: "round", weight: 600, size: 1.05, day: { ground: "#fbf3e4", panel: "#fffaf0", ink: "#3a2417", accent: "#a4471b", waits: "#6b4a9c" }, night: { ground: "#241812", panel: "#33231a", ink: "#fbeedd", accent: "#f2a35e", waits: "#cdb2f2" } } };
  const html = page(`{ columns: ${COLUMNS}, choose: (all) => el("button", { "data-main": true }, "Put out"), sums: { cost: true } }`, { lead: "Everything that was ever recorded, the newest first." });
  for (const [name, theme] of Object.entries(both)) for (const look of ["light", "dark"]) for (const size of [[1440, 772], [1280, 592], [1920, 952], [420, 820]]) {
    await show(html, { theme, look, size });
    const on = `${name}-${size[0]}-${look === "light" ? "day" : "night"}`;
    await lay(on, size);
    if (size[0] === 1440 || size[0] === 420) {
      await w.pressOn(mark("genre"), 150); await w.pressOn(box("genre", "dub"), 150); await w.pressOn(box("genre", "folk"), 150);
      await lay(`${on}-narrowed-open`, size);
      await w.key("Escape"); await w.pressOn(by("cost"), 100);
      await w.pressOn("tbody tr:nth-child(2) .a-tick", 60); await w.pressOn("tbody tr:nth-child(4) .a-tick", 60); await w.pressOn("tbody tr:nth-child(5) .a-tick", 60);
      if (await has('nav [data-key="on"]')) await w.pressOn('nav [data-key="on"]', 100);
      await lay(`${on}-chosen`, size);
    }
    assert.deepEqual(await faults(), []);
  }
});

// ---- the eight points -------------------------------------------------------------------------------------------------------------
test("1. a heading sorts: first the way one wants of such a thing, then turned, then its own order again; what is not known stands last", async () => {
  await show(page(PLAIN));
  const before = await names();
  assert.deepEqual(await sorted(), []);
  await w.pressOn(by("cost"), 60);
  assert.deepEqual(await sorted(), [["cost", "descending"]]);
  const dear = (await column("cost")).map((x) => +x.replace(/\D/g, ""));
  assert.ok(dear[0] > 380 && dear.every((x, i) => !i || x <= dear[i - 1]), dear.join());
  assert.match(await said(), /^Sorted by Cost, largest first\. 1 to \d+ of 133$/);
  await w.pressOn(by("cost"), 60);
  assert.deepEqual([await sorted(), (await column("cost"))[0]], [[["cost", "ascending"]], "€12"]);
  // the last page upward holds what nobody knows, and so does the last page downward
  const last = async () => { for (let i = 0; i < 30 && !(await w.inside(`document.querySelector('nav [data-key="on"]').disabled`)); i++) await w.pressOn('nav [data-key="on"]', 20); return (await column("cost")).at(-1); };
  assert.equal(await last(), "");
  await w.pressOn(by("cost"), 60);
  assert.deepEqual([await sorted(), await names()], [[], before]);
  await w.pressOn(by("cost"), 60);
  assert.equal(await last(), "");
  // equal rows keep the table's own order, whichever way it is turned; numbers in words are read as numbers
  await w.pressOn(by("name"), 60);
  await w.pressOn(by("name"), 60);
  assert.deepEqual(await sorted(), [["name", "descending"]]);
  await show(page(`{ columns: [{ key: "name" }, { key: "genre" }], order: ["name", "a-z"] }`), { kase: kase({ records: ["Size 10", "size 9", "Élan", "Size 1", "zebra", "ember", "Echo"].map((name, i) => row("song", `k${9 - i}`, { name, genre: i % 2 ? "dub" : "folk" })) }) });
  assert.deepEqual(await names(), ["Echo", "Élan", "ember", "Size 1", "size 9", "Size 10", "zebra"]);
  assert.deepEqual(await sorted(), [["name", "ascending"]], "the order it has of its own is shown like any other");
  await w.pressOn(by("genre"), 60);
  assert.deepEqual(await names(), ["ember", "Size 1", "size 9", "Echo", "Élan", "Size 10", "zebra"]);
  await w.pressOn(by("genre"), 60);
  assert.deepEqual(await names(), ["Echo", "Élan", "Size 10", "zebra", "ember", "Size 1", "size 9"]);
  // days that lie ahead begin with the nearest, a choice goes by its own order, yes comes before no
  await show(page(`{ columns: [{ key: "name" }, { key: "made" }, { key: "state" }, { key: "loved" }, { key: "length", name: "Long", of: (r) => r.name.length, first: "smallest" }] }`), { kase: kase({ records: [["c", 9, "out", false], ["a", 30, "idea", true], ["b", 2, "mixed", false], ["long", 20, "recorded", true], ["e", undefined, undefined, undefined], ["g", 4, "idea", false]].map(([name, n, state, loved], i) => row("song", `k${i}`, { name, state, loved, ...(n ? { made: plus(n) } : {}) })) }) });
  for (const [key, order] of [["made", "b g c long a e"], ["state", "a g long b c e"], ["loved", "a long c b g e"], ["length", "c a b e g long"]]) { await w.pressOn(by(key), 60); assert.equal((await names()).join(" "), order, key); }
  assert.deepEqual(await faults(), []);
});

test("2. a heading narrows: few words to tick with their numbers, a part of a name at each key, from and to with Enter; and says to what", async () => {
  await show(page(PLAIN));
  assert.ok(!(await has(".a-panel")) && !(await has(".a-end .a-all")));
  await w.pressOn(mark("genre"), 80);
  assert.deepEqual((await words(".a-list label")).slice(0, 2), ["ambient 7", "breakcore 19"]);
  await w.pressOn(box("genre", "ambient"), 60);
  assert.equal(await one('[data-key="genre"] > .a-by'), "Genre: ambient");
  assert.match(await one(".a-end"), /7 of 133 Show all/);
  await w.pressOn(box("genre", "dub"), 60);
  assert.ok((await column("genre")).every((x) => x === "ambient" || x === "dub"));
  assert.equal(await w.inside(`document.querySelector(${JSON.stringify(mark("genre"))}).hasAttribute("data-on")`), true);
  // the panel stands under its own heading and in the window; beside it a press closes it and opens no row
  const [head, open] = [await at('th [data-key="genre"]'), await at(".a-panel")];
  assert.ok(open[1] >= head[3] - 1 && open[0] >= head[0] - 12 && open[0] < head[2], `${head} ${open}`);
  await w.pressOn("tbody tr:nth-child(5) td:nth-child(5)", 300);
  assert.deepEqual([await has(".a-panel"), await one("h1")], [false, "Songs"]);
  // part of a name, at each key, over what the first one left; without its accents, and the page goes back to the first
  await w.pressOn(mark("name"), 80);
  for (const k of "lan") await w.key(k);
  await sleep(60);
  assert.ok((await names()).length > 0 && (await names()).every((x) => /lan/i.test(x)));
  assert.equal(await one('[data-key="name"] > .a-by'), "Song: “lan”");
  assert.equal(await w.inside(`document.activeElement.value`), "lan");
  await w.pressOn('[data-key="name"] > .a-cross', 80);
  await w.pressOn('[data-key="genre"] > .a-cross', 80);
  assert.deepEqual([await one('[data-key="genre"] > .a-by'), await has(".a-end .a-all")], ["Genre", false]);
  // from and to: only with Enter; what is no number is asked about and stays
  await w.pressOn(mark("cost"), 80);
  for (const k of "300") await w.key(k);
  await sleep(40);
  assert.equal(await has(".a-end .a-all"), false, "half a number narrows nothing");
  await w.key("Enter"); await sleep(60);
  assert.equal(await one('[data-key="cost"] > .a-by'), "Cost: from 300");
  assert.ok((await column("cost")).every((x) => +x.replace(/\D/g, "") >= 300));
  await w.pressOn(box("cost", "to"), 60);
  for (const k of "abc") await w.key(k);
  await w.key("Enter"); await sleep(60);
  assert.equal(await one(".a-panel small"), "Which number is meant?");
  assert.equal(await w.inside(`document.querySelector(${JSON.stringify(box("cost", "to"))}).value`), "abc");
  await w.inside(`document.activeElement.select()`);
  for (const k of "350") await w.key(k);
  await w.key("Enter"); await sleep(60);
  assert.deepEqual([await one('[data-key="cost"] > .a-by'), await has(".a-panel small")], ["Cost: 300 to 350", false]);
  // days as people write them
  await w.pressOn(mark("made"), 80);
  for (const k of "1 sep 2026") await w.key(k);
  await w.key("Enter"); await sleep(80);
  assert.match(await one('[data-key="made"] > .a-by'), /^Made: from 1 Sept? 2026$/);
  // one that is narrowed from the start says so like any other, and is let go of like any other
  await show(page(`{ columns: ${COLUMNS}, only: { state: ["out"], cost: { from: 100 } } }`));
  assert.deepEqual([await one('[data-key="state"] > .a-by'), await one('[data-key="cost"] > .a-by')], ["State: out", "Cost: from 100"]);
  await w.pressOn(".a-end .a-all", 80);
  assert.match(await one(".a-end"), /^1 to \d+ of 133/);
  // nothing is written by looking
  assert.equal((await w.heard("act")).length, 0);
  assert.deepEqual(await faults(), []);
});

test("3. it never goes past the window, at any size of it: further rows are on further pages, and the foot stays in its place", async () => {
  for (const [size, least] of [[[1440, 772], 9], [[1280, 592], 6], [[1920, 952], 12]]) {
    await show(page(`{ columns: ${COLUMNS}, sums: { cost: true } }`), { size });
    const see = () => w.inside(`(() => { const m = document.querySelector(".p-main"), e = document.querySelector(".a-end").getBoundingClientRect(); return { rows: document.querySelectorAll("tbody tr").length, past: m.scrollHeight - m.clientHeight, wide: document.documentElement.scrollWidth - innerWidth, foot: Math.round(e.top), under: Math.round(e.bottom - m.getBoundingClientRect().bottom) }; })()`);
    const first = await see();
    assert.ok(first.rows >= least && first.rows <= 25 && first.past <= 0 && first.wide <= 0 && first.under <= 0, `${size}: ${JSON.stringify(first)}`);
    assert.ok(first.under > -70, `${size}: the room is used (${JSON.stringify(first)})`);
    // one name is so long that its page holds fewer: the next begins right after it, and turning on always goes on
    const foot = [first.foot], all = [...(await names())]; let guard = 0;
    while (!(await w.inside(`document.querySelector('nav [data-key="on"]').disabled`)) && guard++ < 40) { await w.pressOn('nav [data-key="on"]', 20); const s = await see(); assert.ok(s.past <= 0, `${size}: page ${guard} ${JSON.stringify(s)}`); foot.push(s.foot); all.push(...(await names())); }
    assert.deepEqual(all, songs(133).map((r) => r.fields.name), `${size}: every row stands on one page, and on one only`);
    assert.ok(Math.max(...foot) - Math.min(...foot) <= 1, `the foot moved: ${foot}`);
    // narrowed or sorted it begins at the first page again
    await w.pressOn(by("plays"), 60);
    assert.match(await one(".a-count"), /^1 to /);
  }
  // so many rows as one asks for, and pages by number while there are few
  await w.inside(`(() => { const s = document.querySelector(".a-end select"); s.value = "50"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(80);
  assert.deepEqual([await one(".a-count"), await words(".a-end nav button")], ["1 to 50 of 133", ["", "1", "2", "3", ""]]);
  await w.pressOn('nav [data-key="page2"]', 60);
  assert.deepEqual([await one(".a-count"), await w.inside(`document.querySelector(".a-end nav [aria-current]").textContent`)], ["101 to 133 of 133", "3"]);
  // the smallest window, a look with larger letters, rows that can be ticked, a line above and sums below: the fewest rows still fit
  const large = { name: "Bakehouse", faces: { say: "Fraunces", read: "Figtree", figure: "Figtree" }, corners: "round", weight: 600, size: 1.05, day: { ground: "#fbf3e4", panel: "#fffaf0", ink: "#3a2417", accent: "#a4471b", waits: "#6b4a9c" }, night: { ground: "#241812", panel: "#33231a", ink: "#fbeedd", accent: "#f2a35e", waits: "#cdb2f2" } };
  await show(page(`{ columns: ${COLUMNS}, sums: { cost: true }, choose: () => el("button", "Put out") }`, { lead: "Everything that was ever recorded." }), { size: [1280, 592], theme: large });
  const tight = await w.inside(`(() => { const m = document.querySelector(".p-main"); return [document.querySelectorAll("tbody tr").length, m.scrollHeight - m.clientHeight]; })()`);
  assert.ok(tight[0] >= 6 && tight[1] <= 0, `${tight}`);
  // what fits whole has no pages and no foot, unless it is narrowed; a number that was asked for holds
  await show(page(PLAIN), { kase: kase({ n: 8 }) });
  assert.deepEqual([(await names()).length, await has(".a-end")], [8, false]);
  await show(page(`{ columns: ${COLUMNS}, rows: 5 }`));
  assert.equal(await one(".a-count"), "1 to 5 of 133");
  assert.deepEqual(await faults(), []);
});

test("3b. rows of different heights: each page takes as many as really stand in the room there is, and the foot does not move", async () => {
  const tall = `{ columns: [{ key: "name", show: (r) => el("span", el("b", r.name), el("br"), el("small", r.genre), +r.key.slice(1) % 3 ? null : [el("br"), el("small", "one line more")]) }, { key: "state" }, { key: "cost" }, { key: "made" }] }`;
  for (const size of [[1440, 772], [1920, 952]]) {
    await show(page(tall), { size });
    const see = () => w.inside(`(() => { const t = document.querySelector(".a-table"), m = document.querySelector(".p-main"), rows = [...t.querySelectorAll("tbody tr")].map((r) => r.offsetHeight); return { rows: rows.length, least: Math.min(...rows), most: Math.max(...rows), free: Math.round(t.querySelector(".a-end").getBoundingClientRect().top - t.querySelector("tbody").getBoundingClientRect().bottom), past: m.scrollHeight - m.clientHeight, left: Math.round(m.getBoundingClientRect().bottom - t.querySelector(".a-end").getBoundingClientRect().bottom), foot: Math.round(t.querySelector(".a-end").getBoundingClientRect().top) }; })()`);
    const seen = [await see()], all = [...(await names())];
    for (let i = 0; i < 5; i++) { await w.pressOn('.a-end nav [data-key="on"]', 40); seen.push(await see()); all.push(...(await names())); }
    for (const s of seen) assert.ok(s.rows >= 6 && s.most - s.least > 3 && s.past <= 0 && s.free <= s.most && s.left < 30 && s.foot === seen[0].foot, `${size}: ${JSON.stringify(seen)}`);
    assert.equal(new Set(all).size, all.length);
    assert.ok(all.every((x, i) => x.startsWith(songs(133)[i].fields.name)), "none is left out");
  }
});

test("no press moves the columns: a heading of one word stays on its line, and over numbers it ends where they end", async () => {
  // six columns that just have room: one more arrow's breadth would push the last under the first
  await show(page(`{ columns: [{ key: "name" }, { key: "genre" }, { key: "state" }, { key: "plays", name: "Views" }, { key: "cost" }, { key: "made" }, { key: "place" }, { key: "loved" }] }`), { size: [960, 772] });
  const see = () => w.inside(`[...document.querySelectorAll("thead th")].map((t) => { const h = t.querySelector(":scope > .a-h"), r = document.createRange(); r.selectNodeContents(h.querySelector(".a-by > span")); const at = t.getBoundingClientRect(), b = r.getBoundingClientRect(); return { key: h.dataset.key, left: Math.round(at.left), high: h.offsetHeight, lines: r.getClientRects().length, off: t.classList.contains("n") ? Math.round(at.right - 12 - b.right) : 0 }; })`);
  const rest = await see();
  for (const key of rest.map((h) => h.key)) {
    await w.pressOn(by(key), 80);
    const now = await see();
    assert.deepEqual(now.map((h) => [h.key, h.left]), rest.map((h) => [h.key, h.left]), `sorted by ${key}`);
    assert.ok(now.every((h) => h.high <= 36 && h.lines === 1 && Math.abs(h.off) <= 1), `${key}: ${JSON.stringify(now)}`);
  }
  // narrowed it may need more room than there is; widened again every column is back
  await w.pressOn(mark("genre"), 80); await w.pressOn(box("genre", "dub"), 60); await w.key("Escape"); await w.pressOn(".a-end .a-all", 120);
  assert.deepEqual((await see()).map((h) => h.key), rest.map((h) => h.key));
});

test("a day is written one way in a table: short, the day before the month, and its year only when it is another one", async () => {
  await show(page(`{ columns: [{ key: "name" }, { key: "made" }] }`), { kase: kase({ records: ["2027-01-08", "2026-11-20"].map((made, i) => row("song", `k${i}`, { name: `Song ${i}`, made })) }) });
  assert.deepEqual(await column("made"), ["8 Jan", "20 Nov 2026"]);
});

test("4. what it counts, sums, ticks and gives to a paper are the rows that match, and it says so", async () => {
  await show(page(`{ columns: ${COLUMNS}, sums: { cost: true }, choose: (all) => el("button", { id: "do", onclick: () => { window.got = all.map((r) => r.key); } }, "Put out") }`));
  const sum = (keep) => songs(133).filter(keep).reduce((s, r) => s + (r.fields.cost ?? 0), 0), euro = (n) => `€${n.toLocaleString("en-GB")}`;
  assert.deepEqual([await one("tfoot small"), await one("tfoot .a-sum")], ["All 133", euro(sum(() => true))]);
  assert.equal(await w.inside(`document.querySelector("tfoot .a-sum").title`), "Rests on 1 drafted by Athena");
  await w.pressOn("tbody tr:nth-child(1) .a-tick", 60);
  await w.pressOn("tbody tr:nth-child(3) .a-tick", 60);
  assert.equal(await one(".a-chosen > span"), "2 chosen");
  await w.pressOn('nav [data-key="on"]', 60);
  assert.equal(await one(".a-chosen > span"), "2 chosen, 2 of them elsewhere");
  await w.pressOn(mark("genre"), 80); await w.pressOn(box("genre", "drone"), 60); await w.key("Escape"); await sleep(60);
  const drone = songs(133).filter((r) => r.fields.genre === "drone");
  assert.deepEqual([await one("tfoot small"), await one("tfoot .a-sum")], [`The ${drone.length} that match`, euro(sum((r) => r.fields.genre === "drone"))]);
  assert.equal(await one(".a-chosen"), null, "what is ticked and does not match is not given to anything");
  assert.equal(await w.inside(`document.querySelector("thead .a-tick input").getAttribute("aria-label")`), `Choose all ${drone.length}`);
  await w.pressOn("thead .a-tick", 60);
  assert.match(await one(".a-chosen > span"), new RegExp(`^${drone.length} chosen, \\d+ of them elsewhere$`));
  await w.pressOn("#do", 60);
  assert.deepEqual((await w.inside(`window.got`)).sort(), drone.map((r) => r.key).sort());
  // the same table on a paper: all that match, none of its buttons
  await w.pressOn(by("name"), 60);
  await w.inside(`athena.open("take:sheet")`); await sleep(700);
  const sheet = await w.inside(`(() => { const s = document.querySelector(".a-sheet").shadowRoot; return { rows: s.querySelectorAll("tbody tr").length, buttons: s.querySelectorAll("button,input").length, says: s.querySelector("p").textContent, first: s.querySelector("tbody td").textContent, sum: s.querySelector("tfoot").textContent }; })()`);
  assert.deepEqual([sheet.rows, sheet.buttons, sheet.says], [drone.length, 0, `Genre: drone. ${drone.length} of 133`]);
  assert.ok(sheet.sum.includes(euro(sum((r) => r.fields.genre === "drone"))) && sheet.first === drone.map((r) => r.fields.name).sort(new Intl.Collator("en-GB", { numeric: true }).compare)[0], JSON.stringify(sheet));
  assert.deepEqual(await faults(), []);
});

test("5. it stays as it was left: a row opened and come back, day and night, and what matches no longer goes at the next press only", async () => {
  await show(page(PLAIN));
  await w.pressOn(mark("state"), 80); await w.pressOn(box("state", "mixed"), 60); await w.key("Escape");
  await w.pressOn(by("cost"), 60);
  await w.pressOn('nav [data-key="on"]', 60);
  const left = await names(), foot = await one(".a-count"), third = await w.inside(`document.querySelectorAll("tbody tr")[2].dataset.record`);
  await w.pressOn("tbody tr:nth-child(3) td:nth-child(1)", 700);
  assert.equal(await one("h1"), left[2]);
  await w.pressOn(".a-way button", 700);
  assert.deepEqual([await names(), await one(".a-count"), await one('[data-key="state"] > .a-by'), await sorted()], [left, foot, "State: mixed", [["cost", "descending"]]]);
  await w.tell({ type: "look", look: "light", dress: {} }); await sleep(200);
  assert.deepEqual([await names(), await one(".a-count")], [left, foot]);
  // it is changed: no longer mixed, and by far the dearest. It stays where it was, and says so
  await w.pressOn("tbody tr:nth-child(3) td:nth-child(1)", 700);
  await w.pressOn("#out", 200);
  await w.pressOn(".a-way button", 700);
  assert.deepEqual(await names(), left);
  assert.deepEqual(await words(".a-left"), ["No longer matches"]);
  assert.equal(await w.inside(`document.querySelector("tr[data-stays]").dataset.record`), third);
  await w.tell({ type: "look", look: "dark", dress: {} }); await sleep(200);
  assert.deepEqual(await names(), left);
  await w.pressOn('nav [data-key="back"]', 60);
  await w.pressOn('nav [data-key="on"]', 60);
  assert.ok(!(await w.inside(`!!document.querySelector('[data-record="${third}"]')`)) && !(await has(".a-left")));
  // the open panel and a number half typed are still there when something else on the page changes
  await w.pressOn(mark("cost"), 80);
  for (const k of "12") await w.key(k);
  await w.tell({ type: "look", look: "light", dress: {} }); await sleep(250);
  assert.deepEqual(await w.inside(`[!!document.querySelector(".a-panel"), document.activeElement.id, document.activeElement.value, document.activeElement.selectionStart]`), [true, "a-table-songs:cost:from", "12", 2]);
  for (const k of "0") await w.key(k);
  await w.key("Enter"); await sleep(60);
  assert.equal(await one('[data-key="cost"] > .a-by'), "Cost: from 120");
  // and what somebody else brings in: it finds its place and moves nothing that stands there out of it
  await show(page(`{ columns: ${COLUMNS}, order: ["name", "a-z"] }`));
  const were = await names();
  await w.tell({ type: "records", rows: [row("song", "new", { name: "A first one", genre: "dub" }, { turn: 9 })] }); await sleep(250);
  assert.deepEqual((await names()).slice(0, 5), ["A first one", ...were.slice(0, 4)]);
  assert.deepEqual(await faults(), []);
});

test("5b. also on a signed list, out of which a change takes a record, and where a page draws it again by itself", async () => {
  await show(page(`{ columns: [{ key: "name" }, { key: "plays" }] }`, { rows: `"out"` }));
  assert.equal(await w.inside(`document.querySelector(".a-table").dataset.list`), "out");
  const were = await names(), second = await w.inside(`document.querySelectorAll("tbody tr")[1].dataset.record`), song = songs(133).find((r) => `song:${r.key}` === second);
  await w.tell({ type: "records", rows: [{ ...song, fields: { ...song.fields, state: "idea" }, turn: 9 }] }); await sleep(250);
  assert.deepEqual([await names(), await words(".a-left")], [were, ["No longer matches"]]);
  await w.pressOn(by("plays"), 60);
  assert.ok(!(await names()).includes(were[1]));
  // without views, drawn by hand: the element stays the same one, with its page, its panel and the letters in it
  const byHand = `<div id="box" style="padding:30px"></div><script>const { el } = athena; window.A = athena; window.n = 0; const paint = () => athena.draw(document.getElementById("box"), [el("h2", "Drawn " + ++n), athena.table("songs", athena.list("song"), { columns: ${COLUMNS} })]); athena.on(paint); paint();</script>`;
  await show(byHand, { at: "" });
  await w.inside(`document.querySelector(".a-table").mine = 1`);
  await w.pressOn('nav [data-key="on"]', 60);
  await w.pressOn(mark("cost"), 80);
  for (const k of "7") await w.key(k);
  const [there, count] = [await names(), await one(".a-count")];
  await w.tell({ type: "records", rows: [row("place", "yard", { name: "The yard" }, { turn: 10 })] }); await sleep(250);
  assert.deepEqual(await w.inside(`[document.querySelector("h2").textContent, document.querySelector(".a-table").mine, document.activeElement.value, document.querySelectorAll(".a-table").length]`), ["Drawn 2", 1, "7", 1]);
  assert.deepEqual([await names(), await one(".a-count")], [there, count]);
  assert.deepEqual(await faults(), []);
});

test("6. nothing matches is one line with a way out; nothing there yet is another", async () => {
  await show(page(PLAIN));
  await w.pressOn(mark("name"), 80);
  for (const k of "qqq") await w.key(k);
  await sleep(60);
  assert.deepEqual([await words("tbody tr"), (await words("thead th")).length, await said()], [["Nothing matches. Show all"], 6, "Nothing matches."]);
  await w.key("Escape"); await sleep(60);
  await w.pressOn(".a-none button", 80);
  assert.ok((await names()).length > 6 && !(await has(".a-none")));
  await show(page(PLAIN), { kase: kase({ n: 0 }) });
  assert.deepEqual([await words("tbody tr"), (await words("thead th")).length, await has(".a-mark"), await has(".a-end")], [["Nothing there yet."], 6, false, false]);
  // a signed list says it in its own words
  await show(page(`{ columns: [{ key: "name" }] }`, { rows: `"out"` }), { kase: kase({ n: 0 }) });
  assert.deepEqual(await words("tbody tr"), ["Nothing is out"]);
  assert.deepEqual(await faults(), []);
});

test("7. up to five rows are not narrowed, only sorted; and what stands in a table of the page's own is left alone", async () => {
  await show(page(PLAIN, { home: "Overview", style: "" }).replace(`el("p", "Hello.")`, `el("table", { id: "sums" }, el("tr", el("td", "In"), el("td", "10")), el("tr", el("td", "Out"), el("td", "4")))`), { kase: kase({ n: 5 }), at: "" });
  assert.deepEqual(await w.inside(`[document.querySelectorAll("#sums button").length, document.querySelector("#sums").outerHTML.includes("a-")]`), [0, false]);
  await w.pressOn('.p-top [data-opens="all"]', 700);
  assert.deepEqual([(await names()).length, await has(".a-mark"), await has(".a-by")], [5, false, true]);
  await w.pressOn(by("plays"), 60);
  assert.deepEqual(await sorted(), [["plays", "descending"]]);
  await show(page(PLAIN), { kase: kase({ n: 6 }) });
  assert.ok(await has(mark("genre")));
  await show(page(`{ columns: [{ key: "name", filter: false }, { key: "genre" }] }`));
  assert.deepEqual([await has(mark("name")), await has(mark("genre"))], [false, true]);
});

test("8. by keyboard alone: to a heading, to its mark, into the panel, out of it again; the count is spoken, and only keys draw a ring", async () => {
  await show(page(PLAIN));
  const ring = () => w.inside(`(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== "none" && s.outlineColor !== "rgba(0, 0, 0, 0)" && parseFloat(s.outlineWidth) > 0; })()`);
  await w.pressOn(by("genre"), 60);
  assert.equal(await ring(), false, "a press of the mouse leaves no line");
  await w.key("Tab"); await sleep(40);
  assert.deepEqual([await w.inside(`document.activeElement.getAttribute("aria-label")`), await ring()], ["Narrow by Genre", true]);
  await w.key("Enter"); await sleep(80);
  assert.deepEqual(await w.inside(`[document.activeElement.id, document.querySelector(${JSON.stringify(mark("genre"))}).getAttribute("aria-expanded")]`), ["a-table-songs:genre:ambient", "true"]);
  await w.key("Tab"); await w.key(" "); await sleep(80);
  assert.equal(await one('[data-key="genre"] > .a-by'), "Genre: breakcore");
  assert.match(await said(), /^(1 to \d+ of 19\. )?19 of 133$/);
  assert.equal(await w.inside(`document.activeElement.id`), "a-table-songs:genre:breakcore");
  await w.key("Escape"); await sleep(80);
  assert.deepEqual(await w.inside(`[!!document.querySelector(".a-panel"), document.activeElement.getAttribute("aria-label"), document.querySelector("h1").textContent]`), [false, "Narrow by Genre", "Songs"]);
  // left with Tab the panel closes too, and the row under the keyboard opens with Enter
  await w.key("Enter"); await sleep(60);
  for (let i = 0; i < 7; i++) await w.key("Tab");
  await sleep(60);
  assert.equal(await has(".a-panel"), false);
  for (let i = 0; i < 20 && !(await w.inside(`document.activeElement.matches("tbody tr")`)); i++) await w.key("Tab");
  assert.equal(await ring(), true);
  const on = await names();
  await sleep(450); // what is entered right after another Enter belongs to that one (bridge.js)
  await w.key("Enter"); await sleep(700);
  assert.equal(await one("h1"), on[0]);
  await w.key("Escape"); await sleep(700);
  assert.deepEqual([await names(), await w.inside(`document.activeElement === document.querySelector("tbody tr")`)], [on, true]);
  // nobody sorts, narrows or turns by a drawing without a name
  assert.deepEqual(await w.inside(`[...document.querySelectorAll(".a-table :is(button,input,select)")].filter((e) => !(e.getAttribute("aria-label") || e.textContent.trim() || e.labels?.[0]?.textContent.trim())).length`), 0);
  assert.deepEqual(await faults(), []);
});

test("on a phone what matters most has a column, the rest stands under the first, and is sorted and narrowed there", async () => {
  await show(page(`{ columns: ${COLUMNS}, sums: { cost: true, plays: true } }`), { size: [420, 820] });
  assert.equal((await words("thead tr > th")).length, 2);
  assert.deepEqual(await w.inside(`[document.documentElement.scrollWidth <= innerWidth, document.querySelectorAll("tbody tr").length]`), [true, 6]);
  assert.equal(await one("tbody .a-under"), "Genre ambient State idea Plays 0 Made 8 Jan");
  await w.pressOn(by("plays"), 60);
  assert.match(await one("tbody .a-under"), /Plays 29,/);
  await w.pressOn(mark("state"), 100);
  const open = await at(".a-panel"); assert.ok(open[0] >= 0 && open[2] <= 420, `${open}`);
  await w.pressOn(box("state", "out"), 60);
  assert.ok((await words("tbody .a-under")).every((x) => /State out/.test(x)));
  assert.match(await one("tfoot .a-under"), /^Plays [\d,]+$/);
  assert.deepEqual(await faults(), []);
});

test("in Arabic all of it is turned round and speaks Arabic", async () => {
  const mine = { songs: "الأغاني", name: "الأغنية", genre: "النوع", state: "الحالة", cost: "الكلفة", plays: "الاستماع", made: "التاريخ" };
  const { frame } = await import("node:fs").then(({ readFileSync }) => ({ frame: Object.fromEntries([...readFileSync(new URL("../../apps/desktop/src/lumen/locale/ar.frame.ts", import.meta.url), "utf8").matchAll(/"frame\.page\.(\w+)": "([^"]*)"/g)].map((m) => [m[1], m[2]])) }));
  await show(page(PLAIN, { title: "الأغاني", home: "نظرة عامة" }), { kase: kase({ language: "ar", labels: mine }), words: frame });
  const name = await at('th [data-key="name"]'), made = await at('th [data-key="made"]');
  assert.ok(name[0] > made[2], `the first column stands on the right: ${name} ${made}`);
  assert.match(await one(".a-count"), /^1 إلى \d+ من 133$/);
  const [back, on] = [await at('nav [data-key="back"]'), await at('nav [data-key="on"]')];
  assert.ok(back[0] > on[0]);
  assert.match(await w.inside(`getComputedStyle(document.querySelector('nav [data-key="on"] svg')).transform`), /^matrix\(-1/);
  await w.pressOn(mark("genre"), 80);
  const open = await at(".a-panel"), head = await at('th [data-key="genre"]');
  assert.ok(open[2] <= head[2] + 12 && open[2] > head[0], `the panel begins where its heading does: ${open} ${head}`);
  await w.pressOn(box("genre", "dub"), 60);
  assert.match(await one(".a-end"), /عرض الكل/);
  assert.equal(await w.inside(`/[A-Za-z]{4}/.test([...document.querySelectorAll(".a-table :is(button,input,select)")].map((e) => e.getAttribute("aria-label") ?? "").join(" ").replace(/ambient|breakcore|drone|dub|folk|liquid|synthwave/g, ""))`), false);
  assert.deepEqual(await faults(), []);
});

test("a thousand rows: a press answers within 50 ms", async () => {
  await show(page(PLAIN), { kase: kase({ n: 1000 }) });
  const took = await w.inside(`(async () => {
    const out = {}, time = async (name, f) => { const all = []; for (let i = 0; i < 5; i++) { await new Promise((d) => requestAnimationFrame(() => setTimeout(d, 0))); const t = performance.now(); f(i); document.body.offsetHeight; all.push(performance.now() - t); } out[name] = all.sort((a, b) => a - b).map((x) => +x.toFixed(1)); };
    const $ = (s) => document.querySelector(s);
    await time("words", () => $(${JSON.stringify(by("name"))}).click()); await time("numbers", () => $(${JSON.stringify(by("cost"))}).click()); await time("page", () => $('nav [data-key="on"]').click());
    $(${JSON.stringify(mark("genre"))}).click(); await time("tick", () => $(${JSON.stringify(box("genre", "dub"))}).click());
    $(${JSON.stringify(mark("name"))}).click(); await time("letter", (i) => { const f = $(${JSON.stringify(box("name", "has"))}); f.value = "wide".slice(0, i + 1); f.dispatchEvent(new InputEvent("input", { bubbles: true })); });
    return out;
  })()`);
  console.log(`    a press on 1000 rows, ms, five times each: ${JSON.stringify(took)}`);
  for (const [name, all] of Object.entries(took)) assert.ok(all[2] < 50, `${name}: ${all}`);
});

test("a page's plain rules leave the table as it is, and what the page puts into a cell is its own", async () => {
  const BROAD = `<style>table{border:5px solid red;width:50%}td,th{padding:40px;font-size:30px;text-align:center}button,button:hover{background:#0a0;color:#fff;min-height:80px;padding:30px}input,select{height:90px;border:3px solid red}label,span{font-size:30px;line-height:3}svg{width:90px;height:90px}tr{height:200px}</style>`;
  const spec = `{ columns: [{ key: "name" }, { key: "genre", show: (r) => el("em", { class: "chip" }, r.genre) }, { key: "cost" }], sums: { cost: true }, only: { genre: ["dub"] } }`;
  const worn = () => w.inside(`[...document.querySelectorAll(".a-table *:not(.a-cell *)")].map((e) => { const s = getComputedStyle(e); return e.tagName + "." + e.getAttribute("class") + " " + ["width", "height", "padding", "fontSize", "color", "backgroundColor", "borderTopWidth", "textAlign", "lineHeight"].map((n) => n + ":" + s[n]).join(";"); })`);
  const looks = async (html) => { await show(html); await w.pressOn(mark("genre"), 80); await w.mouse("mouseMoved", 3, 60); await sleep(350); return worn(); };
  const as = await looks(page(spec)), broad = await looks(BROAD + page(spec, { style: ".chip{color:rgb(1,2,3)}" }));
  assert.equal(as.length, broad.length);
  for (const [i, was] of as.entries()) assert.equal(broad[i], was);
  assert.equal(await w.inside(`getComputedStyle(document.querySelector(".chip")).color`), "rgb(1, 2, 3)");
});

test("the frame's plain view of a record shows more than a handful of what names it as such a table", async () => {
  await show(page(PLAIN).replace("record: (kind, key)", "other: (kind, key)"));
  await w.inside(`athena.open("record:place:loft")`); await sleep(700);
  assert.deepEqual([await one(".a-plain h1"), await one(".a-plain section h2"), await words(".a-plain thead th")], ["The loft", "Song · Place", ["Song", "Genre", "State", "Cost", "Plays", "Made"]]);
  assert.match(await one(".a-plain .a-count"), /^1 to \d+ of \d+$/);
  await w.pressOn(".a-plain tbody tr", 700);
  assert.equal(await one(".a-plain h1"), "Wistful Tide 2");
  assert.deepEqual(await faults(), []);
});

test("what cannot be a table says why, in words she can mend it by", async () => {
  await show(page(PLAIN));
  const tried = (code) => w.inside(`(() => { try { ${code}; return "nothing"; } catch (e) { return e.message; } })()`);
  assert.match(await tried(`athena.table("x", athena.list("song"), { columns: [{ key: "price" }] })`), /"song" has no field "price" \(there are: name, genre, .*`of`/);
  assert.match(await tried(`athena.table("x", 7, { columns: [{ key: "name" }] })`), /the rows are records/);
  assert.match(await tried(`athena.table("x", "outs", { columns: [{ key: "name" }] })`), /no list "outs"/);
  assert.match(await tried(`athena.table("x", athena.list("song"), { columns: [{ key: "name", first: "dearest" }] })`), /"dearest" is no order/);
  assert.match(await tried(`athena.table("y", athena.list("song"), { columns: [{ key: "name" }], only: { state: ["out"] } })`), /"state", which is no column/);
});

test("the frame's own checks pass a page with such a table, by both lights and at every size", async () => {
  const laid = page(`{ columns: ${COLUMNS}, sums: { cost: true }, choose: (all) => el("button", { onclick: () => athena.put("song", all[0].key, { state: "out" }) }, "Put out") }`);
  d.lay({ case: kase({ n: 40 }), html: laid });
  await w.page.eval(`document.querySelector("iframe")?.remove()`);
  const look = await check(w, "look", 100), use = await check(w, "use", 150);
  for (const got of [look, use]) {
    assert.ok(got?.found?.length > 3, JSON.stringify(got));
    assert.deepEqual(got.found.filter((f) => f.ok === "no"), []);
  }
});
