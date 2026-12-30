import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageComes, resetTurns } from "../lumen/motion/turns";
import { deferred } from "../testing/hands";
import { held, useHeld, type Held } from "./held";

type Plans = { items: { id: string; left: number }[] };
const plans = (left: number): Plans => ({ items: [{ id: "a", left }, { id: "b", left: 1 }] });
const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const MINUTE = 60_000;

let read = vi.fn<() => Promise<Plans>>();
let moved: () => void;
let hidden = false;
let one: Held<Plans>;

beforeEach(() => {
  vi.useFakeTimers();
  resetTurns();
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  read = vi.fn(async () => plans(0.5));
  one = held({ read: () => read(), changes: (m) => ((moved = m), () => undefined), good: MINUTE });
});
afterEach(() => {
  one.reset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("an answer that is held", () => {
  it("is read once for a page that comes again within its time, and is there in its first picture", async () => {
    const seen: (number | undefined)[] = [];
    const Page = () => {
      seen.push(useHeld(one).value?.items[0]!.left);
      return null;
    };
    const first = render(<Page />);
    await later(0);
    expect(seen).toEqual([undefined, 0.5]);
    first.unmount();
    await later(MINUTE / 2);
    render(<Page />);
    await later(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([undefined, 0.5, 0.5]);
  });

  it("is read again when the daemon said that it changed while nobody held it, once the page stands", async () => {
    one.hold()();
    await later(0);
    moved();
    moved();
    await later(0);
    expect(read).toHaveBeenCalledTimes(1);
    pageComes(0.8);
    one.hold();
    await later(799);
    expect(read).toHaveBeenCalledTimes(1);
    expect(one.state.getState().value).toEqual(plans(0.5));
    await later(1);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("is read at once by a page that has nothing to show, however it comes", async () => {
    pageComes(0.8);
    one.hold();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("is not read for a page that left before it stood, but by the next one", async () => {
    one.hold()();
    await later(0);
    moved();
    pageComes(0.8);
    one.hold()();
    await later(1000);
    expect(read).toHaveBeenCalledTimes(1);
    one.hold();
    await later(0);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("is read again when its time is over, while somebody can see it", async () => {
    const stop = one.hold();
    await later(MINUTE);
    expect(read).toHaveBeenCalledTimes(2);
    hidden = true;
    await later(5 * MINUTE);
    expect(read).toHaveBeenCalledTimes(2);
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await later(0);
    expect(read).toHaveBeenCalledTimes(3);
    stop();
    await later(5 * MINUTE);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("draws nobody when the answer says the same, and keeps what is the same beside a change", async () => {
    let drawn = 0;
    const Page = () => {
      drawn++;
      return <b>{useHeld(one).value?.items[0]!.left}</b>;
    };
    render(<Page />);
    await later(0);
    const before = one.state.getState().value!;
    expect(drawn).toBe(2);
    await later(MINUTE);
    expect(read).toHaveBeenCalledTimes(2);
    expect(drawn).toBe(2);
    read.mockResolvedValue(plans(0.4));
    await act(async () => moved());
    await later(0);
    expect(screen.getByText("0.4")).toBeTruthy();
    expect(drawn).toBe(3);
    expect(one.state.getState().value!.items[1]).toBe(before.items[1]);
  });

  it("keeps the value when a read failed, says why, and tries again for the next page", async () => {
    const stop = one.hold();
    await later(0);
    const no = new Error("no daemon");
    read.mockRejectedValueOnce(no);
    moved();
    await later(0);
    expect(one.state.getState()).toEqual({ value: plans(0.5), problem: no });
    stop();
    one.hold();
    await later(0);
    expect(one.state.getState()).toEqual({ value: plans(0.5), problem: null });
  });

  it("reads anew for a write of this window's, and what was on its way counts for nothing", async () => {
    const [old, now] = [deferred<Plans>(), deferred<Plans>()];
    read.mockReturnValueOnce(old.promise).mockReturnValueOnce(now.promise);
    one.hold();
    void one.refresh();
    now.resolve(plans(0.2));
    await later(0);
    old.resolve(plans(0.9));
    await later(0);
    expect(one.state.getState().value).toEqual(plans(0.2));
  });

  it("takes a write's own answer, over a read that was on its way", async () => {
    const old = deferred<Plans>();
    read.mockReturnValueOnce(old.promise);
    one.hold();
    one.put(plans(0.1));
    old.resolve(plans(0.9));
    await later(0);
    expect(one.state.getState().value).toEqual(plans(0.1));
    one.hold();
    await later(0);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
