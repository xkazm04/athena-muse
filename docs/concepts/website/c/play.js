// The player of the worked examples, shared by home and by the page of the fifty. A sentence is played as she would take it:
// a question at a time, a map that changes with each answer, a paper to sign, and the parts of the page.
// What is on the map is worked out as docs/concepts/next-gen-ui/golden/engine.js does it, never written by hand.
(function () {
  'use strict';
  const { el, esc, calm, hold, PEN, sign } = window.C, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // What an answer takes away again, by question and answer: the shared copy of the examples leaves it out. From golden/paths.js.
  const DROPS = {"release-date":{"0":{"status":["forecast","web"]},"3":{"none":["web"]}},"pr-review":{"1":{"skim":["checks"]}},"month-close":{"2":{"exact":["near"]}},"mortgage-papers":{"2":{"basic":["cross","expiry"]}},"literature-review":{"2":{"s2020":["trend"]}},"job-ad":{"2":{"skip":["wording"]}},"data-request":{"2":{"no":["clock"]}},"claim-appeal":{"2":{"letter":["grid"]}},"fractions-unit":{"3":{"none":["marks","clusters"]}},"family-history":{"2":{"plain":["certainty"]}},"podcast-episode":{"2":{"skip":["facts"]}}};
  const GLYPH = {"graph":"<path d='M22 12 60 32M22 52 60 32M60 32 98 16M60 32 98 48M98 16 98 48'/><circle cx='22' cy='12' r='5'/><circle cx='22' cy='52' r='5'/><circle cx='60' cy='32' r='8'/><circle cx='98' cy='16' r='5'/><circle cx='98' cy='48' r='5'/>","dist":"<path d='M6 58H114M52 6V58'/><rect x='10' y='52' width='7' height='6' rx='1'/><rect x='20' y='46' width='7' height='12' rx='1'/><rect x='30' y='34' width='7' height='24' rx='1'/><rect x='40' y='20' width='7' height='38' rx='1'/><rect x='50' y='12' width='7' height='46' rx='1'/><rect x='60' y='22' width='7' height='36' rx='1'/><rect x='70' y='34' width='7' height='24' rx='1'/><rect x='80' y='44' width='7' height='14' rx='1'/><rect x='90' y='50' width='7' height='8' rx='1'/><rect x='100' y='54' width='7' height='4' rx='1'/>","list":"<rect x='8' y='8' width='15' height='8' rx='4'/><path d='M32 12H84M98 12H112'/><rect x='8' y='22' width='15' height='8' rx='4'/><path d='M32 26H84M98 26H112'/><rect x='8' y='36' width='15' height='8' rx='4'/><path d='M32 40H84M98 40H112'/><rect x='8' y='50' width='15' height='8' rx='4'/><path d='M32 54H84M98 54H112'/>","spark":"<path d='M8 12H32'/><polyline points='42,17 54,11 64,15 76,6 88,12 100,8 112,5'/><path d='M8 32H32'/><polyline points='42,37 54,31 64,35 76,26 88,32 100,28 112,25'/><path d='M8 52H32'/><polyline points='42,57 54,51 64,55 76,46 88,52 100,48 112,45'/>","lanes":"<path d='M8 14H30'/><rect x='38' y='10' width='74' height='8' rx='4'/><path d='M41 14H101'/><path d='M8 32H30'/><rect x='38' y='28' width='74' height='8' rx='4'/><path d='M41 32H75'/><path d='M8 50H30'/><rect x='38' y='46' width='74' height='8' rx='4'/><path d='M41 50H113'/>","map":"<path d='M4 18H116M4 42H116M30 2V62M66 2V62M94 2V62M4 60 44 28 116 6'/><circle cx='48' cy='12' r='4'/><circle cx='82' cy='52' r='4'/><circle cx='18' cy='30' r='4'/><circle cx='104' cy='30' r='4'/><path d='M60 26l7 7-7 7-7-7Z'/>","image":"<rect x='8' y='6' width='104' height='52' rx='3'/><polyline points='8,50 38,24 58,40 74,28 112,52'/><circle cx='88' cy='18' r='6'/>","triptych":"<rect x='8' y='6' width='32' height='44' rx='2'/><path d='M24 16v22M18 24h12'/><path d='M8 56h32'/><rect x='44' y='6' width='32' height='44' rx='2'/><path d='M60 16v22M54 24h12'/><path d='M44 56h32'/><rect x='80' y='6' width='32' height='44' rx='2'/><path d='M96 16v22M90 24h12'/><path d='M80 56h32'/>","matrix":"<circle cx='16' cy='12' r='3.2'/><circle cx='34' cy='12' r='3.2'/><circle cx='52' cy='12' r='3.2'/><circle cx='70' cy='12' r='3.2'/><circle cx='88' cy='12' r='3.2'/><circle cx='106' cy='12' r='3.2'/><circle cx='16' cy='26' r='3.2'/><circle cx='34' cy='26' r='3.2'/><circle cx='52' cy='26' r='3.2'/><circle cx='70' cy='26' r='3.2'/><circle cx='88' cy='26' r='3.2'/><circle cx='106' cy='26' r='3.2'/><circle cx='16' cy='40' r='3.2'/><circle cx='34' cy='40' r='3.2'/><circle cx='52' cy='40' r='3.2'/><circle cx='70' cy='40' r='3.2'/><circle cx='88' cy='40' r='3.2'/><circle cx='106' cy='40' r='3.2'/><circle cx='16' cy='54' r='3.2'/><circle cx='34' cy='54' r='3.2'/><circle cx='52' cy='54' r='3.2'/><circle cx='70' cy='54' r='3.2'/><circle cx='88' cy='54' r='3.2'/><circle cx='106' cy='54' r='3.2'/>","curve":"<path d='M10 4V56H116'/><path d='M12 10C40 12 56 26 74 42S102 54 114 54'/><path d='M72 4V56'/><circle cx='72' cy='40' r='4'/>","flow":"<path d='M8 14C52 14 56 10 112 10'/><path d='M8 30C52 30 60 34 112 34'/><path d='M8 46C48 46 64 56 112 56'/><path d='M8 10V50M112 6V60'/>","doc":"<path d='M10 10H70'/><path d='M10 24H110'/><path d='M10 34H110'/><path d='M10 44H110'/><path d='M10 54H74'/>","people":"<circle cx='16' cy='12' r='6'/><path d='M30 10H86M30 16H64'/><circle cx='104' cy='12' r='3'/><circle cx='16' cy='32' r='6'/><path d='M30 30H86M30 36H64'/><circle cx='104' cy='32' r='3'/><circle cx='16' cy='52' r='6'/><path d='M30 50H86M30 56H64'/><circle cx='104' cy='52' r='3'/>","range":"<path d='M8 36H112'/><path d='M32 24V48M88 24V48'/><circle cx='20' cy='42' r='3'/><circle cx='38' cy='30' r='3'/><circle cx='46' cy='42' r='3'/><circle cx='52' cy='30' r='3'/><circle cx='60' cy='42' r='3'/><circle cx='66' cy='30' r='3'/><circle cx='74' cy='42' r='3'/><circle cx='98' cy='30' r='3'/><path d='M60 14V58'/>","steps":"<path d='M6 58H114'/><rect x='10' y='30' width='12' height='28' rx='1'/><rect x='26' y='26' width='12' height='8' rx='1'/><rect x='42' y='24' width='12' height='6' rx='1'/><rect x='58' y='20' width='12' height='10' rx='1'/><rect x='74' y='14' width='12' height='8' rx='1'/><rect x='94' y='14' width='12' height='44' rx='1'/>","timeline":"<path d='M6 32H114'/><circle cx='14' cy='32' r='4'/><path d='M14 40V46'/><circle cx='40' cy='32' r='7'/><path d='M40 18V26'/><circle cx='66' cy='32' r='4'/><path d='M66 40V46'/><circle cx='92' cy='32' r='4'/><path d='M92 18V26'/>","gallery":"<rect x='8' y='6' width='50' height='24' rx='2'/><rect x='62' y='6' width='50' height='24' rx='2'/><rect x='8' y='36' width='50' height='24' rx='2'/><rect x='62' y='36' width='50' height='24' rx='2'/><path d='M60 6V60'/>","check":"<rect x='8' y='6' width='12' height='12' rx='3'/><path d='M11 12l3 3 5-6M30 12H100'/><rect x='8' y='26' width='12' height='12' rx='3'/><path d='M11 32l3 3 5-6M30 32H100'/><rect x='8' y='46' width='12' height='12' rx='3'/><path d='M11 52l3 3 5-6M30 52H100'/>","gauge":"<path d='M14 54A46 46 0 0 1 106 54'/><path d='M60 54 84 22'/><circle cx='60' cy='54' r='4'/><path d='M24 54H96'/>","code":"<path d='M10 10H40M18 22H70M18 34H58M10 46H48M18 58H90'/><path d='M96 20l-8 10 8 10M104 20l8 10-8 10'/>","question":"<circle cx='60' cy='32' r='24'/><path d='M52 26a8 8 0 1 1 11 7c-2 1-3 3-3 5v2'/><circle cx='60' cy='46' r='1.5'/>"};
  const KIND = {
    app: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M3.5 9h17"/>', file: '<path d="M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5"/>', mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
    web: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5.5 5 11.5 0 17M12 3.5c-5 5.5-5 11.5 0 17"/>', device: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M10.5 18h3"/>', you: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1-5 4-7 7.5-7s6.5 2 7.5 7"/>'
  };
  const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>', TICK = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const glyph = g => `<svg class="gl" viewBox="0 0 120 64" aria-hidden="true">${GLYPH[g] || GLYPH.doc}</svg>`, kind = k => `<svg class="kd" viewBox="0 0 24 24" aria-hidden="true">${KIND[k] || KIND.file}</svg>`;
  const known = ex => [...ex.sources, ...ex.tiles], NOTE = 'A worked example, not a live answer. All invented.';

  /** Every item that is on the map for these answers, with the question that brought it (-1: it was there from the sentence). */
  function evaluate(ex, ans) {
    const all = new Set(known(ex).map(x => x.id)), added = new Set(ex.questions.flatMap(q => q.options.flatMap(o => o.adds || []))), on = new Map();
    for (const id of all) if (!added.has(id)) on.set(id, -1);
    ex.questions.forEach((q, i) => { for (const o of q.options) { if (o.locked || !(ans[i] || []).includes(o.v)) continue; for (const id of o.adds || []) if (all.has(id) && !on.has(id)) on.set(id, i); for (const id of DROPS[ex.id]?.[i]?.[o.v] || []) on.delete(id); } });
    return on;
  }
  const words = (q, vs) => { const l = q.options.filter(o => vs.includes(o.v)).map(o => o.label); return !l.length ? 'None of these' : l.length === 1 ? l[0] : l.length < 3 && l.join('   ').length < 34 ? l.join(' + ') : `${l[0]} and ${l.length - 1} more`; };

  /** The nearest examples to a sentence somebody typed: shared words, the rare ones count more. */
  const OFF = new Set('the and for our with that this have has are was were can what which who how all any get got please help need want make made from into out about before after more than them they their its his her him she you your would should could will just like some one two there here where when not but been being too very really sort new week weeks year month next first keep back time thing things everything something plan'.split(' '));
  const ALSO = { tax: 'taxe taxes return vat', trip: 'holiday vacation travel journey', budget: 'money save saving spend spending', dinner: 'cook cooking meal food recipe eat', landlord: 'rent rented tenant apartment', marathon: 'run running race jog', beds: 'garden gardening vegetables plant plants', wedding: 'marry married marriage bride', invoice: 'invoices bill bills unpaid owe client clients customer', hire: 'job hiring recruit candidate employee', kitchen: 'renovate renovation house bathroom', exam: 'study studying school test', spanish: 'language learn french german italian english', video: 'film clip', podcast: 'audio episode record', novel: 'book write writing story', mother: 'parent parents father care hospital mum dad', appointments: 'doctor dentist appointment', insurance: 'insurer policy', shop: 'store business open salon', family: 'kids children ancestors relatives grandfather' };
  const stem = w => w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, ''), cut = s => (s.toLowerCase().match(/[a-z0-9€]+/g) || []).filter(w => w.length > 2 && !OFF.has(w)).map(stem);
  let index = null;
  function nearest(text, n = 3) {
    if (!index) { const seen = {}; index = EXAMPLES.map(ex => { const w = {}, put = (s, k) => { for (const x of cut(s)) w[x] = Math.max(w[x] || 0, k); }; put(ex.tiles.map(t => t.label).join(' '), .8); put(ex.domain, 1.4); put(ex.title, 2.4); put(ex.request, 3); for (const k in ALSO) if (w[stem(k)] >= 2) put(ALSO[k], 1.8); for (const x in w) seen[x] = (seen[x] || 0) + 1; return { ex, w }; }); index.seen = seen; }
    const mine = [...new Set(cut(text))], close = index.map(({ ex, w }) => ({ ex, score: mine.reduce((s, m) => { let k = w[m] || 0; if (!k && m.length > 3) for (const x in w) if (x.length > 3 && (x.startsWith(m) || m.startsWith(x))) k = Math.max(k, w[x] * .7); return s + (k ? k * Math.log(60 / (index.seen[m] || 3)) : 0); }, 0) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score).map(x => x.ex);
    const found = close.length; for (const id of ['monthly-budget', 'kitchen-renovation', 'family-trip', 'dinner-plan']) { const ex = EXAMPLES.find(e => e.id === id); if (close.length < n && !close.includes(ex)) close.push(ex); }
    return { list: close.slice(0, n), found };
  }
  const flat = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), exact = s => EXAMPLES.find(ex => flat(ex.request) === flat(s));

  // How n parts stand on a sheet of twelve columns: [columns, rows]
  const SPREAD = { 1: [[12, 2]], 2: [[7, 2], [5, 2]], 3: [[7, 2], [5, 1], [5, 1]], 4: [[6, 2], [6, 1], [3, 1], [3, 1]], 5: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1]], 6: [[5, 2], [4, 1], [3, 1], [3, 1], [2, 1], [2, 1]], 7: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [7, 1], [5, 1]], 8: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [4, 1], [4, 1], [4, 1]], 9: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1]], 10: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [4, 1], [5, 1], [3, 1], [6, 1], [6, 1]], 11: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [4, 1], [4, 1], [4, 1], [4, 1], [4, 1], [4, 1]], 12: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [3, 1], [4, 1], [4, 1], [4, 1]] };

  /** `room` is where she stands (C.makeRoom). `on.leave()` is asked for another sentence, `on.phase(name)` hears where it is. `top`: points kept free above. */
  window.play = function (room, { on = {}, top: free = 64, wideAt = 1000 } = {}) {
    let top = 64;
    const stage = room.stage, box = el('div', 'play'); box.hidden = true; stage.append(box);
    box.innerHTML = `<div class="veil"></div><div class="said"><p class="mine"></p><p class="note">${NOTE}</p></div><div class="wmap"></div><div class="tmap" tabindex="-1"></div><div class="ask"></div><div class="picks"></div><div class="steer"></div><div class="paper"></div><div class="built"></div><p class="sr" aria-live="polite"></p>`;
    const $ = s => box.querySelector(s), said = $('.said'), wmap = $('.wmap'), tmap = $('.tmap'), ask = $('.ask'), picks = $('.picks'), steer = $('.steer'), paper = $('.paper'), built = $('.built'), live = $('[aria-live]');
    let ex = null, ans = [], draft = null, at = 0, log = [], phase = '', wide = true, W = 0, H = 0, low = 0, view = null, over = null, refused = null, turn = 0, keyed = false, signed = null;
    const tell = t => { live.textContent = t; }, q = () => ex.questions[at];
    addEventListener('keydown', () => { keyed = true; }, true); addEventListener('pointerdown', () => { keyed = false; }, true);

    // ---------- where everything stands ----------
    function size() { top = typeof free === 'function' ? free() : free; stage.style.setProperty('--top', top + 'px'); stage.style.height = ''; W = stage.clientWidth; H = stage.clientHeight; wide = W >= wideAt; stage.dataset.shape = wide ? 'wide' : 'tall'; }
    /** The questions of one example differ in height; the line is laid once for all of them, so that it does not jump. */
    function measure() {
      const a = ask.innerHTML, p = picks.innerHTML, pc = picks.className, dc = draft; let asks = 0, takes = 0; ask.style.visibility = picks.style.visibility = 'hidden';
      ex.questions.forEach((x, i) => { drawAsk(i); drawPicks(i, true); asks = Math.max(asks, ask.offsetHeight); takes = Math.max(takes, picks.offsetHeight); });
      ask.innerHTML = a; picks.innerHTML = p; picks.className = pc; draft = dc; ask.style.visibility = picks.style.visibility = ''; return { asks, takes };
    }
    function stand(ms = 900) {
      if (!ex) return; size(); box.dataset.phase = phase; let line, place;
      if (phase === 'map') {
        const m = measure(); if (wide) { low = Math.max(m.asks + 74, m.takes + 64, 190); line = Math.min(H - low, Math.round(H * .77)); if (line < 470) line = 470; grow(line + low); place = { line, x: room.form === 'flock' ? .465 : .5, top: said.offsetTop + said.offsetHeight + 12, zoom: 1 }; }
        else { const tall = clamp(W * .4, 128, 250); low = m.takes + 60; stage.style.setProperty('--her', Math.round(tall * .8) + 'px'); const m2 = measure(), say = Math.max(m2.asks + 14, W < 600 ? tall * .78 : 0); line = H - m2.takes - 60; if (line - say - top < 190) line = top + say + 190; grow(line + m2.takes + 60); stage.style.setProperty('--say', Math.round(say) + 'px'); place = { line, x: 1 - (tall * .44 + 6) / W, top: line - tall, zoom: 1 }; }
      } else if (phase === 'paper') {
        if (wide) { const need = paper.querySelector('.sheet').offsetHeight; line = Math.max(H - 176, top + 20 + need - 64); grow(line + 176); paper.style.top = Math.round(line + 64 - need) + 'px'; paper.style.setProperty('--by', Math.round(need - 64 + 20) + 'px'); place = { line, x: .845, top: top + 40, zoom: 1 }; } else { paper.style.top = ''; line = top + clamp(W * .3, 112, 190); grow(line + paper.offsetHeight + 16); place = { line, x: .78, top: top + 4, zoom: 1 }; }
      } else { if (wide) { stage.style.setProperty('--line', H - 200 + 'px'); const foot = Math.max(built.querySelector('.hang').offsetHeight, built.querySelector('.beside').offsetHeight + 18); line = Math.max(520, H - foot - 26); grow(line + foot + 26); place = { line, x: .85, top: top + 60, zoom: 1 }; } else { line = top + clamp(W * .3, 112, 190); place = { line, x: .78, top: top + 4, zoom: 1 }; stage.style.setProperty('--line', line + 'px'); grow(line + built.offsetHeight + 16); } }
      stage.style.setProperty('--line', Math.round(line) + 'px'); room.move(place, ms); if (phase === 'map') { if (wide) { layWide(line); for (let k = 0; k < 5 && !geo.fits; k++) { line += 34; grow(line + low); layWide(line); } stage.style.setProperty('--line', Math.round(line) + 'px'); room.move({ line }, ms); } drawMap(!ms); }
    }
    const grow = need => { if (need > H + 1) { stage.style.height = Math.ceil(need) + 'px'; } };

    // ---------- the question and what one can say to it ----------
    function drawAsk(i) { const x = ex.questions[i]; ask.innerHTML = `<p class="who">Athena asks <span>${i + 1} of ${ex.questions.length}</span></p><h2 tabindex="-1">${esc(x.q)}</h2><p class="why">${esc(x.why)}</p>`; }
    function drawPicks(i, dry = false) {
      const x = ex.questions[i], many = x.kind === 'multi', had = dry ? null : draft || ans[i]; picks.className = 'picks ' + x.kind + ' n' + x.options.length;
      picks.innerHTML = x.options.map((o, k) => { const rec = x.rec.includes(o.v), chosen = had && had.includes(o.v); return `<button type="button" class="pick${rec ? ' rec' : ''}" data-v="${esc(o.v)}"${many ? ` aria-pressed="${!!chosen}"` : ''}${chosen && !many ? ' data-was="1"' : ''} style="--k:${k}">${many ? `<i class="box">${TICK}</i>` : ''}<span class="t">${esc(o.label)}</span>${rec && !many && !o.locked ? `<span class="hint">I would take this. ${esc(x.because)}</span>` : ''}${dry && o.locked ? `<span class="hint">${esc(o.locked)}</span>` : ''}</button>`; }).join('') + (many ? `<div class="done"><button type="button" class="enough">That is all</button><p class="hint">${esc(x.because)}</p></div>` : '');
      if (many && !dry) enough();
    }
    const enough = () => { const b = picks.querySelector('.enough'); if (b) b.textContent = (draft || []).length ? 'That is all' : 'None of these'; };
    function drawSteer() {
      const left = ex.questions.filter((_, i) => !ans[i]).length, b = (k, t, off) => `<button type="button" data-do="${k}"${off ? ' disabled' : ''}>${t}</button>`;
      steer.innerHTML = b('back', 'Take it back', !log.length) + (log.length && left > 1 ? b('rest', 'Take her advice<span class="wide"> for the rest</span>') : '') + b('leave', 'Another<span class="narrow"> one</span><span class="wide"> sentence</span>');
    }
    function askNow(i) {
      at = i; refused = over = null; draft = q().kind === 'multi' ? [...(ans[i] || q().rec)] : null; phase = 'map'; drawAsk(i); drawPicks(i); drawSteer(); ask.classList.remove('in'); picks.classList.remove('in'); void ask.offsetWidth; ask.classList.add('in'); picks.classList.add('in');
      drawMap(); room.talk(q().q); tell(q().q); if (keyed) ask.querySelector('h2').focus({ preventScroll: true });
    }
    const snap = () => { if (at >= 0) log.push({ ans: ans.map(a => a && [...a]), at }); };
    function answer(vs) {
      const was = evaluate(ex, ans); snap(); ans[at] = vs; draft = null; over = null; const now = evaluate(ex, ans), name = id => known(ex).find(x => x.id === id).label, plus = [...now.keys()].filter(k => !was.has(k)).map(name), minus = [...was.keys()].filter(k => !now.has(k)).map(name);
      tell((plus.length ? 'New on the map: ' + plus.join(', ') + '. ' : '') + (minus.length ? 'Gone: ' + minus.join(', ') + '.' : '')); const next = ex.questions.findIndex((_, i) => !ans[i]), mine = ++turn; picks.classList.add('over'); ask.classList.add('over'); at = next < 0 ? -1 : next; drawMap();
      room.think(next < 0 ? 620 : 300, () => { if (mine !== turn) return; ask.classList.remove('over'); picks.classList.remove('over'); next < 0 ? toPaper() : askNow(next); });
    }
    function back() { if (!log.length) return; const l = log.pop(); turn++; ans = l.ans; const from = phase; signed = null; ask.classList.remove('over'); picks.classList.remove('over'); phase = 'map'; if (from !== 'map') { askQuiet(l.at); stand(); } askNow(l.at); }
    const askQuiet = i => { at = i; draft = null; drawAsk(i); drawPicks(i); };
    function refuse(b, o) { refused = o.v; b.classList.add('no'); b.setAttribute('aria-disabled', 'true'); if (!b.querySelector('.hint.no')) b.append(el('span', 'hint no', LOCK + esc(o.locked))); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); room.talk(o.locked); tell('No. ' + o.locked); }

    picks.addEventListener('click', e => {
      if (e.target.closest('.enough')) return answer([...(draft || [])]); const b = e.target.closest('.pick'); if (!b || picks.classList.contains('over') || at < 0) return; const o = q().options.find(x => x.v === b.dataset.v); if (o.locked) return refuse(b, o);
      if (q().kind !== 'multi') { b.classList.add('taken'); return answer([o.v]); }
      draft = draft.includes(o.v) ? draft.filter(v => v !== o.v) : q().options.map(x => x.v).filter(v => v === o.v || draft.includes(v)); b.setAttribute('aria-pressed', draft.includes(o.v)); over = null; enough(); room.state('listening'); drawMap();
    });
    const hover = b => { const v = b && !picks.classList.contains('over') && at >= 0 && q().kind !== 'multi' && !q().options.find(o => o.v === b.dataset.v)?.locked ? b.dataset.v : null; if (v === over) return; over = v; if (v) room.mood !== 'listening' && room.state('listening'); drawMap(); };
    picks.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') hover(e.target.closest('.pick')); }); picks.addEventListener('pointerleave', () => hover(null)); picks.addEventListener('focusin', e => { if (keyed) hover(e.target.closest('.pick')); }); picks.addEventListener('focusout', () => { if (keyed) hover(null); });
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-do]'), k = b && b.dataset.do; if (!k) return;
      if (k === 'back') back(); else if (k === 'leave') on.leave && on.leave(); else if (k === 'change') { const i = +b.dataset.i; if (i === at) return; if (phase !== 'map') { phase = 'map'; signed = null; askQuiet(i); stand(); } turn++; ask.classList.remove('over'); picks.classList.remove('over'); snap(); askNow(i); }
      else if (k === 'rest') { snap(); turn++; draft = null; ex.questions.forEach((x, i) => { if (!ans[i]) ans[i] = [...x.rec]; }); at = -1; picks.classList.add('over'); ask.classList.add('over'); drawMap(); const mine = turn; room.think(1500, () => { if (mine === turn) toPaper(); }); }
    });

    // ---------- the map ----------
    /** What stands on the map now: from the sentence, from each answer, what is still open, and what the answer under the pointer would do. */
    function look() {
      const shown = ans.slice(); if (draft && at >= 0) shown[at] = draft; const now = evaluate(ex, shown); let would = now; if (over && at >= 0) { const a = shown.slice(); a[at] = [over]; would = evaluate(ex, a); }
      const owner = new Map([...would, ...now]), slots = [-1, ...ex.questions.keys()].map(i => ({ i, state: i < 0 || (ans[i] && i !== at) ? 'done' : i === at ? 'open' : 'ahead', label: i < 0 ? 'From your sentence' : i === at ? (over || draft || ans[i] ? words(ex.questions[i], over ? [over] : draft || ans[i]) : 'Your answer') : ans[i] ? words(ex.questions[i], ans[i]) : '', items: [] }));
      for (const it of known(ex)) if (owner.has(it.id)) slots[owner.get(it.id) + 1].items.push({ it, ghost: !now.has(it.id), going: !would.has(it.id) }); return slots;
    }
    const twig = it => { const src = 'kind' in it && !('glyph' in it); const e = el('span', 'tw' + (src ? ' src' : ''), (src ? kind(it.kind) : glyph(it.glyph)) + `<b>${esc(it.label)}</b>`); return e; };
    function drawMap(fresh) { if (!ex || !box.clientWidth) return; view = look(); wide ? drawWide(fresh) : drawTall(fresh); }

    // On a wide room she is the middle of it: what was said and what it brings grows out of her to both sides.
    let geo = null, slotEl = {}, itemEl = {}, svg = null, running = false, prev = 0;
    function buildWide() {
      wmap.innerHTML = '<svg class="lines" aria-hidden="true"><defs><linearGradient id="gl" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--cool)" stop-opacity="0"/><stop offset=".22" stop-color="var(--cool)" stop-opacity=".95"/><stop offset="1" stop-color="var(--cool)"/></linearGradient><linearGradient id="gr" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--cool)" stop-opacity="0"/><stop offset=".22" stop-color="var(--cool)" stop-opacity=".95"/><stop offset="1" stop-color="var(--cool)"/></linearGradient><linearGradient id="yl" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--you)" stop-opacity="0"/><stop offset=".22" stop-color="var(--you)" stop-opacity=".95"/><stop offset="1" stop-color="var(--you)"/></linearGradient><linearGradient id="yr" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--you)" stop-opacity="0"/><stop offset=".22" stop-color="var(--you)" stop-opacity=".95"/><stop offset="1" stop-color="var(--you)"/></linearGradient></defs></svg>';
      svg = wmap.firstChild; slotEl = {}; itemEl = {}; const path = c => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('class', c); p.setAttribute('pathLength', 1); svg.append(p); return p; };
      [-1, ...ex.questions.keys()].forEach(i => { const b = el(i < 0 ? 'span' : 'button', 'br'); if (i >= 0) { b.type = 'button'; b.dataset.do = 'change'; b.dataset.i = i; } wmap.append(b); slotEl[i] = { b, p: [path('halo'), path('hair'), path('hair'), path('main')], cur: { o: 0, l: 0, g: 0 }, to: { o: 0, l: 0, g: 0 }, wait: 0 }; });
      for (const it of known(ex)) { const e = twig(it); wmap.append(e); itemEl[it.id] = { e, p: [path('halo'), path('twig')], cur: { o: 0, g: 0, u: 0 }, to: { o: 0, g: 0, u: 0 }, slot: null, wait: 0 }; }
    }
    function layWide(line) {
      const cx = W / 2, pad = clamp(W * .022, 18, 36), r0 = clamp(W * .082, 78, 128), r1 = clamp(W * .15, 146, 226), bw = clamp(W * .132, 132, 205), x2 = r1 + bw, x3 = x2 + clamp(W * .021, 20, 32), tw = W / 2 - pad - x3, y1 = line - 24; let y0 = 0;
      wmap.classList.remove('dense'); svg.setAttribute('viewBox', `0 0 ${W} ${line}`); svg.style.width = W + 'px'; svg.style.height = line + 'px'; for (const [id, s] of [['gl', -1], ['gr', 1], ['yl', -1], ['yr', 1]]) { const g = svg.querySelector('#' + id); g.setAttribute('x1', cx + s * r0); g.setAttribute('x2', cx + s * x2); g.setAttribute('y1', 0); g.setAttribute('y2', 0); }
      const all = [-1, ...ex.questions.keys()], base = evaluate(ex, []);
      const under = said.offsetTop + said.offsetHeight + 6; for (const [tight, y] of [[false, under], [true, under]]) {
        y0 = y; wmap.classList.toggle('dense', tight); for (const id in itemEl) { const m = itemEl[id]; m.e.style.maxWidth = tw + 'px'; m.h = m.e.offsetHeight; m.w = m.e.offsetWidth; } for (const i of all) { slotEl[i].b.style.width = bw + 'px'; slotEl[i].b.classList.toggle('br', true); }
        const labelled = i => { const b = slotEl[i].b, x = ex.questions[i], t = b.textContent, tries = i < 0 ? ['From your sentence'] : x.kind === 'multi' ? [words(x, x.options.map(o => o.v)), words(x, x.rec)] : x.options.filter(o => !o.locked).map(o => o.label); let h = 0; for (const s of tries) { b.textContent = s; h = Math.max(h, b.offsetHeight); } b.textContent = t; return h + 8; };
        const need = all.map(i => { const sets = i < 0 ? [[...base.keys()]] : ex.questions[i].kind === 'multi' ? [[...new Set(ex.questions[i].options.flatMap(o => o.adds || []))]] : ex.questions[i].options.map(o => o.adds || []); let up = labelled(i), down = 10; for (const s of sets) { const hs = s.filter(id => itemEl[id]).map(id => itemEl[id].h); if (!hs.length) continue; const m = middle(hs); up = Math.max(up, m.mid); down = Math.max(down, m.all - m.mid); } return { i, up, down, h: up + down }; });
        const sides = { '-1': [], 1: [] }, sum = s => sides[s].reduce((a, n) => a + n.h + 14, 0); need.forEach((n, k) => sides[k === 0 ? -1 : k === 1 ? 1 : sum(-1) <= sum(1) ? -1 : 1].push(n)); geo = { cx, r0, r1, x2, x3, slots: {}, mid: y0 + (y1 - y0) * .46 }; let fits = true;
        for (const s of [-1, 1]) { const l = sides[s], room = y1 - y0 - l.reduce((a, n) => a + n.h, 0), gap = l.length > 1 ? Math.min(54, room / (l.length - 1)) : 0; if (gap < 8 && l.length > 1) fits = false; let y = y0 + Math.max(0, (room - gap * (l.length - 1)) / 2); for (const n of l) { geo.slots[n.i] = { s, y: y + n.up }; y += n.h + gap; } } geo.fits = fits; if (fits) break;
      }
    }
    /** Heights stacked: how far down the middle of their lines is. */ const middle = hs => { let y = 0, m = 0; for (const h of hs) { y += h; m += y; } return { all: y, mid: m / hs.length }; };
    function drawWide(fresh) {
      let late = 0; for (const s of view) {
        const n = slotEl[s.i], g = geo.slots[s.i]; n.b.className = 'br ' + s.state + (g.s < 0 ? ' left' : ''); if (s.label) n.b.textContent = s.label; n.b.disabled = s.state === 'ahead'; n.b.title = s.i >= 0 && s.state === 'done' ? 'Change this answer' : ''; n.b.setAttribute('aria-hidden', s.state === 'ahead'); if (s.i >= 0 && s.state === 'done') n.b.setAttribute('aria-label', `Change your answer: ${s.label}`); else n.b.removeAttribute('aria-label');
        const h = n.b.offsetHeight, x = geo.cx + g.s * (g.s < 0 ? geo.x2 : geo.r1); n.b.style.transform = `translate(${x}px,${Math.round(g.y - h - 5)}px)`; n.to = { o: s.state === 'ahead' ? .2 : 1, l: s.state === 'ahead' ? 0 : 1, g: s.state === 'ahead' ? .62 : 1 }; const warm = s.state === 'open'; n.p.forEach(p => { p.style.stroke = `url(#${warm ? 'y' : 'g'}${g.s < 0 ? 'l' : 'r'})`; }); n.warm = warm;
        const hs = s.items.map(x => itemEl[x.it.id].h); let y = g.y - (hs.length ? middle(hs).mid : 0);
        for (const { it, ghost, going } of s.items) { const m = itemEl[it.id]; y += m.h; if (m.slot !== s.i) { m.slot = s.i; m.cur = { o: 0, g: 0, u: g.y }; } if (!m.to.o) m.wait = 70 + late++ * 55; m.to = { o: going ? .3 : ghost ? .62 : 1, g: 1, u: Math.round(y) }; m.e.classList.toggle('left', g.s < 0); m.e.classList.toggle('ghost', ghost); m.e.classList.toggle('going', going); for (const p of m.p) { p.style.stroke = warm ? 'var(--you)' : 'var(--cool)'; p.classList.toggle('ghost', ghost); } m.on = true; }
      }
      const here = new Set(view.flatMap(s => s.items.map(x => x.it.id))); for (const id in itemEl) { const m = itemEl[id]; m.e.setAttribute('aria-hidden', !here.has(id)); if (!here.has(id)) { m.to = { ...m.to, o: 0, g: 0 }; m.wait = 0; } }
      if (calm || fresh) settle(); if (!running) { running = true; prev = 0; requestAnimationFrame(tick); }
    }
    const settle = () => { for (const m of [...Object.values(slotEl), ...Object.values(itemEl)]) { m.cur = { ...m.to }; m.wait = 0; } };
    function tick(t) {
      const dt = prev ? Math.min(50, t - prev) : 16; prev = t; let busy = false; if (calm) settle(); const k = 1 - Math.exp(-dt / 85), kg = 1 - Math.exp(-dt / 130);
      for (const m of [...Object.values(slotEl), ...Object.values(itemEl)]) { if (m.wait > 0) { m.wait -= dt; busy = true; continue; } for (const n in m.to) { const d = m.to[n] - m.cur[n]; if (Math.abs(d) < (n === 'u' ? .3 : .004)) m.cur[n] = m.to[n]; else { m.cur[n] += d * (n === 'g' ? kg : k); busy = true; } } }
      paint(); if (busy && phase === 'map' && wide) requestAnimationFrame(tick); else running = false;
    }
    const R = v => Math.round(v * 10) / 10;
    function paint() {
      if (!geo) return; const { cx, r0, r1, x2, x3, mid } = geo, dash = (p, g) => { p.style.strokeDasharray = g >= .999 ? '' : `${R(g * 1000) / 1000} 1`; };
      for (const i in slotEl) { const n = slotEl[i], g = geo.slots[i], X = v => R(cx + g.s * v), c = n.cur, sy = mid + (g.y - mid) * .3; n.b.style.opacity = c.l; n.b.style.visibility = c.l < .02 ? 'hidden' : ''; [0, -7, 8, 0].forEach((o, k) => { const p = n.p[k]; p.setAttribute('d', `M${X(r0)} ${R(sy + o)}C${X(r0 + (r1 - r0) * .62)} ${R(sy + o)} ${X(r1 - (r1 - r0) * .56)} ${R(g.y)} ${X(r1)} ${R(g.y)}${k === 1 || k === 2 ? '' : `L${X(x2)} ${R(g.y)}`}`); dash(p, c.g); p.style.opacity = c.o * (k === 0 ? .1 : k === 3 ? 1 : .4); }); }
      for (const id in itemEl) { const m = itemEl[id], c = m.cur; if (m.slot == null) { m.e.style.visibility = 'hidden'; continue; } const g = geo.slots[m.slot], X = v => R(cx + g.s * v); m.e.style.opacity = c.o; m.e.style.visibility = c.o < .02 ? 'hidden' : ''; m.e.style.transform = `translate(${R(cx + g.s * x3 - (g.s < 0 ? m.w : 0) + g.s * (1 - c.g) * -14)}px,${R(c.u - m.h)}px)`; const d = `M${X(x2)} ${R(g.y)}C${X(x2 + (x3 - x2) * .6)} ${R(g.y)} ${X(x3 - (x3 - x2) * .5)} ${R(c.u)} ${X(x3)} ${R(c.u)}L${X(x3 + m.w)} ${R(c.u)}`; m.p.forEach((p, k) => { p.setAttribute('d', d); if (!p.classList.contains('ghost')) dash(p, c.g); else p.style.strokeDasharray = ''; p.style.opacity = c.o * (k ? .85 : .06); }); }
    }

    // On a narrow one it grows downwards from the sentence, and the newest stays in sight.
    function buildTall() { tmap.innerHTML = `<div class="top2"><p class="mine"></p><p class="note">${NOTE}</p></div><ul></ul>`; tmap.querySelector('.mine').textContent = ex.request; }
    function drawTall() {
      const ul = tmap.querySelector('ul'); for (const s of view) {
        let li = ul.querySelector(`[data-s="${s.i}"]`); if (s.state === 'ahead') { li && li.remove(); continue; } if (!li) { li = el('li', '', `${s.i < 0 ? '<span class="br"></span>' : `<button type="button" class="br" data-do="change" data-i="${s.i}"></button>`}<div class="tws"></div>`); li.dataset.s = s.i; const after = [...ul.children].find(c => +c.dataset.s > s.i); ul.insertBefore(li, after || null); }
        li.className = s.state; const b = li.firstChild; b.textContent = s.label; const tws = li.lastChild, want = new Set(s.items.map(x => x.it.id));
        for (const c of [...tws.children]) if (!want.has(c.dataset.id) && !c.classList.contains('out')) { c.classList.add('out'); setTimeout(() => c.remove(), calm ? 0 : 220); }
        s.items.forEach(({ it, ghost, going }, k) => { let e = [...tws.children].find(c => c.dataset.id === it.id && !c.classList.contains('out')); if (!e) { e = twig(it); e.dataset.id = it.id; e.style.setProperty('--k', k); e.classList.add('in'); tws.append(e); } e.classList.toggle('ghost', ghost); e.classList.toggle('going', going); });
      }
      const open = ul.querySelector('.open') || ul.lastElementChild; if (open) { const want = open.offsetTop + open.offsetHeight - ul.clientHeight + 24; if (Math.abs(want - ul.scrollTop) > 4) ul.scrollTo({ top: Math.max(0, want), behavior: calm ? 'auto' : 'smooth' }); }
    }

    // ---------- the paper ----------
    const list = a => a.map(esc).join(', ');
    function toPaper() {
      phase = 'paper'; at = -1; signed = null; draft = null; const on2 = evaluate(ex, ans), tiles = ex.tiles.filter(t => on2.has(t.id)), src = ex.sources.filter(s => on2.has(s.id)), row = (h, t, c = '') => t ? `<div class="${c}"><dt>${h}</dt><dd>${t}</dd></div>` : '';
      paper.innerHTML = `<article class="sheet" aria-label="The paper to sign"><header><h2 tabindex="-1">${esc(ex.title)}</h2><p class="mine">${esc(ex.request)}</p></header><dl>${row('I build', list(tiles.map(t => t.label)))}${row('I may read', list(src.map(s => s.label)))}${row('Waits for your yes', ex.gates.length ? ex.gates.map(esc).join('<br>') : 'Nothing in this one', 'warm')}${row('Fixed, whatever you answer', ex.locks.map(esc).join('<br>'))}${row('It is done when', ex.done.map(esc).join('<br>'))}</dl>
        <button type="button" class="signhere">${PEN}<span class="t">Press and hold to sign</span></button><p class="note">${NOTE}</p></article><div class="beside"><p class="hers">That is all of it. Read it, and sign it if it is right.</p><div class="steer"><button type="button" data-do="back">Change an answer</button><button type="button" data-do="leave">Another sentence</button></div></div>`;
      const b = paper.querySelector('.signhere'), t = b.querySelector('.t'), hers = paper.querySelector('.hers');
      hold(b, { on: s => { sign(b, s); if (s > 0 && s < .1 && room.mood !== 'listening') room.state('listening'); }, off: s => { t.textContent = 'Press and hold to sign'; hers.textContent = s < .06 ? 'Keep it pressed until your name is through.' : 'You let go, so it is not signed. Nothing happens.'; tell(hers.textContent); }, done: () => { signed = true; b.classList.add('signed'); t.textContent = 'Signed'; hers.textContent = 'Thank you. I begin.'; tell('Signed.'); const mine = ++turn; room.think(900, () => { if (mine === turn && phase === 'paper') toBuilt(); }); } });
      stand(); paper.classList.remove('in'); void paper.offsetWidth; paper.classList.add('in'); room.talk('That is all of it. Read it, and sign it if it is right.', 'idle'); tell('The paper: ' + ex.title); if (keyed) paper.querySelector('h2').focus({ preventScroll: true }); on.phase && on.phase('paper');
    }

    // ---------- the parts of the page ----------
    function toBuilt() {
      phase = 'built'; const on2 = evaluate(ex, ans), tiles = ex.tiles.filter(t => on2.has(t.id)), src = ex.sources.filter(s => on2.has(s.id)), sp = SPREAD[Math.min(12, tiles.length)], rows = Math.max(2, Math.round(sp.reduce((a, [c, r]) => a + c * r, 0) / 12));
      const from = i => i < 0 ? 'From your sentence' : `You said: <em>${esc(words(ex.questions[i], ans[i]))}</em>`;
      built.innerHTML = `<div class="sheet2"><header><h2 tabindex="-1">${esc(ex.title)}</h2><p class="reads">${src.map(s => `<span>${kind(s.kind)}${esc(s.label)}</span>`).join('')}</p></header><div class="parts" style="--rows:${rows}">${tiles.map((t, k) => `<section class="part${k ? '' : ' first'}" style="--c:${sp[k][0]};--r:${sp[k][1]};--k:${k}"><h3>${esc(t.label)}</h3>${glyph(t.glyph)}<p>${from(on2.get(t.id))}</p></section>`).join('')}</div></div>
        <div class="hang">${ex.gates.length ? `<div class="waits"><p>Waits for your yes</p><ul>${ex.gates.map(g => `<li>${esc(g)}</li>`).join('')}</ul></div>` : '<div class="waits"><p>Nothing in this one waits for your yes: it sends nothing and spends nothing.</p></div>'}<div class="steer"><a class="key" href="try.html">Ask for a key</a><button type="button" data-do="leave">Say something else</button><button type="button" data-do="back">Change an answer</button></div></div>
        <div class="beside"><p class="hers">These are the parts of its page, as a sketch. On your computer I write the real one.</p><p class="note">Three simulated projects had theirs five to six minutes after the signature. ${NOTE}</p></div>`;
      stand(); built.classList.remove('in'); void built.offsetWidth; built.classList.add('in'); room.talk('These are the parts of its page. On your computer I write the real one.', 'idle'); tell('The parts of its page: ' + tiles.map(t => t.label).join(', ')); if (keyed) built.querySelector('h2').focus({ preventScroll: true }); on.phase && on.phase('built');
    }

    let again = 0; new ResizeObserver(() => { if (!ex) return; if (stage.clientWidth === W) return; clearTimeout(again); again = setTimeout(() => stand(0), 60); }).observe(stage); addEventListener('resize', () => { if (ex) { clearTimeout(again); again = setTimeout(() => stand(0), 80); } });
    return {
      get phase() { return phase; }, get example() { return ex; }, get answers() { return ans; }, get at() { return at; }, get fits() { return !wide || geo.fits; }, evaluate, box,
      start(e) {
        const mine = ++turn; ex = e; ans = []; draft = over = refused = signed = null; at = -1; log = []; phase = 'map'; box.hidden = false; stage.dataset.on = 'play'; said.querySelector('.mine').textContent = e.request; ask.innerHTML = picks.innerHTML = steer.innerHTML = ''; ask.classList.remove('over'); picks.classList.remove('over');
        buildTall(); buildWide(); said.classList.remove('in'); void said.offsetWidth; said.classList.add('in'); stand(); on.phase && on.phase('map'); room.think(750, () => { if (mine === turn) askNow(0); });
      },
      stop() { turn++; ex = null; phase = ''; box.hidden = true; delete stage.dataset.on; stage.style.height = ''; }, layout: stand
    };
  };
  Object.assign(window.play, { evaluate, nearest, exact, glyph, NOTE });
})();
