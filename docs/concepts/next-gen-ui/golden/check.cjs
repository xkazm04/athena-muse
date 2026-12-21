#!/usr/bin/env node
"use strict";
// Validates the 50 golden paths against FRAMEWORK.md. No dependencies.
// Run from anywhere: node docs/concepts/next-gen-ui/golden/check.cjs
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const dir = __dirname;
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ["engine.js", "paths.js"]) vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), ctx, { filename: f });
const E = ctx.W.goldenEngine, G = ctx.W.golden, V = E.vocab;

const errors = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);
const GLYPHS = ["graph", "dist", "list", "spark", "lanes", "map", "image", "triptych", "matrix", "curve", "flow", "doc", "people", "range", "steps", "timeline", "gallery", "check", "gauge", "code", "question"];
const LUMEN = [ // FRAMEWORK.md section 11
  { id: "release-date", intake: "interview", archetype: "flow", budget: 7, develop: "grow" },
  { id: "art-direction", intake: "pick", archetype: "canvas", budget: 5, develop: "grow" },
  { id: "vat-expenses", intake: "calibrate", archetype: "pipeline", budget: 9, develop: "reuse" },
  { id: "onsite-shortlist", intake: "sort", archetype: "matrix", budget: 9, develop: "reuse" },
  { id: "sell-flat", intake: "place", archetype: "map", budget: 9, develop: "close" },
];
const MAX = { title: 40, label: 42, option: 64, request: 120 };

// ------------------------------------------------------------------ vocabulary and sources
const glyphKeys = Object.keys(E.glyphs).sort();
if (glyphKeys.join() !== [...GLYPHS].sort().join()) fail("engine", `glyph library differs from the journey library: ${glyphKeys.join(", ")}`);

const sourceIds = new Set();
for (const s of G.sources) {
  const w = `source ${s.id}`;
  if (sourceIds.has(s.id)) fail(w, "duplicate id");
  sourceIds.add(s.id);
  for (const k of ["title", "publisher", "url", "finding"]) if (!s[k]) fail(w, `missing ${k}`);
  if (!/^https:\/\//.test(s.url || "")) fail(w, "url must be https");
  if (s.year != null && !(s.year >= 2023 && s.year <= 2026)) fail(w, "year out of range");
}

// ------------------------------------------------------------------ paths
if (G.paths.length !== 50) fail("paths", `expected 50, found ${G.paths.length}`);
const ids = new Set(), used = new Set();
G.paths.forEach((p, i) => {
  const w = `#${p.n} ${p.id}`;
  if (p.n !== i + 1) fail(w, `n should be ${i + 1}`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id)) fail(w, "id is not kebab-case");
  if (ids.has(p.id)) fail(w, "duplicate id");
  ids.add(p.id);
  if (!V.domains.includes(p.domain)) fail(w, `unknown domain ${p.domain}`);
  for (const k of ["title", "request", "persona"]) if (!p[k]) fail(w, `missing ${k}`);
  if (p.title.length > MAX.title) fail(w, `title longer than ${MAX.title} characters`);
  if (p.request.length > MAX.request) fail(w, `request longer than ${MAX.request} characters`);
  if (!/[.?!]$/.test(p.request)) fail(w, "request should be a sentence");
  if (!p.basis || !p.basis.length) fail(w, "no research basis");
  for (const b of p.basis || []) { if (!sourceIds.has(b)) fail(w, `basis ${b} is not a source`); used.add(b); }

  // profile and budget
  const pr = p.profile;
  const range = (k, lo, hi) => { if (!(Number.isInteger(pr[k]) && pr[k] >= lo && pr[k] <= hi)) fail(w, `profile.${k} must be ${lo}–${hi}`); };
  range("stakes", 0, 3); range("reversibility", 0, 2); range("unknowns", 0, 2); range("parties", 0, 3); range("sensitivity", 0, 2);
  for (const k of ["recurrence", "horizon", "expertise"]) if (!V[k].includes(pr[k])) fail(w, `profile.${k} ${pr[k]} unknown`);
  if (!pr.evidence || !pr.evidence.length || pr.evidence.some(e => !V.evidence.includes(e))) fail(w, "profile.evidence must use the evidence vocabulary");
  if (p.budget !== E.budget(pr)) fail(w, `budget ${p.budget} should be ${E.budget(pr)} (raw ${E.raw(pr)})`);
  if (!V.modes.includes(p.intake)) fail(w, `unknown intake mode ${p.intake}`);
  if (!V.archetypes.includes(p.archetype)) fail(w, `unknown archetype ${p.archetype}`);

  // blueprint
  const bp = p.blueprint, itemIds = new Set();
  for (const it of E.items(p)) {
    if (itemIds.has(it.id)) fail(w, `blueprint id ${it.id} used twice`);
    itemIds.add(it.id);
    if (!it.label) fail(w, `${it.id} has no label`);
    else if (it.label.length > MAX.label) fail(w, `${it.id} label longer than ${MAX.label} characters`);
  }
  bp.sources.forEach(s => { if (!V.sourceKinds.includes(s.kind)) fail(w, `source ${s.id} has unknown kind ${s.kind}`); });
  bp.tiles.forEach(t => { if (!GLYPHS.includes(t.glyph)) fail(w, `tile ${t.id} has unknown glyph ${t.glyph}`); });

  // questions
  const qs = p.questions, qIds = new Set();
  if (qs.length < 2) fail(w, "fewer than 2 questions");
  if (qs.length > p.budget) fail(w, `${qs.length} questions over a budget of ${p.budget}`);
  let lastModule = -1;
  for (const q of qs) {
    const wq = `${w} · ${q.id}`;
    if (qIds.has(q.id)) fail(wq, "duplicate question id");
    qIds.add(q.id);
    const mi = V.modules.indexOf(q.module);
    if (mi < 0) fail(wq, `unknown module ${q.module}`);
    if (mi < lastModule) fail(wq, `module ${q.module} is out of the framework's order`);
    lastModule = Math.max(lastModule, mi);
    if (!V.kinds.includes(q.kind)) fail(wq, `unknown kind ${q.kind}`);
    for (const k of ["q", "why", "because"]) if (!q[k]) fail(wq, `missing ${k}`);
    if (q.kind === "assume" && !q.statement) fail(wq, "an assume question needs a statement");
    const vals = q.options.map(o => o.v);
    if (new Set(vals).size !== vals.length) fail(wq, "duplicate option values");
    const open = q.options.filter(o => !o.locked);
    if (open.length < 2) fail(wq, "fewer than 2 options to choose from");
    for (const o of q.options) {
      if (!o.label) fail(wq, `option ${o.v} has no label`);
      else if (o.label.length > MAX.option) fail(wq, `option ${o.v} label longer than ${MAX.option} characters`);
      for (const id of [...(o.adds || []), ...(o.drops || [])]) if (!itemIds.has(id)) fail(wq, `option ${o.v} refers to missing ${id}`);
      if (o.locked) {
        if ((o.adds || []).length || (o.drops || []).length) fail(wq, `locked option ${o.v} must not change anything`);
        if (!p.locks.includes(o.locked)) fail(wq, `lock reason of ${o.v} is not listed in locks`);
      }
      if (o.required) {
        if (q.kind !== "multi") fail(wq, `only multi questions have required options (${o.v})`);
        if ((o.adds || []).length || (o.drops || []).length) fail(wq, `required option ${o.v} must not change anything`);
      }
    }
    const valid = v => open.some(o => o.v === v);
    if (q.kind === "multi") {
      if (!Array.isArray(q.rec) || !q.rec.length || q.rec.some(v => !valid(v))) fail(wq, "rec must list valid options");
      for (const o of q.options) if (o.required && !(q.rec || []).includes(o.v)) fail(wq, `required option ${o.v} missing from rec`);
    } else if (!valid(q.rec)) fail(wq, `rec ${q.rec} is not a valid option`);
  }
  // `when` conditions refer to real questions and options
  for (const it of E.items(p)) for (const c of [].concat(it.when || [])) {
    const q = qs.find(x => x.id === c.q);
    const v = c.is ?? c.has ?? c.not;
    if (!q) fail(w, `${it.id}.when refers to missing question ${c.q}`);
    else if (!q.options.some(o => o.v === v)) fail(w, `${it.id}.when refers to missing option ${c.q}=${v}`);
  }

  // every option changes the blueprint; every item can appear
  const rec = E.recs(p), seen = new Set();
  const mark = bp2 => ["sources", "tiles", "outputs"].forEach(k => bp2[k].forEach(x => seen.add(x.id)));
  const base = E.evaluate(p, rec); mark(base);
  for (const q of qs) {
    const wq = `${w} · ${q.id}`;
    if (q.kind === "multi") {
      for (const o of q.options) {
        if (o.locked || o.required) continue;
        const on = q.rec.includes(o.v);
        const alt = E.evaluate(p, { ...rec, [q.id]: on ? q.rec.filter(v => v !== o.v) : [...q.rec, o.v] });
        mark(alt);
        if (E.key(alt) === E.key(base)) fail(wq, `option ${o.v} changes nothing`);
      }
    } else {
      const keys = new Map();
      for (const o of q.options) {
        if (o.locked) continue;
        const alt = E.evaluate(p, { ...rec, [q.id]: o.v });
        mark(alt);
        const k = E.key(alt);
        if (keys.has(k)) fail(wq, `options ${keys.get(k)} and ${o.v} give the same blueprint`);
        keys.set(k, o.v);
      }
    }
  }
  for (const id of itemIds) if (!seen.has(id)) fail(w, `${id} never appears for any single answer`);

  // gates, locks, develop, done
  const gated = bp.outputs.filter(o => o.gate);
  if (p.gates.length && !gated.length) fail(w, "gates listed but no gated output");
  if (gated.length && !p.gates.length) fail(w, "gated outputs but no gates listed");
  if (!Array.isArray(p.locks)) fail(w, "locks must be a list");
  if (!V.develop.includes(p.develop.path)) fail(w, `unknown develop path ${p.develop.path}`);
  if (p.develop.path !== E.developDefault(pr)) fail(w, `develop ${p.develop.path} differs from the default ${E.developDefault(pr)} for ${pr.recurrence}`);
  if (!p.develop.why) fail(w, "develop needs a reason");
  if (!p.done || !p.done.length) fail(w, "done is empty");
});
for (const s of sourceIds) if (!used.has(s)) fail(`source ${s}`, "not used by any path");

// ------------------------------------------------------------------ the five Lumen projects
LUMEN.forEach((l, i) => {
  const p = G.paths[i];
  if (!p || p.id !== l.id) return fail(`#${i + 1}`, `should be ${l.id}`);
  for (const k of ["intake", "archetype", "budget"]) if (p[k] !== l[k]) fail(`#${i + 1} ${p.id}`, `${k} ${p[k]} differs from FRAMEWORK.md (${l[k]})`);
  if (p.develop.path !== l.develop) fail(`#${i + 1} ${p.id}`, `develop ${p.develop.path} differs from FRAMEWORK.md (${l.develop})`);
});

// ------------------------------------------------------------------ coverage
const count = (k, vals) => Object.fromEntries(vals.map(v => [v, G.paths.filter(p => p[k] === v).length]));
const modes = count("intake", V.modes), arch = count("archetype", V.archetypes);
for (const [m, c] of Object.entries(modes)) if (c < 4) fail("coverage", `intake mode ${m} used ${c} times (minimum 4)`);
for (const [a, c] of Object.entries(arch)) if (c < 4) fail("coverage", `archetype ${a} used ${c} times (minimum 4)`);
const budgets = {};
for (const p of G.paths) budgets[p.budget] = (budgets[p.budget] || 0) + 1;
for (let b = 2; b <= 9; b++) if (!budgets[b]) fail("coverage", `no path with budget ${b}`);
const domains = count("domain", V.domains);
for (const [d, c] of Object.entries(domains)) if (!c) fail("coverage", `domain ${d} has no path`);

// ------------------------------------------------------------------ repo rules for the folder
for (const f of fs.readdirSync(dir)) {
  if (!/\.(js|cjs|css|html|md)$/.test(f)) continue;
  const text = fs.readFileSync(path.join(dir, f), "utf8");
  if (/[A-Za-z]:[\\/](Users|Program)|\/home\/[a-z]|\/Users\/[A-Za-z]/.test(text)) fail(f, "contains a machine path");
  if (f !== "check.cjs" && /\bhttps?:\/\/(?!www\.|cdn\.openai|openai\.com|zapier|anthropic|nber)/.test(text) && f !== "paths.js") fail(f, "links outside the research sources");
}

// ------------------------------------------------------------------ report
const qTotal = G.paths.reduce((s, p) => s + p.questions.length, 0);
const bTotal = G.paths.reduce((s, p) => s + p.budget, 0);
console.log(`golden paths: ${G.paths.length} · sources: ${G.sources.length} · questions: ${qTotal} against a budget of ${bTotal}`);
console.log("modes      ", Object.entries(modes).map(([k, v]) => `${k} ${v}`).join(" · "));
console.log("archetypes ", Object.entries(arch).map(([k, v]) => `${k} ${v}`).join(" · "));
console.log("budgets    ", Object.entries(budgets).map(([k, v]) => `${k}: ${v}`).join(" · "));
console.log("domains    ", Object.entries(domains).map(([k, v]) => `${k} ${v}`).join(" · "));
if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  errors.forEach(e => console.error("  " + e));
  process.exit(1);
}
console.log("\nall checks passed");
