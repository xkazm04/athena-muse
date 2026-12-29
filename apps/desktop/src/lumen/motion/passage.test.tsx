import { act, render, screen } from "@testing-library/react";
import { useEffect, useRef, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseHash, toHash, type Route } from "../../main/route";
import { tidy } from "../../testing/tidy";
import { ShownRouteProvider, usePassage, useShownRoute } from "./passage";
import { moves, pictures, plays, playsOf, written } from "./testing/plays";
import { afterStanding } from "./turns";

vi.mock("motion/mini", () => import("./testing/plays"));

tidy();
moves({ withPictures: true });

/** How many pages stand there, and the most there ever were: a stage registers with the shell when it mounts. */
let standing = 0;
let most = 0;
let came: string[] = [];

/** What a page has beside its panels, and who brings it in. */
let beside: ReactNode = null;
let entrance: "parts" | "own" = "parts";

function Page() {
  const name = toHash(useShownRoute());
  useEffect(() => {
    most = Math.max(most, ++standing);
    came.push(name);
    return () => void standing--;
  }, [name]);
  return (
    <div className="lm-canvas">
      <section className="lm-panel">{name}</section>
      <section className="lm-panel">more</section>
      {beside}
    </div>
  );
}

function Window({ asked }: { asked: Route }) {
  const stage = useRef<HTMLElement>(null);
  const shown = usePassage(asked, stage, (r) => r.view !== "lab");
  return (
    <main ref={stage} className="lm-stage" data-entrance={entrance}>
      <div className="lm-head">
        <h1 className="lm-title">{toHash(shown)}</h1>
      </div>
      <div className="lm-stage__body">
        <ShownRouteProvider value={shown}>
          <Page key={toHash(shown)} />
        </ShownRouteProvider>
      </div>
    </main>
  );
}

const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const stage = () => screen.getByRole("main");

/** Opens the window at the first address; answers how the next one is asked for. */
async function open(hash: string) {
  const { rerender } = render(<Window asked={parseHash(hash)} />);
  await written();
  plays.length = 0;
  return (next: string) => act(async () => rerender(<Window asked={parseHash(next)} />));
}

beforeEach(() => {
  [standing, most, came] = [0, 0, []];
  [beside, entrance] = [null, "parts"];
});

describe("from one page to the next", () => {
  it("shows the old page until its picture is taken, and never two at once", async () => {
    const go = await open("#home");
    await go("#projects");
    expect(title()).toBe("#home");
    expect(stage().hasAttribute("data-leaving")).toBe(true);
    await pictures[0]!.take();
    expect(title()).toBe("#projects");
    expect(stage().hasAttribute("data-leaving")).toBe(false);
    expect(came).toEqual(["#home", "#projects"]);
    expect(most).toBe(1);
  });

  it("keeps the picture where the old page was, when the new one's stage is the window", async () => {
    const go = await open("#home");
    await go("#avatar");
    // as the frame's sheet has it
    const hers = () => document.querySelector("h1")!.textContent === "#avatar";
    const fills = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, hers() ? 0 : 58, 1280, 600));
    const css = vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ position: hers() ? "fixed" : "static", direction: "ltr", getPropertyValue: () => "" }) as unknown as CSSStyleDeclaration);
    await pictures[0]!.take();
    expect(stage().style.getPropertyValue("--lm-was-y")).toBe("58px");
    fills.mockRestore();
    css.mockRestore();
  });

  it("brings the words in first and then the panels, on the way that leads there", async () => {
    const go = await open("#p/spc_1/use");
    await go("#p/spc_1/develop");
    expect(stage().style.getPropertyValue("--lm-away-x")).toBe("-20px");
    await pictures[0]!.take();
    await written();
    expect(plays.map((p) => p.el.className)).toEqual(["lm-title", "lm-panel", "lm-panel"]);
    expect(plays[0]!.props.translate).toEqual(["28px 0px", "0px 0px"]);
    expect(plays[0]!.options.delay).toBeLessThan(plays[1]!.options.delay);
    await go("#p/spc_1/use");
    await pictures[1]!.take();
    await written();
    expect(playsOf(".lm-title").at(-1)!.props.translate).toEqual(["-28px 0px", "0px 0px"]);
  });

  it("gives no turn to her, to words for a screen reader alone and to an empty place for words", async () => {
    beside = [<div key="her" data-seat="home"><canvas className="lm-her__stage" /></div>, <h2 key="h" style={{ clipPath: "inset(50%)" }}>Projects</h2>, <p key="p" role="status" />, <p key="last">seen</p>];
    const go = await open("#home");
    await go("#projects");
    await pictures[0]!.take();
    await written();
    expect(plays.map((p) => p.el.textContent)).toEqual(["#projects", "#projects", "more", "seen"]);
    // she stands on the new page: her picture, which stood there until now, is not faded over her
    expect(stage().hasAttribute("data-her-stays")).toBe(true);
    beside = null;
    await go("#home");
    await pictures[1]!.take();
    expect(stage().hasAttribute("data-her-stays")).toBe(false);
  });

  it("leaves her standing in whatever she stands in, and moves what is beside her", async () => {
    beside = (
      <div key="face">
        <i data-seat="home" />
        <p>beside her</p>
      </div>
    );
    const go = await open("#home");
    await go("#monitoring");
    await pictures[0]!.take();
    await written();
    expect(plays.map((p) => p.el.textContent)).toEqual(["#monitoring", "#monitoring", "more", "beside her"]);
    expect(plays.some((p) => p.el.querySelector("[data-seat]"))).toBe(false);
  });

  it("takes her along in the old page's picture where the next page has her small", async () => {
    const go = await open("#home");
    await go("#projects");
    expect(stage().hasAttribute("data-her-goes")).toBe(false);
    await pictures[0]!.take();
    await go("#lab");
    expect(stage().hasAttribute("data-her-goes")).toBe(true);
  });

  it("leaves the parts to a page that brings them in itself, and brings its head", async () => {
    entrance = "own";
    const go = await open("#home");
    await go("#projects");
    await pictures[0]!.take();
    await written();
    expect(plays.map((p) => p.el.className)).toEqual(["lm-title"]);
  });

  it("says when the page that came stands, and what waited is done then", async () => {
    vi.useFakeTimers();
    try {
      const go = await open("#home");
      await vi.advanceTimersByTimeAsync(2000);
      const read = vi.fn();
      await go("#projects");
      afterStanding(read);
      await pictures[0]!.take();
      expect(read).not.toHaveBeenCalled();
      await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
      expect(read).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes to the last address asked for, and forgets the one between", async () => {
    const go = await open("#home");
    await go("#projects");
    await go("#settings");
    expect(title()).toBe("#home");
    // the browser still calls the first one back
    await pictures[0]!.take();
    expect(title()).toBe("#home");
    await pictures[1]!.take();
    expect(title()).toBe("#settings");
    expect(came).toEqual(["#home", "#settings"]);
    expect(stage().hasAttribute("data-leaving")).toBe(false);
  });

  it("stays where it is when the way back is asked for before the page has gone", async () => {
    const go = await open("#home");
    await go("#projects");
    await go("#home");
    await pictures[0]!.take();
    expect(title()).toBe("#home");
    expect(came).toEqual(["#home"]);
    expect(stage().hasAttribute("data-leaving")).toBe(false);
  });

  it("does not wait for a browser that takes no picture", async () => {
    const go = await open("#home");
    vi.useFakeTimers();
    await go("#projects");
    await act(async () => vi.advanceTimersByTime(120));
    expect(title()).toBe("#projects");
    expect(pictures[0]!.skipped).toBe(true);
    await pictures[0]!.take();
    expect(came).toEqual(["#home", "#projects"]);
  });

  it("takes no picture on one page", async () => {
    const go = await open("#settings");
    await go("#settings/look");
    expect(title()).toBe("#settings/look");
    expect(pictures).toHaveLength(0);
  });
});

describe("where no picture is taken", () => {
  it("changes at once under calm", async () => {
    document.documentElement.setAttribute("data-motion", "calm");
    const go = await open("#home");
    await go("#projects");
    expect(title()).toBe("#projects");
    expect(pictures).toHaveLength(0);
    expect(plays).toHaveLength(0);
    expect(most).toBe(1);
  });

  it("changes at once in a browser that has none, and the parts still come in", async () => {
    delete (Element.prototype as { startViewTransition?: unknown }).startViewTransition;
    const go = await open("#home");
    await go("#projects");
    expect(title()).toBe("#projects");
    await written();
    expect(playsOf(".lm-panel")).toHaveLength(2);
    expect(plays.every((p) => p.playing)).toBe(true);
  });

  it("changes at once while the whole window is a picture: a new light comes over it", async () => {
    Object.defineProperty(document, "activeViewTransition", { value: {}, configurable: true });
    const go = await open("#home");
    await go("#projects");
    delete (document as { activeViewTransition?: unknown }).activeViewTransition;
    expect(title()).toBe("#projects");
    expect(pictures).toHaveLength(0);
  });
});
