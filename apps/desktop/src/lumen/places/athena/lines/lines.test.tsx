// The line that leads into the four parts of Athena's page (ADR 0228): its way without a break, the four signs that are drawn
// from what there is, and that it has the four and leads into each.

import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tidy } from "../../../../testing/tidy";
import { begin, button, click, h2, open } from "../testing/life";
import { bow, head, sun, tree } from "./signs";
import { type At, nearest, STEP, wayOf } from "./way";

vi.mock("../../../../lib/api");
vi.mock("../../../../lib/windows");
vi.mock("../../../../lib/daemon", async (real) => (await import("../../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
tidy();

const spots = (way: readonly At[], over: number) => way.filter(([, y], i) => y < over && y <= (way[i - 1]?.[1] ?? 0) && y < (way[i + 1]?.[1] ?? 0)).length;

describe("the way of the line", () => {
  const way = wayOf([{ points: [[0, 0], [100, 0]] }, { points: [[100, 0], [150, -50], [200, 0]], part: 2, tint: [0, 1] }]);

  it("has its points evenly apart over the pieces, without a break", () => {
    for (let i = 1; i < way.n; i++) expect(Math.hypot(way.x[i]! - way.x[i - 1]!, way.y[i]! - way.y[i - 1]!)).toBeLessThanOrEqual(STEP + 1e-3);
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

it("has the four, says what is in them, and leads in", async () => {
  await open();
  const lead = document.querySelector(".lm-ath-lead")!;
  expect([...lead.querySelectorAll<HTMLElement>("[data-part]")].map((e) => e.dataset.part)).toEqual(["days", "projects", "you", "us"]);
  expect(button(/What I know of you/).textContent).toContain("3 things");
  await click(button(/The two of us/));
  await waitFor(() => expect(h2()).toBe("The two of us"));
  expect(screen.queryByRole("region", { name: "The two of us" })).toBeTruthy();
});
