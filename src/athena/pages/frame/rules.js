// The rules of a page of her own: what its figures, lists and rhythms are on a day. The one place where the
// bridge in the page and the daemon meet: the frame loads this file beside the page, and `own/figures.py` gives
// the same answers in Python. It reads no clock, touches nothing and keeps nothing: the same input, the same answer.
//
// A plain script: it sets `globalThis.athenaRules`. The types, in the words of `contracts/own.py`:
//
//   Own      an `OwnSet`: {kinds, values, figures, lists, ...}
//   Day      "2027-01-15"
//   Rec      a record with its fields beside its key, made of a `PageRecord` by `ofRow`:
//            {kind, key, ...its own fields, assumed?: true, asked?: Day, source: {from, day: Day, turn?: number},
//             was?: [{day: Day, turn?: number, fields: {...as they stood from that day on}}]}
//            `source.hers`: the fields that are still Athena's alone; a day in one is an idea and is never missed.
//            `source.day` and `source.turn` are those of its LAST change (`PageRecord.changed`, `.turn`): which came
//            later on one day is what a told total counts by. What is told once for the whole project is a record of
//            the kind "value": {kind: "value", key: "rate", value: 20}.
//   Field    an `OwnField` of the type "rhythm"
//
//   figures(own: Own, records: Rec[], today: Day)
//     -> Map<id, {id, key, each: string|null, of: string|null, value?, told?, day?, since?, missing: number,
//                 assumed: number, records: string[], parts?: number[], why?: string, error?: string}>
//        `id` is the key, or "key:record" where the rule makes one for each record of the kind `each`; `error` says
//        that the rule itself cannot be read, which no kept set may have; `parts` is what each of `records` brings
//   shown(own: Own, records: Rec[], today: Day, key: string, day?: Day)
//     -> Rec[] in the order of the list; of a list of days Day[]. `day`: for a list that is asked for one day
//   unsure(own, records, today, key, day?) -> why a list is empty because something is not told yet, or undefined
//   days(field: Field, record: Rec, from: Day, to: Day, today: Day) -> Day[] the rhythm falls on, both ends too
//   next(field: Field, record: Rec, today: Day) -> Day|undefined, the one due next, or was due when it was missed
//   passed(own: Own, records: Rec[], today: Day)
//     -> string[], "kind:key" of each record whose day is behind it and that nobody was asked about yet
//   stands(field: Field, record: Rec, today: Day)
//     -> {state: "open"|"away"|"done"|"over"|"late"|"today"|"moved"|"coming", day?, since?, missed?, instead?, on?, idea?}
//   ofRow(row: PageRecord) -> Rec
//   idea(record: Rec, field: string) -> whether the day in it is only one that Athena had in mind
//   losses(own: Own, records: Rec[]) -> [{of: "kind:key", field, says}], what a record holds that its kind does not allow
//   worded(states: OwnStates|undefined, value) -> {words: string, n?}|undefined, the sentence for what a figure is now
//   beat(rhythm: string) -> {days}|{months}|{on: Set}|{once}|null, what a rhythm says
(function (g) {
  /** A rule that cannot be read, in words of ours; whatever else goes wrong in one is told as `UNREAD`. */
  const wrong = (words) => { throw Object.assign(new Error(words), { ours: true }); }, UNREAD = "it cannot be read";
  /** A condition leans on something nobody has told: what it picks is not known, and never "none". */
  const untold = (why) => { throw { untold: why }; };
  const told_ = (e) => (e && e.ours ? e.message : UNREAD);
  const DAY = /^[1-9]\d{3}-\d{2}-\d{2}$/, noted = (f) => { const m = new Map(); return (x) => { let y = m.get(x); if (y === undefined) { if (m.size > 2e4) m.clear(); m.set(x, (y = f(x))); } return y; }; };
  // the same few thousand days and rhythms are read again and again, and a date is slow to make
  const placed = noted((s) => (DAY.test(s) ? Date.parse(s + "T00:00:00Z") / 864e5 : NaN)), day0 = (d) => placed(String(d).slice(0, 10));
  const empty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
  const OPS = ["plus", "minus", "times", "divide"], OF = ["is", "is_not", "filled", "before", "after", "within_days", "falls_on", "on", "over", "under"];
  const iso = noted((n) => new Date(n * 864e5).toISOString().slice(0, 10)), WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], weekday = (n) => WEEK[(((n + 4) % 7) + 7) % 7];
  /** A day there is: not the 30th of February, and not the year 202, which is a slip of the hand. */
  const isDay = (v) => typeof v === "string" && DAY.test(v) && !Number.isNaN(day0(v)) && iso(day0(v)) === v;
  /** What a day comes to when it is moved; undefined when that is no day any more ("in 900000 weeks"). */
  const moved_ = (f) => { try { const d = f(); return isDay(d) ? d : undefined; } catch { return undefined; } };
  /** "every day", "mon thu", "every 14 days", "every 2 weeks", "every month", "every 3 months", "once": what a rhythm says, or null. */
  const beat = (v) => beats(String(v ?? "").trim().toLowerCase());
  const beats = noted((w) => {
    let m;
    if (w === "once") return { once: true };
    if (w === "every day" || w === "daily") return { days: 1 };
    if ((m = w.match(/^every (?:(\d+) )?(day|week|month|year)s?$/))) { const n = Number(m[1] || 1); return n > 0 && n * { day: 1, week: 7, month: 30, year: 365 }[m[2]] <= 36500 ? (m[2] === "day" ? { days: n } : m[2] === "week" ? { days: 7 * n } : { months: (m[2] === "year" ? 12 : 1) * n }) : null; }
    const l = w.split(/[\s,]+/).filter(Boolean).map((x) => x.slice(0, 3)); return l.length && l.every((x) => WEEK.includes(x)) ? { on: new Set(l) } : null;
  });
  /** The day a record was first told. */
  const told0 = (r) => (r.was && r.was.length && r.was[0].day) || (r.source && r.source.day) || undefined;
  /** What a rhythm and the fields beside it say. A day set by hand with no rhythm at all is a thing for that one day. */
  function parts(f, r) {
    const get = (k) => (f[k] && !empty(r[f[k]]) ? r[f[k]] : undefined), fixed = get("next"), paused = get("paused");
    return { b: beat(r[f.key]) || (empty(r[f.key]) && fixed ? { once: true } : null), last: get("last"), until: get("until"), begins: get("last") ? undefined : get("begins"), fixed, paused: paused === true || paused === "yes" };
  }
  /** The day somebody wrote down what stands in the field now. */
  function setOn(r, f) { let day = String((r.source || {}).day || "").slice(0, 10); for (const w of [...(r.was || [])].reverse()) { if (!alike(w.fields[f], r[f])) break; day = String(w.day).slice(0, 10); } return day; }
  const alike = (a, b) => (a ?? null) === (b ?? null) || (typeof a === "object" && JSON.stringify(a) === JSON.stringify(b));
  /** The fields of a `PageRecord` that are still Athena's alone. A field she guessed is the person's from when they did something in that row while it stood there: who ticks one thing of it has seen the rest. */
  function drafted(row) {
    if (!row.guessed || !row.guessed.length) return [];
    const now = row.fields, sources = row.sources || {}, theirs = Object.keys(now).filter((g) => (sources[g] || row.source).origin === "person");
    return row.guessed.filter((f) => f in now && !(row.was || []).some((w) => alike(w.fields[f], now[f]) && theirs.some((g) => !alike(w.fields[g], now[g]))));
  }
  const BESIDES = ["kind", "key", "assumed", "asked", "source", "was"], hers_ = (r) => (r.source && r.source.hers) || [];
  /** Whether the day in that field is only an idea of hers: it was set for a day to come and nothing in the row was said or done since. Such a day passes, and nothing was missed. What she wrote down of a day that was behind her already happened on it. */
  function idea(r, f) {
    const v = r[f]; if (!hers_(r).includes(f) || !isDay(v)) return false;
    const by = setOn(r, f); if (by > v) return false;
    return !Object.keys(r).some((g) => { if (BESIDES.includes(g) || g === f) return false; const on = setOn(r, g), x = r[g]; return by < on && (x === true || x === "yes" || (isDay(x) && x <= on)); });
  }
  /** The regular day a day set by hand takes the place of: the one that was next when it was set. */
  function swapped(f, r) {
    const { b, fixed } = parts(f, r); if (!b || !fixed || b.once) return undefined;
    const before = f.last ? [r, ...(r.was || []).map((w) => w.fields)].map((x) => x[f.last]).filter((d) => !empty(d) && d < fixed).sort().pop() : undefined, told = r.source && r.source.day;
    if (b.on) { let d = before ? day0(before) + 1 : day0(told && told < fixed ? told : fixed); for (let n = 0; n < 7; n++, d++) if (b.on.has(weekday(d))) return iso(d) === fixed ? undefined : iso(d); return undefined; }
    const d = before && (b.days ? iso(day0(before) + b.days) : later(before, b.months)); return d && d !== fixed ? d : undefined;
  }
  /** How it stands today, in parts, for every place that says so.
   *  open: nobody knows yet when; with `idea`, the day that Athena had in mind and that went by. away. done: `on` that day, and no other is to come. over: its last `day` is behind it. late: due `since` and nothing noted, so many times by now (`missed`): they may have done it and not written it down.
   *  today, moved or coming: on `day`; `instead` of its regular one when it was set by hand, this once. `on` stands beside them when it was done today. */
  function stands(f, r, today) {
    const { b, last, until, fixed, paused } = parts(f, r);
    if (paused) return { state: "away" };
    if (!b) return { state: "open" };
    const d = next(f, r, today), on = last === today ? { on: today } : {};
    if (!d) return last && (b.once || (until && until <= last)) ? { state: "done", on: last } : until && until < today ? { state: "over", day: until } : { state: "open", ...on };
    if (d < today && b.once && idea(r, f.next)) return { state: "open", idea: d };
    if (d < today) {
      let missed = 0; const to = day0(today);
      if (b.once) missed = 1; else if (b.on) { for (let x = day0(d); x < to; x++) if (x === day0(d) || b.on.has(weekday(x))) missed++; } else if (b.days) missed = Math.floor((to - 1 - day0(d)) / b.days) + 1; else for (let n = 0, x = d; x < today; x = later(d, ++n * b.months)) missed++;
      return { state: "late", since: d, missed };
    }
    const instead = d === fixed ? swapped(f, r) : undefined;
    return { state: d === today ? "today" : instead ? "moved" : "coming", day: d, ...(instead ? { instead } : {}), ...on };
  }
  const later = (d, months) => { const [y, m, day] = d.split("-").map(Number), t = m - 1 + months, last = new Date(Date.UTC(y, t + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, t, Math.min(day, last))).toISOString().slice(0, 10); };
  /** The days a rhythm falls on, from the first that is not done. Its field says where the last day done, a day fixed by hand, the last day of all and a break stand:
   *  { type: "rhythm", last: "seen", next: "next", until: "last_day", begins: "first", paused: "away" }. What is missed counts until it is done. */
  function* falls(f, r, today) {
    const { b, last, until, begins, fixed, paused } = parts(f, r); if (!b || paused) return;
    const end = until ? day0(until) : Infinity;
    // where nothing can be ticked, a day set by hand is over when it is past; so is a turn of a rhythm she only drafted, and the next one is there on its day
    const hers = hers_(r).includes(f.key) || !!(begins && hers_(r).includes(f.begins));
    let first = fixed && !(last && fixed <= last) && (b.once || fixed >= today || (f.last && !idea(r, f.next))) ? fixed : undefined;
    if (b.once) { if (fixed && !last && day0(fixed) <= end) yield fixed; return; } // done early is done
    // Never noted, where it could be: it counts from the day after it was told, and on the day itself from that day. What was never told to begin is not late.
    const told = f.last && !last ? told0(r) : undefined, open = told && told < today ? iso(day0(told) + 1) : today, start = begins && begins > open && (b.on || b.days === 1) ? begins : open;
    const from_ = (turn, day) => { const at = turn; for (let n = 1; turn < day; n++) turn = b.days ? iso(day0(at) + n * b.days) : later(at, n * b.months); return turn; };
    if (b.on) { const skip = swapped(f, r); let d = first ? day0(first) : last ? day0(last) + 1 : day0(start); if (first) { if (d <= end && !(hers && first < today)) yield iso(d); d++; } if (hers) d = Math.max(d, day0(today)); for (let n = 0; n < 4000 && d <= end; n++, d++) if (b.on.has(weekday(d)) && iso(d) !== skip) yield iso(d); return; }
    if (!first) first = last ? (b.days ? iso(day0(last) + b.days) : later(last, b.months)) : b.days === 1 ? start : begins ? from_(begins, start) : undefined;
    if (!first) return;
    if (hers && first < today) first = from_(first, today);
    if (day0(first) > end) return;
    yield first;
    // what was missed is done today at the earliest, and the next one counts from there
    const from = first < today ? today : first;
    for (let n = 1; n < 4000; n++) { const d = b.days ? iso(day0(from) + n * b.days) : later(from, n * b.months); if (day0(d) > end) return; yield d; }
  }
  /** What falls between two days. What was missed before today stands on today, once; but what comes on days of the week and was never once noted is ticked by nobody, and stands on its own days only. */
  function days(f, r, from, to, today) { const out = new Set(), p = parts(f, r), unticked = p.b && p.b.on && !p.last && (!p.fixed || p.b.on.has(weekday(day0(p.fixed)))); /* set by hand on one of its own days: it begins there; on another: a move, and it stands */ for (const d of falls(f, r, today)) { if (unticked && d < today) continue; const on = d < today ? today : d; if (on > to) break; if (on >= from) out.add(on); } return [...out]; }
  function next(f, r, today) { for (const d of falls(f, r, today)) return d; return undefined; }
  function figures(stand, records, today) { return worked(stand, records, today).all(); }
  function shown(stand, records, today, key, day) { try { return worked(stand, records, today, day).list(key); } catch (e) { if (e && e.untold) return []; throw e; } }
  function unsure(stand, records, today, key, day) { try { worked(stand, records, today, day).list(key); } catch (e) { if (e && e.untold) return e.untold; } return undefined; }
  function worked(stand, records, today, day) {
    const kinds = {}, fields = {}; for (const k of stand.kinds || []) { kinds[k.key] = k; const by = (fields[k.key] = Object.create(null)); for (const f of k.fields) by[f.key] ??= f; }
    const sorted = new Map(); for (const r of records) { const l = sorted.get(r.kind); if (l) l.push(r); else sorted.set(r.kind, [r]); }
    const of = (kind) => sorted.get(kind) || [];
    /** The first record that has this key, or this name: people link by the name too. */
    const found = {}, find = (kind, by, x) => { const id = kind + " " + by; if (!found[id]) { const m = (found[id] = new Map()); for (const r of kind === undefined ? records : of(kind)) if (!m.has(r[by])) m.set(r[by], r); } return found[id].get(x); };
    const field = (kind, f) => kinds[kind] && fields[kind][f];
    const read = new Map(), need = (kind, path) => { const id = `${kind} ${path}`; let p = read.get(id); if (p === undefined) read.set(id, (p = needed(kind, path))); return p; };
    /** The steps of a path: the same few are walked for thousands of records. */
    const cut = new Map(), steps = (path) => { let p = cut.get(path); if (!p) cut.set(path, (p = path.split("."))); return p; };
    const needed = (kind, path) => { let k = kind, parts = String(path).split("."); if (parts.length > 1 && parts[0] === kind && !field(kind, kind)) { parts = parts.slice(1); path = parts.join("."); } // "purchase.bike" of a purchase is its bike
      parts.forEach((p, i) => { if (p === "key") return; const f = field(k, p); if (!f) wrong(kinds[k] ? `"${k}" has no field "${p}"` : `no kind "${k}"`); if (i < parts.length - 1) { if (!f.kind) wrong(`"${k}.${p}" is no link`); k = f.kind; } }); return path; };
    /** Every record a link field points to: none, one, or several. */
    const targets = (r, f) => { const to = field(r.kind, f), v = r[f]; if (empty(v)) return []; const kind = to && to.kind ? to.kind : undefined, title = (kinds[kind] || {}).title; return [].concat(v).map((one) => find(kind, "key", String(one)) || (kind && title && find(kind, title, one))).filter(Boolean); };
    const at = (r, path) => { const parts = steps(path); let x = r; for (let i = 0; i < parts.length - 1; i++) { x = targets(x, parts[i])[0]; if (!x) return undefined; } const last = parts[parts.length - 1]; if (last === "key") return x.key; const f = field(x.kind, last); return f && f.type === "rhythm" ? next(f, x, today) : x[last]; };
    /** The paths a condition or an order names: one, or several of one type, of which the first that holds something counts. */
    const typed = (kind, path) => { const parts = path.split("."), last = parts.pop(), k = parts.reduce((a, p) => (field(a, p) || {}).kind, kind); return last === "key" ? "key" : (field(k, last) || {}).type; };
    const said = new Map(), ways = (kind, by) => {
      if (!Array.isArray(by)) return [need(kind, by)];
      const id = kind + " " + JSON.stringify(by), held = said.get(id); if (held) return held;
      if (by.length < 2 || !by.every((p) => typeof p === "string" && p)) wrong("the first filled of several fields names two or more");
      const all = by.map((p) => need(kind, p)), types = new Set(all.map((p) => typed(kind, p)));
      if (types.size > 1 || types.has("rhythm") || types.has("key")) wrong(`"${by}" are not fields of one type, or they come again`);
      said.set(id, all); return all;
    };
    const first = (r, paths) => { let v; for (const p of paths) if (!empty((v = at(r, p)))) return v; return paths.length > 1 ? undefined : v; };
    /** `{field}`: the day in another field of the same record. */
    const beside = (v) => !!v && typeof v === "object" && !!v.field;
    /** A number, or the one told as a value of the project; undefined while nobody has told it. */
    const limit = (x) => { if (typeof x === "number") return x; const v = at1("value", x.value); return empty(v) ? undefined : +v; };
    /** The field at the end of a path and the record it stands in. */
    const ends = (r, path) => { const parts = steps(path); let x = r; for (let i = 0; i < parts.length - 1; i++) { x = targets(x, parts[i])[0]; if (!x) return null; } return { x, f: field(x.kind, parts[parts.length - 1]) }; };
    const lettered = (a) => { const c = a.charCodeAt(0) | 32; return c > 96 && c < 123; }; // no number begins with a letter
    const same = (a, b) => (typeof a === "string" && typeof b === "string" && (a === b || lettered(a)) ? a === b : Array.isArray(a) ? a.some((x) => same(x, b)) : typeof b === "boolean" ? (typeof a === "string" ? (a === "yes") === b : !!a === b) : String(a ?? "") === String(b ?? "") || (!empty(a) && !empty(b) && Number.isFinite(+a) && +a === +b));
    const when = (v) => { if (v === "today") return today; if (v === "day") return day || today; if (v === "tomorrow") return iso(day0(today) + 1); if (v && typeof v === "object" && v.value) return at1("value", v.value); if (v && typeof v === "object" && v.figure) { const f = named(v.figure, []); if (f.each) wrong(`"${v.figure}" is not one day`); return f.values.get("").v; } return v; };
    const at1 = (kind, key) => { const x = find(kind, "key", key); return x && x.value; };
    const ahead = (w) => !!w && ("after" in w || "falls_on" in w || (typeof w.within_days === "number" && w.within_days > 0));
    /** `beside_`: another condition that looks ahead is enough as well, so this one does not say that a day was missed. */
    const holds = (r, w, beside_) => {
      if (w.any) { const some = w.any.some(ahead); return w.any.some((x) => holds(r, x, some)); }
      const paths = ways(r.kind, w.field), path = paths[0], v = first(r, paths);
      if ("falls_on" in w) { const e = ends(r, path), d = when(w.falls_on); return !!e && !empty(d) && days(e.f, e.x, d, d, today).length > 0; }
      if ("on" in w) { // on a day of a signed list of days: wood to carry on a day when nobody comes
        const l = list(w.on), e = ends(r, path); if (!l.length) return false;
        return e && e.f && e.f.type === "rhythm" ? days(e.f, e.x, l[0], l[l.length - 1], today).some((d) => l.includes(d)) : !empty(v) && l.includes(String(v).slice(0, 10));
      }
      if ("is" in w) return Array.isArray(w.is) ? w.is.some((x) => same(v, x)) : same(v, w.is);
      if ("is_not" in w) return Array.isArray(w.is_not) ? !w.is_not.some((x) => same(v, x)) : !same(v, w.is_not);
      if ("filled" in w) return !empty(v) === w.filled;
      if (!beside_ && !beside(w.before) && (w.before === "today" || (w.before === "day" && (day || today) === today))) { // what is behind today was missed or is over: neither is true of a day that is only her idea
        const p = paths.find((q) => !empty(at(r, q))), e = p && ends(r, p); if (e && idea(e.x, e.f && e.f.type === "rhythm" ? e.f.next : steps(p)[steps(p).length - 1])) return false;
      }
      if ("before" in w) { const b = beside(w.before) ? first(r, ways(r.kind, w.before.field)) : when(w.before); return !empty(v) && !empty(b) && String(v) < String(b); }
      if ("after" in w) { const b = beside(w.after) ? first(r, ways(r.kind, w.after.field)) : when(w.after); return !empty(v) && !empty(b) && String(v) > String(b); }
      if ("within_days" in w) { if (empty(v)) return false; const e = ends(r, path); if (e && e.f && e.f.type === "rhythm") return w.within_days > 0 && days(e.f, e.x, today, iso(day0(today) + w.within_days - 1), today).length > 0; const d = day0(v) - day0(today); return w.within_days >= 0 ? d >= 0 && d < w.within_days : d <= 0 && d > w.within_days; } // -7: today and the six days before it
      if ("over" in w) { const m = limit(w.over); return !empty(v) && m !== undefined && +v > m; }
      if ("under" in w) { const m = limit(w.under); return !empty(v) && m !== undefined && +v < m; }
      wrong("unknown condition " + JSON.stringify(w));
    };
    const fits = (r, where) => (where || []).every((w) => holds(r, w, false));
    /** A condition is read before a record is: one that says nothing is found while there are none yet, not on the day of the first. */
    const known = new Set(), aday = (v) => ["today", "tomorrow", "day"].includes(v) || isDay(v) || !!(v && typeof v === "object" && (v.value ? (stand.values || []).some((x) => x.key === v.value) || wrong(`no value "${v.value}"`) : v.figure && (when(v), true)));
    const check = (kind, w) => {
      if (known.has(w)) return;
      if (!w || typeof w !== "object") wrong("a condition names a field");
      if (w.any) { if (!Array.isArray(w.any)) wrong('"any" is a list of conditions'); for (const x of w.any) check(kind, x); known.add(w); return; }
      if (empty(w.field)) wrong("a condition names a field");
      const type = typed(kind, ways(kind, w.field)[0]), says = OF.filter((k) => k in w);
      if (says.length !== 1) wrong("unknown condition " + JSON.stringify(w));
      if ("falls_on" in w && type !== "rhythm") wrong(`"${w.field}" is no rhythm`);
      if ("on" in w && !isDays(w.on)) wrong(`"${w.on}" is no list of days`);
      for (const k of ["before", "after"]) if (k in w && beside(w[k])) { for (const [t, n] of [...ways(kind, w[k].field).map((p) => [typed(kind, p), w[k].field]), [type, w.field]]) if (t !== "day" && t !== "rhythm") wrong(`"${n}" is no day`); }
      for (const k of ["falls_on", "before", "after"]) if (k in w && !(k !== "falls_on" && beside(w[k])) && !aday(w[k])) wrong(`"${k}" takes a day`);
      const limited = (x) => { if (!x || typeof x !== "object" || !x.value) return false; const d = (stand.values || []).find((y) => y.key === x.value); if (!d) wrong(`no value "${x.value}"`); return d.type === "number" || d.type === "money"; };
      for (const k of ["over", "under", "within_days"]) if (k in w && typeof w[k] !== "number" && !(k !== "within_days" && limited(w[k]))) wrong(`"${k}" takes a number`);
      if ("filled" in w && typeof w.filled !== "boolean") wrong('"filled" is true or false');
      known.add(w);
    };
    const checked = (kind, where) => { if (where === undefined) return; if (!Array.isArray(where)) wrong('"where" is a list of conditions'); for (const w of where) check(kind, w); leans(where); };
    const leans = (where) => { for (const w of where) { if (w.any) leans(w.any); for (const k of ["before", "after", "falls_on", "over", "under"]) { const x = w[k]; if (!x || typeof x !== "object" || x.field) continue; if (x.value) { if (empty(at1("value", x.value))) { const d = (stand.values || []).find((y) => y.key === x.value); untold(`${d.label || d.key} is not told yet`); } } else { const f = named(x.figure, []).values.get(""); if (empty(f.v)) untold(f.why || "a part of it is not known"); } } } };
    const by = {}; for (const f of stand.figures || []) by[f.key] = f;
    const done = {}, single = (v, rs, more) => ({ each: null, values: new Map([["", Object.assign({ v, rs: rs || [], missing: 0 }, more)]]) });
    const named = (key, path) => {
      if (done[key]) return done[key];
      const f = by[key]; if (!f) wrong(`no figure "${key}"`);
      if (path.includes(key)) wrong(`"${key}" stands on itself`);
      try { return (done[key] = ruled(f.rule || { none: "it has no rule" }, path.concat(key))); }
      catch (e) { if (!e || !e.untold) throw e; return (done[key] = single(undefined, [], { why: e.untold })); }
    };
    const part = (p, path) => (typeof p === "number" ? single(p) : typeof p === "string" ? named(p, path) : ruled(p, path));
    const grouped = (kind, rows, each, f) => {
      if (!each) return { each: null, values: new Map([["", f(rows)]]) };
      const parts = need(kind, each).split("."); let owner = kind; for (const p of parts) owner = (field(owner, p) || {}).kind;
      if (!owner) wrong(`"${kind}.${each}" is no link`);
      const ends = (row) => parts.reduce((l, p) => l.flatMap((x) => targets(x, p)), [row]);
      const m = new Map(of(owner).map((x) => [x.key, []])); for (const row of rows) for (const e of new Set(ends(row))) if (m.has(e.key)) m.get(e.key).push(row);
      return { each: owner, values: new Map([...m].map(([k, l]) => [k, f(l)])) };
    };
    const rows = (kind, where) => { if (!kinds[kind]) wrong(`no kind "${kind}"`); checked(kind, where); return of(kind).filter((x) => fits(x, where)); };
    const ruled = (r, path) => {
      if ("none" in r) return single(undefined, [], { why: r.none });
      if ("list" in r) { const l = list(r.list); return single(l.length, isDays(r.list) ? [] : l); }
      if ("first" in r) { if (!isDays(r.first)) wrong(`"${r.first}" is no list of days`); const l = list(r.first); return l.length ? single(l[0]) : single(undefined, [], { why: "there is none" }); }
      if ("falls" in r) { const [k, ...rest] = r.falls.split("."), f = field(k, rest.join(".")); if (!f || f.type !== "rhythm") wrong(`"${r.falls}" is no rhythm`); const to = iso(day0(today) + (r.within_days || 7) - 1); return grouped(k, rows(k, r.where), r.each, (l) => ({ v: l.reduce((n, x) => n + days(f, x, today, to, today).length, 0), rs: l, missing: l.filter((x) => !empty(x[f.key]) && !next(f, x, today) && !parts(f, x).paused && !(f.until && x[f.until])).length })); }
      if ("count" in r) return grouped(r.count, rows(r.count, r.where), r.each, (l) => ({ v: l.length, rs: l, missing: 0 }));
      if ("sum" in r) { const all = [].concat(r.of).map((q) => need(r.sum, q)); return grouped(r.sum, rows(r.sum, r.where), r.each, (l) => { let n = 0, missing = 0; const parts = []; for (const x of l) { const m = all.reduce((p, q) => { const v = at(x, q); return p * (empty(v) ? NaN : Number(v)); }, 1); if (Number.isFinite(m)) { n += m; parts.push(m); } else missing++; } const none = l.length > 0 && missing === l.length; return { v: none ? undefined : n, rs: l, missing, why: none ? "nothing of it is known yet" : undefined, ...(missing || !l.length ? {} : { parts }) }; }); }
      if ("pick" in r) {
        const by = need(r.from, r.of), take = r.take ? need(r.from, r.take) : by;
        return grouped(r.from, rows(r.from, r.where).filter((x) => !empty(at(x, by))), r.each, (l) => {
          const s = [...l].sort((a, b) => { const p = at(a, by), q = at(b, by); return typeof p === "number" && typeof q === "number" ? p - q : String(p) < String(q) ? -1 : 1; }), x = r.pick === "least" ? s[0] : s[s.length - 1];
          if (!x) return { v: undefined, rs: [], missing: 0, why: "there is none" };
          const v = at(x, take); return { v: empty(v) ? undefined : v, rs: [x], missing: 0, why: empty(v) ? "not told yet" : undefined };
        });
      }
      if ("value" in r) { const d = (stand.values || []).find((x) => x.key === r.value); if (!d) wrong(`no value "${r.value}"`); const x = find("value", "key", r.value); return x && !empty(x.value) ? single(x.value, [x]) : single(undefined, [], { why: "not told yet" }); }
      if ("told" in r) { // a total as it was told, and what came to it in single entries since that day
        const d = (stand.values || []).find((y) => y.key === r.told); if (!d) wrong(`no value "${r.told}"`);
        const s = r.since || {}, kind = s.count || s.sum; if (!kind || !kinds[kind]) wrong('"since" is a count or a sum of one kind'); if (s.each) wrong('a told total is one number, without "each"');
        checked(kind, s.where); const on = s.on ? need(kind, s.on) : null, of_ = s.sum ? [].concat(s.of).map((q) => need(kind, q)) : [];
        const x = find("value", "key", r.told); if (!x || empty(x.value)) return single(undefined, [], { why: "not told yet" });
        const day = String((x.source || {}).day || "").slice(0, 10), turn = Number((x.source || {}).turn || 0), moved = [x], parts = [Number(x.value)]; let since = 0, missing = 0;
        /** Whether something was written after the total was told: on a later day, or later on the same one. */
        const after = (d, n) => String(d || "") > day || (String(d || "") === day && Number(n || 0) > turn);
        const weight = (y) => { if (!y || !fits(y, s.where)) return 0; if (s.count) return 1; const m = of_.reduce((p, q) => { const v = at(y, q); return p * (empty(v) ? NaN : Number(v)); }, 1); return m; };
        for (const y of of(kind)) {
          let n;
          if (on) { const v = at(y, on); if (empty(v) || !after(String(v).slice(0, 10), (y.source || {}).turn)) continue; n = weight(y); if (Number.isNaN(n)) { missing++; moved.push(y); continue; } }
          // without a day of its own it counts what has become of it: as it stands now, less as it stood on the day of the total, or as it was first written down.
          // What was there when the total was told belongs to it, and so does one whose state nobody had known before: it is only named.
          else {
            const was = y.was || []; if (!was.length || !after((y.source || {}).day, (y.source || {}).turn)) continue;
            const base = { ...([...was].reverse().find((w) => !after(w.day, w.turn)) || was[0]).fields, kind: y.kind, key: y.key };
            if (s.count && (s.where || []).some((w) => ("is" in w || "is_not" in w) && empty(first(base, ways(kind, w.field))))) continue;
            const now_ = weight(y), then = weight(base); n = (Number.isNaN(now_) ? 0 : now_) - (Number.isNaN(then) ? 0 : then);
          }
          if (n) { since += n; moved.push(y); parts.push(n); }
        }
        return single(Number(x.value) + since, moved, { missing, told: x.value, day, since, ...(missing ? {} : { parts }) });
      }
      if ("own" in r) { const [k, ...rest] = r.own.split("."); if (!kinds[k]) wrong(`no kind "${k}"`); need(k, rest.join(".")); return { each: k, values: new Map(rows(k, r.where).map((x) => { const v = at(x, rest.join(".")); return [x.key, { v: empty(v) ? undefined : v, rs: [x], missing: 0, why: empty(v) ? "not told yet" : undefined }]; })) }; }
      if ("days_to" in r) { const a = part(r.days_to, path); return { each: a.each, values: new Map([...a.values].map(([k, x]) => { const ok = isDay(x.v); return [k, { v: ok ? day0(x.v) - day0(today) : undefined, rs: x.rs, missing: 0, why: ok ? undefined : x.why || "no day yet" }]; })) }; }
      if ("later" in r) { // a day that hangs on another day: six weeks after the operation
        const a = part(r.later, path), n = typeof r.by === "string" ? wrong('"by" is one number') : r.by && typeof r.by === "object" ? part(r.by, path) : single(r.by), unit = r.unit || "days";
        if (n.each) wrong('"by" is one number');
        if (!["days", "weeks", "months"].includes(unit)) wrong(`"${unit}" is no unit of time`);
        const k = n.values.get(""), by = Number(k.v);
        return { each: a.each, values: new Map([...a.values].map(([key, x]) => { const d = isDay(x.v) && !empty(k.v) && Number.isFinite(by) ? moved_(() => (unit === "months" ? later(x.v, by) : iso(day0(x.v) + by * (unit === "weeks" ? 7 : 1)))) : undefined, ok = d !== undefined; return [key, { v: d, rs: [...x.rs, ...k.rs], missing: 0, why: ok ? undefined : x.why || k.why || "no day yet" }]; })) };
      }
      const op = OPS.find((k) => k in r); if (!op) wrong("unknown rule " + JSON.stringify(r).slice(0, 120));
      if (!Array.isArray(r[op]) || !r[op].length) wrong(`"${op}" takes a list of figures`);
      const taken = r[op].map((p) => part(p, path)), each = (taken.find((p) => p.each) || {}).each || null;
      if (taken.some((p) => p.each && p.each !== each)) wrong("it takes figures of different kinds together");
      const all = taken.filter((p) => p.each), keys = each ? [...all[0].values.keys()].filter((k) => all.every((p) => p.values.has(k))) : [""];
      return { each, values: new Map(keys.map((k) => {
        const xs = taken.map((p) => p.values.get(p.each ? k : "") || { v: undefined, rs: [], missing: 0 }), v = xs.map((x) => (empty(x.v) ? NaN : Number(x.v)));
        let n = op === "plus" ? v.reduce((a, b) => a + b) : op === "minus" ? v.reduce((a, b) => a - b) : op === "times" ? v.reduce((a, b) => a * b) : v.slice(1).reduce((a, b) => (b ? a / b : NaN), v[0]);
        if (r.round) n = r.round === "up" ? Math.ceil(n - 1e-9) : r.round === "down" ? Math.floor(n + 1e-9) : Math.round(n);
        const ok = Number.isFinite(n), zero = op === "divide" && !ok && v.every(Number.isFinite);
        return [k, { v: ok ? n : undefined, rs: xs.flatMap((x) => x.rs), missing: xs.reduce((a, x) => a + (x.missing || 0), 0), why: ok ? undefined : zero ? "it would be divided by nothing" : (xs.find((x) => empty(x.v)) || {}).why || "a part of it is not known" }];
      })) };
    };
    const isDays = (key) => !!((stand.lists || []).find((x) => x.key === key) || {}).days;
    /** The days nothing stands on: those among the next ones the list looks at ("fri", "every day") that no record of `unless` holds, by its day or by its rhythm. */
    const free = (l) => {
      const b = beat(l.days); if (!b || !(b.on || b.days === 1)) wrong(`"${l.days}" says no days of the week`);
      const n = Number(l.within_days || 7), from = day0(today), to = iso(from + n - 1), held = new Set();
      if (!Array.isArray(l.unless)) wrong('a list of days says in "unless" what holds a day');
      for (const u of l.unless) {
        const [k, ...rest] = String(u.on).split("."); if (!kinds[k]) wrong(`no kind "${k}"`);
        const path = need(k, rest.join("."));
        for (const r of rows(k, u.where)) {
          const e = ends(r, path); if (!e) continue;
          const v = e.x[(e.f || {}).key];
          if (!e.f || e.f.type !== "rhythm") { if (!empty(v)) held.add(String(v).slice(0, 10)); continue; }
          // a visit every Monday that nobody ticked holds its Mondays, not the Tuesday after; one that was done today holds today
          const c = beat(v), done = e.f.last && e.x[e.f.last], x = c && c.on && !(done && done >= today) ? { ...e.x, [e.f.last || "last~"]: iso(from - 1) } : e.x, f = e.f.last ? e.f : { ...e.f, last: "last~" };
          if (done && String(done).slice(0, 10) === today) held.add(today);
          for (const d of days(f, x, today, to, today)) held.add(d);
        }
      }
      return Array.from({ length: n }, (_, i) => from + i).filter((d) => b.days === 1 || b.on.has(weekday(d))).map(iso).filter((d) => !held.has(d));
    };
    /** A signed list: which records, and in which order. Whatever shows it, on the page, on paper or in a message, reads it here. */
    const lists = {}, list = (key) => lists[key] || (lists[key] = listed(key));
    const listed = (key) => {
      const l = (stand.lists || []).find((x) => x.key === key); if (!l) wrong(`no list "${key}"`);
      if (l.days) return free(l);
      const by = [].concat(l.order || []).map((o) => (typeof o === "string" ? { by: o } : o)), k = l.kind;
      const all = rows(l.kind, l.where), each_ = by.map((o) => ways(l.kind, o.by)), rank = (r, o, paths) => { const v = first(r, paths), e = ends(r, paths[0]); if (o.first) { const i = o.first.findIndex((x) => same(v, x)); return i < 0 ? o.first.length : i; } if (e && e.f && e.f.type === "choice") return (e.f.choices || []).indexOf(v); return v; };
      return all.map((r, i) => ({ r, i, rank: by.map((o, n) => rank(r, o, each_[n])) })).sort((a, b) => { for (let i = 0; i < by.length; i++) { const p = a.rank[i], q = b.rank[i]; if (p === q) continue; if (empty(p)) return 1; if (empty(q)) return -1; const c = typeof p === "number" && typeof q === "number" ? p - q : String(p) < String(q) ? -1 : 1; if (c) return by[i].down ? -c : c; } return a.i - b.i; }).map((x) => x.r);
    };
    const everything = () => { const all = new Map();
    for (const f of stand.figures || []) {
      const none = (why, error) => all.set(f.key, { id: f.key, key: f.key, each: null, of: null, value: undefined, missing: 0, assumed: 0, records: [], why, error });
      try {
        const w = named(f.key, []);
        for (const [k, x] of w.values) { const id = k ? f.key + ":" + k : f.key, rs = [...new Set(x.rs)]; all.set(id, { id, key: f.key, each: w.each, of: k || null, value: x.v, ...(x.told === undefined ? {} : { told: x.told, day: x.day, since: x.since }), missing: x.missing || 0, assumed: rs.filter((r) => r.assumed).length, records: rs.map((r) => r.kind + ":" + r.key), ...(x.parts ? { parts: x.parts } : {}), why: x.why }); }
        if (!w.values.size) none("there is none");
      } catch (e) { none("it cannot be worked out", told_(e)); }
    }
    return all; };
    return { all: everything, list };
  }
  /** [{ of: "kind:key", field, says }]: what stands in a record and its kind does not allow. */
  function losses(stand, records) {
    const kinds = {}; for (const k of stand.kinds || []) kinds[k.key] = k;
    const keys = new Set(records.map((r) => r.kind + ":" + r.key)), out = [];
    const ok = { words: (v) => typeof v === "string", number: (v) => typeof v === "number", money: (v) => typeof v === "number", day: isDay, month: (v) => typeof v === "string" && isDay(v + "-01"), time: (v) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(v)), yes_no: (v) => typeof v === "boolean" || v === "yes" || v === "no", numbers: (v) => Array.isArray(v) && v.every((x) => x === null || typeof x === "number"), file: (v) => typeof v === "string", rhythm: (v) => !!beat(v) };
    const fit = (r, f, v, n) => {
      const bad = (says) => out.push({ of: r.kind + ":" + r.key, field: n, says: `${r.kind} "${r.key}", ${n}: ${says}` });
      if (empty(v)) return;
      if (f.type === "choice") { if (!(f.choices || []).includes(v)) bad(`"${String(v).slice(0, 40)}" is no choice (${(f.choices || []).join(", ")})`); }
      else if (f.type === "link" || f.type === "links") { for (const one of [].concat(v)) if (f.kind && !keys.has(f.kind + ":" + one)) bad(`there is no ${f.kind} "${String(one).slice(0, 40)}"`); }
      else if (ok[f.type] && !ok[f.type](v)) bad(`${JSON.stringify(v).slice(0, 40)} is no ${f.type}`);
    };
    for (const r of records) {
      if (r.kind === "value") { const d = (stand.values || []).find((x) => x.key === r.key); if (!d) out.push({ of: "value:" + r.key, field: "", says: `there is no value "${r.key}"` }); else fit(r, d, r.value, "value"); continue; }
      const k = kinds[r.kind]; if (!k) { out.push({ of: r.kind + ":" + r.key, field: "", says: `there is no kind "${r.kind}"` }); continue; }
      for (const [n, v] of Object.entries(r)) { if (["kind", "key", "assumed", "asked", "source", "was"].includes(n)) continue; const f = k.fields.find((x) => x.key === n); if (!f) out.push({ of: r.kind + ":" + r.key, field: n, says: `${r.kind} has no field "${n}"` }); else fit(r, f, v, n); }
    }
    return out;
  }
  /** Asked about once: its day is behind it, and what the answer changes is empty or still what it began as. */
  function passed(stand, records, today) {
    return (stand.kinds || []).flatMap((k) => {
      const p = k.passed, f = p && (k.fields || []).find((x) => x.key === p.field);
      if (!f || k.retired || k.fields.some((x) => x.type === "rhythm")) return [];
      return records.filter((r) => { const d = r.kind === k.key && !hers_(r).includes(p.day) /* nobody was going to do anything on it */ && !empty(r[p.day]) && String(r[p.day]).slice(0, 10); return d && d < today && !(r.asked && r.asked >= d) && (empty(r[f.key]) || (!empty(f.start) && r[f.key] === f.start)); }).map((r) => r.kind + ":" + r.key);
    });
  }
  /** Which sentence of `states` says how a figure stands, and the number that goes into its {n}: without its minus where the sentence is for less than none. */
  function worded(states, value) {
    if (!states) return undefined;
    if (empty(value)) return states.unknown ? { words: states.unknown } : undefined;
    if (value === 0 && states.zero) return { words: states.zero, n: 0 };
    return value < 0 && states.under ? { words: states.under, n: -value } : { words: states.known, n: value };
  }
  /** A `PageRecord` as the rules read it. */
  function ofRow(row) {
    const hers = drafted(row);
    return { ...row.fields, kind: row.kind, key: row.key, ...(row.guessed && row.guessed.length ? { assumed: true } : {}), ...(row.asked ? { asked: row.asked } : {}), source: { from: row.source.origin, day: row.changed, turn: row.turn, ...(hers.length ? { hers } : {}) }, ...(row.was ? { was: row.was } : {}) };
  }
  g.athenaRules = { figures, shown, unsure, days, next, passed, stands, worded, ofRow, losses, beat, idea };
})(globalThis);
