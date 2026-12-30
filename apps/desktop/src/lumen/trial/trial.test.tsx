// The free trial in the window (docs/features/trial.md), over a mocked daemon: the calm place when it is used up, in the
// talk where it happened and in the panel; the ways on side by side, none pushed and no price of ours on any; going on by
// itself after a monthly plan; and Settings, where an invitation is taken and given back.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { TrialView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { openExternal } from "../../lib/windows";
import { resetMain, useMain } from "../../main/store";
import { deferred } from "../../testing/hands";
import { engine } from "../../testing/made";
import { tidy } from "../../testing/tidy";
import { NOW } from "../home/testing/homes";
import { ar } from "../locale/ar";
import { trial as words } from "../locale/en.trial";
import { setLocale } from "../locale/t";
import { TrialEnded } from "./Ended";
import { TrialSettings, trialValue } from "./Settings";
import { resetTrial } from "./store";
import { NO_SERVICE, NONE, trialOf, USED_UP } from "./testing/trials";
import { costsOf, leftSum } from "./words";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const stands = (view: TrialView) => vi.mocked(api.trial).mockResolvedValue(view);
const click = (el: Element) => act(async () => void fireEvent.click(el));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const moved = () => act(async () => useMain.getState().handleEvent({ type: "trial" }));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  resetMain();
  resetTrial();
  useMain.setState({ engine: { ...engine, engine: "athena_trial", simulated: false } });
  vi.mocked(api.settings).mockResolvedValue(null as never);
  stands(NONE);
});
tidy();

const ended = async (view: TrialView = USED_UP, props: Parameters<typeof TrialEnded>[0] = {}) => {
  stands(view);
  await act(async () => void render(<TrialEnded {...props} />));
};
const ways = () => within(screen.getByRole("group", { name: "Ways to go on" }));
const named = () => [...ways().queryAllByRole("link"), ...ways().queryAllByRole("button")].map((el) => el.querySelector("b")!.textContent);

describe("when it is used up", () => {
  it("shows three ways side by side, all alike, and says that everything stays", async () => {
    await ended({ ...USED_UP, plan_offered: true });
    expect(named()).toEqual(["Something of your own", "A monthly plan with us", "Later"]);
    const all = [...document.querySelectorAll(".lm-trial-ways > *")];
    expect(new Set(all.map((el) => el.className))).toEqual(new Set(["lm-trial-way"]));
    expect(all.every((el) => !el.hasAttribute("data-primary") && !el.hasAttribute("disabled"))).toBe(true);
    expect(document.querySelector(".lm-trial-end")!.textContent).toContain("Your free trial is used up. Everything we made stays.");
  });

  it("offers a monthly plan only where there is one", async () => {
    await ended();
    expect(named()).toEqual(["Something of your own", "Later"]);
  });

  it("says no price of ours anywhere, in no language", () => {
    const daemons = JSON.stringify(Object.entries(ar).filter(([k]) => k.includes("trial")));
    for (const text of [JSON.stringify(words), daemons, readFileSync("src/lumen/trial/Ended.tsx", "utf8")]) {
      expect(text).not.toMatch(/\$\s?\d|\d\s?(USD|EUR|dollars|a month)|€/);
    }
  });

  it("leads to the steps there are for a plan, a key or a model of their own", async () => {
    const onLeave = vi.fn();
    await ended(USED_UP, { onLeave });
    const own = ways().getByRole("link");
    expect(own.getAttribute("href")).toBe("#setup/engine");
    await click(own);
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("is put away with Later, and opens again", async () => {
    await ended();
    await click(ways().getByRole("button", { name: /^Later/ }));
    expect(screen.queryByRole("group")).toBeNull();
    await click(button("How to go on"));
    expect(named()).toHaveLength(2);
  });

  it("lets what was stopped be asked again once another engine was chosen", async () => {
    const again = vi.fn();
    await ended(USED_UP, { again });
    expect(screen.queryByText("I can think again.")).toBeNull();
    await act(async () => useMain.setState({ engine: { ...engine, engine: "claude_code", simulated: false } }));
    expect(again).not.toHaveBeenCalled();
    await click(button("Ask again"));
    expect(again).toHaveBeenCalledOnce();
  });

  it("offers no other try while the engine that was chosen cannot run", async () => {
    await ended(USED_UP, { again: vi.fn() });
    await act(async () => useMain.setState({ engine: { ...engine, engine: "claude_api", simulated: false, blocked: "There is no key" } }));
    expect(named()).toHaveLength(2);
  });

  it("opens the plan's page, looks again when the person is back, and goes on by itself, once", async () => {
    const again = vi.fn();
    vi.mocked(api.trialPlan).mockResolvedValue({ url: "https://pay.example/x", page: "take" });
    vi.mocked(api.refreshTrial).mockResolvedValue({ ...USED_UP, plan_offered: true });
    await ended({ ...USED_UP, plan_offered: true }, { again });
    await click(ways().getByRole("button", { name: /^A monthly plan/ }));
    expect(openExternal).toHaveBeenCalledExactlyOnceWith("https://pay.example/x");
    expect(screen.getByRole("status").textContent).toContain("I look again when you are back");
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(api.refreshTrial).toHaveBeenCalledOnce();
    expect(again).not.toHaveBeenCalled(); // back, and nothing was paid
    vi.mocked(api.refreshTrial).mockResolvedValue(trialOf({ left_usd: 10, granted_usd: 10 }));
    await act(async () => void window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(again).toHaveBeenCalledOnce());
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(api.refreshTrial).toHaveBeenCalledTimes(2); // it is not looked after any more
    expect(again).toHaveBeenCalledOnce();
  });

  it("does not go on by itself for a room nobody went for here", async () => {
    const again = vi.fn();
    await ended(USED_UP, { again });
    stands(trialOf());
    await moved();
    await screen.findByText("I can think again.");
    expect(again).not.toHaveBeenCalled();
  });

  it("says why the page did not open", async () => {
    vi.mocked(api.trialPlan).mockRejectedValue(new DaemonError(503, "engine_unavailable", "Our service could not be reached. Check the internet connection and try again.", { code: "trial.unreachable", values: {} }));
    await ended({ ...USED_UP, plan_offered: true });
    await click(ways().getByRole("button", { name: /^A monthly plan/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("Our service could not be reached");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("does not take the little there was for new room", async () => {
    await ended(trialOf({ left_usd: 0.05, spent_usd: 4.95 }), { end: "little", again: vi.fn() });
    expect(document.body.textContent).toContain("too little for this");
    expect(named()).toHaveLength(2);
  });

  it("says when a paid month comes again, and leads to its page", async () => {
    const plan = { state: "active" as const, until: new Date(2027, 0, 23, 12).toISOString() };
    await ended({ ...USED_UP, plan, grants: [{ kind: "month", granted_usd: 10, spent_usd: 10 }] });
    expect(document.body.textContent).toContain("used up. It starts again January 23.");
    expect(named()).toEqual(["Something of your own", "Your monthly plan", "Later"]);
  });

  it("speaks Arabic", async () => {
    setLocale("ar");
    await ended();
    expect(document.body.textContent).toContain("نفدت تجربتك المجانية");
  });
});

// ---------- Settings ----------

const settings = async (view: TrialView) => {
  stands(view);
  await act(async () => void render(<TrialSettings />));
};

describe("in Settings", () => {
  it("nothing stands where there is no service", async () => {
    await settings(NO_SERVICE);
    expect(document.body.textContent).toBe("");
    expect(trialValue(null)).toBeNull();
  });

  it("an invitation is taken in the browser, which is opened and waited for", async () => {
    await settings(NONE);
    expect(document.body.textContent).toContain("never a word of it");
    const asking: TrialView = { ...NONE, state: "asking", asking: { url: "https://site.example/try", until: "2026-12-27T19:00:00Z" } };
    vi.mocked(api.askTrial).mockResolvedValue(asking);
    await click(button("Open the page"));
    expect(openExternal).toHaveBeenCalledExactlyOnceWith("https://site.example/try");
    expect(screen.getByRole("status").textContent).toContain("open in your browser");
    vi.mocked(api.unaskTrial).mockResolvedValue(NONE);
    await click(button("Stop waiting"));
    expect(button("Open the page")).toBeTruthy();
  });

  it("a typed code is the second way, and one that fails says why", async () => {
    await settings(NONE);
    const field = screen.getByLabelText<HTMLInputElement>("Or type the code from the page");
    const answer = deferred<TrialView>();
    vi.mocked(api.trialCode).mockReturnValueOnce(answer.promise);
    expect((button("Use the code") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: "abcd 2345" } });
    await click(button("Use the code"));
    expect(api.trialCode).toHaveBeenCalledExactlyOnceWith("abcd 2345");
    expect((button("Asking") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => answer.reject(new DaemonError(400, "bad_request", "That code did not work.", { code: "trial.refused.code_wrong", values: {} })));
    expect(screen.getByRole("alert").textContent).toContain("used already, or older than ten minutes");
    vi.mocked(api.trialCode).mockResolvedValue(trialOf({ in_use: false }));
    await click(button("Use the code"));
    expect(await screen.findByText("$3.20")).toBeTruthy();
  });

  it("why the last one was not taken stands there", async () => {
    await settings({ ...NONE, reason: "x", reason_code: { code: "trial.late", values: {} } });
    expect(screen.getByRole("status").textContent).toContain("not answered within ten minutes");
  });

  it("says what is left, used and given and until when, and is chosen by hand", async () => {
    await settings(trialOf({ in_use: false, question: { n: 3, usd: 0.06 }, page: { n: 1, usd: 1.4 } }));
    expect([...document.querySelectorAll("dl > div")].map((el) => el.textContent)).toEqual(["Left$3.20", "Used$1.80", "Given$5.00", "UntilJanuary 19"]);
    expect(document.body.textContent).toContain("So far an answer took about $0.06 and a page about $1.40 (est.).");
    expect(screen.getByRole("meter").getAttribute("aria-valuetext")).toBe("$3.20 of $5.00 left");
    vi.mocked(api.chooseEngine).mockResolvedValue({ choice: "athena_trial" } as never);
    await click(button("Think with it"));
    expect(api.chooseEngine).toHaveBeenCalledExactlyOnceWith("athena_trial");
    expect(screen.queryByRole("button", { name: "Think with it" })).toBeNull();
  });

  it("is given back only after a second word", async () => {
    await settings(trialOf());
    await click(button("Give it back"));
    expect(api.giveTrialBack).not.toHaveBeenCalled();
    vi.mocked(api.giveTrialBack).mockResolvedValue(NONE);
    await click(within(screen.getByRole("group", { name: "Give the trial back?" })).getByRole("button", { name: "Give it back" }));
    expect(api.giveTrialBack).toHaveBeenCalledOnce();
    expect(button("Open the page")).toBeTruthy();
  });

  it("says of a monthly plan that taking it off this computer does not end it", async () => {
    const until = trialOf().until!;
    await settings(trialOf({ plan: { state: "active", until }, grants: [{ kind: "month", granted_usd: 10, spent_usd: 1, until }] }));
    await click(button("Take it off this computer"));
    const group = screen.getByRole("group", { name: "Take the monthly plan off this computer?" });
    expect(group.textContent).toContain("goes on and is paid every month");
    expect(api.giveTrialBack).not.toHaveBeenCalled();
  });

  it("a plan that was cancelled is given back as anything else", async () => {
    await settings(trialOf({ plan: { state: "ending", until: trialOf().until! } }));
    expect(button("Give it back")).toBeTruthy();
  });

  it("follows what the daemon says", async () => {
    await settings(trialOf());
    stands(trialOf({ left_usd: 2 }));
    await moved();
    expect(await screen.findByText("$2.00")).toBeTruthy();
  });
});

describe("its figures", () => {
  it("never say more than there is", () => {
    expect([3.2, 3.199, 0.8049, 0.004, 0].map(leftSum)).toEqual(["$3.20", "$3.19", "$0.80", "<$0.01", "$0.00"]);
  });
  it("say what an answer and a page came to as far as it is known", () => {
    expect(costsOf(trialOf())).toBe("");
    expect(costsOf(trialOf({ question: { n: 1, usd: 0.004 } }))).toBe("An answer took less than $0.01 so far (est.).");
    expect(costsOf(trialOf({ page: { n: 1, usd: 1.4 } }))).toBe("A page took about $1.40 so far (est.).");
  });
  it("are short in the row of Settings", () => {
    expect([NONE, trialOf(), USED_UP, trialOf({ state: "paused" })].map(trialValue)).toEqual(["Take your invitation", "$3.20 left", "used up", "paused"]);
  });
});
