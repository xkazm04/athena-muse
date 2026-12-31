// The shortcut of her small window in Settings (ADR 0225): what is pressed becomes the shell's words for it, another
// program's hold on it is said with one that is free, and what could not be had says why.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as windows from "../../lib/windows";
import { chooseShortcut, keysLabel, pressedKeys, readShortcut, ShortcutPanel, useShortcut } from "./shortcut";

vi.mock("../../lib/windows");

const USUAL = "Ctrl+Shift+Space";
const now = (over: Partial<windows.SmallShortcut> = {}): windows.SmallShortcut => ({ keys: USUAL, usual: USUAL, taken: false, free: null, ...over });
const keys = () => [...document.querySelectorAll(".lm-set-keys kbd")].map((k) => k.textContent);
const press = (name: RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

async function open(at: windows.SmallShortcut) {
  vi.mocked(windows.smallShortcut).mockResolvedValue(at);
  await act(readShortcut);
  render(<ShortcutPanel />);
}

beforeEach(() => {
  vi.mocked(windows.chooseSmallShortcut).mockImplementation(async (keys) => now({ keys }));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  useShortcut.setState({ now: null });
});

it("reads the keys that are down as the shell names them", () => {
  const e = { code: "KeyK", ctrlKey: true, altKey: true, shiftKey: false, metaKey: false };
  expect(pressedKeys(e)).toEqual({ keys: "Ctrl+Alt+KeyK", whole: true });
  expect(pressedKeys({ ...e, code: "AltLeft" })).toEqual({ keys: "Ctrl+Alt", whole: false });
  expect(keysLabel("Ctrl+Alt+KeyK")).toBe("\u2066Ctrl + Alt + K\u2069");
});

it("shows the keys and takes new ones by pressing them", async () => {
  await open(now());
  expect(keys()).toEqual(["Ctrl", "Shift", "Space"]);
  await press(/Change it/);
  const box = screen.getByRole("button", { name: "Press the new keys" });
  await act(async () => void fireEvent.keyDown(box, { code: "ControlLeft", ctrlKey: true }));
  expect(keys()).toEqual(["Ctrl"]);
  expect(windows.chooseSmallShortcut).not.toHaveBeenCalled();
  await act(async () => void fireEvent.keyDown(box, { code: "KeyJ", ctrlKey: true, altKey: true }));
  expect(windows.chooseSmallShortcut).toHaveBeenCalledWith("Ctrl+Alt+KeyJ");
  expect(keys()).toEqual(["Ctrl", "Alt", "J"]);
});

it("says when another program has it, and offers one that is free", async () => {
  await open(now({ taken: true, free: "Ctrl+Alt+Space" }));
  expect(screen.getByText("Take one that is free, or press keys of your own.")).toBeTruthy();
  await press(/^Use .*Ctrl \+ Alt \+ Space/);
  expect(windows.chooseSmallShortcut).toHaveBeenCalledWith("Ctrl+Alt+Space");
  expect(screen.getByText("Press it in any program, and she is there.")).toBeTruthy();
});

it("says why another one could not be had, and the one before stays", async () => {
  await open(now());
  vi.mocked(windows.chooseSmallShortcut).mockRejectedValue("taken");
  expect(await chooseShortcut("Ctrl+Alt+KeyA")).toMatch(/already uses .*Ctrl \+ Alt \+ A/);
  vi.mocked(windows.chooseSmallShortcut).mockRejectedValue("unfit");
  expect(await chooseShortcut("KeyA")).toBe("A shortcut needs Ctrl or Alt with it, so that no other program loses a key.");
  expect(keys()).toEqual(["Ctrl", "Shift", "Space"]);
});

it("can do without one, and opens the window from here all the same", async () => {
  await open(now());
  await press(/Without a shortcut/);
  expect(windows.chooseSmallShortcut).toHaveBeenCalledWith(null);
  expect(keys()).toEqual([]);
  await press(/Open it now/);
  expect(windows.toggleAthena).toHaveBeenCalled();
});
