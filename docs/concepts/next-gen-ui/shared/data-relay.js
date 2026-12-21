"use strict";
// Relay: release readiness. Fictional team, tracker, CI and beta records. Simulated.
(globalThis.W ||= {}).relay = (() => {
  const today = new Date(2027, 1, 24, 12);   // Wed 24 Feb 2027, the capture date
  const target = new Date(2027, 2, 18, 12);  // Thu 18 Mar 2027

  // remaining: story points left. gated: the part that cannot start until every dependency is done.
  // history: points finished per week over the last eight weeks (tracker export, fictional).
  const streams = [
    { id: "platform", name: "Platform", owner: "I. Hart", done: 31, remaining: 0, gated: 0, deps: [], history: [6, 5, 7, 6, 5, 6, 4, 5],
      gate: "Reproducible builds", note: "Signed artifacts match across two clean builds." },
    { id: "identity", name: "Identity", owner: "S. Ito", done: 26, remaining: 0, gated: 0, deps: ["platform"], history: [5, 4, 6, 5, 6, 5, 5, 4],
      gate: "Session controls", note: "Expired tokens rejected in all 120 replay cases." },
    { id: "sync", name: "Sync engine", owner: "M. Cole", done: 30, remaining: 10, gated: 0, deps: ["identity"], history: [9, 6, 10, 4, 8, 9, 3, 7],
      gate: "Conflict recovery", note: "2 of 120 offline merges lost the newer edit, both after a reconnect during replay.",
      open: [["R-428", "Replay interrupted merges", 3, "worker"], ["R-431", "Resolve duplicate writes", 2], ["R-433", "Conflict UI contract", 3], ["R-436", "Merge fixtures at scale", 2]] },
    { id: "storage", name: "Storage", owner: "L. Diaz", done: 22, remaining: 6, gated: 0, deps: ["platform"], history: [6, 7, 4, 8, 6, 7, 5, 5],
      gate: "Restore drill", note: "The 42 GB restore took 37 minutes. The launch objective is 30." },
    { id: "desktop", name: "Desktop", owner: "A. Rao", done: 29, remaining: 7, gated: 3, deps: ["sync"], history: [7, 8, 6, 9, 7, 5, 8, 6],
      gate: "Offline edits", note: "Automatic retries stay off until conflict recovery passes." },
    { id: "mobile", name: "Mobile", owner: "J. Park", done: 21, remaining: 9, gated: 4, deps: ["sync"], history: [6, 5, 7, 4, 6, 7, 4, 6],
      gate: "Device handoff", note: "Handoff needs a clean outbox after the laptop returns online." },
    { id: "observability", name: "Observability", owner: "N. Bell", done: 20, remaining: 4, gated: 2, deps: ["storage"], history: [4, 5, 3, 6, 4, 5, 4, 3],
      gate: "Paging rehearsal", note: "A simulated outage reached the secondary responder after 11 minutes. Goal: under 5." },
    { id: "rollout", name: "Rollout", owner: "E. Fox", done: 7, remaining: 5, gated: 3, deps: ["desktop", "mobile", "observability"], history: [5, 6, 6, 4, 5, 6, 4, 5],
      gate: "Go-live review", note: "Needs desktop, mobile and alerting sign-off before the first canary." },
  ];
  const byId = Object.fromEntries(streams.map(s => [s.id, s]));

  const levers = [
    { id: "descope", label: "Move conflict-resolution UI to 1.1", short: "Descope conflict UI", owner: "A. Rao",
      cost: "Until 1.1, a conflict shows a plain “keep both copies” prompt.",
      apply: m => { m.sync.remaining -= 3; m.desktop.remaining -= 3; m.desktop.gated -= 2; } },
    { id: "lend", label: "Lend L. Diaz to Sync for two weeks", short: "Lend Diaz to Sync", owner: "L. Diaz",
      cost: "The restore drill reaches its 30-minute objective about a week later.",
      apply: m => { m.sync.boost = [1.4, 10]; m.storage.boost = [0.55, 10]; } },
    { id: "mobileBeta", label: "Ship mobile as a read-only beta", short: "Mobile read-only beta", owner: "J. Park",
      cost: "Approvals from the phone arrive in 1.1.",
      apply: m => { m.mobile.remaining -= 4; m.mobile.gated -= 2; } },
    { id: "canary", label: "Start a 5% canary on 11 March", short: "Canary on 11 Mar", owner: "E. Fox",
      cost: "Someone from support is on call the weekend of 13 March.",
      apply: m => { m.rollout.remaining -= 1; m.rollout.gated -= 1; } },
    { id: "freeze", label: "Freeze new scope until release", short: "Freeze scope", owner: "You",
      cost: "Three requests wait, including Mara’s CSV export.",
      apply: m => { m.creep = 0.08; } },
  ];

  // Monte Carlo over working days. Each day, every unblocked stream burns a sample of its own
  // weekly throughput / 5. New scope appears with probability `creep` per stream per week.
  function simulate(on = {}, { trials = 2000, seed = 7 } = {}) {
    const r = (() => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
    const base = {};
    for (const s of streams) base[s.id] = { remaining: s.remaining, gated: s.gated, boost: null };
    base.creep = 0.3;
    const m = JSON.parse(JSON.stringify(base));
    for (const l of levers) if (on[l.id]) l.apply(m);
    const ids = streams.map(s => s.id);
    const finish = Object.fromEntries(ids.map(id => [id, new Int16Array(trials)]));
    const ship = new Int16Array(trials);
    const critical = Object.fromEntries(ids.map(id => [id, 0]));
    for (let t = 0; t < trials; t++) {
      const left = {}, fin = {};
      for (const id of ids) { left[id] = Math.max(0, m[id].remaining); if (left[id] <= 0) fin[id] = 0; }
      let day = 0;
      while (Object.keys(fin).length < ids.length && day < 120) {
        day++;
        for (const s of streams) {
          const id = s.id;
          if (fin[id] !== undefined) continue;
          const depsDone = s.deps.every(d => fin[d] !== undefined && fin[d] < day);
          const free = left[id] - Math.max(0, m[id].gated);
          if (!depsDone && free <= 0) continue;
          let rate = s.history[Math.floor(r() * s.history.length)] / 5;
          const b = m[id].boost;
          if (b && day <= b[1]) rate *= b[0];
          let burn = rate * (0.75 + r() * 0.5);
          if (!depsDone) burn = Math.min(burn, free);
          left[id] -= burn;
          if (day % 5 === 0 && r() < m.creep) left[id] += 1 + Math.floor(r() * 3);
          if (left[id] <= 0.001) fin[id] = day;
        }
      }
      for (const id of ids) finish[id][t] = fin[id] ?? 120;
      ship[t] = finish.rollout[t] + 1; // go-live review the day after rollout work completes
      // Walk back the chain of latest dependencies to credit the critical path.
      let cur = "rollout";
      while (cur) {
        critical[cur]++;
        const deps = byId[cur].deps.filter(d => finish[d][t] > 0);
        if (!deps.length) break;
        cur = deps.reduce((a, b) => (finish[a][t] >= finish[b][t] ? a : b));
      }
    }
    const sorted = [...ship].sort((a, b) => a - b);
    const q = p => sorted[Math.min(trials - 1, Math.floor(p * (trials - 1)))];
    const targetDay = workdays(today, target);
    const hits = sorted.filter(d => d <= targetDay).length;
    const hist = {};
    for (const d of ship) hist[d] = (hist[d] || 0) + 1;
    const streamQ = Object.fromEntries(ids.map(id => { const s = [...finish[id]].sort((a, b) => a - b); return [id, [s[Math.floor(trials * .1)], s[Math.floor(trials / 2)], s[Math.floor(trials * .9)]]]; }));
    const streamMedian = Object.fromEntries(ids.map(id => [id, streamQ[id][1]]));
    return {
      trials, targetDay, p: hits / trials,
      p50: q(.5), p85: q(.85), p10: q(.1), p95: q(.95),
      hist, criticality: Object.fromEntries(ids.map(id => [id, critical[id] / trials])),
      streamMedian, streamQ, dateOf: d => addWorkdays(today, d),
    };
  }
  function addWorkdays(date, n) { const d = new Date(date); let left = n; while (left > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 !== 0) left--; } return d; }
  function workdays(a, b) { let n = 0; const d = new Date(a); while (d < b) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 !== 0) n++; } return n; }

  // Lever impact: probability gain of switching one lever on, on top of the current selection.
  function impacts(on) {
    const base = simulate(on, { trials: 1200 }).p;
    return Object.fromEntries(levers.map(l => [l.id, on[l.id] ? base - simulate({ ...on, [l.id]: false }, { trials: 1200 }).p : simulate({ ...on, [l.id]: true }, { trials: 1200 }).p - base]));
  }

  const signals = [
    { id: "flaky", label: "Flaky test rate", source: "CI", unit: "%", now: 3.1, target: 1.5, better: "lower",
      series: [1.2, 1.1, 1.4, 1.3, 1.6, 1.9, 2.0, 2.2, 2.1, 2.6, 2.8, 2.7, 3.0, 3.1],
      detail: "sync::replay_interrupted_merge failed 14 of 120 runs" },
    { id: "crash", label: "Crash-free sessions", source: "Beta, 412 people", unit: "%", now: 99.31, target: 99.5, better: "higher",
      series: [99.62, 99.58, 99.55, 99.6, 99.41, 99.38, 99.35, 99.4, 99.29, 99.33, 99.3, 99.27, 99.31, 99.31],
      detail: "61% of crashes start in the reconnect handler" },
    { id: "p1", label: "Open P1 bugs", source: "Tracker", unit: "", now: 7, target: 0, better: "lower",
      series: [12, 12, 11, 13, 12, 10, 10, 9, 9, 8, 9, 8, 7, 7], detail: "2 have no owner" },
    { id: "restore", label: "Restore drill", source: "Runbook", unit: " min", now: 37, target: 30, better: "lower",
      series: [52, 52, 48, 48, 44, 44, 44, 41, 41, 41, 39, 39, 37, 37], detail: "42 GB archive on a clean host" },
    { id: "paging", label: "Time to second responder", source: "Paging rehearsal", unit: " min", now: 11, target: 5, better: "lower",
      series: [18, 18, 18, 16, 16, 14, 14, 14, 13, 13, 12, 12, 11, 11], detail: "Escalation waits on a manual acknowledgment" },
  ];

  const agents = [
    { id: "worker", role: "Coding worker", engine: "Codex · sandboxed worktree", task: "R-428 Replay interrupted merges",
      base: "a3f9c21", minutes: 22, cost: 0.38, tests: [14, 16], diff: [84, 19], files: ["sync/replay.rs", "sync/merge.rs", "tests/replay_reconnect.rs"],
      state: "testing", line: "Two reconnect cases still fail. Retrying with the outbox drained first." },
    { id: "review", role: "Independent review", engine: "Claude · read-only", task: "Reviews the worker’s patch in a clean checkout",
      minutes: 0, cost: 0, state: "waiting", line: "Starts when the worker’s tests pass. Runs the suite again from scratch." },
    { id: "triage", role: "CI triage", engine: "On device", task: "Groups flaky failures by cause",
      minutes: 6, cost: 0, state: "done", line: "14 failures, 2 causes: reconnect during replay (11), clock skew in one fixture (3)." },
  ];

  const changes = [
    { when: "Mon", text: "Sync engine slipped two days after the reconnect failures.", kind: "bad" },
    { when: "Tue", text: "Flaky test rate passed 3% for the first time.", kind: "bad" },
    { when: "Tue", text: "Identity signed off its session controls.", kind: "good" },
    { when: "Today", text: "Mara asked you to confirm 18 March.", kind: "ask" },
  ];

  const sources = [
    { id: "tracker", label: "Tracker", meta: "214 issues · 8 streams" },
    { id: "ci", label: "CI", meta: "1,682 runs · 14 days" },
    { id: "beta", label: "Beta telemetry", meta: "412 people" },
    { id: "runbooks", label: "Runbooks", meta: "6 drills" },
    { id: "mail", label: "Mail", meta: "Studio · 1 thread" },
  ];

  const mail = {
    from: "Mara Okafor", org: "Lumio (client)", received: "09:12",
    text: "Hi Kai, can you confirm 18 March for the launch? We have to book the press slot by Friday.",
  };
  // The twin may acknowledge and propose. Only the owner can promise a date.
  function draft(res) {
    const d50 = fmtDay(res.dateOf(res.p50)), d85 = fmtDay(res.dateOf(res.p85));
    if (res.p >= .8) return `Hi Mara, we’re on track for 18 March. I’ll confirm in writing on Friday 5 March, once the sync recovery tests pass. Book the press slot for the 18th. — Kai`;
    if (res.p >= .5) return `Hi Mara, 18 March is our target and it looks achievable, but one piece of sync work is still being tested. I’ll confirm on Friday 5 March. If the press slot has to be booked before then, ${d85} is the date I can stand behind. — Kai`;
    return `Hi Mara, thanks for checking. 18 March is at risk: our sync work needs more testing. The most likely launch is around ${d50}, and ${d85} is a date I can stand behind. I’ll confirm on Friday 5 March. — Kai`;
  }
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  const fmtDay = d => d.getDate() + " " + M[d.getMonth()];

  return { today, target, streams, byId, levers, simulate, impacts, signals, agents, changes, sources, mail, draft, fmtDay, addWorkdays, workdays };
})();
