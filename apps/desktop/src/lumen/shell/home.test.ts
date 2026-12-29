import { beforeEach, expect, it, vi } from "vitest";
import { followHome } from "../home/store";
import { holdHome } from "./home";

vi.mock("../home/store", () => ({ followHome: vi.fn() }));

const stopped = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(followHome).mockReturnValue(stopped);
});

it("follows Home once for all who show some of it, and from one of them to the next", async () => {
  const [corner, page] = [holdHome(), holdHome()];
  corner();
  corner(); // let go twice counts once
  await Promise.resolve();
  expect(stopped).not.toHaveBeenCalled();
  page();
  const next = holdHome();
  await Promise.resolve();
  expect([vi.mocked(followHome).mock.calls.length, stopped.mock.calls.length]).toEqual([1, 0]);
  next();
  await Promise.resolve();
  expect(stopped).toHaveBeenCalledTimes(1);
  holdHome()();
  expect(followHome).toHaveBeenCalledTimes(2);
});
