"use strict";
// Eldervale journey: an art director's build-up in the pick intake, and what happens after round 4.
// The person answers by reacting to Noor's frames: what each guardian does for the gate, which lenses to hold
// over every frame, and how small it must still read. The blueprint is a canvas: candidates beside references.
// Fictional studio, artist, playtest and outcomes. Round 3 numbers come from W.art; later rounds are a simulated story.
(() => {
  const A = W.art, P = A.recall.players, pct = v => Math.round(v * 100) + "%";
  const { h } = K;
  const grove = A.byId.grove, rr = A.recall.r;
  const first = A.artist.name.split(" ")[0];
  const FRAMES = A.guardians.length * 3, N = A.rules.length, ROSTER = A.roster.length;
  const min = v => v + " min";
  const and = l => (l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);
  const SRC = {
    frames: { id: "frames", label: `Round ${A.round} frames`, sub: `${FRAMES} frames · ${A.artist.name}`, kind: "file" },
    bible: { id: "bible", label: "Art bible v4", sub: `${N} rules for gate guardians`, kind: "file" },
    roster: { id: "roster", label: "Roster", sub: `${ROSTER} guardian outlines`, kind: "app" },
    playtest: { id: "playtest", label: "Playtest", sub: `${P} players · ${A.recall.when.split(" ")[0]}`, kind: "file" },
    chat: { id: "chat", label: "Team chat", sub: "#eldervale-art only", kind: "app" },
  };
  const SIZE = { 32: "32 px", 48: "48 px", 64: "64 px", 128: "128 px", full: "full screen" };
  // Round 4 story (simulated): what the retest found after Noor added the borrowed light.
  const R4 = { pass: N, picked: 19, confused: 1 };
  const Q = 5; // build-up questions

  // ----- the read: what each guardian does for the gate (pick-react keeps it in extra) -----
  const REACT = [
    { v: "keep", label: "Keep", hint: "This one guards the gate" },
    { v: "borrow", label: "Borrow", hint: "Not this one, but take what works" },
    { v: "elsewhere", label: "Not here", hint: "Wrong gate. Brief it elsewhere or drop it." },
  ];
  const RL = Object.fromEntries(REACT.map(r => [r.v, r.label]));
  const derive = r => { const k = A.guardians.filter(g => r[g.id] === "keep").length; return k === 1 ? "pick" : k === 2 ? "shortlist" : "rank"; };
  const spotOf = (g, id) => A.spots[g.id].find(s => s.id === id);
  // The person's own read counts when it matches the answer; "Decide for me" and older answers fall back to Athena's.
  const readOf = a => {
    const x = L.S.jr?.art?.extra?.react;
    return x?.r && a.react && derive(x.r) === a.react ? { r: x.r, works: x.works || {} } : { r: A.reacts, works: A.worksSuggest };
  };
  const took = (g, X) => (X.works[g.id] || []).map(id => spotOf(g, id)?.label.toLowerCase()).filter(Boolean);
  const named = (g, X) => (took(g, X).length ? `${g.name}’s ${and(took(g, X))}` : g.name);
  const byR = (X, v) => A.guardians.filter(g => X.r[g.id] === v);
  const keeperOf = a => byR(readOf(a), "keep")[0] || grove;

  // ----- lenses held over the keeper's frame in the build-up -----
  const at = (x, y) => ({ left: x * 100 + "%", top: y * 100 + "%" });
  const COST_AT = { grove: [.3, .42], ember: [.5, .6], tide: [.3, .55] };
  const EDGE = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="arEdge" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="1.1"/><feColorMatrix type="saturate" values="0"/><feConvolveMatrix order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" preserveAlpha="true"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 .78  0 0 0 0 .5  5 5 5 0 -.12"/></filter></svg>';
  const LENS = {
    rules: ({ g }) => h("div.ar-ov.ar-ov-rules", h("i.ar-third"), h("span.ar-ovl", { style: { left: "10px", top: "calc(33.3% - 26px)" } }, "Upper third"),
      h("i.ar-oring", { style: at(...g.eye) }), h("span.ar-ovl", { style: { ...at(g.eye[0], g.eye[1]), transform: "translate(18px,-50%)" } }, "One lit eye"),
      h("i.ar-oring", { style: at(...g.traveller) }), h("span.ar-ovl", { style: { ...at(g.traveller[0], g.traveller[1]), transform: "translate(18px,-50%)" } }, "Traveller"),
      h("span.ar-ovb", `${N} rules from the art bible v4`)),
    roster: ({ g }) => h("div.ar-ov.ar-ov-edge", h("div", { html: EDGE }), h("img", { src: g.img.portrait, alt: "" }),
      h("span.ar-ovb", `Outline against ${ROSTER} roster guardians`)),
    players: () => h("div.ar-ov.ar-ov-players", h("div.ar-timer", h("b", "5 s")),
      h("div.ar-ovdots", Array.from({ length: P }, () => h("i"))), h("span.ar-ovb", `${P} players, then a lineup of ${A.recall.lineup}`)),
    gaze: ({ g }) => h("div.ar-ov.ar-ov-gaze",
      h("div.ar-heat", { style: { background: g.attention.map(([x, y, r, w]) => `radial-gradient(circle at ${x * 100}% ${y * 100}%, rgba(255,226,150,${w}) 0, rgba(255,120,70,${w * .55}) ${r * 45}%, transparent ${r * 100}%)`).join(",") } }),
      g.attention.slice(0, 3).map(([x, y, , , label]) => h("span.ar-ovl.ar-hot", { style: at(x, y) }, label))),
    cost: ({ g }) => h("div.ar-ov.ar-ov-cost", h("i.ar-spot", { style: at(...COST_AT[g.id]) }),
      h("span.ar-ovl.ar-ms", { style: { ...at(...COST_AT[g.id]), transform: "translate(-50%,34px)" } }, `${g.vfxMs} ms on console`),
      h("span.ar-ovb", g.vfxNote)),
    paint: () => h("div.ar-ov.ar-ov-paint", h("div.discmock", h("i.d1"), h("i.d2"), h("span.mocktag", "Paintover · private"))),
  };

  L.flow("art", {
    build: {
      request: `${first} sent three guardian concepts. Which one should guard the valley gate?`,
      when: "Wed 24 Feb · 10:42",
      intake: "pick",
      archetype: "canvas",
      first: `I can already see ${first}'s three guardians. Five questions fill in the rest, and you answer the first three by looking at the frames. Hover anything to preview it.`,
      ready: `That's the full picture. Allow read-only access and I'll build the workspace. Nothing reaches ${first} without your signature.`,
      whyAsk: "Five questions, three of them answered by looking. Each answer changes what I build: the lenses I hold over every frame, the sources I read, and what waits for your signature.",
      questions: [
        {
          id: "react", short: "First read", kind: "pick-react",
          q: "What does each guardian do for the gate?",
          why: "Your reactions set the decision. The dots you mark become notes for round 4.",
          rec: "pick", because: `${first}'s contract has one round left. Grovekeeper fits the valley; Sunforged's light is worth borrowing.`,
          candidates: A.guardians.map(g => ({ id: g.id, key: g.key, name: g.name, sub: g.material, img: g.img.portrait, spots: A.spots[g.id] })),
          reactions: REACT, suggest: { r: A.reacts, works: A.worksSuggest }, derive,
          summary: (r, works) => {
            const X = { r, works }, keep = byR(X, "keep"), borrow = byR(X, "borrow"), away = byR(X, "elsewhere");
            const d = derive(r);
            return [
              [d === "pick" ? "One keeper:" : d === "shortlist" ? "Two finalists:" : "A ranking:", d === "rank" ? "all three, first to third" : and(keep.map(g => g.name))],
              borrow.length ? ["Borrow:", and(borrow.map(g => named(g, X)))] : null,
              away.length ? ["Not here:", and(away.map(g => g.name))] : null,
            ].filter(Boolean);
          },
          options: a => {
            const X = readOf(a), keep = byR(X, "keep").map(g => g.name);
            return [
              { v: "pick", label: "One guardian, and what to fix in round 4", short: a.react === "pick" && keep[0] ? `Keep ${keep[0]}` : "One keeper", sub: `A keeper, plus numbered notes for ${first}`, says: `One keeper, then. I'll check it against everything and turn your marks into the round ${A.round + 1} brief.` },
              { v: "shortlist", label: "Two finalists for another round", short: a.react === "shortlist" && keep.length === 2 ? and(keep) : "Two finalists", sub: "Keep two alive, drop one", says: `Two finalists. ${first} would paint both again, so round ${A.round + 1} costs twice as much.` },
              { v: "rank", label: "All three ranked, with reasons", short: "A ranking", sub: "First to third, and why", says: "A ranking, then. You'll see each guardian's place and the reasons, and pick yourself." },
            ];
          },
        },
        {
          id: "lenses", short: "Lenses", kind: "pick-lens",
          q: "Which lenses should I hold over every frame?",
          why: "Each lens adds a panel or a source. Everything I read is read-only.",
          says: v => `${v.length} lenses. ${v.includes("players") ? "The playtest is where a good-looking frame meets real players." : "Without the playtest I can only guess what players remember."}`,
          rec: ["rules", "roster", "players", "gaze", "cost", "paint"], because: "Rules and outlines catch what the frames hide; the playtest catches what the rules miss.",
          subject: a => { const g = keeperOf(a); return { g, img: g.img.portrait, name: g.name }; },
          options: [
            { v: "rules", label: "Bible rules", short: "Rules", sub: `${N} rules for gate guardians`, required: true, lens: LENS.rules },
            { v: "roster", label: "Roster", short: "Roster", sub: `Too close to one of our ${ROSTER}?`, lens: LENS.roster },
            { v: "players", label: "Playtest", short: "Playtest", sub: `${P} players, five seconds`, lens: LENS.players },
            { v: "gaze", label: "Gaze", short: "Gaze", sub: "Where players look first", tag: "Where players look", simulated: true, lens: LENS.gaze },
            { v: "cost", label: "Frame cost", short: "Cost", sub: "Tomas's console notes", lens: LENS.cost },
            { v: "paint", label: "Paintovers", short: "Paintovers", sub: "Rough, on private copies", lock: "Posting needs your signature", lens: LENS.paint },
          ],
        },
        {
          id: "size", short: "Read size", kind: "pick-size",
          q: "How small must the guardian still read?",
          why: "A guardian that only works full screen fails where players meet it first.",
          rec: "64", because: "Players meet the gate guardian first as a 64 px icon on the world map, long before any cut-in.",
          says: v => (v === "full" ? "No small-size test, then. Outline problems will show up later, in the game." : `I'll shrink every frame to ${SIZE[v]} and check what survives. That's what players remember.`),
          subjects: A.guardians.map(g => ({ id: g.id, name: g.name, img: g.img.portrait })),
          verdict: (id, v) => {
            const st = A.readAt[id][v];
            if (v === "full") return [st, "Reads at full screen"];
            if (v === "64") return [st, A.rules.find(r => r.id === "read").r[id][1] + " · est."];
            return [st, { pass: "Reads", warn: "Partly reads", fail: "Lost" }[st] + " · est."];
          },
          options: [
            { v: "32", px: 32, label: "32 px · minimap marker", short: "32 px", place: "Minimap", sub: "The smallest it ever appears" },
            { v: "48", px: 48, label: "48 px · quest log", short: "48 px", place: "Quest log", sub: "Beside the quest text" },
            { v: "64", px: 64, label: "64 px · world-map icon", short: "64 px", place: "World map", sub: "Where players meet it first" },
            { v: "128", px: 128, label: "128 px · bestiary card", short: "128 px", place: "Bestiary", sub: "Menus and save screens" },
            { v: "full", px: null, label: "Full screen · reveal cut-in", short: "Full", place: "Cut-in", sub: "No small-size test" },
          ],
        },
        {
          id: "team", short: "Team", kind: "assume",
          q: "How should the team's opinions count?",
          why: "Ines, Tomas and Leah have already posted in #eldervale-art. It decides whether I read the channel, and what their notes are worth.",
          statement: "I'll read #eldervale-art and treat what Ines, Tomas and Leah said as input, quoted with its source. The pick stays yours.",
          yes: { v: "input", label: "Yes, as input", short: "As input" },
          rec: "input", because: "Ines and Leah want different guardians for good reasons. Counting votes would hide the reasons.",
          options: [
            { v: "input", label: "Yes, as input", short: "As input", sub: "Quoted with the source. You decide." },
            { v: "vote", label: "Count them as votes", short: "As votes", sub: "One vote each. A tie goes to you.", says: "Votes, then. I'll count one preference per person and show you any tie." },
            { v: "none", label: "Leave the team out", short: "Left out", sub: "No chat access. Frames and data only.", says: "No chat, then. I won't read the channel, and the synthesis is mine alone." },
          ],
        },
        {
          id: "notes", short: `To ${first}`, kind: "choice",
          q: `How should round ${A.round + 1} reach ${first}?`,
          why: "It decides what I draft, and what waits for your signature.",
          rec: "brief", because: `${first} works from written briefs, and her contract already sets the due date: ${A.due}.`,
          options: [
            { v: "brief", label: "A written brief, signed by you", short: "Signed brief", sub: `Drafted from your marks and notes · due ${A.due}`, says: `I'll draft it from what you marked and pin. Nothing reaches ${first} until you sign.` },
            { v: "pins", label: "Notes pinned on her frames", short: "Pinned notes", sub: "No message. She sees them when you share." },
            { v: "call", label: "Talking points for a call", short: "A call", sub: "You talk to her. Nothing is sent." },
            { v: "send", label: "Send it the moment it's ready", short: "Sent", locked: `Messages to ${first} always need your signature.` },
          ],
        },
      ],

      model(a) {
        const X = readOf(a);
        const thumbs = st => A.guardians.map(g => ({ id: g.id, name: g.name, img: g.img.portrait, pos: `${g.eye[0] * 100}% ${g.eye[1] * 100}%`, state: st ? X.r[g.id] : "", badge: st ? RL[X.r[g.id]] : g.key }));
        if (!a.react) return {
          title: "Which guardian keeps the <em>valley gate</em>?",
          need: `Pick one of ${first}'s three guardians for the valley gate.`,
          tiles: [
            { id: "tri", label: "Three guardians", sub: "From your sentence", glyph: "triptych", thumbs: thumbs(false) },
            { id: "brief", label: "The pick", sub: "Not decided yet", wide: true, guess: true },
          ],
          sources: [{ id: "frames", label: `${first}'s frames?`, sub: "I'll ask", kind: "file" }],
          outputs: [{ id: "pick", label: "A guardian for the gate", sub: "Shape not decided" }],
          links: [["frames", "tri"]],
          done: ["The valley gate has a guardian"],
          athena: ["Work out what you need"], you: ["React to three frames"],
          tech: ["Nothing is connected yet"],
          after: "grows with each new gate",
        };
        const decide = a.react, ck = a.lenses || ["rules"], has = k => ck.includes(k);
        const size = a.size, sz = SIZE[size], small = size && size !== "full";
        const team = a.team, chat = team && team !== "none", paint = has("paint"), notes = a.notes;
        const keep = byR(X, "keep"), borrow = byR(X, "borrow"), away = byR(X, "elsewhere");
        const K1 = keep[0] || grove, kept = and(keep.map(g => g.name));
        const borrowTxt = and(borrow.map(g => named(g, X)));
        const marks = A.guardians.reduce((s, g) => s + took(g, X).length, 0);
        const lenses = 2 + (small ? 1 : 0) + (has("gaze") ? 1 : 0);
        const pickLabel = { pick: `Round ${A.round + 1}`, rank: "Ranking", shortlist: "Two finalists" }[decide];
        return {
          title: { pick: "Which guardian keeps the <em>valley gate</em>?", rank: "How do the three guardians <em>rank</em>?", shortlist: `Which two guardians go to <em>round ${A.round + 1}</em>?` }[decide],
          need: {
            pick: `Keep ${K1.name} for the valley gate${borrowTxt ? `, borrow ${borrowTxt}` : ""}, and brief ${first} on round ${A.round + 1} by ${A.due}.`,
            rank: `Rank ${first}'s three guardians for the valley gate, with a reason for each place.`,
            shortlist: `Take ${kept} to round ${A.round + 1}${borrowTxt ? `, borrowing ${borrowTxt}` : ""}, and brief ${first} on both.`,
          }[decide],
          tiles: [
            { id: "tri", label: `Round ${A.round}`, sub: `${lenses} lenses` + (small ? ` · ${sz}` : "") + (paint ? " · paintovers" : ""), glyph: "triptych", thumbs: thumbs(true) },
            { id: "bible", label: "Art bible", sub: `${N} rules` + (has("cost") ? " · frame cost" : "") + (size === "full" ? " · full size only" : ""), glyph: "check" },
            has("roster") ? { id: "roster", label: "Roster", sub: `Outline vs ${ROSTER} guardians`, glyph: "lanes" } : null,
            has("players") ? { id: "recall", label: "Playtest", sub: `${P} players · lineup of ${A.recall.lineup}`, glyph: "matrix" } : null,
            { id: "brief", label: pickLabel, sub: team === "vote" ? "Team vote + synthesis" : chat ? "Team voices + synthesis" : team === "none" ? "Athena's synthesis" : "Synthesis" + (marks ? ` · ${marks} marks` : ""), glyph: chat ? "people" : "doc", wide: true },
          ],
          sources: [SRC.frames, SRC.bible, has("roster") ? SRC.roster : null, has("players") ? SRC.playtest : null,
            chat ? { ...SRC.chat, sub: has("cost") ? "#eldervale-art · cost notes" : SRC.chat.sub } : has("cost") ? { id: "chat", label: "Review notes", sub: "Tomas's cost notes", kind: "file" } : null],
          outputs: [
            { id: "pick", ...{ pick: { label: `Your pick: ${K1.name}`, sub: "With the reasons" }, rank: { label: "A ranked list", sub: "First to third, with reasons" }, shortlist: { label: `Finalists: ${kept}`, sub: "And what each must fix" } }[decide] },
            notes === "brief" ? { id: "send", label: `Round ${A.round + 1} brief to ${first}`, sub: `Due ${A.due}`, gate: true } : notes === "pins" ? { id: "send", label: "Notes on the frames", sub: "Shared when you choose" } : notes === "call" ? { id: "send", label: "Talking points", sub: `For your call with ${first}` } : null,
            paint ? { id: "mocks", label: "Rough paintovers", sub: "Marked · kept private" } : null,
          ],
          links: [
            ["frames", "tri"], ["bible", "bible"], has("roster") ? ["roster", "roster"] : null, has("players") ? ["playtest", "recall"] : null,
            chat ? ["chat", "brief"] : has("cost") ? ["chat", "bible"] : null,
            ["brief", "pick"], notes && notes !== "send" ? ["brief", "send"] : null, paint ? ["tri", "mocks"] : null,
          ],
          done: [
            { pick: `${K1.name} chosen, with reasons`, rank: "All three ranked, with reasons", shortlist: "Two finalists, with fixes for each" }[decide],
            borrowTxt ? `${borrowTxt[0].toUpperCase() + borrowTxt.slice(1)} carried into round ${A.round + 1}` : null,
            size ? (small ? `Every frame tested at ${sz}` : "Every frame checked at full size") : null,
            has("roster") ? "The pick looks like no other guardian" : null,
            notes === "brief" ? `${first} has a signed brief by ${A.due}` : notes === "pins" ? `${first} can see every note on her frames` : notes === "call" ? "You have talking points for the call" : null,
          ],
          athena: [
            `Read ${FRAMES} frames, ${lenses} lenses`,
            `Check ${N} rules` + (has("cost") ? " + cost" : ""),
            has("roster") ? `Compare ${ROSTER} outlines` : null,
            has("players") ? "Read the playtest" : null,
            marks ? `Turn your ${marks} mark${marks === 1 ? "" : "s"} into notes` : null,
            paint ? "Paint over copies" : null,
            team === "vote" ? "Count team votes" : chat ? "Quote the team" : null,
            notes === "brief" ? `Draft ${first}’s brief` : notes === "call" ? "Draft call notes" : null,
          ],
          you: [
            { pick: "The pick", rank: "The final order", shortlist: "Which two go on" }[decide],
            away.length ? `Where ${and(away.map(g => g.name))} goes` : null,
            team === "vote" ? "Any tie" : null,
            notes === "brief" ? `Sign ${first}’s brief` : notes === "pins" ? `When ${first} sees notes` : notes === "call" ? `The call with ${first}` : null,
            paint ? "If a paintover is shared" : null,
          ],
          tech: [
            `Copies the ${FRAMES} frames to this computer. ${first}’s files stay untouched.`,
            small ? `Shrinks each frame to ${sz} to see what reads` : "Compares each palette with the valley’s colours",
            has("roster") ? `Overlays outlines on the ${ROSTER} guardians (simulated)` : null,
            has("gaze") ? "Estimates where players look first (simulated)" : null,
            chat ? "Reads #eldervale-art and no other channel" : null,
          ],
          after: "grows with each new gate",
        };
      },
      prompts: [
        { label: "Can you judge art?", run: c => c.say("Not taste. I measure what can be measured: palettes, values, outlines, and what players remembered. Where the numbers and your eye disagree, I show you both and you decide.") },
      ],
    },

    next: {
      date: "Mon 15 Mar",
      jump: "Three weeks later · simulated",
      title: "Grovekeeper approved. <em>What next?</em>",
      rec: a => a.after || "grow",
      outcome: {
        big: "Grovekeeper guards the valley gate",
        sub: `${first}’s round ${A.round + 1} adds Sunforged’s backlit disc and moss painted as cards. Simulated, following the example choices.`,
        // The first four are the L0 row: the bar it had to clear, what players saw, what it costs, and whether it landed on time.
        facts: [
          ["Bible rules", `${R4.pass} of ${N}, was ${A.score("grove").pass}`],
          ["Five-second test", `${R4.picked} of ${P}, was ${rr.grove.correct}`],
          ["Moss on console", `est. 0.3 ms, was ${grove.vfxMs}`],
          [`Round ${A.round + 1}`, `On time, ${A.due.replace(/^\w+ /, "")}`],
          [`Round ${A.round} · 24 Feb`, `Grovekeeper ${A.score("grove").pass} of ${N} rules, Tideborn ${A.score("tide").pass}, Sunforged ${A.score("ember").pass}`],
          [`Round ${A.round + 1} · 5 Mar`, `${R4.pass} of ${N} rules. The 64 px read now passes with the borrowed disc.`],
          ["Retest", `${R4.picked} of ${P} players picked Grovekeeper out, ${R4.confused} confused it (simulated)`],
          ["Athena's compute", "est. 26 min over three weeks, on this computer"],
        ],
        receipts: [`Round ${A.round + 1} brief to ${first} · 24 Feb`, "Synthesis to Ines and Leah · 25 Feb", `Round ${A.round + 1} approved · 8 Mar`],
      },
      why: {
        grow: `Tideborn is already waiting for the Act 3 fjord gate, and more gates follow. Each round adds a guardian to the roster and a result to the playtests, so the next review has more to compare against.`,
        reuse: "If concept rounds are rare and unlike each other, a template is enough: the same checks and lenses, but no roster or playtest history.",
        close: "If the valley gate was the last guardian for this artist and region, archive it and revoke access. The decisions and receipts stay.",
      },
      say: [
        `Three weeks later. Round ${A.round + 1} passed all ${N} rules, and ${R4.picked} of ${P} players picked Grovekeeper out in the retest, up from ${rr.grove.correct}. Simulated.`,
        null,
        "This is what I'd carry to the next gate. Switch off anything you'd rather I forget, then sign the path you choose.",
      ],
      paths: {
        grow: {
          label: "Grow to the fjord", sub: "Keep it and add the next gate",
          says: `Grow: the fjord gate starts here, with ${ROSTER + 1} guardians in the roster and two playtests behind it.`,
          timeline: [
            { when: "24 Feb", label: "Build-up", sub: `${Q} answers`, state: "done" },
            { when: "5 Mar", label: `Round ${A.round + 1}`, sub: "Approved", state: "done" },
            { when: "Today", label: "Fjord gate", sub: "2 questions", state: "now" },
            { when: "Apr", label: "Act 3 guardians", sub: "New artist joins", state: "next" },
            { when: "Jun", label: "Act 4 regions", state: "later" },
            { when: "Q4", label: "Launch key art", state: "later" },
          ],
          carry: [
            `Roster: ${ROSTER + 1} outlines to compare, was ${ROSTER}`,
            `Playtests: 2 rounds, ${P * 2} players`,
            "Bible: 1 proposed rule on backlight",
            `${first} works best from numbered notes`,
          ],
          ask: [{ id: "react", q: "Tideborn, or new concepts?" }, { id: "lenses", q: "Add the fjord colour script?" }],
          sign: { title: "Open the fjord gate on this workspace", meta: "Keeps the roster, bible and playtests",
            fields: [["Project", "Eldervale"], ["Next", "Act 3 fjord gate · 2 questions"], ["Access", "Same 5 sources, read-only"]],
            checks: [{ t: "Nothing new is connected. Access stays read-only." }, { t: `Round ${A.round} and ${A.round + 1} receipts stay as they were.` }, { t: `${first}'s frames stay hers. The workspace keeps copies, never edits.` }],
            action: "Hold to open the fjord gate", after: "Fjord gate opened on this computer. Simulated." },
          stamp: "Fjord gate opened", done: `Open. Tideborn starts with ${ROSTER + 1} guardians to compare against and two playtests behind it.`,
        },
        reuse: {
          label: "Keep as a template", sub: "Same checks, any round",
          says: "Reuse: I keep the checks and lenses as a template, and drop this round's frames and results.",
          kitTitle: "The concept-review template", unit: "Minutes to a first verdict",
          kit: [
            { label: "6 lenses", sub: "Bible, roster, playtest, gaze, frame cost, paintovers" },
            { label: "4 views", sub: "Colour, value, 64 px, gaze (simulated)" },
            { label: "Palette vs colour script", sub: "One script per region" },
            { label: "Signed brief to the artist", sub: "Pinned notes become numbered lines" },
          ],
          runs: [{ label: "This round", v: 38, fmt: min }, { label: "Next round", v: 12, est: true, fmt: min }, { label: "Third round", v: 8, est: true, fmt: min }, { label: "Later rounds", v: 6, est: true, fmt: min }],
          ask: [{ id: "lenses", q: "Which lenses for this round?" }],
          sign: { title: "Save Eldervale as a review template", meta: "Keeps the checks · drops this round",
            fields: [["Template", "Concept review · gate guardians"], ["Keeps", "Checks, lenses, signatures"], ["Drops", "Frames, playtest results, notes"]],
            checks: [{ t: "Access is paused until the next round starts." }, { t: `Round ${A.round} receipts stay in the archive.` }],
            action: "Hold to save the template", after: "Template saved on this computer. Simulated." },
          stamp: "Template saved", done: "Saved. The next round starts from the template, with one question.",
        },
        close: {
          label: "Archive", sub: "Done for good. Access revoked.",
          says: "Close: I archive the decision and receipts and revoke all five sources.",
          keep: [`${Q} decisions and the reason for each`, "3 signed receipts", "The final pick, rule scores and playtest summary"],
          remove: [`Copies of ${FRAMES} frames`, "Paintover copies", "Playtest and channel caches"],
          revoke: Object.values(SRC).map(s => s.label),
          retention: `The archive stays on this computer, about 140 KB (est.). ${first}'s originals are untouched. Nothing syncs.`,
          sign: { title: "Archive Eldervale and revoke access", meta: "5 sources · copies deleted",
            fields: [["Project", "Eldervale"], ["Keeps", "Decisions and receipts"], ["Revokes", "5 sources"]],
            checks: [{ t: `Copies of ${first}'s frames are deleted from this computer.` }, { t: "Reopening needs a new build-up and new access." }],
            action: "Hold to archive", after: "Archived. Access revoked. Simulated." },
          stamp: "Archived", done: "Archived. All five sources are revoked and the copies are gone.",
        },
      },
      memory: [
        { group: "What worked", items: [
          { id: "m:light", label: "The borrowed backlit disc fixed the 64 px read", sub: `round ${A.round + 1}: ${R4.pass} of ${N} rules (simulated)` },
          { id: "m:roster", label: `Outlines that overlap ${pct(A.tooClose)} or more get confused with roster guardians`, sub: `${rr.ember.confused.n} of ${P} took Sunforged for the ${rr.ember.confused.name}` },
          { id: "m:moss", label: "Moss painted as cards, not strands", sub: `${grove.vfxMs} ms → est. 0.3 ms on console, per Tomas` },
        ] },
        { group: "People", items: [
          { id: "m:noor", label: `${first} works best from a written brief with numbered notes`, sub: "from 2 rounds" },
          { id: "m:team", label: "Ines guards the lore; Leah needs a lit outline for key art", sub: "from #eldervale-art" },
        ] },
      ],
      prompts: [{ label: "What changed between rounds 3 and 4?", run: c => c.say(`One rule. In round ${A.round} the crown merged with the canopy at 64 px. In round ${A.round + 1} the borrowed light separates it, so Grovekeeper went from ${A.score("grove").pass} to ${R4.pass} of ${N} rules, and the retest went from ${rr.grove.correct} to ${R4.picked} of ${P} players. Round 4 numbers are simulated.`) }],
    },
  });
})();
