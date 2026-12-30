/* Records, sums, state, moving about. Everything a view shows is computed here or there from window.BAKERY; nothing is typed in by hand. */
(function () {
  "use strict";
  const B = window.BAKERY, K = window.K = { B, views: {}, after: {}, acts: {}, D: {} };
  const tab = (t) => t.rows.map((r) => { const o = {}; for (let i = 0; i < t.cols.length; i++) o[t.cols[i]] = r[i]; return o; });
  for (const k in B) if (B[k] && B[k].cols && B[k].rows) K.D[k] = tab(B[k]);
  const D = K.D, by = (rows, key = "id") => { const m = new Map(); for (const r of rows) m.set(r[key], r); return m; };
  const P = K.P = by(D.products), G = K.G = by(D.goods), SUP = K.SUP = by(D.suppliers), CUS = K.CUS = by(D.customers), PPL = K.PPL = by(D.people);
  K.by = by; K.dec = by(B.decisions); K.mail = by(B.mails);
  K.PL = ["M", "C", "S", "T", "B"]; K.placeName = { M: "Market Square", C: "Café", S: "Station", T: "Stall", B: "Business", bakehouse: "Bakehouse", van: "Van", office: "Office", school: "School" };
  K.groupName = { rolls: "Rolls", lye: "Pretzels", loaves: "Bread", sweet: "Sweet", cakes: "Cakes", snacks: "Snacks", gifts: "Keeps and gifts", drinks: "Drinks" };
  K.groups = Object.keys(K.groupName);

  /* ── words and figures ── */
  const esc = K.esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const F = [0, 1, 2, 3].map((d) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const n = K.n = (v, d = 0) => { const s = F[d].format(Math.abs(v)); return (v < 0 && +s.replace(/,/g, "") !== 0 ? "−" : "") + s; };
  K.e = (v, d = 0) => (v < 0 && +F[d].format(-v).replace(/,/g, "") !== 0 ? "−" : "") + "€" + F[d].format(Math.abs(v));
  K.sg = (v, d = 0) => (v > 0 ? "+" : "") + n(v, d); K.se = (v, d = 0) => (v > 0 ? "+" : "") + K.e(v, d); K.pct = (v, d = 0) => n(v, d) + " %"; K.spct = (v, d = 0) => K.sg(v, d) + " %";
  K.pl = (c, one, many) => `${n(c)} ${c === 1 ? one : many ?? one + "s"}`;
  const date = K.date = (s) => { const [y, m, d] = s.slice(0, 10).split("-"); return new Date(+y, m - 1, +d); };
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], WDL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], MOL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  K.WD = WD; K.WDL = WDL; K.MO = MO; K.MOL = MOL;
  K.d = (s, year) => { if (!s) return "–"; const d = date(s); return `${d.getDate()} ${MO[d.getMonth()]}${year ?? d.getFullYear() !== 2026 ? " " + d.getFullYear() : ""}`; };
  K.wd = (s) => { const d = date(s); return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`; };
  K.wdl = (s) => { const d = date(s); return `${WDL[d.getDay()]}, ${d.getDate()} ${MOL[d.getMonth()]}`; };
  K.m = (s) => { const [y, m] = s.split("-"); return `${MOL[m - 1]}${y === "2026" ? "" : " " + y}`; };
  // the bank writes its days as 2026-12-28; people read 28 Dec
  K.plain = (t) => esc(String(t ?? "").replace(/\b(20\d\d-\d\d-\d\d)\b/g, (s) => K.d(s)).replace(/\b(20\d\d-(?:0\d|1[0-2]))\b/g, (s) => K.m(s)));
  const iso = K.iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  K.add = (s, k) => { const d = date(s); d.setDate(d.getDate() + k); return iso(d); };
  K.days = (a, b) => Math.round((date(b) - date(a)) / 864e5);
  K.TODAY = "2026-12-30"; K.TOMORROW = "2026-12-31"; K.YESTERDAY = "2026-12-29";
  const t0 = Date.now(); K.clock = () => { const m = 430 + Math.floor((Date.now() - t0) / 6e4); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  K.when = (by) => { const [d, t] = by.split(" "); return (d === K.TODAY ? "today" : d === K.TOMORROW ? "tomorrow" : "by " + K.wd(d)) + (t ? " " + t : ""); };
  const sum = K.sum = (a, f = (x) => x) => { let s = 0; for (const x of a) s += f(x) || 0; return s; };
  K.last = (a, k = 1) => a[a.length - k];

  /* ── goods and what they cost ── */
  const GPR = K.GPR = new Map(B.goods_prices.rows.map((r) => [r[0], Array.isArray(r[1]) ? r[1] : r.slice(1)])), WPM = B.business.workPerMinute; K.WPM = WPM;
  K.net = (p, price) => price / (1 + p.vat / 100);
  K.costGoodsAt = (p, i) => sum(p.recipe, ([g, a]) => (G.get(g).unit === "pc" ? a : a / 1000) * (GPR.get(g)?.[i] ?? G.get(g).price_now));
  K.lineCost = ([g, a], i) => (G.get(g).unit === "pc" ? a : a / 1000) * (i === undefined ? G.get(g).price_now : GPR.get(g)[i]);
  K.price = (p) => K.S.prices[p.id]?.price ?? p.price;           // what stands, or will stand, on the sign
  K.left = (p, price = K.price(p)) => K.net(p, price) - p.cost;
  K.leftPct = (p, price = K.price(p)) => (K.left(p, price) / K.net(p, price)) * 100;
  const hist = K.hist = new Map(); for (const r of D.prices) { if (!hist.has(r.product)) hist.set(r.product, []); hist.get(r.product).push(r); }

  /* ── sales ── */
  const WK = K.WK = B.sales_weekly.weeks, W0 = WK.length - 5, W1 = WK.length - 1; K.W0 = W0; K.W1 = W1;   // the last four full weeks
  const DAYS = K.DAYS = B.sales_daily.days, Y = DAYS.length - 1; K.Y = Y;
  const wk = K.wk = new Map(), dy = K.dy = new Map(), ly = K.ly = new Map(), pk = (p, pl) => p + pl; K.pk = pk;
  for (const r of D.sales_weekly) wk.set(pk(r.product, r.place), r); for (const r of D.sales_daily) dy.set(pk(r.product, r.place), r); for (const r of D.sales_last_year) ly.set(pk(r.product, r.place), r);
  K.sold = (id, places, a, b) => { let s = 0; for (const pl of places) { const r = wk.get(id + pl); if (r) for (let i = a; i < b; i++) s += r.sold[i] || 0; } return s; };
  K.back = (id, places, a, b) => { let s = 0; for (const pl of places) { const r = wk.get(id + pl); if (r) for (let i = a; i < b; i++) s += r.left[i] || 0; } return s; };
  K.day = (id, what, i, places = K.PL) => { let s = 0; for (const pl of places) { const r = dy.get(id + pl); if (r) s += r[what][i] || 0; } return s; };
  K.dayBack = (id, i, places) => K.day(id, "given", i, places) + K.day(id, "thrown", i, places);
  // what business customers pay for a thing: the mean of the standing orders, weighed by pieces
  const bp = new Map(); for (const o of D.standing_orders) { const q = o.mon + o.tue + o.wed + o.thu + o.fri + o.sat + o.sun, x = bp.get(o.product) ?? [0, 0]; x[0] += q; x[1] += q * o.price_net; bp.set(o.product, x); }
  K.bprice = (p) => { const x = bp.get(p.id); return x && x[0] ? x[1] / x[0] : K.net(p, p.price) * 0.8; };
  K.leftAt = (p, pl) => (pl === "B" ? K.bprice(p) : K.net(p, p.price)) - p.cost;
  const st4 = new Map(); // per good, last four full weeks
  K.four = (id) => { if (st4.has(id)) return st4.get(id); const p = P.get(id), o = { sold: 0, back: 0, sales: 0, left: 0, lost: 0, places: {} }; for (const pl of K.PL) { const s = K.sold(id, [pl], W0, W1), b = K.back(id, [pl], W0, W1); if (!s && !b) continue; const net = pl === "B" ? K.bprice(p) : K.net(p, p.price), q = { sold: s, back: b, sales: s * net, left: s * (net - p.cost), lost: b * p.cost }; o.places[pl] = q; for (const k of ["sold", "back", "sales", "left", "lost"]) o[k] += q[k]; } st4.set(id, o); return o; };
  K.onSale = (p) => p.status !== "retired"; K.nowOn = (p) => p.status === "active" || p.status === "season, now";

  /* ── what a careful reader finds in the figures ── */
  K.soldOut = (id, pl) => { const r = dy.get(id + pl); if (!r) return null; let of = 0, out = 0; for (let i = DAYS.length - 1; i >= 0 && of < 14; i--) { const w = date(DAYS[i]).getDay(); if ((w === 5 || w === 6) && (r.sold[i] || 0) > 0) { of++; if (!(r.given[i] || 0) && !(r.thrown[i] || 0)) out++; } } return { of, out }; };
  K.always = (id, pl) => { const r = dy.get(id + pl); if (!r) return null; const w = {}; for (let i = 0; i < DAYS.length; i++) { const s = r.sold[i] || 0, l = (r.given[i] || 0) + (r.thrown[i] || 0); if (!(s + l)) continue; const q = (w[date(DAYS[i]).getDay()] ??= [0, 0, 0]); q[0]++; q[1] += l ? 0 : 1; q[2] += s; } const d = Object.keys(w).filter((k) => w[k][0] >= 6 && w[k][1] === w[k][0] && w[k][2] / w[k][0] >= 5).map(Number); return d.length ? { d, of: sum(d, (k) => w[k][0]) } : null; }; // weekdays on which nothing ever came back, in eight weeks
  K.backRate = (id, pl, a, b) => { const s = K.sold(id, [pl], a, b), l = K.back(id, [pl], a, b); return s + l ? (l / (s + l)) * 100 : 0; };
  const atShop = K.atShop = (pl) => ({ C: "the café", S: "the station", T: "the stall" }[pl] ?? K.placeName[pl]);
  K.found = (() => { // about one good each, strongest first
    const out = [];
    for (const p of D.products) { if (!K.nowOn(p) || p.group === "drinks" || p.group === "gifts") continue;
      for (const pl of ["M", "C", "S"]) { const f = K.soldOut(p.id, pl), v = K.sold(p.id, [pl], W0, W1) / 4; const al = K.always(p.id, pl); if (al) out.push({ id: p.id, pl, kind: "out", always: al, weight: v * K.left(p, p.price), text: `Sold out at ${atShop(pl)} on each of the last ${al.of} ${al.d.map((k) => WDL[k] + "s").join(" and ")}` }); else if (f && f.of >= 14 && f.out >= 13 && v > 20) out.push({ id: p.id, pl, kind: "out", weight: v * K.left(p, p.price), text: `Sold out at ${atShop(pl)} on ${f.out} of the last ${f.of} Fridays and Saturdays` });
        const now = K.backRate(p.id, pl, WK.indexOf("2026-09-07"), W1), was = K.backRate(p.id, pl, WK.indexOf("2026-05-04"), WK.indexOf("2026-08-31")), pcs = K.back(p.id, [pl], WK.indexOf("2026-09-07"), W1); if (now > 32 && now > was + 10 && pcs > 80) out.push({ id: p.id, pl, kind: "back", weight: pcs * p.cost, text: `${n(now)} of 100 come back from ${atShop(pl)} since September; before the summer it was ${n(was)}` }); }
      const a = K.costGoodsAt(p, 0), b = p.cost_goods; if (Math.abs(b - a) > 0.06 && Math.abs(b / a - 1) > 0.12) out.push({ id: p.id, kind: b > a ? "dearer" : "cheaper", weight: Math.abs(b - a) * K.four(p.id).sold, text: `Ingredients ${K.e(a, 2)} a year ago, ${K.e(b, 2)} now` }); }
    return out.sort((x, y) => y.weight - x.weight); })();

  /* ── state: everything a press can change, in one object, so that undo is one step back ── */
  K.fresh = () => ({ plan: {}, handed: null, handedPlan: null, stationShut: false, extra: {}, prices: {}, signs: [], dec: {}, orders: {}, letters: {}, released: {}, match: {}, standing: {}, cprice: {}, pre: {}, newPre: [], gap: null, moved: {}, pay: {}, eggs: null, off: {}, till: null, ideas: [], notes: [], looked: {}, said: [], mine: [], tasks: [], receipts: {} });
  K.S = K.fresh(); K.past = [];
  K.act = (label, fn, quiet) => { K.past.push({ label, S: structuredClone(K.S) }); if (K.past.length > 200) K.past.shift(); fn(K.S); K.S.mine.unshift({ time: K.clock(), what: label }); K.slip(label); K.render(); };
  K.undo = () => { const p = K.past.pop(); if (!p) return; K.S = p.S; K.slip(null, "Taken back: " + p.label); K.render(); };

  /* ── this morning: what left the ovens, and the first hour of the tills against an ordinary day of the week ── */
  const out = new Map(); for (const r of D.baked_today) { const o = out.get(r.product) ?? {}; o[r.place] = r.baked; out.set(r.product, o); }
  K.out = (id, places = K.PL) => sum(places, (pl) => out.get(id)?.[pl] || 0); K.outIds = D.products.map((p) => p.id).filter((id) => out.has(id) && !/drinks|gifts/.test(P.get(id).group));
  { const T4 = [35, 28, 21, 14].map((k) => DAYS.indexOf(K.add(K.TODAY, -k))); K.outUsual = (id) => sum(T4, (i) => K.day(id, "sold", i) + K.dayBack(id, i)) / 4; }
  K.first = B.today.till.map(([place, since, receipts, taken]) => { const d = date(K.TODAY).getDay(); return { place, since, receipts, taken, usual: sum(D.hourly.filter((h) => h.place === place && h.hour < 7 && date(h.date).getDay() === d), (h) => h.taken) }; });

  /* ── tomorrow's list ── */
  const plan = K.plan = new Map(); for (const r of D.plan) plan.set(pk(r.product, r.place), r);
  K.planIds = [...new Set(D.plan.map((r) => r.product))]; K.why = new Map(B.plan.notes.map((r) => [r[0], r[1]]));
  K.extraPre = (id, pl) => sum(K.S.newPre.filter((o) => o.pick_up === K.TOMORROW && o.place === pl), (o) => sum(o.products, ([q, c]) => (q === id ? c : 0)));
  K.qty = (id, pl) => { if (K.S.stationShut && pl === "S") return 0; const k = pk(id, pl); return (K.S.plan[k] ?? plan.get(k)?.suggested ?? 0) + (K.S.plan[k] === undefined ? K.extraPre(id, pl) : 0); };
  K.total = (id) => K.qty(id, "M") + K.qty(id, "C") + K.qty(id, "S") + K.qty(id, "B");
  K.planSum = (f) => sum(K.planIds, (id) => (!f || f(P.get(id)) ? K.total(id) : 0));
  K.dough = (id) => P.get(id).dough === "dough" && P.get(id).oven === "fryer";
  const suggested = (id) => sum(["M", "C", "S", "B"], (pl) => plan.get(pk(id, pl))?.suggested ?? 0);
  K.needs = () => { const m = new Map(B.plan.needs.map(([g, need, store]) => [g, { g, need, store: store + (K.S.extra[g] || 0) }])); for (const id of K.planIds) { const d = K.total(id) - suggested(id); if (d) for (const [g, a] of P.get(id).recipe) { if (g === 1) continue; const x = m.get(g) ?? { g, need: 0, store: G.get(g).stock_book }; x.need += (d * a) / (G.get(g).unit === "pc" ? 1 : 1000); m.set(g, x); } } return m; };
  K.short = () => [...K.needs().values()].filter((x) => x.need > x.store + 0.005);
  K.jamFor = () => { const a = P.get(58).recipe.find(([g]) => g === 83)[1]; return Math.floor((B.plan.needs.find(([g]) => g === 83)[2] + (K.S.extra[83] || 0)) * 1000 / a + 1e-6); };
  K.changed = () => Object.keys(K.S.plan).filter((k) => plan.get(k) && K.S.plan[k] !== plan.get(k).suggested).length;
  K.snap = () => { const o = {}; for (const id of K.planIds) for (const pl of ["M", "C", "S", "B"]) { const q = K.qty(id, pl); if (q) o[id + pl] = q; } return o; };
  K.sinceHanded = () => { if (!K.S.handedPlan) return 0; const a = K.S.handedPlan, b = K.snap(); return new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => a[k] !== b[k])).size; };

  /* ── tills ── */
  const tills = K.tills = new Map(); for (const t of D.tills) { const x = tills.get(t.date) ?? {}; x[t.place] = t; tills.set(t.date, x); }
  K.taken = (d, places = ["M", "C", "S", "T"]) => sum(places, (pl) => { const t = tills.get(d)?.[pl]; return t ? t.taken_7 + t.taken_19 : 0; });
  K.usual = (d, places) => { const w = date(d).getDay(), v = []; for (let k = 7; v.length < 4 && k < 80; k += 7) { const q = K.add(d, -k); if (q > "2026-12-20" && d > "2026-12-20") continue; const t = K.taken(q, places); if (t) v.push(t); } return v.length ? sum(v) / v.length : 0; }; // four same weekdays before Christmas week

  /* ── money ── */
  K.openCust = () => D.customer_invoices.filter((i) => !i.paid_on && !(K.S.match["paid" + i.no]));
  K.openSup = () => D.supplier_invoices.filter((i) => !i.paid_on && !K.S.released[i.id]);
  K.supDue = (i) => Math.max(0, i.gross - (K.S.off[i.id] || 0));
  K.wagesDue = 35927.54; { const w = K.last(D.wages); K.wagesDue = w.paid_out; }
  K.releasedSum = () => sum(D.supplier_invoices.filter((i) => K.S.released[i.id]), K.supDue) + (K.S.released.wages ? K.wagesDue : 0);
  K.balance = () => B.account.now - K.releasedSum();

  /* ── what waits, by its hour ── */
  K.decOpen = () => B.decisions.filter((d) => !K.S.dec[d.id]).sort((a, b) => (a.by.length > 10 ? a.by : a.by + " 23") < (b.by.length > 10 ? b.by : b.by + " 23") ? -1 : 1);

  /* ── moving about ── */
  K.at = { v: "counter" }; K.trail = [];
  const main = () => document.getElementById("main");
  K.go = (to, keep) => { const [v, ...r] = to.split(":"), next = { v, id: r.join(":") || undefined }; const fresh = K.tarrive(v); if (next.v === K.at.v && next.id === K.at.id) { if (fresh) K.render(true); return window.scrollTo(0, 0); } K.at.y = window.scrollY; if (!keep) K.trail.push(K.at); if (K.trail.length > 60) K.trail.shift(); K.at = next; K.closeFind?.(); K.render(true); window.scrollTo(0, 0); document.querySelector("[data-land]")?.scrollIntoView({ block: "nearest" }); toMain(); };
  K.back1 = () => { const p = K.trail.pop() ?? { v: "counter", y: 0 }; K.at = p; K.render(true); window.scrollTo(0, p.y || 0); toMain(); };
  const toMain = () => { const m = main(); m.tabIndex = -1; m.focus({ preventScroll: true }); m.removeAttribute("tabindex"); }; // the next Tab starts here
  const HOME = { counter: "counter", plan: "plan", sheet: "plan", goods: "goods", good: "goods", store: "store", stock: "store", supplier: "store", order: "store", money: "money", month: "money", customers: "customers", customer: "customers", preorder: "customers", people: "people", ideas: "ideas", costing: "ideas", paper: "money", decide: "counter", decisions: "counter", log: "counter", letter: "counter" };
  // while a finger is down, or a field is just being left, the page is not redrawn under it: the press or the next field would be lost
  let down = false, soft = false, want = false; const flush = () => { if (want && !down) K.render(); };
  document.addEventListener("pointerdown", () => { down = true; }, true); for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => { down = false; setTimeout(flush, 0); }, true);
  // how much room there is, counted in letters and not in pixels, so the larger size and a small window are one case
  K.room = () => { const R = document.documentElement, w = innerWidth / parseFloat(getComputedStyle(R).fontSize); R.dataset.room = [[84, "narrow"], [73, "slim"], [62, "thin"]].filter(([x]) => w < x).map((x) => x[1]).join(" "); }; K.room();
  K.render = (enter) => {
    if (!enter && (down || soft)) { want = true; setTimeout(flush, 0); return; } want = false;
    const el = main(), f = document.activeElement, key = f?.dataset?.k, sel = key && "selectionStart" in f && f.type !== "checkbox" ? [f.selectionStart, f.selectionEnd] : null, y = window.scrollY;
    const view = K.views[K.at.v] ?? K.views.counter; el.className = "v-" + K.at.v + (enter ? " enter" : ""); el.innerHTML = view(K.at.id, K.at);
    K.after[K.at.v]?.(K.at.id); K.tables(enter); for (const b of document.querySelectorAll(".rail [data-go]")) b.toggleAttribute("aria-current", b.dataset.go === HOME[K.at.v]);
    if (!enter) { window.scrollTo(0, y); if (key) { const q = document.querySelector(`[data-k="${CSS.escape(key)}"]`); if (q) { q.focus({ preventScroll: true }); if (sel && q.setSelectionRange) try { q.setSelectionRange(...sel); } catch { } } } }
  };

  /* ── small things every view uses ── */
  K.pic = (k, cls = "") => `<img class="pic ${cls}" alt="" src="${PICS[k] ?? PICS.plain}">`;
  K.head = (title, sub, right = "", crumb) => `<header class="vh"><div class="vt">${K.trail.length ? `<button class="back" data-do="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>` : ""}<div><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ""}</div></div>${standing()}${right ? `<div class="vr">${right}</div>` : ""}</header>`;
  // what stands on the shelf behind a title: only what the page is about
  const storePic = K.storePic = (g) => (/flour/i.test(g.name) ? "flour" : /^butter|butter sheets/i.test(g.name) ? "butter" : /egg/i.test(g.name) ? "eggs" : /jam/i.test(g.name) ? "jam" : null);
  const standing = () => { const { v, id } = K.at, D1 = [57, 58, 60, 61].map((x) => K.picOf(x)), l = v === "plan" && id === "today" ? [1, 17, 41, 23].map((x) => K.picOf(x)) : v === "plan" ? D1 : v === "goods" ? (!id && K.goodsOf() ? K.best(K.goodsOf()).slice(0, 3) : [17, 41, 23]).map((x) => K.picOf(x)) : v === "store" ? ["flour", "eggs", "butter", "jam"] : v === "stock" ? [storePic(G.get(+id))] : v === "supplier" || v === "order" ? [...new Set(D.goods.filter((g) => g.supplier === +id).map(storePic))] : v === "preorder" ? (K.preOf(id)?.products ?? []).slice(0, 4).map(([p]) => K.picOf(p)) : v === "decide" ? (+id === 1 ? D1 : +id === 7 ? ["eggs"] : +id === 4 ? [1, 23].map((x) => K.picOf(x)) : []) : []; return l.filter(Boolean).length ? `<div class="vp" aria-hidden="true">${l.filter(Boolean).map((k) => K.pic(k)).join("")}</div>` : ""; };
  K.tabs = (now, items, v) => `<nav class="tabs" aria-label="Parts of this page">${items.map(([id, name, c]) => `<button data-go="${v}:${id}" data-same="1"${id === now ? ' aria-current="true"' : ""}>${name}${c !== undefined ? ` <b>${typeof c === "number" ? n(c) : c}</b>` : ""}</button>`).join("")}</nav>`;
  K.ui = {}; // what is open, sorted, ticked: not part of undo

  /* ── the slip that says what was just done ── */
  K.slip = (label, plain) => { const s = document.getElementById("slip"); clearTimeout(K.slipT); if (!label && !plain) { s.hidden = true; document.body.classList.remove("slipped"); return; } s.innerHTML = `<span>${esc(label ?? plain)}</span>${label ? `<button data-do="undo">Undo</button>` : K.past.length ? `<button data-do="undo">Undo one more</button>` : ""}<button class="x" data-do="slipoff" aria-label="Close this note"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`; s.hidden = false; document.body.classList.add("slipped"); K.slipT = setTimeout(() => K.slip(null), 12000); };
  Object.assign(K.acts, { back: K.back1, undo: K.undo, slipoff: () => K.slip(null) });

  /* ── hands ── */
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-do],[data-go]"); if (!t || t.disabled) return; if (ev.target.closest("input,select,textarea,label") && !t.matches("input,select,textarea,label")) return;
    if (t.dataset.do) { ev.preventDefault(); K.acts[t.dataset.do]?.(t.dataset.a, t, ev); } else if (t.dataset.go) { if (t.dataset.same) { const [v, ...r] = t.dataset.go.split(":"); K.at = { v, id: r.join(":") || undefined }; K.render(); if (window.scrollY > 200) window.scrollTo(0, 0); } else K.go(t.dataset.go); }
    if (ev.detail > 0 && document.activeElement?.matches?.("button,[role=button],a")) document.activeElement.blur(); // a press by mouse leaves nothing behind
  });
  document.addEventListener("change", (ev) => { const t = ev.target.closest("[data-in]"); if (!t) return; soft = ev.isTrusted; try { K.acts[t.dataset.in]?.(t.dataset.a, t, ev); } finally { soft = false; } });
  document.addEventListener("input", (ev) => { const t = ev.target.closest("[data-live]"); if (t) K.acts[t.dataset.live]?.(t.dataset.a, t, ev); });
})();
