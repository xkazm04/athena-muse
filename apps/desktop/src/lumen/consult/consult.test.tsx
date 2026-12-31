import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Consult, ConsultMaker, ConsultMakers, ConsultSaid, Consults, ConsultSeat, KeyProvider } from "../../lib/contract";
import { useMain } from "../../main/store";
import { openShell } from "../../testing/shell";
import { aProject } from "../../testing/made";
import { resetSession, useSession } from "../journey/session";
import { SENTENCES } from "../journey/testing/golden";
import { wireEngine } from "../journey/testing/wire";
import { setLocale, t } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { onConsultEvent, resetConsult, useConsult } from "./store";
import { WhoElse } from "./WhoElse";
import { aside, thinking, verdict } from "./words";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
// the stage asks where a folder is set up; here it asks a golden plan's questions, which are else a talk
vi.mock("../interview/steps", async (real) => ({ ...(await real<typeof import("../interview/steps")>()), talks: () => false }));
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const ABOUT = "bld_fake1:goal";
const WAY = { openai: "codex", anthropic: "claude_code", meta: "muse_code" } as const;
const seat = (maker: KeyProvider, over: Partial<ConsultSeat> = {}): ConsultSeat => ({ engine: WAY[maker], model: "a-model", can: true, on: true, maker, ...over });
const saidBy = (maker: KeyProvider, picks: string | undefined, over: Partial<ConsultSaid> = {}, of: Partial<ConsultSeat> = {}): ConsultSaid => ({
  seat: seat(maker, of),
  state: picks ? "said" : "asked",
  ...(picks ? { picks, because: `Because of ${maker}.` } : {}),
  ...over,
});
const consult = (said: ConsultSaid[], over: Partial<Consult> = {}): Consult => ({
  id: "con_1",
  space_id: "",
  surface: "interview",
  ref: ABOUT,
  question: "What do you want?",
  state: said.some((s) => s.state === "asked") ? "asking" : "done",
  sent: "Every word that left.",
  said,
  agree: {},
  started: "2026-12-21T08:00:00Z",
  simulated: false,
  options: [
    { id: "hit", label: "The odds" },
    { id: "status", label: "A status summary" },
  ],
  ...over,
});
const view = (over: Partial<Consults> = {}): Consults => ({ seats: [seat("openai"), seat("anthropic", { on: false, can: false }), seat("meta")], consults: [], would_send: "What would leave.", ...over });
const maker = (m: KeyProvider, over: Partial<ConsultMaker> = {}): ConsultMaker => ({ maker: m, on: false, engine: WAY[m], model: "a-model", plan: true, ready: true, taken: 0, left: 0, ...over });

/** The build-up on its first question, with this said about it. */
async function asked(v: Consults, makers: ConsultMakers = { makers: [maker("openai"), maker("anthropic"), maker("meta")] }) {
  vi.mocked(api.consults).mockImplementation(async (_, ref) => (ref === ABOUT ? v : view()));
  vi.mocked(api.consultMakers).mockResolvedValue(makers);
  const { id } = wireEngine().start({ sentence: SENTENCES[0]! });
  await openShell(`#build/${id}`, { spaces: [aProject()], active: "spc_a" });
  await screen.findByRole("heading", { level: 3 });
  await waitFor(() => expect(useConsult.getState().view).toBeTruthy());
}
const card = () => screen.getByRole("heading", { level: 3 }).closest<HTMLElement>(".jr-qcard")!;
const button = () => card().querySelector<HTMLButtonElement>(".lm-cs-btn")!;
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const key = (k: string, code = "") => act(async () => void fireEvent.keyDown(window, { key: k, code }));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetSession();
  resetConsult();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
  window.location.hash = "";
});

describe("the line under a question", () => {
  it("says who agreed, who differed, who chose none and who did not answer", () => {
    expect(verdict(consult([saidBy("openai", "hit"), saidBy("meta", "hit")]))).toEqual(["GPT and Muse, each asked alone, chose The odds."]);
    expect(verdict(consult([saidBy("openai", "hit"), saidBy("meta", "status")]))).toEqual(["They differ: GPT chose The odds, Muse A status summary."]);
    expect(verdict(consult([saidBy("openai", "none")]))).toEqual(["GPT chose none of these."]);
    expect(verdict(consult([saidBy("openai", "hit"), saidBy("meta", undefined, { state: "failed" })]))).toEqual(["GPT, asked alone, chose The odds.", "Muse did not answer."]);
  });

  it("does not count the maker Athena thinks with", () => {
    const c = consult([saidBy("openai", "hit"), saidBy("anthropic", "hit", {}, { same: true })]);
    expect(verdict(c)).toEqual(["GPT, asked alone, chose The odds."]);
    expect(aside(c)).toBe("Claude is not counted: Athena thinks with it.");
    // asked alone it still says what it chose, and that it does not count
    const alone = consult([saidBy("anthropic", "hit", {}, { same: true })]);
    expect(verdict(alone)).toEqual(["Claude, asked alone, chose The odds."]);
    expect(aside(alone)).toContain("not counted");
  });

  it("names several answers in any order as one choice only when they are the same", () => {
    const both = (m: KeyProvider, all: string[]) => saidBy(m, all[0], { all_picks: all });
    expect(verdict(consult([both("openai", ["hit", "status"]), both("meta", ["status", "hit"])]))[0]).toMatch(/^GPT and Muse, each asked alone/);
    expect(verdict(consult([both("openai", ["hit", "status"]), both("meta", ["hit"])]))[0]).toMatch(/^They differ/);
  });

  it("reads in Arabic", () => {
    setLocale("ar");
    const c = consult([saidBy("openai", "hit"), saidBy("meta", undefined)]);
    expect(thinking(c)).toContain("Muse");
    expect(verdict(consult([saidBy("openai", "hit"), saidBy("meta", "status")]))[0]).toContain("اختلفوا");
  });
});

describe("the button on a question", () => {
  it("asks nobody on the first press: it says who, what is sent and what it uses", async () => {
    await asked(view({ seats: [seat("openai", { on: false, can: false }), seat("meta", { on: false, can: false })] }));
    expect(button().getAttribute("aria-label")).toBe("Ask another model");
    await click(button());
    const sheet = await screen.findByRole("dialog", { name: "Who else to ask" });
    expect(within(sheet).getByText("What would leave.")).toBeTruthy();
    expect(within(sheet).getByText(t("consult.sheet.sent"))).toBeTruthy();
    expect((within(sheet).getByRole("button", { name: "Ask" }) as HTMLButtonElement).disabled).toBe(true);
    expect(api.askConsult).not.toHaveBeenCalled();

    vi.mocked(api.setConsultMaker).mockResolvedValue({ makers: [maker("openai", { on: true })] });
    vi.mocked(api.consults).mockResolvedValue(view({ seats: [seat("openai")] }));
    await click(within(sheet).getByRole("switch", { name: /GPT/ }));
    expect(api.setConsultMaker).toHaveBeenCalledWith("openai", { on: true });
    vi.mocked(api.askConsult).mockResolvedValue(consult([saidBy("openai", undefined)]));
    await click(within(sheet).getByRole("button", { name: "Ask" }));
    expect(api.askConsult).toHaveBeenCalledWith("interview", ABOUT);
  });

  it("asks at once when somebody is on, by its press or by C, and not while the person types", async () => {
    await asked(view());
    expect(button().getAttribute("aria-label")).toBe("Ask GPT and Muse");
    const box = document.createElement("input");
    document.body.append(box);
    act(() => void fireEvent.keyDown(box, { key: "c" }));
    expect(api.askConsult).not.toHaveBeenCalled();
    box.remove();
    vi.mocked(api.askConsult).mockResolvedValue(consult([saidBy("openai", undefined), saidBy("meta", undefined)]));
    await key("c");
    expect(api.askConsult).toHaveBeenCalledTimes(1);
  });

  it("goes by the key's place on an Arabic layout", async () => {
    await asked(view());
    vi.mocked(api.askConsult).mockResolvedValue(consult([saidBy("openai", undefined)]));
    await key("ؤ", "KeyC");
    expect(api.askConsult).toHaveBeenCalledTimes(1);
  });

  it("comes after the answers", async () => {
    await asked(view());
    const options = [...card().querySelectorAll(".jr-opt")];
    expect(options.at(-1)!.compareDocumentPosition(button()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("stays, says why and leads to Settings where nobody can be asked", async () => {
    await asked(view({ seats: [], off_code: { code: "consult.local_only", values: {} } }));
    expect(button().getAttribute("aria-label")).toBe("Asking another model is off");
    await click(button());
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText(/Local-only is on/)).toBeTruthy();
    await click(within(sheet).getByRole("button", { name: "Open Settings" }));
    expect(useMain.getState().route).toMatchObject({ view: "settings", item: "engine" });
    expect(api.askConsult).not.toHaveBeenCalled();
  });
});

describe("what comes back", () => {
  it("stands on the answers and chooses nothing", async () => {
    await asked(view({ consults: [consult([saidBy("openai", "status"), saidBy("meta", "status")])] }));
    const picked = card().querySelector<HTMLElement>('.jr-opt[data-v="status"]')!;
    expect(within(picked).getByRole("img", { name: "Chosen by GPT and Muse" })).toBeTruthy();
    expect(picked.getAttribute("data-on")).toBeNull();
    expect(within(picked).queryByText("Suggested")).toBeNull();
    const told = within(card()).getAllByRole("status").filter((x) => x.textContent?.includes("each asked alone"));
    expect(told).toHaveLength(1);
    expect(api.answerBuildUp).not.toHaveBeenCalled();
  });

  it("puts a maker's own answer into the person's words, unsent", async () => {
    const c = consult([saidBy("openai", "none", { new_option: "Both, in one page" })]);
    await asked(view({ consults: [c] }));
    vi.mocked(api.takeConsult).mockResolvedValue(c);
    await click(button());
    const panel = await screen.findByRole("dialog", { name: "What they said" });
    expect(within(panel).getByText("Because of openai.")).toBeTruthy();
    expect(within(panel).getByText("Every word that left.")).toBeTruthy();
    await click(within(panel).getByRole("button", { name: "Put it in my own words" }));
    const field = await screen.findByDisplayValue("Both, in one page");
    // it is GPT's until the person makes it theirs
    expect(document.getElementById(field.getAttribute("aria-describedby")!)!.textContent).toContain("GPT proposed this.");
    act(() => void fireEvent.change(field, { target: { value: "Both, on two pages" } }));
    expect(screen.queryByText(/GPT proposed this/)).toBeNull();
    expect(field.getAttribute("aria-describedby")).toBeNull();
    expect(api.takeConsult).toHaveBeenCalledWith("con_1", { seat: "codex", took: true });
    expect(api.buildUpSay).toHaveBeenCalledTimes(1); // her reading of the sentence, and nothing since
  });

  it("lights the answer a maker chose and the maker of an answer, by pointer and by keyboard", async () => {
    await asked(view({ consults: [consult([saidBy("openai", "status"), saidBy("meta", "hit")])] }));
    await click(button());
    const panel = await screen.findByRole("dialog", { name: "What they said" });
    const [gpt, muse] = within(panel).getAllByRole("listitem") as [HTMLElement, HTMLElement];
    const ringsOf = (v: string) => card().querySelector(`.jr-opt[data-v="${v}"] .lm-cs-picks`)!;
    act(() => gpt.focus());
    expect(ringsOf("status").hasAttribute("data-lit")).toBe(true);
    expect(ringsOf("hit").hasAttribute("data-lit")).toBe(false);
    act(() => void fireEvent.mouseEnter(muse));
    expect(ringsOf("hit").hasAttribute("data-lit")).toBe(true);
    act(() => card().querySelector<HTMLElement>('.jr-opt[data-v="status"]')!.focus());
    expect(gpt.hasAttribute("data-lit")).toBe(true);
    expect(muse.hasAttribute("data-lit")).toBe(false);
  });

  it("lets the person answer while they think, and stops them then", async () => {
    await asked(view({ consults: [consult([saidBy("openai", undefined)])] }));
    expect(within(card()).getByText("GPT is thinking. You can answer in the meantime.")).toBeTruthy();
    vi.mocked(api.stopConsult).mockResolvedValue(consult([saidBy("openai", undefined, { state: "stopped" })], { state: "stopped" }));
    await click(card().querySelector<HTMLElement>('.jr-opt[data-v="status"]')!);
    expect(api.answerBuildUp).toHaveBeenCalled();
    await waitFor(() => expect(api.stopConsult).toHaveBeenCalledWith("con_1"));
    expect(useSession.getState().buildup?.answers).toHaveLength(1);
  });

  it("is read again when the daemon says something changed", async () => {
    await asked(view());
    vi.mocked(api.consults).mockResolvedValue(view({ consults: [consult([saidBy("openai", "hit")])] }));
    await act(async () => onConsultEvent({ type: "consult_changed", consult_id: "con_1", consult_state: "done" }));
    expect(await within(card()).findByText("GPT, asked alone, chose The odds.")).toBeTruthy();
  });
});

describe("Settings", () => {
  it("shows each maker as found, its one command, and looks again when asked", async () => {
    vi.mocked(api.usageSettings).mockResolvedValue([]);
    vi.mocked(api.consultMakers).mockResolvedValue({
      makers: [maker("openai", { on: true, since: "2026-12-20", models: ["a-model", "b-model"], efforts: ["low", "max"], effort: "max" }), maker("meta", { ready: false, command: "install this" })],
    });
    render(<WhoElse />);
    expect(await screen.findByText("install this")).toBeTruthy();
    expect((screen.getByRole("switch", { name: "Ask Muse" }) as HTMLButtonElement).disabled).toBe(true);
    vi.mocked(api.setConsultMaker).mockResolvedValue({ makers: [maker("openai", { on: true })] });
    await act(async () => void fireEvent.change(screen.getByLabelText("Model"), { target: { value: "b-model" } }));
    expect(api.setConsultMaker).toHaveBeenCalledWith("openai", { model: "b-model" });
    await click(screen.getByRole("button", { name: "Check again" }));
    expect(api.consultMakers).toHaveBeenLastCalledWith({ again: true });
  });
});
