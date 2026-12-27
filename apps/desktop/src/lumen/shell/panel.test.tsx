import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Panel } from "./Panel";
import { focusPanel, resetShell, unfocus } from "./state";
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

describe("a panel's name", () => {
  /** Widths as a narrow panel lays them out: the name's box `box` px wide, its words `words` px. */
  function widths(words: number, box: number) {
    const was = {
      scroll: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth"),
      client: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth"),
    };
    const of = (n: number) =>
      function (this: HTMLElement) {
        return this.classList.contains("lm-pt") ? n : 0;
      };
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: of(words) });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: of(box) });
    return () => {
      if (was.scroll) Object.defineProperty(HTMLElement.prototype, "scrollWidth", was.scroll);
      if (was.client) Object.defineProperty(HTMLElement.prototype, "clientWidth", was.client);
    };
  }
  const named = (title: string): PanelDef => ({ ...def("ready"), title });

  it("cut short by a narrow panel, keeps its whole as the tooltip (a project's memory page at 1280 x 720)", () => {
    const restore = widths(300, 120);
    try {
      render(<Panel def={named("Core's facts reach this project")} />);
      expect(document.querySelector(".lm-pt")?.getAttribute("title")).toBe("Core's facts reach this project");
    } finally {
      restore();
    }
  });

  it("read whole, has no tooltip of its own", () => {
    const restore = widths(80, 120);
    try {
      render(<Panel def={named("Apps")} />);
      expect(document.querySelector(".lm-pt")?.hasAttribute("title")).toBe(false);
    } finally {
      restore();
    }
  });
});

describe("a panel's second name", () => {
  it("steps aside where it is cut, all of them measured in one go, and the head keeps it", () => {
    let look: (entries: { target: Element }[]) => void = () => {};
    const heads: Element[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(fn: typeof look) {
          this.fit = fn;
        }
        fit: typeof look;
        observe(el: Element) {
          if (!el.classList.contains("lm-ph")) return;
          heads.push(el);
          look = this.fit;
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const did: string[] = [];
    const wide = Object.getOwnPropertyDescriptor(Element.prototype, "scrollWidth")!;
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
      configurable: true,
      get(this: HTMLElement) {
        if (this.className !== "lm-ps") return 0;
        did.push(`${this.textContent} ${this.hidden ? "hidden" : "shown"}`);
        return this.textContent === "long" ? 300 : 0;
      },
    });
    try {
      render(
        <>
          <Panel def={{ ...def("ready"), id: "one", sub: "long" }} />
          <Panel def={{ ...def("ready"), id: "two", sub: "short" }} />
        </>,
      );
      look(heads.map((target) => ({ target })));
      expect(screen.getByText("long").hidden).toBe(true);
      expect(heads[0]!.getAttribute("title")).toBe("long");
      expect(screen.getByText("short").hidden).toBe(false);
      expect(heads[1]!.hasAttribute("title")).toBe(false);
      // a second look shows it before it measures: it may fit by now
      did.length = 0;
      look(heads.map((target) => ({ target })));
      expect(did).toEqual(["long shown", "short shown"]);
    } finally {
      delete (HTMLElement.prototype as { scrollWidth?: unknown }).scrollWidth;
      Object.defineProperty(Element.prototype, "scrollWidth", wide);
      vi.unstubAllGlobals();
    }
  });
});

describe("a panel behind the open one", () => {
  it("is inert, and the open one is not", () => {
    render(
      <>
        <Panel def={{ id: "one", title: "One", state: "ready" }} />
        <Panel def={{ id: "two", title: "Two", state: "ready" }} />
      </>,
    );
    const panel = (name: string) => screen.getByRole("region", { name });
    expect(panel("Two").hasAttribute("inert")).toBe(false);
    act(() => focusPanel("one"));
    expect(panel("One").hasAttribute("inert")).toBe(false);
    expect(panel("Two").hasAttribute("inert")).toBe(true);
    act(() => unfocus());
    expect(panel("Two").hasAttribute("inert")).toBe(false);
  });
});
