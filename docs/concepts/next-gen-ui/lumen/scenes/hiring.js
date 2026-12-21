"use strict";
// Lumen · Forma: who should we bring onsite? Evidence mapped to the role, never a score or a rank.
// Layers. L0: one figure and one line per panel. L1 (the panel's open button): the full component, with a column
// that explains it. L2: the record behind a dot, a note, a question or a wait, opened from L0 or L1.
// The criteria, their order and the evidence pairs come from the build-up answers (the suggestion if skipped).
(() => {
  const H = W.hiring, { h, $, $$ } = K;
  let blind = false, picked = [], sel = null, signed = false, pass = -1;
  let cols = H.criteria.map(k => k.id), must = 4, pairs = {}, blindStart = false;
  const KIND = { cv: "CV", pr: "Take-home PR", report: "Write-up", ci: "CI report", trace: "Trace", changelog: "Changelog", note: "Panel note", runbook: "Runbook" };
  const LEVEL = { direct: "Shown in work", stated: "Said in CV", missing: "Not covered yet", none: "Not read yet" };
  const LEVEL_LC = { direct: "shown in work", stated: "said in the CV", missing: "not covered yet", none: "not read yet" };
  const lc1 = t => t.charAt(0).toLowerCase() + t.slice(1);
  const days = n => n + (n === 1 ? " working day" : " working days");
  const dateOf = s => s.date.replace(/^(Take-home|Shared|Applied) · /, "");
  const day = d => H.fmtDay(d).replace(/^\w+ /, "");
  const NOUN = { pr: "pull request", report: "write-up", ci: "CI report", trace: "trace", changelog: "changelog", note: "note", runbook: "runbook", cv: "CV" };
  const EV = { pr: "work", ci: "work", trace: "work", report: "write", changelog: "write", runbook: "write", note: "notes", cv: "cv" };
  const EVL = { work: "work samples", write: "write-ups", notes: "panel notes", cv: "CV lines" };
  const crit = id => H.criteria.find(k => k.id === id);
  const first = a => a.name.split(" ")[0];
  // Blind review also covers Athena's own sentences: first names become the applicant's number.
  const anon = t => blind ? t.replace(/\b(Alex|Sam|Jo|Nico|Drew)\b/g, m => H.applicants.find(a => first(a) === m)?.blind || m) : t;

  // ---------- answers from the build-up ----------
  function readAnswers(c) {
    const spec = c.flow("hiring"), a = spec ? J.filled(spec.build, c.jr.answers) : {};
    const s = typeof IN_SORT !== "undefined" ? IN_SORT.parse(a.criteria) : { must: [], nice: [] };
    const known = new Set(H.criteria.map(k => k.id)), m = s.must.filter(x => known.has(x)), n = s.nice.filter(x => known.has(x));
    // The simulation has evidence for six criteria; an order that keeps fewer than three of them falls back to all six.
    if (m.length + n.length >= 3) { cols = [...m, ...n]; must = m.length; } else { cols = H.criteria.map(k => k.id); must = 4; }
    pairs = typeof IN_SORT !== "undefined" ? IN_SORT.parsePairs(a.evidence) : {};
    blindStart = a.notes === "blind";
  }
  const lens = () => ({ include: cols });

  // ---------- names, avatars, glyphs ----------
  const nameOf = a => (blind ? a.blind : a.name);
  const nm = (a, cls = "") => h("span.fm-nm" + cls, { data: { real: a.name, anon: a.blind } }, nameOf(a));
  const fn = a => h("span.fm-nm", { data: { real: first(a), anon: "No. " + a.blindInitials } }, blind ? "No. " + a.blindInitials : first(a));
  const av = a => h("span.fm-av", { style: { "--h": a.hue }, data: { real: a.initials, anon: a.blindInitials } }, blind ? a.blindInitials : a.initials);
  const iv = id => h("span.fm-av.fm-iv", { title: H.ivById[id].name }, H.ivById[id].initials);
  function glyph(level) {
    const g = { direct: '<circle r="6.5" class="fm-gd"/>', stated: '<circle r="6" class="fm-gs-r"/><path class="fm-gs-f" d="M0,-6 A6,6 0 0 0 0,6 Z"/>', missing: '<circle r="6" class="fm-gm"/>', none: '<circle r="1.6" class="fm-gn"/>' }[level];
    return `<svg viewBox="-9 -9 18 18" width="18" height="18" aria-hidden="true">${g}</svg>`;
  }
  function shortSrc(e) {
    if (!e.src) return "not covered";
    const s = e.src;
    if (s.kind === "pr") return s.title.split(" · ")[0];
    if (s.kind === "note") return "Note · " + H.ivById[s.by].name.split(" ")[0];
    return KIND[s.kind];
  }
  const counts = () => H.tally(lens());

  // ---------- records (L2), shared by every layer ----------
  // The document behind a dot: code with pinned notes, a page with the line marked, or what was searched.
  function docOf(aid, cid, { srcId, hl } = {}) {
    const e = H.cell(aid, cid), s = srcId ? H.sources[srcId] : e.src, line = hl ?? e.hl;
    if (!s) {
      const searched = Object.values(H.sources).filter(x => x.who === aid);
      const qs = (H.questions[aid] || []).filter(q => q.closes === cid);
      return h("div.fm-miss",
        h("div.fm-mt", h("span", { html: glyph("missing") }), "No evidence yet for ", h("b", crit(cid).label)),
        h("p", e.quote),
        h("div.fm-searched", h("small", "Searched"), searched.map(x => h("span.pill", KIND[x.kind] + (x.by ? " · " + H.ivById[x.by].name.split(" ")[0] : "")))),
        qs.length ? h("div.fm-closeq", h("small", "One question would close it"), h("p", "“" + qs[0].q + "”")) : null);
    }
    if (s.kind === "pr") {
      const pins = s.notes.map((n, i) => ({ ...n, i: i + 1 }));
      return h("div.fm-code",
        h("div.fm-lines", s.code.map(([m, t], i) => {
          const pin = pins.find(p => p.line === i);
          return h("div.fm-ln", { class: (m === "+" ? "add" : m === "-" ? "del" : "") + (i === line && !srcId ? " hl" : "") },
            h("span.fm-no", String(i + 1)), h("span.fm-m", m === " " ? "" : m), h("span.fm-t", t.replace(/\t/g, "  ")), pin ? h("span.fm-pin", { class: pin.level === "gap" ? "gap" : "" }, String(pin.i)) : null);
        })),
        h("ol.fm-anns", pins.map(p => h("li", { class: (p.level === "gap" ? "gap" : "") + (p.crit === cid ? " on" : "") }, h("span.fm-pin", { class: p.level === "gap" ? "gap" : "" }, String(p.i)),
          h("span", h("b", crit(p.crit).label + ". "), p.text)))));
    }
    const by = s.by ? H.ivById[s.by] : null;
    const flag = s.kind === "note" ? H.flags.find(f => f.a === s.who && f.by === s.by) : null;
    return h("div.fm-paper", { class: s.kind },
      by ? h("div.fm-byl", iv(by.id), h("span", h("b", by.name), " · " + by.role)) : null,
      s.lines.map((t, i) => h("p", { class: i === line ? "hl" : "" }, i === line ? h("mark", t) : t)),
      flag ? h("div.fm-flagnote", "⚑ ", anon(flag.why)) : null);
  }
  function sourceRec(aid, cid, opts = {}) {
    const a = H.byId[aid], e = H.cell(aid, cid), s = opts.srcId ? H.sources[opts.srcId] : e.src;
    return h("div.fm-rec",
      h("div.fm-srchead", h("span.fm-kind", s ? KIND[s.kind] : "Gap"), h("b", s ? s.title : crit(cid).label), h("span.fm-sd", s ? s.date : "")),
      h("div.fm-srcfor", nm(a), h("span", "· " + (opts.forLabel || crit(cid).label)), opts.srcId ? null : h("span.fm-lv", { class: e.level }, h("span", { html: glyph(e.level) }), LEVEL[e.level])),
      docOf(aid, cid, opts),
      h("p.from", s ? `${KIND[s.kind]} from ${nameOf(a)}'s file · a read-only copy on this computer` : "Nothing found in the files I may read"));
  }
  const notesOf = aid => H.panelNotes.filter(n => n.a === aid);
  function noteRec(n) {
    const a = H.byId[n.a], by = H.ivById[n.by], f = n.flag ? H.flags.find(x => x.id === n.flag) : null, s = n.src ? H.sources[n.src] : null;
    const other = f ? notesOf(n.a).find(x => x.id !== n.id && x.kind === "example" && x.src) : null;
    return h("div.fm-rec",
      h("div.fm-srcfor", nm(a), h("span", "· panel note, " + n.date)),
      h("div.fm-paper.note", h("div.fm-byl", iv(by.id), h("span", h("b", by.name), " · " + by.role)), (s ? s.lines : [n.text]).map(t => h("p", t)), f ? h("div.fm-flagnote", "⚑ ", anon(f.why)) : null),
      f ? h("div.fm-sug", h("h5", "A neutral question for the debrief"), h("p", f.suggest)) : null,
      other ? h("div", h("h5", "Same interview, another note"), h("div.fm-paper.note.small", h("div.fm-byl", iv(other.by), h("span", h("b", H.ivById[other.by].name))), h("p", other.text))) : null,
      h("p.from", "From the panel's notes · I never change a note or turn it into a number"));
  }
  function gapRec(g) {
    const a = H.byId[g.aid], e = H.cell(g.aid, g.cid);
    return h("div.fm-rec",
      h("div.fm-srcfor", nm(a), h("span", "· " + crit(g.cid).label), h("span.fm-lv", { class: e.level }, h("span", { html: glyph(e.level) }), LEVEL[e.level])),
      h("p.lead", "“" + g.q + "”"),
      h("h5", "Why this question"),
      h("p", g.kind === "gap" ? `Nothing in ${nameOf(a)}'s CV, samples or notes covers ${crit(g.cid).label.toLowerCase()} yet.` : g.kind === "claim" ? `Only the CV says it: “${e.quote}”` : `The work shows it, with a limit: ${e.quote}`),
      h("h5", "What I searched"),
      h("div.fm-searched", Object.values(H.sources).filter(x => x.who === g.aid).map(x => h("span.pill", KIND[x.kind] + (x.by ? " · " + H.ivById[x.by].name.split(" ")[0] : "")))),
      h("p.from", "Written by Athena from what is missing · no score behind it"));
  }
  function waitRec(a) {
    const src = Object.values(H.sources).filter(s => s.who === a.id);
    const cv = src.find(s => s.kind === "cv"), work = src.filter(s => /Take-home|Shared/.test(s.date || "")), notes = notesOf(a.id);
    const ev = [
      cv ? [cv.date.replace("Applied ", ""), "Applied"] : null,
      ...work.map(s => [s.date.replace(/^(Take-home|Shared) · /, ""), KIND[s.kind] + " · " + s.title.split(" · ").slice(-1)[0]]),
      notes.length ? [notes[0].date.split(" ").slice(1).join(" "), `Interviews · ${notes.length} panel notes`] : null,
      [day(a.waitSince), "Waiting on you since: " + lc1(a.waitEvent)],
      [day(a.promiseDue), a.overdueBy ? `Promise passed ${a.overdueBy} working days ago` : "Your 5-day promise is due", a.overdueBy ? "bad" : ""],
      a.deadline ? [a.deadline.date.replace(/^\w+ /, ""), a.deadline.label + " ends", "warn"] : null,
    ].filter(Boolean);
    return h("div.fm-rec",
      h("div.fm-srcfor", nm(a), h("span", `· waiting ${days(a.lastContact)}`)),
      h("ol.fm-tl", ev.map(([d, t, cls]) => h("li", { class: cls || "" }, h("small", d), h("span", t)))),
      h("p", a.overdueBy ? `A short reply today keeps the promise from slipping further. I can draft it in your voice; it waits for your signature.` : a.deadline ? "An onsite before the deadline gives them a real choice. Thursday 14:00 is free on Priya's and Ana's calendars." : "Nothing is late. I'll tell you before the promise is due."),
      h("p.from", "Stage dates from the pipeline · applicants' mail is never read"));
  }

  // ---------- evidence map ----------
  function map(c) {
    const body = c.body("map"), n = cols.length;
    const mx = h("div.fm-mx", { style: { "--n": n } },
      h("span"), h("span"), h("div.fm-band", { style: { gridColumn: `3 / span ${must}` } }, "Must have, in your order"),
      must < n ? h("div.fm-band.nice", { style: { gridColumn: `${3 + must} / span ${n - must}` } }, "Nice to have") : null,
      h("div.fm-mh.fm-inv-h", "Invite"), h("div.fm-mh"),
      ...cols.map((id, i) => {
        const k = crit(id);
        return h("div.fm-mh.fm-crit", { data: { c: id, b: i < must ? "must" : "nice" }, title: k.label + ": " + k.ask },
          h("span.fm-cl", i < must ? h("i.fm-o", String(i + 1)) : null, k.head || k.label), h("small.fm-cnt.num", { data: { c: id } }, ""));
      }));
    for (const a of H.applicants) {
      const inv = h("button.fm-inv", { type: "button", role: "checkbox", "aria-checked": "false", "aria-label": "Invite " + a.name, data: { a: a.id } });
      inv.addEventListener("click", () => toggleInvite(c, a.id));
      const who = h("button.fm-who", { type: "button", data: { a: a.id, ref: a.name }, title: `${a.name} · ${a.focus} · ${a.stack}`, on: { click: () => c.drill(nameOf(a), personRec(c, a), { from: who }) } },
        av(a), h("span.fm-wt", nm(a), h("small", a.focus + " · " + a.stack)));
      mx.append(inv, who);
      for (const id of cols) {
        const k = crit(id);
        const cell = h("button.fm-cell", { type: "button", data: { a: a.id, c: id, l: "none", ref: a.name + " · " + k.label }, "aria-label": a.name + ", " + k.label },
          h("span.fm-g", { html: glyph("none") }), h("span.fm-sl", ""));
        cell.addEventListener("click", () => openCell(c, a.id, id, cell));
        cell.addEventListener("mouseenter", () => { if (pass >= 2) cell.title = `${k.label}: ${H.evidence[a.id][id].quote}`; });
        mx.append(cell);
      }
    }
    body.append(h("div.fm-mxwrap", mx, h("i.fm-sweep")),
      h("div.fm-mfoot",
        h("span.fm-lg", h("span", { html: glyph("direct") }), "Shown in work"),
        h("span.fm-lg", h("span", { html: glyph("stated") }), "Said in CV"),
        h("span.fm-lg", h("span", { html: glyph("missing") }), "Not covered yet"),
        h("span.fm-sp"),
        h("span.fm-decide", "You pick who comes onsite")));
  }
  // A dot opens its source: beside the map at L0, as a record (L2) when the map is open.
  function openCell(c, aid, cid, el) {
    if (c.focused === c.panel("map")) { selectCell(c, aid, cid); c.drill(`${nameOf(H.byId[aid])} · ${crit(cid).label}`, sourceRec(aid, cid)); return; }
    showSource(c, aid, cid); c.clearThreads(); c.thread(el, $(".fm-q0", c.panel("source")) || c.panel("source"), { to: "l" });
  }
  function personRec(c, a) {
    return h("div.fm-rec",
      h("p.lead", `${a.focus} · ${a.stack}. ${a.stage}, last contact ${a.lastContact} working days ago.`),
      h("h5", "Criteria, in your order"),
      h("div.rows", cols.map(id => {
        const e = H.cell(a.id, id);
        return h("button.row", { type: "button", on: { click: () => c.drill(`${nameOf(a)} · ${crit(id).label}`, sourceRec(a.id, id)) } },
          h("span", h("b", crit(id).label), h("small", h("span.fm-ig", { html: glyph(e.level) }), `${LEVEL[e.level]} · ${shortSrc(e)}`)));
      })),
      h("p.from", "No total, no rank: each criterion stands on its own source"));
  }
  function paintPass(c, p, { animate = true } = {}) {
    pass = p;
    const panel = c.panel("map"); if (!panel) return;
    const instant = c.fast || !animate;
    if (!instant) {
      const sw = $(".fm-sweep", panel), cells = $$('.fm-cell[data-a="alex"]', panel);
      const x0 = cells[0].offsetLeft - 20, x1 = cells[cells.length - 1].offsetLeft + cells[cells.length - 1].offsetWidth + 10;
      sw.style.opacity = 1;
      sw.animate([{ transform: `translateX(${x0}px)` }, { transform: `translateX(${x1}px)` }], { duration: 1100, easing: "cubic-bezier(.45,0,.3,1)" }).finished.then(() => { sw.style.opacity = 0; }).catch(() => {});
    }
    for (const a of H.applicants) cols.forEach((cid, ci) => {
      const el = $(`.fm-cell[data-a="${a.id}"][data-c="${cid}"]`, panel);
      const lv = H.levelAt(a.id, cid, p);
      const apply = () => {
        if (!el || p !== pass || el.dataset.l === lv) return;
        el.dataset.l = lv;
        $(".fm-g", el).innerHTML = glyph(lv);
        $(".fm-sl", el).textContent = lv === "none" ? "" : lv === "stated" && H.KIND_PASS[H.cell(a.id, cid).src?.kind] > p ? "CV claim" : shortSrc(H.cell(a.id, cid));
        el.classList.remove("fm-bump"); void el.offsetWidth; el.classList.add("fm-bump");
      };
      instant ? apply() : c.later(apply, 120 + ci * 150 + (a.hue % 7) * 12);
    });
    const count = () => p === pass && cols.forEach(id => {
      const n = H.applicants.filter(a => H.levelAt(a.id, id, p) === "direct").length, el = $(`.fm-cnt[data-c="${id}"]`, panel);
      if (el) el.textContent = p >= 1 ? n + " shown" : "";
    });
    instant ? count() : c.later(count, 1100);
  }
  function selectCell(c, aid, cid) {
    $$(".fm-cell.sel", c.panel("map")).forEach(e => e.classList.remove("sel"));
    $(`.fm-cell[data-a="${aid}"][data-c="${cid}"]`, c.panel("map"))?.classList.add("sel");
  }
  function moreMap(c) {
    const t = counts();
    return h("div.fm-more",
      h("p.lead", "No totals, no ranks: every dot has its source."),
      h("div.stats", [["Shown in work", t.shown], ["Said in CV", t.said], ["Not covered", t.missing]].map(([k, v]) => h("div.stat", h("small", k), h("b.num", String(v))))),
      h("div", h("h5", "Your criteria, in order"),
        h("div.rows", cols.map((id, i) => {
          const k = crit(id), shown = H.applicants.filter(a => H.evidence[a.id][id].level === "direct").length;
          return h("button.row", { type: "button", on: { click: () => c.drill(k.label, critRec(c, id)) } },
            h("span", h("b", (i < must ? `${i + 1} · ` : "Nice · ") + k.label), h("small", `${shown} of 5 shown in work · counts: ${(pairs[id] || []).map(x => EVL[x]).join(", ") || "as suggested"}`)));
        }))));
  }
  function critRec(c, id) {
    const k = crit(id);
    return h("div.fm-rec",
      h("p.lead", k.ask),
      h("p", `What counts as shown here: ${(pairs[id] || []).map(x => EVL[x]).join(", ") || "work samples"}. Everything else shows as context.`),
      h("div.rows", H.applicants.map(a => {
        const e = H.cell(a.id, id);
        return h("button.row", { type: "button", on: { click: () => c.drill(`${nameOf(a)} · ${k.label}`, sourceRec(a.id, id)) } },
          h("span", h("b", nm(a)), h("small", h("span.fm-ig", { html: glyph(e.level) }), e.quote)));
      })));
  }

  // ---------- source ----------
  function source(c) {
    c.body("source").append(h("div.fm-srcv"));
  }
  function showSource(c, aid, cid, { srcId, hl, forLabel } = {}) {
    const box = $(".fm-srcv", c.panel("source")); if (!box) return;
    sel = { aid, cid, srcId, hl, forLabel };
    if (srcId) $$(".fm-cell.sel", c.panel("map")).forEach(e => e.classList.remove("sel")); else selectCell(c, aid, cid);
    const a = H.byId[aid], e = H.cell(aid, cid), s = srcId ? H.sources[srcId] : e.src;
    const quote = srcId ? s.lines[hl ?? 0] : e.quote;
    const also = s && !srcId ? cols.filter(id => id !== cid && H.cell(aid, id).src === s && H.cell(aid, id).level === "direct") : [];
    const q0 = h("div.fm-q0",
      h("div.fm-qh", h("span.fm-kind", s ? KIND[s.kind] : "Gap"), h("span.fm-qt", s ? s.title : "Nothing covers it yet")),
      h("blockquote.fm-quote", { class: s ? "" : "gap" }, s ? "“" + quote + "”" : quote),
      h("div.fm-qf", nm(a), h("span", "· " + (forLabel || crit(cid).label)), srcId ? null : h("span.fm-lv", { class: e.level }, h("span", { html: glyph(e.level) }), LEVEL[e.level])),
      also.length ? h("p.fm-also", "The same " + NOUN[s.kind] + " also shows ", h("b", also.map(id => crit(id).label).join(", ")), ".") : null,
      h("button.fm-open", { type: "button", on: { click: () => c.focus("source") } }, s ? "Open the " + NOUN[s.kind] + " ›" : "What I searched ›"));
    box.replaceChildren(q0, h("div.fm-doc", sourceRec(aid, cid, { srcId, hl, forLabel })));
    box.classList.remove("fm-swap"); void box.offsetWidth; box.classList.add("fm-swap");
  }
  function moreSource(c) {
    if (!sel) return h("p", "Click a dot on the evidence map.");
    const a = H.byId[sel.aid], files = Object.entries(H.sources).filter(([, s]) => s.who === a.id);
    return h("div.fm-more",
      h("p.lead", `Everything I may read for ${nameOf(a)}, read-only. A highlighted line is the one behind the dot.`),
      h("div", h("h5", "Files"), h("div.rows", files.map(([id, s]) => h("button.row", { type: "button", on: { click: () => c.drill(s.title, sourceRec(a.id, sel.cid, { srcId: id, hl: -1, forLabel: "the whole file" })) } },
        h("span", h("b", s.title), h("small", `${KIND[s.kind]} · ${dateOf(s)}`)))))),
      h("div", h("h5", "Where it counts"), h("ul.dots", cols.map(id => { const e = H.cell(a.id, id), from = e.src && e.src.kind !== "cv" ? " · " + shortSrc(e) : ""; return h("li", h("b", crit(id).label), ": ", LEVEL_LC[e.level], from); }))));
  }
  function scrollHl(c) {
    const lines = $(".fm-doc .fm-lines", c.panel("source")), hl = lines && $(".fm-ln.hl", lines);
    if (hl) lines.scrollTop = Math.max(0, hl.offsetTop - lines.clientHeight / 2);
  }

  // ---------- panel notes ----------
  function notes(c) {
    const body = c.body("notes"), imp = H.panelNotes.filter(n => n.kind === "impression"), f = H.flags[0];
    const strip = h("div.fm-strip", H.applicants.map(a => h("div.fm-sg", { data: { a: a.id } },
      h("div.fm-sq", notesOf(a.id).map(n => {
        const b = h("button.fm-nq", { type: "button", data: { k: n.kind, id: n.id }, title: `${H.ivById[n.by].name}: ${n.text}`, "aria-label": `${H.ivById[n.by].name} on ${a.name}: ${n.kind}` });
        b.addEventListener("click", () => c.drill(`${H.ivById[n.by].name.split(" ")[0]} on ${nameOf(a)}`, noteRec(n), { from: b }));
        return b;
      })), fn(a))));
    const tom = H.panelNotes.find(n => n.flag === f.id);
    body.append(h("div.fm-n0",
      h("div.fm-fig", h("b.num", String(imp.length)), h("span", "of ", H.panelNotes.length, " notes describe an impression, not evidence")),
      strip,
      h("button.fm-nline", { type: "button", on: { click: e => c.drill(`Tom on ${nameOf(H.byId[f.a])}`, noteRec(tom), { from: e.currentTarget }) } },
        h("span.fm-fi", "⚑"), h("span", h("b", "Tom on ", fn(H.byId[f.a])), ": “Seemed junior.” Ask which answer led to it."))),
      h("div.fm-n1", H.applicants.map(a => h("div.fm-ng",
        h("div.fm-ngh", av(a), nm(a)),
        notesOf(a.id).map(n => h("button.fm-nr", { type: "button", data: { k: n.kind }, on: { click: () => c.drill(`${H.ivById[n.by].name.split(" ")[0]} on ${nameOf(a)}`, noteRec(n)) } },
          h("small", H.ivById[n.by].name, n.kind === "impression" ? h("em", "Impression") : null), h("span", n.text)))))));
  }
  function moreNotes(c) {
    return h("div.fm-more",
      h("p.lead", "I flag a note when it says how someone seemed instead of what they said or did. Notes stay exactly as written."),
      h("div", h("h5", "Flagged · " + H.flags.length), h("div.rows", H.flags.map(f => {
        const n = H.panelNotes.find(x => x.flag === f.id), a = H.byId[f.a];
        return h("button.row", { type: "button", on: { click: () => c.drill(`${H.ivById[f.by].name.split(" ")[0]} on ${nameOf(a)}`, noteRec(n)) } },
          h("span", h("b", H.ivById[f.by].name, " on ", nm(a)), h("small", "“" + f.quote + "”")));
      }))),
      h("div", h("h5", "What happens to a flag"), h("ul.dots", h("li", "It becomes a neutral question at the debrief."), h("li", "The interviewer can add the answer behind it, or keep the note."), h("li", "No note is ever turned into a score."))));
  }

  // ---------- questions that close gaps ----------
  // One question per person: the open criterion that comes first in your order.
  function firstGap(aid) {
    const all = H.questionsFor(lens()).filter(g => g.aid === aid);
    return all.sort((x, y) => cols.indexOf(x.cid) - cols.indexOf(y.cid))[0] || null;
  }
  function gaps(c) {
    const body = c.body("gaps");
    body.append(h("div.fm-g0", H.applicants.map(a => {
      const g = firstGap(a.id);
      const row = h("button.fm-gq", { type: "button", data: { a: a.id, ref: "Question for " + a.name }, title: g ? g.q : "", on: { click: () => g && c.drill(`For ${nameOf(a)}`, gapRec(g), { from: row }) } },
        av(a), fn(a), h("i", "→"), g ? h("span.fm-gc", { data: { k: g.kind } }, crit(g.cid).label) : h("span.muted", "nothing open"));
      row.addEventListener("mouseenter", () => { if (!g || c.focused) return; c.clearThreads(); const cell = $(`.fm-cell[data-a="${a.id}"][data-c="${g.cid}"]`, c.panel("map")); if (cell) c.thread(row, cell, { from: "t", to: "b" }); });
      row.addEventListener("mouseleave", () => { if (!c.focused) c.clearThreads(); });
      return row;
    })), h("p.fm-gline", "One question each, from the first open criterion in your order."),
    h("ol.fm-g1", H.questionsFor(lens()).sort((x, y) => H.applicants.indexOf(H.byId[x.aid]) - H.applicants.indexOf(H.byId[y.aid]) || cols.indexOf(x.cid) - cols.indexOf(y.cid)).map(g => {
      const a = H.byId[g.aid];
      return h("li", h("button.fm-g1r", { type: "button", on: { click: () => c.drill(`For ${nameOf(a)}`, gapRec(g)) } },
        av(a), h("span", h("b", g.q), h("small", nm(a), ` · closes ${crit(g.cid).label} · `, { gap: "nothing yet", claim: "CV only", limit: "the work shows a limit" }[g.kind])))); })));
  }
  function moreGaps(c) {
    const t = counts(), qs = H.questionsFor(lens());
    return h("div.fm-more",
      h("p.lead", "Each question closes one open dot. I wrote them from what is missing, never from a score."),
      h("div.stats", h("div.stat", h("small", "Not covered"), h("b.num", String(t.missing))), h("div.stat", h("small", "Said in CV only"), h("b.num", String(t.said))), h("div.stat", h("small", "Questions"), h("b.num", String(qs.length)))),
      h("div", h("h5", "Where they're asked"), h("ul.dots", h("li", "In the onsite's system design conversation, by whoever runs it."), h("li", "The answers go back into the map as panel notes, with their source."))));
  }

  // ---------- who is waiting ----------
  function wait(c) {
    const body = c.body("wait"), max = 10, promise = H.role.promiseDays;
    const rows = H.applicants.map(a => {
      const over = a.lastContact > promise;
      const row = h("button.fm-hr", { type: "button", data: { a: a.id, ref: a.name + " · waiting" }, title: `${a.name} · ${a.waitEvent} · ${a.lastContact} working days`, on: { click: () => c.drill(`${nameOf(a)} · waiting`, waitRec(a), { from: row }) } },
        fn(a), h("span.fm-hb", h("i.fm-fill", { class: over ? "over" : "", style: { width: (a.lastContact / max) * 100 + "%" } }), a.deadline ? h("i.fm-dl", { title: a.deadline.label + " ends " + a.deadline.date, style: { left: ((a.lastContact + a.deadline.days) / max) * 100 + "%" } }) : null),
        h("span.fm-hd.num", { class: over ? "bad" : "" }, a.lastContact + " d"));
      return row;
    });
    const jo = H.applicants.find(a => a.overdueBy), nico = H.applicants.find(a => a.deadline);
    body.append(h("div.fm-w0",
      h("div.fm-wl", h("span"), h("span.fm-pt", { style: { "--pp": (promise / max) * 100 + "%" } }, h("span.fm-pl", "your " + promise + "-day promise")), h("span")),
      h("div.fm-hrs", { style: { "--pf": promise / max } }, rows, h("i.fm-pline")),
      h("p.fm-wline", h("b", fn(jo)), ` waited ${jo.lastContact} days. `, h("b", fn(nico)), "’s offer ends Fri 26 Feb.")),
      h("div.fm-w1", h("div.fm-wth", h("span", "Person"), h("span", "Waiting since"), h("span", "Promise due"), h("span", "Deadline")),
        H.applicants.map(a => h("button.fm-wr", { type: "button", on: { click: () => c.drill(`${nameOf(a)} · waiting`, waitRec(a)) } },
          h("span", nm(a)), h("span", H.fmtDay(a.waitSince) + " · " + lc1(a.waitEvent)), h("span", { class: a.overdueBy ? "bad" : "" }, H.fmtDay(a.promiseDue) + (a.overdueBy ? ` · ${a.overdueBy} d late` : "")), h("span", { class: a.deadline ? "warn" : "muted" }, a.deadline ? a.deadline.label + " · " + a.deadline.date : "—")))));
  }
  function moreWait(c) {
    const late = H.applicants.filter(a => a.overdueBy), dl = H.applicants.filter(a => a.deadline), long = Math.max(...H.applicants.map(a => a.lastContact));
    return h("div.fm-more",
      h("p.lead", `Your careers page promises a reply within ${H.role.promiseDays} working days. I count from the last step each person is waiting on.`),
      h("div.stats", h("div.stat", h("small", "Past the promise"), h("b.num", String(late.length))), h("div.stat", h("small", "Deadline this week"), h("b.num", String(dl.length))), h("div.stat", h("small", "Longest wait"), h("b.num", long + " d"))),
      h("div", h("h5", "What I can do, with your signature"), h("ul.dots",
        late.map(a => h("li", `Draft a short reply to ${nameOf(a)} in your voice, saying when they will hear from you.`)),
        dl.map(a => h("li", `Hold Thursday 14:00 for ${nameOf(a)}: Priya's and Ana's calendars are free.`)))),
      h("p.from", "Stage dates from the pipeline · applicants' mail is never read · simulated"));
  }

  // ---------- blind review ----------
  async function setBlind(c, on) {
    blind = on;
    c.frame.classList.toggle("hiring-blind", on);
    const chip = $(".fm-blindchip", c.frame);
    if (chip) { chip.setAttribute("aria-pressed", String(on)); $(".toggle", chip)?.setAttribute("aria-checked", String(on)); }
    $$(".fm-av:not(.fm-iv)", c.frame).forEach(e => { e.textContent = on ? e.dataset.anon : e.dataset.real; });
    await Promise.all($$(".fm-nm", c.frame).map(e => K.scramble(e, on ? e.dataset.anon : e.dataset.real, c.fast ? 0 : 650)));
    if (picked.length) refreshInvite(c);
  }

  // ---------- invitations ----------
  function toggleInvite(c, aid) {
    if (signed) { c.toast("These invitations are signed. Replay the scene to start over."); return; }
    picked = picked.includes(aid) ? picked.filter(x => x !== aid) : [...picked, aid];
    $$(".fm-inv", c.panel("map")).forEach(b => b.setAttribute("aria-checked", String(picked.includes(b.dataset.a))));
    $$(".fm-who", c.panel("map")).forEach(w => w.classList.toggle("picked", picked.includes(w.dataset.a)));
    refreshInvite(c);
  }
  function refreshInvite(c) {
    const inv = H.invite(picked, { blind }), n = inv.ids.length;
    if (!n) { c.unsign("invites"); return; }
    const head = inv.drafts[0];
    c.sign({ id: "invites", title: `Onsite invitations · ${n} ${n === 1 ? "person" : "people"}`, meta: "Mail · drafted in your voice",
      fields: [["From", "Kai · hiring inbox (simulated)"], ["To", inv.drafts.map(d => d.name).join(", ")], ["Panel", "Priya Nair, Ana Costa"], ["Format", "About 3 hours, onsite"]],
      body: head.body,
      extra: n > 1 ? () => h("div.fm-drafts", h("small", { style: { color: "#8d8576" } }, "The text above goes to " + head.name + ". Each person gets their own draft:"),
        inv.drafts.slice(1).map(d => h("details.fm-dr", h("summary", d.name), h("pre", d.body)))) : null,
      checks: inv.checks,
      action: `Hold to sign and send ${n}`, after: "Queued in your outbox on this computer. Simulated: nothing was sent.",
      onSign: () => { signed = true; $$(".fm-inv", c.panel("map")).forEach(b => b.classList.add("locked")); } });
  }

  // ---------- scene ----------
  L.scene({
    id: "hiring", name: "Forma", role: "Hiring partner", accent: ["#ff8fb1", "#ffc58f", "#5a1530"],
    glyph: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.5a3 3 0 0 1 0 5.5M18 14.5c1.8.9 3 2.8 3 5"/>',
    kicker: ["Forma", "Backend Engineer", "Wed 24 Feb", "5 applicants past the screen"],
    question: "Who should we bring <em>onsite</em>?",
    sources: H.sourcesList,
    model: [2],
    panels: [
      { id: "map", title: "Evidence map", sub: "Your criteria, in order", more: c => moreMap(c), wait: "Reading applications…", component: "evidence.matrix@3", binding: "applicants × sorted criteria → level, quote, source", source: "CVs · take-homes · reports · notes", origin: "saved" },
      { id: "source", title: "Source", sub: "The words behind a dot", more: c => moreSource(c), wait: "Opening sources…", component: "source.viewer@4", binding: "evidence[cell].source → quote, document", source: "Applicant files", origin: "saved" },
      { id: "notes", title: "Panel notes", sub: "12 notes", more: c => moreNotes(c), wait: "Reading panel notes…", component: "notes.flags@1", binding: "panelNotes × interviewers → impressions", source: "12 panel notes", origin: "new" },
      { id: "gaps", title: "Questions", sub: "Close the gaps", more: c => moreGaps(c), wait: "Writing questions…", component: "gaps.questions@2", binding: "evidence.missing|stated × order → questions", source: "Composed by Athena", origin: "new" },
      { id: "wait", title: "Waiting", sub: "On your reply", more: c => moreWait(c), wait: "Checking the pipeline…", component: "pipeline.waiting@3", binding: "ats.lastContact, deadlines, promise", source: "Pipeline", origin: "saved" },
    ],
    tools: c => [
      h("span.pill.accent.fm-noscore", "No scores, no ranking"),
      (() => { const b = h("button.chip.fm-blindchip", { type: "button", "aria-pressed": "false", title: "Hide names and initials while you review evidence" }, h("span.toggle", { "aria-checked": "false", style: { width: "28px", height: "16px" } }), "Blind review"); b.addEventListener("click", () => setBlind(c, !blind)); return b; })(),
    ],
    build(c) {
      blind = false; picked = []; sel = null; signed = false; pass = -1;
      c.frame.classList.remove("hiring-blind");
      readAnswers(c);
      map(c); source(c); notes(c); gaps(c); wait(c);
      if (blindStart) setBlind(c, true);
    },
    script: [
      { source: "cv", reveal: "map", look: "#p-map", label: "Reading 5 CVs", say: () => `Reading five applications against your ${cols.length} criteria, in your order. A line in a CV counts as said, not shown.`, do: c => paintPass(c, 0), wait: 900 },
      { source: "work", reveal: "source", look: c => $(`.fm-cell[data-a="alex"][data-c="${cols.includes("data") ? "data" : cols[0]}"]`, c.panel("map")), label: "5 take-homes · 3 reports", say: "Now the work samples. What I can inspect myself counts as shown.",
        do: async c => { paintPass(c, 1); await c.sleep(c.fast ? 0 : 1300); const cid = cols.includes("data") ? "data" : cols[0]; showSource(c, "alex", cid); c.thread($(`.fm-cell[data-a="alex"][data-c="${cid}"]`, c.panel("map")), $(".fm-q0", c.panel("source")), { to: "l" }); }, wait: 1200 },
      { source: "notes", look: "#p-map", label: "12 panel notes", say: () => `Panel notes with specific examples count too. ${counts().missing} dots stay open: nobody has covered them yet.`, do: c => paintPass(c, 2), wait: 1000 },
      { reveal: "notes", look: c => $('.fm-nq[data-k="impression"]', c.panel("notes")), label: "Impression, not evidence", say: "Two of twelve notes describe how someone seemed. Tom's note on Sam says “seemed junior”; Priya's, from the same day, cites two answers.",
        do: c => { c.later(() => c.thread($('.fm-sg[data-a="sam"]', c.panel("notes")), $('.fm-who[data-a="sam"]', c.panel("map")), { from: "t", to: "b" }), c.fast ? 0 : 500); }, wait: 1400 },
      { reveal: "gaps", look: "#p-gaps", label: "One question each", say: "Each open dot could close with one question at the onsite. Your order decides which one comes first.", wait: 700 },
      { source: "ats", reveal: "wait", look: c => $('.fm-hr[data-a="jo"] .fm-hb', c.panel("wait")), label: "9 days · you promised 5", say: "Jo has waited nine days for us, against your five-day promise. Nico has another offer until Friday.", wait: 900 },
      { source: "cal", look: c => $(".fm-inv", c.panel("map")), label: "Your call", say: "I won’t rank anyone. Tick Invite next to the people you want to meet, and I’ll draft the invitations.", do: c => $(".fm-mx", c.panel("map")).classList.add("fm-ask-inv"), wait: 400 },
    ],
    done(c) {
      const t = counts();
      c.say(`The map is ready: ${t.shown} dots shown in work, ${t.said} said in a CV, ${t.missing} not covered. Open any panel for more. Who comes onsite is your decision.`);
      if (!sel) showSource(c, "alex", cols.includes("data") ? "data" : cols[0]);
    },
    onFocus(id, on, c) { if (id === "source" && on) requestAnimationFrame(() => scrollHl(c)); },
    prompts: [
      { label: "Turn on blind review", match: /blind|anonym|hide name|names/i, async run(c, q) {
        c.say(blind ? "Showing names again." : "Hiding names and initials. Evidence, notes and questions stay exactly as they are.", { you: q });
        await c.look($(".fm-who", c.panel("map")), blind ? "Names back" : "Names hidden");
        await setBlind(c, !blind);
        c.rest();
      } },
      { label: "Why is Tom’s note flagged?", match: /tom|flag|junior|impression|bias/i, async run(c, q) {
        c.say(anon("Because it describes Sam, not something Sam said or did. Here's the note, with Priya's from the same interview."), { you: q });
        const f = H.flags[0], n = H.panelNotes.find(x => x.flag === f.id);
        await c.look($('.fm-nq[data-k="impression"]', c.panel("notes")), anon("Tom on Sam"));
        c.drill(`Tom on ${nameOf(H.byId[f.a])}`, noteRec(n), { from: c.panel("notes") });
        await c.sleep(600);
        await c.say("Priya cites two specific answers; Tom's note cites none. I'd ask Tom which answer led to his view before the debrief. I haven't changed anyone's note.");
        c.rest();
      } },
      { label: "Show Sam’s evidence", match: /sam/i, async run(c, q) {
        c.say(anon("Walking through Sam's row, criterion by criterion, in your order."), { you: q });
        $$(".fm-cell", c.panel("map")).forEach(e => e.classList.toggle("dim", e.dataset.a !== "sam"));
        for (const id of cols) {
          const el = $(`.fm-cell[data-a="sam"][data-c="${id}"]`, c.panel("map"));
          await c.look(el, crit(id).label + " · " + LEVEL[H.evidence.sam[id].level]);
          showSource(c, "sam", id);
          await c.sleep(650);
        }
        const n = H.counts("sam");
        await c.say(`${n.direct} criteria shown in work, ${n.stated} only claimed, ${n.missing} not covered. The open question: how a disagreement got resolved.`);
        $$(".fm-cell.dim", c.panel("map")).forEach(e => e.classList.remove("dim"));
        c.rest();
      } },
      { label: "Compare Alex and Jo on testing", match: /compare|testing|tests|alex|jo\b/i, async run(c, q) {
        c.say("Both show testing in their own work, in different ways.", { you: q });
        $$(".fm-cell", c.panel("map")).forEach(e => e.classList.toggle("dim", e.dataset.c !== "test" || !["alex", "jo"].includes(e.dataset.a)));
        const a = $('.fm-cell[data-a="alex"][data-c="test"]', c.panel("map")), j = $('.fm-cell[data-a="jo"][data-c="test"]', c.panel("map"));
        if (a && j) {
          await c.look(a, anon("Alex · contract tests")); showSource(c, "alex", "test"); c.thread(a, $(".fm-q0", c.panel("source")), { to: "l" });
          await c.sleep(2000);
          await c.look(j, anon("Jo · compatibility matrix")); showSource(c, "jo", "test"); c.clearThreads(); c.thread(j, $(".fm-q0", c.panel("source")), { to: "l" });
        }
        await c.say(anon("Alex tests both API versions but not two retries at once. Jo runs 20 jobs across Python versions. Different strengths; I haven't weighed them for you."));
        $$(".fm-cell.dim", c.panel("map")).forEach(e => e.classList.remove("dim"));
        c.rest();
      } },
    ],
    onAsk(text, refs, c, q) {
      const r = refs[0]; if (!r) return false;
      const cell = r.closest?.(".fm-cell"), who = r.closest?.("[data-a]");
      if (cell) {
        const a = H.byId[cell.dataset.a], k = crit(cell.dataset.c), e = H.cell(a.id, k.id);
        showSource(c, a.id, k.id);
        c.say(`${nameOf(a)} · ${k.label}: ${LEVEL_LC[e.level]}. ${e.quote}`, { you: q });
        return true;
      }
      if (who) {
        const a = H.byId[who.dataset.a], n = H.counts(a.id), g = firstGap(a.id);
        c.say(`${nameOf(a)}: ${n.direct} criteria shown in work, ${n.stated} said in the CV, ${n.missing} not covered.${g ? ` The question I'd ask first: “${g.q}”` : ""}`, { you: q });
        return true;
      }
      return false;
    },
    onSigned(it, c) { if (it.id === "invites") c.toast("Signed. The invitations wait in your outbox on this computer. Simulated."); },
    leave(c) { c.frame.classList.remove("hiring-blind"); },
  });
})();
