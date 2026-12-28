// Swarms for the tests and for looking at the screens: one plan, at each place it can stand. Fixtures, and
// invented: no agent wrote or reviewed any of this.

import type { AgentRun, Swarm, SwarmPiece, SwarmTry } from "../../lib/contract";

const at = (hhmm: string) => `2026-12-27T${hhmm}:00Z`;

const done = (id: string, from: string, to: string, tokens: number, over: Partial<SwarmTry> = {}): SwarmTry => ({
  id,
  agent: "codex",
  status: "passed",
  started: at(from),
  ended: at(to),
  used: { input_tokens: tokens - 9_000, output_tokens: 9_000 },
  checks: [{ command: "uv run pytest -q tests/test_basket.py", ok: true, tests: true }],
  review: { verdict: "accept", remarks: "The basket is written before the page goes away. Nothing outside the area was touched." },
  joined: true,
  ...over,
});

const piece = (id: string, chapter: string, over: Partial<SwarmPiece>): SwarmPiece => ({
  id,
  kind: "build",
  title: "",
  done_when: "",
  area: [],
  after: [],
  attempts: 1,
  chapter,
  status: "waiting",
  tries: [],
  ...over,
});

const PIECES: SwarmPiece[] = [
  piece("pc_1", "ch_1", {
    kind: "yardstick",
    title: "Tests for a basket that survives",
    done_when: "Tests say that a basket is there after a reload, after a crash and on a second window, and they fail today.",
    area: ["tests/test_basket.py"],
  }),
  piece("pc_2", "ch_1", {
    title: "Keep the basket on disk",
    done_when: "The basket is there after a reload, with every line and its amount.",
    area: ["src/shop/basket.py", "src/shop/store.py"],
    after: ["pc_1"],
    attempts: 2,
  }),
  piece("pc_3", "ch_1", {
    title: "Show the kept basket when the page opens",
    done_when: "A person who comes back sees what they had, and is told when something is sold out since.",
    area: ["web/basket/", "web/words/en.ts", "web/words/ar.ts"],
    after: ["pc_2"],
  }),
  piece("pc_4", "ch_2", {
    kind: "yardstick",
    title: "Tests for an old basket",
    done_when: "Tests say that a basket of thirty days is emptied, and one of twenty-nine is not.",
    area: ["tests/test_basket_age.py"],
  }),
  piece("pc_5", "ch_2", {
    title: "Empty a basket nobody came back to",
    done_when: "After thirty days the basket is empty and its amounts are back in the stock.",
    area: ["src/shop/cleaning.py"],
    after: ["pc_2", "pc_4"],
  }),
];

/** The plan as she drafted it, before the signature. */
export const PLAN: Swarm = {
  id: "swm_1",
  space_id: "spc_shop",
  goal: "goal_1",
  title: "Keep the basket",
  status: "to_sign",
  pieces: PIECES,
  chapters: [
    { id: "ch_1", title: "The basket is kept", what: "What a person put in is there when they come back." },
    { id: "ch_2", title: "Old baskets are cleaned", what: "A basket nobody came back to gives its amounts back to the stock." },
  ],
  limits: { workers: 3, tokens_max: 20_000_000, minutes_max: 480, tries_max: 18 },
  used: { tokens: 41_000, held: 0, minutes: 0, tries: 0 },
  devices: [
    { id: "dev_0000000000a2", name: "Laptop", ready: true, workers: 2, chosen: true },
    { id: "dev_0000000000a4", name: "Studio PC", ready: false, workers: 1, chosen: false, reason: "It is asleep.", reason_code: { code: "swarms.device_asleep", values: {} } },
  ],
  test_with: ["uv run pytest -q {files}"],
  rev: 1,
  decisions: [],
  created: at("19:02"),
};

export const DRAFTING: Swarm = { ...PLAN, status: "drafting", pieces: [], chapters: [], devices: [], test_with: [], used: { tokens: 0, held: 0, minutes: 0, tries: 0 } };

const [tests, keep, show, ageTests, empty] = PIECES as [SwarmPiece, SwarmPiece, SwarmPiece, SwarmPiece, SwarmPiece];
const TESTS_IN: SwarmPiece = { ...tests, status: "joined", tries: [done("try_1", "19:10", "19:22", 310_000)] };
const KEPT_IN: SwarmPiece = {
  ...keep,
  status: "joined",
  tries: [
    done("try_2", "19:24", "19:51", 1_240_000, {
      joined: undefined,
      status: "failed",
      reason: "Its tests did not pass.",
      reason_code: { code: "swarms.tests_failed", values: {} },
      checks: [
        {
          command: "uv run pytest -q tests/test_basket.py",
          ok: false,
          tests: true,
          tail: "E       AssertionError: assert [] == ['tea', 'rice']\n\ntests/test_basket.py:41: AssertionError\n=========================== short test summary info ===========================\nFAILED tests/test_basket.py::test_a_basket_is_there_after_a_crash\n1 failed, 6 passed in 2.31s",
        },
      ],
      review: undefined,
    }),
    done("try_3", "19:24", "20:03", 1_610_000, { device: "dev_0000000000a2" }),
  ],
};

/** Two pieces are in, one is judged, one works on another computer, one was sent back. */
export const WORKING: Swarm = {
  ...PLAN,
  status: "working",
  signed: at("19:08"),
  pieces: [
    TESTS_IN,
    KEPT_IN,
    {
      ...show,
      status: "judging",
      tries: [
        done("try_4", "20:05", "20:26", 890_000, {
          joined: undefined,
          status: "failed",
          reason: "The reviewer sent it back.",
          reason_code: { code: "swarms.sent_back", values: {} },
          review: { verdict: "again", remarks: "The page says that something is sold out, but not what.\nThe Arabic words are missing from web/words/ar.ts." },
        }),
        { id: "try_5", agent: "codex", status: "checking", started: at("20:28") },
      ],
    },
    {
      ...ageTests,
      status: "working",
      tries: [
        { id: "try_6", agent: "codex", status: "lost", started: at("19:26"), ended: at("19:58"), device: "dev_0000000000a2", reason: "The computer was not heard from for 10 minutes.", reason_code: { code: "swarms.lost", values: { minutes: 10 } } },
        { id: "try_7", agent: "codex", status: "working", started: at("20:04"), device: "dev_0000000000a2" },
      ],
    },
    empty,
  ],
  used: { tokens: 4_310_000, held: 1_700_000, minutes: 83, tries: 7 },
  decisions: [
    { at: at("19:26"), what: "yardstick", piece: "pc_1", why: "One test asked for the lines in an order the goal does not ask for. Before: a list. After: the same lines in any order." },
    { at: at("19:59"), what: "repeat", piece: "pc_4", why: "The laptop was not heard from." },
    { at: at("20:27"), what: "repeat", piece: "pc_3", why: "The reviewer named two things that are missing." },
  ],
};

export const ASKING: Swarm = {
  ...WORKING,
  status: "asking",
  pieces: WORKING.pieces.map((p) => (p.id === "pc_4" ? { ...p, status: "asking", reason: "Three tries did not write a test that fails today." } : p)),
  question: {
    id: "q_1",
    piece: "pc_4",
    text: "A basket of thirty days is emptied already, by a job in another folder. Shall I leave the second chapter out, or have the job moved into it?",
    options: ["Try it again", "Leave it out, with what needs it", "Stop here and hand over what is in"],
    options_code: ["swarms.answer.again", "swarms.answer.drop", "swarms.answer.over"].map((code) => ({ code, values: {} })),
  },
};

export const PAUSED: Swarm = {
  ...WORKING,
  status: "paused",
  reason: "Your Codex plan is past 80%. She goes on when it resets.",
  reason_code: { code: "swarms.plan_near", values: { pct: 80 } },
  used: { ...WORKING.used, held: 0 },
};

export const FINISHING: Swarm = {
  ...WORKING,
  status: "finishing",
  pieces: WORKING.pieces.map((p) => ({ ...p, status: "joined" })),
  used: { ...WORKING.used, held: 0 },
};

/** Both chapters are there; one piece was dropped. */
export const HANDED: Swarm = {
  ...WORKING,
  status: "handed_over",
  ended: at("21:40"),
  pieces: [
    TESTS_IN,
    KEPT_IN,
    { ...show, status: "joined", tries: [...WORKING.pieces[2]!.tries.slice(0, 1), done("try_5", "20:28", "20:52", 640_000)] },
    { ...ageTests, status: "joined", tries: [done("try_7", "20:04", "20:31", 420_000, { device: "dev_0000000000a2" })] },
    { ...empty, status: "dropped", reason: "A job in another folder does it already.", reason_code: { code: "swarms.dropped_done", values: {} } },
  ],
  chapters: [
    { ...PLAN.chapters[0]!, run: "run_c1" },
    { ...PLAN.chapters[1]!, run: "run_c2" },
  ],
  used: { tokens: 5_400_000, held: 0, minutes: 146, tries: 9 },
  decisions: [...WORKING.decisions, { at: at("20:40"), what: "drop", piece: "pc_5", why: "A job in another folder does it already." }],
};

export const STOPPED: Swarm = { ...WORKING, id: "swm_0", status: "stopped", ended: at("20:31"), title: "Count the stock at night", goal: "goal_2", reason: "You stopped it.", used: { ...WORKING.used, held: 0 } };

export const FAILED: Swarm = { ...PLAN, status: "failed", pieces: [], chapters: [], ended: at("19:04"), reason: "She could not write a plan that holds together." };

/** For a project without a folder: questions, and what was found. */
export const RESEARCH: Swarm = {
  ...PLAN,
  id: "swm_r",
  goal: "",
  title: "Which tills print a slip without a driver?",
  status: "handed_over",
  signed: at("09:00"),
  ended: at("09:40"),
  pieces: [
    piece("pc_r1", "ch_r", { kind: "look_up", title: "Tills with a printer of their own", done_when: "Each claim has an address and the exact words.", status: "joined", tries: [done("try_r1", "09:01", "09:20", 210_000, { checks: undefined, reason: "Not kept, because the words it quotes are not on https://tills.example/x: \"Every till prints.\"", review: { verdict: "accept", remarks: "Both claims are carried by their quotes." } })] }),
  ],
  chapters: [{ id: "ch_r", title: "What there is", what: "The tills that print by themselves.", findings: ["rec_1", "rec_2", "rec_3"] }],
  devices: [],
  test_with: [],
  used: { tokens: 260_000, held: 0, minutes: 40, tries: 1 },
};

const chapterRun = (id: string, over: Partial<AgentRun>): AgentRun => ({
  id,
  goal: "goal_1",
  agent: "codex",
  sandboxed: true,
  branch: `athena/${id}`,
  started: at("21:36"),
  ended: at("21:40"),
  status: "review",
  checks: [{ command: "uv run pytest -q", ok: true, tests: true }],
  ...over,
});

/** The runs the chapters of `HANDED` are. */
export const CHAPTER_RUNS: AgentRun[] = [
  chapterRun("run_c2", { card: "card_c2", summary: "Old baskets are cleaned", builds_on: ["run_c1"], started: at("21:38") }),
  chapterRun("run_c1", { card: "card_c1", summary: "The basket is kept" }),
];
