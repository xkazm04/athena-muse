"use strict";
// Forma: evidence for a Backend Engineer hire. Fictional applicants, notes and samples. Simulated.
// Athena maps evidence to criteria. She never scores, ranks or preselects people.
(globalThis.W ||= {}).hiring = (() => {
  const today = new Date(2027, 1, 24, 12); // Wed 24 Feb 2027
  const role = { title: "Backend Engineer", team: "Platform", promiseDays: 5, opening: "One role, platform team" };

  const criteria = [
    { id: "api", label: "API design", short: "API", ask: "Designs interfaces other teams can rely on and change safely." },
    { id: "data", label: "Data correctness", short: "Data", ask: "Keeps records right under retries, replays and partial failure." },
    { id: "test", label: "Testing", short: "Tests", ask: "Proves behaviour with tests that would catch a regression." },
    { id: "ops", label: "Operations", short: "Ops", ask: "Has run what they built: incidents, on-call, follow-ups." },
    { id: "collab", label: "Collaboration", short: "Collab", ask: "Works through disagreement and across teams." },
    { id: "writing", label: "Written communication", head: "Writing", short: "Writing", ask: "Explains a design or incident clearly in writing." },
  ];

  const applicants = [
    { id: "alex", name: "Alex Chen", initials: "AC", focus: "API ownership", stack: "Go · Postgres", sample: "Retry-safe charges", stage: "Interviewed", lastContact: 3, waitingOn: "us", hue: 340 },
    { id: "sam", name: "Sam Rivera", initials: "SR", focus: "Data systems", stack: "Java · Kafka", sample: "Ledger replay", stage: "Interviewed", lastContact: 4, waitingOn: "us", hue: 25 },
    { id: "jo", name: "Jo Ellis", initials: "JE", focus: "Developer tools", stack: "Python · FastAPI", sample: "SDK redesign", stage: "Take-home in", lastContact: 9, waitingOn: "us", hue: 160, since: "Take-home submitted Thu 11 Feb" },
    { id: "nico", name: "Nico Patel", initials: "NP", focus: "Infrastructure", stack: "Rust · Redis", sample: "Job scheduler", stage: "Interviewed", lastContact: 2, waitingOn: "us", hue: 210, deadline: { label: "Competing offer", date: "Fri 26 Feb", days: 2 } },
    { id: "drew", name: "Drew Kim", initials: "DK", focus: "Product backend", stack: "Kotlin · SQL", sample: "Catalog search", stage: "Interviewed", lastContact: 1, waitingOn: "us", hue: 275 },
  ].map((a, i) => ({ ...a, blind: "Applicant " + (i + 1), blindInitials: String(i + 1) }));
  const byId = Object.fromEntries(applicants.map(a => [a.id, a]));

  // kind: cv | pr | report | ci | trace | note | changelog | runbook. A line array keeps the quote in context.
  const sources = {
    "cv-alex": { kind: "cv", title: "CV · page 1", who: "alex", date: "Applied 2 Feb", lines: ["Backend engineer, payments team, 2021 to now.", "Owned the versioned billing API and migrated 14 client teams to v2.", "Rotated as incident lead for the payments on-call.", "Wrote the internal billing migration guide."] },
    "pr-alex": { kind: "pr", title: "PR #12 · retry-safe charges", who: "alex", date: "Take-home · 19 Feb", lang: "Go",
      code: [[" ", "func (s *Service) Charge(ctx context.Context, req ChargeRequest) (Receipt, error) {"], ["-", "\treturn s.gateway.Charge(ctx, req)"], ["+", "\tkey := req.IdempotencyKey"], ["+", "\tif key == \"\" {"], ["+", "\t\treturn Receipt{}, ErrMissingKey"], ["+", "\t}"], ["+", "\tif r, ok := s.store.Get(ctx, key); ok {"], ["+", "\t\treturn r, nil // a retry gets the first receipt"], ["+", "\t}"], ["+", "\tr, err := s.gateway.Charge(ctx, req.WithKey(key))"], ["+", "\tif err != nil { return Receipt{}, err }"], ["+", "\treturn r, s.store.Put(ctx, key, r)"], [" ", "}"]],
      notes: [
        { line: 6, crit: "data", level: "direct", text: "A retry returns the first receipt instead of charging twice." },
        { line: 11, crit: "test", level: "gap", text: "Two concurrent retries can both miss the store. No test covers it." },
        { line: 2, crit: "api", level: "direct", text: "A missing key fails loudly. v1 callers keep working behind /v1." },
      ] },
    "note-ana-alex": { kind: "note", title: "Interview note", who: "alex", by: "ana", date: "Fri 19 Feb", lines: ["Walked through moving 14 client teams to v2.", "Named the order of cut-overs and why the two largest went last.", "Asked good questions about our on-call."] },
    "cv-sam": { kind: "cv", title: "CV · page 1", who: "sam", date: "Applied 1 Feb", lines: ["Data engineer, ledger team, 2020 to now.", "Designed the schema registry API used by six teams.", "Moved six event streams to the new registry.", "Owned weekend on-call during the ledger migration."] },
    "report-sam": { kind: "report", title: "Migration write-up · 4 pages", who: "sam", date: "Shared 18 Feb", lines: ["We replayed a 40 million event backlog during the schema migration.", "Ledger totals matched to the cent before and after, checked per partition.", "Backpressure: consumers paused at 80% lag budget, so the replay never starved live traffic.", "On-call log: paged twice that weekend, both resolved within 20 minutes."] },
    "pr-sam": { kind: "pr", title: "PR #7 · replay fixtures", who: "sam", date: "Take-home · 17 Feb", lang: "Java",
      code: [[" ", "@Test void replayIsIdempotent() {"], ["+", "  var events = fixtures.outOfOrder(\"ledger-0042\");"], ["+", "  events.addAll(fixtures.duplicates(events, 0.05));"], ["+", "  ledger.replay(events);"], ["+", "  assertEquals(expectedTotals(), ledger.totals());"], [" ", "}"]],
      notes: [{ line: 2, crit: "test", level: "direct", text: "Fixtures cover out-of-order and duplicate events." }] },
    "note-tom-sam": { kind: "note", title: "Interview note", who: "sam", by: "tom", date: "Thu 18 Feb", lines: ["Seemed junior.", "Not sure he’d hold his own with the platform team."] },
    "note-priya-sam": { kind: "note", title: "Interview note", who: "sam", by: "priya", date: "Thu 18 Feb", lines: ["Explained backpressure in the replay without prompting.", "Drew the partition recovery on the whiteboard and found the edge case himself."] },
    "cv-jo": { kind: "cv", title: "CV · page 1", who: "jo", date: "Applied 4 Feb", lines: ["Developer tools engineer, 2019 to now.", "Published three public SDKs used by 31 partner teams.", "Set timeout and retry policies so integrations never double-submit.", "Maintains the compatibility matrix across Python versions."] },
    "changelog-jo": { kind: "changelog", title: "SDK changelog · v3.0", who: "jo", date: "Public repository", lines: ["Breaking: Client.send() now requires a timeout.", "Deprecated calls warn for two releases before removal.", "Migration notes for every breaking change, with before and after code."] },
    "ci-jo": { kind: "ci", title: "CI report · compatibility", who: "jo", date: "Take-home · 11 Feb", lines: ["Matrix: Python 3.9 to 3.13 × 4 extension sets, 20 jobs.", "Failing extensions are isolated, so one break never blocks a release.", "Run time 6 min 40 s."] },
    "note-priya-jo": { kind: "note", title: "Interview note", who: "jo", by: "priya", date: "Tue 9 Feb", lines: ["Described triaging breaking-change requests with each of the 31 teams.", "Kept a shared calendar of removals so no team was surprised."] },
    "cv-nico": { kind: "cv", title: "CV · page 1", who: "nico", date: "Applied 3 Feb", lines: ["Infrastructure engineer, 2018 to now.", "Designed the queue endpoints for a new job scheduler.", "Exactly-once job execution after the scheduler rewrite.", "Led a guild of six infrastructure engineers."] },
    "report-nico": { kind: "report", title: "Failover report and demo", who: "nico", date: "Shared 20 Feb", lines: ["Chaos tests kill a region on staging every night.", "Recovered from a simulated regional outage in 8 minutes.", "Runbook attached. Production scale is not covered."] },
    "cv-drew": { kind: "cv", title: "CV · page 1", who: "drew", date: "Applied 5 Feb", lines: ["Backend engineer, catalog team, 2022 to now.", "Rolled out a new search index for 3 million products.", "Partnered with merchandising on ranking rules."] },
    "pr-drew": { kind: "pr", title: "PR #4 · search endpoint", who: "drew", date: "Take-home · 20 Feb", lang: "Kotlin",
      code: [[" ", "fun search(q: Query, cursor: Cursor?): Page<Product> {"], ["+", "  val sort = q.sort ?: Sort.relevanceThenId"], ["+", "  val rows = index.query(q, after = cursor, limit = 50)"], ["+", "    ?: fallback.query(q, after = cursor, limit = 50)"], ["+", "  return Page(rows, next = rows.lastOrNull()?.cursor(sort))"], [" ", "}"]],
      notes: [{ line: 1, crit: "api", level: "direct", text: "Cursor pagination with a stable sort key." }, { line: 3, crit: "test", level: "gap", text: "No tests in the submission." }] },
    "trace-drew": { kind: "trace", title: "Query trace · two slow queries", who: "drew", date: "Shared 20 Feb", lines: ["Fallback index returned identical results for 3 million records in the comparison run.", "Added query tracing; the slow plan scanned 41% of the catalog.", "p95 fell from 840 ms to 120 ms after the index change."] },
  };

  const L = (level, source, hl, quote) => ({ level, source, hl, quote });
  // Every cell: level, source id, highlighted line, quote. Missing cells list what was searched.
  const evidence = {
    alex: { api: L("direct", "pr-alex", 2, "A missing key fails loudly; v1 callers keep working."), data: L("direct", "pr-alex", 6, "A retry returns the first receipt instead of charging twice."),
      test: L("direct", "pr-alex", 11, "Contract tests for v1 and v2. None for two concurrent retries."), ops: L("stated", "cv-alex", 2, "Rotated as incident lead for the payments on-call."),
      collab: L("direct", "note-ana-alex", 1, "Named the order of cut-overs across 14 teams and why."), writing: L("stated", "cv-alex", 3, "Wrote the internal billing migration guide.") },
    sam: { api: L("stated", "cv-sam", 1, "Designed the schema registry API used by six teams."), data: L("direct", "report-sam", 1, "Ledger totals matched to the cent, checked per partition."),
      test: L("direct", "pr-sam", 2, "Fixtures cover out-of-order and duplicate events."), ops: L("direct", "report-sam", 3, "Paged twice in the migration weekend, both resolved in 20 minutes."),
      collab: L("missing", null, null, "Nothing in the CV, samples or notes shows work through disagreement."), writing: L("direct", "report-sam", 2, "Four-page write-up explains backpressure and recovery.") },
    jo: { api: L("direct", "changelog-jo", 1, "Deprecated calls warn for two releases before removal."), data: L("stated", "cv-jo", 2, "Timeout and retry policies so integrations never double-submit."),
      test: L("direct", "ci-jo", 0, "Compatibility matrix across Python 3.9 to 3.13."), ops: L("missing", null, null, "No production incident in the CV, the take-home or the interview."),
      collab: L("direct", "note-priya-jo", 0, "Triaged breaking changes with each of 31 teams."), writing: L("direct", "changelog-jo", 2, "Migration notes for every breaking change.") },
    nico: { api: L("stated", "cv-nico", 1, "Designed the queue endpoints for a new job scheduler."), data: L("stated", "cv-nico", 2, "Exactly-once job execution after the rewrite."),
      test: L("direct", "report-nico", 0, "Chaos tests kill a region on staging every night."), ops: L("direct", "report-nico", 1, "Recovered from a simulated regional outage in 8 minutes."),
      collab: L("stated", "cv-nico", 3, "Led a guild of six infrastructure engineers."), writing: L("direct", "report-nico", 2, "Runbook attached to the failover report.") },
    drew: { api: L("direct", "pr-drew", 1, "Cursor pagination with a stable sort key."), data: L("direct", "trace-drew", 0, "Fallback index returned identical results for 3 million records."),
      test: L("missing", null, null, "No tests in the take-home. The CV does not mention them."), ops: L("direct", "trace-drew", 1, "Added query tracing and compared two slow plans."),
      collab: L("stated", "cv-drew", 2, "Partnered with merchandising on ranking rules."), writing: L("missing", null, null, "No written sample. Interview notes are short.") },
  };
  // Which reading pass settles each cell: CV claims first, then work samples, then interview notes.
  const KIND_PASS = { cv: 0, pr: 1, report: 1, ci: 1, trace: 1, changelog: 1, runbook: 1, note: 2 };
  const passes = [
    { id: "cv", label: "Applications", say: "CV claims count as stated, not shown." },
    { id: "work", label: "Work samples", say: "Work you can inspect counts as direct evidence." },
    { id: "notes", label: "Panel notes", say: "Specific examples from interviews count too." },
  ];
  // Level of a cell after reading passes 0..p (inclusive). A CV claim can be upgraded later.
  function levelAt(aid, cid, p) {
    const e = evidence[aid][cid];
    if (p < 0) return "none";
    if (e.level === "missing") return p >= 2 ? "missing" : "none";
    return KIND_PASS[sources[e.source].kind] <= p ? e.level : "stated";
  }

  const interviewers = [
    { id: "priya", name: "Priya Nair", initials: "PN", role: "Staff engineer" },
    { id: "tom", name: "Tom Weller", initials: "TW", role: "Engineering manager" },
    { id: "ana", name: "Ana Costa", initials: "AC", role: "Senior engineer" },
  ];
  const ivById = Object.fromEntries(interviewers.map(i => [i.id, i]));
  // The panel's notes, one line each, as the interviewers wrote them. Athena never turns them into a number.
  // kind: example (cites something the person said or did) | impression (describes how they seemed).
  const panelNotes = [
    { id: "n1", a: "alex", by: "priya", kind: "example", date: "Fri 19 Feb", text: "Walked through the retry design and named the race it leaves open." },
    { id: "n2", a: "alex", by: "ana", kind: "example", date: "Fri 19 Feb", text: "Walked through moving 14 client teams to v2.", src: "note-ana-alex" },
    { id: "n3", a: "sam", by: "priya", kind: "example", date: "Thu 18 Feb", text: "Explained backpressure in the replay without prompting.", src: "note-priya-sam" },
    { id: "n4", a: "sam", by: "tom", kind: "impression", date: "Thu 18 Feb", text: "Seemed junior. Not sure he’d hold his own with the platform team.", src: "note-tom-sam", flag: "tom-sam" },
    { id: "n5", a: "sam", by: "ana", kind: "example", date: "Thu 18 Feb", text: "Traced a duplicate event through the ledger, step by step." },
    { id: "n6", a: "jo", by: "priya", kind: "example", date: "Tue 9 Feb", text: "Described triaging breaking changes with each of the 31 teams.", src: "note-priya-jo" },
    { id: "n7", a: "jo", by: "tom", kind: "example", date: "Tue 9 Feb", text: "Explained why the SDK timeout became required in v3." },
    { id: "n8", a: "nico", by: "tom", kind: "example", date: "Mon 22 Feb", text: "Walked through the failover runbook and its one manual step." },
    { id: "n9", a: "nico", by: "ana", kind: "example", date: "Mon 22 Feb", text: "Named what the staging drill does not cover at production scale." },
    { id: "n10", a: "drew", by: "priya", kind: "example", date: "Tue 23 Feb", text: "Compared two query plans and why the index fixed one." },
    { id: "n11", a: "drew", by: "ana", kind: "impression", date: "Tue 23 Feb", text: "Great culture fit, really easy to talk to.", flag: "ana-drew" },
    { id: "n12", a: "drew", by: "tom", kind: "example", date: "Tue 23 Feb", text: "Described agreeing ranking rules for search with merchandising." },
  ];
  const flags = [
    { id: "tom-sam", a: "sam", by: "tom", severity: "high", quote: "Seemed junior. Not sure he’d hold his own with the platform team.",
      why: "Describes an impression, not something Sam said or did. Priya’s note on the same topic cites two specific answers.",
      suggest: "Ask Tom which answer led to this before the debrief." },
    { id: "ana-drew", a: "drew", by: "ana", severity: "low", quote: "Great culture fit, really easy to talk to.",
      why: "“Culture fit” can carry bias and says little about the role.",
      suggest: "Name the behaviour you saw, or leave it out of the debrief." },
  ];

  // The one or two questions that would close the biggest gaps. Missing first, then stated.
  const questions = {
    alex: [{ q: "Tell us about an incident you led: what paged, and what you changed afterwards?", closes: "ops" }, { q: "How would you test two retries that arrive at the same moment?", closes: "test" }],
    sam: [{ q: "Tell us about a design you disagreed with. How was it resolved?", closes: "collab" }, { q: "Walk us through a breaking change to the schema registry. How did the six teams move?", closes: "api" }],
    jo: [{ q: "Walk us through a production incident and the follow-up you owned.", closes: "ops" }, { q: "How did you check that a retried request never submitted twice?", closes: "data" }],
    nico: [{ q: "How did you verify exactly-once execution after the rewrite?", closes: "data" }, { q: "What changed when the failover drill moved from staging to production?", closes: "ops" }],
    drew: [{ q: "Which regression tests guarded the index rollout?", closes: "test" }, { q: "Could you share a design note or postmortem you wrote?", closes: "writing" }],
  };

  function counts(aid) {
    const c = { direct: 0, stated: 0, missing: 0 };
    for (const k of criteria) c[evidence[aid][k.id].level]++;
    return c;
  }
  const cell = (aid, cid) => ({ ...evidence[aid][cid], src: evidence[aid][cid].source ? sources[evidence[aid][cid].source] : null });

  const slots = [
    { id: "thu", label: "Thu 25 Feb, 14:00", note: "Before Nico’s Friday deadline" },
    { id: "tue", label: "Tue 2 Mar, 10:00" }, { id: "wed", label: "Wed 3 Mar, 10:00" },
  ];
  // Drafts in the owner's voice. They invite to a conversation and promise no outcome, salary or start date.
  function draftFor(aid) {
    const a = byId[aid], first = a.name.split(" ")[0];
    const thanks = {
      alex: "Thank you for the retry-safe charges take-home and for walking Ana through the v2 migration.",
      sam: "Thank you for the replay fixtures and the migration write-up. We read it closely.",
      jo: "Thank you for the SDK take-home, and for your patience: we took longer to reply than we promised.",
      nico: "Thank you for the failover report and demo.",
      drew: "Thank you for the search take-home and the query trace.",
    }[aid];
    const when = a.deadline ? `I know you have a decision to make on Friday. If it helps, we can meet tomorrow, ${slots[0].label}. Otherwise ${slots[1].label} or ${slots[2].label} work.` : `Would ${slots[1].label} or ${slots[2].label} work for you?`;
    return `Hi ${first},\n\n${thanks} We’d like to invite you to an onsite with the platform team: about three hours, with a system design conversation, a pairing session and time with the people you’d work with.\n\n${when}\n\nKai`;
  }
  function invite(selected, { blind = false } = {}) {
    const ids = applicants.filter(a => selected.includes(a.id)).map(a => a.id);
    const checks = [
      { t: "Invites only the people you ticked. Athena did not rank or preselect anyone." },
      { t: "Promises no outcome, salary or start date. Describes the onsite only." },
      { t: "Slots match Priya’s and Ana’s calendars. Simulated." },
    ];
    if (ids.includes("jo")) checks.push({ t: "Jo’s draft acknowledges the wait: 9 days, against your 5-day promise." });
    if (ids.includes("nico")) checks.push({ t: "Nico is offered Thursday, before his Friday deadline." });
    if (blind) checks.push({ t: "Blind review is on. Names appear only in the invitations themselves.", warn: true });
    return { ids, drafts: ids.map(id => ({ id, name: byId[id].name, body: draftFor(id) })), checks };
  }

  const sourcesList = [
    { id: "cv", label: "Applications", meta: "5 CVs" },
    { id: "work", label: "Work samples", meta: "5 take-homes · 3 reports" },
    { id: "notes", label: "Panel notes", meta: "12 notes · 3 interviewers" },
    { id: "ats", label: "Pipeline", meta: "Stages and dates" },
    { id: "cal", label: "Calendars", meta: "Priya · Ana · Tom" },
  ];
  const changes = [
    { when: "Mon", text: "Nico mentioned a competing offer that expires Friday.", kind: "ask" },
    { when: "Tue", text: "Tom’s and Priya’s notes on Sam read differently. Only Priya’s cites an answer.", kind: "bad" },
    { when: "Today", text: "Jo’s take-home has waited 9 days. You promised 5.", kind: "bad" },
  ];

  // ---------- shared helpers ----------
  // lastContact counts working days. waitSince is the step the applicant is waiting on; promiseDue is 5 working days later.
  const isWork = d => d.getDay() % 6 !== 0;
  const shiftWd = (d0, n) => { const d = new Date(d0); let k = Math.abs(n); while (k > 0) { d.setDate(d.getDate() + Math.sign(n)); if (isWork(d)) k--; } return d; };
  const waitEvents = { alex: "Interview with Ana", sam: "Panel interviews", jo: "Take-home submitted", nico: "Interview with Tom", drew: "Panel interviews" };
  for (const a of applicants) {
    a.waitSince = shiftWd(today, -a.lastContact);
    a.promiseDue = shiftWd(a.waitSince, role.promiseDays);
    a.overdueBy = Math.max(0, a.lastContact - role.promiseDays);
    a.waitEvent = waitEvents[a.id];
  }
  const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtDay = (d, { month = true } = {}) => `${DAY[d.getDay()]} ${d.getDate()}${month ? " " + MON[d.getMonth()] : ""}`;

  // How a cell reads under a lens. include: criterion ids in the reading; claims: count CV claims as evidence.
  // Returns "covered" | "claim" | "gap" | "off". No weights, no totals per person.
  function reading(aid, cid, { include = criteria.map(k => k.id), claims = false } = {}) {
    if (!include.includes(cid)) return "off";
    const l = evidence[aid][cid].level;
    return l === "direct" || (l === "stated" && claims) ? "covered" : l === "stated" ? "claim" : "gap";
  }
  function tally(lens = {}) {
    const inc = lens.include || criteria.map(k => k.id);
    const t = { shown: 0, said: 0, missing: 0, total: 0, gaps: 0, claimsOpen: 0, criteria: inc.length };
    for (const a of applicants) for (const cid of inc) {
      const l = evidence[a.id][cid].level; t.total++;
      if (l === "direct") t.shown++; else if (l === "stated") t.said++; else t.missing++;
      const r = reading(a.id, cid, lens);
      if (r === "gap") t.gaps++; if (r === "claim") t.claimsOpen++;
    }
    return t;
  }
  // Numbered questions for the lens, in pipeline order. kind: gap (nothing yet), claim (CV only), limit (work shows a limit).
  function questionsFor(lens = {}) {
    const out = [];
    for (const a of applicants) for (const k of criteria) {
      const q = (questions[a.id] || []).find(x => x.closes === k.id);
      if (!q) continue;
      const r = reading(a.id, k.id, lens);
      if (r === "off" || (r === "covered" && evidence[a.id][k.id].level === "stated")) continue;
      out.push({ n: out.length + 1, aid: a.id, cid: k.id, q: q.q, kind: r === "covered" ? "limit" : r });
    }
    return out;
  }

  return { today, role, criteria, applicants, byId, sources, evidence, passes, levelAt, KIND_PASS, interviewers, ivById, panelNotes, flags, questions, counts, cell, slots, draftFor, invite, sourcesList, changes, reading, tally, questionsFor, fmtDay, shiftWd };
})();
