"use strict";
// Lumen runtime. Scenes register with L.scene(def); the shell composes, narrates and signs.
// Each project runs through three phases: build (questions to blueprint, journey.js), use (the scene) and
// next (develop: grow, reuse or close, journey.js). A project's build and next content registers with L.flow(id, spec).
// A scene with stage(ctx, phase, tok) and phases [[id, label, sub]] is not a project: it draws its own canvas
// (the first-run setup uses this). hidden: true keeps it out of the project rail.
// Athena's words have one voice and three places to say them (Replies, in the header): the corner of the dock,
// an island at the top of the header, or floating where the attention is: beside what she points at, or at the
// top of the panel that asks (a scene names that panel with ctx.voiceAt(el)).
// Layers: L0 is the overview. focus(panel) opens L1, where the panel grows over the stage and shows its
// def.more(ctx) column; drill(title, node) opens L2, a record inside that column. Escape steps back one layer.
const L = (() => {
  const { h, $, $$, sleep, esc } = K;
  const scenes = [], flows = {};
  const S = { scale: 1, scene: null, token: 0, fast: K.reduced, sigs: [], refs: [], timers: [], ran: new Set(),
    phase: "use", jr: {}, prompts: null, onAsk: null, onKey: null, day: null, voiceHost: null, aim: null };
  const store = K.store("lumen");
  const ICON = {
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    layers: '<svg viewBox="0 0 24 24"><path d="M12 4 3 9l9 5 9-5-9-5Z"/><path d="m3 14 9 5 9-5"/></svg>',
    cpu: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></svg>',
    point: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none" stroke-width="1.8"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    open: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
    shut: '<svg viewBox="0 0 24 24"><path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
    reply: '<svg viewBox="0 0 24 24"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5Z"/><path d="M8.5 9h7M8.5 12h4"/></svg>',
  };

  // ---------- frame ----------
  const frame = h("div.frame#frame");
  const viewport = h("div.viewport", frame);
  // Design height: 860 px of layout, scaled to the window, so text stays legible on a 1366 × 768 laptop.
  const DH = 860;
  function fit() {
    const W = innerWidth, H = innerHeight;
    let s = H / DH;
    if (W / s < 1280) s = W / 1280;
    S.scale = s;
    frame.style.width = W / s + "px";
    frame.style.height = H / s + "px";
    frame.style.transform = `scale(${s})`;
    // The stage is narrowest on a 16:10 screen (1375 design px at 1440 × 900); layouts that need it key off this.
    frame.classList.toggle("narrow", W / s < 1460);
  }
  function rect(el) {
    const f = frame.getBoundingClientRect(), r = el.getBoundingClientRect(), s = S.scale;
    return { x: (r.left - f.left) / s, y: (r.top - f.top) / s, w: r.width / s, h: r.height / s, cx: (r.left - f.left + r.width / 2) / s, cy: (r.top - f.top + r.height / 2) / s };
  }

  // ---------- skeleton ----------
  const rail = h("div.rail", { role: "tablist" });
  const modelChip = h("button.chip", { type: "button", title: "Model and effort for this project" });
  const bpChip = h("button.chip.bpchip", { type: "button", title: "Show how this view was put together", html: ICON.layers + "<span>Blueprint</span>" });
  const clock = h("span.clock");
  const seal = () => h("span.seal", { data: { state: "rest" } }, h("i"), h("i"), h("i"));
  const brandSeal = seal();
  const setupChip = h("button.chip.setupchip", { type: "button", title: "First-run setup: engine, twin and tone", html: ICON.gear + "<span>Setup</span>", hidden: true });
  const replyChip = h("button.chip.replychip", { type: "button", title: "Where Athena's replies appear (prototype)" });
  const island = h("div.island");
  const bar = h("header.bar",
    h("a.brand", { href: "../index.html", title: "All projects and phases" }, brandSeal, "Athena"),
    h("nav.projects", { "aria-label": "Projects" }, rail),
    island,
    h("div.status", h("span.chip", { title: "Records, people and results on this page are fictional" }, h("span.dot"), "Simulated"), setupChip, bpChip, replyChip, modelChip, clock));

  const kicker = h("div.kicker"), title = h("h1"), tools = h("div.tools"), sourcesEl = h("div.sources");
  const stepper = h("nav.stepper", { "aria-label": "Project phases" });
  const canvas = h("div.canvas");
  const head = h("div.head", h("div.hrow", kicker, stepper), title, tools, sourcesEl);
  // Each item carries its own dot, so a row too narrow for the kicker drops whole items from the end.
  const setKicker = k => { kicker.innerHTML = k.map((x, i) => `<span>${i === 0 ? `<b>${esc(x)}</b>` : esc(x)}</span>`).join(""); kicker.title = k.join(" · "); };
  const stage = h("main.stage", head, canvas);

  const lens = h("div.lens.rest", h("i.trail"), h("i.halo"), h("i.halo"), h("i.core"), h("span.tag"));
  const threads = K.svg("svg", { class: "threads" });
  threads.innerHTML = `<defs><linearGradient id="threadGrad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1600" y2="0"><stop offset="0" stop-color="var(--a1)"/><stop offset="1" stop-color="var(--a2)"/></linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;

  const voiceSeal = seal();
  const line = h("p.line", { "aria-live": "polite" });
  const skipBtn = h("button", { type: "button" }, "Skip");
  const replayBtn = h("button", { type: "button" }, "Replay");
  const steps = h("ol.steps");
  const voice = h("div.voice", { data: { empty: "" } }, voiceSeal, h("div.say", h("div.who", h("span", "Athena"), skipBtn, replayBtn), line, steps));
  // Floating, with no panel to sit in: a bubble beside what she points at, or above the question box.
  const bubbleX = h("button.bx", { type: "button", "aria-label": "Hide this reply", title: "Hide (it comes back with her next reply)", html: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>' });
  const bubble = h("div.bubble", { hidden: true, role: "status", tabindex: "0", "aria-label": "Athena's reply" }, bubbleX);
  const suggest = h("div.suggest");
  const input = h("input", { type: "text", placeholder: "Ask a follow-up, or point at something first", "aria-label": "Ask Athena", autocomplete: "off" });
  const refsEl = h("span.refs");
  const pointBtn = h("button.chip", { type: "button", title: "Point at something on the stage (or hold Alt and click)", html: ICON.point, style: { height: "32px", padding: "0 9px" } });
  const send = h("button.send", { type: "submit", "aria-label": "Send", html: ICON.send });
  const form = h("form.ask", suggest, h("div.field", refsEl, input, pointBtn, send));
  const sigLabel = h("div.siglabel", "Waiting for your signature");
  const sigCard = h("button.sigcard.empty", { type: "button" });
  const sigdock = h("div.sigdock", sigLabel, sigCard);
  const dock = h("footer.dock", voice, form, sigdock);
  const sheet = h("section.sheet", { role: "dialog", "aria-label": "Review and sign" });

  frame.append(h("div.aurora", h("i"), h("i"), h("i")), h("div.grid-bg"), h("div.vignette"), bar, stage, threads, lens, bubble, dock, sheet, h("div.grain"));

  // ---------- lens ----------
  let lensPos = { x: 700, y: 420 };
  async function look(target, label, { offset = [0, 0], ms, clear } = {}) {
    if (!S.scene) return;
    let x, y;
    let r = null;
    if (Array.isArray(target)) [x, y] = target;
    else {
      const el = typeof target === "string" ? $(target, frame) : target;
      if (!el) return;
      r = rect(el);
      x = r.cx + offset[0]; y = r.cy + offset[1];
      $$(".panel.lit", frame).forEach(p => p.classList.remove("lit"));
      el.closest(".panel")?.classList.add("lit");
    }
    lens.classList.remove("rest");
    const tag = $(".tag", lens);
    if (label) { tag.textContent = label; tag.classList.add("on"); } else tag.classList.remove("on");
    // What a floating reply keeps clear of: the lens and its label, and with them a small element as a whole
    // (a large one only where she points). Its tail aims at the lens. `clear` names an element to keep clear of
    // whatever its size: a panel she presents as a whole, so her words stand beside it and not on it.
    const tw = label ? tag.offsetWidth + 16 : 0;
    const box = { x: x - 12, y: y - 14, w: 26 + tw, h: label ? 52 : 28 };
    const whole = clear?.isConnected ? rect(clear) : null;
    if (whole) r = whole;
    if (r && (whole || (r.w <= 560 && r.h <= 340))) {
      const x0 = Math.min(r.x, box.x), y0 = Math.min(r.y, box.y);
      S.aim = { x: x0, y: y0, w: Math.max(r.x + r.w, box.x + box.w) - x0, h: Math.max(r.y + r.h, box.y + box.h) - y0, cx: x, cy: y };
    } else S.aim = { ...box, cx: x, cy: y };
    clearTimeout(foldT);
    const d = Math.hypot(x - lensPos.x, y - lensPos.y);
    const dur = S.fast ? 0 : ms ?? Math.min(1100, 380 + d * .7);
    const from = `translate(${lensPos.x}px,${lensPos.y}px)`, to = `translate(${x}px,${y}px)`;
    lensPos = { x, y };
    placeBubble();
    if (!dur) { lens.style.transform = to; return; }
    const a = lens.animate([{ transform: from }, { transform: to }], { duration: dur, easing: "cubic-bezier(.65,0,.25,1)", fill: "forwards" });
    $(".trail", lens).animate([{ transform: "translate(0,0)" }, { transform: `translate(${(lensPos.x - x) * .0}px,0)` }], { duration: dur });
    await a.finished.catch(() => {});
    lens.style.transform = to; a.cancel();
  }
  // With the lens gone a floating reply stays where it is while it is read, then folds away above the question box.
  function rest() { S.aim = null; lens.classList.add("rest"); $(".tag", lens).classList.remove("on"); $$(".panel.lit", frame).forEach(p => p.classList.remove("lit")); if (!voice.classList.contains("speaking")) scheduleFold(); }

  // ---------- threads ----------
  function anchor(el, side) {
    const r = rect(el);
    return side === "l" ? [r.x, r.cy] : side === "r" ? [r.x + r.w, r.cy] : side === "t" ? [r.cx, r.y] : side === "b" ? [r.cx, r.y + r.h] : [r.cx, r.cy];
  }
  function thread(a, b, { from, to, flow = false, dot = true, keep = false } = {}) {
    const ea = typeof a === "string" ? $(a, frame) : a, eb = typeof b === "string" ? $(b, frame) : b;
    if (!ea || !eb) return null;
    const ra = rect(ea), rb = rect(eb);
    const horiz = Math.abs(rb.cx - ra.cx) > Math.abs(rb.cy - ra.cy) * .6;
    const fa = from || (horiz ? (rb.cx > ra.cx ? "r" : "l") : (rb.cy > ra.cy ? "b" : "t"));
    const fb = to || (horiz ? (rb.cx > ra.cx ? "l" : "r") : (rb.cy > ra.cy ? "t" : "b"));
    const [x1, y1] = anchor(ea, fa), [x2, y2] = anchor(eb, fb);
    const k = horiz ? Math.max(40, Math.abs(x2 - x1) * .45) : Math.max(40, Math.abs(y2 - y1) * .45);
    const c1 = horiz ? [x1 + (fa === "r" ? k : -k), y1] : [x1, y1 + (fa === "b" ? k : -k)];
    const c2 = horiz ? [x2 + (fb === "l" ? -k : k), y2] : [x2, y2 + (fb === "t" ? -k : k)];
    const d = `M${x1},${y1} C${c1} ${c2} ${x2},${y2}`;
    const g = K.svg("g", { class: keep ? "keep" : "" });
    const p = K.svg("path", { d, class: flow ? "flow" : "draw" });
    g.append(p);
    threads.append(g);
    const len = p.getTotalLength();
    p.style.setProperty("--len", len);
    if (S.fast) p.classList.remove("draw");
    if (dot) {
      const c = K.svg("circle", { r: 3 });
      c.innerHTML = `<animateMotion dur="${Math.max(1.2, len / 260).toFixed(2)}s" repeatCount="indefinite" path="${d}"/>`;
      g.append(c);
      g.append(K.svg("circle", { cx: x1, cy: y1, r: 2.5 }), K.svg("circle", { cx: x2, cy: y2, r: 2.5 }));
    }
    return g;
  }
  function clearThreads(all = false) { $$(all ? "g" : "g:not(.keep)", threads).forEach(g => g.remove()); }

  // ---------- voice ----------
  const REPLY = { float: ["Floating", "Beside what she points at, or at the top of the panel that asks"], header: ["Header", "In the middle of the header; a long reply opens below it"], corner: ["Corner", "Bottom left, beside the question box, always in the same place"] };
  S.reply = REPLY[store.get("reply", "")] ? store.get("reply", "") : "float";
  let sayCtl = null, islandT = 0;
  async function say(text, { you } = {}) {
    sayCtl?.abort(); sayCtl = new AbortController();
    const sig = sayCtl.signal;
    delete voice.dataset.empty; bubble.classList.remove("closed", "folded"); clearTimeout(foldT);
    voice.classList.add("speaking"); island.classList.add("open"); clearTimeout(islandT);
    placeVoice();
    if (you) { line.innerHTML = `<span class="you">You: ${esc(you)}</span>`; placeBubble(); await sleep(S.fast ? 0 : 700); }
    const span = h("span");
    // The bubble takes its final size first, so it never jumps while she types.
    line.replaceChildren(span); span.textContent = text; placeBubble();
    if (S.fast) span.textContent = text; else { span.textContent = ""; await K.type(span, text, 95, sig); }
    if (!sig.aborted) { voice.classList.remove("speaking"); islandT = setTimeout(() => island.classList.remove("open"), 4500); if (!S.aim) scheduleFold(); }
    cutTitle();
  }
  // The corner holds three lines. A longer reply is cut there, so the whole of it stays as the line's tooltip.
  function cutTitle() { line.title = S.reply === "corner" && line.scrollHeight > line.clientHeight + 2 ? line.textContent : ""; }
  function placeVoice() {
    const own = S.reply === "float" && S.voiceHost?.isConnected ? S.voiceHost : null;
    const host = S.reply === "corner" ? dock : S.reply === "header" ? island : own || bubble;
    if (voice.parentNode !== host) host === dock ? dock.prepend(voice) : host.append(voice);
    frame.dataset.reply = S.reply;
    voice.classList.toggle("inpanel", host === own);
    bubble.hidden = host !== bubble || voice.dataset.empty != null;
    placeBubble(); cutTitle();
  }
  // Beside the point she looks at (right, left, below, above, in that order: the first place that fits the stage
  // and lets the tail reach the lens), else above the question box with no tail.
  function placeBubble() {
    if (bubble.hidden || voice.parentNode !== bubble) return;
    const folded = bubble.classList.contains("folded");
    const fw = frame.offsetWidth, w = bubble.offsetWidth, bh = bubble.offsetHeight, top = rect(bar).h + 10, bot = rect(form).y - 12, T = folded ? null : S.aim;
    // While the signature sheet is open, the bubble keeps to its left: the sheet is never covered and never covers it.
    const maxR = sheet.classList.contains("open") ? Math.max(20 + w, Math.min(fw - 20, sheet.offsetLeft - 12)) : fw - 20;
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    let x, y, side = "b";
    const fits = (s, px, py) => px >= 20 && px + w <= maxR && py >= top && py + bh <= bot
      && (s === "l" || s === "r" ? T.cy >= py + 18 && T.cy <= py + bh - 18 : T.cx >= px + 22 && T.cx <= px + w - 22);
    if (T) {
      const cands = [["l", T.x + T.w + 18, cl(T.cy - bh / 2, top, bot - bh)], ["r", T.x - 18 - w, cl(T.cy - bh / 2, top, bot - bh)],
        ["t", cl(T.cx - w / 2, 20, maxR - w), T.y + T.h + 16], ["b", cl(T.cx - w / 2, 20, maxR - w), T.y - 16 - bh]];
      const c = cands.find(c => fits(...c));
      if (c) [side, x, y] = c;
    }
    // Folded, it is one line just above the suggestions, over the panels' bottom padding and nothing else.
    if (x == null) { x = Math.min(fw / 2 - w / 2, maxR - w); y = bot + (folded ? 8 : 0) - bh; side = "none"; }
    bubble.dataset.side = side;
    bubble.style.left = x + "px"; bubble.style.top = y + "px";
    if (side !== "none") bubble.style.setProperty("--tail", (side === "l" || side === "r" ? cl(T.cy - y, 18, bh - 18) : cl(T.cx - x, 22, w - 22)) + "px");
  }
  // A finished reply with nothing to point at folds to one line, so it stops covering the panels. Hovering or
  // focusing it opens it again, and so does her next reply. The longer the reply, the longer it stays open.
  let foldT = 0;
  function scheduleFold(ms) { clearTimeout(foldT); foldT = setTimeout(fold, ms ?? Math.min(9000, 3500 + line.textContent.length * 45)); }
  function fold() {
    if (bubble.hidden || voice.parentNode !== bubble || S.aim || voice.classList.contains("speaking")) return;
    if (bubble.matches(":hover") || bubble.contains(document.activeElement)) return scheduleFold(1200);
    setFold(true);
  }
  // Opening a layer or the signature sheet is the reader's own move: a finished reply steps aside at once.
  function stepAside() { if (!bubble.hidden && voice.parentNode === bubble && !S.aim && !voice.classList.contains("speaking")) { clearTimeout(foldT); setFold(true); } }
  // Folding changes its size and its place at once, so it changes in place instead of gliding across the stage.
  function setFold(on) {
    if (bubble.classList.contains("folded") === on) return;
    bubble.classList.toggle("folded", on);
    bubble.style.transition = "none"; placeBubble(); void bubble.offsetWidth; bubble.style.transition = "";
  }
  bubble.addEventListener("mouseenter", () => { clearTimeout(foldT); setFold(false); });
  bubble.addEventListener("mouseleave", () => { if (!voice.classList.contains("speaking") && !S.aim) scheduleFold(700); });
  bubble.addEventListener("focusin", () => { clearTimeout(foldT); setFold(false); });
  bubble.addEventListener("focusout", () => { if (!voice.classList.contains("speaking") && !S.aim) scheduleFold(700); });
  bubble.addEventListener("click", () => setFold(false));
  bubbleX.addEventListener("click", () => { bubble.classList.add("closed"); });
  island.addEventListener("mouseenter", () => { clearTimeout(islandT); island.classList.add("open"); });
  island.addEventListener("mouseleave", () => { if (!voice.classList.contains("speaking")) islandT = setTimeout(() => island.classList.remove("open"), 600); });
  function renderReply() { replyChip.innerHTML = `${ICON.reply}<b>${REPLY[S.reply][0]}</b>`; replyChip.title = `Replies: ${REPLY[S.reply][0].toLowerCase()}. Where Athena's replies appear (prototype)`; }
  function setReply(v) { if (!REPLY[v]) return; S.reply = v; store.set("reply", v); renderReply(); placeVoice(); }
  replyChip.addEventListener("click", () => {
    pop(replyChip, h("div.replypop", h("h4", "Where Athena's replies appear"), h("div.muted", { style: { fontSize: "12px", marginBottom: "10px" } }, "Three candidates, compared in this prototype. Kept on this computer."),
      Object.entries(REPLY).map(([k, [label, sub]]) => h("button.replyopt", { type: "button", "aria-pressed": String(k === S.reply), data: { v: k }, on: { click: () => { setReply(k); closePop(); } } },
        h("span.ri", { data: { v: k } }, h("i")), h("span", h("b", label), h("small", sub))))), { w: 360 });
  });
  function setSteps(n, at) { steps.replaceChildren(...Array.from({ length: n }, (_, i) => h("li", { class: i < at ? "done" : i === at ? "now" : "" }))); }
  function setSeal(state) { brandSeal.dataset.state = voiceSeal.dataset.state = state; }

  // ---------- signatures ----------
  function renderSig() {
    const pending = S.sigs.filter(s => !s.signed);
    const first = pending[0] || S.sigs[S.sigs.length - 1];
    sigCard.classList.toggle("empty", !pending.length);
    sigLabel.textContent = pending.length ? "Waiting for your signature" : "Nothing waiting for you";
    sigCard.innerHTML = first ? `<span class="lock">${ICON.lock}</span><span style="min-width:0"><div class="t">${esc(first.title)}</div><div class="m">${esc(pending.length ? first.meta : "Signed " + first.signed + " · simulated")}</div></span>${pending.length ? `<span class="n">${pending.length}</span>` : ""}`
      : `<span class="lock">${ICON.lock}</span><span><div class="t">Nothing to sign yet</div><div class="m">Sends, publishing and payments stop here</div></span>`;
    if (S.scene && !S.playing) setSeal(pending.length ? "waiting" : "rest");
  }
  function sign(item) {
    const i = S.sigs.findIndex(s => s.id === item.id);
    if (i >= 0) { Object.assign(S.sigs[i], item); if (sheet.classList.contains("open") && S.open === item.id) openSheet(item.id, true); }
    else { S.sigs.push({ ...item }); sigCard.classList.remove("pulse"); void sigCard.offsetWidth; sigCard.classList.add("pulse"); }
    renderSig();
  }
  // A scene can withdraw an unsigned item, e.g. when the reader unticks every recipient.
  function unsign(id) {
    const i = S.sigs.findIndex(s => s.id === id && !s.signed);
    if (i < 0) return;
    S.sigs.splice(i, 1);
    if (S.open === id) closeSheet();
    renderSig();
  }
  function openSheet(id, keepScroll) {
    const pending = S.sigs.filter(s => !s.signed);
    const it = S.sigs.find(s => s.id === id) || pending[0] || S.sigs[0];
    if (!it) return;
    S.open = it.id;
    const ta = h("textarea", { "aria-label": "Message text", spellcheck: "false" }, it.body || "");
    ta.addEventListener("input", () => { it.body = ta.value; it.edited = true; });
    const btn = h("button.holdbtn", { type: "button" }, h("span", it.action || "Hold to sign"));
    const foot = it.signed
      ? h("div.receipt.stamp", h("span", { html: "✓" }), `Signed ${it.signed}. ${it.after || "Held on this computer. Simulated: nothing was sent."}`)
      : h("div", { style: { display: "contents" } }, h("span.note", it.note || "Only you can sign this. Simulated: nothing leaves this page."), btn);
    const tabs = S.sigs.length > 1 ? h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } }, S.sigs.map(s => h("button.chip", { type: "button", style: { background: s.id === it.id ? "rgba(255,236,200,.1)" : "", color: "#efe6d6", borderColor: "rgba(255,236,200,.14)" }, on: { click: () => openSheet(s.id) } }, (s.signed ? "✓ " : "") + s.title))) : null;
    sheet.replaceChildren(
      h("div.sh", h("span.badge", "Trusted frame"), h("span.t", it.title), h("button.x", { type: "button", "aria-label": "Close", html: ICON.x, on: { click: closeSheet } })),
      h("div.sb", tabs,
        h("dl.meta", (it.fields || []).map(([k, v]) => [h("dt", k), h("dd", v)])),
        it.body != null ? ta : null,
        it.extra ? (typeof it.extra === "function" ? it.extra() : it.extra) : null,
        it.checks ? h("ul.checks", it.checks.map(c => h("li", { class: c.warn ? "warn" : "" }, c.t))) : null),
      h("div.sf", foot));
    if (!it.signed) K.hold(btn, 1100, () => {
      const now = clock.dataset.time || "10:42";
      it.signed = now; it.onSign?.(it);
      setTimeout(() => { openSheet(it.id); renderSig(); }, 350);
      if (S.phase === "use" || S.scene?.stage) S.scene?.onSigned?.(it, ctx);
    });
    sheet.classList.add("open");
    stepAside(); placeBubble();
  }
  function closeSheet() { sheet.classList.remove("open"); S.open = null; placeBubble(); }
  sigCard.addEventListener("click", () => (sheet.classList.contains("open") ? closeSheet() : openSheet()));

  // ---------- popovers ----------
  let popEl = null;
  function pop(anchorEl, content, { side = "right", w } = {}) {
    closePop();
    const r = rect(anchorEl);
    popEl = h("div.pop", { style: { width: w ? w + "px" : "" } }, h("button.x", { type: "button", "aria-label": "Close", html: ICON.x, on: { click: closePop } }), content);
    frame.append(popEl);
    const pw = popEl.offsetWidth, ph = popEl.offsetHeight, fw = frame.offsetWidth, fh = frame.offsetHeight;
    let x = side === "left" ? r.x - pw - 12 : r.x + r.w + 12, y = r.y;
    if (x + pw > fw - 16) x = r.x - pw - 12;
    if (x < 16) x = Math.min(fw - pw - 16, r.x);
    y = Math.max(76, Math.min(fh - ph - 130, y));
    popEl.style.left = x + "px"; popEl.style.top = y + "px";
    return popEl;
  }
  function closePop() { popEl?.remove(); popEl = null; }
  function toast(text, ms = 2600) { const t = h("div.toast", text); frame.append(t); setTimeout(() => t.remove(), ms); }

  // ---------- layers: L0 overview, L1 focus, L2 record ----------
  let focused = null;
  const moreOf = el => el._more || S.scene?.panels?.find(p => "p-" + p.id === el.id)?.more;
  const pid = el => el.id.replace(/^p-/, "");
  function crumb(el) {
    const ph = $(":scope>.ph", el); if (!ph) return;
    $(":scope>.crumbs", ph)?.remove();
    const btn = $(":scope>.px", ph);
    if (btn) { btn.innerHTML = el.classList.contains("focus") ? ICON.shut : ICON.open; btn.title = el.classList.contains("focus") ? "Back to the overview (Esc)" : "Open this panel"; }
    if (!el.classList.contains("focus")) return;
    const l2 = $(":scope>.pm>.l2", el), title = $(":scope>.pt", ph)?.textContent || "";
    ph.prepend(h("nav.crumbs", { "aria-label": "Layers" },
      h("button", { type: "button", on: { click: () => unfocus() } }, "Overview"), h("i", "›"),
      l2 ? h("button", { type: "button", on: { click: () => back() } }, title) : h("b", title),
      ...(l2 ? [h("i", "›"), h("b", l2.dataset.title)] : [])));
  }
  function focus(target) {
    const el = typeof target === "string" ? $("#p-" + target, canvas) : target?.closest?.(".panel");
    if (!el || !canvas.contains(el)) return null;
    if (el === focused) return el;
    stepAside();
    if (focused) unfocus({ instant: true });
    const c0 = canvas.getBoundingClientRect(), r0 = el.getBoundingClientRect(), s = S.scale;
    el._slot = { x: (r0.left - c0.left) / s, y: (r0.top - c0.top) / s, w: r0.width / s, h: r0.height / s };
    clearThreads(); closePop(); rest();
    focused = el;
    const more = moreOf(el);
    $(":scope>.pm", el)?.remove();
    if (more) el.append(h("aside.pm", more(ctx)));
    el.classList.add("focus"); canvas.classList.add("focusing");
    crumb(el);
    if (!S.fast) {
      const r1 = el.getBoundingClientRect();
      el.animate([{ clipPath: `inset(${(r0.top - r1.top) / s}px ${(r1.right - r0.right) / s}px ${(r1.bottom - r0.bottom) / s}px ${(r0.left - r1.left) / s}px round 20px)` }, { clipPath: "inset(0 round 20px)" }],
        { duration: 460, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    S.scene?.onFocus?.(pid(el), true, ctx);
    return el;
  }
  async function unfocus({ instant } = {}) {
    const el = focused; if (!el) return;
    focused = null;
    const finish = () => {
      el.classList.remove("focus"); canvas.classList.remove("focusing", "unfocusing");
      $(":scope>.pm", el)?.remove(); crumb(el);
      if (canvas.contains(el)) S.scene?.onFocus?.(pid(el), false, ctx);
    };
    if (instant || S.fast || !el._slot || !canvas.contains(el)) return finish();
    const c = canvas.getBoundingClientRect(), r1 = el.getBoundingClientRect(), s = S.scale, o = el._slot;
    const t = { l: c.left + o.x * s, t: c.top + o.y * s, r: c.left + (o.x + o.w) * s, b: c.top + (o.y + o.h) * s };
    canvas.classList.add("unfocusing");
    await el.animate([{ clipPath: "inset(0 round 20px)" }, { clipPath: `inset(${(t.t - r1.top) / s}px ${(r1.right - t.r) / s}px ${(r1.bottom - t.b) / s}px ${(t.l - r1.left) / s}px round 20px)` }],
      { duration: 300, easing: "cubic-bezier(.4,0,.2,1)" }).finished.catch(() => {});
    finish();
  }
  // L2: the record behind a claim, shown in the focused panel's side column. One record at a time.
  function drill(title, body, { from } = {}) {
    const el = from ? focus(from) : focused;
    if (!el) return null;
    stepAside();
    let pm = $(":scope>.pm", el);
    if (!pm) { pm = h("aside.pm.bare"); el.append(pm); }
    $(":scope>.l2", pm)?.remove();
    const card = h("section.l2", { data: { title } }, h("header", h("button.lb", { type: "button", "aria-label": "Back", on: { click: () => back() } }, "‹"), h("b", title)), body);
    pm.append(card); pm.classList.add("drilled"); pm.scrollTop = 0;
    crumb(el);
    return card;
  }
  function back() {
    if (!focused) return false;
    const pm = $(":scope>.pm", focused), l2 = pm && $(":scope>.l2", pm);
    if (l2) { l2.remove(); pm.classList.remove("drilled"); if (pm.classList.contains("bare")) pm.remove(); crumb(focused); return true; }
    // A scene may hold a layer of its own inside a focused panel; onBack returns true when it stepped back itself.
    if (S.scene?.onBack?.(pid(focused), ctx) === true) return true;
    unfocus(); return true;
  }

  // ---------- model chip ----------
  const MODELS = [["On device", "Fast", "Free, slower on long tasks"], ["On device", "Balanced", "Free · default"], ["Claude", "Deep", "est. $0.02 per answer"], ["OpenAI", "Balanced", "est. $0.01 per answer"]];
  function renderModel() {
    const m = store.get("model:" + (S.scene?.id || ""), S.scene?.model || [1]);
    const [p, e] = MODELS[m[0]] || MODELS[1];
    modelChip.innerHTML = `${ICON.cpu}<b>${p}</b> ${e}`;
  }
  modelChip.addEventListener("click", () => {
    const cur = store.get("model:" + S.scene.id, S.scene.model || [1])[0];
    pop(modelChip, h("div", h("h4", "Model for " + S.scene.name), h("div.muted", { style: { fontSize: "12px", marginBottom: "10px" } }, "Saved with this project. Changing the model never changes what Athena may do."),
      MODELS.map(([p, e, n], i) => h("button", { type: "button", style: { display: "flex", width: "100%", gap: "10px", alignItems: "center", padding: "8px 10px", borderRadius: "10px", background: i === cur ? "rgba(255,255,255,.07)" : "" }, on: { click: () => { store.set("model:" + S.scene.id, [i]); renderModel(); closePop(); toast(`${S.scene.name} now uses ${p} · ${e}. Simulated.`); } } },
        h("b", { style: { fontWeight: 500 } }, p), h("span.muted", e), h("span.muted", { style: { marginLeft: "auto", fontSize: "11.5px" } }, n)))), { w: 330 });
  });
  // The Blueprint chip. In a build-up and the setup it is the B key: the whole blueprint. In a workspace it shows
  // how each panel was put together. Develop has neither, so it is off there; it never carries over to another page.
  function setBlueprint(on) { frame.classList.toggle("blueprint", on); bpChip.classList.toggle("on", on); bpChip.setAttribute("aria-pressed", String(on)); }
  bpChip.addEventListener("click", () => {
    if (S.scene?.stage || S.phase !== "use") { S.onKey?.({ key: "b", target: bpChip, preventDefault() {} }); return; }
    setBlueprint(!frame.classList.contains("blueprint"));
  });

  // ---------- pointing ----------
  function addRef(el) {
    const label = el.dataset.ref;
    if (S.refs.some(r => r.label === label)) return;
    S.refs.push({ label, el });
    refsEl.append(h("span.ref", { html: ICON.point.replace("<svg", '<svg width="12" height="12" stroke="currentColor" fill="none" stroke-width="2"') + esc(label) }));
    input.focus();
  }
  addEventListener("keydown", e => { if (e.key === "Alt") frame.classList.add("pointing"); });
  addEventListener("keyup", e => { if (e.key === "Alt") frame.classList.remove("pointing"); });
  pointBtn.addEventListener("click", () => frame.classList.toggle("pointing"));
  frame.addEventListener("click", e => {
    if (!(e.altKey || frame.classList.contains("pointing"))) return;
    const el = e.target.closest("[data-ref]");
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    addRef(el);
    if (!e.altKey) frame.classList.remove("pointing");
  }, true);

  // ---------- asking ----------
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const text = input.value.trim();
    const refs = S.refs.map(r => r.label);
    if (!text && !refs.length) return;
    input.value = ""; refsEl.replaceChildren(); const refEls = S.refs.map(r => r.el); S.refs = [];
    const q = (refs.length ? "[" + refs.join(", ") + "] " : "") + text;
    const sc = S.scene, prompts = S.prompts || sc.prompts || [], onAsk = S.phase === "use" ? sc.onAsk : S.onAsk;
    // A pointed question goes to the scene first, so a reference label cannot trigger a canned prompt.
    if (refEls.length && onAsk) { const handled = await onAsk(text, refEls, ctx, q); if (handled) return; }
    const p = prompts.find(p => p.match && p.match.test(text));
    if (p) return run(p, q);
    if (!refEls.length && onAsk) { const handled = await onAsk(text, refEls, ctx, q); if (handled) return; }
    await say(`In this simulation I can answer a few prepared questions about ${sc.name}. Try “${prompts[0]?.label || "the suggestions"}”.`, { you: q });
  });
  async function run(p, asked) {
    if (S.playing) await skip();
    if (focused && !p.keepFocus) await unfocus();
    S.ran.add(p.label);
    renderSuggest();
    setSeal("working"); S.playing = true;
    clearThreads(); closePop();
    try { await p.run(ctx, asked || p.label); } finally { S.playing = false; renderSig(); }
  }
  function renderSuggest() {
    // A prompt may carry when(ctx): it is offered only while that holds (typed questions still reach it).
    const list = (S.prompts || S.scene?.prompts || []).filter(p => !S.ran.has(p.label) && (!p.when || p.when(ctx))).slice(0, 3);
    suggest.replaceChildren(...list.map(p => h("button", { type: "button", title: p.label, on: { click: () => run(p) } }, h("span", "↗"), p.label)));
    fitSuggest();
  }
  // Whole chips only: drop the last suggestion rather than cut a label mid-word.
  function fitSuggest() {
    const all = [...suggest.children], room = suggest.clientWidth;
    if (!room) return;
    all.forEach(b => { b.hidden = false; b.style.transition = "none"; b.style.flex = "none"; });
    const w = all.map(b => b.offsetWidth), gap = 6;
    let n = all.length;
    while (n > 1 && w.slice(0, n).reduce((a, x) => a + x, 0) + gap * (n - 1) > room) n--;
    all.forEach((b, i) => { b.hidden = i >= n; b.style.flex = ""; b.style.transition = ""; });
  }
  new ResizeObserver(() => fitSuggest()).observe(suggest);
  // A panel's header never shows a cut subtitle: when it does not fit whole, the subtitle steps aside until the
  // panel is wide enough (opened, or on a wider window) and the header's tooltip keeps it.
  function fitHead(ph) {
    const ps = $(":scope > .ps:not(.jr-count)", ph);
    if (!ps) return;
    ps.hidden = false;
    ps.hidden = !!ps.textContent && ps.scrollWidth > ps.clientWidth;
    if (ps.hidden) ph.title = ps.textContent; else ph.removeAttribute("title");
  }
  const headRO = new ResizeObserver(es => es.forEach(e => fitHead(e.target)));
  const headMO = new MutationObserver(ms => new Set(ms.map(m => m.target.nodeType === 1 ? m.target.closest(".ph") : m.target.parentElement?.closest(".ph"))).forEach(ph => ph && fitHead(ph)));
  new MutationObserver(() => $$(".panel > .ph", canvas).forEach(ph => { if (ph._fit) return; ph._fit = true; headRO.observe(ph); headMO.observe(ph, { childList: true, characterData: true, subtree: true }); })).observe(canvas, { childList: true });
  document.fonts?.ready.then(() => $$(".panel > .ph", canvas).forEach(fitHead));

  // ---------- scene lifecycle ----------
  const ctx = {
    get fast() { return S.fast; }, get frame() { return frame; }, get canvas() { return canvas; },
    panel: id => $("#p-" + id, canvas), body: id => $("#p-" + id + " > .pb", canvas),
    look, rest, say, thread, clearThreads,
    // Floating replies sit in this element (the top of the panel that asks) when it is on the page; null lets them float.
    voiceAt(el) { S.voiceHost = el || null; placeVoice(); }, sign, unsign, pop, closePop, toast, rect, openSheet, closeSheet,
    focus, unfocus, drill, back, get focused() { return focused; },
    source(id, st) { const el = $(`.src[data-id="${id}"]`, sourcesEl); if (el) el.dataset.s = st; },
    async reveal(id) {
      const p = $("#p-" + id, canvas);
      if (!p || p.dataset.state === "ready" || p.dataset.state === "composing") return;
      p.dataset.state = "composing";
      if (!S.fast) { p.append(h("i.scan")); }
      S.scene.onReveal?.(id, ctx);
      setTimeout(() => { p.dataset.state = "ready"; $(".scan", p)?.remove(); }, S.fast ? 0 : 1100);
    },
    later(fn, ms) { const t = setTimeout(fn, ms); S.timers.push(t); return t; },
    every(fn, ms) { const t = setInterval(fn, ms); S.timers.push(t); return t; },
    alive: tok => tok === S.token,
    get token() { return S.token; },
    store: id => K.store("lumen-" + id),
    sleep: ms => (S.fast ? Promise.resolve() : sleep(ms)),
    setSeal,
    // journey phases
    get phase() { return S.phase; }, get scene() { return S.scene; }, get scale() { return S.scale; },
    get jr() { return journey(S.scene.id); },
    flow: id => flows[id],
    go: (phase, opts = {}) => show(S.scene.id, { ...opts, phase }),
    open: (id, opts = {}) => show(id, opts),
    head({ kicker: k, title: t } = {}) {
      if (k) setKicker(k);
      if (t != null && title.dataset.t !== t) {
        title.dataset.t = t;
        if (S.fast || !title.textContent) title.innerHTML = t;
        else title.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(6px)" }], { duration: 180 }).finished.then(() => { title.innerHTML = t; title.animate([{ opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0)" }], { duration: 320 }); });
      }
    },
    prompts(list) { S.prompts = list; S.ran = new Set(); renderSuggest(); },
    refreshPrompts: () => renderSuggest(),
    onAsk(fn) { S.onAsk = fn; },
    onKey(fn) { S.onKey = fn; },
    steps: (n, at) => setSteps(n, at),
    day(label) { S.day = label; tick(); },
    stepper: () => renderStepper(),
    playing(on) { S.playing = on; skipBtn.hidden = !on; replayBtn.hidden = on || !!S.scene?.stage; setSeal(on ? "working" : "rest"); if (!on) { S.fast = K.reduced; renderSig(); } },
  };

  function panelEl(p) {
    const el = h("section.panel", { id: "p-" + p.id, data: { state: "pending", wait: p.wait || "Composing…" }, style: { gridArea: p.area || p.id } },
      h("i.shimmer"),
      h("header.ph", h("span.pt", p.title), p.sub ? h("span.ps", p.sub) : null, h("span.sp"), p.tag ? h("span.tag", p.tag) : null,
        p.focus === false ? null : h("button.px", { type: "button", "aria-label": "Open " + p.title, title: "Open this panel", html: ICON.open, on: { click: e => { e.stopPropagation(); const el = e.currentTarget.closest(".panel"); el === focused ? unfocus() : focus(el); } } })),
      h("div.pb"),
      h("div.bp", h("b", p.title), h("span.o", { class: p.origin === "new" ? "new" : "" }, p.origin === "new" ? "New branch · composed now" : "Saved view · reused"),
        h("dl", h("dt", "component"), h("dd", p.component || p.id), h("dt", "binds"), h("dd", p.binding || "—"), h("dt", "source"), h("dd", p.source || "—"), h("dt", "layout"), h("dd", p.origin === "new" ? "est. 1.4k tokens, validated locally" : "0 tokens · exact match"))));
    return el;
  }

  function journey(id) { return (S.jr[id] ||= { phase: null, answers: {}, how: {}, notes: [], built: false, used: false, path: null, forget: {}, closed: false }); }
  const PHASES = [["build", "Build-up"], ["use", "Use"], ["next", "Develop"]];
  function renderStepper() {
    const sc = S.scene; if (!sc) return;
    const jr = journey(sc.id), has = !!flows[sc.id];
    if (sc.stage) {
      stepper.replaceChildren(...(sc.phases || []).map(([id, label, sub], i) => h("button.step", {
        type: "button", "aria-current": String(S.phase === id), data: { phase: id, done: String(!!jr.done?.[id] && S.phase !== id) }, title: label,
        on: { click: () => S.phase !== id && show(sc.id, { phase: id }) },
      }, h("span.n", jr.done?.[id] && S.phase !== id ? "✓" : String(i + 1)), h("span.l", h("b", label), h("small", (typeof sub === "function" ? sub(jr) : sub) || "")))));
      return;
    }
    const answered = Object.keys(jr.answers).length;
    const sub = { build: jr.built ? `${answered} answers` : "Questions", use: jr.used ? "Delivered" : jr.built || S.phase === "use" ? "In use" : "Workspace", next: jr.closed ? "Archived" : jr.path ? { grow: "Growing", reuse: "Reused", close: "Closing" }[jr.path] : "What next" };
    const done = { build: jr.built, use: jr.used, next: !!jr.closed };
    stepper.replaceChildren(...PHASES.map(([id, label], i) => h("button.step", {
      type: "button", "aria-current": String(S.phase === id), disabled: !has && id !== "use",
      data: { phase: id, done: String(!!done[id] && S.phase !== id) }, title: `${label} (${["B", "U", "D"][i]})`,
      on: { click: () => S.phase !== id && show(sc.id, { phase: id }) },
    }, h("span.n", done[id] && S.phase !== id ? "✓" : String(i + 1)), h("span.l", h("b", label), h("small", sub[id])))));
  }

  async function show(id, { replay = false, phase, morph } = {}) {
    const sc = scenes.find(s => s.id === id) || scenes[0];
    const tok = ++S.token;
    S.timers.forEach(t => { clearTimeout(t); clearInterval(t); }); S.timers = [];
    closePop(); closeSheet(); clearThreads(true);
    if (focused) unfocus({ instant: true });
    const jr = journey(sc.id);
    const own = sc.stage ? (sc.phases || [["main"]]).map(p => p[0]) : null;
    phase = own ? (own.includes(phase) ? phase : own.includes(jr.phase) ? jr.phase : own[0]) : flows[sc.id] ? (phase || jr.phase || "build") : "use";
    if (S.scene) {
      S.scene.leave?.(ctx);
      if (!S.fast && canvas.children.length) { canvas.classList.add(morph ? "fading" : "leaving"); await sleep(morph ? 260 : 420); }
    }
    if (tok !== S.token) return;
    canvas.classList.remove("leaving", "fading");
    S.scene = sc; S.ran = new Set(); S.sigs = []; S.fast = K.reduced;
    S.phase = phase; jr.phase = phase; S.prompts = phase === "use" ? null : []; S.onAsk = null; S.onKey = null; S.day = null; tick();
    frame.dataset.scene = sc.id; frame.dataset.phase = phase;
    const root = document.documentElement.style;
    root.setProperty("--a1", sc.accent[0]); root.setProperty("--a2", sc.accent[1]); root.setProperty("--a3", sc.accent[2]);
    history.replaceState(null, "", "#" + sc.id + (flows[sc.id] || sc.stage ? "/" + phase : ""));
    setupChip.classList.toggle("on", sc.id === "welcome"); setupChip.setAttribute("aria-pressed", String(sc.id === "welcome"));
    setBlueprint(false);
    bpChip.disabled = !sc.stage && phase === "next";
    bpChip.title = bpChip.disabled ? "Develop has no blueprint to show" : sc.stage || phase === "build" ? "Show the whole blueprint (B)" : "Show how each panel was put together";
    $$(".proj", rail).forEach(b => b.setAttribute("aria-current", b.dataset.id === sc.id));
    renderStepper();
    title.dataset.t = "";
    line.textContent = ""; voice.dataset.empty = ""; S.voiceHost = null; S.aim = null; clearTimeout(foldT); bubble.classList.remove("folded"); placeVoice(); lens.classList.add("rest"); setSteps(0, 0);
    canvas.className = "canvas"; canvas.dataset.scene = sc.id; canvas.dataset.phase = phase;
    if (sc.stage) {
      tools.replaceChildren(); sourcesEl.replaceChildren(); canvas.replaceChildren();
      canvas.classList.add("custom");
      renderModel(); renderSuggest(); renderSig();
      skipBtn.hidden = true; replayBtn.hidden = true;
      await sc.stage(ctx, phase, tok, { replay });
      return;
    }
    if (phase !== "use") {
      tools.replaceChildren(); sourcesEl.replaceChildren(); canvas.replaceChildren();
      canvas.classList.add("journey");
      renderModel(); renderSuggest(); renderSig();
      skipBtn.hidden = true; replayBtn.hidden = false;
      await J[phase](ctx, sc, flows[sc.id], tok, { replay });
      return;
    }
    setKicker(sc.kicker);
    title.innerHTML = sc.question;
    tools.replaceChildren(...(sc.tools ? sc.tools(ctx) : []));
    sourcesEl.replaceChildren(...sc.sources.map(s => h("span.src", { data: { id: s.id, s: "idle" }, title: s.meta }, h("i"), s.label)));
    canvas.replaceChildren(...sc.panels.map(panelEl));
    renderModel(); renderSuggest(); renderSig();
    sc.build(ctx);
    if (morph) await morphIn(morph, tok);
    if (tok !== S.token) return;
    await play(sc, tok);
  }

  // Build-up hands over its blueprint tiles; each flies to the panel it became and lands as its reserved outline.
  async function morphIn(clones, tok) {
    const items = clones.map(cl => ({ cl, p: $("#p-" + cl.dataset.panel, canvas) }));
    items.forEach(({ p }) => p && (p.style.opacity = "0"));
    if (S.fast) { clones.forEach(c => c.remove()); items.forEach(({ p }) => p && (p.style.opacity = "")); return; }
    await new Promise(r => requestAnimationFrame(r));
    const anims = items.map(({ cl, p }, i) => {
      if (!p) return cl.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(.9)" }], { duration: 400, fill: "forwards" }).finished;
      const r = rect(p);
      return cl.animate([{}, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px", borderRadius: "20px", borderColor: "rgba(255,255,255,.1)", background: "rgba(255,255,255,0)" }],
        { duration: 900, delay: i * 70, easing: "cubic-bezier(.65,0,.2,1)", fill: "forwards" }).finished;
    });
    await Promise.all(anims.map(a => a.catch(() => {})));
    items.forEach(({ p }) => p && (p.style.opacity = ""));
    clones.forEach(c => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }).finished.then(() => c.remove(), () => c.remove()));
    if (tok === S.token) await sleep(200);
  }

  async function play(sc, tok) {
    S.playing = true; setSeal("working");
    skipBtn.hidden = false; replayBtn.hidden = true;
    const script = sc.script || [];
    for (let i = 0; i < script.length; i++) {
      if (tok !== S.token) return;
      const st = script[i];
      setSteps(script.length, i);
      if (st.source) [].concat(st.source).forEach(s => ctx.source(s, "reading"));
      const moves = [];
      if (st.reveal) [].concat(st.reveal).forEach(r => ctx.reveal(r));
      if (st.look) moves.push(look(typeof st.look === "function" ? st.look(ctx) : st.look, st.label, st.lookOpts));
      if (st.say) moves.push(say(typeof st.say === "function" ? st.say(ctx) : st.say)); // a function reads live state
      if (st.do) moves.push(Promise.resolve(st.do(ctx)));
      await Promise.all(moves);
      if (tok !== S.token) return;
      await ctx.sleep(st.wait ?? 700);
      if (st.source) [].concat(st.source).forEach(s => ctx.source(s, "done"));
      if (st.clear !== false && !S.fast) clearThreads();
    }
    if (tok !== S.token) return;
    setSteps(script.length, script.length);
    sc.panels.forEach(p => ctx.reveal(p.id));
    sc.sources.forEach(s => ctx.source(s.id, "done"));
    S.playing = false; S.fast = K.reduced;
    skipBtn.hidden = true; replayBtn.hidden = false;
    rest(); renderSig();
    sc.done?.(ctx);
    if (flows[sc.id]) {
      const jr = journey(sc.id);
      S.prompts = [...(sc.prompts || []), { label: "It's delivered. What next?", run: () => { jr.used = true; return show(sc.id, { phase: "next" }); } }];
      renderSuggest();
    }
  }
  async function skip() {
    if (!S.playing) return;
    S.fast = true; sayCtl?.abort();
    await new Promise(r => { const t = setInterval(() => { if (!S.playing) { clearInterval(t); r(); } }, 16); });
    clearThreads();
  }
  skipBtn.addEventListener("click", skip);
  replayBtn.addEventListener("click", () => show(S.scene.id, { replay: true, phase: S.phase }));

  function scene(def) { scenes.push(def); }
  function flow(id, spec) { flows[id] = spec; }
  const t0 = new Date(2027, 1, 24, 10, 42);
  function tick() {
    const n = new Date(t0.getTime() + Math.floor((performance.now()) / 60000) * 60000);
    const hh = String(n.getHours()).padStart(2, "0"), mm = String(n.getMinutes()).padStart(2, "0");
    clock.dataset.time = hh + ":" + mm; clock.textContent = (S.day || "Wed 24 Feb") + " · " + hh + ":" + mm;
  }
  function start() {
    document.body.append(viewport);
    fit(); addEventListener("resize", fit);
    const listed = scenes.filter(s => !s.hidden);
    rail.replaceChildren(...listed.map((s, i) => h("button.proj", { type: "button", role: "tab", data: { id: s.id }, title: `${s.name} · ${s.role} (${i + 1})`, on: { click: () => S.scene?.id !== s.id && show(s.id) } },
      h("span", { html: `<svg viewBox="0 0 24 24">${s.glyph}</svg>` }), h("span.nm", s.name), h("span.rl", s.role))));
    tick(); setInterval(tick, 15000);
    renderReply(); placeVoice();
    addEventListener("resize", () => placeBubble());
    addEventListener("keydown", e => {
      if (e.target.closest?.("input,textarea")) { if (e.key === "Escape") e.target.blur(); return; }
      if (e.key === "Escape") {
        if (sheet.classList.contains("open")) closeSheet(); else if (popEl) closePop(); else if (focused) back();
        frame.classList.remove("pointing");
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (S.onKey && S.onKey(e)) return;
      const n = +e.key; if (n >= 1 && n <= listed.length) show(listed[n - 1].id);
      const ph = { b: "build", u: "use", d: "next" }[e.key.toLowerCase()];
      if (ph && flows[S.scene?.id] && ph !== S.phase) show(S.scene.id, { phase: ph });
      if (e.key === "/") { e.preventDefault(); input.focus(); }
    });
    if (scenes.some(s => s.id === "welcome")) { setupChip.hidden = false; setupChip.addEventListener("click", () => S.scene?.id !== "welcome" && show("welcome")); }
    const [id, phase] = location.hash.slice(1).split("/");
    const sc = scenes.find(s => s.id === id);
    const valid = sc?.stage ? (sc.phases || []).map(p => p[0]) : ["build", "use", "next"];
    show(sc ? id : listed[0].id, { phase: valid.includes(phase) ? phase : undefined });
  }
  return { scene, flow, start, ctx, h, ICON, S };
})();
