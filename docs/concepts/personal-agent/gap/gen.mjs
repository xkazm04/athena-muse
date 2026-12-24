// Renders ../gap-analysis.html from data.mjs, and writes each section's status into ../index.html between
// its gap: markers. Every count and total on both pages is computed here.
// Run from anywhere: node docs/concepts/personal-agent/gap/gen.mjs (check.mjs first); with --check nothing is
// written, and it exits 1 when either page is behind the data.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ROWS, LEGACY, BEYOND, CAVEATS, SECTIONS, WAVES, REVISION, DATE, SNAPSHOTS, TESTS } from "./data.mjs";

const checking = process.argv.includes("--check");
const out = fileURLToPath(new URL("../gap-analysis.html", import.meta.url));
const spec = fileURLToPath(new URL("../index.html", import.meta.url));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const range = (lo, hi) => (lo === hi ? num(lo) : `${num(lo)}–${num(hi)}`);
const whole = (lo, hi) => `${Math.round(lo)}–${Math.round(hi)}`;

const STATUS = {
  built: { label: "Built", icon: "✓", fill: "#0aac23", on: "#ffffff" },
  partial: { label: "Partial", icon: "◐", fill: "#fbb315", on: "#0b0b0b" },
  missing: { label: "Missing", icon: "○", fill: "#f18a59", on: "#ffffff" },
  against: { label: "Works against", icon: "✕", fill: "#dc3c3d", on: "#ffffff" },
};
const ORDER = ["built", "partial", "missing", "against"];
const SIZE = { S: "under 1 week", M: "1–3 weeks", L: "3–6 weeks", XL: "over 6 weeks" };

// Parts of a row by wave: its split, or the whole row in its wave.
const parts = (r) => r.split ?? [{ wave: r.wave, low: r.low, high: r.high }];
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const total = { lo: sum(ROWS.map((r) => r.low)), hi: sum(ROWS.map((r) => r.high)) };
const waveSum = (pred) => {
  const ps = ROWS.flatMap(parts).filter((p) => pred(p.wave));
  return { lo: sum(ps.map((p) => p.low)), hi: sum(ps.map((p) => p.high)) };
};
const pilot = waveSum((w) => w <= 3);
const check = waveSum(() => true);
if (check.lo !== total.lo || check.hi !== total.hi) throw new Error("wave parts do not add up to the total");
const count = (rows, st) => rows.filter((r) => r.status === st).length;
const counts = Object.fromEntries(ORDER.map((st) => [st, count(ROWS, st)]));
const large = ROWS.filter((r) => r.size === "XL" || r.size === "L").sort((a, b) => b.high - a.high);
const largeSum = { lo: sum(large.map((r) => r.low)), hi: sum(large.map((r) => r.high)) };
const N = ROWS.length;
const pct = (n, of = N) => `${Math.round((n / of) * 100)}%`;
const statusText = (rows) => ORDER.map((st) => `${STATUS[st].label} ${count(rows, st)}`).join(", ");

// Every reading of the code, oldest first and now last. A row's `past` holds its status and estimate at each
// of SNAPSHOTS; `pilot` in it is the pilot path's share where a row was split across the decision to invest.
const last = SNAPSHOTS.length - 1;
for (const r of ROWS) if (r.past.length !== SNAPSHOTS.length) throw new Error(`${r.id}: a reading is missing from past`);
const pilotOf = (r, p) => p.pilot ?? (parts(r).every((x) => x.wave <= 3) ? [p.low, p.high] : parts(r).some((x) => x.wave <= 3) ? null : [0, 0]);
const READINGS = SNAPSHOTS.map((snap, i) => {
  const rows = ROWS.map((r) => ({ ...r, ...r.past[i] }));
  const shares = ROWS.map((r) => pilotOf(r, r.past[i]) ?? (() => { throw new Error(`${r.id}: past needs its pilot share`); })());
  return { ...snap, rows, total: { lo: sum(rows.map((r) => r.low)), hi: sum(rows.map((r) => r.high)) }, pilot: { lo: sum(shares.map((x) => x[0])), hi: sum(shares.map((x) => x[1])) } };
});
READINGS.push({ rev: REVISION, date: DATE, note: "now", rows: ROWS, total, pilot });
const first = READINGS[0], prev = READINGS[last], now = READINGS[last + 1];
const trail = (f) => READINGS.map(f).join(" → ");
const same = (a, b) => a.status === b.status && a.low === b.low && a.high === b.high;
const moved = ROWS.filter((r) => !same(r, r.past[last]));
const closed = ROWS.filter((r) => r.status === "built" && r.past[last].status !== "built");
const day = (d) => d.replace(/ \d{4}$/, "");
// A row's readings in one line, a run of equal ones told once by its first date.
function history(r) {
  const all = [...r.past, r].map((p, i) => ({ p, d: day(READINGS[i].date) }));
  const kept = all.filter((x, i) => i === 0 || !same(x.p, all[i - 1].p));
  return kept.length < 2 ? "" : kept.map(({ p, d }) => `${d}: ${STATUS[p.status].label.toLowerCase()}, ${range(p.low, p.high)} wk`).join(" → ");
}

const chip = (st) => `<span class="st"><i style="background:${STATUS[st].fill};color:${STATUS[st].on}" aria-hidden="true">${STATUS[st].icon}</i>${STATUS[st].label}</span>`;

function tallBar(rows, name = "") {
  const segs = ORDER.filter((st) => count(rows, st)).map((st) => {
    const n = count(rows, st);
    return `<span class="seg" style="flex:${n};background:${STATUS[st].fill};color:${STATUS[st].on}" title="${STATUS[st].label}: ${n} of ${rows.length} (${pct(n, rows.length)})">${n}</span>`;
  });
  return `<div class="tall" role="img" aria-label="${name ? `${esc(name)}: ` : ""}${rows.length} items. ${statusText(rows)}.">${segs.join("")}</div>`;
}
function thinBar(rows, name) {
  const segs = ORDER.filter((st) => count(rows, st)).map((st) => {
    const n = count(rows, st);
    return `<span style="flex:${n};background:${STATUS[st].fill}" title="${STATUS[st].label}: ${n} of ${rows.length}"></span>`;
  });
  return `<div class="thin" role="img" aria-label="${esc(name)}: ${statusText(rows)}">${segs.join("")}</div>`;
}

const legend = `<ul class="legend">${ORDER.map((st) => `<li>${chip(st)}</li>`).join("")}</ul>`;

const sectionRows = SECTIONS.map(([s, name]) => {
  const rs = ROWS.filter((r) => r.s === s);
  const lo = sum(rs.map((r) => r.low)), hi = sum(rs.map((r) => r.high));
  return `<tr><th scope="row"><a href="#sec-${s}"><span class="num">${s.padStart(2, "0")}</span> ${esc(name)}</a></th><td>${thinBar(rs, name)}</td>${ORDER.map((st) => `<td class="n">${count(rs, st) || "<span class=\"zero\">0</span>"}</td>`).join("")}<td class="n eff">${whole(lo, hi)}</td></tr>`;
}).join("\n");

function effortCell(r) {
  const split = r.split
    ? `<span class="split">${r.split.map((p) => `wave ${p.wave}: ${range(p.low, p.high)}`).join("<br>")}</span>`
    : "";
  return `<b title="${r.size}: ${SIZE[r.size]}">${r.size}</b><span>${range(r.low, r.high)} wk</span>${split}`;
}
function waveCell(r) {
  const ws = [...new Set(parts(r).map((p) => p.wave))];
  return ws.map((w) => `<a href="#wave-${w}" title="${esc(WAVES[w].name)}">${w}</a>`).join(" ");
}

const tbodies = SECTIONS.map(([s, name]) => {
  const rs = ROWS.filter((r) => r.s === s);
  const head = `<tr class="sec" id="sec-${s}"><th colspan="7" scope="rowgroup"><span class="num">${s.padStart(2, "0")}</span> ${esc(name)}</th></tr>`;
  const body = rs.map((r) => {
    const onPilot = parts(r).some((p) => p.wave <= 3) ? "1" : "0";
    return `<tr data-id="${r.id}" data-status="${r.status}" data-s="${s}" data-pilot="${onPilot}" data-moved="${moved.includes(r) ? "1" : "0"}">
<td class="id">${r.id}</td>
<td><strong>${esc(r.title)}</strong><p>${esc(r.vision)}</p></td>
<td><p>${esc(r.today)}</p><p class="ev">${r.ev.map(esc).join(" · ")}</p></td>
<td><p>${esc(r.gap)}</p>${r.since ? `<p class="night">Since ${day(prev.date)}: ${esc(r.since)}${r.ui ? " · screens only" : ""}</p>` : ""}${history(r) ? `<p class="hist">${esc(history(r))}</p>` : ""}</td>
<td>${chip(r.status)}</td>
<td class="effort">${effortCell(r)}</td>
<td class="wave">${waveCell(r)}</td>
</tr>`;
  }).join("\n");
  return `<tbody data-s="${s}">\n${head}\n${body}\n</tbody>`;
}).join("\n");

const VERDICT = {
  keep: { label: "Keep", note: "carries into the vision as it is, or with additions" },
  rework: { label: "Rework", note: "the idea stays; its shape changes" },
  retire: { label: "Retire", note: "the vision drops it, or it was specific to one business" },
  done: { label: "Settled", note: "reworked or retired as this page planned" },
};
const legacyGroups = ["keep", "rework", "retire", "done"].map((v) => {
  const items = LEGACY.filter((l) => l[0] === v);
  return `<tbody><tr class="sec"><th colspan="4" scope="rowgroup"><span class="verdict v-${v}">${VERDICT[v].label}</span> ${items.length} items, ${VERDICT[v].note}</th></tr>
${items.map(([, name, where, what, to]) => `<tr><td><strong>${esc(name)}</strong><p class="ev">${esc(where)}</p></td><td><p>${esc(what)}</p></td><td class="feeds">${to === "all" ? "everything" : esc(to)}</td></tr>`).join("\n")}
</tbody>`;
}).join("\n");

const beyondRows = BEYOND.map(([name, what, doc, open]) => `<tr><td><strong>${esc(name)}</strong><p class="ev">${esc(doc)}</p></td><td><p>${esc(what)}</p></td><td><p>${esc(open)}</p></td></tr>`).join("\n");

const titleOf = Object.fromEntries(ROWS.map((r) => [r.id, r.title]));
const waveCards = WAVES.map((w) => {
  const items = ROWS.flatMap((r) => parts(r).filter((p) => p.wave === w.n).map((p) => ({ r, p })));
  const lo = sum(items.map((i) => i.p.low)), hi = sum(items.map((i) => i.p.high));
  return `<article class="wave-card" id="wave-${w.n}">
<div class="wave-head"><span class="wave-n">${w.n}</span><div><h3>${esc(w.name)}</h3><p class="when">${esc(w.when)} · ${items.length} items · ${range(lo, hi)} engineer-weeks, est.</p></div></div>
<p>${esc(w.why)}</p>
<ul class="wave-items">${items.map(({ r, p }) => `<li><span class="id">${r.id}</span> ${esc(titleOf[r.id])}${p.what ? ` <em>(${esc(p.what)})</em>` : ""} ${chip(r.status)}</li>`).join("")}</ul>
</article>`;
}).join("\n");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
<title>Athena — Gap analysis against the target specification</title>
<style>
:root{
  --paper:#f8f6ef;--sheet:#fffef9;--ink:#172e2a;--sub:#4c5f58;--line:#cfd3c7;--hair:#e3e5dc;
  --accent:#b44224;--pine:#163e37;--green:#316458;--tint:#e9eee6;
  --serif:Georgia,"Times New Roman",serif;--sans:"Segoe UI","Helvetica Neue",Arial,sans-serif;
  --mono:"SFMono-Regular",Consolas,"Liberation Mono",monospace;
  --width:min(1400px,94%);--bar:64px;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:calc(var(--bar) + 12px)}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 var(--sans);-webkit-font-smoothing:antialiased}
a{color:inherit;text-underline-offset:.2em}
:focus-visible{outline:3px solid #d96434;outline-offset:3px}
[hidden]{display:none!important}
h1,h2,h3,p,ul{margin:0}
h1,h2,h3{font-family:var(--serif);font-weight:400;letter-spacing:-.035em;line-height:1.08}
h1{font-size:clamp(44px,5vw,72px);margin:18px 0 20px}
h1 em,h2 em{color:var(--accent);font-style:italic}
h2{font-size:clamp(32px,3.2vw,46px);margin-bottom:14px}
h3{font-size:24px;letter-spacing:-.02em}
p{color:var(--sub)}
strong{color:var(--ink);font-weight:600}
.wrap{width:var(--width);margin-inline:auto}
.label{display:flex;align-items:center;gap:12px;font:600 12px/1.5 var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--accent)}
.label:before{content:"";height:1px;width:32px;background:currentColor}
header.top{position:sticky;top:0;z-index:10;height:var(--bar);background:var(--paper);border-bottom:1px solid var(--line)}
header.top .wrap{height:100%;display:flex;align-items:center;justify-content:space-between;gap:24px}
.brand{font:400 26px/1 var(--serif);letter-spacing:-.04em;text-decoration:none}
.brand span{font:500 13px/1 var(--sans);letter-spacing:0;color:var(--sub);margin-left:10px}
nav{display:flex;gap:clamp(14px,2vw,30px);font-size:14px;font-weight:500}
nav a{text-decoration:none;padding:8px 0}
nav a:hover{color:var(--accent)}
.back{font-size:14px;font-weight:500;border:1px solid #aab4aa;border-radius:100px;padding:8px 16px;text-decoration:none;white-space:nowrap}
.back:hover{background:var(--tint)}
section{padding:56px 0;border-bottom:1px solid var(--line)}
.hero{padding:64px 0 48px}
.lede{font-size:19px;max-width:860px}
.meta{margin-top:22px;font:500 12px/1.6 var(--mono);letter-spacing:.04em;color:var(--sub)}
.intro{max-width:860px;margin-bottom:26px}
/* Status chip: icon + label, the color never alone */
.st{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:var(--ink);white-space:nowrap}
.st i{font-style:normal;display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;font-size:11px;line-height:1}
.legend{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:22px;margin:12px 0 0}
/* Tall segmented bar: one whole split into parts, 2px surface gap */
.tall{display:flex;gap:2px;height:28px;margin-top:8px}
.bar-label{margin-top:14px;font:500 12px/1.6 var(--mono);letter-spacing:.04em;color:var(--sub)}
.night{margin-top:8px;font:500 12px/1.5 var(--mono);color:var(--accent)}
#gap td .hist{margin-top:4px;font:12px/1.5 var(--mono);color:var(--sub)}
#gap td .night{color:var(--accent)}
.tall .seg{border-radius:4px;display:flex;align-items:center;padding-left:8px;font:600 13px/1 var(--sans);min-width:0;overflow:hidden}
.thin{display:flex;gap:2px;height:8px;min-width:160px}
.thin span{border-radius:4px}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin:34px 0}
.tile{background:var(--sheet);border:1px solid var(--line);border-radius:14px;padding:20px 22px}
.tile .k{font:600 12px/1.4 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--sub)}
.tile .v{font:600 34px/1.15 var(--sans);letter-spacing:-.02em;margin:8px 0 4px;color:var(--ink)}
.tile .v small{font-size:15px;font-weight:500;color:var(--sub);letter-spacing:0}
.tile p{font-size:14px}
table{width:100%;border-collapse:collapse;background:var(--sheet);border:1px solid var(--line);border-radius:12px}
th,td{text-align:left;vertical-align:top;padding:12px 14px;border-bottom:1px solid var(--hair)}
thead th{font:600 12px/1.4 var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--sub);background:var(--sheet)}
.sections td,.sections th{vertical-align:middle;padding:10px 14px}
.sections th a{text-decoration:none;font-weight:600}
.sections th a:hover{color:var(--accent)}
.num{font:600 12px/1 var(--mono);color:var(--accent);margin-right:6px}
td.n{text-align:right;font-variant-numeric:tabular-nums;width:84px}
.sections thead th.n{text-align:right}
td.eff{width:120px;font-weight:600}
.zero{color:#a3aca4}
.findings{display:grid;grid-template-columns:repeat(2,1fr);gap:16px 34px;margin-top:38px;list-style:none;padding:0}
.findings li{border-top:2px solid var(--ink);padding-top:12px;font-size:15.5px;color:var(--sub)}
/* Filters: one row above the table */
.filters{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;margin:8px 0 16px;position:sticky;top:var(--bar);z-index:5;background:var(--paper);padding:10px 0;border-bottom:1px solid var(--line)}
.filters .group{display:flex;gap:6px;flex-wrap:wrap}
.filters button{font:inherit;font-size:13px;border:1px solid #aab4aa;border-radius:100px;padding:5px 12px;background:transparent;color:var(--ink);cursor:pointer}
.filters button[aria-pressed="true"]{background:var(--ink);color:var(--sheet);border-color:var(--ink)}
.filters button[aria-pressed="true"] .st{color:var(--sheet)}
.filters select,.filters input[type=search]{font:inherit;font-size:13px;border:1px solid #aab4aa;border-radius:8px;padding:5px 10px;background:var(--sheet);color:var(--ink)}
.filters input[type=search]{min-width:200px}
.filters label{font-size:13px;display:flex;gap:6px;align-items:center}
.shown{margin-left:auto;font:500 12px/1 var(--mono);color:var(--sub)}
#gap{table-layout:fixed}
#gap thead th{position:sticky;top:calc(var(--bar) + 56px);z-index:2;border-bottom:1px solid var(--line)}
#gap td{font-size:14px}
#gap th:last-child,#gap td:last-child{padding-left:6px;padding-right:6px}
#gap td p{color:var(--ink)}
#gap td strong + p{margin-top:4px;color:var(--sub)}
#gap .st{white-space:normal;align-items:flex-start}
#gap .st i{flex:none;margin-top:1px}
#gap .ev,.legacy .ev{margin-top:8px;font:12px/1.5 var(--mono);color:var(--sub);word-break:break-word}
#gap .id,.wave-items .id{font:600 12px/1.6 var(--mono);color:var(--accent)}
tr.sec th{background:var(--tint);font:400 20px/1.2 var(--serif);letter-spacing:-.02em;padding:12px 14px}
.effort b{display:block;font:600 15px/1.2 var(--sans)}
.effort span{display:block;font-size:13px;color:var(--sub);font-variant-numeric:tabular-nums}
.effort .split{margin-top:6px;font-size:12px;line-height:1.5}
.wave a{display:inline-grid;place-items:center;min-width:24px;height:24px;border-radius:50%;border:1px solid var(--line);font:600 12px/1 var(--mono);text-decoration:none;background:var(--paper)}
.wave a:hover{border-color:var(--accent);color:var(--accent)}
.legacy td{font-size:14px}
.legacy td p{color:var(--ink)}
.legacy .feeds{font:600 12px/1.6 var(--mono);color:var(--accent);width:150px}
.verdict{display:inline-block;font:600 12px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;padding:5px 9px;border-radius:6px;margin-right:10px;vertical-align:2px}
.v-keep{background:var(--pine);color:#fff}.v-rework{background:#e2d9c3;color:var(--ink)}.v-done{background:var(--green);color:#fff}.v-retire{background:transparent;color:var(--ink);border:1px solid var(--ink)}
.waves{display:grid;grid-template-columns:repeat(2,1fr);gap:18px;align-items:start}
.wave-card{background:var(--sheet);border:1px solid var(--line);border-radius:14px;padding:22px 24px}
.wave-head{display:flex;gap:16px;align-items:flex-start;margin-bottom:10px}
.wave-n{display:inline-grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%;background:var(--ink);color:var(--sheet);font:600 17px/1 var(--mono)}
.when{font:500 12px/1.5 var(--mono);letter-spacing:.03em;margin-top:6px}
.wave-items{list-style:none;padding:0;margin-top:14px;display:grid;gap:6px;font-size:14px}
.wave-items li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;border-top:1px solid var(--hair);padding-top:6px}
.wave-items em{color:var(--sub);font-style:normal}
.wave-items .st{margin-left:auto;font-size:12px}
.method{columns:2;column-gap:40px}
.method li{break-inside:avoid;margin-bottom:12px;color:var(--sub)}
footer{padding:28px 0 48px;font-size:14px;color:var(--sub)}
@media (max-width:1100px){.tiles,.findings,.waves{grid-template-columns:1fr}.method{columns:1}nav{display:none}.filters,#gap thead th{position:static}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{header.top,.filters{position:static}#gap thead th{position:static}a.back{display:none}section{break-inside:auto}tr{break-inside:avoid}}
</style>
</head>
<body>
<header class="top"><div class="wrap">
  <a class="brand" href="#top">Athena<span>Gap analysis</span></a>
  <nav aria-label="Sections"><a href="#summary">Summary</a><a href="#table">Vision against today</a><a href="#legacy">What exists today</a><a href="#beyond">Beyond the vision</a><a href="#order">Order</a><a href="#method">Method</a></nav>
  <a class="back" href="index.html">Target specification</a>
</div></header>

<main id="top">
<section class="hero"><div class="wrap">
  <p class="label">Gap analysis · ${DATE}</p>
  <h1>Where the code stands <em>against the target.</em></h1>
  <p class="lede">The <a href="index.html">target specification</a> sets out twelve sections of principles. This page puts each one beside what the code does today: what is built, what is partly there, what is missing, and where today’s behaviour works against the target. Each gap carries an effort estimate and a place in the migration order.</p>
  <p class="meta">Specification: sections 01–12 as of ${first.date} · Code: revision ${REVISION} on main, read on ${DATE} · Earlier readings: ${SNAPSHOTS.map((x) => `${x.rev} (${day(x.date)})`).join(", ")} · Efforts: engineer-weeks still to go, estimates</p>
</div></section>

<section id="summary"><div class="wrap">
  <h2>Summary</h2>
  <p class="intro">${N} capabilities from the specification, by how far the code is from each, at every reading so far.</p>
${[...READINGS].reverse().map((x) => `  <p class="bar-label">${day(x.date)} · ${x.rev} · ${esc(x.note)} · ${whole(x.total.lo, x.total.hi)} weeks to go, est.</p>
  ${tallBar(x.rows, `${x.date}, at ${x.rev}`)}`).join("\n")}
  ${legend}
  <div class="tiles">
    <div class="tile"><div class="k">Built</div><div class="v">${counts.built} <small>of ${N} capabilities</small></div><p>Built: ${trail((x) => count(x.rows, "built"))}. Partial: ${trail((x) => count(x.rows, "partial"))}. Missing: ${trail((x) => count(x.rows, "missing"))}. Works against: ${trail((x) => count(x.rows, "against"))}. Since ${day(prev.date)}, ${moved.length} rows moved and ${closed.length} of them are now built.</p></div>
    <div class="tile"><div class="k">Pilot path · waves 0–3</div><div class="v">${whole(pilot.lo, pilot.hi)} <small>engineer-weeks, est.</small></div><p>What the specification’s 12-week pilot still needs in code: ${trail((x) => whole(x.pilot.lo, x.pilot.hi))}. The pilot itself, with real owners and real accounts, has not started.</p></div>
    <div class="tile"><div class="k">The full vision · waves 0–5</div><div class="v">${whole(total.lo, total.hi)} <small>engineer-weeks, est.</small></div><p>The sum of all ${N} estimates of what is left: ${trail((x) => whole(x.total.lo, x.total.hi))}. Parallel work shortens the calendar, not the effort.</p></div>
  </div>
  <p class="label" id="by-section">By section</p>
  <table class="sections" aria-labelledby="by-section">
    <thead><tr><th scope="col">Section</th><th scope="col">Status</th>${ORDER.map((st) => `<th scope="col" class="n">${STATUS[st].label}</th>`).join("")}<th scope="col" class="n">Effort, wk est.</th></tr></thead>
    <tbody>
${sectionRows}
    </tbody>
  </table>
  <ul class="findings">
    <li><strong>Most of the journey is built, on a scripted engine.</strong> One sentence becomes questions, a blueprint, a signature and a workspace, then an outcome with grow, reuse or close (sections 07, 08 and 11). The 50 golden sentences were walked end to end, but with scripted plans. No build-up played by a real model is on record; real models have played needs typed on Home and the onboarding of a code folder. A first real build-up is the most useful next check: these rows are the likeliest to move back.</li>
    <li><strong>The signature lists access but does not grant it.</strong> The sources signed at the end of a build-up are stored and shown, and nothing reads them afterwards (8.2, 10.1). So the panels wait for records, accounts still connect for the whole computer, and Gmail asks for reading and sending at once. The vision’s “access is a signature” needs this.</li>
    <li><strong>One screen arrived.</strong> Lumen replaced the old frame (1.1), and the screens that the overnight backend work waited for came with it. Some daemon features still have none, among them the replay before switching (5.7), a project’s own spending limits (5.5), the fields shared with outside hosts (4.9), and plans and budgets.</li>
    <li><strong>${counts.against === 1 ? "One row still works" : `${counts.against} rows still work`} against the vision.</strong> ${ROWS.filter((r) => r.status === "against").map((r) => `${esc(r.title)} (${r.id})`).join(", ")}: a personal chat in core is still saved, copied to paired computers, logged and sent to the chosen engine. ${counts.missing === 1 ? "One is" : `${counts.missing} are`} missing: ${ROWS.filter((r) => r.status === "missing").map((r) => `${esc(r.title.toLowerCase())} (${r.id})`).join(", ")}.</li>
    <li><strong>The first promise is not proven yet.</strong> The pilot starts from one mailbox and requests followed until the other side confirms (4.6). The records and overdue rules exist, but nothing files a request from the inbox, and “resolved” is still the model’s call. No twin has sent through a real account.</li>
    <li><strong>Coding workers run, but nobody reviews them.</strong> Claude Code or Codex works a goal on its own branch, and only a signature merges it. There is no second agent reading the patch, no diff to look at, and no measured sandbox (4.8).</li>
    <li><strong>${large.length} items are large</strong>: ${large.map((r) => `${esc(r.title.toLowerCase())} (${r.id})`).join(", ")}. Together ${range(largeSum.lo, largeSum.hi)} engineer-weeks (est.), about ${pct(largeSum.lo + largeSum.hi, total.lo + total.hi)} of what is left. The next largest group is many small ends: ${ROWS.filter((r) => r.high <= 1 && r.high > 0).length} rows need a week or less each.</li>
    <li><strong>The product grew past its specification.</strong> ${BEYOND.length} things were built that the twelve sections do not name, from answering a need before any project exists to sharing a project with another person. They are <a href="#beyond">listed below</a>, and the owner decided on 24 December 2026 that they stay outside the vision, so no count includes them.</li>
  </ul>
</div></section>

<section id="table"><div class="wrap">
  <h2>Vision <em>against</em> today</h2>
  <p class="intro">Each row: what the specification asks, what the code does at ${REVISION} with the files that show it, what closes the gap, and its estimate. A wave number links to the migration order. Under the gap: what moved the row since ${day(prev.date)}, and its earlier status and estimate.</p>
  <div class="filters" role="group" aria-label="Filter the table">
    <div class="group" aria-label="Status">${ORDER.map((st) => `<button type="button" data-status="${st}" aria-pressed="true">${chip(st)}</button>`).join("")}</div>
    <select id="f-section" aria-label="Section"><option value="all">All sections</option>${SECTIONS.map(([s, n]) => `<option value="${s}">${s.padStart(2, "0")} ${esc(n)}</option>`).join("")}</select>
    <label><input type="checkbox" id="f-pilot"> Pilot path only</label>
    <label><input type="checkbox" id="f-moved"> Moved since ${day(prev.date)}</label>
    <input type="search" id="f-q" placeholder="Search the table" aria-label="Search the table">
    <span class="shown" id="f-shown" aria-live="polite">${N} of ${N} shown</span>
  </div>
  <table id="gap">
    <colgroup><col style="width:4.5%"><col style="width:22%"><col style="width:28%"><col style="width:23.5%"><col style="width:10%"><col style="width:7.5%"><col style="width:4.5%"></colgroup>
    <thead><tr><th scope="col">#</th><th scope="col">The vision asks</th><th scope="col">Today in the code</th><th scope="col">To close the gap</th><th scope="col">Status</th><th scope="col">Effort, est.</th><th scope="col">Wave</th></tr></thead>
${tbodies}
  </table>
</div></section>

<section id="legacy"><div class="wrap">
  <h2>What exists today, <em>and what becomes of it</em></h2>
  <p class="intro">Features the code has now, read from the other side: what the vision keeps, what it reshapes and what it drops. The last column names the rows above that a feature feeds; its migration effort is counted there.</p>
  <table class="legacy">
    <colgroup><col style="width:38%"><col><col style="width:150px"></colgroup>
    <thead><tr><th scope="col">Today</th><th scope="col">What happens to it</th><th scope="col">Feeds</th></tr></thead>
${legacyGroups}
  </table>
</div></section>

<section id="beyond"><div class="wrap">
  <h2>Built <em>beyond the vision</em></h2>
  <p class="intro">Features that no section of the specification asks for. They are not counted in the rows or the totals above.</p>
  <table class="legacy">
    <colgroup><col style="width:26%"><col><col style="width:32%"></colgroup>
    <thead><tr><th scope="col">Feature</th><th scope="col">What it does</th><th scope="col">Still open</th></tr></thead>
    <tbody>${beyondRows}</tbody>
  </table>
</div></section>

<section id="order"><div class="wrap">
  <h2>Migration <em>order</em></h2>
  <p class="intro">Waves 0–3 follow the specification’s own pilot plan; waves 4 and 5 follow its decision to invest. In practice wave 4 came first: the journey workspace was built between 21 and 24 Dec, before the pilot. The waves now say what is left in each, not what to start with.</p>
  <div class="waves">
${waveCards}
  </div>
</div></section>

<section id="method"><div class="wrap">
  <h2>How this was <em>measured</em></h2>
  <ul class="method">
    <li><strong>Scope.</strong> Sections 01–12 of the specification. Its research notes, market study and industry cards are context, not rows.</li>
    <li><strong>Method.</strong> At each reading, four read-only passes over <code>src/athena</code> and <code>apps/desktop</code>: the workspace and views; the twin, delegation and signatures; models, cost and devices; the partner, memory and the journey. On ${DATE} every row was read again, not only the ones that seemed to have moved. A claim that changed a status was traced to code that the window really calls. Every file named in a row was checked to exist. The features were read, not run.</li>
    <li><strong>Tests at ${REVISION}.</strong> ${esc(TESTS)}</li>
    <li><strong>Statuses.</strong> Built: the code does what the vision asks, even if it has only been tried on fakes or the scripted engine; the row says so. Partial: some of it exists in code. Missing: nothing in code; a concept, a proposed ADR or the simulated Lumen prototype does not count. Works against: today’s behaviour goes the opposite way.</li>
    <li><strong>Effort.</strong> Engineer-weeks for one engineer who knows the repo, including tests, the wire contract on both sides and the doc line. S is ${SIZE.S}, M ${SIZE.M}, L ${SIZE.L}, XL ${SIZE.XL}. These are estimates of what is left, not measurements, and not the old number minus the work done.</li>
    <li><strong>Judgement calls.</strong> Encrypted sync (6.3) stays missing, although sealed bundles for sharing with people could be reused for it. Limited automatic replies (4.3) count as built, although the window always signs the same 24 hours and 10 messages. The build-up rows (7.1–7.3, 11.2) count as built on scripted evidence.</li>
    <li><strong>Corrected.</strong> The reading of 21 Dec said web mail and routine outreach could act without a card (10.3). They already waited on one at ${prev.rev}. It also asked for a test in 6.1 that already existed.</li>
    <li><strong>Not counted.</strong> Product design and research, the pilot itself, the independent clinical safety review the partner needs (3.3), provider agreements and security review.</li>
    <li><strong>Overlap.</strong> Rows that share work point at each other. Reading the signed sources touches both 8.2 and 10.1, and checking a playbook for names both 11.3 and 12.2, so the totals lean high rather than low.</li>
    <li><strong>Moving parts.</strong> ADRs 0029, 0030 and 0031 are still proposed, not accepted. Line numbers belong to ${REVISION}.</li>
  </ul>
</div></section>
</main>

<footer><div class="wrap">Athena · Gap analysis against the <a href="index.html">target specification</a> · ${N} capabilities, ${LEGACY.length} features of today · <a href="#top">Back to top</a></div></footer>

<script>
(() => {
  const rows = [...document.querySelectorAll("#gap tr[data-id]")];
  const bodies = [...document.querySelectorAll("#gap tbody")];
  const statusButtons = [...document.querySelectorAll(".filters button[data-status]")];
  const section = document.getElementById("f-section");
  const pilot = document.getElementById("f-pilot");
  const movedOnly = document.getElementById("f-moved");
  const q = document.getElementById("f-q");
  const shown = document.getElementById("f-shown");
  function apply() {
    const on = new Set(statusButtons.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.status));
    const term = q.value.trim().toLowerCase();
    let n = 0;
    for (const r of rows) {
      const show = on.has(r.dataset.status) && (section.value === "all" || r.dataset.s === section.value)
        && (!pilot.checked || r.dataset.pilot === "1") && (!movedOnly.checked || r.dataset.moved === "1") && (!term || r.textContent.toLowerCase().includes(term));
      r.hidden = !show;
      if (show) n++;
    }
    for (const b of bodies) b.hidden = !b.querySelector("tr[data-id]:not([hidden])");
    shown.textContent = n + " of " + rows.length + " shown";
  }
  for (const b of statusButtons) b.addEventListener("click", () => { b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")); apply(); });
  section.addEventListener("change", apply);
  pilot.addEventListener("change", apply);
  movedOnly.addEventListener("change", apply);
  q.addEventListener("input", apply);
})();
</script>
</body>
</html>
`;

// The status lines inside the specification, between <!-- gap:<name> --> and <!-- /gap -->.
const inline = {
  all: `<p class="fulfil lead"><strong>${counts.built} of ${N} capabilities built</strong>${thinBar(ROWS, "The whole specification")}<span>${ORDER.filter((st) => st !== "built" && counts[st]).map((st) => `${counts[st]} ${STATUS[st].label.toLowerCase()}`).join(" · ")} · code read on ${DATE}, ${REVISION}. <a href="gap-analysis.html">Gap analysis</a></span></p>`.replace(/<(\/?)div/g, "<$1span"),
  beyond: `<ul>${BEYOND.map(([name, what, doc]) => `<li><strong>${esc(name)}.</strong> ${esc(what)} <a href="../../../${esc(doc)}">Feature page</a></li>`).join("\n")}</ul>`,
};
for (const [s, name] of SECTIONS) {
  const rs = ROWS.filter((r) => r.s === s);
  inline[s] = `<a class="fulfil" href="gap-analysis.html#sec-${s}">${thinBar(rs, name)}<span>${ORDER.filter((st) => count(rs, st)).map((st) => `${count(rs, st)} ${STATUS[st].label.toLowerCase()}`).join(" · ")}${CAVEATS[s] ? ` · ${CAVEATS[s]}` : ""}</span></a>`.replace(/<(\/?)div/g, "<$1span");
}
let page = readFileSync(spec, "utf8").replace(/\r\n/g, "\n");
for (const [name, body] of Object.entries(inline)) {
  const at = new RegExp(`(<!-- gap:${name} -->)[\\s\\S]*?(<!-- /gap -->)`, "g");
  if ((page.match(at) ?? []).length !== 1) throw new Error(`index.html needs one gap:${name} marker`);
  page = page.replace(at, (_, a, b) => a + body + b);
}

if (checking) {
  const behind = [[out, html], [spec, page]].filter(([f, want]) => readFileSync(f, "utf8").replace(/\r\n/g, "\n") !== want).map(([f]) => f);
  console.log(behind.length ? `behind the data, run gen.mjs: ${behind.join(", ")}` : "ok: both pages match the data");
  process.exit(behind.length ? 1 : 0);
}
writeFileSync(out, html);
writeFileSync(spec, page);
console.log(JSON.stringify({ rows: N, counts, total, pilot, large: largeSum, legacy: LEGACY.length, beyond: BEYOND.length }));
