// The book while she writes: only the page being written follows her words.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetHer, useHer } from "../athena/store";
import type { Turn } from "../lib/contract";
import * as pages from "./pages";
import { Spread } from "./Spread";

vi.mock("../lib/api");
vi.mock("./pages", async (real) => {
  const was = await real<typeof import("./pages")>();
  return { ...was, exchangePage: vi.fn(was.exchangePage) };
});

beforeEach(() => resetHer());
afterEach(() => cleanup());

it("makes no kept page again for a word on the new one", () => {
  const turns = [1, 2, 3].map((n) => ({ id: `t${n}`, role: "person", text: `Question ${n}`, at: "2026-12-01T10:00:00Z", state: "final" })) as unknown as Turn[];
  act(() => useHer.setState({ status: "ready", turns, streaming: true, sent: "And now?", live: { parts: [], done: false, started: 1 } }));
  render(<Spread layout="folded" />);
  const made = vi.mocked(pages.exchangePage).mock.calls.length;
  for (const text of ["It ", "It goes ", "It goes well."])
    act(() => useHer.setState({ live: { parts: [{ kind: "text", text, marks: [] }], done: false, started: 1 } }));
  expect(screen.getByText("It goes well.")).toBeTruthy();
  expect(vi.mocked(pages.exchangePage).mock.calls.length).toBe(made);
});
