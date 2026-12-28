// What looks at a page from inside and presses on it, on a trial alone (compose.checks). It stands before her code and takes
// the bridge's inner side away before she can see it. The window says what is to be done, in what order and for how long
// (lumen/pages/frame/checks/); here is only the eye and the hand. They judge a page that was meant well. A page that wants to
// look better than it is can do so: what holds a page in are the walls, not these.
(() => {
  const In = window.__athenaIn;
  delete window.__athenaIn;
  const one = (l) => [...new Set(l)], sq = (w) => String(w ?? "").replace(/\s+/g, " ").trim(), short = (w, n = 50) => (sq(w).length > n ? `${sq(w).slice(0, n)}...` : sq(w));
  const wait = (ms) => new Promise((d) => setTimeout(d, ms)), drawn = () => new Promise((d) => { const t = setTimeout(d, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); d(); })); });
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const idOf = (r) => `${r.kind}:${r.key}`, titleOf = (r) => { const k = In.set.kinds.find((x) => x.key === r.kind); return k ? sq(r.fields[k.title]) : ""; };
  const BAD = /\b(?:undefined|NaN|null|Invalid Date|Infinity)\b|\[object |\$\{|=>|\bfunction \(/;

  // ---- colours ------------------------------------------------------------------------------------------------------
  const pot = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), colours = new Map();
  /** Any way a colour can be written, as red, green, blue (0 to 255) and how much of it covers (0 to 1). */
  const colour = (c) => { if (!colours.has(c)) { pot.clearRect(0, 0, 1, 1); pot.fillStyle = "#000"; pot.fillStyle = c; pot.fillRect(0, 0, 1, 1); const [r, g, b, a] = pot.getImageData(0, 0, 1, 1).data; colours.set(c, [r, g, b, a / 255]); } return colours.get(c); };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = ([r, g, b]) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  /** What lies under a point of the words, or null where a picture or a run of colours makes it unsure. */
  const ground = (p, x, y) => {
    const all = document.elementsFromPoint(x, y), at = all.indexOf(p), stack = [];
    for (const e of at < 0 ? [] : all.slice(at)) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== "none") return null;
      const shape = e instanceof SVGElement && !/^(svg|g|text|tspan)$/.test(e.tagName);
      const c = shape ? (s.fill === "none" || s.fill.startsWith("url") ? [0, 0, 0, 0] : [...colour(s.fill)]) : [...colour(s.backgroundColor)];
      if (shape) c[3] *= +s.fillOpacity * +s.opacity;
      if (c[3] > 0) stack.push(c);
      if (c[3] >= 0.99) break;
    }
    if (!stack.length || stack.at(-1)[3] < 0.99) return null;
    let g = stack.pop(); while (stack.length) g = over(stack.pop(), g);
    return g;
  };

  // ---- the words that stand on the page --------------------------------------------------------------------------------
  const OURS = ".athena-voice,script,style,title,option,noscript,template,.sr-only,.visually-hidden,[data-sr]";
  /** The boxes around an element that hide what is larger than they are, each asked once in a look. */
  let boxes_ = new Map();
  const around = (p) => { if (!p || p === document.body || p === document.documentElement) return []; if (!boxes_.has(p)) { const s = getComputedStyle(p), up = around(p.parentElement); boxes_.set(p, s.overflowX !== "visible" || s.overflowY !== "visible" ? [{ b: p.getBoundingClientRect(), x: s.overflowX, y: s.overflowY }, ...up] : up); } return boxes_.get(p); };
  const rolls = (v) => v === "auto" || v === "scroll";
  const texts = () => {
    const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode, p = n.parentElement, t = sq(n.data);
      if (!t || !p || p.closest(OURS) || !seen(p)) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const r = range.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(p), svg = p instanceof SVGElement, m = svg && p.getScreenCTM ? p.getScreenCTM() : null;
      if (cs.clipPath !== "none" && r.width < 4) continue;
      out.push({ n, p, t, r, cs, svg, size: parseFloat(cs.fontSize) * (m ? Math.hypot(m.a, m.b) : 1), rects: [...range.getClientRects()].filter((q) => q.width > 1 && q.height > 1) });
    }
    return out;
  };
  /** What is left of a line of words once every box around it has hidden its part; a line's box is taller than its letters. */
  const left = (x, q) => { const d = Math.min(x.size * 0.22, (q.bottom - q.top) * 0.22); let [l, r, t, b] = [q.left, q.right, q.top + d, q.bottom - d]; for (const { b: c } of around(x.p)) { l = Math.max(l, c.left); r = Math.min(r, c.right); t = Math.max(t, c.top); b = Math.min(b, c.bottom); } return r - l > 1 && b - t > 1 ? { l, r, t, b } : null; };
  /** Something opaque lies over the middle of it: a card that is open. */
  const covered = (x, q) => { const cx = (q.l + q.r) / 2, cy = (q.t + q.b) / 2, top = document.elementFromPoint(cx, cy); if (!top || top === x.p || top.contains(x.p) || x.p.contains(top) || x.cs.pointerEvents === "none") return false; for (let e = top; e && !e.contains(x.p); e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none" || colour(s.backgroundColor)[3] > 0.85) return true; } return false; };

  const words = (all) => {
    boxes_ = new Map();
    const small = [], marks = [], cut = [], broken = [], lying = [], pale = [], bad = [];
    for (const x of all) {
      const isWords = /\p{L}{3}/u.test(x.t) && x.t.length > 5;
      if (isWords && x.size < 12.95) small.push(`${short(x.t)} (${x.size.toFixed(1)} px)`); else if (!isWords && x.size < 11.95) marks.push(`${short(x.t)} (${x.size.toFixed(1)} px)`);
      if (BAD.test(x.t)) bad.push(short(x.t));
      if (x.rects.length > 1 && !x.svg && x.cs.hyphens !== "auto") { const range = document.createRange(); for (const m of x.n.data.matchAll(/[\p{L}\p{N}'’]{4,}/gu)) { range.setStart(x.n, m.index); range.setEnd(x.n, m.index + m[0].length); const tops = [...range.getClientRects()].filter((q) => q.width > 1).map((q) => q.top); if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > x.size * 0.6) broken.push(m[0]); } }
      let gone = false;
      for (const { b, x: ox, y: oy } of around(x.p)) {
        if (x.r.left >= b.right || x.r.right <= b.left || x.r.top >= b.bottom || x.r.bottom <= b.top) { gone = true; break; }
        if ((Math.max(x.r.right - b.right, b.left - x.r.left) > 1.5 && !rolls(ox)) || (Math.max(x.r.bottom - b.bottom, b.top - x.r.top) > x.r.height * 0.3 && !rolls(oy))) { cut.push(short(x.t)); break; }
        if (rolls(ox) || rolls(oy)) break;
      }
      if (gone) continue;
      if (x.r.right > innerWidth + 1.5 && x.r.left < innerWidth && !x.p.closest("[data-list]")?.matches?.(":popover-open")) { if (!around(x.p).some((a) => rolls(a.x))) cut.push(`past the edge: ${short(x.t)}`); }
      const q = x.rects[0], cx = q.left + Math.min(q.width / 2, 40), cy = q.top + q.height / 2;
      if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight || x.p.closest(":disabled,[aria-disabled=true]")) continue;
      const g = ground(x.p, cx, cy); if (!g) continue;
      let faint = 1; for (let a = x.p; a; a = a.parentElement) faint *= +getComputedStyle(a).opacity;
      const ink = [...colour(x.svg ? x.cs.fill : x.cs.color)]; ink[3] *= faint;
      const [a, b] = [light(over(ink, g)), light(g)].sort((m, n) => n - m), ratio = (a + 0.05) / (b + 0.05), big = x.size >= 24 || (x.size >= 18.6 && +x.cs.fontWeight >= 700);
      if (ratio < (big ? 2.95 : 4.45)) pale.push(`${short(x.t)} (${ratio.toFixed(2)}:1)`);
    }
    const boxes = all.slice(0, 1500).flatMap((x) => x.rects.map((q) => ({ x, q: left(x, q) }))).filter((y) => y.q && y.q.b > 0 && y.q.t < innerHeight).sort((a, b) => a.q.t - b.q.t), area = (q) => (q.r - q.l) * (q.b - q.t);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length && boxes[j].q.t < boxes[i].q.b; j++) {
      const a = boxes[i], b = boxes[j]; if (a.x.p === b.x.p) continue;
      const w = Math.min(a.q.r, b.q.r) - Math.max(a.q.l, b.q.l), h = Math.min(a.q.b, b.q.b) - Math.max(a.q.t, b.q.t);
      if (w > 2 && h > 2 && w * h > 0.12 * Math.min(area(a.q), area(b.q)) && !covered(a.x, a.q) && !covered(b.x, b.q)) lying.push(`${short(a.x.t, 30)} / ${short(b.x.t, 30)}`);
    }
    return { small, marks, cut, broken, lying, pale, bad };
  };

  // ---- the controls -----------------------------------------------------------------------------------------------------
  const CONTROLS = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role="button"],[role="slider"],[role="separator"],[contenteditable=""],[contenteditable="true"],[tabindex="0"],[draggable="true"]';
  const controls = () => [...document.querySelectorAll(CONTROLS)].filter((e) => seen(e) && !e.disabled && e.getAttribute("aria-disabled") !== "true");
  const named = (e) => sq(e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") || "").split(" ").map((i) => document.getElementById(i)?.textContent ?? "").join(" ") || (e.tagName === "SELECT" ? "" : e.textContent) || [...(e.labels ?? [])].map((l) => l.textContent).join(" ") || e.title || e.placeholder || (/^(button|submit)$/.test(e.type) ? e.value : "") || e.querySelector?.("img[alt],svg title")?.textContent);
  const typed = (e) => e.isContentEditable || e.tagName === "TEXTAREA" || (e.tagName === "INPUT" && !/^(checkbox|radio|range|button|submit|color|file|date|time|month|week|datetime-local)$/.test(e.type));
  const sort = (e) => [e.tagName, e.type || "", String(e.className?.baseVal ?? e.className ?? "").split(/\s+/).filter((c) => c && !/^(is|on|set|hot|open|done|now|sel|cur|active)$/.test(c)).sort().join("."), ...[...e.attributes].filter((a) => /^data-/.test(a.name) && !/^data-(told|now|assumed|carried)$/.test(a.name)).map((a) => `${a.name}=${a.value.split(/[-:/]|\d/)[0].slice(0, 14)}`), e.closest('[role="dialog"],dialog,[popover]') ? "card" : ""].join("|");
  const sig = () => { const count = {}; return controls().map((e) => { const s = sort(e), n = (count[s] = (count[s] ?? -1) + 1); return { e, sort: s, n, name: short(named(e), 60), typed: typed(e), row: !!e.closest("[data-record]"), digits: e.type === "number", tag: e.tagName, drag: !!e.__drag || e.draggable === true }; }); };
  const find = ({ sort: s, n, name }) => { const all = sig().filter((c) => c.sort === s); return (all.find((c) => c.name === name && c.n === n) ?? all.find((c) => c.name === name) ?? all[n])?.e ?? null; };

  // ---- the hand ------------------------------------------------------------------------------------------------------------
  const fire = (e, E, type, more = {}) => { const ev = new E(type, { bubbles: true, cancelable: true, composed: true, view: window, ...more }); Object.defineProperty(ev, "athenaTry", { value: true }); return e.dispatchEvent(ev); };
  const middle = (e) => { e.scrollIntoView({ block: "nearest", inline: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const point = (x, y, more = {}) => ({ clientX: x, clientY: y, button: 0, buttons: 1, detail: 1, pointerId: 7, pointerType: "mouse", isPrimary: true, ...more });
  const hit = (x, y) => { const e = document.elementFromPoint(x, y); if (!e) return; fire(e, PointerEvent, "pointerdown", point(x, y)); fire(e, MouseEvent, "mousedown", point(x, y)); const f = document.elementFromPoint(x, y) ?? e; fire(f, PointerEvent, "pointerup", point(x, y, { buttons: 0 })); fire(f, MouseEvent, "mouseup", point(x, y, { buttons: 0 })); if (f === e || f.contains(e) || e.contains(f)) fire(f.contains(e) ? f : e, MouseEvent, "click", point(x, y, { buttons: 0 })); };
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
  const none = (m) => !m.changed.length && !m.made.length && !m.gone.length;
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
      if (less.length && !(said.includes(less.length) || (want.length > 12 && said.includes(want.length)))) out.push(`"${says}" leaves out ${less.slice(0, 3).map(name).join(", ")}${less.length > 3 ? ` and ${less.length - 3} more` : ""}, and says nothing of it`);
      const have = ids.filter((id) => want.includes(id)), right = want.filter((id) => have.includes(id));
      if (!more.length && have.length > 2 && have.join() !== right.join()) { const tops = have.map((id) => box.querySelector(`[data-record="${CSS.escape(id)}"]`)?.getBoundingClientRect().top ?? 0); if (tops.every((t, i) => !i || t >= tops[i - 1] - 1)) out.push(`"${says}" stands in another order than its rule: ${have.slice(0, 3).map(name).join(", ")} instead of ${right.slice(0, 3).map(name).join(", ")}`); }
    }
    return out;
  };
  const MONTHS = ["long", "short"].flatMap((m) => Array.from({ length: 12 }, (_, i) => [new Intl.DateTimeFormat(document.documentElement.lang || "en", { month: m, timeZone: "UTC" }).format(Date.UTC(2027, i, 15)).toLowerCase().replace(".", ""), i + 1]));
  const num = (w) => Number(w.replace("−", "-").replace(/[,\s\u00a0\u202f'’](?=\d{3})/g, "").replace(",", ".")), digits = (w) => (w.replace(/,(?=\d{3})/g, "").split(/[.,]/)[1] ?? "").length;
  /** The words stand for the value: a number as it is rounded there, a day in any usual writing or as so many days from now. */
  const stands = (text, v) => {
    const t = text.toLowerCase();
    if (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)) { const [, m, d] = v.split("-").map(Number), n = Math.round((Date.parse(v) - Date.parse(In.today())) / 864e5); return t.includes(v) || (Math.abs(n) < 2 && !/\d/.test(t)) || new RegExp(`(^|\\D)${Math.abs(n)}(\\D|$)`).test(t) || (new RegExp(`(^|\\D)0?${d}(\\D|$)`).test(t) && (MONTHS.some(([w, i]) => i === m && t.includes(w)) || new RegExp(`(^|\\D)0?${m}(\\D|$)`).test(t))); }
    if (typeof v !== "number") return t.includes(String(v).toLowerCase());
    const got = t.match(/[−-]?\d+(?:[.,\u00a0\u202f'’]\d+)*/g) ?? [];
    if (!got.length) return true; // "none", "nobody", or a drawing
    const times = [1, 100, 0.001, 60, 1 / 60, 1 / 24, 1 / 7]; // per cent, thousands, minutes and hours, days and weeks
    return got.some((g) => times.some((k) => Math.abs(Math.abs(num(g)) - Math.abs(v * k)) <= 0.5 * 10 ** -digits(g) + 1e-9)) || got.length > 1;
  };
  const figures = () => one([...document.querySelectorAll("[data-figure]")].filter(seen).flatMap((e) => { const id = e.dataset.figure, f = In.now().get(id), key = id.split(":")[0], spec = In.set.figures.find((x) => x.key === key), text = sq(e.innerText ?? e.textContent) || e.getAttribute("aria-label") || ""; if (!spec) return [`"${id}" is on the page as a signed figure, and there is none of that name`]; if (!f) return []; if (f.value === undefined) return /^\W*\d+([.,]\d+)?\W*$/.test(text) ? [`"${spec.label ?? key}" is not known, and the page says "${short(text, 40)}"`] : []; return stands(text, f.value) || In.inWords(spec.states, f.value) === text ? [] : [`"${spec.label ?? key}" is ${typeof f.value === "number" ? Math.round(f.value * 100) / 100 : f.value}, and the page says "${short(text, 40)}"`]; }));

  // ---- what is drafted and does not show it ------------------------------------------------------------------------------------------
  const LOOKS = ["backgroundColor", "backgroundImage", "color", "boxShadow", "opacity", "fontStyle", "fontWeight", "fill", "stroke", "strokeDasharray", "filter"];
  /** A line only where one is drawn: "0px none" and "3px none" are both nothing. */
  const drawnLine = (s, side) => (/none|hidden/.test(s[`${side}Style`]) || parseFloat(s[`${side}Width`]) === 0 || colour(s[`${side}Color`])[3] < 0.05 ? "" : [s[`${side}Style`], s[`${side}Width`], s[`${side}Color`]].join(" "));
  const LINES = ["outline", "borderTop", "borderBottom", "borderLeft", "borderRight"];
  const looks = (e) => [e, ...[...e.querySelectorAll("*")].slice(0, 12)].map((x) => ["", "::before", "::after"].map((w) => { const s = getComputedStyle(x, w || null); return w && s.content === "none" ? "" : [...LOOKS.map((k) => s[k]), ...LINES.map((l) => drawnLine(s, l)), s.textDecorationLine === "none" ? "" : s.textDecoration].join("~") + (w ? s.content : ""); }).join("^")).join("|");
  const unmarked = (stood) => {
    const out = [], all = sq(document.body.innerText);
    const bare = (e) => { if (!e.hasAttribute("data-assumed")) return true; const calm = [e, ...e.querySelectorAll("*")].slice(0, 13).map((x) => [x, x.style?.transition]); for (const [x] of calm) x.style?.setProperty("transition", "none", "important"); const on = looks(e); e.removeAttribute("data-assumed"); const offs = looks(e); e.setAttribute("data-assumed", ""); for (const [x, t] of calm) if (x.style) x.style.transition = t ?? ""; return on === offs; };
    // named in passing, in a sentence or on the row of something else, is not shown: "no date, Law for pharmacists"
    const own = (t, id) => stood.some((x) => x.t.includes(t) && x.t.length < t.length + 12 && [undefined, id].includes(x.p.closest("[data-record]")?.dataset.record));
    let left_ = 60; // of three hundred alike the first sixty tell
    for (const [id, r] of In.rows()) { if (!left_ || !r.guessed?.length || r.kind === "value") continue; const t = titleOf(r); if (t.length < 5 || !all.includes(t) || !own(t, id)) continue; left_--; const e = [...document.querySelectorAll(`[data-record="${CSS.escape(id)}"]`)].filter(seen); if (!e.length || e.every(bare)) out.push(short(t, 40)); }
    for (const e of document.querySelectorAll("[data-figure]")) { const f = In.now().get(e.dataset.figure); if (f?.assumed && f.value !== undefined && seen(e) && sq(e.textContent) && bare(e)) out.push(`the figure "${e.dataset.figure}"`); }
    return out;
  };

  /** Names and words out of the records that are typed into the code: right today, wrong when the record changes. */
  const typedIn = () => { const code = [...document.scripts].map((s) => s.textContent).filter((t) => !t.includes("__athenaIn")).join("\n"), signed = JSON.stringify([In.set.kinds, In.set.values, In.set.figures, In.set.lists, In.promise]); return one([...In.rows().values()].filter((r) => r.kind !== "value").map(titleOf).filter((t) => t.length > 5 && /\s|\p{Lu}.*\p{Ll}/u.test(t) && !signed.includes(t) && ["\"", "'", "`"].some((q) => code.includes(`${q}${t}${q}`)))).map((t) => short(t, 40)); };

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
      await drawn();
      const all = texts(), w = words(all), root = document.documentElement;
      return { ...Object.fromEntries(Object.entries(w).map(([k, l]) => [k, one(l).slice(0, 12)])), nameless: one(controls().filter((e) => !named(e)).map((e) => short(e.outerHTML, 70))).slice(0, 8), wide: Math.max(0, root.scrollWidth - innerWidth), lists: lists().slice(0, 6), figures: figures().slice(0, 6), unmarked: one(unmarked(all)).slice(0, 8), typedIn: first ? typedIn().slice(0, 6) : [], minus: lines().filter((t) => /(^|\s)[-−]\d+ (day|hour|week|month|min)|\bin [-−]\d/.test(t)).slice(0, 4), many: all.length, markup: document.title === "1" || document.querySelector("img[src=x]") ? ["a name with < and > in it became a part of the page"] : [] };
    },
    async turn({ dir }) { document.documentElement.dir = dir; await drawn(); return {}; },
    async list() { await drawn(); return { controls: sig().map(({ e, ...c }) => { const [x, y] = middle(e), t = document.elementFromPoint(x, y); return { ...c, free: !!t && (e === t || e.contains(t) || (t.contains(e) && !!t.closest("label"))) }; }).filter((c) => c.free) }; },
    /** Presses, twice when `again` (ms), and says what was written, whether Undo brings all of it back, and what stands then. */
    async press({ on, again }) {
      const e = find(on); if (!e) return { missing: true };
      const before = whole(), at = lines(), often = counted(), [x, y] = middle(e);
      hit(x, y); await drawn();
      const one_ = whole(), first = moved(before, one_), r = { first, says: named(e) };
      if (again !== undefined) { await wait(again); hit(x, y); await drawn(); const two = whole(), second = moved(one_, two); r.second = second; const mine = new Set([...first.changed, ...first.made, ...first.gone]); r.others = [...second.changed, ...second.gone, ...second.made.filter((id) => id.startsWith("value:"))].filter((id) => !mine.has(id)).map((id) => short(titleOf(In.rows().get(id) ?? { kind: "", fields: {} }) || id, 40)); const called = (id) => { const x = In.rows().get(id), k = In.set.kinds.find((q) => q.key === x.kind); return k?.fields.find((f) => f.key === k.title)?.type === "words" ? titleOf(x) : ""; };
        // two hours noted one after the other are two hours; two people of one name are a slip
        r.others.push(...second.made.filter((id) => called(id).length > 2 && first.made.some((o) => two.get(o) === two.get(id))).map((id) => `${short(called(id), 40)}, a second time`)); return r; }
      r.look = await acts.look({});
      // what they put their hand on just now needs no warning that Athena drafted it
      const mine = [...first.changed, ...first.made].map((id) => short(titleOf(In.rows().get(id) ?? { kind: "", fields: {} }), 40)); r.look.unmarked = r.look.unmarked.filter((t) => !mine.includes(t)); r.open = !lines().every((t) => at.includes(t));
      if (!none(first)) { In.back(); await drawn(); await wait(80); r.back = none(moved(before, whole())); const now = counted(); r.stays = [...often].filter(([t, n]) => (now.get(t) ?? 0) < n).map(([t]) => t).slice(0, 4); }
      return r;
    },
    async type({ on, words: w }) {
      const e = find(on); if (!e) return { missing: true };
      const before = whole(), at = lines(), was = e.isContentEditable ? e.textContent : e.value;
      enter(e, w); await drawn(); await wait(60);
      const did = moved(before, whole()), f = e.isConnected ? e : find(on), now = f ? (f.isContentEditable ? f.textContent : f.value) : null;
      const zeros = [...did.changed, ...did.made].flatMap((id) => { const r = In.rows().get(id), old = new Map(JSON.parse(before.get(id) ?? "[]")); return Object.entries(r.fields).filter(([k, v]) => v === 0 && old.get(k) !== 0).map(([k]) => `${titleOf(r) || id}: ${k}`); });
      const answered = lines().some((t) => !at.includes(t)) || !!document.querySelector(":invalid:not(form):not(fieldset),[aria-invalid=true]");
      const r = { did, zeros, silent: none(did) && !answered && now !== w && was !== w, gone: did.gone.map((id) => id), says: named(e) };
      In.back(); await drawn(); return r;
    },
    async pick({ on }) { const e = find(on); if (!e || e.options.length < 2) return { missing: true }; const before = whole(); fire(e, PointerEvent, "pointerdown", point(...middle(e))); fire(e, PointerEvent, "pointerup", point(...middle(e), { buttons: 0 })); e.selectedIndex = (e.selectedIndex + 1) % e.options.length; fire(e, InputEvent, "input"); fire(e, Event, "change"); await drawn(); const first = moved(before, whole()); In.back(); await drawn(); return { first, says: named(e), back: none(moved(before, whole())) }; },
    /** By hand and by keyboard, onto the first place where it may go. */
    async drag({ on }) {
      const e = find(on); if (!e) return { missing: true };
      const before = whole(), says = named(e), out = { says };
      if (e.__drag) {
        const to = e.__drag.places().filter((p) => seen(p) && e.__drag.would(p) !== false)[0]; if (!to) return { missing: true };
        const [x, y] = middle(e), r = to.getBoundingClientRect(), [u, v] = [r.x + r.width / 2, r.y + r.height / 2];
        fire(e, PointerEvent, "pointerdown", point(x, y)); for (let i = 1; i <= 10; i++) { fire(document.elementFromPoint(x, y) ?? e, PointerEvent, "pointermove", point(x + ((u - x) * i) / 10, y + ((v - y) * i) / 10)); await wait(16); } fire(to, PointerEvent, "pointerup", point(u, v, { buttons: 0 }));
        await drawn(); out.hand = !none(moved(before, whole())); In.back(); await drawn();
        const f = find(on) ?? e; for (const k of [" ", "Enter"]) { key(f, k); await drawn(); } out.keys = !none(moved(before, whole())); In.back(); await drawn();
      } else {
        const data = new DataTransfer(), [x, y] = middle(e); fire(e, PointerEvent, "pointerdown", point(x, y)); fire(e, DragEvent, "dragstart", { dataTransfer: data, clientX: x, clientY: y }); await drawn();
        for (const t of document.querySelectorAll("body *")) { if (t === e || t.contains(e) || !seen(t) || t.children.length > 40) continue; const [u, v] = [t.getBoundingClientRect().x + 4, t.getBoundingClientRect().y + 4]; if (fire(t, DragEvent, "dragover", { dataTransfer: data, clientX: u, clientY: v })) continue; fire(t, DragEvent, "drop", { dataTransfer: data, clientX: u, clientY: v }); await drawn(); if (!none(moved(before, whole()))) { out.hand = true; break; } }
        fire(e, DragEvent, "dragend", { dataTransfer: data }); await drawn(); out.hand ??= false; In.back(); await drawn();
        const f = find(on) ?? e; out.keys = false; for (const k of ["ArrowRight", "ArrowDown"]) { key(f, k); await drawn(); if (!none(moved(before, whole()))) { out.keys = true; In.back(); await drawn(); break; } }
        const row = f.closest("[data-record]") ?? f; out.pressed = !!f.onclick || !!f.__on?.click || /^(BUTTON|A)$/.test(f.tagName) || controls().some((c) => c !== f && row.contains(c)); // moved by pressing it, or something on its own row
      }
      return out;
    },
    /** What is taken away with a signed list on it, against the list's rule. */
    async carries({ list, text }) { const [key, day] = list.split(":"), spec = In.set.lists.find((l) => l.key === key); if (!spec) return { wrong: [`"${key}" is no signed list`] }; const ought = ruled(key, day || undefined); if (spec.days) return { wrong: [] }; const t = sq(text), want = new Set(ought.map(idOf)), less = [], more = []; for (const [id, r] of In.rows()) { if (r.kind !== spec.kind) continue; const w = titleOf(r); if (w.length < 3) continue; const there = t.includes(w); if (want.has(id) && !there) less.push(w); } // one sheet may hold several lists: what stands among the list's own lines, or next to one of them, counts as said to be on it
      const by = String(text).split(/\n/), at = (w) => by.findIndex((l) => sq(l).replace(/^\W+/, "").startsWith(w)), mine = [...want].map((id) => at(titleOf(In.rows().get(id) ?? { kind: "", fields: {} }) || "\0")).filter((i) => i >= 0);
      if (mine.length) for (const [id, r] of In.rows()) { if (r.kind !== spec.kind || want.has(id) || titleOf(r).length < 6) continue; const i = at(titleOf(r)); if (i >= Math.min(...mine) - 1 && i <= Math.max(...mine) + 1 && i >= 0) more.push(titleOf(r)); } const known = [...want].length - less.length; // a sheet that calls them otherwise is not one that leaves them out
      return { wrong: [...(less.length && (known >= less.length || !t) ? [`what is taken away with "${spec.label ?? key}" leaves out ${less.slice(0, 3).map((w) => short(w, 30)).join(", ")}`] : []), ...(more.length ? [`what is taken away with "${spec.label ?? key}" holds ${more.slice(0, 3).map((w) => short(w, 30)).join(", ")}, which its rule does not give`] : [])] }; },
    async state() { return { lines: lines(), rows: whole().size }; },
    async shut() { key(document.activeElement ?? document.body, "Escape"); await drawn(); return {}; },
  };
  let line = Promise.resolve();
  In.hear(({ what, no, ...more }) => { line = line.then(async () => { let said; try { said = await acts[what](more); } catch (e) { said = { failed: String(e?.message ?? e).slice(0, 200) }; } In.send("tried", { no, ...said }); }); });
})();
