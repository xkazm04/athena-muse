// What a page of hers can do, and all it can do: `window.athena`, bridge 1 (docs/features/pages.md, "What holds a page").
// It is the first script in the frame. Her code comes after it, is read as a stranger's, and never gets hold of the
// private line this one opens to the window. The records it holds are a copy: the window and the daemon have the say.
//
// Once a page is written it is kept for years, so a name here is never taken away and never changes what it means.
(() => {
  "use strict"; // or a stack, `caller` and `arguments` would hand her code the functions in here
  const up = window.parent, framed = up !== window;
  // Taken before her code can put something else in their place: what the private line goes through.
  const call = Function.prototype.call, bind = Function.prototype.bind;
  const own = (f, self) => call.call(bind, f, self), un = (f) => own(call, f);
  const { parse, stringify } = JSON, later = own(setTimeout, window), every = own(setInterval, window), frame = own(requestAnimationFrame, window), nowMs = own(performance.now, performance);
  const dataOf = un(Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data").get), portsOf = un(Object.getOwnPropertyDescriptor(MessageEvent.prototype, "ports").get);
  const PromiseOf = Promise, resolveLater = un(Promise.prototype.then), rules = window.athenaRules;
  delete window.athenaRules;
  const sayer = window.athenaSpoken;
  delete window.athenaSpoken;
  const pen = window.athenaPen;
  delete window.athenaPen;
  const tabler = window.athenaTable;
  delete window.athenaTable;
  const seat = document.getElementById("athena-boot"), boot = parse(seat.textContent);
  seat.remove();
  const copy = (x) => (x === undefined ? undefined : parse(stringify(x)));
  const set = boot.own, promise = boot.promise ?? null, trial = boot.trial ?? "", language = boot.language, root = document.documentElement;
  const ownLook = root.hasAttribute("data-own"); // it has its colours for both lights with it (compose.py): of the window's it takes none
  let today = boot.today, theme = boot.look;

  // ---- what a page has no use for is not there -------------------------------------------------------------------
  // The headers hold the walls; this only spares her code a refusal, and the person a box that is not Athena's.
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCIceTransport", "RTCDtlsTransport", "WebTransport", "WebSocket", "EventSource", "XMLHttpRequest", "fetch", "Worker", "SharedWorker", "speechSynthesis", "SpeechSynthesisUtterance", "SpeechRecognition", "webkitSpeechRecognition", "Notification", "showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker", "open", "alert", "confirm", "prompt", "print"]) {
    try { delete window[name]; Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false }); } catch { /* it cannot be taken away here: the headers refuse it */ }
  }
  // A link is never followed. With Alt held the browser would fetch and save what it names, past every header; a link in a
  // closed part of the page is not to be seen from here, so a press with Alt does nothing of the browser's own at all.
  { const no = un(Event.prototype.preventDefault), way = un(Event.prototype.composedPath), alt = un(Object.getOwnPropertyDescriptor(MouseEvent.prototype, "altKey").get), attr = un(Element.prototype.getAttribute), is = un(Element.prototype.matches);
    for (const type of ["click", "auxclick"]) addEventListener(type, (e) => {
      if (alt(e)) return no(e);
      const path = way(e);
      for (let i = 0; i < path.length; i++) if (path[i].nodeType === 1 && is(path[i], "a,area") && !/^\s*#/.test(attr(path[i], "href") ?? attr(path[i], "xlink:href") ?? "#")) return no(e);
    }, true); }
  const here = own(document.hasFocus, document);
  // The window counts a press only while this frame has the keyboard: a press on the page brings it here, whatever her code does.
  const come = own(window.focus, window);
  addEventListener("pointerdown", (e) => { if (e.isTrusted && !here()) come(); }, true);
  // A page on trial never has the keyboard, or it would take it from the person; where it would stand is kept here instead.
  let stand = null;
  if (trial) Object.defineProperty(document, "activeElement", { get: () => (stand?.isConnected ? stand : document.body), configurable: false });
  if (trial) { const theirs = un(HTMLElement.prototype.blur); Object.defineProperty(HTMLElement.prototype, "blur", { value: function () { if (stand === this) stand = null; theirs(this); }, writable: false, configurable: false }); }
  // Typing that is meant for Athena's own box stays there: the page moves the keyboard only while it has it.
  for (const P of [HTMLElement, SVGElement, MathMLElement]) { const theirs = un(P.prototype.focus); Object.defineProperty(P.prototype, "focus", { value: function (o) { if (trial) stand = this; if (here()) theirs(this, o); }, writable: false, configurable: false }); }
  { const theirs = un(HTMLDialogElement.prototype.showModal); Object.defineProperty(HTMLDialogElement.prototype, "showModal", { value: function () { if (here() || trial) theirs(this); }, writable: false, configurable: false }); }
  Object.defineProperty(window, "focus", { value: () => {}, writable: false, configurable: false });
  Object.defineProperty(Document.prototype, "execCommand", { value: () => false, writable: false, configurable: false });

  // ---- the private line -------------------------------------------------------------------------------------------
  const line = new MessageChannel(), post = own(MessagePort.prototype.postMessage, line.port1);
  let ids = 0, troubles = 0, troubled = 0;
  // A text, so that the window knows how long it is before it reads it. The message has no ancestor: `toJSON` on one would let
  // her code write another in its place. Of errors twenty a second are enough.
  const send = (type, data = {}) => {
    const id = ++ids;
    if (type === "error" || type === "unpressed") { const t = nowMs(); if (t - troubled > 1000) { troubled = t; troubles = 0; } if (++troubles > 20) return id; }
    post(stringify({ __proto__: null, id, type, ...data })); return id;
  };
  if (framed) up.postMessage({ athena: 1, type: "door", bridge: 1 }, "*", [line.port2]);
  addEventListener("message", (e) => e.stopImmediatePropagation(), true); // nobody writes to a page past the line
  addEventListener("error", (e) => { // a size told one picture later is a notice of the browser: nothing was thrown
    const w = String(e.message ?? "");
    if (!/^ResizeObserver loop /.test(w)) send("error", { words: w.slice(0, 300) });
  }, true);
  addEventListener("unhandledrejection", (e) => { let w = ""; try { w = String(e.reason?.message ?? e.reason); } catch { w = "an error without words"; } send("error", { words: w.slice(0, 300) }); }, true);
  every(() => send("alive"), 500);

  // ---- a real press ------------------------------------------------------------------------------------------------
  // One press, one act. A press of the mouse and one of a key wait side by side: what was typed is written when the
  // field is left, and that is the moment the next thing is pressed.
  // Beside its act a press may put one thing to the person (ask, propose, out): that only opens Athena's own card.
  const spare = { key: 0, hand: 0, wish: 0 };
  let presses = 0, held = false, leaving = false, lastSign = -1e9;
  let slipped = false;
  const sign = (sort) => { spare[sort] = spare.wish = ++presses; slipped = false; lastSign = nowMs(); send("press", { n: presses }); };
  const take = () => { const sort = leaving && spare.key ? "key" : spare.hand ? "hand" : "key", n = spare[sort]; spare[sort] = 0; return n; };
  const real = (e) => e.isTrusted || (trial !== "" && e.athenaTry === true);
  // Somebody is here: a key, a press or a scroll in here is heard by nobody outside. Told once a minute at most, without which
  // and where; what Athena does by herself at a quiet moment ends with it.
  let toldHere = -1e9;
  if (!trial) for (const type of ["keydown", "pointerdown", "wheel"]) addEventListener(type, (e) => { if (e.isTrusted && nowMs() - toldHere >= 60000) { toldHere = nowMs(); send("somebody"); } }, { capture: true, passive: true });
  // The keyboard is the page's once the person pressed on it or came to it with Tab, until they go to something of the window's. A letter that lands here without
  // that was meant for Athena's own box: it goes back there, and nothing on the page hears it.
  let invited = !framed || trial !== "";
  addEventListener("pointerdown", (e) => { if (real(e)) { invited = true; send("hand"); } }, true);
  for (const type of ["keydown", "keypress", "keyup", "beforeinput"]) addEventListener(type, (e) => {
    if (invited || !e.isTrusted) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (type === "keydown" && !e.ctrlKey && !e.metaKey && (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter")) send("stray", { key: e.key });
  }, true);
  addEventListener("keydown", (e) => { if (real(e) && !["Shift", "Control", "Alt", "Meta", "Escape", "Tab"].includes(e.key) && !(e.repeat && !e.key.startsWith("Arrow"))) sign("key"); }, true);
  addEventListener("pointerdown", (e) => { if (!real(e)) return; held = true; if (e.pointerType === "mouse" || trial) sign("hand"); }, true);
  addEventListener("pointerup", (e) => { if (!real(e)) return; if (act?.left) flush(true); if (e.pointerType !== "mouse" && !trial) sign("hand"); release(); }, true);
  addEventListener("pointercancel", (e) => { if (real(e)) release(); }, true);
  addEventListener("dragend", (e) => { if (real(e)) release(); }, true);
  addEventListener("drop", (e) => { if (real(e)) { if (!spare.hand) sign("hand"); release(); } }, true);
  // a list that opened over the page, a paste from a menu, a program that reads the screen aloud: no key and no pointer
  addEventListener("change", (e) => { if (!real(e)) return; if (!spare.key && !spare.hand) sign("hand"); leaving = !!spare.key; later(() => { leaving = false; }, 0); }, true);
  addEventListener("click", (e) => { if (real(e) && e.detail === 0 && !spare.key && !spare.hand && nowMs() - lastSign > 1000) sign("hand"); }, true);
  function release() { held = false; later(flush, 0); later(renew, 0); }

  // Who moves the focus, the keyboard or a pointer: only for the first is a ring drawn (look.css), as in the window (ui/ring.ts).
  const GOES = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "F6"]);
  const by = (who) => { if (root.dataset.by !== who) root.dataset.by = who; };
  by("pointer");
  addEventListener("pointerdown", (e) => { if (real(e)) by("pointer"); }, true);
  addEventListener("keydown", (e) => { if (real(e) && GOES.has(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "Tab" || !e.target?.closest?.("input,textarea,select,[contenteditable]"))) by("keys"); }, true);
  addEventListener("keyup", (e) => { if (real(e) && e.key === "Tab") by("keys"); }, true); // came in from the window: it was pressed there

  // A second press on the same spot, right after something moved there, is not taken (0.7 s, 12 px).
  let last = null;
  /** The record a press is about: the one it is in, or, for a button beside its row, the only one in the nearest box around it. */
  const recordAt = (e) => {
    const of = e.target?.closest?.("[data-record]")?.dataset.record; if (of) return of;
    if (e.target?.closest?.(".a-table")) return undefined; // its headings and its foot are about no row, also when only one is left
    for (let a = e.target?.parentElement; a && a !== document.body; a = a.parentElement) { const ids = new Set([...a.querySelectorAll("[data-record]")].map((x) => x.dataset.record)); if (ids.size) return ids.size === 1 ? [...ids][0] : undefined; }
    return undefined;
  };
  const nameAt = (e) => { const c = e.target?.closest?.("button,a,input,select,textarea,summary,[role],[tabindex]"); return c ? `${c.tagName}|${c.getAttribute("aria-label") ?? c.textContent}` : ""; };
  const slip = (e) => {
    if (!real(e) || !last || nowMs() - last.t >= 700 || Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 12) return false;
    // "Try 3 months" and, come in its place, "Change it to 3 months" are two things; "+1 (3)" and "+1 (4)" are one
    const bare = (w) => w.replace(/[\d\s.,:]+/g, ""), other = bare(nameAt(e)) !== bare(last.name);
    if (last.of) return recordAt(e) !== last.of || other;
    return last.name !== "" && (last.acted ? nameAt(e) !== last.name : other);
  };
  const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  addEventListener("pointerdown", (e) => { slipped = slip(e); if (slipped) { spare.hand = spare.wish = 0; stop(e); return; } if (real(e)) last = { t: nowMs(), x: e.clientX, y: e.clientY, of: recordAt(e), name: nameAt(e), acted: false }; }, true);
  for (const type of ["mousedown", "pointerup", "mouseup", "click", "dblclick"]) addEventListener(type, (e) => { if (slipped && real(e) && e.detail >= 0 && last && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 12) stop(e); }, true);
  // By keyboard the same: Enter again, with the focus moved on to the next row. A key in between says that it is meant.
  let entered = null, held_ = false;
  addEventListener("keydown", (e) => {
    if (!real(e) || ["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    if (e.key !== "Enter" && e.key !== " ") { entered = null; return; }
    const of = recordAt(e); held_ = !!entered?.of && nowMs() - entered.t < 400 && of !== entered.of;
    if (held_) { if (e.repeat) entered.t = nowMs(); spare.key = spare.wish = 0; stop(e); } else entered = { t: nowMs(), of };
  }, true);
  addEventListener("keyup", (e) => { if (held_ && real(e) && (e.key === "Enter" || e.key === " ")) { held_ = false; stop(e); } }, true);

  // ---- the records --------------------------------------------------------------------------------------------------
  const KINDS = Object.fromEntries(set.kinds.filter((k) => !k.retired).map((k) => [k.key, k])), VALUES = Object.fromEntries(set.values.map((v) => [v.key, v]));
  const FIGURES = Object.fromEntries(set.figures.map((f) => [f.key, f])), LISTS = Object.fromEntries(set.lists.map((l) => [l.key, l]));
  const idOf = (kind, key) => `${kind}:${key}`;
  /** What the daemon last said, and the acts it has not answered yet, laid over it. */
  let base = new Map(boot.records.map((r) => [idOf(r.kind, r.key), r])), waiting = [], rows = base, now = new Map(), recs = [];
  const lay = (from, ops) => {
    const out = new Map(from);
    let turn = 1; for (const r of out.values()) turn = Math.max(turn, r.turn + 1);
    for (const op of ops) {
      const id = idOf(op.kind, op.key), old = out.get(id);
      if (op.do === "remove") { out.delete(id); continue; }
      const fields = { ...old?.fields, ...op.fields }; for (const f of op.empty ?? []) delete fields[f];
      const touched = new Set([...Object.keys(op.fields ?? {}), ...(op.empty ?? []), ...(op.do === "keep" && !op.only ? old?.guessed ?? [] : [])]), guessed = (old?.guessed ?? []).filter((f) => !touched.has(f)); // a press takes only its own fields out of what is guessed
      const was = op.do === "keep" ? old?.was : old ? [...(old.was ?? []), { day: old.changed, turn: old.turn, fields: old.fields }].slice(-40) : op.was ? [{ day: today, turn, fields: op.was }] : undefined;
      const row = { kind: op.kind, key: op.key, fields, source: old?.source ?? { origin: "person", day: today }, changed: op.do === "keep" ? old.changed : today, turn: op.do === "keep" ? old.turn : turn };
      if (old?.sources || (old && op.do !== "keep")) row.sources = { ...old.sources, ...(op.do === "keep" ? {} : Object.fromEntries(Object.keys(op.fields ?? {}).map((f) => [f, { origin: "person", day: today }]))) }; if (old?.asked) row.asked = old.asked; if (guessed.length) row.guessed = guessed; if (was?.length) row.was = was;
      out.set(id, row);
    }
    return out;
  };
  let version = 0; // of the records: another one after every change
  const reckon = () => { version++; rows = waiting.reduce((m, a) => lay(m, a.ops), base); recs = [...rows.values()].map(rules.ofRow); now = rules.figures(set, recs, today); };
  reckon();
  const text = (x) => String(x ?? "");
  const heard = new Set(), looked = new Set();
  const ring = (all, ...given) => { for (const f of [...all]) { try { f(...given); } catch (e) { send("error", { words: String(e?.message ?? e).slice(0, 300) }); } } };
  const changed = () => { reckon(); ring(heard); again(); soon(); };
  const sight = {}, seen = (kind) => (sight[kind] ??= new Set([...(promise?.reads?.[kind] ?? KINDS[kind].fields.map((f) => f.key)), ...(promise?.changes?.[kind] ?? []), KINDS[kind].title]));
  const WHO = { person: "fromYou", model: "fromDraft", file: "fromFile" };
  const said = (s) => ({ ...s, from: mark(WHO[s.origin.split(":")[0]] ?? "fromElse") });
  /** The days in a record that only she had in mind and that went by: field -> the day. The page is not given them as its days, or it says "was due" over a day nobody gave. */
  const ideasOf = (r) => { if (!r?.guessed?.length || !KINDS[r.kind]) return {}; const x = rules.ofRow(r); return Object.fromEntries(KINDS[r.kind].fields.filter((f) => f.type === "day" && r.fields[f.key] < today && rules.idea(x, f.key)).map((f) => [f.key, r.fields[f.key]])); };
  const shownAs = (r) => {
    const may = r.kind === "value" ? null : seen(r.kind), out = {}, ideas = ideasOf(r);
    for (const [k, v] of Object.entries(r.fields)) if ((!may || may.has(k)) && !(k in ideas)) out[k] = copy(v);
    out.kind = r.kind; out.key = r.key; out.source = said(r.source); out.changed = r.changed;
    const guessed = (r.guessed ?? []).filter((f) => (!may || may.has(f)) && !(f in ideas)); if (guessed.length) out.assumed = guessed;
    const had = Object.entries(ideas).filter(([f]) => may.has(f)); if (had.length) out.source.ideas = Object.fromEntries(had.map(([f, d]) => [f, { day: d, words: mark("idea", { day: dated(d) }) }]));
    if (r.sources) out.sources = Object.fromEntries(Object.entries(r.sources).map(([k, s]) => [k, said(s)]));
    if (r.was) out.was = copy(r.was);
    return out;
  };
  const known = (all, key, what) => { if (!Object.hasOwn(all, key)) throw new Error(`athena: no ${what} "${key}" (there are: ${Object.keys(all).join(", ")})`); return all[key]; };

  // ---- one press, one act, one Undo ---------------------------------------------------------------------------------
  const past = []; // on a trial alone: what the acts of this look did, so that Undo can be tried
  let act = null;
  const may = (kind, what) => { if (promise && !(promise.changes[kind] ?? []).includes(what)) throw new Error(`athena: this page does not say that it changes "${kind}.${what}"`); };
  const change = (op) => {
    for (const g of giving) gave.add(g);
    const from = giving.filter((g) => g.typed);
    if (!act) {
      const fresh = spare.key || spare.hand;
      if (!fresh) { send("unpressed", { of: idOf(op.kind, op.key) }); throw new Error("athena: something is written only when the person presses"); }
      act = { n: take(), ops: [], from: [], says: "", id: 0, left: leaving }; waiting.push(act);
      if (leaving) later(() => flush(true), 0); else if (!held) later(flush, 0);
    }
    for (const g of from) if (!act.from.includes(g)) act.from.push(g);
    const id = idOf(op.kind, op.key), i = act.ops.findIndex((o) => idOf(o.kind, o.key) === id), first = act.ops[i];
    // each record stands in an act once, as it is at its end
    if (i < 0) act.ops.push(op);
    else if (op.do === "remove") { act.ops.splice(i, 1); if (!first.fresh) act.ops.push(op); }
    else if (op.do === "keep") act.ops[i] = first.do === "put" ? first : op;
    else { const fields = { ...first.fields, ...op.fields }, empty = [...new Set([...(first.empty ?? []), ...(op.empty ?? [])])].filter((f) => !Object.hasOwn(op.fields, f)); for (const f of op.empty ?? []) delete fields[f]; act.ops[i] = { ...first, do: "put", fields, empty }; }
    if (last) last.acted = true;
    changed();
  };
  function flush(whileHeld = false) {
    if (!act || (held && whileHeld !== true)) return;
    const one = act; act = null;
    if (!one.ops.length) { waiting = waiting.filter((a) => a !== one); changed(); return; }
    const row = ({ kind, key, fields, empty, was }) => ({ kind, key, ...(fields && Object.keys(fields).length ? { fields } : {}), ...(empty?.length ? { empty } : {}), ...(was ? { was } : {}) });
    const body = { put: one.ops.filter((o) => o.do === "put").map(row), keep: one.ops.filter((o) => o.do === "keep").map(row), remove: one.ops.filter((o) => o.do === "remove").map((o) => idOf(o.kind, o.key)) };
    // what keeps somebody safe is asked about before it goes: which field, and what it held
    const asks = one.ops.flatMap((o) => { const old = o.fresh || o.do === "keep" ? null : base.get(idOf(o.kind, o.key)); return !old || !KINDS[o.kind] ? [] : KINDS[o.kind].fields.filter((f) => f.careful && old.fields[f.key] !== undefined && (o.do === "remove" || o.empty?.includes(f.key) || (Object.hasOwn(o.fields ?? {}, f.key) && stringify(o.fields[f.key]) !== stringify(old.fields[f.key])))).map((f) => ({ of: idOf(o.kind, o.key), title: text(old.fields[KINDS[o.kind].title]), field: f.key, held: copy(old.fields[f.key]) })); });
    one.id = send("act", { press: one.n, ...(asks.length ? { asks } : {}), ...(one.says ? { says: one.says.slice(0, 200) } : {}), ...Object.fromEntries(Object.entries(body).filter(([, l]) => l.length)) });
    if (trial) { past.push(base); base = lay(base, one.ops); waiting = waiting.filter((a) => a !== one); changed(); }
  }
  const NUMBERS = new Set(["number", "money"]);
  const clean = (kind, fields, fresh = false) => {
    const put = {}, empty = [];
    for (const [k, v] of Object.entries(fields ?? {})) {
      const f = kind === "value" ? null : KINDS[kind].fields.find((x) => x.key === k);
      if (kind !== "value" && !f) throw new Error(`athena: "${kind}" has no field "${k}" (there are: ${KINDS[kind].fields.map((x) => x.key).join(", ")})`);
      if (kind !== "value" && !fresh) may(kind, k); // whoever may add one may say what it is
      if (v === undefined) continue;
      if (v === null || v === "" || (Array.isArray(v) && !v.length)) empty.push(k);
      else if (typeof v === "number" && !Number.isFinite(v)) throw new Error(`athena: "${k}" is no number (athena.read tells a number from words)`);
      else put[k] = f && NUMBERS.has(f.type) && typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : copy(v);
    }
    const wrong = kind === "value" ? [] : rules.losses({ ...set, kinds: [{ ...KINDS[kind], fields: KINDS[kind].fields.filter((f) => !["link", "links"].includes(f.type)) }] }, [{ kind, key: "x", ...Object.fromEntries(Object.entries(put).filter(([k]) => !["link", "links"].includes(KINDS[kind].fields.find((f) => f.key === k).type))) }]);
    if (wrong.length) throw new Error(`athena: ${wrong[0].says}`);
    return { fields: put, empty };
  };
  const slug = (words) => String(words ?? "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const freeKey = (kind, fields) => { const stem = slug(fields?.[KINDS[kind].title]) || kind; let key = stem; for (let n = 2; rows.has(idOf(kind, key)); n++) key = `${stem}-${n}`; return key; };
  const write = (kind, key, fields, was) => {
    if (kind === "value") { oneValue(key); return write1("value", key, fields); }
    known(KINDS, kind, "kind");
    const given = key === null || key === undefined, k = given ? freeKey(kind, fields) : String(key), there = rows.has(idOf(kind, k));
    if (!there) may(kind, "+");
    // a day set by hand for a thing that was done once opens it again
    const f = KINDS[kind].fields.find((x) => x.type === "rhythm"), old = rows.get(idOf(kind, k))?.fields ?? {}, more = { ...fields };
    // a form that gives every field gives an empty day where hers went by: nobody emptied it
    for (const d of Object.keys(ideasOf(rows.get(idOf(kind, k))))) if (d in more && (more[d] === null || more[d] === "")) delete more[d];
    if (f && there && f.next && more[f.next] && more[f.next] !== old[f.next] && f.last && !(f.last in more) && (!old[f.key] || old[f.key] === "once") && old[f.last]) more[f.last] = null;
    write1(kind, k, more, there ? undefined : was, !there);
    return given ? k : shownAs(rows.get(idOf(kind, k)));
  };
  const write1 = (kind, key, fields, was, fresh = false) => change({ do: "put", kind, key, ...clean(kind, fields, fresh || !!act?.ops.some((o) => o.fresh && o.kind === kind && o.key === key)), ...(was && typeof was === "object" ? { was: copy(was) } : {}), ...(fresh ? { fresh } : {}) });
  const oneValue = (key) => { known(VALUES, key, "value"); if (promise && !(promise.changes.value ?? []).includes(key)) throw new Error(`athena: this page does not say that it changes the value "${key}"`); };
  /** "Yes, that is right" is said of what stood there: a day of hers that went by was not shown, and stays hers. `only`: that field alone. */
  const keepOne = (kind, key, only) => {
    if (kind !== "value") known(KINDS, kind, "kind");
    const r = rows.get(idOf(kind, key)), ideas = ideasOf(r), all = (r?.guessed ?? []).filter((f) => (only ? f === only : !(f in ideas)) && r.fields[f] !== undefined); if (!all.length) return;
    change({ do: "keep", kind, key: String(key), fields: Object.fromEntries(all.map((f) => [f, r.fields[f]])), ...(only || Object.keys(ideas).length ? { only: true } : {}) });
  };
  const removeOne = (kind, key) => { known(KINDS, kind, "kind"); may(kind, "-"); const id = idOf(kind, key); if (rows.has(id)) change({ do: "remove", kind, key: String(key) }); };

  // ---- what comes back --------------------------------------------------------------------------------------------
  // What Athena carries on waits while somebody types, and is in before what they put in next.
  let carried = [], lit = new Set();
  const typing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || (a.tagName === "INPUT" && !/^(checkbox|radio|button|submit|range)$/.test(a.type))); };
  const into = (given, gone) => { const m = new Map(base); for (const r of given ?? []) m.set(idOf(r.kind, r.key), r); for (const id of gone ?? []) m.delete(id); base = m; };
  const carry = () => { const all = carried; carried = []; if (!all.length) return; lit = new Set(all.flatMap((c) => (c.rows ?? []).map((r) => idOf(r.kind, r.key)))); for (const c of all) { into(c.rows, c.removed); for (const r of c.rows ?? []) own_.add(r.turn); } const mine = lit; later(() => { if (lit === mine) { lit = new Set(); soon(); } }, 8000); changed(); };
  /** A place for the window's answer: near what was lit and never over it, where the fewest words and controls stand; only there when
   *  nothing of it can be seen in this view. */
  const spot = (there, until, [wide, high]) => {
    const box = (r) => [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(until, r.bottom)], real_ = ([a, b, c, d]) => c - a > 1 && d - b > 1;
    const taken = [...document.querySelectorAll("input,textarea,select,canvas,svg,img")].filter((e) => e.checkVisibility()).map((e) => box(e.getBoundingClientRect())), lits = there.map((e) => box(e.getBoundingClientRect()));
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let n = walk.nextNode(), i = 0; n && i < 1500; n = walk.nextNode(), i++) if (n.data.trim() && n.parentElement?.checkVisibility()) { range.selectNodeContents(n); for (const r of range.getClientRects()) taken.push(box(r)); }
    const over = ([a, b, c, d], [e, f, g, h]) => Math.max(0, Math.min(c, g) - Math.max(a, e)) * Math.max(0, Math.min(d, h) - Math.max(b, f)), away = ([a, b, c, d], [e, f, g, h]) => Math.hypot(Math.max(0, e - c, a - g), Math.max(0, f - d, b - h));
    const stands_ = taken.filter(real_), shapes = [[wide, high], [wide * 0.6, high * 1.8]].filter(([w]) => w >= 280 || w === wide).map(([w, h]) => [Math.min(w, innerWidth - 24), h]);
    let best = null, least = Infinity;
    for (const [w, h] of shapes) for (let y = 8; y + h <= until; y += 12) for (let x = 12; x + w <= innerWidth - 12; x += 24) {
      const at = [x, y, x + w, y + h], wider = [x - 8, y - 8, x + w + 8, y + h + 8];
      if (lits.some((l) => over(wider, l))) continue;
      let cost = lits.length ? Math.min(...lits.map((l) => away(at, l))) * 60 : until - y; // a step away counts as much as a word covered
      for (const t of stands_) { if (cost >= least) break; cost += over(at, t); }
      if (cost < least) { least = cost; best = [x, y, w, h]; }
    }
    return best;
  };
  /** Brings what was lit into sight: into the first `until` px of the page, where nothing of the window lies over it. The answer:
   *  whether it is in this view at all, whether it can be seen there, and what it is. */
  const inSight = (until, size) => {
    const mine = [...lit], all = [...document.querySelectorAll("[data-record]")].filter((e) => lit.has(e.dataset.record) && e.checkVisibility() && e.getBoundingClientRect().height > 0);
    const seen = (e) => { const r = e.getBoundingClientRect(), y = r.top + Math.min(r.height, 80) / 2; return y > 0 && y < until && r.left < innerWidth && r.right > 0 && e.contains(document.elementFromPoint(Math.max(1, Math.min(innerWidth - 1, r.left + r.width / 2)), y)); };
    if (all.length && !all.some(seen)) {
      const e = all[0]; e.scrollIntoView({ block: "center" });
      const over = e.getBoundingClientRect().bottom + 12 - until;
      if (over > 0) for (let p = e.parentElement; p; p = p.parentElement) { const was = p.scrollTop; p.scrollTop += over; if (p.scrollTop !== was) break; }
    }
    const there = all.filter(seen);
    send("lit", { here: all.length > 0, seen: there.length > 0, ...(size ? { at: spot(there, until, size) } : {}), of: mine.find((id) => rows.has(id)) ?? "" });
  };
  /** Which of the records the window names can be seen now without scrolling, and whether any words of the page stand in that
   *  place. Yes or no for what the window named: it learns nothing else of the page. */
  const thereNow = (of, at) => {
    const seen = (e) => { if (!e.checkVisibility()) return false; const r = e.getBoundingClientRect(), y = r.top + Math.min(r.height, 80) / 2, x = r.left + Math.min(r.width, 80) / 2; return r.height > 0 && y > 0 && y < innerHeight && x > 0 && x < innerWidth && e.contains(document.elementFromPoint(x, y)); };
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), range = document.createRange(); let clear = true;
    for (let n = words.nextNode(); n && clear; n = words.nextNode()) {
      if (!n.data.trim() || !n.parentElement?.checkVisibility({ visibilityProperty: true })) continue;
      range.selectNodeContents(n); clear = ![...range.getClientRects()].some((r) => r.left < at.right && r.right > at.left && r.top < at.bottom && r.bottom > at.top);
    }
    send("there", { seen: of.map((id) => [...document.querySelectorAll(`[data-record="${CSS.escape(id)}"],[data-opens="${CSS.escape(`record:${id}`)}"]`)].some(seen)), clear });
  };
  addEventListener("focusout", () => later(() => { if (!typing()) carry(); }, 60));
  const answers = new Map();
  let trying = null;
  const heed = (m) => { switch (m?.type) {
    case "answer": {
      const { id, what, rows: given, removed, failed } = m, mine = waiting.find((a) => a.id === id);
      if (mine) { waiting = waiting.filter((a) => a !== mine); if (failed === true) typedAgain(mine); for (const r of given ?? []) own_.add(r.turn); into(given, removed); changed(); return; }
      answers.get(id)?.(what);
      return;
    }
    case "records": if (m.all) base = new Map(); into(m.rows, m.removed); changed(); return;
    case "carried": carried.push(m); if (!typing()) carry(); return;
    case "says": spoken = m.words ?? []; soon(); return;
    case "look": { const { look, dress } = m; theme = look === "light" ? "light" : "dark"; root.setAttribute("data-look", theme); if (!ownLook) for (const [k, v] of Object.entries(dress ?? {})) if (/^[a-z0-9-]{1,20}$/.test(k) && k !== "calm") root.style.setProperty(`--${k}`, String(v)); root.toggleAttribute("data-calm", !!dress?.calm); ring(looked, theme); again(); soon(); return; }
    case "day": today = m.day; changed(); return;
    case "yours": invited = m.yours === true || !framed || trial !== ""; return;
    case "open": open(text(m.to)); return;
    case "back": stepBack(); return;
    case "quiet": send("quiet", { busy: busy(), held: busy(false) }); return;
    case "sight": if (lit.size) frame(() => inSight(+m.until || innerHeight, m.answer?.map?.(Number))); return;
    case "there": { const of = (m.of ?? []).map(String), at = m.at ?? {}; frame(() => thereNow(of, at)); return; }
    case "try": trying?.(m);
  } };
  // Another version may take this page's place only while nobody is at it: no press just now, no words that are not given
  // yet, here or in a view that was left, no act on its way, nothing open over the page. An empty field that only has the
  // keyboard is let go after a while.
  const busy = (home = true) => { // `home`: standing in another place of the page counts too
    const rest = nowMs() - lastSign, a = document.activeElement;
    if (rest < 3000 || held || waiting.length || jot.trim() || (home && hereNow() !== "home") || document.querySelector("dialog[open]")) return true;
    if (here() && typing() && (rest < 20000 || a.isContentEditable || a.value)) return true;
    return fieldsOf(document).some(([, e]) => typedIn(e)) || [...left.values()].some((v) => Object.keys(v.typed).length > 0);
  };
  // While this runs, `window.event.target` is the port itself, for whoever asks. So nothing is called here that her code could
  // have put something in the place of: what was said is taken out and looked at when the event is over. (A microtask is too
  // early: it still runs within the event.)
  line.port1.onmessage = (e) => { later(heed, 0, dataOf(e)); };

  /** What became of something that was put to the person: `what` now, and the last word to whoever waits for it. */
  const answered = (id) => {
    let what = "waiting", done; const end = new PromiseOf((d) => { done = d; });
    answers.set(id, (w) => { what = w; if (w !== "waiting") { answers.delete(id); done(w); ring(heard); again(); } });
    if (trial) later(() => answers.get(id)?.("not_sent"), 0);
    return Object.freeze({ get what() { return what; }, then: (yes, no) => resolveLater(end, yes, no) });
  };
  const wish = (type, data) => { const press = spare.wish; if (!press) { send("unpressed", { of: type }); throw new Error(`athena: ${type} waits for a press of the person`); } spare.wish = 0; return answered(send(type, { press, ...data })); };

  // ---- words -------------------------------------------------------------------------------------------------------
  // The window sends them in the page's language (`frame.page.*` of its catalog); these are the same, for a page alone.
  const MARKS = { drafted: "Drafted by Athena", rests: "Rests on {n} drafted by Athena", fromYou: "you", fromDraft: "drafted by Athena", fromFile: "a file you brought", fromElse: "another app", open: "no day yet", idea: "I had {day} in mind", takeDay: "Keep that day", away: "paused", done: "done {day}", over: "ended {day}", late: "due {day}, not noted yet", lateLong: "due since {day}, nothing noted", instead: "{day} instead of {other}, this once", doneNext: "done today, next {day}", doneToday: "done today", none: "there is none", which: "Which day is meant?", number: "Which number is meant?", time: "What time is meant?", pick: "Pick a day", prev: "The month before", next: "The next month", dayField: "A day, for example {day}", back: "Back", print: "Print", copy: "Copy", save: "Save", nothing: "Nothing leaves by itself.", now: "It says now: {day}", overview: "Overview", places: "Places", asks: "Write down whatever comes to mind…", write: "Write it down", writer: "Written by", noted: "A note", yes: "yes", no: "no", isNew: "new", isGone: "{what} was taken out", nowIs: "{what}: {value}", empty: "empty", kept: "Must not know of this: {what}", keptUntil: "Must not know of this until {day}: {what}",
    // what a table says (table.js)
    aToZ: "A to Z", zToA: "Z to A", largest: "largest first", smallest: "smallest first", latest: "latest first", earliest: "earliest first", inOrder: "in their order", turned: "the other way round", sorted: "Sorted by {what}, {how}", ownOrder: "In its own order again", narrow: "Narrow by {what}", widen: "Do not narrow by {what}", contains: "Contains", from: "From", upTo: "To", span: "{from} to {to}", onward: "from {from}", atMost: "up to {to}", andMore: "{what} and {n} more", rowsOf: "{from} to {to} of {n}", ofAll: "{n} of {all}", showAll: "Show all", pages: "Pages", pageN: "Page {n}", pageBack: "The page before", pageOn: "The next page", rowsAt: "Rows on a page", whatFits: "What fits", noMatch: "Nothing matches.", noneYet: "Nothing there yet.", leftOver: "No longer matches", chosen: "{n} chosen", chosenElse: "{n} chosen, {other} of them elsewhere", choose: "Choose {what}", chooseAll: "Choose all {n}", chooseNone: "Choose none", sumAll: "All {n}", sumOf: "The {n} that match" };
  function mark(key, vars = {}) { return String(boot.marks?.[key] ?? MARKS[key] ?? key).replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? "")); }
  // the months of the Levant are not those of Egypt: Arabic follows the country the project is in
  const land = language === "ar" && set.region ? `-${set.region.slice(0, 2)}` : "", tag = language === "ar" ? `ar${land}-u-ca-gregory-nu-latn` : language === "en" ? "en-GB" : language;
  const stamp = (d) => Date.parse(`${d}T00:00:00Z`), iso = (n) => new Date(n).toISOString().slice(0, 10), plus = (d, n) => iso(stamp(d) + n * 864e5);
  const dated = (d) => new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(stamp(d)).replace(language === "en" ? "," : "\0", "");
  const near = (d) => { const n = Math.round((stamp(d) - stamp(today)) / 864e5); return Math.abs(n) < 2 ? new Intl.RelativeTimeFormat(tag, { numeric: "auto" }).format(n, "day") : dated(d); };
  const standing = (s) => {
    if (s.idea) return mark("idea", { day: dated(s.idea) });
    if (s.state === "late") return mark(s.missed > 1 ? "lateLong" : "late", { day: dated(s.since) });
    if (s.state === "done") return mark("done", { day: near(s.on ?? today) });
    if (s.state === "over") return mark("over", { day: near(s.day ?? today) });
    if (s.state === "away") return mark("away");
    if (s.on) return s.day ? mark("doneNext", { day: near(s.day) }) : mark("doneToday");
    return s.state === "open" ? mark("open") : s.instead ? mark("instead", { day: near(s.day), other: dated(s.instead) }) : near(s.day);
  };
  const number = (v) => (typeof v === "number" ? new Intl.NumberFormat(tag, { maximumFractionDigits: 2 }).format(v) : /^\d{4}-\d\d-\d\d$/.test(String(v)) ? near(v) : String(v));
  /** The sentence for what a figure is now: "one short", never "room for -1 more". */
  const inWords = (states, value, shown = { text: number }) => { if (!states) return undefined; const s = value === undefined ? states.unknown : value === 0 ? states.zero ?? states.known : typeof value === "number" && value < 0 ? states.under ?? states.known : states.known; return s && sayer.put(s, "n", shown.text(typeof value === "number" && value < 0 && states.under ? -value : value ?? ""), !!shown.about, set.language); };
  /** A figure as it is said: what comes out of a division as "13" or "about 14", with the exact number behind it (`spoken.js`). */
  const LOOSE = new Set(set.figures.filter((f) => sayer.loose(set, f.key)).map((f) => f.key));
  const saidOf = (key, v, over) => {
    if (typeof v !== "number" || !LOOSE.has(key)) return { text: number };
    const held = Object.fromEntries(set.values.map((x) => [x.key, over.rows.get(idOf("value", x.key))?.fields.value])), others = Object.fromEntries(set.figures.map((f) => [f.key, over.now.get(f.key)?.value]));
    const as = sayer.said(set, key, held, { ...others, [key]: v }); if (!as) return { text: number };
    const { n: said, digits, about } = as;
    return { about, n: said, exact: said === v ? "" : number(v), text: (n) => new Intl.NumberFormat(tag, { maximumFractionDigits: Math.max(digits, 2) }).format(n === v ? said : -said) };
  };

  // ---- elements ------------------------------------------------------------------------------------------------------
  // The browser's own append writes nothing as the word "null", and a list as "[object ...]". Here they are left out and opened.
  const given = (l) => l.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false && x !== true);
  for (const P of [Element.prototype, Document.prototype, DocumentFragment.prototype, CharacterData.prototype]) for (const n of ["append", "prepend", "replaceChildren", "before", "after", "replaceWith"]) { const theirs = P[n]; if (typeof theirs === "function") P[n] = function (...l) { return theirs.apply(this, given(l)); }; }
  // `__was`: what a field held when it was drawn. What differs from it was typed, and belongs to the person until it is given.
  const FIELDS = "input:not([type=button],[type=submit],[type=reset],[type=image],[type=hidden],[type=file]),textarea,select";
  const holdsNow = (e) => (/^(checkbox|radio)$/.test(e.type) ? e.checked : e.value);
  const typedIn = (e) => e.__was !== undefined && holdsNow(e) !== e.__was && !taken(e);
  /** The frame itself is moving the focus, not the person. */
  let placing = false;
  for (const type of ["change", "blur", "focusout"]) addEventListener(type, (e) => { if (placing) e.stopImmediatePropagation(); }, true);
  const SVG = new Set("svg g path circle ellipse rect line polyline polygon text tspan textPath defs clipPath pattern linearGradient radialGradient stop marker mask use symbol foreignObject".split(" "));
  const el = (name, attrs, ...inside) => {
    if (attrs instanceof Node || Array.isArray(attrs) || (attrs !== null && attrs !== undefined && typeof attrs !== "object")) { inside.unshift(attrs); attrs = null; }
    const e = SVG.has(name) ? document.createElementNS("http://www.w3.org/2000/svg", name) : document.createElement(name);
    for (const [k, v] of Object.entries(attrs ?? {})) {
      if (v === null || v === undefined || v === false) continue;
      if (typeof v === "function") { const type = k.replace(/^on:?/, "").toLowerCase(); e.addEventListener(type, v); (e.__on ??= {})[type] = v; }
      else if (k === "style" && typeof v === "object") for (const [n, w] of Object.entries(v)) { if (w !== null && w !== undefined) n.startsWith("--") ? e.style.setProperty(n, w) : (e.style[n] = w); }
      else if (k === "dataset") Object.assign(e.dataset, v);
      else if (k === "class" || k === "className") e.setAttribute("class", [v].flat(Infinity).filter(Boolean).join(" "));
      else if (k === "value" || k === "checked" || k === "selected" || k === "disabled") e[k] = v;
      else e.setAttribute(k === "htmlFor" ? "for" : k, v === true ? "" : String(v));
    }
    for (const x of given(inside)) if (x !== "") e.append(x instanceof Node ? x : String(x));
    if (name === "select" && attrs && "value" in attrs) e.value = attrs.value ?? "";
    if (e.matches(FIELDS)) e.__was = holdsNow(e);
    return e;
  };
  /** Draws again without taking the keyboard, a line that is being typed or what is held out of the person's hand: what is
   *  alike stays, what differs is put right, what moved is moved. `el` is one element or a list of them. */
  const draw = (box, fresh) => {
    const busy = document.activeElement, keyed = (n) => (n.nodeType === 1 ? n.id || n.dataset?.key || n.dataset?.record || n.dataset?.day || "" : "");
    const alike = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyed(a) === keyed(b) && (a.nodeType !== 1 || a.type === b.type);
    const morph = (a, b) => {
      if (a.__table) { a.__table = b.__table; return void tables.again(a); } // it draws itself: what is open in it and half typed is its own
      if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
      for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === "open" && a.id && a.tagName === "DETAILS") && !["data-assumed", "data-carried", "data-now", "data-told", "data-held"].includes(name)) a.removeAttribute(name);
      for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
      const on = new Set([...Object.keys(a.__on ?? {}), ...Object.keys(b.__on ?? {})]);
      for (const type of on) { if (a.__on?.[type]) a.removeEventListener(type, a.__on[type]); if (b.__on?.[type]) a.addEventListener(type, b.__on[type]); }
      if (on.size) a.__on = b.__on;
      if (b.__drag) a.__drag = b.__drag;
      if (a.tagName === "DETAILS" && a.open && givenIn(a)) a.open = false;
      if (a.dataset.says !== undefined || a.__whole) return; // hers, or the frame's own field: nobody draws inside it
      if (a.tagName !== "SELECT") inside(a, [...b.childNodes]);
      const mine = a.matches(FIELDS) && typedIn(a);
      if (/^(INPUT|TEXTAREA)$/.test(a.tagName)) { if (a !== busy && !mine) { if (a.value !== b.value) a.value = b.value; a.__was = b.__was; } if (!mine && a.checked !== b.checked) a.checked = b.checked; }
      else if (a.tagName === "SELECT" && a !== busy) { const chosen = a.value; a.replaceChildren(...b.childNodes); a.value = mine ? chosen : b.dataset.value ?? b.value; if (!mine) a.__was = a.value; }
      if ("disabled" in a && a.disabled !== b.disabled) a.disabled = b.disabled;
    };
    const inside = (a, news) => {
      const olds = [...a.childNodes], used = new Set();
      const of = new Map(news.map((n) => { const k = keyed(n), match = olds.find((o) => !used.has(o) && alike(o, n) && (k || !keyed(o))); if (match) used.add(match); return [n, match]; }));
      for (const o of olds) if (!used.has(o)) o.remove();
      let at = a.firstChild;
      for (const n of news) {
        const match = of.get(n);
        if (match) {
          // the browser takes the keyboard from whatever is moved: what holds it stays, and the others go round it
          if (match !== at && busy && match.contains(busy)) while (at && at !== match) { const next = at.nextSibling; match.after(at); at = next; }
          const value = n.tagName === "SELECT" ? n.value : null; if (value !== null) n.dataset.value = value; if (match !== at) a.insertBefore(match, at); morph(match, n); at = match.nextSibling; }
        else a.insertBefore(n, at);
      }
    };
    const mine = busy && busy !== box && box.contains(busy) ? spotOf(box, busy) : null, from = mine && typeof busy.selectionStart === "number" ? [busy.selectionStart, busy.selectionEnd] : null;
    inside(box, given([fresh]).map((x) => (x instanceof Node ? x : document.createTextNode(String(x)))));
    tables.fits(box);
    if (busy && busy !== document.activeElement && busy.isConnected) { placing = true; busy.focus({ preventScroll: true }); placing = false; if (from) try { busy.setSelectionRange(...from); } catch { /* a field without letters */ } }
    // its row is gone: what stands in its place has the keyboard, or whoever works without a mouse begins at the top again
    else if (mine && !busy.isConnected && document.activeElement === document.body) { const all = [...box.querySelectorAll(CAN)], to = spotIn(box, mine) ?? all[Math.min(Math.max(mine.n, 0), all.length - 1)] ?? box; if (to === box) box.tabIndex = -1; placing = true; to.focus({ preventScroll: true }); placing = false; }
    soon();
    return box;
  };

  // ---- days, numbers and times as people write them ---------------------------------------------------------------------
  const plain = (w) => String(w ?? "").trim().toLowerCase().normalize("NFKC").replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 1776).replace(/\s+/g, " ");
  const names = (part, style, of = "") => Array.from({ length: part === "month" ? 12 : 7 }, (_, i) => new Intl.DateTimeFormat(language === "ar" ? `ar${of}-u-ca-gregory` : language, { [part]: style, timeZone: "UTC" }).format(part === "month" ? Date.UTC(2027, i, 15) : Date.UTC(2027, 0, 10 + i)).toLowerCase().replace(/\.$/, "").replace(/\s+/g, "_"));
  const MONTHS = [names("month", "long"), names("month", "short"), ...(land ? [names("month", "long", land)] : [])], WEEKDAYS = [names("weekday", "long"), names("weekday", "short")];
  const which = (lists, w) => { const x = w.replace(/[.,]$/, ""); for (const l of lists) { const i = l.findIndex((n) => n === x || (x.length > 2 && !n.includes("_") && n.startsWith(x))); if (i >= 0) return i; } return -1; };
  /** How numbers and days are written where the person lives, whatever language the page is in. */
  const there = set.region ? `${new Intl.Locale(`und-${set.region}`).maximize().language}-${set.region}-u-nu-latn` : tag;
  /** Whether a day before a month is written "25/1" or "1/25" here. */
  const monthFirst = new Intl.DateTimeFormat(set.region ? there : language === "en" ? navigator.language : tag, { day: "numeric", month: "numeric", timeZone: "UTC" }).formatToParts(Date.UTC(2027, 0, 25)).find((p) => p.type !== "literal")?.type === "month";
  const onDay = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? iso(t.getTime()) : null; };
  const near12 = (m, d) => { const y = +today.slice(0, 4), one = onDay(y, m, d); return one && one < plus(today, -180) ? onDay(y + 1, m, d) : one ?? onDay(y + 1, m, d); };
  const readDay = (words) => {
    const w = plain(words), ask = { ask: mark("which") };
    if (/^\d{4}-\d\d-\d\d$/.test(w)) { const [y, m, d] = w.split("-").map(Number), v = onDay(y, m, d); return v ? { value: v } : ask; }
    const rel = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
    for (const n of [-2, -1, 0, 1, 2]) if (plain(rel.format(n, "day")) === w) return { value: plus(today, n) };
    const parts = MONTHS.flat().filter((n) => n.includes("_")).reduce((l, n) => l.replaceAll(n.replaceAll("_", " "), n), w).replace(/(\d)(st|nd|rd|th)\b/g, "$1").split(/[\s/.,-]+/).filter((x) => x && x !== "of" && x !== "the"), week = parts.map((p) => (/\d/.test(p) ? -1 : which(WEEKDAYS, p))), months = parts.map((p, i) => (/\d/.test(p) || week[i] >= 0 ? -1 : which(MONTHS, p)));
    const m = months.find((x) => x >= 0) ?? -1, nums = parts.filter((p) => /^\d+$/.test(p)).map(Number), strange = parts.some((p, i) => !/^\d+$/.test(p) && week[i] < 0 && months[i] < 0);
    let v = null;
    if (strange) return ask; // "next Friday" is two days to two people, "about the tenth" is none
    if (m >= 0 && nums.length) { const year = nums.find((n) => n > 31), d = nums.find((n) => n <= 31); v = d ? (year ? onDay(year, m + 1, d) : near12(m + 1, d)) : null; }
    else if (nums.length >= 2 && nums[0] <= 31 && nums[1] <= 31) { let [a, b] = nums; if (monthFirst && !w.includes(".")) [a, b] = [b, a]; if (b > 12 && a <= 12) [a, b] = [b, a]; const y = nums[2]; v = y ? onDay(y < 100 ? 2000 + y : y, b, a) : near12(b, a); }
    else if (!nums.length && parts.length === 1 && week[0] >= 0) { const d = new Date(stamp(today)).getUTCDay(); v = plus(today, (week[0] - d + 7) % 7 || 7); }
    if (v && week.some((x) => x >= 0) && nums.length && new Date(stamp(v)).getUTCDay() !== week.find((x) => x >= 0)) return ask; // "Monday the 26th" that is a Tuesday
    return v ? { value: v } : ask;
  };
  const readNumber = (words) => {
    const w = plain(words).replace(/^[^\d+\-−.,]+|[^\d.,]+$/g, (x) => (/^(\p{Sc}|\s|kč|czk|eur|usd|gbp|aed|[a-z]{1,3}\.?)+$/iu.test(x.trim()) && !/^(no|ca|up)\.?$/.test(x.trim()) ? "" : x)).replace("−", "-").replace(/[\s'’]/g, "");
    if (!/^[+-]?[\d.,]+$/.test(w) || !/\d/.test(w)) return { ask: mark("number") };
    const pointOf = (l) => new Intl.NumberFormat(l).formatToParts(1.5).find((p) => p.type === "decimal").value, point = pointOf(tag), marks_ = w.match(/[.,]/g) ?? [], tail = w.split(/[.,]/).at(-1);
    let v;
    if (!marks_.length) v = +w;
    else if (new Set(marks_).size === 2) v = +w.replaceAll(marks_[0], "").replace(marks_.at(-1), ".");
    else if (marks_.length > 1) v = w.split(/[.,]/).slice(1).every((x) => x.length === 3) ? +w.replace(/[.,]/g, "") : NaN;
    else if (tail.length === 3 && pointOf(there) !== point) v = NaN; // "1,250" on an English page in Prague is two numbers to two people
    else if (marks_[0] === point || tail.length !== 3) v = +w.replace(",", ".");
    else v = +w.replace(/[.,]/, ""); // "1,250" where the comma parts thousands
    return Number.isFinite(v) ? { value: v } : { ask: mark("number") };
  };
  const readTime = (words) => { const m = /^(\d{1,2})(?:[:.h ](\d{2}))?\s*(a\.?m\.?|p\.?m\.?|ص|م)?$/.exec(plain(words)); if (!m || (!m[2] && !m[3])) return { ask: mark("time") }; let h = +m[1]; const min = +(m[2] ?? 0), late = m[3] && /^(p|م)/.test(m[3]); if (m[3]) { if (h < 1 || h > 12) return { ask: mark("time") }; h = (h % 12) + (late ? 12 : 0); } return h < 24 && min < 60 ? { value: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` } : { ask: mark("time") }; };
  const READ = { day: readDay, number: readNumber, money: readNumber, time: readTime };

  /** A field for a day, typed as they write days or picked from a month. `change` on it, `value` is "2027-01-25" or "". */
  const dayField = ({ value = "", label = "", name = "", id = "", onchange, min, max, ...rest } = {}) => {
    const long = (d) => new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }), timeZone: "UTC" }).format(stamp(d));
    let v = value || "", month = (v || today).slice(0, 7);
    const line_ = el("input", { type: "text", inputmode: "text", autocomplete: "off", "aria-label": label || null, id: id || null, name: name || null, placeholder: mark("dayField", { day: long(today) }), value: v ? long(v) : "", class: "athena-day-line" });
    const ask = el("small", { role: "status", class: "athena-day-ask" }), pick = el("button", { type: "button", "aria-label": label ? `${mark("pick")}: ${label}` : mark("pick"), "aria-expanded": "false", class: "athena-day-pick" }, "▾"), grid = el("div", { role: "dialog", "aria-label": mark("pick"), class: "athena-day-grid", hidden: true });
    const box = el("span", { ...rest, class: ["athena-day", rest.class] }, line_, pick, ask, grid);
    box.__whole = true;
    const tell = (d) => { const same = d === v; v = d; ask.textContent = ""; line_.value = v ? long(v) : ""; if (!same) { box.dispatchEvent(new Event("change", { bubbles: true })); onchange?.call(box, d); } };
    const outside = (d) => (min && d < min) || (max && d > max);
    const shut = () => { grid.hidden = true; pick.setAttribute("aria-expanded", "false"); };
    const show = (focus) => {
      const [y, m] = month.split("-").map(Number), first = Date.UTC(y, m - 1, 1), start = 1, lead = (new Date(first).getUTCDay() - start + 7) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const move = (by) => { const t = new Date(Date.UTC(y, m - 1 + by, 1)); month = iso(t.getTime()).slice(0, 7); show(); };
      grid.replaceChildren(
        el("div", { class: "athena-day-head" }, el("button", { type: "button", "aria-label": mark("prev"), onclick: () => move(-1) }, "‹"), el("b", new Intl.DateTimeFormat(tag, { month: "long", year: "numeric", timeZone: "UTC" }).format(first)), el("button", { type: "button", "aria-label": mark("next"), onclick: () => move(1) }, "›")),
        el("div", { class: "athena-day-days" }, WEEKDAYS[1].map((_, i) => el("span", { "aria-hidden": "true" }, WEEKDAYS[1][(i + start) % 7])), Array.from({ length: lead }, () => el("span")), Array.from({ length: days }, (_, i) => { const d = iso(first + i * 864e5); return el("button", { type: "button", "aria-label": long(d), "aria-pressed": String(d === v), "aria-current": d === today ? "date" : null, disabled: outside(d) || null, "data-at": d, onclick: () => { shut(); tell(d); line_.focus(); } }, String(i + 1)); })));
      grid.hidden = false; pick.setAttribute("aria-expanded", "true");
      if (focus) (grid.querySelector(`[data-at="${v || today}"]`) ?? grid.querySelector("[data-at]"))?.focus();
    };
    grid.addEventListener("keydown", (e) => { const by = { ArrowLeft: root.dir === "rtl" ? 1 : -1, ArrowRight: root.dir === "rtl" ? -1 : 1, ArrowUp: -7, ArrowDown: 7 }[e.key], d = document.activeElement?.dataset?.at; if (e.key === "Escape") { e.preventDefault(); shut(); pick.focus(); } else if (by && d) { e.preventDefault(); const to = plus(d, by); if (to.slice(0, 7) !== month) { month = to.slice(0, 7); show(); } grid.querySelector(`[data-at="${to}"]`)?.focus(); } });
    pick.addEventListener("click", () => { if (grid.hidden) { month = (v || today).slice(0, 7); show(true); } else shut(); });
    line_.addEventListener("change", (e) => { e.stopPropagation(); line_.__unread = false; if (!line_.value.trim()) return tell(""); const r = readDay(line_.value); if (r.value && !outside(r.value)) tell(r.value); else { ask.textContent = r.ask ?? mark("which"); line_.__unread = true; } }); // what could not be read was given to nobody
    line_.addEventListener("focus", () => { if (v) line_.setSelectionRange(line_.value.length, line_.value.length); });
    box.addEventListener("focusout", () => later(() => { if (!box.contains(document.activeElement)) shut(); }, 0));
    Object.defineProperty(box, "value", { get: () => v, set: (d) => { v = d || ""; line_.value = v ? long(v) : ""; ask.textContent = ""; } });
    return box;
  };

  // ---- one way to drag, by hand and by keyboard ------------------------------------------------------------------------
  // `what`: what is held, in words. `onto`: a selector, or a function that gives the places. `would(place)`: what would come of
  // it there, in words, or false where it cannot go. `done(place)`: it was let go there.
  let holding = null;
  const voice = el("div", { role: "status", class: "athena-voice" });
  const drag = (e, { what, onto, would = () => "", done }) => {
    const places = () => (typeof onto === "function" ? given([onto()]) : [...document.querySelectorAll(onto)]).filter((p) => p !== e && !e.contains(p));
    const tell = (place) => { const w = place ? would(place) : ""; voice.textContent = place ? (w === false ? "" : `${typeof what === "function" ? what() : what ?? ""}: ${w || (place.getAttribute("aria-label") ?? place.textContent.trim().slice(0, 60))}`) : ""; return w !== false && !!place; };
    const over = (place) => { if (holding.at === place) return; holding.at?.removeAttribute("data-over"); holding.at = null; if (place && tell(place)) { place.setAttribute("data-over", ""); holding.at = place; } else voice.textContent = ""; };
    const end = (drop) => { const { at } = holding ?? {}; at?.removeAttribute("data-over"); e.removeAttribute("data-held"); e.style.translate = ""; e.style.pointerEvents = ""; holding = null; voice.textContent = ""; if (drop && at) done(at); };
    e.__drag = { places, would };
    if (!e.hasAttribute("tabindex") && !/^(BUTTON|A|INPUT)$/.test(e.tagName)) e.tabIndex = 0;
    e.setAttribute("aria-roledescription", e.getAttribute("aria-roledescription") ?? "drag"); e.style.touchAction = "none";
    e.addEventListener("pointerdown", (p) => { if (p.button !== 0 || holding) return; const x = p.clientX, y = p.clientY; let moved = false;
      const go = (q) => { if (!moved && Math.hypot(q.clientX - x, q.clientY - y) < 5) return; if (!moved) { moved = true; holding = { e, at: null }; e.setAttribute("data-held", ""); try { e.setPointerCapture(p.pointerId); } catch { /* a try of the checks has no pointer of the browser */ } e.style.pointerEvents = "none"; } e.style.translate = `${q.clientX - x}px ${q.clientY - y}px`; const under = document.elementFromPoint(q.clientX, q.clientY); over(places().find((pl) => pl === under || pl.contains(under)) ?? null); };
      const out = (q) => { removeEventListener("pointermove", go, true); removeEventListener("pointerup", out, true); removeEventListener("pointercancel", out, true); if (!moved) return; addEventListener("click", stop, { capture: true, once: true }); later(() => removeEventListener("click", stop, true), 0); end(q.type === "pointerup"); };
      addEventListener("pointermove", go, true); addEventListener("pointerup", out, true); addEventListener("pointercancel", out, true); });
    e.addEventListener("keydown", (k) => {
      if (k.target !== e) return;
      const mine = holding?.e === e, all = places();
      if (!mine && k.key === " ") { k.preventDefault(); holding = { e, at: null }; e.setAttribute("data-held", ""); over(all.find((p) => would(p) !== false) ?? null); }
      else if (mine && k.key.startsWith("Arrow")) { k.preventDefault(); const can = all.filter((p) => would(p) !== false), i = can.indexOf(holding.at), fwd = k.key === "ArrowDown" || k.key === (root.dir === "rtl" ? "ArrowLeft" : "ArrowRight"); over(can[(i + (fwd ? 1 : -1) + can.length) % can.length] ?? null); holding.at?.scrollIntoView({ block: "nearest", inline: "nearest" }); }
      else if (mine && (k.key === " " || k.key === "Enter")) { k.preventDefault(); end(true); }
      else if (mine && k.key === "Escape") { k.preventDefault(); end(false); }
    });
    e.addEventListener("blur", () => { if (holding?.e === e && !held) end(false); });
    return e;
  };

  // ---- what Athena says, and what is assumed -----------------------------------------------------------------------------
  let spoken = boot.words ?? [];
  /** Her sentence with its numbers in; one whose number is not known today is not said. */
  const filled = (text) => { let whole = true; const out = text.replace(/\{([^{}]+)\}/g, (_, id) => { const v = now.get(id)?.value; if (v === undefined) whole = false; return v === undefined || LOOSE.has(id.split(":")[0]) ? `{${id}}` : number(v); }); return whole ? [...new Set([...out.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]))].reduce((s, id) => { const v = now.get(id).value, as = saidOf(id.split(":")[0], v, { rows, now }); return sayer.put(s, id, as.text(v), !!as.about, set.language); }, out) : ""; };
  /** The exact number stands behind one that is said with fewer digits. */
  const exactOf = (id) => { const v = now.get(id)?.value; return saidOf(id.split(":")[0], v, { rows, now }).exact ?? ""; };
  const marked = (e, on, words) => {
    if (on !== e.hasAttribute("data-assumed")) e.toggleAttribute("data-assumed", on);
    if (on && !e.title) { e.title = words; e.dataset.told = ""; } else if (!on && "told" in e.dataset) { e.removeAttribute("title"); delete e.dataset.told; }
  };
  const paint = () => {
    for (const e of document.querySelectorAll("[data-says]")) {
      const of = e.dataset.says, l = spoken.filter((w) => of === "today" || w.about?.includes(of)).map((w) => filled(w.text)).filter(Boolean), key = stringify(l);
      if (e.dataset.now === key) continue;
      e.dataset.now = key; e.replaceChildren(...l.map((w) => el("p", { "data-said": "" }, w))); e.hidden = !l.length;
    }
    for (const e of document.querySelectorAll("[data-record]")) { const id = e.dataset.record, on = lit.has(id); if (on !== e.hasAttribute("data-carried")) e.toggleAttribute("data-carried", on); marked(e, !!rows.get(id)?.guessed?.length, mark("drafted")); }
    for (const e of document.querySelectorAll("[data-figure]")) { const n = now.get(e.dataset.figure)?.assumed ?? 0; const words = [exactOf(e.dataset.figure), n ? mark("rests", { n }) : ""].filter(Boolean).join(". ");
      if ("told" in e.dataset && e.title !== words) { e.removeAttribute("title"); delete e.dataset.told; }
      marked(e, n > 0, words); if (!n && words && !e.title) { e.title = words; e.dataset.told = ""; } }
    underline(); keepPlace(); tables.fits(document);
  };
  // A draft has a dotted line under the very words that were drafted. They are lit, not wrapped: the page's own elements stay as she
  // made them. Where they cannot be found, the first words of its row carry the line.
  const lines_ = typeof Highlight === "function" && CSS.highlights ? new Highlight() : null, drafted_ = new Set();
  if (lines_) CSS.highlights.set("athena-draft", lines_);
  let left_ = null; // what was pressed last, until the keyboard has a place
  const saidAs = (v) => (typeof v === "number" ? [number(v), String(v)] : /^\d{4}-\d\d-\d\d$/.test(String(v)) ? ["long", "short"].flatMap((month) => [tag, "en-GB", "en-US"].map((t) => new Intl.DateTimeFormat(t, { day: "numeric", month, timeZone: "UTC" }).format(stamp(v)))).concat(number(v)) : Array.isArray(v) ? v.map(String) : typeof v === "string" ? [v] : []).filter(Boolean);
  const underline = () => {
    if (!lines_) return;
    lines_.clear(); drafted_.clear();
    for (const e of document.querySelectorAll("[data-record][data-assumed]")) {
      const r = rows.get(e.dataset.record); if (!r) continue;
      const words = [], walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data.trim() && n.parentElement.closest("[data-record]") === e) words.push(n);
      let found = false;
      const light = (n, from, to) => { const g = document.createRange(); g.setStart(n, from); g.setEnd(n, to); lines_.add(g); found = true; };
      for (const f of r.guessed ?? []) for (const w of saidAs(r.fields[f])) {
        const alone = (t) => { for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) if (!/[\p{L}\p{N}]/u.test(t[i - 1] ?? "") && !/[\p{L}\p{N}]/u.test(t[i + w.length] ?? "")) return i; return -1; }; // "1" is not in "10 kg"
        const n = words.find((x) => alone(x.data) >= 0); if (!n) continue;
        const from = alone(n.data); light(n, from, from + w.length); break;
      }
      if (!found && words.length) { const n = words[0], from = n.data.search(/\S/); light(n, from, n.data.trimEnd().length); }
      if (found) drafted_.add(e);
    }
  };
  let asked = false;
  function soon() { if (asked) return; asked = true; frame(() => { asked = false; paint(); }); }
  const style = el("style");
  style.textContent = `.athena-voice{position:fixed;inset-inline-start:50%;translate:-50% 0;bottom:12px;z-index:2147483000;background:var(--pop);color:var(--ink);border-radius:var(--r-s);padding:8px 14px;box-shadow:0 0 0 1px var(--rule-3);max-width:80vw;pointer-events:none}[dir=rtl] .athena-voice{translate:50% 0}.athena-voice:empty{opacity:0}[data-held]{cursor:grabbing;z-index:9;opacity:.85}[data-over]{outline:2px solid var(--accent);outline-offset:2px}.athena-day{position:relative;display:inline-flex;align-items:center;flex-wrap:wrap;gap:2px;max-width:100%}.athena-day-line{width:11em;flex:1}.athena-day-pick{min-width:var(--hand);padding:0;border-radius:var(--r-s)}.athena-day-ask{flex-basis:100%;font-size:var(--t-note);color:var(--warn)}.athena-day-ask:empty{display:none}.athena-day-grid{position:absolute;inset-block-start:100%;inset-inline-start:0;z-index:2147482000;background:var(--pop);color:var(--ink);border:1px solid var(--rule-3);border-radius:var(--r-s);padding:8px;box-shadow:var(--shadow);width:max-content}.athena-day-grid[hidden]{display:none}.athena-day-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.athena-day-days{display:grid;grid-template-columns:repeat(7,minmax(38px,max-content));column-gap:6px;text-align:center;font-size:15px;color:var(--ink-2)}.athena-day-grid button{min-width:34px;min-height:34px;padding:0;background:none;box-shadow:none;color:var(--ink);border-radius:var(--r-xs);font-size:15px}.athena-day-grid button:hover{background:var(--raise-2)}.athena-day-grid [aria-current]{font-weight:700;text-decoration:underline}.athena-day-grid [aria-pressed=true]{background:var(--accent);color:var(--on-accent)}.athena-day-grid button:disabled{opacity:.4}`;
  document.head.append(style);
  addEventListener("DOMContentLoaded", () => {
    document.body.append(voice); paint();
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-record", "data-figure", "data-says", "data-assumed"] });
    send("ready");
  });

  // ---- the keyboard, files and the past of a record ------------------------------------------------------------------------
  // The cursor never starts in a line that holds something: a slip of the hand took out "allergic to penicillin".
  addEventListener("focusin", (e) => { const f = e.target; if (!placing && nowMs() - lastSign > 1000 && lastTab < nowMs() - 1000 && f?.matches?.("input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit]),textarea,[contenteditable]") && (f.value ?? f.textContent)) f.blur(); }, true);
  let lastTab = -1e9;
  addEventListener("keydown", (e) => {
    if (!real(e)) return;
    if (e.key === "Tab") lastTab = nowMs();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyZ" && !typing()) { stop(e); api.undo(); }
  }, true);
  const files = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  for (const type of ["dragover", "drop"]) addEventListener(type, (e) => { if (files(e)) { e.preventDefault(); if (type === "drop") e.stopImmediatePropagation(); else e.dataTransfer.dropEffect = "none"; } }, true);
  addEventListener("click", (e) => { if (e.target?.closest?.("input[type=file]")) stop(e); }, true);
  const pastOf = (e, x, y) => { const of = e.target?.closest?.("[data-record]")?.dataset.record; if (!of || !rows.has(of)) return false; const [kind] = of.split(":"), f = KINDS[kind]?.fields.find((k) => k.type === "rhythm" && k.last), r = rows.get(of); send("past", { press: presses, of, title: text(r.fields[KINDS[kind]?.title] ?? VALUES[r.key]?.label), x, y, ...(f && r.fields[f.last] ? { last: { field: f.last, day: r.fields[f.last] } } : {}) }); return true; };
  addEventListener("contextmenu", (e) => { if (!real(e) || e.target?.closest?.("input,textarea,[contenteditable]")) return; const r = e.target.getBoundingClientRect?.(), keys = e.clientX === 0 && e.clientY === 0; if (pastOf(e, keys ? r.x : e.clientX, keys ? r.y : e.clientY)) stop(e); }, true);
  let long = 0;
  addEventListener("pointerdown", (e) => { if (!real(e) || e.button !== 0 || e.target?.closest?.("button,a,input,select,textarea,[draggable=true],[contenteditable]") || e.target?.closest?.("[data-record]")?.__drag) return; const x = e.clientX, y = e.clientY, end = () => { clearTimeout(long); for (const t of ["pointerup", "pointercancel", "pointermove"]) removeEventListener(t, moved, true); }, moved = (m) => { if (m.type !== "pointermove" || Math.hypot(m.clientX - x, m.clientY - y) > 6) end(); }; long = later(() => { end(); if (pastOf(e, x, y)) addEventListener("click", stop, { capture: true, once: true }); addEventListener("pointerup", () => later(() => removeEventListener("click", stop, true), 0), { capture: true, once: true }); }, 650); for (const t of ["pointerup", "pointercancel", "pointermove"]) addEventListener(t, moved, true); }, true);

  // ---- views and papers ------------------------------------------------------------------------------------------------------
  // A page says what each view holds. The frame opens it over the whole page, one level deep or two, brings the person back to
  // where they were (the focus, what was scrolled, what was typed) and draws the view again when a record changed. Drawn again
  // means made anew: her code holds on to the elements it made, and a field it reads must be the one that stands there.
  const { matchMedia } = window, startView = document.startViewTransition?.bind(document);
  const still = () => trial !== "" || !startView || document.hidden || root.hasAttribute("data-calm") || matchMedia.call(window, "(prefers-reduced-motion: reduce)").matches;
  const CAN = "a[href],button,input,select,textarea,summary,[tabindex]";
  let views = null, shell = null, notes = null, jot = "", jotter = "", papers = {}, called = {}, room = null, where = [], stands_ = "home", stepping = false, due = false, writing = false;
  /** What was changed, given or pressed in this very moment, and what of it wrote something since the last drawing. */
  let giving = [];
  const gave = new Set(), left = new Map();
  for (const how of ["change", "submit", "click"]) addEventListener(how, (e) => { const one = { how, at: e.target, typed: views && typedFor(how, e.target), view: stands_ }; giving.push(one); later(() => { giving = giving.filter((g) => g !== one); if (!views) gave.clear(); }, 0); }, true);
  /** What this field held was given: it wrote itself, or its form was sent. */
  function taken(e) { return !e.__unread && [...gave].some(({ how, at }) => at === e || (how !== "change" && e.form && at.closest?.("form") === e.form)); }
  /** The writing in there was given: its form was sent, or its only field. */
  function givenIn(d) { return [...gave].some(({ how, at }) => d.contains(at) && !at.closest?.("summary") && (how !== "change" || d.querySelectorAll(FIELDS).length === 1)); }
  const split = (id) => { const i = id.indexOf(":"); return i < 0 ? [id, undefined] : [id.slice(0, i), id.slice(i + 1)]; };
  const has = (all, name) => typeof all?.[name] === "function" && !(name in Object.prototype);
  const hereNow = () => where.at(-1)?.id ?? "home";
  const wordsOf = (e) => (e?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const nameOfView = (at) => { const [name] = split(at?.id ?? "home"); return text(called[name] ?? (at ? at.title : shell ? mark("overview") : api.project)) || mark("back"); };

  // -- what is typed and not given yet
  /** Each field by a name that holds when the rows around it change; one without any name only while there are as many of them. */
  const fieldsOf = (box) => {
    const all = [...box.querySelectorAll(FIELDS)].filter((e) => !e.closest("#p-quick")), stem = (e) => (e.id ? `#${e.id}` : [e.closest("[data-record]")?.dataset.record, e.form?.id, e.name || e.getAttribute("aria-label") || e.placeholder].map(text).join("|")), many_ = {}, nth = {};
    for (const e of all) many_[stem(e)] = (many_[stem(e)] ?? 0) + 1;
    return all.map((e) => { const s = stem(e), i = (nth[s] = (nth[s] ?? 0) + 1); return [e.id ? s : `${s}|${i}${/^\|*$/.test(s) ? `/${many_[s]}` : ""}`, e]; });
  };
  const spotOf = (box, e) => { const r = e.closest("[data-record]"); return { id: e.id, of: r?.dataset.record, i: r ? [...r.querySelectorAll(CAN)].indexOf(e) : -1, n: [...box.querySelectorAll(CAN)].indexOf(e) }; };
  const spotIn = (box, s) => { const r = s.of && box.querySelector(`[data-record="${CSS.escape(s.of)}"]`); return (s.id && box.querySelector(`#${CSS.escape(s.id)}`)) || (r && (s.i < 0 ? r : r.querySelectorAll(CAN)[s.i])) || box.querySelectorAll(CAN)[s.n] || null; };
  /** Everything a view has that is not in the records, before it is taken away. */
  const hold = (old, id, from) => {
    if (!old) return;
    const a = document.activeElement, mine = a && old.contains(a); // the view itself, where nothing in it could be
    left.set(id, {
      typed: Object.fromEntries(fieldsOf(old).filter(([, e]) => typedIn(e)).map(([k, e]) => [k, { value: holdsNow(e), was: e.__was, said: e.__said }])),
      open: [...old.querySelectorAll("details[open][id]")].filter((d) => !givenIn(d)).map((d) => d.id),
      rolled: [old, ...old.querySelectorAll("*")].flatMap((e, i) => (e.scrollTop || e.scrollLeft ? [[i, e.scrollTop, e.scrollLeft]] : [])),
      spot: mine ? spotOf(old, a) : null, caret: mine && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null,
      from: from && old.contains(from) ? spotOf(old, from) : left.get(id)?.from,
    });
  };
  // What was given and could not be kept is typed again: nobody writes the same words twice because the service was away.
  const unkept = new Map();
  /** What the person had put into the fields this gives: a whole form, or the one field of words that writes itself. A tick goes back to the record. */
  function typedFor(how, at) {
    const form = how === "change" ? null : at?.closest?.("form"), box = room?.firstElementChild;
    if (!box || (!form && (how !== "change" || !at.matches?.(FIELDS) || /^(checkbox|radio)$/.test(at.type)))) return null;
    const all = fieldsOf(box).filter(([, e]) => (form ? e.form === form : e === at) && e.__was !== undefined && holdsNow(e) !== e.__was);
    return all.length ? Object.fromEntries(all.map(([k, e]) => [k, { value: holdsNow(e), was: e.__was }])) : null;
  }
  function typedAgain(one) {
    for (const g of one.from) unkept.set(g.view, { ...unkept.get(g.view), ...g.typed });
    if (one.jot) { jot = jot.trim() ? `${one.jot} ${jot}` : one.jot; const line_ = document.getElementById("p-text"); if (line_) line_.value = jot; }
  }
  const giveBack = (now, typed) => {
    for (const [key, e] of fieldsOf(now)) {
      const was = (e.__was = holdsNow(e)), k = typed?.[key];
      if (!k || k.value === was) continue;
      if (typeof was === "boolean") { e.checked = k.value; continue; }
      e.value = k.value; e.__said = k.said;
      if (was !== k.was && was !== "") { const note = el("small", { "data-now": true, id: `athena-now-${++ids}` }, mark("now", { day: e.tagName === "SELECT" ? wordsOf([...e.options].find((o) => o.value === was)) : number(was) })); (e.closest(".athena-day") ?? e).insertAdjacentElement("afterend", note); e.setAttribute("aria-describedby", note.id); }
      // the browser tells of a change only what was typed into this very element
      const leave = () => { if (e.value === e.__was || e.value === e.__said) return; e.__said = e.value; leaving = !!spare.key; later(() => { leaving = false; }, 0); e.dispatchEvent(new Event("change", { bubbles: true })); };
      e.addEventListener("change", () => { e.__said = e.value; }); e.addEventListener("blur", leave);
      if (e.tagName === "INPUT") e.addEventListener("keydown", (x) => { if (x.key === "Enter" && !x.isComposing) leave(); });
    }
  };

  // -- a view is made
  /** What stands there now. A view whose record is gone, that holds nothing or that breaks gives way to the one it was opened from. */
  const made = () => {
    for (;;) {
      const at = where.at(-1), [name, key] = split(hereNow());
      if (!at?.of || rows.has(at.of)) {
        try { const e = name === "take" ? paper(key) : name === "record" ? recordView(key) : views[name](key); if (e instanceof Node) return e; if (!at) throw new Error("athena: the view home answers one element"); }
        catch (e) { if (!at) throw e; send("error", { words: `${at.id}: ${String(e?.message ?? e)}`.slice(0, 300) }); }
      }
      where = where.slice(0, -1);
    }
  };
  const icon = (cls, size, ...d) => el("svg", { class: cls, viewBox: `0 0 ${size} ${size}`, fill: "none", stroke: "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, d.map((x) => el("path", { d: x })));
  const chevron = () => icon("chevron", 16, "m6 3.5 4.5 4.5L6 12.5");
  /** The line of places over every view, for a page that has places. */
  const topLine = (at) => shell.places.length > 0 && el("nav", { "aria-label": mark("places") }, ["home", ...shell.places].map((p) => el("button", { type: "button", "data-opens": p, "aria-current": p === at ? "page" : null }, p === "home" ? called.home ?? mark("overview") : called[p])));
  /** The writing line under every view. What is typed there belongs to no view: it is still there when another one opens. */
  const writingLine = () => {
    if (!notes) return null;
    const asks = notes.asks ?? mark("asks"), f = notes.who && KINDS[notes.kind].fields.find((x) => x.key === notes.who), called_ = (w) => (f.kind && rows.get(idOf(f.kind, w))?.fields[KINDS[f.kind].title]) || text(w), writers = notes.who ? notes.writers ?? [] : [];
    if (!writers.includes(jotter)) jotter = writers[0] ?? "";
    return el("form", { id: "p-quick", onsubmit(e) {
      e.preventDefault(); const words = jot.trim(); if (!words) return;
      api.act(mark("noted"), () => write(notes.kind, null, { [notes.text]: words, ...(notes.day ? { [notes.day]: today } : {}), ...(notes.who && jotter ? { [notes.who]: f.type === "links" ? [jotter] : jotter } : {}) }));
      if (act) act.jot = words;
      jot = ""; const line_ = document.getElementById("p-text"); if (line_) line_.value = "";
    } },
      writers.length > 1 && el("select", { id: "p-who", "aria-label": mark("writer"), value: jotter, onchange: (e) => { jotter = e.target.value; } }, writers.map((w) => el("option", { value: w }, called_(w)))),
      el("input", { id: "p-text", value: jot, oninput: (e) => { jot = e.target.value; }, maxlength: "1400", placeholder: asks, "aria-label": asks, autocomplete: "off", dir: "auto" }),
      el("button", { type: "submit", class: "send", "aria-label": mark("write") }, el("svg", { viewBox: "0 0 24 24", width: 20, height: 20, fill: "none", stroke: "currentColor", "stroke-width": 1.55, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, el("path", { d: "M12 20V4m-7 7 7-7 7 7" }))));
  };
  /** What stands in a field, as a person reads it. */
  const plainly = (f, v) => {
    if (v === undefined || v === null || v === "") return "";
    if (f.type === "yes_no") return mark(v === true || v === "yes" ? "yes" : "no");
    if (f.type === "day") return longDay(String(v).slice(0, 10));
    if (f.type === "month") return new Intl.DateTimeFormat(tag, { month: "long", year: "numeric", timeZone: "UTC" }).format(stamp(`${v}-01`));
    if (typeof v === "number") return f.type === "money" && /^[A-Z]{3}$/.test(f.unit ?? "") ? new Intl.NumberFormat(tag, { style: "currency", currency: f.unit, trailingZeroDisplay: "stripIfInteger" }).format(v) : `${number(v)}${f.unit ? ` ${f.unit}` : ""}`;
    return Array.isArray(v) ? new Intl.ListFormat(tag, { type: "unit" }).format(v.map((x) => (typeof x === "number" ? number(x) : text(x)))) : text(v);
  };
  const titleOf = (x) => plainly(KINDS[x.kind].fields.find((f) => f.key === KINDS[x.kind].title) ?? {}, x.fields[KINDS[x.kind].title]) || KINDS[x.kind].name;
  /** The columns of a table that names none: what its records are called by, then whatever else the page is given of them. */
  const columnsOf = (kind) => { const spec = KINDS[kind], sees = kind && seen(kind); return kind ? [spec.title, ...spec.fields.map((f) => f.key).filter((k) => k !== spec.title && sees.has(k))].map((k) => ({ key: k })) : [{ key: "name" }]; };
  /** Any record, plainly: what it holds, what it names, and what names it. */
  const plainView = (kind, key) => {
    const r = rows.get(idOf(kind, key)), spec = KINDS[kind], sees = seen(kind);
    const row = (x) => el("button", { type: "button", class: "row", "data-opens": `record:${idOf(x.kind, x.key)}`, "data-record": idOf(x.kind, x.key) }, el("span", el("b", titleOf(x))), chevron());
    // a handful are lines; more of one kind are a table, without the column that says of each the record one looks at
    const part = (name, all, but) => { const many_ = all.length > 5 && all.every((x) => x.kind === all[0].kind); return all.length > 0 && el("section", { class: many_ ? "section a-lot" : "section" }, el("h2", name), many_ ? api.table(`${idOf(kind, key)} ${name}`, all.map(shownAs), { columns: columnsOf(all[0].kind).filter((c) => c.key !== but && all.some((x) => plainly({}, x.fields[c.key]) !== "")).slice(0, 6) }) : all.map(row)); };
    const links = spec.fields.filter((f) => f.kind && KINDS[f.kind] && sees.has(f.key)), to = (f, x) => given([x.fields[f.key]]).map((k) => rows.get(idOf(f.kind, k)) ?? [...rows.values()].find((y) => y.kind === f.kind && y.fields[KINDS[f.kind].title] === k)).filter(Boolean);
    const back_ = Object.values(KINDS).flatMap((k) => k.fields.filter((f) => f.kind === kind && seen(k.key).has(f.key)).map((f) => part(`${k.name} · ${f.label ?? f.key}`, [...rows.values()].filter((x) => x.kind === k.key && x !== r && to(f, x).includes(r)), f.key)));
    const ideas = ideasOf(r), changes = (f) => !promise || (promise.changes[kind] ?? []).includes(f.key);
    /** A day of hers that went by: they take it over, or give another one. */
    const idea = (f) => [el("span", { class: "a-idea" }, mark("idea", { day: dated(ideas[f.key]) })), el("span", { class: "a-days" }, el("button", { type: "button", onclick: () => api.act(`${f.label ?? f.key}: ${longDay(ideas[f.key])}`, () => keepOne(kind, key, f.key)) }, mark("takeDay")), changes(f) && dayField({ id: `idea-${kind}-${key}-${f.key}`, label: f.label ?? f.key, onchange: (d) => { if (d) api.put(kind, key, { [f.key]: d }); } }))];
    const held = spec.fields.filter((f) => sees.has(f.key) && f.key !== spec.title && !(links.includes(f) && to(f, r).length) && plainly(f, r.fields[f.key]) !== "");
    return el("article", { class: "a-plain" }, el("header", { class: "title" }, el("div", el("h1", { "data-record": idOf(kind, key) }, titleOf(r)), el("p", spec.name))), keptFrom().filter((k) => k.kind === kind && k.key === key).map((k) => el("p", { class: "a-secret", role: "note" }, mark(k.until ? "keptUntil" : "kept", { what: k.what, day: k.until ? longDay(k.until) : "" }))),
      el("div", { class: "a-parts" }, held.length > 0 && el("dl", { "data-record": idOf(kind, key) }, held.map((f) => el("div", el("dt", f.label ?? f.key), el("dd", { dir: "auto" }, f.type === "rhythm" ? `${text(r.fields[f.key])} · ${standing(rules.stands(f, rules.ofRow(r), today))}` : f.key in ideas ? idea(f) : plainly(f, r.fields[f.key]))))), el("div", links.map((f) => part(f.label ?? f.key, to(f, r))), back_)));
  };
  const recordView = (id) => { const [kind, key] = split(text(id)); if (!KINDS[kind] || !rows.has(idOf(kind, key))) return null; const own_ = has(views, "record") ? views.record(kind, key) : null; return own_ instanceof Node ? own_ : plainView(kind, key); };

  const build = () => {
    const inside = made(), at = where.at(-1), up = nameOfView(where.at(-2)), back_ = mark("back");
    if (at) at.title = wordsOf(inside.querySelector?.("h1,h2,h3")) || text(called[split(at.id)[0]]);
    const arrow = () => el("svg", { viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, el("path", { d: "M12 4.5 6.5 10l5.5 5.5" }));
    const view = el("div", { class: shell || notes ? "a-view a-shell" : "a-view", tabindex: "-1", "data-view": split(hereNow())[0], ...(at ? { "data-depth": where.length, role: "region", "aria-label": at.title || null } : {}) },
      at && el("nav", { class: "a-way", "aria-label": back_ }, el("button", { type: "button", "aria-label": up === back_ ? null : `${back_}: ${up}`, onclick: () => stepBack() }, arrow(), up)), inside);
    if (shell || notes) {
      shell ??= { places: [], foot: null };
      const main = el("div", { class: at ? "p-main page" : "p-main overview", ...(at ? { "data-opened": true } : {}) });
      inside.replaceWith(main); main.append(at ? el("div", { class: "inner" }, inside) : inside);
      view.prepend(el("div", { class: "p-top" }, topLine(split(hereNow())[0])));
      view.append(el("div", { class: "p-foot" }, el("div", longDay(today)), writingLine() ?? el("span"), el("div", { class: "end" }, shell.foot?.() ?? null)));
    }
    // whatever opens something is reached by the keyboard and says that it can be pressed
    for (const e of view.querySelectorAll("[data-opens],[data-takes]")) if (!e.matches("a[href],button,summary,input,select,textarea")) { if (!e.hasAttribute("tabindex")) e.setAttribute("tabindex", "0"); if (/^(TR|LI)$/.test(e.tagName) && !e.hasAttribute("aria-label")) e.setAttribute("aria-label", [...(e.tagName === "TR" ? e.children : [e])].map(wordsOf).filter(Boolean).join(", ")); /* a row has no name of its own */ if (!e.hasAttribute("role") && !/^(TR|TD|TH|LI)$/.test(e.tagName) && !e.querySelector(CAN)) e.setAttribute("role", "button"); }
    return view;
  };
  /** Tells the window where the page stands, and whether the line of places is over it: its corners are free for the window then. */
  const stands = () => send("view", { at: hereNow(), ...(shell?.places.length ? { places: true } : {}) });
  /** Puts it up with everything it had when it was left. `to`: what has the focus then. */
  const settle = (now, to) => {
    const id = hereNow(), kept = left.get(id);
    for (const i of kept?.open ?? []) { const d = now.querySelector(`details#${CSS.escape(i)}`); if (d) d.open = true; }
    const again_ = unkept.get(id); unkept.delete(id);
    giveBack(now, { ...again_, ...kept?.typed });
    if (again_) for (const [k, e] of fieldsOf(now)) if (Object.hasOwn(again_, k)) for (let d = e.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
    placing = true; // a field that is taken away was not left: what is half typed in it is not given
    room.replaceChildren(now); tables.fits(now);
    stands_ = id; gave.clear();
    const all = [now, ...now.querySelectorAll("*")];
    for (const [i, t, l] of kept?.rolled ?? []) if (all[i]) { all[i].scrollTop = t; all[i].scrollLeft = l; }
    let e = to(kept);
    if (e && !e.checkVisibility()) e = e.closest("details")?.querySelector("summary") ?? null; // the writing it stood in was given
    e?.focus({ preventScroll: true });
    placing = false;
    if (e && e === (kept?.spot && spotIn(now, kept.spot)) && kept.caret) try { e.setSelectionRange(...kept.caret); } catch { /* a field without letters */ }
    soon();
    if (carried.length) later(() => { if (!typing()) carry(); }, 60); // a field that was taken away tells nobody that it was left
  };
  const pressedOn = (now, id) => (kept) => (kept?.from && spotIn(now, kept.from)) || now.querySelector(`[data-opens="${CSS.escape(id)}"],[data-takes="${CSS.escape(split(id)[1] ?? "")}"]`) || now;

  /** Draws what stands there again: once for everything that changed in this moment, and never under a finger or in the middle of a letter. */
  function again() { if (!views || due) return; due = true; later(renew, 0); }
  function renew() {
    if (!due || held || writing) return;
    due = false;
    if (stepping) return; // the view that is coming is made of the records as they are then
    const old = room.firstElementChild, places = new Map([...old.querySelectorAll("[data-moves]")].map((e) => [e.dataset.moves, e.getBoundingClientRect()])), was = stands_;
    hold(old, was);
    let now;
    try { now = build(); } catch (e) { gave.clear(); return void send("error", { words: String(e?.message ?? e).slice(0, 300) }); }
    settle(now, hereNow() === was ? (kept) => kept?.spot && (spotIn(now, kept.spot) ?? now) : pressedOn(now, was));
    if (hereNow() !== was) stands();
    if (!still()) for (const e of now.querySelectorAll("[data-moves]")) { const a = places.get(e.dataset.moves), b = e.getBoundingClientRect(); if (a && Math.hypot(a.x - b.x, a.y - b.y) > 2) e.animate([{ translate: `${a.x - b.x}px ${a.y - b.y}px` }, { translate: "0px 0px" }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" }); }
  }
  addEventListener("compositionstart", () => { writing = true; }, true);
  addEventListener("compositionend", () => { writing = false; later(renew, 0); }, true);

  /** One level on or back. What was pressed grows into what it opens, and goes back to where it stood. */
  function step(to, from) {
    const old = room.firstElementChild, deeper = to.length > where.length, id = stands_;
    if (!stepping) hold(old, id, deeper ? from : null);
    where = to; stepping = true;
    if (last) last.acted = true;
    // from one place to another nothing is opened: the line of places keeps the keyboard, and one view takes the place of the other
    const beside = !!from?.closest?.(".p-top"), onPlace = () => now.querySelector('.p-top [aria-current="page"]');
    let now;
    const enter = () => { stepping = due = false; now = build(); settle(now, beside ? () => onPlace() ?? now : deeper && where.length ? () => now.querySelector(".a-way button") : pressedOn(now, id)); };
    const grows = (e) => { if (e) e.style.viewTransitionName = "opened"; return e; }, opened = (v) => v.querySelector(".p-main [data-opened]") ?? v.querySelector("[data-opened]") ?? v.querySelector(":scope > :not(.a-way)");
    if (still()) enter();
    else if (beside) { const t = startView(enter); moving = t; t.ready.catch(() => {}); t.finished.catch(() => {}).then(() => { if (moving === t) moving = null; }); }
    else {
      const a = grows(deeper ? from : opened(old));
      let b;
      const t = startView(() => { if (a) a.style.viewTransitionName = ""; enter(); b = grows(deeper ? opened(now) : document.activeElement !== now && now.contains(document.activeElement) ? document.activeElement : null); });
      moving = t;
      t.ready.catch(() => {}); t.finished.catch(() => {}).then(() => { if (moving === t) moving = null; if (b) b.style.viewTransitionName = ""; });
    }
    stands();
  }
  // While the browser moves one view into the other nothing on the page can be hit. A press of the person ends the movement and
  // counts for what stands under it then.
  let moving = null;
  addEventListener("pointerdown", (e) => {
    if (!moving || !real(e) || e.button !== 0 || slipped) return;
    moving.skipTransition(); moving = null;
    const x = e.clientX, y = e.clientY;
    const up_ = (u) => { removeEventListener("pointerup", up_, true); removeEventListener("pointercancel", up_, true); if (u.type === "pointerup" && Math.hypot(u.clientX - x, u.clientY - y) < 12) later(() => { const on = document.elementFromPoint(x, y); on?.closest(CAN)?.focus(); on?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 })); }, 0); };
    addEventListener("pointerup", up_, true); addEventListener("pointercancel", up_, true);
  }, true);
  const recordThere = (id) => { const [kind, key] = split(text(id)); return !!KINDS[kind] && rows.has(idOf(kind, key)); };
  function stepBack() { if (views && where.length) step(where.slice(0, -1)); }
  function open(id, from) {
    const [name, key] = split(id);
    if (name === "home" ? !views : name === "take" ? !has(papers, key) : name === "record" ? !views || !recordThere(key) : !has(views, name)) return void send("error", { words: `nothing called "${id}" opens` });
    if (id === hereNow()) return;
    const i = where.findIndex((w) => w.id === id), of = key === undefined || name === "take" ? undefined : name === "record" ? key : [promise?.views?.find((v) => v.name === name)?.of ?? Object.keys(KINDS)].flat().map((k) => idOf(k, key)).find((r) => rows.has(r));
    if (shell?.places.includes(id)) return void step([{ id }], from);
    step(name === "home" ? [] : i >= 0 ? where.slice(0, i + 1) : [...where, { id, of }], from ?? room.querySelector(`[data-opens="${CSS.escape(id)}"]`));
  }
  addEventListener("click", (e) => {
    const b = e.target?.closest?.("[data-opens],[data-takes]");
    if (!b || !views || e.defaultPrevented) return;
    const inner = e.target.closest("button,input,select,textarea,a,label,summary");
    if (!inner || inner === b || !b.contains(inner)) open(b.dataset.opens ?? `take:${b.dataset.takes}`, b);
  });
  // What was pressed is gone with its row, or hidden: what stands in its place has the keyboard then, or whoever works without a
  // mouse begins at the top of the page again. A page that puts it somewhere itself is left alone.
  // It may go only when an answer comes, so it is looked at after every drawing until the keyboard is somewhere.
  addEventListener("click", (e) => { const b = e.target?.closest?.(CAN); if (b) { left_ = { b, s: spotOf(document.body, b) }; frame(() => keepPlace()); } }, true);
  addEventListener("focusin", (e) => { if (left_ && e.target !== left_.b) left_ = null; }, true);
  function keepPlace() {
    if (!left_ || (left_.b.isConnected && left_.b.checkVisibility())) return;
    const { b, s } = left_, a = document.activeElement; left_ = null;
    if (a && a !== document.body && a !== b) return;
    const all = [...document.body.querySelectorAll(CAN)], n = Math.min(Math.max(s.n, 0), all.length - 1), to = spotIn(document.body, s);
    (to?.checkVisibility() ? to : all.slice(n).find((x) => x.checkVisibility()) ?? all.slice(0, n).findLast((x) => x.checkVisibility()))?.focus({ preventScroll: true });
  }
  // The frame's sandbox lets no form be sent, and the browser then keeps quiet about it: the page would never hear `submit`.
  // So the bridge tells it. The browser presses the form's button itself when Enter is pressed in a field.
  const submit = (form, by_ = null) => { if (form.noValidate || by_?.formNoValidate || form.reportValidity()) form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter: by_ })); };
  const SENDS = "button:not([type=button],[type=reset]),input[type=submit],input[type=image]";
  addEventListener("click", (e) => { const b = e.target?.closest?.(SENDS); if (b?.form && !b.disabled && !e.defaultPrevented) { e.preventDefault(); submit(b.form, b); } });
  addEventListener("keydown", (e) => { const f = e.target?.form; if (e.key === "Enter" && !e.isComposing && !e.defaultPrevented && f && e.target.tagName === "INPUT" && ![...f.elements].some((x) => x.matches(SENDS))) { e.preventDefault(); e.target.dispatchEvent(new Event("change", { bubbles: true })); submit(f); } });
  Object.defineProperty(HTMLFormElement.prototype, "requestSubmit", { value: function (b) { submit(this, b); }, writable: false, configurable: false });
  // writing waits behind a press, and its field has the keyboard then
  const writes = (d) => !!d?.querySelector(`form,${FIELDS}`);
  addEventListener("click", (e) => { const d = e.target?.closest?.("summary")?.parentElement; if (d && !e.defaultPrevented) frame(() => { if (d.open && writes(d)) (d.querySelector(FIELDS) ?? d.querySelector("button"))?.focus(); }); });
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if ((e.key === "Enter" || e.key === " ") && !e.repeat && views && e.target?.matches?.("[data-opens],[data-takes]") && !e.target.matches("a[href],button,summary,input,select,textarea")) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); return; }
    if (e.key !== "Escape" || document.querySelector("dialog[open],:popover-open")) return;
    const near_ = e.target?.closest?.("details[open]"), d = writes(near_) ? near_ : [...document.querySelectorAll("details[open]")].filter(writes).at(-1);
    if (d) { e.preventDefault(); d.open = false; d.querySelector("summary")?.focus(); }
    else if (where.length) { e.preventDefault(); stepBack(); }
  });

  // -- what leaves is shown whole before it does
  const longDay = (d) => new Intl.DateTimeFormat(language === "en" && set.region ? `en-${set.region}` : tag, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(stamp(d));
  const FORMS = { text: "copy", print: "print", calendar: "save", table: "save" };
  function paper(key) {
    onPaper = true; let p; try { p = papers[key](); } finally { onPaper = false; }
    if (!p) return null;
    if (!FORMS[p.as]) throw new Error('`as` is "text", "print", "calendar" or "table"');
    const grid = (head, lines) => el("table", head && el("thead", el("tr", head.map((h) => el("th", humane(h))))), el("tbody", lines.map((l) => el("tr", l.map((c) => el("td", typeof c === "number" ? number(c) : humane(c)))))));
    let shown, more = p;
    if (p.as === "print") {
      const sheet = el("div", { class: "sheet", lang: language, dir: root.dir }, p.body instanceof Node ? p.body : el("div", { style: { whiteSpace: "pre-wrap" } }, humane(p.body)), el("div", { class: "a-foot" }, el("span", humane(p.name)), el("span", longDay(today))));
      for (const s of sheet.querySelectorAll("script")) s.remove();
      shown = el("div", { class: "a-sheet", role: "document", "aria-label": text(p.name) });
      shown.attachShadow({ mode: "open" }).append(el("style", boot.paper ?? ""), sheet);
      more = { ...p, get body() { return sheet.innerText; }, sheet: sheet.outerHTML };
    } else shown = el("div", { class: "a-words", dir: "auto" }, p.as === "calendar" ? grid(null, (p.days ?? []).map((d) => [longDay(d.day), d.time ?? "", d.title])) : p.as === "table" ? grid(p.head ?? [], p.rows ?? []) : humane(p.body));
    return el("div", { class: "a-take", "data-as": p.as }, el("div", { class: "a-aside" }, el("h2", humane(p.name)), p.why && el("p", humane(p.why)), el("div", el("button", { type: "button", "data-main": true, onclick: () => { api.out(more); } }, mark(FORMS[p.as]))), el("small", mark("nothing"))), shown);
  }

  // ---- tables ------------------------------------------------------------------------------------------------------------------
  let onPaper = false; // a paper is made just now: a table in it is a plain one with all that match
  const tables = tabler({
    el, draw, mark, number, plainly, dayField, readNumber, tag, KINDS, LISTS, today: () => today, version: () => version, onPaper: () => onPaper, opens: () => !!views, small: () => matchMedia.call(window, "(max-width: 700px)").matches,
    shown: (key) => api.shown(key), rowAt: (id) => rows.get(id), record: (id) => shownAs(rows.get(id)),
    /** What a link names, by its title. */
    nameOf: (kind, key) => { const r = rows.get(idOf(kind, key)); return r ? titleOf(r) : text(key); },
    rhythm: (f, id) => { const r = rules.ofRow(rows.get(id)); return { next: rules.next(f, r, today), says: standing(rules.stands(f, r, today)) }; },
    columnsOf,
  });

  // ---- drawings ---------------------------------------------------------------------------------------------------------------
  // Each is a file of its own beside the page, `(p) => { ... }`, and the pen is the frame's: a drawing never names a colour, so
  // night and day are one. It is drawn once for a size and a light, and copied from there whenever the view is made again.
  const drawings = new Map(), art = new Map(), poor = new Set();
  const drawn = (c) => {
    const name = c.dataset.art, W = c.clientWidth, H = c.clientHeight, id = `${name} ${W} ${H} ${theme} ${devicePixelRatio}`;
    if (!W || !H || c.__art === id || poor.has(name)) return;
    let from = art.get(id);
    if (!from) {
      from = document.createElement("canvas");
      try { pen(from, drawings.get(name), theme === "light", [W, H], ...(name === "scene" ? [640, 230] : [150, 100])); }
      catch (e) { poor.add(name); send("error", { words: `the drawing "${name}": ${String(e?.message ?? e)}`.slice(0, 300) }); c.replaceWith(...given([unlit(name)])); return; }
      if (art.size > 24) art.clear();
      art.set(id, from);
    }
    c.__art = id; c.width = from.width; c.height = from.height;
    if (from.width) c.getContext("2d").drawImage(from, 0, 0);
  };
  const sizes = new ResizeObserver((all) => { for (const { target } of all) drawn(target); });
  looked.add(() => { for (const c of document.querySelectorAll("canvas[data-art]")) drawn(c); });
  /** Nothing is drawn yet: the project's name over a line of light. A small drawing that is not there is left out. */
  const unlit = (name) => (name === "scene" ? el("div", { class: "a-unlit", "aria-hidden": "true" }, api.project) : null);
  function scene(name = "scene") {
    if (!drawings.has(name) || poor.has(name)) return unlit(name);
    const c = el("canvas", { "data-art": name, "aria-hidden": "true" });
    sizes.observe(c);
    return c;
  }
  // The drawings come in scripts of their own right after this one, and the last of them takes this away (compose.py).
  Object.defineProperty(window, "athenaDrawing", { value: (name, f) => { if (typeof f === "function" && drawings.size < 5) drawings.set(name, f); }, configurable: true });

  // ---- what the page is given -----------------------------------------------------------------------------------------------
  const rhythm = (kind) => { known(KINDS, kind, "kind"); const f = KINDS[kind].fields.find((x) => x.type === "rhythm"); if (!f) throw new Error(`athena: "${kind}" has no rhythm`); return f; };
  const rec = (kind, key) => { const r = rows.get(idOf(kind, key)); return r && rules.ofRow(r); };
  const off = boot.off ? new Set(boot.off) : null, isWork = (d) => (off ? ![0, 6].includes(new Date(stamp(d)).getUTCDay()) && !off.has(d) : undefined);
  const many = (kind, key, f) => { if (Array.isArray(kind)) for (const [k, n] of kind) f(k, n); else f(kind, key); };
  const back = (press) => { flush(); if (!trial) { send("undo", { press }); return true; } if (!past.length) return false; base = past.pop(); waiting = []; changed(); return true; };
  // What a program calls a thing never leaves: "Mon 11 Jan" and "Ringing the practice", not 2027-01-11/1 and ringing-the-practice.
  const humane = (w, days = true) => { let out = text(w); if (days) out = out.replace(/\b(\d{4}-\d\d-\d\d)(\/\d+)?(?!\w)/g, (all, d) => (Number.isNaN(stamp(d)) ? all : dated(d))); return out.replace(/(?:\b[a-z][a-z0-9_]*:)?\b[a-z0-9]+(?:-[a-z0-9]+)+\b/g, (all) => { const key = all.split(":").at(-1); for (const r of rows.values()) if (r.key === key && KINDS[r.kind]) return text(r.fields[KINDS[r.kind].title]) || all; return all; }); };
  /** What the signed rules give over some records: over those that stand, or as they would stand (`after`). */
  const reader = (over) => ({
    value(key) { known(VALUES, key, "value"); return copy(over().rows.get(idOf("value", key))?.fields.value); },
    figure(key, of) {
      const spec = known(FIGURES, key, "figure"), at = over().now, alone = at.get(key), f = of === undefined || of === null ? alone : at.get(`${key}:${of}`) ?? (alone?.value === undefined ? alone : undefined), words = inWords(spec.states, f?.value, saidOf(key, f?.value, over()));
      return { value: copy(f?.value), says: spec.says, ...(words ? { in_words: words } : {}), ...(f?.told === undefined ? {} : { told: f.told, day: f.day, since: f.since }), missing: f?.missing ?? 0, assumed: f?.assumed ?? 0, why: f ? f.why ?? "" : mark("none"), records: [...(f?.records ?? [])] };
    },
    shown(key, day) { known(LISTS, key, "list"); const { rows, recs } = over(), all = rules.shown(set, recs, today, key, day).map((r) => (typeof r === "string" ? r : shownAs(rows.get(idOf(r.kind, r.key))))), why = rules.unsure(set, recs, today, key, day), words = inWords(LISTS[key].states, why ? undefined : all.length); return Object.defineProperties(all, { drafts: { value: all.filter((r) => r.assumed).length }, ...(words ? { in_words: { value: words } } : {}), ...(why ? { why: { value: why } } : {}) }); },
  });
  /** As it would be after an act, by the same rules; nothing is written, so it needs no press. */
  const after = (all) => {
    let n = 0;
    const ops = (Array.isArray(all?.[0]) ? all : [all]).map(([kind, key, fields]) => {
      if (kind === "value") known(VALUES, key, "value"); else known(KINDS, kind, "kind");
      const k = key === null || key === undefined ? `new~${++n}` : String(key);
      return fields === null ? { do: "remove", kind, key: k } : { do: "put", kind, key: k, ...clean(kind, fields, true) };
    });
    const rows_ = lay(rows, ops), recs_ = [...rows_.values()].map(rules.ofRow), now_ = rules.figures(set, recs_, today);
    return Object.freeze(reader(() => ({ rows: rows_, recs: recs_, now: now_ })));
  };
  // ---- since they were last here ----------------------------------------------------------------------------------------------
  const visit = boot.since ?? null, own_ = new Set(boot.since?.mine ?? []); // the changes they make themselves while they are here are no news
  const since = () => {
    if (!visit) return { day: "", changes: [] };
    const changes = [];
    for (const r of rows.values()) {
      if (r.kind === "value" ? !VALUES[r.key] : !KINDS[r.kind]) continue;
      if (r.turn <= visit.turn || own_.has(r.turn)) continue;
      const old = (r.was ?? []).findLast((w) => w.turn <= visit.turn), sees = r.kind === "value" ? new Set(["value"]) : seen(r.kind), value_ = VALUES[r.key];
      const fields = r.kind === "value" ? [{ ...value_, key: "value", label: value_.label ?? value_.key }] : KINDS[r.kind].fields;
      const moved = fields.filter((f) => sees.has(f.key) && stringify(old?.fields[f.key]) !== stringify(r.fields[f.key]));
      if (old && !moved.length) continue;
      changes.push({ kind: r.kind, key: r.key, day: r.changed, what: !old && r.kind !== "value" ? mark("isNew") : new Intl.ListFormat(tag, { type: "unit" }).format(moved.slice(0, 3).map((f) => mark("nowIs", { what: f.label ?? f.key, value: plainly(f, r.fields[f.key]) || mark("empty") }))), turn: r.turn });
    }
    for (const g of visit.gone ?? []) if (KINDS[g.kind] && !rows.has(idOf(g.kind, g.key))) changes.push({ kind: g.kind, key: g.key, day: g.day, what: mark("isGone", { what: g.title || KINDS[g.kind].name }), turn: 0 });
    return { day: visit.day, changes: changes.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.turn - a.turn)).map(({ turn: _, ...c }) => c) };
  };
  // ---- words of hers that must not grow old --------------------------------------------------------------------------------------
  const lines = new Map((boot.lines ?? []).map((l) => [l.id, l]));
  const sorted = (x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x ?? null);
  /** Whether what they rest on is still what it was. Of a whole record only the fields this page is given can be told. */
  const holds = (ref, was) => {
    const [kind, rest] = split(ref), same = (a, b) => stringify(sorted(a)) === stringify(sorted(b));
    if (kind === "figure") return same(now.get(rest)?.value, was);
    if (kind === "value") return same(rows.get(ref)?.fields.value, was);
    if (!KINDS[kind]) return false;
    const sees = seen(kind), r = rows.get(ref), at = ref.lastIndexOf(".");
    if (r) return !!was && [...sees].every((f) => same(r.fields[f], was[f]));
    if (was && typeof was === "object" && !Array.isArray(was)) return false; // a whole record that went
    if (at < 0) return was === null || was === undefined;
    return !sees.has(ref.slice(at + 1)) || same(rows.get(ref.slice(0, at))?.fields[ref.slice(at + 1)], was);
  };
  const says = (id) => { const l = lines.get(text(id)); return l && l.rests_on.every((r) => holds(r, l.held?.[r])) ? { name: l.name, line: l.line, rests_on: [...l.rests_on] } : null; };
  // ---- who must not know ------------------------------------------------------------------------------------------------------------
  const plainName = (x) => text(x).replace(/\s+/g, " ").trim().toLowerCase();
  const keptFrom = () => (promise?.kept_from ?? []).filter((k) => !k.until || today < k.until).map((k) => {
    const r = [...rows.values()].find((x) => x.kind !== "value" && KINDS[x.kind] && (idOf(x.kind, x.key) === k.who || x.key === k.who || plainName(x.fields[KINDS[x.kind].title]) === plainName(k.who)));
    return { who: k.who, what: k.what, ...(k.until ? { until: k.until } : {}), ...(r ? { kind: r.kind, key: r.key } : {}) };
  });
  /** A message that is addressed by the key of somebody's record goes to them all the same: the window compares names. */
  const addressed = (to, done) => {
    const at = keptFrom().filter((k) => k.key && ([k.key, idOf(k.kind, k.key)].some((id) => text(to).split(/[,;&/]/).some((x) => x.trim() === id)) || (Array.isArray(done) && done[0] === k.kind && done[1] === k.key)));
    return at.length ? at.map((k) => k.who).join(", ") : humane(to);
  };
  const api = {
    bridge: 1, language, project: boot.project ?? "", person: boot.person ?? "", sentence: boot.sentence ?? "", answers: boot.answers ?? [], began: boot.began,
    get today() { return today; },
    get look() { return theme; },
    kinds: KINDS, values: VALUES,
    lists: Object.fromEntries(set.lists.map((l) => [l.key, { key: l.key, label: l.label, ...(l.days ? { days: l.days } : { kind: l.kind }) }])),
    figures: Object.fromEntries(set.figures.map(({ key, label, unit, says }) => [key, { key, label, unit, says }])),
    list(kind, where) { known(KINDS, kind, "kind"); const all = [...rows.values()].filter((r) => r.kind === kind).map(shownAs); return where ? all.filter(where) : all; },
    get(kind, key) { if (kind !== "value") known(KINDS, kind, "kind"); const r = rows.get(idOf(kind, key)); return r ? shownAs(r) : null; },
    ...reader(() => ({ rows, recs, now })),
    told(key) { known(VALUES, key, "value"); const r = rows.get(idOf("value", key)); return r ? { value: copy(r.fields.value), day: r.changed, from: said(r.source).from } : { value: undefined, day: "", from: "" }; },
    passed(kind) { if (kind !== undefined) known(KINDS, kind, "kind"); return rules.passed(set, recs, today).filter((id) => kind === undefined || id.startsWith(`${kind}:`)).map((id) => shownAs(rows.get(id))); },
    stands(kind, key) { const f = rhythm(kind), r = rec(kind, key); if (!r) return undefined; const s = rules.stands(f, r, today); return { ...s, words: standing(s) }; },
    falls(kind, key, from = today, to = from) { const f = rhythm(kind), r = rec(kind, key); return r ? rules.days(f, r, from, to, today) : []; },
    next(kind, key) { const f = rhythm(kind), r = rec(kind, key); return r ? rules.next(f, r, today) : undefined; },
    workday(day) { return isWork(day); },
    workdays(from, to) { if (!off) return undefined; const out = []; for (let d = from; d <= to && out.length < 1100; d = plus(d, 1)) if (isWork(d)) out.push(d); return out; },
    read(what, words) { return (READ[what] ?? (() => { throw new Error('athena.read: "day", "number", "money" or "time"'); }))(words); },
    field(what, attrs) { if (what !== "day") throw new Error('athena.field: "day"'); return dayField(attrs); },
    el, draw, drag,
    table: tables.table,
    views(all, names = {}, more = undefined) {
      if (!has(all, "home")) throw new Error("athena.views: the first view is called home");
      const places = more?.places ?? [];
      for (const p of places) if (!has(all, p) || p === "home" || p === "record" || !names[p]) throw new Error(`athena.views: the place "${p}" is a view with a name of its own`);
      shell = more ? { places: [...places], foot: typeof more.foot === "function" ? more.foot : null } : null;
      views = all; called = names; where = []; room = document.getElementById("a-root") ?? document.body.appendChild(el("div", { id: "a-root" })); settle(build(), () => null); stands();
    },
    notes({ kind, text: into_, day, who, writers, asks }) {
      known(KINDS, kind, "kind"); may(kind, "+");
      for (const f of [into_, day, who]) if (f !== undefined && !KINDS[kind].fields.some((x) => x.key === f)) throw new Error(`athena.notes: "${kind}" has no field "${f}"`);
      if (!into_) throw new Error("athena.notes: `text` is the field the words go into");
      notes = { kind, text: into_, day, who, writers: writers?.map(text), asks: asks === undefined ? undefined : text(asks) }; again();
    },
    scene, since, says, after,
    get kept_from() { return keptFrom(); },
    papers(all) { papers = all; },
    open(id) { open(text(id)); },
    back() { stepBack(); },
    put(kind, key, fields, was) { return Array.isArray(kind) ? kind.map((r) => write(...r)) : write(kind, key, fields, was); },
    set(key, value) { oneValue(key); write1("value", key, { value }); },
    keep(kind, key) { many(kind, key, keepOne); },
    remove(kind, key) { many(kind, key, removeOne); },
    act(words, f) { const back = f(); if (act) act.says = text(words); return back; },
    undo() { const press = spare.wish; if (!press) { send("unpressed", { of: "undo" }); throw new Error("athena: undo waits for a press of the person"); } spare.wish = 0; return back(press); },
    on(f) { heard.add(f); return () => { heard.delete(f); }; },
    onLook(f) { looked.add(f); return () => { looked.delete(f); }; },
    ask(words, about) { return wish("ask", { words: text(words), about: given([about]).map(String) }); },
    propose({ what, to, words, checks, done }) { return wish("propose", { what: humane(what), to: addressed(to, done), words: humane(words), checks: given([checks]).map((c) => humane(c)), ...(done ? { done: copy(done) } : {}) }); },
    out({ name, as, body, list, day, days, head, rows: lines, sheet }) {
      if (!["text", "print", "calendar", "table"].includes(as)) throw new Error('athena.out: `as` is "text", "print", "calendar" or "table"');
      if (as === "calendar" && !Array.isArray(days)) throw new Error("athena.out: a calendar takes `days`: [{ title, day, time?, minutes? }]");
      if (as === "table" && !(Array.isArray(head) && Array.isArray(lines))) throw new Error("athena.out: a table takes `head` and `rows`");
      if (list) known(LISTS, list, "list");
      return wish("out", { name: humane(name), as, ...(as === "calendar" ? { days: days.map((d) => ({ ...copy(d), title: humane(d.title) })) } : as === "table" ? { head: head.map((c) => humane(c)), rows: lines.map((l) => l.map((c) => (typeof c === "number" ? c : humane(c, false)))) } : { body: humane(body), ...(as === "print" && typeof sheet === "string" ? { sheet } : {}), ...(as === "print" ? { style: boot.paper ?? "" } : {}) }), ...(list ? { list: day ? `${list}:${day}` : text(list) } : {}) });
    },
  };
  Object.defineProperty(window, "athena", { value: Object.freeze(api), writable: false, configurable: false });
  if (trial) Object.defineProperty(window, "__athenaIn", { value: Object.freeze({ stand: (e) => { stand = e; }, drafted: (e) => drafted_.has(e), rested: () => { last = null; slipped = false; }, send, set, promise, rows: () => rows, recs: () => recs, now: () => now, rules, today: () => today, spare, back: () => back(0), open, up: stepBack, views: () => ({ views: Object.keys(views ?? {}), papers: Object.keys(papers), at: hereNow() }), standing, inWords: (key, value) => inWords(FIGURES[key]?.states, value, saidOf(key, value, { rows, now })), listWords: (key, n) => inWords(LISTS[key]?.states, n), rounded: (key, value) => saidOf(key, value, { rows, now }).n ?? value, number, hear: (f) => { trying = f; } }), configurable: true });
})();
