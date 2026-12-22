import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Panel } from "./Panel";
import { resetShell } from "./state";
import type { PanelDef, PanelState } from "./types";

/** A body with a state of its own: what the person typed or what was found lives in it. */
function Counter() {
  const [n, setN] = useState(0);
  return (
    <button type="button" onClick={() => setN(n + 1)}>
      {`pressed ${n}`}
    </button>
  );
}

const body = <Counter />;
const def = (state: PanelState): PanelDef => ({ id: "apps", title: "Apps", state, body, empty: "No apps yet.", partial: "One could not be read." });

afterEach(() => {
  cleanup();
  resetShell();
});

describe("a panel's body across its states", () => {
  it("keeps its own state from empty to ready to partial and back, with the empty words before it", async () => {
    const view = render(<Panel def={def("empty")} />);
    expect(screen.getByText("No apps yet.")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "pressed 0" })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "pressed 1" })));
    for (const state of ["ready", "partial", "empty", "ready"] as const) {
      view.rerender(<Panel def={def(state)} />);
      expect(screen.getByRole("button", { name: "pressed 2" })).toBeTruthy();
      expect(!!screen.queryByText("No apps yet.")).toBe(state === "empty");
      expect(!!screen.queryByText("One could not be read.")).toBe(state === "partial");
    }
  });
});
