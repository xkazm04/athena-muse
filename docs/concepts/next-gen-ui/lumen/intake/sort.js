"use strict";
// Intake mode: sort. The person sorts cards into buckets and orders the first, then pairs each kept card with
// what may count for it. Registers two question kinds (sort, pair) and the matrix blueprint archetype.
// Answers stay strings, so decisions, memory and labels read well:
//   sort  "api>data>test|ops>writing"  the first bucket in order | the second bucket; every other card is unused
//   pair  "api:work+notes;data:work"   each row with the columns that count for it
// A question of kind sort gives cards [{ v, label, sub, why }] and never [{ v, label, why }] (locked cards);
// a pair question gives rows(answers) → [{ v, label, tag }], cols [{ v, label, sub }] and lockCol { label, why }.
const IN_SORT = (() => {
  const { h, $, $$ } = K;

  const parse = v => {
    if (typeof v !== "string") return { must: [], nice: [] };
    const [m = "", n = ""] = v.split("|");
    return { must: m ? m.split(">") : [], nice: n ? n.split(">") : [] };
  };
  const enc = s => s.must.join(">") + "|" + s.nice.join(">");
  const parsePairs = v => {
    const o = {};
    if (typeof v !== "string") return o;
    for (const part of v.split(";")) { if (!part) continue; const [r, cs = ""] = part.split(":"); o[r] = cs ? cs.split("+") : []; }
    return o;
  };
  const encPairs = (o, rows = Object.keys(o)) => rows.map(r => r + ":" + (o[r] || []).join("+")).join(";");

  // Moves elements with a FLIP animation: measure, change the DOM, then play each element back from where it was.
  function flip(root, sel, change, scale = 1) {
    const before = new Map($$(sel, root).map(el => [el.dataset.v, el.getBoundingClientRect()]));
    change();
    for (const el of $$(sel, root)) {
      const b = before.get(el.dataset.v); if (!b) continue;
      const a = el.getBoundingClientRect(), dx = (b.left - a.left) / scale, dy = (b.top - a.top) / scale;
      if (Math.abs(dx) + Math.abs(dy) < 1) continue;
      el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  }
  const shake = el => el.animate([{ transform: "none" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "none" }], { duration: 360 });

  // ---------- sort: cards into buckets, the first one ordered ----------
  const BUCKETS = [
    { id: "must", label: "Must have", sub: "In order", key: "1" },
    { id: "nice", label: "Nice to have", key: "2" },
    { id: "off", label: "Not used", key: "3" },
  ];
  J.kind("sort", {
    render(q, api) {
      const cards = q.cards || [], byV = Object.fromEntries(cards.map(c => [c.v, c]));
      const recS = parse(api.rec);
      const home = v => (recS.must.includes(v) ? "must" : recS.nice.includes(v) ? "nice" : "off");
      const from = v => {
        const s = parse(v), used = new Set([...s.must, ...s.nice]);
        return { must: s.must.filter(x => byV[x]), nice: s.nice.filter(x => byV[x]), off: cards.map(c => c.v).filter(x => !used.has(x)) };
      };
      const st = from(api.sel ?? api.value ?? api.rec);
      const value = () => enc(st);
      const scale = () => api.c.scale || 1;
      let picked = null, dragged = false;

      const rowsEl = h("div.in-rows");
      const reset = h("button.in-reset", { type: "button", hidden: true, on: { click: () => { Object.assign(st, from(api.rec)); picked = null; flip(rowsEl, ".in-card", draw, scale()); api.sel = null; api.value ? api.preview(api.rec) : api.clear(); } } }, "Back to my suggestion");
      const go = h("button.btn.primary.in-go", { type: "button", on: { click: () => api.answer(value(), "you") } });
      const root = h("div.in-sort", rowsEl,
        h("div.in-sfoot", h("p.in-why", h("span.in-keys", h("b", q.lead || "My suggestion · "), "Drag a card to change it, or select one and press ", h("kbd", "1"), " ", h("kbd", "2"), " ", h("kbd", "3"), "; ", h("kbd", "←"), " ", h("kbd", "→"), " reorder."),
          h("span.in-dirty", h("b", "Your sort · "), "a dot marks each card you moved.")), reset, go));

      function where(v) { return BUCKETS.find(b => st[b.id].includes(v))?.id; }
      function move(v, to, at) {
        for (const b of BUCKETS) st[b.id] = st[b.id].filter(x => x !== v);
        const list = st[to];
        list.splice(at == null ? list.length : Math.max(0, Math.min(at, list.length)), 0, v);
        if (to === "off") st.off.sort((a, b) => cards.findIndex(c => c.v === a) - cards.findIndex(c => c.v === b));
      }
      function changed() {
        api.sel = value();
        api.sel === api.rec && !api.value ? api.clear() : api.preview(api.sel);
      }
      function card(v, b, i) {
        const c = byV[v], mine = home(v) !== b, many = st[b].length >= 5;
        const el = h("button.in-card", { type: "button", data: { v, b, mine: String(mine) }, "aria-pressed": String(picked === v), title: c.label + (c.sub ? " · " + c.sub : ""),
          "aria-label": `${c.label}, ${BUCKETS.find(x => x.id === b).label}${b === "must" ? ", number " + (i + 1) : ""}` },
          h("span.in-cl", h("b", b === "must" ? h("span.in-n.num", String(i + 1)) : null, many ? c.short || c.label : c.label), many ? null : h("small", mine ? c.sub || "" : c.why || c.sub || "")),
          mine ? h("i.in-mine", { title: "Moved by you" }) : null);
        el.addEventListener("click", () => { if (dragged) { dragged = false; return; } picked = picked === v ? null : v; draw(); if (picked) $(`.in-card[data-v="${v}"]`, rowsEl)?.focus({ preventScroll: true }); });
        el.addEventListener("pointerdown", e => startDrag(e, el, v));
        return el;
      }
      function row(b) {
        const r = h("div.in-row", { data: { b: b.id, many: String(st[b.id].length >= 5) } },
          h("div.in-rl", h("b", b.label), h("small", h("kbd", b.key), b.id === "must" ? b.sub : `${st[b.id].length} card${st[b.id].length === 1 ? "" : "s"}`)),
          h("div.in-cards", st[b.id].map((v, i) => card(v, b.id, i)), st[b.id].length ? null : h("span.in-empty", b.id === "off" ? "Nothing left out" : "Drop a card here")));
        r.addEventListener("click", e => {
          if (!picked || e.target.closest(".in-card")) return;
          flip(rowsEl, ".in-card", () => { move(picked, b.id); draw(); }, scale()); changed();
        });
        return r;
      }
      function never() {
        return h("div.in-row.never", h("div.in-rl", h("b", "Never used"), h("small", h("span.in-lk", { html: api.LOCK }), "Fairness rules")),
          h("div.in-cards", (q.never || []).map(n => {
            const el = h("button.in-card.locked", { type: "button", "aria-disabled": "true", title: n.why, "aria-label": `${n.label}. Locked: ${n.why}` },
              h("span.in-cl", h("b", n.label), h("small", n.why)), h("span.in-lk", { html: api.LOCK }));
            el.addEventListener("click", () => { shake(el); api.say(`“${n.label}” stays locked. ${n.why.replace(/[^.!?]$/, "$&.")}`); });
            return el;
          })));
      }
      function draw() {
        rowsEl.replaceChildren(...BUCKETS.map(row), never());
        reset.hidden = value() === api.rec;
        root.classList.toggle("dirty", !reset.hidden);
        go.textContent = `Use this sort · ${st.must.length} must, ${st.nice.length} nice`;
        go.disabled = !st.must.length;
      }

      // Pointer drag: the card leaves a placeholder, a ghost follows the pointer, and the others make room.
      function startDrag(e, el, v) {
        if (e.button !== 0) return;
        const s = scale(), x0 = e.clientX, y0 = e.clientY, rr = root.getBoundingClientRect(), cr = el.getBoundingClientRect();
        let ghost = null, last = "";
        const onMove = ev => {
          if (ev.pointerId !== e.pointerId || !root.isConnected) return;
          const dx = ev.clientX - x0, dy = ev.clientY - y0;
          if (!ghost) {
            if (Math.hypot(dx, dy) < 6) return;
            ghost = el.cloneNode(true); ghost.classList.add("in-ghost");
            Object.assign(ghost.style, { left: (cr.left - rr.left) / s + "px", top: (cr.top - rr.top) / s + "px", width: cr.width / s + "px" });
            root.append(ghost); el.classList.add("in-ph"); picked = null;
          }
          ghost.style.transform = `translate(${dx / s}px,${dy / s}px) rotate(-1.2deg)`;
          const target = $$(".in-row:not(.never)", rowsEl).find(r => { const b = r.getBoundingClientRect(); return ev.clientY >= b.top - 4 && ev.clientY <= b.bottom + 4; });
          if (!target) return;
          const box = $(".in-cards", target), sibs = $$(".in-card", box).filter(x => x !== el);
          const before = sibs.find(x => { const b = x.getBoundingClientRect(); return ev.clientY < b.top || (ev.clientY <= b.bottom && ev.clientX < b.left + b.width / 2); });
          const key = target.dataset.b + ":" + (before ? before.dataset.v : "end");
          if (key === last) return;
          last = key;
          flip(rowsEl, ".in-card:not(.in-ph)", () => { $(".in-empty", box)?.remove(); box.insertBefore(el, before || null); }, s);
          target.classList.add("in-over"); $$(".in-row.in-over", rowsEl).forEach(r => r !== target && r.classList.remove("in-over"));
        };
        const onUp = ev => {
          if (ev.pointerId !== e.pointerId) return;
          removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
          if (!ghost) return;
          // The click that may follow a drag must not select the card.
          dragged = true; setTimeout(() => { dragged = false; }, 0);
          const r = el.closest(".in-row"), to = r.dataset.b, at = $$(".in-card", $(".in-cards", r)).indexOf(el);
          ghost.remove();
          if (!root.isConnected) return;
          move(v, to, at); draw(); changed();
          const moved = $(`.in-card[data-v="${v}"]`, rowsEl);
          moved?.animate([{ transform: "scale(1.04)", boxShadow: "0 0 0 2px var(--a1)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" });
        };
        addEventListener("pointermove", onMove);
        addEventListener("pointerup", onUp);
        addEventListener("pointercancel", onUp);
      }

      // The kind's keys reach this closure through extra, which outlives one render.
      api.extra.ctl = {
        alive: () => root.isConnected,
        picked: () => picked,
        to(bid) { if (!picked) return false; flip(rowsEl, ".in-card", () => { move(picked, bid); draw(); }, scale()); changed(); $(`.in-card[data-v="${picked}"]`, rowsEl)?.focus({ preventScroll: true }); return true; },
        shift(d) {
          if (!picked) return false;
          const b = where(picked), list = st[b], i = list.indexOf(picked);
          if (d === "row") return false;
          if (b === "off") return true;
          const j = Math.max(0, Math.min(list.length - 1, i + d)); if (j === i) return true;
          flip(rowsEl, ".in-card", () => { list.splice(i, 1); list.splice(j, 0, picked); draw(); }, scale()); changed();
          $(`.in-card[data-v="${picked}"]`, rowsEl)?.focus({ preventScroll: true });
          return true;
        },
        step(d) { if (!picked) return false; const i = BUCKETS.findIndex(b => b.id === where(picked)), j = Math.max(0, Math.min(BUCKETS.length - 1, i + d)); return this.to(BUCKETS[j].id); },
        value,
      };
      draw();
      return root;
    },
    key(e, api) {
      const ctl = api.extra.ctl;
      if (!ctl || !ctl.alive()) return false;
      if (e.key === "Enter") { e.preventDefault(); if (!parse(ctl.value()).must.length) return true; api.answer(ctl.value(), "you"); return true; }
      if (!ctl.picked()) return false;
      const b = BUCKETS.find(x => x.key === e.key);
      if (b) { e.preventDefault(); return ctl.to(b.id); }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); return ctl.shift(e.key === "ArrowLeft" ? -1 : 1); }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); return ctl.step(e.key === "ArrowUp" ? -1 : 1); }
      return false;
    },
  });

  // ---------- pair: each row with the columns that may count for it ----------
  J.kind("pair", {
    render(q, api) {
      const rows = (typeof q.rows === "function" ? q.rows(api.answers) : q.rows) || [], cols = q.cols || [];
      const recP = parsePairs(api.rec), cur = parsePairs(api.sel ?? api.value ?? api.rec);
      const st = Object.fromEntries(rows.map(r => [r.v, new Set(cur[r.v] ?? recP[r.v] ?? [])]));
      const value = (o = st) => encPairs(Object.fromEntries(rows.map(r => [r.v, cols.map(c => c.v).filter(c => o[r.v].has(c))])), rows.map(r => r.v));
      const copy = () => Object.fromEntries(rows.map(r => [r.v, new Set(st[r.v])]));
      const count = () => rows.reduce((n, r) => n + st[r.v].size, 0);
      const grid = h("div.in-pair", { role: "grid", "aria-label": q.q, style: { "--n": cols.length } });
      const reset = h("button.in-reset", { type: "button", hidden: true, on: { click: () => { rows.forEach(r => (st[r.v] = new Set(recP[r.v] || []))); api.sel = null; api.value ? api.preview(api.rec) : api.clear(); draw(); } } }, "Back to my suggestion");
      const go = h("button.btn.primary.in-go", { type: "button", on: { click: () => api.answer(value(), "you") } });
      const root = h("div.in-sort.in-pairk", grid,
        h("div.in-sfoot", q.reason ? h("p.in-why", h("b", "Why these · "), q.reason) : h("span.sp"), reset, go));
      const rest = () => (api.sel != null && api.sel !== api.value ? api.preview(api.sel) : api.clear());
      const toggledCell = (r, c) => { const o = copy(); o[r].has(c) ? o[r].delete(c) : o[r].add(c); return o; };
      const toggledCol = c => { const o = copy(), all = rows.every(r => o[r.v].has(c)); rows.forEach(r => (all ? o[r.v].delete(c) : o[r.v].add(c))); return o; };
      function set(o) { rows.forEach(r => (st[r.v] = o[r.v])); api.sel = value(); api.sel === api.rec && !api.value ? api.clear() : api.preview(api.sel); draw(); }
      let quiet = false;
      function draw() {
        const keep = document.activeElement?.closest?.(".in-pc")?.dataset.k;
        quiet = true;
        grid.replaceChildren(
          h("div.in-pc0", h("span.in-hint", h("i.in-dot.on"), "counts as shown"), h("span.in-hint", h("i.in-dot"), "context only")),
          ...cols.map(c => {
            const on = rows.filter(r => st[r.v].has(c.v)).length;
            const b = h("button.in-pch", { type: "button", data: { c: c.v }, title: `${c.label}: ${c.sub || ""}. Click to switch the whole column.` }, h("b", c.label), h("span.in-cnt.num", on ? `counts for ${on}` : "never counts"));
            b.addEventListener("mouseenter", () => api.preview(value(toggledCol(c.v)))); b.addEventListener("mouseleave", rest);
            b.addEventListener("click", () => set(toggledCol(c.v)));
            return b;
          }),
          q.lockCol ? h("div.in-pch.lock", { title: q.lockCol.why }, h("b", h("span.in-lk", { html: api.LOCK }), q.lockCol.label), h("small", q.lockCol.short || q.lockCol.why)) : null,
          ...rows.flatMap(r => [
            h("div.in-prl", r.tag ? h("span.in-tag", { data: { b: r.b || "" } }, r.tag) : null, h("b", r.label)),
            ...cols.map(c => {
              const on = st[r.v].has(c.v), sug = (recP[r.v] || []).includes(c.v);
              const b = h("button.in-pc", { type: "button", role: "gridcell", "aria-pressed": String(on), "aria-label": `${r.label} · ${c.label}: ${on ? "counts" : "context only"}`, data: { k: r.v + ":" + c.v, mine: String(on !== sug) } }, h("i.in-dot", { class: on ? "on" : "" }));
              b.addEventListener("mouseenter", () => api.preview(value(toggledCell(r.v, c.v)))); b.addEventListener("mouseleave", rest);
              b.addEventListener("focus", () => { if (!quiet) api.preview(value(toggledCell(r.v, c.v))); }); b.addEventListener("blur", () => { if (!quiet) rest(); });
              b.addEventListener("click", () => set(toggledCell(r.v, c.v)));
              return b;
            }),
            q.lockCol ? h("div.in-pc.lock", { "aria-hidden": "true" }, h("i.in-x")) : null,
          ]));
        reset.hidden = value() === api.rec;
        go.textContent = `Use these ${count()} pairs`;
        if (keep) $(`.in-pc[data-k="${keep}"]`, grid)?.focus({ preventScroll: true });
        quiet = false;
      }
      api.extra.ctl = { alive: () => root.isConnected, value, grid, cols: cols.length + (q.lockCol ? 1 : 0) };
      draw();
      return root;
    },
    key(e, api) {
      const ctl = api.extra.ctl;
      if (!ctl || !ctl.alive()) return false;
      if (e.key === "Enter") { e.preventDefault(); api.answer(ctl.value(), "you"); return true; }
      const at = document.activeElement?.closest?.(".in-pc");
      const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -(ctl.cols - 1), ArrowDown: ctl.cols - 1 };
      if (at && e.key in moves) {
        const cells = $$("button.in-pc", ctl.grid), i = cells.indexOf(at), j = i + moves[e.key];
        if (cells[j]) { e.preventDefault(); cells[j].focus(); }
        return true;
      }
      return false;
    },
  });

  // ---------- matrix: the blueprint as criteria × evidence ----------
  // The model adds m.matrix = { rows: [{ v, short, b: must|nice, n }], off: [short], cols: [{ v, short }], pairs, guess, lockCol, never }.
  J.archetype("matrix", {
    render(api) {
      const { host, t, m, pm, h, ICON } = api;
      if (!host._mx) {
        const src = h("div.in-mxc"), grid = h("div.in-mxg"), small = h("div.in-mxsr"), out = h("div.in-mxc");
        host._mx = { src, grid, small, out };
        // The strip above the blueprint fills after the first drawing, so the matrix refits when its room changes.
        new ResizeObserver(() => { const m = $(".in-mxt:not(.jr-gone) .in-mxm", grid); if (m?.isConnected) fitMatrix(m); }).observe(grid);
        host.append(h("div.in-mx", h("div.in-mxl", h("span.in-mxh", "Reads"), src), grid, small, h("div.in-mxl", h("span.in-mxh", "You get"), out)));
      }
      const { src, grid, small, out } = host._mx;
      const big = x => (x.w || 2) >= 6;
      api.keyed(src, api.sources, x => h("div.in-mxs", { title: x.sub ? `${x.label} · ${x.sub}` : x.label }, h("i", ICON.src[x.kind] || "◎"), h("span", x.label)),
        x => [x.label, x.sub, x.kind].join("|"), { base: m.sources });
      const sig = x => [x.label, x.sub, x.glyph, x.w, x.gate, x.guess].join("|");
      api.keyed(grid, api.tiles.filter(big), x => h("div.jr-tile.in-mxt", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { panel: x.panel || x.id, guess: String(!!x.guess) } },
        h("div.jr-th", h("b", x.label), h("span.in-mxsub", x.sub || "")), h("div.in-mxm")), sig);
      api.keyed(small, api.tiles.filter(x => !big(x)), x => h("div.jr-tile.in-mxsm", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { panel: x.panel || x.id, guess: String(!!x.guess) } },
        h("div.jr-gl", { html: api.glyph(x.guess ? "question" : x.glyph) }), h("b", x.label), x.gate ? h("span.in-lk", { html: api.LOCK }) : null), sig);
      api.keyed(out, api.outputs, x => h("div.in-mxo", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { gate: String(!!x.gate) } }, h("span", x.label), x.gate ? h("span.in-lk", { html: api.LOCK }) : null),
        x => [x.label, x.sub, x.gate].join("|"), { base: m.outputs });
      const tile = $('.in-mxt:not(.jr-gone) .in-mxm', grid);
      if (tile && t.matrix) drawMatrix(tile, t.matrix, pm ? m.matrix : null, api.from?.matrix, api.LOCK);
    },
  });
  // Marks use data-d, not data-pv: journey.css draws a "+" on every [data-pv=add].
  function drawMatrix(box, x, base, was, LOCK) {
    const key = r => r.b + r.n;
    const old = base ? new Map(base.rows.map(r => [r.v, r])) : null, prev = was ? new Map(was.rows.map(r => [r.v, r])) : null;
    const rows = [...x.rows, ...(base ? base.rows.filter(r => !x.rows.some(y => y.v === r.v)).map(r => ({ ...r, del: true })) : [])];
    const on = (mx, r, c) => !!mx?.pairs && (mx.pairs[r] || []).includes(c);
    const grid = h("div.in-mxgrid", { style: { "--n": x.cols.length }, data: { guess: String(!!x.guess) } },
      h("span"), h("span"), ...x.cols.map(c => h("span.in-mxch", c.short)), h("span.in-mxch.lk", { html: LOCK, title: x.lockCol || "" }),
      ...rows.flatMap(r => {
        const o = old?.get(r.v), st = r.del ? "del" : base && !o ? "add" : o && key(o) !== key(r) ? "chg" : "";
        const fresh = !base && prev && (!prev.get(r.v) || key(prev.get(r.v)) !== key(r));
        return [
          h("span.in-mxn", { data: { b: r.b, d: st } }, r.b === "must" ? String(r.n) : "+"),
          h("span.in-mxr", { data: { b: r.b, d: st }, class: fresh ? "in-fresh" : "" }, r.short),
          ...x.cols.map(c => {
            const now = on(x, r.v, c.v), then = base ? on(base, r.v, c.v) : now, before = was ? on(was, r.v, c.v) : now;
            const s = r.del ? (then ? "del" : "") : base && now !== then ? (now ? "add" : "del") : "";
            return h("i.in-mxd", { class: (now || s === "del" ? "on" : "") + (!base && now && !before ? " in-fresh" : ""), data: { d: s } });
          }),
          h("i.in-mxd.x"),
        ];
      }));
    const foot = x.off.length || x.never ? h("div.in-mxf", x.off.length ? [h("span", "Not used"), h("em", x.off.join(", "))] : null, x.never ? h("span.lk", { title: x.lockCol || "" }, h("span", { html: LOCK }), x.never) : null) : null;
    box.replaceChildren(grid, foot);
    fitMatrix(box);
  }
  // Rows share what the tile has left, between 15 and 21 px each. Where even 15 px rows would push the line under
  // them out of the tile (the sources above wrap to a second row), the rows close up to 13 px with a 2 px gap.
  function fitMatrix(box) {
    const grid = $(".in-mxgrid", box), foot = $(".in-mxf", box); if (!grid) return;
    const n = Math.max(1, (grid.children.length - 2) / (grid.style.getPropertyValue("--n") * 1 + 3) - 1);
    const left = box.clientHeight - (foot ? foot.offsetHeight + 5 : 0);
    const rh = Math.floor((left - 19) / n) - 3, tight = rh < 15;
    grid.dataset.tight = String(tight);
    grid.style.setProperty("--rh", (tight ? Math.max(13, Math.min(15, Math.floor((left - 16) / n) - 2)) : Math.min(21, rh)) + "px");
  }

  // ---------- engine guard ----------
  // journey.js hands `toggled` to a custom kind's api but declares it after the first card is drawn, so a custom
  // kind that is drawn first throws (ReferenceError) and the build-up stops. Until journey.js declares it earlier,
  // such a question starts as Athena's suggestion in one statement (the engine's assume card) and opens as the
  // board as soon as the engine is ready. Once journey.js is fixed, SAFE is true and none of this runs.
  const SAFE = (() => { const s = String(J.build), t = s.indexOf("toggled ="), r = s.indexOf("render({ first: true })"); return t < 0 || (r >= 0 && t < r); })();
  function guard(q) {
    if (SAFE) return q;
    const k = q.kind;
    let watching = false;
    Object.defineProperty(q, "kind", { configurable: true, enumerable: true, get() {
      if (L.S.onKey) return k;
      if (!watching) { watching = true; openWhenReady(q, () => { watching = false; }); }
      return "assume";
    } });
    return q;
  }
  function openWhenReady(q, done) {
    const t0 = Date.now();
    const tick = () => {
      const card = $(".jr-qcard"), mine = card && !card.classList.contains("jr-ready") && $("h3", card)?.textContent === q.q;
      if (!mine || Date.now() - t0 > 15000) return done();
      if (L.S.onKey && card.dataset.kind === "assume") { $$(".jr-assume .jr-yn .btn", card)[1]?.click(); return done(); }
      setTimeout(tick, 120);
    };
    setTimeout(tick, 60);
  }

  return { parse, enc, parsePairs, encPairs, guard };
})();
