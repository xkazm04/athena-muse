"use strict";
// Papertrail: which reader should file 2026 expenses? Fictional scans, labels and reader runs.
// Everything is generated from a fixed seed, so every load shows the same numbers. Simulated.
(globalThis.W ||= {}).ocr = (() => {
  const TOTAL = 1184, LABELLED = 60, REVIEW_SECONDS = 40, JANUARY = 164;

  // kind decides what an error costs: money errors change the return, records break matching,
  // cosmetic errors only look wrong. weight is used for the severity-weighted score.
  const fields = [
    { id: "issuer", label: "Issuer", kind: "cosmetic", weight: 1 },
    { id: "date", label: "Date", kind: "record", weight: 3 },
    { id: "ref", label: "Reference", kind: "record", weight: 2 },
    { id: "currency", label: "Currency", kind: "money", weight: 6 },
    { id: "net", label: "Net", kind: "money", weight: 8 },
    { id: "vat", label: "VAT", kind: "money", weight: 10 },
    { id: "total", label: "Total", kind: "money", weight: 10 },
    { id: "place", label: "Place", kind: "cosmetic", weight: 1 },
  ];
  const F = fields.length;
  const MONEY = fields.map(f => f.kind === "money");

  const methods = [
    { id: "tess", name: "Tesseract", short: "Tesseract", where: "This computer", leaves: false, msP50: 190, msP95: 340, costPer1k: 0,
      note: "Fast and free. Misses faint minus signs and mixes up 1, l and I." },
    { id: "cloud", name: "Cloud vision model", short: "Cloud model", where: "Cloud provider", leaves: true, msP50: 980, msP95: 1420, costPer1k: 4.2,
      note: "Reads handwriting well. Sometimes writes a total that is not on the page." },
    { id: "paddle", name: "PaddleOCR + checks", short: "PaddleOCR", where: "This computer", leaves: false, msP50: 430, msP95: 560, costPer1k: 0,
      note: "Checks that net + VAT = total, so it flags most of its own money misses." },
  ];
  const M = Object.fromEntries(methods.map((m, i) => [m.id, i]));

  const types = {
    slip: { label: "Thermal slip", defect: "Faded ink", share: .40, labelled: 20, card: .6, hand: .02 },
    invoice: { label: "Invoice", defect: "Thin grid", share: .25, labelled: 14, card: 0, hand: 0 },
    ticket: { label: "Rail ticket", defect: "Motion blur", share: .10, labelled: 7, card: .2, hand: 0 },
    credit: { label: "Credit note", defect: "Negative amounts", share: .03, labelled: 5, card: 0, hand: 0 },
    taxi: { label: "Taxi receipt", defect: "Handwriting", share: .09, labelled: 7, card: .8, hand: 1 },
    bill: { label: "Packing bill", defect: "Skewed scan", share: .13, labelled: 7, card: 0, hand: 0 },
  };

  // Error probability per field (issuer … place) and a multiplier per document type.
  const base = {
    tess: [.10, .05, .10, .05, .06, .07, .06, .10],
    cloud: [.02, .02, .04, .006, .012, .018, .03, .05],
    paddle: [.015, .01, .03, .005, .012, .016, .012, .015],
  };
  const typeMul = {
    tess: { slip: 2.0, invoice: 1.2, ticket: 2.2, credit: 1, taxi: 1.5, bill: 1.8 },
    cloud: { slip: 1.2, invoice: .8, ticket: 1.4, credit: 1, taxi: 1, bill: 1.1 },
    paddle: { slip: 1.3, invoice: 1, ticket: 1.6, credit: 1, taxi: 1.2, bill: 1.2 },
  };
  const handDateMul = { tess: 6, cloud: 1.5, paddle: 9 };
  // How confident each reader says it is when it is right, and when it is wrong.
  const conf = { tess: [.95, .025, .93, .04], cloud: [.962, .02, .70, .07], paddle: [.97, .016, .64, .13] };

  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const r = rng(2026);
  const normal = (mu, sd) => { const u = 1 - r(), v = r(); return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const clip = (x, a = .05, b = .995) => Math.min(b, Math.max(a, x));

  // The six exemplars from the earlier study, with the readings each reader really produced.
  const exemplars = [
    { type: "slip", locale: "en-IE", truth: ["Orbital", "08 Nov 26", "R-0836", "EUR", "42.00", "8.40", "50.40", "Dublin"],
      read: { tess: { 0: ["Orbita1", .91], 2: ["R-O836", .90] }, cloud: { 6: ["50.48", .81] }, paddle: {} },
      print: { name: "ORBITAL", sub: "Coffee & supplies", addr: "12 Dame St · Dublin 2", time: "09:14", lines: [["2 × Flat white", "7.00"], ["House beans 1 kg", "30.00"], ["Oat milk", "5.00"]], card: "VISA •••• 4417", vatLabel: "VAT 20%" } },
    { type: "invoice", locale: "de-AT", truth: ["Berg Büro", "11 Nov 26", "AT-3710", "EUR", "1,240.00", "248.00", "1,488.00", "Wien"],
      read: { tess: { 0: ["Berg Buro", .92], 4: ["124.00", .89], 6: ["1,468.00", .90] }, cloud: {}, paddle: { 5: ["248.80", .41] } },
      print: { name: "Berg Büro GmbH", addr: "Mariahilfer Str. 88 · 1070 Wien", lines: [["Schreibtisch Eiche", "1", "890,00"], ["Monitorarm", "2", "350,00"]], net: "1.240,00", vat: "248,00", total: "1.488,00", vatLabel: "USt 20 %" } },
    { type: "ticket", locale: "cs-CZ", truth: ["Sever", "13 Nov 26", "CZ-1481", "CZK", "400.00", "48.00", "448.00", "Praha"],
      read: { tess: { 2: ["CZ-I481", .88], 3: ["C2K", .86] }, cloud: { 2: ["CZ-1461", .83] }, paddle: { 2: ["CZ-148I", .74] } },
      print: { name: "SEVER", sub: "jízdenka · 2. třída", from: "Praha hl. n.", to: "Ústí n. L. hl. n.", time: "07:42", net: "400,00", vat: "48,00", total: "448,00", vatLabel: "DPH 12 %" } },
    { type: "credit", locale: "en-GB", truth: ["Fern Ltd", "17 Nov 26", "CN-621", "GBP", "−90.00", "−18.00", "−108.00", "Bristol"],
      read: { tess: { 4: ["90.00", .94], 5: ["18.00", .93], 6: ["108.00", .94] }, cloud: {}, paddle: { 6: ["108.00", .38] } },
      print: { name: "Fern Ltd", addr: "4 Harbour Walk · Bristol BS1 5LJ", against: "INV-3302", lines: [["3 × Terracotta planter, returned", "−90.00"]], vatLabel: "VAT 20%" } },
    { type: "taxi", locale: "fr-FR", truth: ["Taxi Bleu", "23 Nov 26", "TX-7012", "EUR", "65.00", "6.50", "71.50", "Lyon"],
      read: { tess: { 1: ["28 Nov 26", .87], 7: ["Lvon", .85] }, cloud: {}, paddle: { 1: ["28 Nov 26", .58] } },
      print: { name: "TAXI BLEU", sub: "Licence 69-0412", trip: "Part-Dieu → Saint-Exupéry", hand: "23/11/26", tip: "5,00", net: "65,00", vat: "6,50", total: "71,50", vatLabel: "TVA 10 %", card: "CB •••• 9021" } },
    { type: "bill", locale: "pl-PL", truth: ["Most", "25 Nov 26", "PL-0028", "PLN", "870.00", "200.10", "1,070.10", "Kraków"],
      read: { tess: { 7: ["Krakow", .90] }, cloud: { 7: ["Krakow", .79] }, paddle: {} },
      print: { name: "MOST sp. z o.o.", addr: "ul. Długa 14 · 31-147 Kraków", lines: [["Karton 60×40", "40", "348,00"], ["Taśma pakowa", "60", "522,00"]], net: "870,00", vat: "200,10", total: "1 070,10", vatLabel: "VAT 23%" } },
  ];

  // Monthly volumes for 2026. January is the batch waiting to run.
  const months = [164, 88, 97, 91, 102, 95, 78, 84, 99, 103, 96, 87];
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // Build all 1,184 documents. The first 60 are labelled; the first six are the exemplars.
  const typeIds = Object.keys(types);
  const labelledTypes = [];
  exemplars.forEach(e => labelledTypes.push(e.type));
  const quota = Object.fromEntries(typeIds.map(t => [t, types[t].labelled]));
  exemplars.forEach(e => quota[e.type]--);
  for (const t of typeIds) for (let k = 0; k < quota[t]; k++) labelledTypes.push(t);
  const monthOf = [];
  months.forEach((n, m) => { for (let k = 0; k < n; k++) monthOf.push(m); });
  // shuffle months deterministically so labelled docs come from across the year
  for (let i = monthOf.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [monthOf[i], monthOf[j]] = [monthOf[j], monthOf[i]]; }

  for (let k = 0; k < exemplars.length; k++) {
    const j = monthOf.findIndex((m, idx) => idx >= exemplars.length && m === 10);
    [monthOf[k], monthOf[j]] = [monthOf[j], monthOf[k]];
  }
  function pickType() { let x = r(); for (const t of typeIds) { x -= types[t].share; if (x <= 0) return t; } return "slip"; }
  const docs = [];
  for (let i = 0; i < TOTAL; i++) {
    const ex = exemplars[i];
    const type = ex ? ex.type : i < LABELLED ? labelledTypes[i] : pickType();
    const T = types[type];
    const q = ex ? 1 : .6 + r() * 1.0;
    const doc = { i, type, labelled: i < LABELLED, exemplar: !!ex, month: monthOf[i], hand: T.hand >= 1 || r() < T.hand, card: r() < T.card, runs: {} };
    if (ex) doc.card = !!ex.print.card;
    for (const m of methods) {
      const ok = new Array(F), c = new Array(F);
      for (let f = 0; f < F; f++) {
        let p = base[m.id][f] * typeMul[m.id][type] * q;
        if (f === 1 && doc.hand) p *= handDateMul[m.id];
        ok[f] = r() >= Math.min(.95, p);
      }
      if (type === "credit") {
        if (m.id === "tess") for (const f of [4, 5, 6]) if (r() < .85) ok[f] = false;
        if (m.id === "paddle" && r() < .4) ok[6] = false;
      }
      const [mc, sc, me, se] = conf[m.id];
      for (let f = 0; f < F; f++) c[f] = ok[f] ? clip(normal(mc, sc)) : clip(normal(me, se), .05, .97);
      // PaddleOCR's arithmetic check: if one or two money fields are wrong, the sum no longer
      // adds up and it marks them unsure. All three wrong together can still slip through.
      if (m.id === "paddle") {
        const wrong = [4, 5, 6].filter(f => !ok[f]);
        if (wrong.length && wrong.length < 3) for (const f of wrong) if (r() < .9) c[f] = clip(normal(.42, .08));
      }
      if (ex) {
        for (let f = 0; f < F; f++) { ok[f] = true; c[f] = clip(normal(mc, sc * .6), .9, .995); }
        for (const [f, [, cf]] of Object.entries(ex.read[m.id])) { ok[+f] = false; c[+f] = cf; }
      }
      doc.runs[m.id] = { ok, conf: c, min: Math.min(...c) };
    }
    docs.push(doc);
  }
  const labelled = docs.slice(0, LABELLED);

  // Calibration: on the labelled set, how often is a field wrong at each confidence?
  const BINS = [0, .5, .7, .8, .88, .94, .97, 1.0001];
  const binOf = x => { for (let b = 0; b < BINS.length - 1; b++) if (x < BINS[b + 1]) return b; return BINS.length - 2; };
  const calib = {};
  for (const m of methods) {
    const n = new Array(BINS.length - 1).fill(0), e = new Array(BINS.length - 1).fill(0);
    for (const d of labelled) for (let f = 0; f < F; f++) { const b = binOf(d.runs[m.id].conf[f]); n[b]++; if (!d.runs[m.id].ok[f]) e[b]++; }
    calib[m.id] = n.map((k, b) => ({ lo: BINS[b], hi: Math.min(1, BINS[b + 1]), n: k, errors: e[b], rate: (e[b] + .3) / (k + 1) }));
  }
  // Expected errors in a document if it were accepted without a look, from that calibration.
  for (const d of docs) for (const m of methods) {
    const run = d.runs[m.id];
    let all = 0, money = 0, weighted = 0;
    for (let f = 0; f < F; f++) { const p = calib[m.id][binOf(run.conf[f])].rate; all += p; weighted += p * fields[f].weight; if (MONEY[f]) money += p; }
    Object.assign(run, { expAll: all, expMoney: money, expWeighted: weighted });
  }

  // Measured on the 60 labelled documents (480 fields): no estimate involved.
  function measured(mid) {
    const perField = fields.map(() => 0);
    let right = 0, money = 0, silentMoney = 0, weightedLost = 0, weightedAll = 0;
    for (const d of labelled) {
      const run = d.runs[mid];
      for (let f = 0; f < F; f++) {
        weightedAll += fields[f].weight;
        if (run.ok[f]) { right++; perField[f]++; }
        else { weightedLost += fields[f].weight; if (MONEY[f]) { money++; if (run.conf[f] >= .9) silentMoney++; } }
      }
    }
    return { exact: right / (LABELLED * F), right, fields: LABELLED * F, perField: perField.map(v => v / LABELLED), moneyErrors: money, silentMoney, weighted: 1 - weightedLost / weightedAll };
  }

  // Accept a document without review when every field is at or above the threshold.
  function evaluate(mid, t, set = docs) {
    let auto = 0, money = 0, all = 0;
    for (const d of set) { const run = d.runs[mid]; if (run.min >= t) { auto++; money += run.expMoney; all += run.expAll; } }
    const review = set.length - auto, m = methods[M[mid]];
    return { docs: set.length, auto, review, reviewHours: review * REVIEW_SECONDS / 3600, money, all, cost: set.length * m.costPer1k / 1000, leaves: m.leaves ? set.length : 0 };
  }

  // Athena's route: PaddleOCR on this computer first. Handwritten or unsure scans go to the cloud
  // model with card numbers masked (unless cloud is off). Whatever is still unsure comes to you.
  function route(t, { cloud = true, set = docs } = {}) {
    const out = { docs: set.length, local: 0, cloud: 0, cloudAuto: 0, review: 0, handToCloud: 0, masked: 0, money: 0, all: 0, path: new Uint8Array(set.length) };
    set.forEach((d, k) => {
      const p = d.runs.paddle, c = d.runs.cloud;
      if (!d.hand && p.min >= t) { out.local++; out.money += p.expMoney; out.all += p.expAll; out.path[k] = 0; return; }
      if (!cloud) { out.review++; out.path[k] = 2; return; }
      out.cloud++; if (d.hand) out.handToCloud++; if (d.card) out.masked++;
      if (c.min >= t) { out.cloudAuto++; out.money += c.expMoney; out.all += c.expAll; out.path[k] = 1; }
      else { out.review++; out.path[k] = 2; }
    });
    out.filed = out.local + out.cloudAuto;
    out.reviewHours = out.review * REVIEW_SECONDS / 3600;
    out.cost = out.cloud * methods[M.cloud].costPer1k / 1000;
    out.minutesLocal = set.length * methods[M.paddle].msP50 / 60000;
    return out;
  }

  // Review hours against money errors expected to reach the return, as the threshold moves.
  const T_STEPS = []; for (let t = .5; t <= .9951; t += .005) T_STEPS.push(+t.toFixed(3));
  function curve(id, opts) {
    return T_STEPS.map(t => { const e = id === "route" ? route(t, opts) : evaluate(id, t); return { t, hours: e.reviewHours, money: e.money, all: e.all }; });
  }

  const january = docs.filter(d => d.month === 0);
  const batch = (t, opts = {}) => route(t, { ...opts, set: january });

  const sources = [
    { id: "labels", label: "Labelled set", meta: "60 scans · 480 fields you checked" },
    { id: "inbox", label: "Expense inbox", meta: "1,184 scans from 2026" },
    { id: "runs", label: "Reader runs", meta: "3 readers × 60 scans" },
    { id: "rules", label: "Filing rules", meta: "VAT return · 2026" },
  ];

  // What changed since the reader last looked. Fictional.
  const changes = [
    { kind: "good", text: "You finished labelling 60 scans, 480 fields.", when: "Mon" },
    { kind: "", text: "Tesseract filed Fern’s credit note as a £108 purchase in the November draft.", when: "Tue" },
    { kind: "", text: "119 of the year’s scans are handwritten, mostly taxi receipts.", when: "Wed" },
    { kind: "ask", text: "January’s 164 scans are waiting to be read.", when: "Today" },
  ];

  // Facsimile markup for the six exemplars, shared by the build-up and the Use phase. Each field a reader
  // looks for is a box with data-f (its index in fields). mask: card numbers as the cloud model would get them.
  function paper(i, { mask = false } = {}) {
    const e = exemplars[i], p = e.print, T = e.truth;
    const fx = (f, s) => `<span class="fx" data-f="${f}" data-label="${fields[f].label}" data-ref="${fields[f].label} on the scan">${s}</span>`;
    const minus = s => s.replace(/^−/, '<i class="minus">−</i>');
    const row = (a, b, cls = "") => `<div class="row ${cls}"><span>${a}</span><span class="sp"></span><span>${b}</span></div>`;
    const card = s => `<span class="cardno${mask ? " masked" : ""}">${mask ? s.replace(/•••• \d{4}/, "████ ████") : s}</span>`;
    const addr = p.addr ? p.addr.replace(T[7], fx(7, T[7])) : "";
    switch (e.type) {
      case "slip": return `<div class="paper slip"><div class="c big">${fx(0, p.name)}</div><div class="c">${p.sub}</div><div class="c sm">${addr}</div><hr>
        <div class="row">${fx(1, T[1])}<span>&nbsp;${p.time}</span><span class="sp"></span>${fx(2, T[2])}</div><hr>
        ${p.lines.map(([a, b]) => row(a, b)).join("")}<hr>
        <div class="row"><span>Net</span><span class="sp"></span>${fx(4, T[4])}</div>
        <div class="row"><span>${p.vatLabel}</span><span class="sp"></span>${fx(5, T[5])}</div>
        <div class="row b"><span>TOTAL&nbsp;</span>${fx(3, "EUR")}<span class="sp"></span>${fx(6, T[6])}</div><hr>
        <div class="c sm">${card(p.card)}</div><div class="c sm">Thank you · see you soon</div></div>`;
      case "invoice": return `<div class="paper invoice"><div class="ih"><i class="logo"></i><div><b>${fx(0, p.name.replace(" GmbH", ""))} GmbH</b><small>${addr}</small></div></div>
        <div class="it">Rechnung</div>
        <div class="meta"><span>Rechnungsnr.</span>${fx(2, T[2])}<span>Datum</span>${fx(1, "11.11.2026")}<span>Kunde</span><span>Studio Kai · 4418</span></div>
        <table><tr><th>Bezeichnung</th><th>Menge</th><th>Betrag</th></tr>${p.lines.map(([a, q, b]) => `<tr><td>${a}</td><td>${q}</td><td>${b}</td></tr>`).join("")}</table>
        <div class="tot">${row("Netto", fx(4, p.net))}${row(p.vatLabel, fx(5, p.vat))}<div class="row b"><span>Gesamt&nbsp;</span>${fx(3, "EUR")}<span class="sp"></span>${fx(6, p.total)}</div></div>
        <div class="foot">IBAN AT61 1904 3002 3457 3201 · Zahlbar binnen 14 Tagen</div></div>`;
      case "ticket": return `<div class="paper ticket"><div class="band"><b>${fx(0, p.name)}</b><span>${p.sub}</span></div>
        <div class="route"><div><small>Z</small>${fx(7, "Praha")} hl. n.</div><div class="arr">→</div><div><small>Do</small>${p.to}</div></div>
        <div class="tmeta"><span>Datum</span>${fx(1, "13.11.2026")}<span>Odjezd</span><span>${p.time}</span><span>Doklad č.</span>${fx(2, T[2])}</div>
        <div class="tot">${row("Cena bez DPH", fx(4, p.net))}${row(p.vatLabel, fx(5, p.vat))}<div class="row b"><span>Celkem</span><span class="sp"></span>${fx(6, p.total)}&nbsp;${fx(3, "Kč")}</div></div>
        <div class="bar"></div></div>`;
      case "credit": return `<div class="paper credit"><div class="ch"><b>${fx(0, p.name)}</b><small>${addr}</small></div>
        <div class="ct">Credit note</div>
        <div class="meta"><span>No.</span>${fx(2, T[2])}<span>Date</span>${fx(1, T[1])}<span>Against</span><span>${p.against}</span></div>
        ${p.lines.map(([a, b]) => row(a, minus(b), "line")).join("")}
        <div class="tot">${row("Subtotal", fx(4, minus(T[4])))}${row(p.vatLabel, fx(5, minus(T[5])))}<div class="row b"><span>Total credit&nbsp;</span>${fx(3, "GBP")}<span class="sp"></span>${fx(6, minus(T[6]))}</div></div>
        <div class="foot">Refunded to the original card within 5 working days.</div></div>`;
      case "taxi": return `<div class="paper taxi"><div class="th"><b>${fx(0, p.name)}</b><span>${p.sub}</span><span>${fx(7, "Lyon")} · 04 72 10 86 86</span></div>
        <div class="row"><span>Date</span><span class="sp"></span>${fx(1, `<em class="hand">${p.hand}</em>`)}</div>
        <div class="row"><span>Reçu n°</span><span class="sp"></span>${fx(2, T[2])}</div>
        <div class="trip">${p.trip}</div>
        ${row("Montant HT", fx(4, p.net))}${row(p.vatLabel, fx(5, p.vat))}<div class="row b"><span>TTC</span><span class="sp"></span>${fx(6, p.total)}&nbsp;${fx(3, "€")}</div>
        <div class="row tip"><span>Pourboire</span><span class="sp"></span><em class="hand">${p.tip}</em></div>
        <div class="c sm">${card(p.card)} · Merci</div><i class="crease"></i></div>`;
      case "bill": return `<div class="paper bill"><div class="bh"><b>${fx(0, "MOST")} sp. z o.o.</b><small>${addr}</small></div>
        <div class="meta"><span>Rachunek nr</span>${fx(2, T[2])}<span>Data</span>${fx(1, "25.11.2026")}</div>
        <table><tr><th>Towar</th><th>szt.</th><th>Wartość</th></tr>${p.lines.map(([a, q, b]) => `<tr><td>${a}</td><td>${q}</td><td>${b}</td></tr>`).join("")}</table>
        <div class="tot">${row("Netto", fx(4, p.net))}${row(p.vatLabel, fx(5, p.vat))}<div class="row b"><span>Brutto</span><span class="sp"></span>${fx(6, p.total)}&nbsp;${fx(3, "PLN")}</div></div>
        <div class="foot">Dziękujemy · Kraków</div></div>`;
    }
    return "";
  }

  const story = {
    defaultThreshold: .9,
    reviewSeconds: REVIEW_SECONDS,
    creditNote: 3,
    // Plain statements the narration can quote. Computed, not typed.
    facts() {
      const t = measured("tess"), c = measured("cloud"), p = measured("paddle");
      return { tess: t, cloud: c, paddle: p, route: route(.9), jan: batch(.9) };
    },
  };

  return { TOTAL, LABELLED, JANUARY, REVIEW_SECONDS, fields, methods, M, types, exemplars, docs, labelled, january, months, MON, calib, BINS, measured, evaluate, route, curve, batch, T_STEPS, sources, changes, story, paper };
})();
