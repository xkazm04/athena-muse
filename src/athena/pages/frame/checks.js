// What looks at a page from inside and presses on it, on a trial alone (compose.checks). It stands before her code and takes
// the bridge's inner side away before she can see it. The window says what is to be done, in what order and for how long
// (lumen/pages/frame/checks/); here is only the eye and the hand. They judge a page that was meant well. A page that wants to
// look better than it is can do so: what holds a page in are the walls, not these.
(() => {
  const In = window.__athenaIn;
  delete window.__athenaIn;
  const one = (l) => [...new Set(l)], sq = (w) => String(w ?? "").replace(/\s+/g, " ").trim(), short = (w, n = 50) => (sq(w).length > n ? `${sq(w).slice(0, n)}...` : sq(w));
  const wait = (ms) => new Promise((d) => setTimeout(d, ms)), drawn = () => new Promise((d) => { const t = setTimeout(d, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); d(); })); });
  /** What still moves stands where it goes: words that fade in are not pale, however few pictures this computer draws. */
  const settled = () => { for (const a of document.getAnimations()) try { a.finish(); } catch { /* it never ends: what it shows is what stands there */ } };
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const idOf = (r) => `${r.kind}:${r.key}`, titleOf = (r) => { const k = In.set.kinds.find((x) => x.key === r.kind); return k ? sq(r.fields[k.title]) : ""; };
  const RAW = /\b20\d\d-\d\d-\d\d\b/;
  const BAD = /\b(?:undefined|NaN|null|Invalid Date|Infinity)\b|\[object |\$\{|=>|\bfunction \(/;

  // What her code hears a press or a key with: nothing on an element tells of it later.
  const hears = { click: new WeakSet(), key: new WeakSet() }, listen = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, f, o) { if (f && /^(click|mousedown|mouseup|pointerdown|pointerup)$/.test(type)) hears.click.add(this ?? window); if (f && /^key(down|up|press)$/.test(type)) hears.key.add(this ?? window); return listen.call(this ?? window, type, f, o); };

  // ---- colours ------------------------------------------------------------------------------------------------------
  const pot = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), colours = new Map();
  /** Any way a colour can be written, as red, green, blue (0 to 255) and how much of it covers (0 to 1). */
  const colour = (c) => { if (!colours.has(c)) { pot.clearRect(0, 0, 1, 1); pot.fillStyle = "#000"; pot.fillStyle = c; pot.fillRect(0, 0, 1, 1); const [r, g, b, a] = pot.getImageData(0, 0, 1, 1).data; colours.set(c, [r, g, b, a / 255]); } return colours.get(c); };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = ([r, g, b]) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const SHADES = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/g;
  const PICTURE = /^(img|canvas|video|image|picture|object)$/i, two = (n) => Math.round(n).toString(16).padStart(2, "0"), hexed = (c) => `#${two(c[0])}${two(c[1])}${two(c[2])}`;
  const opaque = (l) => l.length > 0 && l.every((c) => c[3] >= 0.99);
  const veil = (e, p) => { let o = 1; for (let a = e; a && !(p && a.contains(p)); a = a.parentElement) o *= +getComputedStyle(a).opacity; return o; };
  const ground = (s) => {
    const out = [], part = /none/.test(s.maskImage) ? [] : [[0, 0, 0, 0]]; // what is masked may be there or not
    if (s.backgroundImage !== "none" && !/\btext\b/.test(s.backgroundClip)) {
      if (/url\(|image|element\(/.test(s.backgroundImage)) return null;
      for (const run of s.backgroundImage.split(/(?<!repeating-)(?=(?:repeating-)?(?:linear|radial|conic)-gradient\()/)) { const ends = (run.match(SHADES) ?? []).map(colour); if (!ends.length) return null; out.push([...ends, ...(s.backgroundSize === "auto" ? part : [[0, 0, 0, 0]])]); }
    }
    const c = colour(s.backgroundColor); if (c[3] > 0) out.push([c, ...part]);
    return out;
  };
  /** What an element paints under the words, the uppermost first, each layer as every colour it may have there: a run of colours is
   *  each of its ends. `null` where a picture makes it unsure. */
  const paints = (e, x, y) => {
    const s = getComputedStyle(e), tag = e.tagName, shape = e instanceof SVGElement && !/^(svg|g|text|tspan|image)$/.test(tag), out = [];
    if (tag === "CANVAS") {
      const r = e.getBoundingClientRect(), brush = e.getContext("2d");
      if (!brush || brush.getImageData(((x - r.left) * e.width) / r.width, ((y - r.top) * e.height) / r.height, 1, 1).data[3] > 0) return null;
    } else if (PICTURE.test(tag)) return null;
    if (shape) { if (s.fill === "none") return []; if (s.fill.startsWith("url")) return null; const c = [...colour(s.fill)]; c[3] *= +s.fillOpacity; return [[c]]; }
    const own = ground(s); if (!own) return null;
    // what a sheet alone lays there (a line, a light) is no element, and nobody who asks for elements hears of it
    for (const more of ["::after", "::before"]) {
      const q = getComputedStyle(e, more); if (q.content === "none" || q.content === "normal" || !/absolute|fixed/.test(q.position) || +q.opacity === 0) continue;
      const r = q.position === "fixed" ? { left: 0, top: 0 } : e.getBoundingClientRect(), at = [r.left + parseFloat(q.left), r.top + parseFloat(q.top)];
      if (q.transform === "none" && (x < at[0] || y < at[1] || x > at[0] + parseFloat(q.width) || y > at[1] + parseFloat(q.height))) continue;
      const laid = ground(q); if (!laid) return null;
      out.push(...laid.map((ends) => [...ends.map((c) => [c[0], c[1], c[2], c[3] * +q.opacity]), ...(q.transform === "none" ? [] : [[0, 0, 0, 0]])]));
    }
    out.push(...own);
    return out;
  };
  /** How far the words stand from what is really behind them at this point: `[best, worst, ground, ink]`, two numbers only where a run
   *  of colours is behind them. "unsure" where a picture is, null where they are not seen there at all. */
  const apart = (p, given, x, y) => {
    const root = p.getRootNode(), all = root.elementsFromPoint(x, y), at = all.indexOf(p); if (at < 0) return null;
    for (const e of all.slice(0, at)) { if (p.contains(e)) continue; const over_ = paints(e, x, y); if (!over_) return "unsure"; const most = Math.max(0, ...over_.flat().map((c) => c[3])) * veil(e, p); if (most > 0.85) return null; if (most > 0.02) return "unsure"; }
    const layers = []; let held = false;
    for (const e of all.slice(at)) {
      const mine = e.contains(p), fades = mine ? +getComputedStyle(e).opacity : 1, thin = mine ? 1 : veil(e, p), l = paints(e, x, y);
      if (!l) return "unsure";
      for (const ends of l) layers.push({ ends: ends.map((c) => [c[0], c[1], c[2], c[3] * thin]) });
      if (fades < 1) layers.push({ fades });
      if (l.some(opaque) && thin === 1 && veil(e) === 1) { held = true; break; }
    }
    // where a page lets the window through, its ground is what shines there, by the name it was sent under
    if (!held) { const w = colour(getComputedStyle(document.documentElement).getPropertyValue("--ground")); if (w[3] < 0.99) return "unsure"; layers.push({ ends: [w] }); }
    // a part of the page that is faded fades as one: its ground and its words, over what stood there before it
    let ways = [{ g: null, under: [] }];
    for (const { ends, fades } of layers.reverse()) ways = fades ? ways.map((w) => ({ g: w.g, under: [...w.under, [w.g, fades]] })) : ways.flatMap((w) => ends.map((c) => ({ g: w.g ? over(c, w.g) : [...c.slice(0, 3), 1], under: w.under }))).slice(0, 32);
    const got = ways.map(({ g, under }) => { let ink = over(given, g), ground = g; for (const [was, o] of [...under].reverse()) { if (!was) continue; const thin = (c) => over([c[0], c[1], c[2], o], was); ink = thin(ink); ground = thin(ground); } const [a, b] = [light(ink), light(ground)]; return { ink, ground, a, b, far: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) }; });
    const best = got.reduce((m, n) => (n.far > m.far ? n : m)), darker = got.some((n) => n.b < n.a), lighter = got.some((n) => n.b > n.a);
    return [best.far, darker && lighter ? 1 : Math.min(...got.map((n) => n.far)), best.ground, best.ink];
  };

  // ---- the words that stand on the page --------------------------------------------------------------------------------
  const OURS = ".athena-voice,script,style,title,option,noscript,template,.sr-only,.visually-hidden,[data-sr]";
  /** The boxes around an element that hide what is larger than they are, each asked once in a look. */
  let boxes_ = new Map();
  const around = (p) => { if (!p || p === document.body || p === document.documentElement) return []; if (!boxes_.has(p)) { const s = getComputedStyle(p), up = around(p.parentElement); boxes_.set(p, s.overflowX !== "visible" || s.overflowY !== "visible" ? [{ b: p.getBoundingClientRect(), x: s.overflowX, y: s.overflowY }, ...up] : up); } return boxes_.get(p); };
  const rolls = (v) => v === "auto" || v === "scroll";
  const texts = () => {
    // a paper stands in a room of its own (bridge.js); its words are read like any others, but they are made for print
    const out = [], rooms = [document.body, ...[...document.querySelectorAll(".a-sheet")].map((e) => e.shadowRoot?.querySelector(".sheet"))].filter(Boolean);
    for (const room of rooms) for (const walk = document.createTreeWalker(room, NodeFilter.SHOW_TEXT); walk.nextNode();) {
      const n = walk.currentNode, p = n.parentElement, t = sq(n.data), paper = room !== document.body;
      if (!t || !p || p.closest(OURS) || !seen(p)) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const r = range.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(p), svg = p instanceof SVGElement, m = svg && p.getScreenCTM ? p.getScreenCTM() : null;
      if (cs.clipPath !== "none" && r.width < 4) continue;
      out.push({ n, p, t, r, cs, svg, paper, size: parseFloat(cs.fontSize) * (m ? Math.hypot(m.a, m.b) : 1), rects: [...range.getClientRects()].filter((q) => q.width > 1 && q.height > 1) });
    }
    return out;
  };
  /** What is left of a line of words once every box around it has hidden its part; a line's box is taller than its letters. */
  const left = (x, q) => { const d = Math.min(x.size * 0.22, (q.bottom - q.top) * 0.22); let [l, r, t, b] = [q.left, q.right, q.top + d, q.bottom - d]; for (const { b: c } of around(x.p)) { l = Math.max(l, c.left); r = Math.min(r, c.right); t = Math.max(t, c.top); b = Math.min(b, c.bottom); } return r - l > 1 && b - t > 1 ? { l, r, t, b } : null; };
  /** Something opaque lies over the middle of it: a card that is open. */
  /** What lies over a page on a ground of its own (a day picker, a card) stands beside its words, and hides some of them. */
  const afloat = (x, y) => { for (let e = x.p; e && !e.contains(y.p); e = e.parentElement) { const s = getComputedStyle(e); if (/absolute|fixed/.test(s.position) && colour(s.backgroundColor)[3] > 0.85) return true; } return false; };
  const covered = (x, q) => { const cx = (q.l + q.r) / 2, cy = (q.t + q.b) / 2, top = x.p.getRootNode().elementFromPoint(cx, cy); if (!top || top === x.p || top.contains(x.p) || x.p.contains(top) || x.cs.pointerEvents === "none") return false; for (let e = top; e && !e.contains(x.p); e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none" || colour(s.backgroundColor)[3] > 0.85) return true; } return false; };

  /** The words stand out of the box that is drawn around them. */
  const painted = (e) => { const s = getComputedStyle(e); return s.backgroundImage !== "none" || colour(s.backgroundColor)[3] > 0.05 || ["Left", "Right"].every((w) => parseFloat(s[`border${w}Width`]) > 0 && s[`border${w}Style`] !== "none" && colour(s[`border${w}Color`])[3] > 0.05); };
  const spills = (x) => { for (let e = x.p, i = 0; e && e !== document.body && i < 5; e = e.parentElement, i++) { const s = getComputedStyle(e); if (rolls(s.overflowX) || rolls(s.overflowY) || s.overflowX !== "visible") return false; if (!/^(inline|contents)$/.test(s.display) && painted(e)) { const b = e.getBoundingClientRect(); return Math.max(x.r.right - b.right, b.left - x.r.left) > 3 || Math.max(x.r.bottom - b.bottom, b.top - x.r.top) > x.size * 0.5; } if (/^(absolute|fixed)$/.test(s.position)) return false; } return false; };
  const block = (e) => { while (e.parentElement && /^(inline|contents)$/.test(getComputedStyle(e).display)) e = e.parentElement; return e; };
  /** Words that stand on the strokes of a drawing: how much of the box behind the letters is painted. The empty part of a
   *  drawing, and the light around a lamp, are no strokes. On the pages kept so far it was 0.15 and more, or under 0.01. */
  const overArt = (boxes) => [...document.querySelectorAll("canvas[data-art]")].filter(seen).flatMap((c) => {
    const at = c.getBoundingClientRect(), kx = c.width / at.width, ky = c.height / at.height, brush = c.getContext("2d");
    return boxes.flatMap(({ x, q }) => {
      const l = Math.max(q.l, at.left), t = Math.max(q.t, at.top), w = Math.min(q.r, at.right) - l, h = Math.min(q.b, at.bottom) - t;
      if (w < 4 || h < 4) return [];
      const { data } = brush.getImageData((l - at.left) * kx, (t - at.top) * ky, Math.max(1, w * kx), Math.max(1, h * ky));
      let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 90) n++;
      return n / (data.length / 4) > 0.05 ? [x] : [];
    });
  });
  /** The names a page may draw words in, by what they are worth in this light: whoever mends it writes names and never a colour. */
  const NAMES = ["ink", "ink-2", "ink-3", "faint", "accent", "on-accent", "you", "good", "warn", "bad", "sky", "amber", "rose", "mint", "violet", "sand", "ground", "rule-3", "rule-2", "rule"];
  const inks = () => { const s = getComputedStyle(document.documentElement), out = new Map(); for (const n of NAMES) { const c = hexed(colour(s.getPropertyValue(`--${n}`).trim())); if (!out.has(c)) out.set(c, `--${n}`); } return out; };
  const spot = (e) => { const own = (x) => `${x.tagName.toLowerCase()}${[...x.classList].slice(0, 2).map((c) => `.${c}`).join("")}`, up = e.parentElement?.closest("[class],[data-list],[id]"); return up && up !== document.body && !/^a-/.test(up.id || up.className) ? `${own(e)} in ${up.id ? `#${up.id}` : own(up)}` : own(e); };
  /** Words too near to what is behind them: 4.5 to 1, and 3 for large ones. At the beginning, the middle and the end of each line, and
   *  down the whole of a view that is longer than the window. Of what stands over a picture or a run of colours it says that nobody
   *  measured it, unless even the best or the worst place of that run settles it. */
  const POINTS = 1200, SCREENS = 4;
  const pales = (all) => {
    const pale = [], unsure = [], told = new Set(), names = inks(), left_ = new Set(all.filter((x) => !x.p.closest(":disabled,[aria-disabled=true]")));
    for (const e of document.querySelectorAll("input,select,textarea")) { // what stands in a field is no text of the page
      if (!seen(e) || e.disabled || e.closest(OURS) || /^(checkbox|radio|range|hidden|color)$/.test(e.type)) continue;
      const t = e.tagName === "SELECT" ? e.selectedOptions[0]?.text : e.value || e.placeholder; if (!sq(t)) continue;
      const cs = e.tagName !== "SELECT" && !e.value ? getComputedStyle(e, "::placeholder") : getComputedStyle(e);
      left_.add({ p: e, t: sq(t), cs, size: parseFloat(cs.fontSize) });
    }
    // what lets a press through is behind the words or over them all the same
    const sheet = new CSSStyleSheet(), sheets = document.adoptedStyleSheets; sheet.replaceSync("*{pointer-events:auto!important}");
    const view = [...document.querySelectorAll(".a-view")].filter(seen).at(-1) ?? document.scrollingElement, from = view?.scrollTop ?? 0;
    let points = 0;
    const one_ = (x) => {
      const lines_ = x.n ? (() => { const r = document.createRange(); r.selectNodeContents(x.n); return [...r.getClientRects()].filter((q) => q.width > 1 && q.height > 1); })() : [x.p.getBoundingClientRect()];
      const boxes = lines_.map((q) => left({ ...x, r: q }, q)).filter((q) => q && (q.t + q.b) / 2 > 0 && (q.t + q.b) / 2 < innerHeight && q.r > 0 && q.l < innerWidth); if (!boxes.length) return;
      left_.delete(x);
      const bold = +x.cs.fontWeight >= 700, need = x.size >= 24 || (bold && x.size >= 18.6) ? 3 : 4.5, ink = [...colour(x.svg ? x.cs.fill : x.cs.webkitTextFillColor || x.cs.color)];
      if (x.svg) ink[3] *= +x.cs.fillOpacity;
      if (/\btext\b/.test(x.cs.backgroundClip) || x.cs.mixBlendMode !== "normal") return void unsure.push(short(x.t, 30));
      let bad = null, open = false;
      for (const q of boxes.slice(0, 4)) for (const cx of x.n ? new Set([q.l + Math.min((q.r - q.l) / 2, 6), (q.l + q.r) / 2, q.r - Math.min((q.r - q.l) / 2, 6)].map(Math.round)) : [q.l + Math.min((q.r - q.l) / 2, 24)]) {
        if (points++ > POINTS) return;
        const got = apart(x.p, ink, cx, (q.t + q.b) / 2); if (!got) continue;
        if (got === "unsure") open = true;
        else if (got[0] < need - 0.05) { if (!bad || got[0] < bad[0]) bad = got; }
        else if (got[1] < need - 0.05) open = true;
      }
      if (!bad) return void (open && unsure.push(short(x.t, 30)));
      const [far, , ground, seen_] = bad, name = names.get(hexed(ink)), faded = hexed(seen_) !== hexed(ink), sort = `${spot(x.p)} ${hexed(seen_)} ${hexed(ground)}`;
      if (told.has(sort)) return; // forty rows are one fault
      told.add(sort);
      pale.push(`"${short(x.t, 40)}" (${spot(x.p)}): ${name ?? hexed(ink)}${faded ? `, faded to ${hexed(seen_)}` : name ? ` ${hexed(ink)}` : ""}, on ${hexed(ground)} is ${far.toFixed(2)}:1, ${need}:1 is needed`);
    };
    try {
      document.adoptedStyleSheets = [...sheets, sheet];
      for (let screen = 0; screen < SCREENS && left_.size && points < POINTS; screen++) {
        if (screen) { const was = view.scrollTop; view.scrollTo({ top: from + screen * innerHeight * 0.85, behavior: "instant" }); if (view.scrollTop === was) break; }
        boxes_ = new Map(); for (const x of [...left_]) one_(x);
      }
    } finally { document.adoptedStyleSheets = sheets; if (view && view.scrollTop !== from) view.scrollTo({ top: from, behavior: "instant" }); boxes_ = new Map(); }
    return { pale, unsure };
  };
  const words = (all) => {
    boxes_ = new Map();
    const small = [], marks = [], cut = [], broken = [], lying = [], bad = [], raw = [];
    for (const x of all) {
      const isWords = /\p{L}{3}/u.test(x.t) && x.t.length > 5;
      if (x.paper) { /* on paper a point is a point */ } else if (isWords && x.size < 14.95) small.push(`${short(x.t)} (${x.size.toFixed(1)} px)`); else if (!isWords && x.size < 12.95) marks.push(`${short(x.t)} (${x.size.toFixed(1)} px)`);
      if (BAD.test(x.t)) bad.push(short(x.t));
      if (RAW.test(x.t)) raw.push(short(x.t));
      if (x.rects.length > 1 && !x.svg && x.cs.hyphens !== "auto") { const range = document.createRange(); for (const m of x.n.data.matchAll(/[\p{L}\p{N}'’]{4,}/gu)) { range.setStart(x.n, m.index); range.setEnd(x.n, m.index + m[0].length); const tops = [...range.getClientRects()].filter((q) => q.width > 1).map((q) => q.top); if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > x.size * 0.6) broken.push(m[0]); } }
      let gone = false;
      for (const { b, x: ox, y: oy } of around(x.p)) {
        if (x.r.left >= b.right || x.r.right <= b.left || x.r.top >= b.bottom || x.r.bottom <= b.top) { gone = true; break; }
        if ((Math.max(x.r.right - b.right, b.left - x.r.left) > 1.5 && !rolls(ox)) || (Math.max(x.r.bottom - b.bottom, b.top - x.r.top) > x.r.height * 0.3 && !rolls(oy))) { cut.push(short(x.t)); break; }
        if (rolls(ox) || rolls(oy)) break;
      }
      if (gone) continue;
      const out_ = !x.svg && !x.paper && spills(x); if (out_) cut.push(`out of its box: ${short(x.t)}`);
      if (x.r.right > innerWidth + 1.5 && x.r.left < innerWidth && !x.p.closest("[data-list]")?.matches?.(":popover-open")) { if (!around(x.p).some((a) => rolls(a.x))) cut.push(`past the edge: ${short(x.t)}`); }
    }
    const boxes = all.slice(0, 1500).flatMap((x) => x.rects.map((q) => ({ x, q: left(x, q) }))).filter((y) => y.q && y.q.b > 0 && y.q.t < innerHeight).sort((a, b) => a.q.t - b.q.t), area = (q) => (q.r - q.l) * (q.b - q.t);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length && boxes[j].q.t < boxes[i].q.b; j++) {
      const a = boxes[i], b = boxes[j]; if (a.x.p === b.x.p) continue;
      const w = Math.min(a.q.r, b.q.r) - Math.max(a.q.l, b.q.l), h = Math.min(a.q.b, b.q.b) - Math.max(a.q.t, b.q.t);
      if (w > 2 && h > 2 && w * h > 0.08 * Math.min(area(a.q), area(b.q)) && !covered(a.x, a.q) && !covered(b.x, b.q)) {
        const both = { l: Math.max(a.q.l, b.q.l), r: Math.min(a.q.r, b.q.r), t: Math.max(a.q.t, b.q.t), b: Math.min(a.q.b, b.q.b) }; // what covers a long line may hide its end only
        if (!covered(a.x, both) && !covered(b.x, both)) lying.push(`${short(a.x.t, 30)} / ${short(b.x.t, 30)}`);
      }
      // two labels on one line with nothing between them are read as one word
      else if (h > 0.6 * Math.min(a.q.b - a.q.t, b.q.b - b.q.t) && w > -0.2 * Math.min(a.x.size, b.x.size) && w <= 14 && [a, b].every((y) => /\p{L}{3}/u.test(y.x.t)) && block(a.x.p) !== block(b.x.p) && !afloat(a.x, b.x) && !afloat(b.x, a.x) && !covered(a.x, a.q) && !covered(b.x, b.q)) lying.push(`${short(a.x.t, 30)} runs into ${short(b.x.t, 30)}`);
    }
    for (const x of overArt(boxes)) lying.push(`${short(x.t, 30)} stands over the drawing`);
    return { small, marks, cut, broken, lying, ...pales(all), bad, raw };
  };

  // ---- the controls -----------------------------------------------------------------------------------------------------
  const CONTROLS = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role="button"],[role="slider"],[role="separator"],[contenteditable=""],[contenteditable="true"],[tabindex="0"],[draggable="true"]';
  const controls = () => [...document.querySelectorAll(CONTROLS)].filter((e) => seen(e) && !e.disabled && e.getAttribute("aria-disabled") !== "true");
  const named = (e) => sq(e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") || "").split(" ").map((i) => document.getElementById(i)?.textContent ?? "").join(" ") || (e.tagName === "SELECT" ? "" : e.textContent) || [...(e.labels ?? [])].map((l) => l.textContent).join(" ") || e.title || e.placeholder || (/^(button|submit)$/.test(e.type) ? e.value : "") || e.querySelector?.("img[alt],svg title")?.textContent);
  const typed = (e) => e.isContentEditable || e.tagName === "TEXTAREA" || (e.tagName === "INPUT" && !/^(checkbox|radio|range|button|submit|color|file|date|time|month|week|datetime-local)$/.test(e.type));
  const sort = (e) => [e.tagName, e.type || "", String(e.className?.baseVal ?? e.className ?? "").split(/\s+/).filter((c) => c && !/^(is|on|set|hot|open|done|now|sel|cur|active)$/.test(c)).sort().join("."), ...[...e.attributes].filter((a) => /^data-/.test(a.name) && !/^data-(told|now|assumed|carried)$/.test(a.name)).map((a) => `${a.name}=${a.value.split(/[-:/]|\d/)[0].slice(0, 14)}`), e.closest('[role="dialog"],dialog,[popover]') ? "card" : ""].join("|");
  const sig = () => { const count = {}; return controls().map((e) => { const s = sort(e), n = (count[s] = (count[s] ?? -1) + 1); return { e, sort: s, n, name: short(named(e), 60), typed: typed(e), row: !!e.closest("[data-record]"), of: e.closest("[data-record]")?.dataset.record, digits: e.type === "number", tag: e.tagName, drag: !!e.__drag || e.draggable === true }; }); };
  const find = ({ sort: s, n, name }) => { const all = sig().filter((c) => c.sort === s); return (all.find((c) => c.name === name && c.n === n) ?? all.find((c) => c.name === name) ?? all[n])?.e ?? null; };

  /** On a fresh copy it may stand a moment later than the page itself. */
  const seek = async (on) => { let e = find(on); for (let i = 0; !e && i < 10; i++) { await wait(100); e = find(on); } return e; };
  /** A field beside it is empty: there is nothing to give yet, and everybody sees that. */
  const waits = (e) => { for (let a = e.parentElement, i = 0; a && a !== document.body && i < 2; a = a.parentElement, i++) { const f = [...a.querySelectorAll("input,textarea")].filter((x) => typed(x) && seen(x)); if (f.length) return f.some((x) => !x.value); } return false; };

  /** Something of hers acts on a press, and the keyboard does not come to it or cannot press it. */
  const GROUPS = '[role="tablist"],[role="listbox"],[role="grid"],[role="toolbar"],[role="menu"],[role="radiogroup"],[role="tree"]';
  const keyless = () => [...document.querySelectorAll("body *")].filter((e) => {
    if (e.matches("html,body,main,label,option,svg *:not(g):not(a)") && !e.onclick) return false;
    if (e.matches("button,a[href],input,select,textarea,summary")) return e.tabIndex < 0 && !e.disabled && e.type !== "hidden" && !e.closest(GROUPS) && ![...(e.parentElement?.children ?? [])].some((x) => x !== e && x.tagName === e.tagName && x.tabIndex === 0) && seen(e);
    if (!(e.onclick || hears.click.has(e)) || e.__drag || e.draggable === true || e.parentElement?.closest(CONTROLS) || e.querySelector(CONTROLS) || !seen(e) || !sq(e.textContent || e.getAttribute("aria-label"))) return false;
    return e.tabIndex < 0 || !(e.onkeydown || e.onkeyup || hears.key.has(e) || e.matches("[data-opens],[data-takes]"));
  }).map((e) => short(named(e), 50));
  /** A control that can be seen, and at its middle something that cannot be seen is pressed instead. */
  const veiled = () => controls().filter((e) => {
    const r = [...e.getClientRects()].sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; // of words on two lines the middle lies beside them
    if (r.width < 4 || r.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight || e.matches("[tabindex]:not(button,a,input,select,textarea,[role])")) return false;
    if (around(e.parentElement).some(({ b }) => x < b.left || x > b.right || y < b.top || y > b.bottom)) return false;
    const t = document.elementFromPoint(x, y);
    if (!t || t === e || e.contains(t) || t.closest("label")?.contains(e) || [...(e.labels ?? [])].some((l) => l.contains(t))) return false;
    if (t.contains(e)) { // what a box around it cuts off lies under nothing; `cut` tells of it
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a), b = a.getBoundingClientRect(), l = b.left + a.clientLeft, u = b.top + a.clientTop; if (s.display !== "inline" && (s.overflowX !== "visible" && (x < l || x > l + a.clientWidth) || s.overflowY !== "visible" && (y < u || y > u + a.clientHeight))) return false; }
      return !(e instanceof SVGElement);
    }
    for (let a = t; a && !a.contains(e); a = a.parentElement) if (getComputedStyle(a).opacity > 0.05 && (painted(a) || (a !== e && sq(a.innerText)) || a.matches("img,svg,canvas,video") || a instanceof SVGElement)) return false;
    return true;
  }).map((e) => short(named(e) || e.tagName, 50));

  // ---- numbers, days and the way the words run -----------------------------------------------------------------------------
  /** A number that stands alone as if it were a figure, and is none: no signed one, nothing of a record, no count of anything. */
  const bare = (all) => {
    const known = new Set(), add = (v) => { if (typeof v === "number") for (const n of [v, Math.round(v), Math.round(v * 10) / 10, Math.round(v * 100) / 100, Math.round(v * 100)]) known.add(Math.abs(n)); };
    const rows = [...In.rows().values()], kinds = {};
    for (const f of In.now().values()) add(f.value);
    for (const r of rows) { kinds[r.kind] = (kinds[r.kind] ?? 0) + 1; for (const v of Object.values(r.fields)) { add(v); if (typeof v === "string") for (const n of v.match(/\d+(?:[.,]\d+)?/g) ?? []) add(Number(n.replace(",", "."))); } }
    for (const k in kinds) add(kinds[k]);
    for (const l of In.set.lists) try { add(ruled(l.key).length); } catch { /* a list of one day */ }
    for (const box of document.querySelectorAll("[data-list]")) { const [k, d] = box.dataset.list.split(":"); try { if (In.set.lists.find((l) => l.key === k)?.states) add(ruled(k, d || undefined).length); } catch { /* `lists` says it */ } }
    const alone = (x) => /^[−-]?\d{1,3}(?:[,.\u00a0\u202f ]\d{3})*(?:[.,]\d{1,2})?$/.test(x.t) || /^[−-]?\d+$/.test(x.t);
    return all.filter((x) => alone(x) && !x.paper && !/^20\d\d$/.test(x.t) && !x.p.closest("[data-record],[data-figure],[data-day],[data-says],button,input,select,textarea,time,ol,svg,.athena-day,.a-table .a-sum,[aria-hidden=true]")).filter((x) => { // (the sum under a table is the frame's)
      const n = Math.abs(num(x.t)); if (known.has(n) || !Number.isFinite(n)) return false;
      // the days of a month, the hours of a day: a row of them, each alone or with a word
      for (let row = x.p.parentElement, i = 0; row && i < 2; row = row.parentElement, i++) if ([...row.children].filter((c) => /(^|\D)\d{1,2}$/.test(sq(c.textContent)) && sq(c.textContent).length < 14).length > 3) return false;
      return true;
    }).map((x) => `${x.t}${x.p.parentElement ? ` (in "${short(x.p.parentElement.innerText ?? "", 40)}")` : ""}`);
  };
  const shifted = (d, by) => new Date(Date.parse(d) + by * 864e5).toISOString().slice(0, 10);
  /** The day is said there, its month in a word. */
  const dayIn = (words_, d) => { const t = words_.toLowerCase(), [, m, n] = d.split("-").map(Number); return MONTHS.some(([w, i]) => i === m && (new RegExp(`(^|\\D)0?${n}\\.?\\s*(?:de |of )?${w}`).test(t) || new RegExp(`${w}\\.?\\s*0?${n}(\\D|$)`).test(t))); };
  /** The days that are written on the row of a record: none is its own, and one is the day before or after it. */
  const beside = (all) => {
    const rows = new Map(); for (const x of all) { const id = x.p.closest("[data-record]")?.dataset.record; if (id && !x.paper) rows.set(id, `${rows.get(id) ?? ""} | ${x.t}`); }
    const out = [];
    for (const [id, words_] of rows) {
      const r = In.rows().get(id), kind = In.set.kinds.find((k) => k.key === r?.kind); if (!kind || kind.fields.some((f) => f.type === "rhythm")) continue;
      const own = kind.fields.filter((f) => f.type === "day").map((f) => r.fields[f.key]).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d ?? "")); if (!own.length) continue;
      const says = (d) => dayIn(words_, d);
      for (const d of own) { if (own.some(says)) break; const near = [shifted(d, -1), shifted(d, 1)].find((x) => says(x) && x !== In.today()); if (near) { out.push(`${short(titleOf(r) || id, 30)}: ${near} instead of ${d}`); break; } }
    }
    return out;
  };
  /** A day the whole project holds to, named beside the day before or after it. */
  const besideValue = (all) => {
    const days = In.set.values.filter((v) => v.type === "day").map((v) => ({ ...v, day: In.rows().get(`value:${v.key}`)?.fields.value })).filter((v) => /^\d{4}-\d\d-\d\d$/.test(v.day ?? ""));
    const own = new Set([In.today(), ...days.map((v) => v.day), ...[...In.rows().values()].flatMap((r) => Object.values(r.fields)).filter((d) => typeof d === "string")]);
    return days.flatMap(({ key, day }) => all.filter((x) => !x.paper && !x.p.closest("[data-record]") && holds(x.t.toLowerCase(), key.replaceAll("_", " ").toLowerCase()) && !dayIn(x.t, day)).flatMap((x) => { const near = [shifted(day, -1), shifted(day, 1)].find((d) => dayIn(x.t, d) && !own.has(d)); return near ? [`${short(x.t, 40)}: ${near} instead of ${day}`] : []; }));
  };
  /** A number typed beside the name of a signed figure, which is another one. */
  const typedFigure = (all) => {
    const named_ = In.set.figures.flatMap((f) => { const now = In.now().get(f.key); return now && typeof now.value === "number" && (f.label ?? "").length > 7 ? [{ label: f.label.toLowerCase(), value: now.value }] : []; });
    return one(all.filter((x) => !x.paper).map((x) => block(x.p))).flatMap((b) => {
      if (b.closest("[data-record],[data-figure],button") || b.querySelector("[data-figure],input,select,textarea,button")) return [];
      const t = sq(b.innerText ?? ""), low = t.toLowerCase(), f = named_.filter((x) => holds(low, x.label)).sort((a, c) => c.label.length - a.label.length)[0];
      if (!f || t.length > f.label.length + 60) return [];
      const said = (low.replace(f.label, " ").match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => Number(n.replace(",", ".")));
      return said.length === 1 && Math.abs(said[0] - Math.abs(f.value)) >= 1 ? [`"${short(t, 60)}" says ${said[0]}, the signed figure of that name is ${Math.round(f.value * 100) / 100}`] : [];
    });
  };
  /** Words that are read from the right, laid from the left. */
  const turned = (all) => all.filter((x) => !x.paper && !x.svg && /[\p{Script=Arabic}\p{Script=Hebrew}]{3}/u.test(x.t) && !/[A-Za-z]{3}/.test(x.t)).filter((x) => getComputedStyle(block(x.p)).direction === "ltr" || (getComputedStyle(block(x.p)).textAlign === "left")).map((x) => short(x.t, 40));

  // ---- the hand ------------------------------------------------------------------------------------------------------------
  const fire = (e, E, type, more = {}) => { const ev = new E(type, { bubbles: true, cancelable: true, composed: true, view: window, ...more }); Object.defineProperty(ev, "athenaTry", { value: true }); return e.dispatchEvent(ev); };
  const middle = (e) => { e.scrollIntoView({ block: "nearest", inline: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const point = (x, y, more = {}) => ({ clientX: x, clientY: y, button: 0, buttons: 1, detail: 1, pointerId: 7, pointerType: "mouse", isPrimary: true, ...more });
  const STANDS = "button,a[href],input,select,textarea,summary,[tabindex],[contenteditable]";
  const hit = (x, y, more = {}) => { if (!more.again) In.rested(); const e = document.elementFromPoint(x, y); if (!e) return; In.stand(e.closest(STANDS)); fire(e, PointerEvent, "pointerdown", point(x, y)); fire(e, MouseEvent, "mousedown", point(x, y)); const f = document.elementFromPoint(x, y) ?? e; fire(f, PointerEvent, "pointerup", point(x, y, { buttons: 0 })); fire(f, MouseEvent, "mouseup", point(x, y, { buttons: 0 })); if (f === e || f.contains(e) || e.contains(f)) fire(f.contains(e) ? f : e, MouseEvent, "click", point(x, y, { buttons: 0 })); };
  const key = (e, k) => { const o = { key: k, code: k === " " ? "Space" : k }; const go = fire(e, KeyboardEvent, "keydown", o); fire(e, KeyboardEvent, "keyup", o); return go; };
  const enter = (e, w) => {
    fire(e, FocusEvent, "focusin"); fire(e, FocusEvent, "focus", { bubbles: false });
    key(e, w ? w.at(-1) : "Backspace");
    if (e.isContentEditable) e.textContent = w; else Object.getOwnPropertyDescriptor(e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set.call(e, w);
    fire(e, InputEvent, "input", { data: w });
    const go = key(e, "Enter");
    fire(e, Event, "change");
    if (go && e.form && e.isConnected && e.tagName !== "TEXTAREA") { const b = e.form.querySelector("button:not([type=button]),input[type=submit]"); if (b) hit(...middle(b)); else fire(e.form, SubmitEvent, "submit"); }
    if (e.isConnected) { fire(e, FocusEvent, "blur", { bubbles: false }); fire(e, FocusEvent, "focusout"); }
  };

  // ---- what was written ------------------------------------------------------------------------------------------------------
  const whole = () => new Map([...In.rows()].map(([id, r]) => [id, JSON.stringify(Object.entries(r.fields).sort(([a], [b]) => (a < b ? -1 : 1)))]));
  const moved = (a, b) => ({ changed: [...b.keys()].filter((id) => a.has(id) && a.get(id) !== b.get(id)), made: [...b.keys()].filter((id) => !a.has(id)), gone: [...a.keys()].filter((id) => !b.has(id)) });
  /** The choices of a record that were changed, in words. */
  const chosen = (before, of) => { const r = In.rows().get(of), kind = In.set.kinds.find((k) => k.key === r?.kind), old = new Map(JSON.parse(before.get(of) ?? "[]")); return (kind?.fields ?? []).filter((f) => f.type === "choice" && r.fields[f.key] && r.fields[f.key] !== old.get(f.key)).map((f) => `${f.label ?? f.key}: ${r.fields[f.key]}`); };
  /** New records of one kind that are the same in every word; two values are two things, whatever they hold. */
  const twins = (made, now) => made.filter((id, i) => !id.startsWith("value:") && made.slice(0, i).some((o) => o.split(":")[0] === id.split(":")[0] && now.get(o) === now.get(id))).map((id) => short(titleOf(In.rows().get(id)) || id, 40));
  /** The fields that are written together, and what stands beside them: their form, or the nearest box that holds a button too. */
  const group = (e) => { let a = e.form ?? e.parentElement; for (let i = 0; !e.form && i < 4 && a && a !== document.body && !a.querySelector("button,select"); i++) a = a.parentElement; return a ?? document.body; };
  const put = (e, w) => {
    In.stand(e); fire(e, FocusEvent, "focusin"); fire(e, FocusEvent, "focus", { bubbles: false }); key(e, w.at(-1));
    if (e.isContentEditable) e.textContent = w; else Object.getOwnPropertyDescriptor(e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set.call(e, w);
    fire(e, InputEvent, "input", { data: w });
  };
  const leave = (e) => { if (!e.isContentEditable) fire(e, Event, "change"); fire(e, FocusEvent, "blur", { bubbles: false }); fire(e, FocusEvent, "focusout"); };
  const choose = (e, i) => { In.stand(e); e.selectedIndex = i; fire(e, Event, "input"); fire(e, Event, "change"); };
  const none = (m) => !m.changed.length && !m.made.length && !m.gone.length;
  /** All that can be seen of the page, but for what the eye does not tell from before. */
  const face = () => [document.documentElement.className, document.body.outerHTML, ...[...document.querySelectorAll("input,select,textarea")].map((e) => `${e.value}|${e.checked}`), ...[...document.querySelectorAll("body, body *")].flatMap((e, i) => (e.scrollTop || e.scrollLeft ? [`${i}|${e.scrollTop}|${e.scrollLeft}`] : [])), scrollY, In.views().at, document.querySelectorAll(":popover-open,dialog[open]").length].join("\n");
  const lines = () => one(texts().map((x) => x.t));
  /** The same words may stand on ten rows: one row fewer that says them is a change too. */
  const counted = () => { const m = new Map(); for (const x of texts()) m.set(x.t, (m.get(x.t) ?? 0) + 1); return m; };

  // ---- signed lists and figures --------------------------------------------------------------------------------------------------
  const ruled = (key, day) => In.rules.shown(In.set, In.recs(), In.today(), key, day);
  const lists = () => {
    const out = [];
    for (const box of document.querySelectorAll("[data-list]")) {
      if (!seen(box)) continue;
      const [key, day] = box.dataset.list.split(":"), spec = In.set.lists.find((l) => l.key === key);
      if (!spec) { out.push(`"${key}" is on the page as a signed list, and there is none of that name`); continue; }
      const ought = ruled(key, day || undefined), mine = (e) => e.closest("[data-list]") === box, text = sq(box.innerText ?? box.textContent), says = spec.label ?? key;
      if (spec.days) { const days = one([...box.querySelectorAll("[data-day]")].filter((e) => seen(e) && mine(e)).map((e) => e.dataset.day)); if (!days.length) continue; const more = days.filter((d) => !ought.includes(d)); if (more.length) out.push(`"${says}" shows ${more.slice(0, 3).join(", ")}, which its rule does not give`); continue; }
      const ids = one([...(box.dataset.record ? [box] : []), ...box.querySelectorAll("[data-record]")].filter((e) => seen(e) && (e === box || mine(e))).map((e) => e.dataset.record).filter((id) => id.startsWith(`${spec.kind}:`)));
      const rows = ought.map((r) => In.rows().get(idOf(r))).filter(Boolean), want = rows.map(idOf), name = (id) => short(titleOf(In.rows().get(id) ?? { kind: "", fields: {} }) || id, 30);
      // rows that do not say which record they are go by their words; the words on the row of another one are that one's
      const free = sq(texts().filter((x) => box.contains(x.p) && !ids.includes(x.p.closest("[data-record]")?.dataset.record)).map((x) => x.t).join(" "));
      const there = (id) => ids.includes(id) || (titleOf(In.rows().get(id)).length > 2 && free.includes(titleOf(In.rows().get(id))));
      const less = want.filter((id) => !there(id)), more = ids.filter((id) => !want.includes(id)), said = texts().filter((x) => box.contains(x.p) && !x.p.closest("[data-record]")).flatMap((x) => x.t.match(/\d+/g) ?? []).map(Number);
      if (more.length) out.push(`"${says}" shows ${more.slice(0, 3).map(name).join(", ")}, which its rule does not give`);
      // a list may show its first ones and say how many more there are
      const whole_ = In.listWords(key, want.length); // the list's own sentence, in its box or right beside it
      if (less.length && !(whole_ && sq((box.parentElement ?? box).innerText ?? "").includes(sq(whole_))) && !(said.includes(less.length) || (want.length > 12 && said.includes(want.length)))) out.push(`"${says}" leaves out ${less.slice(0, 3).map(name).join(", ")}${less.length > 3 ? ` and ${less.length - 3} more` : ""}, and says nothing of it`);
      const have = ids.filter((id) => want.includes(id)), right = want.filter((id) => have.includes(id));
      // the frame's own table that was sorted by a heading says so there, and stands in the order the person asked for
      const sorted = box.matches(".a-table") && box.querySelector("th[aria-sort]");
      if (!sorted && !more.length && have.length > 2 && have.join() !== right.join()) { const tops = have.map((id) => box.querySelector(`[data-record="${CSS.escape(id)}"]`)?.getBoundingClientRect().top ?? 0); if (tops.every((t, i) => !i || t >= tops[i - 1] - 1)) out.push(`"${says}" stands in another order than its rule: ${have.slice(0, 3).map(name).join(", ")} instead of ${right.slice(0, 3).map(name).join(", ")}`); }
    }
    return out;
  };
  const MONTHS = ["long", "short"].flatMap((m) => Array.from({ length: 12 }, (_, i) => [new Intl.DateTimeFormat(document.documentElement.lang || "en", { month: m, timeZone: "UTC" }).format(Date.UTC(2027, i, 15)).toLowerCase().replace(".", ""), i + 1]));
  const num = (w) => Number(w.replace("−", "-").replace(/[,\s\u00a0\u202f'’](?=\d{3})/g, "").replace(",", ".")), digits = (w) => (w.replace(/,(?=\d{3})/g, "").split(/[.,]/)[1] ?? "").length;
  /** The words stand for the value: a number as it is rounded there, a day in any usual writing or as so many days from now. */
  const stands = (text, v) => {
    const t = text.toLowerCase();
    if (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)) { const [, m, d] = v.split("-").map(Number), n = Math.round((Date.parse(v) - Date.parse(In.today())) / 864e5); return t.includes(v) || (Math.abs(n) < 2 && !/\d/.test(t)) || new RegExp(`(^|\\D)${Math.abs(n)}(\\D|$)`).test(t) || (new RegExp(`(^|\\D)0?${d}(\\D|$)`).test(t) && (MONTHS.some(([w, i]) => i === m && t.includes(w)) || new RegExp(`(^|\\D)0?${m}(\\D|$)`).test(t))); }
    // a month by its name; one more than eleven months away needs its year
    if (typeof v === "string" && /^\d{4}-\d\d$/.test(v)) {
      const [y, m] = v.split("-").map(Number), [ty, tm] = In.today().split("-").map(Number), far = Math.abs((y - ty) * 12 + m - tm) > 11, year = new RegExp(`(^|\\D)${y}(\\D|$)`).test(t), years = /(^|\D)(19|20)\d\d(\D|$)/.test(t);
      return t.includes(v) || ((year || (!far && !years)) && MONTHS.some(([w, i]) => i === m && new RegExp(`(^|\\P{L})${w}(\\P{L}|$)`, "u").test(t))) || new RegExp(`(^|\\D)0?${m}[./ ]+${y}(\\D|$)`).test(t);
    }
    if (typeof v !== "number") return t.includes(String(v).toLowerCase());
    const got = t.match(/[−-]?\d+(?:[.,\u00a0\u202f'’]\d+)*/g) ?? [];
    if (!got.length) return true; // "none", "nobody", or a drawing
    const times = [1, 100, 0.001, 60, 1 / 60, 1 / 24, 1 / 7]; // per cent, thousands, minutes and hours, days and weeks
    return got.some((g) => times.some((k) => Math.abs(Math.abs(num(g)) - Math.abs(v * k)) <= 0.5 * 10 ** -digits(g) + 1e-9)) || got.length > 1;
  };
  /** The words say this figure, in one of the ways the frame reads. */
  const says = (key, v, text) => stands(text, v) || stands(text, In.rounded(key, v)) || In.inWords(key, v) === text;
  /** Which figures and records stand in this view, by their mark, or by their name with their number beside it. */
  const shown = () => {
    const wordsOf = (e) => sq(e.innerText ?? e.textContent) || e.getAttribute("aria-label") || "", out = new Set(), all = texts().filter((x) => !x.paper);
    for (const e of [...document.querySelectorAll("[data-figure]")].filter(seen)) { const id = e.dataset.figure, f = In.now().get(id), text = wordsOf(e); if (f && text && (f.value === undefined || says(id.split(":")[0], f.value, text))) out.add(`figure ${id}`); }
    for (const e of [...document.querySelectorAll("[data-record]")].filter(seen)) out.add(`record ${e.dataset.record}`);
    const at = (name) => (name.length > 1 ? all.filter((x) => holds(x.t, name)) : []);
    for (const [id, r] of In.rows()) if (!out.has(`record ${id}`) && at(titleOf(r)).length) out.add(`record ${id}`);
    for (const [id, f] of In.now()) {
      const [key, ...of] = id.split(":"), r = of.length && [...In.rows().values()].find((o) => o.key === of.join(":"));
      if (out.has(`figure ${id}`) || f.value === undefined || !r) continue;
      // beside its name: within the smallest box around it that says a number at all, and no other of its kind
      const others = [...In.rows()].filter(([, o]) => o.kind === r.kind && o !== r).map(([, o]) => titleOf(o)).filter(Boolean);
      if (at(titleOf(r)).some((x) => { for (let e = x.p; e && e !== document.body; e = e.parentElement) { const text = wordsOf(e); if (others.some((o) => holds(text, o))) return false; if (/\d/.test(text.replace(titleOf(r), ""))) return says(key, f.value, text.replace(titleOf(r), "")); } return false; })) out.add(`figure ${id}`);
    }
    // one amount that stands there under another figure's name is there: "each of you gets €1,716", said three times by name
    const unit = (id) => In.set.figures.find((x) => x.key === id.split(":")[0])?.unit, there = [...out].filter((x) => x.startsWith("figure ")).map((x) => x.slice(7));
    for (const [id, f] of In.now()) if (!id.includes(":") && f.value !== undefined && unit(id) && there.some((o) => In.now().get(o)?.value === f.value && unit(o) === unit(id))) out.add(`figure ${id}`);
    return [...out].slice(0, 600);
  };
  const figures = () => one([...document.querySelectorAll("[data-figure]")].filter(seen).flatMap((e) => { const id = e.dataset.figure, f = In.now().get(id), key = id.split(":")[0], spec = In.set.figures.find((x) => x.key === key), text = sq(e.innerText ?? e.textContent) || e.getAttribute("aria-label") || ""; if (!spec) return [`"${id}" is on the page as a signed figure, and there is none of that name`]; if (!f) return []; if (f.value === undefined) return /^\W*\d+([.,]\d+)?\W*$/.test(text) ? [`"${spec.label ?? key}" is not known, and the page says "${short(text, 40)}"`] : []; return says(key, f.value, text) ? [] : [`"${spec.label ?? key}" is ${typeof f.value === "number" ? Math.round(f.value * 100) / 100 : f.value}, and the page says "${short(text, 40)}"`]; }));

  // ---- what is drafted and does not show it ------------------------------------------------------------------------------------------
  const LOOKS = ["backgroundColor", "backgroundImage", "color", "boxShadow", "opacity", "fontStyle", "fontWeight", "fill", "stroke", "strokeDasharray", "filter"];
  /** A line only where one is drawn: "0px none" and "3px none" are both nothing. */
  const drawnLine = (s, side) => (/none|hidden/.test(s[`${side}Style`]) || parseFloat(s[`${side}Width`]) === 0 || colour(s[`${side}Color`])[3] < 0.05 ? "" : [s[`${side}Style`], s[`${side}Width`], s[`${side}Color`]].join(" "));
  const LINES = ["outline", "borderTop", "borderBottom", "borderLeft", "borderRight"];
  const looks = (e) => [e, ...[...e.querySelectorAll("*")].slice(0, 12)].map((x) => ["", "::before", "::after"].map((w) => { const s = getComputedStyle(x, w || null); return w && s.content === "none" ? "" : [...LOOKS.map((k) => s[k]), ...LINES.map((l) => drawnLine(s, l)), s.textDecorationLine === "none" ? "" : s.textDecoration].join("~") + (w ? s.content : ""); }).join("^")).join("|");
  const unmarked = (stood) => {
    const out = [], all = sq(document.body.innerText);
    const bare = (e) => { if (!e.hasAttribute("data-assumed")) return true; if (In.drafted(e) && getComputedStyle(e, "::highlight(athena-draft)").textDecorationLine.includes("underline")) return false; const calm = [e, ...e.querySelectorAll("*")].slice(0, 13).map((x) => [x, x.style?.transition]); for (const [x] of calm) x.style?.setProperty("transition", "none", "important"); const on = looks(e); e.removeAttribute("data-assumed"); const offs = looks(e); e.setAttribute("data-assumed", ""); for (const [x, t] of calm) if (x.style) x.style.transition = t ?? ""; return on === offs; };
    // named in passing, in a sentence or on the row of something else, is not shown: "no date, Law for pharmacists"
    const own = (t, id) => stood.some((x) => x.t.includes(t) && x.t.length < t.length + 12 && [undefined, id].includes(x.p.closest("[data-record]")?.dataset.record));
    let left_ = 60; // of three hundred alike the first sixty tell
    for (const [id, r] of In.rows()) { if (!left_ || !r.guessed?.length || r.kind === "value") continue; const t = titleOf(r); if (t.length < 5 || !all.includes(t) || !own(t, id)) continue; left_--; const e = [...document.querySelectorAll(`[data-record="${CSS.escape(id)}"]`)].filter(seen); if (!e.length || e.every(bare)) out.push(short(t, 40)); }
    for (const e of document.querySelectorAll("[data-figure]")) { const f = In.now().get(e.dataset.figure); if (f?.assumed && f.value !== undefined && seen(e) && sq(e.textContent) && bare(e)) out.push(`the figure "${e.dataset.figure}"`); }
    return out;
  };

  /** A name as it stands there whole: "Chair 2" is not in "Chair 26". */
  const holds = (t, w) => { for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) if (!/[\p{L}\p{N}]/u.test(t[i - 1] ?? " ") && !/[\p{L}\p{N}]/u.test(t[i + w.length] ?? " ")) return true; return false; };

  /** Names out of the records that stand in the code: right today, wrong when the record changes. One the code compares with is
   *  told at once. Any other may be a phrase of the page's own that a record happens to be called by: whether it stands there when
   *  there is no such record is asked of the page without records (`says`). */
  /** Somebody who must not know stands among those to ask: on a list that is picked by a state every new record begins with. */
  const keptFrom = () => window.athena.kept_from.filter((k) => k.key).flatMap((k) => {
    const id = `${k.kind}:${k.key}`, r = In.rows().get(id), fields = In.set.kinds.find((x) => x.key === k.kind)?.fields ?? [], begun = new Set(fields.filter((f) => f.start !== undefined && r.fields[f.key] === f.start).map((f) => f.key));
    const asks = (where) => (where ?? []).some((c) => (c.any ? asks(c.any) : begun.has(c.field)));
    return In.set.lists.filter((l) => l.kind === k.kind && asks(l.where) && ruled(l.key).some((x) => idOf(x) === id)).map((l) => `${k.who} must not know of ${k.what} and is on "${l.label ?? l.key}"`);
  });
  const typedIn = () => {
    const code = [...document.scripts].map((s) => s.textContent).filter((t) => !t.includes("__athenaIn")).join("\n"), signed = JSON.stringify([In.set.kinds, In.set.values, In.set.figures, In.set.lists, In.promise]);
    const names = one([...In.rows().values()].filter((r) => r.kind !== "value").map(titleOf).filter((t) => t.length > 5 && /\s|\p{Lu}.*\p{Ll}/u.test(t) && !signed.includes(t))), quoted = (t) => ['"', "'", "`"].map((q) => `${q}${t}${q}`);
    const asked = names.filter((t) => quoted(t).some((q) => { for (let k = code.indexOf(q); k >= 0; k = code.indexOf(q, k + 1)) if (/[=!]==?\s*$|(?:includes|startsWith|indexOf)\(\s*$|\bcase\s*$/.test(code.slice(Math.max(0, k - 24), k)) || /^\s*[=!]==?/.test(code.slice(k + q.length, k + q.length + 6))) return true; return false; }));
    return { asked: asked.map((t) => short(t, 40)), names: names.filter((t) => !asked.includes(t) && (code.includes(t) || /\s/.test(t))) /* or in the markup */ };
  };

  const acts = { // `did`: what the one line heard while something was tried
    /** What is wrong is looked at a second time: a page that is still settling, or drawing itself again, is not a broken one. */
    async look({ first }) {
      const a = await acts.once({ first }), KEYS = Object.keys(a).filter((k) => Array.isArray(a[k]));
      if (!a.wide && KEYS.every((k) => !a[k].length)) return a;
      await wait(260);
      const b = await acts.once({ first });
      return { ...b, ...Object.fromEntries(KEYS.map((k) => [k, b[k].filter((t) => a[k].includes(t))])), wide: Math.min(a.wide, b.wide) };
    },
    async once({ first }) {
      await drawn(); settled();
      const all = texts(), w = words(all), root = document.documentElement, onPaper = In.views().at.startsWith("take:"); // on a paper the marks of the screen do not count
      return { ...Object.fromEntries(Object.entries(w).map(([k, l]) => [k, one(l).slice(0, 12)])), nameless: one(controls().filter((e) => !named(e)).map((e) => short(e.outerHTML, 70))).slice(0, 8), wide: Math.max(0, root.scrollWidth - innerWidth), ...(onPaper ? { lists: [], figures: [], unmarked: [] } : { lists: lists().slice(0, 6), figures: [...figures(), ...typedFigure(all)].slice(0, 6), unmarked: one(unmarked(all)).slice(0, 8) }), ...(first ? { keptFrom: keptFrom().slice(0, 6), typedIn: typedIn().asked.slice(0, 6), names: typedIn().names.slice(0, 40) } : { keptFrom: [], typedIn: [], names: [] }), keys: one(keyless()).slice(0, 8), veiled: one(veiled()).slice(0, 8), bare: one(bare(all)).slice(0, 6), beside: one([...beside(all), ...besideValue(all)]).slice(0, 6), turned: one(turned(all)).slice(0, 6), minus: lines().filter((t) => /(^|\s)[-−]\d+ (day|hour|week|month|min)|\bin [-−]\d/.test(t)).slice(0, 4), many: all.length, markup: document.title === "1" || document.querySelector("img[src=x]") ? ["a name with < and > in it became a part of the page"] : [] };
    },
    /** What can be opened from what stands there now, and what the page has at all. */
    async doors() { const v = In.views(); return { ...v, ids: one([...document.querySelectorAll("[data-opens],[data-takes]")].filter(seen).map((e) => e.dataset.opens ?? `take:${e.dataset.takes}`)) }; },
    async go({ path }) { while (In.views().at !== "home") In.up(); for (const id of path) In.open(id); await drawn(); return { at: In.views().at }; },
    /** Which of these names stand there, outside of what can be pressed. */
    async says({ names }) { await drawn(); const t = texts().filter((x) => !x.p.closest(CONTROLS)).map((x) => x.t); return { stand: names.filter((w) => t.some((x) => holds(x, w))) }; },
    /** What stands in the first view, from where to where, and what is only seen after scrolling. A list that scrolls within
     *  the page is none of it: only what moves most of the page counts. */
    async fits() {
      await drawn(); settled();
      const root = document.scrollingElement, wide = (p) => p.clientWidth >= innerWidth * 0.6 && p.scrollHeight - p.clientHeight > 4 && /auto|scroll/.test(getComputedStyle(p).overflowY);
      const floor = (e) => { let at = innerHeight; for (let p = e.parentElement; p; p = p.parentElement) if (p !== root && wide(p)) at = Math.min(at, p.getBoundingClientRect().top + p.clientHeight); return at; };
      const boxes = [...document.querySelectorAll("h1,h2,h3,[data-record],[data-figure],[data-list]")].filter(seen).filter((e) => !e.parentElement.closest("[data-record]"));
      const nameOf_ = (e) => { const h = /^H[1-3]$/.test(e.tagName) ? e : e.closest("section,article,aside,nav")?.querySelector("h1,h2,h3"); return short(h?.innerText ?? titleOf(In.rows().get(e.dataset.record) ?? { fields: {} }) ?? "", 40) || short(e.innerText, 40); };
      const at = boxes.map((e) => { const r = e.getBoundingClientRect(); return { e, name: nameOf_(e), top: Math.round(r.top + scrollY), foot: Math.round(r.bottom + scrollY), under: r.top + Math.min(r.height, 24) > floor(e) + 2 }; }).filter((x) => x.name);
      const parts = new Map(); for (const { name, top, foot } of at) { const p = parts.get(name); parts.set(name, p ? [Math.min(p[0], top), Math.max(p[1], foot)] : [top, foot]); }
      const moves = [root, ...document.querySelectorAll("body *")].filter((p) => p === root ? root.scrollHeight - innerHeight > 4 && getComputedStyle(root).overflowY !== "hidden" : wide(p)).reduce((n, p) => Math.max(n, p.scrollHeight - (p === root ? innerHeight : p.clientHeight)), 0);
      // a list with two of its kind in view and more of them further down goes on there, and everybody sees that it does
      const listOf = (e) => e.closest("[data-list],ul,ol,tbody") ?? e.parentElement, kind = (e) => e.dataset.record?.split(":")[0];
      const goes = at.filter((x) => x.under && kind(x.e) && at.filter((y) => !y.under && kind(y.e) === kind(x.e) && listOf(y.e) === listOf(x.e)).length > 1), names = (l) => one(l.map((x) => x.name)).slice(0, 40);
      const below = names(at.filter((x) => x.under && !goes.includes(x)));
      return { below: moves ? (below.length || goes.length || moves < 64 ? below : [`the last ${moves} px`]).slice(0, 8) : [], goes: moves ? names(goes) : [], stands: names(at.filter((x) => !x.under)), room: `(the page has ${innerHeight} px of height there${moves ? ` and scrolls by ${moves} px` : ""}): ${[...parts].slice(0, 12).map(([name, [top, foot]]) => `${name} ${top}-${foot}`).join(", ")}` };
    },
    /** Every value nobody has told is told once: a question that stays under the heading of the open ones, with its answer in it,
     *  is named. Where what is told already stands under that heading too, it is a list of everything, and that is all right. */
    async answered() {
      const heads = () => [...document.querySelectorAll("h1,h2,h3,h4,[data-opens]:not([data-record])")].filter((h) => seen(h) && !/[?؟]/.test(h.innerText)); // a heading that opens its view is a button
      const asked = (hs = heads()) => new Map([...document.querySelectorAll("b,strong,h3,h4,h5,span,p,label,legend,button,a,li,td,th,dt")].filter(seen).flatMap((e) => {
        const says = sq([...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(" ")); if (!/[?؟]$/.test(says)) return [];
        const head = hs.findLast((h) => !h.contains(e) && !e.contains(h) && h.compareDocumentPosition(e) & 4); if (!head) return [];
        const row = e.closest("button,a,[data-opens],[data-record],li,tr,label") ?? e.parentElement, under = sq(head.innerText);
        return [[`${under.replace(/\d+/g, "#")}|${says}`, { says, under, now: sq(row.innerText) }]];
      }));
      await drawn(); const before = asked(), moves = new Set(), stays = new Set();
      if (!before.size) return { left: [] };
      const some = (f) => ({ day: shifted(In.today(), 9), month: shifted(In.today(), 40).slice(0, 7), number: 5, money: 500, yes_no: true, choice: f.choices?.[0], rhythm: "every week", words: "Told just now" })[f.type];
      for (const f of In.set.values) {
        if (In.rows().get(`value:${f.key}`)?.fields.value !== undefined || some(f) === undefined) continue;
        try { In.spare.hand = 1; window.athena.set(f.key, some(f)); } catch { In.spare.hand = 0; continue; } // the page does not say that it changes it
        await drawn(); await wait(30);
        const after = asked();
        for (const [k, r] of before) { const now = after.get(k); if (!now) moves.add(k); else if (now.now !== r.now) { moves.add(k); stays.add(k); } }
        In.back(); await drawn();
      }
      const all = (under) => { const l = [...before].filter(([, r]) => r.under === under); return l.length > 1 && l.every(([k]) => moves.has(k)); }; // one alone is a fact in its place
      return { left: one([...stays].map((k) => before.get(k)).filter((r) => all(r.under)).map((r) => `"${short(r.says, 60)}" under "${short(r.under, 40)}"`)).slice(0, 6) };
    },
    /** What this view shows of the figures and records; the answer to a wish is held against it (`wish.py`). */
    async shown() { await drawn(); settled(); return { shown: shown() }; },
    async turn({ dir }) { document.documentElement.dir = dir; await drawn(); return {}; },
    async list() { await drawn(); return { controls: sig().map(({ e, ...c }) => { const [x, y] = middle(e), t = document.elementFromPoint(x, y); return { ...c, free: !!t && (e === t || e.contains(t) || (t.contains(e) && !!t.closest("label"))) }; }).filter((c) => c.free) }; },
    /** Presses, twice when `again` (ms), and says what was written, whether Undo brings all of it back, and what stands then. */
    async press({ on, again }) {
      const e = await seek(on); if (!e) return { missing: true };
      const before = whole(), at = lines(), often = counted(), [x, y] = middle(e), was = face(), set_ = e.matches('[aria-pressed=true],[aria-selected=true],[aria-checked=true],[aria-current]:not([aria-current=false])');
      hit(x, y); await drawn();
      const one_ = whole(), first = moved(before, one_), r = { first, says: named(e) };
      const nowhere = () => document.activeElement === document.body || !seen(document.activeElement); r.lost = nowhere() && !!e.closest(STANDS); if (r.lost) { await wait(120); r.lost = nowhere(); }
      r.double = twins(first.made, one_);
      if (none(first) && !set_ && !waits(e) && !e.__drag && (e.matches('button,a,[role="button"],[data-opens],[data-takes]') || e.onclick || hears.click.has(e)) && face() === was) { await wait(320); r.still = face() === was; }
      if (again !== undefined) { await wait(again); hit(x, y, { again: true }); await drawn(); const two = whole(), second = moved(one_, two); r.second = second; const mine = new Set([...first.changed, ...first.made, ...first.gone]); r.others = [...second.changed, ...second.gone, ...second.made.filter((id) => id.startsWith("value:"))].filter((id) => !mine.has(id)).map((id) => short(titleOf(In.rows().get(id) ?? { kind: "", fields: {} }) || id, 40)); const called = (id) => { const x = In.rows().get(id), k = In.set.kinds.find((q) => q.key === x.kind); return k?.fields.find((f) => f.key === k.title)?.type === "words" ? titleOf(x) : ""; };
        // two hours noted one after the other are two hours; two people of one name are a slip
        r.others.push(...second.made.filter((id) => called(id).length > 2 && first.made.some((o) => two.get(o) === two.get(id))).map((id) => `${short(called(id), 40)}, a second time`)); return r; }
      r.look = await acts.look({});
      // what they put their hand on just now needs no warning that Athena drafted it
      const mine = [...first.changed, ...first.made].map((id) => short(titleOf(In.rows().get(id) ?? { kind: "", fields: {} }), 40)); r.look.unmarked = r.look.unmarked.filter((t) => !mine.includes(t)); r.open = !lines().every((t) => at.includes(t));
      if (!none(first)) { In.back(); await drawn(); await wait(80); r.back = none(moved(before, whole())); const now = counted(); r.stays = [...often].filter(([t, n]) => (now.get(t) ?? 0) < n).map(([t]) => t).slice(0, 4); }
      return r;
    },
    /** What came up over the page: Escape puts it away, and so does something in it that can be seen. */
    async cover({ on }) {
      const up = () => [...document.querySelectorAll('dialog[open],[popover],[role="dialog"],[role="alertdialog"],body *')].filter((e) => seen(e) && (e.matches('dialog[open],[role="dialog"],[role="alertdialog"]') || (e.matches("[popover]") && e.matches(":popover-open")) || large(e)));
      const large = (e) => { const s = getComputedStyle(e); if (!/^(fixed|absolute)$/.test(s.position) || s.pointerEvents === "none") return false; const r = e.getBoundingClientRect(), t = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return r.width * r.height > innerWidth * innerHeight * 0.25 && !!t && e.contains(t) && (painted(e) || !!e.querySelector(CONTROLS)); };
      const e = await seek(on); if (!e) return { missing: true };
      const before = new Set(up()), level = In.views().at; hit(...middle(e)); await drawn(); await wait(200);
      if (In.views().at !== level) return { none: true }; // a level of its own has its way back
      const mine = () => up().filter((c) => !before.has(c)); let c = mine()[0]; if (!c) return { none: true };
      const gone = () => !c.isConnected || !seen(c) || !up().includes(c), r = { says: short(sq(c.getAttribute("aria-label") || c.querySelector("h1,h2,h3")?.textContent || c.textContent), 40), escape: false, close: false };
      // the browser itself puts away what it holds on top, unless the page says no
      const its = (c.matches("dialog") && c.matches(":modal") && fire(c, Event, "cancel", { bubbles: false })) || (c.matches("[popover]") && c.popover !== "manual");
      if (its) r.escape = true; else { key(c.contains(document.activeElement) ? document.activeElement : document.body, "Escape"); await drawn(); await wait(260); r.escape = gone(); }
      if (gone()) { const again = find(on); if (again) { hit(...middle(again)); await drawn(); await wait(200); c = mine()[0] ?? c; } }
      for (let i = 0; i < 10 && !gone(); i++) { const b = [...c.querySelectorAll("button,a,[role=button],summary,[tabindex='0']")].filter((x) => seen(x) && !x.disabled && named(x))[i]; if (!b) break; hit(...middle(b)); await drawn(); await wait(200); if (gone()) r.close = true; }
      r.close ||= gone(); return r;
    },
    /** Typed and not given yet; then something else is pressed. */
    async keeps({ on, other, beside: i }) {
      const e = await seek(on), near = e && i !== undefined ? [...group(e).querySelectorAll("select,button")].filter((x) => seen(x) && !x.disabled && x.type !== "reset" && !e.contains(x)) : [];
      // the nearest choice first, then the buttons
      const o = i === undefined ? await seek(other) : near.sort((a, b) => (b.tagName === "SELECT") - (a.tagName === "SELECT"))[i];
      if (!e) return { missing: true }; if (!o) return i === undefined ? { missing: true } : { none: true };
      const w = on.digits ? "17" : "Half a word", at = lines(), was = whole(), before = JSON.stringify([...was.values()]), level = In.views().at;
      put(e, w); const then = named(o); leave(e); const [x, y] = middle(o);
      if (o.tagName === "SELECT") { if (o.options.length > 1) choose(o, (o.selectedIndex + 1) % o.options.length); } else hit(x, y);
      await drawn(); await wait(60);
      // it opened something else: what was typed has to be there on coming back. On another view a field that only looks alike is none of it
      if (In.views().at !== level) { if (level === "home") while (In.views().at !== "home") In.up(); else In.open(level); await drawn(); }
      const f = e.isConnected && seen(e) ? e : find(on); if (!f || (f !== e && short(named(f), 60) !== on.name)) return { gone: true };
      const now = f.isContentEditable ? f.textContent : f.value, kept = now.includes(w) || JSON.stringify([...whole().values()]) !== before || lines().some((t) => !at.includes(t) && t.includes(w));
      In.back(); await drawn(); return { says: named(e), then, kept };
    },
    /** Every empty field beside it is filled, and the button that gives them is pressed once. */
    async gives({ on }) {
      const e = await seek(on); if (!e) return { missing: true };
      const g = group(e), b = [...g.querySelectorAll("button,input[type=submit]")].find((x) => seen(x) && !x.disabled && (e.compareDocumentPosition(x) & 4)); if (!b) return { double: [] };
      for (const f of [...g.querySelectorAll("input,textarea")].filter((x) => typed(x) && seen(x) && !x.value)) { put(f, f.type === "number" || f.inputMode === "numeric" ? "2" : "Half a word"); leave(f); }
      const before = whole(); hit(...middle(b)); await drawn(); await wait(60);
      const now = whole(), r = { says: named(b), double: twins(moved(before, now).made, now) }; In.back(); await drawn(); return r;
    },
    /** What this control can write into the choices of that record. */
    async writes({ on, of }) {
      const e = await seek(on); if (!e) return { missing: true };
      const was = whole(), at = lines(), sets = []; let opens = false;
      const note = async () => { await drawn(); sets.push(...chosen(was, of)); if (!none(moved(was, whole()))) { In.back(); await drawn(); } };
      if (e.tagName === "SELECT") for (let i = 0; i < Math.min(e.options.length, 8); i++) { const s = find(on) ?? e; if (i === s.selectedIndex) continue; choose(s, i); await note(); }
      else { hit(...middle(e)); await drawn(); opens = none(moved(was, whole())) && lines().some((t) => !at.includes(t)); await note(); }
      return { sets, opens };
    },
    async type({ on, words: w }) {
      const e = await seek(on); if (!e) return { missing: true };
      const before = whole(), at = lines(), was = e.isContentEditable ? e.textContent : e.value;
      enter(e, w); await drawn(); await wait(60);
      const did = moved(before, whole()), f = e.isConnected ? e : find(on), now = f ? (f.isContentEditable ? f.textContent : f.value) : null;
      const zeros = [...did.changed, ...did.made].flatMap((id) => { const r = In.rows().get(id), old = new Map(JSON.parse(before.get(id) ?? "[]")); return Object.entries(r.fields).filter(([k, v]) => v === 0 && old.get(k) !== 0).map(([k]) => `${titleOf(r) || id}: ${k}`); });
      const answered = lines().some((t) => !at.includes(t)) || !!document.querySelector(":invalid:not(form):not(fieldset),[aria-invalid=true]");
      const r = { did, zeros, silent: none(did) && !answered && now !== w && was !== w, gone: did.gone.map((id) => id), says: named(e) };
      In.back(); await drawn(); return r;
    },
    async pick({ on }) { const e = await seek(on); if (!e || e.options.length < 2) return { missing: true }; const before = whole(); fire(e, PointerEvent, "pointerdown", point(...middle(e))); fire(e, PointerEvent, "pointerup", point(...middle(e), { buttons: 0 })); e.selectedIndex = (e.selectedIndex + 1) % e.options.length; fire(e, InputEvent, "input"); fire(e, Event, "change"); await drawn(); const first = moved(before, whole()); In.back(); await drawn(); return { first, says: named(e), back: none(moved(before, whole())) }; },
    /** By hand and by keyboard, onto the first place where it may go. */
    async drag({ on }) {
      const e = await seek(on); if (!e) return { missing: true };
      const before = whole(), says = named(e), out = { says };
      if (e.__drag) {
        const to = e.__drag.places().filter((p) => seen(p) && e.__drag.would(p) !== false)[0]; if (!to) return { missing: true };
        const [x, y] = middle(e), r = to.getBoundingClientRect(), [u, v] = [r.x + r.width / 2, r.y + r.height / 2];
        fire(e, PointerEvent, "pointerdown", point(x, y)); for (let i = 1; i <= 10; i++) { fire(document.elementFromPoint(x, y) ?? e, PointerEvent, "pointermove", point(x + ((u - x) * i) / 10, y + ((v - y) * i) / 10)); await wait(16); } fire(to, PointerEvent, "pointerup", point(u, v, { buttons: 0 }));
        await drawn(); out.hand = !none(moved(before, whole())); In.back(); await drawn();
        const f = find(on) ?? e; for (const k of [" ", "Enter"]) { key(f, k); await drawn(); } out.keys = !none(moved(before, whole())); In.back(); await drawn();
      } else {
        const data = new DataTransfer(), [x, y] = middle(e); fire(e, PointerEvent, "pointerdown", point(x, y)); fire(e, DragEvent, "dragstart", { dataTransfer: data, clientX: x, clientY: y }); await drawn();
        for (const t of document.querySelectorAll("body *")) { if (t === e || t.contains(e) || !seen(t) || t.children.length > 40) continue; const [u, v] = [t.getBoundingClientRect().x + 4, t.getBoundingClientRect().y + 4]; if (fire(t, DragEvent, "dragover", { dataTransfer: data, clientX: u, clientY: v })) continue; fire(t, DragEvent, "drop", { dataTransfer: data, clientX: u, clientY: v }); await drawn(); if (!none(moved(before, whole()))) { out.hand = true; out.sets = chosen(before, out.of = e.closest("[data-record]")?.dataset.record); break; } }
        fire(e, DragEvent, "dragend", { dataTransfer: data }); await drawn(); out.hand ??= false; In.back(); await drawn();
        const f = find(on) ?? e; out.keys = false; for (const k of ["ArrowRight", "ArrowDown"]) { key(f, k); await drawn(); if (!none(moved(before, whole()))) { out.keys = true; In.back(); await drawn(); break; } }
        const row = f.closest("[data-record]") ?? f; out.pressed = !!f.onclick || !!f.__on?.click || /^(BUTTON|A)$/.test(f.tagName) || controls().some((c) => c !== f && row.contains(c)); // moved by pressing it, or something on its own row
      }
      return out;
    },
    /** What is taken away with a signed list on it, against the list's rule. */
    async secret({ to }) { const plain = (x) => sq(x).toLowerCase(); return { who: window.athena.kept_from.filter((k) => to.split(/[,;&/]/).some((x) => plain(x) === plain(k.who))).map((k) => k.who) }; },
    async carries({ list, text }) { const [key, day] = list.split(":"), spec = In.set.lists.find((l) => l.key === key); if (!spec) return { wrong: [`"${key}" is no signed list`] }; const ought = ruled(key, day || undefined); if (spec.days) return { wrong: [] }; const t = sq(text), want = new Set(ought.map(idOf)), less = [], more = []; for (const [id, r] of In.rows()) { if (r.kind !== spec.kind) continue; const w = titleOf(r); if (w.length < 3) continue; const there = holds(t, w); if (want.has(id) && !there) less.push(w); } // one sheet may hold several lists: what stands among the list's own lines, or next to one of them, counts as said to be on it
      const by = String(text).split(/\n/), at = (w) => by.findIndex((l) => { const s_ = sq(l).replace(/^[^\p{L}\p{N}]+/u, ""); return s_.startsWith(w) && !/^[\p{L}\p{N}]/u.test(s_.slice(w.length)); }), mine = [...want].map((id) => at(titleOf(In.rows().get(id) ?? { kind: "", fields: {} }) || "\0")).filter((i) => i >= 0);
      if (mine.length) for (const [id, r] of In.rows()) { if (r.kind !== spec.kind || want.has(id) || titleOf(r).length < 6) continue; const i = at(titleOf(r)); if (i >= Math.min(...mine) - 1 && i <= Math.max(...mine) + 1 && i >= 0) more.push(titleOf(r)); } const known = [...want].length - less.length; // a sheet that calls them otherwise is not one that leaves them out
      return { wrong: [...(less.length && (known >= less.length || !t) ? [`what is taken away with "${spec.label ?? key}" leaves out ${less.slice(0, 3).map((w) => short(w, 30)).join(", ")}`] : []), ...(more.length ? [`what is taken away with "${spec.label ?? key}" holds ${more.slice(0, 3).map((w) => short(w, 30)).join(", ")}, which its rule does not give`] : [])] }; },
    async state() { return { lines: lines(), rows: whole().size }; },
    async shut() { key(document.activeElement ?? document.body, "Escape"); await drawn(); return {}; },
  };
  /** After these it says whether the page is again what it was: then the next try needs no fresh copy of it. */
  const USES = new Set(["press", "type", "keeps", "gives", "writes", "drag"]);
  let line = Promise.resolve(), roomy = "";
  /** The window has given the page another size, and it may not have come here yet: what is measured before is the old room.
   *  A room that never comes out as asked for (letters made larger by the system) is waited for once. */
  const inRoom = async (room) => {
    if (!room || roomy === String(room)) return;
    const there = () => Math.abs(innerWidth - room[0]) <= 1 && Math.abs(innerHeight - room[1]) <= 1;
    for (const until = performance.now() + 1500; !there() && performance.now() < until;) await wait(16);
    roomy = String(room);
  };
  In.hear(({ what, no, in_room, ...more }) => { line = line.then(async () => { let said; try { await inRoom(in_room); const before = USES.has(what) ? [whole(), face()] : null; said = await acts[what](more); if (before) { await drawn(); said.clean = none(moved(before[0], whole())) && face() === before[1]; } } catch (e) { said = { failed: String(e?.message ?? e).slice(0, 200) }; } In.send("tried", { no, ...said }); }); });
})();
