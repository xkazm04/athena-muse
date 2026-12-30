/* The first view: a tray for each group, what waits, tomorrow, money, what was done. And the shelves behind it, with as many pictures as there are pieces. */
(function () {
  "use strict";
  const K = window.K, { D, B, P, n, e, esc, sum } = K;
  const PICT = ("1 plain|2 kaiser|3 poppy|4 sesame|5 double|6 rye-roll|7 sunflower|8 pumpkin-roll|9 whole-roll|10 spelt-roll|11 seele|12 milk-roll|13 sultana-roll|14 choc-roll|15 baguette-roll|16 lye-roll|17 pretzel|18 butter-pretzel|19 lye-stick|20 cheese-stick|21 lye-croissant|22 pumpkin-pretzel|23 farmhouse|24 farmhouse-s|25 rye-loaf|26 wet-loaf|27 seeded-loaf|28 whole-loaf|29 spelt-loaf|30 spelt-tin|31 emmer|32 walnut|33 onion|34 toast|35 baguette|36 ciabatta|37 flatbread|38 walkers|39 half-loaf|40 spelt-tin|41 croissant|42 choc-croissant|43 almond-croissant|44 nut-swirl|45 cinnamon|46 sultana-swirl|47 custard-pretzel|48 quark-cherry|49 turnover|50 quark-pastry|51 streusel|52 nut-corner|53 pigs-ear|54 american|55 plait|56 nut-plait|57 d-rosehip|58 d-raspberry|59 d-vanilla|60 d-choc|61 d-egg|62 apple-streusel|63 cheesecake|64 cherry-streusel|65 butter-slice|66 bee-sting|67 danube|68 black-forest|69 hazel-cake|70 mandarin-cake|71 poppy-streusel|72 hazel-cake|73 lemon-loaf|74 marble-loaf|75 ring-cake|76 fruit-flan|77 cheesecake|78 whole-forest|79 eclair|80 cream-puff|81 r-ham|82 r-salami|83 r-cheese|84 r-tomato|85 stick-egg|86 r-meat|87 wiener|88 pizza|89 onion-tart|90 quiche|91 flambee|92 pocket|93 rusks|94 coffee|95 cappuccino|96 latte|97 espresso|98 hot-choc|99 tea|100 b-juice|101 b-spritz|102 b-water|103 b-cola|104 biscuits|105 crescents|106 rusks|107 muesli|108 crisps|109 crumbs|110 rosehip-jar|111 honey|112 starter|113 stollen-s|114 stollen|115 stollen-m|116 fruit-bread|117 gingerbread|118 stars|119 macaroons|120 yeast-man|121 milk-roll|122 new-year|123 pig|124 plait|125 fritters|126 stollen-s|127 plait|128 fruit-flan|129 fruit-flan|130 rhubarb|131 strawberry|132 cherry-streusel|133 baguette|134 lye-stick|135 new-year|136 onion|137 cheese-stick|138 whole-roll|139 plait|140 nut-swirl|141 crescents").split("|").reduce((o, s) => { const [a, b] = s.split(" "); o[a] = b; return o; }, {});
  K.picOf = (id) => PICT[id] ?? "plain";
  const Z = { rolls: .95, lye: 1.05, loaves: 1.28, sweet: 1, cakes: 1.08, snacks: 1.08, gifts: 1.08, drinks: 1.1 };
  const SHELF = [["rolls", "lye", "loaves", "snacks", "drinks"], ["sweet", "cakes", "gifts"]];
  // places on the counter never change: what sells most stands first in its group
  const order = {}; for (const g of K.groups) order[g] = D.products.filter((p) => p.group === g && K.nowOn(p)).sort((a, b) => K.four(b.id).sold - K.four(a.id).sold).map((p) => p.id);
  K.best = (g) => order[g]; K.onCounter = () => sum(K.groups, (g) => order[g].length);

  /* five questions to the same shelves */
  const doughnuts = () => K.planSum((p) => K.dough(p.id));
  const LENS = K.LENS = {
    today: { name: "This morning", unit: 10, word: (u) => `One picture is ${u} pieces`, val: (p) => (/drinks|gifts/.test(p.group) ? null : K.out(p.id)), fmt: (v) => `${n(v)} baked`, rail: (v, g) => (g === "gifts" || g === "drinks" ? "from the store" : n(v)),
      head: () => { const t = sum(K.first, (f) => f.taken), u = sum(K.first, (f) => f.usual); return [`${n(sum(K.outIds, (id) => K.out(id)))} pieces baked this morning`, `Both rounds have left. ${e(t)} in the tills by 07:00, ${e(u)} on an ordinary Wednesday. <button class="link" data-go="plan:today">More of the morning</button>`]; },
      flags: () => [[2, "Eight were short for the hospital"], [57, `${n(sum(K.outIds.filter(K.dough), (id) => K.out(id)))} doughnuts, tomorrow ${n(doughnuts())}`]] },
    tomorrow: { name: "Tomorrow", unit: 10, word: (u) => `One picture is ${u} pieces`, val: (p) => (K.plan.has(p.id + "M") || K.plan.has(p.id + "C") || K.plan.has(p.id + "B") ? K.total(p.id) : null), fmt: (v) => `${n(v)} pieces`, rail: (v, g) => (g === "gifts" || g === "drinks" ? "from the store" : n(v)),
      head: () => [`${n(K.planSum())} pieces for New Year’s Eve`, `${n(doughnuts())} doughnuts, ${n(sum(K.planIds, (id) => K.dough(id) ? sum(["M", "C", "S", "B"], (pl) => (K.plan.get(id + pl)?.preordered || 0) + K.extraPre(id, pl)) : 0))} of them ordered. ${K.S.handed ? `The list is with the bakehouse since ${K.S.handed}.` : "Shops close at 13:00, the café at 14:00."}`],
      flags: () => { const f = [], s = K.short(), jam = s.find((x) => x.g === 83); if (jam) f.push([58, `Jam short: ${n(jam.need, 1)} kg needed, ${n(jam.store, 1)} there`, 1]); else if (K.S.extra[83]) f.push([58, "Jam comes from the cash-and-carry"]); else { const x = K.needs().get(83); f.push([58, `Raspberry jam: ${n(x.need, 1)} of ${n(x.store, 1)} kg used up`, K.S.handed ? 0 : 1]); }
        const r = K.found.find((x) => x.kind === "out"); if (r) f.push([r.id, r.always ? `Always sold out on ${r.always.d.map((d) => K.WDL[d] + "s").join(" and ")}` : "Often sold out on Fridays and Saturdays"]); return f; } },
    sold: { name: "Yesterday", unit: 10, word: (u) => `One picture is ${u} pieces`, val: (p) => K.day(p.id, "sold", K.Y), fmt: (v) => `${n(v)} sold`, rail: (v) => n(v),
      head: () => { const t = K.taken(K.YESTERDAY), u = K.usual(K.YESTERDAY); return [`${e(t)} taken yesterday`, `${n(Math.abs(1 - t / u) * 100)} % ${t < u ? "less" : "more"} than on an ordinary Tuesday before Christmas. ${K.pl(sum(D.products, (p) => K.day(p.id, "sold", K.Y)), "piece")} sold, business customers included.`]; },
      flags: () => { const u = [], T = [35, 28, 21, 14].map((k) => K.Y - k); for (const p of D.products) { const a = K.day(p.id, "sold", K.Y, ["M", "C", "S"]), b = sum(T, (i) => K.day(p.id, "sold", i, ["M", "C", "S"])) / 4; if (b > 15) u.push([p.id, a - b, a, b]); } u.sort((a, b) => a[1] - b[1]); return [u[0], K.last(u)].map((x) => [x[0], `${n(x[2])} in the shops, ${n(x[3])} on other Tuesdays`]); } },
    back: { name: "Came back", unit: 1, word: () => "One picture is one piece", val: (p) => K.dayBack(p.id, K.Y), fmt: (v) => `${n(v)} came back`, rail: (v) => n(v),
      head: () => { const b = sum(D.products, (p) => K.dayBack(p.id, K.Y)), g = sum(D.products, (p) => K.day(p.id, "given", K.Y)), s = sum(D.products, (p) => (p.group === "drinks" || p.group === "gifts" ? 0 : K.day(p.id, "sold", K.Y))), c = sum(D.products, (p) => K.dayBack(p.id, K.Y) * p.cost); return [`${K.pl(b, "piece")} came back yesterday`, `${n((b / (b + s)) * 100, 1)} of 100 baked. They cost ${e(c)} to make; ${n(g)} were given away, the rest was thrown out.`]; },
      flags: () => { const u = D.products.map((p) => [p.id, K.dayBack(p.id, K.Y) * p.cost, K.dayBack(p.id, K.Y), K.day(p.id, "sold", K.Y)]).sort((a, b) => b[1] - a[1]), q = K.found.find((x) => x.kind === "back"); const f = [[u[0][0], `${u[0][2]} of ${u[0][2] + u[0][3]} back, ${e(u[0][1])}`]]; if (q) f.push([q.id, `Station: ${n(K.backRate(q.id, q.pl, K.WK.indexOf("2026-09-07"), K.W1))} of 100 back since September`]); return f; } },
    left: { name: "What it leaves", unit: 200, word: (u) => `One picture is ${e(u)}`, val: (p) => K.four(p.id).left, fmt: (v) => `leaves ${e(v)}`, rail: (v) => e(v),
      head: () => [`${e(sum(D.products, (p) => K.four(p.id).left))} left in four weeks`, `After goods and bakehouse work, ${K.d(K.WK[K.W0])} to ${K.d(K.add(K.WK[K.W1], -1))}. Shop staff, oven and rent still come off, so this is not profit.`],
      flags: () => { const u = D.products.filter(K.nowOn).map((p) => [p, K.four(p.id)]).sort((a, b) => b[1].left - a[1].left), w = u.filter(([p, f]) => f.sales > 800).sort((a, b) => a[1].left / a[1].sales - b[1].left / b[1].sales)[0]; return [[u[0][0].id, `The most: ${e(u[0][1].left)}`], [w[0].id, `Least for its price: ${n((w[1].left / w[1].sales) * 100)} %`]]; } },
  };
  K.ui.lens = "tomorrow";
  K.acts.lens = (a) => { K.ui.lens = a; K.render(); drop(); };

  /* the first view */
  function waits() {
    const rows = K.decOpen().map((d) => ({ at: d.by, go: "decide:" + d.id, title: d.title, say: d.options[d.suggest][0], d }));
    for (const o of K.ordersDue?.() ?? []) if (o.by.slice(0, 10) === K.TODAY && !K.S.orders[o.s.id]) rows.push({ at: o.by, go: "order:" + o.s.id, title: `Order from ${o.s.name}`, say: o.words });
    for (const l of Object.entries(K.S.letters)) if (l[1].state === "open") rows.push({ at: K.TODAY + " 07:30", go: "letter:" + l[0], title: "A letter waits for your signature", say: K.letterTo?.(l[0]) ?? "" });
    return rows.sort((a, b) => (a.at.length > 10 ? a.at : a.at + " 23") < (b.at.length > 10 ? b.at : b.at + " 23") ? -1 : 1);
  }
  K.waits = waits;
  const at = (s) => (s.length > 10 ? s.slice(11) : s.slice(0, 10) === K.TODAY ? "today" : s.slice(0, 10) === K.TOMORROW ? "tomorrow" : K.d(s, false));
  // one tray for each group: yesterday against four Tuesdays before Christmas, what came back, and one thing worth a look
  const YI = K.Y, SAME = [14, 21, 28, 35].map((k) => YI - k), SIZE = { rolls: .8, lye: .86, loaves: 1, sweet: .82, cakes: 1, snacks: .9, gifts: .8, drinks: .84 };
  K.tray = (g) => { const ps = D.products.filter((p) => p.group === g), sold = sum(ps, (p) => K.day(p.id, "sold", YI)), back = sum(ps, (p) => K.dayBack(p.id, YI)), was = sum(SAME, (i) => sum(ps, (p) => K.day(p.id, "sold", i))) / 4, wasB = sum(SAME, (i) => sum(ps, (p) => K.day(p.id, "sold", i, ["B"]))) / 4, soldB = sum(ps, (p) => K.day(p.id, "sold", YI, ["B"]));
    return { g, ps, sold, back, was, change: (sold / was - 1) * 100, rate: back ? (back / (sold + back)) * 100 : null, look: look(g, ps, was - sold, wasB - soldB) }; };
  const short = (s) => s.replace(/,? (\d+ ?k?g|slice)$/, "");
  function look(g, ps, less, lessB) { // [what, what of it, where it leads]
    const fry = K.planIds.filter((id) => K.dough(id) && P.get(id).group === g); if (fry.length) return ["Doughnuts", `${n(sum(fry, K.total))} tomorrow`, "plan:doughnuts"];
    const f = K.found.filter((x) => x.always && P.get(x.id).group === g).sort((a, b) => b.always.of - a.always.of || b.weight - a.weight)[0]; if (f) return [short(P.get(f.id).name), `sold out ${f.always.of} of ${f.always.of} ${f.always.d.map((d) => K.WD[d]).join(", ")}`, "good:" + f.id];
    const end = ps.filter(K.endsTomorrow); if (end.length) return [K.pl(end.length, "good"), "end their season tomorrow", `goods:${g}.end`];
    const shut = D.customer_changes.filter((c) => c.effect === "none" && c.from <= K.TODAY).length; if (less > 20 && lessB > less / 2 && shut) return [K.pl(shut, "customer"), "closed this week", "customers:week"];
    return null; }
  K.endsTomorrow = (p) => p.status === "season, now" && String(p.season_or_end).endsWith(K.TOMORROW.slice(5));

  const row = (go, a, b, cls = "") => `<li><button class="ln ${cls}" data-go="${go}"><span>${a}</span><span class="v">${b}</span></button></li>`;
  K.views.counter = () => {
    const w = waits(), due = w.filter((x) => x.at.slice(0, 10) === K.TODAY).length, show = w.slice(0, Math.min(4, Math.max(3, due))), rest = w.slice(show.length), done = B.decisions.length - K.decOpen().length;
    const pre = [...D.preorders, ...K.S.newPre].filter((o) => o.pick_up === K.TOMORROW), dn = D.plan.filter((r) => K.dough(r.product)), ordered = sum(D.plan, (r) => r.preordered) + sum(K.S.newPre.filter((o) => o.pick_up === K.TOMORROW), (o) => sum(o.products, ([, c]) => c)), hs = B.hours_special.rows.find((h) => h[0] === K.TOMORROW), jam = K.needs().get(83), few = K.short().slice(0, 2);
    const t = K.taken(K.YESTERDAY), u = K.usual(K.YESTERDAY), dec = K.last(D.months), sup = K.openSup(), wages = !K.S.released.wages, owed = K.openCust();
    return `<section class="counter"><header class="day1"><h1>${K.wdl(K.TODAY)}, ${B.now?.slice(11, 16) ?? "07:10"}</h1><button class="today" data-go="plan:today">${esc(B.today.text)}</button></header>
      <div class="trays">${K.groups.map((g, i) => { const x = K.tray(g), [src, pw, ph] = TRAYS[g]; return `<div class="tray" style="--i:${i}"><button class="openg" data-go="goods:${g}" aria-label="${K.groupName[g]}: ${n(x.sold)} sold yesterday, ${K.spct(x.change)}${x.rate === null ? "" : `, ${K.pct(x.rate)} came back`}"></button><span class="onshelf" style="--s:${SIZE[g]}"><img alt="" src="${src}" width="${pw}" height="${ph}"></span>
        <div class="sign8"><h2>${K.groupName[g]}</h2><p class="sold"><b>${n(x.sold)}</b> sold</p><p class="chg"><b>${K.spct(x.change)}</b>${x.rate === null ? "" : `, ${K.pct(x.rate)} back`}</p>${x.look ? `<button class="worth" data-go="${x.look[2]}"><b>${esc(x.look[0])}</b> ${esc(x.look[1])}</button>` : ""}</div></div>`; }).join("")}</div>
      <p class="unit"><span>Sold yesterday, business customers included, against four Tuesdays before Christmas. Back: the share of all that was baked.</span><span>Invented bakery, machine-made pictures.</span></p></section>
    <section class="cols4">
      <div class="col"><h2>${w.length ? `<b class="dot"></b>` : ""}Waits for you<button class="more" data-go="decisions">${w.length ? `All ${w.length}` : "Decided"}</button></h2><ul class="ws">${show.map((x) => `<li><button class="w${x.at.slice(0, 10) === K.TODAY ? " now" : ""}" data-go="${x.go}"><time>${at(x.at)}</time><span class="slipnote">${esc(x.say)}</span><span class="wt">${esc(x.title)}</span></button></li>`).join("") || `<li class="none">Nothing waits. Good baking.</li>`}</ul>${rest.length || done ? `<ul>${row("decisions", rest.length ? `${rest.length} more, the next ${/^\d\d:/.test(at(rest[0].at)) ? "today " : ""}${at(rest[0].at)}` : `${done} decided`, done && rest.length ? `${done} decided` : "")}</ul>` : ""}</div>
      <div class="col"><h2>Tomorrow${hs ? ", " + esc(hs[1]).replace("'", "’") : ""}<button class="more" data-go="plan:all">The list</button></h2><ul>
        ${row("plan:all", `<b>${n(K.planSum())} pieces</b>`, K.S.handed ? `with the bakehouse` : `<b class="red-ink">your yes by 14:00</b>`)}
        ${row("plan:doughnuts", `<b>${n(K.planSum((p) => K.dough(p.id)))} doughnuts</b>`, `last year ${n(sum(dn, (r) => r.sold_last_year || 0))} sold`)}
        ${few.length ? few.map((x) => row("stock:" + x.g, `<b class="red-ink">${esc(K.G.get(x.g).name)} short</b>`, `${n(x.need, 1)} of ${n(x.store, 1)} ${K.G.get(x.g).unit}`)).join("") : row("stock:83", `<b>Raspberry jam</b>`, `needs ${n(jam.need, 1)} of ${n(jam.store, 1)} kg`)}
        ${row("plan:orders", `<b>${n(pre.length)} orders</b> to hand out`, `first ${pre.map((o) => o.time).sort()[0]}`)}</ul>${hs ? `<p class="tail">${n(ordered)} of the pieces are ordered. Market closes ${hs[2].slice(6)}, café ${hs[3].slice(6)}, ${K.S.stationShut ? "station shut" : `station ${hs[4].slice(6)}`}.</p>` : ""}</div>
      <div class="col"><h2>Money<button class="more" data-go="money">By month</button></h2><ul class="eur">
        ${row("money:bank", "On the account", e(K.balance()))}
        ${row("money:shops", `Tills yesterday <i>${K.spct((t / u - 1) * 100)}</i>`, e(t))}
        ${row("money:owed", `Owed to you <i>${K.pl(owed.length, "invoice")}</i>`, e(sum(owed, (i) => i.gross)))}
        ${row("money:pay", `To pay <i>${n(sup.length)}${wages ? " and wages" : " invoices"}</i>`, e(sum(sup, K.supDue) + (wages ? K.wagesDue : 0)))}
        ${row("money", `Left in December <i>so far</i>`, e(dec.left))}</ul><p class="tail">Before your own pay, taxes and loans.</p></div>
      <div class="col"><h2>Done without you<button class="more" data-go="log">All ${D.athena_log.length}</button></h2><ul class="dn">${K.newsFor(5).map((l) => row("log:" + l.time, esc(l.short), l.time.slice(0, 10) === K.TODAY ? l.time.slice(11) : K.WD[K.date(l.time).getDay()])).join("")}</ul></div>
    </section>`;
  };

  /* the same goods as piles: a screen behind, under Goods */
  K.shelves = () => { const L = LENS[K.ui.lens], [h, sub] = L.head(); return `<section class="shop"><header class="sh"><div><h2>${h}</h2><p class="sub">${sub}</p></div><div class="lens" role="group" aria-label="What the shelves show">${Object.entries(LENS).map(([k, l]) => `<button data-do="lens" data-a="${k}" data-k="lens-${k}"${k === K.ui.lens ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${l.name}</button>`).join("")}</div></header>
      <div class="case" id="case">${SHELF.map((_, i) => `<div class="shelf" data-i="${i}"><canvas></canvas><div class="hits"></div><div class="priceline"></div></div>`).join("")}</div>
      <p class="unit"><span id="unit"></span><span>Machine-made pictures, some stand for a similar kind.</span></p></section>`; };

  /* drawing the goods */
  const img = {}, seeded = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917)), ((s ^= s >>> 16) >>> 0) / 4294967296);
  let ready = null; const load = () => ready ??= Promise.all([...new Set(K.groups.flatMap((g) => order[g].map((id) => PICT[id])))].map((k) => { const i = new Image(); i.src = PICS[k]; img[k] = i; return i.decode().catch(() => { }); }));
  const PX = .44, PY = .32; // how close things lie in a heap: beside and above each other, in parts of their size
  function heaps(shelf, L, unit, s, room) { // -> groups with their heaps, and how wide it gets
    const gs = []; let W = 0;
    for (const g of shelf) { const hs = [], z = s * Z[g], T = Math.min(3, Math.floor((room - z) / (z * .42)) + 1), R = Math.max(1, Math.floor((room - z) / (z * PY)) + 1); let w = 0, one = [], tot = 0;
      const put = () => { // things that are there once stand in steps, the last ones in front
        for (let i = 0; i < one.length; i += T) { const col = one.slice(i, i + T); col.forEach((h, k) => { const q = col.length - 1 - k; hs.push({ ...h, x: w + (k % 2 ? z * .26 : 0) + k * z * .06, y: q * z * .42, b: 1, c: 1, z, front: k, one: 1, lead: k === 0 }); }); w += z * (T > 1 ? .8 : .86); } if (one.length) w += z * .24; one = []; };
      for (const id of order[g]) { const v = L.val(P.get(id)), ghost = v !== null && v <= 0, c = v === null || ghost ? 1 : Math.max(1, Math.round(v / unit)); tot += v || 0;
        if (c === 1) { one.push({ id, ghost }); continue; }
        let b = 1; const cap = (b) => { let q = 0; for (let k = 0; k < Math.min(b, R); k++) q += b - k; return q; }; while (cap(b) < c) b++;
        hs.push({ id, x: w, y: 0, b, c, z, ghost, front: 1, lead: true }); w += z * (.96 + (b - 1) * PX); }
      put(); gs.push({ g, hs, w, tot }); W += w; }
    return { gs, W };
  }
  const goodAt = {};
  function draw(p = 1, light = false) {
    const box = document.getElementById("case"); if (!box) return; const L = LENS[K.ui.lens], W = box.clientWidth, edge = parseFloat(getComputedStyle(box).paddingLeft), room = W - 2 * edge, night = document.documentElement.dataset.light === "night";
    const shelves = [...box.querySelectorAll(".shelf")], H = shelves[0].querySelector("canvas").clientHeight, gap = 26, top = 30;
    let unit = L.unit, s; const want = Math.min(48, H * .285); const fit = (s, u) => SHELF.every((sh) => heaps(sh, L, u, s, H - top).W + gap * (sh.length - 1) <= room);
    for (; ;) { let lo = 20, hi = Math.min(90, (H - top) * .7); for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; fit(m, unit) ? (lo = m) : (hi = m); } s = lo; if (s > want || unit >= 1000) break; unit = { 1: 2, 2: 5, 5: 10, 10: 20, 20: 25, 25: 50, 50: 100, 100: 200, 200: 250, 250: 500, 500: 1000 }[unit]; }
    const flags = light ? [] : L.flags(), dpr = Math.min(2, window.devicePixelRatio || 1);
    document.getElementById("unit").textContent = L.word(unit) + ", a lone one can be fewer. Press a thing to open it.";
    shelves.forEach((el, si) => {
      const cv = el.querySelector("canvas"), x2 = cv.getContext("2d"); cv.width = W * dpr; cv.height = H * dpr; x2.scale(dpr, dpr); x2.imageSmoothingQuality = "high";
      let sz = s; { let lo = s, hi = Math.min(s * 1.35, (H - top) * .7); for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; heaps(SHELF[si], L, unit, m, H - top).W + gap * (SHELF[si].length - 1) <= room ? (lo = m) : (hi = m); } sz = lo; }
      const { gs, W: used } = heaps(SHELF[si], L, unit, sz, H - top), all = sum(gs, (g) => g.hs.filter((h) => !h.one || h.lead).length), slack = (room - used) / 1, base = H - 7; let x = edge, hits = "", rail = "";
      for (const g of gs) { const mine = g.hs.filter((h) => h.lead).length, gw = g.w + slack * (mine / all), air = (gw - g.w) / (mine + 1), ox = x; let lead = 0; for (const h of g.hs) { if (h.lead) lead++; h.x += air * (lead - .35); }
        const items = g.hs.slice().sort((a, b) => b.y - a.y || a.x - b.x);
        for (const h of items) { const im = img[PICT[h.id]], rnd = seeded(h.id * 7919 + 13), bx = ox + h.x, hw = h.z * (.96 + (h.b - 1) * PX);
          x2.save(); x2.globalAlpha = h.ghost ? .08 : night ? .5 : .26; x2.translate(bx + hw / 2, base - h.y); x2.scale(hw * .56, h.z * .13); const gr = x2.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, "#000"); gr.addColorStop(.55, "rgba(0,0,0,.55)"); gr.addColorStop(1, "rgba(0,0,0,0)"); x2.fillStyle = gr; x2.fillRect(-1, -1, 2, 2); x2.restore();
          let rows = [], left = h.c; for (let k = 0; left > 0; k++) { const m = Math.min(left, h.b - k); rows.push(m); left -= m; }
          if (im?.naturalWidth) for (let k = rows.length - 1; k >= 0; k--) for (let i = 0; i < rows[k]; i++) { const o = (h.b - k - rows[k]) / 2, dx = bx + (i + k / 2 + o) * h.z * PX + (rnd() - .5) * h.z * .07 - h.z * .03, late = Math.max(0, Math.min(1, p * 2.1 - (k * .1 + (bx / W) * .6))), q = 1 - Math.pow(1 - late, 3), dy = base - h.y - h.z - k * h.z * PY + (rnd() - .5) * h.z * .05 - (1 - q) * 26; if (late <= 0) { rnd(); continue; }
            x2.save(); x2.globalAlpha = (h.ghost ? .22 : 1) * q; x2.translate(dx + h.z / 2, dy + h.z / 2); if (h.c > 1) x2.rotate((rnd() - .5) * .22); else rnd(); x2.drawImage(im, -h.z / 2, -h.z / 2 + h.z * .03, h.z, h.z); x2.restore(); }
          const hh = h.z * (1 + (rows.length - 1) * PY); goodAt[h.id] = { x: bx + hw / 2, y: base - h.y - hh, shelf: si, top: base - Math.max(...g.hs.map((q) => (Math.abs(q.x - h.x) < 190 ? q.y + q.z * (q.c === 1 ? 1 : 1 + PY * 3) : 0))) };
          hits += `<button class="hit" data-go="good:${h.id}" data-id="${h.id}" aria-label="${esc(P.get(h.id).name)}, ${h.ghost ? "none" : L.val(P.get(h.id)) === null ? "from the store" : L.fmt(L.val(P.get(h.id)))}" style="left:${bx.toFixed(1)}px;top:${(base - h.y - hh).toFixed(1)}px;width:${(h.c === 1 ? h.z * .8 : hw).toFixed(1)}px;height:${hh.toFixed(1)}px;z-index:${1 + (h.front || 0)}"></button>`; }
        rail += `<button data-go="goods:${g.g}" style="left:${x.toFixed(1)}px;width:${gw.toFixed(1)}px"><b>${K.groupName[g.g]}</b> <span>${L.rail(g.tot, g.g)}</span></button>`; x += gw; }
      if (light) return; el.querySelector(".hits").innerHTML = hits; el.querySelector(".priceline").innerHTML = rail; for (const b of el.querySelectorAll(".priceline button")) if (b.scrollWidth > b.clientWidth + 1) { const q = b.querySelector("span"); if (/^\D/.test(q.textContent)) q.remove(); if (b.scrollWidth > b.clientWidth + 1) b.classList.add("tight"); const r = b.querySelector("span"); if (r && r.getBoundingClientRect().right > b.getBoundingClientRect().right - 2) r.remove(); }
      // signs stuck into the goods they speak of
      const mine = flags.filter((f) => goodAt[f[0]]?.shelf === si).sort((a, b) => goodAt[a[0]].x - goodAt[b[0]].x); let end = 0;
      for (const [id, words, red] of mine) { const a = goodAt[id], b = document.createElement("button"); b.className = "stick" + (red ? " red" : ""); b.dataset.go = "good:" + id; b.innerHTML = `<span>${esc(words)}</span>`; el.querySelector(".hits").append(b); const w = b.offsetWidth, lx = Math.max(edge, end + 10, Math.min(W - edge - w, a.x - 22)); b.style.left = lx + "px"; const ty = Math.max(0, Math.min(a.y, a.top) - 32); b.style.top = ty + "px"; b.style.setProperty("--spike", Math.max(8, a.x - lx) + "px"); b.style.setProperty("--len", Math.max(6, a.y - ty - 28 + 12) + "px"); end = lx + w; }
    });
  }
  let raf = 0; function drop() { cancelAnimationFrame(raf); load().then(() => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return draw(1); const t = performance.now(); const f = (now) => { const p = Math.min(1, (now - t) / 520); draw(p, p < 1); if (p < 1 && document.getElementById("case")) raf = requestAnimationFrame(f); }; draw(.001); raf = requestAnimationFrame(f); }); }
  let first = true; K.after.goods = (part) => { if (part !== "shelves") return void (first = true); if (first) { first = false; draw(0); drop(); } else load().then(() => draw(1)); };
  K.drawCounter = () => draw(1);
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { K.room(); draw(1); K.render(); }, 60); });
  // the name of a thing, on a sign, while the hand is over it
  const tip = (b) => { const h = document.querySelector(".hits .name"); h?.remove(); if (!b) return; const p = P.get(+b.dataset.id), L = LENS[K.ui.lens], v = L.val(p), s = document.createElement("span"); s.className = "stick name"; s.innerHTML = `<span><b>${esc(p.name)}</b> ${v === null ? "from the store" : v <= 0 ? "none" : L.fmt(v)}</span>`; b.parentNode.append(s); const W = b.parentNode.clientWidth, w = s.offsetWidth, x = b.offsetLeft + b.offsetWidth / 2, l = Math.max(12, Math.min(W - w - 12, x - 24)), t = Math.max(-6, b.offsetTop - 34); s.style.left = l + "px"; s.style.top = t + "px"; s.style.setProperty("--spike", x - l + "px"); s.style.setProperty("--len", Math.max(6, b.offsetTop - t - 16) + "px"); };
  document.addEventListener("pointerover", (ev) => { const b = ev.target.closest?.(".hit"); if (b) tip(b); else if (ev.target.closest?.(".case")) tip(null); }); document.addEventListener("focusin", (ev) => { if (ev.target.classList?.contains("hit") && ev.target.matches(":focus-visible")) tip(ev.target); });
  document.addEventListener("pointerout", (ev) => { if (ev.target.classList?.contains("hit") && !ev.relatedTarget?.closest?.(".hit")) tip(null); });
})();
