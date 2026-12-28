// The checks in the window: told to the service twice, in order, and the person hears what was not tried. What they find is
// tried in a real browser (tests/pages/checks.test.mjs).
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../../lib/api";
import type { PageView } from "../../../../lib/contract";
import { en } from "../../../locale/en";
import { Checking, untried, type CheckingProps } from "./Checking";
import * as looks from "./look";
import * as uses from "./use";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const props = (more: Partial<CheckingProps> = {}): CheckingProps => ({ space: "sp_1", n: 3, language: "en", show: { look: "dark" }, onLooked: vi.fn(), onUsed: vi.fn(), onFailed: vi.fn(), ...more });

describe("the checks of a page", () => {
  it("tell the service when it was looked at and again when it was used, and the person what was not tried", async () => {
    vi.spyOn(looks, "look").mockResolvedValue({ found: [{ check: "cut", ok: "yes" }], seconds: 2 });
    vi.spyOn(uses, "tryOut").mockResolvedValue({ found: [{ check: "second", ok: "yes" }, { check: "later", ok: "not_tried" }, { check: "dragging", ok: "not_tried" }], seconds: 45 });
    const told = vi.spyOn(api, "pageChecked").mockResolvedValue({} as PageView), p = props();
    render(<Checking {...p} />);
    await waitFor(() => expect(p.onUsed).toHaveBeenCalled());
    expect(told.mock.calls.map(([, n, body]) => [n, Object.keys(body)])).toEqual([[3, ["found", "seconds"]], [3, ["used", "seconds"]]]);
    expect(p.onLooked).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toMatch(/Not tried: .*in a month and in a year.*and.*dragging/);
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
    const names = [...Object.keys(looks.LOOKS), ...Object.keys(uses.USES), "views"];
    for (const n of names) expect(en, n).toHaveProperty([`frame.checks.${n}`]);
    expect(untried(names.map((check) => ({ check, ok: "not_tried" as const })))).toHaveLength(names.length);
  });
});
