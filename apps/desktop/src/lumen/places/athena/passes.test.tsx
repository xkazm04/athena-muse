// How one place on Athena's page gives way to another, over a made-up daemon (testing/life.ts) and with the Motion library
// played by the test (motion/testing/plays.ts): what stood there goes, all of what is there now comes on one clock, she and
// the river stay, and nothing moves for who asked for calm.

import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { moves, plays, playsOf, written } from "../../motion/testing/plays";
import { begin, h2, open, press, read } from "./testing/life";

vi.mock("motion/mini", () => import("../../motion/testing/plays"));
vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
moves();
tidy();

async function opened(hash: string): Promise<void> {
  document.documentElement.setAttribute("data-motion", "full");
  await open(hash);
  await written();
  plays.length = 0;
}
const go = async (to: object) => {
  await act(async () => useMain.getState().navigate({ view: "athena", ...to }));
  await read();
  await written();
};
const came = (name: string) => playsOf(`${name}:not([data-left])`);
const went = (name: string) => playsOf(`${name}[data-left]`);

describe("from one place to another", () => {
  it("takes what stood there away, and brings all of what is there now within a breath of it, her sentence too", async () => {
    await opened("#athena");
    const lay = () => document.querySelector<HTMLElement>(".lm-ath")!.style.getPropertyValue("--lm-home-ly");
    const before = lay();
    await go({ in: "you" });
    // the line lies elsewhere now, and what goes stays where it stood by the old one
    expect(lay()).not.toBe(before);
    expect((went(".lm-home__say")[0]!.el as HTMLElement).style.getPropertyValue("--lm-home-ly")).toBe(before);
    for (const name of [".lm-ath-wires", ".lm-ath-places", ".lm-home__say", ".lm-ath-below"]) {
      expect(went(name)).toHaveLength(1);
      expect(went(name)[0]!.options).toMatchObject({ delay: 0, duration: 0.2 });
    }
    expect(came(".lm-ath-whole")[0]!.options.delay).toBeCloseTo(0.08);
    for (const p of went("*")) await p.end();
    expect(document.querySelector("[data-left]")).toBeNull();
    plays.length = 0;
    await go({});
    expect(went(".lm-ath-whole")).toHaveLength(1);
    const delays = [".lm-ath-places", ".lm-home__say", ".lm-ath-below"].map((name) => came(name)[0]!.options.delay);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(delays[0]).toBeGreaterThan(0);
    expect(Math.max(...delays)).toBeLessThan(0.4);
    // the lines to her face wait until she is nearly there
    expect(came(".lm-ath-wires")[0]!.options.delay).toBeCloseTo(0.5);
    expect(plays.some((p) => p.el.matches(".lm-her, .lm-ath-ground"))).toBe(false);
  });

  it("goes to the days and back the same way, and from day to day the river stays", async () => {
    await opened("#athena");
    await go({ in: "days" });
    expect(went(".lm-ath-places")).toHaveLength(1);
    expect(came(".lm-ath-field").length).toBeGreaterThan(0);
    for (const p of [...plays]) await p.end();
    plays.length = 0;
    await press("ArrowLeft");
    await read();
    await written();
    expect(h2()).toBe("Sunday, December 27");
    expect([went(".lm-ath-day").length, came(".lm-ath-day").length]).toEqual([1, 1]);
    expect(playsOf(".lm-ath-field")).toEqual([]);
  });

  it("is there at once for who asked for calm", async () => {
    await open("#athena");
    plays.length = 0;
    await go({ in: "you" });
    expect(plays).toEqual([]);
    expect(document.querySelector("[data-left]")).toBeNull();
  });
});
