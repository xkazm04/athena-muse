"use strict";
// Intake mode: calibrate (FRAMEWORK.md §5). Instead of abstract questions, Athena reads a few of the person's own
// samples and is corrected on them; the person then sets a trade-off by dragging along a curve, and sees what
// would leave the computer before it does. The flow supplies the content; these kinds draw it.
//   calibrate-samples   q.samples [{ id, title, sub, say, render() → html, fields [{ f, label, read, conf, truth, hint }] }]
//                       q.reliability() → [{ label, v }] · q.learned(state) → [lines] · q.skip: the "don't check" value
//                       Fields below q.doubt (0.9) are asked about; a correction moves the bar (state.bar).
//   calibrate-tradeoff  q.curve(answers, extras) → { series [{ id, label, pts [{ v, x, y }], ghost }], x, y, stops, suggest, readout(v) }
//   calibrate-preview   q.here() → html · q.view(v, answers) → { html, label, caption, state: masked | none | locked }
// Archetype: pipeline. Items move through stages: sources feed row 1, tiles sit in rows by stage (tile.row), a tile
// with lanes shows the route each item takes, a tile with inline: true reads on one line (a bar, not a step), outputs
// leave the last row. Tiles stay .jr-tile[data-panel].
(() => {
  const { h, $, $$, svg } = K;
  const int = K.fmt.int;

  // ---------- engine workaround ----------
  // journey.js builds kapi() with `toggled` before that const is initialised, so a custom kind cannot render as the first
  // card of a build-up (temporal dead zone). Until build() has registered its key handler, calibrate questions present a
  // placeholder kind (the engine's option list, which calibrate.css replaces with a loading line); then a private key asks
  // the real kind to render. Detects the engine order, so it switches itself off once `toggled` moves above the first render.
  const TDZ = (() => { const s = String(J.build), a = s.indexOf("const toggled"), b = s.indexOf("render({ first: true })"); return b > 0 && a > b; })();
  const BOOT = "F18";
  function patch(spec) {
    if (!TDZ || !spec?.build || spec.build._inCalibrate) return;
    spec.build._inCalibrate = true;
    for (const q of spec.build.questions) if (String(q.kind).startsWith("calibrate-")) { const k = q.kind; Object.defineProperty(q, "kind", { configurable: true, enumerable: true, get: () => (L.S.onKey ? k : k + "-boot") }); }
  }
  let booting = false;
  function boot() {
    if (booting || !TDZ || L.S.onKey) return;
    booting = true;
    const t0 = performance.now();
    const tick = () => {
      if (L.S.phase !== "build" || performance.now() - t0 > 20000) { booting = false; return; }
      if (!L.S.onKey) { requestAnimationFrame(tick); return; }
      booting = false;
      if ($('.jr-qcard[data-kind^="calibrate-"][data-kind$="-boot"]')) dispatchEvent(new KeyboardEvent("keydown", { key: BOOT }));
    };
    requestAnimationFrame(tick);
  }
  const booted = fn => (e, api) => { if (e.key === BOOT) { api.rerender(); return true; } return fn(e, api); };

  // Fits a facsimile into its box, at any size, whenever the box changes.
  function fitInto(box, wrap, max = 1.6) {
    const go = () => {
      const p = wrap.firstElementChild;
      if (!p || !box.isConnected || !box.clientWidth) return;
      const s = Math.min(max, (box.clientWidth - 22) / p.offsetWidth, (box.clientHeight - 22) / p.offsetHeight);
      wrap.style.transform = `scale(${Math.max(.2, s).toFixed(3)})`;
      wrap.style.setProperty("--s", Math.max(.2, s).toFixed(3)); // the asked field's label divides by it
    };
    new ResizeObserver(go).observe(box);
    requestAnimationFrame(go);
  }
  const optBtn = (o, i, { rec, on, sub } = {}) => h("button.jr-opt", { type: "button", disabled: !!o.locked, "aria-pressed": on == null ? null : String(on), data: { v: String(o.v) } },
    h("span.jr-key", String(i + 1)),
    h("span.jr-ol", h("b", o.label), h("small", o.locked || sub || o.sub || "")),
    o.locked ? h("span.jr-lk", { html: J.LOCK }) : o.v === rec ? h("span.jr-rec", "Suggested") : null);

  // =====================================================================================
  // calibrate-samples: Athena reads a sample; the person confirms or corrects field by field
  // =====================================================================================
  const keyOf = (s, f) => s.id + ":" + f.f;
  function barOf(q, X) {
    const wrong = Object.values(X.res).filter(r => !r.ok).map(r => r.conf);
    const top = wrong.length ? Math.max(...wrong) : 0;
    return Math.min(q.ceil ?? .97, Math.max(q.floor ?? .9, Math.ceil((top + .015) * 100) / 100));
  }
  // Every field checked so far as a dot on a confidence axis; the bar sits above the worst miss.
  function strip(q, X, pending = [], { big } = {}) {
    const lo = q.axis?.[0] ?? .3, hi = 1, at = v => ((Math.max(lo, v) - lo) / (hi - lo) * 100).toFixed(2) + "%";
    const dots = [...Object.values(X.res).map(r => ({ v: r.conf, st: r.ok ? "ok" : "bad" })), ...pending.map(f => ({ v: f.conf, st: "todo" }))].sort((a, b) => a.v - b.v);
    // A beeswarm: dots closer than ~1% stack above and below the line, squeezed to fit the track.
    const lanes = [], placed = dots.map(d => { let k = 0; while (lanes[k] != null && d.v - lanes[k] < .01) k++; lanes[k] = d.v; return { ...d, k: Math.ceil(k / 2) * (k % 2 ? -1 : 1) }; });
    const K = Math.max(1, ...placed.map(d => Math.abs(d.k))), step = Math.min(7, (big ? 14 : 9) / K);
    const el = h("div.in-calibrate-strip", { class: big ? "big" : "" },
      h("div.in-calibrate-axis", [.3, .5, .7, .9, 1].filter(v => v >= lo && Math.abs(v - X.bar) > .045).map(v => h("span", { style: { left: at(v) } }, v === 1 ? "1.0" : v.toFixed(1)))),
      h("div.in-calibrate-track", { style: { "--s": step.toFixed(2) + "px" } }, placed.map(d =>
        h("i", { data: { st: d.st }, style: { left: at(d.v), "--k": d.k }, title: `${d.v.toFixed(2)} sure · ${{ ok: "right", bad: "wrong, corrected by you", todo: "not checked yet" }[d.st]}` })),
        h("b.in-calibrate-bar", { style: { left: at(X.bar) } }, h("span", `Bar ${X.bar.toFixed(2)}`))),
      h("div.in-calibrate-key", h("span", h("i", { data: { st: "ok" } }), "right"), h("span", h("i", { data: { st: "bad" } }), "you corrected"), pending.length ? h("span", h("i", { data: { st: "todo" } }), "to check") : null,
        h("em", "How sure I was, per field")));
    return el;
  }

  function samplesRender(q, api) {
    const S = q.samples, X = api.extra;
    X.res ||= {}; X.seen ||= {}; X.i ??= 0;
    if (api.value != null && X.i < S.length && Object.keys(X.res).length) X.i = S.length;
    X.bar = barOf(q, X);
    return X.i < S.length ? sampleView(q, api, X) : summaryView(q, api, X);
  }

  function resolve(q, api, X, s, f, v, { quiet } = {}) {
    const ok = v === f.read;
    X.res[keyOf(s, f)] = { ok, conf: f.conf, val: v, label: f.label };
    const before = X.bar; X.bar = barOf(q, X); X.open = null;
    if (!quiet) {
      if (ok) api.say(`${f.label}: ${v}. Thanks, I keep that.`);
      else if (f.conf < (q.doubt ?? .9)) api.say(`${f.label} is ${v}. I read ${f.read}, ${f.conf.toFixed(2)} sure, so a field I'm that unsure of always comes to you.`);
      else api.say(`That's the costly kind: wrong and ${f.conf.toFixed(2)} sure. ${X.bar > before ? `I'll raise the bar to ${X.bar.toFixed(2)}, so more scans come to you until more checked scans say otherwise.` : "Noted."}`);
    }
    api.rerender();
  }
  function finish(q, api, X, { suggest } = {}) {
    const s = q.samples[X.i];
    for (const f of s.fields) if (!X.res[keyOf(s, f)]) {
      const doubt = f.conf < (q.doubt ?? .9);
      X.res[keyOf(s, f)] = { ok: !(doubt && suggest && f.suggest !== f.read), conf: f.conf, val: doubt && suggest ? f.suggest : f.read, label: f.label };
    }
    X.i++; X.open = null; X.bar = barOf(q, X);
    if (X.i >= q.samples.length) {
      const res = Object.values(X.res), wrong = res.filter(r => !r.ok);
      const top = wrong.length ? Math.max(...wrong.map(r => r.conf)) : 0;
      api.say(`From your ${q.samples.length} scans: ${res.length} fields, ${wrong.length} wrong${wrong.length ? `, and I was never more than ${top.toFixed(2)} sure of a miss` : ""}. So a scan files itself only when every field is above ${X.bar.toFixed(2)}.`);
    }
    api.rerender();
  }

  function sampleView(q, api, X) {
    const S = q.samples, s = S[X.i], fresh = !X.seen[s.id] && !api.fast; X.seen[s.id] = true;
    const doubtAt = q.doubt ?? .9;
    const asked = s.fields.filter(f => f.conf < doubtAt);
    const open = asked.filter(f => !X.res[keyOf(s, f)]);
    const flagged = X.open != null ? s.fields.find(f => f.f === X.open) : null;
    const wrap = h("div.in-calibrate-pw", { html: s.render() });
    const lb = h("div.in-calibrate-lb", { class: fresh ? "fresh" : "" }, wrap, fresh ? h("i.in-calibrate-beam") : null);
    fitInto(lb, wrap);
    const paper = () => wrap.firstElementChild;
    const box = f => paper()?.querySelector(`[data-f="${f.f}"]`);
    const light = (f, on, cls = "in-calibrate-on") => { const b = box(f); if (b) { b.classList.toggle(cls, on); b.dataset.lab = f.label; } };
    requestAnimationFrame(() => { for (const f of open) light(f, true, "in-calibrate-ask"); if (flagged) light(flagged, true, "in-calibrate-ask"); });

    const chip = (f, i) => {
      const r = X.res[keyOf(s, f)], st = r ? (r.ok ? "ok" : "fixed") : f.conf < doubtAt ? "ask" : "read";
      return h("button.in-calibrate-chip", { type: "button", data: { st, f: f.f }, style: { "--i": i }, title: `${f.label} · I read ${f.read}, ${f.conf.toFixed(2)} sure. Click if it's wrong.`,
        on: { mouseenter: () => light(f, true), mouseleave: () => light(f, false), click: () => { X.open = f.f; api.rerender(); } } },
        h("small", f.label), h("b", r ? r.val : f.read), h("i.num", f.conf.toFixed(2)));
    };
    const shown = s.fields.filter(f => !open.includes(f) && f !== flagged);
    // One question at a time: a field Athena doubts, or one the person says is wrong.
    const ask = flagged || open[0];
    let card = null;
    if (ask) {
      const doubt = ask.conf < doubtAt;
      const choices = [...new Set(doubt ? [ask.read, ask.suggest] : [ask.read])];
      const input = h("input.in-calibrate-in", { type: "text", value: doubt ? "" : ask.read, placeholder: "Or type it", "aria-label": `${ask.label} as printed on the scan` });
      const save = () => { const v = input.value.trim(); if (v) resolve(q, api, X, s, ask, v); };
      input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); save(); } });
      card = h("div.in-calibrate-ask", { class: fresh ? "late" : "" },
        h("div.in-calibrate-q", h("b", ask.label), h("span", "I read "), h("code", ask.read), h("span", ` · ${ask.conf.toFixed(2)} sure`)),
        h("p", doubt ? ask.hint || "I'm not sure of this one. What does the scan say?" : "You say this is wrong. What does the scan say?"),
        h("div.in-calibrate-ch",
          choices.map(v => h("button.in-calibrate-pick", { type: "button", data: { rec: String(doubt && v === ask.suggest) }, on: { click: () => resolve(q, api, X, s, ask, v) } }, h("code", v), doubt && v === ask.suggest ? h("span", "likely") : v === ask.read ? h("span", "as I read it") : null)),
          h("form.in-calibrate-type", { on: { submit: e => { e.preventDefault(); save(); } } }, input, h("button.btn", { type: "submit" }, "Use")),
          flagged ? h("button.jr-mini", { type: "button", on: { click: () => { X.open = null; api.rerender(); } } }, "It's right") : null));
      if (fresh && ask === open[0]) setTimeout(() => { if (card.isConnected) api.look(card, `${ask.label} · ${ask.conf.toFixed(2)} sure`); }, 1250);
    }
    const left = asked.length - Object.keys(X.res).filter(k => k.startsWith(s.id + ":") && asked.some(f => keyOf(s, f) === k)).length;
    const nextB = h("button.btn.primary.in-calibrate-next", { type: "button", disabled: !!ask, title: ask ? "Answer the highlighted field first" : "", on: { click: () => finish(q, api, X) } },
      X.i < S.length - 1 ? "Looks right · next scan →" : "Looks right · what I learned →");
    if (fresh && X.i > 0 && s.say) setTimeout(() => api.say(s.say), 60);
    return h("div.in-calibrate-s", { class: fresh ? "fresh" : "" },
      lb,
      h("div.in-calibrate-r",
        h("div.in-calibrate-hd",
          h("div.in-calibrate-trail", S.map((x, i) => h("span", { data: { st: i < X.i ? "done" : i === X.i ? "now" : "next" }, title: x.title }, i < X.i ? "✓" : String(i + 1)))),
          h("div.in-calibrate-tt", h("b", s.title), h("span", s.sub)),
          q.skip != null && X.i === 0 && !Object.keys(X.res).length ? h("button.in-calibrate-skip", { type: "button", title: optOfV(api, q.skip)?.sub || "", on: { click: () => api.answer(q.skip, "you") } }, "Skip checking") : null),
        h("div.in-calibrate-chips", shown.map(chip)),
        card,
        // While a field is asked, the strip waits: the answer is what moves it.
        card ? null : strip(q, X, s.fields.filter(f => !X.res[keyOf(s, f)])),
        h("div.in-calibrate-act", nextB, h("span", ask ? (left > 1 ? `${left} fields to check on this scan` : "Pick what the scan says, or type it") : "Click any field I got wrong"))));
  }
  const optOfV = (api, v) => api.opts.find(o => o.v === v);

  function summaryView(q, api, X) {
    const res = Object.values(X.res), wrong = res.filter(r => !r.ok);
    const rel = q.reliability ? q.reliability(X) : [];
    const lines = q.learned ? q.learned(X) : [];
    const cur = api.value;
    return h("div.in-calibrate-sum",
      h("div.in-calibrate-learn",
        h("div.in-calibrate-lt", h("b", `What I learned from your ${q.samples.length} scans`), h("span", `${res.length} fields · ${wrong.length} corrected`),
          h("button.jr-mini", { type: "button", on: { click: () => { X.i = 0; X.res = {}; X.seen = {}; X.open = null; api.rerender(); } } }, "Check again")),
        strip(q, X, [], { big: true }),
        lines.length ? h("ul.in-calibrate-lines", lines.map(l => h("li", l))) : null,
        rel.length ? h("div.in-calibrate-rel", h("small", "Right per field, est."), h("div", rel.map(r => h("span", { title: r.note || "" }, h("b", r.label), h("i", h("em", { style: { width: (r.v * 100).toFixed(0) + "%" } })), h("code", (r.v * 100).toFixed(0) + "%"))))) : null),
      h("div.in-calibrate-choose",
        h("small", "And from here?"),
        h("div.jr-opts", api.opts.map((o, i) => {
          const b = optBtn(o, i, { rec: api.rec, on: cur == null ? null : cur === o.v });
          b.addEventListener("mouseenter", () => api.preview(o.v)); b.addEventListener("mouseleave", () => api.clear());
          b.addEventListener("focus", () => api.preview(o.v)); b.addEventListener("blur", () => api.clear());
          b.addEventListener("click", () => api.answer(o.v, "you"));
          return b;
        })),
        q.because ? h("p.in-calibrate-why", h("b", "Why I suggest it · "), q.because) : null));
  }

  J.kind("calibrate-samples", {
    render: samplesRender,
    key: booted((e, api) => {
      const q = api.q, X = api.extra;
      if (X.i == null) return false;
      if (X.i < q.samples.length) {
        if (e.key === "Enter") { finish(q, api, X, { suggest: true }); return true; }
        // Digits pick an answer for the field in question, and never switch projects mid-sample.
        const n = +e.key;
        if (n >= 1 && n <= 9) { $$(".in-calibrate-pick", api.c.canvas)[n - 1]?.click(); return true; }
        return false;
      }
      const n = +e.key;
      if (n >= 1 && n <= api.opts.length) { api.answer(api.opts[n - 1].v, "you"); return true; }
      return false;
    }),
  });

  // =====================================================================================
  // calibrate-tradeoff: drag along a curve; every point is a setting with its cost
  // =====================================================================================
  const live = {};
  function tradeoffRender(q, api) {
    const spec = q.curve(api.answers, api.extras);
    const main = spec.series.find(s => !s.ghost), pts = main.pts;
    const suggest = spec.suggest ?? api.rec;
    let v = api.sel ?? api.value ?? suggest;
    if (!pts.some(p => p.v === v)) v = pts.reduce((a, p) => (Math.abs(p.v - v) < Math.abs(a.v - v) ? p : a)).v;
    api.sel = v;
    const s = svg("svg", { class: "in-calibrate-cv", role: "img", "aria-label": `${spec.y.label} against ${spec.x.label}` });
    const chart = h("div.in-calibrate-chart", s, h("div.in-calibrate-leg", spec.series.map(se => h("span", { class: se.ghost ? "ghost" : "" }, h("i"), se.label))));
    const big = h("b.num"), unit = h("span"), lines = h("ul");
    const goB = h("button.btn.primary", { type: "button", on: { click: () => api.answer(v, "you") } });
    const stopB = spec.stops.map(([sv, label]) => h("button", { type: "button", data: { v: String(sv) }, on: { click: () => set(sv, true) } }, h("b", label), h("span.num", sv.toFixed(2))));
    const out = h("div.in-calibrate-out", h("small", "At this bar"), h("div.in-calibrate-big", big, unit), lines,
      h("p.in-calibrate-why", h("b", `Suggested ${suggest.toFixed(2)} · `), spec.because || q.because || ""), goB);
    let geo = null, pend = 0;
    const X0 = 50, Y0 = 26;
    function draw() {
      const W = chart.clientWidth, H = chart.clientHeight;
      if (!W || !H || !chart.isConnected) return;
      s.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const L = X0, R = W - 18, T = Y0, B = H - 40;
      const sx = x => L + Math.min(x, spec.x.max) / spec.x.max * (R - L), sy = y => B - Math.min(y, spec.y.max) / spec.y.max * (B - T);
      geo = { sx, sy };
      s.replaceChildren(
        ...spec.y.ticks.map(y => svg("g", {}, svg("line", { class: "g", x1: L, x2: R, y1: sy(y), y2: sy(y) }), svg("text", { class: "ax", x: L - 8, y: sy(y) + 4, "text-anchor": "end" }, String(y)))),
        ...spec.x.ticks.map(x => svg("text", { class: "ax", x: sx(x), y: B + 18, "text-anchor": "middle" }, spec.x.fmt(x))),
        svg("text", { class: "axt", x: L, y: T - 10 }, spec.y.label),
        svg("text", { class: "axt", x: R, y: B + 36, "text-anchor": "end" }, spec.x.label + " →"),
        ...spec.series.map(se => svg("g", { class: se.ghost ? "ghost" : "main" }, svg("polyline", { points: se.pts.map(p => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ") }))),
        // Stop names: the suggested one first, then any that has room; the stop buttons below name them all.
        ...(() => {
          const placed = [], order = [...spec.stops].sort((a, b) => (b[0] === suggest) - (a[0] === suggest));
          return order.map(([sv, label]) => {
            const p = pts.find(p => p.v === sv); if (!p) return null;
            const x = sx(p.x), y = sy(p.y), room = !placed.some(q => Math.abs(q[0] - x) < 62 && Math.abs(q[1] - y) < 26);
            if (room) placed.push([x, y]);
            const below = y + 22 < B;
            return svg("g", { class: "stop", transform: `translate(${x},${y})` }, svg("circle", { r: 3.5 }), room ? svg("text", { y: below ? 19 : -10, x: x < L + 26 ? -4 : 0, "text-anchor": x < L + 26 ? "start" : "middle" }, label) : null);
          }).filter(Boolean);
        })(),
        svg("g", { class: "sug" }, (() => { const p = pts.find(p => p.v === suggest); return p ? svg("circle", { cx: sx(p.x), cy: sy(p.y), r: 9 }) : null; })()),
        svg("g", { class: "knob" }));
      if (spec.y.unknown) s.append(svg("text", { class: "unk", x: (L + R) / 2, y: (T + B) / 2, "text-anchor": "middle" }, spec.y.unknownText || "Unknown without checked samples"));
      paint();
    }
    function paint() {
      const p = pts.find(p => p.v === v);
      if (geo && p) {
        const k = $(".knob", s), x = geo.sx(p.x), y = geo.sy(p.y);
        k.replaceChildren(svg("line", { x1: x, x2: x, y1: y, y2: geo.sy(0) }), svg("line", { x1: geo.sx(0), x2: x, y1: y, y2: y }), svg("circle", { class: "halo", cx: x, cy: y, r: 15 }), svg("circle", { cx: x, cy: y, r: 7.5 }),
          svg("text", { x: x + (x > geo.sx(spec.x.max * .7) ? -14 : 14), y: y - 14, "text-anchor": x > geo.sx(spec.x.max * .7) ? "end" : "start" }, v.toFixed(2)));
      }
      const r = spec.readout(v);
      big.textContent = r.big; unit.textContent = r.unit;
      lines.replaceChildren(...r.lines.map(l => h("li", l)));
      goB.textContent = `Use ${v.toFixed(2)}`;
      stopB.forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.v === v)));
    }
    function set(nv, now) {
      if (nv === v) return;
      v = nv; api.sel = v; paint();
      if (now) return api.preview(v);
      cancelAnimationFrame(pend); pend = requestAnimationFrame(() => api.preview(v));
    }
    const at = e => { const m = s.getScreenCTM(); if (!m || !geo) return null; const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return pts.reduce((a, p) => { const d = Math.hypot(geo.sx(p.x) - pt.x, (geo.sy(p.y) - pt.y) * .6); return d < a.d ? { d, p } : a; }, { d: 1e9 }).p; };
    s.addEventListener("pointerdown", e => { const p = at(e); if (!p) return; s.setPointerCapture(e.pointerId); s.classList.add("drag"); set(p.v); });
    s.addEventListener("pointermove", e => { if (!s.hasPointerCapture?.(e.pointerId)) return; const p = at(e); if (p) set(p.v); });
    const up = e => { if (s.hasPointerCapture?.(e.pointerId)) s.releasePointerCapture(e.pointerId); s.classList.remove("drag"); };
    s.addEventListener("pointerup", up); s.addEventListener("pointercancel", up);
    new ResizeObserver(draw).observe(chart);
    live[q.id] = { step: d => { const i = pts.findIndex(p => p.v === v), j = Math.max(0, Math.min(pts.length - 1, i + d)); set(pts[j].v, true); } };
    requestAnimationFrame(draw);
    paint();
    return h("div.in-calibrate-t", h("div.in-calibrate-cl", chart, h("div.in-calibrate-stops", h("span", "Try"), stopB, h("em", "or drag the dot along the curve"))), out);
  }
  J.kind("calibrate-tradeoff", {
    render: tradeoffRender,
    key: booted((e, api) => {
      const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (d && live[api.q.id]) { live[api.q.id].step(d); return true; }
      const n = +e.key, st = api.q.curve(api.answers, api.extras).stops[n - 1];
      if (st) { $$(".in-calibrate-stops button", api.c.canvas)[n - 1]?.click(); return true; }
      return false;
    }),
  });

  // =====================================================================================
  // calibrate-preview: what would leave this computer, shown before anyone agrees to it
  // =====================================================================================
  function previewRender(q, api) {
    let shown = api.sel ?? api.value ?? api.rec;
    const hereW = h("div.in-calibrate-pw", { html: q.here() }), hereB = h("div.in-calibrate-lb.small", hereW);
    fitInto(hereB, hereW, 1.3);
    const thereB = h("div.in-calibrate-lb.small"), thereL = h("figcaption"), cap = h("p.in-calibrate-cap");
    const there = h("figure.in-calibrate-fig.there", thereL, thereB, cap);
    function paint(v) {
      const vw = q.view(v, api.answers);
      thereL.textContent = vw.label; cap.textContent = vw.caption;
      there.dataset.state = vw.state;
      if (vw.html) {
        const w = h("div.in-calibrate-pw", { html: vw.html });
        thereB.replaceChildren(w, vw.state === "locked" ? h("div.in-calibrate-lock", h("span", { html: J.LOCK }), h("b", "Never leaves like this"), h("small", optOfV(api, v)?.locked || "")) : null);
        fitInto(thereB, w, 1.3);
      } else thereB.replaceChildren(h("div.in-calibrate-none", h("span", "Nothing leaves"), h("small", "Every image stays on this computer")));
    }
    paint(shown);
    const opts = h("div.jr-opts", api.opts.map((o, i) => {
      const b = optBtn(o, i, { rec: api.rec, on: api.value == null ? null : api.value === o.v });
      // A locked option can still be previewed, so the rule shows before it bites.
      const pv = () => { paint(o.v); if (!o.locked) api.preview(o.v); };
      const back = () => { paint(shown); api.clear(); };
      if (o.locked) { b.disabled = false; b.setAttribute("aria-disabled", "true"); b.classList.add("in-calibrate-locked"); }
      b.addEventListener("mouseenter", pv); b.addEventListener("focus", pv);
      b.addEventListener("mouseleave", back); b.addEventListener("blur", back);
      b.addEventListener("click", () => {
        if (o.locked) { b.animate([{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }], { duration: 260 }); api.say(o.locked); return; }
        shown = o.v; api.answer(o.v, "you");
      });
      return b;
    }));
    return h("div.in-calibrate-p",
      h("div.in-calibrate-pair",
        h("figure.in-calibrate-fig", h("figcaption", q.hereLabel || "On this computer"), hereB, h("p.in-calibrate-cap", q.hereCaption || "")),
        h("div.in-calibrate-arrow", "→"),
        there),
      h("div.in-calibrate-po", opts, q.because ? h("p.in-calibrate-why", h("b", "Why I suggest it · "), q.because) : null));
  }
  J.kind("calibrate-preview", {
    render: previewRender,
    key: booted((e, api) => {
      const n = +e.key, o = api.opts[n - 1];
      if (!o) return false;
      if (o.locked) api.say(o.locked); else api.answer(o.v, "you");
      return true;
    }),
  });

  // =====================================================================================
  // pipeline archetype: sources → stages → route lanes → outputs, top to bottom
  // =====================================================================================
  J.archetype("pipeline", {
    render(api) {
      const { host, h: hh, glyph, LOCK, ICON } = api;
      patch(api.c.flow(api.sc.id)); boot();
      let root = host.firstElementChild;
      if (!root?.classList.contains("in-calibrate-pipe")) {
        root = hh("div.in-calibrate-pipe", hh("div.in-calibrate-src"), hh("div.in-calibrate-rows"), hh("div.in-calibrate-flow.out"), hh("div.in-calibrate-outs"));
        host.replaceChildren(root);
      }
      const [src, rowsEl, , outs] = root.children;
      api.keyed(src, api.sources, x => hh("div.jr-src", { title: x.sub ? `${x.label} · ${x.sub}` : x.label }, hh("i", ICON.src[x.kind] || "◎"), hh("span", hh("b", x.label), hh("small", x.sub || ""))),
        x => [x.label, x.sub, x.kind].join("|"), { base: api.m.sources });
      const n = Math.max(1, ...api.tiles.map(t => t.row || 1));
      while (rowsEl.children.length < n * 2) rowsEl.append(hh("div.in-calibrate-flow"), hh("div.in-calibrate-row"));
      while (rowsEl.children.length > n * 2) rowsEl.lastElementChild.remove();
      for (let r = 1; r <= n; r++) {
        const row = rowsEl.children[r * 2 - 1], items = api.tiles.filter(t => (t.row || 1) === r);
        row.dataset.n = String(items.length); row.dataset.lanes = String(items.some(t => t.lanes)); row.dataset.inline = String(items.length > 0 && items.every(t => t.inline));
        api.keyed(row, items, x => tile(hh, glyph, LOCK, x), x => [x.label, x.sub, x.fig, x.gate, x.guess, JSON.stringify(x.lanes || null)].join("|"));
      }
      api.keyed(outs, api.outputs, x => hh("div.jr-outp", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { gate: String(!!x.gate) } }, hh("span", hh("b", x.label)), x.gate ? hh("span", { html: LOCK }) : null),
        x => [x.label, x.sub, x.gate].join("|"), { base: api.m.outputs });
      const after = api.t.after;
      let af = $(".jr-after", outs);
      if (after) { if (!af) af = hh("div.jr-after"); outs.append(af); af.textContent = "Then · " + after; } else af?.remove();
    },
  });
  function tile(hh, glyph, LOCK, x) {
    const head = hh("div.jr-th", hh("b", x.label), x.gate ? hh("span", { html: LOCK }) : null);
    const el = hh("div.jr-tile.in-calibrate-tile", { class: x.inline ? "in-calibrate-inline" : "", title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { panel: x.panel || x.id, guess: String(!!x.guess) } }, head);
    if (x.lanes) {
      const tot = x.lanes.reduce((s, l) => s + l.n, 0) || 1;
      el.classList.add("in-calibrate-route");
      el.append(hh("div.in-calibrate-lanes", x.lanes.map(l => hh("div.in-calibrate-lane", { data: { tone: l.tone || "" } },
        hh("span.in-calibrate-ll", l.label, l.gate ? hh("i", { html: LOCK }) : null),
        hh("span.in-calibrate-lt2", hh("i", { style: { width: Math.max(1.5, l.n / tot * 100).toFixed(1) + "%" } })),
        hh("b.num", l.fig ?? int(l.n))))));
    } else el.append(hh("div.in-calibrate-tb", hh("div.jr-gl", { html: glyph(x.guess ? "question" : x.glyph) }), hh("div.in-calibrate-tf", x.fig ? hh("b", x.fig) : null, x.sub ? hh("span", x.sub) : null)));
    return el;
  }
})();
