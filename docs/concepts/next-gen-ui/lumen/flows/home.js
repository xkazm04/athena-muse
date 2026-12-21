"use strict";
// Vinohrady journey in the place intake (FRAMEWORK.md §5) with a map blueprint (§6). Profile: stakes 2,
// publication 2, parties 3 (public), novice seller, evidence places; budget 9 is a ceiling. Six questions:
// the sentence already gives the outcome (a price and a listing), and the notes give the sources.
// Order: the flat on the map, the flat itself, the papers, price against speed, who sees it, after the sale.
// Fictional flat, listings and buyers; every price comes from W.home so build-up, scene and outcome agree.
(() => {
  const H = W.home, E = H.estimate([]);
  const M = v => (v / 1e6).toFixed(2) + " M";                  // 11.42 M (tiles, short)
  const MK = v => K.fmt.mkc(v);                                // 11.42 M Kč
  const pct = p => Math.round(p * 100) + "%";
  const czk = v => K.fmt.czk(Math.round(v / 1000) * 1000);
  const at = v => H.strategy(v, E);
  const PORTALS = Object.fromEntries(H.portals.map(p => [p.id, p]));
  const PAPERS = Object.fromEntries(H.papers.map(p => [p.id, p]));
  const ORD = n => n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th");

  // ----- answers → the flat as the reader confirmed it -----
  const floorOf = v => ({ floor: parseInt(v, 10) || 3, lift: /L$/.test(String(v)) });
  const COND = { ren: "Renovated", good: "Good", orig: "Original" };
  const FLAT_REC = "68|3+kk|5|ren";
  const flatOf = v => { const [area, layout, balcony, cond] = String(v || FLAT_REC).split("|"); return { area: +area || 68, layout: layout || "3+kk", balcony: +balcony || 0, cond: COND[cond] ? cond : "ren" }; };
  const overOf = a => ({ ...(a.place ? floorOf(a.place) : {}), ...(a.flat ? (f => ({ area: f.area, balcony: f.balcony, condition: COND[f.cond] }))(flatOf(a.flat)) : {}) });
  const estOf = a => H.estimate([], overOf(a));
  const stopOf = a => (a.price ? H.stops(estOf(a)).find(s => s.v === a.price) : null);
  // The plan in time: papers first, then the listing, offers after the expected days on the market, handover later.
  function planOf(a) {
    const miss = a.papers ? a.papers.filter(x => PAPERS[x]) : null;
    const steps = (miss || []).map(id => ({ id, ...PAPERS[id].step }));
    const listAt = H.addDays(H.today, 6 + (miss?.includes("photos") ? 3 : 0));
    const st = stopOf(a);
    const offerAt = st ? H.addDays(listAt, st.st.dom) : null;
    return { miss, steps, listAt, st, offerAt };
  }
  const flatShort = v => { const f = flatOf(v); return `${f.area} m² · ${f.layout}${f.cond === "ren" ? "" : " · " + COND[f.cond].toLowerCase()}`; };
  const flatLabel = v => { const f = flatOf(v); return `${f.area} m², ${f.layout}, ${f.balcony ? f.balcony + " m² balcony" : "no balcony"}, ${COND[f.cond].toLowerCase()}`; };
  // Rooms for the plan drawing: bath and living in one column, hall and bedrooms in the other.
  function roomsOf({ area, layout }) {
    const bath = Math.max(4, Math.round(area * .07)), hall = Math.round(area * .12), rest = area - bath - hall;
    const split = { "2+kk": [["Living + kitchen", .58], ["Bedroom", .42]], "3+kk": [["Living + kitchen", .44], ["Bedroom", .3], ["Bedroom", .26]],
      "3+1": [["Living room", .36], ["Kitchen", .16], ["Bedroom", .26], ["Bedroom", .22]], "4+kk": [["Living + kitchen", .36], ["Bedroom", .23], ["Bedroom", .21], ["Bedroom", .2]] }[layout] || [["Living + kitchen", 1]];
    const rooms = split.map(([label, f], i) => ({ label, m2: rest * f, k: i === 0 ? "liv" : label === "Kitchen" ? "kit" : "bed", col: i === 0 || label === "Kitchen" ? 0 : 1 }));
    return [{ label: "Bathroom", short: "Bath", m2: bath, k: "bath", col: 0 }, ...rooms.filter(r => !r.col), { label: "Hall", short: "Hall", m2: hall, k: "hall", col: 1 }, ...rooms.filter(r => r.col)];
  }
  // What buyers will see on a portal, from the answers so far and the visibility switches.
  function adCard(x, a, sel) {
    const f = flatOf(a.flat), st = stopOf(a), ph = H.photos[0], on = sel.filter(v => PORTALS[v]);
    return K.h("div.in-place-ad",
      K.h("img", { src: x.tidy ? ph.src.after : ph.src.before, alt: x.tidy ? "Living room, clutter removed" : "Living room, as taken", draggable: "false" }),
      K.h("div.in-place-adt",
        K.h("b", `${f.layout} · ${f.area} m² · Vinohrady`),
        K.h("span.num", st ? MK(st.list) : "Price not set yet"),
        K.h("small", x.exact ? "Full address" : "Prague 2, street only"),
        K.h("small", x.phone ? "Call the owner" : "Message via the portal"),
        K.h("small.in-place-adp", on.length ? "On " + on.map(v => PORTALS[v].name.replace(/\.cz$/i, "")).join(", ") : "Not on any portal")));
  }

  const PLACE_VIEW = [-470, -340, 940, 680];
  // m keeps a margin, so labels never sit on the edge that "slice" may crop.
  const inView = (p, m = 0) => p.x > PLACE_VIEW[0] + m && p.x < PLACE_VIEW[0] + PLACE_VIEW[2] - m && p.y > PLACE_VIEW[1] + m && p.y < PLACE_VIEW[1] + PLACE_VIEW[3] - m;

  // Develop follows the chosen price: the example story (Balanced) scaled by the model's days and sale for that stop.
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dm = d => `${d.getDate()} ${MON[d.getMonth()]}`;
  const sgn = v => (v >= 0 ? "above" : "below");
  function outOf(a) {
    const e = estOf(a), ex = H.stops(E).find(s => s.v === "balanced");
    const s = stopOf(a) || H.stops(e).find(x => x.v === "balanced");
    const example = Math.abs(s.list - E.list) < 1 && Math.abs(e.ask - E.ask) < 1;
    const days = example ? 27 : Math.round(27 * s.st.dom / ex.st.dom);
    const sold = example ? 10950000 : Math.round(10950000 * s.st.sale / ex.st.sale / 10000) * 10000;
    return { list: s.list, expect: s.st.sale, dom: s.st.dom, ask: e.ask, days, sold, reserved: dm(H.addDays(new Date(2027, 2, 2), days)),
      over: s.list / e.ask - 1, diff: sold / s.st.sale - 1, story: example ? "following the example choices" : "scaled to the price you chose" };
  }

  L.flow("home", {
    // What the Use scene reads from the answers (J.filled supplies the suggestion where one is missing).
    state: a => {
      const list = v => (Array.isArray(v) ? v : []);
      return { over: overOf(a), layout: flatOf(a.flat).layout, price: a.price || "balanced",
        portals: list(a.reach).filter(v => PORTALS[v]), missing: list(a.papers).filter(v => PAPERS[v]) };
    },
    build: {
      intake: "place", archetype: "map",
      carry: "Your answers build this workspace: the flat, the price stop, the papers, the portals and what buyers see. The nearby listings stay the example ones.",
      request: "I'm selling my flat in Vinohrady. Help me price it and get it listed.",
      when: "Wed 24 Feb · 10:42",
      first: "Your sentence gives me the goal: a price and a listing. Six questions fill in the rest, starting with your flat on the map.",
      ready: "That's everything I need. Allow read-only access and I'll build the workspace. Nothing is booked, sent or published without your signature.",
      whyAsk: "Six questions, and each changes what I build. Selling a home is public and hard to undo, so I could ask up to nine; I read the rest from your sentence and notes instead. When you're unsure, “Not sure yet” keeps a safe default you can change.",
      questions: [
        {
          id: "place", short: "The flat", kind: "pin",
          q: "Is this your building, and which floor is the flat on?",
          why: "I measure nearby listings from your building. Floor and lift move the price more than anything but size.",
          rec: "3L", because: "Your notes say third floor, with a lift.",
          options: [1, 2, 3, 4, 5, 6].flatMap(f => [true, false].map(lift => ({ v: f + (lift ? "L" : ""), label: `${ORD(f)} floor, ${lift ? "with a lift" : "no lift"}`, short: `${ORD(f)} floor${lift ? " · lift" : ""}` }))),
          map: {
            view: PLACE_VIEW, pin: [0, 0], footprint: "M-26 -17L24 -20L27 13L-23 16Z", rings: [250, 500],
            dots: H.comps.filter(p => inView(p)).map(c => ({ x: c.x, y: c.y })),
            labels: H.places.filter(p => inView(p, 90)).map(p => ({ x: p.x + (p.anchor === "start" ? 60 : 0), y: p.y, text: p.label, street: p.street })),
            pinLabel: "Your building", note: "Placed from your notes, on a map bundled with Athena. No map service sees the address.",
            credit: "© OpenStreetMap contributors", aria: "Vinohrady, north up. Your building is marked; the dots are fictional listings nearby.",
            moved: "Pin moved. I'll measure distances from there. In this simulation the nearby listings stay the same.",
          },
          levels: { n: 6, value: (f, lift) => f + (lift ? "L" : ""), parse: floorOf, short: f => ORD(f), label: f => ORD(f) + " floor",
            title: "Which floor?", you: "Your flat", ground: "Ground floor · shops", liftLabel: "Lift in the building", confirm: "This is my flat", aria: "Floor of the flat" },
          consequence: (v, a) => {
            const e = H.estimate([], { ...overOf(a), ...floorOf(v) }), b = H.estimate([], { ...overOf(a), ...floorOf("3L") }), d = e.ask - b.ask;
            return { big: "≈ " + MK(e.ask), line: Math.abs(d) < 5000 ? "Fair asking, est., as in your notes" : `Fair asking, est.: ${d > 0 ? "+" : "−"}${czk(Math.abs(d))} against your notes` };
          },
          says: v => { const f = floorOf(v); return `${ORD(f.floor)} floor${f.lift ? " with a lift" : " without a lift"}. I'll measure the 12 nearby listings from your building and adjust each for floor and lift.`; },
          learn: {
            cta: "New to selling?", title: "Why the floor matters",
            lead: "Buyers pay for light, quiet and stairs they don't have to climb. In Vinohrady that is worth a few percent of the price.",
            sections: [
              ["What I assume", ["Ground and first floors ask about 4% less than a third floor with a lift.", "Fourth floor and up without a lift: about 5% less.", "Fifth or sixth floor with a lift: about 1% more."]],
              ["Why start on a map", ["Nearby listings are the best evidence of a price, so I measure each one from your building.", "The map ships with Athena: your address never goes to a map service."]],
            ],
            from: "Rules drawn from 84 sales in 2026 · simulated",
          },
        },
        {
          id: "flat", short: "Size and rooms", kind: "plan",
          q: "Is this the flat? Check the size, rooms and condition.",
          why: "Size sets most of the price; the balcony and the condition adjust it. I drew the plan from your notes.",
          rec: FLAT_REC, because: "From your notes: 68 m², 3+kk, a 5 m² balcony, renovated in 2022.",
          options: a => [...new Set([FLAT_REC, a.flat].filter(Boolean))].map(v => ({ v, label: flatLabel(v), short: flatShort(v) })),
          plan: {
            decode: flatOf, encode: st => [st.area, st.layout, st.balcony, st.cond].join("|"),
            fields: [
              { id: "area", label: "Size", type: "range", min: 40, max: 110, fmt: v => v + " m²", hint: "Floor area, without the balcony" },
              { id: "layout", label: "Rooms", type: "chips", options: [["2+kk", "2+kk"], ["3+kk", "3+kk"], ["3+1", "3+1"], ["4+kk", "4+kk"]], hint: "“kk” means the kitchen is part of the living room" },
              { id: "balcony", label: "Balcony", type: "chips", options: [[0, "None"], [3, "3 m²"], [5, "5 m²"], [8, "8 m²"]] },
              { id: "cond", label: "Condition", type: "chips", options: [["ren", "Renovated"], ["good", "Good"], ["orig", "Original"]] },
            ],
            rooms: roomsOf,
            consequence: (st, a) => { const e = H.estimate([], { ...overOf(a), area: st.area, balcony: st.balcony, condition: COND[st.cond] }); return { big: "≈ " + MK(e.ask), line: `Fair asking, est. · ${K.fmt.intCz(e.rate)} Kč per m²` }; },
            says: st => { const e = H.estimate([], { area: st.area, balcony: st.balcony, condition: COND[st.cond] }); return `${st.area} m², ${st.layout}, ${st.balcony ? "a " + st.balcony + " m² balcony" : "no balcony"}, ${COND[st.cond].toLowerCase()}: about ${MK(e.ask)} to ask (est.).`; },
            confirm: "That's my flat",
          },
          says: v => `${flatLabel(v)}. I'll scale each nearby listing to this flat and draw a floor plan for the ad.`,
          learn: {
            cta: "New to selling?", title: "Size, rooms and condition",
            lead: "Price per square metre does most of the work; the rest are adjustments. Only what changes the price is asked here.",
            sections: [
              ["Reading “3+kk”", ["The first number counts rooms; “kk” means a kitchenette inside the living room.", "“3+1” has a separate kitchen. Buyers compare like with like, so I match listings by size, not by the label."]],
              ["What moves the price", ["Size: smaller flats ask more per m², so I scale every listing to yours.", "Balcony: about 2.5% plus 0.4% per m².", "Condition: unrenovated flats ask about 6% less; original ones about 12%."]],
            ],
            from: "From 12 nearby listings and 84 sales · simulated",
          },
        },
        {
          id: "papers", short: "Still to get", kind: "checklist",
          q: "Which of these do you already have?",
          why: "A sale needs a few papers. Anything missing becomes a step in the plan, not a blocker.",
          rec: ["penb", "extract", "plan"], because: "Your notes mention 4 photos and the monthly charges, so I marked those as there. I found no certificate, extract or floor plan.",
          options: [
            ...H.papers.map(p => ({ v: p.id, label: p.label, short: p.short, sub: p.sub, adds: p.step,
              have: { penb: "I'll read the class from your PDF", extract: "I'll check the owner and any mortgage", plan: "I'll tidy it for the ad", photos: "I'll pick the best and tidy clutter", svj: "I'll put the charges in the ad" }[p.id] })),
            { v: "none", label: "Nothing missing", short: "Nothing", hidden: true },
          ],
          summary: (v, a) => {
            const P = planOf({ ...a, papers: v }), n = P.miss.length, g = P.steps.filter(s => s.gate).length;
            return { kicker: "Listing could go live", big: K.fmt.dow(P.listAt),
              line: n ? `${n} step${n === 1 ? "" : "s"} added${g ? `, ${g} for you to sign` : ""}.${P.miss.includes("penb") ? " Class G until the certificate." : ""}` : "Nothing to prepare." };
          },
          says: v => { const miss = v.filter(x => PAPERS[x]); return miss.length ? `${miss.length} thing${miss.length === 1 ? "" : "s"} to prepare: ${miss.map(x => PAPERS[x].label.toLowerCase()).join(", ")}. Each is a step on the timeline; bookings and messages wait for your signature.` : "Everything is there. The listing can be ready in six days."; },
          learn: {
            cta: "New to selling?", title: "The papers a sale needs",
            lead: "None of these stops you from starting. Missing ones become steps, with what they cost and who does them.",
            sections: [
              ["Required by law", ["Energy certificate (PENB): every sale ad must state the energy class. Without one, the ad has to say G, the lowest, which buyers read as costly to heat."]],
              ["Asked by buyers", ["Ownership extract: buyers' lawyers check the owner and any mortgage before a reservation.", "Building papers: monthly charges and the repair fund of the owners' association.", "Floor plan and photos: most buyers skip ads without them."]],
            ],
            from: "Fees are estimates · simulated",
          },
        },
        {
          id: "price", short: "Price or speed", kind: "tradeoff",
          q: "What matters more to you: the price, or selling soon?",
          why: "Asking more costs time. This sets where I put the list price on that curve.",
          rec: "balanced", because: `The highest price that still sells within 60 days ${pct(at(E.list).p60)} of the time.`,
          options: a => H.stops(estOf(a)).map(s => ({ v: s.v, label: s.label, short: s.short, sub: `List ${MK(s.list)} · ≈ ${Math.round(s.st.dom)} days` })),
          curve: a => {
            const e = estOf(a), stops = H.stops(e), lo = stops[0].list * .985, hi = stops[4].list * 1.015;
            const samples = H.curve(e, lo, hi, 80);
            const LINE = {
              fast: "Below the fair price: quick interest, but buyers would have paid more.",
              fair: "At the fair price: most buyers see it as right, and it moves.",
              balanced: "My suggestion: the highest price that still usually sells within two months.",
              high: "Buyers will negotiate, and it likely sits for a month or more.",
              top: "Only if you can wait: half the time it won't sell within 60 days.",
            };
            return {
              stops: stops.map(s => ({ v: s.v, x: s.list, p: s.st.p60, short: s.short, label: s.label, tick: M(s.list), big: MK(s.list), line: LINE[s.v],
                reads: [["To an offer", "≈ " + Math.round(s.st.dom) + " days"], ["Sold in 60 days", pct(s.st.p60), s.st.p60 < .5 ? "bad" : s.st.p60 < .8 ? "warn" : "good"], ["Likely sale", "≈ " + M(s.st.sale)]] })),
              samples: samples.map(s => ({ x: s.list, p: s.p60, d: s.dom })), dmax: 90,
              slow: samples.find(s => s.p60 < .5)?.list, slowLabel: "Slow",
              yLabel: "Chance of a sale within 60 days", dLabel: "Days on the market", xLabel: "List price · est.",
            };
          },
          says: (v, a) => { const s = stopOf({ ...a, price: v }); return `${s.label}: I'll aim at ${MK(s.list)}. Similar flats took about ${Math.round(s.st.dom)} days, and ${pct(s.st.p60)} sold within 60 days (simulated).`; },
          learn: {
            cta: "New to selling?", title: "Asking price and selling price",
            lead: "The asking price is where talks start. Flats here sold 3.6% below their last asking price in 2026.",
            sections: [
              ["Why asking more costs time", ["Each step above the fair price turns some buyers away, so the flat waits longer for an offer.", "A listing that sits for weeks looks overpriced, and price cuts later tend to cost more than starting right."]],
              ["What I suggest", [`List at ${MK(E.list)}: the highest round price that keeps about an ${pct(at(E.list).p60)} chance of a sale within 60 days.`]],
            ],
            from: "84 sales in 2026 · simulated",
          },
        },
        {
          id: "reach", short: "Who sees it", kind: "reach",
          q: "Where should the listing go, and what will buyers see?",
          why: "Each portal reaches different buyers for a 30-day fee. Publishing always waits for your signature.",
          rec: ["sreality", "bezrealitky"], because: "Most buyers search these two; iDNES mostly repeats them (simulated).",
          options: [
            ...H.portals.map(p => ({ v: p.id, label: p.name, short: p.name.replace(/\.cz$/i, ""), sub: p.buyers, share: p.share, fee: "est. " + K.fmt.czk(p.fee) })),
            { v: "auto", label: "Publish as soon as it's ready", locked: "Publishing always needs your signature." },
            { v: "alter", label: "Brighten the rooms in photos", locked: "I never change what a buyer will see at a viewing." },
          ],
          reach: {
            where: "Portals · share of buyers, est.", who: "What buyers see",
            toggles: [
              { id: "exact", label: "Exact address", default: false, off: "Street only", on: "Building number shown" },
              { id: "phone", label: "Your phone", default: false, off: "Hidden · portal inbox", on: "Shown to buyers" },
              { id: "tidy", label: "Tidied photos", default: true, off: "As taken", on: "Clutter removed, disclosed" },
            ],
            card: adCard,
            summary: sel => {
              const on = sel.filter(v => PORTALS[v]), fee = on.reduce((s, v) => s + PORTALS[v].fee, 0);
              return { big: on.length ? `Publish on ${on.length} · est. ${K.fmt.czk(fee)}` : "Kept private for now", line: on.length ? "For 30 days. Waits for your signature." : "Nothing is published until you choose a portal and sign.", confirm: on.length ? "Use these" : "Keep it private" };
            },
            says: (v, x) => {
              const on = v.filter(p => PORTALS[p]), fee = on.reduce((s, p) => s + PORTALS[p].fee, 0);
              return (on.length ? `${on.length} portal${on.length === 1 ? "" : "s"}, est. ${K.fmt.czk(fee)} for 30 days. ` : "No portal for now. ") +
                `Buyers see ${x.exact ? "the full address" : "the street, not the building"}; ${x.phone ? "your phone number is shown" : "replies go to the portal inbox"}. Publishing waits for your signature.`;
            },
          },
          says: v => { const on = v.filter(p => PORTALS[p]); return on.length ? `${on.length} portal${on.length === 1 ? "" : "s"}. Publishing waits for your signature.` : "No portal, then. The listing stays on this computer."; },
          learn: {
            cta: "New to selling?", title: "Publishing, safely",
            lead: "Once a listing is public, copies spread to aggregators. So I keep the address and your number back until you choose otherwise.",
            sections: [
              ["Portals", ["Sreality reaches most buyers; Bezrealitky draws buyers avoiding agents' fees; iDNES mostly repeats the other two.", "Each charges for 30 days; fees here are estimates."]],
              ["Always yours to sign", ["Publishing, every reply that goes out and every offer you accept.", "Photos are only tidied of movable clutter, and the ad says so in both languages."]],
            ],
            from: "Reach shares are estimates · simulated",
          },
        },
        {
          id: "after", short: "After the sale", kind: "choice",
          q: "Once the flat is sold, what should happen to this workspace?",
          why: "It decides what I keep after the sale. You can change it later.",
          rec: "close", because: "Most people sell one home: keep the papers, revoke the rest.",
          options: [
            { v: "grow", label: "Keep it for the next property", short: "Next property", sub: "Sell or let another flat from here", says: "Then the next flat starts from here: the prices, the assessor and your portal accounts." },
            { v: "reuse", label: "Keep a checklist for my next move", short: "Sale checklist", sub: "The steps, without prices or people", says: "Then I'll keep the steps as a checklist and drop the prices and buyers' details." },
            { v: "close", label: "Archive it after the sale", short: "Archive", sub: "Keep the papers, revoke access", says: "Then I'll archive the papers you need and revoke access once the flat is sold." },
          ],
        },
      ],

      model(a) {
        const e = estOf(a), P = planOf(a), fl = a.place ? floorOf(a.place) : null, ft = a.flat ? flatOf(a.flat) : null;
        const miss = P.miss, st = P.st, has = id => !!miss && !miss.includes(id);
        const ptl = a.reach ? a.reach.filter(x => PORTALS[x]) : null;
        const fees = (ptl || []).reduce((s, x) => s + PORTALS[x].fee, 0);
        const gated = P.steps.filter(s => s.gate);
        const tiles = [
          { id: "map", label: "Nearby asking prices", sub: fl ? "12 listings within 700 m" : "Where is the flat?", guess: !fl,
            place: fl ? { pin: [0, 0], ring: 700, dots: H.comps.map(c => ({ x: c.x, y: c.y })) } : {} },
          { id: "estimate", label: "Fair price", sub: ft ? "≈ " + M(e.ask) : fl ? "≈ " + M(e.ask) + " · rough" : "From your notes", guess: !fl },
          st ? { id: "strategy", label: "Price and time", sub: `${pct(st.st.p60)} in 60 days` } : null,
          miss ? { id: "photos", label: "Photos", sub: has("photos") ? "4 photos · 2 rooms" : "Photographer first", gate: !has("photos") } : null,
          { id: "listing", label: "The listing", sub: miss ? (has("penb") ? "CZ + EN · your class" : "CZ + EN · class G") : "Not shaped yet", guess: !miss },
        ];
        const timeline = [
          miss ? { id: "prep", label: "Papers", when: miss.length ? `${miss.length} step${miss.length === 1 ? "" : "s"}` : "All there", sub: P.steps.map(s => s.label).join(", "), gate: gated.length > 0 } : null,
          { id: "list", label: "Listed", when: miss ? K.fmt.day(P.listAt) : "?", guess: !miss, gate: !!ptl?.length, sub: ptl ? `${ptl.length} portal${ptl.length === 1 ? "" : "s"}` : "" },
          { id: "offer", label: "Offers", when: st ? "≈ " + K.fmt.day(P.offerAt) : "?", guess: !st, gate: true, sub: "You decide every offer" },
          { id: "sold", label: "Handover", when: st ? "≈ " + K.fmt.month(H.addDays(P.offerAt, 45)) : "?", guess: !st },
        ].filter(Boolean);
        const sources = [
          { id: "brief", label: "Your notes", short: "Notes", sub: "68 m², 3+kk, 3rd floor", kind: "you" },
          fl ? { id: "osm", label: "Street map", short: "Map", sub: "OpenStreetMap, bundled", kind: "file" } : null,
          fl ? { id: "portals", label: "Asking prices", short: "Asking prices", sub: "12 listings · public pages", kind: "web" } : null,
          ft ? { id: "sales", label: "Sales records", short: "Sales", sub: "84 sales in 2026 · simulated", kind: "file" } : null,
          has("photos") ? { id: "phone", label: "Your photos", short: "Photos", sub: "4 images", kind: "device" } : null,
          has("penb") ? { id: "penb", label: "Energy certificate", short: "Certificate", sub: "Your PDF", kind: "file" } : null,
        ];
        const outputs = [
          { id: "price", label: "A price to ask", sub: st ? MK(st.list) + " · est." : "Once you choose price or speed" },
          ptl?.length ? { id: "publish", label: `Publish on ${ptl.length} portal${ptl.length === 1 ? "" : "s"}`, sub: `est. ${K.fmt.czk(fees)} for 30 days`, gate: true } : null,
          ...gated.map(s => ({ id: "step-" + s.id, label: s.label, sub: s.gate, gate: true })),
        ];
        return {
          title: "Price the flat and <em>list it</em>",
          need: "Sell the flat in Vinohrady at a good price, at your pace, with a listing ready to publish.",
          tiles, timeline, sources, outputs,
          links: [["portals", "map"], ["brief", "estimate"], ["sales", "estimate"], ["photos", "step-photos"], ["listing", "publish"]],
          done: [
            "You know a fair price and its range",
            st ? `${pct(st.st.p60)} chance of a sale within 60 days` : null,
            ptl ? (ptl.length ? `Live on ${ptl.length} portal${ptl.length === 1 ? "" : "s"}, after you sign` : "A listing ready, kept private") : "A listing ready to publish",
          ],
          athena: [
            fl ? "Adjust 12 nearby listings to your flat" : "Find your flat on the map",
            ft ? "Weigh 84 recorded sales" : null,
            miss?.includes("plan") ? "Draw the floor plan" : null,
            "Write the ad in Czech and English",
            gated.length ? "Draft the bookings and requests" : null,
          ],
          you: [
            "The list price",
            ptl?.length ? "Publishing" : null,
            ...gated.map(s => s.label),
            miss?.includes("extract") ? "Fetch the ownership extract" : null,
            "Every offer",
          ],
          tech: [
            fl ? "Bundled map: your address stays here" : null,
            fl ? "Copies 12 asking prices, read-only" : null,
            ft ? "Reads 84 sales from 2026 (simulated)" : null,
            has("photos") ? "Edits photos here; originals stay" : null,
            "Runs the price model on this computer",
          ],
          after: { grow: "kept for the next property", reuse: "kept as a sale checklist", close: "archived after the sale" }[a.after] || null,
        };
      },
      prompts: [
        { label: "I've never sold a flat", run: c => c.say("Then I explain more, not ask more. Every question has “What it means” beside it, and in the workspace any panel opens into a fuller view with the reasons.") },
        { label: "Who will know?", run: c => c.say("No one, until you sign. I read public portal pages and a bundled map, so no service sees your address. Buyers only see what you publish.") },
      ],
    },

    next: a => { const o = outOf(a); return {
      date: "Wed 28 Apr",
      jump: "Nine weeks later · simulated",
      title: "The flat is sold. <em>What next?</em>",
      rec: a => a.after || "close",
      outcome: {
        big: `Sold for ${MK(o.sold)}`,
        sub: `Reserved ${o.days} days after listing at ${MK(o.list)}, close to the ${MK(o.expect)} I expected. Simulated, ${o.story}.`,
        // The first four show at L0: what you asked, how fast, against the estimate, and what's next.
        facts: [
          ["Listed at", MK(o.list)],
          ["Sold after", `${o.days} days`],
          ["My estimate", "≈ " + MK(o.expect)],
          ["Handover", "Fri 14 May"],
          ["Fair price", `${MK(o.ask)} est. · 24 Feb`],
          ["Energy class", "C · from 9 Mar"],
          ["Viewings", "14 · from 41 replies"],
          ["Costs", `${K.fmt.czk(H.portals.filter(p => p.id !== "idnes").reduce((t, p) => t + p.fee, 0) + 4500)} est.`],
        ],
        receipts: ["Assessor booking · 24 Feb", "Listing on 2 portals · 2 Mar", `Reservation at ${MK(o.sold)} · ${o.reserved}`],
      },
      why: {
        grow: "If you sell or let another flat, it starts here: the prices nearby, the assessor, your portal accounts and the questions buyers asked. Two questions instead of six.",
        reuse: "If you move again in a few years, the steps are enough: certificate first, then photos, price, portals, reservation and handover. No prices or buyers' details.",
        close: "Most people sell one home. I'd keep the contract, the tax papers and the certificate, delete everything about buyers, and revoke portal access.",
      },
      say: [
        `Nine weeks later. The flat sold for ${MK(o.sold)}, ${o.days} days after listing at ${MK(o.list)}, close to the ${MK(o.expect)} I expected. Handover is on 14 May. Simulated.`,
        null,
        "Here's what I'd keep. Switch off anything you'd rather I forget, then sign the path you choose.",
      ],
      paths: {
        grow: {
          label: "Next property", sub: "Sell or let another flat from here",
          says: "Grow: the next flat starts from this one, with the prices, the assessor and your portal accounts already in place.",
          timeline: [
            { when: "24 Feb", label: "Build-up", sub: "6 answers", state: "done" },
            { when: "2 Mar", label: "Listed", sub: MK(o.list), state: "done" },
            { when: o.reserved, label: "Reserved", sub: MK(o.sold), state: "done" },
            { when: "Today", label: "Next flat", sub: "2 questions", state: "now" },
            { when: "14 May", label: "Handover", sub: "Keys, meters", state: "next" },
            { when: "Autumn", label: "Sell or let", state: "later" },
          ],
          carry: ["12 nearby asking prices and 84 sales, refreshed monthly", "The assessor and the photographer, with what they charged (est.)", "Your Sreality and Bezrealitky accounts, paused until you sign", "23 questions buyers asked, with your answers, no names"],
          ask: [{ id: "place", q: "Which flat is it this time?" }, { id: "price", q: "Price or speed, this time?" }],
          sign: { title: "Keep Vinohrady for the next property", meta: "Keeps prices and contacts · access paused",
            fields: [["Project", "Vinohrady"], ["Next", "Another flat · build-up with 2 questions"], ["Access", "Portals paused until you start"]],
            checks: [{ t: "Portal access is paused, not used. Nothing is published." }, { t: "Buyers' names and phone numbers are deleted; their questions stay, anonymised." }, { t: "The contract and tax papers stay in the archive." }],
            action: "Hold to keep for the next property", after: "Kept on this computer. Simulated." },
          stamp: "Ready for the next one", done: "Kept. The next flat starts from here, with two questions, not six.",
        },
        reuse: {
          label: "Sale checklist", sub: "The steps for your next move, no data",
          says: "Reuse: I keep the steps as a checklist and drop the prices, photos and buyers.",
          kitTitle: "The sale checklist", unit: "Days from first sentence to a live listing",
          kit: [
            { label: "Energy certificate first", sub: "Book it before the photos · about a week" },
            { label: "Price from nearby asks", sub: "Adjusted, weighted, then a list price" },
            { label: "Declutter, and say so", sub: "Disclosed in both languages" },
            { label: "Two portals, you sign", sub: "Replies drafted, never sent unseen" },
          ],
          runs: [{ label: "This sale", v: 6, fmt: d => d + " days" }, { label: "Next move", v: 3, est: true, fmt: d => d + " days" }, { label: "After that", v: 2, est: true, fmt: d => d + " days" }],
          ask: [{ id: "place", q: "Where is the next home?" }],
          sign: { title: "Save the sale checklist", meta: "Keeps the steps · deletes prices and people",
            fields: [["Checklist", "Selling a flat in Prague"], ["Keeps", "Steps, signatures, timings"], ["Deletes", "Prices, photos, buyers' details"]],
            checks: [{ t: "Portal access is revoked now." }, { t: "The contract and tax papers stay in the archive." }],
            action: "Hold to save the checklist", after: "Checklist saved on this computer. Simulated." },
          stamp: "Checklist saved", done: "Saved. Your next move starts from the checklist.",
        },
        close: {
          label: "Archive", sub: "Sold. Keep the papers, revoke access.",
          says: "Close: I keep the papers you'll need, delete everything about buyers, and revoke both portals.",
          keep: ["Reservation and purchase contract", "Papers for your tax return: contracts, renovation invoices", "Energy certificate, class C, valid to 2037"],
          remove: ["12 asking prices and 84 sales records", "Original and edited photos", "41 buyer replies, with names and phone numbers"],
          revoke: ["Sreality.cz", "Bezrealitky.cz", "Your photos folder"],
          retention: "The archive stays on this computer, about 3.2 MB (est.), mostly the certificate and contracts. Nothing syncs.",
          sign: { title: "Archive Vinohrady and revoke access", meta: "2 portals · buyers' details deleted",
            fields: [["Project", "Vinohrady"], ["Keeps", "Contracts, tax papers, certificate"], ["Revokes", "2 portals, photos folder"]],
            checks: [{ t: "Buyers' names and numbers are deleted from this computer." }, { t: `The listing was withdrawn from both portals on ${o.reserved}.` }, { t: "Reopening needs a new build-up and new access." }],
            action: "Hold to archive", after: "Archived. Access revoked. Simulated." },
          stamp: "Archived", done: "Archived. Both portals are revoked and buyers' details are gone.",
        },
      },
      memory: [
        { group: "What worked", items: [
          { id: "m:list", label: `Listing ${Math.abs(o.over * 100).toFixed(1)}% ${o.over >= 0 ? "over fair still sold" : "under fair sold fast"}`, sub: `${o.days} days · one sale, a weak signal` },
          { id: "m:photos", label: "Disclosed decluttering", sub: "No complaints at 14 viewings" },
        ] },
        { group: "People", items: [
          { id: "m:assessor", label: "Energie Praha (fictional)", sub: "est. 4 500 Kč · booked 24 Feb" },
          { id: "m:buyers", label: "What buyers asked", sub: "23 questions, names removed" },
        ] },
      ],
      prompts: [
        { label: "How close were you?", run: c => c.say(`I expected a sale near ${MK(o.expect)} after about ${Math.round(o.dom)} days. It sold for ${MK(o.sold)} after ${o.days} days, ${Math.abs(o.diff * 100).toFixed(1)}% ${sgn(o.diff)} that. One sale proves little, so next time I'll still give a range.`) },
      ],
    }; },
  });
})();
