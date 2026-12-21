"use strict";
// Lumen · Papertrail: which reader should file 2026 expenses? Readers compared on labelled scans,
// a threshold that trades review time against wrong amounts, and a route Athena proposes.
// Layers (FRAMEWORK.md §7). L0: one figure and one line per panel. L1 (the panel's more): the full component,
// such as the field-by-field table, with its explanation and controls. L2: the record behind a claim, a field's
// box on the scan or a routed scan with its route log.
(() => {
  const O = W.ocr, { h, svg, fmt, $, $$ } = K;
  const MCOL = { tess: "#9aa3b8", cloud: "#7cc4ff", paddle: "var(--a1)", route: "var(--a2)" };
  const KIND = { money: "Money", record: "Record", cosmetic: "Looks" };
  const STOPS = [[.8, "Light"], [.9, "Balanced"], [.94, "Careful"], [.96, "Strict"]];
  let t = .9, cloud = true, doc = 0, signShown = false, curves = {}, watchers = [];
  const meas = Object.fromEntries(O.methods.map(m => [m.id, O.measured(m.id)]));
  const R = () => O.route(t, { cloud });
  const types = i => O.types[O.exemplars[i].type];
  // Charts draw at the size they are given, so text stays the same size at L0 and L1.
  const watch = (el, fn) => { const ro = new ResizeObserver(() => { if (el.isConnected && el.clientWidth > 0) fn(); }); ro.observe(el); watchers.push(ro); };
  const focusedOn = (c, id) => c.focused === c.panel(id);
  const pm = (c, id) => $(":scope>.pm", c.panel(id));

  // ---------- reading a field ----------
  const read = (m, f, i = doc) => { const e = O.exemplars[i], r = e.read[m][f]; return { v: r ? r[0] : e.truth[f], ok: !r, conf: O.docs[i].runs[m].conf[f] }; };
  const stateOf = r => (!r.ok ? (r.conf < t ? "caught" : "silent") : r.conf < t ? "unsure" : "ok");
  const VERDICT = { ok: "Right, and sure enough to file without a look.", unsure: "Right, but below the bar, so it comes to you.", caught: "Wrong, but unsure, so it comes to you before anything is filed.", silent: "Wrong and sure. This is the kind that reaches the return unnoticed." };

  // ---------- scan ----------
  function scanPanel(c) {
    const body = c.body("scan");
    const lb = h("div.lightbox", { data: { ref: "The scan" } }, h("div.pwrap"), h("i.beam"));
    const cap = h("div.oc-cap",
      h("button.oc-pg", { type: "button", "aria-label": "Previous scan", on: { click: () => showDoc(c, (doc + 5) % 6, { fly: !c.fast }) } }, "‹"),
      h("span.oc-pn.num"),
      h("button.oc-pg", { type: "button", "aria-label": "Next scan", on: { click: () => showDoc(c, (doc + 1) % 6, { fly: !c.fast }) } }, "›"),
      h("span.oc-ct"));
    body.append(lb, cap);
    watch(lb, () => fitPaper(c));
  }
  function fitPaper(c) {
    const lb = $(".lightbox", c.body("scan")), wrap = $(".pwrap", lb), paper = $(".paper", wrap);
    if (!paper || !lb.clientWidth) return;
    const s = Math.min(focusedOn(c, "scan") ? 2.2 : 1.25, (lb.clientWidth - 28) / paper.offsetWidth, (lb.clientHeight - 28) / paper.offsetHeight);
    wrap.style.transform = `scale(${s.toFixed(3)})`;
    wrap.style.setProperty("--s", s.toFixed(3)); // the field label divides by it, so it never reads smaller than a label
  }
  function renderPaper(c) {
    const body = c.body("scan"), lb = $(".lightbox", body), wrap = $(".pwrap", lb);
    wrap.innerHTML = O.paper(doc);
    lb.classList.remove("boxes");
    fitPaper(c);
    const ty = types(doc);
    $(".oc-pn", body).textContent = `${doc + 1} / 6`;
    $(".oc-ct", body).innerHTML = `<b>${ty.label}</b><span>${ty.defect.toLowerCase()}</span>`;
    $$(".fx", wrap).forEach(el => {
      el.addEventListener("mouseenter", () => lightField(c, +el.dataset.f, null));
      el.addEventListener("mouseleave", () => unlight(c));
      el.addEventListener("click", e => { if (e.altKey || c.frame.classList.contains("pointing")) return; openField(c, +el.dataset.f, "scan"); });
    });
  }
  async function beam(c) {
    const lb = $(".lightbox", c.body("scan")), b = $(".beam", lb), paper = $(".paper", lb);
    const lr = lb.getBoundingClientRect(), pr = paper.getBoundingClientRect();
    const boxes = $$(".fx", paper).map(el => ({ el, y: (el.getBoundingClientRect().top - pr.top) / pr.height }));
    lb.classList.add("boxes");
    if (c.fast) { boxes.forEach(x => x.el.classList.add("seen")); return; }
    boxes.forEach(x => x.el.classList.remove("seen"));
    const top = (pr.top - lr.top) / lr.height * 100, bot = (pr.bottom - lr.top) / lr.height * 100;
    b.style.opacity = 1;
    const T = 1150, t0 = performance.now();
    await new Promise(res => {
      const step = now => {
        const p = c.fast ? 1 : Math.min(1, (now - t0) / T), e = K.ease.inOut(p);
        b.style.top = top + (bot - top) * e + "%";
        boxes.forEach(x => { if (x.y <= e + .01) x.el.classList.add("seen"); });
        if (p < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
    b.style.opacity = 0;
  }
  function scanMore(c) {
    const e = O.exemplars[doc], ty = types(doc);
    return h("div.oc-more",
      h("p.lead", `${ty.label} from ${e.truth[0]}: ${ty.defect.toLowerCase()}. One of the 60 scans you checked by hand.`),
      h("h5", "Fields on this scan"),
      h("div.rows", O.fields.map((f, fi) => {
        const right = O.methods.filter(m => read(m.id, fi).ok).length;
        return h("button.row", { type: "button", on: { click: () => openField(c, fi, "scan") } },
          h("span", h("b", f.label), h("small", `${e.truth[fi]} on the scan`)), h("span.oc-n", { class: right < 3 ? "warn" : "" }, `${right} of 3 right`));
      })),
      h("h5", "Your six kinds of paper"),
      h("div.rows", O.exemplars.map((x, i) => h("button.row", { type: "button", "aria-current": String(i === doc), on: { click: () => showDoc(c, i, { fly: false }) } },
        h("span", h("b", `${i + 1} · ${O.types[x.type].label}`), h("small", `${x.truth[0]} · ${O.types[x.type].defect.toLowerCase()}`)), h("span.oc-n", i === doc ? "Shown" : "")))));
  }

  // ---------- readers: three figures at L0, the field table at L1 ----------
  function matrix(c) {
    const body = c.body("matrix");
    const cards = h("div.oc-cards", O.methods.map(m => {
      const ms = meas[m.id];
      return h("div.oc-rc", { data: { m: m.id, best: String(m.id === "paddle") } },
        h("div.oc-rh", h("b", { style: { color: MCOL[m.id] } }, m.short), h("span", { class: m.leaves ? "cloudy" : "" }, m.leaves ? "Leaves this computer" : "This computer")),
        h("div.oc-rf", h("b.num", fmt.pct(ms.exact, 1)), h("span", "fields right")),
        h("div.oc-rs", h("span.oc-sd", O.fields.map((f, fi) => h("i.oc-sc", { data: { m: m.id, f: fi, ref: `${m.short} · ${f.label}` }, title: f.label,
          on: { mouseenter: e => lightField(c, fi, m.id, e.currentTarget), mouseleave: () => unlight(c), click: e => { if (e.altKey || c.frame.classList.contains("pointing")) return; openField(c, fi, "matrix"); } } }))), h("span.oc-sv")),
        h("p.oc-rl", { class: ms.silentMoney ? "bad" : "" }, ms.silentMoney ? `${ms.moneyErrors} wrong amounts, ${ms.silentMoney} of them sure` : `${ms.moneyErrors} wrong amounts, all flagged`));
    }));
    body.append(cards, table(c));
  }
  function table(c) {
    const g = h("div.mx");
    g.append(h("div.mh.lab", h("span", "Field"), h("small", "cost of an error")));
    for (const m of O.methods) g.append(h("div.mh", { data: { m: m.id } }, h("b", { style: { color: MCOL[m.id] } }, m.short), h("small", { class: m.leaves ? "cloudy" : "" }, m.leaves ? "Leaves this computer" : "This computer")));
    O.fields.forEach((f, fi) => {
      g.append(h("div.fl", { data: { kind: f.kind } }, h("i"), h("span", f.label), h("small", KIND[f.kind])));
      for (const m of O.methods) {
        const acc = meas[m.id].perField[fi];
        const cell = h("button.cell", { type: "button", data: { m: m.id, f: fi, ref: `${m.short} · ${f.label}` }, title: `${m.short} · ${f.label}: open the field on the scan` },
          h("span.val"), h("span.flag"), h("span.acc", h("i", { style: { width: (acc * 100).toFixed(0) + "%" } })), h("span.pct.num", fmt.pct(acc)));
        cell.addEventListener("mouseenter", () => lightField(c, fi, m.id, cell));
        cell.addEventListener("mouseleave", () => unlight(c));
        cell.addEventListener("click", e => { if (e.altKey || c.frame.classList.contains("pointing")) return; openField(c, fi, "matrix"); });
        g.append(cell);
      }
    });
    const best = (k, lower) => { const vals = O.methods.map(m => k(m)); const b = lower ? Math.min(...vals) : Math.max(...vals); return vals.map(v => v === b); };
    const foot = [
      ["Fields right", m => meas[m.id].exact, v => fmt.pct(v, 1), false],
      ["Wrong amounts", m => meas[m.id].moneyErrors, (v, m) => `${v} <small>${meas[m.id].silentMoney ? meas[m.id].silentMoney + " of them sure" : "all flagged"}</small>`, true],
      ["Time per scan", m => m.msP50, v => fmt.int(v) + " ms", true],
      ["Cost, whole year", m => m.costPer1k, v => (v ? "est. " + fmt.usd(v * O.TOTAL / 1000) : "Free"), true],
    ];
    for (const [lab, k, f, lower] of foot) {
      const b = best(k, lower);
      g.append(h("div.ft.lab", lab));
      O.methods.forEach((m, i) => g.append(h("div.ft", { class: b[i] ? "best" : "", html: f(k(m), m) })));
    }
    return h("div.oc-tbl", g);
  }
  function matrixMore(c) {
    return h("div.oc-more",
      h("p.lead", "PaddleOCR is right most often, and it doubts its own wrong amounts, so they come to you instead of the return."),
      h("h5", "How to read the table"),
      h("ul.dots", h("li", "Each value is what that reader read on this scan."), h("li", "Bars: the share right across your 60 checked scans. Measured, not estimated."), h("li", h("b", "Wrong"), ": the reader was sure, so the mistake would reach the return."), h("li", h("b", "Flagged"), ": wrong but unsure, so it comes to you first.")),
      h("h5", "The readers"),
      h("div.rows", O.methods.map(m => h("div.row", h("span", h("b", m.name), h("small", m.note)), h("span.oc-n", m.costPer1k ? `est. ${fmt.usd(m.costPer1k * O.TOTAL / 1000)} a year` : "Free")))),
      h("p", "Click a cell to open that field on the scan."));
  }
  function clearCells(c) {
    $$(".cell", c.body("matrix")).forEach(el => { el.classList.remove("shown", "bad", "unsure", "silent", "caught"); $(".val", el).textContent = ""; $(".flag", el).textContent = ""; });
    $$(".oc-sc", c.body("matrix")).forEach(el => { el.className = "oc-sc"; });
    $$(".oc-sv", c.body("matrix")).forEach(el => { el.textContent = ""; });
  }
  function fillOne(c, m, fi) {
    const r = read(m, fi), st = stateOf(r), P = c.body("matrix");
    const cell = $(`.cell[data-m="${m}"][data-f="${fi}"]`, P), sc = $(`.oc-sc[data-m="${m}"][data-f="${fi}"]`, P);
    if (cell) {
      $(".val", cell).textContent = r.v;
      cell.classList.remove("bad", "unsure", "silent", "caught");
      if (!r.ok) cell.classList.add("bad");
      if (st !== "ok") cell.classList.add(st);
      $(".flag", cell).textContent = { ok: "", unsure: "unsure", caught: "flagged", silent: "wrong" }[st];
      cell.classList.add("shown");
    }
    if (sc) { sc.className = "oc-sc " + st; sc.title = `${O.fields[fi].label} · read ${r.v} · ${r.conf.toFixed(2)} sure · ${{ ok: "right", unsure: "right, unsure", caught: "wrong, flagged", silent: "wrong and sure" }[st]}`; }
  }
  function verdictLine(c, m) {
    const wrong = O.fields.map((f, fi) => ({ f, r: read(m, fi) })).filter(x => !x.r.ok);
    const el = $(`.oc-rc[data-m="${m}"] .oc-sv`, c.body("matrix"));
    if (!el) return;
    // The lead-in is its own part, so a narrow card can drop it and keep the verdict whole.
    const say = !wrong.length ? "8 of 8 right" : wrong.length === 1 ? `${wrong[0].f.label.toLowerCase()} wrong` : `${wrong.length} fields wrong`;
    el.replaceChildren(h("i", "This scan: "), h("span", say)); el.title = "This scan: " + say;
    el.classList.toggle("bad", wrong.some(x => x.r.conf >= t));
  }
  function fillCells(c) { for (const m of O.methods) { O.fields.forEach((f, fi) => fillOne(c, m.id, fi)); verdictLine(c, m.id); } }
  async function flyAll(c) {
    const paper = $(".paper", c.body("scan")), big = focusedOn(c, "matrix");
    const jobs = [];
    O.methods.forEach((m, mi) => O.fields.forEach((f, fi) => {
      const P = c.body("matrix"), target = big ? $(`.cell[data-m="${m.id}"][data-f="${fi}"] .val`, P) : $(`.oc-sc[data-m="${m.id}"][data-f="${fi}"]`, P), box = $(`.fx[data-f="${fi}"]`, paper);
      if (!target || !box) return;
      jobs.push(new Promise(res => setTimeout(() => {
        const land = () => { fillOne(c, m.id, fi); if (fi === 7) verdictLine(c, m.id); res(); };
        if (c.fast || !box.isConnected) return land();
        const a = c.rect(box), b = c.rect(target), r = read(m.id, fi);
        const chip = h("span.oc-fly", { class: r.ok ? "" : "bad", style: { left: a.x + "px", top: a.y + "px", borderColor: MCOL[m.id] } }, r.v);
        c.frame.append(chip);
        const dx = b.x - a.x, dy = b.y - a.y + 1;
        chip.animate([{ transform: "translate(0,0) scale(.9)", opacity: 0 }, { opacity: 1, offset: .15 }, { transform: `translate(${dx * .5}px,${dy * .5 - 40}px) scale(1.05)`, offset: .55 }, { transform: `translate(${dx}px,${dy}px) scale(${big ? 1 : .5})`, opacity: big ? 1 : .2 }], { duration: 760, easing: "cubic-bezier(.5,0,.2,1)" })
          .finished.then(() => { chip.remove(); land(); }, () => { chip.remove(); land(); });
      }, c.fast ? 0 : mi * 230 + fi * 45)));
    }));
    await Promise.all(jobs);
  }
  async function showDoc(c, i, { fly = true } = {}) {
    doc = i; c.clearThreads(); c.closePop();
    renderPaper(c); clearCells(c);
    refreshMore(c);
    await beam(c);
    if (fly && !c.fast) await flyAll(c); else fillCells(c);
  }
  function lightField(c, f, m, cell) {
    unlight(c, false);
    const box = $(`.fx[data-f="${f}"]`, c.body("scan"));
    if (!box) return;
    box.classList.add("hl");
    if (m) box.classList.toggle("bad", !read(m, f).ok);
    $$(`.cell[data-f="${f}"],.oc-sc[data-f="${f}"]`, c.body("matrix")).forEach(el => el.classList.add("row-on"));
    if (cell && !c.focused) c.thread(cell, box, { to: "r", from: "l" });
  }
  function unlight(c, threads = true) {
    $$(".fx.hl", c.body("scan")).forEach(el => el.classList.remove("hl", "bad"));
    $$(".row-on", c.body("matrix")).forEach(el => el.classList.remove("row-on"));
    if (threads) c.clearThreads();
  }

  // ---------- L2: a field, its box on the scan, and what each reader made of it ----------
  function openField(c, f, from) {
    unlight(c);
    const ty = types(doc);
    c.drill(`${O.fields[f].label} · ${ty.label}`, fieldRecord(c, f), { from: c.panel(from) });
  }
  function fieldRecord(c, f) {
    const e = O.exemplars[doc], fld = O.fields[f];
    const wrap = h("div.oc-cw", { html: O.paper(doc) });
    const crop = h("div.oc-crop", wrap);
    requestAnimationFrame(() => {
      const box = $(`.fx[data-f="${f}"]`, wrap), paper = $(".paper", wrap);
      if (!box || !crop.isConnected) return;
      let x = 0, y = 0, el = box;
      while (el && el !== paper) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; }
      const z = 2.1, cx = x + box.offsetWidth / 2, cy = y + box.offsetHeight / 2, W = crop.clientWidth, H = crop.clientHeight;
      box.classList.add("hl"); if (O.methods.some(m => !read(m.id, f).ok)) box.classList.add("bad");
      // Centred on the box, but never past the paper's edge when the paper is wider than the crop.
      const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
      const tx = clamp(W / 2 - cx * z, W - paper.offsetWidth * z, 0), ty = clamp(H / 2 - cy * z, H - paper.offsetHeight * z, 0);
      wrap.style.transform = `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${z})`;
    });
    return h("div.oc-rec",
      h("div.from", `Scan ${doc + 1} of 6 · checked by you · cost of an error: ${KIND[fld.kind].toLowerCase()}`),
      crop,
      h("div.oc-truth", h("small", "On the scan"), h("b.mono", e.truth[f])),
      h("div.rows", O.methods.map(m => {
        const r = read(m.id, f), st = stateOf(r);
        return h("div.row.oc-rr", { data: { st } }, h("span", h("b", { style: { color: MCOL[m.id] } }, m.short), h("small", VERDICT[st])), h("span.oc-rv", h("b.mono", r.v), h("small", `${r.conf.toFixed(2)} sure`)));
      })),
      h("p", `Across your 60 checked scans, ${fld.label.toLowerCase()} was right ${O.methods.map(m => `${fmt.pct(meas[m.id].perField[f])} of the time for ${m.short}`).join(", ")}. Measured.`));
  }

  // ---------- curve ----------
  const HMAX = 14, EMAX = 20;
  function curvePanel(c) {
    const body = c.body("curve");
    const slider = h("input.thr", { type: "range", min: .8, max: .97, step: .01, value: t, "aria-label": "Accept without a look at this confidence" });
    slider.addEventListener("input", () => setT(c, +slider.value, { quiet: true }));
    slider.addEventListener("change", () => narrateT(c));
    const wrap = h("div.cvwrap", { data: { ref: "Review time vs. wrong amounts" } }, svg("svg", { class: "cv" }), h("div.cvleg"));
    body.append(wrap, h("p.oc-line.oc-cvl"), h("div.thrrow", h("label", h("span", "Accept without a look at"), h("b.num.tv", t.toFixed(2))), slider));
    watch(wrap, () => paintCurve(c));
  }
  function computeCurves() { for (const id of ["tess", "cloud", "paddle"]) curves[id] = curves[id] || O.curve(id); curves.route = O.curve("route", { cloud }); }
  function paintCurve(c, draw = false) {
    const wrap = $(".cvwrap", c.body("curve")), s = $(".cv", wrap); if (!s || !wrap.clientWidth) return;
    const W = wrap.clientWidth, H = wrap.clientHeight, big = focusedOn(c, "curve");
    s.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const CX = [42, W - 14], CY = [H - 30, 24];
    // Lines run past the plot and are clipped there; markers off the plot sit on its edge.
    const sx = hr => CX[0] + (hr / HMAX) * (CX[1] - CX[0]);
    const sy = e => CY[0] - (e / EMAX) * (CY[0] - CY[1]);
    s.replaceChildren(svg("defs", {}, svg("clipPath", { id: "oc-cvclip" }, svg("rect", { x: CX[0] - 6, y: CY[1], width: CX[1] - CX[0] + 12, height: CY[0] - CY[1] + 6 })),
      svg("linearGradient", { id: "oc-rfill", x1: 0, y1: 0, x2: 0, y2: 1 }, svg("stop", { offset: 0, "stop-color": "var(--a2)", "stop-opacity": .22 }), svg("stop", { offset: 1, "stop-color": "var(--a2)", "stop-opacity": 0 }))));
    for (let e = 0; e <= EMAX; e += 10) s.append(svg("line", { class: "g", x1: CX[0], x2: CX[1], y1: sy(e), y2: sy(e) }), svg("text", { class: "ax", x: CX[0] - 8, y: sy(e) + 4, "text-anchor": "end" }, String(e)));
    for (let hr = 0; hr <= HMAX; hr += big ? 2 : 4) s.append(svg("text", { class: "ax", x: sx(hr), y: CY[0] + 18, "text-anchor": "middle" }, hr + " h"));
    const yt = svg("text", { class: "axt", x: CX[0], y: CY[1] - 10 }, "Wrong amounts in the return, est."), xt = svg("text", { class: "axt", x: CX[1], y: CY[1] - 10, "text-anchor": "end" }, "Your checking time, a year →");
    s.append(yt, xt);
    // On a narrow plot the two captions would run into each other, so both take their short form.
    if (yt.getComputedTextLength() + xt.getComputedTextLength() + 18 > CX[1] - CX[0]) { yt.textContent = "Wrong amounts, est."; xt.textContent = "Checking time, a year →"; }
    const order = ["tess", "cloud", "paddle", "route"];
    const g = svg("g", { "clip-path": "url(#oc-cvclip)" });
    s.append(g);
    const rp = curves.route.map(p => `${sx(p.hours).toFixed(1)},${Math.max(CY[1] - 400, sy(p.money)).toFixed(1)}`);
    g.append(svg("path", { class: "rarea", d: `M${rp[0].split(",")[0]},${CY[0]}L${rp.join("L")}L${rp[rp.length - 1].split(",")[0]},${CY[0]}Z` }));
    for (const id of order) {
      const pts = curves[id].map(p => `${sx(p.hours).toFixed(1)},${Math.max(CY[1] - 400, sy(p.money)).toFixed(1)}`).join(" ");
      const pl = svg("polyline", { class: "cl cl-" + id, points: pts, style: `stroke:${MCOL[id]}` });
      g.append(pl);
      if (draw && !c.fast) { const L = Math.ceil(pl.getTotalLength?.() || 900); pl.style.strokeDasharray = L; pl.style.strokeDashoffset = L; pl.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 1200, delay: order.indexOf(id) * 180, easing: "cubic-bezier(.3,0,.2,1)", fill: "forwards" }); }
    }
    for (const id of order) {
      const p = id === "route" ? R() : O.evaluate(id, t);
      if (p.reviewHours > HMAX) continue;
      const x = sx(p.reviewHours), off = p.money > EMAX, y = off ? CY[1] : sy(p.money);
      const mk = svg("g", { class: "mk mk-" + id, transform: `translate(${x},${y})` });
      if (off) mk.append(svg("path", { d: "M-5,5 L0,-3 L5,5Z", style: `fill:${MCOL[id]}` }));
      else mk.append(svg("circle", { r: id === "route" ? 6 : 3.8, style: `fill:${MCOL[id]}` }));
      if (id === "route") mk.append(svg("text", { x: 10, y: -9 }, `Route · ${t.toFixed(2)}`));
      s.append(mk);
    }
    const lab = { tess: "Tesseract", cloud: "Cloud model", paddle: "PaddleOCR", route: "Route" };
    $(".cvleg", wrap).replaceChildren(h("span"), h("small", "checking"), h("small", "wrong"), ...["route", "paddle", "cloud", "tess"].map(id => {
      const p = id === "route" ? R() : O.evaluate(id, t);
      return h("div.lg", { class: "lg-" + id }, h("span", h("i", { style: { background: MCOL[id] } }), lab[id]), h("b.num", `${p.reviewHours.toFixed(1)} h`), h("b.num", { class: p.money > EMAX ? "bad" : "" }, "≈ " + fmt.int(p.money)));
    }));
    const r = R();
    $(".oc-cvl", c.body("curve")).textContent = `${fmt.int(r.review)} scans for you · ≈${r.money.toFixed(0)} wrong amounts a year (est.)`;
  }
  function curveMore(c) {
    const lab = { tess: "Tesseract alone", cloud: "Cloud model alone", paddle: "PaddleOCR alone", route: "Athena's route" };
    return h("div.oc-more",
      h("p.lead", "Each line is one way of reading the year. Further left, less checking for you; lower, fewer wrong amounts reach the return."),
      h("h5", "Bars to try"),
      h("div.rows", STOPS.map(([v, l]) => { const r = O.route(v, { cloud }); return h("button.row", { type: "button", "aria-current": String(v === t), on: { click: () => setT(c, v) } }, h("span", h("b", `${l} · ${v.toFixed(2)}`), h("small", `${fmt.int(r.review)} scans for you, about ${fmt.min(r.reviewHours * 60)} · ≈${r.money.toFixed(0)} wrong amounts (est.)`))); })),
      h("h5", `Each way of reading at ${t.toFixed(2)}`),
      h("div.rows", ["route", "paddle", "cloud", "tess"].map(id => { const p = id === "route" ? R() : O.evaluate(id, t); return h("div.row", h("span", h("b", lab[id]), h("small", `${fmt.int(p.review)} scans for you, about ${fmt.min(p.reviewHours * 60)}`)), h("span.oc-n", { class: p.money > EMAX ? "warn" : "" }, `≈${fmt.int(p.money)} wrong`)); })),
      h("p", "Estimated from how often each reader was wrong at each confidence on your 60 checked scans. Simulated."));
  }

  // ---------- route ----------
  const NW = 8;
  function band(x1, y1a, y1b, x2, y2a, y2b) { const xm = (x1 + x2) / 2; return `M${x1},${y1a} C${xm},${y1a} ${xm},${y2a} ${x2},${y2a} L${x2},${y2b} C${xm},${y2b} ${xm},${y1b} ${x1},${y1b} Z`; }
  function center(x1, y1, x2, y2) { const xm = (x1 + x2) / 2; return `M${x1},${y1} C${xm},${y1} ${xm},${y2} ${x2},${y2}`; }
  function routePanel(c) {
    const body = c.body("route");
    const s = svg("svg", { class: "sk" });
    s.append(svg("g", { class: "bands" }), svg("g", { class: "dots" }), svg("g", { class: "nodes" }), svg("g", { class: "labs" }));
    const kv = (k, cls, sub) => h("div.kv", h("span.k", k), h("span.v.num." + cls, "—"), h("small." + cls + "-s", sub || ""));
    const stats = h("div.rstats", kv("You review", "r-rev"), kv("Sent to cloud", "r-out"), kv("Cloud cost", "r-cost", "est., the year"), kv("Wrong amounts", "r-err", "est., the year"));
    const wrap = h("div.skwrap", { data: { ref: "Proposed route" } }, s);
    body.append(wrap, h("p.oc-line.oc-rl2"), stats);
    const tg = h("button.toggle.oc-cloudtg", { type: "button", role: "switch", "aria-checked": "true", "aria-label": "Use the cloud model for unsure and handwritten scans", on: { click: () => { setCloud(c, !cloud); narrateT(c); } } });
    $(".ph", c.panel("route")).insertBefore(h("label.oc-cloud", h("span", "Cloud"), tg), $(".ph .px", c.panel("route")));
    watch(wrap, () => paintRoute(c));
  }
  function paintRoute(c, grow = 1) {
    const wrap = $(".skwrap", c.body("route")), s = $(".sk", wrap); if (!s || !wrap.clientWidth) return;
    const W = wrap.clientWidth, H = wrap.clientHeight;
    s.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const r = R(), top = 26, gap = 18, room = Math.max(40, H - top - gap - 34), k = room / O.TOTAL * grow;
    const local = r.local * k, cl = r.cloud * k, ca = r.cloudAuto * k, rv = r.review * k, filed = local + ca;
    const xa = 4, xb = Math.round(W * .46), xc = W - NW - 4;
    const yB = top + local + gap * .6, yD = top + filed + gap;
    const xA = xa + NW, xB1 = xb + NW;
    const bands = [
      ["loc", band(xA, top, top + local, xc, top, top + local), center(xA, top + local / 2, xc, top + local / 2), r.local],
      ["toc", cloud ? band(xA, top + local, top + local + cl, xb, yB, yB + cl) : band(xA, top + local, top + local + rv, xc, yD, yD + rv), cloud ? center(xA, top + local + cl / 2, xb, yB + cl / 2) : center(xA, top + local + rv / 2, xc, yD + rv / 2), cloud ? r.cloud : r.review],
      ["cau", cloud ? band(xB1, yB, yB + ca, xc, top + local, top + local + ca) : band(xc, top + local, top + local, xc, top + local, top + local), center(xB1, yB + ca / 2, xc, top + local + ca / 2), cloud ? r.cloudAuto : 0],
      ["crv", cloud ? band(xB1, yB + ca, yB + ca + rv, xc, yD, yD + rv) : band(xc, yD, yD, xc, yD, yD), center(xB1, yB + ca + rv / 2, xc, yD + rv / 2), cloud ? r.review : 0],
    ];
    const bg = $(".bands", s);
    for (const [id, d] of bands) {
      let p = $(`path[data-id="${id}"]`, bg);
      if (!p) { p = svg("path", { "data-id": id, class: "bd bd-" + id }); bg.append(p); }
      p.style.d = `path("${d}")`;
    }
    $(".nodes", s).replaceChildren(
      svg("rect", { x: xa, y: top, width: NW, height: Math.max(1, local + (cloud ? cl : rv)), rx: 2, class: "nd nd-a" }),
      cloud ? svg("rect", { x: xb, y: yB, width: NW, height: Math.max(1, cl), rx: 2, class: "nd nd-b" }) : null,
      svg("rect", { x: xc, y: top, width: NW, height: Math.max(1, filed), rx: 2, class: "nd nd-c" }),
      svg("rect", { x: xc, y: yD, width: NW, height: Math.max(1.5, rv), rx: 2, class: "nd nd-d" }));
    $(".labs", s).replaceChildren(
      svg("text", { x: xa, y: 15, class: "sl" }, `PaddleOCR here · ${fmt.int(r.docs)}`),
      cloud ? svg("text", { x: xb + 4, y: Math.min(H - 6, yB + cl + 17), class: "sl", "text-anchor": "middle" }, `Cloud, masked · ${fmt.int(r.cloud)}`) : null,
      svg("text", { x: xc - 8, y: top + 15, class: "sl", "text-anchor": "end" }, `Filed for you · ${fmt.int(r.filed)}`),
      svg("text", { x: xc - 8, y: Math.min(H - 6, yD + Math.max(rv, 2) + 17), class: "sl warnl", "text-anchor": "end" }, `You review · ${fmt.int(r.review)}`));
    const dg = $(".dots", s); dg.replaceChildren();
    if (grow >= 1 && !K.reduced) for (const [id, , path, n] of bands) {
      const count = Math.min(9, Math.ceil(n / 70));
      for (let i = 0; i < count && n > 0; i++) {
        const dot = svg("circle", { r: 1.8, class: "fd fd-" + id });
        const dur = id === "loc" ? 3.2 : 1.8;
        dot.innerHTML = `<animateMotion dur="${dur}s" begin="${(-i * dur / count).toFixed(2)}s" repeatCount="indefinite" path="${path}"/>`;
        dg.append(dot);
      }
    }
    const P = c.panel("route");
    $(".oc-rl2", P).textContent = cloud ? `≈${r.money.toFixed(0)} wrong amounts a year (est.) · cloud est. ${fmt.usd(r.cost)}` : `≈${r.money.toFixed(0)} wrong amounts a year (est.) · nothing leaves`;
    K.count($(".r-rev", P), r.review, v => fmt.int(v), 500);
    $(".r-rev-s", P).textContent = "≈ " + fmt.min(r.reviewHours * 60);
    K.count($(".r-out", P), r.cloud, v => fmt.int(v), 500);
    $(".r-out-s", P).textContent = cloud ? `${fmt.int(r.masked)} cards masked` : "Nothing leaves";
    $(".r-cost", P).textContent = cloud ? fmt.usd(r.cost) : "Free";
    $(".r-err", P).textContent = "≈ " + r.money.toFixed(0);
  }
  async function growRoute(c) {
    if (c.fast) return paintRoute(c);
    await K.tween(1100, p => paintRoute(c, Math.max(.01, p)), K.ease.out);
    paintRoute(c, 1);
  }
  // A few of January's scans, one row per way through the route.
  function janScans() {
    const b = O.batch(t, { cloud }), pick = [];
    for (const want of [2, 1, 0]) O.january.forEach((d, k) => { if (b.path[k] === want && pick.filter(x => x.path === want).length < (want === 0 ? 2 : 3)) pick.push({ d, path: want }); });
    return pick;
  }
  const PATH = ["Filed here", "Cloud, masked · filed", "Comes to you"], PATH_SHORT = ["Here", "Cloud", "You"];
  const dayOf = d => (d.i * 7) % 28 + 1;
  function routeMore(c) {
    const b = O.batch(t, { cloud });
    return h("div.oc-more",
      h("p.lead", cloud ? "PaddleOCR reads every scan here first. Unsure or handwritten ones go to the cloud model with card numbers masked; whatever stays unsure comes to you." : "Every scan is read on this computer. Unsure ones come to you."),
      h("h5", `January · ${O.JANUARY} scans wait for your signature`),
      h("div.stats", h("div.stat", h("small", "Filed here"), h("b.num", String(b.local))), h("div.stat", h("small", "Cloud, masked"), h("b.num", String(b.cloud))), h("div.stat", h("small", "For you"), h("b.num", String(b.review)))),
      h("h5", "Scans on the way"),
      h("div.rows", janScans().map(({ d, path }) => h("button.row", { type: "button", on: { click: () => c.drill(`Scan ${String(d.i).padStart(4, "0")} · ${O.types[d.type].label}`, scanRecord(d, path)) } },
        h("span", h("b", `${O.types[d.type].label} · ${dayOf(d)} Jan`), h("small", `${PATH[path]}${d.hand ? " · handwritten" : ""}`)), h("span.oc-n", { class: path === 2 ? "warn" : "" }, d.runs.paddle.min.toFixed(2))))),
      h("p", "The figure on each row is how sure PaddleOCR was of the least certain field. Fictional scans, simulated runs."));
  }
  function scanRecord(d, path) {
    const p = d.runs.paddle, cr = d.runs.cloud, worst = p.conf.indexOf(p.min), cw = cr.conf.indexOf(cr.min);
    const log = [
      `paddle  read 8 fields on this computer`,
      `        least sure: ${O.fields[worst].label.toLowerCase()} ${p.min.toFixed(2)} ${p.min >= t ? "≥" : "<"} bar ${t.toFixed(2)}${d.hand ? " · handwritten" : ""}`,
      ...(path === 0 ? [`result  filed as a draft line under January`] : [
        ...(d.card ? [`mask    card number masked before the image left`] : []),
        `cloud   read 8 fields · least sure: ${O.fields[cw].label.toLowerCase()} ${cr.min.toFixed(2)}`,
        path === 1 ? `result  filed as a draft line under January` : `result  came to you: still unsure after the cloud model`,
      ]),
    ];
    return h("div.oc-rec",
      h("div.from", "January batch · fictional scan, simulated run"),
      h("div.stats", h("div.stat", h("small", "Kind"), h("b", O.types[d.type].label)), h("div.stat", h("small", "Least sure"), h("b.num", p.min.toFixed(2))), h("div.stat", h("small", "Ends"), h("b", PATH_SHORT[path]))),
      h("h5", "Route log"),
      h("pre.record", log.join("\n")),
      h("h5", "How sure each reader was, per field"),
      h("div.oc-conf", h("span"), h("small", "PaddleOCR"), h("small", "Cloud"), O.fields.map((f, fi) => [h("span", f.label),
        ...[p, path === 0 ? null : cr].map(run => run ? h("i", { class: run.conf[fi] < t ? "lo" : "" }, h("em", { style: { width: (run.conf[fi] * 100).toFixed(0) + "%" } }), h("b.num", run.conf[fi].toFixed(2))) : h("i.na", "not sent"))])));
  }

  // ---------- state ----------
  function refreshMore(c) {
    const f = c.focused; if (!f) return;
    const id = f.id.replace(/^p-/, ""), more = { scan: scanMore, curve: curveMore, route: routeMore }[id], el = pm(c, id);
    if (more && el && !el.classList.contains("drilled")) el.replaceChildren(more(c));
  }
  function paintAll(c) { if ($(".oc-sc[class*=' ']", c.body("matrix")) || $(".cell.shown", c.body("matrix"))) fillCells(c); paintCurve(c); paintRoute(c); sigPaint(c); }
  function setT(c, v, { quiet } = {}) {
    t = +(+v).toFixed(2);
    const P = c.panel("curve"); $(".tv", P).textContent = t.toFixed(2); $(".thr", P).value = t;
    paintAll(c);
    if (focusedOn(c, "curve") || focusedOn(c, "route")) refreshMore(c);
    if (!quiet) narrateT(c);
  }
  function narrateT(c) {
    const r = R();
    c.say(`At ${t.toFixed(2)}, you review ${fmt.int(r.review)} scans (${fmt.min(r.reviewHours * 60)}) and about ${r.money.toFixed(0)} wrong amounts reach the return in a year.${cloud ? ` ${fmt.int(r.cloud)} masked scans go to the cloud.` : " Nothing leaves this computer."}`);
  }
  function setCloud(c, v) {
    cloud = v; computeCurves();
    const tg = $(".oc-cloudtg", c.frame); if (tg) tg.setAttribute("aria-checked", String(cloud));
    paintAll(c);
    refreshMore(c);
  }
  function sigPaint(c) {
    if (!signShown) return;
    const b = O.batch(t, { cloud });
    c.sign({ id: "jan", title: cloud ? "Run the January batch · 164 scans" : "Run January on this computer · 164 scans", meta: cloud ? `${b.cloud} masked images go to the cloud` : "Nothing leaves this computer",
      fields: [["Batch", "January 2026 · 164 scans"], ["Route", cloud ? "PaddleOCR → cloud model when unsure → you" : "PaddleOCR → you"], ["Leaves", cloud ? `${b.cloud} page images, card numbers masked` : "Nothing"], ["To", cloud ? "Cloud vision provider · region not verified" : "—"], ["Cost", cloud ? `est. ${fmt.usd(b.cost)}` : "Free"], ["For you", `${b.review} scans · about ${fmt.min(b.reviewHours * 60)}`]],
      extra: cloud ? () => h("div.oc-mask", h("small", "What the cloud model sees on a slip with a card"), h("div.mrow", h("span.mono", "VISA •••• 4417"), h("span", "→"), h("span.mono.mk", "VISA ████ ████"))) : null,
      checks: cloud ? [{ t: `Card numbers are masked before any image leaves (${b.masked} of ${b.cloud} carry one).` }, { t: "Only page images go. No file names, inbox access or bank data." }, { t: "Results are drafts. Nothing is filed until you submit the return." }, { t: "The provider’s retention terms are not verified in this simulation.", warn: true }]
        : [{ t: "Every scan is read on this computer. No image leaves." }, { t: `${b.review} scans come to you instead of the cloud model.`, warn: true }, { t: "Results are drafts. Nothing is filed until you submit the return." }],
      action: cloud ? "Hold to approve and run" : "Hold to run on this computer", after: "Queued on this computer. Simulated: nothing was sent and nothing was filed.",
      note: cloud ? "Approving lets images leave this computer for this batch only." : "Runs only on this computer. Simulated here." });
  }
  const strip = (c, m, f) => $(`.oc-sc[data-m="${m}"][data-f="${f}"]`, c.panel("matrix"));

  L.scene({
    id: "ocr", name: "Papertrail", role: "Bookkeeping", accent: ["#b69cff", "#5be7c4", "#2a1a6b"],
    glyph: '<path d="M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21Z"/><path d="M10 8h4M10 12h4"/>',
    kicker: ["Papertrail", "2026 VAT return", "1,184 scans", "60 checked by you"],
    question: "Which reader should file our <em>2026 expenses</em>?",
    sources: O.sources,
    panels: [
      { id: "scan", title: "Scan", sub: "6 of your 60", tag: "Labelled", wait: "Opening your labels…", component: "document.facsimile@3", binding: "labels.scan(i) → fields[8].box", source: "Labelled set · 480 fields", origin: "saved", more: scanMore },
      { id: "matrix", title: "Readers compared", sub: "On your 60 checked scans", tag: "Measured", wait: "Running three readers…", component: "compare.readers@4 · L1 fieldmatrix", binding: "runs[method][scan].fields → labels", source: "Reader runs · 3 × 60 scans", origin: "saved", more: matrixMore },
      { id: "curve", title: "Time vs. errors", sub: "1,184 scans", tag: "Estimated", wait: "Estimating the year…", component: "tradeoff.curve@2", binding: "curve(method, threshold) · calibration on labels", source: "Computed on this computer", origin: "new", more: curveMore },
      { id: "route", title: "Proposed route", sub: "1,184 scans", wait: "Drafting a route…", component: "flow.sankey@3", binding: "route(threshold, cloud) → counts", source: "Proposed by Athena · nothing runs until you sign", origin: "new", more: routeMore },
    ],
    build(c) {
      watchers.forEach(ro => ro.disconnect()); watchers = [];
      t = O.story.defaultThreshold; cloud = true; doc = 0; signShown = false; curves = {};
      computeCurves();
      scanPanel(c); matrix(c); curvePanel(c); routePanel(c);
      renderPaper(c); paintCurve(c); paintRoute(c, .01);
    },
    leave() { watchers.forEach(ro => ro.disconnect()); watchers = []; },
    onFocus(id, on, c) {
      if (id === "scan") requestAnimationFrame(() => fitPaper(c));
      if (id === "matrix" && $(".cell.shown", c.body("matrix")) == null && $(".oc-sc.ok,.oc-sc.silent,.oc-sc.caught,.oc-sc.unsure", c.body("matrix"))) fillCells(c);
    },
    script: [
      { source: ["labels", "inbox"], reveal: "scan", look: "#p-scan", label: "60 checked scans", say: "Opening the 60 scans you checked: 480 fields with known answers, out of 1,184 for the year.", do: c => c.sleep(500).then(() => beam(c)), wait: 300 },
      { source: "runs", reveal: "matrix", look: "#p-matrix", label: "3 readers · same scan", say: "I ran three readers on each one. Here is what each of them read on the coffee slip.", do: c => c.sleep(900).then(() => flyAll(c)), wait: 400 },
      { look: c => strip(c, "cloud", 6), label: "Not on the page", say: "The cloud model wrote a total of 50.48. The slip says 50.40.",
        do: c => lightField(c, 6, "cloud", strip(c, "cloud", 6)), wait: 1300 },
      { look: "#p-scan", label: "Credit note · Fern Ltd", say: "Now the costly kind. This is a credit note: every amount is negative.", do: c => showDoc(c, 3, { fly: true }), wait: 200 },
      { look: c => strip(c, "tess", 6), label: "Minus signs lost", say: "Tesseract dropped every minus sign. The amounts still add up, so nothing looks wrong, and a refund would be filed as an expense.",
        do: c => lightField(c, 6, "tess", strip(c, "tess", 6)), wait: 1500 },
      { look: c => strip(c, "paddle", 6), label: "Caught by its sum check", say: "PaddleOCR lost one minus too, but its check saw that −90 − 18 is not 108 and marked the total unsure.",
        do: c => { unlight(c); lightField(c, 6, "paddle", strip(c, "paddle", 6)); }, wait: 1300 },
      { source: "rules", reveal: "curve", look: "#p-curve", label: "Estimating 1,184 scans", say: "Across the year, each reader trades your checking time against wrong amounts in the return.", do: c => { unlight(c); paintCurve(c, true); }, wait: 1200 },
      { reveal: "route", look: "#p-route", label: "PaddleOCR → cloud → you", say: "So I would route it: PaddleOCR here first, the cloud model only for unsure or handwritten scans with card numbers masked, the rest to you.", do: c => c.sleep(400).then(() => growRoute(c)), wait: 600 },
      { look: ".sigcard", label: "Needs your approval", say: `January’s ${O.JANUARY} scans would send ${O.batch(O.story.defaultThreshold, { cloud: true }).cloud} masked images to the cloud. That needs your approval.`, do: c => { signShown = true; sigPaint(c); }, wait: 300 },
    ],
    done(c) {
      const r = R();
      c.say(`At ${t.toFixed(2)} you review ${r.review} scans, about ${fmt.min(r.reviewHours * 60)}, and an estimated ${r.money.toFixed(0)} wrong amounts reach the return. Drag the bar to trade one for the other, or open any panel for the detail.`);
    },
    prompts: [
      { label: "Show the credit note", match: /credit|minus|sign|negative|fern|refund/i, async run(c, q) {
        c.say("The credit note from Fern Ltd, where the minus signs matter.", { you: q });
        await c.look("#p-scan", "Credit note");
        await showDoc(c, 3, { fly: true });
        const cell = strip(c, "tess", 6);
        await c.look(cell, "Tesseract · 108.00");
        lightField(c, 6, "tess", cell);
        await c.say(`Tesseract read 108.00 for a −108.00 credit, ${read("tess", 6).conf.toFixed(2)} sure. On your 60 scans it made ${meas.tess.moneyErrors} wrong amounts, and was sure of ${meas.tess.silentMoney} of them.`);
      } },
      { label: "What if I want fewer errors?", match: /fewer|strict|safer|error|0\.9[3-9]/i, async run(c, q) {
        c.say("Raising the bar to 0.94, so fewer scans are filed without a look.", { you: q });
        await c.look($(".thr", c.panel("curve")), "Bar 0.94");
        const from = t; await K.tween(c.fast ? 0 : 900, p => setT(c, from + (.94 - from) * p, { quiet: true }));
        setT(c, .94, { quiet: true });
        await c.look($(".mk-route", c.panel("curve")), "Route at 0.94");
        const r = R();
        await c.say(`At 0.94 you review ${fmt.int(r.review)} scans, about ${fmt.min(r.reviewHours * 60)}, to bring wrong amounts down to about ${r.money.toFixed(0)}. PaddleOCR is already well calibrated, so most of the extra time buys little.`);
      } },
      { label: "Keep everything on this computer", match: /local|cloud|private|computer|device|leave|offline/i, async run(c, q) {
        c.say("Turning the cloud fallback off. Unsure and handwritten scans come to you instead.", { you: q });
        await c.look("#p-route", "No cloud");
        setCloud(c, false);
        await c.sleep(700);
        const r = R(), on = O.route(t);
        await c.look($(".oc-rl2", c.panel("route")), `${r.review} for you`);
        await c.say(`Nothing leaves this computer. You review ${fmt.int(r.review)} scans instead of ${fmt.int(on.review)}, about ${fmt.min(r.reviewHours * 60)}. The January run now stays local.`);
      } },
      { label: "Which fields fail most?", keepFocus: true, match: /field|fail|worst|most|weak/i, async run(c, q) {
        c.say("Looking for each reader’s weakest field on your 60 scans.", { you: q });
        const worst = O.methods.map(m => { const pf = meas[m.id].perField; const f = pf.indexOf(Math.min(...pf)); return { m, f, v: pf[f] }; });
        if (doc !== 4) { if (c.focused) await c.unfocus(); await showDoc(c, 4, { fly: !c.fast }); }
        c.focus("matrix");
        fillCells(c);
        await c.sleep(500);
        for (const w of worst) {
          const cell = $(`.cell[data-m="${w.m.id}"][data-f="${w.f}"]`, c.panel("matrix"));
          cell.classList.add("pulse"); c.later(() => cell.classList.remove("pulse"), 4000);
          await c.look(cell, `${w.m.short} · ${O.fields[w.f].label} ${fmt.pct(w.v)}`, { ms: c.fast ? 0 : 600 });
          await c.sleep(500);
        }
        await c.say(worst.map(w => `${w.m.short}: ${O.fields[w.f].label.toLowerCase()} (${fmt.pct(w.v)} right)`).join(". ") + ". Handwritten dates, like on this taxi receipt, are why I send those scans to the cloud model.");
      } },
    ],
    onAsk(text, refs, c, q) {
      const cell = refs[0]?.closest?.(".cell,.oc-sc");
      if (cell) { const m = cell.dataset.m, f = +cell.dataset.f, r = read(m, f); c.say(`${O.methods[O.M[m]].short} read “${r.v}” for ${O.fields[f].label.toLowerCase()}, ${r.conf.toFixed(2)} sure; the scan says “${O.exemplars[doc].truth[f]}”.`, { you: q }); openField(c, f, "matrix"); return true; }
      const box = refs[0]?.closest?.(".fx");
      if (box) { const f = +box.dataset.f; const right = O.methods.filter(m => read(m.id, f).ok).map(m => m.short); c.say(`${O.fields[f].label}: ${right.length ? right.join(" and ") + " read it right" : "no reader got it right"} on this scan.`, { you: q }); lightField(c, f, null); return true; }
      return false;
    },
    onSigned(it, c) { c.toast(cloud ? "Approved for January only. Simulated: no image left this computer." : "Queued on this computer. Simulated."); },
  });
})();
