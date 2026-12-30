---
product: "Athena"
stack: "Python daemon (uv, Starlette, SQLite) + Tauri 2 / React / TS desktop"
vault: ["./.spark"]
vault_subdir: Spark
base_branch: main
locale_count: 1
---

## Gates
always: `node scripts/check.mjs`; `uv run ruff check src tests`; `uv run ruff format --check src tests`; `uv run mypy`; `uv run pytest -q`; `pnpm -C apps/desktop typecheck`; `pnpm -C apps/desktop lint`; `pnpm -C apps/desktop test`
when src-tauri changed: `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`
builder: the `always` set for the side it touched (Python or desktop); when a gate's output is piped (`| tail`), run it under `set -o pipefail` - a piped failure once reached a commit
live checks (any seam or walk): assert on what was said or done, not only on the state afterwards, and feed it the awkward case (a pause, a one-word answer). For anything one talks to, walk the built window on a real engine right after the first package that can hold a conversation (llm-tooling-wiring, provider-usage, think-lab; promoted 2026-12-27)

## Rituals
none

## Repo law
Read AGENTS.md first. Built core: ADRs 0002-0007; built features: docs/features/ (a concept moves there once built, its design history stays in git); the stage's two views share one store and parts under apps/desktop/src/main/stage/, and each view's CSS is scoped under its own `[data-stage-view]` root. The wire contract types every response envelope, not just items (parity test). The Director commits the wire contract and compilable stubs before any parallel package. No secrets, no machine paths. Meta API facts are tagged measured / press / unverified.

A stream route's contract names its protocol, not just its event types: event order, where the stream ends, and what a follow-up call (a mark, a retry) does to it. A parallel UI built against types alone guessed it wrong (twin-module WP5: rehearsal assumed to pause per draft).

A live run that holds ports and writes for hours checks first: its ports free (a foreign process held 8791; a crashed daemon held 8795 after the disk filled) and free disk (a full disk surfaced in the app as "Her answer stopped before the end"). Seen 2026-10-29 and 2026-11-02.

A fake of an external app or page is built from a captured real answer (its tools/list, its page text), never hand-written: a stand-in fed what the real thing does not return let every test pass twice (business-phase-2: page_read with no links; app-kinds: Gravitone's top-level oneOf, which engines refuse). Seen 2026-11-01 and 2026-11-04.

Status lines in a shared design doc belong to the Director: builders put theirs in the final report, and the Director writes the line at commit. Three parallel packages writing "done" lines into one README conflicted at every rebase (twin-module).

An ADR number is picked at the commit, from every branch and worktree, not in the brief: two sparks in a row lost theirs to another session (people-phase-2, provider-usage). Until then a brief and its code say `ADR NEXT-a`, `ADR NEXT-b`.

Processes and ports: before ending a process, read its command line and start time and end it only when both are yours; end the whole tree (`taskkill /T`), wait for the port to free, and assert that the daemon or engine you asked for is the one that answered. Seen 2026-10-29, 2026-11-02, 2026-12-26.

For every resource a contract creates it names the read, update and delete verbs and each call's failure split, and types every route's answer, DELETE included. Seen twice on 2026-11-04.

## Wave defaults
default

## Question taste
- Concepts the owner calls consistent with earlier work: ask for the design record before wave 1 and offer it as the recommended option.
- Taste forks the owner will not settle in the abstract: build behind a switch and let them choose (blue-hour-onboarding rail build-up, "prototype all three").

- A visual the design proposes as a source of truth: offer "a sketch for understanding, the real artefact written once after agreement" as an option; the owner chose it via Other on chore-onboarding-v2.

- A first target for a new mechanism: the owner picks the real app (Gravitone) over a bundled demo, and builds the future half now (devices) rather than designing it only (app-kinds). Recommend the real target, with its setup cost named.
- Reaching another app (YouTube, mail, Gravitone): the owner wants it reached through the app's own surface (the internal browser, the peer's MCP), not a connector or wrapper, even at higher engineering cost; lead with that option (business-channel, three overrides in one direction).
- A capability the owner names that lives only in a sibling repo ("the app's connectors" = athena-portable's Gmail/Notion): ask where it lives in wave 1, and include a repo-native mechanism (chores, ADR 0005) as an option for any new tool use; the owner chose "preset chores, catalogue grows" via Other on twin-module.
- The owner leans toward full scope and real behaviour when a tested rule holds the risk: Auto in v1 over "Auto locked", any recipient over a recipients list, "Everything, in order" over a foundation-only fire (twin-module). Recommend the bolder option when its safety is a tested rule, and name that rule in the option.
- Transport between people (or anything that crosses accounts): the owner wants zero manual setup, accepts batch exchange when both are online, and plans a hosted relay as a later paid service; offer a no-infrastructure store-and-forward option (files over any channel) beside the overlay. The owner said this via Other on peer-people-protocol.

- Thresholds and values: always settings with a range and a default, listed and changed in a chat with Athena as well as on a screen. Do not ask which number; propose the default and make it a setting (provider-usage, said by the owner mid-run).
- 2026-12-28 (windows-packaging): the owner refused every scope option by "Other": a clean pipeline for others, no packaging as a feature of the app and no shared tool for sibling apps. Offer the plain version of the request first. They took a notice in the app over the recommended "download again", so say when a recommendation is only for a small audience.

- How something should look or feel (athena-next-phase: mind map or layers): the owner answered a look question with "prototype the options first". Build them to be used, on real content, inside the one Athena window, and ask after they were tried.
- "App" means the design Athena writes for one use, running inside her window. Nothing the person needs may ask for an editor, git, a terminal, a browser or a second program, in the product and in a showcase alike (athena-next-phase, said twice).
- Autonomy with one Undo goes before a preview or a confirmation: she fills at once, she tidies her own memory by herself (chosen against the recommendation), asking other models is one press. Ask for the exceptions, not for the permission (athena-next-phase).
- An outside event is a way to be seen, never the scope: options shaped after the championship the request itself named were corrected at once (athena-next-phase).

## Skill improvement log
- 2026-10-26 (athena-core): the brief named list answers as `{spaces: ...}` in prose but the contract typed only the items; a parallel package guessed bare arrays and both sides' tests passed. Put every response envelope in the contract (`src/athena/contracts/`; contract.ts is generated from it), not in the brief's prose.
- 2026-10-26: the Bash tool mis-parses long heredocs containing apostrophes; write files with Write and keep shell scripts short.
- 2026-10-27 (chore-onboarding-v2): plan-only spark; scouting the parked plan of record first turned the supersede question into one click.
- 2026-10-28 (business-channel): athena-portable (sibling, built browser + gate + MCP client) was missed by targeting and surfaced only via the owner's doctrine; scout `../athena-*` sibling repos for prior art in Phase 2 of any spark touching hands, engines or apps.
- 2026-10-29 (onboarding-v2 build): a generated fixture in exact wire shape, produced through the daemon's own rules and used as the store's oracle, caught three contract gaps before any view was built (an extra event field, the open question not stored, the quote not kept). Generate fixtures through the real code, never by hand.
- 2026-10-29: parallel UI builders need distinct dev-server ports written into each brief, and `pnpm -C <dir> dev -- --port N` passes a literal `--` to Vite: use `pnpm -C <dir> exec vite --port N --strictPort`.
- 2026-10-29: `uv run <daemon>` starts the daemon as a child; terminating the wrapper leaves it serving its port, and a later run silently talked to the stale one. End the process tree (`taskkill /T`) and assert the engine you asked for answered.
- 2026-10-29: the live seam on the built app found the one defect no unit test could (an authored world whose last phase could not act: 1 of 5). Measure the fix live before and after; it scored 5 of 5.
- 2026-10-29 (twin-module): one Director-written verifier (Playwright on the installed Chrome, every state x 2 sizes: page scroll, 12 px floor, banned words, console errors) handed to three parallel UI builders made their "0 failures" comparable and caught a banned word in the Director's own fixture; run the banned-word check over generated fixtures at build time too.
- 2026-10-30 (twin-module build): the 2026-10-26 lesson (the contract types the shape, prose carries the rest) recurred one level up: WP5 built the rehearsal UI against event types and guessed the stream's protocol wrong; promoted to Repo law. README "done" lines from parallel builders conflicted at three rebases; promoted to Repo law. Re-running a builder's changed rule with the fix reverted (fail) and restored (pass) caught that no existing test covered the first-message rule.
- 2026-11-01 (youtube-live-e2e -> business-phases-plan): a live-run spark was asked harness questions before checking which steps of the business case are built; the owner stopped it to plan the unbuilt half. For a live/e2e spark, list built vs unbuilt per step of the case before wave 1.
- 2026-11-01 (business-phase-1): a daemon string that reaches the screen (drop reasons) is UI copy; WP1.2's brief did not say so and the banned-word rule caught it only in WP1.3. Name such strings in the producing package's brief. Also: grep a new wire name against both contract files before choosing it (VerdictBody and TS Record collided).
- 2026-11-01 (business-phase-2): a stand-in shell fed text with link addresses let every unit test pass while the real page_read returns none; the built-shell seam found it (3/9 -> 9/9). Feed stand-ins what the real hand returns, and run the built-artifact seam before merge on any routine or recipe that reads pages.
- 2026-11-02 (onboarding-engine-parity): a measuring harness's own policies (ink all, exit when agreed) hid one engine's over-proposal and skipped the persona's never answer; found only by reading the baseline transcripts. The persona's review policy is a wave-1 question, not a builder default.
- 2026-11-02: a fix in a shared base (SketchDesign) broke 41 twin tests the first cut never ran; the scout had named `twins/setup.py` as a consumer. Scope a behaviour change in a shared base with a class-level switch, and run the consumer's tests before the commit.
- 2026-11-02: when the operator names a model version and the repo's default differs (1.2 vs 1.3), ask which in plain words; recommending the operator's stale version was corrected via Other.
- 2026-11-02: blind grading (engine names stripped, key in a separate file) reversed the Director's prior (Muse expected to degrade; it was faster and level) and caught a Sonnet blocker that would have been pinned on Muse.
- 2026-11-02 (onboarding-jobs): keeping every unusable model answer on disk turned an "unreproducible" writing failure (seen twice) into a one-line parser fix on the first smoke run. Keep the raw artefact of any model failure by default; a re-run is not a diagnosis.
- 2026-11-02: drafts store each optional field in its own column; a new Draft field vanished on put until the column was added. For a new persisted field, the scout names the writer that serialises it.
- 2026-11-02: on Windows a killed daemon's port is freed a moment after taskkill returns; the parity runner lost six cases to a 1 s gap. A runner that reuses ports waits for them to free.
- 2026-11-04 (app-kinds): wave 1 recommended replacing `spaces.apps` with a table before counting its consumers (17 py + 8 ts); the Director re-cut it at build. Before recommending "replace X", the scout's consumer count goes into the option text.
- 2026-11-04: three contract gaps came back from builders, all missing lifecycle or failure verbs (no update/detach for a created resource; a call that could not tell "unreachable" from "the app said error"; a listener reply that could not stream). The contract names, for every resource it creates, its read/update/delete verbs and each call's failure split.
- 2026-11-04 (agent-leases): a new catalog action has five extension sites (contracts/trust.py ActionName/CATALOG, contract.ts (generated since ADR 0100), mcp.WRITES, turn.TOOLS, CardView ACTION_WORDS); the brief named four and typecheck found the fifth. List every Record/dict keyed by the type you extend in the contract commit's brief.
- 2026-11-04: the brief told a builder to "ledger" unattended calls without the scout checking what the ledger can hold (model calls only); the builder refused with evidence. A brief verb that writes to an existing store (ledger, audit, records) names the store's columns that will carry it (liveness rule 6).
- 2026-11-04: the Director's own contract left a DELETE answer untyped and a field comment contradicting the brief; the UI builder asked both. Before the fan-out, diff the contract's comments against the brief's prose, and type every route's answer, DELETE included (Repo law already demands it).
- 2026-12-21 (peer-people-protocol): a brief for a replicated protocol listed outcomes, not arrival orders, and builders found four holes in the Director's state machine: a gap lost forever; history over the envelope cap; a refusal at the hub stranding later envelopes on every other replica; two welcomes in one stream. For any replicated stream, the brief enumerates the arrival-order cases as acceptance tests before the fan-out: gap then fill, duplicate id, rewind, refusal mid-stream, newcomer replay, removal while held.
- 2026-12-21: a new dependency was chosen at the gate without checking that it installs here. `cryptography` has no Windows ARM64 wheel, and this machine is ARM64. Before the gate, `uv add` the candidate in a scratch worktree, or check its wheels for win_arm64.
- 2026-12-21: review fixes went back to the same builder by message, which kept its context. Four bounces cost no re-reading, and one builder's counter-proposal (refused rows take their seq and travel) beat the Director's rule.
- 2026-12-21: `uv sync` in the main checkout fails while the app's daemon runs (Windows locks `athena-daemon.exe`). A spark that adds a dependency says so at merge and asks the owner to sync after closing the app.
- 2026-12-21 (llm-tooling-wiring): a live check that passed on "something was heard" hid a real loss: a recording with a pause came back as "Hello." and the rest was gone. A live check compares the content with what was put in, and its input holds the awkward case (a pause, a one-word answer), not only the easy one.
- 2026-12-21: feasibility was first answered from documentation and was wrong twice (a vendor's voice, local MCP in a desktop app). Probe the installed program before telling the owner something is impossible.
- 2026-12-21: another session's plan (the Lumen port) held the same two features with the same route names, and it showed only after the build. At Phase 0 and again at the go gate, read the plans and the contract commits of every live worktree, not only their changed files. A message to a session in another permission mode expires unread; the owner has to carry it.
- 2026-12-21: a vendor's event that says "finished" is that vendor's guess. Log every event with its time over several runs of one input before choosing which one ends something.
- 2026-12-21 (people-phase-2): a seeded simulator found what 90 written examples did not. One world in about 270 let a removed person back in after the owner's backup was restored, and it surfaced only after 200 clean seeds. For anything that syncs or recovers, write the simulator first, keep the seed range open to a variable, and run fresh seeds after the last change, not the same ones again.
- 2026-12-21: an ADR number chosen at the start was taken by another session before landing. Pick the number at the commit, from every branch and worktree, and grep a rename's hits before replacing: a bare number also matched ids in a design fixture.
- 2026-12-22 (provider-usage): two builders ran their rule-removal checks in one scratch folder and overwrote each other, so one builder's results had to be made again. Each brief names a scratch folder of its own, and says that nothing outside it is deleted.
- 2026-12-22: "every threshold is a setting" was in the brief as a list of names, and the builders still left six values fixed in code; four of them decided what a person sees. A brief that makes values adjustable asks the builder to report every constant it adds, and the review greps for them.
- 2026-12-22: a live check said 8 of 8 while printing nothing of the chat it had tested: it read the stream in the wrong format, and passed on a side effect alone. A step that tests a conversation asserts on what was said or done in it, not only on the state afterwards.
- 2026-12-22: a question to a provider's program went through a shell, which rewrote it into a prompt, and that was billed. Probe a program on a person's plan with an argument list, and look at what came back (turns, tokens) before asking twice.
- 2026-12-26 (think-lab): 5,136 green tests and 9,792 measured pages missed eight faults that the first walk in the real window found in an hour. Scripts had only picked answers; the faults came when the walker asked for something in words ("give me ideas", "let us decide how it looks") or changed the set-up midway. For anything one talks to, walk the built window on a real engine right after the first package that can hold a conversation, and ask it for things.
- 2026-12-26: a builder ended a process by a number it had kept, and Windows had given that number to something else by then. A brief says: before ending a process, read its command line and its start time, and end it only when both are your own.
- 2026-12-27 (partner-core): a bare tag such as `ADR NEXT-a` was already in the tree 41 times from another spark; tag with the spark's own letters (`NEXT-pa`) and replace only those. Running every gate on the contract-and-stubs commit before the fan-out found four misses while one person still held the whole picture. A walk that types non-ASCII words passes them through a pipe: Windows command lines turned Arabic into question marks, and she answered those.
- 2026-12-28 (blood-lang): planting known bugs was the best check of a test tool. The people simulator had missed or nearly missed two of the first seven, and rules added for them found four more real faults. A brief for a simulator or an explorer names the past bugs it has to catch, by commit.
- 2026-12-28: the Director took a new test's first failure for the bug, and it was the test's own set-up. A test for a fault counts once it fails with only the fix undone and passes with it; read the failing line, not the word "failed".
- 2026-12-28: main was even with GitHub at Phase 0 and 71 commits behind at the merge, with both chosen ADR numbers taken. Fetch again right before the last full gates, and compare with `origin/main`, not only with the local one.
- 2026-12-28 (windows-packaging): both installers passed every step on the owner's ARM64 computer, and the first native x64 run found a crash in the shell that had been on main for days: another WebView2 version freed what we still read. What is proven on one computer is proven for its WebView2 only; a change to `pages.rs` or `browser.rs` goes through a `release-trial/**` branch before it is called done.
- 2026-12-28: a failure on a CI machine was found in minutes once a probe workflow ran prebuilt installers there with a debugger, instead of a 15-minute build for each question. After the first red run on a machine we do not have, build the probe before the next guess.
- 2026-12-28: two packages were green and their seam was not: the update notice opened a link the shell's capabilities refused, and the installer would have ended the browser that started it. When one package hands a person over to another (link, download, installer), the Director walks that way step by step before the merge.
- 2026-12-28: a report of a background check was a log in a folder that did not exist, so the check had never started. Read the log's first lines before counting a run.
- 2026-12-28 (athena-next-phase): wave 1 took two words of the request literally (the championship, "app") and both answers came back as doctrine. Before writing options, read the vision papers for what a word means to the owner.
- 2026-12-28: two agents who had built none of it walked the hand-over window before the owner did, and both said no: 21 things that would embarrass, nearly all mended the same night. A showcase gets a neutral walk before the owner's, with "would you hand this over?" as the question.
- 2026-12-28: a finished page was never handed over because the test browser of one step went away; no simulated run had shown it, the first whole run did. Before any hand-over run the whole chain once, for real, leave in the middle and come back; every step that waits has a limit.
- 2026-12-28: a strict reader that may name eight faults names eight. Its total stood still while whole kinds of fault disappeared. Count by kind, or let a judge compare two versions blind; never steer by a capped total.
- 2026-12-28: the remote's main gained a content policy (ADR 0121) while the brief still planned to bring one, eight hours after the only fetch looked at. Look at the remote again before the go gate.
- 2026-12-28 (athena-next-phase): the landing check of 02:00 read a remote ref fetched at 00:43 and missed 16 commits of another session, with the same decision numbers and another answer for Home. Fetch and trial-merge directly before the go-gate, and look for two answers to one question, not only for text that does not merge.
- 2026-12-30 (agent-swarms): the design asked for four abilities before anything was measured; one goal given to one agent and to four by hand, an hour's work, would have put several agents in one copy first and a copy each last. When a spark's worth is a number, measure it by hand before wave 1.
- 2026-12-30: two nights of work met their remote only at the end: 104 changes, 40 files in conflict, 55 red tests, half a day. In a session longer than a day, fetch and join each morning.
- 2026-12-30: a check red on the joined version is run on the remote's version alone, in the same folder with its packages, before anybody mends it. It was the other computer's, in files it had asked to be left alone.
