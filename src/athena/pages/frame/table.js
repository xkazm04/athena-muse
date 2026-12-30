// The one table every page has: `athena.table(id, rows, { columns, ... })`. Sorting and narrowing are in its headings, it is
// never longer than the window, and what it counts, sums and gives to a paper are the rows that match, not those that are seen.
// It is taken by the bridge (bridge.js), which hands it what it needs, before her code can see it; its look is in look.css.
//
// What somebody made of a table (its order, what it is narrowed to, its page, what is ticked, the panel that is open) is kept
// here by the table's name and never in its elements: a view is made anew at every change, and the table is as it was left.
window.athenaTable = (kit) => {
  "use strict";
  const { el, draw, mark, number, plainly, dayField, readNumber, tag, KINDS, LISTS } = kit;
  /** So many rows it has at least, and at most where it goes by the window; up to so many different words are a list to tick. */
  const LEAST = 6, MOST = 25, FEW = 12, SIZES = [10, 25, 50];
  /** The height of its foot. Where rows can be ticked it is kept free from the start, or the first tick would move them. */
  const FOOT = 48;
  const kept = new Map(), words = new Intl.Collator(tag, { numeric: true, sensitivity: "base" });
  const blank = (v) => v === undefined || v === null || v === "" || (typeof v === "number" && Number.isNaN(v)) || (Array.isArray(v) && !v.length);
  const plain = (w) => w.normalize("NFKD").replace(/[\p{M}\u0640]/gu, "").toLowerCase(), short = (w) => (w.length > 28 ? `${w.slice(0, 26).trimEnd()}…` : w);
  const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(v), sq = (w) => w.replace(/\s+/g, " ").trim();
  const [near, far] = [{}, { year: "numeric" }].map((year) => new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", ...year, timeZone: "UTC" }));
  /** A day, the one way it is written in a table: short, the day before the month, and its year when it is another one. */
  const shortDay = (d) => (d.slice(0, 4) === kit.today().slice(0, 4) ? near : far).format(Date.parse(`${d.slice(0, 10)}T00:00:00Z`));
  const icon = (name, d, filled) => el("svg", { class: name, viewBox: "0 0 16 16", fill: filled ? "currentColor" : "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, el("path", { d }));

  // ---- the columns -------------------------------------------------------------------------------------------------------
  /** The direction that is wanted of such a thing first: 1 upward, -1 downward. */
  const WAYS = { largest: -1, smallest: 1, newest: -1, oldest: 1, "a-z": 1, "z-a": -1 };
  const wayOf = (w) => { if (!Object.hasOwn(WAYS, w)) throw new Error(`athena.table: "${w}" is no order (there are: ${Object.keys(WAYS).join(", ")})`); return WAYS[w]; };
  const fieldOf = (kind, key) => KINDS[kind]?.fields.find((f) => f.key === key);
  const column = (T, given) => {
    const c = typeof given === "string" ? { key: given } : given, f = fieldOf(T.kind, c.key) ?? Object.values(KINDS).map((k) => fieldOf(k.key, c.key)).find((x) => x && !T.kind);
    if (!f && !c.of && !c.show && T.kind) throw new Error(`athena.table: "${T.kind}" has no field "${c.key}" (there are: ${KINDS[T.kind].fields.map((x) => x.key).join(", ")}); a column that is none needs \`of\``);
    const raw = (row) => (row.raw[c.key] ??= [c.of ? c.of(row.r) : row.r[c.key]])[0];
    let type;
    return {
      key: c.key, name: String(c.name ?? f?.label ?? c.key), show: c.show, keep: !!c.keep, narrows: c.filter !== false, bare: !f && !c.of, raw, first: c.first && wayOf(c.first),
      field: (row) => fieldOf(row.r.kind, c.key) ?? f ?? {},
      /** What it holds: told by its field, and where that is worked out, by what came of it. */
      get type() {
        if (type) return type;
        if (!c.of) return (type = f?.type ?? "words");
        const some = T.rows.map(raw).filter((v) => !blank(v)), every = (is) => some.length > 0 && some.every(is);
        return (type = every((v) => typeof v === "number") ? (f?.type === "money" ? "money" : "number") : every((v) => typeof v === "string" && isDay(v)) ? "day" : every((v) => typeof v === "boolean") ? "yes_no" : f?.type === "choice" ? "choice" : "words");
      },
      choices: f?.choices,
    };
  };
  const NUMBERS = new Set(["number", "money"]), BY_SIGN = new Set(["day", "month", "time", "rhythm"]);
  const isNumber = (c) => NUMBERS.has(c.type);
  const NOTHING = Object.freeze({ by: undefined, of: [""], text: "", plain: "" });
  /** One value as it is written there. */
  const written = (c, row, v) => {
    const f = c.field(row);
    if (c.type === "yes_no") return mark(v === true || v === "yes" ? "yes" : "no");
    if (typeof v === "number") return c.type === "money" || f.unit ? plainly({ ...f, type: c.type }, v) : number(v);
    if (typeof v === "string" && isDay(v) && c.type === "day") return shortDay(v);
    if (c.type === "month") return plainly({ type: "month" }, v);
    return f.kind && KINDS[f.kind] ? kit.nameOf(f.kind, v) : String(v);
  };
  /** What a row has in a column: what it is sorted by, the words it can be ticked under, and all of it in words. */
  const cell = (c, row) => (row.cells[c.key] ??= (() => {
    const v = c.raw(row); if (blank(v)) return NOTHING;
    if (c.type === "rhythm") { const { next, says } = kit.rhythm(c.field(row), row.id); return { by: next, of: [String(v)], text: `${v} · ${says}` }; }
    const of = [v].flat().map((x) => written(c, row, x)), text = of.length > 1 ? new Intl.ListFormat(tag, { type: "unit" }).format(of) : of[0];
    if (c.type === "yes_no") return { by: v === true || v === "yes" ? 0 : 1, of, text };
    const rank = c.type === "choice" ? (c.choices ?? []).indexOf(v) : -1;
    return { by: isNumber(c) || BY_SIGN.has(c.type) ? v : text, rank, of, text };
  })());
  /** What is not known stands last whichever way it goes. */
  const compare = (c, way, a, b) => {
    const x = cell(c, a), y = cell(c, b);
    if (x.by === undefined || y.by === undefined) return (x.by === undefined) - (y.by === undefined);
    if (x.rank >= 0 || y.rank >= 0) return way * ((x.rank < 0 ? 1e9 : x.rank) - (y.rank < 0 ? 1e9 : y.rank));
    return way * (typeof x.by === "number" && typeof y.by === "number" ? x.by - y.by : BY_SIGN.has(c.type) ? (x.by < y.by ? -1 : x.by > y.by ? 1 : 0) : words.compare(x.by, y.by));
  };
  /** Days that mostly lie ahead begin with the nearest, days gone by with the newest. */
  const firstWay = (T, c) => {
    if (c.first) return c.first;
    if (c.type === "day") { const days = T.rows.map((r) => cell(c, r).by).filter(Boolean); return days.filter((d) => d >= kit.today()).length > days.length / 2 ? 1 : -1; }
    return isNumber(c) || c.type === "month" ? -1 : 1;
  };
  const inWords = (c, way) => mark(isNumber(c) ? (way < 0 ? "largest" : "smallest") : BY_SIGN.has(c.type) ? (way < 0 ? "latest" : "earliest") : c.type === "yes_no" || c.type === "choice" ? (way < 0 ? "turned" : "inOrder") : way < 0 ? "zToA" : "aToZ");

  // ---- what a table is given -----------------------------------------------------------------------------------------------
  const read = (id, given, spec) => {
    const list = typeof given === "string" ? given : "";
    if (list && LISTS[list]?.days) throw new Error(`athena.table: "${list}" is a list of days and has no records`);
    const rows = list ? kit.shown(list) : given;
    if (!Array.isArray(rows)) throw new Error("athena.table: the rows are records, from athena.list or athena.shown, or the key of a signed list");
    if (rows.some((r) => !r || typeof r !== "object" || blank(r.key))) throw new Error("athena.table: each row is a record and has its `key`");
    const T = { id, list, spec, byId: new Map(), kind: rows.find((r) => KINDS[r.kind])?.kind ?? LISTS[list]?.kind, why: rows.why, zero: rows.in_words };
    for (const r of rows) { const row = rowOf(r, T.byId.size); if (!T.byId.has(row.id)) T.byId.set(row.id, row); }
    T.rows = [...T.byId.values()];
    T.cols = (spec.columns ?? kit.columnsOf(T.kind)).map((c) => column(T, c));
    if (!T.cols.length) throw new Error("athena.table: it needs `columns`");
    T.own = spec.order ? { c: T.cols.find((c) => c.key === spec.order[0]) ?? column(T, spec.order[0]), way: wayOf(spec.order[1] ?? "a-z") } : null;
    T.shape = [...T.cols.map((c) => c.key), !!spec.choose, !!spec.sums].join();
    return T;
  };
  const rowOf = (r, i) => ({ r, i, id: r.kind ? `${r.kind}:${r.key}` : String(r.key), raw: {}, cells: {} });
  const colOf = (T, key) => T.cols.find((c) => c.key === key);
  /** The words a column is narrowed to from the start, by its own kind of narrowing. */
  const narrowing = (T, c, v) => {
    if (v && typeof v === "object" && !Array.isArray(v)) return { is: "span", from: v.from, to: v.to };
    if (typeof v === "string" && formOf(T, c) === "has") return { is: "has", words: v };
    const some = T.rows[0] ?? { r: {}, raw: {}, cells: {} };
    return { is: "list", of: [v].flat().map((x) => (blank(x) ? "" : written(c, some, x))) };
  };

  // ---- which rows, and in which order -----------------------------------------------------------------------------------------
  const fits_ = { // `n`: narrowed to, `c`: the column, `row`
    list: (n, c, row) => cell(c, row).of.some((w) => n.of.includes(w)),
    has: (n, c, row) => (cell(c, row).plain ??= plain(cell(c, row).text)).includes(plain(n.words.trim())),
    span: (n, c, row) => { const v = cell(c, row).by, turned = n.from !== undefined && n.to !== undefined && n.from > n.to, [a, b] = turned ? [n.to, n.from] : [n.from, n.to]; return v !== undefined && (a === undefined || v >= a) && (b === undefined || v <= b); },
  };
  /** `but`: the column that is left out, to say how many each of its words would leave. */
  const matching = (st, T, but) => { const on = [...st.only].flatMap(([key, n]) => (key !== but && colOf(T, key) ? [[n, colOf(T, key)]] : [])); return on.length ? T.rows.filter((row) => on.every(([n, c]) => fits_[n.is](n, c, row))) : [...T.rows]; };
  const byKey = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  /** Its own order: the one it was told, then the record's key, or the order it was given its rows in. */
  const own = (T, a, b) => (T.own ? compare(T.own.c, T.own.way, a, b) || byKey(a, b) : a.i - b.i);
  const orderOf = (st, T) => { const c = st.sort && colOf(T, st.sort.key); return c ? (a, b) => compare(c, st.sort.way, a, b) || own(T, a, b) : (a, b) => own(T, a, b); };
  /** Puts the rows in their places: anew after a press on the table; after a change of a record each stays where it is, also one that
   *  matches no longer, so that nothing goes away under the hand. */
  const arrange = (st, anew) => {
    const T = st.now, order = orderOf(st, T), good = matching(st, T).sort(order);
    st.stays = new Set();
    if (anew || !st.list) st.list = good;
    else {
      const fresh = new Map(good.map((r) => [r.id, r])), out = [];
      const old = st.list.flatMap((was) => {
        const now = fresh.get(was.id); if (now) { fresh.delete(was.id); return [now]; }
        const there = T.byId.get(was.id) ?? (kit.rowAt(was.id) && kit.rowAt(was.id) !== st.seen.get(was.id) ? { ...rowOf(kit.record(was.id), was.i) } : null);
        if (there) st.stays.add(was.id);
        return there ? [there] : [];
      });
      const more = [...fresh.values()];
      for (const row of old) { while (more.length && order(more[0], row) < 0) out.push(more.shift()); out.push(row); }
      st.list = [...out, ...more];
    }
    for (const row of T.rows) st.seen.set(row.id, kit.rowAt(row.id));
    st.good = st.stays.size ? st.list.filter((r) => !st.stays.has(r.id)) : st.list;
  };

  // ---- how a column is narrowed --------------------------------------------------------------------------------------------------
  /** The different words in a column, each once: all of them, or as soon as there are more than `most`. */
  const different = (T, c, most = Infinity) => { const out = new Map(); for (const row of T.rows) { const { of, by, rank } = cell(c, row); for (const w of of) if (!out.has(w)) { out.set(w, { w, by, rank }); if (out.size > most) return out; } } return out; };
  const formOf = (T, c) => {
    if (isNumber(c) || c.type === "day") return "span";
    const n = different(T, c, FEW).size;
    return n <= FEW && (c.type === "choice" || c.type === "yes_no" || n <= T.rows.length / 2) ? "list" : "has";
  };
  const narrowable = (st, T, c) => c.narrows && !c.bare && (st.only.has(c.key) || (T.rows.length > 5 && different(T, c, 1).size > 1));
  /** What a column is narrowed to, as its heading says it. */
  const narrowedTo = (c, n) => {
    if (n.is === "has") return `“${short(n.words.trim())}”`;
    if (n.is === "list") { const all = n.of.map((w) => w || mark("empty")); return all.length > 2 ? mark("andMore", { what: short(all[0]), n: number(all.length - 1) }) : all.map(short).join(", "); }
    const say = (v) => (c.type === "day" ? shortDay(v) : number(v));
    return n.from !== undefined && n.to !== undefined ? mark("span", { from: say(n.from), to: say(n.to) }) : n.from !== undefined ? mark("onward", { from: say(n.from) }) : mark("atMost", { to: say(n.to) });
  };

  // ---- a press on the table ----------------------------------------------------------------------------------------------------------
  const countWords = (st) => { const n = st.good.length, all = st.now.rows.length, { from, to, pages } = pageOf(st); return !n ? mark("noMatch") : [pages > 1 && mark("rowsOf", { from: number(from + 1), to: number(Math.min(to, n)), n: number(n) }), st.only.size > 0 && mark("ofAll", { n: number(n), all: number(all) })].filter(Boolean).join(". "); };
  const paint = (st) => { draw(st.root, parts(st)); place(st); };
  /** It sorts, narrows or turns the page. `says`: what a person who hears the page is told before the count. */
  const go = (st, says = "", first = true) => { if (first) { st.page = 0; afresh(st); } arrange(st, true); paint(st); fit(st); st.said = [says, countWords(st)].filter(Boolean).join(". "); const line = st.root.querySelector(":scope > .a-said"); if (line) line.textContent = st.said; };
  const sortBy = (st, c) => {
    const T = st.now, s = st.sort, one = firstWay(T, c);
    if (T.own?.c.key === c.key) st.sort = s ? null : { key: c.key, way: -T.own.way }; // it is sorted by this one already
    else st.sort = s?.key !== c.key ? { key: c.key, way: one } : s.way === one ? { key: c.key, way: -one } : null;
    go(st, st.sort ? mark("sorted", { what: c.name, how: inWords(c, st.sort.way) }) : mark("ownOrder"));
  };
  const narrow = (st, c, n) => {
    if (n && (n.is === "list" ? n.of.length : n.is === "has" ? n.words.trim() : n.from !== undefined || n.to !== undefined)) st.only.set(c.key, n); else st.only.delete(c.key);
    go(st);
  };
  const focusOn = (st, sel) => st.root.querySelector(sel)?.focus({ preventScroll: true });
  const markOf = (key) => `[data-key="${CSS.escape(key)}"] > .a-mark`;
  const showAll = (st) => { st.only.clear(); st.open = ""; go(st); focusOn(st, ".a-by"); };
  const shut = (st, back) => { const key = st.open; if (!key) return; st.open = ""; st.asks = {}; paint(st); fit(st); if (back) focusOn(st, markOf(key)); };
  const unfold = (st, c) => {
    if (st.open === c.key) return shut(st, true);
    for (const other of kept.values()) if (other !== st && other.root?.isConnected) shut(other);
    st.open = c.key; st.asks = {}; st.tall = st.root.querySelector(".a-grid").offsetHeight; paint(st);
    focusOn(st, ".a-panel input");
  };
  // Whoever presses beside an open panel closes it; a row under that press is not opened. By keyboard it closes when it is left.
  const openAt = (e) => [...kept.values()].filter((st) => st.open && st.root.isConnected && !e.target?.closest?.(".a-h")?.contains(st.root.querySelector(".a-panel")));
  addEventListener("click", (e) => { for (const st of openAt(e)) { shut(st); if (e.target?.closest?.("tr[data-opens]") && !e.target.closest("button,a,label,input")) { e.preventDefault(); e.stopPropagation(); } } }, true);
  addEventListener("focusin", (e) => { if (document.documentElement.dataset.by === "keys") for (const st of openAt(e)) shut(st); });

  // ---- what stands there ----------------------------------------------------------------------------------------------------------------
  const whole = (st) => { const n = st.list.length, f = st.fit; return st.size === "fit" && !st.only.size && (n <= LEAST || (n <= MOST && (f ? n !== f.over && f.head + n * f.row + f.sums + (st.now.spec.choose ? FOOT : 0) <= f.room : n <= FEW))); };
  /** Which rows stand on the page. One with a long name in it may hold fewer (`cuts`): the next begins right after it, so none is
   *  left out or shown twice, and turning on always goes on. */
  const afresh = (st) => { st.cuts.clear(); st.tried.clear(); };
  const pageOf = (st) => {
    const n = st.list.length, size = whole(st) ? Math.max(n, 1) : st.size === "fit" ? st.fit?.n ?? FEW : st.size, starts = [0], on = (i) => (st.size === "fit" && size < n ? st.cuts.get(i) : 0) || size;
    for (let at = on(0); at < n; at += on(starts.length - 1)) starts.push(at);
    st.page = Math.min(st.page, starts.length - 1);
    return { size, pages: starts.length, from: starts[st.page], to: Math.min(n, starts[st.page + 1] ?? n), starts };
  };
  const given = (x) => (typeof x === "number" ? number(x) : x);
  const shows = (c, row) => given(c.show ? c.show(row.r) : cell(c, row).text);

  const panel = (st, c) => {
    const T = st.now, n = st.only.get(c.key), form = n?.is ?? formOf(T, c), id = `${st.dom}:${c.key}`;
    let inside;
    if (form === "list") {
      const on = new Set(n?.of ?? []), left = new Map(); for (const row of matching(st, T, c.key)) for (const w of cell(c, row).of) left.set(w, (left.get(w) ?? 0) + 1);
      const all = different(T, c); for (const w of on) if (!all.has(w)) all.set(w, { w, by: w, rank: -1 });
      const rank = (x) => (x.rank >= 0 ? x.rank : 1e9), every = [...all.values()].sort((a, b) => (a.w === "") - (b.w === "") || rank(a) - rank(b) || (typeof a.by === "number" && typeof b.by === "number" ? a.by - b.by : c.type === "month" ? (a.by < b.by ? -1 : 1) : words.compare(a.w, b.w)));
      inside = el("div", { class: "a-list" }, every.map(({ w }) => el("label", { "data-key": `w:${w}` },
        el("input", { type: "checkbox", id: `${id}:${w.replace(/\s+/g, "_")}`, checked: on.has(w), "aria-label": `${w || mark("empty")}, ${number(left.get(w) ?? 0)}`, onchange: (e) => { e.target.__was = e.target.checked; const of = new Set(st.only.get(c.key)?.of ?? []); of[e.target.checked ? "add" : "delete"](w); narrow(st, c, { is: "list", of: [...of] }); } }),
        el("span", w || mark("empty")), el("span", { class: "a-many", "aria-hidden": "true" }, number(left.get(w) ?? 0)))));
    } else if (form === "has") {
      inside = el("label", { class: "a-one" }, el("span", mark("contains")), el("input", { type: "text", id: `${id}:has`, autocomplete: "off", dir: "auto", value: n?.words ?? "",
        oninput: (e) => { e.target.__was = e.target.value; narrow(st, c, { is: "has", words: e.target.value }); }, onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); shut(st, true); } } }));
    } else {
      const give = (end, v) => { const now = st.only.get(c.key); st.asks = { ...st.asks, [end]: "" }; if (now?.[end] === v) return void paint(st); narrow(st, c, { is: "span", from: now?.from, to: now?.to, [end]: v }); };
      // given with Enter, or when the field is left; what cannot be read as a number is asked about and stays as it was typed
      const take = (end) => (e) => { const w = e.target.value; if (!w.trim()) { e.target.__was = w; return give(end, undefined); } const got = readNumber(w); if (got.value === undefined) { st.asks = { ...st.asks, [end]: got.ask }; paint(st); } else { e.target.__was = w; give(end, got.value); } };
      inside = el("div", { class: "a-span" }, [["from", "from"], ["to", "upTo"]].map(([end, name]) => el("label", { class: "a-one", "data-key": end }, el("span", { "aria-hidden": c.type === "day" || null }, mark(name)),
        c.type === "day" ? dayField({ id: `${id}:${end}`, label: `${c.name}: ${mark(name)}`, value: n?.[end] ?? "", onchange: (d) => give(end, d || undefined) })
          : el("input", { type: "text", inputmode: "decimal", id: `${id}:${end}`, autocomplete: "off", value: n?.[end] === undefined ? "" : number(n[end]), onchange: take(end), onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); take(end)(e); } } }),
        st.asks[end] && el("small", { role: "status" }, st.asks[end]))));
    }
    return el("div", { class: "a-panel", id: `${id}:panel`, role: "group", "aria-label": mark("narrow", { what: c.name }) }, inside);
  };
  /** The heading of a column: its name, which sorts, and the mark beside it, which narrows. */
  const heading = (st, c, folded) => {
    const T = st.now, s = st.sort ?? (T.own && { key: T.own.c.key, way: T.own.way }), way = s?.key === c.key ? s.way : 0, n = st.only.get(c.key), to = n && narrowedTo(c, n), open = st.open === c.key;
    // its name stays the same word whatever holds: a press right after another counts only on the same thing (bridge.js, `slip`)
    const word = el("span", to ? `${c.name}: ${to}` : c.name), arrow = way !== 0 && icon("a-arrow", way > 0 ? "M8 13V3M4 7l4-4 4 4" : "M8 3v10M4 9l4 4 4-4"); // over numbers it stands before the word, which ends where they end
    const name = c.bare ? el("span", { class: "a-by" }, c.name) : el("button", { type: "button", class: "a-by", "aria-label": c.name, "data-way": way || null, "aria-description": [way && inWords(c, way), to].filter(Boolean).join(", ") || null, onclick: () => sortBy(st, c) }, ...(isNumber(c) && !folded ? [arrow, word] : [word, arrow]));
    const narrows = narrowable(st, T, c) && el("button", { type: "button", class: "a-mark", "data-on": n ? true : null, "aria-label": mark("narrow", { what: c.name }), "aria-expanded": String(open), "aria-controls": open ? `${st.dom}:${c.key}:panel` : null, onclick: () => unfold(st, c) }, icon("", "M2.5 3.5h11L9.5 8.4v4.1l-3 1.2V8.4z", !!n));
    const cross = n && el("button", { type: "button", class: "a-cross", "aria-label": mark("widen", { what: c.name }), onclick: () => { if (st.open === c.key) st.open = ""; narrow(st, c, null); focusOn(st, markOf(c.key)); } }, icon("", "m4.5 4.5 7 7m0-7-7 7"));
    return el("div", { class: "a-h", "data-key": c.key, onkeydown: (e) => { if (e.key === "Escape" && st.open === c.key && !e.defaultPrevented) { e.preventDefault(); shut(st, true); } } }, ...(isNumber(c) && !folded ? [cross, narrows, name] : [name, narrows, cross]), open && panel(st, c));
  };
  const wayFor = (st, c) => { const s = st.sort ?? (st.now.own && { key: st.now.own.c.key, way: st.now.own.way }); return s?.key === c.key ? (s.way > 0 ? "ascending" : "descending") : null; };

  const parts = (st) => {
    const T = st.now, { spec } = T, f = st.fit, folded = f?.folded ?? [], cols = T.cols.filter((c) => !folded.includes(c.key)), under = T.cols.filter((c) => folded.includes(c.key));
    const { from, to, pages } = pageOf(st), n = st.good.length, seen = st.list.slice(from, to), chosen = spec.choose ? st.good.filter((r) => st.ticks.has(r.id)) : [], paged = pages > 1, wide = cols.length + (spec.choose ? 1 : 0);
    const cls = (c) => [isNumber(c) && "n", !c.show && (isNumber(c) || BY_SIGN.has(c.type)) && "a-tight"];
    const tick = (label, on, some, f_) => el("label", { class: "a-tick" }, el("input", { type: "checkbox", id: `${st.dom}:tick:${some}`, checked: on, "aria-label": label, title: some === "all" ? label : null, onchange: (e) => { e.target.__was = e.target.checked; f_(e.target.checked); paint(st); st.root.querySelector(":scope > .a-said").textContent = chosenWords(st); } }));
    const row = (r) => {
      const opens = spec.opens ? spec.opens(r.r) : kit.opens() && r.r.kind ? `record:${r.id}` : null, first = cols[0];
      const cells = cols.map((c, i) => el("td", { class: cls(c) }, el("div", { class: "a-cell" }, shows(c, r)), i === 0 && [
        under.length > 0 && el("div", { class: "a-under" }, under.map((u) => [u, given(shows(u, r))]).filter(([, x]) => !blank(x)).map(([u, x]) => el("span", { "data-key": u.key, class: cls(u)[1] || null }, u.name && el("small", u.name), " ", el("span", { class: "a-cell" }, x)))),
        st.stays.has(r.id) && [" ", el("small", { class: "a-left" }, mark("leftOver"))]]));
      return el("tr", { "data-record": r.r.kind ? r.id : null, "data-key": r.r.kind ? null : r.id, "data-opens": opens, tabindex: opens ? "0" : null, "aria-label": opens ? cells.map((x) => sq([...x.children].map((y) => y.textContent).join(" "))).filter(Boolean).join(", ") || r.id : null, "data-stays": st.stays.has(r.id) || null, "data-ticked": chosen.includes(r) || null },
        spec.choose && el("td", { class: "a-ticks" }, tick(mark("choose", { what: cell(first, r).text || r.id }), st.ticks.has(r.id), r.id, (on) => st.ticks[on ? "add" : "delete"](r.id))), cells);
    };
    const nothing = () => el("tr", { class: "a-none" }, el("td", { colspan: wide }, T.rows.length ? [el("span", mark("noMatch")), " ", el("button", { type: "button", onclick: () => showAll(st) }, mark("showAll"))] : el("span", T.why || T.zero || mark("noneYet"))));
    const table = el("table", { "aria-label": LISTS[T.list]?.label ?? KINDS[T.kind]?.plural ?? T.id },
      f?.widths && el("colgroup", spec.choose && el("col", { class: "a-ticks" }), cols.map((c) => el("col", { style: { width: f.widths[c.key] } }))),
      el("thead", el("tr", spec.choose && el("th", { class: "a-ticks" }, n > 0 && tick(mark("chooseAll", { n: number(n) }), chosen.length === n, "all", (on) => { for (const r of st.good) st.ticks[on ? "add" : "delete"](r.id); })),
        cols.map((c, i) => el("th", { scope: "col", class: cls(c), "aria-sort": wayFor(st, c) }, heading(st, c), i === 0 && under.length > 0 && el("div", { class: "a-under" }, under.map((u) => heading(st, u, true))))))),
      el("tbody", seen.length ? seen.map(row) : nothing()),
      spec.sums && n > 0 && sums(st, cols, under, cls));
    return [
      el("div", { class: "a-grid", style: { minHeight: st.open && st.tall ? `${st.tall}px` : paged && f?.high ? `${f.high}px` : null } }, table),
      (paged || st.only.size > 0 || chosen.length > 0 || st.size !== (spec.rows ?? "fit")) && el("div", { class: "a-end" },
        paged && el("span", { class: "a-count" }, mark("rowsOf", { from: number(from + 1), to: number(Math.min(to, n)), n: number(n) })),
        st.only.size > 0 && [el("span", { class: "a-count" }, mark("ofAll", { n: number(n), all: number(T.rows.length) })), n > 0 && el("button", { type: "button", class: "a-all", onclick: () => showAll(st) }, mark("showAll"))],
        chosen.length > 0 && el("div", { class: "a-chosen" }, el("span", chosenWords(st)), el("button", { type: "button", "data-quiet": true, onclick: () => { st.ticks.clear(); paint(st); st.root.querySelector(":scope > .a-said").textContent = ""; } }, mark("chooseNone")), el("div", { class: "a-yours" }, spec.choose(chosen.map((r) => r.r)))),
        paged && el("nav", { "aria-label": mark("pages") },
          el("button", { type: "button", "data-key": "back", "aria-label": mark("pageBack"), disabled: st.page === 0, onclick: () => turn(st, st.page - 1) }, icon("a-turn", "M10 3.5 5.5 8l4.5 4.5")),
          pages <= 7 && Array.from({ length: pages }, (_, i) => el("button", { type: "button", "data-key": `page${i}`, "aria-label": mark("pageN", { n: number(i + 1) }), "aria-current": i === st.page ? "page" : null, onclick: () => turn(st, i) }, number(i + 1))),
          el("button", { type: "button", "data-key": "on", "aria-label": mark("pageOn"), disabled: st.page === pages - 1, onclick: () => turn(st, st.page + 1) }, icon("a-turn", "M6 3.5 10.5 8 6 12.5"))),
        (paged || st.size !== (spec.rows ?? "fit")) && el("select", { id: `${st.dom}:rows`, "aria-label": mark("rowsAt"), value: String(st.size), onchange: (e) => { e.target.__was = e.target.value; const at = from; st.size = e.target.value === "fit" ? "fit" : +e.target.value; if (st.fit) st.fit.high = 0; afresh(st); st.page = Math.floor(at / pageOf(st).size); go(st, "", false); } },
          el("option", { value: "fit" }, mark("whatFits")), [...new Set([...SIZES, ...(spec.rows ? [spec.rows] : [])])].sort((a, b) => a - b).map((x) => el("option", { value: String(x) }, number(x))))),
      el("p", { class: "a-said", role: "status", "data-sr": true }, st.said),
    ];
  };
  const turn = (st, to) => { const { pages } = pageOf(st); st.page = Math.max(0, Math.min(pages - 1, to)); go(st, "", false); };
  const chosenWords = (st) => { const { from, to } = pageOf(st), here = new Set(st.list.slice(from, to).map((r) => r.id)), all = st.good.filter((r) => st.ticks.has(r.id)), other = all.filter((r) => !here.has(r.id)).length; return other ? mark("chosenElse", { n: number(all.length), other: number(other) }) : mark("chosen", { n: number(all.length) }); };
  /** What a column comes to over all that match; what Athena only drafted in it is marked, as it is in a figure. */
  const sumOf = (st, c, rows) => {
    const some = rows.filter((r) => typeof cell(c, r).by === "number"), v = some.reduce((s, r) => s + cell(c, r).by, 0), drafts = some.filter((r) => r.r.assumed?.includes(c.key)).length;
    return some.length ? el("span", { class: "a-sum", "data-assumed": drafts > 0 || null, title: drafts ? mark("rests", { n: drafts }) : null }, written(c, some[0], Math.round(v * 1e6) / 1e6)) : null;
  };
  const sumsOf = (T, c) => !!T.spec.sums?.[c.key];
  const sumWords = (st) => mark(st.only.size ? "sumOf" : "sumAll", { n: number(st.good.length) });
  const sums = (st, cols, under, cls) => { const T = st.now, first = cols[0]; return el("tfoot", el("tr", T.spec.choose && el("td"), cols.map((c) => el("td", { class: cls(c) }, c === first && el("small", sumWords(st)), c === first && sumsOf(T, c) && " ", sumsOf(T, c) && sumOf(st, c, st.good), c === first && under.some((u) => sumsOf(T, u)) && el("div", { class: "a-under" }, under.filter((u) => sumsOf(T, u)).map((u) => el("span", el("small", u.name), " ", sumOf(st, u, st.good)))))))); };

  // ---- the room it has -----------------------------------------------------------------------------------------------------------------------
  /** From its upper edge to the end of the view, when nothing is scrolled. */
  const roomOf = (root) => {
    const small = kit.small(), view = small ? null : root.closest(".p-main,.a-view"); let up = 0, pad = 0;
    for (let p = root.parentElement; p; p = p.parentElement) { up += p.scrollTop; if (view) pad += parseFloat(getComputedStyle(p).paddingBottom) || 0; if (p === view) break; }
    return Math.floor((view ? Math.min(innerHeight, view.getBoundingClientRect().bottom) : innerHeight) - pad - root.getBoundingClientRect().top - up);
  };
  const look = (st) => {
    const table = st.root.querySelector(".a-grid > table"), body = table.tBodies[0].getBoundingClientRect(), rows = [...table.tBodies[0].rows].map((r) => r.getBoundingClientRect());
    return { table, wide: table.offsetWidth, high: table.offsetHeight, head: body.top - table.getBoundingClientRect().top, body: body.height, sums: table.tFoot?.offsetHeight ?? 0, rows: rows.map((r) => r.bottom - body.top) };
  };
  /** Fits it to its place: columns that have no room go under the first, and as many rows stand on a page as the window holds. */
  const fit = (st, root = st.root) => {
    if (!root?.isConnected || !root.clientWidth) return;
    st.root = root;
    const T = st.now, w = root.clientWidth, room = roomOf(root), was = st.fit, spare = T.spec.choose ? FOOT : 0;
    // a scrollbar that comes and goes is no other window
    const same = was && Math.abs(was.w - w) <= 20 && was.shape === T.shape, anew = !same || Math.abs(was.room - room) > 1;
    if (anew) st.fit = { w, room, shape: T.shape, folded: same ? was.folded : first(T, w), widths: same ? was.widths : null, close: !!was?.close, rest: same ? was.rest : first(T, w), n: was?.n ?? FEW, row: same ? was.row : 0, head: was?.head ?? 0, sums: was?.sums ?? 0, high: 0 };
    const f = st.fit;
    // a heading that says what it is narrowed to is longer; what had to go for it comes back when it is widened
    if (same && !st.only.size && f.folded.length > f.rest.length) { f.folded = f.rest; f.widths = null; paint(st); }
    if (!same) paint(st);
    let m = look(st);
    // none is asked to be read in three letters a line: what does not fit goes, the last first, and what is to stay goes last
    const foldable = () => { const left = T.cols.slice(1).filter((c) => !f.folded.includes(c.key)); return left.findLast((c) => !c.keep) ?? left.at(-1); };
    if (m.wide > w + 1 && foldable()) {
      f.widths = null; const need = [...m.table.tHead.rows[0].cells].map((c) => c.offsetWidth), at = (key) => T.cols.filter((c) => !gone.includes(c.key)).findIndex((c) => c.key === key) + (T.spec.choose ? 1 : 0), gone = [...f.folded];
      for (let left = m.wide, c = foldable(); left > w + 1 && c; c = foldable()) { left -= need[at(c.key)] ?? 0; f.folded = [...f.folded, c.key]; }
      paint(st); m = look(st);
      for (let c = foldable(); m.wide > w + 1 && c; c = foldable()) { f.folded = [...f.folded, c.key]; paint(st); m = look(st); }
    }
    if (!st.only.size) f.rest = f.folded;
    if (!st.list.length) return;
    // the columns keep their places from page to page
    if (!f.widths && !st.only.size) { const cells = [...m.table.tHead.rows[0].cells].slice(T.spec.choose ? 1 : 0), sum = cells.reduce((s, c) => s + c.offsetWidth, 0); f.widths = Object.fromEntries(T.cols.filter((c) => !f.folded.includes(c.key)).map((c, i) => [c.key, `${((cells[i].offsetWidth / sum) * 100).toFixed(2)}%`])); paint(st); m = look(st); }
    const free = () => room - m.head - m.sums - FOOT;
    if (anew || !f.row) {
      f.over = 0;
      // where not even the fewest rows have room they stand closer
      for (const close of [false, true]) { f.close = close; root.toggleAttribute("data-close", close); m = look(st); f.row = m.body / m.rows.length; f.head = m.head; f.sums = m.sums; if (kit.small() || free() >= m.rows[Math.min(LEAST, m.rows.length) - 1]) break; }
      const highs = m.rows.map((b, i) => b - (m.rows[i - 1] ?? 0)); f.varied = Math.max(...highs) - Math.min(...highs) > 3;
      const before = pageOf(st), n = Math.max(LEAST, Math.min(MOST, Math.floor(free() / f.row))), first = before.from;
      f.n = n;
      if (pageOf(st).size !== before.size) { afresh(st); st.page = Math.floor(first / pageOf(st).size); paint(st); m = look(st); }
    }
    for (let i = 0; i < 6 && st.size === "fit"; i++) {
      if (whole(st)) { if (st.list.length <= LEAST || m.head + m.body + m.sums + spare <= room + 1) break; f.over = st.list.length; }
      else {
        // rows that are all alike fill a page as high as any other; where they differ each page takes as many as really stand in it
        const most = f.varied ? free() + 1 : f.n * f.row + 1, some = pageOf(st);
        // where the window holds the fewest at all, a page with a long name in it holds less rather than go past it
        const least = free() >= LEAST * f.row ? 1 : LEAST;
        if (f.varied && least === 1 && !st.tried.has(st.page)) {
          st.tried.add(st.page); st.cuts.set(st.page, Math.min(MOST, f.n + LEAST)); if (some.to < st.list.length) { paint(st); m = look(st); }
          st.cuts.set(st.page, Math.max(1, m.rows.filter((b) => b <= most).length)); paint(st); m = look(st); f.high = m.rows.length < MOST ? room - FOOT : m.high;
        }
        if (m.body <= most || m.rows.length <= least || st.root.querySelector("tr[data-stays]")) break;
        st.cuts.set(st.page, Math.max(least, m.rows.filter((b) => b <= most).length));
      }
      paint(st); m = look(st);
    }
    // the foot stays where it is on a last page that is short
    const { size, pages } = pageOf(st);
    if (pages > 1 && m.rows.length === size && !st.stays.size && m.high > f.high) f.high = m.high;
    if (pages > 1 && f.high && !st.open) st.root.querySelector(".a-grid").style.minHeight = `${f.high}px`;
  };
  /** An open panel stays within the window, and a long list in it is scrolled there. */
  const place = (st) => {
    const box = st.open && st.root.isConnected && st.root.querySelector(".a-panel"); if (!box) return;
    const r = box.getBoundingClientRect(), list = box.querySelector(".a-list");
    if (r.right > innerWidth - 8 || r.left < 8) box.dataset.end = "";
    if (list) list.style.maxHeight = `${Math.max(170, innerHeight - list.getBoundingClientRect().top - 24)}px`;
  };
  /** Where it is as narrow as a phone, only what is to stay has a column of its own from the start. */
  const first = (T, w) => (w < 560 && T.cols.slice(1).some((c) => c.keep) ? T.cols.slice(1).filter((c) => !c.keep).map((c) => c.key) : []);
  const sizes = new ResizeObserver((all) => { for (const { target } of all) fit(target.__table, target); });
  const fits = (box) => { for (const t of box.querySelectorAll(".a-table")) if (t.__table) fit(t.__table, t); };
  addEventListener("resize", () => fits(document));

  // ---- on paper ---------------------------------------------------------------------------------------------------------------------------------
  /** All that match, in the order that holds, and in words what it is narrowed to; nothing to press. */
  const onPaper = (st, T) => {
    const rows = matching(st, T).sort(orderOf(st, T)), end = (c) => (isNumber(c) ? { textAlign: "end", fontVariantNumeric: "tabular-nums" } : {}), on = [...st.only].filter(([key]) => colOf(T, key));
    return el("div", on.length > 0 && el("p", { style: { margin: "0 0 12px", color: "var(--ink-2)" } }, `${on.map(([key, n]) => `${colOf(T, key).name}: ${narrowedTo(colOf(T, key), n)}`).join("; ")}. ${mark("ofAll", { n: number(rows.length), all: number(T.rows.length) })}`),
      el("table", el("thead", el("tr", T.cols.filter((c) => !c.bare).map((c) => el("th", { style: end(c) }, c.name)))), el("tbody", rows.map((r) => el("tr", T.cols.filter((c) => !c.bare).map((c) => el("td", { style: end(c) }, shows(c, r)))))),
        T.spec.sums && rows.length > 0 && el("tfoot", el("tr", T.cols.filter((c) => !c.bare).map((c, i) => el("td", { style: { ...end(c), fontWeight: 600 } }, i === 0 && !sumsOf(T, c) && mark(on.length ? "sumOf" : "sumAll", { n: number(rows.length) }), sumsOf(T, c) && sumOf(st, c, rows)))))));
  };

  const table = (id, rows, spec = {}) => {
    if (typeof id !== "string" || !id) throw new Error("athena.table: it needs a name of its own on this page first");
    const T = read(id, rows, spec ?? {});
    let st = kept.get(id);
    if (!st) {
      st = { id, dom: `a-table-${id.replace(/\s+/g, "-")}`, sort: null, only: new Map(), page: 0, size: T.spec.rows ?? "fit", cuts: new Map(), tried: new Set(), ticks: new Set(), open: "", asks: {}, seen: new Map(), said: "", list: null, fit: null };
      for (const [key, v] of Object.entries(T.spec.only ?? {})) { const c = colOf(T, key); if (!c) throw new Error(`athena.table: it is narrowed by "${key}", which is no column of it`); st.only.set(key, narrowing(T, c, v)); }
      kept.set(id, st);
    }
    if (kit.onPaper()) return onPaper(st, T);
    // The same rows again, or others because a record changed: each stays in its place. Others though nothing changed: hers to say.
    const version = kit.version(), told = T.rows.map((r) => r.id).join("\n"), anew = st.version === version && st.told !== told;
    Object.assign(st, { now: T, version, told, said: "" });
    if (st.sort && !colOf(T, st.sort.key)) st.sort = null;
    for (const key of [...st.only.keys()]) if (!colOf(T, key)) st.only.delete(key);
    if (st.open && !colOf(T, st.open)) st.open = "";
    arrange(st, anew);
    const root = el("div", { class: "a-table", id: st.dom, "data-list": T.list || null, "data-close": st.fit?.close || null });
    root.__table = st; st.root = root;
    root.append(...parts(st)); sizes.observe(root);
    return root;
  };
  /** The page drew this one again in its place (`athena.draw`): it stays, and what is new in it is put right. */
  const again = (a) => { a.__table.root = a; paint(a.__table); fit(a.__table); };
  return Object.freeze({ table, fits, again });
};
