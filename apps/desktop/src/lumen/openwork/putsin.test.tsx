// ADR 0213: the person's standing word that finished work goes in by itself, given by a hold on what was read, and what
// the runs and their card say of it.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AgentRun, PutsInView, Roadmap, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { hold, panel } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { LookAtPiece } from "../runs/offers";
import { focusPanel, resetShell } from "../shell/state";
import { byWord } from "./putsin";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const project: SpaceSummary = { id: "spc_shop", name: "shop", brief: "", apps: [], hue: 210, created: "2026-12-01T10:00:00Z", updated: "2026-12-20T10:00:00Z", counts: { episodes: 0, facts: 0 }, life: "open" };
const plan: Roadmap = {
  priorities: [{ id: "pri_a", title: "Take an order" }],
  goals: [{ id: "goal_1", priority: "pri_a", title: "Keep the basket", done_when: "", status: "review" }],
  autonomy: "approves",
  containment: "sandbox",
  agents: ["claude_code"],
  checks: ["npm test"],
  setup: [],
  unsandboxed_agreed: false,
  folder: "C:/code/shop",
};
const REMOTE = "github.com/someone/shop";
const offered: PutsInView = { branch: "main", remote: REMOTE };
const given: PutsInView = { ...offered, given: { since: "2026-12-27T10:00:00Z", branch: "main", push: true, remote: REMOTE, today: 3 } };
const run: AgentRun = { id: "agrun_1", goal: "goal_1", agent: "claude_code", sandboxed: true, branch: "athena/x", status: "review", started: "2026-12-29T10:00:00Z", ended: "2026-12-29T11:00:00Z", checks: [], card: "card_1" };

const answers = (v: PutsInView) => vi.mocked(api.putsIn).mockResolvedValue(v);
async function open(space: Partial<SpaceSummary> = {}) {
  await openShell("#p/spc_shop/use", { spaces: [{ ...project, ...space }], active: "spc_shop" });
  await waitFor(() => expect(panel("How she works").textContent).toContain("Containment"));
}
const box = () => screen.queryByRole("group", { name: "Finished work goes in by itself" });
const inside = async () => {
  await act(async () => focusPanel("how"));
  return box()!;
};
const moved = () => act(async () => useMain.setState((s) => ({ spaceRevs: { ...s.spaceRevs, spc_shop: (s.spaceRevs.spc_shop ?? 0) + 1 } })));
const HOLD = { name: "Hold to let it go in" };

beforeEach(() => {
  localStorage.clear();
  setLocale("en");
  resetShell();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.roadmap).mockResolvedValue(plan);
  vi.mocked(api.agentRuns).mockResolvedValue({ runs: [] });
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue([]);
});
tidy();

describe("the word", () => {
  it("says what it means, and a hold gives it for the branch that was read, sending nothing on", async () => {
    answers(offered);
    await open();
    expect(panel("How she works").textContent).toContain("Finished workWaits for you");
    const b = await inside();
    expect(b.textContent).toContain("She always works apart, in a copy of her own.");
    expect(b.textContent).toContain("What passes its tests and a second reader goes into main.");
    expect(b.textContent).toContain("Anything else waits for you, with the reason.");
    const button = within(b).getByRole("button", HOLD);
    fireEvent.click(button);
    expect(api.givePutsIn).not.toHaveBeenCalled(); // a press is no hold
    const only: PutsInView = { ...given, given: { ...given.given!, push: false, remote: undefined, today: 0 } };
    vi.mocked(api.givePutsIn).mockResolvedValue(only);
    answers(only);
    await hold(button);
    expect(api.givePutsIn).toHaveBeenCalledExactlyOnceWith("spc_shop", { branch: "main", push: false });
    expect(box()!.textContent).toMatch(/On since .*, for main, on this computer\./);
    expect(box()!.textContent).toContain("Nothing went in today.");
    expect(box()!.textContent).not.toContain(REMOTE);
  });

  it("sends on only with the tick, to the address that was read, and says who can read it", async () => {
    answers(offered);
    await open();
    const b = await inside();
    expect(b.textContent).toContain("Whatever is sent there can be read by whoever can see it.");
    const tick = within(b).getByRole<HTMLInputElement>("checkbox", { name: `and is sent to ${REMOTE}` });
    expect(tick.checked).toBe(false);
    fireEvent.click(tick);
    vi.mocked(api.givePutsIn).mockResolvedValue(given);
    await hold(within(b).getByRole("button", HOLD));
    expect(api.givePutsIn).toHaveBeenCalledExactlyOnceWith("spc_shop", { branch: "main", push: true, remote: REMOTE });
  });

  it("takes the tick away when the address becomes another one", async () => {
    answers(offered);
    await open();
    fireEvent.click(within(await inside()).getByRole("checkbox"));
    answers({ ...offered, remote: "github.com/other/shop" });
    await moved();
    expect(within(box()!).getByRole<HTMLInputElement>("checkbox", { name: "and is sent to github.com/other/shop" }).checked).toBe(false);
  });

  it("begins the hold again when the branch changes under it", async () => {
    answers(offered);
    await open();
    const button = within(await inside()).getByRole("button", HOLD);
    document.documentElement.setAttribute("data-motion", "full");
    act(() => void fireEvent.pointerDown(button));
    answers({ ...offered, branch: "other" });
    await moved();
    await act(async () => void (await new Promise((r) => setTimeout(r, 1300))));
    expect(api.givePutsIn).not.toHaveBeenCalled();
  });

  it("says since when, for what and how many today, and one press stops it", async () => {
    answers(given);
    await open();
    expect(panel("How she works").textContent).toContain("Goes into main by itself");
    const b = await inside();
    expect(b.textContent).toContain(`Each piece is sent to ${REMOTE} first.`);
    expect(b.textContent).toContain("3 pieces went in today.");
    vi.mocked(api.stopPutsIn).mockResolvedValue(offered);
    answers(offered);
    await act(async () => void fireEvent.click(within(b).getByRole("button", { name: "Stop" })));
    expect(api.stopPutsIn).toHaveBeenCalledExactlyOnceWith("spc_shop");
    expect(within(box()!).getByRole("button", HOLD)).toBeTruthy();
  });

  it("says why it cannot be given, and why it holds everything back", async () => {
    answers({ ...offered, reason: "Nothing leaves this computer." });
    await open();
    expect((await inside()).textContent).toContain("Nothing leaves this computer.");
    expect(within(box()!).queryByRole("button", HOLD)).toBeNull();
    answers({ ...given, reason: "Another branch is checked out." });
    await moved();
    expect(box()!.textContent).toContain("Another branch is checked out.");
    expect(within(box()!).getByRole("button", { name: "Stop" })).toBeTruthy();
    answers({});
    await moved();
    expect(box()!.textContent).toContain("The folder shows an earlier version at the moment");
  });

  it("shows a refusal, and reads again what stands", async () => {
    answers(offered);
    await open();
    const b = await inside();
    vi.mocked(api.givePutsIn).mockRejectedValue(new DaemonError(409, "bad_request", "The branch is another one now."));
    vi.mocked(api.putsIn).mockClear();
    await hold(within(b).getByRole("button", HOLD));
    expect(within(box()!).getByRole("alert").textContent).toBe("The branch is another one now.");
    expect(api.putsIn).toHaveBeenCalled();
  });

  it("tells a read under way from one that failed", async () => {
    vi.mocked(api.putsIn).mockReturnValue(new Promise(() => undefined));
    await open();
    expect((await inside()).textContent).toContain("Reading whether finished work goes in by itself…");
  });

  it("offers to read again after a failure", async () => {
    vi.mocked(api.putsIn).mockRejectedValue(new DaemonError(500, "bad_request", "It broke."));
    await open();
    expect(within(await inside()).getByRole("alert").textContent).toContain("It broke.");
    answers(offered);
    await act(async () => void fireEvent.click(within(box()!).getByRole("button", { name: "Try again" })));
    expect(within(box()!).getByRole("button", HOLD)).toBeTruthy();
  });

  it("is not there with a daemon that does not know of it, and the rest is", async () => {
    vi.mocked(api.putsIn).mockRejectedValue(new DaemonError(404, "bad_request", "Not Found"));
    await open();
    expect(panel("How she works").textContent).not.toContain("Finished work");
    await inside();
    expect(box()).toBeNull();
    expect(screen.getByRole("group", { name: "Agents" })).toBeTruthy();
  });

  it("offers nothing in a closed project", async () => {
    answers(offered);
    await open({ phase: "closed" });
    await inside();
    expect(box()).toBeNull();
  });

  it("reads in Arabic", async () => {
    answers(given);
    await open();
    await act(async () => setLocale("ar"));
    await act(async () => focusPanel("how"));
    const b = screen.getByRole("group", { name: "يدخل العمل المنجز من تلقاء نفسه" });
    expect(b.textContent).toContain("دخلت 3 أجزاء اليوم.");
    expect(b.textContent).not.toMatch(/piece|On since/);
  });
});

describe("the runs", () => {
  it("say who put a piece in, and why another waits, above the way to its signature", async () => {
    answers(given);
    vi.mocked(api.agentRuns).mockResolvedValue({
      runs: [
        { ...run, id: "agrun_2", status: "done", card: undefined, by_word: true },
        { ...run, waits: "It changes .github, which runs by itself." },
      ],
    });
    await open();
    const runs = panel("Runs");
    await waitFor(() => expect(runs.textContent).toContain("Put in by Athena, on your word of Dec 27."));
    const why = within(runs).getByText("It did not go in by itself: It changes .github, which runs by itself.");
    const sign = within(runs).getByText("It waits for your signature.");
    expect(why.compareDocumentPosition(sign) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("name no day when the word that stands is a later one, or none does", () => {
    expect(byWord(run, given)).toBe("Put in by Athena, on your word of Dec 27.");
    expect(byWord(run, { given: { ...given.given!, since: "2026-12-30T10:00:00Z" } })).toBe("Put in by Athena, on your word.");
    expect(byWord(run, offered)).toBe("Put in by Athena, on your word.");
  });

  it("say on the card too why it waits", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...run, waits: "No test ran." }] });
    await act(async () => void render(<LookAtPiece space="spc_shop" run="agrun_1" />));
    expect(screen.getByRole("note").textContent).toBe("It did not go in by itself: No test ran.");
  });
});
