"use strict";
// Intake mode: pick. The person answers by reacting to the real candidates instead of reading options:
//   pick-react  what each candidate does for the project (keep, borrow, not here) and what works on it
//   pick-lens   which lenses to hold over the work, shown over the work itself as you hover them
//   pick-size   a slider that shrinks the candidates to the size where they must still read
// Answers stay option values (or arrays of them) so decisions, memory and labels read as usual; reactions
// and marks live in api.extra. Enter alone accepts the suggestion. The canvas archetype draws the blueprint
// as candidates beside their references. Classes use the in-pick- prefix.
(() => {
  const { h, $, $$ } = K;
  const imgs = new Map();
  const image = src => { if (!imgs.has(src)) { const im = new Image(); im.src = src; imgs.set(src, im); } return imgs.get(src); };
  const ready = im => (im.complete && im.naturalWidth ? Promise.resolve(im) : new Promise(r => im.addEventListener("load", () => r(im), { once: true })));
  const flip = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const same = (a, b) => JSON.stringify([].concat(a ?? []).sort()) === JSON.stringify([].concat(b ?? []).sort());
  // Portraits keep their aspect so marks stay where they were painted: the frame is as large as the stage allows.
  function fitBoxes(stage, { n = 1, aspect = .8, gap = 14, reserve = 0, cap = 1e9, prop = "--pw" }) {
    const size = () => {
      const w = stage.clientWidth, hh = stage.clientHeight;
      if (!w || !hh) return;
      stage.style.setProperty(prop, Math.floor(Math.min((w - gap * (n - 1)) / n, (hh - reserve) * aspect, cap)) + "px");
    };
    new ResizeObserver(size).observe(stage);
    size();
  }
  // The answer so far, shown in the side column with a button that commits it. Enter does the same.
  function sumBox(api, title) {
    const line = h("div.in-pick-sl"), go = h("button.btn.primary.jr-go", { type: "button" }, "Use this");
    const box = h("div.in-pick-sum", h("h6", title), line, go);
    return { box, line, go };
  }
  function hover(el, on, off) {
    el.addEventListener("mouseenter", on); el.addEventListener("focus", on);
    el.addEventListener("mouseleave", off); el.addEventListener("blur", off);
  }

  // =====================================================================================
  // pick-react · q.candidates [{id,key,name,sub,img,spots:[{id,label,x,y}]}]
  //              q.reactions [{v,label}] · q.suggest {r:{id:v}, works:{id:[spot]}}
  //              q.derive(r) → option value · q.summary(r, works) → [[label, text]] lines
  // =====================================================================================
  J.kind("pick-react", {
    render(q, api) {
      const ex = api.extra;
      ex.r ||= { ...q.suggest.r };
      ex.works ||= Object.fromEntries(q.candidates.map(c => [c.id, [...(q.suggest.works[c.id] || [])]]));
      api.sel ??= q.derive(ex.r);
      const cards = new Map();
      const sum = sumBox(api, "Your read");
      const paint = () => {
        for (const c of q.candidates) {
          const card = cards.get(c.id), r = ex.r[c.id];
          card.dataset.r = r;
          $(".in-pick-badge", card).textContent = q.reactions.find(x => x.v === r)?.label || "";
          $$(".in-pick-seg button", card).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === r)));
          $$(".in-pick-spot", card).forEach(s => s.setAttribute("aria-pressed", String(ex.works[c.id].includes(s.dataset.id))));
        }
        const v = q.derive(ex.r);
        sum.line.replaceChildren(...q.summary(ex.r, ex.works).map(([k, t]) => h("p", h("b", k), " ", t)));
        sum.go.textContent = `Use this · ${api.label(v)}`;
      };
      const commit = () => {
        const v = q.derive(ex.r);
        api.sel = v;
        paint();
        api.preview(v);
      };
      const setR = (id, r) => { ex.r[id] = r; commit(); };
      const stage = h("div.in-pick-stage.in-pick-cands", { style: { "--n": q.candidates.length } }, q.candidates.map((c, i) => {
        const spots = c.spots.map(s => {
          const b = h("button.in-pick-spot", { type: "button", data: { id: s.id }, style: { left: s.x * 100 + "%", top: s.y * 100 + "%" }, "aria-label": `${s.label} works`, "aria-pressed": "false" },
            h("i"), h("span", s.label));
          b.addEventListener("click", e => {
            e.stopPropagation();
            const w = ex.works[c.id];
            ex.works[c.id] = w.includes(s.id) ? w.filter(x => x !== s.id) : [...w, s.id];
            commit();
            api.say(ex.works[c.id].includes(s.id) ? `Marked: ${c.name}’s ${s.label.toLowerCase()} works. It goes into the notes for the next round.` : `Unmarked ${c.name}’s ${s.label.toLowerCase()}.`);
          });
          return b;
        });
        const seg = h("div.in-pick-seg", { role: "radiogroup", "aria-label": `${c.name}: what it does` }, q.reactions.map(r => {
          const b = h("button", { type: "button", role: "radio", data: { v: r.v, rec: String(q.suggest.r[c.id] === r.v) }, title: r.hint || r.label }, r.label);
          hover(b, () => api.preview(q.derive({ ...ex.r, [c.id]: r.v })), () => (api.sel != null ? api.preview(api.sel) : api.clear()));
          b.addEventListener("click", () => setR(c.id, r.v));
          return b;
        }));
        const card = h("figure.in-pick-cand", { data: { id: c.id } },
          h("div.in-pick-img", h("img", { src: c.img, alt: c.name, draggable: "false" }),
            h("span.in-pick-key", c.key || String(i + 1)), h("span.in-pick-badge"),
            h("figcaption", h("b", c.name), c.sub ? h("small", c.sub) : null), ...spots),
          seg);
        cards.set(c.id, card);
        return card;
      }));
      sum.go.addEventListener("click", () => api.answer(q.derive(ex.r)));
      fitBoxes(stage, { n: q.candidates.length, reserve: 46 });
      paint();
      stage.title = q.hint || "Keys 1–3 change a reaction. Click a dot on a frame to mark what works. Enter uses your read.";
      return [stage, h("div.in-pick-side", sum.box)];
    },
    // Number keys cycle a candidate's reaction; Enter (handled by the engine) accepts the read so far.
    key(e, api) {
      const q = api.q, i = +e.key - 1, c = q.candidates[i];
      if (!c) return false;
      const ex = api.extra, list = q.reactions.map(r => r.v);
      ex.r[c.id] = list[(list.indexOf(ex.r[c.id]) + 1) % list.length];
      api.sel = q.derive(ex.r);
      api.rerender(); api.preview(api.sel);
      return true;
    },
  });

  // =====================================================================================
  // pick-lens · q.subject(answers) → {img, name} · options [{v,label,short,sub,required,lock,lens(subject) → node}]
  // =====================================================================================
  J.kind("pick-lens", {
    render(q, api) {
      const req = api.opts.filter(o => o.required).map(o => o.v);
      if (!Array.isArray(api.sel)) api.sel = [...new Set([...req, ...[].concat(api.value ?? api.rec)])];
      const subj = q.subject(api.answers, api.extras);
      const over = h("div.in-pick-over"), tag = h("span.in-pick-tag");
      const frame = h("div.in-pick-frame", h("img", { src: subj.img, alt: subj.name, draggable: "false" }), over, tag);
      let shown = null;
      const show = v => {
        if (shown === v) return;
        shown = v;
        const o = api.opts.find(x => x.v === v);
        const layer = o?.lens ? o.lens(subj) : h("div");
        layer.classList.add("in-pick-layer");
        over.replaceChildren(layer);
        tag.textContent = o ? o.tag || o.label : subj.name;
        tag.classList.toggle("sim", !!o?.simulated);
        $$(".in-pick-lt", grid).forEach(b => b.dataset.on = String(b.dataset.v === v));
      };
      const sum = sumBox(api, "Lenses on every frame");
      const paint = () => {
        $$(".in-pick-lt", grid).forEach(b => b.setAttribute("aria-pressed", String(api.sel.includes(b.dataset.v))));
        sum.line.replaceChildren(h("p", h("b", `${api.sel.length} of ${api.opts.length}`), " ", api.label(api.sel)));
        sum.go.textContent = `Use these ${api.sel.length}`;
      };
      const grid = h("div.in-pick-lts", api.opts.map((o, i) => {
        const b = h("button.in-pick-lt", { type: "button", data: { v: o.v }, "aria-pressed": "false", "aria-disabled": o.required ? "true" : null },
          h("span.in-pick-ck", String(i + 1)),
          h("span.in-pick-ll", h("b", o.label, o.required ? h("i.in-pick-need", "needed") : null), h("small", o.sub || ""), o.lock ? h("em", { html: api.LOCK + " " + K.esc(o.lock) }) : null));
        b.dataset.rec = String(!o.required && [].concat(api.rec).includes(o.v));
        // Hovering holds the lens over the frame and previews the blueprint with it switched on.
        hover(b, () => { show(o.v); api.preview(api.sel.includes(o.v) ? api.sel : [...api.sel, o.v]); }, () => (same(api.sel, api.value ?? []) ? api.clear() : api.preview(api.sel)));
        b.addEventListener("click", () => toggle(o));
        return b;
      }));
      const toggle = o => {
        show(o.v);
        if (o.required) { api.say(`${o.label} is the one lens every frame needs.`); return; }
        api.sel = flip(api.sel, o.v);
        paint(); api.preview(api.sel);
      };
      frame._toggle = toggle;
      sum.go.addEventListener("click", () => api.answer(api.sel));
      const stage = h("div.in-pick-stage.in-pick-lens", frame, grid);
      fitBoxes(stage, { cap: 330, prop: "--fw" });
      paint(); show(q.start || req[0] || api.opts[0].v);
      stage.title = q.hint || "Hover a lens to hold it over the frame. Keys 1–6 switch lenses. Enter uses these.";
      return [stage, h("div.in-pick-side", sum.box)];
    },
    key(e, api) {
      const o = api.opts[+e.key - 1];
      if (!o) return false;
      $(".in-pick-frame", api.c.canvas)?._toggle?.(o);
      return true;
    },
  });

  // =====================================================================================
  // pick-size · q.subjects [{id,name,img}] · options [{v,px,label,short,sub}] · q.verdict(id, v) → [state, text]
  // =====================================================================================
  J.kind("pick-size", {
    render(q, api) {
      const opts = api.opts;
      api.sel ??= api.value ?? api.rec;
      let at = api.sel;
      const boxes = q.subjects.map(s => {
        const big = h("canvas.in-pick-px"), real = h("canvas"), img = h("img.in-pick-full", { src: s.img, alt: s.name, draggable: "false" });
        const inset = h("div.in-pick-real", real, h("span", "actual size"));
        const mark = h("span.in-pick-mk"), note = h("span.in-pick-vt");
        const box = h("figure.in-pick-box", { data: { id: s.id } }, h("div.in-pick-shot", img, big, inset), h("figcaption", h("b", s.name), h("span.in-pick-vd", mark, note)));
        return { s, box, big, real, img, inset, mark, note };
      });
      const draw = async v => {
        const o = opts.find(x => x.v === v), px = o?.px;
        for (const b of boxes) {
          b.box.dataset.full = String(!px);
          const [st, txt] = q.verdict(b.s.id, v);
          b.mark.className = "in-pick-mk " + st; b.mark.textContent = { pass: "✓", warn: "!", fail: "✕" }[st];
          b.note.textContent = txt;
          if (!px) continue;
          const im = await ready(image(b.s.img));
          if (at !== v) return;
          const w = px, hh = Math.round(px / (q.aspect || .8));
          for (const cv of [b.big, b.real]) {
            cv.width = w; cv.height = hh;
            const x = cv.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, w, hh);
          }
          b.real.style.width = (w / L.S.scale).toFixed(1) + "px";
          b.real.style.height = (hh / L.S.scale).toFixed(1) + "px";
          b.inset.hidden = px > 64;
        }
      };
      const sum = sumBox(api, "Must still read at");
      const track = h("div.in-pick-track", h("i.in-pick-fill"), h("i.in-pick-thumb"));
      const stops = opts.map((o, i) => {
        const b = h("button.in-pick-stop", { type: "button", role: "radio", data: { v: o.v, rec: String(o.v === api.rec) }, style: { left: (i / (opts.length - 1)) * 100 + "%" } },
          h("b", o.short || o.label), h("small", o.place || ""));
        hover(b, () => { at = o.v; draw(o.v); paintTrack(o.v, true); api.preview(o.v); }, () => { at = api.sel; draw(api.sel); paintTrack(api.sel); api.sel === api.value ? api.clear() : api.preview(api.sel); });
        b.addEventListener("click", () => set(o.v));
        return b;
      });
      const slider = h("div.in-pick-slider", { role: "slider", tabindex: "0", "aria-label": q.q, "aria-valuemin": 1, "aria-valuemax": opts.length }, track, h("div.in-pick-stops", stops));
      const paintTrack = (v, ghost) => {
        const i = opts.findIndex(o => o.v === v), p = (i / (opts.length - 1)) * 100 + "%";
        slider.style.setProperty("--at", p);
        slider.classList.toggle("ghost", !!ghost);
        if (!ghost) { stops.forEach(b => b.setAttribute("aria-checked", String(b.dataset.v === v))); slider.setAttribute("aria-valuenow", i + 1); slider.setAttribute("aria-valuetext", opts[i].label); }
      };
      const set = v => {
        api.sel = at = v;
        paintTrack(v); draw(v); api.preview(v);
        const o = opts.find(x => x.v === v);
        sum.line.replaceChildren(h("p", h("b", o.label)), h("p", o.sub || ""));
        sum.go.textContent = `Use ${o.short || o.label}`;
      };
      // Drag along the track: the nearest stop wins.
      let drag = false;
      const pick = e => {
        const r = track.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        const v = opts[Math.round(f * (opts.length - 1))].v;
        if (v !== api.sel) set(v);
      };
      track.addEventListener("pointerdown", e => { drag = true; track.setPointerCapture(e.pointerId); pick(e); });
      track.addEventListener("pointermove", e => drag && pick(e));
      track.addEventListener("pointerup", () => { drag = false; });
      slider._step = d => { const i = opts.findIndex(o => o.v === api.sel); set(opts[Math.max(0, Math.min(opts.length - 1, i + d))].v); };
      slider._set = set;
      sum.go.addEventListener("click", () => api.answer(api.sel));
      const row = h("div.in-pick-boxes", boxes.map(b => b.box));
      const stage = h("div.in-pick-stage.in-pick-size", row, slider);
      fitBoxes(row, { n: boxes.length, reserve: 66, gap: 18, prop: "--bw" });
      set(api.sel);
      stage.title = q.hint || "Drag the slider or use ← →. The inset is the true size on your screen. Enter uses this size.";
      return [stage, h("div.in-pick-side", sum.box)];
    },
    key(e, api) {
      const s = $(".in-pick-slider", api.c.canvas);
      if (!s) return false;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { s._step(e.key === "ArrowLeft" ? -1 : 1); return true; }
      const o = api.opts[+e.key - 1];
      if (o) { s._set(o.v); return true; }
      return false;
    },
  });

  // =====================================================================================
  // Canvas archetype: candidates and references side by side. A tile with thumbs is the candidate board;
  // the others are references pinned beside it. Sources read across the top, outputs below.
  // =====================================================================================
  J.archetype("canvas", {
    render(api) {
      const { host, m, t } = api;
      if (!host.firstChild) host.append(
        h("span.jr-colh.in-pick-h1", "Reads"), h("div.in-pick-refs"),
        h("span.jr-colh.in-pick-h2", "Canvas"), h("div.in-pick-board"),
        h("span.jr-colh.in-pick-h3", "You get"), h("div.in-pick-outs"));
      host.classList.add("in-pick-arch");
      const [refs, board, outs] = [$(".in-pick-refs", host), $(".in-pick-board", host), $(".in-pick-outs", host)];
      api.keyed(refs, api.sources, x => h("div.jr-src.in-pick-src", { title: x.sub ? `${x.label} · ${x.sub}` : x.label }, h("i", api.ICON.src[x.kind] || "◎"), h("span", h("b", x.label), h("small", x.sub || ""))),
        x => [x.label, x.sub, x.kind].join("|"), { base: m.sources });
      const cand = api.tiles.find(x => x.thumbs && !x._del);
      board.style.setProperty("--refs", Math.max(1, api.tiles.filter(x => !x.thumbs && !x.wide).length));
      api.keyed(board, api.tiles, x => h("div.jr-tile.in-pick-t", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { panel: x.panel || x.id, guess: String(!!x.guess), cand: String(!!x.thumbs), wide: String(!!x.wide) } },
        h("div.jr-th", h("b", x.label), x.gate ? h("span", { html: api.LOCK }) : null),
        x.thumbs ? h("div.in-pick-ths", x.thumbs.map(th => h("span.in-pick-th", { data: { st: th.state || "" }, title: th.name },
          h("i", { style: { backgroundImage: `url(${th.img})`, backgroundPosition: th.pos || "50% 30%" } }), h("b", th.badge || th.name))))
          : h("div.jr-gl", { html: api.glyph(x.guess ? "question" : x.glyph) }),
        h("small", x.sub || "")),
      x => [x.label, x.sub, x.glyph, x.gate, x.guess, x.wide, JSON.stringify(x.thumbs || null)].join("|"), { base: m.tiles });
      api.keyed(outs, api.outputs, x => h("div.jr-outp.in-pick-out", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { gate: String(!!x.gate) } }, h("span", h("b", x.label), h("small", x.sub || "")), x.gate ? h("span", { html: api.LOCK }) : null),
        x => [x.label, x.sub, x.gate].join("|"), { base: m.outputs });
      let after = $(":scope>.in-pick-after", outs);
      if (t.after) { after ||= h("div.in-pick-after"); after.textContent = "Then · " + t.after; outs.append(after); } else after?.remove();
      host.dataset.cand = String(!!cand);
    },
  });
})();
