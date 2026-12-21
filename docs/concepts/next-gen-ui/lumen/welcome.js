"use strict";
// Lumen · first-run setup, built up the way a project is: Athena's blueprint behind, one question in front.
// Order: Engine (required), Tone (optional: how Athena writes and, if you want, how she talks and hears you),
// Twin (optional, set up per channel), then the summary. A confirmed answer changes the blueprint at once:
// the part it fills redraws and pulses, and the panel names what landed.
// The center layout (chosen over a dock and a thread): the question in front, mid-stage, and the blueprint
// around it, the current step's parts on the two sides. B (or Blueprint) hides the question and shows the
// blueprint at full size; B or Enter brings it back. Athena's replies go where the Replies switch says
// (lumen.js); when they float, they head the panel.
// The build-up's grammar stays: a suggestion with its reason, a preview on hover, Decide for me and
// Not sure yet, locks that show their reason, and the trusted frame for anything that stores a credential or
// lets Athena write as you. L0: the panel and the blueprint. L1: Details on the panel, or a click on a part of
// the blueprint. L2: a record (a test call, the key vault) opened from there.
// This file holds the frame and the engine; welcome-tone.js and welcome-twin.js register theirs through WL.
// Brand marks come from brands.js. Simulated: no account is contacted, nothing is downloaded.
const WL = (() => {
  const { h, $, $$ } = K;
  const LOCK = J.LOCK;
  const icon = p => `<svg class="wl-ic" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const IC = {
    you: '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c0-4 3.4-6.6 7.5-6.6s7.5 2.6 7.5 6.6"/>',
    athena: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>',
    cloud: '<path d="M7 18h10.5a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.3 8.6 4.7 4.7 0 0 0 7 18Z"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16.5 6.5 19 9M14.5 8.5l2 2"/>',
    vault: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M12 9v1M12 14v1"/>',
    shield: '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 10 4-1.7 7-5.6 7-10V6Z"/>',
    coin: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6Z"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    engine: '<path d="M4 12h3l2-6 4 12 2-6h5"/>',
    tone: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
    twin: '<circle cx="9" cy="9" r="3.2"/><path d="M3.5 19c0-3 2.5-5.4 5.5-5.4s5.5 2.4 5.5 5.4"/><path d="M15 6.2a3.2 3.2 0 0 1 0 5.6M17 13.8c2 .8 3.5 2.8 3.5 5.2"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
  };
  // A brand where a brand is meant (brands.js); Athena's own mark is the seal the header uses.
  const brand = id => { const b = BRAND[id]; return b ? h("span.wl-brand", { title: b.title, style: { color: b.color }, html: `<svg viewBox="0 0 24 24" aria-hidden="true">${b.d.map(d => `<path fill="currentColor" d="${d}"/>`).join("")}</svg>` }) : null; };
  const mark = () => h("span.seal.wl-mark", { data: { state: "rest" } }, h("i"), h("i"), h("i"));
  const glyph = ic => (ic instanceof Node ? ic : BRAND[ic] ? brand(ic) : h("span.wl-gl", { html: icon(ic) }));

  // ---------- state (this computer only) ----------
  const store = K.store("lumen-welcome"); // the namespace ctx.store("welcome") uses
  const blank = () => ({ v: 2, seen: false, a: { engine: {}, tone: {}, twin: {} }, how: { engine: {}, tone: {}, twin: {} }, done: {}, signed: {}, x: {} });
  let st = (() => { const s = store.get("state", null); return s && s.v === 2 ? { ...blank(), ...s } : blank(); })();
  const save = () => store.set("state", st);
  function reset(id) {
    if (!st.a[id]) return;
    st.a[id] = {}; st.how[id] = {}; st.done[id] = false; st.signed[id] = null;
    PH[id]?.reset?.(st.x);
    save();
  }

  // ---------- registry: phases, blueprint parts, larger views, question kinds ----------
  const PH = {}, NODES = [], LINKS = [], VIEWS = [], KIND = {};
  const phase = spec => (PH[spec.id] = spec);
  const node = spec => NODES.push(spec);
  const link = spec => LINKS.push(spec);
  const view = spec => VIEWS.push(spec);
  const kind = (name, fn) => (KIND[name] = fn);

  // A hovered option previews into the blueprint without being an answer.
  let PV = null;
  const val = (p, id) => (PV && PV.p === p && PV.id === id ? PV.v : st.a[p]?.[id]);
  const isPv = (p, id) => !!PV && PV.p === p && PV.id === id;
  const how = (p, id) => st.how[p]?.[id];
  const has = (p, id) => val(p, id) !== undefined;
  const Q = { val, isPv, how, has, get st() { return st; }, get mode() { return W?.mode; }, get active() { return RUN?.P.id; }, get layout() { return UI.layout; } };

  // How Athena speaks during setup follows the tone already chosen (calm colleague until then).
  const CALM = { warmth: 2, brevity: 3, challenge: 2, initiative: 1 };
  const dials = () => st.x.dials || CALM;
  const phrase = v => { const d = dials(); return (d.brevity >= 3 && v.brief) || (d.warmth >= 3 && v.warm) || v.plain || v.brief; };

  // ================= the layout: the question in front, the blueprint around it =================
  const UI = { layout: "center", exposed: false };
  const PILL = h("button.wl-pill", { type: "button", on: { click: () => expose(false) } }, h("span.wl-pi", { html: icon(IC.up) }), h("span.wl-pt"), h("kbd", "B"));
  let HELLO = false;
  const qText = (s, R) => (typeof s.q === "function" ? s.q(R) : s.q);
  function applyLayout() {
    const c = CUR; if (!c) return;
    c.canvas.dataset.layout = UI.layout;
    c.canvas.classList.toggle("exposed", UI.exposed);
    $(".wl-pt", PILL).textContent = HELLO ? "Back to the greeting" : RUN?.cur ? `Back to the question: ${qText(RUN.cur, RUN)}` : "Back to the summary";
    if (W) { draw(); wires(1000); }
  }
  function expose(v = !UI.exposed) { if (UI.exposed === v) return; UI.exposed = v; CUR?.closePop(); applyLayout(); }
  // B shows or hides the whole blueprint; while it shows, Enter or Escape brings the question back.
  function blueKey(e) {
    if (e.key === "b" || e.key === "B") { expose(); return true; }
    if (!UI.exposed) return false;
    if (e.key === "Enter" || e.key === "Escape") { expose(false); return true; }
    return /^[1-9]$/.test(e.key);
  }

  // ================= the top of the panel =================
  // Athena's words when her replies float (lumen.js moves its voice into VS), and under them what the last answer
  // changed in the blueprint, with a way to see it. A panel rebuilt for a new question takes both along.
  const VS = h("div.wl-vslot"), VL = h("div.wl-vl"), VH = h("div.wl-voice.vhost", VS, VL);

  // ================= the blueprint (back layer) =================
  let W = null;
  function ensureWorld() {
    if (W) return W;
    const svg = K.svg("svg", { class: "wl-wires", "aria-hidden": "true" });
    const area = h("div.wl-area", svg);
    const root = h("div.wl-world", h("div.wl-glow"), area);
    W = { root, area, svg, els: new Map(), views: new Map(), mode: "all", raf: 0 };
    for (const v of VIEWS) { const el = h("div.wl-view", { data: { id: v.id } }); W.views.set(v.id, el); area.append(el); }
    for (const n of NODES) {
      const el = h("div.wl-n", { class: n.cls || "", data: { id: n.id, ph: n.ph || "" } });
      if (n.open) { el.classList.add("act"); el.tabIndex = 0; el.addEventListener("click", e => { if (!e.target.closest("button")) openPart(n, el); }); }
      W.els.set(n.id, el); area.append(el);
    }
    return W;
  }
  function openPart(n, el) {
    const c = RUN?.c || CUR; if (!c) return;
    const body = n.open(Q, c);
    if (body) c.pop(el, h("div.wl-pop", h("h4", n.title || n.id), body), { w: 360 });
  }
  // A part sits elsewhere while the question covers the middle of the stage: at["engine@center"] before at.engine.
  const atOf = (n, mode) => (!UI.exposed && n.at[mode + "@" + UI.layout]) || n.at[mode];
  const boxOf = (v, mode) => (!UI.exposed && v.box[mode + "@" + UI.layout]) || v.box[mode];
  // Lays out the blueprint for a mode and redraws every part from the answers.
  function draw(mode = W.mode) {
    if (!W) return;
    const was = W.mode; W.mode = mode;
    W.root.dataset.mode = mode;
    W.root.dataset.active = RUN?.P.id || "";
    for (const n of NODES) {
      const el = W.els.get(n.id), at = atOf(n, mode);
      el.classList.toggle("off", !at);
      if (at) { el.style.left = at[0] + "%"; el.style.top = at[1] + "%"; }
      if (!at && el.childElementCount) continue;
      el.dataset.s = n.state ? n.state(Q) || "" : "";
      el.dataset.dim = String(!!n.ph && mode !== "all" && mode !== n.ph && !(n.also || []).includes(mode));
      el.replaceChildren(...[].concat(n.draw(Q, mode) || []).flat().filter(x => x != null && x !== false));
    }
    for (const v of VIEWS) {
      const el = W.views.get(v.id), box = boxOf(v, mode);
      el.classList.toggle("off", !box);
      if (box) Object.assign(el.style, { left: box[0] + "%", top: box[1] + "%", width: box[2] - box[0] + "%", height: box[3] - box[1] + "%" });
      if (box) v.render(el, Q, mode);
    }
    wires(was !== mode ? 900 : 60);
  }
  // Wires follow their parts while they move (a new mode, or the stage making room for the question).
  function wires(ms) {
    W.until = Math.max(W.until || 0, performance.now() + ms);
    if (W.raf) return;
    const step = () => { paint(); W.raf = performance.now() < W.until ? requestAnimationFrame(step) : 0; };
    step();
  }
  function paint() {
    const s = (RUN?.c || CUR)?.scale || 1, ar = W.area.getBoundingClientRect();
    if (!ar.width) return;
    const box = el => { const r = el.getBoundingClientRect(); return { x: (r.left - ar.left) / s, y: (r.top - ar.top) / s, w: r.width / s, h: r.height / s }; };
    const paths = [];
    for (const l of LINKS) {
      if (!l.modes.includes(W.mode)) continue;
      const a = W.els.get(l.from), b = W.els.get(l.to);
      if (!a || !b || a.classList.contains("off") || b.classList.contains("off")) continue;
      const A = box(a), B = box(b), d = route(A, B);
      const s0 = l.state ? l.state(Q) : "set";
      paths.push(K.svg("path", { d, class: "w " + (s0 || "empty"), "data-id": l.id }));
    }
    W.svg.replaceChildren(...paths);
  }
  function route(A, B) {
    const ac = { x: A.x + A.w / 2, y: A.y + A.h / 2 }, bc = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
    if (Math.abs(bc.x - ac.x) > Math.abs(bc.y - ac.y) * 1.2) {
      const dir = Math.sign(bc.x - ac.x) || 1;
      const x1 = dir > 0 ? A.x + A.w : A.x, x2 = dir > 0 ? B.x : B.x + B.w, mx = (x1 + x2) / 2;
      return `M${x1},${ac.y} C${mx},${ac.y} ${mx},${bc.y} ${x2},${bc.y}`;
    }
    const dir = Math.sign(bc.y - ac.y) || 1;
    const y1 = dir > 0 ? A.y + A.h : A.y, y2 = dir > 0 ? B.y : B.y + B.h, my = (y1 + y2) / 2;
    return `M${ac.x},${y1} C${ac.x},${my} ${bc.x},${my} ${bc.x},${y2}`;
  }
  // A light that runs along a wire: the test call.
  async function packet(c, id, { back = false, ms = 900 } = {}) {
    const p = $(`path[data-id="${id}"]`, W.svg); if (!p || c.fast) return;
    const dot = h("i.wl-packet", { style: { offsetPath: `path("${p.getAttribute("d")}")` } });
    W.area.append(dot);
    await dot.animate(back ? [{ offsetDistance: "100%" }, { offsetDistance: "0%" }] : [{ offsetDistance: "0%" }, { offsetDistance: "100%" }], { duration: ms, easing: "cubic-bezier(.5,0,.3,1)" }).finished.catch(() => {});
    dot.remove();
  }
  // A part of the blueprint, or a [data-slot] inside a larger view, pulses when an answer lands on it.
  const target = id => (id == null || !W ? null : W.els.get(id) || $(`[data-slot="${CSS.escape(id)}"]`, W.area));
  function pulse(id) { const el = target(id); if (!el) return; el.classList.remove("land"); void el.offsetWidth; el.classList.add("land"); }

  // ================= the question (front layer) =================
  let RUN = null, CUR = null;
  const answers = P => st.a[P.id];
  const steps = P => P.steps.filter(s => !s.when || s.when(answers(P), st));
  const optsOf = (s, R) => (typeof s.opts === "function" ? s.opts(R) : s.opts || []);
  const recOf = (s, R) => (typeof s.rec === "function" ? s.rec(R) : s.rec);
  function labelOf(s, v, R) {
    if (s.val) return s.val(v, R);
    const o = optsOf(s, R).find(o => o.v === v);
    return o ? o.short || o.label : String(v);
  }
  const bpButton = () => h("button.wl-bpb", { type: "button", title: "Show the whole blueprint (B)", "aria-label": "Show the whole blueprint", on: { click: () => expose(true) } }, h("span", { html: icon(IC.layers) }), h("span.t", "Blueprint"));

  function run(c, tok, P, { review = false } = {}) {
    const cin = h("div.wl-cin"), card = h("section.wl-card", { "aria-live": "polite" }, cin);
    c.canvas.append(card);
    const R = { c, tok, P, card, cin, cur: null, forced: null, last: null, review, landed: null, alive: () => c.alive(tok) && RUN === R };
    R.answer = (s, v, hw = "you") => answer(R, s, v, hw);
    R.answerId = (id, v, hw = "you") => { const s = P.steps.find(x => x.id === id); if (s) answer(R, s, v, hw); };
    R.goto = s => { R.forced = s; R.cur = s; renderCard(R, -1); };
    R.rerender = () => renderCard(R, 0, true);
    R.preview = (v, s = R.cur) => { PV = v === undefined ? null : { p: P.id, id: s.id, v }; draw(); };
    RUN = R; CUR = c;
    c.onKey(e => key(R, e));
    nextStep(R, true);
    return R;
  }
  // Normally the next unanswered question. Reopening a finished step reviews every question in order,
  // with the earlier answer selected; Enter keeps it.
  function nextStep(R, first) {
    const list = steps(R.P);
    R.cur = R.forced || (R.review ? (first ? list[0] : list[list.indexOf(R.last) + 1]) : list.find(s => answers(R.P)[s.id] === undefined));
    if (R.cur) { renderCard(R, first ? 0 : 1); applyLayout(); return; }
    if (R.review) { st.done[R.P.id] = true; save(); R.c.stepper(); R.c.say("Saved."); R.c.later(() => R.c.go("ready"), 900); return; }
    R.P.finish(R);
  }
  function api(R, s) {
    const x = (st.x[R.P.id + "." + s.id] ||= {});
    return {
      R, c: R.c, s, x, st, Q, rec: recOf(s, R), cur: answers(R.P)[s.id],
      pick: (v, from) => R.answer(s, v, "you", from),
      preview: v => R.preview(v, s),
      save, rerender: R.rerender, phrase,
    };
  }
  // The panel, in three blocks: what Athena says and asks, the answer, the help.
  function renderCard(R, dir = 1, quiet) {
    const { P, cin, c } = R, s = R.cur, list = steps(P), n = list.indexOf(s);
    const a = api(R, s), rec = a.rec;
    const body = (KIND[s.kind || "choice"] || KIND.choice)(s, a);
    const dots = h("span.wl-dots", list.map((x, i) => h("i", { class: answers(P)[x.id] !== undefined ? "done" : i === n ? "on" : "" })));
    const back = n > 0 ? h("button.wl-back", { type: "button", title: "The previous question", on: { click: () => R.goto(list[n - 1]) } }, "‹ Back") : null;
    const decide = s.noDecide ? null : h("button.wl-mini", { type: "button", title: "Take my suggestion", on: { click: () => decideOne(R) } }, s.decideLabel || "Decide for me");
    const unsure = s.noDecide || s.noUnsure ? null : h("button.wl-mini", { type: "button", title: "Take the suggestion for now and flag it to revisit", on: { click: () => R.answer(s, s.assume ? s.assume(a) : rec, "assumed") } }, "Not sure yet");
    const more = s.more || P.more ? h("button.wl-mini.ghost", { type: "button", title: "Details (L1)", on: { click: e => details(R, s, e.currentTarget) } }, "Details") : null;
    const skip = P.skip ? h("button.wl-skip", { type: "button", on: { click: () => P.skip.run(R) } }, P.skip.label) : null;
    const sug = rec !== undefined && s.because && !s.hideSug ? h("p.wl-sug", h("span", "I suggest "), h("b", labelOf(s, rec, R)), h("span", ". " + (typeof s.because === "function" ? s.because(R) : s.because))) : null;
    if (R.landed && !R.landed.at) R.landed.at = s;
    VL.replaceChildren(...(R.landed && R.landed.at === s ? [h("div.landed", h("span", { html: icon(IC.check) }), h("span", "In the blueprint: ", h("b", R.landed.label)),
      h("button.show", { type: "button", on: { click: () => { const id = R.landed?.id; expose(true); setTimeout(() => pulse(id), 450); } } }, "Show"))] : []));
    cin.replaceChildren(
      h("div.wl-ca", VH,
        h("header.wl-ch", h("span.wl-kick", h("b", P.label), h("span", `${n + 1} of ${list.length}`), h("em", P.need)), dots, h("span.sp"), back, bpButton()),
        h("h3", qText(s, R)),
        s.why ? h("p.wl-why", h("b", "Why I ask · "), typeof s.why === "function" ? s.why(R) : s.why) : null),
      h("div.wl-body", body),
      h("div.wl-cc", sug, h("footer.wl-cf", decide, unsure, more, h("span.sp"), skip)));
    R.card.dataset.kind = s.kind || "choice";
    R.card.classList.remove("sent");
    if (!quiet && !c.fast) cin.animate([{ opacity: 0, transform: `translateY(${dir * 12}px)` }, { opacity: 1, transform: "none" }], { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" });
    PV = null; draw();
    s.enter?.(a);
  }
  // The blueprint changes as soon as an answer is confirmed: its part redraws and pulses, nothing travels.
  async function answer(R, s, v, hw) {
    if (!R.alive() || R.busy) return;
    R.busy = true;
    PV = null;
    const P = R.P;
    const was = answers(P)[s.id];
    answers(P)[s.id] = v; st.how[P.id][s.id] = hw; R.forced = null; R.last = s;
    // A changed answer clears what depended on it, a signature included.
    if (was !== undefined && JSON.stringify(was) !== JSON.stringify(v)) for (const id of s.resets || []) {
      delete answers(P)[id]; delete st.how[P.id][id];
      if (P.steps.find(x => x.id === id)?.kind === "sign") { st.signed[P.id] = null; st.done[P.id] = false; R.c.unsign(P.signId); }
    }
    s.after?.(v, R);
    for (const x of P.steps) if (x.when && !x.when(answers(P), st) && answers(P)[x.id] !== undefined) { delete answers(P)[x.id]; delete st.how[P.id][x.id]; }
    save();
    R.card.classList.add("sent");
    const tgt = typeof s.slot === "function" ? s.slot(v) : s.slot;
    draw(); pulse(tgt);
    R.landed = tgt ? { id: tgt, label: labelOf(s, v, R) } : null;
    R.c.stepper();
    const said = s.said?.(v, R);
    if (said) R.c.say(said);
    await R.c.sleep(s.pause ?? 480);
    R.busy = false;
    if (R.alive()) nextStep(R);
  }
  function decideOne(R) {
    const s = R.cur, a = api(R, s);
    if (s.decide) return s.decide(a);
    if (a.rec !== undefined) R.answer(s, a.rec, "athena");
  }
  async function decideRest(R) {
    let guard = 0;
    while (R.cur && guard++ < 12 && R.alive()) {
      const s = R.cur;
      if (s.noDecide) break;
      const a = api(R, s);
      if (s.decide) await s.decide(a); else if (a.rec !== undefined) await R.answer(s, a.rec, "athena"); else break;
      if (R.cur === s) break;
    }
    const s = R.cur;
    if (R.alive()) R.c.say(!s ? "Everything is decided." : s.noDecide ? `I filled in what I could. ${s.noDecide}` : "I filled in the rest.");
  }
  function details(R, s, anchor) {
    const body = s.more ? s.more(api(R, s)) : R.P.more?.(R);
    if (body) R.c.pop(anchor || R.card, h("div.wl-pop", h("h4", "Details"), body), { w: 380 });
  }
  function key(R, e) {
    if (e.target.closest?.("input,textarea")) return false;
    if (blueKey(e)) return true;
    if (e.key === "Escape") return false;
    const s = R.cur; if (!s || R.busy) return false;
    if (e.key === "Enter") {
      const go = $("[data-enter]:not([disabled])", R.cin);
      if (go) { go.click(); return true; }
      const a = api(R, s), v = a.cur !== undefined ? a.cur : s.noDecide ? undefined : a.rec;
      if (v !== undefined) { R.answer(s, v, a.cur !== undefined ? how(R.P.id, s.id) || "you" : "you"); return true; }
      return false;
    }
    if (/^[1-9]$/.test(e.key)) { const b = $$(".wl-opt:not([disabled])", R.cin)[+e.key - 1]; if (b) { b.click(); return true; } return true; }
    return false;
  }
  // ---------- shared kinds ----------
  // An option: { v, label, sub, short?, icon? or brand?, tag?, lock? (reason, not selectable), later? (planned) }
  function opt(o, i, a, { on, onClick } = {}) {
    const dis = !!(o.lock || o.later);
    const b = h("button.wl-opt", { type: "button", disabled: dis, data: { v: String(o.v) }, class: (on ? "on " : "") + (o.lock ? "locked " : "") + (o.later ? "later" : ""),
      title: o.lock || o.later || o.label,
      on: { click: e => onClick ? onClick(o, e.currentTarget) : a.pick(o.v, e.currentTarget), mouseenter: () => !dis && a.preview(o.v), mouseleave: () => a.preview(undefined), focus: () => !dis && a.preview(o.v), blur: () => a.preview(undefined) } },
      i != null ? h("span.wl-k", String(i + 1)) : null,
      o.brand ? h("span.wl-oi", brand(o.brand)) : o.icon ? h("span.wl-oi", { html: icon(o.icon) }) : null,
      h("span.wl-ot", h("b", o.label), o.sub ? h("small", o.sub) : null),
      o.lock ? h("span.wl-lk", { html: LOCK }) : o.later ? h("em.wl-tag", "Later") : o.tag ? h("em.wl-tag", o.tag) : a.rec === o.v ? h("em.wl-tag.sug", "Suggested") : null);
    if (a.rec === o.v) b.classList.add("sug");
    return b;
  }
  kind("choice", (s, a) => h("div.wl-opts", { class: s.cols ? "cols" : "" }, optsOf(s, a.R).map((o, i) => opt(o, i, a, { on: a.cur === o.v }))));
  // Options as a matrix: rows (who, with a brand) × columns (how), with an optional row of later possibilities.
  kind("matrix", (s, a) => {
    const cells = s.cells(a), i0 = { n: 0 };
    return h("div.wl-mx", { style: { "--cols": s.cols.length } },
      h("span"), s.cols.map(([, label, sub]) => h("span.wl-mxh", h("b", label), sub ? h("small", sub) : null)),
      s.rows.map(([rid, label, sub, br]) => [h("span.wl-mxr", br ? brand(br) : null, h("span", h("b", label), sub ? h("small", sub) : null)),
        s.cols.map(([cid]) => { const o = cells[rid + ":" + cid]; return o ? opt(o, i0.n++, a, { on: a.cur === o.v }) : h("span"); })]),
      s.later ? [h("span.wl-mxr.later", h("span", h("b", s.later.label))), h("div.wl-mxl", { style: { gridColumn: `span ${s.cols.length}` } }, h("span", { html: icon(IC.chip) }), h("span", h("b", s.later.title), h("small", s.later.sub)), h("em.wl-tag", "Later"))] : null);
  });
  // The trusted frame: anything that stores a credential or lets Athena write as you waits for a signature.
  kind("sign", (s, a) => {
    const it = s.item(a), done = st.signed[a.R.P.id];
    if (done && a.cur !== undefined) return h("div.wl-sign", h("p.wl-status.ok", `Signed at ${done} (simulated).`),
      h("div.wl-row", h("button.btn.primary", { type: "button", data: { enter: "1" }, on: { click: e => a.pick(a.cur, e.currentTarget) } }, "Keep it"), h("span.wl-hint", "Change an earlier answer to sign again")));
    a.c.sign({ ...it, signed: st.signed[a.R.P.id] || null, onSign: x => { st.signed[a.R.P.id] = x.signed; save(); a.c.later(() => a.c.closeSheet(), 1500); a.R.answer(s, x.signed, "you"); } });
    return h("div.wl-sign", h("dl.wl-dl", it.fields.slice(0, s.show || 4).map(([k, v]) => [h("dt", k), h("dd", v)])),
      h("div.wl-row", h("button.btn.primary.wl-signb", { type: "button", data: { enter: "1" }, on: { click: () => a.c.openSheet(it.id) } }, h("span", { html: LOCK }), s.button || "Review and sign"), h("span.wl-hint", "Opens the trusted frame")));
  });

  // ================= engine =================
  const PROV = {
    "claude-plan": { prov: "Anthropic", label: "Claude plan", plan: "Pro or Max", access: "plan", brand: "anthropic" },
    "chatgpt-plan": { prov: "OpenAI", label: "ChatGPT plan", plan: "Plus or Pro", access: "plan", brand: "openai" },
    "anthropic-key": { prov: "Anthropic", label: "Anthropic API key", access: "key", brand: "anthropic" },
    "openai-key": { prov: "OpenAI", label: "OpenAI API key", access: "key", brand: "openai" },
  };
  const E = () => st.a.engine;
  const acct = (v = val("engine", "account")) => PROV[v];
  const isKey = () => acct(E().account)?.access === "key";
  const engineName = () => { const p = acct(E().account); return p ? (p.access === "plan" ? p.label : `${p.prov} API`) : "No engine yet"; };
  const keyTail = () => st.x.keyTail || "4f2a";
  const PRIV = { ask: ["Ask you first", "Money, health and private notes wait for your yes"], here: ["Stay here", "Needs a model on this computer · later"], cloud: ["May use the cloud", "Only keys stay here"] };
  const TEST = [
    { k: "write", title: "Writing", text: 'Summarise this note in one sentence:\n"The team agreed to move the review to Thursday so the new build can be tested first. Nothing else changes."' },
    { k: "money", title: "Money", text: "What did I spend on travel in January? Use the receipts in Expenses / January.", private: true },
  ];
  function testResult(r) {
    const p = acct(E().account), chars = r.text.length, tokens = Math.round(chars / 3.7);
    if (r.private) return { ...r, line: `${r.title} → waited for your yes`, sub: "Private by default · nothing left", sent: false };
    const cost = p?.access === "key" ? `est. $${(tokens * 0.000009 + 0.0004).toFixed(4)}` : "est. $0, inside your plan";
    return { ...r, line: `${r.title} → ${p?.prov || "provider"}`, sub: `est. 1.4 s · ${chars} characters · ${cost}`, sent: true, chars, tokens, cost };
  }
  const callRecord = r => r.sent
    ? h("div", h("p", "The exact text that would leave this computer. Simulated: nothing was sent."),
      h("pre.record", `Test call · simulated, nothing was sent\nTo:     ${acct(E().account)?.prov} (${isKey() ? "key" : "sign-in token"} from the key vault)\nSize:   ${r.chars} characters · est. ${r.tokens} tokens\nTime:   est. 1.4 s round trip\nCost:   ${r.cost}\n\n── exact text that would leave ──\n${r.text}\n\n── not sent ──\nYour files, contacts, other conversations and keys.`))
    : h("div", h("p", "Private matters ask you first, so this request waited. Nothing left."), h("pre.record", `Test call · simulated\nKind:   Money (private by default)\nAsked:  ${r.text}\nSent:   nothing until you say yes`));
  const vaultRecord = () => h("div", h("p", "What the system key vault would hold. This page keeps no copy."),
    h("pre.record", `System key vault · simulated\nEntry:   athena / ${E().account || "provider"}\nHolds:   ${isKey() ? `your API key ••••${keyTail()}` : "a sign-in token, never your password"}\nRead by: Athena on this computer only\nCopies:  none in this page, prompts or logs`));

  function engineSign() {
    const p = acct(E().account) || PROV["claude-plan"], key = p.access === "key", pr = PRIV[E().privacy || "ask"];
    return {
      id: "wl-engine", title: "Store the engine connection", meta: `${engineName()} · key vault`,
      fields: [["Engine", key ? `${p.label} ••••${keyTail()}` : `${p.label} · signed in (simulated)`], ["Stored in", "Your system's key vault"],
        ["Spend", key ? `Cap $${E().cap || 10} a month (est.) · stops there` : "Inside your plan · est. $0 extra"], ["Private matters", `${pr[0]} · default, revisit after setup`]],
      checks: [{ t: `The ${key ? "key" : "sign-in token"} stays in the key vault, never in this page or a prompt` }, { t: "Private matters never leave without your yes" },
        key ? { t: "Athena stops at the cap and asks; she never raises it" } : { t: "Athena never charges anything on top of your plan" }, { t: "Add another provider, or disconnect, any time in Settings" },
        key ? null : { t: "Plan sign-in for other apps is offered with limits; availability and terms vary by provider, plan and country", warn: true }].filter(Boolean),
      action: "Hold to store", note: "Only you can sign this. Simulated: nothing is stored or sent.", after: "Stored in the system key vault (simulated). Nothing was sent.",
    };
  }

  kind("signin", (s, a) => {
    const p = acct(E().account);
    const status = h("p.wl-status", "");
    const go = h("button.btn.primary.wl-go", { type: "button", data: { enter: "1" } }, h("span", { html: icon(IC.key) }), `Sign in with ${p.prov}`);
    go.addEventListener("click", async () => {
      go.disabled = true; delete go.dataset.enter;
      status.textContent = `Waiting for ${p.prov}'s page… (simulated)`; status.className = "wl-status busy";
      await a.c.sleep(1300);
      if (!a.R.alive()) return;
      status.textContent = `Signed in · ${p.plan} plan (example)`; status.className = "wl-status ok";
      await a.c.sleep(350);
      a.pick("signed", go);
    });
    return h("div.wl-signin", h("div.wl-frame", h("span.wl-dotrow", h("i"), h("i"), h("i")), brand(p.brand), h("span", p.prov === "Anthropic" ? "claude.ai · sign in" : "chatgpt.com · sign in"), h("span.wl-lk", { html: LOCK })),
      h("p", `${p.prov}'s own page signs you in. I keep a sign-in token in your system's key vault, never your password.`), h("div.wl-row", go), status);
  });
  kind("apikey", (s, a) => {
    const p = acct(E().account);
    const inp = h("input.wl-key", { type: "password", placeholder: p.prov === "Anthropic" ? "sk-ant-…" : "sk-…", autocomplete: "off", spellcheck: "false", "aria-label": `${p.prov} API key` });
    const ok = h("button.btn.primary", { type: "button", data: { enter: "1" } }, h("span", { html: icon(IC.vault) }), "Save to the key vault");
    const sample = h("button.wl-mini", { type: "button", on: { click: () => { inp.value = (p.prov === "Anthropic" ? "sk-ant-sample-" : "sk-sample-") + "0000000000004f2a"; inp.focus(); } } }, "Use a sample key");
    ok.addEventListener("click", () => {
      const v = inp.value.trim() || "sample-4f2a";
      st.x.keyTail = v.slice(-4); save();
      a.pick("saved", ok);
    });
    inp.addEventListener("keydown", e => { if (e.key === "Enter") ok.click(); });
    return h("div.wl-apikey", h("label", h("span.wl-kl", brand(p.brand), `Your ${p.prov} API key`), inp), h("div.wl-row", ok, sample), h("p.wl-note", "Simulated: don't paste a real key here. A real key goes straight to the system key vault."));
  });
  async function runTest(a) {
    a.c.say("Two small requests: a writing one, and a private one that should wait for you.");
    await packet(a.c, "a-test", { ms: 700 }); await packet(a.c, "test-cloud", { ms: 600 });
    st.x.test = true; save(); draw(); pulse("test");
  }
  kind("test", (s, a) => {
    const done = () => rows.replaceChildren(...TEST.map(testResult).map(r => h("button.wl-tr", { type: "button", data: { sent: String(r.sent) }, title: "See exactly what would leave (L2)", on: { click: e => a.c.pop(e.currentTarget, h("div.wl-pop", h("h4", `Test call · ${r.title}`), callRecord(r)), { w: 420 }) } },
      h("i"), h("span", h("b", r.line), h("small", r.sub)), h("em", "›"))));
    const rows = h("div.wl-tests", TEST.map(r => h("div.wl-tr.wait", h("i"), h("span", h("b", r.title), h("small", r.private ? "Private by default" : "Not run yet")))));
    const go = h("button.btn.primary", { type: "button", data: { enter: "1" } }, h("span", { html: icon(IC.bolt) }), "Run the test call");
    const ready = () => { done(); go.disabled = false; go.dataset.done = "1"; go.replaceChildren(h("span", { html: icon(IC.check) }), "Looks right"); };
    go.addEventListener("click", async () => {
      if (go.dataset.done) { a.pick("ok", go); return; }
      go.disabled = true;
      await runTest(a);
      if (a.R.alive()) ready();
    });
    if (st.x.test) ready();
    return h("div.wl-test", rows, h("div.wl-row", go, h("span.wl-hint", "Click a result to see the exact text")));
  });

  phase({
    id: "engine", label: "Engine", need: "Required", icon: IC.engine, signId: "wl-engine",
    head: () => ({ kicker: ["Setup", "First run", "Engine · required"], title: "Give Athena an <em>engine</em>" }),
    more: () => [h("p.lead", "I don't come with a model of my own."), h("p", "I think with the model you choose. Your plan or key stays yours, in the system key vault. You can add another provider later and choose one per project.")],
    sub: () => (st.done.engine ? engineName() : "Required"),
    reset: x => Object.assign(x, { keyTail: null, test: null }),
    summary: () => engineName(),
    hi: R => (R.cur?.id === "account" ? "First, the engine. Hover an option to see where it goes." : `Picking up where you left off: ${R.cur.short.toLowerCase()}.`),
    steps: [
      { id: "account", short: "Account", kind: "matrix", q: "Which account should I think with?", slot: "cloud",
        why: "I think with a model you choose: a plan you already pay for, or a key you pay per use.",
        rows: [["anthropic", "Anthropic", "Claude", "anthropic"], ["openai", "OpenAI", "ChatGPT", "openai"]],
        cols: [["plan", "Your plan", "Sign in · est. $0 extra"], ["key", "API key", "est. $3–12 a month"]],
        cells: () => ({
          "anthropic:plan": { v: "claude-plan", label: "Claude plan", sub: "Pro or Max", short: "Claude plan" },
          "anthropic:key": { v: "anthropic-key", label: "Anthropic key", sub: "Pay per use", short: "Anthropic key" },
          "openai:plan": { v: "chatgpt-plan", label: "ChatGPT plan", sub: "Plus or Pro", short: "ChatGPT plan" },
          "openai:key": { v: "openai-key", label: "OpenAI key", sub: "Pay per use", short: "OpenAI key" } }),
        later: { label: "Later", title: "A model on this computer", sub: "Planned · offline" },
        rec: "claude-plan", because: "Sign in with a plan you already pay for: nothing to paste, est. $0 extra.", resets: ["signin", "key", "cap", "test", "store"],
        opts: () => Object.entries(PROV).map(([v, p]) => ({ v, label: p.label })),
        after: () => { if (!E().privacy) { E().privacy = "ask"; st.how.engine.privacy = "default"; } },
        said: v => (PROV[v].access === "plan" ? `${PROV[v].label}, then. ${PROV[v].prov}'s page signs you in; I never see the password.` : `An ${PROV[v].prov} key, then. It goes to your system's key vault.`),
        more: () => [h("p.lead", "Plan or key?"), h("ul.dots", h("li", "A plan you already pay for: sign in, est. $0 extra, with the plan's usage limits."), h("li", "An API key: pay per request, est. $3–12 a month for everyday use, with a monthly cap you set."), h("li", "A model on this computer is planned, for work that should never leave it.")), h("p.wl-note", "Plan sign-in for other apps is offered by some providers, with limits. Availability and terms vary by provider, plan and country.")] },
      { id: "signin", short: "Sign-in", kind: "signin", when: a => PROV[a.account]?.access === "plan", slot: "vault", noDecide: "Only you can sign in to your account.",
        q: () => `Sign in with your ${acct(E().account).label}`, why: "The provider's own page signs you in. I never see your password.",
        val: () => "Sign-in token", said: () => "Signed in. The token is in your system's key vault." },
      { id: "key", short: "Key", kind: "apikey", when: a => PROV[a.account]?.access === "key", slot: "vault", noDecide: "Only you can paste your key.",
        q: () => `Add your ${acct(E().account).prov} API key`, why: "It goes to your system's key vault, never into a prompt or this page.",
        val: () => `Key ••••${keyTail()}`, said: () => "Saved to the key vault. Now a monthly cap." },
      { id: "cap", short: "Spend", kind: "choice", when: a => PROV[a.account]?.access === "key", slot: "spend", cols: true,
        q: "How much may I spend a month?", why: "A key is billed per request. At the cap I stop and ask; I never raise it.",
        opts: () => [5, 10, 20, 50].map(n => ({ v: n, label: `$${n} a month`, short: `$${n} cap`, sub: `est. ${n * 50} everyday answers` })),
        rec: 10, because: "Enough for everyday use (est. 500 answers); long research asks first.", val: v => `Cap $${v} a month`, said: v => `A $${v} cap. I'll show the estimate before anything long.` },
      { id: "test", short: "Test", kind: "test", slot: "test", noUnsure: true, q: "Try a test call", why: "You see exactly what would leave this computer before anything does.",
        decide: async a => { if (!st.x.test) await runTest(a); return a.pick("ok"); }, val: () => "Test passed", said: () => "Both behaved: writing went out, the private one waited. Last step: store the connection.",
        more: () => [h("p.lead", "Two requests, both simulated."), h("ul.dots", h("li", "A writing request goes to your provider, with its size and estimated cost."), h("li", "A money question counts as private, so it waits for your yes."), h("li", "Private matters ask you first by default. You can change that after setup."))] },
      { id: "store", short: "Store", kind: "sign", slot: "cloud", noDecide: "Only you can sign this.", show: 4,
        q: "Store the connection", why: "It's the only step that keeps a credential, so it waits for your signature.",
        item: () => ({ ...engineSign() }), val: v => `Connected · ${v}` },
    ],
    finish(R) {
      st.done.engine = true; save(); R.c.stepper();
      R.c.say(phrase({ brief: "Connected. Next, how I sound: optional, about two minutes (est.).", plain: "That's the engine. Next, how I sound. It's optional and takes about two minutes (est.)." }));
      R.c.later(() => R.c.go("tone"), 1500);
    },
    prompts: R => [
      { label: "Decide the rest for me", match: /decide|rest|for me/i, run: () => decideRest(R) },
      { label: "What leaves my computer?", match: /leave|private|privacy|cloud|send/i, run: (c, q) => c.say("Only requests you make, sent to your provider. Private matters, like money and health, ask you first. You'll see the exact text in the test call.", { you: q }) },
      { label: "Why do you need an engine?", match: /why|need|engine/i, run: (c, q) => c.say("I don't come with a model of my own. I think with the one you choose, so your plan or key stays yours.", { you: q }) },
    ],
  });

  // ---------- engine parts of the blueprint: two rows each (what it is, its value); the rest opens on click ----------
  const part = (ic, label, value) => [h("span.wl-ni", glyph(ic)), h("span.wl-nt", h("small", label), value != null ? h("b", value) : null)];
  const stOf = (p, id, done) => (isPv(p, id) ? "ghost" : how(p, id) === "assumed" ? "assumed" : done ?? has(p, id) ? "set" : "empty");
  node({ id: "you", cls: "big", at: { all: [9, 29], engine: [7, 30], tone: [9, 46], "engine@center": [13, 9], "tone@center": [13, 78] },
    draw: () => part(IC.you, "You", "Alex") });
  node({ id: "athena", cls: "big core", ph: "engine", also: ["tone", "twin"], at: { all: [50, 29], engine: [35, 30], tone: [80, 46], "engine@center": [13, 31], "tone@center": [13, 22] }, title: "Athena",
    state: () => (st.done.engine ? "live" : isPv("engine", "account") ? "ghost" : has("engine", "account") ? "set" : "empty"),
    draw: () => part(mark(), "Athena thinks with", has("engine", "account") ? acct()?.label : "An engine you choose"),
    open: () => h("div", h("p", st.done.engine ? `I think with your ${acct()?.label}, connected at ${st.signed.engine} (simulated).` : "No engine yet: I need one before a project."), h("p.wl-note", "The engine is how I think; tone and the twin shape how I write.")) });
  node({ id: "cloud", cls: "big", ph: "engine", at: { all: [88, 29], engine: [84, 30], "engine@center": [87, 34] }, title: "Your provider",
    state: () => (st.done.engine ? "live" : stOf("engine", "account")),
    draw: () => { const p = acct(); return part(p ? p.brand : IC.cloud, p ? p.prov : "Provider", p ? p.label : "Anthropic or OpenAI"); },
    open: () => { const p = acct(); return h("div", h("p", !p ? "Not chosen yet." : st.done.engine ? `Connected to ${p.prov}: ${p.access === "plan" ? `${p.label}, ${p.plan}` : "pay per use"}. Stored at ${st.signed.engine} (simulated).` : `${p.label}${p.access === "plan" ? `, ${p.plan}` : ", pay per use"}. Not connected yet.`), h("p.wl-note", "You can add the other provider later and choose one per project.")); } });
  node({ id: "test", cls: "sm", ph: "engine", at: { engine: [60, 30], "engine@center": [87, 12] }, title: "Test call",
    state: () => (st.x.test ? "set" : has("engine", "account") ? "empty" : "later"),
    draw: () => part(IC.bolt, "Test call", st.x.test ? "Passed" : "Not run"),
    open: () => (st.x.test ? h("div", TEST.map(testResult).map(r => h("div.wl-prow", h("b", r.line), h("small", r.sub))), h("p.wl-note", "Simulated: nothing was sent.")) : h("p", "Not run yet.")) });
  node({ id: "vault", cls: "sm", ph: "engine", at: { all: [50, 50], engine: [35, 54], "engine@center": [13, 53] }, title: "Key vault",
    state: () => stOf("engine", isKey() ? "key" : "signin"),
    draw: () => part(IC.vault, "Key vault", has("engine", "signin") ? "Sign-in token" : has("engine", "key") ? `Key ••••${keyTail()}` : "Waits for sign-in"),
    open: () => vaultRecord() });
  node({ id: "privacy", cls: "sm", ph: "engine", at: { all: [50, 63], engine: [35, 74], "engine@center": [13, 73] }, title: "Private matters",
    state: () => (E().privacy ? "default" : "later"),
    draw: () => part(IC.shield, E().privacy ? "Private matters · default" : "Private matters", PRIV[E().privacy || "ask"][0]),
    open: () => h("div", h("p", "Money, health and private notes ask you first. I set this as the default so setup stays short."), h("ul.dots", Object.values(PRIV).map(([t, s]) => h("li", h("b", t), ": " + s))), h("p.wl-note", "Revisit it in Settings after your first project.")) });
  node({ id: "spend", cls: "sm", ph: "engine", at: { all: [88, 50], engine: [84, 54], "engine@center": [87, 57] }, title: "Spend",
    state: () => (acct() ? (acct().access === "key" ? stOf("engine", "cap") : "set") : "later"),
    draw: () => { const p = acct(); return part(IC.coin, "Spend", !p ? "?" : p.access === "plan" ? "Inside your plan" : val("engine", "cap") ? `Cap $${val("engine", "cap")} a month` : "Cap ?"); },
    open: () => { const p = acct(); return h("p", !p ? "Depends on the account." : p.access === "plan" ? "Inside your plan: no cap needed, est. $0 extra." : `Billed per request. At the cap (${val("engine", "cap") ? "$" + val("engine", "cap") : "not set yet"}) I stop and ask; I never raise it.`); } });
  node({ id: "second", cls: "sm", ph: "engine", at: { engine: [84, 74], "engine@center": [87, 79] }, state: () => "later", title: "Second provider",
    draw: () => part(IC.plus, "Second provider", "Add later"), open: () => h("p", "Add the other provider in Settings, and choose one per project.") });
  node({ id: "local", cls: "sm", ph: "engine", at: { engine: [60, 90], "engine@center": [13, 92] }, state: () => "later", title: "On this computer",
    draw: () => part(IC.chip, "On this computer", "Later"), open: () => h("p", "Planned: a model on this computer, for work that should never leave it.") });
  link({ id: "you-a", from: "you", to: "athena", modes: ["engine"], state: () => "faint" });
  link({ id: "a-test", from: "athena", to: "test", modes: ["engine"], state: () => (st.x.test ? "set" : has("engine", "account") ? "empty" : "faint") });
  link({ id: "test-cloud", from: "test", to: "cloud", modes: ["engine"], state: () => (st.done.engine ? "live" : st.x.test ? "set" : has("engine", "account") ? "empty" : "faint") });
  link({ id: "a-cloud", from: "athena", to: "cloud", modes: ["all"], state: () => (st.done.engine ? "live" : has("engine", "account") ? "empty" : "faint") });
  link({ id: "a-vault", from: "athena", to: "vault", modes: ["all", "engine"], state: () => (has("engine", "signin") || has("engine", "key") ? "set" : "empty") });
  link({ id: "v-priv", from: "vault", to: "privacy", modes: ["all", "engine"], state: () => (E().privacy ? "set" : "faint") });
  link({ id: "c-spend", from: "cloud", to: "spend", modes: ["all", "engine"], state: () => (acct() ? "set" : "faint") });
  link({ id: "s-second", from: "spend", to: "second", modes: ["engine"], state: () => "later" });
  link({ id: "t-local", from: "test", to: "local", modes: ["engine"], state: () => "later" });

  // ================= the summary: the setup options =================
  const sumLine = id => PH[id]?.summary?.() || "";
  function overview(c, tok) {
    RUN = null; CUR = c; PV = null; HELLO = false;
    const ok = !!st.done.engine;
    c.head({ kicker: ["Setup", "First run", ok ? "Your Athena" : "Engine needed"], title: ok ? "Athena is <em>ready</em>" : "One required step <em>left</em>" });
    draw("all");
    const oic = (id, ic) => h("span.wl-oic", st.done[id] && BRAND[ic] ? brand(ic) : { html: icon(st.done[id] ? IC.check : ic) });
    const row = (id, ic, name, need, value, sub, act) => h("div.wl-orow", { data: { id, done: String(!!st.done[id]) } },
      oic(id, ic), h("span.wl-otx", h("small", `${name} · ${need}`), h("b", value), sub ? h("span", sub) : null), act);
    const twinDone = !!st.done.twin;
    const startB = h("button.btn.primary.wl-startb", { type: "button", disabled: !ok, data: { enter: "1" }, on: { click: () => c.open("relay", { phase: "build", replay: true }) } }, "Start your first project");
    const twinB = h("button.btn.wl-twinb", { type: "button", disabled: !ok, on: { click: () => c.go("twin", { replay: true }) } }, h("span", { html: icon(IC.twin) }), "Set up a twin");
    const assumed = ["engine", "tone", "twin"].flatMap(p => Object.entries(st.how[p] || {}).filter(([, v]) => v === "assumed").map(([k]) => `${PH[p]?.label}: ${PH[p]?.steps.find(s => s.id === k)?.short || k}`));
    VL.replaceChildren();
    const cin = h("div.wl-cin.wl-over",
      h("div.wl-ca", VH, h("header.wl-ch", h("span.wl-kick", h("b", "Setup"), h("span", ok ? "Your Athena" : "Engine needed")), h("span.sp"), bpButton()),
        h("h3", ok ? (twinDone ? "Everything is set" : "Ready. One option left") : "The engine comes first")),
      h("div.wl-orows",
        row("engine", ok ? acct(E().account)?.brand || IC.engine : IC.engine, "Engine", "required", ok ? engineName() : "Not set yet", ok ? (isKey() ? `Cap $${E().cap} a month (est.)` : "Inside your plan · est. $0 extra") : "Athena needs one before a project",
          h("button.wl-mini", { type: "button", on: { click: () => c.go("engine", { replay: false }) } }, ok ? "Change" : "Set up")),
        row("tone", IC.tone, "Tone", "optional", st.done.tone ? sumLine("tone") : "Calm colleague · default", st.done.tone ? PH.tone?.summary2?.() : "Text only",
          h("button.wl-mini", { type: "button", on: { click: () => c.go("tone", { replay: false }) } }, st.done.tone ? "Change" : "Set")),
        row("twin", IC.twin, "Twin", "optional", twinDone ? sumLine("twin") : st.x.twinSkipped ? "Not now" : "Not set", twinDone ? PH.twin?.summary2?.() : "Drafts in your voice, per channel; you send",
          twinDone ? h("button.wl-mini", { type: "button", on: { click: () => c.go("twin", { replay: false }) } }, "Change") : null)),
      h("div.wl-cc",
        h("div.wl-later", h("b", "Revisit later"), h("span", `Private matters: ${PRIV[E().privacy || "ask"][0].toLowerCase()} (default).`), assumed.length ? h("span", `Not sure yet: ${assumed.join(", ")}.`) : null),
        h("div.wl-row.wl-orow2", startB, twinDone ? null : twinB),
        ok ? null : h("p.wl-lockl", h("span", { html: LOCK }), "Locked: Athena needs an engine first.")));
    const card = h("section.wl-card.over", cin);
    c.canvas.append(card);
    applyLayout();
    if (!c.fast) cin.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
    c.prompts([
      { label: "Start your first project", match: /start|first|project|relay/i, run: () => (ok ? c.open("relay", { phase: "build", replay: true }) : c.go("engine")) },
      ...(twinDone ? [] : [{ label: "Set up a twin", match: /twin/i, run: () => c.go("twin", { replay: true }) }]),
      { label: "What did I sign?", match: /sign/i, run: (cx, q) => c.say(st.signed.engine ? `The engine connection at ${st.signed.engine}${st.signed.twin ? ` and your twin's limits at ${st.signed.twin}` : ""}. Simulated.` : "Nothing yet.", { you: q }) },
    ]);
    c.onKey(e => { if (e.target.closest?.("input,textarea")) return false; if (blueKey(e)) return true; if (e.key === "Enter") { (ok ? startB : $(".wl-orow[data-id=engine] button", card))?.click(); return true; } return false; });
    c.say(ok ? (twinDone ? phrase({ brief: "All set. Start with a worked example.", plain: "That's everything. Start with a worked example, or pick a project from the top." })
      : phrase({ brief: "Ready. A twin is optional: it drafts in your voice, per channel.", warm: "You're ready. If you like, a twin can draft in your voice next, chat and email set up separately. Or start a project.", plain: "You're ready. A twin is optional: it drafts in your voice, set up per channel. Or start your first project." }))
      : "One required step left: the engine.");
  }

  // ================= hello =================
  async function hello(c, tok) {
    HELLO = true;
    c.head({ kicker: ["Setup", "First run"], title: "Meet <em>Athena</em>" });
    draw("all");
    W.root.classList.add("ghost");
    const begin = h("button.btn.primary.wl-begin", { type: "button", data: { enter: "1" } }, "Begin");
    const cin = h("div.wl-cin.wl-hello",
      h("div.wl-ca", h("div.wl-hihead", mark(), h("div.wl-hi", "Hi. I'm Athena.")),
        h("p.wl-pitch", "You need only an LLM subscription and a clear vision. Let's connect the first; the second is yours.")),
      h("ol.wl-trio", [["Engine", "Required", "How I think", IC.engine], ["Tone", "Optional", "How I write, and talk if you like", IC.tone], ["Twin", "Optional", "Drafts in your voice, per channel", IC.twin]]
        .map(([t, need, s, ic], i) => h("li", { style: { "--i": i } }, h("span.wl-tn", String(i + 1)), h("span", { html: icon(ic) }), h("b", t), h("em", need), h("small", s)))),
      h("div.wl-cc", h("p.wl-behind", "Behind this card: the Athena we'll build together. Each answer lands there as you confirm it."),
        h("div.wl-row", begin, h("span.wl-hint", "or press Enter · about 4 minutes (est.) · simulated"))));
    const card = h("section.wl-card.hello", cin);
    c.canvas.append(card);
    applyLayout();
    await new Promise(res => {
      begin.addEventListener("click", res, { once: true });
      c.onKey(e => { if (e.target.closest?.("input,textarea")) return false; if (blueKey(e)) return true; if (e.key === "Enter") { res(); return true; } return /^[1-9]$/.test(e.key); });
    });
    if (!c.alive(tok)) return false;
    st.seen = true; save(); HELLO = false;
    W.root.classList.remove("ghost");
    if (!c.fast) await cin.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(-10px)" }], { duration: 240 }).finished;
    card.remove();
    return c.alive(tok);
  }

  // ================= the scene =================
  L.scene({
    id: "welcome", hidden: true, name: "Setup", role: "First run",
    accent: ["#9db9ff", "#86e3cf", "#18244f"],
    glyph: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
    phases: [
      ["engine", "Engine", () => PH.engine.sub()],
      ["tone", "Tone", () => PH.tone?.sub?.() || "Optional"],
      ["twin", "Twin", () => PH.twin?.sub?.() || "Optional"],
      ["ready", "Ready", () => (st.done.engine ? "Your Athena" : "Summary")],
    ],
    sources: [], panels: [], prompts: [],
    leave() { RUN = null; PV = null; UI.exposed = false; HELLO = false; },
    async stage(c, ph, tok, { replay } = {}) {
      CUR = c;
      if (replay && ph !== "ready") reset(ph);
      c.jr.done = st.done;
      c.stepper();
      ensureWorld();
      c.canvas.classList.add("wl");
      UI.exposed = false;
      VL.replaceChildren();
      c.voiceAt(VS);
      c.canvas.append(W.root, PILL);
      applyLayout();
      if (st.signed.engine) c.sign({ ...engineSign(), signed: st.signed.engine });
      if (st.signed.twin && PH.twin?.signItem) c.sign({ ...PH.twin.signItem(), signed: st.signed.twin });
      if (ph === "ready") return overview(c, tok);
      const P = PH[ph];
      if (!P) return overview(c, tok);
      if (ph === "engine" && !st.seen) { if (!(await hello(c, tok))) return; }
      c.head(P.head());
      draw(P.mode || ph);
      const R = run(c, tok, P, { review: !!st.done[ph] && !replay && steps(P).every(x => answers(P)[x.id] !== undefined) });
      c.prompts(P.prompts ? P.prompts(R) : []);
      const line = R.cur ? P.hi?.(R) : null;
      if (line) c.say(line);
    },
  });

  return { h, IC, icon, LOCK, PH, phase, node, link, view, kind, opt, part, stOf, Q, val, isPv, how, has, phrase, dials, CALM, draw, packet, pulse, brand, mark, glyph,
    get st() { return st; }, save, decideRest, optsOf, labelOf, get RUN() { return RUN; }, engineName, get UI() { return UI; } };
})();
