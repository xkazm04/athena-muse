// One sentence becomes a map, as in the app: the sentence stands between two lines, every answer grows a branch, and below stands Athena on
// her line, beside what she asks next. What one may say hangs from the line; an answer runs up the line and opens into its branch.
//   const t = TALK(host, { again: true })     t.set(example, { names, start })      t.ways(main) gives the wire its way through the map
(function () {
  'use strict';
  const { el, svg, string, run, inside, calm, wait, phone, margin } = LINE;
  const TONES = ['#f3a9ae', '#5fdcf2', '#f0dfa8', '#b6a5ff', '#a5e6dd', '#8fb2ff', '#d5d9de']; // hers: Ink, First, Eclipse, Sky, her line at dusk, Glass, Frost

  window.TALK = function (host, { on = {} } = {}) {
    const lines = svg('svg', { class: 'limbs', 'aria-hidden': 'true' }), heart = el('p.heart'), limbs = el('div'), map = el('div.map', [lines, heart, limbs]);
    const seat = el('div.seat'), who = el('p.who'), q = el('p.q', null, { tabindex: '-1' }), opts = el('div.opts'), why = el('p.because'), back = el('button.quiet', 'Take the last answer back'), all = el('button.quiet', 'Let her choose the rest');
    const floor = el('div.floor', [seat, el('div.ask', [el('div.asked', [who, q]), el('div', [opts, why])]), el('div.steer', [back, all])]);
    host.classList.add('talk'); host.append(map, floor);
    let ex = null, names = null, given = [], fresh = -1, turn = 0, wire = null, G = null;
    const floorY = () => parseFloat(getComputedStyle(host).getPropertyValue('--floor'));
    const taut = string(floor, { y: floorY, from: () => -margin(), to: () => phone.matches ? floor.clientWidth + margin() : floor.clientWidth + margin() / 2 - 34, open: () => !phone.matches });
    const label = id => [...ex.tiles, ...ex.sources].find(t => t.id === id)?.label;
    const chosen = i => ex.questions[i].options.filter(o => given[i].includes(o.v));
    /** What a branch is called and what hangs on it. */
    const nameOf = i => names ? names[i][0] : ex.questions[i].kind === 'multi' ? ex.questions[i].q : chosen(i)[0].label;
    const leavesOf = i => names ? given[i].flatMap(v => names[i][1][v] || []) : ex.questions[i].kind === 'multi' ? chosen(i).map(o => o.label) : chosen(i).flatMap(o => o.adds || []).map(label).filter(Boolean);
    const most = i => { const x = ex.questions[i], n = o => names ? (names[i][1][o.v] || []).length : (o.adds || []).filter(label).length; return x.kind === 'multi' ? x.options.length : Math.max(...x.options.map(n)); };

    // ---------- where everything stands: a place for every question from the start, so that nothing jumps when a branch grows ----------
    function places() {
      const n = ex.questions.length, W = host.clientWidth, big = Math.max(1, Math.min(1.3, W / 1296)), core = Math.min(W * .27, 460), half = (W - core) / 2, bend = Math.max(38, Math.min(118, half * .17)), name = half * (names ? .37 : .43), gap = Math.max(26, half * .1), leaf = half - bend - name - gap;
      const sides = [[], []]; for (let i = 0; i < n; i++) sides[i % 2].push(i);
      // every name a branch could get is measured once, so that the longest answer has its room too
      const probe = el('div.limb', [el('p.bt'), el('p.bq')], { style: `width:${name}px;visibility:hidden` }), room = {}; limbs.append(probe); const [bt, bq] = probe.children, tall = (e, t) => { e.textContent = t; return e.offsetHeight; };
      ex.questions.forEach((x, i) => { const many = !names && x.kind === 'multi', up = Math.max(...(names ? [names[i][0]] : many ? [x.q] : x.options.map(o => o.label)).map(t => tall(bt, t))) + 12, hang = most(i) * (leaf < 150 ? 58 : 40) / 2; room[i] = [Math.max(up, hang, 44 * big), Math.max(many ? 16 : tall(bq, x.q) + 6, hang + 4, 44 * big) + 22 * big]; }); probe.remove();
      if (!names && n > 4) sides.forEach(s => s.reverse()); // a tall map grows upwards from where she asks, so that one sees it grow
      const need = i => room[i][0] + room[i][1], high = s => s.reduce((a, i) => a + need(i), 0), H = Math.max(high(sides[0]), high(sides[1]), 300 * big);
      const at = {}; sides.forEach((s, side) => { const free = (H - high(s)) / (s.length + 1); let y = free; for (const i of s) { const h = need(i); at[i] = { y: y + room[i][0], side, tone: TONES[i % TONES.length] }; y += h + free; } });
      return { W, H, core, bend, name, gap, leaf, at, cx: W / 2 };
    }
    function draw() {
      if (!ex) return; const tall = phone.matches; G = places(); lines.replaceChildren(); limbs.replaceChildren(); heart.textContent = `“${ex.request}”`;
      const put = (d, cls, t, len) => { const p = svg('path', { d, class: `tone ${cls}`, ...(len ? { pathLength: 1 } : {}) }, lines); p.style.setProperty('--t', t); return p; };
      if (!tall) { map.style.height = G.H + 'px'; heart.style.width = G.core * .92 + 'px'; heart.style.left = G.cx - G.core * .46 + 'px'; heart.style.top = 0; const h = heart.offsetHeight; heart.style.top = (G.H - h) / 2 + 'px'; G.top = (G.H - h) / 2; G.low = G.top + h; }
      const ways = {};
      ex.questions.forEach((x, i) => {
        const P = G.at[i], known = i < given.length, isNew = i === fresh && !calm, s = P.side ? 1 : -1, cls = isNew ? ' new' : '';
        if (tall && !known) return;
        const b = el('div.limb.tone' + (P.side ? '' : '.left') + (isNew ? '.new' : ''), known ? [el('p.bt', nameOf(i)), names || x.kind !== 'multi' ? el('p.bq', x.q) : null] : []); b.style.setProperty('--t', P.tone); limbs.append(b);
        const leaves = known ? leavesOf(i).map(t => { const l = el('p.lf' + (P.side ? '' : '.left') + (isNew ? '.new' : ''), t); limbs.append(l); return l; }) : [];
        if (tall) return;
        const x1 = G.cx + s * (G.core / 2 + G.bend), x2 = x1 + s * G.name, x3 = x2 + s * G.gap;
        b.style.width = G.name + 'px'; b.style.left = (P.side ? x1 : x2) + 'px'; b.style.top = P.y - (known ? b.querySelector('.bt').offsetHeight + 8 : 0) + 'px';
        // out of the sentence: from its upper line, its lower line or its side, opened into strands that close again under the name
        const up = P.y < G.top - 6, down = P.y > G.low + 6, out = Math.max(50, Math.min(98, 98 - (up ? G.top - P.y : P.y - G.low) * .17)), way = o => { const a = up || down ? [G.cx + s * out + o * 1.5, up ? G.top : G.low] : [G.cx + s * G.core * .5, (G.top + G.low) / 2 + (P.y - (G.top + G.low) / 2) * .3 + o]; return up || down ? `M${a[0]} ${a[1]}C${a[0]} ${a[1] + (P.y - a[1]) * .82} ${a[0] + (x1 - a[0]) * .3} ${P.y} ${x1} ${P.y}` : `M${a[0]} ${a[1]}C${a[0] + (x1 - a[0]) * .5} ${a[1]} ${a[0] + (x1 - a[0]) * .4} ${P.y} ${x1} ${P.y}`; };
        if (!known) { put(way(0), 'yet', P.tone); return; }
        for (const o of [-8, -4.5, 4, 8.5]) put(way(o), 'thin' + cls, P.tone, isNew);
        const main = put(way(0) + `L${x2} ${P.y}`, 'core' + cls, P.tone, isNew); if (i === fresh) ways.limb = main.getAttribute('d');
        const hs = leaves.map(l => { l.style.maxWidth = G.leaf - 6 + 'px'; return l.offsetHeight + 15; }), sum = hs.reduce((a, c) => a + c, 0); let y = P.y - sum / 2 + (leaves.length === 1 ? 8 - hs[0] / 2 : 0);
        leaves.forEach((l, k) => { const yb = y + hs[k] - 8, w = l.offsetWidth; y += hs[k]; l.style.left = (P.side ? x3 : x3 - w) + 'px'; l.style.top = yb - l.offsetHeight - 5 + 'px';
          put(Math.abs(yb - P.y) < 3 ? `M${x2} ${P.y}H${x3 + s * w}` : `M${x2} ${P.y}C${x2 + s * G.gap * .5} ${P.y} ${x2 + s * G.gap * .4} ${yb} ${x3 - s * 2} ${yb}H${x3 + s * w}`, 'leafline' + cls, P.tone, isNew); });
      });
      if (tall) stacked(put); lines.setAttribute('width', map.clientWidth); lines.setAttribute('height', map.clientHeight); return ways;
    }
    /** On a phone the map is one stem at the side, and the branches come off it one under the other. */
    function stacked(put) {
      let t = null; for (const e of limbs.children) { const b = inside(e, map); if (e.classList.contains('limb')) { const y = inside(e.querySelector('.bt'), map).b; t = e.style.getPropertyValue('--t'); for (const r of [44, 34, 54]) put(`M0 ${y - r}Q0 ${y} ${r} ${y}H${b.l + 170}`, r === 44 ? 'core' : 'thin', t); e.dataset.y = y; e.dataset.x = b.l; } else { const top = [...limbs.children].slice(0, [...limbs.children].indexOf(e)).reverse().find(o => o.dataset.y); put(`M${+top.dataset.x + 12} ${top.dataset.y}V${b.b - 14}q0 14 14 14H${b.r + 8}`, 'leafline', t); } }
    }

    // ---------- what she asks ----------
    function ask() {
      const n = given.length, x = ex.questions[n], left = ex.questions.length - n; back.disabled = !n; all.hidden = !x || left < 2; why.classList.remove('warm');
      if (!x) { who.textContent = 'Athena'; q.textContent = on.done ? on.done.q : 'That is all I need.'; opts.replaceChildren(...(on.done?.opts?.() || [])); why.textContent = on.done?.why || ''; return; }
      const many = x.kind === 'multi', must = x.options.filter(o => o.required).map(o => o.v), picked = new Set(many ? [...x.rec, ...must] : []); who.textContent = `Athena asks, ${left === 1 ? 'for the last time' : n + 1 + ' of ' + ex.questions.length}`; q.textContent = x.q; why.textContent = x.because || x.why;
      const send = many ? el('button.tab.send', 'Use these', { onclick: e => answer(x.options.filter(o => picked.has(o.v)).map(o => o.v), e.currentTarget) }) : null;
      opts.classList.toggle('many', x.options.length + !!many > 4); opts.replaceChildren(...x.options.map(o => { const b = el('button.tab' + (o.locked ? '.shut' : ''), o.label); b.style.flexShrink = o.label.length > 13 ? 1 : 0; if (many) b.setAttribute('aria-pressed', picked.has(o.v));
        b.onclick = () => { if (o.locked) { why.textContent = o.locked; why.classList.add('warm'); taut.pluck(.7, 5); } else if (many) { if (must.includes(o.v)) return; picked.has(o.v) ? picked.delete(o.v) : picked.add(o.v); b.setAttribute('aria-pressed', picked.has(o.v)); send.disabled = !picked.size; } else answer([o.v], b); }; return b; }), ...(send ? [send] : []));
    }
    /** An answer: it runs along the line and up to the sentence, and there a branch grows out of it. */
    async function answer(v, from) {
      const mine = ++turn, keyed = from && document.activeElement === from && from.matches(':focus-visible'); given.push(v); fresh = -1; ask(); on.step?.(given.length, ex); on.think?.(true); taut.pluck(.62, 8);
      if (from && !calm && !phone.matches) { const f = inside(floor, host), x = Math.min(host.clientWidth * .5 + 210, host.clientWidth - 40), y = f.t + floorY(); await run(host, `M${x} ${y}H${G.cx + 90}Q${G.cx} ${y} ${G.cx} ${y - 90}V${inside(map, host).t + G.low}`, { ms: 420 }); }
      if (mine !== turn) return; fresh = given.length - 1; const ways = draw(); wire?.draw(); if (keyed) q.focus({ preventScroll: true });
      if (ways?.limb && !calm) { const m = inside(map, host); const g = svg('g'); lines.append(g); run(map, ways.limb, { ms: 620, hers: true }); }
      setTimeout(() => { if (mine === turn) on.think?.(false); }, 700);
    }
    back.onclick = () => { turn++; given.pop(); fresh = -1; draw(); ask(); wire?.draw(); on.step?.(given.length, ex); };
    all.onclick = async () => { const x0 = ex; while (given.length < x0.questions.length && ex === x0) { const x = x0.questions[given.length]; await answer([...x.rec, ...x.options.filter(o => o.required && !x.rec.includes(o.v)).map(o => o.v)]); await wait(420); } };
    let W = 0; new ResizeObserver(() => { if (host.clientWidth !== W) { W = host.clientWidth; fresh = -1; draw(); wire?.draw(); } }).observe(host); document.fonts.ready.then(() => { fresh = -1; draw(); wire?.draw(); });

    return {
      seat, taut, heart, get given() { return given; }, get ex() { return ex; }, leavesOf, nameOf,
      /** Where she stands beside the question. */ place: () => ({ line: floorY() / seat.clientHeight, x: phone.matches ? .55 : LINE.form === 'flock' ? .7 : .64, top: 6, zoom: 1, span: 0 }),
      wire(w) { wire = w; }, set(e, { names: n = null, start = 0 } = {}) { turn++; ex = e; names = n; given = e.questions.slice(0, start).map(x => x.rec); fresh = -1; draw(); ask(); wire?.draw(); on.step?.(given.length, ex); },
      /** The points the wire goes through: into the sentence from above, out of it below, and away along her line. */
      ways(main) { const m = inside(map, main), f = inside(floor, main); return phone.matches ? { x: m.l, top: inside(heart, main).b, floor: f.t + floorY() } : { x: m.l + G.cx, top: m.t + G.top, low: m.t + G.low, floor: f.t + floorY() }; }
    };
  };
})();
