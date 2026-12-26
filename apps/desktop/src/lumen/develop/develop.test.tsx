// The Develop stage over a mocked daemon: the outcome with its receipts at L1 and one at L2, the three
// paths with the suggestion and each picture, What I'll remember with her decisions and its switches, one signature that
// carries the path, the view's revision and the memory calls, a stale view read again, grow's next
// build-up planned while it answers 501, a partial outcome, a refusal with a retry, a project not
// delivered yet, and a closed project's archive.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BuildUp, DevelopAnswer, DevelopView, EngineStatus, KeepDecision, KeepItem, Outcome, Receipt, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell, useSheet, useStageHooks } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice, spokenOf, useVoice } from "../shell/words";
import { resetDevelop, useGrown } from "./load";

vi.mock("../../lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/api")>();
  const mocked = Object.fromEntries(Object.entries(real).map(([k, v]) => [k, typeof v === "function" ? vi.fn() : v]));
  return { ...mocked, isNotBuilt: real.isNotBuilt };
});
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };

const space = (over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id: "spc_a",
  name: "Window quotes",
  brief: "Pick a window fitter",
  apps: [],
  hue: 210,
  created: "2026-03-01T09:00:00Z",
  updated: "2026-03-11T16:00:00Z",
  counts: { episodes: 0, facts: 2 },
  kinds: ["creator"],
  phase: "delivered",
  ...over,
});

const receipt = (id: string, summary: string, at: string): Receipt => ({
  id,
  version: 1,
  space_id: "spc_a",
  at,
  actor: "person",
  action: "twin_send",
  target: "Okna Novak",
  summary,
  key: `idem_${id}`,
  outcome: "ok",
});

const R1 = receipt("rcp_1", "Booked the fitter for 2 April", "2026-03-11T16:00:00Z");
const R2 = receipt("rcp_2", "Asked for a quote", "2026-03-02T10:05:00Z");

const OUTCOME: Outcome = {
  space_id: "spc_a",
  headline: "Fitter booked",
  line: "Made on 1 Mar 2026. The last action was on 11 Mar 2026.",
  facts: [
    { label: "Done on your behalf", value: "2 done", receipts: ["rcp_1", "rcp_2"], basis: "Counted from 2 receipts of what was done here." },
    { label: "Decided by you", value: "1 signed", receipts: ["rcp_2"], basis: "Counted from the signature cards filed here." },
    { label: "From start to last action", value: "10.3 days", receipts: ["rcp_1"], basis: "Measured from when the project was made." },
    { label: "What it cost", value: "$0.42", receipts: [], estimate: true, basis: "est.: the ledger's estimate." },
  ],
  receipts: [R1, R2],
  simulated: false,
  at: "2026-12-21T10:00:00Z",
  missing: [],
};

const item = (id: string, line: string, suggest: KeepItem["suggest"], kind: "fact" | "episode" = "fact"): KeepItem => ({
  memory: { id, kind, line, created: "2026-03-02T09:00:00Z", space_id: "spc_a" },
  suggest,
  reason: suggest === "keep" ? "A fact: kept." : "An exchange: let go.",
  rev: `rev_${id}`,
});

const VIEW: DevelopView = {
  space_id: "spc_a",
  suggest: "close",
  because: "Nothing in it repeats or still runs, so it looks done for good.",
  why: { grow: "If the work carries on.", reuse: "If the work repeats.", close: "If it is done for good." },
  grow: {
    timeline: [
      { when: "1 Mar 2026", label: "Started", detail: "Made in conversation", state: "done" },
      { when: "Today", label: "Next build-up", detail: "1 question", state: "now" },
      { when: "Next", label: "The next round", state: "next" },
    ],
    carry: ["2 facts in her memory"],
    asks: [{ id: "goal", ask: "What is the next round for?" }],
  },
  reuse: {
    title: "Window quotes playbook",
    kit: [{ label: "1 kind of source", detail: "Connected accounts" }],
    unit: "Days from the first sentence to the last action",
    runs: [
      { label: "This run", value: 10.3, estimate: false, basis: "Measured." },
      { label: "Next run", value: 9.2, estimate: true, basis: "est.: the setting up left out." },
    ],
    asks: [{ id: "goal", ask: "What is this run for?" }],
    words: [],
    left_out: ["Its 3 record revisions, and where each came from."],
  },
  close: {
    keep: ["2 receipts of what was done"],
    remove: ["2 record revisions copied from connected accounts (1 source)"],
    revoke: ["Fitters: her browser's access"],
    retention: { space_id: "spc_a", kept: [{ what: "receipts of what was done", count: 2, kept: "until you erase the project" }], stopped: ["Nothing new starts in it."], elsewhere: "", erase: "Erasing removes it all." },
  },
  signatures: {
    grow: { title: "Grow Window quotes", fields: [{ label: "Project", value: "Window quotes" }], checks: ["The project is active again."] },
    reuse: { title: "Save Window quotes playbook and archive Window quotes", fields: [{ label: "Playbook", value: "Window quotes playbook" }], checks: ["The playbook holds no person."] },
    close: { title: "Archive Window quotes", fields: [{ label: "Removes", value: "1 kind of copy" }], checks: ["Every access ends now."] },
  },
  review: { space_id: "spc_a", items: [item("mem_1", "Mara wants a date by Friday", "keep"), item("mem_2", "We spoke about the attic", "drop", "episode")], facts: 1, episodes: 1, episode_days: 30, decisions: [] },
  rev: 123456,
  simulated: false,
  basis: "history",
  missing: [],
};

async function open(project: SpaceSummary = space()) {
  window.location.hash = `#p/${project.id}/develop`;
  resetMain();
  useMain.setState({ spaces: [project], spacesLoad: "ready", engine, active: project.id, waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

const signItem = () => useSheet.getState().local.find((x) => x.id === "develop:spc_a");

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetDevelop();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.spaces).mockResolvedValue([space()]);
  vi.mocked(api.spaceOutcome).mockResolvedValue(OUTCOME);
  vi.mocked(api.spaceDevelop).mockResolvedValue(VIEW);
  vi.mocked(api.reusePlaybooks).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
  document.documentElement.removeAttribute("data-motion");
});

describe("The Develop stage", () => {
  it("shows the outcome as four facts, opens its receipts at L1 and one at L2", async () => {
    await open();
    const panel = await screen.findByRole("region", { name: "Outcome" });
    expect(within(panel).getByText("Fitter booked")).toBeTruthy();
    for (const f of OUTCOME.facts) expect(within(panel).getByText(f.label)).toBeTruthy();
    expect(within(panel).getAllByText("est.").length).toBe(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Window quotes is delivered. What next?");

    await act(async () => void fireEvent.click(within(panel).getByRole("button", { name: /receipts behind it/ })));
    const column = screen.getByRole("complementary", { name: "About Outcome" });
    expect(within(column).getByText("Measured from when the project was made.")).toBeTruthy();
    await act(async () => void fireEvent.click(within(column).getByRole("button", { name: /Booked the fitter/ })));
    const card = screen.getByRole("region", { name: "Booked the fitter for 2 April" });
    expect(within(card).getByText("Okna Novak")).toBeTruthy();
    expect(within(card).getByText("Done")).toBeTruthy();
  });

  it("marks the suggestion, and draws each path's picture", async () => {
    await open();
    const paths = await screen.findByRole("group", { name: "Grow, reuse or close" });
    const close = within(paths).getByRole("button", { name: /Close/ });
    expect(close.getAttribute("aria-pressed")).toBe("true");
    expect(within(close).getByText("Suggested")).toBeTruthy();
    expect(screen.getByText(VIEW.because)).toBeTruthy();
    expect(screen.getByText("Fitters: her browser's access")).toBeTruthy();
    expect(screen.getByText(/Retention · receipts of what was done/)).toBeTruthy();

    await act(async () => void fireEvent.click(within(paths).getByRole("button", { name: /Reuse/ })));
    expect(screen.getByText("Instead ·")).toBeTruthy();
    expect(screen.getByText("Connected accounts")).toBeTruthy();
    const bars = document.querySelectorAll(".lm-dv-er");
    expect(bars.length).toBe(2);
    expect(bars[1]!.hasAttribute("data-est")).toBe(true);
    expect(bars[1]!.getAttribute("title")).toContain("est.");

    await act(async () => void fireEvent.click(within(paths).getByRole("button", { name: /Grow/ })));
    expect(screen.getByText("What is the next round for?")).toBeTruthy();
    expect(screen.getByText("Next build-up · 1 question")).toBeTruthy();
    expect(signItem()!.title).toBe("Grow Window quotes");
  });

  it("signs the path with the view's revision and the memories switched off, all at once", async () => {
    const answer: DevelopAnswer = {
      path: "close",
      space: space({ phase: "closed" }),
      kept: { space_id: "spc_a", dropped: ["mem_2"], made_core: [], review: VIEW.review },
      retention: { ...VIEW.close.retention, stopped: ["Took 1 site off her browser's list for it."] },
    };
    vi.mocked(api.develop).mockResolvedValue(answer);
    await open();
    const memory = await screen.findByRole("region", { name: "What I'll remember" });
    // Athena's suggestion first: the fact kept, the exchange let go
    expect(within(memory).getByText("1 of 2 kept")).toBeTruthy();
    await act(async () => void fireEvent.click(within(memory).getByRole("switch", { name: "Forget: Mara wants a date by Friday" })));
    expect(within(memory).getByText("0 of 2 kept")).toBeTruthy();
    await act(async () => void fireEvent.click(within(memory).getByRole("switch", { name: "Keep: Mara wants a date by Friday" })));

    const held = signItem()!;
    expect(held.title).toBe("Archive Window quotes");
    expect(held.fields).toContainEqual(["Memories", "1 kept · 1 forgotten"]);
    let words: string | void = "";
    await act(async () => {
      words = await held.onSign(held);
    });
    expect(api.develop).toHaveBeenCalledWith("spc_a", { path: "close", rev: 123456, drop: ["mem_2"], revs: { mem_2: "rev_mem_2" }, drop_exchanges: 1 });
    expect(words).toBe("Archived Window quotes and ended its access.");
    expect(api.spaceDevelop).toHaveBeenCalledTimes(2);
  });

  it("lists her decisions first, each answer with a switch, the cards and rules fixed, the conversation as one", async () => {
    const decisions: KeepDecision[] = [
      { id: "answer:goal", source: "answer", label: "Goal", values: ["Three quotes"], by: "you", at: "2026-03-01T09:00:00Z", fixed: false, forgotten: false, rev: "r1" },
      { id: "answer:read", source: "answer", label: "Where can I read about it?", values: ["Mail", "The lease"], by: "athena", fixed: false, forgotten: false, rev: "r2" },
      { id: "answer:when", source: "answer", label: "When", values: ["This month"], by: "you", fixed: false, forgotten: true, rev: "r3" },
      { id: "card:card_1", source: "card", label: "Send the quote to Okna Novak", state: "approved", fixed: true, forgotten: false, rev: "r4" },
      { id: "rule:0", source: "rule", label: "Nothing goes out without your signature.", fixed: true, forgotten: false, rev: "r5" },
    ];
    vi.mocked(api.spaceDevelop).mockResolvedValue({ ...VIEW, review: { ...VIEW.review, decisions } });
    vi.mocked(api.develop).mockResolvedValue({ path: "close", space: space({ phase: "closed" }), kept: { space_id: "spc_a", dropped: [], made_core: [], review: VIEW.review } });
    await open();
    const memory = await screen.findByRole("region", { name: "What I'll remember" });
    expect(within(memory).getAllByRole("heading", { level: 6 }).map((h) => h.textContent)).toEqual(["Your decisions", "Signed and declined", "Rules that hold", "Facts", "Conversations"]);
    // each answer worded as a decision, with how it was made; one forgotten before has no switch
    expect(within(memory).getByText("Goal: Three quotes")).toBeTruthy();
    // a question with no short name, then what was chosen
    expect(within(memory).getByText("Where can I read about it? Mail, The lease")).toBeTruthy();
    expect(within(memory).getByText("chosen by Athena")).toBeTruthy();
    expect(within(memory).getByText("When: This month").closest(".lm-dv-mi")!.querySelector("[role=switch]")).toBeNull();
    // a signature and a rule hold: a lock, no switch
    for (const line of ["Signed: Send the quote to Okna Novak", "Nothing goes out without your signature."]) {
      const row = within(memory).getByText(line).closest(".lm-dv-mi")!;
      expect(row.querySelector("[role=switch]")).toBeNull();
      expect(row.hasAttribute("data-fixed")).toBe(true);
    }
    expect(within(memory).getAllByRole("switch").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Forget: Goal: Three quotes",
      "Forget: Where can I read about it? Mail, The lease",
      "Forget: Mara wants a date by Friday",
      "Keep: The conversation: 1 exchange",
    ]);
    // the fact and the two open answers kept, the exchange let go (Athena's suggestion)
    expect(within(memory).getByText("3 of 4 kept")).toBeTruthy();
    await act(async () => void fireEvent.click(within(memory).getByRole("switch", { name: "Forget: Goal: Three quotes" })));
    expect(within(memory).getByText("2 of 4 kept")).toBeTruthy();
    await act(async () => void fireEvent.click(within(memory).getByRole("switch", { name: "Keep: The conversation: 1 exchange" })));
    await act(async () => void fireEvent.click(within(memory).getByRole("switch", { name: "Forget: The conversation: 1 exchange" })));

    const held = signItem()!; // the suggestion, closing
    expect(held.fields).toContainEqual(["Memories", "2 kept · 2 forgotten"]);
    await act(async () => {
      await held.onSign(held);
    });
    expect(api.develop).toHaveBeenCalledWith("spc_a", { path: "close", rev: 123456, drop: ["mem_2", "answer:goal"], revs: { mem_2: "rev_mem_2", "answer:goal": "r1" }, drop_exchanges: 1 });
  });

  it("says her catalog lines with voice lines of their own, shorter than the text, which shows whole", async () => {
    vi.mocked(api.develop).mockResolvedValue({ path: "close", space: space({ phase: "closed" }), kept: { space_id: "spc_a", dropped: ["mem_2"], made_core: [], review: VIEW.review } });
    await open();
    await screen.findByRole("region", { name: "What I'll remember" });
    const forget = useStageHooks.getState().prompts!.find((p) => p.label === "What exactly would you forget?")!;
    await act(async () => void (await forget.run!()));
    expect(useVoice.getState().full).toBe("I'd forget: We spoke about the attic. Everything else stays on this computer.");
    expect(spokenOf(useVoice.getState())).toBe("I'd forget We spoke about the attic. The rest stays on this computer.");

    const held = signItem()!;
    let words: string | void = "";
    await act(async () => {
      words = await held.onSign(held);
    });
    expect(words).toBe("Archived Window quotes and ended its access.");
    expect(useVoice.getState().full).toBe(words);
    expect(spokenOf(useVoice.getState())).toBe("Archived. Its access has ended.");
  });

  it("shows every exchange the project has, not only the listed ones, and drops them all or none", async () => {
    const view = { ...VIEW, review: { ...VIEW.review, episodes: 27 } };
    vi.mocked(api.spaceDevelop).mockResolvedValue(view);
    // refuses as the daemon does: another number of exchanges than it holds is stale
    vi.mocked(api.develop).mockImplementation(async (_id, body) => {
      if (body.drop_exchanges !== undefined && body.drop_exchanges !== 27) throw new DaemonError(409, "review_stale", "stale");
      return { path: "close", space: space({ phase: "closed" }), kept: { space_id: "spc_a", dropped: [], made_core: [], review: view.review } };
    });
    await open();
    const memory = await screen.findByRole("region", { name: "What I'll remember" });
    expect(within(memory).getByText("The conversation: 27 exchanges")).toBeTruthy();
    expect(within(memory).getByText("1 of 28 kept")).toBeTruthy();
    expect(signItem()!.fields).toContainEqual(["Memories", "1 kept · 27 forgotten"]);
    await act(async () => void fireEvent.click(within(memory).getByRole("switch", { name: "Keep: The conversation: 27 exchanges" })));
    expect(within(memory).getByText("28 of 28 kept")).toBeTruthy();
    await act(async () => void fireEvent.click(within(memory).getByRole("switch", { name: "Forget: The conversation: 27 exchanges" })));
    const held = signItem()!;
    await act(async () => {
      await held.onSign(held);
    });
    expect(vi.mocked(api.develop).mock.calls[0]![1]).toMatchObject({ drop: ["mem_2"], drop_exchanges: 27 });
  });

  it("reads the view again when it changed since, and applies nothing", async () => {
    vi.mocked(api.develop).mockRejectedValue(new DaemonError(409, "review_stale", "stale"));
    await open();
    await screen.findByRole("group", { name: "Grow, reuse or close" });
    const held = signItem()!;
    await expect(held.onSign(held)).rejects.toThrow(/changed since you read it/);
    await act(async () => undefined);
    expect(api.spaceDevelop).toHaveBeenCalledTimes(2);
  });

  async function grow() {
    const answer: DevelopAnswer = { path: "grow", space: space({ phase: "active" }), kept: { space_id: "spc_a", dropped: [], made_core: [], review: VIEW.review } };
    vi.mocked(api.develop).mockResolvedValue(answer);
    vi.mocked(api.spaces).mockResolvedValue([space({ phase: "active" })]);
    await open();
    const paths = await screen.findByRole("group", { name: "Grow, reuse or close" });
    await act(async () => void fireEvent.click(within(paths).getByRole("button", { name: /Grow/ })));
    const held = signItem()!;
    await act(async () => void (await held.onSign(held)));
    await act(async () => useMain.setState({ spaces: [space({ phase: "active" })] }));
  }
  const say = async (words: string) => {
    fireEvent.change(screen.getByRole("textbox", { name: "What is the next round for?" }), { target: { value: words } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Start" })));
  };

  it("asks what the next round is for and sends nothing before the person's own words", async () => {
    vi.mocked(api.startBuildUp).mockRejectedValueOnce(new DaemonError(500, "bad_request", "The daemon could not start it"));
    await grow();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Window quotes grows");
    expect(screen.getByRole("textbox", { name: "What is the next round for?" })).toBeTruthy();
    expect(api.startBuildUp).not.toHaveBeenCalled();
    expect(useGrown.getState().by.spc_a).toEqual({ dropped: 0 });

    await say("Chase the second quote");
    expect(api.startBuildUp).toHaveBeenLastCalledWith({ sentence: "Chase the second quote", grows: "spc_a" });
    expect(screen.getByRole("alert").textContent).toContain("The daemon could not start it");
    expect(useGrown.getState().by.spc_a).toEqual({ dropped: 0 }); // still offered

    vi.mocked(api.startBuildUp).mockResolvedValue({ id: "bld_2", sentence: "Chase the second quote", state: "reading", rev: 0, answers: [], carry: [], blueprint: { parts: [], links: [] } } as unknown as BuildUp);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(useGrown.getState().by.spc_a).toEqual({ dropped: 0, buildup: "bld_2" });
  });

  it("shows the next build-up as planned while that route answers 501", async () => {
    vi.mocked(api.startBuildUp).mockRejectedValue(new DaemonError(501, "not_built", "Build-ups are built by the build-up track."));
    await grow();
    await say("Chase the second quote");
    expect(screen.getByText("Build-ups are built by the build-up track.")).toBeTruthy();
  });

  it("says what a partial outcome could not count, and offers a retry when the view is refused", async () => {
    vi.mocked(api.spaceOutcome).mockResolvedValue({ ...OUTCOME, headline: "Bare is delivered", facts: [], receipts: [], missing: ["No receipts: nothing was done on your behalf here."] });
    vi.mocked(api.spaceDevelop).mockRejectedValueOnce(new DaemonError(500, "bad_request", "The daemon could not read it"));
    await open();
    const outcome = await screen.findByRole("region", { name: "Outcome" });
    expect(outcome.dataset.state).toBe("partial");
    expect(within(outcome).getByText(/No receipts/)).toBeTruthy();
    expect(within(outcome).getByText("1 thing could not be counted; open it to see what.")).toBeTruthy();

    const paths = screen.getByRole("region", { name: "Where Window quotes goes next" });
    expect(within(paths).getByRole("alert").textContent).toContain("The daemon could not read it");
    await act(async () => void fireEvent.click(within(paths).getByRole("button", { name: "Try again" })));
    expect(await screen.findByRole("group", { name: "Grow, reuse or close" })).toBeTruthy();
  });

  it("offers the delivery for a project still in use, reads nothing until then, then shows what came of it", async () => {
    vi.mocked(api.setPhase).mockResolvedValue(space());
    await open(space({ phase: "active" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("After delivery");
    expect(screen.getByText(/Develop comes after delivery: what came of/)).toBeTruthy();
    expect(api.spaceOutcome).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Mark Window quotes delivered" })));
    expect(api.setPhase).toHaveBeenCalledWith("spc_a", "delivered");
    expect(await screen.findByText("Fitter booked")).toBeTruthy();
  });

  it("shows a closed project's archive as it was signed, with nothing to sign", async () => {
    vi.mocked(api.spaceDevelop).mockResolvedValue({ ...VIEW, signed: { path: "close", at: "2026-03-12T10:00:00Z" } });
    await open(space({ phase: "closed" }));
    const paths = await screen.findByRole("group", { name: "Grow, reuse or close" });
    expect(within(paths).getByRole("button", { name: /Close/ }).getAttribute("aria-pressed")).toBe("true");
    expect(within(paths).getByRole("button", { name: /Grow/ }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Archived", { selector: ".lm-dv-stamp" })).toBeTruthy();
    expect(screen.queryAllByRole("switch")).toEqual([]);
    expect(signItem()).toBeUndefined();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Window quotes is archived");
  });

  it("shows every word a playbook would keep, and signs the ones the person changed", async () => {
    vi.mocked(api.spaceDevelop).mockResolvedValue({
      ...VIEW,
      suggest: "reuse",
      reuse: { ...VIEW.reuse, words: [{ id: "title", role: "title", words: "Window quotes playbook" }, { id: "q.q1.o1.label", role: "option", words: "A letter to Mara" }] },
    });
    vi.mocked(api.develop).mockRejectedValue(new Error("stop here"));
    await open();
    const kept = await screen.findByRole("region", { name: "The words it keeps" });
    expect(within(kept).getByRole("group", { name: "Names" })).toBeTruthy();
    fireEvent.change(within(kept).getByRole("textbox", { name: "Answers offered: A letter to Mara" }), { target: { value: "A letter to the landlord " } });
    await act(async () => {
      await expect(signItem()!.onSign(signItem()!)).rejects.toThrow("stop here");
    });
    expect(api.develop).toHaveBeenCalledWith("spc_a", expect.objectContaining({ path: "reuse", words: { "q.q1.o1.label": "A letter to the landlord" } }));
  });

  it("signs the playbook's name as the person left it", async () => {
    const title = VIEW.reuse.title;
    vi.mocked(api.spaceDevelop).mockResolvedValue({
      ...VIEW,
      suggest: "reuse",
      signatures: { ...VIEW.signatures, reuse: { title: "Save as a playbook and archive", fields: [{ label: "Playbook", value: title }], checks: [] } },
      reuse: { ...VIEW.reuse, words: [{ id: "title", role: "title", words: title }] },
    });
    await open();
    const kept = await screen.findByRole("region", { name: "The words it keeps" });
    expect(signItem()!.fields).toContainEqual(["Playbook", title]);
    fireEvent.change(within(kept).getByRole("textbox", { name: `Names: ${title}` }), { target: { value: "Quotes " } });
    expect(signItem()!.fields).toContainEqual(["Playbook", "Quotes"]);
  });

  it("lists the saved playbooks beside the paths, and starts a run from one", async () => {
    const book = {
      id: "rpb_1",
      title: "Window quotes playbook",
      made: "2026-03-12T10:00:00Z",
      made_from: "Window quotes",
      intake: "converse",
      archetype: "flow",
      parts: [{ id: "src-0", role: "source", label: "Connected accounts", kind: "app" }],
      questions: [],
      gates: [],
      locks: [],
      answers: [],
      left_out: ["The people in it and anything they wrote."],
      runs: 0,
    } as unknown as Awaited<ReturnType<typeof api.reusePlaybook>>;
    vi.mocked(api.reusePlaybooks).mockResolvedValue([book]);
    vi.mocked(api.startBuildUp).mockResolvedValue({ id: "bld_run", blueprint: { parts: [], links: [] }, answers: [] } as unknown as BuildUp);
    await open();
    await screen.findByRole("group", { name: "Grow, reuse or close" });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Open Where Window quotes goes next" })));
    const column = screen.getByRole("complementary", { name: "About Where Window quotes goes next" });
    await act(async () => void fireEvent.click(await within(column).findByRole("button", { name: /Window quotes playbook/ })));
    const card = screen.getByRole("region", { name: "Window quotes playbook" });
    expect(within(card).getByText("The people in it and anything they wrote.")).toBeTruthy();
    await act(async () => void fireEvent.click(within(card).getByRole("button", { name: "Start the next run" })));
    expect(api.startBuildUp).not.toHaveBeenCalled(); // it asks what this run is for first
    fireEvent.change(within(card).getByRole("textbox", { name: "What is this run for?" }), { target: { value: "Quotes for the attic" } });
    await act(async () => void fireEvent.click(within(card).getByRole("button", { name: "Start" })));
    expect(api.startBuildUp).toHaveBeenCalledWith({ sentence: "Quotes for the attic", reuses: "rpb_1" });
  });
});
