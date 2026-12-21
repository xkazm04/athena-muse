"use strict";
// Shared helpers for the prototype. No network access, no dependencies, classic script.
const K = (() => {
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // h("div.panel#id", {data:{x:1}, on:{click}}, children...) or h("div", "text")
  function h(sel, attrs, ...kids) {
    const [, tag = "div", rest = ""] = sel.match(/^([a-z0-9-]*)(.*)$/i) || [];
    const el = document.createElement(tag || "div");
    for (const m of rest.matchAll(/([.#])([\w-]+)/g)) m[1] === "." ? el.classList.add(m[2]) : (el.id = m[2]);
    if (attrs == null || typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs)) { kids.unshift(attrs); attrs = {}; }
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className += " " + v;
      else if (k === "style" && typeof v === "object") for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith("--")) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
      else if (k === "data") for (const [dk, dv] of Object.entries(v)) el.dataset[dk] = dv;
      else if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(kid));
    return el;
  }
  function frag(html) { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.children.length === 1 ? t.content.firstElementChild : t.content; }
  const sleep = ms => new Promise(r => setTimeout(r, reduced ? 0 : ms));

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const ease = {
    out: t => 1 - Math.pow(1 - t, 3),
    inOut: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    expo: t => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    back: t => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  };
  const EASE = "cubic-bezier(.2,.8,.2,1)";
  function tween(ms, fn, easing = ease.out) {
    return new Promise(res => {
      if (reduced || ms <= 0) { fn(1); return res(); }
      const t0 = performance.now();
      const f = now => { const p = Math.min(1, (now - t0) / ms); fn(easing(p)); p < 1 ? requestAnimationFrame(f) : res(); };
      requestAnimationFrame(f);
    });
  }
  // Rolls a number to a new value; remembers the last value on the element.
  function count(el, to, format = String, ms = 900) {
    const from = el.dataset.v === undefined ? to : +el.dataset.v;
    el.dataset.v = to;
    return tween(ms, p => { el.textContent = format(from + (to - from) * p); });
  }
  const GLYPHS = "▖▗▘▙▚▛▜▝▞▟░▒─│ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
  function scramble(el, text, ms = 700) {
    const r = rng(text.length * 97 + 13);
    return tween(ms, p => {
      el.textContent = [...text].map((c, i) => (c === " " || i / text.length < p * 1.15 - .1 ? c : GLYPHS[Math.floor(r() * GLYPHS.length)])).join("");
    }, t => t);
  }
  // Writes text into an element at roughly cps characters per second.
  async function type(el, text, cps = 70, signal) {
    if (reduced) { el.textContent = text; return; }
    el.textContent = "";
    const t0 = performance.now();
    for (;;) {
      if (signal && signal.aborted) { el.textContent = text; return; }
      const n = Math.min(text.length, Math.floor((performance.now() - t0) * cps / 1000));
      el.textContent = text.slice(0, n);
      if (n >= text.length) return;
      await new Promise(r => requestAnimationFrame(r));
    }
  }

  const thin = " ";
  const int = n => (n < 0 ? "−" : "") + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const intCz = n => (n < 0 ? "−" : "") + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const fmt = {
    int,
    dec: (n, d = 1) => n.toFixed(d),
    pct: (p, d = 0) => (p * 100).toFixed(d) + "%",
    pp: d => (d >= 0 ? "+" : "−") + Math.abs(Math.round(d * 100)) + " pp",
    signed: (n, d = 0) => (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(d),
    czk: n => intCz(n) + "\u00a0Kč",
    intCz,
    mkc: n => (n / 1e6).toFixed(2) + "\u00a0M\u00a0Kč",
    eur: n => "€" + n.toFixed(2),
    usd: n => "$" + n.toFixed(2),
    day: d => d.getDate() + " " + MONTHS[d.getMonth()],
    dow: d => DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()],
    month: d => MONTHS[d.getMonth()],
    min: m => (m < 60 ? Math.round(m) + " min" : (m / 60).toFixed(1) + " h"),
  };
  const ymd = (y, m, d) => new Date(y, m - 1, d, 12);
  function addWorkdays(date, n) {
    const d = new Date(date);
    let left = Math.round(n);
    while (left > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 !== 0) left--; }
    return d;
  }
  function workdaysBetween(a, b) { let n = 0; const d = new Date(a); while (d < b) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 !== 0) n++; } return n; }

  // Small inline chart as an SVG string.
  function spark(values, { w = 120, h = 28, pad = 2, target = null, area = true, dot = true, min = null, max = null, cls = "" } = {}) {
    const lo = min ?? Math.min(...values, target ?? Infinity), hi = max ?? Math.max(...values, target ?? -Infinity);
    const x = i => pad + (i * (w - 2 * pad)) / (values.length - 1);
    const y = v => h - pad - ((v - lo) / (hi - lo || 1)) * (h - 2 * pad);
    const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    const last = values.length - 1;
    return `<svg class="spark ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">` +
      (area ? `<path class="spark-area" d="M${x(0)},${h - pad}L${pts.join("L")}L${x(last)},${h - pad}Z"/>` : "") +
      (target != null ? `<line class="spark-target" x1="${pad}" x2="${w - pad}" y1="${y(target)}" y2="${y(target)}"/>` : "") +
      `<polyline class="spark-line" points="${pts.join(" ")}"/>` +
      (dot ? `<circle class="spark-dot" cx="${x(last)}" cy="${y(values[last])}" r="2.4"/>` : "") + `</svg>`;
  }

  function store(ns) {
    const key = k => `athena-next:${ns}:${k}`;
    return {
      get(k, d) { try { const v = localStorage.getItem(key(k)); return v == null ? d : JSON.parse(v); } catch { return d; } },
      set(k, v) { try { localStorage.setItem(key(k), JSON.stringify(v)); } catch { /* storage unavailable */ } },
    };
  }

  // Animate an element from a previous rect to where it is now.
  function flip(el, first, { ms = 650, easing = EASE, scale = true } = {}) {
    if (reduced || !first) return;
    const last = el.getBoundingClientRect();
    const dx = first.left - last.left, dy = first.top - last.top;
    const sx = scale ? first.width / (last.width || 1) : 1, sy = scale ? first.height / (last.height || 1) : 1;
    return el.animate([{ transformOrigin: "0 0", transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transformOrigin: "0 0", transform: "none" }], { duration: ms, easing }).finished.catch(() => {});
  }

  // Press and hold to confirm. Sets --p (0..1) on the element while held.
  function hold(el, ms, onDone) {
    let raf = 0, t0 = 0, done = false;
    const set = p => el.style.setProperty("--p", p);
    const stop = () => { cancelAnimationFrame(raf); if (!done) { el.classList.remove("holding"); set(0); } };
    const tick = now => { const p = Math.min(1, (now - t0) / ms); set(p); if (p >= 1) { done = true; el.classList.remove("holding"); el.classList.add("held"); onDone(); } else raf = requestAnimationFrame(tick); };
    const start = e => { if (done || el.disabled) return; if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return; if (e.repeat) return; e.preventDefault(); el.classList.add("holding"); t0 = performance.now(); raf = requestAnimationFrame(tick); };
    el.addEventListener("pointerdown", start);
    el.addEventListener("keydown", start);
    ["pointerup", "pointerleave", "keyup", "blur"].forEach(ev => el.addEventListener(ev, stop));
    return { reset() { done = false; el.classList.remove("held"); set(0); } };
  }

  // Drag horizontally on an element to scrub a value (Tangle style).
  function scrub(el, { get, set, min, max, step = 1, pxPerStep = 6 }) {
    let x0 = 0, v0 = 0, active = false;
    el.addEventListener("pointerdown", e => { active = true; x0 = e.clientX; v0 = get(); el.setPointerCapture(e.pointerId); el.classList.add("scrubbing"); document.body.classList.add("is-scrubbing"); });
    el.addEventListener("pointermove", e => {
      if (!active) return;
      const v = Math.min(max, Math.max(min, v0 + Math.round((e.clientX - x0) / pxPerStep) * step));
      if (v !== get()) set(+v.toFixed(6));
    });
    const end = () => { active = false; el.classList.remove("scrubbing"); document.body.classList.remove("is-scrubbing"); };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
    el.tabIndex = 0;
    el.addEventListener("keydown", e => {
      const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? step : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -step : 0;
      if (d) { e.preventDefault(); set(+Math.min(max, Math.max(min, get() + d)).toFixed(6)); }
    });
  }

  const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sum = a => a.reduce((s, v) => s + v, 0);
  const mean = a => sum(a) / (a.length || 1);
  const median = a => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

  const NS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs = {}, ...kids) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
    for (const kid of kids.flat()) if (kid != null) el.append(kid instanceof Node ? kid : document.createTextNode(kid));
    return el;
  }

  return { reduced, $, $$, esc, h, frag, svg, sleep, rng, ease, EASE, tween, count, scramble, type, fmt, ymd, addWorkdays, workdaysBetween, spark, store, flip, hold, scrub, quantile, clamp, lerp, sum, mean, median };
})();
if (typeof module === "object") module.exports = K;
