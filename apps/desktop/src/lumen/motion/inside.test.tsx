import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tidy } from "../../testing/tidy";
import { Panel, PanelGrid } from "../shell/Panel";
import { focusPanel, resetShell, unfocus } from "../shell/state";
import type { PanelDef, PanelState } from "../shell/types";
import { CardLeaves, useWay } from "./CardLeaves";
import { land } from "./move";
import { moves, plays, playsOf, written } from "./testing/plays";

vi.mock("motion/mini", () => import("./testing/plays"));

tidy();
moves();

const LEFT = "[data-left]";

const def = (id: string, over: Partial<PanelDef> = {}): PanelDef => ({
  id,
  title: id,
  state: "ready" as PanelState,
  body: (
    <label>
      <input type="radio" name="kind" defaultChecked /> {id} <video />
    </label>
  ),
  ...over,
});

/** Where things stand: a grid of panels 200 px wide side by side, and an open one over all of it. */
function places() {
  const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const at = [...(this.parentElement?.querySelectorAll(":scope > .lm-panel:not([data-left])") ?? [])].indexOf(this);
    return this.hasAttribute("data-focus") ? new DOMRect(0, 0, 800, 400) : new DOMRect(Math.max(0, at) * 200, 0, 200, 100);
  });
  return () => spy.mockRestore();
}
let restore = () => {};

async function grid(panels: PanelDef[]) {
  restore = places();
  const view = render(<PanelGrid panels={panels} label="all" />);
  await written();
  for (const p of [...plays]) await p.end();
  plays.length = 0;
  return view;
}

afterEach(() => {
  restore();
  resetShell();
});

describe("a panel on a page that stays", () => {
  it("takes the stage out of its own place and goes back into it, as a copy nobody can use", async () => {
    await grid([def("a"), def("b"), def("c")]);
    await act(async () => focusPanel("b"));
    expect(plays).toHaveLength(1);
    // 200 px of its 800 were there before: the rest opens out of them
    expect(plays[0]!.props.clipPath![0]).toMatch(/^inset\(0\.0px 400\.0px 300\.0px 200\.0px/);
    await plays[0]!.end();
    plays.length = 0;

    await act(async () => unfocus());
    const copy = document.querySelector<HTMLElement>(LEFT)!;
    expect(copy.inert).toBe(true);
    expect(copy.getAttribute("aria-hidden")).toBe("true");
    // the real one keeps its choice, and nothing runs twice
    expect(copy.querySelector("input")!.name).toBe("");
    expect(copy.querySelector("video")).toBeNull();
    const [away] = playsOf(LEFT);
    expect(away!.props.clipPath![1]).toMatch(/^inset\(0\.0px 400\.0px 300\.0px 200\.0px/);
    await away!.end();
    expect(document.querySelector(LEFT)).toBeNull();
  });

  it("comes in with its page when the page's address opens it, and not over the page that goes", async () => {
    restore = places();
    render(<PanelGrid panels={[def("a"), def("b")]} label="all" />);
    await written();
    // what the library would have written: nothing of it is seen yet
    const b = document.querySelector<HTMLElement>("[data-lm-panel=b]")!;
    b.style.opacity = "0";
    await act(async () => focusPanel("b"));
    expect(playsOf("[data-lm-panel=b]").map((p) => Object.keys(p.props))).toEqual([["opacity", "translate"]]);
    // one that is seen already grows out of its place
    b.style.opacity = "0.6";
    await act(async () => unfocus());
    await act(async () => focusPanel("b"));
    expect(playsOf("[data-lm-panel=b]:not([data-left])").map((p) => Object.keys(p.props))).toEqual([["clipPath"]]);
  });

  it("keeps its place on the grid while it is open", async () => {
    await grid([def("a", { span: 3 }), def("b", { span: 6 })]);
    await act(async () => focusPanel("b"));
    const hole = document.querySelector<HTMLElement>(".lm-hole")!;
    expect(hole.style.getPropertyValue("--lm-span")).toBe("6");
    await act(async () => unfocus());
    expect(document.querySelector(".lm-hole")).toBeNull();
  });

  it("gives way to its neighbour on the side it lies on", async () => {
    await grid([def("a"), def("b")]);
    await act(async () => focusPanel("a"));
    plays.length = 0;
    await act(async () => focusPanel("b"));
    expect(playsOf(LEFT)[0]!.props.translate).toEqual(["0px 0px", "-20px 0px"]);
    expect(playsOf("[data-lm-panel=b] > .lm-ph")[0]!.props.translate).toEqual(["28px 0px", "0px 0px"]);
    plays.length = 0;
    await act(async () => focusPanel("a"));
    expect(playsOf(LEFT).at(-1)!.props.translate).toEqual(["0px 0px", "20px 0px"]);
  });

  it("leaves no copy behind when it is shut and opened faster than it moves", async () => {
    await grid([def("a"), def("b")]);
    for (let i = 0; i < 3; i++) {
      await act(async () => focusPanel("a"));
      await act(async () => unfocus());
    }
    for (const p of playsOf(LEFT)) await p.end();
    expect(document.querySelectorAll(LEFT)).toHaveLength(0);
  });

  it("puts no copy there when the page changes in the same moment", async () => {
    await grid([def("a"), def("b")]);
    await act(async () => focusPanel("a"));
    act(() => unfocus());
    land(document.body);
    await written();
    expect(document.querySelector(LEFT)).toBeNull();
  });

  it("brings up what it waited for, and does not move itself", async () => {
    restore = places();
    const view = render(<Panel def={def("a", { state: "loading" })} />);
    await written();
    await plays[0]!.end();
    plays.length = 0;
    await act(async () => view.rerender(<Panel def={def("a")} />));
    expect(playsOf(".lm-panel")[0]!.props.translate).toEqual(["0px 0px", "0px 0px"]);
    expect(playsOf(".lm-pb")).toHaveLength(1);
    // the same state again is no news
    plays.length = 0;
    await act(async () => view.rerender(<Panel def={def("a")} />));
    expect(plays).toHaveLength(0);
  });

  it("makes room for a new one: the others glide to their new places", async () => {
    const view = await grid([def("a"), def("b")]);
    await act(async () => view.rerender(<PanelGrid panels={[def("new"), def("a"), def("b")]} label="all" />));
    expect(playsOf("[data-lm-panel=a]")[0]!.props.translate).toEqual(["-200px 0px", "0px 0px"]);
    expect(playsOf("[data-lm-panel=new]")[0]!.props.opacity).toEqual([0, 1]);
  });

  it("opens and shuts at once under calm", async () => {
    await grid([def("a"), def("b")]);
    document.documentElement.setAttribute("data-motion", "calm");
    await act(async () => focusPanel("a"));
    await act(async () => unfocus());
    expect(plays).toHaveLength(0);
    expect(document.querySelector(LEFT)).toBeNull();
  });
});

describe("one question after the other", () => {
  function Cards({ at }: { at: number }) {
    const way = useWay(at);
    return (
      <div data-way={way}>
        <article key={at} className="card">{`question ${at}`}</article>
        <CardLeaves now={`${at}`} way={way} of={() => document.querySelector<HTMLElement>(".card:not([data-left])")} />
      </div>
    );
  }

  it("lets the answered one go up, and down again on the way back", async () => {
    const view = render(<Cards at={1} />);
    await act(async () => view.rerender(<Cards at={2} />));
    const [gone] = playsOf(LEFT);
    expect(gone!.el.textContent).toBe("question 1");
    expect(gone!.props.translate).toEqual(["0px 0px", "0px -8px"]);
    await gone!.end();
    await act(async () => view.rerender(<Cards at={1} />));
    expect(playsOf(LEFT).at(-1)!.props.translate).toEqual(["0px 0px", "0px 8px"]);
    expect(view.container.querySelector("[data-way=back]")).not.toBeNull();
  });

  it("does not show a card nobody has seen yet", async () => {
    const view = render(<Cards at={1} />);
    view.container.querySelector<HTMLElement>(".card")!.style.opacity = "0";
    await act(async () => view.rerender(<Cards at={2} />));
    expect(document.querySelector(LEFT)).toBeNull();
  });
});
