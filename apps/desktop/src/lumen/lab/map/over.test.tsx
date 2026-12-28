// What lies over the canvas: the corner, the way back, and the marks at the edges.
import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { tidy } from "../../../testing/tidy";
import { NO_INSETS } from "../../canvas/camera";
import { marksOf } from "../model";
import { marksAt } from "./edge";
import { aLab, aPoint } from "./testing/designs";
import { HIGH, WIDE, mapOf, onAPage, rest } from "./testing/map";

onAPage();
tidy();

const lab = aLab({ points: ["x", "y"].map((id) => aPoint(id, "a")).concat(aPoint("o", "b")) });
const fresh = (ids: string[]) => marksOf(lab, { asking: null, fresh: ids.map((id) => ({ what: "changed", id, name: id })) });

describe("a mark at the edge", () => {
  const view = { size: { w: WIDE, h: HIGH }, insets: { ...NO_INSETS, right: 200 } };
  const c = { x: 0, y: 0, z: 1 };
  const box = (x: number, y: number) => ({ x, y, w: 10, h: 10 });
  it("stands where the way to it leaves the screen, one for each edge, the nearest first", () => {
    const all = marksAt([["far", box(4000, 0)], ["near", box(900, 0)], ["up", box(0, -900)], ["seen", box(0, 0)]], c, view);
    expect(all.map((m) => [m.side, m.ids])).toEqual([["right", ["near", "far"]], ["up", ["up"]]]);
    // beside the panel, not under it
    expect(all[0]!.at.x).toBe(WIDE - 200 - 12);
  });
  it("counts as unseen what only lies under a panel", () => expect(marksAt([["p", box(450, 0)]], c, view)).toHaveLength(1));
});

describe("over the canvas", () => {
  it("says how near one is at each step, and goes nearer, further, to 100 % and to all of it", async () => {
    const m = mapOf(lab);
    const all = m.api().camera();
    m.api().fly({ ...all, z: 0.5 }, { jump: true });
    expect(m.getByText("50 %")).toBeTruthy();
    fireEvent.click(m.getByRole("button", { name: "Nearer" }));
    expect(m.getByText("75 %")).toBeTruthy();
    fireEvent.click(m.getByRole("button", { name: "Further away" }));
    fireEvent.click(m.getByText("50 %"));
    expect(m.api().camera().z).toBe(1);
    fireEvent.click(m.getByText("All of it"));
    expect(m.api().camera()).toEqual(all);
    await rest();
  });

  it("offers the way back only when no card is on the screen", async () => {
    const m = mapOf(lab);
    expect(m.queryByText("Back to the design")).toBeNull();
    m.api().fly({ x: 9e4, y: 0, z: 1 }, { jump: true });
    await rest();
    fireEvent.click(m.getByText("Back to the design"));
    await rest();
    expect(m.queryByText("Back to the design")).toBeNull();
  });

  it("marks what was changed behind an edge, and a press goes there", async () => {
    const m = mapOf(lab, { marks: fresh(["x", "y"]) });
    expect(m.container.querySelector(".lm-lm-edge")).toBeNull();
    m.api().fly({ x: m.at("x").x + 9000, y: m.at("x").y, z: 1 }, { jump: true });
    await rest();
    fireEvent.click(m.getByRole("button", { name: "Name of x and 1 more" }));
    await rest();
    expect(m.container.querySelector(".lm-lm-edge")).toBeNull();
    const p = m.on(m.at("x"));
    expect(p.x > 0 && p.x < WIDE && p.y > 0 && p.y < HIGH).toBe(true);
  });
});
