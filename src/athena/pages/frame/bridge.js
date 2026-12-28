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
  const seat = document.getElementById("athena-boot"), boot = parse(seat.textContent);
  seat.remove();
  const copy = (x) => (x === undefined ? undefined : parse(stringify(x)));
  const set = boot.own, promise = boot.promise ?? null, trial = boot.trial ?? "", language = boot.language, root = document.documentElement;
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
  // Typing that is meant for Athena's own box stays there: the page moves the keyboard only while it has it.
  for (const P of [HTMLElement, SVGElement, MathMLElement]) { const theirs = un(P.prototype.focus); Object.defineProperty(P.prototype, "focus", { value: function (o) { if (here()) theirs(this, o); }, writable: false, configurable: false }); }
  { const theirs = un(HTMLDialogElement.prototype.showModal); Object.defineProperty(HTMLDialogElement.prototype, "showModal", { value: function () { if (here()) theirs(this); }, writable: false, configurable: false }); }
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
  addEventListener("error", (e) => send("error", { words: String(e.message ?? "").slice(0, 300) }), true);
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
  // The keyboard is the page's once the person pressed on it or came to it with Tab, until they go to something of the window's. A letter that lands here without
  // that was meant for Athena's own box: it goes back there, and nothing on the page hears it.
  let invited = !framed || trial !== "";
  addEventListener("pointerdown", (e) => { if (real(e)) invited = true; }, true);
  for (const type of ["keydown", "keypress", "keyup", "beforeinput"]) addEventListener(type, (e) => {
    if (invited || !e.isTrusted) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (type === "keydown" && !e.ctrlKey && !e.metaKey && (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter")) send("stray", { key: e.key });
  }, true);
  addEventListener("keydown", (e) => { if (real(e) && !["Shift", "Control", "Alt", "Meta", "Escape", "Tab"].includes(e.key) && !(e.repeat && !e.key.startsWith("Arrow"))) sign("key"); }, true);
  addEventListener("pointerdown", (e) => { if (!real(e)) return; held = true; if (e.pointerType === "mouse" || trial) sign("hand"); }, true);
  addEventListener("pointerup", (e) => { if (!real(e)) return; if (e.pointerType !== "mouse" && !trial) sign("hand"); release(); }, true);
  addEventListener("pointercancel", (e) => { if (real(e)) release(); }, true);
  addEventListener("dragend", (e) => { if (real(e)) release(); }, true);
  addEventListener("drop", (e) => { if (real(e)) { if (!spare.hand) sign("hand"); release(); } }, true);
  // a list that opened over the page, a paste from a menu, a program that reads the screen aloud: no key and no pointer
  addEventListener("change", (e) => { if (!real(e)) return; if (!spare.key && !spare.hand) sign("hand"); leaving = !!spare.key; later(() => { leaving = false; }, 0); }, true);
  addEventListener("click", (e) => { if (real(e) && e.detail === 0 && !spare.key && !spare.hand && nowMs() - lastSign > 1000) sign("hand"); }, true);
  function release() { held = false; later(flush, 0); }

  // A second press on the same spot, right after something moved there, is not taken (0.7 s, 12 px).
  let last = null;
  const recordAt = (e) => e.target?.closest?.("[data-record]")?.dataset.record;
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
      if (old?.sources) row.sources = old.sources; if (old?.asked) row.asked = old.asked; if (guessed.length) row.guessed = guessed; if (was?.length) row.was = was;
      out.set(id, row);
    }
    return out;
  };
  const reckon = () => { rows = waiting.reduce((m, a) => lay(m, a.ops), base); recs = [...rows.values()].map(rules.ofRow); now = rules.figures(set, recs, today); };
  reckon();
  const text = (x) => String(x ?? "");
  const heard = new Set(), looked = new Set();
  const ring = (all, ...given) => { for (const f of [...all]) { try { f(...given); } catch (e) { send("error", { words: String(e?.message ?? e).slice(0, 300) }); } } };
  const changed = () => { reckon(); ring(heard); soon(); };
  const sight = {}, seen = (kind) => (sight[kind] ??= new Set([...(promise?.reads?.[kind] ?? KINDS[kind].fields.map((f) => f.key)), ...(promise?.changes?.[kind] ?? []), KINDS[kind].title]));
  const WHO = { person: "fromYou", model: "fromDraft", file: "fromFile" };
  const said = (s) => ({ ...s, from: mark(WHO[s.origin.split(":")[0]] ?? "fromElse") });
  const shownAs = (r) => {
    const may = r.kind === "value" ? null : seen(r.kind), out = {};
    for (const [k, v] of Object.entries(r.fields)) if (!may || may.has(k)) out[k] = copy(v);
    out.kind = r.kind; out.key = r.key; out.source = said(r.source); out.changed = r.changed;
    const guessed = (r.guessed ?? []).filter((f) => !may || may.has(f)); if (guessed.length) out.assumed = guessed;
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
    if (!act) {
      const fresh = spare.key || spare.hand;
      if (!fresh) { send("unpressed", { of: idOf(op.kind, op.key) }); throw new Error("athena: something is written only when the person presses"); }
      act = { n: take(), ops: [], says: "", id: 0 }; waiting.push(act);
      if (leaving) later(() => flush(true), 0); else if (!held) later(flush, 0);
    }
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
    if (f && there && f.next && more[f.next] && more[f.next] !== old[f.next] && f.last && !(f.last in more) && (!old[f.key] || old[f.key] === "once") && old[f.last]) more[f.last] = null;
    write1(kind, k, more, there ? undefined : was, !there);
    return given ? k : shownAs(rows.get(idOf(kind, k)));
  };
  const write1 = (kind, key, fields, was, fresh = false) => change({ do: "put", kind, key, ...clean(kind, fields, fresh || !!act?.ops.some((o) => o.fresh && o.kind === kind && o.key === key)), ...(was && typeof was === "object" ? { was: copy(was) } : {}), ...(fresh ? { fresh } : {}) });
  const oneValue = (key) => { known(VALUES, key, "value"); if (promise && !(promise.changes.value ?? []).includes(key)) throw new Error(`athena: this page does not say that it changes the value "${key}"`); };
  const keepOne = (kind, key) => { if (kind !== "value") known(KINDS, kind, "kind"); const r = rows.get(idOf(kind, key)); if (!r?.guessed?.length) return; change({ do: "keep", kind, key: String(key), fields: Object.fromEntries(r.guessed.map((f) => [f, r.fields[f]]).filter(([, v]) => v !== undefined)) }); };
  const removeOne = (kind, key) => { known(KINDS, kind, "kind"); may(kind, "-"); const id = idOf(kind, key); if (rows.has(id)) change({ do: "remove", kind, key: String(key) }); };

  // ---- what comes back --------------------------------------------------------------------------------------------
  // What Athena carries on waits while somebody types, and is in before what they put in next.
  let carried = [], lit = new Set();
  const typing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || (a.tagName === "INPUT" && !/^(checkbox|radio|button|submit|range)$/.test(a.type))); };
  const into = (given, gone) => { const m = new Map(base); for (const r of given ?? []) m.set(idOf(r.kind, r.key), r); for (const id of gone ?? []) m.delete(id); base = m; };
  const carry = () => { const all = carried; carried = []; if (!all.length) return; lit = new Set(all.flatMap((c) => (c.rows ?? []).map((r) => idOf(r.kind, r.key)))); for (const c of all) into(c.rows, c.removed); const mine = lit; later(() => { if (lit === mine) { lit = new Set(); soon(); } }, 5000); changed(); };
  addEventListener("focusout", () => later(() => { if (!typing()) carry(); }, 60));
  const answers = new Map();
  let trying = null;
  const heed = (m) => { switch (m?.type) {
    case "answer": {
      const { id, what, rows: given, removed } = m, mine = waiting.find((a) => a.id === id);
      if (mine) { waiting = waiting.filter((a) => a !== mine); into(given, removed); changed(); return; }
      answers.get(id)?.(what);
      return;
    }
    case "records": if (m.all) base = new Map(); into(m.rows, m.removed); changed(); return;
    case "carried": carried.push(m); if (!typing()) carry(); return;
    case "says": spoken = m.words ?? []; soon(); return;
    case "look": { const { look, dress } = m; theme = look === "light" ? "light" : "dark"; root.setAttribute("data-look", theme); for (const [k, v] of Object.entries(dress ?? {})) if (/^[a-z0-9-]{1,20}$/.test(k) && k !== "calm") root.style.setProperty(`--${k}`, String(v)); root.toggleAttribute("data-calm", !!dress?.calm); ring(looked, theme); soon(); return; }
    case "day": today = m.day; changed(); return;
    case "yours": invited = m.yours === true || !framed || trial !== ""; return;
    case "try": trying?.(m);
  } };
  // While this runs, `window.event.target` is the port itself, for whoever asks. So nothing is called here that her code could
  // have put something in the place of: what was said is taken out and looked at when the event is over. (A microtask is too
  // early: it still runs within the event.)
  line.port1.onmessage = (e) => { later(heed, 0, dataOf(e)); };

  /** What became of something that was put to the person: `what` now, and the last word to whoever waits for it. */
  const answered = (id) => {
    let what = "waiting", done; const end = new PromiseOf((d) => { done = d; });
    answers.set(id, (w) => { what = w; if (w !== "waiting") { answers.delete(id); done(w); ring(heard); } });
    if (trial) later(() => answers.get(id)?.("not_sent"), 0);
    return Object.freeze({ get what() { return what; }, then: (yes, no) => resolveLater(end, yes, no) });
  };
  const wish = (type, data) => { const press = spare.wish; if (!press) { send("unpressed", { of: type }); throw new Error(`athena: ${type} waits for a press of the person`); } spare.wish = 0; return answered(send(type, { press, ...data })); };

  // ---- words -------------------------------------------------------------------------------------------------------
  // The window sends them in the page's language (`frame.page.*` of its catalog); these are the same, for a page alone.
  const MARKS = { drafted: "Drafted by Athena", rests: "Rests on {n} drafted by Athena", fromYou: "you", fromDraft: "drafted by Athena", fromFile: "a file you brought", fromElse: "another app", open: "no day yet", away: "paused", done: "done {day}", over: "ended {day}", late: "due {day}, not noted yet", lateLong: "due since {day}, nothing noted", instead: "{day} instead of {other}, this once", doneNext: "done today, next {day}", doneToday: "done today", none: "there is none", which: "Which day is meant?", number: "Which number is meant?", time: "What time is meant?", pick: "Pick a day", prev: "The month before", next: "The next month", dayField: "A day, for example {day}" };
  function mark(key, vars = {}) { return String(boot.marks?.[key] ?? MARKS[key] ?? key).replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? "")); }
  const tag = language === "ar" ? "ar-u-ca-gregory-nu-latn" : language === "en" ? "en-GB" : language;
  const stamp = (d) => Date.parse(`${d}T00:00:00Z`), iso = (n) => new Date(n).toISOString().slice(0, 10), plus = (d, n) => iso(stamp(d) + n * 864e5);
  const dated = (d) => new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(stamp(d)).replace(language === "en" ? "," : "\0", "");
  const near = (d) => { const n = Math.round((stamp(d) - stamp(today)) / 864e5); return Math.abs(n) < 2 ? new Intl.RelativeTimeFormat(tag, { numeric: "auto" }).format(n, "day") : dated(d); };
  const standing = (s) => {
    if (s.state === "late") return mark(s.missed > 1 ? "lateLong" : "late", { day: dated(s.since) });
    if (s.state === "done") return mark("done", { day: near(s.on ?? today) });
    if (s.state === "over") return mark("over", { day: near(s.day ?? today) });
    if (s.state === "away") return mark("away");
    if (s.on) return s.day ? mark("doneNext", { day: near(s.day) }) : mark("doneToday");
    return s.state === "open" ? mark("open") : s.instead ? mark("instead", { day: near(s.day), other: dated(s.instead) }) : near(s.day);
  };
  const number = (v) => (typeof v === "number" ? new Intl.NumberFormat(tag, { maximumFractionDigits: 2 }).format(v) : /^\d{4}-\d\d-\d\d$/.test(String(v)) ? near(v) : String(v));
  /** The sentence for what a figure is now: "one short", never "room for -1 more". */
  const inWords = (states, value) => { if (!states) return undefined; const s = value === undefined ? states.unknown : value === 0 ? states.zero ?? states.known : typeof value === "number" && value < 0 ? states.under ?? states.known : states.known; return s?.replaceAll("{n}", number(typeof value === "number" && value < 0 && states.under ? -value : value ?? "")); };

  // ---- elements ------------------------------------------------------------------------------------------------------
  // The browser's own append writes nothing as the word "null", and a list as "[object ...]". Here they are left out and opened.
  const given = (l) => l.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false && x !== true);
  for (const P of [Element.prototype, Document.prototype, DocumentFragment.prototype, CharacterData.prototype]) for (const n of ["append", "prepend", "replaceChildren", "before", "after", "replaceWith"]) { const theirs = P[n]; if (typeof theirs === "function") P[n] = function (...l) { return theirs.apply(this, given(l)); }; }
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
    return e;
  };
  /** Draws again without taking the keyboard, a line that is being typed or what is held out of the person's hand: what is
   *  alike stays, what differs is put right, what moved is moved. `el` is one element or a list of them. */
  const draw = (box, fresh) => {
    const busy = document.activeElement, keyed = (n) => (n.nodeType === 1 ? n.id || n.dataset?.key || n.dataset?.record || n.dataset?.day || "" : "");
    const alike = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyed(a) === keyed(b) && (a.nodeType !== 1 || a.type === b.type);
    const morph = (a, b) => {
      if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
      for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !["data-assumed", "data-carried", "data-now", "data-told", "data-held"].includes(name)) a.removeAttribute(name);
      for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
      const on = new Set([...Object.keys(a.__on ?? {}), ...Object.keys(b.__on ?? {})]);
      for (const type of on) { if (a.__on?.[type]) a.removeEventListener(type, a.__on[type]); if (b.__on?.[type]) a.addEventListener(type, b.__on[type]); }
      if (on.size) a.__on = b.__on;
      if (b.__drag) a.__drag = b.__drag;
      if (a.dataset.says !== undefined || a.__whole) return; // hers, or the frame's own field: nobody draws inside it
      if (a.tagName !== "SELECT") inside(a, [...b.childNodes]);
      if (/^(INPUT|TEXTAREA)$/.test(a.tagName)) { if (a !== busy && a.value !== b.value) a.value = b.value; if (a.checked !== b.checked) a.checked = b.checked; }
      else if (a.tagName === "SELECT" && a !== busy) { a.replaceChildren(...b.childNodes); a.value = b.dataset.value ?? b.value; }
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
    const from = busy && box.contains(busy) && typeof busy.selectionStart === "number" ? [busy.selectionStart, busy.selectionEnd] : null;
    inside(box, given([fresh]).map((x) => (x instanceof Node ? x : document.createTextNode(String(x)))));
    if (busy && busy !== document.activeElement && busy.isConnected) { busy.focus({ preventScroll: true }); if (from) try { busy.setSelectionRange(...from); } catch { /* a field without letters */ } }
    soon();
    return box;
  };

  // ---- days, numbers and times as people write them ---------------------------------------------------------------------
  const plain = (w) => String(w ?? "").trim().toLowerCase().normalize("NFKC").replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 1776).replace(/\s+/g, " ");
  const names = (part, style) => Array.from({ length: part === "month" ? 12 : 7 }, (_, i) => new Intl.DateTimeFormat(language === "ar" ? "ar-u-ca-gregory" : language, { [part]: style, timeZone: "UTC" }).format(part === "month" ? Date.UTC(2027, i, 15) : Date.UTC(2027, 0, 10 + i)).toLowerCase().replace(/\.$/, ""));
  const MONTHS = [names("month", "long"), names("month", "short")], WEEKDAYS = [names("weekday", "long"), names("weekday", "short")];
  const which = (lists, w) => { const x = w.replace(/[.,]$/, ""); for (const l of lists) { const i = l.findIndex((n) => n === x || (x.length > 2 && n.startsWith(x))); if (i >= 0) return i; } return -1; };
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
    const parts = w.replace(/(\d)(st|nd|rd|th)\b/g, "$1").split(/[\s/.,-]+/).filter((x) => x && x !== "of" && x !== "the"), week = parts.map((p) => (/\d/.test(p) ? -1 : which(WEEKDAYS, p))), months = parts.map((p, i) => (/\d/.test(p) || week[i] >= 0 ? -1 : which(MONTHS, p)));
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
    grid.addEventListener("keydown", (e) => { const by = { ArrowLeft: root.dir === "rtl" ? 1 : -1, ArrowRight: root.dir === "rtl" ? -1 : 1, ArrowUp: -7, ArrowDown: 7 }[e.key], d = document.activeElement?.dataset?.at; if (e.key === "Escape") { shut(); pick.focus(); } else if (by && d) { e.preventDefault(); const to = plus(d, by); if (to.slice(0, 7) !== month) { month = to.slice(0, 7); show(); } grid.querySelector(`[data-at="${to}"]`)?.focus(); } });
    pick.addEventListener("click", () => { if (grid.hidden) { month = (v || today).slice(0, 7); show(true); } else shut(); });
    line_.addEventListener("change", (e) => { e.stopPropagation(); if (!line_.value.trim()) return tell(""); const r = readDay(line_.value); if (r.value && !outside(r.value)) tell(r.value); else ask.textContent = r.ask ?? mark("which"); });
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
  const filled = (text) => { let whole = true; const out = text.replace(/\{([^{}]+)\}/g, (_, id) => { const v = now.get(id)?.value; if (v === undefined) whole = false; return v === undefined ? "" : number(v); }); return whole ? out : ""; };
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
    for (const e of document.querySelectorAll("[data-figure]")) { const n = now.get(e.dataset.figure)?.assumed ?? 0; marked(e, n > 0, mark("rests", { n })); }
  };
  let asked = false;
  function soon() { if (asked) return; asked = true; frame(() => { asked = false; paint(); }); }
  const style = el("style");
  style.textContent = `.athena-voice{position:fixed;inset-inline-start:50%;translate:-50% 0;bottom:12px;z-index:2147483000;background:var(--pop);color:var(--ink);border-radius:var(--r-s);padding:8px 14px;box-shadow:0 0 0 1px var(--rule-3);max-width:80vw;pointer-events:none}[dir=rtl] .athena-voice{translate:50% 0}.athena-voice:empty{opacity:0}[data-held]{cursor:grabbing;z-index:9;opacity:.85}[data-over]{outline:2px solid var(--accent);outline-offset:2px}.athena-day{position:relative;display:inline-flex;align-items:center;flex-wrap:wrap;gap:2px;max-width:100%}.athena-day-line{width:11em;min-width:0;min-height:28px;padding:3px 8px;background:var(--well);border:1px solid var(--rule-3);border-radius:var(--r-xs)}.athena-day-pick{min-width:28px;min-height:28px;background:var(--raised);border:1px solid var(--rule-2);border-radius:var(--r-xs)}.athena-day-ask{flex-basis:100%;font-size:12px;color:var(--warn)}.athena-day-ask:empty{display:none}.athena-day-grid{position:absolute;inset-block-start:100%;inset-inline-start:0;z-index:2147482000;background:var(--pop);color:var(--ink);border:1px solid var(--rule-3);border-radius:var(--r-s);padding:8px;box-shadow:var(--shadow);width:max-content}.athena-day-grid[hidden]{display:none}.athena-day-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.athena-day-days{display:grid;grid-template-columns:repeat(7,32px);text-align:center;font-size:12px}.athena-day-grid button{min-width:28px;min-height:28px;background:none;border:0;border-radius:var(--r-xs);font-size:13px}.athena-day-grid button:hover{background:var(--raised)}.athena-day-grid [aria-current]{font-weight:700;text-decoration:underline}.athena-day-grid [aria-pressed=true]{background:var(--accent);color:var(--on-accent)}.athena-day-grid button:disabled{opacity:.4}`;
  document.head.append(style);
  addEventListener("DOMContentLoaded", () => {
    document.body.append(voice); paint();
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-record", "data-figure", "data-says", "data-assumed"] });
    send("ready");
  });

  // ---- the keyboard, files and the past of a record ------------------------------------------------------------------------
  // The cursor never starts in a line that holds something: a slip of the hand took out "allergic to penicillin".
  addEventListener("focusin", (e) => { const f = e.target; if (nowMs() - lastSign > 1000 && lastTab < nowMs() - 1000 && f?.matches?.("input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit]),textarea,[contenteditable]") && (f.value ?? f.textContent)) f.blur(); }, true);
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

  // ---- what the page is given -----------------------------------------------------------------------------------------------
  const rhythm = (kind) => { known(KINDS, kind, "kind"); const f = KINDS[kind].fields.find((x) => x.type === "rhythm"); if (!f) throw new Error(`athena: "${kind}" has no rhythm`); return f; };
  const rec = (kind, key) => { const r = rows.get(idOf(kind, key)); return r && rules.ofRow(r); };
  const off = boot.off ? new Set(boot.off) : null, isWork = (d) => (off ? ![0, 6].includes(new Date(stamp(d)).getUTCDay()) && !off.has(d) : undefined);
  const many = (kind, key, f) => { if (Array.isArray(kind)) for (const [k, n] of kind) f(k, n); else f(kind, key); };
  const back = (press) => { flush(); if (!trial) { send("undo", { press }); return true; } if (!past.length) return false; base = past.pop(); waiting = []; changed(); return true; };
  // What a program calls a thing never leaves: "Mon 11 Jan" and "Ringing the practice", not 2027-01-11/1 and ringing-the-practice.
  const humane = (w, days = true) => { let out = text(w); if (days) out = out.replace(/\b(\d{4}-\d\d-\d\d)(\/\d+)?(?!\w)/g, (all, d) => (Number.isNaN(stamp(d)) ? all : dated(d))); return out.replace(/(?:\b[a-z][a-z0-9_]*:)?\b[a-z0-9]+(?:-[a-z0-9]+)+\b/g, (all) => { const key = all.split(":").at(-1); for (const r of rows.values()) if (r.key === key && KINDS[r.kind]) return text(r.fields[KINDS[r.kind].title]) || all; return all; }); };
  const api = {
    bridge: 1, language, project: boot.project ?? "", person: boot.person ?? "", sentence: boot.sentence ?? "", answers: boot.answers ?? [], began: boot.began,
    get today() { return today; },
    get look() { return theme; },
    kinds: KINDS, values: VALUES,
    lists: Object.fromEntries(set.lists.map((l) => [l.key, { key: l.key, label: l.label, ...(l.days ? { days: l.days } : { kind: l.kind }) }])),
    figures: Object.fromEntries(set.figures.map(({ key, label, unit, says }) => [key, { key, label, unit, says }])),
    list(kind, where) { known(KINDS, kind, "kind"); const all = [...rows.values()].filter((r) => r.kind === kind).map(shownAs); return where ? all.filter(where) : all; },
    get(kind, key) { if (kind !== "value") known(KINDS, kind, "kind"); const r = rows.get(idOf(kind, key)); return r ? shownAs(r) : null; },
    value(key) { known(VALUES, key, "value"); return copy(rows.get(idOf("value", key))?.fields.value); },
    told(key) { known(VALUES, key, "value"); const r = rows.get(idOf("value", key)); return r ? { value: copy(r.fields.value), day: r.changed, from: said(r.source).from } : { value: undefined, day: "", from: "" }; },
    figure(key, of) {
      const spec = known(FIGURES, key, "figure"), f = now.get(of === undefined || of === null ? key : `${key}:${of}`), words = inWords(spec.states, f?.value);
      return { value: copy(f?.value), says: spec.says, ...(words ? { in_words: words } : {}), ...(f?.told === undefined ? {} : { told: f.told, day: f.day, since: f.since }), missing: f?.missing ?? 0, assumed: f?.assumed ?? 0, why: f ? f.why ?? "" : mark("none"), records: [...(f?.records ?? [])] };
    },
    shown(key, day) { known(LISTS, key, "list"); return rules.shown(set, recs, today, key, day).map((r) => (typeof r === "string" ? r : shownAs(rows.get(idOf(r.kind, r.key))))); },
    passed(kind) { if (kind !== undefined) known(KINDS, kind, "kind"); return rules.passed(set, recs, today).filter((id) => kind === undefined || id.startsWith(`${kind}:`)).map((id) => shownAs(rows.get(id))); },
    stands(kind, key) { const f = rhythm(kind), r = rec(kind, key); if (!r) return undefined; const s = rules.stands(f, r, today); return { ...s, words: standing(s) }; },
    falls(kind, key, from = today, to = from) { const f = rhythm(kind), r = rec(kind, key); return r ? rules.days(f, r, from, to, today) : []; },
    next(kind, key) { const f = rhythm(kind), r = rec(kind, key); return r ? rules.next(f, r, today) : undefined; },
    workday(day) { return isWork(day); },
    workdays(from, to) { if (!off) return undefined; const out = []; for (let d = from; d <= to && out.length < 1100; d = plus(d, 1)) if (isWork(d)) out.push(d); return out; },
    read(what, words) { return (READ[what] ?? (() => { throw new Error('athena.read: "day", "number", "money" or "time"'); }))(words); },
    field(what, attrs) { if (what !== "day") throw new Error('athena.field: "day"'); return dayField(attrs); },
    el, draw, drag,
    put(kind, key, fields, was) { return Array.isArray(kind) ? kind.map((r) => write(...r)) : write(kind, key, fields, was); },
    set(key, value) { oneValue(key); write1("value", key, { value }); },
    keep(kind, key) { many(kind, key, keepOne); },
    remove(kind, key) { many(kind, key, removeOne); },
    act(words, f) { const back = f(); if (act) act.says = text(words); return back; },
    undo() { const press = spare.wish; if (!press) { send("unpressed", { of: "undo" }); throw new Error("athena: undo waits for a press of the person"); } spare.wish = 0; return back(press); },
    on(f) { heard.add(f); return () => { heard.delete(f); }; },
    onLook(f) { looked.add(f); return () => { looked.delete(f); }; },
    ask(words, about) { return wish("ask", { words: text(words), about: given([about]).map(String) }); },
    propose({ what, to, words, checks, done }) { return wish("propose", { what: humane(what), to: humane(to), words: humane(words), checks: given([checks]).map((c) => humane(c)), ...(done ? { done: copy(done) } : {}) }); },
    out({ name, as, body, list, day, days, head, rows: lines }) {
      if (!["text", "print", "calendar", "table"].includes(as)) throw new Error('athena.out: `as` is "text", "print", "calendar" or "table"');
      if (as === "calendar" && !Array.isArray(days)) throw new Error("athena.out: a calendar takes `days`: [{ title, day, time?, minutes? }]");
      if (as === "table" && !(Array.isArray(head) && Array.isArray(lines))) throw new Error("athena.out: a table takes `head` and `rows`");
      if (list) known(LISTS, list, "list");
      return wish("out", { name: humane(name), as, ...(as === "calendar" ? { days: days.map((d) => ({ ...copy(d), title: humane(d.title) })) } : as === "table" ? { head: head.map((c) => humane(c)), rows: lines.map((l) => l.map((c) => (typeof c === "number" ? c : humane(c, false)))) } : { body: humane(body) }), ...(list ? { list: day ? `${list}:${day}` : text(list) } : {}) });
    },
  };
  Object.defineProperty(window, "athena", { value: Object.freeze(api), writable: false, configurable: false });
  if (trial) Object.defineProperty(window, "__athenaIn", { value: Object.freeze({ send, set, promise, rows: () => rows, recs: () => recs, now: () => now, rules, today: () => today, spare, back: () => back(0), standing, inWords, number, hear: (f) => { trying = f; } }), configurable: true });
})();
