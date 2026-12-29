import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { somebodyHere, watchPresent } from "./present";

const present = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ present }));

let end = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  present.mockReset().mockResolvedValue({ ok: true });
  end = watchPresent();
});
afterEach(() => {
  end();
  vi.useRealTimers();
});
const key = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "w" }));

it("tells of the first touch at once and then once a minute at most", () => {
  expect(present).not.toHaveBeenCalled();
  key();
  key();
  window.dispatchEvent(new Event("wheel"));
  expect(present).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(60_000);
  expect(present).toHaveBeenCalledTimes(1); // nobody touched it: time alone tells nothing
  window.dispatchEvent(new Event("pointerdown"));
  expect(present).toHaveBeenCalledTimes(2);
});

it("counts a sign out of a page's frame with those of the window", () => {
  somebodyHere();
  key();
  expect(present).toHaveBeenCalledTimes(1);
});

it("tells again with the next touch when the service was away, and nothing once it is ended", async () => {
  present.mockRejectedValueOnce(new Error("away"));
  key();
  await vi.advanceTimersByTimeAsync(0);
  key();
  expect(present).toHaveBeenCalledTimes(2);
  end();
  vi.advanceTimersByTime(120_000);
  key();
  expect(present).toHaveBeenCalledTimes(2);
});
