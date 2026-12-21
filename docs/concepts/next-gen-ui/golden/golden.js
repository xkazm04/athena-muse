"use strict";
// Golden paths catalogue: L0 grid with filters and coverage, L1 path with a live blueprint, L2 research and record.
// Offline: classic scripts, no requests. Rules live in engine.js, data in paths.js.
(function () {
  const E = W.goldenEngine, G = W.golden, V = E.vocab;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pad = n => String(n).padStart(2, "0");
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const glyph = name => `<svg viewBox="0 0 120 64" aria-hidden="true">${E.glyphs[name] || E.glyphs.question}</svg>`;
  const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';

  // FRAMEWORK.md sections 5, 6 and 2, in the words the page shows.
  const MODE = {
    interview: { c: "#5be7ff", d: "Answers one question card at a time, previewing each option." },
    pick: { c: "#ffb867", d: "Reacts to candidates: chooses, ranks, marks what works." },
    calibrate: { c: "#b69cff", d: "Corrects Athena on a few real samples, then sets a trade-off." },
    sort: { c: "#ff8fb1", d: "Drags criteria or items into buckets and orders them." },
    place: { c: "#b9f27c", d: "Confirms things on a map, plan or calendar, then checks what exists." },
    converse: { c: "#8fe3cf", d: "Talks freely; Athena pins the facts she hears as cards to confirm." },
    import: { c: "#f3dfb8", d: "Drops a file or brief; Athena proposes the plan to confirm." },
  };
  const ARCH = {
    flow: { g: "flow", d: "Sources → panels → outputs." },
    pipeline: { g: "lanes", d: "Items move through stages and routes." },
    matrix: { g: "matrix", d: "Criteria × evidence." },
    canvas: { g: "triptych", d: "Candidates and references side by side." },
    map: { g: "map", d: "Places and routes, with a timeline." },
    ledger: { g: "dist", d: "Money or time by period." },
    timeline: { g: "timeline", d: "Milestones and dependencies." },
  };
  const DEV = { grow: "Grow", reuse: "Reuse", close: "Close" };
  const DEV_D = { grow: "The next build-up asks only what changed.", reuse: "Keeps the playbook, not the personal data.", close: "Revokes access, deletes copies, keeps decisions and receipts." };
  const PROFILE = [
    ["stakes", "Stakes", 3, ["low", "medium", "high", "regulated"]],
    ["reversibility", "Reversibility", 2, ["drafts only", "some outbound", "irreversible"]],
    ["unknowns", "Unknowns", 2, ["clear", "partial", "open"]],
    ["parties", "Parties", 3, ["just me", "one other", "several", "public"]],
    ["sensitivity", "Sensitivity", 2, ["public", "personal", "special"]],
  ];
  const KIND = { app: "app", file: "files", mail: "mail", web: "web", device: "device", you: "you" };

  // ------------------------------------------------------------------ L0
  const F = { q: "", domain: new Set(), mode: new Set(), arch: new Set(), after: new Set(), bmin: 2, bmax: 9 };
  const byId = new Map(G.paths.map(p => [p.id, p]));
  const sourceById = new Map(G.sources.map(s => [s.id, s]));

  function cardHtml(p) {
    const m = MODE[p.intake], a = ARCH[p.archetype];
    const ticks = Array.from({ length: 9 }, (_, i) => `<i class="${i < p.budget ? "on" : ""}"></i>`).join("");
    return `<a class="card" href="#p/${p.id}" data-id="${p.id}" style="--m:${m.c}" aria-label="${esc(`${p.n}. ${p.title}. ${p.domain}. ${cap(p.intake)}, ${p.archetype}, budget ${p.budget}.`)}">
      <div class="meta"><span class="n">${pad(p.n)}</span><span class="dom">${esc(p.domain)}</span>
        <span class="bud" title="Question budget ${p.budget}"><span class="ticks">${ticks}</span><b>${p.budget}</b></span></div>
      <p class="req">“${esc(p.request)}”</p>
      <div class="chips"><span class="chip"><i></i>${cap(p.intake)}</span><span class="chip">${glyph(a.g)}${cap(p.archetype)}</span><span class="chip dev">${DEV[p.develop.path]}</span>${p.n <= 5 ? '<span class="chip lumen">Lumen</span>' : ""}</div>
    </a>`;
  }

  function chips(el, key, values, label, extra) {
    el.innerHTML = values.map(v => {
      const c = G.paths.filter(p => (key === "after" ? p.develop.path : key === "domain" ? p.domain : key === "mode" ? p.intake : p.archetype) === v).length;
      return `<button type="button" class="fchip" data-k="${key}" data-v="${esc(v)}" aria-pressed="false" ${key === "mode" ? `style="--c:${MODE[v].c}"` : ""}>${extra ? extra(v) : ""}${esc(label(v))}<small>${c}</small></button>`;
    }).join("");
  }

  function coverage() {
    const cell = (m, a) => G.paths.filter(p => p.intake === m && p.archetype === a).length;
    const max = Math.max(...V.modes.flatMap(m => V.archetypes.map(a => cell(m, a))));
    let h = '<span></span>' + V.archetypes.map(a => `<span class="ch" title="${cap(a)}">${glyph(ARCH[a].g)}<span class="sr">${a}</span></span>`).join("") + '<span class="tot" title="Paths per mode">Σ</span>';
    for (const m of V.modes) {
      h += `<span class="rh">${cap(m)}</span>`;
      for (const a of V.archetypes) {
        const c = cell(m, a);
        h += `<button type="button" class="${c ? "" : "zero"}" data-m="${m}" data-a="${a}" style="--k:${c / max}" aria-pressed="false" aria-label="${cap(m)} and ${a}: ${c} path${c === 1 ? "" : "s"}">${c}</button>`;
      }
      h += `<span class="tot">${G.paths.filter(p => p.intake === m).length}</span>`;
    }
    h += '<span class="rh" title="Paths per archetype">Σ</span>' + V.archetypes.map(a => `<span class="tot">${G.paths.filter(p => p.archetype === a).length}</span>`).join("") + "<span></span>";
    $("#coverage").innerHTML = h;
  }

  function hist() {
    const counts = Array.from({ length: 8 }, (_, i) => G.paths.filter(p => p.budget === i + 2).length);
    const max = Math.max(...counts);
    $("#f-hist").innerHTML = counts.map((c, i) => `<div data-b="${i + 2}" style="height:${Math.max(8, (c / max) * 100)}%" title="Budget ${i + 2}: ${c} paths"><span>${i + 2}</span></div>`).join("");
  }

  const match = p => {
    if (F.q) {
      const hay = `${p.title} ${p.request} ${p.persona} ${p.domain} ${p.intake} ${p.archetype}`.toLowerCase();
      if (!F.q.split(/\s+/).every(w => hay.includes(w))) return false;
    }
    if (F.domain.size && !F.domain.has(p.domain)) return false;
    if (F.mode.size && !F.mode.has(p.intake)) return false;
    if (F.arch.size && !F.arch.has(p.archetype)) return false;
    if (F.after.size && !F.after.has(p.develop.path)) return false;
    return p.budget >= F.bmin && p.budget <= F.bmax;
  };

  function apply() {
    let shown = 0;
    for (const el of $$(".card")) { const ok = match(byId.get(el.dataset.id)); el.hidden = !ok; shown += ok; }
    $("#grid .empty")?.remove();
    if (!shown) $("#grid").insertAdjacentHTML("beforeend", '<p class="empty">No path matches these filters. <button type="button" class="ghost" data-reset>Reset filters</button></p>');
    $("#count").textContent = shown === G.paths.length ? `All ${shown} paths` : `${shown} of ${G.paths.length} paths`;
    for (const b of $$(".fchip")) b.setAttribute("aria-pressed", F[b.dataset.k].has(b.dataset.v));
    for (const b of $$("#coverage button")) b.setAttribute("aria-pressed", F.mode.size === 1 && F.arch.size === 1 && F.mode.has(b.dataset.m) && F.arch.has(b.dataset.a));
    for (const d of $$("#f-hist div")) d.classList.toggle("off", +d.dataset.b < F.bmin || +d.dataset.b > F.bmax);
    $("#bmin").value = F.bmin; $("#bmax").value = F.bmax;
    $("#bout").textContent = F.bmin === F.bmax ? `${F.bmin}` : `${F.bmin}–${F.bmax}`;
  }

  function reset() {
    F.q = ""; $("#q").value = "";
    ["domain", "mode", "arch", "after"].forEach(k => F[k].clear());
    F.bmin = 2; F.bmax = 9;
    apply();
  }

  function initL0() {
    $("#grid").innerHTML = G.paths.map(cardHtml).join("");
    chips($("#f-domain"), "domain", V.domains, d => d);
    chips($("#f-mode"), "mode", V.modes, cap, () => "<i></i>");
    chips($("#f-arch"), "arch", V.archetypes, cap, a => glyph(ARCH[a].g));
    chips($("#f-after"), "after", V.develop, v => DEV[v]);
    coverage(); hist();
    $(".side").addEventListener("click", e => {
      const f = e.target.closest(".fchip");
      if (f) { const s = F[f.dataset.k]; s.has(f.dataset.v) ? s.delete(f.dataset.v) : s.add(f.dataset.v); return apply(); }
      const c = e.target.closest("#coverage button");
      if (c) {
        const on = c.getAttribute("aria-pressed") === "true";
        F.mode.clear(); F.arch.clear();
        if (!on) { F.mode.add(c.dataset.m); F.arch.add(c.dataset.a); }
        return apply();
      }
    });
    $("#reset").addEventListener("click", reset);
    $("#grid").addEventListener("click", e => { if (e.target.closest("[data-reset]")) reset(); });
    $("#q").addEventListener("input", e => { F.q = e.target.value.trim().toLowerCase(); apply(); });
    $("#bmin").addEventListener("input", e => { F.bmin = +e.target.value; if (F.bmin > F.bmax) F.bmax = F.bmin; apply(); });
    $("#bmax").addEventListener("input", e => { F.bmax = +e.target.value; if (F.bmax < F.bmin) F.bmin = F.bmax; apply(); });
    apply();
  }

  // ------------------------------------------------------------------ L1
  const answers = new Map(); // path id → answers, kept while the page is open
  let cur = null, last = null, lastFocus = null;

  const answersOf = p => { if (!answers.has(p.id)) answers.set(p.id, E.recs(p)); return answers.get(p.id); };
  const isOn = (q, a, v) => [].concat(a[q.id] ?? []).includes(v);
  const withOption = (q, a, v) => {
    if (q.kind !== "multi") return { ...a, [q.id]: v };
    const now = [].concat(a[q.id] ?? []);
    return { ...a, [q.id]: now.includes(v) ? now.filter(x => x !== v) : [...now, v] };
  };
  const ids = bp => new Set(["sources", "tiles", "outputs"].flatMap(k => bp[k].map(x => x.id)));
  const labelOf = (p, id) => E.items(p).find(x => x.id === id)?.label || id;

  function profileHtml(p) {
    const pr = p.profile, m = MODE[p.intake];
    const bars = PROFILE.map(([k, name, max, words]) => {
      const v = pr[k], counted = k === "parties" ? Math.min(v, 2) : v;
      const segs = Array.from({ length: max }, (_, i) => `<i class="${i < v ? "on" : ""}"></i>`).join("");
      return `<div class="pr"><span class="k">${name}</span><span class="bar" aria-hidden="true">${segs}</span><span class="v">+${counted}</span>
        <small>${words[v]}${k === "parties" && v > 2 ? " · counts up to 2" : ""}</small></div>`;
    }).join("");
    const terms = E.terms(pr), raw = E.raw(pr);
    const formula = terms.map(([n, v], i) => `${i ? "+ " : ""}<b>${v}</b> ${n === "parties, up to 2" ? "parties" : n}`).join(" ");
    const asked = p.questions.length;
    return `
      <section><h3>How I read the request</h3>
        <div class="prof">${bars}</div>
        <div class="tags"><span class="chip">${esc(pr.recurrence)}</span><span class="chip">${esc(pr.horizon)}</span><span class="chip">${esc(pr.expertise)}</span>${pr.evidence.map(e => `<span class="chip dev">${esc(e)}</span>`).join("")}</div>
        <div class="formula">${formula}<span class="eq">= <em>${raw > 9 ? `${raw} → capped at 9` : raw}</em> questions at most</span></div>
        <div class="asked"><span class="dots" aria-hidden="true">${Array.from({ length: p.budget }, (_, i) => `<i class="${i < asked ? "on" : ""}"></i>`).join("")}</span>asks ${asked} of ${p.budget}</div>
      </section>
      <section><h3>Intake · ${cap(p.intake)}</h3><p class="def">${esc(m.d)}</p></section>
      <section><h3>Archetype · ${cap(p.archetype)}</h3><p class="def">${esc(ARCH[p.archetype].d)}</p></section>
      <section><h3>Signed before it happens</h3>${p.gates.length ? `<ul class="plain">${p.gates.map(g => `<li>${LOCK}<span>${esc(g)}</span></li>`).join("")}</ul>` : '<p class="def">Nothing leaves; every output stays a draft.</p>'}</section>
      ${p.locks.length ? `<section><h3>Locked</h3><ul class="plain">${p.locks.map(l => `<li><span class="x" aria-hidden="true">×</span><span>${esc(l)}</span></li>`).join("")}</ul></section>` : ""}
      <section><h3>After delivery · ${DEV[p.develop.path]}</h3><p class="def">${esc(p.develop.why)}</p></section>
      <section><h3>Done means</h3><ul class="plain">${p.done.map(d => `<li><span class="ok" aria-hidden="true">✓</span><span>${esc(d)}</span></li>`).join("")}</ul></section>
      <button type="button" class="ghost wide basis" data-go="basis">Research basis and test record</button>`;
  }

  function questionHtml(p, q, i, a) {
    const opts = q.options.map(o => {
      if (o.locked) return `<button type="button" class="opt locked" aria-disabled="true" data-q="${q.id}" data-v="${esc(o.v)}" title="${esc(o.locked)}">${LOCK}${esc(o.label)}<span class="sr">. Locked: ${esc(o.locked)}</span></button>`;
      const on = isOn(q, a, o.v), rec = [].concat(q.rec).includes(o.v);
      return `<button type="button" class="opt${o.required ? " req" : ""}" aria-pressed="${on}" data-q="${q.id}" data-v="${esc(o.v)}"${o.required ? ' aria-disabled="true" title="Always read"' : ""}>${rec ? '<span class="star" aria-hidden="true"></span>' : ""}${esc(o.label)}${rec ? '<span class="sr"> (Athena\'s pick)</span>' : ""}${o.required ? '<span class="sr"> (always read)</span>' : ""}</button>`;
    }).join("");
    const locked = q.options.filter(o => o.locked);
    const recLabel = [].concat(q.rec).map(v => q.options.find(o => o.v === v)?.label).join(", ");
    return `<article class="q" data-q="${q.id}">
      <header><span class="mod">${V.moduleNames[q.module]}</span><span>· ${q.kind === "assume" ? "assumption" : q.kind === "multi" ? "pick any" : q.kind}</span><span class="idx">${i + 1} / ${p.questions.length}</span></header>
      <h4>${esc(q.q)}</h4>
      ${q.statement ? `<p class="stmt">${esc(q.statement)}</p>` : ""}
      <div class="opts" role="group" aria-label="${esc(q.q)}">${opts}</div>
      ${locked.map(o => `<p class="lockwhy">${LOCK}${esc(o.locked)}</p>`).join("")}
      <p class="because"><b>Athena's pick:</b> ${esc(recLabel)}. ${esc(q.because)}</p>
      <p class="why">Why I ask: ${esc(q.why)}</p>
      <div class="hatch"><button type="button" data-hatch="decide">Decide for me</button><button type="button" data-hatch="unsure">Not sure yet</button></div>
    </article>`;
  }

  function blueprintHtml(p, bp, mk) {
    const on = ids(bp);
    const cls = id => (mk.add.has(id) ? " add" : mk.del.has(id) ? " del" : "") + (mk.pv && (mk.add.has(id) || mk.del.has(id)) ? " pv" : "");
    const show = list => list.filter(x => on.has(x.id) || mk.del.has(x.id));
    const src = show(p.blueprint.sources), tiles = show(p.blueprint.tiles), outs = show(p.blueprint.outputs);
    const empty = '<span class="bp-empty">Nothing yet</span>';
    return `<div class="bp" aria-label="Blueprint">
      <div class="bp-k"><span>Reads</span><span>${bp.sources.length}</span></div>
      <div class="bp-items">${src.map(s => `<span class="pill${cls(s.id)}"><small>${KIND[s.kind]}</small>${esc(s.label)}</span>`).join("") || empty}</div>
      <div class="bp-link" aria-hidden="true"></div>
      <div class="bp-k"><span>Shows</span><span>${bp.tiles.length}</span></div>
      <div class="bp-tiles">${tiles.map(t => `<div class="tile${cls(t.id)}">${glyph(t.glyph)}<span>${esc(t.label)}</span></div>`).join("") || empty}</div>
      <div class="bp-link" aria-hidden="true"></div>
      <div class="bp-k"><span>Delivers</span><span>${bp.outputs.length}</span></div>
      <div class="bp-items">${outs.map(o => `<span class="pill${o.gate ? " gate" : ""}${cls(o.id)}">${o.gate ? LOCK : ""}${esc(o.label)}${o.gate ? '<span class="sr"> (needs your signature)</span>' : ""}</span>`).join("") || empty}</div>
    </div>`;
  }

  function diffText(p, mk, lead) {
    const head = { if: "If chosen", ifoff: "If unticked", changed: "Changed", start: "Changed" }[lead];
    if (!mk.add.size && !mk.del.size) return lead === "start" ? "Built from Athena's picks. Choose any option to see what it changes." : `${head}: no change to the blueprint.`;
    const part = (set, sign, c) => [...set].map(id => `<span class="${c}">${sign} ${esc(labelOf(p, id))}</span>`).join(", ");
    return `<b>${head}:</b> ${[part(mk.add, "+", "p"), part(mk.del, "−", "m")].filter(Boolean).join(" · ")}`;
  }

  function paintBlueprint(mk, lead) {
    const a = answersOf(cur), bp = E.evaluate(cur, a);
    $("#bp-host").innerHTML = blueprintHtml(cur, bp, mk);
    $("#bp-diff").innerHTML = diffText(cur, mk, lead);
  }

  function marksBetween(before, after) {
    const b = ids(before), n = ids(after);
    return { add: new Set([...n].filter(x => !b.has(x))), del: new Set([...b].filter(x => !n.has(x))) };
  }

  function syncQuestion(q) {
    const a = answersOf(cur);
    for (const b of $$(`.opt[data-q="${q.id}"]:not(.locked)`)) b.setAttribute("aria-pressed", isOn(q, a, b.dataset.v));
    $(`.q[data-q="${q.id}"]`).classList.toggle("open", a[q.id] == null);
  }

  function commit(q, next) {
    const before = E.evaluate(cur, answersOf(cur));
    answers.set(cur.id, next);
    last = marksBetween(before, E.evaluate(cur, next));
    syncQuestion(q);
    paintBlueprint(last, "changed");
  }

  function openL1(p) {
    const same = cur && cur.id === p.id && !$("#l1").hidden;
    cur = p;
    if (!same) {
      const m = MODE[p.intake], i = G.paths.indexOf(p);
      const prev = G.paths[(i + G.paths.length - 1) % G.paths.length], next = G.paths[(i + 1) % G.paths.length];
      const panel = $("#l1-panel");
      panel.style.setProperty("--m", m.c);
      panel.innerHTML = `
        <div class="l1-head">
          <div>
            <div class="kick"><b>${pad(p.n)}</b><span>${esc(p.domain)}</span><span>· ${cap(p.intake)}</span><span>· ${cap(p.archetype)}</span><span>· budget ${p.budget}</span>${p.n <= 5 ? "<span>· Lumen project</span>" : ""}</div>
            <h2 id="l1-title" tabindex="-1">${esc(p.title)}</h2>
            <p class="req">“${esc(p.request)}”</p>
            <p class="who">${esc(p.persona)}. Fictional.</p>
          </div>
          <div class="acts">
            <a class="ghost icon" href="#p/${prev.id}" aria-label="Previous path: ${esc(prev.title)}" title="Previous (←)">‹</a>
            <a class="ghost icon" href="#p/${next.id}" aria-label="Next path: ${esc(next.title)}" title="Next (→)">›</a>
            <a class="ghost icon" href="#" data-close="l1" aria-label="Close (Esc)" title="Close (Esc)">×</a>
          </div>
        </div>
        <div class="l1-body">
          <div class="col">${profileHtml(p)}</div>
          <div class="col" id="qs">
            <h3><span>Build-up · ${p.questions.length} questions</span><span class="qhead-acts"><button type="button" class="ghost" data-all="decide">Decide for me</button><button type="button" class="ghost" data-all="clear">Start empty</button></span></h3>
            ${p.questions.map((q, k) => questionHtml(p, q, k, answersOf(p))).join("")}
          </div>
          <div class="col"><div class="bpwrap">
            <h3><span>Blueprint</span><span class="chip">${glyph(ARCH[p.archetype].g)}${cap(p.archetype)}</span></h3>
            <div id="bp-host"></div>
            <p id="bp-diff" class="bp-diff" aria-live="polite"></p>
            <p class="bp-note">Hover or focus an option to preview it. Dashed cyan is added, dashed red is dropped, a lock needs your signature.</p>
          </div></div>
        </div>`;
      last = { add: new Set(), del: new Set() };
      hold = shown = null;
      p.questions.forEach(syncQuestion);
      paintBlueprint(last, "start");
    }
    show($("#l1"), [$("header.top"), $("#main")]);
    if (!same) $("#l1-title").focus({ preventScroll: true });
  }

  function onL1Click(e) {
    const opt = e.target.closest(".opt");
    if (opt) {
      const q = cur.questions.find(x => x.id === opt.dataset.q), o = q.options.find(x => x.v === opt.dataset.v);
      if (o.locked) { const w = $(`.q[data-q="${q.id}"] .lockwhy`); w?.animate?.([{ opacity: .3 }, { opacity: 1 }], 400); return; }
      if (o.required) return;
      const a = answersOf(cur);
      if (q.kind !== "multi" && a[q.id] === o.v) return;
      hold = opt; shown = null;
      return commit(q, withOption(q, a, o.v));
    }
    const h = e.target.closest("[data-hatch]");
    if (h) {
      const q = cur.questions.find(x => x.id === h.closest(".q").dataset.q), a = { ...answersOf(cur) };
      if (h.dataset.hatch === "decide") a[q.id] = q.rec; else delete a[q.id];
      return commit(q, a);
    }
    const all = e.target.closest("[data-all]");
    if (all) {
      const before = E.evaluate(cur, answersOf(cur));
      answers.set(cur.id, all.dataset.all === "decide" ? E.recs(cur) : {});
      last = marksBetween(before, E.evaluate(cur, answersOf(cur)));
      cur.questions.forEach(syncQuestion);
      return paintBlueprint(last, "changed");
    }
    if (e.target.closest('[data-go="basis"]')) location.hash = `p/${cur.id}/basis`;
  }

  // Preview: what an option would add or drop, before it's chosen. Not repeated on the chip just clicked.
  let hold = null, shown = null;
  function preview(e) {
    const opt = e.target.closest(".opt");
    if (!opt || opt === hold || opt === shown || opt.classList.contains("locked") || opt.classList.contains("req")) return;
    shown = opt;
    const q = cur.questions.find(x => x.id === opt.dataset.q), a = answersOf(cur);
    if (q.kind !== "multi" && a[q.id] === opt.dataset.v) return restore();
    const mk = marksBetween(E.evaluate(cur, a), E.evaluate(cur, withOption(q, a, opt.dataset.v)));
    mk.pv = true;
    paintBlueprint(mk, q.kind === "multi" && isOn(q, a, opt.dataset.v) ? "ifoff" : "if");
  }
  function unpreview(e) {
    const opt = e.target.closest(".opt");
    if (!opt || (e.relatedTarget && opt.contains(e.relatedTarget))) return;
    if (opt === hold) hold = null;
    if (opt === shown) { shown = null; restore(); }
  }
  const restore = () => paintBlueprint(last, last.add.size || last.del.size ? "changed" : "start");

  // ------------------------------------------------------------------ L2
  function crumbs(parts) {
    return `<nav class="crumbs" aria-label="Breadcrumb"><button type="button" data-crumb="">Golden paths</button>${parts.map(([t, h]) => `<span class="sep" aria-hidden="true">›</span>${h != null ? `<button type="button" data-crumb="${h}">${esc(t)}</button>` : `<span class="here" aria-current="page">${esc(t)}</span>`}`).join("")}
      <a class="ghost icon" href="#${parts.length > 1 ? parts[0][1] : ""}" data-close="l2" aria-label="Back (Esc)" title="Back (Esc)">×</a></nav>`;
  }
  const srcHtml = (s, used) => `<article class="src"><h3>${esc(s.title)}</h3><p class="pub">${esc(s.publisher)}${s.year ? ` · ${s.year}` : ""}</p><p>${esc(s.finding)}</p>
    <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a>${used ? `<p class="used">${used}</p>` : ""}</article>`;
  const CAVEAT = '<p class="caveat">Surveys differ in who they sample and how they ask, so shares are not comparable across sources. Each share is quoted with what it measures. Links open outside this page; the page itself makes no requests.</p>';

  function openPathL2(p) {
    const gated = p.blueprint.outputs.filter(o => o.gate).length;
    const record = JSON.stringify(p, null, 2);
    $("#l2-panel").innerHTML = crumbs([[`${pad(p.n)} · ${p.title}`, `p/${p.id}`], ["Research basis and test record", null]]) + `
      <div class="l2-body">
        <h2 id="l2-title" tabindex="-1">Why this path is in the test set</h2>
        <p class="sub">${esc(p.domain)} work shows up in how people use assistants and agents. The sources below are the measured basis; the request and persona are fictional.</p>
        ${p.basis.map(id => srcHtml(sourceById.get(id))).join("")}
        ${CAVEAT}
        <div class="tests"><h3>As a test case after porting (FRAMEWORK.md section 10)</h3>
          <table><tbody>
            <tr><td>Questions asked against the budget</td><td>${p.questions.length} of ${p.budget}</td></tr>
            <tr><td>Answered with "Decide for me"</td><td>share per question</td></tr>
            <tr><td>Answers changed after the workspace was built</td><td>target 0</td></tr>
            <tr><td>Time from the sentence to the first useful overview</td><td>measured</td></tr>
            <tr><td>Signatures declined or edited</td><td>${gated} gated output${gated === 1 ? "" : "s"}</td></tr>
            <tr><td>"Did Athena understand what you need?"</td><td>asked once</td></tr>
          </tbody></table>
        </div>
        <details><summary>This path as data</summary><pre>${esc(record)}</pre></details>
      </div>`;
    show($("#l2"), [$("header.top"), $("#main"), $("#l1")]);
    $("#l2-title").focus({ preventScroll: true });
  }

  function openSourcesL2() {
    $("#l2-panel").innerHTML = crumbs([["Research sources", null]]) + `
      <div class="l2-body">
        <h2 id="l2-title" tabindex="-1">Research sources</h2>
        <p class="sub">What people bring to assistants and agents, measured. These shares guided the spread of the 50 paths: software, writing, practical guidance, research, support, sales and personal life.</p>
        ${G.sources.map(s => { const u = G.paths.filter(p => p.basis.includes(s.id)); return srcHtml(s, `Basis for ${u.length} path${u.length === 1 ? "" : "s"}: ${u.map(p => pad(p.n)).join(", ")}`); }).join("")}
        ${CAVEAT}
      </div>`;
    show($("#l2"), [$("header.top"), $("#main"), $("#l1")]);
    $("#l2-title").focus({ preventScroll: true });
  }

  // ------------------------------------------------------------------ layers and routing
  // The layer below an open layer is inert, so Tab stays in the open one.
  function show(layer) { layer.hidden = false; settleInert(); }
  function hide(layer) { layer.hidden = true; }
  function settleInert() {
    const l1 = !$("#l1").hidden, l2 = !$("#l2").hidden;
    $("header.top").inert = $("#main").inert = l1 || l2;
    $("#l1").inert = l2;
  }

  // #p/<id> opens L1, #p/<id>/basis opens L2 over it, #sources opens the source list, no hash is L0.
  function route() {
    const h = decodeURIComponent(location.hash.replace(/^#/, ""));
    const m = h.match(/^p\/([a-z0-9-]+)(\/basis)?$/);
    const p = m && byId.get(m[1]);
    const back = () => { if (!lastFocus) lastFocus = document.activeElement; };
    if (p) {
      back();
      openL1(p);
      if (m[2]) openPathL2(p);
      else if (!$("#l2").hidden) { hide($("#l2")); settleInert(); $("#l1-title").focus({ preventScroll: true }); }
    } else if (h === "sources") {
      back(); hide($("#l1")); openSourcesL2();
    } else {
      const wasOpen = !$("#l1").hidden || !$("#l2").hidden;
      hide($("#l1")); hide($("#l2")); settleInert();
      const target = (cur && $(`.card[data-id="${cur.id}"]`)) || lastFocus;
      if (wasOpen && target && target.focus) target.focus();
      lastFocus = null;
    }
    settleInert();
  }

  function up() { // one layer back
    const h = location.hash.replace(/^#/, "");
    if (/\/basis$/.test(h)) location.hash = h.replace(/\/basis$/, "");
    else if (h) location.hash = "";
  }

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && (!$("#l1").hidden || !$("#l2").hidden)) { e.preventDefault(); up(); return; }
    if ($("#l1").hidden || !$("#l2").hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const i = G.paths.indexOf(cur), n = G.paths.length;
      location.hash = `p/${G.paths[(i + (e.key === "ArrowLeft" ? n - 1 : 1)) % n].id}`;
    }
  });
  document.addEventListener("click", e => {
    const c = e.target.closest("[data-close]");
    if (c) { e.preventDefault(); up(); return; }
    const b = e.target.closest("[data-crumb]");
    if (b) { location.hash = b.dataset.crumb; }
  });
  const l1 = $("#l1-panel");
  l1.addEventListener("click", onL1Click);
  l1.addEventListener("mouseover", preview);
  l1.addEventListener("focusin", preview);
  l1.addEventListener("mouseout", unpreview);
  l1.addEventListener("focusout", unpreview);
  window.addEventListener("hashchange", route);

  initL0();
  route();
})();
