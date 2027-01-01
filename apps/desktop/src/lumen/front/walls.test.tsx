// In the app's own window the page of a folder's project opens only where the walls around it were tried and held (ADR 0240): it
// comes from outside.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Walls } from "../pages/frame/walls";
import { FrontFrame } from "./FrontFrame";

vi.mock("../../lib/api");
vi.mock("../../lib/windows", () => ({ isTauri: () => true }));
const walls = vi.hoisted(() => ({ now: { state: "untried", ways: [] } as Walls, tried: 0, hear: new Set<() => void>() }));
vi.mock("../pages/frame/walls", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    tryWalls: async () => (walls.tried++, walls.now),
    useWalls: () => useSyncExternalStore((on) => (walls.hear.add(on), () => walls.hear.delete(on)), () => walls.now),
  };
});
const become = (state: Walls["state"]) => act(async () => {
  walls.now = { state, ways: [] };
  walls.hear.forEach((on) => on());
});
afterEach(cleanup);

it.each([["hold", 1, []], ["open", 0, [{ why: "walls" }]], ["unsure", 0, [{ why: "walls" }]]] as const)("where they %s", async (state, frames, failed) => {
  walls.now = { state: "trying", ways: [] };
  vi.mocked(api.showFront).mockResolvedValue({ ticket: "a".repeat(48), n: 1, stamp: "x", files: 0 });
  vi.mocked(api.showFront).mockClear();
  const onFailed = vi.fn(), tried = walls.tried;
  const view = render(<FrontFrame space="spc_a" n={1} title="Page" look="dark" onReady={vi.fn()} onTouched={vi.fn()} onAsk={vi.fn()} onFailed={onFailed} />);
  expect([walls.tried - tried, view.container.querySelectorAll("iframe").length]).toEqual([1, 0]);
  await become(state);
  expect(view.container.querySelectorAll("iframe").length).toBe(frames);
  expect(onFailed.mock.calls.flat()).toEqual(failed);
  expect(api.showFront).toHaveBeenCalledTimes(frames);
});
