"use strict";
// The intakes of golden paths 2 to 5: the questions the prototype answers by looking at material rather than
// reading options (FRAMEWORK §5), with the material each one draws. A path's question keeps its kind for the
// golden engine (a multi stays a multi there); `intake` names the kind the person answers it with and what
// that kind puts on the stage. scripts/golden_buildup.mjs folds this into the daemon's copy of the paths.
//
// Ported from the prototype's flows (lumen/flows/art.js, ocr.js, hiring.js, home.js) and its fictional data
// (shared/data-*.js). Every person, place, scan and figure is invented; the curve is simulated and says so.
// A candidate's picture names a file of the project being built up (`file`), which the window shows when the
// project holds it; otherwise it stays a drawn plate.
window.W = window.W || {};
W.goldenIntakes = (() => {
  // ---------------------------------------------------------------- 2 art-direction (pick)
  const GUARDIANS = [
    { id: "grove", label: "Grovekeeper", detail: "Moss & ivory", file: "grovekeeper-simulated.webp", fields: { key: "A" } },
    { id: "ember", label: "Sunforged", detail: "Bronze & ember", file: "sunforged-simulated.webp", fields: { key: "B" } },
    { id: "tide", label: "Tideborn", detail: "Glacial crystal", file: "tideborn-simulated.webp", fields: { key: "C" } },
  ];
  const REACT = {
    view: "react",
    spots: {
      grove: [
        { id: "eye", label: "Turquoise eye", x: 0.51, y: 0.27 },
        { id: "shafts", label: "Light shafts", x: 0.78, y: 0.24 },
        { id: "antlers", label: "Antlers", x: 0.3, y: 0.1 },
      ],
      ember: [
        { id: "disc", label: "Sun disc", x: 0.73, y: 0.2 },
        { id: "visor", label: "Visor", x: 0.5, y: 0.22 },
        { id: "embers", label: "Ember sky", x: 0.18, y: 0.4 },
      ],
      tide: [
        { id: "crown", label: "Ice crown", x: 0.42, y: 0.1 },
        { id: "falls", label: "Waterfalls", x: 0.28, y: 0.55 },
        { id: "moon", label: "Moon", x: 0.8, y: 0.2 },
      ],
    },
    suggest: { verdicts: { grove: "keep", ember: "borrow", tide: "elsewhere" }, works: { grove: ["eye"], ember: ["disc"], tide: [] } },
    // one kept: pick it; none kept but something borrowed: combine; otherwise rank them
    resolve: [
      { counts: { keep: 1 }, value: "pick" },
      { counts: { keep: 0 }, min: { borrow: 1 }, value: "combine" },
      { value: "rank" },
    ],
    verdictWords: {},
  };
  const LENS = {
    view: "lens",
    subjectFrom: "decide",
    subject: "grove",
    lenses: {
      silhouette: { tag: "Silhouette", outline: true, note: "The outline alone, as it reads against the map" },
      bible: {
        tag: "Art bible v4",
        lines: [0.333],
        marks: [
          { x: 0.51, y: 0.27, label: "Eye on the upper third", item: "grove" },
          { x: 0.4, y: 0.84, label: "A traveller for scale", item: "grove" },
          { x: 0.5, y: 0.22, label: "Eye line under the visor", item: "ember" },
          { x: 0.55, y: 0.21, label: "Eye on the upper third", item: "tide" },
        ],
        note: "6 rules from the art bible v4",
      },
      roster: { tag: "Roster", outline: true, note: "Outline against 11 roster guardians" },
      recall: {
        tag: "Recall test",
        simulated: true,
        dots: 24,
        heat: [
          { x: 0.51, y: 0.27, r: 0.16, w: 0.9, label: "Eye", item: "grove" },
          { x: 0.3, y: 0.1, r: 0.12, w: 0.5, label: "Antlers", item: "grove" },
          { x: 0.73, y: 0.2, r: 0.18, w: 0.9, label: "Sun disc", item: "ember" },
          { x: 0.42, y: 0.1, r: 0.14, w: 0.7, label: "Ice crown", item: "tide" },
        ],
        note: "24 players, then a lineup of 12",
      },
    },
  };
  const SIZE = { view: "size", px: { icon: 64, hud: 128, full: 0 }, places: { icon: "World map", hud: "HUD", full: "Cut-in" } };
  // How each guardian reads at each size, and why.
  const READ = {
    grove: { icon: "fail", "icon.note": "Crown merges with the canopy", hud: "warn", "hud.note": "The eye carries; the antlers blur", full: "pass" },
    ember: { icon: "pass", "icon.note": "Disc frames the helm", hud: "pass", full: "pass" },
    tide: { icon: "warn", "icon.note": "Crown reads, face does not", hud: "pass", full: "pass" },
  };

  // ---------------------------------------------------------------- 3 vat-expenses (calibrate)
  const FIELDS = [
    { id: "issuer", label: "Issuer" }, { id: "date", label: "Date" }, { id: "ref", label: "Reference" }, { id: "currency", label: "Currency" },
    { id: "net", label: "Net" }, { id: "vat", label: "VAT" }, { id: "total", label: "Total" }, { id: "place", label: "Place" },
  ];
  // What the reader on this computer made of each scan: two fields are misread.
  const SCANS = [
    { id: "s0", label: "Orbital", detail: "Coffee slip",
      fields: { issuer: "Orbital", date: "08 Nov 26", ref: "R-0836", currency: "EUR", net: "42.00", vat: "8.40", total: "50.40", place: "Dublin" } },
    { id: "s3", label: "Fern Ltd", detail: "Credit note",
      fields: { issuer: "Fern Ltd", date: "17 Nov 26", ref: "CN-621", currency: "GBP", net: "−90.00", vat: "−18.00", total: "108.00", place: "Bristol" } },
    { id: "s4", label: "Taxi Bleu", detail: "Taxi receipt",
      fields: { issuer: "Taxi Bleu", date: "28 Nov 26", ref: "TX-7012", currency: "EUR", net: "65.00", vat: "6.50", total: "71.50", place: "Lyon" } },
  ];
  const sure = (over = {}) => ({ issuer: 0.98, date: 0.96, ref: 0.95, currency: 0.99, net: 0.97, vat: 0.96, total: 0.97, place: 0.95, ...over });
  const SAMPLES = {
    view: "samples",
    fields: FIELDS,
    conf: { s0: sure({ ref: 0.93 }), s3: sure({ total: 0.38 }), s4: sure({ date: 0.58, place: 0.92 }) },
    likely: { s3: { total: "−108.00" }, s4: { date: "23 Nov 26" } },
    hints: {
      s3: { total: "−90 − 18 makes −108. Did I lose a minus sign?" },
      s4: { date: "The date is handwritten. Is the second digit a 3 or an 8?" },
    },
    says: { s3: "A credit note from Fern Ltd. I'm unsure of one field.", s4: "A taxi receipt with a handwritten date. One field again." },
    print: {
      s0: { head: "ORBITAL", sub: "Coffee roasters · Dublin", lines: [["2 × Flat white", "7.00"], ["House beans 1 kg", "30.00"], ["Oat milk", "5.00"]], foot: "VISA •••• 4417" },
      s3: { head: "FERN LTD", sub: "Credit note · Bristol", lines: [["Returned: desk lamp", "−90.00"]], foot: "Credited to your account" },
      s4: { head: "TAXI BLEU", sub: "Lyon", lines: [["Part-Dieu → Croix-Rousse", "65.00"]], foot: "Date written by the driver" },
    },
    doubt: 0.9,
    floor: 0.9,
    ceil: 0.97,
    axis: 0.3,
    noun: { one: "scan", other: "scans" },
    reliability: [
      { label: "Issuer", v: 0.97 },
      { label: "Date", v: 0.91, note: "Handwritten dates are the weak spot (estimated)" },
      { label: "Total", v: 0.93, note: "Minus signs on credit notes (estimated)" },
      { label: "VAT", v: 0.96 },
    ],
  };
  const SCANS_A_YEAR = 1184, SECONDS_A_CHECK = 40;
  // One point of a simulated curve: the share of scans that come to you, and the wrong amounts that slip past.
  const point = (t, toYou, wrong) => {
    const scans = Math.round(SCANS_A_YEAR * toYou);
    const hours = Math.round((scans * SECONDS_A_CHECK) / 360) / 10;
    const w = Math.round(wrong * 10) / 10;
    return { t, x: hours, y: w, big: String(scans), unit: "scans come to you", lines: [`About ${hours} h of checking a year`, `≈${w} wrong amounts in the return, est.`] };
  };
  const series = (share, wrong) => Array.from({ length: 18 }, (_, k) => point(Math.round((0.8 + k * 0.01) * 100) / 100, share(k / 17), wrong(k / 17)));
  const CURVE = {
    view: "curve",
    at: { t80: 0.8, t90: 0.9, t97: 0.97 },
    series: [
      { id: "route", label: "With masked cloud help, simulated", pts: series(u => 0.12 + 0.79 * u ** 1.6, u => 0.4 + 9 * (1 - u) ** 2.2) },
      { id: "local", label: "On this computer only, simulated", ghost: true, pts: series(u => 0.25 + 0.75 * u ** 1.3, u => 0.9 + 10.1 * (1 - u) ** 1.9) },
    ],
    x: { label: "Your checking time, hours a year", max: 14, ticks: [0, 2, 4, 6, 8, 10, 12, 14], unit: " h" },
    y: { label: "Wrong amounts in the return, est.", max: 12, ticks: [0, 4, 8, 12] },
    stops: [{ t: 0.8, label: "Light" }, { t: 0.9, label: "Balanced" }, { t: 0.94, label: "Careful" }, { t: 0.96, label: "Strict" }],
    suggest: 0.9,
    digits: 2,
  };

  // ---------------------------------------------------------------- 4 onsite-shortlist (sort)
  // Athena's reason for where she put each card, the rules she never breaks, and where each criterion's evidence is read.
  const SORT = {
    items: [
      { id: "systems", label: "Systems design", detail: "Owns the billing API" },
      { id: "code", label: "Code quality", detail: "No QA before release" },
      { id: "collab", label: "Collaboration", detail: "Five teams call it" },
      { id: "ownership", label: "Ownership", detail: "On-call from month 6" },
    ],
    buckets: ["must", "nice", "off"],
    extra: {
      suggest: { must: ["systems", "code"], nice: ["collab"], off: ["ownership"] },
      never: [
        { label: "Rank the people", why: "I organize; you decide" },
        { label: "Age, photo or school", why: "Never read or shown" },
        { label: "Culture fit", why: "Name the behaviour" },
      ],
      pairs: { systems: ["work", "notes"], code: ["work"], collab: ["notes"], ownership: ["refs", "notes"] },
    },
  };

  // ---------------------------------------------------------------- 5 sell-flat (place)
  // Example listings nearby, metres from the flat (x east, y south).
  const COMPS = [
    ["slezska", "Slezská · 66 m²", -179, -105], ["kladska", "Kladská · 72 m²", 127, 115], ["moravska", "Moravská · 64 m²", -362, 100],
    ["nitranska", "Nitranská · 69 m²", 319, -57], ["luzicka", "Lužická · 67 m²", -85, 197], ["slovenska", "Slovenská · 70 m²", 313, 307],
    ["francouzska", "Francouzská · 67 m²", -303, 258], ["manesova", "Mánesova · 74 m²", -440, -300],
  ];
  const MAP = {
    box: [-470, -340, 940, 680],
    parks: ["M-470 -340L-250 -340L-270 -250L-470 -262Z", "M262 -340L404 -340L400 -252L266 -256Z"],
    streets: [
      { d: "M-470 -226L470 -204", major: true }, { d: "M-470 -44L470 -14", major: true }, { d: "M-470 -112L470 -92" }, { d: "M-470 92L470 104" },
      { d: "M-470 190L470 206" }, { d: "M-470 262L470 272" }, { d: "M-372 -340L-360 340" }, { d: "M-196 -340L-182 340" },
      { d: "M-58 -340L-50 340" }, { d: "M128 -340L140 340" }, { d: "M300 -340L316 340" },
    ],
    rings: [250, 500],
    labels: [
      { x: -120, y: -238, text: "Vinohradská", street: true }, { x: -300, y: -56, text: "Korunní", street: true },
      { x: 333, y: -290, text: "Jiřího z Poděbrad" }, { x: -380, y: -296, text: "Riegrovy sady" },
    ],
    footprint: "M-26 -17L24 -20L27 13L-23 16Z",
    aria: "Vinohrady, north up. Your building is marked; the dots are example listings nearby.",
    note: "Placed from your notes, on a map that ships with Athena. No map service sees the address.",
    credit: "Simplified streets · example data",
  };
  const PAPERS = [
    { id: "photos", label: "Photos", detail: "4 on your phone, 2 rooms",
      fields: { have: "I'll pick the best and tidy the clutter", step: "Photographer", when: "≈ 3 days · est. 3 500 Kč", gate: "Booking shares your address" } },
    { id: "cert", label: "Energy certificate", detail: "Every sale ad must show its class",
      fields: { have: "I'll read the class from your PDF", step: "Energy assessor", when: "≈ 7 days · est. 4 500 Kč", gate: "Booking shares your phone number" } },
    { id: "plan", label: "Floor plan", detail: "Most buyers skip ads without one",
      fields: { have: "I'll tidy it for the ad", step: "I draw it", when: "today · free" } },
  ];

  return {
    "art-direction": {
      decide: { kind: "pick", material: { items: GUARDIANS, verdicts: ["keep", "borrow", "elsewhere"], extra: REACT } },
      checks: { kind: "pick", material: { items: GUARDIANS, extra: LENS } },
      size: { kind: "pick", material: { items: GUARDIANS.map(g => ({ ...g, fields: { ...g.fields, ...READ[g.id] } })), extra: SIZE } },
    },
    "vat-expenses": {
      samples: { kind: "calibrate", material: { items: SCANS, extra: SAMPLES } },
      threshold: { kind: "calibrate", material: { items: [{ id: "year", label: "1,184 scans of 2026", detail: "The curve is calibrated on the scans you checked" }], extra: CURVE } },
    },
    "onsite-shortlist": {
      criteria: {
        kind: "sort",
        ask: "What matters for this role, and in what order?",
        why: "All five are read against this list, set before I read anyone. Order sets which gaps I ask first, never a score.",
        options: {
          systems: { short: "Systems", detail: "Interfaces other teams rely on" },
          code: { short: "Code", detail: "Tests that catch a regression" },
          collab: { short: "Teamwork", detail: "Works through disagreement" },
          ownership: { short: "Ownership", detail: "Has run what they built" },
        },
        material: SORT,
      },
    },
    "sell-flat": {
      pin: {
        kind: "place",
        short: "The flat",
        ask: "Is this your building, and which floor is the flat on?",
        material: {
          items: [{ id: "you", label: "Your building", group: "you", at: [0, 0] }, ...COMPS.map(([id, label, x, y]) => ({ id, label, group: "comp", at: [x, y] }))],
          extra: { view: "pin", pin: "you", changed: "fix", floors: { n: 6, at: 3, lift: true, ground: "Ground floor · shops" }, map: MAP },
        },
      },
      docs: {
        kind: "place",
        short: "Papers",
        ask: "Which of these do you already have?",
        why: "A sale needs a few papers. Anything missing becomes a step in the plan, not a blocker.",
        options: Object.fromEntries(PAPERS.map(p => [p.id, { detail: p.detail }])),
        material: { items: PAPERS, extra: { view: "papers" } },
      },
    },
  };
})();
