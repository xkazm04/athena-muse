import { beforeEach, describe, expect, it, vi } from "vitest";
import { tidy } from "../../testing/tidy";
import { canMove, enter, isMoving, land, leave, settle, shift } from "./move";
import { moves, plays, playsOf, written } from "./testing/plays";
import { LAST_STARTS, TIME } from "./tokens";

vi.mock("motion/mini", () => import("./testing/plays"));

tidy();
moves();

let page: HTMLElement;
const part = (cls = "part") => {
  const el = document.createElement("div");
  el.className = cls;
  page.append(el);
  return el;
};

beforeEach(() => {
  document.body.innerHTML = "";
  page = document.createElement("main");
  document.body.append(page);
});

describe("a thing that moves", () => {
  it("comes one part after the other, and a long page takes no longer than a short one", async () => {
    enter([part(), part(), part()], [0, 18]);
    await written();
    expect(plays.map((p) => p.options.delay)).toEqual([0, TIME.step, 2 * TIME.step]);
    expect(plays[0]!.props).toEqual({ opacity: [0, 1], translate: ["0px 18px", "0px 0px"] });
    plays.length = 0;
    enter(
      Array.from({ length: 16 }, () => part("many")),
      [0, 18],
    );
    await written();
    expect(Math.max(...plays.map((p) => p.options.delay))).toBeCloseTo(LAST_STARTS);
  });

  it("keeps nothing of its way once it is there", async () => {
    const el = part();
    el.style.opacity = "0.55";
    enter([el], [0, 10]);
    await written();
    expect(plays[0]!.props.opacity).toEqual([0, 0.55]);
    expect(isMoving(el)).toBe(true);
    el.style.opacity = "1"; // the library writes the last keyframe
    el.style.translate = "0px 0px";
    await plays[0]!.end();
    expect(isMoving(el)).toBe(false);
    expect(el.style.opacity).toBe("0.55");
    expect(el.style.translate).toBe("");
  });

  it("is put where it belongs when it is cut off, also before it began", async () => {
    const [one, two] = [part("one"), part("two")];
    enter([one], [0, 10]);
    await written();
    enter([two], [0, 10]);
    land(page);
    await written();
    expect(playsOf(".one")).toHaveLength(0);
    expect(playsOf(".two")).toHaveLength(0);
    expect(isMoving(one) || isMoving(two)).toBe(false);
  });

  it("starts anew when it is asked for again, and stays when only its words change", async () => {
    const el = part();
    enter([el], [0, 10]);
    await written();
    settle([el], [0, 5]);
    await written();
    expect(plays).toHaveLength(1);
    enter([el], [0, -14]);
    await written();
    expect(plays[0]!.cancelled).toBe(true);
    expect(playsOf(".part")).toHaveLength(1);
  });

  it("glides to its new place while it still fades in", async () => {
    const el = part();
    enter([el], [0, 10]);
    shift(el, [-200, 0]);
    await written();
    expect(playsOf(".part")).toHaveLength(2);
  });

  it("waits at its beginning for the page before it", async () => {
    let fades!: () => void;
    enter([part()], [0, 10], { start: new Promise<void>((r) => (fades = r)) });
    await written();
    expect(plays[0]!.playing).toBe(false);
    fades();
    await written();
    expect(plays[0]!.playing).toBe(true);
  });

  it("is gone when it has left, there or cut off", async () => {
    const [one, two] = [part("one"), part("two")];
    leave(one, [0, -8]);
    leave(two, [0, -8]);
    await written();
    expect(plays[0]!.options.duration).toBe(TIME.leave);
    await plays[0]!.end();
    expect(one.isConnected).toBe(false);
    land(page);
    expect(two.isConnected).toBe(false);
  });
});

describe("less movement", () => {
  it("moves nothing: what comes is there", async () => {
    document.documentElement.setAttribute("data-motion", "calm");
    expect(canMove()).toBe(false);
    enter([part()], [0, 10]);
    settle([part()], [0, 10]);
    shift(part(), [50, 0]);
    await written();
    expect(plays).toHaveLength(0);
  });
});
