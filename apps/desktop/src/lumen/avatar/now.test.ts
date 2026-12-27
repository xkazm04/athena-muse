// The person's choices as whoever shows them reads them: another object only when one of them is another one, and
// another light when their clock comes to it, for a page that nobody else draws again too.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetMain, useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import { settings } from "../meeting/testing/daemon";
import { useLightBy, useLocalPrefs } from "../prefs";
import { useKept } from "./now";

vi.mock("../../lib/api");

const byClock = () => ({ ...settings(), look: { ...settings().look, light_by: "clock" as const } });

beforeEach(() => {
  localStorage.clear();
  resetMain();
  useLocalPrefs.getState().reread();
});
tidy();

describe("the choices that are kept", () => {
  it("are the same object when the settings come back as they were", () => {
    useMain.setState({ settings: settings() });
    let drawn = 0;
    const { result } = renderHook(() => (drawn++, useKept()));
    const first = result.current;
    act(() => useMain.setState({ settings: settings() }));
    expect(result.current).toBe(first);
    expect(drawn).toBe(1);
    act(() => useLocalPrefs.setState({ session: { form: "ink" } }));
    expect(result.current).toMatchObject({ ...first, form: "ink" });
  });

  it("are in the next light once the clock comes to it", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 27, 16, 59, 50) });
    useMain.setState({ settings: byClock() });
    renderHook(() => useLightBy("clock"));
    const { result } = renderHook(() => useKept());
    expect(result.current.palette).toBe("pearl");
    await act(() => vi.advanceTimersByTimeAsync(12_000));
    expect(result.current.palette).toBe("dune");
  });
});
