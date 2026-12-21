"use strict";
// Lumen · Relay: can we ship on 18 March? A forecast you can steer, on a stage Athena composes.
(() => {
  const R = W.relay, { h, svg, fmt, $, $$ } = K;
  let on = {}, res = null, base = null, imp = {}, worker = null, maraShown = false;
  const BAND = [10, 28];
  const NODES = {
    platform: [147, 40], identity: [62, 122], storage: [232, 122], sync: [62, 214],
    desktop: [40, 312], mobile: [147, 312], observability: [254, 312], rollout: [147, 410],
  };
  const SHIP = [147, 500];
  const RELATED = { flaky: "sync", crash: "sync", p1: "desktop", restore: "storage", paging: "observability" };
  // L0 reads at a glance; full labels, sources and logs open at L1 and L2.
  const SHORT = { flaky: "Flaky tests", crash: "Crash-free", p1: "Open P1 bugs", restore: "Restore drill", paging: "Paging" };
  const EFFECT = {
    descope: "Sync loses 3 points and Desktop loses 3, two of them work that waited on Sync.",
    lend: "Sync works 40% faster for 10 working days. Storage works at 55% for the same 10 days.",
    mobileBeta: "Mobile loses 4 points, two of them work that waited on Sync.",
    canary: "Rollout loses 1 point that waited on the other streams.",
    freeze: "New scope appears with an 8% chance per stream per week instead of 30%.",
  };
  const AGENT_STATE = { testing: "Testing", waiting: "Waiting", done: "Done" };

  function compute() { res = R.simulate(on); }
  const day = d => R.fmtDay(res.dateOf(d));

  // ---------- critical path web ----------
  function web(c) {
    const body = c.body("web");
    const s = svg("svg", { viewBox: "0 0 294 540", class: "web" });
    const edges = [];
    for (const st of R.streams) for (const d of st.deps) edges.push([d, st.id]);
    edges.push(["rollout", "ship"]);
    const P = id => (id === "ship" ? SHIP : NODES[id]);
    const eg = svg("g", { class: "edges" });
    for (const [a, b] of edges) {
      const [x1, y1] = P(a), [x2, y2] = P(b);
      const my = (y1 + y2) / 2;
      eg.append(svg("path", { d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`, "data-a": a, "data-b": b }));
    }
    s.append(eg);
    const ng = svg("g", { class: "nodes" });
    for (const st of R.streams) {
      const [x, y] = NODES[st.id];
      const frac = st.done / (st.done + st.remaining);
      const C = 2 * Math.PI * 19;
      const g = svg("g", { class: "node" + (st.remaining ? "" : " done"), transform: `translate(${x},${y})`, "data-id": st.id, tabindex: 0, role: "button", "aria-label": st.name, "data-ref": st.name });
      g.append(svg("circle", { class: "glow", r: 30 }), svg("circle", { class: "disc", r: 19 }), svg("circle", { class: "track", r: 19 }),
        svg("circle", { class: "arc", r: 19, "stroke-dasharray": `${C * frac} ${C}`, transform: "rotate(-90)" }));
      g.append(svg("text", { class: "inner", y: 4 }, st.remaining ? String(st.remaining) : "✓"));
      g.append(svg("text", { class: "name", y: 36 }, st.name), svg("text", { class: "when", y: 49 }, ""));
      g.append(svg("g", { class: "crit", transform: "translate(15,-22)" }, svg("rect", { x: 0, y: -9, width: 34, height: 16, rx: 8 }), svg("text", { x: 17, y: 3 }, "")));
      g.addEventListener("click", () => c.drill(st.name, streamRec(st), { from: g }));
      g.addEventListener("keydown", e => { if (e.key === "Enter") c.drill(st.name, streamRec(st), { from: g }); });
      ng.append(g);
    }
    const ship = svg("g", { class: "ship", transform: `translate(${SHIP[0]},${SHIP[1]})` },
      svg("rect", { x: -13, y: -13, width: 26, height: 26, rx: 5, transform: "rotate(45)" }),
      svg("text", { x: 26, y: -2, class: "name", "text-anchor": "start" }, "Ship"), svg("text", { x: 26, y: 12, class: "when", "text-anchor": "start" }, ""));
    ng.append(ship);
    s.append(ng);
    body.append(s, h("div.legend", h("span", h("i.l1"), "Sets the date"), h("span", h("i.l2"), "Points left"), h("span", h("i.l3"), "Done")));
  }
  function paintWeb(c) {
    const s = $(".web", c.panel("web")); if (!s) return;
    for (const p of $$(".edges path", s)) {
      const k = p.dataset.b === "ship" ? 1 : Math.min(res.criticality[p.dataset.a] || 0, res.criticality[p.dataset.b] || 0);
      p.style.strokeWidth = 1 + 3.2 * k; p.style.opacity = .16 + .84 * k;
      p.classList.toggle("hot", k > .5);
    }
    for (const g of $$(".node", s)) {
      const id = g.dataset.id, k = res.criticality[id] || 0, st = R.byId[id];
      g.style.setProperty("--k", k);
      g.classList.toggle("hot", k > .5);
      $(".crit text", g).textContent = Math.round(k * 100) + "%";
      $(".crit", g).style.opacity = k > .02 && st.remaining ? 1 : 0;
      $(".when", g).textContent = st.remaining ? "≈ " + R.fmtDay(res.dateOf(res.streamMedian[id])) : st.owner;
    }
    $(".ship .when", s).textContent = "≈ " + day(res.p50);
  }
  function detail(c, st, g) {
    const rows = (st.open || []).map(([code, t, pts, who]) => h("div.oi", h("span.mono.muted", code), h("span", t), h("span.mono", pts + " pt"), who ? h("span.pill.accent", "worker") : null));
    c.pop(g, h("div", h("h4", st.name + " · " + st.owner),
      h("div.muted", { style: { fontSize: "12.5px", marginBottom: "10px" } }, st.gate + ". " + st.note),
      h("div.kvrow", h("div.kv", h("span.k", "Points left"), h("span.v", st.remaining)), h("div.kv", h("span.k", "Sets the date in"), h("span.v", fmt.pct(res.criticality[st.id] || 0))), h("div.kv", h("span.k", "Likely done"), h("span.v", st.remaining ? R.fmtDay(res.dateOf(res.streamMedian[st.id])) : "Done"))),
      rows.length ? h("div.ois", rows) : null), { w: 360 });
  }

  // ---------- L1 detail columns and L2 records ----------
  const from = t => h("div.from", t);
  function streamRec(st) {
    return h("div.rl-rec",
      h("div.stats", h("div.stat", h("small", "Points left"), h("b", String(st.remaining))),
        h("div.stat", h("small", "Sets the date"), h("b", fmt.pct(res.criticality[st.id] || 0))),
        h("div.stat", h("small", "Likely done"), h("b", st.remaining ? day(res.streamMedian[st.id]) : "Done"))),
      h("h5", "Gate · " + st.gate), h("p", st.note),
      st.deps.length ? h("p", h("b", "Waits on "), st.deps.map(d => R.byId[d].name).join(", "), ". Owner: " + st.owner + ".") : h("p", "Owner: " + st.owner + "."),
      (st.open || []).length ? h("div", h("h5", "Open issues"), h("div.rows", st.open.map(([code, t, pts, who]) => h("div.row", h("span", h("b", code + " · " + t), who ? h("small", "A coding worker is on it in a sandbox") : null), h("span.mono", pts + " pt"))))) : null,
      h("h5", "Points finished per week, last 8 weeks"), h("div.rl-spark", { html: K.spark(st.history, { w: 320, h: 46 }) }), h("p.mono.muted", st.history.join(" · ")),
      from("Tracker export · fictional · read-only"));
  }
  function moreWeb(c) {
    return h("div.rl-more",
      h("p.lead", "Each ring is a stream of work. The number is points left; the badge is how often that stream sets the ship date across 2,000 simulated schedules."),
      h("h5", "Streams"),
      h("div.rows", R.streams.map(st => h("button.row", { type: "button", on: { click: () => c.drill(st.name, streamRec(st)) } },
        h("span", h("b", st.name), h("small", `${st.owner} · ${st.remaining ? st.remaining + " points left" : "done"} · sets the date in ${fmt.pct(res.criticality[st.id] || 0)} of runs`)),
        h("span.mono", st.remaining ? "≈ " + day(res.streamMedian[st.id]) : "✓")))),
      from("Tracker · 214 issues · read-only"));
  }
  function moreForecast() {
    return h("div.rl-more",
      h("p.lead", `${fmt.pct(res.p)} of 2,000 simulated schedules ship by Thu 18 March.`),
      h("div.stats", [["Earliest · 10%", res.p10], ["Most likely", res.p50], ["Promise · 85%", res.p85], ["Late case · 95%", res.p95]].map(([k, d]) => h("div.stat", h("small", k), h("b", day(d))))),
      h("h5", "How it works"),
      h("ul.dots", h("li", "Each run replays the coming weeks day by day. Every stream finishes work at a pace drawn from one of its last 8 real weeks."),
        h("li", "A stream waits for the streams it depends on, except work that can start early."),
        h("li", "New scope turns up with a 30% chance per stream per week, 8% with scope frozen."),
        h("li", "Levers change the same runs, so a difference between two forecasts comes from the lever, not from noise.")),
      h("h5", "Not included"), h("p", "Holidays and sick days beyond what the 8 weeks already contain, and work that isn't in the tracker."),
      from("Tracker history · computed on this computer · simulated"));
  }
  function leverRec(l) {
    return h("div.rl-rec",
      h("div.stats", h("div.stat", h("small", "Change in the chance of 18 Mar"), h("b", { class: (imp[l.id] ?? 0) > .02 ? "good" : (imp[l.id] ?? 0) < -.02 ? "bad" : "" }, fmt.pp(imp[l.id] ?? 0))), h("div.stat", h("small", "Owner"), h("b", l.owner))),
      h("h5", "What it changes in the model"), h("p", EFFECT[l.id] || ""),
      h("h5", "What it costs"), h("p", l.cost),
      from("Proposed by Athena · owner's calendar checked · simulated"));
  }
  function moreLevers(c) {
    const picked = R.levers.filter(l => on[l.id]);
    return h("div.rl-more",
      h("p.lead", "Changes your leads could make, each tested against the same 2,000 runs."),
      h("h5", "Selected now"), h("p", picked.length ? `${picked.map(l => l.short).join(" and ")}: ${fmt.pct(res.p)} for 18 March, against ${fmt.pct(base.p)} as planned.` : `Nothing yet. As planned: ${fmt.pct(base.p)} for 18 March.`),
      h("h5", "Each lever"),
      h("div.rows", R.levers.map(l => h("button.row", { type: "button", on: { click: () => c.drill(l.short, leverRec(l)) } },
        h("span", h("b", l.label), h("small", l.owner + " · " + l.cost)), h("span.mono", fmt.pp(imp[l.id] ?? 0))))),
      from("Impact = the chance with the lever minus without it, on top of what is selected"));
  }
  function signalRec(s) {
    const worse = s.better === "lower" ? s.now > s.target : s.now < s.target;
    return h("div.rl-rec",
      h("div.stats", h("div.stat", h("small", "Now"), h("b", { class: worse ? "bad" : "good" }, s.now + s.unit)), h("div.stat", h("small", "Goal"), h("b", s.target + s.unit))),
      h("p", s.detail + "."),
      h("h5", "Last 14 days"), h("div.rl-spark", { html: K.spark(s.series, { w: 320, h: 54, target: s.target, cls: worse ? "bad" : "good" }) }),
      h("p.mono.muted", s.series.join(" · ")),
      from(s.source + " · read-only · fictional"));
  }
  function moreSignals(c) {
    return h("div.rl-more",
      h("p.lead", "Risks the tracker doesn't show: tests that flip, crashes in the beta, and drills that miss their goal."),
      h("div.rows", R.signals.map(s => h("button.row", { type: "button", on: { click: () => c.drill(s.label, signalRec(s)) } },
        h("span", h("b", s.label), h("small", s.source + " · goal " + s.target + s.unit + " · " + s.detail)), h("span.mono", s.now + s.unit)))),
      from("CI · beta telemetry · runbooks"));
  }
  function agentRec(a) {
    return h("div.rl-rec",
      h("p", h("b", a.task), "."),
      h("div.stats", h("div.stat", h("small", "State"), h("b", AGENT_STATE[a.state] || a.state)), a.tests ? h("div.stat", h("small", "Tests"), h("b", `${a.tests[0]}/${a.tests[1]}`)) : null, h("div.stat", h("small", "Cost"), h("b", a.cost ? "est. " + fmt.usd(a.cost) : "Free"))),
      a.files ? h("div", h("h5", "Files changed"), h("pre.record", a.files.join("\n") + `\n+${a.diff[0]} −${a.diff[1]} · base ${a.base}`)) : null,
      h("h5", "Latest log line"), h("pre.record", a.line),
      from(a.engine));
  }
  function moreAgents(c) {
    return h("div.rl-more",
      h("p.lead", "Workers fix code in a sandbox while you decide. Nothing they do reaches the release branch without your signature."),
      h("div.rows", R.agents.map(a => h("button.row", { type: "button", on: { click: () => c.drill(a.role, agentRec(a)) } },
        h("span", h("b", a.role), h("small", a.engine + " · " + a.task)), h("span.mono", AGENT_STATE[a.state] || a.state)))),
      h("h5", "Guardrails"),
      h("ul.dots", h("li", "Workers run in a disposable copy of the repository on this computer, without production credentials."),
        h("li", "A separate reviewer reruns the tests in a clean checkout with read-only tools."),
        h("li", "Every merge waits for your signature. Merging never deploys.")),
      from("Local service · simulated"));
  }

  // ---------- forecast ----------
  function forecast(c) {
    const body = c.body("forecast");
    const dial = h("div.dial", { "data-ref": "Ship chance" },
      h("div.ringwrap", { html: `<svg viewBox="0 0 160 160"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--a1)"/><stop offset="1" stop-color="var(--a2)"/></linearGradient></defs><circle class="rt" cx="80" cy="80" r="70"/><circle class="rticks" cx="80" cy="80" r="62"/><circle class="rv" cx="80" cy="80" r="70" transform="rotate(-90 80 80)"/></svg>` },
        h("div.rnum", h("span.pv.num", "0"), h("small", "%"))),
      h("div.rcap", "chance to ship by", h("b", " Thu 18 Mar")));
    const histW = 440, histH = 120;
    const hist = h("div.hist", { "data-ref": "Ship-date distribution" });
    const sv = svg("svg", { viewBox: `0 0 ${histW} ${histH + 26}`, class: "hs" });
    hist.append(sv, h("canvas.drops", { width: histW * 2, height: (histH + 26) * 2 }));
    const stats = h("div.fstats",
      h("div.kv", h("span.k", "Earliest · 10%"), h("span.v.num.s-p10", "—")),
      h("div.kv", h("span.k", h("i.dotp50"), "Most likely"), h("span.v.num.s-p50", "—")),
      h("div.kv", h("span.k", h("i.dotp85"), "Promise · 85%"), h("span.v.num.s-p85", "—")),
      h("div.kv", h("span.k", "Simulated runs"), h("span.v.num.s-n", "0")));
    body.append(h("div.fgrid", dial, h("div.fright", hist, stats)));
    body._hist = { sv, histW, histH };
  }
  function bins(r) { const out = []; for (let d = BAND[0]; d <= BAND[1]; d++) out.push(r.hist[d] || 0); return out; }
  function paintForecast(c, frac = 1) {
    frac = Math.max(0, Math.min(1, frac));
    const body = c.body("forecast"); if (!body._hist) return;
    const { sv } = body._hist;
    const histH = body._hist.histH = c.panel("forecast").classList.contains("focus") ? 250 : 120;
    const histW = body._hist.histW = Math.max(360, sv.parentElement.clientWidth || 440);
    sv.setAttribute("viewBox", `0 0 ${histW} ${histH + 26}`);
    const cvs = $(".drops", body); if (cvs.width !== histW * 2) { cvs.width = histW * 2; cvs.height = (histH + 26) * 2; }
    const b = bins(res), bb = base ? bins(base) : null;
    const max = Math.max(...b, ...(bb || [0]), 1);
    const n = b.length, bw = histW / n;
    const x = i => i * bw;
    const yv = v => histH - (v / max) * (histH - 18) * frac;
    sv.replaceChildren();
    // grid
    for (let g = 1; g <= 3; g++) sv.append(svg("line", { class: "hg", x1: 0, x2: histW, y1: histH - g * (histH - 18) / 3, y2: histH - g * (histH - 18) / 3 }));
    const ti = res.targetDay - BAND[0];
    sv.append(svg("rect", { class: "late", x: x(ti + 1), y: 0, width: histW - x(ti + 1), height: histH }));
    b.forEach((v, i) => {
      const d = i + BAND[0];
      sv.append(svg("rect", { class: "hb" + (d <= res.targetDay ? " in" : ""), x: x(i) + 2, width: bw - 4, y: yv(v), height: histH - yv(v), rx: 3 }));
    });
    if (bb && Object.values(on).some(Boolean)) {
      let d = `M0,${histH}`;
      bb.forEach((v, i) => { d += `L${x(i)},${yv(v)}L${x(i + 1)},${yv(v)}`; });
      sv.append(svg("path", { class: "ghost", d: d + `L${histW},${histH}` }));
    }
    const tx = x(ti + 1);
    sv.append(svg("line", { class: "tline", x1: tx, x2: tx, y1: 6, y2: histH }), svg("text", { class: "tlab", x: tx - 6, y: 14, "text-anchor": "end" }, "Target 18 Mar"));
    const mark = (d, cls) => { const i = d - BAND[0]; if (i < 0 || i >= n) return; const mx = x(i) + bw / 2, top = yv(b[i]); sv.append(svg("line", { class: "mk " + cls, x1: mx, x2: mx, y1: top - 4, y2: top - 16 }), svg("circle", { class: "mkd " + cls, cx: mx, cy: top - 19, r: 3.2 })); };
    // axis: label each Monday
    for (let i = 0; i < n - 2; i++) { const dt = res.dateOf(i + BAND[0]); if (dt.getDay() === 1) sv.append(svg("text", { class: "ax", x: x(i) + 2, y: histH + 21 }, R.fmtDay(dt))); }
    mark(res.p50, "p50"); mark(res.p85, "p85");
  }
  function paintStats(c, anim = true) {
    const p = c.panel("forecast"); if (!p) return;
    K.count($(".pv", p), Math.round(res.p * 100), v => Math.round(v), anim ? 900 : 0);
    const C = 2 * Math.PI * 70;
    $(".rv", p).style.strokeDasharray = `${C * res.p} ${C}`;
    $(".s-p10", p).textContent = day(res.p10);
    $(".s-p50", p).textContent = day(res.p50);
    $(".s-p85", p).textContent = day(res.p85);
    $(".dial", p).classList.toggle("ok", res.p >= .8);
  }
  async function buildDrops(c) {
    const body = c.body("forecast");
    const cv = $(".drops", body), g = cv.getContext("2d");
    const { histW, histH } = body._hist;
    const b = bins(res), total = K.sum(b);
    const pick = () => { let r = Math.random() * total; for (let i = 0; i < b.length; i++) { r -= b[i]; if (r <= 0) return i; } return b.length - 1; };
    const col = getComputedStyle(document.documentElement).getPropertyValue("--a1").trim() || "#5be7ff";
    const drops = [];
    const T = c.fast ? 0 : 2200, t0 = performance.now();
    const nEl = $(".s-n", c.panel("forecast"));
    if (!T) { paintForecast(c, 1); nEl.textContent = fmt.int(res.trials); return; }
    await new Promise(done => {
      const frame = now => {
        const t = (now - t0) / T;
        if (t < 1) for (let k = 0; k < 5; k++) drops.push({ i: pick(), x0: Math.random() * histW, born: now });
        g.clearRect(0, 0, cv.width, cv.height);
        g.save(); g.scale(2, 2);
        for (const d of drops) {
          const a = (now - d.born) / 700; if (a > 1) continue;
          const bw = histW / b.length, tx = d.i * bw + bw / 2 + (Math.random() - .5) * 2;
          const e = 1 - Math.pow(1 - a, 3);
          const x = d.x0 + (tx - d.x0) * e, y = -6 + (histH - 10) * a * a;
          g.globalAlpha = 1 - a * .7; g.fillStyle = col; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill();
        }
        g.restore();
        paintForecast(c, Math.min(1, t));
        nEl.textContent = fmt.int(Math.min(res.trials, Math.round(res.trials * Math.min(1, t))));
        if (t < 1.35) requestAnimationFrame(frame); else { g.clearRect(0, 0, cv.width, cv.height); paintForecast(c, 1); nEl.textContent = fmt.int(res.trials); done(); }
      };
      requestAnimationFrame(frame);
    });
  }

  // ---------- levers ----------
  function levers(c) {
    const body = c.body("levers");
    const list = h("div.levers");
    for (const l of R.levers) {
      const tg = h("button.toggle", { type: "button", role: "switch", "aria-checked": "false", "aria-label": l.label });
      const row = h("div.lever", { data: { id: l.id, ref: l.short } }, tg,
        h("button.lt", { type: "button", title: l.label + " · " + l.cost, on: { click: () => c.drill(l.short, leverRec(l), { from: row }) } }, h("div.ll", h("span.s", l.short), h("span.f", l.label)), h("div.lc", l.cost)),
        h("span.own", l.owner),
        h("span.imp.num", "…"));
      tg.addEventListener("click", () => setLever(c, l.id, !on[l.id]));
      list.append(row);
    }
    body.append(list);
  }
  async function setLever(c, id, val, { quiet = false } = {}) {
    on = { ...on, [id]: val };
    const row = $(`.lever[data-id="${id}"]`, c.panel("levers"));
    $(".toggle", row).setAttribute("aria-checked", String(val));
    row.classList.toggle("on", val);
    const before = res.p;
    compute();
    paintForecast(c); paintStats(c); paintWeb(c); paintMara(c);
    c.panel("forecast").classList.add("lit"); setTimeout(() => c.panel("forecast")?.classList.remove("lit"), 900);
    setTimeout(() => { imp = R.impacts(on); paintImpacts(c); }, 30);
    if (!quiet) {
      const d = res.p - before;
      const l = R.levers.find(x => x.id === id);
      c.say(`${val ? "With" : "Without"} “${l.short.toLowerCase()}”, the chance of 18 March is ${fmt.pct(res.p)} (${fmt.pp(d)}). ${res.criticality.storage > .5 ? "Storage now sets the date." : "Sync engine still sets the date in " + fmt.pct(res.criticality.sync) + " of runs."}`);
    }
  }
  function paintImpacts(c) {
    for (const row of $$(".lever", c.panel("levers"))) {
      const v = imp[row.dataset.id] ?? 0, el = $(".imp", row);
      el.textContent = fmt.pp(v);
      el.className = "imp num " + (v > .02 ? "good" : v < -.02 ? "bad" : "muted");
    }
  }

  // ---------- signals ----------
  function signals(c) {
    const body = c.body("signals");
    body.append(h("div.sigs", R.signals.map(s => {
      const worse = s.better === "lower" ? s.now > s.target : s.now < s.target;
      const row = h("div.sg", { data: { id: s.id, ref: s.label }, title: `${s.label} · ${s.source} · ${s.detail}`, on: { click: () => c.drill(s.label, signalRec(s), { from: row }) } },
        h("div.sl", h("div", h("span.s", SHORT[s.id] || s.label), h("span.f", s.label)), h("small", s.source)),
        h("div", { html: K.spark(s.series, { w: 86, h: 22, target: s.target, cls: worse ? "bad" : "good" }) }),
        h("div.sv", h("b.num", { class: worse ? "bad" : "good" }, (s.id === "crash" ? s.now.toFixed(2) : s.now) + s.unit), h("small", "goal " + s.target + s.unit)));
      row.addEventListener("mouseenter", () => { if (c.focused) return; c.clearThreads(); const n = $(`.node[data-id="${RELATED[s.id]}"]`, c.panel("web")); if (n) c.thread(row, n, { to: "r" }); });
      row.addEventListener("mouseleave", () => c.clearThreads());
      return row;
    })));
  }

  // ---------- agents ----------
  function agents(c) {
    const body = c.body("agents");
    const w = R.agents[0];
    const ticks = h("div.ticks", Array.from({ length: w.tests[1] }, (_, i) => h("i", { class: i < w.tests[0] ? "ok" : "" })));
    const wl = h("div.alog.mono", w.line);
    const wcard = h("div.ag.work", { data: { ref: "Coding worker" } },
      h("div.ah", h("span.ad.run"), h("b", w.role), h("span.muted", w.engine)),
      h("div.at", w.task), ticks,
      h("div.am.mono", h("span.tc", `${w.tests[0]}/${w.tests[1]} tests`), h("span", `${w.minutes} min`), h("span", `est. ${fmt.usd(w.cost)}`), h("span", h("span.good", "+" + w.diff[0]), " ", h("span.bad", "−" + w.diff[1]))),
      wl);
    const r = R.agents[1], t = R.agents[2];
    const rcard = h("div.ag.rev", { title: r.line, on: { click: () => c.drill(r.role, agentRec(r), { from: rcard }) } }, h("div.ah", h("span.ad.wait"), h("b", r.role), h("span.muted", r.engine), h("span.ast", "Waiting")), h("div.alog.mono", r.line));
    const tcard = h("div.ag.tri", { title: t.line, on: { click: () => c.drill(t.role, agentRec(t), { from: tcard }) } }, h("div.ah", h("span.ad.ok"), h("b", t.role), h("span.muted", t.engine), h("span.ast", "Done")), h("div.alog.mono", t.line));
    body.append(h("div.ags", wcard, rcard, tcard));
    worker = { ticks, wl, wcard, rcard, tc: $(".tc", wcard) };
  }
  function finishWorker(c) {
    if (!worker || worker.finished) return;
    worker.finished = true;
    const last = $$("i:not(.ok)", worker.ticks);
    last.forEach((t, i) => c.later(() => t.classList.add("ok"), 300 + i * 500));
    c.later(() => {
      worker.tc.textContent = "16/16 tests";
      K.type(worker.wl, "All 16 pass with the outbox drained before replay. Handing to review.", 90);
      $(".ad", worker.wcard).className = "ad ok";
      $(".ad", worker.rcard).className = "ad run"; $(".ast", worker.rcard).textContent = "Reviewing";
      K.type($(".alog", worker.rcard), "Clean checkout at a3f9c21. Re-running all 16 tests and reading the diff…", 90);
    }, 1500);
    c.later(() => {
      $(".ad", worker.rcard).className = "ad ok"; $(".ast", worker.rcard).textContent = "Done";
      K.type($(".alog", worker.rcard), "Tests pass from scratch. One note: the retry limit is hard-coded (merge.rs:212).", 90);
      c.sign({ id: "merge", title: "Merge R-428 into release/1.0", meta: "Patch · reviewed · +84 −19",
        fields: [["Repository", "relay · release/1.0"], ["Base", "a3f9c21 (unchanged)"], ["Change", "3 files · +84 −19"], ["Checks", "16/16 in worker · 16/16 in clean review"]],
        checks: [{ t: "Base revision did not move while the worker ran" }, { t: "Reviewer used read-only tools and a fresh checkout" }, { t: "Retry limit is hard-coded at merge.rs:212. Reviewer suggests a follow-up, not a blocker.", warn: true }, { t: "Merging does not deploy. Rollout stays a separate decision." }],
        action: "Hold to merge", note: "Merging changes your repository. Simulated here." });
      c.toast("The patch passed an independent review and is waiting for your signature.");
    }, 7500);
  }

  // ---------- reply to Mara ----------
  function paintMara(c) {
    if (!maraShown) return;
    c.sign({ id: "mara", title: "Reply to Mara Okafor", meta: "Mail · drafted in your voice", body: R.draft(res),
      fields: [["From", "Kai · studio mail"], ["To", "Mara Okafor, Lumio"], ["Thread", "“Launch date?” · " + R.mail.received], ["Basis", `${fmt.pct(res.p)} by 18 Mar · 85% by ${day(res.p85)}`]],
      checks: [{ t: "Your twin may propose a date. It never promises one. You sign." }, { t: "Mara is a known recipient in this thread. No one else is copied." }, { t: "Mentions no price, contract term or internal names." }, { t: "The draft follows the levers you choose. Edit it freely." }],
      action: "Hold to sign and send", after: "Queued in your outbox on this computer. Simulated: nothing was sent." });
  }

  L.scene({
    id: "relay", name: "Relay", role: "Release lead", accent: ["#5be7ff", "#8c7cff", "#12306e"],
    glyph: '<path d="M4 8h12l-3-3M20 16H8l3 3"/>',
    kicker: ["Relay", "Release 1.0", "Wed 24 Feb", "16 working days to target"],
    question: "Can we ship 1.0 on <em>18 March</em>?",
    sources: R.sources,
    panels: [
      { id: "web", title: "Critical path", sub: "What sets the date", tag: "Tracker", more: c => moreWeb(c), wait: "Reading the tracker…", component: "dependency.web@2", binding: "tracker.streams → simulate().criticality", source: "Tracker · 214 issues", origin: "saved" },
      { id: "forecast", title: "Forecast", sub: "2,000 simulated schedules from 8 weeks of team pace", tag: "Simulation", more: () => moreForecast(), wait: "Simulating schedules…", component: "forecast.distribution@3", binding: "simulate(levers) → hist, p, p50, p85", source: "Tracker history · computed on device", origin: "saved" },
      { id: "levers", title: "Levers", sub: "Changes your leads could make, tested against the same runs", more: c => moreLevers(c), wait: "Testing changes…", component: "levers.list@1", binding: "levers × impacts(selection)", source: "Proposed by Athena · checked with owners’ calendars", origin: "new" },
      { id: "signals", title: "Signals", sub: "Last 14 days", tag: "CI · Beta", more: c => moreSignals(c), wait: "Checking CI and beta…", component: "signals.sparkrows@4", binding: "ci.flaky, beta.crashfree, tracker.p1, runbooks", source: "CI · Beta · Runbooks", origin: "saved" },
      { id: "agents", title: "Agents at work", sub: "In a sandbox", more: c => moreAgents(c), wait: "Checking workers…", component: "agents.lanes@2", binding: "workers.active(project)", source: "Local service", origin: "saved" },
    ],
    build(c) {
      on = {}; maraShown = false; worker = null;
      compute(); base = res;
      web(c); forecast(c); levers(c); signals(c); agents(c);
      paintWeb(c); paintStats(c, false); paintForecast(c, 0);
      imp = R.impacts(on); paintImpacts(c);
    },
    script: [
      { source: "tracker", reveal: "web", look: "#p-web", label: "Reading 214 issues", say: "Reading the tracker: eight streams, 59 points left, and who waits on whom.", wait: 500 },
      { source: ["ci", "beta", "runbooks"], reveal: "signals", look: "#p-signals", label: "CI · 1,682 runs", say: "Checking CI and the beta. Flaky tests doubled in two weeks, almost all in sync replay.", wait: 400 },
      { reveal: "forecast", look: "#p-forecast", label: "Simulating 2,000 schedules", say: "Simulating 2,000 schedules from each team’s real pace over the last eight weeks…", do: c => buildDrops(c).then(() => paintStats(c)), wait: 300 },
      { look: c => $('.node[data-id="sync"]', c.panel("web")), label: "Critical in 96% of runs", say: "As planned, 18 March has a 26% chance. The sync engine sets the date in almost every run.", do: c => { const n = $('.node[data-id="sync"]', c.panel("web")); c.thread($(".dial", c.panel("forecast")), n, { from: "l", to: "r" }); }, wait: 1300 },
      { reveal: "levers", look: "#p-levers", label: "Testing 5 changes", say: "I tested five changes your leads could make against the same 2,000 runs.", wait: 700 },
      { look: c => $('.lever[data-id="lend"] .imp', c.panel("levers")), label: "This one backfires", say: "Lending Diaz to Sync looks helpful, but it moves the critical path to Storage. It lowers the chance.", do: c => c.thread($('.lever[data-id="lend"]', c.panel("levers")), $('.node[data-id="storage"]', c.panel("web")), { to: "r" }), wait: 1500 },
      { reveal: "agents", look: "#p-agents", label: "Worker: 14/16 tests", say: "A coding worker is already patching the replay bug in a sandbox. 14 of 16 tests pass.", wait: 600 },
      { source: "mail", look: ".sigcard", label: "Needs your signature", say: "Mara asked you to confirm 18 March. I drafted a reply that proposes a date without promising one.", do: c => { maraShown = true; paintMara(c); }, wait: 400 },
    ],
    done(c) {
      c.say("As planned: 26% for 18 March. Descoping conflict UI and freezing scope takes it to about 90%. Your call.");
      c.later(() => finishWorker(c), 16000);
    },
    prompts: [
      { label: "Apply descope + freeze", match: /descope|freeze|apply|pick|90/i, async run(c, q) {
        c.say("Applying both: conflict UI moves to 1.1, and new scope waits until release.", { you: q });
        await c.look($('.lever[data-id="descope"]', c.panel("levers")), "Descope conflict UI");
        await setLever(c, "descope", true, { quiet: true }); await c.sleep(700);
        await c.look($('.lever[data-id="freeze"]', c.panel("levers")), "Freeze scope");
        await setLever(c, "freeze", true, { quiet: true }); await c.sleep(500);
        await c.look($(".dial", c.panel("forecast")), fmt.pct(res.p) + " by 18 Mar");
        await c.say(`With both, 18 March has a ${fmt.pct(res.p)} chance and you could promise ${day(res.p85)}. I updated the draft to Mara.`);
        c.rest();
      } },
      { label: "Why does lending Diaz hurt?", match: /diaz|lend|storage|hurt|backfire/i, async run(c, q) {
        c.say("Storage feeds Observability, and Observability gates Rollout.", { you: q });
        const web = c.panel("web");
        await c.look($('.node[data-id="storage"]', web), "Storage slows to 55%");
        c.thread($('.node[data-id="storage"]', web), $('.node[data-id="observability"]', web), { keep: false, from: "b", to: "t" });
        await c.sleep(900);
        await c.look($('.node[data-id="observability"]', web), "Paging rehearsal waits");
        c.thread($('.node[data-id="observability"]', web), $('.node[data-id="rollout"]', web), { from: "b", to: "r" });
        await c.say("Without Diaz, the restore work finishes about a week later, and the paging rehearsal waits on it. That chain then becomes the slowest path to Rollout.");
      } },
      { label: "What is left in Sync?", match: /sync|left|remain|open/i, async run(c, q) {
        c.say("Four items, ten points. One is with the worker right now.", { you: q });
        const n = $('.node[data-id="sync"]', c.panel("web"));
        await c.look(n, "Sync engine · 10 pts");
        c.thread(n, $(".ag.work", c.panel("agents")), { from: "r", to: "l" });
        await c.sleep(1400);
        c.drill("Sync engine", streamRec(R.byId.sync), { from: n });
      } },
      { label: "Finish the worker’s patch", match: /worker|patch|test|merge/i, async run(c, q) {
        c.say("Watching the worker finish, then the independent review.", { you: q });
        await c.look($(".ag.work", c.panel("agents")), "Worker · retrying");
        finishWorker(c);
      } },
    ],
    onAsk(text, refs, c, q) {
      const el = refs[0]?.closest?.(".node");
      if (el) { const st = R.byId[el.dataset.id]; c.say(`${st.name}: ${st.note} It sets the date in ${fmt.pct(res.criticality[st.id] || 0)} of runs.`, { you: q }); c.drill(st.name, streamRec(st), { from: el }); return true; }
      return false;
    },
    onSigned(it, c) { if (it.id === "mara") c.toast("Signed. The reply waits in your outbox on this computer. Simulated."); },
    onFocus(id, on, c) { if (id === "forecast") requestAnimationFrame(() => paintForecast(c)); },
    tools: c => [h("button.chip", { type: "button", on: { click: () => { for (const l of R.levers) if (on[l.id]) setLever(c, l.id, false, { quiet: true }); c.say("Back to the plan as it stands: " + fmt.pct(base.p) + " for 18 March."); } } }, "Reset levers")],
  });
})();
