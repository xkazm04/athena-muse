"use strict";
// Journey phases around each Lumen scene. Project-agnostic: a flow spec (lumen/flows/<id>.js) supplies the content.
//   build  A one-line request becomes a workspace through questions. Each answer redraws a blueprint of
//          sources → panels → outputs; hovering an option previews its effect before you choose; the finished
//          blueprint turns into the scene's panels once you allow read-only access in the trusted frame.
//   next   After delivery: three paths (grow, reuse, close), what Athena remembers, and one signature.
// The framework (FRAMEWORK.md) keeps the philosophy fixed and lets the execution vary per project:
//   next         the develop spec, or a function of the filled answers that returns it.
//   B.carry      what the ready card says when answers differ from the example (default: the example continues).
//   B.intake     interview (default) | pick | calibrate | sort | place … sets the layout. Every build-up uses the
//                center layout of the setup: the question in front, the blueprint behind it. An interview's
//                question stands mid-stage with Athena's understanding to its left and the blueprint to its right;
//                an intake that needs the stage (pick, calibrate, sort, place) keeps its width and the blueprint
//                keeps a wing on the right. B (or Blueprint) opens the whole blueprint; B, Enter or Esc come back.
//   J.kind(name, { render(q, api) → node, key?(e, api) → handled, because?: false })  a question kind with its own
//                interaction; digits stay with it, and because: false hides the engine's "I suggest" line.
//   J.archetype(name, { render(api) })  a blueprint drawn another way (B.archetype); tiles keep .jr-tile[data-panel].
// Athena's picture is an L0 strip on the blueprint (need, meter, facets); the full picture opens as L1.
const J = (() => {
  const { h, $, $$ } = K;

  // ---------- abstract drawings for blueprint tiles (viewBox 120 × 64, stroked) ----------
  const rows = (ys, f) => ys.map(f).join("");
  const G = {
    graph: '<path d="M22 12 60 32M22 52 60 32M60 32 98 16M60 32 98 48M98 16 98 48"/><circle cx="22" cy="12" r="5"/><circle cx="22" cy="52" r="5"/><circle cx="60" cy="32" r="8"/><circle cx="98" cy="16" r="5"/><circle cx="98" cy="48" r="5"/>',
    dist: '<path d="M6 58H114M52 6V58"/>' + [6, 12, 24, 38, 46, 36, 24, 14, 8, 4].map((v, i) => `<rect x="${10 + i * 10}" y="${58 - v}" width="7" height="${v}" rx="1"/>`).join(""),
    list: rows([12, 26, 40, 54], y => `<rect x="8" y="${y - 4}" width="15" height="8" rx="4"/><path d="M32 ${y}H84M98 ${y}H112"/>`),
    spark: rows([12, 32, 52], y => `<path d="M8 ${y}H32"/><polyline points="42,${y + 5} 54,${y - 1} 64,${y + 3} 76,${y - 6} 88,${y} 100,${y - 4} 112,${y - 7}"/>`),
    lanes: rows([[14, 60], [32, 34], [50, 72]], ([y, w]) => `<path d="M8 ${y}H30"/><rect x="38" y="${y - 4}" width="74" height="8" rx="4"/><path d="M41 ${y}H${41 + w}"/>`),
    map: '<path d="M4 18H116M4 42H116M30 2V62M66 2V62M94 2V62M4 60 44 28 116 6"/><circle cx="48" cy="12" r="4"/><circle cx="82" cy="52" r="4"/><circle cx="18" cy="30" r="4"/><circle cx="104" cy="30" r="4"/><path d="M60 26l7 7-7 7-7-7Z"/>',
    image: '<rect x="8" y="6" width="104" height="52" rx="3"/><polyline points="8,50 38,24 58,40 74,28 112,52"/><circle cx="88" cy="18" r="6"/>',
    triptych: [8, 44, 80].map(x => `<rect x="${x}" y="6" width="32" height="44" rx="2"/><path d="M${x + 16} 16v22M${x + 10} 24h12"/><path d="M${x} 56h32"/>`).join(""),
    matrix: rows([12, 26, 40, 54], y => [16, 34, 52, 70, 88, 106].map(x => `<circle cx="${x}" cy="${y}" r="3.2"/>`).join("")),
    curve: '<path d="M10 4V56H116"/><path d="M12 10C40 12 56 26 74 42S102 54 114 54"/><path d="M72 4V56"/><circle cx="72" cy="40" r="4"/>',
    flow: '<path d="M8 14C52 14 56 10 112 10"/><path d="M8 30C52 30 60 34 112 34"/><path d="M8 46C48 46 64 56 112 56"/><path d="M8 10V50M112 6V60"/>',
    doc: '<path d="M10 10H70"/>' + rows([24, 34, 44, 54], y => `<path d="M10 ${y}H${y === 54 ? 74 : 110}"/>`),
    people: rows([12, 32, 52], y => `<circle cx="16" cy="${y}" r="6"/><path d="M30 ${y - 2}H86M30 ${y + 4}H64"/><circle cx="104" cy="${y}" r="3"/>`),
    range: '<path d="M8 36H112"/><path d="M32 24V48M88 24V48"/>' + [20, 38, 46, 52, 60, 66, 74, 98].map((x, i) => `<circle cx="${x}" cy="${36 + (i % 2 ? -6 : 6)}" r="3"/>`).join("") + '<path d="M60 14V58"/>',
    steps: '<path d="M6 58H114"/>' + [[10, 30, 28], [26, 26, 8], [42, 24, 6], [58, 20, 10], [74, 14, 8], [94, 14, 44]].map(([x, y, hh]) => `<rect x="${x}" y="${y}" width="12" height="${hh}" rx="1"/>`).join(""),
    timeline: '<path d="M6 32H114"/>' + [14, 40, 66, 92].map((x, i) => `<circle cx="${x}" cy="32" r="${i === 1 ? 7 : 4}"/><path d="M${x} ${i % 2 ? 18 : 40}V${i % 2 ? 26 : 46}"/>`).join(""),
    gallery: [[8, 6], [62, 6], [8, 36], [62, 36]].map(([x, y]) => `<rect x="${x}" y="${y}" width="50" height="24" rx="2"/>`).join("") + '<path d="M60 6V60"/>',
    check: rows([12, 32, 52], y => `<rect x="8" y="${y - 6}" width="12" height="12" rx="3"/><path d="M11 ${y}l3 3 5-6M30 ${y}H100"/>`),
    gauge: '<path d="M14 54A46 46 0 0 1 106 54"/><path d="M60 54 84 22"/><circle cx="60" cy="54" r="4"/><path d="M24 54H96"/>',
    code: '<path d="M10 10H40M18 22H70M18 34H58M10 46H48M18 58H90"/><path d="M96 20l-8 10 8 10M104 20l8 10-8 10"/>',
    question: '<circle cx="60" cy="32" r="24"/><path d="M52 26a8 8 0 1 1 11 7c-2 1-3 3-3 5v2"/><circle cx="60" cy="46" r="1.5"/>',
  };
  // A flow may pass its own drawing as SVG markup (viewBox 120 × 64, strokes only) instead of a name.
  const glyph = name => `<svg class="jr-g" viewBox="0 0 120 64" aria-hidden="true">${(String(name).startsWith("<") ? name : G[name] || G.question).replace(/<(path|circle|rect|polyline)/g, '<$1 pathLength="1"')}</svg>`;
  const LOCK = '<svg viewBox="0 0 24 24" class="jr-lock" aria-label="Needs your signature"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
  const ICON = {
    grow: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><path d="M7 12h3M14 12h3"/><circle cx="20" cy="6" r="1.6"/><circle cx="20" cy="12" r="1.6"/><circle cx="20" cy="18" r="1.6"/><path d="M14 11l4.5-4M14 13l4.5 4"/></svg>',
    reuse: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/></svg>',
    close: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/></svg>',
    src: { file: "▤", app: "◫", web: "◎", you: "◍", mail: "✉", device: "▣" },
  };

  const KINDS = {}, ARCH = {};
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const FACETS = [["outputs", "You get"], ["done", "Done when"], ["athena", "I do"], ["you", "You decide"], ["tech", "Behind the scenes"]];
  const toggled = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const kind = (name, def) => { KINDS[name] = def; };
  const archetype = (name, def) => { ARCH[name] = def; };
  const arr = v => (v == null ? [] : [].concat(v));
  const recOf = (q, a) => (typeof q.rec === "function" ? q.rec(a) : q.rec);
  // A question's options may depend on earlier answers: options(a) returns them. Values stay stable; labels may change.
  let answersNow = {};
  const optsOf = q => (typeof q.options === "function" ? q.options(answersNow) : q.options) || [];
  const optOf = (q, v) => optsOf(q).concat(q.yes ? [q.yes] : []).find(o => o.v === v);
  // Long multi-select answers read as "Tracker, CI and 3 more" unless the full list is asked for.
  const labelOf = (q, v, full) => {
    if (!Array.isArray(v)) return optOf(q, v)?.short || optOf(q, v)?.label || String(v ?? "");
    const l = v.map(x => optOf(q, x)?.short || optOf(q, x)?.label || x);
    return full || l.length <= 3 ? l.join(", ") : `${l.slice(0, 2).join(", ")} and ${l.length - 2} more`;
  };
  const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b);
  function norm(m) {
    m = { title: "", need: "", tiles: [], sources: [], outputs: [], links: [], done: [], athena: [], you: [], tech: [], after: null, ...m };
    for (const k of ["tiles", "sources", "outputs", "links", "done", "athena", "you", "tech"]) m[k] = (m[k] || []).filter(Boolean);
    return m;
  }
  const text = x => (typeof x === "string" ? x : x.label + (x.sub ? " · " + x.sub : ""));
  // What waits for a signature: gated outputs, plus gated panels that don't already feed one.
  const gatesOf = m => [...m.outputs.filter(o => o.gate), ...m.tiles.filter(t => t.gate && !m.links.some(([a, b]) => a === t.id && m.outputs.some(o => o.id === b && o.gate)))];
  // Applies the suggested answer wherever the reader has not answered, for phases that need a full picture.
  function filled(B, answers) {
    const a = { ...answers };
    for (let pass = 0; pass < 3; pass++) for (const q of B.questions) if (!(q.id in a) && (!q.when || q.when(a))) a[q.id] = recOf(q, a);
    return a;
  }

  // =====================================================================================
  // BUILD-UP
  // =====================================================================================
  async function build(c, sc, spec, tok, { replay } = {}) {
    const B = spec.build, jr = c.jr;
    if (replay) Object.assign(jr, { answers: {}, how: {}, notes: [], built: false, extra: {} });
    jr.extra ||= {};
    answersNow = jr.answers;
    const alive = () => c.alive(tok);
    const qs = () => B.questions.filter(q => !q.when || q.when(jr.answers));
    const model = (a = jr.answers) => norm(B.model(a));
    const answered = () => qs().filter(q => q.id in jr.answers);
    let cur = null, reopened = null, preview = null, sel = null, other = false, prevLinks = new Set(), allDecs = false;
    const intake = B.intake || "interview", compact = intake !== "interview", A = ARCH[B.archetype];
    c.canvas.dataset.intake = intake; c.canvas.dataset.layout = "center";
    // The blueprint is drawn narrow beside the question, and wide when it is opened whole (L1).
    const narrow = () => compact || c.focused !== bp;

    // ----- skeleton -----
    const count = h("span.ps.jr-count");
    const seed = h("div.jr-seed", { title: B.request }, h("q", B.request), h("small", "You · " + (B.when || "Wed 24 Feb · 10:42")));
    const decisions = h("ol.jr-decisions");
    const card = h("div.jr-card");
    const upcoming = h("div.jr-upcoming");
    const qact = h("div.jr-qact");
    // The top of the panel: Athena's words when her replies float (lumen.js moves its voice into vslot), and
    // under them what the last answer changed in the blueprint.
    const vslot = h("div.jr-vslot"), landedEl = h("div.jr-vl"), vhost = h("div.jr-voice.vhost", vslot, landedEl);
    let landed = null;
    const bpBtn = h("button.jr-bpbtn", { type: "button", title: "Show the whole blueprint (B)", "aria-label": "Show the whole blueprint", on: { click: () => openPicture() } },
      h("span", { html: L.ICON.layers }), h("span.t", "Blueprint"));
    // Beside a wide intake the request rides in the panel's header, so the question keeps the height.
    const ask = h("section.panel.jr-ask", { id: "p-jr-ask", data: { state: "ready" } },
      h("header.ph", h("span.pt", "Shaping the project"), compact ? seed : null, h("span.sp"), count, bpBtn),
      h("div.pb", vhost, compact ? decisions : null, card, h("div.jr-askf", qact, upcoming)));
    const pillT = h("span.jr-pt");
    const pill = h("button.jr-pill", { type: "button", on: { click: () => c.unfocus() } }, h("span.jr-pli", { html: L.ICON.shut }), pillT, h("kbd", "B"));

    const inputs = h("div.jr-col.jr-in"), grid = h("div.jr-grid"), outputs = h("div.jr-col.jr-out");
    const links = K.svg("svg", { class: "jr-links" });
    const bpFoot = h("div.jr-bpfoot");
    const archHost = h("div.jr-arch");
    const bpBody = A ? h("div.pb.jr-bpb.custom", archHost, bpFoot)
      : h("div.pb.jr-bpb", links, h("div.jr-colh.jr-h-in", "Reads"), h("div.jr-colh.jr-h-ws", "Workspace"), h("div.jr-colh.jr-h-out", "You get"), inputs, grid, outputs, bpFoot);
    // L0: what Athena understood, in one strip. L1 (focus): the full picture beside a larger blueprint.
    const ring = h("div.jr-ring"), needL = h("p.jr-needl"), facets = h("div.jr-facets");
    const under = h("div.jr-under", ring, h("div.jr-ut", h("small", "I understand"), needL), facets);
    const meter = h("div.jr-meter");
    const pic = h("div.jr-pic");
    const picWrap = h("div.jr-picl", h("h5", "Athena's picture"), meter, pic);
    const bp = h("section.panel.jr-bp", { id: "p-jr-bp", data: { state: "ready" } },
      h("header.ph", h("span.pt", "Blueprint"), h("span.ps", { data: { wide: "How I picture your workspace, before I build it" } }, "How I picture it"), h("span.sp"),
        h("span.jr-legend", h("i.a"), "adds", h("i.d"), "drops", h("i.g"), "needs you"),
        h("button.px", { type: "button", title: "Open the full picture", "aria-label": "Open Athena's full picture", html: L.ICON.open, on: { click: () => (c.focused === bp ? c.unfocus() : openPicture()) } })),
      // An interview's left wing: what Athena understands, then what you said. Beside a wide intake the
      // understanding heads the blueprint and your answers stay with the question.
      compact ? under : h("div.jr-left", under, h("div.jr-said", h("h6", "You asked"), seed, h("h6", "Your answers"), decisions)), bpBody);
    bp._more = () => { renderPicture(model()); return picWrap; };
    function openPicture(k) {
      c.focus(bp);
      const sec = k && $(`[data-k="${k}"]`, picWrap);
      if (sec) { sec.scrollIntoView({ block: "start" }); sec.classList.remove("jr-flash"); void sec.offsetWidth; sec.classList.add("jr-flash"); }
    }

    const typed = h("span");
    const start = h("div.jr-start", h("div.jr-hello", "What do you want to get done?"), h("div.jr-box", typed, h("i.jr-caret")), h("div.jr-hint", "One sentence is enough. Athena asks for the rest."));
    c.canvas.append(ask, bp, pill);
    c.head({ kicker: [sc.name, "Build-up", "New project", B.when ? B.when.split(" · ")[0] : "Wed 24 Feb"], title: jr.built ? model().title : "New project" });

    // ----- intro: the request, typed -----
    const fresh = !jr.built && !Object.keys(jr.answers).length;
    if (fresh) {
      c.canvas.classList.add("jr-pre"); c.canvas.append(start);
      c.playing(true);
      c.say("Tell me what you want to get done. One sentence is enough.");
      await c.sleep(900);
      for (let i = 1; i <= B.request.length && alive(); i++) { if (c.fast) break; typed.textContent = B.request.slice(0, i); await K.sleep(26); }
      typed.textContent = B.request;
      await c.sleep(650);
      if (!alive()) return;
      start.classList.add("sent");
      c.canvas.classList.remove("jr-pre");
      await c.sleep(450); start.remove();
      if (!alive()) return;
    }
    c.voiceAt(vslot);
    cur = nextQ();
    render({ first: true });
    if (fresh) {
      await c.say(B.first);
      if (!alive()) return;
      const hurried = c.fast;
      c.playing(false);
      // The lens rests beside the line that names the question, so no option, frame or map is covered. After Skip
      // the panels are still sliding into place, so the cue waits for them and lands on the line where it ends up
      // (and stays away if you have answered by then, or opened the blueprint).
      const first = cur;
      const cue = () => {
        const qn = $(".jr-qn span", card);
        if (qn) c.look(qn, null, { ms: 700, offset: [-qn.offsetWidth / 2 - 13, 0] }); else c.look($(".jr-qcard", card) || card, "Question 1", { ms: 700 });
      };
      if (hurried) c.later(() => alive() && cur === first && !c.canvas.classList.contains("focusing") && cue(), 850); else cue();
      c.later(() => c.rest(), hurried ? 2650 : 1800);
    } else if (jr.built) c.say(`This is how I understood ${sc.name} when we built it. Change an answer and I'll show what it would change.`);
    setPrompts();

    // ----- answering -----
    function nextQ() { return qs().find(q => !(q.id in jr.answers)) || null; }
    function prune() {
      for (const k of Object.keys(jr.answers)) { const q = B.questions.find(x => x.id === k); if (q?.when && !q.when(jr.answers)) { delete jr.answers[k]; delete jr.how[k]; } }
    }
    async function answer(q, v, how = "you", note) {
      const before = model();
      jr.answers[q.id] = v; jr.how[q.id] = how;
      if (note) jr.notes.push({ q: q.id, text: note });
      prune();
      preview = null; reopened = null; sel = null; other = false;
      cur = nextQ();
      render({ from: before });
      const after = model();
      const add = after.tiles.find(t => !before.tiles.some(x => x.id === t.id));
      const drop = before.tiles.find(t => !after.tiles.some(x => x.id === t.id));
      const o = optOf(q, v), lab = labelOf(q, v);
      const said = how === "athena" ? `I'd choose “${lab}”. ${q.because || ""}`
        : how === "assumed" ? `I'll assume “${lab}” for now and mark it. You can change it before anything leaves this computer.`
          : how === "note" ? `Noted: “${note}”. In this simulation I build from the listed options, so I'll keep “${lab}” and attach your note.`
            : (typeof q.says === "function" ? q.says(v, jr.answers) : o?.says || (Array.isArray(v) ? `${v.length} selected.` : `Noted: ${lab}.`));
      c.say(said);
      landed = { t: add ? "+ " + add.label : drop ? "− " + drop.label : labelOf(q, v) };
      renderLanded();
      const el = add ? $(`.jr-tile[data-id="${add.id}"]`, grid) : null;
      if (el && !c.fast) { c.look(el, "+ " + add.label, { ms: 650 }); c.later(() => c.rest(), 1700); }
      else if (drop && !c.fast) c.toast("− " + drop.label + " · no longer needed", 1800);
      c.steps(qs().length, answered().length);
      c.later(() => { if (!preview) renderPicture(model()); }, 2800);
      if (!cur && !jr.built) complete();
    }
    async function decideRest() {
      if (!cur) return;
      c.playing(true);
      let n = 0;
      while (cur && alive()) { const q = cur; await answer(q, recOf(q, jr.answers), "athena"); n++; await c.sleep(420); }
      if (!alive()) return;
      c.playing(false);
      c.say(`I chose ${n} answer${n === 1 ? "" : "s"} for you. Each one is marked, so you can change it.`);
    }
    function reopen(q) {
      reopened = q.id; cur = q; preview = null; sel = null; other = false; allDecs = false; landed = null; renderLanded();
      renderCard(); renderDecisions();
      c.say(`Back to “${q.short}”. Hover an option to see what it would change.`);
    }

    // ----- previews -----
    function setPreview(qid, v) { preview = { q: qid, v }; renderPreview(); }
    function clearPreview() { if (!preview) return; preview = null; renderPreview(); }
    function renderPreview() {
      const m = model();
      const pm = preview ? model({ ...jr.answers, [preview.q]: preview.v }) : null;
      renderBlueprint(m, pm);
      renderPicture(m, pm);
    }

    // ----- rendering -----
    function render({ from, first } = {}) {
      const m = model();
      renderBlueprint(m, null, from || (first ? null : undefined));
      renderPicture(m, null, from);
      renderDecisions(); renderCard(); renderUpcoming(); renderMeter();
      // Answered so far, marked as such: the card beside it counts the question you are on.
      count.textContent = `✓ ${answered().length} of ${qs().length}`; count.title = `${answered().length} of ${qs().length} questions answered`;
      pillT.textContent = cur ? `Back to the question: ${cur.q}` : "Back to the summary";
      if (Object.keys(jr.answers).length) c.head({ title: m.title });
      c.steps(qs().length, answered().length);
    }

    // Answers so far: the two latest stay visible; the rest fold behind one row you can open.
    function renderDecisions() {
      const done = qs().filter(q => q.id in jr.answers);
      const old = new Map($$(":scope>.jr-dec", decisions).map(el => [el.dataset.id, el]));
      // While an answer is reopened, only that answer shows, so the question keeps its room.
      // In an interview's left wing every answer shows; beside a wide intake the two latest do.
      const hide = !compact || allDecs ? 0 : reopened ? done.length - 1 : Math.max(0, done.length - 2);
      const rows = done.map((q, i) => {
        const how = jr.how[q.id] || "you", v = labelOf(q, jr.answers[q.id]), key = how + "|" + v, all = labelOf(q, jr.answers[q.id], true);
        let el = old.get(q.id);
        if (!el || el.dataset.key !== key) {
          el = h("li.jr-dec", { data: { id: q.id, key, how }, title: `${q.short}: ${all}`, on: { click: e => { if (!e.target.closest(".jr-chg")) reopen(q); } } },
            h("span.k", q.short), h("span.v", { title: all }, v),
            how !== "you" ? h("small.how", { athena: "Athena chose", assumed: "Assumed", note: "Your note", memory: "Remembered" }[how]) : null,
            h("button.jr-chg", { type: "button", "aria-label": "Change " + q.short, on: { click: () => reopen(q) } }, "Change"));
          el.classList.add("new");
        } else el.classList.remove("new");
        el.dataset.on = String(reopened === q.id);
        el.hidden = compact && reopened && !allDecs ? q.id !== reopened : i < hide;
        return el;
      });
      const more = hide ? h("li.jr-more", h("button", { type: "button", on: { click: () => { allDecs = true; renderDecisions(); } } }, `${hide} earlier answer${hide === 1 ? "" : "s"}`)) : allDecs && done.length > 2 ? h("li.jr-more", h("button", { type: "button", on: { click: () => { allDecs = false; renderDecisions(); } } }, "Show fewer")) : null;
      decisions.replaceChildren(...(more ? [more] : []), ...rows);
      decisions.hidden = compact && !done.length;
      if (!compact && !done.length) decisions.replaceChildren(h("li.jr-none", "Each answer lands here; click one to change it."));
      decisions.classList.toggle("open", allDecs);
      seed.classList.toggle("small", done.length > 0);
    }
    function renderLanded() {
      landedEl.replaceChildren(...(landed ? [h("div.landed", h("span", { html: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' }),
        h("span", "In the blueprint: ", h("b", landed.t)), h("button.show", { type: "button", on: { click: () => openPicture() } }, "Show"))] : []));
    }
    function renderUpcoming() {
      const rest = qs().filter(q => !(q.id in jr.answers) && q !== cur);
      // One item per step, so a narrow row drops whole steps instead of cutting a word.
      upcoming.title = rest.length ? "Then: " + rest.map(q => q.short).join(" · ") : "";
      upcoming.replaceChildren(...(rest.length ? [h("span", "Then"), ...rest.map(q => h("i", q.short))] : []));
    }
    function renderMeter() {
      const all = qs(), w = { you: 1, note: 1, memory: 1, athena: .85, assumed: .55 };
      const got = all.reduce((s, q) => s + (q.id in jr.answers ? w[jr.how[q.id]] ?? 1 : 0), 0);
      const pct = Math.round(12 + 88 * got / Math.max(1, all.length));
      const assumed = all.filter(q => jr.how[q.id] === "assumed").length, left = all.filter(q => !(q.id in jr.answers)).length;
      meter.replaceChildren(h("div.jr-mt", h("b.num", pct + "%"), h("span", "how well I understand the project")),
        h("div.jr-bar", h("i", { style: { width: pct + "%" } })),
        h("small", left ? `${left} question${left === 1 ? "" : "s"} to go` : "Nothing left to ask", assumed ? ` · ${assumed} assumed` : "", " · from one sentence"));
      const C = 2 * Math.PI * 21;
      ring.title = `${pct}% · how well I understand the project`;
      ring.innerHTML = `<svg viewBox="0 0 50 50"><circle class="t" cx="25" cy="25" r="21"/><circle class="v" cx="25" cy="25" r="21" stroke-dasharray="${(C * pct / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 25 25)"/></svg><b class="num">${pct}<small>%</small></b>`;
    }

    function optBtn(q, o, i, rec, { multi, on } = {}) {
      const b = h("button.jr-opt", { type: "button", disabled: !!o.locked || (multi && o.required), "aria-pressed": multi ? String(!!on) : null, data: { v: String(o.v) } },
        h("span.jr-key", multi ? (on ? "✓" : "") : String(i + 1)),
        h("span.jr-ol", h("b", o.label), h("small", o.locked ? o.locked : o.sub || "")),
        o.locked ? h("span.jr-lk", { html: LOCK }) : (multi ? [].concat(rec).includes(o.v) : o.v === rec) ? h("span.jr-rec", "Suggested") : o.required ? h("span.jr-rec", "Needed") : null);
      if (o.locked) return b;
      const pv = () => setPreview(q.id, multi ? toggled(sel, o.v) : o.v);
      b.addEventListener("mouseenter", pv); b.addEventListener("focus", pv);
      b.addEventListener("mouseleave", clearPreview); b.addEventListener("blur", clearPreview);
      b.addEventListener("click", () => {
        if (multi) { sel = toggled(sel, o.v); renderCard(); setPreview(q.id, sel); }
        else answer(q, o.v, "you");
      });
      return b;
    }

    function renderCard() {
      if (!cur) return renderReady();
      const q = cur, list = qs(), idx = list.indexOf(q), rec = recOf(q, jr.answers);
      let body;
      const KD = KINDS[q.kind];
      if (KD) body = h("div.jr-kbody", { data: { kind: q.kind } }, KD.render(q, kapi(q, rec)));
      else if (q.kind === "multi") {
        sel ||= arr(jr.answers[q.id] ?? rec);
        const req = optsOf(q).filter(o => o.required).map(o => o.v);
        sel = [...new Set([...req, ...sel])];
        // A long list scrolls between the question and its confirm, which stays in view below it.
        body = [h("div.jr-opts.multi", optsOf(q).map((o, i) => optBtn(q, o, i, rec, { multi: true, on: sel.includes(o.v) }))),
          h("div.jr-gobar", h("button.btn.primary.jr-go", { type: "button", on: { click: () => answer(q, sel, "you") } }, `Use these ${sel.length}`),
            h("span", `${optsOf(q).length} to choose from`))];
      } else if (q.kind === "scale") {
        sel = sel ?? jr.answers[q.id] ?? rec;
        const cur2 = optsOf(q).find(o => o.v === sel) || optsOf(q)[0];
        body = h("div.jr-scale",
          h("div.jr-ends", h("span", q.ends?.[0] || ""), h("span", q.ends?.[1] || "")),
          h("div.jr-stops", { role: "radiogroup", "aria-label": q.q }, optsOf(q).map(o => {
            const b = h("button.jr-stop", { type: "button", role: "radio", "aria-checked": String(o.v === sel), title: o.label, data: { rec: String(o.v === rec) } }, h("i"), h("span", o.short || o.label));
            b.addEventListener("mouseenter", () => setPreview(q.id, o.v)); b.addEventListener("mouseleave", clearPreview);
            b.addEventListener("click", () => { sel = o.v; renderCard(); setPreview(q.id, sel); });
            return b;
          })),
          h("div.jr-stopd", h("b", cur2.label), h("span", cur2.sub || ""), cur2.v === rec ? h("span.jr-rec", "Suggested") : null),
          h("button.btn.primary.jr-go", { type: "button", on: { click: () => answer(q, sel, "you") } }, "Use this"));
      } else if (q.kind === "assume" && !other) {
        const yes = h("button.btn.primary", { type: "button", on: { click: () => answer(q, q.yes.v, "you") } }, q.yes.label || "Yes, that's right");
        yes.addEventListener("mouseenter", () => setPreview(q.id, q.yes.v)); yes.addEventListener("mouseleave", clearPreview);
        body = h("div.jr-assume", h("p", q.statement), h("div.jr-yn", yes, h("button.btn", { type: "button", on: { click: () => { other = true; renderCard(); } } }, "Not quite")));
      } else {
        body = h("div.jr-opts", { data: { n: String(optsOf(q).length) } }, optsOf(q).map((o, i) => optBtn(q, o, i, rec)));
      }
      const recO = optOf(q, rec);
      const noteF = h("form.jr-note", { hidden: true, on: { submit: e => { e.preventDefault(); const t = noteI.value.trim(); if (t) answer(q, rec, "note", t); } } });
      const noteI = h("input", { type: "text", placeholder: "In your own words…", "aria-label": "Your answer in your own words" });
      noteF.append(noteI, h("button.btn", { type: "submit" }, "Add"));
      card.replaceChildren(h("div.jr-qcard", { data: { kind: q.kind || "choice" } },
        h("div.jr-qn", h("span", reopened ? "Changing" : `Question ${idx + 1} of ${list.length}`), h("i"), h("span", q.short)),
        h("h3", q.q),
        h("p.jr-why", h("b", "Why I ask · "), q.why),
        body,
          KINDS[q.kind]?.because === false ? null : recO && q.because && !Array.isArray(rec) ? h("p.jr-because", "I suggest ", h("b", recO.short || recO.label), ". ", q.because) : q.because ? h("p.jr-because", q.because) : null,
        noteF));
      qact.replaceChildren(
        h("button.jr-mini", { type: "button", title: "Athena picks the suggested answer and marks it as hers", on: { click: () => answer(q, rec, "athena") } }, "Decide for me"),
        h("button.jr-mini", { type: "button", title: "Athena assumes the suggested answer and marks it to confirm later", on: { click: () => answer(q, rec, "assumed") } }, "Not sure yet"),
        h("button.jr-mini", { type: "button", on: { click: () => { noteF.hidden = !noteF.hidden; if (!noteF.hidden) noteI.focus(); } } }, "In my own words…"),
        ...(reopened ? [h("button.jr-mini", { type: "button", on: { click: () => { reopened = null; cur = nextQ(); sel = null; renderCard(); renderDecisions(); renderUpcoming(); } } }, "Keep my answer")] : []));
      card.scrollTop = 0;
      card.firstElementChild.classList.add("enter");
      pillT.textContent = `Back to the question: ${q.q}`;
    }

    // What a custom question kind can use. sel holds a selection in progress; Enter answers sel or the suggestion.
    function kapi(q, rec) {
      return {
        q, rec, c, h, glyph, LOCK, sc, answers: jr.answers, value: jr.answers[q.id], opts: optsOf(q),
        // Answers stay option values so decisions, memory and labels read well; richer state lives in extra.
        extra: (jr.extra[q.id] ||= {}), extras: jr.extra,
        get fast() { return c.fast; }, get sel() { return sel; }, set sel(v) { sel = v; },
        answer: (v, how = "you", note) => answer(q, v, how, note),
        preview: v => setPreview(q.id, v), clear: () => clearPreview(),
        rerender: () => renderCard(), say: t => c.say(t),
        look: (el, label) => { c.look(el, label, { ms: 600 }); c.later(() => c.rest(), 1500); },
        label: v => labelOf(q, v), model: a => model(a || jr.answers), toggled,
      };
    }

    function renderReady() {
      const m = model(), gl = gatesOf(m), gates = gl.length;
      const how = Object.values(jr.how);
      const n = k => how.filter(x => x === k).length;
      const differs = qs().some(q => !same(jr.answers[q.id], recOf(q, jr.answers)));
      qact.replaceChildren();
      card.replaceChildren(h("div.jr-qcard.jr-ready",
        h("div.jr-qn", h("span", jr.built ? "Built" : "Ready to build")),
        h("h3", `${plural(m.tiles.length, "panel")}, ${plural(m.sources.length, "source")}, ${gates} ${gates === 1 ? "thing that needs" : "things that need"} your signature.`),
        h("p.jr-why", `${n("you") + n("note")} answers from you`, n("athena") ? `, ${n("athena")} chosen by me` : "", n("assumed") ? `, ${n("assumed")} assumed` : "", `. Change any of them ${compact ? "above" : "on the left"}; the blueprint follows.`),
        h("ol.jr-steps",
          h("li", h("b", jr.built ? "Connected" : "When you sign"), `Read-only access to ${m.sources.map(x => x.label).join(", ") || "nothing yet"}.`),
          h("li", h("b", jr.built ? "Built" : "Then"), `${m.tiles.length} panels: ${m.tiles.map(t => t.label).join(", ")}.`),
          h("li", h("b", "Always"), gl.length ? `Asks you first: ${gl.map(x => x.label).join(", ")}.` : "Nothing leaves this computer.")),
        differs ? h("p.jr-because", B.carry || "This simulation continues with the example workspace. Your answers stay with the project and shape what happens after delivery.") : null,
        h("div.jr-yn", jr.built
          ? h("button.btn.primary", { type: "button", on: { click: () => c.go("use") } }, "Open the workspace →")
          : h("button.btn.primary", { type: "button", on: { click: () => c.openSheet("access") } }, "Build the workspace →"))));
      card.firstElementChild.classList.add("enter");
    }

    function complete() {
      const m = model();
      const assumed = qs().filter(q => jr.how[q.id] === "assumed");
      c.sign({
        id: "access", title: `Allow access · ${m.sources.length} source${m.sources.length === 1 ? "" : "s"}`, meta: "Read-only · revoke any time",
        fields: [["Project", sc.name], ["Access", "Read-only, from this computer"], ["Sources", m.sources.map(s => s.label).join(", ") || "None"], ["Builds", `${m.tiles.length} ${m.tiles.length === 1 ? "panel" : "panels"}`]],
        checks: [
          { t: "Read-only. I can't change, send or delete anything in these sources." },
          { t: "Anything that leaves this computer still waits for your signature." },
          ...m.tech.slice(0, 3).map(t => ({ t: text(t) })),
          ...assumed.map(q => ({ t: `Assumed: ${q.short} · ${labelOf(q, jr.answers[q.id])}. You can change it later.`, warn: true })),
        ],
        action: "Hold to allow and build", note: "Simulated: nothing is connected.", after: "Access allowed on this computer. Simulated.",
        onSign: () => c.later(() => buildIt(), 650),
      });
      c.say(B.ready || `That's the full picture. ${plural(m.tiles.length, "panel")} and ${plural(m.sources.length, "source")}. Allow read-only access and I'll build it.`);
      setPrompts();
    }

    function buildIt() {
      jr.built = true;
      const clones = $$(".jr-tile:not(.jr-gone)", bpBody).map(el => {
        const r = c.rect(el), cl = el.cloneNode(true);
        cl.classList.add("jr-flying"); cl.removeAttribute("style");
        Object.assign(cl.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
        c.frame.append(cl);
        return cl;
      });
      c.go("use", { morph: clones });
    }

    // ----- blueprint -----
    function keyed(container, items, make, sig, { flip, from, pm, base } = {}) {
      const old = new Map($$(":scope>[data-id]:not(.jr-gone)", container).map(el => [el.dataset.id, el]));
      const first = flip ? new Map([...old].map(([k, el]) => [k, { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }])) : null;
      const want = items.map(it => it.id);
      // removed: fade a ghost in place, then drop
      for (const [k, el] of old) if (!want.includes(k)) {
        if (flip && !c.fast && first.get(k)) {
          const f = first.get(k), g = el.cloneNode(true);
          Object.assign(g.style, { position: "absolute", left: f.x + "px", top: f.y + "px", width: f.w + "px", height: f.h + "px", margin: 0 });
          g.classList.add("jr-gone"); container.append(g); setTimeout(() => g.remove(), 520);
        }
        el.remove();
      }
      let prev = null;
      for (const it of items) {
        let el = old.get(it.id);
        const s = sig(it);
        if (!el) { el = make(it); el.dataset.id = it.id; el.dataset.sig = s; if (from !== undefined && !pm) el.classList.add("jr-new"); }
        else if (el.dataset.sig !== s) { const n = make(it); n.dataset.id = it.id; n.dataset.sig = s; if (!pm) n.classList.add("jr-bump"); el.replaceWith(n); el = n; }
        const ref = prev ? prev.nextSibling : container.firstChild;
        if (ref !== el) container.insertBefore(el, ref);
        prev = el;
        const st = !pm ? "" : !base.some(b => b.id === it.id) ? "add" : it._del ? "del" : base.find(b => b.id === it.id && sig(b) !== s) ? "chg" : "";
        el.dataset.pv = st;
        if (it._del) el.dataset.pv = "del";
        if (!pm) setTimeout(() => el.classList.remove("jr-new", "jr-bump"), 1600);
      }
      if (flip && !c.fast) for (const el of $$(":scope>[data-id]:not(.jr-gone)", container)) {
        const f = first.get(el.dataset.id); if (!f) continue;
        const l = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
        if (Math.abs(f.x - l.x) + Math.abs(f.y - l.y) + Math.abs(f.w - l.w) + Math.abs(f.h - l.h) < 2) continue;
        el.animate([{ transformOrigin: "0 0", transform: `translate(${f.x - l.x}px,${f.y - l.y}px) scale(${f.w / l.w},${f.h / l.h})` }, { transformOrigin: "0 0", transform: "none" }], { duration: 560, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    }
    function withDeleted(target, base) {
      const out = target.map(x => ({ ...x }));
      base.forEach((b, i) => { if (!target.some(t => t.id === b.id)) out.splice(Math.min(i, out.length), 0, { ...b, _del: true }); });
      return out;
    }
    function footer(t, pm) {
      const gates = gatesOf(t).length;
      bpFoot.replaceChildren(h("span", h("b.num", String(t.tiles.filter(x => !x.guess).length)), t.tiles.filter(x => !x.guess).length === 1 ? " panel" : " panels"), h("span", h("b.num", String(t.sources.length)), t.sources.length === 1 ? " source" : " sources"), h("span", h("b.num", String(gates)), " need you"),
        h("span.sp"), h("span.muted", pm ? "Preview · not chosen yet" : t.tiles.some(x => x.guess) ? "First sketch" : "Updates with every answer"));
    }
    function renderBlueprint(m, pm, from) {
      const t = pm || m;
      if (A) {
        A.render({ host: archHost, m, pm, from, t, h, glyph, LOCK, ICON, c, sc, answers: jr.answers, gates: gatesOf(t),
          tiles: pm ? withDeleted(pm.tiles, m.tiles) : m.tiles, sources: pm ? withDeleted(pm.sources, m.sources) : m.sources, outputs: pm ? withDeleted(pm.outputs, m.outputs) : m.outputs,
          keyed: (container, items, make, sig, opts = {}) => keyed(container, items, make, sig, { flip: true, from, pm, base: opts.base || m.tiles, ...opts }) });
        footer(t, pm); bp.classList.toggle("previewing", !!pm);
        return;
      }
      const tiles = pm ? withDeleted(pm.tiles, m.tiles) : m.tiles;
      // A narrow blueprint (beside the question) packs tiles in two columns.
      const nar = narrow(), cols = nar ? 2 : 6, span = x => (nar ? ((x.w || 2) >= 4 ? 2 : 1) : x.w || 2);
      const cells = tiles.reduce((s, x) => s + span(x) * (x.h || 1), 0);
      const rows = Math.max(1, Math.ceil(cells / cols));
      grid.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
      // One row of tiles sits centred at a fixed height; two or more share the space.
      grid.style.gridTemplateRows = rows === 1 ? "minmax(0,min(100%,230px))" : `repeat(${rows},minmax(0,1fr))`;
      keyed(grid, tiles, x => h("div.jr-tile", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { panel: x.panel || x.id, guess: String(!!x.guess) }, style: { gridColumn: `span ${span(x)}`, gridRow: `span ${x.h || 1}` } },
        h("div.jr-th", h("b", x.label), x.gate ? h("span", { html: LOCK }) : null), h("div.jr-gl", { html: glyph(x.guess ? "question" : x.glyph) }), h("small", x.sub || "")),
        x => [x.label, x.sub, x.glyph, span(x), x.h, x.gate, x.guess].join("|"), { flip: true, from, pm, base: m.tiles });
      keyed(inputs, pm ? withDeleted(pm.sources, m.sources) : m.sources, x => h("div.jr-src", { title: x.sub ? `${x.label} · ${x.sub}` : x.label }, h("i", ICON.src[x.kind] || "◎"), h("span", h("b", x.label), h("small", x.sub || ""))),
        x => [x.label, x.sub, x.kind].join("|"), { from, pm, base: m.sources });
      const outs = [...t.outputs];
      keyed(outputs, pm ? withDeleted(pm.outputs, m.outputs) : outs, x => h("div.jr-outp", { title: x.sub ? `${x.label} · ${x.sub}` : x.label, data: { gate: String(!!x.gate) } }, h("span", h("b", x.label), h("small", x.sub || "")), x.gate ? h("span", { html: LOCK }) : null),
        x => [x.label, x.sub, x.gate].join("|"), { from, pm, base: m.outputs });
      const after = (pm || m).after;
      let af = $(".jr-after", outputs);
      if (after) { if (!af) { af = h("div.jr-after"); outputs.append(af); } else outputs.append(af); af.textContent = "Then · " + after; } else af?.remove();
      footer(t, pm);
      bp.classList.toggle("previewing", !!pm);
      drawLinks(t, !!pm, m);
    }
    function pos(el) { let x = 0, y = 0, e = el; while (e && e !== bpBody) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; }
    // Links run top to bottom: sources above the workspace, outputs below it.
    function ends(ea, eb) { const pa = pos(ea), pb = pos(eb); return [pa.x + pa.w / 2, pa.y + pa.h, pb.x + pb.w / 2, pb.y]; }
    function find(id, kinds) {
      for (const k of kinds) { const el = $(`${k}[data-id="${id}"]:not(.jr-gone)`, bpBody); if (el) return el; }
      return null;
    }
    function drawLinks(t, isPv, base) {
      const baseKeys = new Set(base.links.map(l => l.join(">")));
      links.setAttribute("viewBox", `0 0 ${bpBody.offsetWidth} ${bpBody.offsetHeight}`);
      const keys = new Set();
      const paths = t.links.map(([a, b]) => {
        const ea = find(a, [".jr-src", ".jr-tile", ".jr-outp"]), eb = find(b, [".jr-tile", ".jr-outp", ".jr-src"]);
        if (!ea || !eb) return "";
        const [x1, y1, x2, y2] = ends(ea, eb), key = a + ">" + b; keys.add(key);
        const k = Math.max(18, (y2 - y1) * .5);
        const cls = isPv && !baseKeys.has(key) ? "add" : !isPv && !prevLinks.has(key) ? "new" : "";
        return `<path class="${cls}" pathLength="1" d="M${x1},${y1} C${x1},${y1 + k} ${x2},${y2 - k} ${x2},${y2}"/><circle class="${cls}" cx="${x2}" cy="${y2}" r="2.4"/>`;
      });
      if (isPv) base.links.forEach(([a, b]) => { if (!keys.has(a + ">" + b)) { const ea = find(a, [".jr-src", ".jr-tile"]), eb = find(b, [".jr-tile", ".jr-outp"]); if (ea && eb) { const [x1, y1, x2, y2] = ends(ea, eb); paths.push(`<path class="del" d="M${x1},${y1} L${x2},${y2}"/>`); } } });
      links.innerHTML = paths.join("");
      if (!isPv) prevLinks = keys;
      links.classList.remove("settle"); void links.offsetWidth; links.classList.add("settle");
    }
    // Opening the blueprint whole (or closing it) redraws it for its new width; any other resize moves the links.
    let wasNarrow = narrow();
    const ro = new ResizeObserver(() => {
      if (!alive()) return;
      const $ps = $(".ph .ps", bp); if ($ps) $ps.textContent = narrow() ? "How I picture it" : $ps.dataset.wide;
      if (narrow() !== wasNarrow) { wasNarrow = narrow(); renderPreview(); return; }
      if (!A) drawLinks(preview ? model({ ...jr.answers, [preview.q]: preview.v }) : model(), !!preview, model());
    });
    ro.observe(bpBody);

    // ----- picture -----
    function diffList(now, was) {
      const n = now.map(text), w = was.map(text);
      return [...n.map(x => ({ x, st: w.includes(x) ? "" : "add" })), ...w.filter(x => !n.includes(x)).map(x => ({ x, st: "del" }))];
    }
    function renderPicture(m, pm, from) {
      const t = pm || m, base = pm ? m : from || m;
      const list = (k, cls) => h("ul." + cls, diffList(t[k], (pm || from) ? base[k] : t[k]).map(({ x, st }) => h("li", { data: { st } }, x)));
      const outs = diffList(t.outputs.map(o => o.label + (o.gate ? " · needs your signature" : "")), (pm || from ? base : t).outputs.map(o => o.label + (o.gate ? " · needs your signature" : "")));
      const notes = jr.notes.map(n => h("li", h("b", (B.questions.find(q => q.id === n.q)?.short || "Note") + " · "), n.text));
      pic.replaceChildren(
        h("section", { data: { k: "need" } }, h("h6", "Need"), h("p.jr-need", { data: { st: base.need !== t.need && (pm || from) ? "chg" : "" } }, t.need)),
        h("section", { data: { k: "outputs" } }, h("h6", "You get"), h("ul.jr-outs", outs.map(({ x, st }) => h("li", { data: { st } }, x)))),
        h("section", { data: { k: "done" } }, h("h6", "Done when"), list("done", "jr-done")),
        h("section.jr-split", h("div", { data: { k: "athena" } }, h("h6", "I do"), list("athena", "jr-a")), h("div", { data: { k: "you" } }, h("h6", "You decide"), list("you", "jr-y"))),
        h("section", { data: { k: "tech" } }, h("h6", "Behind the scenes"), list("tech", "jr-tech")),
        ...(notes.length ? [h("section", { data: { k: "notes" } }, h("h6", "Your notes"), h("ul.jr-notes", notes))] : []));
      renderUnder(t, (pm || from) ? base : null);
      under.classList.toggle("previewing", !!pm);
    }
    function renderUnder(t, base) {
      needL.textContent = t.need; needL.title = t.need;
      needL.dataset.st = base && base.need !== t.need ? "chg" : "";
      const key = (k, x) => (k === "outputs" ? x.label + (x.gate ? "·g" : "") : text(x));
      facets.replaceChildren(...FACETS.map(([k, label]) => {
        const now = t[k].map(x => key(k, x)), was = base ? base[k].map(x => key(k, x)) : now;
        const add = now.filter(x => !was.includes(x)).length, del = was.filter(x => !now.includes(x)).length;
        return h("button.jr-facet", { type: "button", data: { k, ch: String(!!(add || del)) }, title: `${label}: ${t[k].map(text).join(" · ")}`, on: { click: () => openPicture(k) } },
          h("b.num", String(t[k].length)), h("span", label), add || del ? h("i", (add ? "+" + add : "") + (add && del ? " " : "") + (del ? "−" + del : "")) : null);
      }), ...(jr.notes.length ? [h("button.jr-facet", { type: "button", data: { k: "notes" }, on: { click: () => openPicture("notes") } }, h("b.num", String(jr.notes.length)), h("span", "Your notes"))] : []));
    }

    // ----- dock: prompts, asking, keys -----
    function setPrompts() {
      c.prompts([
        ...(cur ? [{ label: "Decide the rest for me", run: () => decideRest() }] : []),
        { label: "Why so many questions?", run: () => c.say(B.whyAsk || `Each answer changes what I build: which sources I read, which panels you get, and what waits for your signature. ${qs().length} questions now save a rebuild later.`) },
        { label: "What will you have access to?", run: () => { const m = model(); return c.say(m.sources.length ? `Read-only access to ${m.sources.map(s => s.label).join(", ")}. ${m.tech.map(text).slice(0, 2).join(". ")}. Nothing connects until you sign.` : "Nothing yet. Each source you choose is read-only and only connects after you sign."); } },
        ...(B.prompts || []),
        ...(jr.built ? [{ label: "Open the workspace", run: () => c.go("use") }] : []),
      ]);
    }
    c.onAsk(async (t, refs, ctx, q) => {
      if (cur) { await answer(cur, recOf(cur, jr.answers), "note", t); return true; }
      jr.notes.push({ q: "", text: t }); renderPicture(model());
      await c.say(`Noted as a constraint: “${t}”. It stays with the project.`, { you: q }); return true;
    });
    c.onKey(e => {
      if (e.target.closest?.("input,textarea")) return false;
      if (e.key === "b" || e.key === "B") { c.focused === bp ? c.unfocus() : openPicture(); return true; }
      if (c.focused === bp) { if (e.key === "Enter") { c.unfocus(); return true; } return /^[0-9]$/.test(e.key); }
      if (!cur || c.focused) return false;
      const KD = KINDS[cur.kind];
      if (KD) {
        if (KD.key && KD.key(e, kapi(cur, recOf(cur, jr.answers)))) return true;
        if (e.key === "Enter") { answer(cur, sel ?? recOf(cur, jr.answers), "you"); return true; }
        // Digits belong to the card while a custom kind is open, not to the project switcher.
        return /^[0-9]$/.test(e.key);
      }
      const n = +e.key;
      if (n >= 1 && n <= 9) {
        const q = cur, o = (q.kind === "assume" && !other) ? null : optsOf(q)[n - 1];
        if (q.kind === "assume" && !other && n === 1) { answer(q, q.yes.v, "you"); return true; }
        if (!o || o.locked) return true;
        if (q.kind === "multi") { if (!o.required) { sel = toggled(sel, o.v); renderCard(); } return true; }
        if (q.kind === "scale") { sel = o.v; renderCard(); setPreview(q.id, sel); return true; }
        answer(q, o.v, "you"); return true;
      }
      if (e.key === "Enter") {
        const q = cur;
        if (q.kind === "multi" || q.kind === "scale") answer(q, sel ?? recOf(q, jr.answers), "you");
        else if (q.kind === "assume" && !other) answer(q, q.yes.v, "you");
        else answer(q, recOf(q, jr.answers), "you");
        return true;
      }
      return false;
    });
  }

  // =====================================================================================
  // DEVELOP
  // =====================================================================================
  async function next(c, sc, spec, tok) {
    const B = spec.build, jr = c.jr;
    const alive = () => c.alive(tok);
    jr.used = true; c.stepper();
    const ans = filled(B, jr.answers);
    // next may be a function of the answers, so the outcome can follow what the person chose.
    const N = typeof spec.next === "function" ? spec.next(ans) : spec.next;
    answersNow = ans;
    const rec = typeof N.rec === "function" ? N.rec(ans) : N.rec;
    let path = jr.path || rec;
    c.day(N.date);
    c.head({ kicker: [sc.name, "Develop", N.jump || "Later · simulated"], title: N.title });

    const P = (id, title, sub, body) => {
      const el = h("section.panel", { id: "p-jr-" + id, data: { state: "pending", wait: title + "…" } }, h("i.shimmer"),
        h("header.ph", h("span.pt", title), sub ? h("span.ps", sub) : null, h("span.sp"),
          h("button.px", { type: "button", title: "Open this panel", "aria-label": "Open " + title, html: L.ICON.open, on: { click: () => (c.focused === el ? c.unfocus() : c.focus(el)) } })),
        h("div.pb", body));
      return el;
    };
    const O = N.outcome;
    // L0: the outcome in one line and four facts. L1: everything, with the receipts.
    const outBody = h("div.jr-outc",
      h("div.jr-oh", h("div.jr-big", O.big), h("p", { title: O.sub }, O.sub)),
      h("div.jr-ofacts", O.facts.slice(0, 4).map(([k, v]) => h("div.jr-of", { title: `${k}: ${v}` }, h("small", k), h("b", v)))),
      O.receipts?.length ? h("button.jr-orc", { type: "button", title: O.receipts.join(" · "), on: { click: () => c.focus(panels[0]) } }, h("b.num", String(O.receipts.length)), " signed along the way") : null);
    const outMore = () => h("div",
      h("h5", "What happened"), h("p.lead", O.sub),
      h("h5", { style: { marginTop: "18px" } }, "In numbers"), h("dl.jr-facts", O.facts.map(([k, v]) => [h("dt", k), h("dd", v)])),
      O.receipts?.length ? h("div.jr-rcpt", h("h5", "Signed along the way"), h("ul", O.receipts.map(r => h("li", r)))) : null);
    const cards = h("div.jr-paths");
    const why = h("p.jr-pwhy");
    const viz = h("div.jr-viz");
    const pathBody = h("div.jr-pathb", cards, why, viz);
    const memBody = h("div.jr-mem");
    const panels = [P("out", "Outcome", N.jump, outBody), P("path", "Where " + sc.name + " goes next", "Three ways to continue", pathBody), P("mem", "What I'll remember", "On this computer", memBody)];
    panels[0]._more = outMore;
    c.canvas.append(...panels);
    const jump = h("div.jr-jump", h("b", N.jump || "Later"), h("span", N.date || ""));
    c.canvas.append(jump);

    const reveal = id => { const p = $("#p-jr-" + id, c.canvas); if (!p || p.dataset.state !== "pending") return; p.dataset.state = "composing"; if (!c.fast) p.append(h("i.scan")); setTimeout(() => { p.dataset.state = "ready"; $(".scan", p)?.remove(); }, c.fast ? 0 : 1100); };

    // ----- paths -----
    const PATHS = ["grow", "reuse", "close"];
    function renderCards() {
      cards.replaceChildren(...PATHS.map(p => {
        const d = N.paths[p];
        return h("button.jr-path", { type: "button", "aria-pressed": String(p === path), data: { p }, on: { click: () => choose(p) } },
          h("span.jr-pi", { html: ICON[p] }), h("span.jr-pl", h("b", d.label), h("small", d.sub)), p === rec ? h("span.jr-rec", "Suggested") : null);
      }));
      why.replaceChildren(h("b", path === rec ? "Why I suggest it · " : "Instead · "), (N.why?.[path] || ""));
    }
    function renderViz() {
      const d = N.paths[path];
      let v;
      if (path === "grow") {
        const tl = d.timeline || [];
        v = h("div.jr-grow",
          h("div.jr-tl", tl.map((n, i) => h("div.jr-node", { data: { st: n.state || "later" }, style: { "--i": i } }, h("i"), h("small", n.when), h("b", n.label), n.sub ? h("span", n.sub) : null)), h("div.jr-inf", "…")),
          h("div.jr-two", carry(d), again(d)));
      } else if (path === "reuse") {
        const max = Math.max(...d.runs.map(r => r.v));
        v = h("div.jr-reuse",
          h("div.jr-kit", h("h6", d.kitTitle || "The playbook I'd keep"), h("div.jr-kitg", d.kit.map((k, i) => h("div.jr-kc", { style: { "--i": i } }, h("b", k.label), h("small", k.sub))))),
          h("div.jr-two", h("div.jr-eff", h("h6", d.unit), d.runs.map((r, i) => h("div.jr-er", { data: { est: String(!!r.est) }, style: { "--i": i } }, h("span", r.label), h("i", h("em", { style: { width: (r.v / max * 100).toFixed(1) + "%" } })), h("b.num", (r.fmt || String)(r.v) + (r.est ? " est." : ""))))), again(d)));
      } else {
        v = h("div.jr-close",
          h("div.jr-cols", col("Kept in the archive", d.keep, "keep"), col("Removed", d.remove, "rm"), col("Access revoked", d.revoke, "rv")),
          h("p.jr-ret", d.retention));
      }
      viz.replaceChildren(v);
      if (jr.path === path && jr.signedPath) viz.append(h("div.jr-stampv", N.paths[path].stamp || "Done"));
    }
    const col = (t, items, cls) => h("div.jr-ccol." + cls, h("h6", t), h("ul", items.map(x => h("li", x))));
    const carry = d => h("div.jr-carry", h("h6", "Carries over"), h("ul", (d.carry || []).map(x => h("li", x))));
    function again(d) {
      if (!d.ask) return h("div");
      const remembered = B.questions.filter(q => !d.ask.some(a => a.id === q.id) && (!q.when || q.when(ans)));
      return h("div.jr-again", h("h6", `Next build-up · ${d.ask.length} of ${B.questions.length} questions`),
        h("ul", remembered.slice(0, 5).map(q => h("li.mem", h("span", q.short), h("b", labelOf(q, ans[q.id])))), d.ask.map(a => h("li.ask", h("span", "Ask again"), h("b", a.q)))));
    }

    // ----- memory -----
    function memItems() {
      const fromAnswers = B.questions.filter(q => q.id in ans && (!q.when || q.when(ans))).map(q => ({ id: "a:" + q.id, label: `${q.short}: ${labelOf(q, ans[q.id], true)}`, sub: jr.how[q.id] === "athena" ? "chosen by Athena" : jr.how[q.id] === "assumed" ? "assumed, never confirmed" : jr.how[q.id] ? "your answer" : "example answer" }));
      return [{ group: "Your decisions", items: fromAnswers }, ...(N.memory || [])];
    }
    function renderMem() {
      const groups = memItems(), all = groups.flatMap(g => g.items);
      const kept = all.filter(i => !jr.forget[i.id]).length;
      memBody.replaceChildren(
        h("p.jr-memh", path === "close" ? "What the archive keeps. Switch off anything you'd rather I forget." : "What carries into the next session. Switch off anything you'd rather I forget."),
        ...groups.map(g => h("div.jr-mg", h("h6", g.group), g.items.map(i => {
          const on = !jr.forget[i.id];
          return h("div.jr-mi", { data: { on: String(on) } }, h("span", h("b", i.label), i.sub ? h("small", i.sub) : null),
            h("button.toggle", { type: "button", role: "switch", "aria-checked": String(on), "aria-label": (on ? "Forget " : "Keep ") + i.label, on: { click: () => { jr.forget[i.id] = on; renderMem(); signFor(); } } }));
        }))),
        h("div.jr-memf", h("b.num", `${kept} of ${all.length}`), " kept · ", h("span", `est. ${Math.round(kept * 1.6 + 4)} KB on this computer · nothing synced`)));
    }

    // ----- signature -----
    function signFor(reset) {
      const d = N.paths[path], all = memItems().flatMap(g => g.items), kept = all.filter(i => !jr.forget[i.id]).length;
      c.sign({ id: "next", ...(reset ? { signed: null } : {}), ...d.sign, fields: [...(d.sign.fields || []), ["Memories", `${kept} kept · ${all.length - kept} forgotten`]],
        onSign: () => { jr.path = path; jr.signedPath = true; if (path === "close") jr.closed = true; c.stepper(); viz.append(h("div.jr-stampv", d.stamp || "Done")); c.say(d.done || "Done."); } });
    }
    function choose(p) {
      if (p === path) return;
      path = p; jr.signedPath = false; if (jr.closed && p !== "close") jr.closed = false;
      renderCards(); viz.classList.remove("in"); void viz.offsetWidth; renderViz(); viz.classList.add("in"); renderMem(); signFor(true);
      c.say(N.paths[p].says || N.why?.[p] || "");
    }

    // ----- intro -----
    renderCards(); renderViz(); renderMem();
    c.playing(true);
    if (!c.fast) { jump.classList.add("on"); await c.sleep(1500); }
    jump.remove();
    if (!alive()) return;
    // She presents the outcome as a whole: the lens rests in the panel's header, beside its name, and a floating
    // reply stands under the panel, so the headline and the four facts she reads out stay in view.
    const outP = $("#p-jr-out", c.canvas), outH = $(":scope>.ph .ps:not([hidden])", outP) || $(":scope>.ph .pt", outP);
    reveal("out");
    if (outH?.offsetWidth) c.look(outH, null, { ms: 600, offset: [outH.offsetWidth / 2 + 22, 0], clear: outP }); else c.look($(".jr-big", outP), "Outcome", { ms: 600 });
    await c.say(N.say?.[0] || `${O.big}. ${O.sub}`);
    if (!alive()) return;
    await c.sleep(500);
    // The same for the path she suggests and for what she remembers: the lens sits on the card's corner and beside
    // the list, with no label over words that already say it, and the reply keeps clear of all three paths.
    const pc = $(".jr-path[aria-pressed=true]", c.canvas);
    reveal("path"); if (pc) c.look(pc, null, { ms: 700, offset: [2 - pc.offsetWidth / 2, 2 - pc.offsetHeight / 2], clear: $(".jr-paths", c.canvas) });
    await c.say(N.say?.[1] || `I suggest: ${N.paths[rec].label.toLowerCase()}. ${N.why?.[rec] || ""}`);
    if (!alive()) return;
    await c.sleep(500);
    const mg = $("#p-jr-mem .jr-mg", c.canvas);
    reveal("mem"); if (mg) c.look(mg, null, { ms: 700, offset: [-mg.offsetWidth / 2 - 9, 0] });
    await c.say(N.say?.[2] || "Here's what I'd remember. Switch off anything you'd rather I forget, then sign the path you choose.");
    if (!alive()) return;
    signFor();
    c.rest(); c.playing(false);
    c.prompts([
      { label: "Compare the three paths", run: () => c.say(PATHS.map(p => `${N.paths[p].label}: ${N.paths[p].sub.toLowerCase()}`).join(". ") + ".") },
      { label: "What exactly would you forget?", run: () => { const off = memItems().flatMap(g => g.items).filter(i => jr.forget[i.id]); return c.say(off.length ? `I'd forget ${off.map(i => i.label).join("; ")}. Everything else stays on this computer.` : "Nothing yet. Switch off any memory and I won't keep it."); } },
      ...(N.prompts || []),
      { label: "Back to the build-up", run: () => c.go("build") },
    ]);
  }

  return { build, next, glyph, filled, kind, archetype, G, LOCK, labelOf };
})();
