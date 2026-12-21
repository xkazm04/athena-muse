"use strict";
// Papertrail journey: a calibrated build-up, then what happens after the 2026 return is drafted.
// Every count comes from W.ocr, the same model the Use scene runs on. Fictional scans, simulated runs.
// Profile (FRAMEWORK.md §11): stakes 3 (a tax filing), reversibility 2, sensitivity 2, recurring, documents.
// Budget 2 + 3 + 2 + 0 + 0 + 2 = 9, a ceiling. Intake mode: calibrate. Athena reads three of the person's own
// scans and is corrected on them, which answers four questions an interview would ask (which reader to trust,
// how sure it is, where it fails, how many scans to check). Five steps in all. Blueprint archetype: pipeline.
(() => {
  const O = W.ocr, T0 = O.story.defaultThreshold;
  const int = n => K.fmt.int(Math.round(n));
  const usd = n => "$" + n.toFixed(2);
  const hrs = x => (x < 1 ? Math.max(1, Math.round(x * 60)) + " min" : x.toFixed(1) + " h");
  const min = v => v + " min";
  const few = x => (x < 1 ? "<1" : "≈" + int(x)); // expected wrong amounts
  const CARDS = O.docs.filter(d => d.card).length, JAN_CARDS = O.january.filter(d => d.card).length;
  const CHECKED = { "60": 60, "3": 3, none: 0 };
  const PADDLE = O.measured("paddle"), TESS = O.measured("tess");
  const pc1 = v => (v * 100).toFixed(1) + "%";
  const YEAR = O.route(T0), JAN = O.batch(T0);
  const THRESH = Array.from({ length: 18 }, (_, i) => +(.8 + i * .01).toFixed(2));
  // A receipt, drawn for the scan tile (viewBox 120 × 64, strokes only).
  const RECEIPT = '<path d="M40 4H80V54l-4 4-4-4-4 4-4-4-4 4-4-4-4 4-4-4-4 4-4-4Z"/><path d="M47 14H73M47 22H67M47 32H73M47 40H73M47 48H62"/><path d="M14 18H30M14 30H26M90 22H106M94 34H106"/>';

  // How the scans travel: PaddleOCR here, then the cloud model for doubtful scans (masked), all to the cloud, or local only.
  // Before the cloud question is answered, estimates assume the suggestion (masked help for doubtful scans).
  function plan(a) {
    const t = a.balance ?? T0, m = a.cloud || "masked";
    if (m === "all") {
      const e = O.evaluate("cloud", t), j = O.evaluate("cloud", t, O.january);
      return { t, m, r: { local: 0, cloud: e.docs, cloudAuto: e.auto, review: e.review, reviewHours: e.reviewHours, money: e.money, cost: e.cost, masked: CARDS, filed: e.auto, minutesLocal: 0 },
        j: { cloud: j.docs, review: j.review, cost: j.cost, masked: JAN_CARDS } };
    }
    const cloud = m !== "local";
    return { t, m, r: O.route(t, { cloud }), j: O.batch(t, { cloud }) };
  }

  // Three of the person's own scans, as PaddleOCR on this computer reads them. Two readings are wrong, both unsure.
  const HINT = { "3:6": "−90 − 18 makes −108. Did I lose a minus sign?", "4:1": "The date is handwritten. Is the second digit a 3 or an 8?" };
  const SAY = { 3: "A credit note from Fern Ltd. I'm unsure of one field.", 4: "A taxi receipt with a handwritten date. One field again." };
  const SAMPLES = [0, 3, 4].map(i => {
    const e = O.exemplars[i], ty = O.types[e.type], run = O.docs[i].runs.paddle;
    return {
      id: "s" + i, title: `${ty.label} · ${e.truth[0]}`, sub: ty.defect.toLowerCase(), say: SAY[i], render: () => O.paper(i),
      fields: O.fields.map((f, fi) => { const r = e.read.paddle[fi]; return { f: fi, label: f.label, read: r ? r[0] : e.truth[fi], conf: run.conf[fi], suggest: e.truth[fi], hint: HINT[i + ":" + fi] }; }),
    };
  });
  let last = null; // the model for the current answers, for narration that counts what was built
  let learnedBar = null; // the bar the samples taught, so "Decide for me" on the curve picks what the curve suggests

  L.flow("ocr", {
    build: {
      intake: "calibrate", archetype: "pipeline",
      request: "Please file my 2026 expense scans for the VAT return. There are about 1,200.",
      when: "Wed 24 Feb · 10:42",
      first: "Let's start with your paper, not a form. I'll read three of your scans while you watch; correct me where I'm wrong, and that sets how far I trust myself. Then four short questions.",
      get ready() {
        const m = last, g = m ? m.outputs.filter(o => o && o.gate).length : 0;
        return `That's the full picture: ${m ? m.tiles.filter(Boolean).length : 4} panels, and ${g} thing${g === 1 ? "" : "s"} wait for your signature. Allow read-only access and I'll build the workspace.`;
      },
      whyAsk: "A tax filing like this could take nine questions. Checking three of your scans together answers five: which reader to trust, where it fails, how its sureness maps to mistakes, how sure it must be and whether to check more. The other four each change what I build: how many scans come to you, what leaves this computer, how lines are filed and what happens after.",
      questions: [
        {
          id: "samples", short: "Your scans", kind: "calibrate-samples",
          q: "Is this what your scans say?",
          why: "Three of your own scans tell me more than questions would: where I go wrong, and how sure I was when I did.",
          samples: SAMPLES, doubt: .9, floor: T0, skip: "none",
          rec: "60", because: "60 scans cover every kind of paper you have, so every figure is measured, not estimated.",
          reliability: () => O.fields.map((f, fi) => ({ label: f.label, v: PADDLE.perField[fi], note: "Estimated from your 3 scans and PaddleOCR on receipts like yours" })),
          learned: X => {
            learnedBar = X.bar ?? null;
            const res = Object.values(X.res), wrong = res.filter(r => !r.ok);
            return [
              wrong.length ? `I was wrong on ${wrong.map(r => `${r.label.toLowerCase()} (${r.conf.toFixed(2)} sure)`).join(" and ")}.` : "I read every field right.",
              `So a scan files itself only above ${X.bar.toFixed(2)}; below, it goes to you or the cloud.`,
            ];
          },
          says: v => ({
            "60": "Then I check 57 more with you before January runs. Every accuracy figure is then measured on your own paper, 480 fields.",
            "3": "Three it is. My figures stay estimates, so I'll show them with wider margins.",
            none: `Then I can't measure accuracy, only how sure each reader says it is. In the example workspace Tesseract was sure of ${TESS.silentMoney} of its ${TESS.moneyErrors} wrong amounts.`,
          })[v],
          options: [
            { v: "60", label: "Check 57 more before January runs", short: "3 now, 57 later", sub: "About 20 minutes, est. Then figures are measured." },
            { v: "3", label: "These 3 are enough for now", short: "Only these 3", sub: "Figures stay estimates, with wide margins." },
            { v: "none", label: "Don't check, trust the readers' confidence", short: "None checked", sub: "I can't tell a sure mistake from a right one." },
          ],
        },
        {
          id: "balance", short: "Checking", kind: "calibrate-tradeoff",
          q: "Where on this curve should I stop and ask you?",
          why: "A scan files itself only when I'm sure of every field. A higher bar lets fewer mistakes through and sends more scans to you.",
          rec: a => (a.samples !== "none" && THRESH.includes(learnedBar) ? learnedBar : T0), because: "Past 0.90 the wrong amounts barely fall, while your checking grows by hours.",
          options: THRESH.map(t => ({ v: t, short: `Accept at ${t.toFixed(2)}`, label: `Accept without a look at ${t.toFixed(2)}` })),
          curve(a, x) {
            const unknown = a.samples === "none", m = a.cloud || "masked", other = m === "local" ? "masked" : "local";
            const pts = mode => THRESH.map(t => { const { r } = plan({ ...a, cloud: mode, balance: t }); return { v: t, x: r.reviewHours, y: r.money }; });
            const name = { masked: "With masked cloud help", local: "On this computer only", all: "Everything to the cloud" };
            return {
              series: [{ id: m, label: name[m], pts: pts(m) }, { id: other, label: name[other], pts: pts(other), ghost: true }],
              x: { label: "Your checking time, hours a year", max: 14, ticks: [0, 2, 4, 6, 8, 10, 12, 14], fmt: v => v + " h" },
              y: { label: "Wrong amounts in the return, est.", max: 12, ticks: [0, 4, 8, 12], unknown, unknownText: "Wrong amounts unknown: no checked scans" },
              stops: [[.8, "Light"], [.9, "Balanced"], [.94, "Careful"], [.96, "Strict"]],
              suggest: x.samples?.bar && a.samples !== "none" ? x.samples.bar : T0,
              because: x.samples?.bar > T0 && a.samples !== "none" ? "you caught me wrong while I was sure, so I start higher." : "past it, errors barely fall while your checking grows by hours.",
              readout: t => {
                const { r } = plan({ ...a, balance: t });
                return { big: int(r.review), unit: r.review === 1 ? "scan comes to you" : "scans come to you", lines: [
                  `About ${hrs(r.reviewHours)} of checking a year`,
                  unknown ? "Wrong amounts: unknown" : `${few(r.money)} wrong amounts in the return, est.`,
                  // What leaves is the next question: shown once it is answered.
                  !a.cloud ? null : m === "local" ? "Nothing leaves this computer" : `${int(r.cloud)} masked images leave a year`,
                ].filter(Boolean) };
              },
            };
          },
          says: (v, a) => { const { r } = plan({ ...a, balance: v }); return `At ${v.toFixed(2)}: ${int(r.review)} scans come to you, about ${hrs(r.reviewHours)} a year. ` + (a.samples === "none" ? "Without checked scans I can't estimate wrong amounts." : `${few(r.money)} wrong amounts get through (est.).`); },
        },
        {
          id: "cloud", short: "Cloud", kind: "calibrate-preview",
          q: "May doubtful scans go to the cloud model, like this?",
          why: "Handwriting and blurred print are where I fail on this computer. The cloud model reads them better, but the image leaves.",
          rec: "masked", because: "Only a quarter of the scans need it, and no card number leaves.",
          here: () => O.paper(4), hereLabel: "On this computer", hereCaption: "A doubtful scan: handwritten date, card number printed.",
          view(v, a) {
            const { r } = plan({ ...a, cloud: v === "raw" ? "masked" : v }), local = plan({ ...a, cloud: "local" }).r, masked = plan({ ...a, cloud: "masked" }).r;
            if (v === "local") return { label: "What leaves", state: "none", caption: `Nothing. ${int(local.review - masked.review)} more scans come to you instead.` };
            if (v === "raw") return { label: "Unmasked", state: "locked", html: O.paper(4), caption: "This option is locked." };
            return { label: "What the cloud model gets", state: "masked", html: O.paper(4, { mask: true }),
              caption: v === "all" ? `All ${int(O.TOTAL)} scans leave like this · est. ${usd(r.cost)} a year` : `≈${int(r.cloud)} doubtful scans a year leave like this · est. ${usd(r.cost)}` };
          },
          options: [
            { v: "masked", label: "Doubtful ones only, card numbers masked", short: "Doubtful, masked", sub: "Page image only. No file name, inbox or bank data.", says: "Only doubtful and handwritten scans leave, masked, and only after you sign each batch." },
            { v: "local", label: "Keep everything on this computer", short: "Local only", sub: "The scans the cloud would read come to you.", says: "Nothing leaves. The scans the cloud model would have read come to you instead." },
            { v: "all", label: "Send every scan, masked", short: "Everything, masked", sub: "About 4× the cost, and you'd still check some.", says: `Every image leaves, masked: about four times the cost, and you'd still check ${int(O.evaluate("cloud", T0).review)}.` },
            { v: "raw", label: "Send images as they are", short: "Unmasked", locked: "Card numbers are always masked before an image leaves." },
          ],
        },
        {
          id: "rules", short: "Filing", kind: "assume",
          q: "Can I file them the usual way?",
          why: "Small rules decide where an amount lands. I'd rather ask once than have you move lines later.",
          statement: "I'll draft one line per scan under the month printed on it, count credit notes as refunds and convert currencies at the receipt-date rate. You submit the return yourself.",
          yes: { v: "usual", label: "Yes, that's how we file", short: "The usual way", says: "Then each line lands in the month on its receipt, and credit notes come off the total." },
          rec: "usual", because: "That's how most small businesses file, and it needs no extra access.",
          options: [
            { v: "usual", label: "Yes, the usual way", short: "The usual way", sub: "Receipt month · refunds negative · receipt-date rates", says: "Then each line lands in the month on its receipt, and credit notes come off the total." },
            { v: "paid", label: "File by the date I paid", short: "By payment date", sub: "I'd read your bank statement, read-only", says: "Then I'll read payment dates from your bank statement, read-only." },
            { v: "accountant", label: "Ask my accountant first", short: "Ask the accountant", sub: "One short question by mail, signed by you", says: "I'll draft one short question to your accountant. It waits for your signature." },
            { v: "check", label: "No drafts, just flag problems", short: "Flag problems", sub: "You type the return yourself", says: "No drafts, then. You get a list of scans to look at, and type the return yourself." },
            { v: "submit", label: "Submit the return for me", short: "Submit for me", locked: "Submitting a tax return always needs your signature. You send it yourself." },
          ],
        },
        {
          id: "after", short: "After filing", kind: "choice",
          q: "Once the 2026 return is in, what should happen to this workspace?",
          why: "It decides what I keep. You can change it later.",
          rec: "reuse", because: "Expenses arrive every month in the same shape, and each month you check makes the next one quicker.",
          options: [
            { v: "grow", label: "Keep it and add 2027 as it comes", short: "Grow into 2027", sub: "Keeps every scan, supplier and calibration", says: "Then 2027 joins this workspace, and I keep learning your paper." },
            { v: "reuse", label: "Keep it as a monthly routine", short: "Monthly routine", sub: "Same steps each month, quicker each time", says: "A monthly routine, then. Each month starts from this setup with one question." },
            { v: "close", label: "Archive it after filing", short: "Archive", sub: "A one-off. Access is revoked.", says: "Then I archive it after the return goes in, and revoke access." },
          ],
        },
      ],

      model(a) {
        if (!("samples" in a)) return (last = {
          title: "File my <em>2026 expenses</em>",
          need: "Turn about 1,200 expense scans into the 2026 VAT return without typing them in.",
          tiles: [
            { id: "scan", row: 1, label: "Your scans", fig: "≈1,200", sub: "3 dropped to start", glyph: RECEIPT },
            { id: "matrix", row: 1, label: "Reading them", sub: "Checking 3 with you", guess: true },
          ],
          sources: [{ id: "drop", label: "3 scans you dropped", sub: "Read on this computer", kind: "you" }],
          outputs: [{ id: "lines", label: "Lines for the return", sub: "Shape not decided" }, { id: "return", label: "VAT return", sub: "You submit it yourself", gate: true }],
          done: ["Your 2026 expenses are in the VAT return"],
          athena: ["Read 3 of your scans with you"], you: ["Correct me where I'm wrong"],
          tech: ["Reads the 3 scans on this computer. Nothing leaves."],
        });
        const n = CHECKED[a.samples], m = a.cloud || null, leaves = m === "masked" || m === "all", routed = m != null;
        const draft = a.rules !== "check", set = a.balance != null, rules = a.rules;
        const { t, r, j } = plan(a);
        const lanes = m === "local" ? [{ label: "Filed here", n: r.local, tone: "here" }, { label: "You check", n: r.review, tone: "you" }]
          : m === "all" ? [{ label: "Cloud, masked", n: r.cloudAuto, tone: "cloud", gate: true }, { label: "You check", n: r.review, tone: "you" }]
            : [{ label: "Filed here", n: r.local, tone: "here" }, { label: "Cloud, masked", n: r.cloudAuto, tone: "cloud", gate: true }, { label: "You check", n: r.review, tone: "you" }];
        const tiles = [
          { id: "scan", row: 1, label: "Your scans", fig: int(O.TOTAL), sub: "6 kinds of paper", glyph: RECEIPT },
          { id: "matrix", row: 1, label: "Readers compared", fig: "3 readers", sub: n ? `Tested on your ${n}` : "Confidence only", glyph: "matrix" },
          set ? { id: "curve", row: 2, inline: true, label: "How sure", fig: `≥ ${t.toFixed(2)}`, sub: n === 0 ? `${int(r.review)} for you · errors unknown` : `${int(r.review)} for you · ${few(r.money)} wrong, est.`, glyph: "curve" }
            : { id: "curve", row: 2, inline: true, label: "How sure", sub: "Set on the curve next", guess: true },
          routed ? { id: "route", row: 3, label: m === "local" ? "Route · this computer" : m === "all" ? "Route · all to the cloud" : "Route · masked cloud", lanes, gate: leaves }
            : { id: "route", row: 3, label: "Route", sub: "Where doubtful scans go", guess: true },
        ];
        last = {
          title: draft ? "Which reader should file our <em>2026 expenses</em>?" : "Check our <em>2026 scans</em>",
          need: draft
            ? `Turn ${int(O.TOTAL)} expense scans into draft lines for the 2026 VAT return, checking as few by hand as possible${m === "local" ? ", with nothing leaving this computer" : leaves ? ", with only masked images leaving this computer" : ""}.`
            : `Find the 2026 expense scans that need a look before you type the VAT return yourself${m === "local" ? ", with nothing leaving this computer" : ""}.`,
          tiles,
          sources: [
            { id: "inbox", label: "Expense scans", sub: `${int(O.TOTAL)} from 2026 · read-only`, kind: "file" },
            n ? { id: "labels", label: `You · ${n} checked`, sub: n === 60 ? "3 now, 57 before January" : "The 3 you corrected", kind: "you" } : null,
            rules === "paid" ? { id: "bank", label: "Bank statement", sub: "Payment dates, read-only", kind: "app" } : null,
            rules === "accountant" ? { id: "mail", label: "Your accountant", sub: "One mail thread", kind: "mail" } : null,
          ],
          outputs: [
            draft ? { id: "lines", label: set && routed ? `${int(r.filed)} draft lines` : "Draft lines", sub: rules === "paid" ? "By payment month" : "Filed under each receipt's month" } : { id: "lines", label: "Scans to look at", sub: "One list, no drafts" },
            set ? { id: "review", label: `${int(r.review)} scans for you`, sub: `About ${hrs(r.reviewHours)} of checking a year` } : null,
            routed && leaves ? { id: "cloud", label: `${int(r.cloud)} masked images`, sub: `To the cloud model · est. ${usd(r.cost)} a year`, gate: true } : null,
            routed ? { id: "jan", label: "January run", sub: leaves ? `164 scans · ${int(j.cloud)} masked images leave` : "164 scans · nothing leaves", gate: true } : null,
            draft ? { id: "return", label: "VAT return", sub: "You submit it yourself", gate: true } : null,
            rules === "accountant" ? { id: "ask", label: "Accountant question", sub: "Drafted, signed by you", gate: true } : null,
          ],
          links: [routed && leaves ? ["route", "cloud"] : null, routed ? ["route", "jan"] : null],
          done: [
            draft ? "Every 2026 expense is a draft line, under the right month" : "Every scan that needs a look is on one list",
            set ? `You check ${int(r.review)} scans, not ${int(O.TOTAL)}` : null,
            set ? (n === 0 ? "Wrong amounts: unknown, nothing checked to measure against" : `${few(r.money)} wrong amounts or fewer reach the return (est.)`) : null,
            rules === "usual" ? "Credit notes count as refunds, not purchases" : rules === "paid" ? "Each line sits in the month you paid it" : null,
          ],
          athena: [
            n ? `Test 3 readers on your ${n} checked scans` : "Run 3 readers and keep their confidence",
            routed ? (m === "all" ? "Send every scan to the cloud model" : "Read every scan here first") : null,
            leaves ? "Mask card numbers before anything leaves" : null,
            draft ? "Draft each line under its month" : "List the scans that need a look",
            rules === "paid" ? "Match each scan to a payment" : null,
            rules === "accountant" ? "Draft one question for your accountant" : null,
          ],
          you: [
            n === 60 ? "Check 57 more scans, about 20 min" : null,
            set ? `Check the ${int(r.review)} doubtful scans` : null,
            routed ? (leaves ? "Sign each batch before images leave" : "Sign each monthly batch") : null,
            draft ? "Submit the return yourself" : null,
            rules === "accountant" ? "Sign the question to your accountant" : null,
          ],
          tech: [
            `Copies the ${int(O.TOTAL)} scans to this computer, read-only`,
            routed && m !== "all" ? `Runs PaddleOCR here, about ${Math.round(r.minutesLocal)} minutes for the year` : null,
            routed ? (leaves ? `Sends ≈${int(r.cloud)} images a year, ${int(r.masked)} card numbers masked, est. ${usd(r.cost)}` : "Nothing leaves this computer") : null,
            n ? "Compares each reader with the fields you checked" : "Keeps each reader's confidence, nothing to compare it to",
            rules === "paid" ? "Reads payment dates from the bank statement, nothing else" : null,
          ],
          after: { grow: "keeps learning into 2027", reuse: "runs again every month", close: "archived after filing" }[a.after] || null,
        };
        return last;
      },
      prompts: [{ label: "What if a reader is wrong and sure?", run: c => c.say(`That's the dangerous kind, because nobody looks. In the example workspace Tesseract was sure of ${TESS.silentMoney} of its ${TESS.moneyErrors} wrong amounts. That's why I check readers on scans you've corrected before trusting how sure they say they are.`) }],
    },

    next: {
      date: "Mon 15 Mar",
      jump: "Three weeks later · simulated",
      title: "2026 is drafted. <em>What next?</em>",
      rec: a => a.after || "reuse",
      outcome: (() => {
        const r = O.route(T0);
        return {
          big: `All ${int(O.TOTAL)} scans drafted`,
          sub: `You checked ${int(r.review)} of them, about ${hrs(r.reviewHours)}, and submitted the 2026 return yourself on 12 March. Simulated, following the example choices.`,
          // The first four show at L0, most important first; the rest open with the panel.
          facts: [
            ["You checked", `${int(r.review)} of ${int(O.TOTAL)} scans`],
            ["Wrong amounts", `≈${int(r.money)} in the return, est.`],
            ["Left this computer", `${int(r.cloud)} masked images`],
            ["Cloud cost", `est. ${usd(r.cost)}, the year`],
            ["Caught by you", "6 wrong amounts, in review"],
            ["Filed as drafts", `${int(r.filed)}: ${int(r.local)} read here, ${int(r.cloudAuto)} by the cloud model`],
            ["Your time", `About ${hrs(r.reviewHours)} of checking at 0.90`],
            ["Athena's compute", `est. ${Math.round(r.minutesLocal)} min of reading on this computer`],
          ],
          receipts: ["Allow read-only access · 24 Feb", "Run the January batch · 24 Feb", "Run February to December · 2 Mar"],
        };
      })(),
      why: {
        reuse: "Expenses arrive every month in the same shape. Run as a routine, each month starts from this setup with one question, and every supplier you've checked once makes the next receipt from them easier to read, so fewer come to you.",
        grow: "If 2027 brings new kinds of paper, say a second business or trips abroad, keep the whole workspace and let it learn the new scans alongside 2026.",
        close: "If this was a one-off clean-up, archive it. The drafts, your decisions and the receipts stay; scan copies are deleted and access is revoked.",
      },
      say: [
        `Three weeks later. All ${int(O.TOTAL)} scans are drafted, you checked ${int(O.route(T0).review)} of them, and you submitted the 2026 return yourself. Simulated.`,
        null,
        "This is what I'd keep for next month. Switch off anything you'd rather I forget, then sign the path you choose.",
      ],
      paths: {
        grow: {
          label: "Grow into 2027", sub: "Keep everything and keep learning",
          says: "Grow: 2027 starts here, with your checked scans, 2026's suppliers and the calibration so far.",
          timeline: [
            { when: "24 Feb", label: "Build-up", sub: "3 scans, 4 answers", state: "done" },
            { when: "12 Mar", label: "Return in", sub: `${int(O.TOTAL)} scans · by you`, state: "done" },
            { when: "Today", label: "2027 build-up", sub: "2 steps", state: "now" },
            { when: "Apr", label: "Q1 2027", sub: "≈300 scans (est.)", state: "next" },
            { when: "2028", label: "2027 return", state: "later" },
          ],
          carry: [`60 checked scans and how each reader did on them`, "Calibration: how often each reader is wrong at each confidence", "Recurring suppliers and their receipt layouts (simulated)", "Your filing rules: receipt month, credit notes as refunds"],
          ask: [{ id: "samples", q: "Three scans of any new paper" }, { id: "balance", q: "Still accept at 0.90?" }],
          sign: { title: "Open 2027 on this workspace", meta: "Keeps history · same read-only access",
            fields: [["Project", "Papertrail"], ["Next", "2027 · build-up in 2 steps"], ["Access", "Same expense folder, read-only"]],
            checks: [{ t: "Nothing new is connected. Access stays read-only." }, { t: "The 2026 drafts and receipts stay as they were." }, { t: "Images still leave only in batches you sign." }],
            action: "Hold to continue into 2027", after: "2027 opened on this computer. Simulated." },
          stamp: "2027 opened", done: "2027 is open. Two steps next time, not five.",
        },
        reuse: {
          label: "Run it every month", sub: "Same routine, quicker each time",
          says: "Reuse: each month runs from this setup. Fewer scans come to you as I learn your suppliers.",
          kitTitle: "The monthly expense routine", unit: "Your minutes a month · simulated",
          kit: [
            { label: "PaddleOCR first", sub: "On this computer, sum check on every total" },
            { label: "Cloud for the doubtful", sub: `Masked · ≈${int(O.route(T0).cloud / 12)} images a month, est. ${usd(O.route(T0).cost / 12)}` },
            { label: "Accept at 0.90", sub: `≈${int(O.route(T0).review / 12)} scans a month come to you (est.)` },
            { label: "Your filing rules", sub: "Receipt month · credit notes as refunds" },
          ],
          runs: [
            { label: "Jan · setup", v: Math.round(25 + JAN.review * O.REVIEW_SECONDS / 60), fmt: min },
            { label: "Feb–Dec 2026", v: Math.round(1 + (YEAR.review - JAN.review) / 11 * O.REVIEW_SECONDS / 60), fmt: min },
            { label: "Jan 2027", v: 3, est: true, fmt: min },
            { label: "After that", v: 2, est: true, fmt: min },
          ],
          ask: [{ id: "balance", q: "Still accept at 0.90?" }],
          sign: { title: "Save Papertrail as a monthly routine", meta: "Each run waits for your signature",
            fields: [["Routine", "Monthly expenses"], ["Keeps", "Readers, 0.90, masking, filing rules"], ["Each month", `≈${int(O.TOTAL / 12)} scans · ≈${int(O.route(T0).cloud / 12)} masked images (est.)`]],
            checks: [{ t: "Every run still waits for your signature before any image leaves." }, { t: `Cloud cost est. ${usd(O.route(T0).cost / 12)} a month at list price.`, warn: true }, { t: "Access to the expense folder stays read-only." }],
            action: "Hold to save the routine", after: "Routine saved on this computer. Simulated." },
          stamp: "Routine saved", done: "Saved. On 1 April I'll read March's scans and ask you one question first.",
        },
        close: {
          label: "Archive", sub: "Done for good. Access revoked.",
          says: "Close: I archive the drafts, decisions and receipts, delete the scan copies and revoke access.",
          keep: [`${int(O.TOTAL)} draft lines and the return you submitted`, "5 decisions and the reason for each", "3 signed receipts"],
          remove: [`Copies of the ${int(O.TOTAL)} scans`, "Reader results and confidence scores", `Cloud results for ${int(O.route(T0).cloud)} scans`],
          revoke: ["Expense scans folder", "Cloud vision model"],
          retention: "The archive stays on this computer, about 2.4 MB (est.), mostly draft lines. Your original scans stay where they are. Nothing syncs.",
          sign: { title: "Archive Papertrail and revoke access", meta: "2 sources · scan copies deleted",
            fields: [["Project", "Papertrail"], ["Keeps", "Drafts, decisions and receipts"], ["Revokes", "Expense folder, cloud model"]],
            checks: [{ t: "Copies of your scans are deleted from this computer. The originals stay where they are." }, { t: "Reopening needs a new build-up and new access." }],
            action: "Hold to archive", after: "Archived. Access revoked. Simulated." },
          stamp: "Archived", done: "Archived. Access is revoked and the scan copies are gone.",
        },
      },
      memory: [
        { group: "What worked", items: [
          { id: "m:paddle", label: `PaddleOCR read ${pc1(PADDLE.exact)} of your checked fields`, sub: `measured on ${O.LABELLED} scans` },
          { id: "m:sum", label: `Its sum check doubted all ${PADDLE.moneyErrors} of its wrong amounts`, sub: "measured at 0.90" },
          { id: "m:hand", label: "The cloud model read handwritten dates best", sub: "taxi receipts" },
          { id: "m:tess", label: `Tesseract was sure of ${TESS.silentMoney} of its ${TESS.moneyErrors} wrong amounts`, sub: "so it only runs for comparison" },
        ] },
        { group: "Your paper", items: [
          { id: "m:credit", label: "Credit notes print their minus signs faintly", sub: "Fern Ltd · CN-621" },
          { id: "m:suppliers", label: "Recurring suppliers and their receipt layouts", sub: "learned from 2026 (simulated)" },
        ] },
      ],
      prompts: [{ label: "How accurate were the drafts?", run: c => c.say(`At 0.90 I estimated about ${int(O.route(T0).money)} wrong amounts would reach the drafts. In this simulation you found 6 while going through the return, all on scans PaddleOCR had filed on its own. Next month I'd look at those suppliers first.`) }],
    },
  });
})();
