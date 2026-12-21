"use strict";
// Forma journey: build-up in the sort intake with a matrix blueprint, and what happens after the hire.
// Profile: stakes 2, outbound 1, parties 2, sensitivity 2, people. Budget 9 is a ceiling: the sentence already
// names the decision (who comes onsite), so Athena reads that instead of asking, and asks six questions.
// Fictional applicants, simulated data. Athena organizes evidence; you decide. Nothing here scores, ranks or preselects a person.
(() => {
  const SRC = {
    apps: { id: "apps", label: "Applications", sub: "5 CVs", kind: "app" },
    brief: { id: "brief", label: "Role brief", sub: "From you", kind: "you" },
    work: { id: "work", label: "Take-homes", sub: "5 PRs · 3 write-ups", kind: "file" },
    notes: { id: "notes", label: "Panel notes", sub: "12 notes · 3 interviewers", kind: "app" },
    pipeline: { id: "pipeline", label: "Pipeline", sub: "Stages and dates", kind: "app" },
    cal: { id: "cal", label: "Calendars", sub: "Priya, Ana, Tom", kind: "app" },
  };
  const hm = m => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
  const { parse, parsePairs, encPairs, guard } = IN_SORT;

  // Criteria cards. why: Athena's reason for where she suggests the card, one short line.
  const CRIT = [
    { v: "api", label: "API design", short: "API design", sub: "Interfaces other teams rely on", why: "Owns the billing API", low: "API design" },
    { v: "data", label: "Data correctness", short: "Data", sub: "Right under retries and failures", why: "Money must add up", low: "data correctness" },
    { v: "test", label: "Testing", short: "Testing", sub: "Tests that catch a regression", why: "No QA before release", low: "testing" },
    { v: "collab", label: "Collaboration", short: "Teamwork", sub: "Works through disagreement", why: "Five teams call it", low: "teamwork" },
    { v: "ops", label: "Operations", short: "Operations", sub: "Has run what they built", why: "On-call from month 6", low: "operations" },
    { v: "writing", label: "Written communication", short: "Writing", sub: "Explains a design in writing", why: "Docs get a review", low: "writing" },
    { v: "years", label: "Years of experience", short: "Years", sub: "Time in similar roles", why: "The work shows more", low: "years" },
    { v: "stack", label: "Knows Go already", short: "Go", sub: "The team's language today", why: "Learned in weeks", low: "Go" },
  ];
  const byV = Object.fromEntries(CRIT.map(c => [c.v, c]));
  const NEVER = [
    { v: "rank", label: "Rank the people", why: "I organize; you decide" },
    { v: "bias", label: "Age, photo or school", why: "Never read or shown" },
    { v: "fit", label: "Culture fit", why: "Name the behaviour" },
  ];
  const EVID = [
    { v: "work", label: "Work sample", short: "Work", sub: "Take-homes, PRs, CI" },
    { v: "write", label: "Write-up", short: "Write", sub: "Reports, docs, changelogs" },
    { v: "notes", label: "Panel notes", short: "Notes", sub: "Specific interview examples" },
    { v: "cv", label: "CV line", short: "CV", sub: "A claim until shown" },
  ];
  const REC_SORT = "api>data>test>collab|ops>writing";
  const REC_PAIR = { api: ["work", "write", "notes"], data: ["work", "write"], test: ["work"], collab: ["notes"], ops: ["write", "notes"], writing: ["work", "write"], years: ["cv"], stack: ["work"] };
  const sorted = v => (typeof v === "string" ? parse(v) : null);
  const used = s => (s ? [...s.must, ...s.nice] : []);
  const pairsFor = a => { const s = sorted(a.criteria); if (!s) return null; const p = parsePairs(a.evidence); return Object.fromEntries(used(s).map(r => [r, a.evidence ? p[r] ?? REC_PAIR[r] ?? [] : []])); };
  const words = n => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"][n] || String(n);
  const list = xs => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
  // A sort or pairing reads as one short label in decisions and memory.
  const sortLabel = v => {
    const s = parse(v);
    return { v, label: `Must: ${s.must.map(x => byV[x]?.label).join(", ")} · Nice: ${s.nice.map(x => byV[x]?.label).join(", ") || "none"}`, short: `${byV[s.must[0]]?.short || "?"} first · ${s.must.length} must, ${s.nice.length} nice` };
  };
  const pairLabel = (v, a) => {
    const p = parsePairs(v), rows = used(sorted(a.criteria) || parse(REC_SORT)), n = rows.reduce((k, r) => k + (p[r] || []).length, 0);
    const cv = rows.some(r => (p[r] || []).includes("cv"));
    return { v, label: `${n} pairs of criterion and evidence${cv ? ", CV lines count for some" : ", CV lines stay claims"}`, short: `${n} pairs · ${cv ? "CV counts for some" : "CV stays a claim"}` };
  };

  L.flow("hiring", {
    build: {
      intake: "sort", archetype: "matrix",
      request: "Five people passed the screen for the backend role. Who should we bring onsite?",
      when: "Wed 24 Feb · 10:42",
      first: "Your sentence already says what you're deciding. Six questions fill in the rest, starting with my first sort of what matters. Drag a card to change it.",
      ready: "Six answers, the full picture. Allow read-only access and I'll build the workspace. Nothing reaches an applicant without your signature.",
      carry: "Your criteria, their order and the evidence pairs build this workspace. The applicants and their records stay the example ones.",
      whyAsk: "This is about people, so I ask six questions instead of guessing: what counts, what proves it, how the panel's notes are read, who hears from us, and what happens to the data. I didn't ask what you're deciding; your sentence says it. The criteria come first, before I read anyone, so all five are read against the same list.",
      questions: [
        guard({
          id: "criteria", short: "Criteria", kind: "sort",
          q: "What matters for this role, and in what order?",
          why: "All five are read against this list, set before I read anyone. Order sets which gaps I ask first, never a score.",
          cards: CRIT, never: NEVER,
          rec: REC_SORT,
          // Shown only while the engine can't draw a custom kind first (see IN_SORT.guard).
          statement: "My first sort: API design, data correctness, testing and teamwork are must-haves, in that order. Operations and writing are nice to have. Years and Go aren't used. Ranking people, age, photos, school prestige and culture fit can't be used at all.",
          yes: { v: REC_SORT, label: "Use this sort", short: "API design first · 4 must, 2 nice" },
          lead: "My sort, with a reason on each card · ",
          options: a => [sortLabel(REC_SORT), ...(a.criteria && a.criteria !== REC_SORT ? [sortLabel(a.criteria)] : [])],
          says: v => {
            const s = parse(v), off = CRIT.filter(c => !used(s).includes(c.v)).map(c => c.low);
            return `${words(s.must.length)[0].toUpperCase() + words(s.must.length).slice(1)} must-haves in reading order, ${words(s.nice.length)} nice to have${off.length ? `, and ${list(off)} not used` : ""}. The same list for all five, before I read anyone.`;
          },
        }),
        guard({
          id: "evidence", short: "Evidence", kind: "pair",
          q: "What may count as evidence for each criterion?",
          why: "A take-home you can run and a CV line are not the same. Paired evidence counts as shown; the rest shows as context.",
          rows: a => { const s = sorted(a.criteria) || parse(REC_SORT); return used(s).map(r => ({ v: r, label: byV[r] ? (byV[r].label.length > 18 ? byV[r].short : byV[r].label) : r, b: s.must.includes(r) ? "must" : "nice", tag: s.must.includes(r) ? String(s.must.indexOf(r) + 1) : "nice" })); },
          cols: EVID,
          lockCol: { label: "Never read", short: "Photo, age, school", why: "Photos, age and school names are never read. They say nothing about the work." },
          rec: a => { const s = sorted(a.criteria) || parse(REC_SORT); return encPairs(Object.fromEntries(used(s).map(r => [r, REC_PAIR[r] || []]))); },
          reason: "Work you can inspect counts wherever it applies. Panel notes count where an interview is the only window, like teamwork. A CV line stays a claim until something shows it.",
          options: a => { const s = sorted(a.criteria) || parse(REC_SORT), rec = encPairs(Object.fromEntries(used(s).map(r => [r, REC_PAIR[r] || []]))); return [pairLabel(rec, a), ...(a.evidence && a.evidence !== rec ? [pairLabel(a.evidence, a)] : [])]; },
          says: (v, a) => { const l = pairLabel(v, a); return `${l.short.split(" · ")[0]}. ${l.label.includes("CV lines count") ? "Some CV lines count as shown, marked so you can tell." : "A CV line shows as said, never as shown."} Every dot will name its source.`; },
          statement: "Work you can inspect counts wherever it applies. Panel notes count where an interview is the only window, like teamwork. A CV line stays a claim until something shows it. Photos, age and school are never read.",
          get yes() { const s = sorted(L.ctx.jr.answers.criteria) || parse(REC_SORT); return { v: encPairs(Object.fromEntries(used(s).map(r => [r, REC_PAIR[r] || []]))), label: "Use these pairs" }; },
        }),
        {
          id: "notes", short: "Panel notes", kind: "choice",
          q: "How should I read the panel's interview notes?",
          why: "Interviewers disagree. When a note says how someone seemed rather than what they did, the debrief has nothing to check.",
          rec: "flag", because: "A flag only becomes a question at the debrief. The note stays exactly as written.",
          options: [
            { v: "flag", label: "Flag notes that describe an impression", short: "Flag impressions", sub: "Notes stay as written; flags go to the debrief", says: "I'll flag impressions, like “seemed junior”, with a neutral question for each. Notes stay as written." },
            { v: "blind", label: "Flag them, and start in blind review", short: "Flags + blind review", sub: "Applicant 1 to 5 instead of names until you switch it off", says: "Flags, and blind review from the start: Applicant 1 to 5 until you switch it off." },
            { v: "off", label: "Show the notes as written", short: "No flags", sub: "No comments on how notes are written", says: "Notes as written, then. I won't comment on them." },
            { v: "score", label: "Turn the notes into a score per person", short: "Scores", locked: "I don't score people. Notes stay words, tied to what was said." },
          ],
        },
        {
          id: "invite", short: "Invitations", kind: "choice",
          q: "How should the onsite invitations go out?",
          why: "An invitation is the first thing an applicant sees from this process. It decides what I draft and what waits for your signature.",
          rec: "drafts", because: "One draft per person keeps your voice, and you see exactly what each person receives.",
          options: [
            { v: "drafts", label: "I draft them in your voice, you sign", short: "Drafts you sign", sub: "One per person you pick, with open slots", says: "One draft per person you pick, in your voice. Each waits for your signature." },
            { v: "holds", label: "Drafts, plus calendar holds for the panel", short: "Drafts + holds", sub: "The holds wait for your signature too", says: "Drafts, plus holds on Priya's and Ana's calendars. Both wait for your signature." },
            { v: "self", label: "I'll write them myself", short: "You write them", sub: "I list who you picked and the open slots", says: "You write them, then. I'll list who you picked and when the panel is free." },
            { v: "reject", label: "Also send rejections to the others", short: "Auto rejections", locked: "Rejections are never sent automatically. Each one waits for you." },
          ],
        },
        {
          id: "promise", short: "Reply promise", kind: "assume",
          q: "Should I watch your reply promise?",
          why: "Good applicants take other offers while they wait. I found the promise on your careers page, so I'd rather confirm it than ask.",
          statement: "Your careers page promises a reply within 5 working days. I'll watch all five against it, and any deadline they mention, from the pipeline's stage dates. I won't read applicants' mail.",
          yes: { v: "all", label: "Yes, watch everyone", short: "Everyone · 5 days" },
          rec: "all", because: "A missed promise is easy to fix early and hard to explain late.",
          options: [
            { v: "all", label: "Everyone, against the 5-day promise", short: "Everyone · 5 days", sub: "Flags anyone past it, and any deadline they mention", says: "I'll watch all five against your promise, and any deadline they mention." },
            { v: "deadlines", label: "Only people with a deadline", short: "Deadlines only", sub: "Competing offers and start dates", says: "Only deadlines, then: competing offers and start dates." },
            { v: "none", label: "No, I track that myself", short: "Not tracked", sub: "No pipeline access needed", says: "I won't read the pipeline. Waiting times are yours to track." },
          ],
        },
        {
          id: "after", short: "After the hire", kind: "choice",
          q: "Once the engineer is hired, what should happen to this workspace?",
          why: "Applicant data is personal. This decides what I keep, what I delete, and when.",
          rec: "reuse", because: "The next hire can reuse the sorted criteria, the questions and the note rules. The applicants' data doesn't need to stay.",
          options: [
            { v: "grow", label: "Keep it for the team's next roles", short: "Grow with the team", sub: "Same method. Applicants are not carried over." },
            { v: "reuse", label: "Keep it as a hiring playbook", short: "Hiring playbook", sub: "Criteria, pairs, questions. Applicant data deleted." },
            { v: "close", label: "Close it after the hire", short: "Close and delete", sub: "Applicant data deleted within 30 days, everyone told" },
          ],
        },
      ],

      model(a) {
        const s = sorted(a.criteria), guess = !s, sv = s || parse(REC_SORT);
        const rows = used(sv), pairs = pairsFor(a);
        const anyCol = k => !!pairs && rows.some(r => (pairs[r] || []).includes(k));
        const notes = a.notes, inv = a.invite, watch = a.promise && a.promise !== "none";
        const blind = notes === "blind", flags = notes === "flag" || notes === "blind", drafts = inv === "drafts" || inv === "holds";
        const n = rows.length;
        const matrix = {
          guess,
          rows: rows.map(r => ({ v: r, short: byV[r]?.short || r, b: sv.must.includes(r) ? "must" : "nice", n: sv.must.indexOf(r) + 1 })),
          off: CRIT.filter(c => !rows.includes(c.v)).map(c => c.short),
          cols: EVID.map(e => ({ v: e.v, short: e.short })),
          pairs, lockCol: "Never read: photos, age, school names",
          never: "No ranking, no culture fit",
        };
        if (guess) return {
          title: "Who should we bring <em>onsite</em>?",
          need: "Decide who to bring onsite for the backend role, from five people who passed the screen.",
          tiles: [
            { id: "map", label: "Evidence map", sub: "First sketch", w: 6, guess: true },
            { id: "gaps", label: "Questions", sub: "Not shaped yet", w: 2, guess: true },
          ],
          sources: [{ id: "apps", label: "Applications?", sub: "I'll ask", kind: "app" }],
          outputs: [{ id: "inv", label: "An onsite decision", sub: "Shape not decided" }],
          links: [], matrix,
          done: ["You know who to bring onsite, and why"],
          athena: ["Work out what matters for the role"], you: ["Sort the criteria"],
          tech: ["Nothing is connected yet"],
        };
        return {
          title: "Who should we bring <em>onsite</em>?",
          need: `Pick who comes onsite, reading all five against your ${words(n)} criteria, in order.`,
          matrix,
          tiles: [
            { id: "map", label: blind ? "Evidence map · blind" : "Evidence map", sub: `5 people × ${n}`, glyph: "matrix", w: 6 },
            pairs ? { id: "source", label: "Source", sub: "The words behind a dot", glyph: "doc", w: 2 } : null,
            notes ? { id: "notes", label: "Panel notes", sub: flags ? "Flags impressions" : "As written", glyph: "people", w: 2 } : null,
            { id: "gaps", label: "Questions", sub: "One per person", glyph: "list", w: 2 },
            watch ? { id: "wait", label: "Waiting", sub: a.promise === "all" ? "5-day promise" : "Deadlines only", glyph: "timeline", w: 2 } : null,
          ],
          sources: [SRC.apps, { ...SRC.brief, sub: `${n} criteria` }, anyCol("work") || anyCol("write") ? SRC.work : null, anyCol("notes") || notes ? SRC.notes : null, watch ? SRC.pipeline : null, drafts ? SRC.cal : null],
          outputs: [
            inv === "self" ? { id: "inv", label: "Onsite list", sub: "You write the invitations" } : { id: "inv", label: "Onsite invitations", sub: drafts ? "In your voice" : "Shape not decided", gate: true },
            inv === "holds" ? { id: "holds", label: "Calendar holds", sub: "Priya and Ana", gate: true } : null,
            flags ? { id: "debrief", label: "Debrief agenda", sub: "What to settle" } : null,
          ],
          links: [],
          done: [
            "You chose who comes onsite, from evidence you can check",
            pairs ? "Every dot names the exact words behind it" : null,
            flags ? "Panel disagreements are settled with evidence, not impressions" : null,
            a.promise === "all" ? "No one waits past your 5-day promise" : a.promise === "deadlines" ? "No one's deadline passes unseen" : null,
            drafts ? "Invitations go only to the people you pick, in your voice" : null,
          ],
          athena: [
            "Organize evidence, never score or rank",
            `Read everyone against the same ${words(n)} criteria, in your order`,
            pairs ? "Count only the evidence you paired; show the rest as context" : null,
            flags ? "Flag notes that describe impressions" : null,
            blind ? "Show numbers instead of names" : null,
            "Write one question per person from the first open gap",
            watch ? "Watch who is waiting on you" : null,
            drafts ? "Draft one invitation per person you pick" : null,
          ],
          you: [
            "Who comes onsite",
            "The order of the criteria",
            flags ? "How the panel settles disagreements" : null,
            drafts ? "Sign every invitation" : inv === "self" ? "Write and send the invitations" : null,
            inv === "holds" ? "Sign the calendar holds" : null,
            watch ? "Whether to reply to anyone waiting" : null,
          ],
          tech: [
            "Copies applications to this computer, read-only",
            "Never reads photos, age, names, addresses or school names to judge anyone",
            pairs ? (anyCol("cv") ? "Counts CV lines where you paired them, marked so you can tell" : "Shows CV lines as claims, never as shown") : null,
            blind ? "Hides names and initials until you switch blind review off" : null,
            drafts ? "Checks each draft promises no outcome, salary or start date" : null,
            watch ? "Reads stage dates from the pipeline, not applicants' mail" : null,
          ],
          after: { grow: "the team's next roles, applicants not carried over", reuse: "kept as a hiring playbook, applicant data deleted", close: "closed, applicant data deleted in 30 days" }[a.after] || null,
        };
      },
      prompts: [{ label: "How is this fair?", run: c => c.say("Everyone is read against the same criteria, sorted before I read anyone, and every dot names its source so you can check it. I never score, rank or preselect, and I never read photos, age, school names or anything else that says nothing about the work.") }],
    },

    next: {
      date: "Mon 15 Mar",
      jump: "Three weeks later · simulated",
      title: "The engineer is hired. <em>What next?</em>",
      rec: a => a.after || "reuse",
      outcome: {
        big: "Jo Ellis starts on 6 April",
        sub: "You invited three people; Jo accepted your offer on 12 March. Nico took another offer after the onsite. Simulated, following the example choices.",
        // The first four show at L0: the decision, the evidence behind it, the promise, and the time it took.
        facts: [
          ["Onsite, your pick", "3 people"],
          ["Evidence, 24 Feb", "18 of 30 shown"],
          ["5-day promise", "Kept for 4 of 5"],
          ["Your time, measured", "7 h 40 min"],
          ["Evidence, the rest", "8 said in a CV, 4 open"],
          ["Gap questions", "6 for those 3, all asked"],
          ["Flagged notes", "2, both answered by the panel"],
          ["Athena's compute", "est. 26 min, on device"],
        ],
        receipts: ["Onsite invitations · 3 people · 24 Feb", "Offer to Jo · 9 Mar", "Replies to Alex, Drew, Nico, Sam · 15 Mar"],
      },
      why: {
        grow: "If the platform team has more roles coming, keep the workspace open: the method and the note rules carry over. Today's applicants don't.",
        reuse: "The hire is done, but the method isn't. The next hire starts from your sorted criteria, the evidence pairs, the questions and your 5-day promise, so it takes less of your time.",
        close: "If this was a one-off hire, close it. Applicant data is deleted by 14 April, everyone has been told, and only the receipts stay.",
      },
      say: [
        "Three weeks later. Jo accepted your offer on 12 March and starts on 6 April. Nico took another offer the day after the onsite. This is a simulated story.",
        null,
        "This is what I'd remember. None of it names an applicant. Switch off anything you'd rather I forget, then sign the path you choose.",
      ],
      paths: {
        grow: {
          label: "Grow with the team", sub: "Next roles open here",
          says: "Grow: the next role starts here with two questions. The method carries over; today's applicants don't.",
          timeline: [
            { when: "24 Feb", label: "Build-up", sub: "6 answers", state: "done" },
            { when: "12 Mar", label: "Offer accepted", sub: "Jo starts 6 Apr", state: "done" },
            { when: "Today", label: "Next role", sub: "2 questions", state: "now" },
            { when: "Apr", label: "SRE role", sub: "Same panel", state: "next" },
            { when: "Jun", label: "Team lead", state: "later" },
            { when: "Q3", label: "Panel review", state: "later" },
          ],
          carry: ["The sorted criteria, and which questions closed gaps", "Note rules: notes now cite an answer, not an impression", "Your promise: a reply within 5 working days", "No applicant data, unless someone asked to stay in touch"],
          ask: [{ id: "criteria", q: "What does the next role need, in what order?" }, { id: "pool", q: "Who passed the screen?" }],
          sign: { title: "Open the next role on this workspace", meta: "Keeps the method · applicants not carried over",
            fields: [["Project", "Forma"], ["Next", "Build-up with 2 questions"], ["Applicants", "Today's 5 deleted by Wed 14 Apr"]],
            checks: [{ t: "Nothing new is connected. Access stays read-only." }, { t: "Today's applicants are not carried into the next role." }, { t: "Receipts for this hire stay as they were." }],
            action: "Hold to open the next role", after: "Next role opened on this computer. Simulated." },
          stamp: "Next role opened", done: "Open. The next role starts with two questions, and no one from today's pool is carried over.",
        },
        reuse: {
          label: "Hiring playbook", sub: "Keep the method, delete the data",
          says: "Reuse: the next hire starts from these criteria, pairs, questions and note rules. The five applicants' data is deleted on 14 April.",
          kitTitle: "The hiring playbook · no names in it", unit: "Your time per hire, sentence to offer",
          kit: [
            { label: "Sorted criteria", sub: "4 must, 2 nice, in order" },
            { label: "Evidence pairs", sub: "11 · CV stays a claim" },
            { label: "Gap questions", sub: "10 written · no names" },
            { label: "Note rules", sub: "Flag impressions, never score" },
          ],
          runs: [
            { label: "This hire", v: 460, fmt: hm },
            { label: "Next backend", v: 250, est: true, fmt: hm },
            { label: "Another role", v: 320, est: true, fmt: hm },
            { label: "Third backend", v: 180, est: true, fmt: hm },
          ],
          ask: [{ id: "criteria", q: "Does the order of the criteria change?" }],
          sign: { title: "Save Forma as a hiring playbook", meta: "Keeps the method · deletes applicant data",
            fields: [["Playbook", "Backend hiring"], ["Keeps", "Criteria, evidence pairs, questions, note rules, promise"], ["Deletes", "All 5 applicants' data by Wed 14 Apr"]],
            checks: [{ t: "No names, CVs or notes go into the playbook." }, { t: "The 5 applicants were told in their replies when their data is deleted." }, { t: "Access is paused until the next hire starts." }],
            action: "Hold to save the playbook", after: "Playbook saved on this computer. Simulated." },
          stamp: "Playbook saved", done: "Saved. The next hire starts from the playbook with one question. Today's applicant data is deleted on 14 April.",
        },
        close: {
          label: "Close and delete", sub: "Data deleted, access revoked",
          says: "Close: applicant data is deleted by 14 April, all five were told, and every source is revoked today.",
          keep: ["Why each decision was made", "4 signed receipts: dates and recipients, no CV text", "The criteria, with no names attached"],
          remove: ["5 CVs and 5 take-homes", "12 panel notes and their flags", "The evidence map and its quotes", "Unsent drafts and pipeline dates"],
          revoke: ["Applications", "Take-homes", "Panel notes", "Pipeline", "Calendars"],
          retention: "Applicant data is deleted from this computer by Wed 14 April, 30 days after the last reply. Alex, Drew, Nico and Sam were told in their replies on 15 March; Jo was told in the offer. Jo's offer file lives in your HR system, not here. The archive is about 140 KB (est.).",
          sign: { title: "Close Forma and delete applicant data", meta: "5 applicants · deleted by Wed 14 Apr",
            fields: [["Project", "Forma"], ["Deletes", "CVs, take-homes, panel notes"], ["By", "Wed 14 Apr, 30 days after the last reply"], ["Told", "All 5, in their reply or offer"]],
            checks: [{ t: "Deletion covers every copy on this computer, caches included." }, { t: "Jo's offer file is in your HR system. This does not touch it." }, { t: "Reopening needs a new build-up and new access." }],
            action: "Hold to close and delete", after: "Closed. Deletion scheduled for Wed 14 Apr. Simulated." },
          stamp: "Closed", done: "Closed. All five sources are revoked, and applicant data is deleted on 14 April.",
        },
      },
      memory: [
        { group: "What worked", items: [
          { id: "m:evidence", label: "Evidence first kept the debrief to 40 min", sub: "from the calendar, simulated" },
          { id: "m:flag", label: "Tom rewrote a flagged note with the answer behind it", sub: "before the debrief" },
          { id: "m:gaps", label: "Gap questions moved 5 of 6 open marks to shown", sub: "at the onsite, simulated" },
        ] },
        { group: "Your team", items: [
          { id: "m:panel", label: "Priya, Tom and Ana, and who interviews for what", sub: "from 12 notes" },
          { id: "m:promise", label: "Your promise: a reply within 5 working days", sub: "kept for 4 of 5 this time" },
          { id: "m:voice", label: "How you write invitations", sub: "from 3 signed drafts" },
        ] },
      ],
      prompts: [{ label: "Is any applicant data left?", run: c => c.say("Until 14 April the five files stay on this computer, unread. After that they're deleted. Receipts keep only who received what and when, never CV text or notes.") }],
    },
  });
})();
