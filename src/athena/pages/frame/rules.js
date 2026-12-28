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
//            `source.day` and `source.turn` are those of its LAST change (`PageRecord.changed`, `.turn`): which came
//            later on one day is what a told total counts by. What is told once for the whole project is a record of
//            the kind "value": {kind: "value", key: "rate", value: 20}.
//   Field    an `OwnField` of the type "rhythm"
//
//   figures(own: Own, records: Rec[], today: Day)
//     -> Map<id, {id, key, each: string|null, of: string|null, value?, told?, day?, since?, missing: number,
//                 assumed: number, records: string[], why?: string, error?: string}>
//        `id` is the key, or "key:record" where the rule makes one for each record of the kind `each`; `error` says
//        that the rule itself cannot be read, which no kept set may have
//   shown(own: Own, records: Rec[], today: Day, key: string, day?: Day)
//     -> Rec[] in the order of the list; of a list of days Day[]. `day`: for a list that is asked for one day
//   days(field: Field, record: Rec, from: Day, to: Day, today: Day) -> Day[] the rhythm falls on, both ends too
//   next(field: Field, record: Rec, today: Day) -> Day|undefined, the one due next, or was due when it was missed
//   passed(own: Own, records: Rec[], today: Day)
//     -> string[], "kind:key" of each record whose day is behind it and that nobody was asked about yet
//   stands(field: Field, record: Rec, today: Day)
//     -> {state: "open"|"away"|"done"|"over"|"late"|"today"|"moved"|"coming", day?, since?, missed?, instead?, on?}
//   ofRow(row: PageRecord) -> Rec
//   losses(own: Own, records: Rec[]) -> [{of: "kind:key", field, says}], what a record holds that its kind does not allow
//   beat(rhythm: string) -> {days}|{months}|{on: Set}|{once}|null, what a rhythm says
(function (g) {
  const DAY = /^\d{4}-\d{2}-\d{2}$/, day0 = (d) => Date.parse(String(d).slice(0, 10) + "T00:00:00Z") / 864e5;
  const empty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
  const OPS = ["plus", "minus", "times", "divide"];
  const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10), WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], weekday = (n) => WEEK[(((n + 4) % 7) + 7) % 7];
  /** "every day", "mon thu", "every 14 days", "every 2 weeks", "every month", "every 3 months", "once": what a rhythm says, or null. */
  function beat(v) {
    const w = String(v ?? "").trim().toLowerCase(); let m;
    if (w === "once") return { once: true };
    if (w === "every day" || w === "daily") return { days: 1 };
    if ((m = w.match(/^every (?:(\d+) )?(day|week|month|year)s?$/))) { const n = Number(m[1] || 1); return n > 0 ? (m[2] === "day" ? { days: n } : m[2] === "week" ? { days: 7 * n } : { months: (m[2] === "year" ? 12 : 1) * n }) : null; }
    const l = w.split(/[\s,]+/).filter(Boolean).map((x) => x.slice(0, 3)); return l.length && l.every((x) => WEEK.includes(x)) ? { on: new Set(l) } : null;
  }
  /** The day a record was first told. */
  const told0 = (r) => (r.was && r.was.length && r.was[0].day) || (r.source && r.source.day) || undefined;
  /** What a rhythm and the fields beside it say. A day set by hand with no rhythm at all is a thing for that one day. */
  function parts(f, r) {
    const get = (k) => (f[k] && !empty(r[f[k]]) ? r[f[k]] : undefined), fixed = get("next"), paused = get("paused");
    return { b: beat(r[f.key]) || (empty(r[f.key]) && fixed ? { once: true } : null), last: get("last"), until: get("until"), fixed, paused: paused === true || paused === "yes" };
  }
  /** The regular day a day set by hand takes the place of: the one that was next when it was set. */
  function swapped(f, r) {
    const { b, fixed } = parts(f, r); if (!b || !fixed || b.once) return undefined;
    const before = f.last ? [r, ...(r.was || []).map((w) => w.fields)].map((x) => x[f.last]).filter((d) => !empty(d) && d < fixed).sort().pop() : undefined, told = r.source && r.source.day;
    if (b.on) { let d = before ? day0(before) + 1 : day0(told && told < fixed ? told : fixed); for (let n = 0; n < 7; n++, d++) if (b.on.has(weekday(d))) return iso(d) === fixed ? undefined : iso(d); return undefined; }
    const d = before && (b.days ? iso(day0(before) + b.days) : later(before, b.months)); return d && d !== fixed ? d : undefined;
  }
  /** How it stands today, in parts, for every place that says so.
   *  open: nobody knows yet when. away. done: `on` that day, and no other is to come. over: its last `day` is behind it. late: due `since` and nothing noted, so many times by now (`missed`): they may have done it and not written it down.
   *  today, moved or coming: on `day`; `instead` of its regular one when it was set by hand, this once. `on` stands beside them when it was done today. */
  function stands(f, r, today) {
    const { b, last, until, fixed, paused } = parts(f, r);
    if (paused) return { state: "away" };
    if (!b) return { state: "open" };
    const d = next(f, r, today), on = last === today ? { on: today } : {};
    if (!d) return last && (b.once || (until && until <= last)) ? { state: "done", on: last } : until && until < today ? { state: "over", day: until } : { state: "open", ...on };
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
   *  { type: "rhythm", last: "seen", next: "next", until: "last_day", paused: "away" }. What is missed counts until it is done. */
  function* falls(f, r, today) {
    const { b, last, until, fixed, paused } = parts(f, r); if (!b || paused) return;
    const end = until ? day0(until) : Infinity;
    // where nothing can be ticked, a day set by hand is over when it is past
    let first = fixed && !(last && fixed <= last) && (b.once || f.last || fixed >= today) ? fixed : undefined;
    if (b.once) { if (fixed && !last && day0(fixed) <= end) yield fixed; return; } // done early is done
    // Never noted, where it could be: it counts from the day after it was told, and on the day itself from that day. What was never told to begin is not late.
    const told = f.last && !last ? told0(r) : undefined, start = told && told < today ? iso(day0(told) + 1) : today;
    if (b.on) { const skip = swapped(f, r); let d = first ? day0(first) : last ? day0(last) + 1 : day0(start); if (first) { if (d <= end) yield iso(d); d++; } for (let n = 0; n < 4000 && d <= end; n++, d++) if (b.on.has(weekday(d)) && iso(d) !== skip) yield iso(d); return; }
    if (!first) first = last ? (b.days ? iso(day0(last) + b.days) : later(last, b.months)) : b.days === 1 ? start : undefined;
    if (!first) return;
    if (day0(first) > end) return;
    yield first;
    // what was missed is done today at the earliest, and the next one counts from there
    const from = first < today ? today : first;
    for (let n = 1; n < 4000; n++) { const d = b.days ? iso(day0(from) + n * b.days) : later(from, n * b.months); if (day0(d) > end) return; yield d; }
  }
  /** What falls between two days. What was missed before today stands on today, once. */
  function days(f, r, from, to, today) { const out = new Set(); for (const d of falls(f, r, today)) { const on = d < today ? today : d; if (on > to) break; if (on >= from) out.add(on); } return [...out]; }
  function next(f, r, today) { for (const d of falls(f, r, today)) return d; return undefined; }
  function figures(stand, records, today) { return worked(stand, records, today).all(); }
  function shown(stand, records, today, key, day) { return worked(stand, records, today, day).list(key); }
  function worked(stand, records, today, day) {
    const kinds = {}; for (const k of stand.kinds || []) kinds[k.key] = k;
    const of = (kind) => records.filter((r) => r.kind === kind);
    const field = (kind, f) => kinds[kind] && kinds[kind].fields.find((x) => x.key === f);
    const need = (kind, path) => { let k = kind, parts = String(path).split("."); if (parts.length > 1 && parts[0] === kind && !field(kind, kind)) { parts = parts.slice(1); path = parts.join("."); } // "purchase.bike" of a purchase is its bike
      parts.forEach((p, i) => { if (p === "key") return; const f = field(k, p); if (!f) throw new Error(kinds[k] ? `"${k}" has no field "${p}"` : `no kind "${k}"`); if (i < parts.length - 1) { if (!f.kind) throw new Error(`"${k}.${p}" is no link`); k = f.kind; } }); return path; };
    /** Every record a link field points to: none, one, or several. */
    const targets = (r, f) => { const to = field(r.kind, f), v = r[f]; if (empty(v)) return []; const pool = to && to.kind ? of(to.kind) : records; return [].concat(v).map((one) => pool.find((x) => x.key === String(one)) || pool.find((x) => to && to.kind && x[(kinds[to.kind] || {}).title] === one)).filter(Boolean); };
    const at = (r, path) => { const parts = path.split("."); let x = r; for (let i = 0; i < parts.length - 1; i++) { x = targets(x, parts[i])[0]; if (!x) return undefined; } const last = parts[parts.length - 1]; if (last === "key") return x.key; const f = field(x.kind, last); return f && f.type === "rhythm" ? next(f, x, today) : x[last]; };
    /** The field at the end of a path and the record it stands in. */
    const ends = (r, path) => { const parts = path.split("."); let x = r; for (let i = 0; i < parts.length - 1; i++) { x = targets(x, parts[i])[0]; if (!x) return null; } return { x, f: field(x.kind, parts[parts.length - 1]) }; };
    const same = (a, b) => (Array.isArray(a) ? a.some((x) => same(x, b)) : typeof b === "boolean" ? (typeof a === "string" ? (a === "yes") === b : !!a === b) : String(a ?? "") === String(b ?? "") || (!empty(a) && !empty(b) && Number.isFinite(+a) && +a === +b));
    const when = (v) => { if (v === "today") return today; if (v === "day") return day || today; if (v === "tomorrow") return iso(day0(today) + 1); if (v && typeof v === "object" && v.value) return at1("value", v.value); if (v && typeof v === "object" && v.figure) { const f = named(v.figure, []); if (f.each) throw new Error(`"${v.figure}" is not one day`); return f.values.get("").v; } return v; };
    const at1 = (kind, key) => { const x = of(kind).find((y) => y.key === key); return x && x.value; };
    const holds = (r, w) => {
      if (w.any) return w.any.some((x) => holds(r, x));
      const path = need(r.kind, w.field), v = at(r, path);
      if ("falls_on" in w) { const e = ends(r, path), d = when(w.falls_on); if (!e || !e.f || e.f.type !== "rhythm") throw new Error(`"${w.field}" is no rhythm`); return days(e.f, e.x, d, d, today).length > 0; }
      if ("on" in w) { // on a day of a signed list of days: wood to carry on a day when nobody comes
        if (!isDays(w.on)) throw new Error(`"${w.on}" is no list of days`);
        const l = list(w.on), e = ends(r, path); if (!l.length || !e) return false;
        return e.f && e.f.type === "rhythm" ? days(e.f, e.x, l[0], l[l.length - 1], today).some((d) => l.includes(d)) : !empty(v) && l.includes(String(v).slice(0, 10));
      }
      if ("is" in w) return [].concat(w.is).some((x) => same(v, x));
      if ("is_not" in w) return ![].concat(w.is_not).some((x) => same(v, x));
      if ("filled" in w) return !empty(v) === w.filled;
      if ("before" in w) { const b = when(w.before); return !empty(v) && !empty(b) && String(v) < String(b); }
      if ("after" in w) { const b = when(w.after); return !empty(v) && !empty(b) && String(v) > String(b); }
      if ("within_days" in w) { if (empty(v)) return false; const e = ends(r, path); if (e && e.f && e.f.type === "rhythm") return w.within_days > 0 && days(e.f, e.x, today, iso(day0(today) + w.within_days - 1), today).length > 0; const d = day0(v) - day0(today); return w.within_days >= 0 ? d >= 0 && d < w.within_days : d <= 0 && d > w.within_days; } // -7: today and the six days before it
      if ("over" in w) return !empty(v) && +v > w.over;
      if ("under" in w) return !empty(v) && +v < w.under;
      throw new Error("unknown condition " + JSON.stringify(w));
    };
    const fits = (r, where) => (where || []).every((w) => holds(r, w));
    const by = {}; for (const f of stand.figures || []) by[f.key] = f;
    const done = {}, single = (v, rs, more) => ({ each: null, values: new Map([["", Object.assign({ v, rs: rs || [], missing: 0 }, more)]]) });
    const named = (key, path) => {
      if (done[key]) return done[key];
      const f = by[key]; if (!f) throw new Error(`no figure "${key}"`);
      if (path.includes(key)) throw new Error(`"${key}" stands on itself`);
      return (done[key] = ruled(f.rule || { none: "it has no rule" }, path.concat(key)));
    };
    const part = (p, path) => (typeof p === "number" ? single(p) : typeof p === "string" ? named(p, path) : ruled(p, path));
    const grouped = (kind, rows, each, f) => {
      if (!each) return { each: null, values: new Map([["", f(rows)]]) };
      const parts = need(kind, each).split("."); let owner = kind; for (const p of parts) owner = (field(owner, p) || {}).kind;
      if (!owner) throw new Error(`"${kind}.${each}" is no link`);
      const ends = (row) => parts.reduce((l, p) => l.flatMap((x) => targets(x, p)), [row]);
      const m = new Map(of(owner).map((x) => [x.key, []])); for (const row of rows) for (const e of new Set(ends(row))) if (m.has(e.key)) m.get(e.key).push(row);
      return { each: owner, values: new Map([...m].map(([k, l]) => [k, f(l)])) };
    };
    const rows = (kind, where) => { if (!kinds[kind]) throw new Error(`no kind "${kind}"`); return of(kind).filter((x) => fits(x, where)); };
    const ruled = (r, path) => {
      if ("none" in r) return single(undefined, [], { why: r.none });
      if ("list" in r) { const l = list(r.list); return single(l.length, isDays(r.list) ? [] : l); }
      if ("first" in r) { if (!isDays(r.first)) throw new Error(`"${r.first}" is no list of days`); const l = list(r.first); return l.length ? single(l[0]) : single(undefined, [], { why: "there is none" }); }
      if ("falls" in r) { const [k, ...rest] = r.falls.split("."), f = field(k, rest.join(".")); if (!f || f.type !== "rhythm") throw new Error(`"${r.falls}" is no rhythm`); const to = iso(day0(today) + (r.within_days || 7) - 1); return grouped(k, rows(k, r.where), r.each, (l) => ({ v: l.reduce((n, x) => n + days(f, x, today, to, today).length, 0), rs: l, missing: l.filter((x) => !empty(x[f.key]) && !next(f, x, today) && !(f.paused && x[f.paused]) && !(f.until && x[f.until])).length })); }
      if ("count" in r) return grouped(r.count, rows(r.count, r.where), r.each, (l) => ({ v: l.length, rs: l, missing: 0 }));
      if ("sum" in r) { const all = [].concat(r.of).map((q) => need(r.sum, q)); return grouped(r.sum, rows(r.sum, r.where), r.each, (l) => { let n = 0, missing = 0; for (const x of l) { const m = all.reduce((p, q) => { const v = at(x, q); return p * (empty(v) ? NaN : Number(v)); }, 1); if (Number.isFinite(m)) n += m; else missing++; } const none = l.length > 0 && missing === l.length; return { v: none ? undefined : n, rs: l, missing, why: none ? "nothing of it is known yet" : undefined }; }); }
      if ("pick" in r) {
        const by = need(r.from, r.of), take = r.take ? need(r.from, r.take) : by;
        return grouped(r.from, rows(r.from, r.where).filter((x) => !empty(at(x, by))), r.each, (l) => {
          const s = [...l].sort((a, b) => { const p = at(a, by), q = at(b, by); return typeof p === "number" && typeof q === "number" ? p - q : String(p) < String(q) ? -1 : 1; }), x = r.pick === "least" ? s[0] : s[s.length - 1];
          if (!x) return { v: undefined, rs: [], missing: 0, why: "there is none" };
          const v = at(x, take); return { v: empty(v) ? undefined : v, rs: [x], missing: 0, why: empty(v) ? "not told yet" : undefined };
        });
      }
      if ("value" in r) { const d = (stand.values || []).find((x) => x.key === r.value); if (!d) throw new Error(`no value "${r.value}"`); const x = of("value").find((y) => y.key === r.value); return x && !empty(x.value) ? single(x.value, [x]) : single(undefined, [], { why: "not told yet" }); }
      if ("told" in r) { // a total as it was told, and what came to it in single entries since that day
        const d = (stand.values || []).find((y) => y.key === r.told); if (!d) throw new Error(`no value "${r.told}"`);
        const s = r.since || {}, kind = s.count || s.sum; if (!kind || !kinds[kind]) throw new Error('"since" is a count or a sum of one kind'); if (s.each) throw new Error('a told total is one number, without "each"');
        const on = s.on ? need(kind, s.on) : null, of_ = s.sum ? [].concat(s.of).map((q) => need(kind, q)) : [];
        const x = of("value").find((y) => y.key === r.told); if (!x || empty(x.value)) return single(undefined, [], { why: "not told yet" });
        const day = String((x.source || {}).day || "").slice(0, 10), turn = Number((x.source || {}).turn || 0), moved = [x]; let since = 0, missing = 0;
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
            if (s.count && (s.where || []).some((w) => ("is" in w || "is_not" in w) && empty(at(base, need(kind, w.field))))) continue;
            const now_ = weight(y), then = weight(base); n = (Number.isNaN(now_) ? 0 : now_) - (Number.isNaN(then) ? 0 : then);
          }
          if (n) { since += n; moved.push(y); }
        }
        return single(Number(x.value) + since, moved, { missing, told: x.value, day, since });
      }
      if ("own" in r) { const [k, ...rest] = r.own.split("."); if (!kinds[k]) throw new Error(`no kind "${k}"`); need(k, rest.join(".")); return { each: k, values: new Map(rows(k, r.where).map((x) => { const v = at(x, rest.join(".")); return [x.key, { v: empty(v) ? undefined : v, rs: [x], missing: 0, why: empty(v) ? "not told yet" : undefined }]; })) }; }
      if ("days_to" in r) { const a = part(r.days_to, path); return { each: a.each, values: new Map([...a.values].map(([k, x]) => { const ok = DAY.test(String(x.v)); return [k, { v: ok ? day0(x.v) - day0(today) : undefined, rs: x.rs, missing: 0, why: ok ? undefined : x.why || "no day yet" }]; })) }; }
      if ("later" in r) { // a day that hangs on another day: six weeks after the operation
        const a = part(r.later, path), n = r.by && typeof r.by === "object" ? part(r.by, path) : single(r.by), unit = r.unit || "days";
        if (n.each) throw new Error('"by" is one number');
        if (!["days", "weeks", "months"].includes(unit)) throw new Error(`"${unit}" is no unit of time`);
        const k = n.values.get(""), by = Number(k.v);
        return { each: a.each, values: new Map([...a.values].map(([key, x]) => { const ok = DAY.test(String(x.v)) && !empty(k.v) && Number.isFinite(by); return [key, { v: !ok ? undefined : unit === "months" ? later(x.v, by) : iso(day0(x.v) + by * (unit === "weeks" ? 7 : 1)), rs: [...x.rs, ...k.rs], missing: 0, why: ok ? undefined : x.why || k.why || "no day yet" }]; })) };
      }
      const op = OPS.find((k) => k in r); if (!op) throw new Error("unknown rule " + JSON.stringify(r).slice(0, 120));
      const parts = r[op].map((p) => part(p, path)), each = (parts.find((p) => p.each) || {}).each || null;
      if (parts.some((p) => p.each && p.each !== each)) throw new Error("it takes figures of different kinds together");
      const all = parts.filter((p) => p.each), keys = each ? [...all[0].values.keys()].filter((k) => all.every((p) => p.values.has(k))) : [""];
      return { each, values: new Map(keys.map((k) => {
        const xs = parts.map((p) => p.values.get(p.each ? k : "") || { v: undefined, rs: [], missing: 0 }), v = xs.map((x) => (empty(x.v) ? NaN : Number(x.v)));
        let n = op === "plus" ? v.reduce((a, b) => a + b) : op === "minus" ? v.reduce((a, b) => a - b) : op === "times" ? v.reduce((a, b) => a * b) : v.slice(1).reduce((a, b) => (b ? a / b : NaN), v[0]);
        if (r.round) n = r.round === "up" ? Math.ceil(n - 1e-9) : r.round === "down" ? Math.floor(n + 1e-9) : Math.round(n);
        const ok = Number.isFinite(n), zero = op === "divide" && !ok && v.every(Number.isFinite);
        return [k, { v: ok ? n : undefined, rs: xs.flatMap((x) => x.rs), missing: xs.reduce((a, x) => a + (x.missing || 0), 0), why: ok ? undefined : zero ? "it would be divided by nothing" : (xs.find((x) => empty(x.v)) || {}).why || "a part of it is not known" }];
      })) };
    };
    const isDays = (key) => !!((stand.lists || []).find((x) => x.key === key) || {}).days;
    /** The days nothing stands on: those among the next ones the list looks at ("fri", "every day") that no record of `unless` holds, by its day or by its rhythm. */
    const free = (l) => {
      const b = beat(l.days); if (!b || !(b.on || b.days === 1)) throw new Error(`"${l.days}" says no days of the week`);
      const n = Number(l.within_days || 7), from = day0(today), to = iso(from + n - 1), held = new Set();
      if (!Array.isArray(l.unless)) throw new Error('a list of days says in "unless" what holds a day');
      for (const u of l.unless) {
        const [k, ...rest] = String(u.on).split("."); if (!kinds[k]) throw new Error(`no kind "${k}"`);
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
    const list = (key) => {
      const l = (stand.lists || []).find((x) => x.key === key); if (!l) throw new Error(`no list "${key}"`);
      if (l.days) return free(l);
      const by = [].concat(l.order || []).map((o) => (typeof o === "string" ? { by: o } : o)), k = kinds[l.kind];
      const rank = (r, o) => { const path = need(l.kind, o.by), v = at(r, path), e = ends(r, path); if (o.first) { const i = o.first.findIndex((x) => same(v, x)); return i < 0 ? o.first.length : i; } if (e && e.f && e.f.type === "choice") return (e.f.choices || []).indexOf(v); return v; };
      return rows(l.kind, l.where).map((r, i) => ({ r, i, rank: by.map((o) => rank(r, o)) })).sort((a, b) => { for (let i = 0; i < by.length; i++) { const p = a.rank[i], q = b.rank[i]; if (p === q) continue; if (empty(p)) return 1; if (empty(q)) return -1; const c = typeof p === "number" && typeof q === "number" ? p - q : String(p) < String(q) ? -1 : 1; if (c) return by[i].down ? -c : c; } return a.i - b.i; }).map((x) => x.r);
    };
    const everything = () => { const all = new Map();
    for (const f of stand.figures || []) {
      const none = (why, error) => all.set(f.key, { id: f.key, key: f.key, each: null, of: null, value: undefined, missing: 0, assumed: 0, records: [], why, error });
      try {
        const w = named(f.key, []);
        for (const [k, x] of w.values) { const id = k ? f.key + ":" + k : f.key, rs = [...new Set(x.rs)]; all.set(id, { id, key: f.key, each: w.each, of: k || null, value: x.v, ...(x.told === undefined ? {} : { told: x.told, day: x.day, since: x.since }), missing: x.missing || 0, assumed: rs.filter((r) => r.assumed).length, records: rs.map((r) => r.kind + ":" + r.key), why: x.why }); }
        if (!w.values.size) none("there is none");
      } catch (e) { none("it cannot be worked out", e.message); }
    }
    return all; };
    return { all: everything, list };
  }
  /** [{ of: "kind:key", field, says }]: what stands in a record and its kind does not allow. */
  function losses(stand, records) {
    const kinds = {}; for (const k of stand.kinds || []) kinds[k.key] = k;
    const keys = new Set(records.map((r) => r.kind + ":" + r.key)), out = [];
    const ok = { words: (v) => typeof v === "string", number: (v) => typeof v === "number", money: (v) => typeof v === "number", day: (v) => DAY.test(String(v)), month: (v) => /^\d{4}-\d{2}$/.test(String(v)), time: (v) => /^\d{1,2}:\d{2}$/.test(String(v)), yes_no: (v) => typeof v === "boolean" || v === "yes" || v === "no", numbers: (v) => Array.isArray(v) && v.every((x) => x === null || typeof x === "number"), file: (v) => typeof v === "string", rhythm: (v) => !!beat(v) };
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
      for (const [n, v] of Object.entries(r)) { if (["kind", "key", "assumed", "source", "was"].includes(n)) continue; const f = k.fields.find((x) => x.key === n); if (!f) out.push({ of: r.kind + ":" + r.key, field: n, says: `${r.kind} has no field "${n}"` }); else fit(r, f, v, n); }
    }
    return out;
  }
  /** Asked about once: its day is behind it, and what the answer changes is empty or still what it began as. */
  function passed(stand, records, today) {
    return (stand.kinds || []).flatMap((k) => {
      const p = k.passed, f = p && (k.fields || []).find((x) => x.key === p.field);
      if (!f || k.retired || k.fields.some((x) => x.type === "rhythm")) return [];
      return records.filter((r) => { const d = r.kind === k.key && !empty(r[p.day]) && String(r[p.day]).slice(0, 10); return d && d < today && !(r.asked && r.asked >= d) && (empty(r[f.key]) || (!empty(f.start) && r[f.key] === f.start)); }).map((r) => r.kind + ":" + r.key);
    });
  }
  /** A `PageRecord` as the rules read it. */
  function ofRow(row) {
    return { ...row.fields, kind: row.kind, key: row.key, ...(row.guessed && row.guessed.length ? { assumed: true } : {}), ...(row.asked ? { asked: row.asked } : {}), source: { from: row.source.origin, day: row.changed, turn: row.turn }, ...(row.was ? { was: row.was } : {}) };
  }
  g.athenaRules = { figures, shown, days, next, passed, stands, ofRow, losses, beat };
})(globalThis);
