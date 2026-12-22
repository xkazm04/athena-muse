import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Preview } from "./Preview";

vi.mock("../theme/Backdrop", () => ({ Backdrop: () => null }));

afterEach(cleanup);

// The chores, the stage, the report and the routines left this page with the older shell's views (ADR 0099):
// Lumen's places draw them, and their own tests hold their states.
describe("preview", () => {
  it("draws a twin's paste panel and its web channels, with no daemon", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<Preview />);
    const twins = screen.getByRole("heading", { name: /^Twins on web channels/ }).closest("section")!;
    expect(twins.querySelector('[data-role="paste"]')).toBeTruthy();
    expect(twins.querySelectorAll('[data-role="web-channel"]').length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
