"use strict";
// Lumen · Vinohrady: what should we ask for the flat? Layered like every Lumen scene:
// L0 shows one figure or graphic and one line per panel; opening a panel (L1) adds its detail column;
// a listing, an adjustment or a portal opens as a record (L2). The flat, the price stop, the portals,
// the papers and the visibility switches come from the build-up answers (the suggestion where skipped).
(() => {
  const H = W.home, { h, svg, fmt, $, $$ } = K;
  const NEED = [-715, -495, 1400, 885];   // map metres every view keeps: the listings, places and both rings
  const PORT = Object.fromEntries(H.portals.map(p => [p.id, p]));
  let ex, est, all, over, layout, stopV, list, listTouched, room, lang, wipe, portalsOn, sigShown, penb, tidy, exact, phone, watchers = [];
  const mk = v => fmt.mkc(v);
  const kRate = r => Math.round(r / 1000) + "k";
  const ORD = n => n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th");
  const signed = v => (v >= 0 ? "+" : "−") + fmt.int(Math.round(Math.abs(v) / 1000)) + "k";
  const subj = () => est.subject;
  const focusedOn = (c, id) => !!c.focused && c.focused === c.panel(id);
  const watch = (el, fn) => { const ro = new ResizeObserver(() => requestAnimationFrame(fn)); ro.observe(el); watchers.push(ro); };
  const tone = p => (p < .5 ? "bad" : p < .8 ? "warn" : "good");

  // ---------- answers from the build-up ----------
  function readAnswers(c) {
    const spec = c.flow("home"), a = spec ? J.filled(spec.build, c.jr.answers) : {};
    const s = spec?.state ? spec.state(a) : { over: {}, layout: "3+kk", price: "balanced", portals: ["sreality", "bezrealitky"], missing: ["penb"] };
    const x = c.jr.extra?.reach || {};
    over = s.over; layout = s.layout; stopV = s.price;
    portalsOn = Object.fromEntries(H.portals.map(p => [p.id, s.portals.includes(p.id)]));
    penb = s.missing.includes("penb") ? "missing" : "have";
    tidy = x.tidy ?? true; exact = !!x.exact; phone = !!x.phone;
  }
  const stopsNow = () => H.stops(est);
  const listFor = () => stopsNow().find(s => s.v === stopV)?.list ?? est.list;
  const COND_EN = { Renovated: "renovated in 2022", Good: "in good condition", Original: "in original condition" };
  const COND_CS = { Renovated: "po rekonstrukci v roce 2022", Good: "v dobrém stavu", Original: "v původním stavu" };
  const BEDS = { "2+kk": "one-bedroom", "3+kk": "two-bedroom", "3+1": "two-bedroom", "4+kk": "three-bedroom" };
  function copyOf(l) {
    const s = subj();
    if (l === "cs") return `Světlý byt ${layout} o ploše ${s.area} m² ${[1, 5, 6].includes(s.floor) ? "v" : "ve"} ${s.floor}. patře domu ${s.lift ? "s výtahem" : "bez výtahu"}, ${COND_CS[s.condition] || COND_CS.Good}. Vysoké stropy a dubové parkety${s.balcony ? `, balkon ${s.balcony} m² do klidné ulice` : ""}. Kuchyň s jídelním koutem, měsíční zálohy 4 350 Kč.${tidy ? " Fotografie byly digitálně upraveny: odstraněny osobní věci." : ""}`;
    return `A bright ${s.area} m² ${BEDS[layout] || ""} flat (${layout}) on the ${ORD(s.floor)} floor${s.lift ? " with a lift" : ", no lift"}, ${COND_EN[s.condition] || COND_EN.Good}. High ceilings and oak parquet${s.balcony ? `, with a ${s.balcony} m² balcony over a quiet street` : ""}. Kitchen with a dining area; monthly charges 4,350 Kč.${tidy ? " Photos digitally decluttered: personal items removed." : ""}`;
  }
  const flatWords = () => { const s = subj(); return `${s.area} m² on the ${ORD(s.floor)} floor ${s.lift ? "with" : "without"} a lift${s.balcony ? `, a ${s.balcony} m² balcony` : ""}, ${(COND_EN[s.condition] || "").replace(" in 2022", "")}`; };
  const onPortals = () => H.portals.filter(p => portalsOn[p.id]);

  // ---------- map: L0 the listings around the flat ----------
  function map(c) {
    const body = c.body("map"), g = typeof geography === "object" ? geography : null;
    const s = svg("svg", { class: "hm-osm", "aria-label": "Vinohrady, Prague. North up. Fictional listings on OpenStreetMap geometry." });
    if (g) s.append(svg("path", { class: "hm-park", d: g.park }), svg("path", { class: "hm-bld", d: g.building }), svg("path", { class: "hm-road", d: g.road }), svg("path", { class: "hm-ave", d: g.avenue }));
    for (const r of [250, 500]) s.append(svg("circle", { class: "hm-ring", r }), svg("text", { class: "hm-ringl", x: r * .7071 + 8, y: -r * .7071 - 8 }, r + " m"));
    const pins = h("div.hm-pins");
    for (const p of H.places) pins.append(h("span.hm-place", { class: (p.street ? "hm-street" : "") + (p.anchor === "start" ? " hm-start" : ""), data: { x: p.x, y: p.y } }, p.label));
    for (const cp of H.comps) {
      const pin = h("button.hm-pin", { type: "button", data: { id: cp.id, x: cp.x, y: cp.y, ref: cp.name + " listing" }, "aria-label": `${cp.name}: open its record` },
        h("i.hm-halo"), h("i.hm-dot"), h("span.hm-lab.num", kRate(cp.rate)));
      pin.addEventListener("click", () => openComp(c, cp.id));
      pin.addEventListener("mouseenter", () => hoverPin(c, cp.id, true));
      pin.addEventListener("mouseleave", () => hoverPin(c, cp.id, false));
      pins.append(pin);
    }
    pins.append(h("div.hm-subj", { data: { x: 0, y: 0, ref: "Your flat" } }, h("i"), h("i"), h("b"), h("span", "Your flat")));
    const box = h("div.hm-hmap", s, pins, h("span.hm-osmc", "© OpenStreetMap contributors"));
    body.append(box, h("p.hm-line", h("b.hm-mcount"), h("span.hm-mhint", " · click one for its record")));
    watch(box, () => fitMap(c));
  }
  // The view keeps NEED in sight and grows along the box's longer side, so the map fills any panel shape.
  function fitMap(c) {
    const box = $(".hm-hmap", c.panel("map")); if (!box) return;
    const w = box.clientWidth, ht = box.clientHeight; if (w < 20 || ht < 20) return;
    const a = w / ht, [x0, y0, nw, nh] = NEED;
    const vb = a > nw / nh ? [x0 + nw / 2 - nh * a / 2, y0, nh * a, nh] : [x0, y0 + nh / 2 - nw / a / 2, nw, nw / a];
    const sv = $(".hm-osm", box), u = vb[2] / w;
    sv.setAttribute("viewBox", vb.join(" "));
    $$(".hm-ringl", sv).forEach(t => (t.style.fontSize = (13.5 * u).toFixed(1) + "px"));
    for (const el of $$("[data-x]", box)) {
      const l = ((+el.dataset.x - vb[0]) / vb[2]) * 100;
      el.style.left = l + "%"; el.style.top = ((+el.dataset.y - vb[1]) / vb[3]) * 100 + "%";
      el.classList.toggle("hm-flip", el.classList.contains("hm-pin") && (100 - l) / 100 * w < 72);   // label to the left near the edge
    }
  }
  function paintPins(c) {
    const rows = Object.fromEntries(est.rows.map(r => [r.id, r]));
    const maxShare = Math.max(...est.rows.map(r => r.share), .01);
    for (const pin of $$(".hm-pin", c.panel("map"))) {
      const r = rows[pin.dataset.id];
      pin.classList.toggle("hm-out", ex.has(pin.dataset.id));
      pin.style.setProperty("--w", r ? (r.share / maxShare).toFixed(3) : 0);
    }
    $(".hm-mcount", c.panel("map")).textContent = ex.size ? `${est.included} of ${H.comps.length} asking prices counted` : `${H.comps.length} asking prices within 700 m`;
  }
  function hoverPin(c, id, on) {
    $(`.hm-rdot[data-id="${id}"]`, c.panel("estimate"))?.classList.toggle("hm-hi", on);
    $(`.hm-pin[data-id="${id}"]`, c.panel("map"))?.classList.toggle("hm-hi", on);
  }

  // L1: every listing by weight, and how the weighting works.
  function mapMore(c) {
    const rows = Object.fromEntries(est.rows.map(r => [r.id, r]));
    const order = [...H.comps].sort((a, b) => (rows[b.id]?.share ?? -1) - (rows[a.id]?.share ?? -1));
    return [
      h("p.lead", `${H.comps.length} similar flats are listed within 700 m. Each one is scaled to your flat; closer, more alike and fresher listings count more.`),
      h("section", h("h5", "By weight"), h("div.rows", order.map(cp => h("button.row", { type: "button", class: ex.has(cp.id) ? "hm-rowout" : "", on: { click: () => openComp(c, cp.id), mouseenter: () => hoverPin(c, cp.id, true), mouseleave: () => hoverPin(c, cp.id, false) } },
        h("span", h("b", cp.name), h("small", `${fmt.int(cp.rate)} Kč/m² · ${ORD(cp.floor)} floor${cp.lift ? ", lift" : ", no lift"} · ${cp.days} days`)),
        h("span.num.hm-share", rows[cp.id] ? fmt.pct(rows[cp.id].share) : "left out"))))),
      h("section", h("h5", "How I weigh them"), h("ul.dots",
        h("li", "Distance: the weight halves about every 290 m."),
        h("li", "Size: it halves for every 7 m² of difference from yours."),
        h("li", "Freshness: it halves after about a month listed; a listing that sits is likely overpriced."))),
      ex.size ? h("button.btn", { type: "button", on: { click: () => resetAll(c) } }, "Count all twelve again") : null,
      h("p.from", "12 fictional listings · portal data simulated · map © OpenStreetMap contributors"),
    ].filter(Boolean);
  }
  // L2: one listing, adjusted to the flat, with the switch that leaves it out.
  function compRecord(c, id) {
    const cp = H.byId[id], r = all.rows.find(x => x.id === id), cur = est.rows.find(x => x.id === id), s = subj();
    const pad = (k, v) => k.padEnd(15) + v;
    const x = f => "× " + f.toFixed(3);
    const tg = h("i.toggle", { "aria-checked": String(!ex.has(id)) });
    return h("div.hm-rec",
      h("div.stats", h("div.stat", h("small", "Asking"), h("b.num", mk(cp.area * cp.rate))), h("div.stat", h("small", "Per m²"), h("b.num", kRate(cp.rate))), h("div.stat", h("small", "Weight"), h("b.num", cur ? fmt.pct(cur.share) : "out"))),
      h("p", `${cp.area} m², ${ORD(cp.floor)} floor ${cp.lift ? "with" : "without"} a lift, ${cp.balcony ? cp.balcony + " m² balcony" : "no balcony"}, ${cp.condition.toLowerCase()}. ${fmt.int(r.distance)} m from your building, listed ${cp.days} days.`),
      h("h5", "Adjusted to your flat"),
      h("pre.record", [
        pad("Asking", `${fmt.int(cp.rate)} Kč/m²`),
        pad("Size", `${x(r.adj.size)}   ${cp.area} → ${s.area} m²`),
        pad("Floor & lift", `${x(r.adj.floor)}   ${ORD(cp.floor)}${cp.lift ? ", lift" : ", no lift"} → ${ORD(s.floor)}${s.lift ? ", lift" : ", no lift"}`),
        pad("Balcony", `${x(r.adj.balcony)}   ${cp.balcony} → ${s.balcony} m²`),
        pad("Condition", `${x(r.adj.condition)}   ${cp.condition.toLowerCase()} → ${String(s.condition).toLowerCase()}`),
        pad("For your flat", `${fmt.int(r.adjRate)} Kč/m² × ${s.area} m² = ${mk(r.adjRate * s.area)}`),
      ].join("\n")),
      h("button.hm-tgrow", { type: "button", role: "switch", "aria-checked": String(!ex.has(id)), on: { click: () => toggle(c, id) } }, tg, h("span", h("b", "Count this listing"), h("small", ex.has(id) ? "Left out of the estimate" : "Part of the estimate"))),
      h("p.from", "Fictional listing · asking price as published, simulated"));
  }
  function openComp(c, id) {
    const at = focusedOn(c, "estimate") ? null : c.panel("map");
    c.drill(H.byId[id].name, compRecord(c, id), at ? { from: at } : {});
    $$(".hm-pin", c.panel("map")).forEach(p => p.classList.toggle("hm-sel", p.dataset.id === id));
  }

  // ---------- estimate: L0 the figure and its range ----------
  function estimatePanel(c) {
    const body = c.body("estimate");
    body.append(
      h("div.hm-e0",
        h("span.hm-k", "Fair asking price"),
        h("div.hm-ev.num", { data: { ref: "Fair asking price" } }, "—"),
        h("div.hm-range", { data: { ref: "Price range" } }, h("div.hm-rtrack", h("i.hm-rband"), h("i.hm-rmark")), h("div.hm-rdots"), h("div.hm-rlab.num", h("span.hm-rlo"), h("span.hm-rmid", "80% range"), h("span.hm-rhi")))),
      h("p.hm-line.hm-eline"),
      h("div.hm-wf", h("div.hm-wfh", h("h5", "From the plain median to your flat"), h("span.hm-wfnote")), h("div.hm-wfbox")));
    watch($(".hm-wfbox", body), () => focusedOn(c, "estimate") && paintWaterfall(c));
  }
  function paintEstimate(c, anim = true) {
    const p = c.panel("estimate"); if (!p) return;
    const A = subj().area;
    K.count($(".hm-ev", p), est.ask, v => mk(v), anim ? 800 : 0);
    const vals = est.rows.map(r => r.adjRate * A);
    const lo = Math.min(est.p10, ...vals) - 120000, hi = Math.max(est.p90, ...vals) + 120000;
    const X = v => ((v - lo) / (hi - lo)) * 100 + "%";
    const band = $(".hm-rband", p); band.style.left = X(est.p10); band.style.width = `calc(${X(est.p90)} - ${X(est.p10)})`;
    $(".hm-rmark", p).style.left = X(est.ask);
    const maxS = Math.max(...est.rows.map(r => r.share));
    const dots = $(".hm-rdots", p), wait = new Set($$(".hm-rdot.hm-wait", dots).map(d => d.dataset.id));
    dots.replaceChildren(...est.rows.map(r => h("i.hm-rdot", { class: wait.has(r.id) ? "hm-wait" : "", data: { id: r.id }, title: `${r.name}: about ${mk(r.adjRate * A)} for your flat`, style: { left: X(r.adjRate * A), "--s": (.45 + .55 * r.share / maxS).toFixed(2) } })));
    $(".hm-rlo", p).textContent = (est.p10 / 1e6).toFixed(2) + " M";
    $(".hm-rhi", p).textContent = (est.p90 / 1e6).toFixed(2) + " M";
    $(".hm-eline", p).replaceChildren("Likely sale ", h("b.num", "≈ " + mk(est.sale)), `, ${(H.sales.discount * 100).toFixed(1)}% under asking`);
  }
  // L1 only: the waterfall from the plain median to the flat, sized to the box (1 unit = 1 px).
  function paintWaterfall(c) {
    const box = $(".hm-wfbox", c.panel("estimate")); if (!box) return;
    const W0 = box.clientWidth, H0 = box.clientHeight; if (W0 < 80 || H0 < 80) return;
    const A = subj().area, top = 28, bot = 44;
    const cols = [{ id: "naive", label: "Plain median", val: est.naive, abs: true }, ...est.steps.map(s => ({ id: s.id, label: s.label, delta: s.delta * A })), { id: "result", label: "Your flat", val: est.ask, abs: true }];
    let run = est.naive; const tops = [];
    for (const col of cols) { if (col.abs) { tops.push([col.val, col.val]); run = col.val; } else { tops.push([run, run + col.delta]); run += col.delta; } }
    const flat = tops.flat(), lo = Math.floor((Math.min(...flat) - 250000) / 100000) * 100000, hi = Math.ceil((Math.max(...flat) + 60000) / 100000) * 100000;
    const n = cols.length, cw = W0 / n, bw = Math.min(64, cw * .56), base = H0 - bot;
    const y = v => top + (1 - (v - lo) / (hi - lo)) * (base - top);
    const s = svg("svg", { viewBox: `0 0 ${W0} ${H0}`, class: "hm-wfs" });
    for (let v = Math.ceil(lo / 250000) * 250000; v <= hi; v += 250000) s.append(svg("line", { class: "hm-wg", x1: 0, x2: W0, y1: y(v), y2: y(v) }));
    cols.forEach((col, i) => {
      const x = i * cw + (cw - bw) / 2, [a, b] = tops[i];
      const y1 = col.abs ? y(a) : y(Math.max(a, b)), y2 = col.abs ? base : y(Math.min(a, b));
      const g = svg("g", { class: "hm-wcol " + (col.abs ? "hm-abs hm-" + col.id : col.delta >= 0 ? "hm-up" : "hm-down"), "data-step": col.id, tabindex: col.abs ? null : 0, role: col.abs ? null : "button" });
      g.append(svg("rect", { class: "hm-wbar", x, y: y1, width: bw, height: Math.max(2, y2 - y1), rx: 4 }));
      if (i < n - 1) { const nx = (i + 1) * cw + (cw - bw) / 2, ly = col.abs ? y(a) : y(b); g.append(svg("line", { class: "hm-wcon", x1: x + bw, x2: nx, y1: ly, y2: ly })); }
      g.append(svg("text", { class: "hm-wv", x: x + bw / 2, y: y1 - 8, "text-anchor": "middle" }, col.abs ? (col.val / 1e6).toFixed(2) + " M" : signed(col.delta)));
      const words = col.label.split(" "), cut = words.length > 1 ? Math.ceil(words.length / 2) : 1;
      g.append(svg("text", { class: "hm-wl", x: x + bw / 2, y: base + 18, "text-anchor": "middle" }, words.slice(0, cut).join(" ")), svg("text", { class: "hm-wl", x: x + bw / 2, y: base + 35, "text-anchor": "middle" }, words.slice(cut).join(" ")));
      if (!col.abs) {
        const open = () => c.drill(col.label, stepRecord(c, col.id));
        g.addEventListener("click", open);
        g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
      }
      s.append(g);
    });
    box.replaceChildren(s);
    $(".hm-wfnote", c.panel("estimate")).textContent = `${est.included} fictional listings × ${A} m² · axis from ${(lo / 1e6).toFixed(2)} M · click a step`;
  }
  function estimateMore(c) {
    const A = subj().area, top = [...est.rows].sort((a, b) => b.share - a.share).slice(0, 3);
    return [
      h("p.lead", `I start from the plain median of ${est.included} asking prices, then adjust each listing to your flat: ${flatWords()}.`),
      h("section", h("h5", "Step by step"), h("div.rows", est.steps.map(s => h("button.row", { type: "button", on: { click: () => c.drill(s.label, stepRecord(c, s.id)) } },
        h("span", h("b", s.label), h("small", s.why)), h("span.num", { class: s.delta >= 0 ? "hm-up" : "hm-down" }, signed(s.delta * A)))))),
      h("section", h("h5", "Asking is not selling"),
        h("p", `Flats here sold a median ${(H.sales.discount * 100).toFixed(1)}% below their last asking price, so a fair ask of ${mk(est.ask)} likely ends near ${mk(est.sale)}.`),
        h("p.from", `${H.sales.count} sales in ${H.sales.year} · simulated`)),
      h("section", h("h5", "Counts most"), h("div.rows", top.map(r => h("button.row", { type: "button", on: { click: () => openComp(c, r.id) } }, h("span", h("b", r.name), h("small", `${fmt.int(r.distance)} m away · listed ${r.days} days`)), h("span.num", fmt.pct(r.share)))))),
    ];
  }
  // L2: one adjustment and the listings that drive it.
  function stepRecord(c, id) {
    const s = est.steps.find(x => x.id === id), A = subj().area, me = subj();
    const ids = est.drivers[id] || [], rows = ids.map(i => est.rows.find(r => r.id === i)).filter(Boolean);
    const why = { weight: r => `${fmt.int(r.distance)} m · ${r.days} days`, size: r => `${r.area} m²`, floor: r => `${ORD(r.floor)} floor${r.lift ? ", lift" : ", no lift"}`, balcony: r => (r.balcony ? r.balcony + " m² balcony" : "no balcony"), condition: r => r.condition.toLowerCase() }[id];
    return h("div.hm-rec",
      h("div.stats", h("div.stat", h("small", "For your flat"), h("b.num", { class: s.delta >= 0 ? "good" : "bad" }, signed(s.delta * A) + " Kč")), h("div.stat", h("small", "Per m²"), h("b.num", (s.delta >= 0 ? "+" : "−") + fmt.int(Math.abs(s.delta)) + " Kč"))),
      h("p", s.why),
      h("h5", "Listings that move it most"),
      h("div.rows", rows.map(r => h("button.row", { type: "button", on: { click: () => openComp(c, r.id) } }, h("span", h("b", r.name), h("small", why ? why(r) : "")), h("span.num", id === "weight" ? fmt.pct(r.share) : "× " + (r.adj[id] ?? 1).toFixed(3))))),
      h("p.from", `Your flat: ${me.area} m², ${ORD(me.floor)} floor${me.lift ? " with a lift" : ""} · rules fitted on simulated sales`));
  }

  // ---------- strategy: L0 the curve and the chosen point ----------
  function strategyPanel(c) {
    const body = c.body("strategy");
    const minus = h("button.hm-step", { type: "button", "aria-label": "Lower by 50,000 Kč", on: { click: () => setList(c, list - 50000, { touched: true }) } }, "−");
    const plus = h("button.hm-step", { type: "button", "aria-label": "Raise by 50,000 Kč", on: { click: () => setList(c, list + 50000, { touched: true }) } }, "+");
    const chart = h("div.hm-sch", { data: { ref: "Price versus time" } });
    body.append(
      h("div.hm-lrow", h("span.hm-k", "List at"), minus, h("b.hm-lv.num", "—"), plus, h("span.hm-prem.num")),
      chart,
      h("p.hm-line.hm-sline"),
      h("div.hm-slegend", h("span", h("i.hm-sl1"), "Chance of a sale within 60 days"), h("span", h("i.hm-sl2"), "Days on the market (0–90)")));
    let drag = false;
    const pick = e => {
      const sv = $("svg", chart); if (!sv) return;
      const pt = sv.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const lx = pt.matrixTransform(sv.getScreenCTM().inverse()).x, g = chart._g; if (!g) return;
      setList(c, Math.round((g.a + ((lx - g.l) / (g.w - g.l - g.r)) * (g.b - g.a)) / 10000) * 10000, { touched: true, quiet: true });
    };
    chart.addEventListener("pointerdown", e => { drag = true; chart.setPointerCapture(e.pointerId); pick(e); });
    chart.addEventListener("pointermove", e => drag && pick(e));
    chart.addEventListener("pointerup", () => { if (drag) narrateList(c); drag = false; });
    watch(chart, () => paintStrategy(c));
  }
  const range = () => [est.ask * .93, est.ask * 1.1];
  function paintStrategy(c) {
    const p = c.panel("strategy"); if (!p) return;
    const chart = $(".hm-sch", p), W0 = chart.clientWidth, H0 = chart.clientHeight;
    const big = focusedOn(c, "strategy"), s = H.strategy(list, est);
    if (W0 > 60 && H0 > 50) {
      const [a, b] = range(), g = { a, b, w: W0, l: 4, r: 46, t: 14, bt: big ? 26 : 6 };
      chart._g = g;
      const pts = H.curve(est, a, b, 80);
      const X = v => g.l + ((v - a) / (b - a)) * (W0 - g.l - g.r), Y = q => g.t + (1 - q) * (H0 - g.t - g.bt), Yd = d => g.t + (1 - Math.min(d, 90) / 90) * (H0 - g.t - g.bt);
      const sv = svg("svg", { viewBox: `0 0 ${W0} ${H0}`, class: "hm-scs" });
      const slowAt = pts.find(q => q.p60 < .5);
      if (slowAt) sv.append(svg("rect", { class: "hm-slow", x: X(slowAt.list), y: g.t, width: W0 - g.r - X(slowAt.list), height: H0 - g.t - g.bt }), svg("text", { class: "hm-slowl", x: W0 - g.r - 6, y: g.t + 17, "text-anchor": "end" }, "Slow"));
      for (const q of [0, .5, 1]) sv.append(svg("line", { class: "hm-sg", x1: g.l, x2: W0 - g.r, y1: Y(q), y2: Y(q) }), svg("text", { class: "hm-sgl", x: W0 - g.r + 6, y: Y(q) + 5 }, Math.round(q * 100) + "%"));
      if (big) sv.append(svg("path", { class: "hm-pdom", d: "M" + pts.map(q => `${X(q.list).toFixed(1)},${Yd(q.dom).toFixed(1)}`).join("L") }));
      const line = "M" + pts.map(q => `${X(q.list).toFixed(1)},${Y(q.p60).toFixed(1)}`).join("L");
      sv.append(svg("path", { class: "hm-p60a", d: line + `L${X(b)},${Y(0)}L${X(a)},${Y(0)}Z` }), svg("path", { class: "hm-p60", d: line }));
      if (big) {
        const fx = X(est.ask);
        sv.append(svg("line", { class: "hm-fair", x1: fx, x2: fx, y1: g.t, y2: H0 - g.bt }), svg("text", { class: "hm-fairl", x: fx - 6, y: Y(.08), "text-anchor": "end" }, "fair ask"));
        for (let v = Math.ceil(a / 250000) * 250000; v <= b; v += 250000) sv.append(svg("text", { class: "hm-sxl", x: X(v), y: H0 - 4, "text-anchor": "middle" }, (v / 1e6).toFixed(2) + " M"));
      }
      for (const st of stopsNow()) sv.append(svg("circle", { class: "hm-stopd" + (st.v === stopV && !listTouched ? " on" : ""), cx: X(st.list), cy: Y(st.st.p60), r: big ? 5 : 3.5 }));
      const hx = X(list);
      sv.append(svg("line", { class: "hm-hl", x1: hx, x2: hx, y1: g.t - 4, y2: H0 - g.bt }), svg("circle", { class: "hm-hd", cx: hx, cy: Y(s.p60), r: 6 }));
      if (big) sv.append(svg("circle", { class: "hm-hdd", cx: hx, cy: Yd(s.dom), r: 4 }));
      chart.replaceChildren(sv);
    }
    $(".hm-lv", p).textContent = mk(list);
    const pr = $(".hm-prem", p);
    pr.textContent = (s.premium >= 0 ? "+" : "−") + Math.abs(s.premium * 100).toFixed(1) + "% vs fair · ≈ " + Math.round(s.dom) + " days";
    pr.className = "hm-prem num " + tone(s.p60);
    $(".hm-sline", p).replaceChildren("List at ", h("b.num", mk(list)), " · ", h("b.num", { class: tone(s.p60) }, fmt.pct(s.p60)), " sell within 60 days");
  }
  function setList(c, v, { touched = false, quiet = false } = {}) {
    const [a, b] = range();
    list = Math.max(Math.round(a / 10000) * 10000, Math.min(Math.round(b / 10000) * 10000, v));
    if (touched) listTouched = true;
    paintStrategy(c); paintSign(c);
    if (focusedOn(c, "strategy")) refreshMore(c);
    if (!quiet && touched) narrateList(c);
  }
  function narrateList(c) {
    const s = H.strategy(list, est);
    c.say(`At ${mk(list)}, expect about ${Math.round(s.dom)} days on the market and a ${fmt.pct(s.p60)} chance of selling within 60 days. Likely sale ${mk(s.sale)}.`);
  }
  function strategyMore(c) {
    return [
      h("p.lead", "Asking more costs time. Pick one of five prices, or drag along the curve."),
      h("section", h("h5", "Five list prices"), h("div.rows", stopsNow().map(st => h("button.row.hm-stop", { type: "button", "aria-pressed": String(list === st.list), on: { click: () => { stopV = st.v; listTouched = false; setList(c, st.list); narrateList(c); } } },
        h("span", h("b", `${st.short} · ${mk(st.list)}`), h("small", `≈ ${Math.round(st.st.dom)} days · ${fmt.pct(st.st.p60)} within 60 days`)), h("span.num", { title: "Likely sale, est." }, "≈ " + (st.st.sale / 1e6).toFixed(2) + " M"))))),
      h("section", h("h5", "How I model it"), h("ul.dots",
        h("li", "Each 1% above the fair asking price adds about 12% to the expected days on the market."),
        h("li", "Above about 5% over fair, fewer than half the flats sell within 60 days."),
        h("li", `Buyers negotiate about ${(H.sales.discount * 100).toFixed(1)}% off, plus half of any premium you ask.`))),
      h("p.from", `Days on the market of ${H.sales.count} sales · simulated · every figure est.`),
    ];
  }

  // ---------- photos: L0 the wipe ----------
  function photosPanel(c) {
    const body = c.body("photos");
    const tabs = h("div.hm-seg", H.photos.map(ph => h("button", { type: "button", data: { room: ph.id }, on: { click: () => { room = ph.id; paintPhoto(c); refreshMore(c); } } }, ph.room)));
    const before = h("img.pb4", { alt: "", draggable: "false" }), after = h("img.pa4", { alt: "", draggable: "false" });
    const wipeBox = h("div.hm-wipe", { data: { ref: "Photo retouching" }, role: "slider", "aria-label": "Compare before and after", "aria-valuemin": 0, "aria-valuemax": 100, tabindex: 0 }, before, after, h("i.hm-whandle"), h("span.hm-wtag.hm-l", "Before"), h("span.hm-wtag.hm-r", "Tidied"));
    let drag = false;
    const set = e => { const r = wipeBox.getBoundingClientRect(); setWipe(c, (e.clientX - r.left) / r.width); };
    wipeBox.addEventListener("pointerdown", e => { drag = true; wipeBox.setPointerCapture(e.pointerId); set(e); });
    wipeBox.addEventListener("pointermove", e => drag && set(e));
    wipeBox.addEventListener("pointerup", () => (drag = false));
    wipeBox.addEventListener("keydown", e => { if (e.key === "ArrowLeft") setWipe(c, wipe - .05); if (e.key === "ArrowRight") setWipe(c, wipe + .05); });
    body.append(h("div.hm-phead", tabs, h("span.pill.accent", "Disclosed in the listing")), wipeBox, h("p.hm-line.hm-pline"));
  }
  function setWipe(c, v) { wipe = Math.max(0, Math.min(1, v)); const p = c.panel("photos"); $(".pa4", p).style.clipPath = `inset(0 0 0 ${wipe * 100}%)`; $(".hm-whandle", p).style.left = wipe * 100 + "%"; $(".hm-wipe", p).setAttribute("aria-valuenow", Math.round(wipe * 100)); }
  function paintPhoto(c) {
    const p = c.panel("photos"), ph = H.photos.find(x => x.id === room);
    $(".pb4", p).src = ph.src.before; $(".pa4", p).src = ph.src.after;
    $$(".hm-seg button", p).forEach(b => b.setAttribute("aria-pressed", b.dataset.room === room));
    $(".hm-pline", p).replaceChildren(...(tidy ? [h("b", `${H.photos.length} rooms`), " tidied · disclosed in the ad"] : [h("b", "As taken"), " in the ad · tidied versions kept"]));
  }
  async function sweep(c) {
    if (c.fast) { setWipe(c, .5); return; }
    await K.tween(700, t => setWipe(c, 1 - t), K.ease.inOut);
    await K.tween(700, t => setWipe(c, .5 * t), K.ease.inOut);
  }
  function photosMore(c) {
    const ph = H.photos.find(x => x.id === room);
    return [
      h("p.lead", "Only movable things are gone, and the listing says so."),
      h("section", h("h5", `Removed · ${ph.room}`), h("ul.dots", ph.removed.map(t => h("li", t)))),
      h("section", h("h5", "Kept"), h("ul.dots", ph.kept.map(t => h("li", t)))),
      h("p", H.photoRule),
      h("button.hm-tgrow", { type: "button", role: "switch", "aria-checked": String(tidy), on: { click: () => setTidy(c, !tidy) } }, h("i.toggle", { "aria-checked": String(tidy) }), h("span", h("b", "Use the tidied photos in the ad"), h("small", tidy ? "The ad and each edited photo say so" : "The ad shows the photos as taken"))),
      h("p.from", "Your photos · edited on this computer"),
    ];
  }
  function setTidy(c, v) {
    tidy = v;
    const x = c.jr.extra?.reach; if (x) x.tidy = v;
    paintPhoto(c); paintListing(c); paintSign(c); refreshMore(c);
    c.say(v ? "The ad uses the tidied photos and says they were edited." : "The ad uses the photos as taken. The tidied versions stay on this computer.");
  }

  // ---------- listing: L0 the ad as buyers see it ----------
  function listingPanel(c) {
    const body = c.body("listing");
    const seg = h("div.hm-seg", [["en", "English"], ["cs", "Čeština"]].map(([id, lab]) => h("button", { type: "button", data: { lang: id }, on: { click: () => { lang = id; paintListing(c); paintSign(c); } } }, lab)));
    body.append(
      h("div.hm-ad", { data: { ref: "The listing" } }, h("img", { alt: "", draggable: "false" }), h("div.hm-adt", h("b.hm-adh"), h("span.hm-adp.num"), h("small.hm-ads"), h("small.hm-adw"))),
      h("div.hm-l1", h("div.hm-lhead", seg, h("span.hm-hl")), h("p.hm-copy")),
      h("div.hm-penb", { data: { ref: "Energy class" } }, h("span.hm-pi", "!"), h("span.hm-pt", h("b"), h("small")), h("button.btn", { type: "button", on: { click: () => bookPenb(c) } }, "Fix")));
  }
  function paintListing(c) {
    const p = c.panel("listing"); if (!p) return;
    const s = subj(), on = onPortals(), ph = H.photos[0];
    $(".hm-ad img", p).src = tidy ? ph.src.after : ph.src.before;
    $(".hm-ad img", p).alt = tidy ? "Living room, tidied" : "Living room, as taken";
    $(".hm-adh", p).textContent = `${layout} · ${s.area} m² · Vinohrady`;
    $(".hm-adp", p).textContent = mk(list);
    $(".hm-ads", p).textContent = exact ? "Full address shown" : "Prague 2 · street only";
    $(".hm-adw", p).textContent = on.length ? on.map(pt => pt.name.replace(/\.cz$/i, "")).join(", ") : "No portal chosen";
    $$(".hm-seg button", p).forEach(b => b.setAttribute("aria-pressed", b.dataset.lang === lang));
    $(".hm-hl", p).textContent = [`${s.area} m²`, layout, `${ORD(s.floor)} floor${s.lift ? " · lift" : ""}`, s.balcony ? `Balcony ${s.balcony} m²` : null].filter(Boolean).join(" · ");
    const cp = $(".hm-copy", p); cp.lang = lang; cp.textContent = copyOf(lang);
    const pb = $(".hm-penb", p), ok = penb !== "missing";
    pb.classList.toggle("hm-ok", ok);
    $(".hm-pi", pb).textContent = ok ? "✓" : "!";
    $("b", pb).textContent = { missing: "Energy class missing", booked: "Assessor booked", have: "Energy class on file" }[penb];
    $("small", pb).textContent = { missing: "The ad must state class G", booked: "Tue 2 Mar · class G until then", have: "From your certificate" }[penb];
    $(".btn", pb).hidden = ok;
  }
  function listingMore(c) {
    const on = onPortals(), fees = on.reduce((s, p) => s + p.fee, 0);
    return [
      h("section", h("h5", "Energy class"),
        h("p", penb === "missing" ? H.penb.rule : penb === "booked" ? "The assessor comes on Tue 2 Mar. Until the certificate arrives, the ad states class G." : "Your certificate is on file; the ad shows its class."),
        penb === "missing" ? h("button.btn.primary", { type: "button", on: { click: () => bookPenb(c) } }, "Book an assessor · est. 4,500 Kč") : null),
      h("section", h("h5", `Portals · est. ${fmt.czk(fees)} for 30 days`), h("div.hm-ports", H.portals.map(pt => h("button.hm-tgrow", { type: "button", role: "switch", "aria-checked": String(!!portalsOn[pt.id]), on: { click: () => { portalsOn[pt.id] = !portalsOn[pt.id]; paintListing(c); paintSign(c); refreshMore(c); } } },
        h("i.toggle", { "aria-checked": String(!!portalsOn[pt.id]) }), h("span", h("b", pt.name), h("small", `${pt.buyers} · est. ${fmt.czk(pt.fee)}`)))))),
      h("section", h("h5", "What buyers see"), h("ul.dots",
        h("li", exact ? "The full address, building number included." : "Prague 2 and the street; the building number waits for a viewing."),
        h("li", phone ? "Your phone number." : "No phone number; replies arrive in the portal inbox."),
        h("li", tidy ? "Tidied photos, marked as edited." : "Photos as taken."))),
      h("section", h("h5", "Preview"), h("div.rows", H.portals.map(pt => h("button.row", { type: "button", on: { click: () => c.drill(pt.name, portalRecord(c, pt.id)) } }, h("span", h("b", pt.name), h("small", portalsOn[pt.id] ? "Selected" : "Not selected")), h("span.num", fmt.pct(pt.share)))))),
      h("p.from", "Simulated: nothing is published until you sign"),
    ];
  }
  // L2: the ad as one portal would show it.
  function portalRecord(c, id) {
    const pt = PORT[id], s = subj(), ph = H.photos[0];
    return h("div.hm-rec",
      h("div.hm-ad.hm-adbig", h("img", { src: tidy ? ph.src.after : ph.src.before, alt: "" }), h("div.hm-adt", h("b", `${layout} · ${s.area} m² · Vinohrady`), h("span.num", mk(list)), h("small", exact ? "Full address" : "Prague 2 · street only"), h("small", phone ? "Call the owner" : "Message via the portal"))),
      h("pre.record", [
        ["Portal", pt.name + (portalsOn[pt.id] ? "" : " (not selected)")],
        ["Title", `Prodej bytu ${layout} ${s.area} m², Praha 2 – Vinohrady`],
        ["Price", `${mk(list)} · ${fmt.int(list / s.area)} Kč/m²`],
        ["Energy", penb === "have" ? "From your certificate" : "Class G (no certificate yet)"],
        ["Photos", `${H.photos.length * 2} images${tidy ? " · 2 tidied, marked as edited" : " · as taken"}`],
        ["Contact", phone ? "Your phone number" : "Portal inbox"],
        ["Runs", `30 days · est. ${fmt.czk(pt.fee)}`],
        ["Reach", `${fmt.pct(pt.share)} of buyers, est. · ${pt.buyers.toLowerCase()}`],
      ].map(([k, v]) => k.padEnd(9) + v).join("\n")),
      h("p.from", "Preview built on this computer · simulated"));
  }
  function bookPenb(c) {
    c.sign({ id: "penb", title: "Book an energy assessor", meta: "Energy certificate · est. 4,500 Kč",
      fields: [["Who", "Energie Praha (fictional assessor)"], ["When", "Tue 2 Mar, 10:00 at the flat"], ["Shares", "Address, your name and phone"], ["Cost", "est. 4,500 Kč, paid to the assessor"]],
      checks: [{ t: H.penb.rule }, { t: H.penb.fix }, { t: "Only the assessor receives your details. Nothing is published." }],
      action: "Hold to book", note: "Booking shares your phone number. Simulated: no one is contacted." });
    c.openSheet("penb");
  }

  // ---------- signature ----------
  function paintSign(c) {
    if (!sigShown || !est) return;
    const on = onPortals(), fees = on.reduce((s, pt) => s + pt.fee, 0), s = H.strategy(list, est), A = subj().area;
    c.sign({ id: "publish", title: `Publish at ${mk(list)}`, meta: `${on.length} portal${on.length === 1 ? "" : "s"} · listing in ${lang === "cs" ? "Czech" : "English"}`,
      body: copyOf(lang),
      fields: [["Price", `${mk(list)} · ${fmt.int(list / A)} Kč/m²`], ["Portals", on.map(pt => pt.name).join(", ") || "None selected"], ["Photos", tidy ? "4 images · 2 tidied, disclosed" : "4 images as taken"], ["Energy", penb === "have" ? "From your certificate" : penb === "booked" ? "Class G until the certificate arrives" : "Missing: the ad must state class G"], ["Fees", `est. ${fmt.czk(fees)} for 30 days`]],
      checks: [
        { t: tidy ? "Retouching is disclosed in both languages and on each edited photo." : "Photos are published as taken." },
        { t: penb === "have" ? "The energy class comes from your certificate." : penb === "booked" ? "Assessor booked. Until then the ad states class G, as Czech law requires." : "No energy certificate on file. The ad will state class G until you add one.", warn: penb === "missing" },
        { t: `Expected: about ${Math.round(s.dom)} days on the market, ${fmt.pct(s.p60)} chance of a sale within 60 days.`, warn: s.p60 < .6 },
        { t: "Athena suggests the price. Only you can list it." },
        { t: on.length ? (phone ? "Buyers see your phone number." : "Replies arrive in the portals’ inboxes. Your phone number stays hidden.") : "Select at least one portal before signing.", warn: !on.length },
      ],
      action: "Hold to publish", after: "Queued on this computer. Simulated: nothing was published." });
  }

  // ---------- state ----------
  const MORE = { map: mapMore, estimate: estimateMore, strategy: strategyMore, photos: photosMore, listing: listingMore };
  // Rebuilds the focused panel's L1 column in place; an open L2 record stays on top of it.
  function refreshMore(c) {
    const f = c.focused; if (!f) return;
    const more = MORE[f.id.replace(/^p-/, "")], pm = $(":scope>.pm", f); if (!more || !pm) return;
    const l2 = $(":scope>.l2", pm), top = pm.scrollTop;
    pm.replaceChildren(...more(c)); if (l2) pm.append(l2);
    pm.scrollTop = top;
  }
  function recompute(c, { anim = true } = {}) {
    est = H.estimate([...ex], over);
    if (!listTouched) list = listFor();
    paintPins(c); paintEstimate(c, anim); paintStrategy(c); paintListing(c); paintSign(c);
    if (focusedOn(c, "estimate")) paintWaterfall(c);
    refreshMore(c);
  }
  function toggle(c, id, { quiet = false } = {}) {
    const before = est.ask;
    if (ex.has(id)) ex.delete(id); else { if (ex.size >= H.comps.length - 3) { c.toast("Keep at least three listings to estimate a price."); return; } ex.add(id); }
    recompute(c);
    const l2 = c.focused && $(":scope>.pm>.l2", c.focused);
    if (l2 && l2.dataset.title === H.byId[id].name) c.drill(H.byId[id].name, compRecord(c, id));
    if (!quiet) {
      const cp = H.byId[id], d = est.ask - before;
      c.say(`${ex.has(id) ? "Left out" : "Brought back"} ${cp.name}. Fair asking is now ${mk(est.ask)} (${d >= 0 ? "+" : "−"}${fmt.czk(Math.round(Math.abs(d) / 1000) * 1000)}), from ${est.included} listings.`);
    }
  }
  function resetAll(c) {
    ex = new Set(); listTouched = false; recompute(c);
    c.say(`All twelve listings count again. Fair asking ${mk(est.ask)}; list price ${mk(list)}.`);
  }

  // Listings travel from their pins onto the estimate's range.
  async function flow(c) {
    const p = c.panel("estimate"), dots = $$(".hm-rdot", p);
    if (c.fast || !dots.length) return;
    dots.forEach(d => d.classList.add("hm-wait"));
    await Promise.all(dots.map((d, i) => new Promise(res => {
      const pin = $(`.hm-pin[data-id="${d.dataset.id}"] .hm-dot`, c.panel("map"));
      const done = () => { $(`.hm-rdot[data-id="${d.dataset.id}"]`, p)?.classList.remove("hm-wait"); res(); };
      if (!pin) return done();
      const r = c.rect(pin), t = c.rect(d);
      const f = h("i.hm-hflow", { style: { left: r.cx + "px", top: r.cy + "px" } });
      c.frame.append(f);
      const dx = t.cx - r.cx, dy = t.cy - r.cy;
      f.animate([{ transform: "translate(-50%,-50%) scale(1)", opacity: 1 }, { transform: `translate(calc(${dx}px - 50%),calc(${dy}px - 50%)) scale(.7)`, opacity: .95, offset: .85 }, { transform: `translate(calc(${dx}px - 50%),calc(${dy}px - 50%)) scale(.3)`, opacity: 0 }],
        { duration: 950, delay: i * 70, easing: "cubic-bezier(.55,0,.25,1)", fill: "both" }).finished.then(() => { f.remove(); done(); }, done);
    })));
  }
  function lightDrivers(c, step, to) {
    c.clearThreads();
    $$(".hm-pin.hm-lit", c.panel("map")).forEach(p => p.classList.remove("hm-lit"));
    for (const id of (est.drivers[step] || []).slice(0, 3)) {
      const pin = $(`.hm-pin[data-id="${id}"]`, c.panel("map")); if (!pin) continue;
      pin.classList.add("hm-lit");
      if (to) c.thread($(".hm-dot", pin), to, {});
    }
  }
  const floorStep = () => est.steps.find(s => s.id === "floor");

  L.scene({
    id: "home", name: "Vinohrady", role: "Selling a flat", accent: ["#b9f27c", "#5cd0a6", "#1d3a1a"],
    glyph: '<path d="M4 11 12 4l8 7v9H4Z"/><path d="M10 20v-5h4v5"/>',
    kicker: ["Vinohrady", "Selling a flat", "Wed 24 Feb", "12 listings within 700 m"],
    question: "What should we ask for the <em>flat</em>?",
    sources: H.sources,
    panels: [
      { id: "map", title: "Nearby asking prices", sub: "Within 700 m", tag: "Portals · Map", wait: "Reading nearby listings…", component: "map.comparables@3", binding: "portals.listings(700 m) → estimate().rows", source: "12 portal listings · OpenStreetMap", origin: "saved", more: mapMore },
      { id: "estimate", title: "Estimate", sub: "Adjusted to your flat", tag: "Computed", wait: "Estimating…", component: "estimate.range@3 · L1 waterfall@1", binding: "estimate(excluded, flat) → ask, p10, p90, steps", source: "Listings · 2026 sales (simulated)", origin: "saved", more: estimateMore },
      { id: "strategy", title: "Price and time", sub: "Drag the curve", tag: "est.", wait: "Modelling demand…", component: "strategy.curve@2", binding: "strategy(list, estimate) · stops from the build-up", source: "Days on market of 84 sales (simulated)", origin: "new", more: strategyMore },
      { id: "photos", title: "Photos", sub: "Decluttered only", tag: "4 images", wait: "Tidying photos…", component: "media.wipe@3", binding: "photos.rooms → before, after", source: "Your photos · edited on this computer", origin: "saved", more: photosMore },
      { id: "listing", title: "Listing", sub: "Waits for your signature", wait: "Writing the listing…", component: "listing.ad@3", binding: "flat + copy[lang] + portals + penb", source: "Your notes · Czech ad rules", origin: "saved", more: listingMore },
    ],
    build(c) {
      watchers.forEach(ro => ro.disconnect()); watchers = [];
      readAnswers(c);
      ex = new Set(); listTouched = false; room = "living"; lang = "en"; wipe = .5; sigShown = false;
      all = H.estimate([], over); est = all; list = listFor();
      map(c); estimatePanel(c); strategyPanel(c); photosPanel(c); listingPanel(c);
      paintPins(c); paintEstimate(c, false); paintStrategy(c); paintPhoto(c); paintListing(c); setWipe(c, wipe);
      if (!c.fast) $$(".hm-pin", c.panel("map")).forEach(p => p.classList.add("hm-unseen"));
    },
    leave() { watchers.forEach(ro => ro.disconnect()); watchers = []; },
    onFocus(id, on, c) {
      if (!c.panel("map")) return;   // build-up and develop panels focus too; they are not this scene's
      if (id === "estimate" && on) requestAnimationFrame(() => paintWaterfall(c));
      if (id === "strategy") requestAnimationFrame(() => paintStrategy(c));
      if (!on) { c.clearThreads(); $$(".hm-pin.hm-lit,.hm-pin.hm-sel", c.panel("map")).forEach(p => p.classList.remove("hm-lit", "hm-sel")); }
    },
    script: [
      { source: "brief", reveal: "map", look: () => $(".hm-subj b"), label: "Your flat", say: () => `Starting from what you confirmed: ${flatWords()}.`, wait: 500 },
      { source: ["portals", "map"], look: () => $(".hm-hmap"), label: "12 asking prices", say: "Twelve similar flats are listed within 700 m. Reading their asking prices.",
        do: async c => { for (const p of $$(".hm-pin", c.panel("map"))) { p.classList.remove("hm-unseen"); p.classList.add("hm-pop"); await c.sleep(110); } }, wait: 300 },
      { source: "sales", reveal: "estimate", look: () => $("#p-estimate .hm-range"), label: "Adjusted to your flat", say: "Each one is adjusted to your flat for size, floor and lift, balcony and condition, then weighted by how alike it is.", do: c => c.sleep(300).then(() => flow(c)), wait: 300 },
      { look: () => $("#p-estimate .hm-ev"), label: "Fair asking price", say: () => `That puts a fair asking price near ${mk(est.ask)}, likely between ${mk(est.p10)} and ${mk(est.p90)}.`, wait: 600 },
      { look: () => $("#p-estimate .hm-ev"), label: "Floor and lift", say: () => `Floor and lift move it most, ${signed(floorStep().delta * subj().area)} Kč: the closest listings are lower down or have no lift.`,
        do: c => lightDrivers(c, "floor", $("#p-estimate .hm-ev")), wait: 1400 },
      { reveal: "strategy", look: () => $("#p-strategy .hm-hd"), label: "Price against time", say: () => { const s = H.strategy(list, est); return `Asking more costs time. At ${mk(list)} you keep a ${fmt.pct(s.p60)} chance of selling within 60 days; above that it falls fast.`; },
        do: c => { c.clearThreads(); $$(".hm-pin.hm-lit", c.panel("map")).forEach(p => p.classList.remove("hm-lit")); }, wait: 700 },
      { source: "photos", reveal: "photos", look: () => $("#p-photos .hm-wipe"), label: "Tidied photos", say: "I tidied two rooms. Only movable things are gone, and the listing says so.", do: c => c.sleep(500).then(() => sweep(c)), wait: 300 },
      { reveal: "listing", look: () => $("#p-listing .hm-penb"), label: "Energy class", say: () => (penb === "missing" ? "The ad is ready in English and Czech. One gap: Czech ads must show the energy class, and there is no certificate on file." : "The ad is ready in English and Czech, with the energy class from your certificate."), wait: 900 },
      { look: ".sigcard", label: "Needs your signature", say: "Publishing to the portals waits for your signature.", do: c => { sigShown = true; paintSign(c); }, wait: 300 },
    ],
    done(c) {
      c.say(`Ask ${mk(list)} and expect about ${mk(H.strategy(list, est).sale)} within a month or two. Open any panel for the detail, or click a listing for its record.`);
    },
    prompts: [
      { label: "Drop stale listings", match: /stale|old|exclude|leave out|drop|sitting/i, async run(c, q) {
        c.say("Leaving out the two listings that have sat for more than a month.", { you: q });
        const before = est.ask;
        for (const id of ["francouzska", "manesova"]) {
          if (ex.has(id)) continue;
          await c.look($(`.hm-pin[data-id="${id}"] .hm-dot`, c.panel("map")), `${H.byId[id].name} · ${H.byId[id].days} days`);
          toggle(c, id, { quiet: true });
          await c.sleep(600);
        }
        await c.look($("#p-estimate .hm-ev"), "Fair asking");
        const d = est.ask - before;
        await c.say(`Barely a change (${d >= 0 ? "+" : "−"}${fmt.czk(Math.round(Math.abs(d) / 1000) * 1000)}). They already counted for little, because a listing that sits for weeks is likely overpriced.`);
        c.rest();
      } },
      { label: "What if 11.9 M?", match: /11[.,]?9|ask more|higher|what if|more money/i, async run(c, q) {
        c.say("Moving the list price to 11.9 M.", { you: q });
        await c.look($("#p-strategy .hm-hd"), "List price");
        const from = list, to = 11900000;
        await K.tween(c.fast ? 0 : 1100, t => setList(c, from + (to - from) * t, { touched: true, quiet: true }), K.ease.inOut);
        setList(c, to, { touched: true, quiet: true });
        await c.look($("#p-strategy .hm-sline"), "Within 60 days");
        const s = H.strategy(list, est);
        await c.say(`At 11.9 M the flat likely sits about ${Math.round(s.dom)} days, with a ${fmt.pct(s.p60)} chance of selling within 60. Buyers would likely negotiate it to ${mk(s.sale)}. The signature now carries the new price.`);
        c.rest();
      } },
      { label: "Why does floor matter?", match: /floor|lift|why/i, keepFocus: true, async run(c, q) {
        c.say("Opening the estimate, step by step.", { you: q });
        c.focus("estimate");
        await c.sleep(500);
        paintWaterfall(c);
        c.drill("Floor & lift", stepRecord(c, "floor"));
        await c.look($('#p-estimate .hm-wcol[data-step="floor"] .hm-wbar'), "Floor & lift");
        const ids = (est.drivers.floor || []).slice(0, 3).map(id => H.byId[id]), me = subj();
        const names = ids.map(x => x.name), list3 = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0];
        await c.say(`${list3} are lower or have no lift, so your ${ORD(me.floor)} floor${me.lift ? " with a lift" : ""} is worth more than each.`);
      } },
      { label: "Book the certificate", match: /energy|penb|certificate|class/i, when: () => penb === "missing", async run(c, q) {
        if (penb !== "missing") { await c.say(penb === "booked" ? "The assessor is already booked for Tue 2 Mar." : "Your certificate is already on file; the ad shows its class.", { you: q }); return; }
        c.say("Preparing a booking with an energy assessor.", { you: q });
        await c.look($("#p-listing .hm-penb"), "Energy class");
        bookPenb(c);
        await c.say("An assessor can come on Tuesday 2 March. Booking shares your phone number, so it waits for your signature.");
      } },
    ],
    onAsk(text, refs, c, q) {
      const pin = refs[0]?.closest?.(".hm-pin");
      if (pin) {
        const cp = H.byId[pin.dataset.id], r = est.rows.find(x => x.id === cp.id);
        c.say(`${cp.name}: ${cp.area} m², ${ORD(cp.floor)} floor${cp.lift ? " with a lift" : " without a lift"}, ${cp.balcony ? cp.balcony + " m² balcony" : "no balcony"}, ${cp.condition.toLowerCase()}, listed ${cp.days} days at ${fmt.int(cp.rate)} Kč/m². ${r ? `For your flat that is about ${fmt.int(r.adjRate)} Kč/m², and it carries ${fmt.pct(r.share)} of the weight.` : "It is left out right now."}`, { you: q });
        c.look($(".hm-dot", pin), cp.name);
        return true;
      }
      return false;
    },
    onSigned(it, c) {
      if (it.id === "penb") { penb = "booked"; paintListing(c); paintSign(c); refreshMore(c); c.refreshPrompts?.(); c.toast("Assessor booked for Tue 2 Mar. Simulated: no one was contacted."); }
      if (it.id === "publish") c.toast("Signed. The listing waits on this computer. Simulated: nothing was published.");
    },
    tools: c => [h("button.chip", { type: "button", on: { click: () => resetAll(c) } }, "Reset")],
  });
})();
