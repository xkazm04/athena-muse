"use strict";
// Intake mode: place. The person confirms things where they are rather than in the abstract: a pin and a floor
// on a map, rooms on a plan, papers on a checklist, a point on a curve, and who will see the result.
// Kinds: pin, plan, checklist, tradeoff, reach. Archetype: map (the place, the panels it becomes, a timeline).
// Each kind reads its data from the question spec (q.map, q.levels, q.plan, q.summary, q.curve, q.reach), so
// another place-shaped project can reuse it. Answers stay option values; richer state lives in api.extra, and
// every change in progress sits in api.sel so the keyboard and "Enter" see it. Classes use the in-place- prefix.
(() => {
  const { h, svg, $, $$ } = K;
  const geo = () => (typeof geography === "object" ? geography : null);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const digit = e => (/^[0-9]$/.test(e.key) ? +e.key : null);
  const kb = kind => $(`.jr-kbody[data-kind="${kind}"]`);

  // SVG text keeps a readable size whatever the viewBox: --u holds viewBox units per layout pixel.
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(es => es.forEach(e => unit(e.target))) : null;
  function unit(el) {
    const vb = el.viewBox?.baseVal, w = el.clientWidth, hh = el.clientHeight;
    if (!vb || !w || !hh || !vb.width) return;
    const slice = (el.getAttribute("preserveAspectRatio") || "").includes("slice");
    const k = slice ? Math.max(w / vb.width, hh / vb.height) : Math.min(w / vb.width, hh / vb.height);
    el.style.setProperty("--u", (1 / k).toFixed(4));
  }
  const watch = el => { ro?.observe(el); return el; };

  // Every place kind: Enter confirms the selection in progress through the card's own button.
  const keys = (kind, more) => (e, api) => {
    if (e.key === "Enter") { const b = $(".in-place-go", kb(kind)); if (b) { b.click(); return true; } return false; }
    return more ? more(e, api) : false;
  };

  // ---------- shared ----------
  // Novices get more explanation, not more questions: "What it means" opens the question as L1, with the
  // explanation in the detail column. Answering from a kind closes it, so the next question starts at L0.
  function learnBody(q) {
    const X = q.learn;
    return h("div.in-place-l1", h("h5", X.title || q.short), X.lead ? h("p.lead", X.lead) : null,
      ...(X.sections || []).map(([t, items]) => h("section", h("h5", t), Array.isArray(items) ? h("ul.dots", items.map(x => h("li", x))) : h("p", items))),
      X.from ? h("p.from", X.from) : null);
  }
  function mount(node, q, api) {
    const c = api.c, f = c.focused;
    if (f && f.id === "p-jr-ask" && f._learnFor !== q.id) c.unfocus({ instant: true });
    if (q.learn) {
      const link = h("button.in-place-learn", { type: "button", title: "Opens a fuller explanation beside the question (Esc to close)", on: { click: () => {
        const ask = c.canvas.querySelector("#p-jr-ask"); if (!ask) return;
        if (c.focused === ask) return c.unfocus();
        ask._more = () => learnBody(q); ask._learnFor = q.id; c.focus(ask);
      } } }, h("b", q.learn.cta || "New to this?"), " What it means ›");
      queueMicrotask(() => node.closest(".jr-qcard")?.append(link));
    }
    return node;
  }
  function commit(api, v, how = "you") {
    if (api.c.focused?.id === "p-jr-ask") api.c.unfocus({ instant: true });
    api.answer(v, how);
  }
  // Hovering previews in the blueprint; leaving falls back to the selection in progress, if any.
  const back = api => () => (api.sel != null && !same(api.sel, api.value) ? api.preview(api.sel) : api.clear());
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function hover(el, api, v) { el.addEventListener("mouseenter", () => api.preview(typeof v === "function" ? v() : v)); el.addEventListener("mouseleave", back(api)); return el; }
  const go = (label, fn) => h("button.btn.primary.in-place-go", { type: "button", on: { click: fn } }, label, h("kbd", "Enter"));

  // ---------- pin: a place on a map, then a level in it ----------
  J.kind("pin", {
    render(q, api) {
      const M = q.map, Lv = q.levels, x = api.extra;
      api.sel ??= api.value ?? api.rec;
      const cur = () => Lv.parse(api.sel);
      const s = watch(svg("svg", { class: "in-place-geo", viewBox: M.view.join(" "), preserveAspectRatio: "xMidYMid slice", role: "img", "aria-label": M.aria || "Map" }));
      const g = geo();
      if (g) s.append(svg("path", { class: "pk", d: g.park }), svg("path", { class: "bd", d: g.building }), svg("path", { class: "rd", d: g.road }), svg("path", { class: "av", d: g.avenue }));
      for (const r of M.rings || []) s.append(svg("circle", { class: "rg", r }), svg("text", { class: "rl", x: r * .7071 + 6, y: -r * .7071 - 6 }, r + " m"));
      for (const d of M.dots || []) s.append(svg("circle", { class: "dt", cx: d.x, cy: d.y }));
      for (const l of M.labels || []) s.append(svg("text", { class: "lb" + (l.street ? " st" : ""), x: l.x, y: l.y, "text-anchor": "middle" }, l.text));
      if (M.footprint) s.append(svg("path", { class: "fp", d: M.footprint }));
      const pin = svg("g", { class: "pn" }, svg("circle", { class: "p1" }), svg("circle", { class: "p2" }), svg("path", { class: "pd", d: "M0 -15 15 0 0 15 -15 0Z" }));
      const placePin = ([px, py]) => pin.setAttribute("transform", `translate(${px} ${py})`);
      placePin(x.pin || M.pin);
      s.append(pin);
      s.addEventListener("click", e => {
        const pt = s.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
        const p = pt.matrixTransform(s.getScreenCTM().inverse());
        x.pin = [Math.round(p.x), Math.round(p.y)]; placePin(x.pin); s.classList.add("moved");
        api.say(M.moved || "Moved the pin.");
      });
      const map = h("div.in-place-map", s,
        h("div.in-place-cap", h("b", M.pinLabel || "Your place"), h("span", M.note || "")),
        h("span.in-place-osm", M.credit || ""));

      // the building, floor by floor, with the lift shaft beside it
      const floors = h("div.in-place-floors", { role: "radiogroup", "aria-label": Lv.aria || "Floor" });
      for (let f = Lv.n; f >= 1; f--) {
        const b = h("button.in-place-fl", { type: "button", role: "radio", data: { f: String(f) }, title: Lv.label(f) },
          h("b", Lv.short(f)), h("span.in-place-win", h("i"), h("i"), h("i")), h("span.in-place-you", Lv.you || "Your flat"));
        hover(b, api, () => Lv.value(f, cur().lift));
        b.addEventListener("click", () => set(f, cur().lift));
        floors.append(b);
      }
      floors.append(h("div.in-place-gf", Lv.ground || "Ground floor"));
      const shaft = h("div.in-place-shaft", h("i"));
      const lift = h("button.in-place-lift", { type: "button", role: "switch", title: "Toggle the lift (L)" }, h("i.toggle"), h("span", Lv.liftLabel || "Lift in the building"));
      lift.addEventListener("click", () => set(cur().floor, !cur().lift));
      hover(lift, api, () => Lv.value(cur().floor, !cur().lift));
      const cons = h("div.in-place-cons");
      const bld = h("div.in-place-bld", h("h5", Lv.title || "Which floor?"), h("div.in-place-house", floors, shaft), lift);
      function paint() {
        const { floor, lift: on } = cur();
        $$(".in-place-fl", floors).forEach(b => b.setAttribute("aria-checked", String(+b.dataset.f === floor)));
        bld.style.setProperty("--f", floor); bld.style.setProperty("--n", Lv.n);
        bld.dataset.lift = String(on); lift.setAttribute("aria-checked", String(on));
        $(".toggle", lift).setAttribute("aria-checked", String(on));
        const k = q.consequence(api.sel, api.answers);
        cons.replaceChildren(h("b.num", k.big), h("span", k.line));
      }
      function set(f, on) { api.sel = Lv.value(f, on); paint(); api.preview(api.sel); }
      paint();
      return mount(h("div.in-place-pin", map, bld, h("div.in-place-foot", cons, go(Lv.confirm || "This is it", () => commit(api, api.sel)))), q, api);
    },
    key: keys("pin", (e, api) => {
      const n = digit(e);
      if (n != null) { $(`.in-place-fl[data-f="${n}"]`, kb("pin"))?.click(); return true; }
      if (e.key.toLowerCase() === "l") { $(".in-place-lift", kb("pin"))?.click(); return true; }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const f = q => parseInt(q, 10); const now = f(api.sel ?? api.rec), to = clamp(now + (e.key === "ArrowUp" ? 1 : -1), 1, api.q.levels.n);
        $(`.in-place-fl[data-f="${to}"]`, kb("pin"))?.click(); return true;
      }
      return false;
    }),
  });

  // ---------- plan: the thing itself, drawn from a few controls ----------
  // Rooms are packed in two columns, each stacked by area, so the plan reads as a plan without being one.
  function drawPlan(P, st) {
    const rooms = P.rooms(st), area = rooms.reduce((s, r) => s + r.m2, 0);
    const W = Math.sqrt(area * 1.45), H = area / W;
    const cols = [rooms.filter(r => !r.col), rooms.filter(r => r.col)];
    const colA = cols.map(c => c.reduce((s, r) => s + r.m2, 0));
    const bal = st.balcony || 0, bd = bal ? Math.min(1.6, Math.max(1, bal / (W * colA[0] / area))) : 0;
    const s = watch(svg("svg", { class: "in-place-plansvg", viewBox: `-0.8 -0.8 ${W + 1.6} ${H + bd + 1.6}`, preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": `Plan: ${rooms.map(r => r.label + " " + Math.round(r.m2) + " m²").join(", ")}` }));
    let x = 0;
    cols.forEach((col, ci) => {
      const w = W * colA[ci] / area; let y = 0;
      for (const r of col) {
        const hh = H * r.m2 / colA[ci];
        s.append(svg("rect", { class: "rm " + (r.k || ""), x, y, width: w, height: hh }));
        const big = r.m2 >= 7;
        s.append(svg("text", { class: "rn", x: x + w / 2, y: y + hh / 2 + (big ? -.15 : .2), "text-anchor": "middle" }, big ? r.label : r.short || r.label));
        if (big) s.append(svg("text", { class: "ra", x: x + w / 2, y: y + hh / 2 + .55, "text-anchor": "middle" }, Math.round(r.m2) + " m²"));
        y += hh;
      }
      x += w;
    });
    s.append(svg("rect", { class: "wall", x: 0, y: 0, width: W, height: H }));
    if (bal) {
      const w = W * colA[0] / area;
      s.append(svg("rect", { class: "bal", x: .2, y: H, width: w - .4, height: bd }), svg("text", { class: "ra", x: w / 2, y: H + bd / 2 + .2, "text-anchor": "middle" }, "Balcony " + bal + " m²"));
    }
    return s;
  }
  J.kind("plan", {
    render(q, api) {
      const P = q.plan;
      api.sel ??= api.value ?? api.rec;
      const st = P.decode(api.sel);
      const box = h("div.in-place-planbox");
      const cons = h("div.in-place-cons");
      const fields = P.fields.map(f => {
        if (f.type === "range") {
          const out = h("b.num", f.fmt(st[f.id]));
          const inp = h("input", { type: "range", min: f.min, max: f.max, step: f.step || 1, value: st[f.id], "aria-label": f.label });
          inp.addEventListener("input", () => { st[f.id] = +inp.value; out.textContent = f.fmt(st[f.id]); update(); });
          inp.addEventListener("change", () => api.say(P.says(st)));
          return h("div.in-place-field.range", h("div.in-place-fh", h("span", f.label, f.hint ? h("small", " · " + f.hint) : null), out), inp);
        }
        const seg = h("div.in-place-seg", { role: "radiogroup", "aria-label": f.label }, f.options.map(([v, lab]) => {
          const b = h("button", { type: "button", role: "radio", "aria-checked": String(st[f.id] === v), data: { v: String(v) } }, lab);
          hover(b, api, () => P.encode({ ...st, [f.id]: v }));
          b.addEventListener("click", () => { st[f.id] = v; $$("button", seg).forEach(x => x.setAttribute("aria-checked", String(x === b))); update(); api.say(P.says(st)); });
          return b;
        }));
        return h("div.in-place-field", { title: f.hint || "" }, h("span.in-place-fl2", f.label), seg);
      });
      function update(preview = true) {
        api.sel = P.encode(st);
        box.replaceChildren(drawPlan(P, st));
        const k = P.consequence(st, api.answers);
        cons.replaceChildren(h("b.num", k.big), h("span", k.line));
        if (preview) api.preview(api.sel);
      }
      update(false);
      return mount(h("div.in-place-planq", box, h("div.in-place-ctl", ...fields), h("div.in-place-foot", cons, go(P.confirm || "That's it", () => commit(api, api.sel)))), q, api);
    },
    key: keys("plan", e => digit(e) != null),
  });

  // ---------- checklist: what exists already; anything missing becomes a step ----------
  J.kind("checklist", {
    render(q, api) {
      const items = api.opts.filter(o => !o.hidden && !o.locked);
      api.sel ??= api.value ?? api.rec;
      const miss = () => new Set([].concat(api.sel).filter(v => v !== "none"));
      const val = set => { const v = items.filter(o => set.has(o.v)).map(o => o.v); return v.length ? v : ["none"]; };
      const flip = id => { const s = miss(); s.has(id) ? s.delete(id) : s.add(id); return val(s); };
      const sum = h("div.in-place-sum");
      const cards = items.map((o, i) => {
        const b = h("button.in-place-paper", { type: "button", data: { v: o.v }, "aria-label": `${o.label}: toggle have or missing (${i + 1})` },
          h("span.in-place-pk", String(i + 1)),
          h("span.in-place-pt", h("b", o.label), h("small", o.sub || "")),
          h("span.in-place-padd"));
        hover(b, api, () => flip(o.v));
        b.addEventListener("click", () => { api.sel = flip(o.v); paint(); api.preview(api.sel); });
        return b;
      });
      function paint() {
        const s = miss();
        for (const b of cards) {
          const o = items.find(x => x.v === b.dataset.v), m = s.has(o.v), a = o.adds || {};
          b.dataset.st = m ? "miss" : "have";
          b.setAttribute("aria-pressed", String(!m));
          const pa = $(".in-place-padd", b);
          pa.title = m ? [a.who, a.note, a.gate].filter(Boolean).join(". ") : "";
          pa.replaceChildren(...(m
            ? [h("span.in-place-ps", "Missing"), h("span", "＋ " + a.label), h("small", [a.days ? `≈ ${a.days} day${a.days === 1 ? "" : "s"}` : "today", a.cost ? `est. ${K.fmt.czk(a.cost)}` : "free"].join(" · ")), a.gate ? h("span.in-place-gate", { html: api.LOCK, title: a.gate }) : null]
            : [h("span.in-place-ps", "Have it"), h("small", o.have || "Nothing to do")]).filter(Boolean));
        }
        const k = q.summary(val(s), api.answers);
        sum.replaceChildren(h("small", k.kicker || "Then"), h("b.num", k.big), h("span", k.line), go(k.confirm || "Use this list", () => commit(api, api.sel)));
      }
      paint();
      return mount(h("div.in-place-papers", ...cards, sum), q, api);
    },
    key: keys("checklist", e => {
      const n = digit(e);
      if (n != null) { $$(".in-place-paper", kb("checklist"))[n - 1]?.click(); return true; }
      return false;
    }),
  });

  // ---------- tradeoff: a curve with a few stops; the consequence reads out beside it ----------
  J.kind("tradeoff", {
    render(q, api) {
      const C = q.curve(api.answers);
      api.sel ??= api.value ?? api.rec;
      const xs = C.stops.map(s => s.x), x0 = Math.min(...xs), x1 = Math.max(...xs), pad = (x1 - x0) * .06;
      const X = v => ((v - x0 + pad) / (x1 - x0 + 2 * pad)) * 100, Y = p => (1 - p) * 100, Yd = d => (1 - Math.min(d, C.dmax) / C.dmax) * 100;
      const pts = C.samples.filter(s => s.x >= x0 - pad && s.x <= x1 + pad);
      const line = pts.map((s, i) => `${i ? "L" : "M"}${(X(s.x) * 10).toFixed(1)},${(Y(s.p) * 4).toFixed(1)}`).join("");
      const dline = pts.map((s, i) => `${i ? "L" : "M"}${(X(s.x) * 10).toFixed(1)},${(Yd(s.d) * 4).toFixed(1)}`).join("");
      const g = svg("svg", { class: "in-place-cv", viewBox: "0 0 1000 400", preserveAspectRatio: "none", "aria-hidden": "true" },
        ...[.25, .5, .75].map(p => svg("line", { class: "gl", x1: 0, x2: 1000, y1: Y(p) * 4, y2: Y(p) * 4 })),
        C.slow ? svg("rect", { class: "slow", x: X(C.slow) * 10, y: 0, width: 1000 - X(C.slow) * 10, height: 400 }) : null,
        svg("path", { class: "ar", d: line + `L${X(x1 + pad) * 10},400L${X(x0 - pad) * 10},400Z` }), svg("path", { class: "pl", d: line }), svg("path", { class: "dl", d: dline }));
      const stopsEl = C.stops.map((s, i) => {
        const b = h("button.in-place-stop", { type: "button", role: "radio", data: { v: s.v, rec: String(s.v === api.rec) }, title: s.label, style: { left: X(s.x) + "%", top: Y(s.p) + "%" } }, h("i"));
        hover(b, api, s.v);
        b.addEventListener("click", () => set(s.v));
        return b;
      });
      const ticks = h("div.in-place-ticks", C.stops.map(s => hover(h("button", { type: "button", data: { v: s.v }, title: `${s.label} · ${s.big}`, style: { left: X(s.x) + "%" }, on: { click: () => set(s.v) } }, h("b", s.short)), api, s.v)));
      const handle = h("i.in-place-hd");
      const chart = h("div.in-place-ch", { role: "radiogroup", "aria-label": q.q }, g, ...stopsEl, handle,
        h("span.in-place-yl", { style: { top: "0" } }, "100%"), h("span.in-place-yl", { style: { top: "50%" } }, "50%"),
        C.slow ? h("span.in-place-slow", { style: { left: X(C.slow) + "%" } }, C.slowLabel || "Slow") : null);
      const read = h("div.in-place-read");
      let drag = false;
      const pick = e => { const r = chart.getBoundingClientRect(), p = (e.clientX - r.left) / r.width * 100; let best = C.stops[0]; for (const s of C.stops) if (Math.abs(X(s.x) - p) < Math.abs(X(best.x) - p)) best = s; if (best.v !== api.sel) set(best.v); };
      chart.addEventListener("pointerdown", e => { if (e.target.closest(".in-place-stop")) return; drag = true; chart.setPointerCapture(e.pointerId); pick(e); });
      chart.addEventListener("pointermove", e => drag && pick(e));
      chart.addEventListener("pointerup", () => (drag = false));
      function paint() {
        const s = C.stops.find(x => x.v === api.sel) || C.stops[0];
        stopsEl.forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === s.v)));
        $$("button", ticks).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === s.v)));
        Object.assign(handle.style, { left: X(s.x) + "%", top: Y(s.p) + "%" });
        handle.style.setProperty("--y", Y(s.p));
        read.replaceChildren(h("small", s.label), h("b.num", s.big), h("div.in-place-stats", s.reads.map(([k, v, cls]) => h("div", { class: cls || "" }, h("small", k), h("b.num", v)))), h("p", s.line),
          go("Use this price", () => commit(api, api.sel)));
      }
      function set(v) { api.sel = v; paint(); api.preview(v); const s = C.stops.find(x => x.v === v); if (s?.says) api.say(s.says); }
      paint();
      return mount(h("div.in-place-trade", h("div.in-place-chw", h("div.in-place-ax", h("span", C.yLabel), h("span.d", C.dLabel)), chart, ticks, h("div.in-place-xl", C.xLabel)), read), q, api);
    },
    key: keys("tradeoff", (e, api) => {
      const n = digit(e), stops = $$(".in-place-ticks button", kb("tradeoff"));
      if (n != null) { stops[n - 1]?.click(); return true; }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const i = stops.findIndex(b => b.dataset.v === api.sel), j = clamp(i + (e.key === "ArrowRight" ? 1 : -1), 0, stops.length - 1);
        stops[j]?.click(); return true;
      }
      return false;
    }),
  });

  // ---------- reach: where it goes, and what the audience will see ----------
  function reachDone(q, api) {
    const v = [].concat(api.sel ?? api.rec).filter(x => !api.opts.find(o => o.v === x)?.locked);
    commit(api, v);
    if (q.reach.says) api.say(q.reach.says(v, api.extra, api.answers));
  }
  J.kind("reach", {
    render(q, api) {
      const R = q.reach, x = api.extra;
      for (const t of R.toggles || []) if (!(t.id in x)) x[t.id] = t.default;
      api.sel ??= [].concat(api.value ?? api.rec);
      const outs = api.opts.filter(o => !o.locked), locked = api.opts.filter(o => o.locked);
      const has = v => [].concat(api.sel).includes(v);
      const cards = outs.map((o, i) => {
        const b = h("button.in-place-portal", { type: "button", data: { v: o.v }, title: o.label },
          h("span.in-place-pk", String(i + 1)),
          h("span.in-place-pt", h("b", o.label), h("small", o.sub || "")),
          h("span.in-place-bar", h("i", { style: { width: Math.round((o.share || 0) * 100) + "%" } })),
          h("span.in-place-fee", o.fee || ""));
        hover(b, api, () => api.toggled([].concat(api.sel), o.v));
        b.addEventListener("click", () => { api.sel = api.toggled([].concat(api.sel), o.v); paint(); api.preview(api.sel); });
        return b;
      });
      const locks = locked.map(o => h("div.in-place-locked", { title: o.locked }, h("span", { html: api.LOCK }), h("span", h("b", o.label), h("small", " · " + o.locked))));
      const sees = h("div.in-place-sees");
      const toggles = (R.toggles || []).map(t => {
        const b = h("button.in-place-tg", { type: "button", role: "switch" }, h("i.toggle"), h("b", t.label), h("small"));
        b.addEventListener("click", () => { x[t.id] = !x[t.id]; paint(); api.say(x[t.id] ? t.onSays || t.on : t.offSays || t.off); });
        b._t = t;
        return b;
      });
      const foot = h("div.in-place-rfoot");
      function paint() {
        cards.forEach(b => b.setAttribute("aria-pressed", String(has(b.dataset.v))));
        toggles.forEach(b => { const on = !!x[b._t.id]; b.setAttribute("aria-checked", String(on)); $(".toggle", b).setAttribute("aria-checked", String(on)); $("small", b).textContent = on ? b._t.on : b._t.off; });
        sees.replaceChildren(R.card(x, api.answers, [].concat(api.sel)));
        const k = R.summary([].concat(api.sel), x, api.answers);
        foot.replaceChildren(h("span", { html: api.LOCK }), h("span", h("b", k.big), h("small", k.line)), go(k.confirm || "Use these", () => reachDone(q, api)));
      }
      paint();
      return mount(h("div.in-place-reach",
        h("div.in-place-rl", h("h5", R.where || "Where it goes"), ...cards, ...locks),
        h("div.in-place-rr", h("h5", R.who || "What they see"), sees, ...toggles),
        foot), q, api);
    },
    key: keys("reach", e => {
      const n = digit(e);
      if (n != null) { $$(".in-place-portal", kb("reach"))[n - 1]?.click(); return true; }
      return false;
    }),
  });

  // =====================================================================================
  // ARCHETYPE: map. The plan drawn where it happens: the place with what Athena reads on it, the panels it
  // becomes, then a timeline from papers to the sale, with a lock wherever a signature is needed.
  // Model fields it reads: tiles (one with place: {pin, dots, ring}), sources (short), timeline [{id, label, when, gate, guess}].
  // =====================================================================================
  let base = null;
  function mapBase() {
    if (!base) {
      const g = geo();
      base = svg("g", { class: "in-place-base" });
      if (g) base.append(svg("path", { class: "pk", d: g.park }), svg("path", { class: "rd", d: g.road }), svg("path", { class: "av", d: g.avenue }));
    }
    return base.cloneNode(true);
  }
  function withDel(target, was) {
    const out = target.map(x => ({ ...x }));
    was.forEach((b, i) => { if (!target.some(t => t.id === b.id)) out.splice(Math.min(i, out.length), 0, { ...b, _del: true }); });
    return out;
  }
  function placeTile(x, LOCK) {
    const P = x.place || {};
    const s = svg("svg", { class: "in-place-bm", viewBox: P.view || "-780 -470 1560 940", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true" }, mapBase());
    if (P.ring) s.append(svg("circle", { class: "rg", r: P.ring }));
    for (const d of P.dots || []) s.append(svg("circle", { class: "dt", cx: d.x, cy: d.y, r: 15 }));
    if (P.pin) s.append(svg("path", { class: "pd", d: `M${P.pin[0]} ${P.pin[1] - 34}l34 34-34 34-34-34Z` }));
    return h("div.jr-tile.in-place-place", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { panel: x.panel || x.id, guess: String(!!x.guess) } },
      s, h("div.in-place-pl", h("span.in-place-tk", x.label, x.gate ? h("span", { html: LOCK }) : null), h("b.in-place-tv", x.sub || "")),
      P.pin ? null : h("span.in-place-q", "?"));
  }
  const smallTile = (x, LOCK) => h("div.jr-tile.in-place-t", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { panel: x.panel || x.id, guess: String(!!x.guess) } },
    h("span.in-place-tk", x.label, x.gate ? h("span", { html: LOCK }) : null), h("b.in-place-tv", x.guess ? x.sub || "?" : x.sub || ""));
  const tlNode = (n, LOCK) => h("li.in-place-tn", { title: [n.label, n.when, n.sub].filter(Boolean).join(" · "), data: { guess: String(!!n.guess) } },
    h("i"), h("b", n.label, n.gate ? h("span", { html: LOCK }) : null), h("small", n.when || ""));

  J.archetype("map", {
    render(api) {
      const { host, m, pm, keyed, LOCK } = api;
      let sk = host._sk;
      if (!sk) {
        sk = host._sk = { srcs: h("div.in-place-srcs", { "aria-label": "Reads" }), grid: h("div.in-place-grid"), tl: h("ol.in-place-tl", { "aria-label": "Timeline" }) };
        host.replaceChildren(sk.srcs, sk.grid, sk.tl);
      }
      keyed(sk.srcs, api.sources, s => h("span.in-place-src", { title: s.sub ? `${s.label} · ${s.sub}` : s.label }, h("i", api.ICON.src[s.kind] || "◎"), s.short || s.label),
        s => [s.label, s.short, s.kind].join("|"), { base: m.sources });
      keyed(sk.grid, api.tiles, x => (x.place ? placeTile(x, LOCK) : smallTile(x, LOCK)),
        x => [x.label, x.sub, x.gate, x.guess, x.place ? JSON.stringify(x.place) : ""].join("|"));
      const was = m.timeline || [], now = (pm || m).timeline || [];
      keyed(sk.tl, pm ? withDel(now, was) : now, n => tlNode(n, LOCK), n => [n.label, n.when, n.sub, n.gate, n.guess].join("|"), { base: was });
    },
  });
})();
