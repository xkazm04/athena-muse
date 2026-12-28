// Under a page: the two buttons beside the box, her answer, what waits for a yes, and what an entry changes elsewhere.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { PageView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { useStageHooks } from "../shell/state";
import { Say, type SayProps } from "./Say";

const view: PageView = { space_id: "sp_1", state: "in_use", own: { rev: 1, language: "en", kinds: [], values: [], figures: [], lists: [] }, figures: [], lists: [], passed: [] };
const onView = vi.fn();
const Box = () => <>{useStageHooks((s) => s.beside)}</>;
const draw = (more: Partial<SayProps> = {}) => (
  <>
    <Say space="sp_1" view={view} onView={onView} {...more} />
    <Box />
  </>
);

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  onView.mockClear();
});
afterEach(() => (cleanup(), vi.restoreAllMocks()));

describe("asking first or changing directly", () => {
  it("is two buttons at the box, one of them pressed, and is kept for this page", async () => {
    const asks = { ...view, change_mode: "ask" as const };
    vi.spyOn(api, "changePageMode").mockResolvedValue(asks);
    const { rerender } = render(draw());
    expect(screen.getByRole("button", { name: "Change it directly" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Ask me first" })));
    expect(api.changePageMode).toHaveBeenCalledWith("sp_1", "ask");
    expect(onView).toHaveBeenLastCalledWith(asks);
    rerender(draw({ view: asks }));
    expect(screen.getByRole("button", { name: "Ask me first" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Nothing changes until you take it/)).toBeTruthy();
  });
});
