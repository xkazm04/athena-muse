import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HELD_MS, joined, resetJoined } from "./joined";

/** A read answered by hand, one ask at a time. */
function door() {
  const waiting: { done: () => void; fail: () => void }[] = [];
  const read = vi.fn(() => new Promise<void>((done, failed) => waiting.push({ done, fail: () => failed(new Error("no")) })));
  return { read, waiting };
}
const tick = () => new Promise((done) => setTimeout(done, 0));

beforeEach(resetJoined);
afterEach(() => void vi.useRealTimers());

describe("reads asked for together", () => {
  it("are one read in one breath, and another key's are its own", () => {
    const a = door();
    const b = door();
    expect(joined("a", a.read)).toBe(joined("a", a.read));
    void joined("b", b.read);
    expect(a.read).toHaveBeenCalledTimes(1);
    expect(b.read).toHaveBeenCalledTimes(1);
  });

  it("are one read after the one on its way, which every late ask waits for", async () => {
    const { read, waiting } = door();
    void joined("a", read);
    await tick();
    const late = [joined("a", read), joined("a", read), joined("a", read)];
    let over = false;
    void Promise.all(late).then(() => (over = true));
    expect(read).toHaveBeenCalledTimes(1);
    waiting[0]!.done();
    await tick();
    expect(read).toHaveBeenCalledTimes(2);
    expect(over).toBe(false); // the first answer may be older than what they ask about
    waiting[1]!.done();
    await tick();
    expect(over).toBe(true);
    void joined("a", read);
    expect(read).toHaveBeenCalledTimes(3); // nothing on its way: at once
  });

  it("go on after a read that failed, and each asker hears its own", async () => {
    const { read, waiting } = door();
    const first = joined("a", read);
    const heard = expect(first).rejects.toThrow("no");
    await tick();
    const second = joined("a", read);
    waiting[0]!.fail();
    await heard;
    await tick();
    waiting[1]!.done();
    await expect(second).resolves.toBeUndefined();
  });

  it("are not held back for ever by one that never answers", async () => {
    vi.useFakeTimers();
    const { read } = door();
    void joined("a", read);
    await vi.advanceTimersByTimeAsync(HELD_MS);
    void joined("a", read);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
