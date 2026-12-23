// The window's store, where a test of the shell does not reach: what `turn_done` says ended.
import { afterEach, describe, expect, it, vi } from "vitest";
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
