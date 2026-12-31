// The line that leads into the four parts of Athena's page (ADR 0228): its way without a break, the four signs that are drawn
// from what there is, the words that are written in it, and that each of the ways being tried has the four and leads in.

import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tidy } from "../../../../testing/tidy";
import { begin, button, click, h2, open } from "../testing/life";
import { choose, leadOf } from "../tries/pick";
import { layWords, type Written } from "./letters";
import { LEADS } from "./registry";
import { bow, head, sun, tree } from "./signs";
import { type At, nearest, STEP, wayOf } from "./way";

vi.mock("../../../../lib/api");
vi.mock("../../../../lib/windows");
vi.mock("../../../../lib/daemon", async (real) => (await import("../../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
tidy();

const spots = (way: readonly At[], over: number) => way.filter(([, y], i) => y < over && y <= (way[i - 1]?.[1] ?? 0) && y < (way[i + 1]?.[1] ?? 0)).length;

describe("the way of the line", () => {
  const way = wayOf([{ points: [[0, 0], [100, 0]] }, { points: [[100, 0], [150, -50], [200, 0]], part: 2, tint: [0, 1] }, { points: [[0, 9], [30, 9]], part: 3, tint: 1, begins: true }]);

  it("has its points evenly apart over the pieces, and breaks only where a strand begins", () => {
    expect(way.strands).toHaveLength(2);
    for (const { from, to } of way.strands) for (let i = from + 1; i <= to; i++) expect(Math.hypot(way.x[i]! - way.x[i - 1]!, way.y[i]! - way.y[i - 1]!)).toBeLessThanOrEqual(STEP + 1e-3);
  });

  it("knows which part a point is of, and turns from her colour to the person's in a piece", () => {
    const run = way.runs.find((r) => r.part === 2)!;
    expect(way.tint[run.from + 1]!).toBeLessThan(0.1);
    expect(way.tint[run.to]!).toBeGreaterThan(0.95);
    const { i, far } = nearest(way, 150, -60);
    expect(i).toBeGreaterThan(run.from);
    expect(i).toBeLessThan(run.to);
    expect(far).toBeLessThan(16);
  });
});

describe("the four signs", () => {
  const all: [string, At[]][] = [
    ["sun", sun(200, 240, [0, 3, 1, 9, 2, 2, 4, 0, 1, 7, 5])],
    ["sun of no days", sun(200, 240, Array<number>(11).fill(0))],
    ["tree", tree(200, 240, [1, 4, 9, 3, 1])],
    ["head", head(200, 240, 12)],
    ["bow", bow(200, 240, 4)],
  ];
  it.each(all)("the %s is one stroke, from the ground to the ground, over its own width", (_, way) => {
    expect(way[0]).toEqual([0, 0]);
    expect(way.at(-1)![0]).toBeCloseTo(200);
    expect(way.at(-1)![1]).toBeCloseTo(0);
    for (const [x, y] of way) {
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      expect(y).toBeLessThanOrEqual(0.01);
      expect(y).toBeGreaterThan(-250);
      expect(x).toBeGreaterThan(-12);
      expect(x).toBeLessThan(212);
    }
  });

  it("has a longer ray for a day with more in it, and one more loop of the bow for each thing agreed on", () => {
    const high = (did: number[]) => Math.min(...sun(200, 240, did).map(([, y]) => y));
    expect(high([1, 1, 9, 1, 1])).toBeLessThan(high([9, 1, 1, 1, 9]));
    expect(bow(200, 240, 5).length).toBeGreaterThan(bow(200, 240, 2).length);
    expect(spots(head(200, 240, 14), -180)).toBeGreaterThan(spots(head(200, 240, 7), -180));
  });
});

describe("the words in the line", () => {
  const words: Written[] = ["Days", "Projects", "You", "Us"].map((text, part) => ({ part, text, tint: part > 1 ? 1 : 0 }));

  it.each([1280, 1440, 1920])("stand one after the other within a window %i wide", (w) => {
    const { spots, letters } = layWords(words, w, 90);
    expect(letters).toHaveLength(17);
    expect(spots[0]!.from).toBeGreaterThan(w * 0.05);
    expect(spots.at(-1)!.to).toBeLessThan(w * 0.95);
    spots.forEach((s, i) => i && expect(s.from).toBeGreaterThan(spots[i - 1]!.to));
  });
});

describe("the ways that are being tried", () => {
  it("shows the first where none was chosen, and where the one that was is gone", () => {
    expect(leadOf({})).toBe(LEADS[0]);
    expect(leadOf({ lead: "scenes" })).toBe(LEADS[0]);
  });

  it.each(LEADS.map((l) => l.id))("%s has the four, says what is in them, and leads into each", async (id) => {
    act(() => choose("lead", id));
    await open();
    const lead = document.querySelector(".lm-ath-lead")!;
    expect([...lead.querySelectorAll<HTMLElement>("[data-part]")].map((e) => e.dataset.part)).toEqual(["days", "projects", "you", "us"]);
    expect(button(/What I know of you/).textContent).toContain("3 things");
    await click(button(/The two of us/));
    await waitFor(() => expect(h2()).toBe("The two of us"));
    expect(screen.queryByRole("region", { name: "The two of us" })).toBeTruthy();
    cleanup();
    act(() => choose("lead", LEADS[0]!.id));
  });
});
