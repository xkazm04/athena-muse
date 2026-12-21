import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Inspector } from "./Inspector";

let written: string[] = [];

beforeEach(() => {
  written = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(async (t: string) => void written.push(t)) },
  });
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function app(): { button: HTMLElement; field: HTMLInputElement } {
  const root = document.createElement("div");
  root.innerHTML = `
    <main data-loc="apps/desktop/src/main/stage/Stage.tsx:40:5">
      <div data-loc="apps/desktop/src/ui/CardView.tsx:12:3">
        <button data-loc="apps/desktop/src/ui/CardView.tsx:30:9">Sign</button>
      </div>
      <input data-loc="apps/desktop/src/main/stage/Stage.tsx:52:7" />
    </main>`;
  document.body.appendChild(root);
  return { button: root.querySelector("button")!, field: root.querySelector("input")! };
}

// Keys reach the page at the focused element, the body when nothing is focused.
function arm(target: Element = document.body) {
  fireEvent.keyDown(target, { key: ";" });
  fireEvent.keyDown(target, { key: "i" });
}

describe("the inspector", () => {
  it("is out of the way until ; then i arms it, and Esc leaves", () => {
    app();
    render(<Inspector />);
    expect(screen.queryByRole("status", { name: "Inspector" })).toBeNull();
    arm();
    expect(screen.getByRole("status", { name: "Inspector" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("status", { name: "Inspector" })).toBeNull();
  });

  it("does not arm on an i alone, or while the person types", () => {
    const { field } = app();
    render(<Inspector />);
    fireEvent.keyDown(document.body, { key: "i" });
    expect(screen.queryByRole("status", { name: "Inspector" })).toBeNull();
    arm(field);
    expect(screen.queryByRole("status", { name: "Inspector" })).toBeNull();
  });

  it("keeps the chord's i from the app's own keys", () => {
    app();
    const appKeys = vi.fn();
    window.addEventListener("keydown", appKeys);
    render(<Inspector />);
    arm();
    window.removeEventListener("keydown", appKeys);
    expect(appKeys.mock.calls.map(([e]) => (e as KeyboardEvent).key)).toEqual([";"]);
  });

  it("copies the file that used the element on a right-click, and lists the chain", async () => {
    const { button } = app();
    render(<Inspector />);
    arm();
    fireEvent.mouseMove(button);
    expect(screen.getAllByText("apps/desktop/src/main/stage/Stage.tsx:40").length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.contextMenu(button);
    });
    expect(written).toEqual(["apps/desktop/src/main/stage/Stage.tsx:40"]);
    expect(screen.getByText("Copied apps/desktop/src/main/stage/Stage.tsx:40")).toBeTruthy();
  });

  it("copies the element itself with Alt, and names it with Shift", async () => {
    const { button } = app();
    render(<Inspector />);
    arm();
    await act(async () => {
      fireEvent.contextMenu(button, { altKey: true });
    });
    await act(async () => {
      fireEvent.contextMenu(button, { shiftKey: true });
    });
    expect(written).toEqual([
      "apps/desktop/src/ui/CardView.tsx:30",
      'apps/desktop/src/main/stage/Stage.tsx:40 <button> "Sign"',
    ]);
  });

  it("copies a row of the panel when it is clicked", async () => {
    const { button } = app();
    render(<Inspector />);
    arm();
    fireEvent.mouseMove(button);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "apps/desktop/src/ui/CardView.tsx:12" }));
    });
    expect(written).toEqual(["apps/desktop/src/ui/CardView.tsx:12"]);
  });

  it("leaves a right-click alone when disarmed", () => {
    const { button } = app();
    render(<Inspector />);
    const menu = fireEvent.contextMenu(button);
    expect(menu).toBe(true); // not prevented: the app's own menu still opens
    expect(written).toEqual([]);
  });

  it("says how to start inspect mode when nothing carries its source", () => {
    render(<Inspector />);
    arm();
    expect(screen.getByText(/No element carries its source/)).toBeTruthy();
  });
});
