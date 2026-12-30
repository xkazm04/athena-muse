// A read of the daemon that brings no news draws nothing again.
import { describe, expect, it, vi } from "vitest";
import { createRead } from "./reads";

describe("a read that is made once more", () => {
  it("tells nobody when the answer is the same, and everybody when it is another one", async () => {
    let answer: unknown = { rows: [1, 2] };
    const read = createRead(async () => structuredClone(answer));
    await read.getState().load();
    const first = read.getState().value;
    const told = vi.fn();
    read.subscribe(told);
    await read.getState().load();
    expect(told).not.toHaveBeenCalled();
    expect(read.getState().value).toBe(first);
    answer = { rows: [1, 2, 3] };
    await read.getState().load();
    expect(told).toHaveBeenCalledOnce();
    expect(read.getState().value).toEqual(answer);
  });

  it("does not put an older answer over one that came another way meanwhile", async () => {
    let answer: (v: number) => void = () => undefined;
    const read = createRead(() => new Promise<number>((r) => (answer = r)));
    const out = read.getState().load();
    read.getState().put(2);
    answer(1);
    await out;
    expect(read.getState()).toMatchObject({ state: "ready", value: 2 });
    const told = vi.fn();
    read.subscribe(told);
    read.getState().put(2);
    expect(told).not.toHaveBeenCalled(); // and what is known already is no news
  });

  it("is ready again after a read that failed, also with the answer it had before", async () => {
    let fails = false;
    const read = createRead(async () => {
      if (fails) throw new Error("away");
      return 1;
    });
    await read.getState().load();
    fails = true;
    await read.getState().load();
    expect(read.getState()).toMatchObject({ state: "error", value: 1 });
    fails = false;
    await read.getState().load();
    expect(read.getState()).toMatchObject({ state: "ready", value: 1, problem: "" });
  });
});
