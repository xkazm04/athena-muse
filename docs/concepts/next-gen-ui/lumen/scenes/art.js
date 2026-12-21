"use strict";
// Lumen · Eldervale: which guardian keeps the valley gate? Analysis lenses sweep across round 3.
// Layers. L0: every panel shows one figure and one line. L1 (focus): the full component at a readable size, with
// an explanation column. L2: the record behind a claim, opened from that column: a frame's measured palette,
// a bible rule, a roster guardian, the players' answers, a chat message.
(() => {
  const A = W.art, { h, fmt, $, $$ } = K;
  const P = A.recall.players;
  const LENSES = [
    { id: "color", label: "Colour", note: "As painted", line: "Only Grovekeeper sits inside the valley’s colours." },
    { id: "value", label: "Value", note: "Grayscale, four value steps", line: "In values Sunforged splits cleanest. Grovekeeper’s crown dissolves." },
    { id: "tiny", label: "64 px", note: "World-map size, 64 × 80 px", line: "At 64 px only Sunforged reads. Grovekeeper loses its antlers." },
    { id: "attention", label: "Attention", note: "Predicted gaze, simulated", line: "Sunforged holds one focus; the others split it. Simulated." },
    { id: "pins", label: "Notes", note: "Click a frame to pin a note", line: null },
  ];
  const lensOf = id => LENSES.find(l => l.id === id);
  const VERDICT = { grove: ["Keep · round 4", "keep"], ember: ["Borrow its light", "borrow"], tide: ["Move to Act 3", "move"] };
  const SHORT = { grove: "Keep", ember: "Borrow light", tide: "To Act 3" };
  const MARK = { pass: "✓", warn: "!", fail: "✕" };
  const WORD = { pass: "Passes", warn: "Partly", fail: "Fails" };
  let lens = "color", pins = [], disc = false, openId = null, verdicts = false, ready = false, readEst = false;

  const thumb = (g, cls = "gthumb") => h("span." + cls, { style: { backgroundImage: `url(${g.img.portrait})`, backgroundPosition: `${g.eye[0] * 100}% ${g.eye[1] * 100}%` } });
  const panel = id => L.ctx.panel(id);
  const card = id => $(`.gcard[data-id="${id}"]`, panel("tri"));
  // L1 columns are rebuilt in place when the state behind them changes; an open record (L2) stays.
  const more = make => h("div.ar-more", make());
  function remore(id, make) { const old = $(`:scope>.pm>.ar-more`, panel(id)); if (old) old.replaceWith(more(make)); }
  const row = (main, sub, side, on) => h("button.row", { type: "button", on: { click: on } }, h("span", h("b", main), sub ? h("small", sub) : null), side ? h("span.ar-side", side) : null);
  const kv = pairs => h("pre.record", pairs.map(([k, v]) => `${k.padEnd(10)}${v}`).join("\n"));

  // =====================================================================================
  // Round 3 · the three guardians under one lens
  // =====================================================================================
  function discMock() { return h("div.discmock", h("i.d1"), h("i.d2"), h("span.mocktag", "Mock-up · simulated")); }
  function layer(g, which) {
    const el = h("div.layer", { data: { lens: which } });
    const img = src => h("img", { src, alt: "", draggable: "false" });
    if (which === "color" || which === "pins") el.append(img(g.img.portrait));
    if (which === "value") el.append(h("img.valueimg", { src: g.img.portrait, alt: "", draggable: "false" }));
    if (which === "attention") {
      el.append(h("img.dim", { src: g.img.portrait, alt: "", draggable: "false" }));
      const heat = h("div.heat", { style: { background: g.attention.map(([x, y, r, w]) => `radial-gradient(circle at ${x * 100}% ${y * 100}%, rgba(255,226,150,${w}) 0, rgba(255,120,70,${w * .55}) ${r * 45}%, transparent ${r * 100}%)`).join(",") } });
      el.append(heat, ...g.attention.map(([x, y, , w, label]) => h("span.hot", { style: { left: x * 100 + "%", top: y * 100 + "%" } }, label + " " + Math.round(w * 100))));
    }
    if (which === "tiny") {
      const big = h("canvas.tinybig", { width: 64, height: 80 }), real = h("canvas.tinyreal", { width: 64, height: 80 });
      const im = new Image();
      im.onload = () => {
        for (const cv of [big, real]) {
          const x = cv.getContext("2d");
          x.imageSmoothingQuality = "high";
          x.drawImage(im, 0, 0, 64, 80);
          if (disc && g.id === "grove") {
            x.globalCompositeOperation = "overlay";
            let gr = x.createRadialGradient(32, 9, 0, 32, 9, 26); gr.addColorStop(0, "rgba(255,245,215,1)"); gr.addColorStop(.6, "rgba(255,225,170,.7)"); gr.addColorStop(1, "rgba(255,210,150,0)");
            x.fillStyle = gr; x.fillRect(0, 0, 64, 80);
            x.globalCompositeOperation = "screen";
            gr = x.createRadialGradient(32, 9, 0, 32, 9, 18); gr.addColorStop(0, "rgba(255,236,190,.5)"); gr.addColorStop(1, "rgba(255,236,190,0)");
            x.fillStyle = gr; x.fillRect(0, 0, 64, 80);
          }
        }
      };
      im.src = g.img.portrait;
      // The inset is the true on-screen size: 64 px on the window, whatever the stage scale.
      real.style.width = (64 / L.S.scale).toFixed(1) + "px"; real.style.height = (80 / L.S.scale).toFixed(1) + "px";
      el.append(big, h("div.tinyinset", real, h("span", "actual size")));
    }
    if (disc && g.id === "grove" && which !== "tiny") el.append(discMock());
    return el;
  }
  function pinLayer(g) {
    const pl = h("div.pinlayer", { data: { g: g.id } });
    const read = h("div.pinread");
    pins.filter(p => p.g === g.id).forEach((p, i) => {
      const b = h("button.pin", { type: "button", class: p.by === "You" ? "you" : "", style: { left: p.x * 100 + "%", top: p.y * 100 + "%" }, "aria-label": `Note ${i + 1}: ${p.text}` }, String(i + 1));
      const show = () => { read.replaceChildren(h("b", `${i + 1} · ${p.by}`), p.text); read.classList.add("on"); read.classList.toggle("top", p.y > .6); };
      const hide = () => read.classList.remove("on");
      b.addEventListener("click", e => e.stopPropagation());
      b.addEventListener("mouseenter", show); b.addEventListener("focus", show);
      b.addEventListener("mouseleave", hide); b.addEventListener("blur", hide);
      pl.append(b);
    });
    pl.append(read);
    return pl;
  }
  function paintPins() {
    for (const g of A.guardians) {
      const f = $(".frameimg", card(g.id));
      $(".pinlayer", f)?.remove();
      f.append(pinLayer(g));
    }
    paintLine(); paintBriefPanel();
  }
  const finding = (g, l = lens) => (disc && g.id === "grove" && l === "tiny" ? "With a backlit disc the antlers separate from the canopy. Rough mock-up." : g.notes[l === "pins" ? "color" : l]);
  function lineText() {
    if (lens === "pins") return `${pins.length} note${pins.length === 1 ? "" : "s"} pinned for round ${A.round + 1}. Click a frame to add one.`;
    if (lens === "color" && verdicts) return `${lensOf(lens).line} ${pins.length} notes are pinned.`;
    if (disc && lens === "tiny") return "With the borrowed disc, Grovekeeper reads at 64 px. Mock-up, est.";
    return lensOf(lens).line;
  }
  function paintLine() {
    const el = $(".ar-tline", panel("tri")); if (!el) return;
    el.replaceChildren(h("b", lensOf(lens).label), " ", lineText());
    el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap");
  }

  async function setLens(next, { stagger = 110 } = {}) {
    const c = L.ctx, p = panel("tri");
    lens = next;
    $$(".lensbar button[data-lens]", p).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lens === next)));
    p.classList.toggle("pinning", next === "pins");
    paintLine();
    remore("tri", triMore);
    const runs = A.guardians.map((g, i) => {
      const f = $(".frameimg", card(g.id)), old = $$(".layer", f), nl = layer(g, next);
      f.insertBefore(nl, $(".pinlayer", f) || $(".key", f));
      if (c.fast || card(g.id).hidden) { old.forEach(o => o.remove()); return Promise.resolve(); }
      const opts = { duration: 760, delay: i * stagger, easing: "cubic-bezier(.65,0,.25,1)", fill: "both" };
      const a = nl.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }], opts);
      const line = $(".sweepline", f);
      line.animate([{ left: "0%", opacity: 1 }, { left: "100%", opacity: 1 }], opts).finished.then(() => line.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" })).catch(() => {});
      return a.finished.then(() => { a.cancel(); nl.style.clipPath = ""; old.forEach(o => o.remove()); }).catch(() => {});
    });
    return Promise.all(runs);
  }

  function tri(c) {
    const body = c.body("tri");
    body.append(h("div", { html: `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="artValue" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".299 .587 .114 0 0 .299 .587 .114 0 0 .299 .587 .114 0 0 0 0 0 1 0"/><feComponentTransfer><feFuncR type="discrete" tableValues=".07 .3 .56 .88"/><feFuncG type="discrete" tableValues=".07 .3 .56 .88"/><feFuncB type="discrete" tableValues=".07 .3 .56 .88"/></feComponentTransfer></filter></svg>` }));
    const bar = h("div.lensbar", h("div.lenses", { role: "group", "aria-label": "Analysis lens" },
      LENSES.map(l => h("button", { type: "button", data: { lens: l.id }, title: l.note, "aria-pressed": String(l.id === lens), on: { click: () => { if (!ready) return; setLens(l.id); if (l.id === "pins") L.ctx.say(`Click anywhere on a frame to pin a note. Notes go straight into the round ${A.round + 1} brief.`); } } }, l.label))),
      h("button.back.chip", { type: "button", hidden: true, on: { click: () => closeG() } }, "← All three"));
    const cards = h("div.cards", { data: { mode: "grid" } });
    for (const g of A.guardians) {
      const sc = A.score(g.id);
      const f = h("div.frameimg", layer(g, "color"), h("i.sweepline"), h("span.key.mono", g.key), h("span.verdict"));
      f.addEventListener("click", e => onFrameClick(g, e, f));
      const fig = h("figure.gcard", { data: { id: g.id, ref: g.name }, tabindex: 0 }, f,
        h("figcaption",
          h("div.gn", h("b", g.name), h("span.ar-sc.mono", { class: sc.fail > 1 ? "bad" : sc.fail ? "warn" : "good", title: `${sc.pass} of ${A.rules.length} bible rules` }, `${sc.pass}/${A.rules.length}`)),
          h("div.pal", { title: "Measured palette" }, g.palette.map((hex, i) => h("i", { style: { background: hex, flex: g.share[i] } })))));
      fig.addEventListener("keydown", e => { if (e.key === "Enter" && e.target === fig && ready) open(g.id); });
      cards.append(fig);
    }
    cards.append(h("div.focusframes", { hidden: true }));
    body.append(bar, cards, h("p.ar-line.ar-tline"));
    // Cards are as wide as the panel allows, but never taller than the space above the caption.
    const size = () => {
      if (cards.dataset.mode !== "grid") return;
      const w = cards.clientWidth, hh = cards.clientHeight;
      if (w && hh) cards.style.setProperty("--cw", Math.floor(Math.min((w - 28) / 3, (hh - 50) * .8)) + "px");
    };
    new ResizeObserver(size).observe(cards);
    cards._size = size;
    paintLine();
  }
  function onFrameClick(g, e, f) {
    if (!ready || e.target.closest(".pin")) return;
    if (lens === "pins") { const r = f.getBoundingClientRect(); draftPin(g, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, f); }
    else open(g.id);
  }
  // A frame opens L1 on that guardian: portrait, vista and detail, with its findings beside them.
  function open(id) { L.ctx.focus("tri"); openG(id); }
  function draftPin(g, x, y, f) {
    $(".pindraft", L.ctx.frame)?.remove();
    const inp = h("input", { type: "text", placeholder: `Note for ${A.artist.name.split(" ")[0]}…`, "aria-label": "Note text", maxlength: 160 });
    const d = h("div.pindraft", { style: { left: x * 100 + "%", top: y * 100 + "%" } }, h("i"), inp);
    d.addEventListener("click", e => e.stopPropagation());
    inp.addEventListener("keydown", e => {
      e.stopPropagation();
      if (e.key === "Escape") d.remove();
      if (e.key === "Enter" && inp.value.trim()) { addPin({ g: g.id, x, y, by: "You", text: inp.value.trim() }); d.remove(); }
    });
    f.append(d); inp.focus();
  }
  function addPin(p) {
    pins.push(p);
    paintPins(); updateBrief();
    remore("tri", triMore); remore("brief", briefMore);
    L.ctx.say(`Pinned to ${A.byId[p.g].name}: “${p.text}” It’s in the round ${A.round + 1} brief.`);
  }

  function flipFrom(el, first, ms = 720) {
    if (L.ctx.fast) return;
    const s = L.S.scale, last = el.getBoundingClientRect();
    el.animate([{ transformOrigin: "0 0", transform: `translate(${(first.left - last.left) / s}px,${(first.top - last.top) / s}px) scale(${first.width / last.width},${first.height / last.height})` }, { transformOrigin: "0 0", transform: "none" }], { duration: ms, easing: K.EASE });
  }
  function openG(id) {
    const c = L.ctx, g = A.byId[id], p = panel("tri");
    if (openId === id) return;
    if (openId) closeG(true);
    openId = id;
    const cards = $(".cards", p), cd = card(id), f = $(".frameimg", cd), first = f.getBoundingClientRect();
    A.guardians.forEach(o => { if (o.id !== id) card(o.id).hidden = true; });
    cards.dataset.mode = "focus";
    const fh = cards.clientHeight - 44;
    f.style.height = fh + "px"; f.style.width = cd.style.width = Math.round(fh * .8) + "px";
    const shots = [["wide", "Vista", "First encounter", { grove: "The traveller stays visible against the approach.", ember: "The arches echo the Ash Warden’s keep from Act 1.", tide: "A fjord, not a valley. Built for Act 3." }],
      ["detail", "Detail", "Reveal cut-in", { grove: "Cracked ivory and the eye match the portrait.", ember: "The visor and halo survive close up.", tide: "Crystal facets hold at full screen." }]];
    $(".focusframes", p).replaceChildren(...shots.map(([k, t, use, note], i) => h("figure.ff", { style: `--i:${i}` }, h("div.ffimg", h("img", { src: g.img[k], alt: `${g.name}, ${t.toLowerCase()}` })),
      h("figcaption", h("b", t), h("span.muted", " · " + use + " · 16:9"), h("p", note[id])))));
    $(".focusframes", p).hidden = false;
    $(".back", p).hidden = false;
    flipFrom(f, first);
    remore("tri", triMore);
    c.say(`${g.name}: portrait, vista and detail. ${{ grove: "The vista keeps the traveller readable; the detail matches the portrait.", ember: "The vista’s arches echo the Ash Warden’s keep.", tide: "Every frame says fjord. It fits Act 3." }[id]}`);
  }
  function closeG(quiet) {
    const p = panel("tri"); if (!openId) return;
    const f = $(".frameimg", card(openId)), first = f.getBoundingClientRect();
    openId = null;
    f.style.height = f.style.width = "";
    $$(".gcard", p).forEach(g => { g.style.width = ""; });
    $(".cards", p).dataset.mode = "grid";
    $(".focusframes", p).hidden = true;
    $(".back", p).hidden = true;
    A.guardians.forEach(o => { card(o.id).hidden = false; });
    if (quiet !== true) { L.ctx.rest(); flipFrom(f, first, 620); remore("tri", triMore); }
  }
  // L1 column: what the lens shows on each frame, or everything about the open guardian.
  function triMore() {
    if (openId) {
      const g = A.byId[openId], sc = A.score(g.id), rc = A.recall.r[g.id], own = pins.filter(p => p.g === g.id);
      return [
        h("p.lead", verdicts ? `${VERDICT[g.id][0]}. ${A.synthesis.why[g.id]}` : A.synthesis.why[g.id]),
        h("div.stats", h("div.stat", h("small", "Bible rules"), h("b", `${sc.pass}/${A.rules.length}`)), h("div.stat", h("small", "Picked in 5 s"), h("b", `${rc.correct}/${P}`)), h("div.stat", h("small", "Palette fit"), h("b", fmt.pct(A.paletteFit(g.id))))),
        h("div", h("h5", "Under each lens"), h("ul.dots", LENSES.filter(l => l.id !== "pins").map(l => h("li", h("b", l.label + " · "), finding(g, l.id))))),
        h("div", h("h5", "Records"), h("div.rows",
          row("Portrait · measured palette", "Six colours, median cut, against the valley script", "L2", () => L.ctx.drill(`${g.name} · palette`, frameRecord(g))),
          own.length ? row(`${own.length} note${own.length === 1 ? "" : "s"} for round ${A.round + 1}`, own.map(p => p.by).filter((v, i, a) => a.indexOf(v) === i).join(", "), "L2", () => L.ctx.drill(`${g.name} · notes`, notesRecord(g))) : null)),
      ];
    }
    const l = lensOf(lens);
    return [
      h("p.lead", lineText()),
      h("div", h("h5", `${l.label} · ${l.note}`), h("div.rows", A.guardians.map(g => row(g.name, finding(g), `${A.score(g.id).pass}/${A.rules.length}`, () => openG(g.id))))),
      h("div", h("h5", "Valley colour script"), h("div.ar-script", A.valleyScript.map(s => h("span", h("i", { style: { background: s.hex } }), s.name))),
        h("p", "Palette fit measures each frame’s six colours against it: ", A.guardians.map((g, i) => [i ? ", " : "", h("b", `${g.name} ${fmt.pct(A.paletteFit(g.id))}`)]), ".")),
    ];
  }
  function frameRecord(g) {
    const fit = A.paletteFit(g.id);
    return h("div.ar-rec",
      h("div.ar-sw", g.palette.map((hex, i) => h("span", { style: { flex: g.share[i] } }, h("i", { style: { background: hex } }), h("small.mono", `${hex} · ${Math.round(g.share[i] * 100)}%`)))),
      kv([["file", `round3_${g.id}_portrait.webp`], ["size", "1122 × 1402 px"], ["palette", "6 colours, median cut, measured"], ["fit", `${fmt.pct(fit)} to the valley script`], ["scale", "3 ΔE or closer is a match, 58 ΔE is foreign"], ["from", `${A.artist.name} · round ${A.round} · Mon`]]),
      h("p.from", `Read-only copy on this computer. ${A.artist.name.split(" ")[0]}’s file is untouched.`));
  }
  function notesRecord(g) {
    return h("div.ar-rec", h("div.rows", pins.filter(p => p.g === g.id).map((p, i) => h("div.row", h("span", h("b", `${i + 1} · ${p.by}`), h("small", p.text))))),
      h("p.from", `These become numbered lines in the round ${A.round + 1} brief.`));
  }

  // =====================================================================================
  // Art bible · six rules as a ring per guardian; L1 the full matrix
  // =====================================================================================
  function ringSvg(g) {
    const n = A.rules.length, R = 35, C = 42, gap = 10;
    const pt = a => [C + R * Math.cos(a * Math.PI / 180), C + R * Math.sin(a * Math.PI / 180)].map(v => v.toFixed(2));
    return `<svg viewBox="0 0 84 84" aria-hidden="true">${A.rules.map((r, i) => {
      const a0 = -90 + i * 360 / n + gap / 2, a1 = -90 + (i + 1) * 360 / n - gap / 2, [x0, y0] = pt(a0), [x1, y1] = pt(a1);
      const v = r.id === "read" && g.id === "grove" && readEst ? "pass est" : r.r[g.id][0];
      return `<path class="${v}" data-rule="${r.id}" d="M${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1}"><title>${r.short}: ${r.r[g.id][1]}</title></path>`;
    }).join("")}</svg>`;
  }
  const scoreText = g => (g.id === "grove" && readEst ? `${A.rules.length}/${A.rules.length} est.` : `${A.score(g.id).pass}/${A.rules.length}`);
  function bible(c) {
    const body = c.body("bible");
    const rings = h("div.ar-rings.ar-l0", A.guardians.map(g => h("div.ar-rg", { data: { g: g.id, ref: g.name + " rules" } },
      h("div.ar-ring", { html: ringSvg(g) }, thumb(g, "ar-rthumb")), h("b", g.name), h("span.mono", { class: A.score(g.id).fail >= 3 ? "bad" : "" }, scoreText(g)))));
    const matrix = h("div.ar-matrix.ar-l1", { role: "table" },
      h("div.ar-mr.ar-mh", { role: "row" }, h("span", "Rule"), A.guardians.map(g => h("span.ar-mc", thumb(g), h("b", g.name)))),
      A.rules.map(r => h("div.ar-mr", { role: "row", data: { rule: r.id } }, h("span.ar-ml", h("b", r.name), h("small.mono", r.sec)),
        A.guardians.map(g => { const [v, note] = r.r[g.id]; return h("span.ar-mc", { data: { g: g.id } }, h("i.mk", { class: v }, MARK[v]), h("small", note)); }))));
    body.append(rings, matrix, h("p.ar-line.ar-l0", "Sunforged breaks three: Solar halo, volcanic biome, borrowed outline."));
  }
  function paintBible() {
    const p = panel("bible");
    for (const g of A.guardians) { const rg = $(`.ar-rg[data-g="${g.id}"]`, p); $(".ar-ring svg", rg).outerHTML = ringSvg(g); $("span.mono", rg).textContent = scoreText(g); }
    const cell = $('.ar-mr[data-rule="read"] .ar-mc[data-g="grove"]', p);
    if (cell && readEst) cell.replaceChildren(h("i.mk.pass.est", "✓"), h("small", "With a backlit disc · estimate from the mock-up"));
  }
  function bibleMore() {
    return [
      h("p.lead", `Six of the bible’s 38 rules apply to gate guardians. Sunforged fails three, Grovekeeper and Tideborn one each.`),
      h("div", h("h5", "The six rules · open one for its text"), h("div.rows", A.rules.map(r => {
        const fails = A.guardians.filter(g => r.r[g.id][0] === "fail").map(g => g.name);
        return row(r.name, fails.length ? `Fails: ${fails.join(", ")}` : "No frame fails it", r.sec, () => L.ctx.drill(r.short, ruleRecord(r)));
      }))),
      h("p.from", "Art bible v4 · read-only"),
    ];
  }
  function ruleRecord(r) {
    return h("div.ar-rec", h("blockquote.ar-quote", h("small.mono", `Art bible v4 · ${r.sec}`), r.text),
      h("div.rows", A.guardians.map(g => { const [v, note] = r.r[g.id]; return h("div.row", h("span", h("b", g.name), h("small", note)), h("span.ar-side", h("i.mk", { class: v }, MARK[v]), " ", WORD[v])); })),
      h("p.from", "Checked by Athena on read-only copies of the frames."));
  }

  // =====================================================================================
  // Roster · nearest outline per guardian; L1 the three nearest each
  // =====================================================================================
  const bar = v => h("span.rtrack", h("i", { style: { width: v * 100 + "%" } }), h("em", { style: { left: A.tooClose * 100 + "%" } }));
  function roster(c) {
    const body = c.body("roster");
    const l0 = h("div.ar-ros.ar-l0", A.guardians.map(g => {
      const [name, v] = A.similarity[g.id][0], over = v >= A.tooClose;
      return h("div.ar-rr", { class: over ? "over" : "", data: { g: g.id, name, ref: name } },
        h("div.ar-rh", thumb(g), h("b", g.name), h("span.ar-near", "≈ " + name), h("span.ar-rv.mono", fmt.pct(v))), bar(v));
    }));
    const l1 = h("div.ar-ros1.ar-l1", A.guardians.map(g => h("div.ar-rg1", h("div.ar-rh", thumb(g), h("b", g.name)),
      A.similarity[g.id].map(([name, v]) => { const r = A.roster.find(x => x.name === name); return h("div.ar-rb", { class: v >= A.tooClose ? "over" : "" }, h("span", name, h("small", ` · Act ${r.act} · ${r.faction}`)), bar(v), h("span.mono", fmt.pct(v))); }))),
      h("p.ar-legend", h("em"), `At ${fmt.pct(A.tooClose)} overlap or more, players read two guardians as one.`));
    body.append(l0, l1, h("p.ar-line.ar-l0", "Sunforged is 71% Ash Warden. Above 60%, players mix them up."));
  }
  function rosterMore() {
    return [
      h("p.lead", "Each outline is aligned with the eleven guardians already in the game, and the overlap is measured. Simulated."),
      h("div", h("h5", "Closest pairs · open one"), h("div.rows", A.guardians.map(g => { const [name, v] = A.similarity[g.id][0]; return row(`${g.name} ≈ ${name}`, v >= A.tooClose ? "Too close" : "Distinct enough", fmt.pct(v), () => L.ctx.drill(name, rosterRecord(name, g))); }))),
      h("div", h("h5", `The roster · ${A.roster.length} guardians`), h("div.ar-chips", A.roster.map(r => h("span", { title: `Act ${r.act} · ${r.faction}` }, r.name)))),
    ];
  }
  function rosterRecord(name, g) {
    const r = A.roster.find(x => x.name === name), v = A.similarity[g.id].find(x => x[0] === name)[1], rc = A.recall.r[g.id];
    return h("div.ar-rec",
      kv([["guardian", name], ["act", `Act ${r.act}`], ["faction", r.faction], ["overlap", `${fmt.pct(v)} with ${g.name} (simulated)`], ["limit", `${fmt.pct(A.tooClose)}, art bible §2.4`]]),
      rc.confused.name === name ? h("p", h("b", `${rc.confused.n} of ${P}`), ` players picked ${name} when shown ${g.name} in the five-second test.`) : h("p", `No player confused ${g.name} with ${name}.`),
      h("p.from", "Roster · outline library, read-only"));
  }

  // =====================================================================================
  // Five-second test · one row of 24 players per guardian
  // =====================================================================================
  function recall(c) {
    const body = c.body("recall");
    const rowsEl = h("div.ar-rec5", A.guardians.map(g => {
      const r = A.recall.r[g.id], dots = A.recallDots(g.id);
      return h("div.ar-r5", { data: { g: g.id, ref: g.name + " recall" } },
        thumb(g),
        h("div.ar-dots", dots.map((d, i) => h("i", { class: d, style: `--i:${i}`, title: d === "confused" ? `Picked ${r.confused.name}` : d === "correct" ? "Picked it from the lineup" : "Didn’t remember it" }))),
        h("b.num", { title: `${r.correct} of ${P} picked it from the lineup` }, String(r.correct)),
        h("div.ar-r5n.ar-l1", h("b", g.name), h("span", `${r.correct} picked it · ${r.confused.n} chose ${r.confused.name} · ${P - r.remembered} forgot`)));
    }));
    body.append(rowsEl,
      h("div.ar-key.ar-l1", h("span", h("i.correct"), "Picked it"), h("span", h("i.confused"), "Picked another guardian"), h("span", h("i.forgot"), "Forgot")),
      h("p.ar-line.ar-l0", h("b", `${A.recall.r.ember.confused.n} of ${P}`), " took Sunforged for the Ash Warden."));
  }
  function recallMore() {
    const R = A.recall;
    return [
      h("p.lead", `${R.players} players saw one portrait for five seconds, then picked it from a lineup of ${R.lineup}. Sunforged was remembered most and recognised least.`),
      h("div.stats", A.guardians.map(g => h("div.stat", h("small", g.name), h("b", `${R.r[g.id].correct}/${P}`)))),
      h("div", h("h5", "Answers · open a guardian"), h("div.rows", A.guardians.map(g => { const r = R.r[g.id]; return row(g.name, `${r.remembered} remembered it · ${r.confused.n} chose ${r.confused.name}`, `${r.correct}/${P}`, () => L.ctx.drill(`${g.name} · ${P} players`, playersRecord(g))); }))),
      h("p.from", `Playtest ${R.when} · simulated`),
    ];
  }
  function playersRecord(g) {
    const r = A.recall.r[g.id];
    const said = { correct: `Picked ${g.name}`, confused: `Picked ${r.confused.name}`, forgot: "Didn’t remember it" };
    return h("div.ar-rec", h("div.ar-players", A.recallDots(g.id).map((d, i) => h("div", { class: d }, h("span.mono", "P" + String(i + 1).padStart(2, "0")), h("i"), said[d]))),
      h("p.from", `Playtest ${A.recall.when} · lineup of ${A.recall.lineup} · simulated`));
  }

  // =====================================================================================
  // Round 4 · the synthesis, the voices behind it and the brief
  // =====================================================================================
  function briefPanel(c) {
    const body = c.body("brief");
    const fig = h("div.ar-vds.ar-l0", A.guardians.map(g => h("div.ar-vd", { data: { g: g.id } }, thumb(g, "ar-vthumb"), h("b", SHORT[g.id]))));
    const l1 = h("div.ar-syn1.ar-l1",
      h("ol.ar-synl", A.guardians.map((g, i) => h("li", h("i", ["✓", "↗", "→"][i]), h("div", h("b", A.synthesis.lines[i]), h("small", A.synthesis.why[g.id]))))),
      h("div.ar-pins"));
    const foot = h("div.bfoot",
      h("span.ar-avs", { title: "Ines, Tomas and Leah in #eldervale-art" }, A.team.map(t => h("span.av", { class: t.prefers || "none" }, t.initials))),
      h("span.pc"), h("button.btn.primary", { type: "button", on: { click: () => L.ctx.openSheet("brief") } }, "Review brief"));
    body.append(fig, l1, foot);
  }
  function paintBriefPanel() {
    const p = panel("brief");
    const el = $(".pc", p); if (el) el.textContent = `${pins.length} note${pins.length === 1 ? "" : "s"}`;
    const list = $(".ar-pins", p);
    if (list) list.replaceChildren(h("h5", `Notes for round ${A.round + 1}`), h("ol", pins.map(x => h("li", h("b", A.byId[x.g].name + " · "), x.text, h("small", " " + x.by)))));
  }
  function briefMore() {
    return [
      h("p.lead", A.synthesis.headline),
      h("div", h("h5", "Voices · open one"), h("div.rows", A.team.map(t => row(`${t.who} · ${t.role}`, t.prefers ? `Prefers ${A.byId[t.prefers].name}` : "On cost: moss", t.source.split(" · ")[1], () => L.ctx.drill(t.who, chatRecord(t)))))),
      h("div", h("h5", `Brief to ${A.artist.name.split(" ")[0]} · draft`), h("pre.record.ar-brief", A.brief(pins))),
      h("button.btn.primary", { type: "button", on: { click: () => L.ctx.openSheet("brief") } }, "Review and sign"),
    ];
  }
  function chatRecord(t) {
    return h("div.ar-rec", h("div.ar-msg", h("span.av", { class: t.prefers || "none" }, t.initials), h("div", h("b", t.who), h("small", ` ${t.role} · ${t.source}`), h("p", t.quote))),
      h("p.from", "Team chat · #eldervale-art only, read-only"));
  }
  function updateBrief() {
    if (!pins.length) return;
    const ex = L.S.sigs.find(s => s.id === "brief");
    const own = pins.filter(p => p.g === "grove").length;
    L.ctx.sign({ id: "brief", title: "Round 4 brief to Noor Haddad", meta: `Studio chat · ${pins.length} notes · due ${A.due}`,
      ...(ex && ex.edited ? {} : { body: A.brief(pins) }),
      fields: [["To", "Noor Haddad · concept artist"], ["Via", A.artist.channel], ["Attach", `Round 3 frames with ${pins.length} pinned notes (${own} on Grovekeeper)`], ["Due", `${A.due} · already in her contract`]],
      checks: [{ t: "Shares the round 3 frames and your notes. No budget or contract terms." }, { t: "Noor is an approved recipient on Eldervale." }, { t: "The due date is the one in her contract. No new promise." }, { t: "Ines and Leah haven’t seen this synthesis yet. Sending it sets the direction.", warn: true }],
      action: "Hold to sign and send", after: "Queued in your studio chat on this computer. Simulated: nothing was sent." });
  }
  function showVerdicts() {
    verdicts = true;
    for (const g of A.guardians) {
      const v = $(".verdict", card(g.id)); const [t, cls] = VERDICT[g.id];
      v.textContent = t; v.className = "verdict on " + cls;
      card(g.id).classList.toggle("kept", g.id === "grove");
    }
  }
  function markReadEst() {
    if (readEst) return; readEst = true;
    paintBible();
    const rs = $(".ar-sc", card("grove")); if (rs) { rs.textContent = "6/6 est."; rs.className = "ar-sc mono good"; }
  }
  const finish = () => { pins = A.defaultPins.map(p => ({ ...p })); showVerdicts(); return setLens("pins").then(() => { paintPins(); updateBrief(); }); };

  L.scene({
    id: "art", name: "Eldervale", role: "Art director", accent: ["#ffb867", "#ff6b4a", "#5a2a10"],
    glyph: '<path d="M3 19 9 9l4 6 3-4 5 8Z"/><circle cx="16" cy="6" r="2"/>',
    kicker: ["Eldervale", "Concept round 3", "Valley gate", "Brief due " + A.due],
    question: "Which guardian keeps the <em>valley gate</em>?",
    sources: A.sources,
    panels: [
      { id: "tri", title: "Round 3", sub: "Noor Haddad · 9 frames", wait: "Reading nine frames…", component: "compare.triptych@3", binding: "frames(round=3) × lens(color|value|64px|attention|notes)", source: "Round 3 frames · measured palettes", origin: "saved", more: () => more(triMore) },
      { id: "bible", title: "Art bible", sub: "6 rules", wait: "Checking the art bible…", component: "checks.rings@3", binding: "bible.rules(gate) × frames", source: "Art bible v4", origin: "saved", more: () => more(bibleMore) },
      { id: "roster", title: "Roster", sub: "11 guardians", wait: "Comparing silhouettes…", component: "similarity.bars@2", binding: "silhouette(frame) ⋂ roster.outlines", source: "Roster · outline overlap (simulated)", origin: "new", more: () => more(rosterMore) },
      { id: "recall", title: "Playtest", sub: "24 players · 5 s", wait: "Reading the playtest…", component: "recall.dots@2", binding: "playtest(Tue).lineup × frames", source: "Playtest Tue 23 Feb · simulated", origin: "new", more: () => more(recallMore) },
      { id: "brief", title: "Round 4", sub: "Synthesis", wait: "Reading team chat…", component: "synthesis.brief@3", binding: "chat(#eldervale-art) + checks → brief(pins)", source: "Team chat · review notes", origin: "saved", more: () => more(briefMore) },
    ],
    build(c) {
      lens = "color"; pins = []; disc = false; openId = null; verdicts = false; ready = false; readEst = false;
      tri(c); bible(c); roster(c); recall(c); briefPanel(c);
      paintPins();
    },
    // L1 resizes the triptych; closing it puts the guardian view back into the grid.
    onFocus(id, on) {
      if (id !== "tri") return;
      if (!on && openId) closeG(true);
      requestAnimationFrame(() => $(".cards", panel("tri"))?._size?.());
    },
    // Escape inside one guardian returns to all three before it leaves the panel.
    onBack(id) {
      if (id !== "tri" || !openId) return false;
      closeG(); return true;
    },
    script: [
      { source: "frames", reveal: "tri", look: "#p-tri", label: "Reading 9 frames", say: "Round 3 from Noor: three guardians for the valley gate, each with a portrait, a vista and a detail.", wait: 600 },
      { look: () => $('.lensbar [data-lens="value"]', panel("tri")), label: "Value study", say: "In values alone, Sunforged’s dark helm splits cleanly from its sky. Grovekeeper’s crown melts into the canopy.", do: () => setLens("value"), wait: 1100 },
      { look: () => $(".frameimg", card("grove")), label: "64 px · world-map size", say: "At 64 pixels, the size players see on the world map, Grovekeeper loses its antlers. Only the eye survives.", do: () => setLens("tiny"), wait: 1200 },
      { source: "bible", reveal: "bible", look: "#p-bible", label: "6 rules", say: "Against the art bible, Sunforged breaks three rules: a Solar halo, a volcanic biome, and a borrowed silhouette.",
        do: c => c.sleep(500).then(() => { if (!c.fast) c.thread(card("ember"), $('.ar-rg[data-g="ember"] .ar-ring', c.panel("bible")), { from: "r", to: "l", dot: false }); }), wait: 1300 },
      { source: "roster", reveal: "roster", look: () => $('.ar-rr[data-g="ember"]', panel("roster")), label: "71% like Ash Warden", say: "Its outline overlaps the Act 1 Ash Warden by 71%. Above 60%, players read two guardians as one.", wait: 1100 },
      { source: "playtest", reveal: "recall", look: () => $('.ar-r5[data-g="ember"]', panel("recall")), label: "9 of 24 confused", say: "The playtest agrees: 20 of 24 players remembered Sunforged, but 9 of them picked the Ash Warden from the lineup.",
        do: c => c.sleep(400).then(() => c.fast || c.thread($('.ar-r5[data-g="ember"] .ar-dots', c.panel("recall")), $('.ar-rr[data-g="ember"]', c.panel("roster")))), wait: 1400 },
      { source: "chat", reveal: "brief", look: () => $(".ar-avs", panel("brief")), label: "3 voices", say: "Ines wants Grovekeeper for the lore. Leah wants Sunforged for key art. Tomas says strand moss costs 1.8 ms on console.", do: () => setLens("color"), wait: 1000 },
      { look: () => $(".frameimg", card("grove")), label: "Keep · relight", say: "My suggestion: keep Grovekeeper, give it Sunforged’s backlit disc so the crown reads, and move Tideborn to the Act 3 fjord.", do: finish, wait: 600 },
    ],
    done(c) {
      ready = true;
      // End on Colour so a first click opens the guardian; the pinned notes stay on the frames.
      (pins.length ? Promise.resolve() : finish()).then(() => setLens("color"));
      c.say("Keep Grovekeeper, borrow Sunforged’s light, move Tideborn to Act 3. The brief to Noor waits for your signature.");
    },
    prompts: [
      { label: "Mock up the borrowed sun disc", match: /\bdisc\b|mock|backlit|relight|borrow/i, async run(c, q) {
        c.say("A rough mock-up: a soft backlit disc behind Grovekeeper’s antlers, without the Solar ring.", { you: q });
        disc = true;
        await c.look($(".frameimg", card("grove")), "Mock-up · simulated");
        await setLens("color", { stagger: 0 });
        await c.sleep(900);
        await setLens("tiny", { stagger: 0 });
        markReadEst();
        await c.look($('.ar-rg[data-g="grove"]', c.panel("bible")), "Reads at 64 px · est.");
        await c.say("At 64 px the antlers now separate from the canopy. My estimate says it passes all six rules; Noor will paint the real thing.");
        c.rest();
      } },
      { label: "Open Grovekeeper’s vista and detail", match: /vista|detail|open|focus|close up/i, keepFocus: true, async run(c, q) {
        c.say("Opening the three Grovekeeper frames.", { you: q });
        if (lens !== "color") await setLens("color", { stagger: 0 });
        open("grove");
        await c.sleep(500);
      } },
      { label: "Why not Sunforged?", match: /why|not sunforged|key art/i, async run(c, q) {
        c.say("Sunforged reads best, but it is the wrong guardian for this valley.", { you: q });
        await c.look($(".frameimg", card("ember")), "Strongest read");
        c.thread(card("ember"), $('.ar-rg[data-g="ember"] .ar-ring', c.panel("bible")), { from: "r", to: "l", dot: false });
        await c.sleep(700);
        c.thread($('.ar-r5[data-g="ember"] .ar-dots', c.panel("recall")), $('.ar-rr[data-g="ember"]', c.panel("roster")));
        await c.look($('.ar-r5[data-g="ember"]', c.panel("recall")), "9 picked Ash Warden");
        await c.say(A.synthesis.why.ember + " Its light is the part worth keeping, and Leah still gets her sun in the key art.");
      } },
      { label: "Pin a note on a frame", match: /^(pin|add a note|note)|pin a note/i, async run(c, q) {
        await setLens("pins");
        await c.look($(".frameimg", card("tide")), "Click to pin");
        c.say("Click anywhere on a frame to pin a note. Notes go straight into the round 4 brief.", { you: q });
      } },
    ],
    onAsk(text, refs) {
      const fig = refs.map(r => r.closest?.(".gcard")).find(Boolean);
      if (fig && text) { const g = A.byId[fig.dataset.id]; addPin({ g: g.id, x: g.eye[0], y: Math.min(.9, g.eye[1] + .14), by: "You", text }); if (lens !== "pins") setLens("pins"); return true; }
      return false;
    },
    onSigned(it, c) { if (it.id === "brief") c.toast("Signed. The brief waits in your studio chat on this computer. Simulated."); },
  });
})();
