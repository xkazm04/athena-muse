// Closing the window while something runs: asked once, with what runs; the choice is kept and can be taken back.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { StandingView } from "../../lib/contract";
import { useClosing } from "./leaving";
import { ClosingAsk, ClosingLine } from "./Closing";

const invoke = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("../../lib/api");
vi.mock("../../lib/windows", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const runs = (active: number, night: number) => vi.mocked(api.standing).mockResolvedValue({ active, night } as StandingView);
const close = () => act(async () => void window.dispatchEvent(new Event("athena:closing")));
const answers = () => invoke.mock.calls.map((c) => (c as unknown as [string, { answer: string }])[1].answer);
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

describe("closing the window", () => {
  beforeEach(() => {
    localStorage.clear();
    invoke.mockClear();
    useClosing.setState({ choice: null, asks: null });
    render(<ClosingAsk />);
  });
  afterEach(cleanup);

  it("says what still runs and that it goes on, once", async () => {
    runs(2, 1);
    await close();
    const box = screen.getByRole("alertdialog", { name: "Athena goes on without the window" });
    expect(box.textContent).toContain("2 schedules and the work in 1 project");
    expect(answers()).toEqual(["heard"]);
    await press("Close, she goes on");
    expect(answers()).toEqual(["heard", "away"]);
    await close();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(answers()).toEqual(["heard", "away", "away"]);
  });

  it("asks, too, where she only renews herself or keeps a project in step with another computer", async () => {
    vi.mocked(api.standing).mockResolvedValue({ active: 0, night: 0, renews: true, both: 2 } as StandingView);
    await close();
    const box = screen.getByRole("alertdialog");
    expect(box.textContent).toContain("keeping 2 projects in step with your other computers and looking for newer versions of herself");
    expect(answers()).toEqual(["heard"]);
  });

  it("stops her when that is chosen, says so, and asks again when told to", async () => {
    runs(1, 0);
    await close();
    await press("Close and stop her");
    expect(answers().at(-1)).toBe("quit");
    render(<ClosingLine />);
    expect(screen.getByText(/Closing the window stops Athena/)).toBeTruthy();
    await press("Ask me again");
    await close();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("stays open on Escape, keeping no choice", async () => {
    runs(1, 0);
    await close();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(answers()).toEqual(["heard"]);
    expect(useClosing.getState().choice).toBeNull();
  });

  it("closes and ends nothing when it is asked twice, or when what runs cannot be read", async () => {
    runs(1, 0);
    await close();
    await close();
    expect(answers()).toEqual(["heard", "away"]);
    vi.mocked(api.standing).mockRejectedValue(new Error("busy"));
    await close();
    expect(answers()).toEqual(["heard", "away", "heard", "away"]);
    expect(useClosing.getState().choice).toBeNull();
  });
});
