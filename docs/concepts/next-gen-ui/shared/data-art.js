"use strict";
// Eldervale: concept round 3 for the valley gate guardian. Fictional studio, people and playtest.
// Palettes were measured from the images (median cut, six colours). Attention maps are simulated.
(globalThis.W ||= {}).art = (() => {
  const artist = { name: "Noor Haddad", role: "Concept artist (contract)", channel: "Studio chat · #eldervale-art" };
  const due = "Fri 5 Mar";
  const round = 3;

  // The valley's colour script: temperate forest at dawn, plus the traveller's vermilion.
  const valleyScript = [
    { hex: "#26301a", name: "Canopy shadow" }, { hex: "#4f5d2c", name: "Moss" }, { hex: "#8b9450", name: "Sage" },
    { hex: "#c9c08a", name: "Mist gold" }, { hex: "#efe2b0", name: "Dawn light" }, { hex: "#b8452a", name: "Traveller" },
  ];

  // x, y as fractions of the portrait (1122 × 1402).
  const guardians = [
    { id: "grove", key: "A", name: "Grovekeeper", material: "Moss & ivory", faction: "Verdant", biome: "Temperate forest",
      img: { portrait: "../../universal-ui/assets/grove.webp", wide: "../../workspace-studies/assets/groveWide.webp", detail: "../../workspace-studies/assets/groveDetail.webp" },
      palette: ["#656638", "#343817", "#b5ae7e", "#82865b", "#a09761", "#ded09d"], share: [.24, .23, .15, .14, .12, .11], lum: .47,
      eye: [.51, .27], crown: [.5, .1], traveller: [.4, .84],
      valueSplit: .18, read64: "no", vfxMs: 1.8, vfxNote: "Hanging moss needs strand simulation at the gate",
      attention: [[.51, .27, .16, .62, "eye"], [.78, .14, .2, .55, "light shafts"], [.24, .6, .16, .42, "waterfall"], [.4, .84, .1, .5, "traveller"]],
      notes: {
        color: "Moss greens and ivory sit inside the valley’s colour script.",
        value: "Figure and canopy share the same mid values. The crown dissolves.",
        tiny: "At 64 px the antlers merge with the trees. Only the eye survives.",
        attention: "Attention splits between the eye and the light shafts.",
      } },
    { id: "ember", key: "B", name: "Sunforged", material: "Bronze & ember", faction: "Solar", biome: "Volcanic crags",
      img: { portrait: "../../universal-ui/assets/ember.webp", wide: "../../workspace-studies/assets/emberWide.webp", detail: "../../workspace-studies/assets/emberDetail.webp" },
      palette: ["#81341b", "#3b1e10", "#b85127", "#d16c38", "#8b4a29", "#f4a258"], share: [.23, .23, .15, .14, .14, .11], lum: .36,
      eye: [.5, .21], crown: [.52, .12], traveller: [.53, .82],
      valueSplit: .52, read64: "yes", vfxMs: .4, vfxNote: "Ember particles fit the budget",
      attention: [[.5, .21, .14, .95, "visor"], [.52, .15, .26, .7, "sun disc"], [.53, .82, .09, .45, "traveller"]],
      notes: {
        color: "Copper and ember. Far outside the valley’s greens.",
        value: "A dark helm against a bright disc. The strongest split of the three.",
        tiny: "Reads instantly at 64 px: disc, helm, visor.",
        attention: "Everything points at the visor. Clear, single focus.",
      } },
    { id: "tide", key: "C", name: "Tideborn", material: "Glacial crystal", faction: "Tidal", biome: "Polar fjord",
      img: { portrait: "../../universal-ui/assets/tide.webp", wide: "../../workspace-studies/assets/tideWide.webp", detail: "../../workspace-studies/assets/tideDetail.webp" },
      palette: ["#799fd2", "#384c70", "#4b77ad", "#a6b1de", "#6a80b1", "#cdd4f0"], share: [.2, .19, .19, .16, .14, .11], lum: .53,
      eye: [.55, .21], crown: [.55, .08], traveller: [.5, .82],
      valueSplit: .31, read64: "partly", vfxMs: 1.2, vfxNote: "Shoulder waterfalls are a heavy particle system",
      attention: [[.42, .1, .2, .72, "ice crown"], [.32, .55, .18, .58, "waterfalls"], [.8, .2, .08, .5, "moon"], [.58, .3, .08, .35, "eye"]],
      notes: {
        color: "Sapphire and silver. A cold palette made for the north.",
        value: "The crown separates; the face sinks into mid blue.",
        tiny: "The crown reads at 64 px. The eye is lost in shadow.",
        attention: "The crown and waterfalls pull focus away from the eye.",
      } },
  ];
  const byId = Object.fromEntries(guardians.map(g => [g.id, g]));

  // Build-up (pick intake): Athena's first read of round 3, offered as the suggestion, and the spots on each
  // portrait a reviewer can mark as working. x, y as fractions of the portrait.
  const reacts = { grove: "keep", ember: "borrow", tide: "elsewhere" };
  const spots = {
    grove: [{ id: "eye", label: "Turquoise eye", x: .51, y: .27 }, { id: "shafts", label: "Light shafts", x: .78, y: .24 }, { id: "antlers", label: "Antlers", x: .3, y: .1 }],
    ember: [{ id: "disc", label: "Sun disc", x: .73, y: .2 }, { id: "visor", label: "Visor", x: .5, y: .22 }, { id: "embers", label: "Ember sky", x: .18, y: .4 }],
    tide: [{ id: "crown", label: "Ice crown", x: .42, y: .1 }, { id: "falls", label: "Waterfalls", x: .28, y: .55 }, { id: "moon", label: "Moon", x: .8, y: .2 }],
  };
  const worksSuggest = { grove: ["eye"], ember: ["disc"], tide: [] };
  // How each frame reads at each size. 64 px matches the bible check below; the other sizes are Athena's
  // estimate from the same downsample, shown as "est.".
  const readAt = {
    grove: { 32: "fail", 48: "fail", 64: "fail", 128: "warn", full: "pass" },
    ember: { 32: "warn", 48: "pass", 64: "pass", 128: "pass", full: "pass" },
    tide: { 32: "fail", 48: "warn", 64: "warn", 128: "pass", full: "pass" },
  };

  // Six rules from the art bible, v4. pass | warn | fail. sec and text quote the bible (fictional).
  const rules = [
    { id: "eye", name: "One lit eye, upper third", label: "One lit eye in the upper third", short: "Lit eye",
      sec: "§3.2", text: "A gate guardian shows exactly one lit eye, in the upper third of the frame. Players read its intent from the eye at any distance.",
      r: { grove: ["pass", "Turquoise, at 27%"], ember: ["pass", "Narrow visor reads as one eye"], tide: ["warn", "Cyan eye sits in shadow"] } },
    { id: "traveller", name: "Traveller reads on the ground", label: "Vermilion traveller reads against the ground", short: "Traveller",
      sec: "§3.5", text: "The traveller’s vermilion cloak separates from the ground in every establishing frame, so players always find themselves.",
      r: { grove: ["pass", "Cloak pops against green"], ember: ["warn", "Cloak blends into the orange sky"], tide: ["pass", "Warm cloak on cold water"] } },
    { id: "read", name: "Reads at 64 px", label: "Silhouette reads at 64 px", short: "64 px read",
      sec: "§3.1", text: "The silhouette reads as this guardian at 64 px, the world-map icon size, where players meet it first.",
      r: { grove: ["fail", "Crown merges with the canopy"], ember: ["pass", "Disc frames the helm"], tide: ["warn", "Crown reads, face does not"] } },
    { id: "roster", name: "Distinct from the roster", label: "Distinct from the existing 11 guardians", short: "Distinct",
      sec: "§2.4", text: "No outline overlaps an existing guardian’s by 60% or more after alignment. Above that, players read two guardians as one.",
      r: { grove: ["pass", "Nearest: Old Stag, 38%"], ember: ["fail", "Ash Warden, 71% similar"], tide: ["pass", "Nearest: Frost Herald, 47%"] } },
    { id: "motif", name: "Faction motifs kept", label: "Faction motifs stay with their faction", short: "Motifs",
      sec: "§2.2", text: "Faction motifs stay with their faction: halos and discs with rings are Solar, antlers Verdant, ice crowns Tidal.",
      r: { grove: ["pass", "Antlers are Verdant"], ember: ["fail", "The halo belongs to the Solar faction"], tide: ["pass", "Ice crown is Tidal"] } },
    { id: "biome", name: "Fits the valley biome", label: "Matches the region: temperate valley at dawn", short: "Biome",
      sec: "§1.3", text: "A guardian belongs to its region’s biome. The valley is temperate forest at dawn.",
      r: { grove: ["pass", "Valley forest"], ember: ["fail", "Volcanic"], tide: ["fail", "Polar fjord, Act 3"] } },
  ];

  const roster = [
    ["Ash Warden", 1, "Solar"], ["Old Stag", 1, "Verdant"], ["Hollow King", 1, "Umbral"], ["Mire Mother", 2, "Verdant"],
    ["Glass Choir", 2, "Tidal"], ["Lantern Monk", 2, "Solar"], ["Iron Pilgrim", 2, "Solar"], ["Bramble Wyrm", 2, "Verdant"],
    ["Salt Colossus", 3, "Tidal"], ["Frost Herald", 3, "Tidal"], ["Dune Oracle", 3, "Umbral"],
  ].map(([name, act, faction]) => ({ name, act, faction }));
  // Silhouette similarity to the nearest roster guardians (outline overlap after alignment, simulated).
  const similarity = {
    grove: [["Old Stag", .38], ["Bramble Wyrm", .34], ["Mire Mother", .29]],
    ember: [["Ash Warden", .71], ["Iron Pilgrim", .52], ["Lantern Monk", .41]],
    tide: [["Frost Herald", .47], ["Glass Choir", .41], ["Salt Colossus", .33]],
  };
  const tooClose = .6;

  // Five-second test, Tuesday: 24 players see one portrait for five seconds, then pick it from a lineup of 12.
  const recall = {
    players: 24, lineup: 12, when: "Tue 23 Feb", simulated: true,
    r: {
      grove: { remembered: 15, correct: 13, confused: { name: "Old Stag", n: 2 } },
      ember: { remembered: 20, correct: 11, confused: { name: "Ash Warden", n: 9 } },
      tide: { remembered: 17, correct: 15, confused: { name: "Frost Herald", n: 2 } },
    },
  };
  // One status per player, deterministic: correct | confused | forgot.
  function recallDots(id) {
    const r = recall.r[id];
    const out = [...Array(r.correct).fill("correct"), ...Array(r.confused.n).fill("confused"), ...Array(recall.players - r.correct - r.confused.n).fill("forgot")];
    let s = id.length * 7 + 3;
    for (let i = out.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }

  const team = [
    { who: "Ines Varga", initials: "IV", role: "Narrative lead", prefers: "grove", source: "#eldervale-art · Mon",
      quote: "The valley is the Verdant faction’s last forest. Grovekeeper belongs there. A halo says Solar." },
    { who: "Tomas Brandt", initials: "TB", role: "Lead 3D", prefers: null, source: "Review notes · Tue",
      quote: "Strand moss costs about 1.8 ms on console at the gate. Baked moss cards cost 0.3 ms." },
    { who: "Leah Park", initials: "LP", role: "Marketing", prefers: "ember", source: "#eldervale-art · Tue",
      quote: "Sunforged is the best key art by far. Can we keep its sun somehow?" },
  ];

  // CIE Lab distance from each palette colour to the nearest colour in the valley script.
  function lab(hex) {
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v > .04045 ? Math.pow((v + .055) / 1.055, 2.4) : v / 12.92; });
    const [r, g, b] = c;
    const X = (r * .4124 + g * .3576 + b * .1805) / .95047, Y = r * .2126 + g * .7152 + b * .0722, Z = (r * .0193 + g * .1192 + b * .9505) / 1.08883;
    const f = t => (t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  }
  function paletteFit(id) {
    const g = byId[id], script = valleyScript.slice(0, 5).map(s => lab(s.hex));
    let d = 0;
    g.palette.forEach((hex, i) => { const L = lab(hex); d += g.share[i] * Math.min(...script.map(s => Math.hypot(L[0] - s[0], L[1] - s[1], L[2] - s[2]))); });
    return Math.max(0, Math.min(1, 1 - (d - 3) / 55)); // 3 ΔE or closer is a match; 58 ΔE or more is foreign
  }

  function score(id) {
    const r = rules.map(x => x.r[id][0]);
    return { pass: r.filter(v => v === "pass").length, warn: r.filter(v => v === "warn").length, fail: r.filter(v => v === "fail").length };
  }

  // Athena's proposed notes. Pins carry a frame, a position and a note; the brief is built from them.
  const defaultPins = [
    { g: "grove", x: .34, y: .11, by: "Athena", text: "Backlight the antlers with a low, soft sun disc, like Sunforged’s, without the ring. The crown must read at 64 px." },
    { g: "grove", x: .51, y: .27, by: "Athena", text: "Keep the turquoise eye and push its glow one step. It is the only cue left at thumbnail size." },
    { g: "grove", x: .3, y: .42, by: "Tomas Brandt", text: "Paint the moss as hanging cards, not strands. Keeps the gate inside the frame budget." },
    { g: "grove", x: .5, y: .9, by: "Athena", text: "Darken the foreground ferns one value step to frame the traveller." },
  ];

  const synthesis = {
    keep: "grove", borrow: { from: "ember", what: "a backlit sun disc, without the Solar halo ring" }, move: { id: "tide", to: "the Act 3 fjord gate" },
    headline: "Keep Grovekeeper and give it Sunforged’s light.",
    lines: [
      "Keep Grovekeeper. It is the only concept that fits the valley’s lore, biome and palette.",
      "Borrow Sunforged’s backlit disc, without the ring, so the crown reads at 64 px.",
      "Move Tideborn to the Act 3 fjord gate instead of archiving it.",
    ],
    why: {
      ember: "Sunforged reads best, but it breaks three rules, and 9 of 24 players picked the Ash Warden instead.",
      tide: "Tideborn is strong and distinct, but it is a fjord guardian. Act 3 needs one.",
      grove: "Grovekeeper fits everything except readability, and readability is fixable with light.",
    },
  };

  function brief(pins) {
    const own = pins.filter(p => p.g === "grove");
    const other = pins.filter(p => p.g !== "grove");
    return [
      `Hi Noor, thanks for round 3. We’re going with Grovekeeper for the valley gate.`,
      ``,
      `For round 4:`,
      ...own.map((p, i) => `${i + 1}. ${p.text}`),
      ...(other.length ? [``, `Notes on the other frames:`, ...other.map(p => `· ${byId[p.g].name}: ${p.text}`)] : []),
      ``,
      `Tideborn isn’t wasted: we’d like to brief it for the Act 3 fjord gate next month.`,
      `Portrait, a 64 px read test and the vista by ${due}, as in your contract. — Kai`,
    ].join("\n");
  }

  const sources = [
    { id: "frames", label: "Round 3 frames", meta: "9 frames · Noor Haddad" },
    { id: "bible", label: "Art bible", meta: "v4 · 38 rules" },
    { id: "roster", label: "Roster", meta: "11 guardians" },
    { id: "playtest", label: "Playtest", meta: "24 players · Tue" },
    { id: "chat", label: "Team chat", meta: "#eldervale-art" },
  ];
  const changes = [
    { when: "Mon", text: "Noor delivered round 3: three guardians, nine frames.", kind: "good" },
    { when: "Mon", text: "Ines asked to keep the valley Verdant.", kind: "ask" },
    { when: "Tue", text: "The five-second test ran with 24 players.", kind: "good" },
    { when: "Tue", text: "Tomas flagged the moss cost on console.", kind: "bad" },
  ];

  return { artist, due, round, valleyScript, guardians, byId, reacts, spots, worksSuggest, readAt, rules, roster, similarity, tooClose, recall, recallDots, team, lab, paletteFit, score, defaultPins, synthesis, brief, sources, changes };
})();
