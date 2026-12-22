import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Preview } from "./Preview";

vi.mock("../theme/Backdrop", () => ({ Backdrop: () => null }));

afterEach(cleanup);

// The chores, the stage, the report and the routines left this page with the older shell's views (ADR 0099):
// Lumen's places draw them, and their own tests hold their states.
describe("preview", () => {
  it("draws the palette, the seal, her window and the primitives, with no daemon", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<Preview />);
    for (const name of ["Palette", "Seal", "Her window (400 by 620)", "Backdrop", "Primitives"])
      expect(screen.getByRole("heading", { name })).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
