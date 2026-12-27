// What she is doing: one word out of all that goes on in the window, and none that only flickers.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as daemon from "../../lib/daemon";
import { resetMain, useMain } from "../../main/store";
import { engine } from "../../testing/made";
import { tidy } from "../../testing/tidy";
import { resetTurn, useComing, useTurn } from "../shell/turn";
import { resetVoice, useVoice } from "../shell/words";
import { resetHold, useHear } from "../voice/hold";
import { resetReading, useReading } from "../voice/readout";
import { type Doing, doingOf, useDoing } from "./doing";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real(), "getLink", "onLink"));

const NOTHING = { hears: false, speaks: false, works: false, lost: false };

describe("what she is doing", () => {
  it("is first what is going on with the person, then what stops her, then what she says and does", () => {
    expect(doingOf(NOTHING)).toBe("resting");
    expect(doingOf({ ...NOTHING, works: true })).toBe("working");
    expect(doingOf({ ...NOTHING, works: true, speaks: true })).toBe("speaking");
    expect(doingOf({ ...NOTHING, works: true, speaks: true, lost: true })).toBe("stuck");
    expect(doingOf({ hears: true, works: true, speaks: true, lost: true })).toBe("listening");
  });
});

describe("in the window", () => {
  let changed: () => void;
  let doing: { current: Doing };
  const now = () => doing.current;
  const after = (ms: number) => act(async () => vi.advanceTimersByTime(ms));

  beforeEach(() => {
    vi.useFakeTimers();
    resetMain();
    resetTurn();
    useComing.setState({ turns: {} });
    resetVoice();
    resetHold();
    resetReading();
    vi.mocked(daemon.getLink).mockReturnValue(null);
    vi.mocked(daemon.onLink).mockImplementation((tell) => {
      changed = tell;
      return () => undefined;
    });
    doing = renderHook(() => useDoing()).result;
  });

  tidy();

  it("listens as soon as somebody holds to talk, and until their words are written down", async () => {
    for (const phase of ["opening", "listening", "hearing"] as const) {
      act(() => useHear.setState({ phase }));
      expect(now(), phase).toBe("listening");
    }
    act(() => useHear.setState({ phase: "refused" }));
    await after(300);
    expect(now()).toBe("resting");
  });

  it("works when a turn runs here or in another project, and is not seen to when it is over at once", async () => {
    act(() => useTurn.setState({ running: true }));
    await after(100);
    act(() => useTurn.setState({ running: false }));
    await after(1000);
    expect(now()).toBe("resting");
    act(() => useComing.setState({ turns: { spc_other: { turnId: "t1", stopping: false } } }));
    expect(now()).toBe("resting");
    await after(200);
    expect(now()).toBe("working");
  });

  it("speaks when words of hers come or are read out, not while they are still on their way", async () => {
    act(() => useVoice.setState({ speaking: true, full: "" }));
    await after(200);
    expect(now()).toBe("working");
    act(() => useVoice.setState({ full: "Three things" }));
    expect(now()).toBe("speaking");
    act(() => useVoice.setState({ speaking: false }));
    act(() => useReading.setState({ phase: "reading" }));
    await after(300);
    expect(now()).toBe("speaking");
  });

  it("is stuck when her engine cannot run, or when her background service is away", async () => {
    act(() => useMain.setState({ engine: { ...engine, blocked: "No engine is signed in." } }));
    expect(now()).toBe("stuck");
    act(() => useMain.setState({ engine }));
    await after(300);
    expect(now()).toBe("resting");
    vi.mocked(daemon.getLink).mockReturnValue({ since: 1, problem: { kind: "stopped" } as never });
    act(() => changed());
    expect(now()).toBe("stuck");
  });
});
