// The window's store, where a test of the shell does not reach: what `turn_done` says ended.
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "../lib/api";
import { resetMain, useMain } from "./store";

vi.mock("../lib/api");

afterEach(() => resetMain());

describe("turn_done", () => {
  it("names the project and the turn that ended, numbered so a repeat is new", () => {
    useMain.getState().handleEvent({ type: "turn_done", space_id: "spc_a", turn_id: "turn_1" });
    expect(useMain.getState().turnDone).toEqual({ space: "spc_a", turn: "turn_1", n: 1 });
    useMain.getState().handleEvent({ type: "turn_done", space_id: "" });
    expect(useMain.getState().turnDone).toEqual({ space: "", turn: "", n: 2 });
  });
});

describe("a card filed or resolved", () => {
  it("reads the projects again, once per event, so a badge counts what waits now", () => {
    vi.clearAllMocks();
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.spaces).mockResolvedValue([]);
    const card = { id: "card_1", space_id: "spc_a", action: "add_app" as const, label: "Add", args: {}, state: "waiting" as const, created: "2026-12-21T10:00:00Z" };
    useMain.getState().handleEvent({ type: "card_filed", card });
    expect(api.spaces).toHaveBeenCalledTimes(1);
    useMain.getState().handleEvent({ type: "card_resolved", card: { ...card, state: "approved" } });
    expect(api.spaces).toHaveBeenCalledTimes(2);
    expect(useMain.getState().cardsRev).toBe(2);
  });
});
