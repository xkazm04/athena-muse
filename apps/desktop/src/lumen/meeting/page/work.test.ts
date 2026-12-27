// She works on a page while the meeting goes on: it is asked there like any other, and what the meeting is told of it
// is what stands there. Nothing is asked twice, and a page nobody wants any more goes when she has stopped.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { OutlineSlot, ShapeAsk, Turn } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { setLocale } from "../../locale/t";
import { resetNeeds } from "../../needs/store";
import { useComing, useTurn, type TurnState } from "../../shell/turn";
import type { WorkNow } from "../talk/meet";
import { undo, workOn } from "./work";

vi.mock("../../../lib/api");
/** The stream of her turn, as this window reads it: it ends when the test says so. */
const turn = vi.hoisted(() => ({ asked: [] as { text: string; id: string }[], end: () => {}, stopped: [] as string[] }));
vi.mock("../../shell/turn", async (real) => ({
  ...(await real<typeof import("../../shell/turn")>()),
  runTurn: (text: string, id: string) => {
    turn.asked.push({ text, id });
    return new Promise<void>((over) => (turn.end = over));
  },
  stopTurn: (id: string) => void turn.stopped.push(id),
}));

const PAGE = { id: "spc_1", words: "I want to sell my car." };
const slot = (id: string, kind: OutlineSlot["kind"] = "table"): OutlineSlot => ({ id, kind, title: `The ${id}`, holds: `What the ${id} holds` });
const COSTS = slot("costs");
const TODO = slot("todo", "checklist");
const shown = (id: string) => ({ blocks: [{ id, kind: "table", title: id }], values: {} }) as never;
const person: Turn = { id: "t1", space_id: PAGE.id, role: "person", text: PAGE.words } as Turn;
const athena = (text: string, parts: unknown[] = [], more: Partial<Turn> = {}): Turn => ({ id: "t2", space_id: PAGE.id, role: "athena", text, parts, ...more }) as Turn;
const outline = (slots: OutlineSlot[], more: object = {}) => ({ kind: "outline", slots, at_ms: 1, ...more });
const drawn = (id: string) => ({ kind: "blocks", shown: shown(id), at_ms: 2 });
const ask = (id: string, more: Partial<ShapeAsk> = {}) => ({ id, ask: `${id}?`, options: [{ id: "a", label: "This" }, { id: "b", label: "That" }], ...more }) as ShapeAsk;

const settle = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
const live = (patch: Partial<TurnState>) => useTurn.setState({ spaceId: PAGE.id, ...patch });
function listen(page: Parameters<typeof workOn>[0] = PAGE) {
  const told: WorkNow[] = [];
  const stop = workOn(page, (now) => told.push(now));
  return { told, stop, last: () => told[told.length - 1] };
}

beforeEach(() => {
  turn.asked = [];
  turn.stopped = [];
  useTurn.setState(useTurn.getInitialState(), true);
  useComing.setState({ turns: {} });
  useMain.setState({ turnDone: { space: "", turn: null, n: 0 } as never, resynced: 0 });
  resetNeeds();
  vi.mocked(api.conversation).mockReset().mockResolvedValue([]);
  vi.mocked(api.forgetNeed).mockReset().mockResolvedValue({ ok: true } as never);
});
afterEach(() => {
  setLocale("en");
  vi.useRealTimers();
});

describe("a page she works on", () => {
  it("is asked its words once, and says part after part how far she is", async () => {
    const { told, last } = listen();
    expect(turn.asked).toEqual([{ text: PAGE.words, id: PAGE.id }]);
    live({ running: true });
    expect(last()).toEqual({ at: "on", parts: [], asks: [], answer: "" });
    live({ outline: [COSTS, TODO], slots: { costs: { state: "building" } } as never });
    expect(last()!.parts).toEqual([
      { id: "costs", title: "The costs", holds: "What the costs holds", as: "list", at: "on" },
      { id: "todo", title: "The todo", holds: "What the todo holds", as: "check", at: "waits" },
    ]);
    live({ blocks: [shown("costs")] });
    expect(last()!.parts.map((p) => p.at)).toEqual(["done", "waits"]);
    // what another project's page draws is not hers
    const n = told.length;
    useTurn.setState({ spaceId: "spc_other", blocks: [] });
    expect(told).toHaveLength(n);
  });

  it("is done when her answer is kept, with what she wrote and what is there", async () => {
    vi.mocked(api.conversation).mockResolvedValue([person, athena("Sell it in spring. Buyers look for a car then. The rest can wait.", [outline([COSTS, TODO], { failed: ["todo"] }), drawn("costs")])]);
    const { told, last } = listen();
    live({ running: true, turnId: "t2" });
    live({ running: false });
    turn.end();
    await settle();
    expect(last()).toMatchObject({ at: "done", asks: [] });
    expect(last()!.parts.map((p) => [p.id, p.at])).toEqual([["costs", "done"], ["todo", "failed"]]);
    expect(last()!.answer).toMatch(/^Sell it in spring\./);
    // nothing more is told of it after its end
    const n = told.length;
    live({ running: true });
    useMain.setState({ turnDone: { space: PAGE.id, turn: "t9", n: 5 } as never });
    await settle();
    expect(told).toHaveLength(n);
  });

  it("asks what she has to know before she goes on, and only the open questions", async () => {
    const shape = { kind: "shape", asks: [ask("when", { kind: "scope" }), ask("keep", { kind: "keep" }), ask("where", { resolved: { option: "a" } as never })], at_ms: 3 };
    vi.mocked(api.conversation).mockResolvedValue([person, athena("A few questions first.", [outline([COSTS], { mode: "questions" }), shape])]);
    const { last } = listen({ ...PAGE, begun: true });
    await settle();
    expect(turn.asked).toEqual([]);
    expect(last()).toMatchObject({ at: "done", asks: [{ id: "when", ask: "when?", options: ["This", "That"] }] });
    expect(last()!.parts.map((p) => p.at)).toEqual(["waits"]);
  });

  it("went wrong when it never began, and when it was stopped", async () => {
    const refused = listen();
    turn.end();
    live({ running: false, turnId: null });
    await settle();
    expect(refused.last()).toEqual({ at: "failed", parts: [], asks: [], answer: "" });
    vi.mocked(api.conversation).mockResolvedValue([person, athena("", [], { stopped: "Your plan is used up." })]);
    const stopped = listen({ ...PAGE, begun: true });
    await settle();
    expect(stopped.last()).toMatchObject({ at: "failed" });
  });

  it("goes on when only its stream was lost: the daemon says when it is there", async () => {
    const { last } = listen();
    live({ running: true, turnId: "t2" });
    live({ running: false });
    vi.mocked(api.conversation).mockResolvedValue([person]);
    turn.end();
    await settle();
    expect(last()!.at).toBe("on");
    vi.mocked(api.conversation).mockResolvedValue([person, athena("Sell it in spring.")]);
    useMain.setState({ turnDone: { space: PAGE.id, turn: "t2", n: 1 } as never });
    await settle();
    expect(last()!.at).toBe("done");
  });

  it("that was asked before the window was closed is read back, and asked only when it never was", async () => {
    vi.mocked(api.conversation).mockResolvedValue([person]);
    const on = listen({ ...PAGE, begun: true });
    await settle();
    expect([turn.asked, on.last()!.at]).toEqual([[], "on"]);
    on.stop();
    vi.mocked(api.conversation).mockResolvedValue([]);
    listen({ ...PAGE, begun: true });
    await settle();
    expect(turn.asked).toEqual([{ text: PAGE.words, id: PAGE.id }]);
  });

  it("that is gone is told as one that went wrong, so it is made again at the end", async () => {
    vi.mocked(api.conversation).mockRejectedValue(new Error("gone"));
    const { last } = listen({ ...PAGE, begun: true });
    await settle();
    expect([turn.asked, last()!.at]).toEqual([[], "failed"]);
  });

  it("is worked on when nobody listens any more, and nothing is told", async () => {
    const { told, stop } = listen();
    stop();
    live({ running: true, outline: [COSTS] });
    turn.end();
    await settle();
    expect(told).toEqual([]);
    expect(turn.stopped).toEqual([]);
  });
});

describe("a page nobody wants any more", () => {
  it("is thrown away at once when she does nothing there", async () => {
    await undo(PAGE.id);
    expect(api.forgetNeed).toHaveBeenCalledWith(PAGE.id);
  });

  it("is thrown away when she has stopped, not before", async () => {
    useComing.setState({ turns: { [PAGE.id]: { turnId: "t2", stopping: false } } });
    const gone = undo(PAGE.id);
    await settle();
    expect(turn.stopped).toEqual([PAGE.id]);
    expect(api.forgetNeed).not.toHaveBeenCalled();
    useComing.setState({ turns: {} });
    await gone;
    expect(api.forgetNeed).toHaveBeenCalledOnce();
  });

  it("goes by itself after its days when it cannot be thrown away", async () => {
    vi.mocked(api.forgetNeed).mockRejectedValue(new Error("she is answering"));
    await expect(undo(PAGE.id)).resolves.toBeUndefined();
  });
});
