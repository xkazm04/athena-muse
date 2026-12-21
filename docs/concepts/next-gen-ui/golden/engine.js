"use strict";
// Golden paths: the rules shared by the catalogue page and golden/check.cjs.
// A path is data. Its blueprint for any set of answers is computed here, never hand-written.
//   1. Base items: every source, tile and output without `when` that no option `adds`.
//   2. Items with `when` appear while the condition holds. Conditions on unanswered questions are false.
//   3. Answers apply in question order: each chosen option adds its `adds`, then removes its `drops`.
(function (root) {
  const W = (root.W = root.W || {});
  const vals = (a, id) => (a[id] == null ? [] : [].concat(a[id]));

  // { q, is } and { q, has } hold when the answer is or includes the value; { q, not } when it doesn't.
  // An array holds when every entry holds.
  function holds(w, a) {
    if (!w) return true;
    if (Array.isArray(w)) return w.every(x => holds(x, a));
    const v = vals(a, w.q);
    if (!v.length) return false;
    if ("is" in w) return v.includes(w.is);
    if ("has" in w) return v.includes(w.has);
    if ("not" in w) return !v.includes(w.not);
    return false;
  }

  // FRAMEWORK.md section 3: 2 + stakes + reversibility + unknowns + min(parties, 2) + sensitivity, capped to 2–9.
  const terms = pr => [["base", 2], ["stakes", pr.stakes], ["reversibility", pr.reversibility], ["unknowns", pr.unknowns], ["parties, up to 2", Math.min(pr.parties, 2)], ["sensitivity", pr.sensitivity]];
  const raw = pr => terms(pr).reduce((s, [, v]) => s + v, 0);
  const budget = pr => Math.max(2, Math.min(9, raw(pr)));

  function added(p) {
    const s = new Set();
    for (const q of p.questions) for (const o of q.options) for (const id of o.adds || []) s.add(id);
    return s;
  }
  const items = p => [...p.blueprint.sources, ...p.blueprint.tiles, ...p.blueprint.outputs];

  function evaluate(p, a = {}) {
    const add = added(p), on = new Set();
    for (const it of items(p)) if (it.when ? holds(it.when, a) : !add.has(it.id)) on.add(it.id);
    for (const q of p.questions) for (const v of vals(a, q.id)) {
      const o = q.options.find(x => x.v === v);
      if (!o || o.locked) continue;
      (o.adds || []).forEach(id => on.add(id));
      (o.drops || []).forEach(id => on.delete(id));
    }
    const keep = list => list.filter(it => on.has(it.id));
    return { sources: keep(p.blueprint.sources), tiles: keep(p.blueprint.tiles), outputs: keep(p.blueprint.outputs) };
  }
  const recs = p => Object.fromEntries(p.questions.map(q => [q.id, q.rec]));
  const key = bp => ["sources", "tiles", "outputs"].map(k => bp[k].map(x => x.id).join(",")).join("|");

  // Vocabulary from FRAMEWORK.md. Modules are listed in the order a build-up asks them.
  const vocab = {
    modules: ["outcome", "evidence", "method", "quality", "privacy", "autonomy", "audience", "cadence", "budget", "after"],
    moduleNames: { outcome: "Outcome", evidence: "Evidence", method: "Method", quality: "Quality bar", privacy: "Privacy", autonomy: "Autonomy", audience: "Audience", cadence: "Cadence", budget: "Budget", after: "After delivery" },
    modes: ["interview", "pick", "calibrate", "sort", "place", "converse", "import"],
    archetypes: ["flow", "pipeline", "matrix", "canvas", "map", "ledger", "timeline"],
    kinds: ["choice", "multi", "scale", "assume"],
    evidence: ["numbers", "documents", "images", "places", "people", "time", "text"],
    recurrence: ["one-off", "recurring", "ongoing"],
    horizon: ["hours", "weeks", "months"],
    expertise: ["novice", "practitioner", "expert"],
    develop: ["grow", "reuse", "close"],
    sourceKinds: ["app", "file", "mail", "web", "device", "you"],
    domains: ["Software", "Data & research", "Writing", "Money & tax", "Business", "Hiring & people", "Legal & admin", "Health & care", "Learning", "Home", "Travel & events", "Hobbies", "Community", "Creative"],
  };
  // FRAMEWORK.md section 9: one-off closes, recurring is reused, ongoing grows.
  const developDefault = pr => ({ "one-off": "close", recurring: "reuse", ongoing: "grow" })[pr.recurrence];

  // The glyph library of lumen/journey.js (viewBox 120 × 64, strokes only), copied so this folder runs on its own.
  const rows = (ys, f) => ys.map(f).join("");
  const glyphs = {
    graph: '<path d="M22 12 60 32M22 52 60 32M60 32 98 16M60 32 98 48M98 16 98 48"/><circle cx="22" cy="12" r="5"/><circle cx="22" cy="52" r="5"/><circle cx="60" cy="32" r="8"/><circle cx="98" cy="16" r="5"/><circle cx="98" cy="48" r="5"/>',
    dist: '<path d="M6 58H114M52 6V58"/>' + [6, 12, 24, 38, 46, 36, 24, 14, 8, 4].map((v, i) => `<rect x="${10 + i * 10}" y="${58 - v}" width="7" height="${v}" rx="1"/>`).join(""),
    list: rows([12, 26, 40, 54], y => `<rect x="8" y="${y - 4}" width="15" height="8" rx="4"/><path d="M32 ${y}H84M98 ${y}H112"/>`),
    spark: rows([12, 32, 52], y => `<path d="M8 ${y}H32"/><polyline points="42,${y + 5} 54,${y - 1} 64,${y + 3} 76,${y - 6} 88,${y} 100,${y - 4} 112,${y - 7}"/>`),
    lanes: rows([[14, 60], [32, 34], [50, 72]], ([y, w]) => `<path d="M8 ${y}H30"/><rect x="38" y="${y - 4}" width="74" height="8" rx="4"/><path d="M41 ${y}H${41 + w}"/>`),
    map: '<path d="M4 18H116M4 42H116M30 2V62M66 2V62M94 2V62M4 60 44 28 116 6"/><circle cx="48" cy="12" r="4"/><circle cx="82" cy="52" r="4"/><circle cx="18" cy="30" r="4"/><circle cx="104" cy="30" r="4"/><path d="M60 26l7 7-7 7-7-7Z"/>',
    image: '<rect x="8" y="6" width="104" height="52" rx="3"/><polyline points="8,50 38,24 58,40 74,28 112,52"/><circle cx="88" cy="18" r="6"/>',
    triptych: [8, 44, 80].map(x => `<rect x="${x}" y="6" width="32" height="44" rx="2"/><path d="M${x + 16} 16v22M${x + 10} 24h12"/><path d="M${x} 56h32"/>`).join(""),
    matrix: rows([12, 26, 40, 54], y => [16, 34, 52, 70, 88, 106].map(x => `<circle cx="${x}" cy="${y}" r="3.2"/>`).join("")),
    curve: '<path d="M10 4V56H116"/><path d="M12 10C40 12 56 26 74 42S102 54 114 54"/><path d="M72 4V56"/><circle cx="72" cy="40" r="4"/>',
    flow: '<path d="M8 14C52 14 56 10 112 10"/><path d="M8 30C52 30 60 34 112 34"/><path d="M8 46C48 46 64 56 112 56"/><path d="M8 10V50M112 6V60"/>',
    doc: '<path d="M10 10H70"/>' + rows([24, 34, 44, 54], y => `<path d="M10 ${y}H${y === 54 ? 74 : 110}"/>`),
    people: rows([12, 32, 52], y => `<circle cx="16" cy="${y}" r="6"/><path d="M30 ${y - 2}H86M30 ${y + 4}H64"/><circle cx="104" cy="${y}" r="3"/>`),
    range: '<path d="M8 36H112"/><path d="M32 24V48M88 24V48"/>' + [20, 38, 46, 52, 60, 66, 74, 98].map((x, i) => `<circle cx="${x}" cy="${36 + (i % 2 ? -6 : 6)}" r="3"/>`).join("") + '<path d="M60 14V58"/>',
    steps: '<path d="M6 58H114"/>' + [[10, 30, 28], [26, 26, 8], [42, 24, 6], [58, 20, 10], [74, 14, 8], [94, 14, 44]].map(([x, y, hh]) => `<rect x="${x}" y="${y}" width="12" height="${hh}" rx="1"/>`).join(""),
    timeline: '<path d="M6 32H114"/>' + [14, 40, 66, 92].map((x, i) => `<circle cx="${x}" cy="32" r="${i === 1 ? 7 : 4}"/><path d="M${x} ${i % 2 ? 18 : 40}V${i % 2 ? 26 : 46}"/>`).join(""),
    gallery: [[8, 6], [62, 6], [8, 36], [62, 36]].map(([x, y]) => `<rect x="${x}" y="${y}" width="50" height="24" rx="2"/>`).join("") + '<path d="M60 6V60"/>',
    check: rows([12, 32, 52], y => `<rect x="8" y="${y - 6}" width="12" height="12" rx="3"/><path d="M11 ${y}l3 3 5-6M30 ${y}H100"/>`),
    gauge: '<path d="M14 54A46 46 0 0 1 106 54"/><path d="M60 54 84 22"/><circle cx="60" cy="54" r="4"/><path d="M24 54H96"/>',
    code: '<path d="M10 10H40M18 22H70M18 34H58M10 46H48M18 58H90"/><path d="M96 20l-8 10 8 10M104 20l8 10-8 10"/>',
    question: '<circle cx="60" cy="32" r="24"/><path d="M52 26a8 8 0 1 1 11 7c-2 1-3 3-3 5v2"/><circle cx="60" cy="46" r="1.5"/>',
  };

  W.goldenEngine = { holds, terms, raw, budget, added, items, evaluate, recs, key, vocab, developDefault, glyphs };
})(typeof window !== "undefined" ? window : globalThis);
