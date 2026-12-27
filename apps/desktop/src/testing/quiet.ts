// Modules that reach the daemon, with nothing at the other end. For the factory of a `vi.mock`:
//
//   vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));
//
// A `__mocks__` folder would be shorter, but no import leads to it, so `gates --changed` would miss a change there.

import { vi } from "vitest";

/** The daemon's own module, whose calls get no answer; `also` names more of them than a page needs quiet. */
export const quietDaemon = (real: object, ...also: string[]) => ({
  ...real,
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
  ...Object.fromEntries(also.map((name) => [name, vi.fn()])),
});

/** Every function of a module as a mock, but those in `keep`. */
export const quietAll = (real: object, ...keep: string[]) =>
  Object.fromEntries(Object.entries(real).map(([k, v]) => [k, typeof v === "function" && !keep.includes(k) ? vi.fn() : v]));
