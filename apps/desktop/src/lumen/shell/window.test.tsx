// The window's own frame (ADR 0129): there only where the system draws none, three controls that do what the system's
// did, and a strip that moves the window but never takes a hand that uses something on it.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as shell from "../../lib/windows";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { takeFrame, useFrame } from "./window";
import { WindowControls } from "./WindowControls";

vi.mock("../../lib/windows", async (real) => ({ ...(await real<typeof shell>()), ownFrame: vi.fn(), startDrag: vi.fn() }));

let maximized = false;
let sized: () => void = () => undefined;
const off = vi.fn();
const frame = {
  minimize: vi.fn(async () => undefined),
  toggle: vi.fn(async () => {
    maximized = !maximized;
    sized();
  }),
  close: vi.fn(async () => undefined),
  maximized: async () => maximized,
  sized: async (fn: () => void) => {
    sized = fn;
    return off;
  },
};

const Page = () => (
  <>
    <header data-strip="">
      <span>ground</span>
      <button type="button">
        <i>chip</i>
      </button>
    </header>
    <p>page</p>
    <WindowControls />
  </>
);

let give = () => {};
async function open(own: shell.WindowFrame | null) {
  vi.mocked(shell.ownFrame).mockResolvedValue(own);
  render(<Page />);
  await act(async () => void (give = takeFrame()));
}
const room = () => document.documentElement.style.getPropertyValue("--lm-win");

beforeEach(() => {
  maximized = false;
  setLocale("en");
  vi.clearAllMocks();
  vi.mocked(shell.startDrag).mockResolvedValue(undefined);
});
afterEach(() => give());
tidy();

describe("the window's own frame", () => {
  it("is not there where the system draws one", async () => {
    await open(null);
    expect(screen.queryByRole("group", { name: "The window" })).toBeNull();
    fireEvent.mouseDown(screen.getByText("ground"), { detail: 1 });
    expect(shell.startDrag).not.toHaveBeenCalled();
    expect(room()).toBe("");
  });

  it("minimises, fills the screen and comes back, and closes", async () => {
    await open(frame);
    expect(room()).toBe("132px");
    fireEvent.click(screen.getByRole("button", { name: "Minimise" }));
    expect(frame.minimize).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Fill the screen" })));
    expect(useFrame.getState().maximized).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Back to its size" })));
    expect(screen.getByRole("button", { name: "Fill the screen" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(frame.close).toHaveBeenCalledTimes(1);
  });

  it("moves with the ground of its strip, and fills the screen on a double click there", async () => {
    await open(frame);
    fireEvent.mouseDown(screen.getByText("ground"), { detail: 1 });
    expect(shell.startDrag).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(screen.getByText("ground"), { detail: 2 });
    expect(frame.toggle).toHaveBeenCalledTimes(1);
    // what is used there, another button of the mouse, and the page under it move nothing
    fireEvent.mouseDown(screen.getByText("chip"), { detail: 1 });
    fireEvent.mouseDown(screen.getByText("ground"), { detail: 1, button: 2 });
    fireEvent.mouseDown(screen.getByText("page"), { detail: 1 });
    expect(shell.startDrag).toHaveBeenCalledTimes(1);
  });

  it("gives the frame back", async () => {
    await open(frame);
    act(() => give());
    expect(off).toHaveBeenCalledTimes(1);
    expect(room()).toBe("");
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });
});
