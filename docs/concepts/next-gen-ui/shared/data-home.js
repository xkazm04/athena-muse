"use strict";
// Vinohrady: pricing a flat for sale. Fictional flat, owner, listings and sales. Simulated.
// Coordinates are metres from 50.0753 N, 14.446 E (x east, y south), matching workspace-studies/map.js.
(globalThis.W ||= {}).home = (() => {
  const today = new Date(2027, 1, 24, 12);
  const subject = {
    name: "Your flat", area: 68, layout: "3+kk", floor: 3, lift: true, balcony: 5, renovated: 2022,
    condition: "Renovated", fee: 4350, x: 0, y: 0, penb: null,
  };

  // Asking prices on the portals today (fictional). rate: Kč per m². days: days listed.
  const comps = [
    ["slezska", "Slezská", -179, -105, 66, 156000, 2, false, 4, 9, "Renovated"],
    ["kladska", "Kladská", 127, 115, 72, 162000, 4, true, 7, 12, "Renovated"],
    ["moravska", "Moravská", -362, 100, 64, 151000, 1, false, 0, 23, "Good"],
    ["nitranska", "Nitranská", 319, -57, 69, 166000, 3, true, 6, 18, "Renovated"],
    ["luzicka", "Lužická", -85, 197, 67, 160000, 3, false, 5, 4, "Renovated"],
    ["manesova", "Mánesova", -464, -310, 74, 170000, 5, true, 9, 34, "Renovated"],
    ["slovenska", "Slovenská", 313, 307, 70, 153000, 2, false, 0, 15, "Good"],
    ["korunni", "Korunní", 564, -14, 65, 161000, 4, false, 4, 6, "Renovated"],
    ["francouzska", "Francouzská", -303, 258, 67, 148000, 2, false, 2, 41, "Good"],
    ["laubova", "Laubova", 278, -415, 71, 172000, 5, true, 6, 7, "Renovated"],
    ["rimska", "Římská", -600, -157, 62, 165000, 3, true, 3, 19, "Renovated"],
    ["polska", "Polská", -32, -369, 73, 168000, 4, true, 6, 27, "Renovated"],
  ].map(([id, name, x, y, area, rate, floor, lift, balcony, days, condition], i) => ({
    id, i, name, x, y, area, rate, floor, lift, balcony, days, condition,
    distance: Math.round(Math.hypot(x, y)), price: area * rate,
  }));
  const byId = Object.fromEntries(comps.map(c => [c.id, c]));

  // Adjustment rules. Each returns a factor that turns the comparable's rate into one for the subject s.
  // The build-up may correct the subject (floor, lift, size, balcony, condition), so rules take it as an argument.
  const floorValue = (floor, lift) => floor <= 1 ? -.04 : floor === 2 ? -.015 : lift ? (floor >= 5 ? .01 : 0) : floor === 3 ? -.02 : -.05;
  const balconyValue = m2 => (m2 > 0 ? .025 + .004 * Math.min(m2, 8) : 0);
  const conditionValue = c => (c === "Renovated" ? 0 : c === "Original" ? -.12 : -.06);
  const rules = [
    { id: "size", label: "Size", why: "Smaller flats ask more per m². Each is scaled to your size.",
      f: (c, s = subject) => Math.pow(c.area / s.area, .25) },
    { id: "floor", label: "Floor & lift", why: "Low floors and stairs without a lift lower the price.",
      f: (c, s = subject) => (1 + floorValue(s.floor, s.lift)) / (1 + floorValue(c.floor, c.lift)) },
    { id: "balcony", label: "Balcony", why: "A balcony adds about 2.5% plus 0.4% per m².",
      f: (c, s = subject) => (1 + balconyValue(s.balcony)) / (1 + balconyValue(c.balcony)) },
    { id: "condition", label: "Condition", why: "Flats in good but unrenovated condition ask about 6% less; original ones about 12%.",
      f: (c, s = subject) => (1 + conditionValue(s.condition)) / (1 + conditionValue(c.condition)) },
  ];
  // Weight: closer, more similar and fresher listings count more. A listing that sits for weeks is likely overpriced.
  const weightOf = (c, s = subject) => Math.exp(-c.distance / 420) * Math.exp(-Math.abs(c.area - s.area) / 10) * Math.exp(-c.days / 45);

  const sales = { count: 84, year: 2026, discount: .036, note: "Flats in Vinohrady sold a median 3.6% below their last asking price in 2026 (simulated sample of 84 sales)." };

  const wmean = (xs, ws) => xs.reduce((s, x, i) => s + x * ws[i], 0) / ws.reduce((s, w) => s + w, 0);
  const median = a => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };

  // excluded: array or Set of comparable ids. over: corrections to the subject from the build-up.
  function estimate(excluded = [], over) {
    const s = over ? { ...subject, ...over } : subject;
    const ex = new Set(excluded);
    const inc = comps.filter(c => !ex.has(c.id));
    if (!inc.length) return null;
    const w = inc.map(c => weightOf(c, s)), wsum = w.reduce((a, b) => a + b, 0);
    const rows = inc.map((c, k) => {
      const adj = {}; let r = c.rate;
      for (const rule of rules) { const f = rule.f(c, s); adj[rule.id] = f; r *= f; }
      return { ...c, adj, adjRate: r, weight: w[k], share: w[k] / wsum };
    });
    const naive = median(inc.map(c => c.rate));
    const steps = [];
    let prev = naive;
    const weighted = wmean(inc.map(c => c.rate), w);
    steps.push({ id: "weight", label: "Closer & fresher", why: "Nearby, similar and recently listed flats count more.", delta: weighted - prev, rate: weighted });
    prev = weighted;
    let rates = inc.map(c => c.rate);
    for (const rule of rules) {
      rates = rates.map((r, k) => r * rule.f(inc[k], s));
      const m = wmean(rates, w);
      steps.push({ id: rule.id, label: rule.label, why: rule.why, delta: m - prev, rate: m });
      prev = m;
    }
    const rate = prev;
    const sd = Math.sqrt(wmean(rows.map(r => (r.adjRate - rate) ** 2), w) + (rate * .012) ** 2);
    const z = 1.2816;
    const ask = rate * s.area;
    const est = {
      subject: s, included: inc.length, excluded: [...ex], rows, steps, naiveRate: naive, naive: naive * s.area,
      rate, ask, p10: (rate - z * sd) * s.area, p90: (rate + z * sd) * s.area,
      sale: ask * (1 - sales.discount),
    };
    est.list = recommend(est);
    // For each step, the comparables that move it most (for threads and highlights).
    est.drivers = Object.fromEntries(steps.map(s => {
      const score = r => s.id === "weight" ? r.share : Math.abs(r.adj[s.id] - 1) * r.share;
      return [s.id, [...rows].filter(r => s.id === "weight" || Math.abs(r.adj[s.id] - 1) > .004).sort((a, b) => score(b) - score(a)).slice(0, 4).map(r => r.id)];
    }));
    return est;
  }

  // List price strategy: premium over the fair asking estimate trades price against time.
  function strategy(list, est) {
    const premium = list / est.ask - 1;
    const dom = Math.max(6, 24 * Math.exp(11 * premium));
    const p60 = 1 / (1 + Math.exp((premium - .055) / .022));
    const discount = sales.discount + .5 * Math.max(0, premium);
    return { list, premium, dom, p60, sale: list * (1 - discount), discount };
  }
  function curve(est, from = est.ask * .93, to = est.ask * 1.1, n = 60) {
    return Array.from({ length: n + 1 }, (_, i) => strategy(from + (to - from) * i / n, est));
  }
  // Highest round price that still keeps an 85% chance of selling within 60 days.
  function recommend(est) {
    let best = Math.floor(est.ask * .95 / 10000) * 10000;
    for (let l = best; l < est.ask * 1.1; l += 10000) if (strategy(l, est).p60 >= .85) best = l;
    return best;
  }

  const photos = [
    { id: "living", room: "Living room", before: "livingRaw", after: "living", src: { before: "../../universal-ui/assets/livingRaw.webp", after: "../../universal-ui/assets/living.webp" },
      removed: ["Clothes on the sofa", "Blue backpack", "Three coffee cups", "Crumpled papers"], kept: ["Vase and plant", "Rust cushion"] },
    { id: "dining", room: "Kitchen and dining", before: "diningRaw", after: "dining", src: { before: "../../universal-ui/assets/diningRaw.webp", after: "../../universal-ui/assets/dining.webp" },
      removed: ["Plastic shopping bags", "Two water bottles", "Loose papers"], kept: ["Olive branches"] },
  ];
  const photoRule = "Walls, windows, fixtures, light and the view are unchanged. Only movable clutter was removed.";

  const copy = {
    cs: "Světlý byt 3+kk o ploše 68 m² ve 3. patře domu s výtahem, po rekonstrukci v roce 2022. Vysoké stropy, dubové parkety a balkon 5 m² do klidné ulice. Kuchyň s jídelním koutem, měsíční zálohy 4 350 Kč. Fotografie byly digitálně upraveny: odstraněny osobní věci.",
    en: "A bright 68 m² two-bedroom flat (3+kk) on the third floor with a lift, renovated in 2022. High ceilings, oak parquet and a 5 m² balcony over a quiet street. Kitchen with a dining area; monthly charges 4,350 Kč. Photos digitally decluttered: personal items removed.",
  };
  const highlights = ["68 m²", "3+kk", "3rd floor · lift", "Balcony 5 m²", "Renovated 2022"];
  const penb = {
    status: "missing",
    rule: "Czech sale ads must show the energy class. Without a certificate, the ad has to state class G.",
    fix: "An assessor can issue the certificate in about a week (est. 4,500 Kč).",
  };
  const portals = [
    { id: "sreality", name: "Sreality.cz", fee: 1290, reach: "Largest audience", share: .62, buyers: "Most buyers start here" },
    { id: "bezrealitky", name: "Bezrealitky.cz", fee: 990, reach: "Direct from owners", share: .27, buyers: "Buyers avoiding agents' fees" },
    { id: "idnes", name: "Reality.iDNES.cz", fee: 790, reach: "News readers", share: .11, buyers: "Mostly repeats the other two" },
  ];
  // What a seller may already have. A missing paper adds a step to the plan; some steps need a signature.
  const papers = [
    { id: "penb", label: "Energy certificate", short: "Certificate", sub: "PENB · every sale ad must show its class",
      step: { label: "Energy assessor", who: "An assessor visits", days: 7, cost: 4500, gate: "Booking shares your phone number", note: "The ad states class G until it arrives." } },
    { id: "extract", label: "Ownership extract", short: "Extract", sub: "Land registry · lawyers ask for it",
      step: { label: "Ownership extract", who: "You, at a CzechPOINT counter", days: 1, cost: 100, note: "It needs your ID, so I can't fetch it for you." } },
    { id: "plan", label: "Floor plan", short: "Floor plan", sub: "Most buyers skip ads without one",
      step: { label: "Floor plan", who: "I draw it", days: 0, cost: 0, note: "From the plan you confirmed." } },
    { id: "photos", label: "Photos", short: "Photos", sub: "4 on your phone, 2 rooms",
      step: { label: "Photographer", who: "A photographer visits", days: 3, cost: 3500, gate: "Booking shares your address", note: "The listing waits for the photos." } },
    { id: "svj", label: "Building papers", short: "Building papers", sub: "Owners' association: charges, repair fund",
      step: { label: "Building papers", who: "The building manager", days: 5, cost: 0, gate: "I draft the request; you send it", note: "Buyers ask before they reserve." } },
  ];
  // Price against speed: five list prices as a premium over the fair asking price; "balanced" is the recommendation.
  const stops = est => [
    { v: "fast", short: "Fast", label: "Sell fast", prem: -.0125 },
    { v: "fair", short: "Fair", label: "At the fair price", prem: 0 },
    { v: "balanced", short: "Balanced", label: "Good price, within two months", list: est.list },
    { v: "high", short: "High", label: "Higher price, more time", prem: .036 },
    { v: "top", short: "Top", label: "Top price, I can wait", prem: .055 },
  ].map(s => { const list = s.list ?? Math.round(est.ask * (1 + s.prem) / 10000) * 10000; return { ...s, list, st: strategy(list, est) }; });
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + Math.round(n)); return x; };

  const sources = [
    { id: "brief", label: "Your notes", meta: "Flat details · 2 rooms photographed" },
    { id: "portals", label: "Portals", meta: "12 asking prices within 700 m" },
    { id: "sales", label: "Sales records", meta: "84 sales in 2026 · simulated" },
    { id: "photos", label: "Photos", meta: "4 images" },
    { id: "map", label: "Map", meta: "© OpenStreetMap contributors" },
  ];
  const changes = [
    { when: "Mon", text: "Kladská lowered its asking price by 2%.", kind: "info" },
    { when: "Tue", text: "Lužická was listed at 160\u00a0000 Kč/m², 200 m away.", kind: "info" },
    { when: "Today", text: "Francouzská has been listed for 41 days without a sale.", kind: "bad" },
  ];
  // Place labels in map metres; positions are approximate.
  const places = [
    { label: "Náměstí Míru", x: -700, y: -58, anchor: "start" },
    { label: "Jiřího z Poděbrad", x: 330, y: -322 },
    { label: "Riegrovy sady", x: -290, y: -462 },
    { label: "Vinohradská", x: -120, y: -226, street: true },
    { label: "Korunní", x: -330, y: -40, street: true },
  ];

  return { today, subject, comps, byId, rules, weightOf, sales, estimate, strategy, curve, recommend, stops, addDays, papers, photos, photoRule, copy, highlights, penb, portals, sources, changes, places };
})();
