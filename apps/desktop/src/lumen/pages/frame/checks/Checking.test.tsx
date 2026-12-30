// The checks in the window: told to the service in order. What they find is
// tried in a real browser (tests/pages/checks.test.mjs).
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../../lib/api";
import type { PageRun, PageView } from "../../../../lib/contract";
import { en } from "../../../locale/en";
import { Checking, untried, type CheckingProps } from "./Checking";
import * as looks from "./look";
import * as uses from "./use";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const props = (more: Partial<CheckingProps> = {}): CheckingProps => ({ space: "sp_1", n: 3, language: "en", show: { look: "dark" }, onView: vi.fn(), onFailed: vi.fn(), ...more });
const goes = (run?: Partial<PageRun>) => ({ run: { id: "r", step: "trying", n: 3, ...run } }) as PageView;

describe("the checks of a page", () => {
  it("tell the service whether it opens, what is to be seen, and what happened when it was used", async () => {
    vi.spyOn(looks, "opens").mockResolvedValue({ found: [{ check: "errors", ok: "yes" }], seconds: 1 });
    vi.spyOn(looks, "look").mockResolvedValue({ found: [{ check: "cut", ok: "yes" }], seconds: 2 });
    vi.spyOn(uses, "tryOut").mockResolvedValue({ found: [{ check: "second", ok: "yes" }], seconds: 45 });
    const told = vi.spyOn(api, "pageChecked").mockResolvedValue(goes()), p = props({ first: true });
    render(<Checking {...p} />);
    await waitFor(() => expect(p.onView).toHaveBeenCalledTimes(3));
    expect(told.mock.calls.map(([, n, body]) => [n, Object.keys(body)])).toEqual([[3, ["first", "seconds"]], [3, ["found", "seconds"]], [3, ["used", "seconds"]]]);
  });
  it("go no further with a page that does not open, and try one again that nobody could tell of", async () => {
    vi.useFakeTimers();
    vi.spyOn(looks, "opens").mockResolvedValue({ found: [], seconds: 1 });
    const look = vi.spyOn(looks, "look"), told = vi.spyOn(api, "pageChecked").mockResolvedValueOnce(goes({ first: true })).mockResolvedValueOnce(goes({ step: "mending" }));
    render(<Checking {...props({ first: true })} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
    expect(told).toHaveBeenCalledTimes(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
    expect([told.mock.calls.length, look.mock.calls.length]).toEqual([2, 0]);
    vi.useRealTimers();
  });
  it("do not use a page again of which the service has heard enough", async () => {
    vi.spyOn(looks, "look").mockResolvedValue({ found: [{ check: "pale", ok: "yes" }], seconds: 2 });
    const use = vi.spyOn(uses, "tryOut"), p = props();
    vi.spyOn(api, "pageChecked").mockResolvedValue(goes({ step: "done" }));
    render(<Checking {...p} />);
    await waitFor(() => expect(p.onView).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(use).not.toHaveBeenCalled();
  });
  it("say nothing of a page that was tried while nobody could see the window", async () => {
    let hidden = false;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    vi.spyOn(looks, "look").mockResolvedValue({ found: [], seconds: 1 });
    const flick = (to: boolean) => ((hidden = to), document.dispatchEvent(new Event("visibilitychange")));
    vi.spyOn(uses, "tryOut").mockImplementationOnce(async () => (flick(true), flick(false), { found: [{ check: "walk", ok: "not_tried" }], seconds: 9 })).mockResolvedValue({ found: [{ check: "walk", ok: "yes" }], seconds: 1 });
    const told = vi.spyOn(api, "pageChecked").mockResolvedValue(goes());
    render(<Checking {...props()} />);
    await waitFor(() => expect(told).toHaveBeenCalledTimes(2));
    expect(told.mock.calls[1]![2].used).toEqual([{ check: "walk", ok: "yes" }]);
  });
  it("stop when the page is left, and say nothing more", async () => {
    let done!: (v: { found: []; seconds: number }) => void;
    vi.spyOn(looks, "look").mockReturnValue(new Promise((r) => (done = r)));
    const told = vi.spyOn(api, "pageChecked"), p = props();
    const view = render(<Checking {...p} />);
    view.unmount();
    await act(async () => done({ found: [], seconds: 1 }));
    expect([told.mock.calls.length, vi.mocked(p.onFailed).mock.calls.length]).toEqual([0, 0]);
  });
  it("have a word for the person for each of them", () => {
    const names = [...Object.keys(looks.LOOKS), ...Object.keys(uses.USES), "views", "places"];
    for (const n of names) expect(en, n).toHaveProperty([`frame.checks.${n}`]);
    expect(untried(names.map((check) => ({ check, ok: "not_tried" as const })))).toHaveLength(names.length);
  });
});
