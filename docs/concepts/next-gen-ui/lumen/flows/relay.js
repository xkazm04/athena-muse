"use strict";
// Relay journey: build-up questions and what happens after 1.0 ships. Fictional team, simulated data.
(() => {
  const SRC = {
    tracker: { id: "tracker", label: "Tracker", sub: "Issues, streams, owners", kind: "app" },
    ci: { id: "ci", label: "CI", sub: "Test runs, flaky tests", kind: "app" },
    beta: { id: "beta", label: "Beta telemetry", sub: "Crash-free sessions", kind: "device" },
    runbooks: { id: "runbooks", label: "Runbooks", sub: "Recovery drills", kind: "file" },
    mail: { id: "mail", label: "Mail", sub: "The thread with Mara", kind: "mail" },
  };
  const min = v => v + " min";

  L.flow("relay", {
    build: {
      request: "Can we ship 1.0 on 18 March? Mara needs a date by Friday.",
      when: "Wed 24 Feb · 10:42",
      first: "I can already picture a forecast and a reply to Mara. Seven questions fill in the rest. Hover an option to preview it.",
      ready: "That's the full picture. Allow read-only access and I'll read the work and build the workspace.",
      whyAsk: "Each answer changes what I build: which sources I read, which panels you get, and what waits for your signature. A minute now saves rebuilding the workspace on Thursday.",
      questions: [
        {
          id: "goal", short: "Answer", kind: "choice",
          q: "What should the answer to “Can we ship on 18 March?” look like?",
          why: "It decides whether I forecast at all, and whether I look for changes that move the date.",
          rec: "hit", because: "Mara asked about 18 March, and Friday still leaves time to change something.",
          options: [
            { v: "hit", label: "The odds for 18 March, and what would raise them", short: "Odds and options", sub: "A probability, plus changes your leads could make", says: "Then I'll forecast 18 March and test changes that could move it." },
            { v: "date", label: "A date I can promise", short: "A safe date", sub: "The date with 85% confidence, whatever it is", says: "Then the answer is one date you can stand behind, with no options to weigh." },
            { v: "status", label: "A status summary", short: "Status only", sub: "What's done and what's left, no forecast", says: "No forecast, then. You'll get done and left by stream, and Mara gets facts rather than a date." },
          ],
        },
        {
          id: "sources", short: "Sources", kind: "multi",
          q: "Where can I read the work?",
          why: "Everything is read-only. The more I can read, the fewer surprises the forecast hides.",
          says: v => `${v.length} source${v.length === 1 ? "" : "s"}, all read-only. ${v.includes("ci") ? "CI is where flaky tests show up first." : "Without CI I can't see flaky tests, so the forecast may look calmer than it is."}`,
          rec: ["tracker", "ci", "beta", "runbooks", "mail"], because: "CI and beta show risks the tracker doesn't: flaky tests and crashes don't appear as issues.",
          options: [
            { v: "tracker", label: "Tracker", sub: "Issues, streams and owners", required: true },
            { v: "ci", label: "CI", sub: "Test runs and flaky tests" },
            { v: "beta", label: "Beta telemetry", sub: "Crash-free sessions from beta users" },
            { v: "runbooks", label: "Runbooks", sub: "Whether recovery drills pass" },
            { v: "mail", label: "Mail · the thread with Mara", sub: "Only this thread, so I can draft your reply" },
          ],
        },
        {
          id: "pace", short: "Pace", kind: "choice", when: a => a.goal !== "status",
          q: "How should I estimate how fast the team works?",
          why: "Pace is the biggest input to the date. Get it wrong and every number after it is wrong.",
          rec: "history", because: "Measured pace already includes reviews, meetings and sick days. Estimates leave them out.",
          options: [
            { v: "history", label: "From the last 8 weeks of finished work", short: "Measured pace", sub: "2,000 simulated schedules, each drawn from real weeks" },
            { v: "estimates", label: "From the team's estimates", short: "Team estimates", sub: "Quicker to explain, but usually optimistic" },
            { v: "both", label: "Both, and show me the gap", short: "Both, compared", sub: "Two forecasts side by side" },
          ],
        },
        {
          id: "deps", short: "Dependencies", kind: "assume", when: a => a.goal !== "status",
          q: "Can I treat linked issues as dependencies?",
          why: "If one stream waits for another, the date depends on the slower chain, not on total work.",
          statement: "When an issue is blocked by another, I'll assume its stream waits. I'll show you the chain of dependencies before I use it.",
          yes: { v: "links", label: "Yes, use the links", short: "From issue links" },
          rec: "links", because: "Most teams link blockers in the tracker. If yours doesn't, I'll ask the leads.",
          options: [
            { v: "links", label: "Yes, use the links", short: "From issue links", sub: "I'll show the chain before using it" },
            { v: "leads", label: "We don't link issues. Ask the leads.", short: "Ask the leads", sub: "One short question to each lead, signed by you" },
            { v: "none", label: "Ignore dependencies", short: "Ignored", sub: "Faster, but the date will look earlier than it is" },
          ],
        },
        {
          id: "agents", short: "Agents", kind: "choice",
          q: "May agents work on fixes while you decide?",
          why: "Some risks are code: a flaky test can be fixed in parallel rather than waited on.",
          rec: "sandbox", because: "A sandbox keeps every patch off the release branch until you sign it.",
          options: [
            { v: "no", label: "No, just analyse", short: "No agents", sub: "Nothing is changed, not even in a sandbox" },
            { v: "sandbox", label: "Yes, in a sandbox on this computer", short: "Sandboxed", sub: "Patches wait for review. You sign every merge.", says: "Agents work in a copy on this computer. Every merge waits for your signature." },
            { v: "auto", label: "Merge passing fixes on their own", short: "Auto-merge", locked: "Merging always needs your signature." },
          ],
        },
        {
          id: "tell", short: "Who hears", kind: "choice",
          q: "Who should hear the answer?",
          why: "It decides what I draft, and how many things wait for your signature.",
          rec: "mara", because: "Mara asked a direct question with a deadline. Your leads can hear it from you at standup.",
          options: [
            { v: "me", label: "Just me", short: "Just me", sub: "I prepare it. You share it however you like." },
            { v: "mara", label: "Me, then a reply to Mara", short: "Reply to Mara", sub: "Drafted in your voice, signed by you" },
            { v: "team", label: "Mara and the stream leads", short: "Mara and leads", sub: "Plus a note to each owner whose work moves" },
          ],
        },
        {
          id: "after", short: "After 1.0", kind: "choice",
          q: "Once 1.0 ships, what should happen to this workspace?",
          why: "It decides what I keep. You can change it later.",
          rec: "grow", because: "Releases repeat, and pace history gets more accurate with each one.",
          options: [
            { v: "grow", label: "Keep it for 1.1 and later releases", short: "Grow with releases", sub: "Each release starts from what we learned" },
            { v: "reuse", label: "Keep it as a release checklist", short: "Reusable checklist", sub: "Same shape each time, no history" },
            { v: "close", label: "Archive it after launch", short: "Archive", sub: "A one-off. Access is revoked." },
          ],
        },
      ],

      model(a) {
        const goal = a.goal, src = a.sources || [], deps = a.deps, sig = ["ci", "beta", "runbooks"].filter(s => src.includes(s));
        const tell = a.tell, mail = src.includes("mail") || tell === "mara" || tell === "team";
        if (!goal) return {
          title: "Can we ship 1.0 on <em>18 March</em>?",
          need: "Ship 1.0 on 18 March if possible. Mara needs a date by Friday.",
          tiles: [
            { id: "forecast", label: "Ship date", sub: "From your sentence", w: 3, h: 2, guess: true },
            { id: "work", label: "The work", sub: "Not read yet", w: 3, h: 2, guess: true },
          ],
          sources: [{ id: "tracker", label: "Your tracker?", sub: "I'll ask", kind: "app" }],
          outputs: [{ id: "odds", label: "An answer for Mara", sub: "Shape not decided" }],
          links: [["tracker", "work"]],
          done: ["Mara has an answer before Friday"],
          athena: ["Work out what you need"], you: ["Answer a few questions"],
          tech: ["Nothing is connected yet"],
        };
        const status = goal === "status", web = !status && deps !== "none";
        const fsub = { history: "2,000 schedules from 8 weeks of pace", estimates: "From the team's estimates", both: "Measured pace against estimates" }[a.pace] || "Pace not chosen yet";
        const tiles = [
          web ? { id: "web", label: "Critical path", sub: deps === "leads" ? "Chain confirmed by the leads" : "8 streams · who waits on whom", glyph: "graph", w: 2, h: 2 } : null,
          status ? { id: "web", label: "Progress by stream", sub: "Done, left and blocked", glyph: "lanes", w: 2, h: 2 }
            : { id: "forecast", label: goal === "date" ? "Safe date" : "Forecast", sub: fsub, glyph: "dist", w: web ? 2 : 4, h: 1 },
          sig.length ? { id: "signals", label: "Signals", sub: sig.map(s => ({ ci: "flaky tests", beta: "crashes", runbooks: "drills" }[s])).join(" · "), glyph: "spark", w: 2, h: 1 } : null,
          goal === "hit" ? { id: "levers", label: "Levers", sub: "Changes that move the date", glyph: "steps", w: 2, h: 1 } : null,
          a.agents === "sandbox" ? { id: "agents", label: "Agents", sub: "Sandboxed fixes", glyph: "code", w: 2, h: 1, gate: true } : null,
        ];
        return {
          title: status ? "Where does <em>1.0</em> stand?" : goal === "date" ? "When can we <em>promise</em> 1.0?" : "Can we ship 1.0 on <em>18 March</em>?",
          need: { hit: "Know whether 1.0 can ship on 18 March, and which changes would make it likely, before Mara books her press slot on Friday.",
            date: "One launch date you can promise Mara by Friday, with 85% confidence.",
            status: "A clear picture of what's done and what's left for 1.0, to share by Friday." }[goal],
          tiles,
          sources: [SRC.tracker, ...sig.map(s => SRC[s]), mail ? { ...SRC.mail, sub: src.includes("mail") ? SRC.mail.sub : "Added for the reply" } : null],
          outputs: [
            { id: "odds", ...{ hit: { label: "Odds for 18 March", sub: "And what would raise them" }, date: { label: "A date you can promise", sub: "85% confidence" }, status: { label: "Status summary", sub: "Done and left, by stream" } }[goal] },
            tell === "mara" || tell === "team" ? { id: "mara", label: "Reply to Mara", sub: "Drafted in your voice", gate: true } : null,
            tell === "team" ? { id: "leads", label: "Notes to the leads", sub: "One per owner whose work moves", gate: true } : null,
            deps === "leads" ? { id: "ask", label: "Questions to the leads", sub: "Which streams wait on which", gate: true } : null,
            a.agents === "sandbox" ? { id: "merge", label: "Fixes to merge", sub: "Reviewed patches", gate: true } : null,
          ],
          links: [
            ["tracker", web ? "web" : status ? "web" : "forecast"], web ? ["tracker", "forecast"] : null,
            ...sig.map(s => [s, "signals"]), mail ? ["mail", "forecast"] : null,
            status ? ["web", "odds"] : ["forecast", "odds"], goal === "hit" ? ["levers", "odds"] : null,
            tell === "mara" || tell === "team" ? [status ? "web" : "forecast", "mara"] : null,
            tell === "team" ? ["levers", "leads"] : null, a.agents === "sandbox" ? ["agents", "merge"] : null,
          ].filter(Boolean),
          done: [
            goal === "hit" ? "You know the odds for 18 March, from measured work" : goal === "date" ? "You have a date with 85% confidence" : "Every stream shows done, left and blocked",
            goal === "hit" ? "Every change that moves the date has an owner who agreed to it" : null,
            tell !== "me" && tell ? "Mara has an answer before Friday" : "You have the answer before Friday",
            a.agents === "sandbox" ? "Risky fixes are reviewed, never merged unseen" : null,
          ],
          athena: [
            `Read ${src.length ? src.length : "your"} source${src.length === 1 ? "" : "s"}, read-only`,
            !status && a.pace ? (a.pace === "estimates" ? "Forecast from estimates" : "Simulate 2,000 schedules") : null,
            goal === "hit" ? "Test each change against the same runs" : null,
            tell === "mara" || tell === "team" ? "Draft the reply to Mara" : null,
            a.agents === "sandbox" ? "Fix flaky tests in a sandbox" : null,
          ],
          you: [
            goal === "hit" ? "Which changes to make" : null,
            tell === "mara" || tell === "team" ? "Sign the reply to Mara" : "Share the answer",
            tell === "team" ? "Sign each note to a lead" : null,
            deps === "leads" ? "Sign the questions to the leads" : null,
            a.agents === "sandbox" ? "Sign every merge" : null,
          ],
          tech: [
            "Copies issue history to this computer, read-only",
            !status && a.pace !== "estimates" && a.pace ? "Runs 2,000 simulations locally, about 3 seconds each time" : null,
            sig.includes("ci") ? "Reads 14 days of CI results and flags tests that pass and fail on the same code" : null,
            a.agents === "sandbox" ? "Keeps a sandbox copy of the repository for agents" : null,
            mail ? "Reads one mail thread. Checks every draft so no one else is copied." : null,
          ],
          after: { grow: "keeps learning for 1.1", reuse: "kept as a checklist", close: "archived after launch" }[a.after] || null,
        };
      },
      prompts: [{ label: "What could go wrong?", run: c => c.say("The forecast is only as good as the pace it learns from. If the last 8 weeks were unusual, holidays or a re-org, tell me and I'll use a different window.") }],
    },

    next: {
      date: "Thu 25 Mar",
      jump: "Four weeks later · simulated",
      title: "1.0 shipped. <em>What next?</em>",
      rec: a => a.after || "grow",
      outcome: {
        big: "1.0 shipped on 18 March",
        sub: "On the date Mara asked for. The conflict-resolution UI moved to 1.1 and scope stayed frozen. Simulated, following the example choices.",
        facts: [
          ["Forecast on 24 Feb", "90% for 18 Mar, with both changes"],
          ["Actual pace", "8% slower than the 8-week history"],
          ["Crash-free", "99.4% of sessions, 412 people"],
          ["Agent fixes", "3 merged, 1 rejected by you"],
          ["Athena's compute", "est. 41 min over four weeks, on this computer"],
        ],
        receipts: ["Reply to Mara · 24 Feb", "Merge R-428 · 26 Feb", "Release note to Mara · 18 Mar"],
      },
      why: {
        grow: "1.1 already has the conflict UI and 23 issues (simulated). Each release adds pace history, so the next forecast starts from 11 weeks instead of 8.",
        reuse: "If releases are rare and alike, a checklist is enough: same sources and panels, but no history beyond the playbook.",
        close: "If 1.0 was the last release for this client, archive it and revoke access. The decisions and receipts stay.",
      },
      say: [
        "Four weeks later. 1.0 shipped on 18 March, the date Mara asked for. Pace ran 8% slower than the history, and the descope covered it.",
        null,
        "This is what I'd carry forward. Switch off anything you'd rather I forget, then sign the path you choose.",
      ],
      paths: {
        grow: {
          label: "Grow into 1.1", sub: "Keep the workspace and add the next release",
          says: "Grow: 1.1 starts here, with 11 weeks of pace and the calibration from 1.0.",
          timeline: [
            { when: "24 Feb", label: "Build-up", sub: "7 answers", state: "done" },
            { when: "18 Mar", label: "1.0 shipped", sub: "On the target date", state: "done" },
            { when: "Today", label: "1.1 build-up", sub: "2 questions", state: "now" },
            { when: "Apr", label: "1.1 · conflict UI", sub: "23 issues", state: "next" },
            { when: "Jun", label: "1.2", state: "later" },
            { when: "Q3", label: "2.0 planning", state: "later" },
          ],
          carry: ["11 weeks of pace history, was 8", "Calibration: pace ran 8% slow, next forecast adjusts", "Flaky-test watch on sync replay", "Mara's preferences: a date by Friday, no internal names"],
          ask: [{ id: "goal", q: "Is 1.1 tied to a date or to scope?" }, { id: "scope", q: "Which 1.0 leftovers go into 1.1?" }],
          sign: { title: "Open 1.1 on this workspace", meta: "Keeps history · same read-only access",
            fields: [["Project", "Relay"], ["Next", "1.1 · build-up with 2 questions"], ["Access", "Same 5 sources, read-only"]],
            checks: [{ t: "Nothing new is connected. Access stays read-only." }, { t: "1.0's receipts stay as they were." }],
            action: "Hold to continue into 1.1", after: "1.1 opened on this computer. Simulated." },
          stamp: "1.1 opened", done: "1.1 is open. Two questions next time, not seven.",
        },
        reuse: {
          label: "Keep as a checklist", sub: "The same shape for every release",
          says: "Reuse: I keep the shape of this workspace as a playbook, and drop the history.",
          kitTitle: "The release playbook", unit: "Minutes from first sentence to first forecast",
          kit: [
            { label: "5 sources", sub: "Tracker, CI, beta, runbooks, mail" },
            { label: "Forecast from pace", sub: "2,000 runs, 8-week window" },
            { label: "Reply to the client", sub: "Pattern from the Mara thread" },
            { label: "Sandboxed fixes", sub: "You sign every merge" },
          ],
          runs: [{ label: "1.0 · this one", v: 52, fmt: min }, { label: "1.1", v: 14, est: true, fmt: min }, { label: "1.2", v: 9, est: true, fmt: min }, { label: "1.3 and later", v: 6, est: true, fmt: min }],
          ask: [{ id: "goal", q: "Which date are we checking?" }],
          sign: { title: "Save Relay as a release playbook", meta: "Keeps the shape · drops the history",
            fields: [["Playbook", "Release readiness"], ["Keeps", "Sources, panels, signatures"], ["Drops", "Issue history and pace data"]],
            checks: [{ t: "Access is paused until the next release starts." }, { t: "Receipts for 1.0 stay in the archive." }],
            action: "Hold to save the playbook", after: "Playbook saved on this computer. Simulated." },
          stamp: "Playbook saved", done: "Saved. Next release starts from the playbook, with one question.",
        },
        close: {
          label: "Archive", sub: "Done for good. Access revoked.",
          says: "Close: I archive the decisions and receipts and revoke all five sources.",
          keep: ["7 decisions and the reason for each", "3 signed receipts", "The final forecast and the actual date"],
          remove: ["Copied issue history, 214 issues", "Sandbox copy of the repository", "CI and beta caches"],
          revoke: ["Tracker", "CI", "Beta telemetry", "Runbooks", "Mail"],
          retention: "The archive stays on this computer, about 180 KB (est.). You can open it any time. Nothing syncs.",
          sign: { title: "Archive Relay and revoke access", meta: "5 sources · caches deleted",
            fields: [["Project", "Relay"], ["Keeps", "Decisions and receipts"], ["Revokes", "5 sources"]],
            checks: [{ t: "Caches are deleted from this computer." }, { t: "Reopening needs a new build-up and new access." }],
            action: "Hold to archive", after: "Archived. Access revoked. Simulated." },
          stamp: "Archived", done: "Archived. All five sources are revoked and the caches are gone.",
        },
      },
      memory: [
        { group: "What worked", items: [
          { id: "m:pace", label: "Measured pace was closer than estimates", sub: "estimates ran 30% optimistic (simulated)" },
          { id: "m:levers", label: "Descope and freeze moved 18 Mar from 26% to 90%", sub: "forecast of 24 Feb" },
          { id: "m:flaky", label: "Sync replay caused the flaky tests", sub: "fixed by R-428" },
        ] },
        { group: "People", items: [
          { id: "m:mara", label: "Mara wants a date by Friday, without internal names", sub: "from 3 signed replies" },
          { id: "m:owners", label: "8 stream owners, and who agreed to which change", sub: "from the tracker" },
        ] },
      ],
      prompts: [{ label: "How accurate was the forecast?", run: c => c.say("On 24 Feb I gave 18 March a 90% chance with both changes. It shipped on the day. Pace ran 8% slower than history, so next time I'll widen the range a little.") }],
    },
  });
})();
