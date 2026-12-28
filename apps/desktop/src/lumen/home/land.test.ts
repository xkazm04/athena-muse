// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { ReliefPoint } from "../meeting/types";
import { landAt, landSheet } from "./land";
import { type Chain, type Field, heightsOf, rowsIn } from "./ridge";

const field: Field = { left: 60, right: 760, top: 310, bottom: 640 };
const [w, h] = [1280, 800];
const chains = (days: number[][][]): Chain[] => rowsIn(days.length, field).map((row, i) => ({ high: heightsOf(days[i]!, 14, 20), began: 0, ...row }));

/** The picture as the ground gets it: what stands at a point of the window. */
function draw(all: Chain[], mirror = false) {
  const sheet = landSheet(all, field, "a", mirror);
  const { rx, ry, rh } = landAt(field, w, h);
  const [columns, rows] = [sheet.columns!, sheet.rows!];
  const px = (rh * h) / rows;
  const point = sheet.draw();
  return (x: number, y: number): ReliefPoint => {
    const out: ReliefPoint = [0, 0, 0, 0];
    const [column, row] = [Math.floor((x - (rx * w - (columns * px) / 2)) / px), rows - 1 - Math.floor((y - (ry * h - (rh * h) / 2)) / px)];
    if (column >= 0 && column < columns && row >= 0 && row < rows) point(0, 0, out, column, row);
    return out;
  };
}

describe("the landscape in the ground", () => {
  it("rises where work was done, up to today, and not beyond the field", () => {
    const [only] = chains([[[0, 20], [1, 20], [2, 20]]]);
    const seen = draw([only!]);
    expect(seen(752, only!.y - 12)[1]).toBeGreaterThan(0.5);
    expect(seen(752, only!.y - 12)[2]).toBeGreaterThan(0.36);
    expect(seen(200, only!.y - 12)[1]).toBe(0); // nothing was done then
    expect(seen(766, only!.y - 12)[1]).toBe(0); // tomorrow
    expect(seen(752, field.top + 4)[1]).toBe(0); // the sky
    expect(seen(752, only!.y)[3]).toBe(0); // none of it is the person's
  });

  it("has today on the left where the page is read from the right, and a project's first day still on its own side", () => {
    const [plain] = chains([[[0, 20], [1, 20], [5, 20], [6, 20]]]);
    const born = { ...plain!, began: 1 - 6 / 13 };
    const [ltr, rtl] = [draw([born]), draw([born], true)];
    const y = born.y - 6;
    for (const x of [64, 100, 160, 300, 400, 420, 500, 700, 752]) expect(rtl(820 - x, y)[1] > 0.3, `${x}`).toBe(ltr(x, y)[1] > 0.3);
    expect(rtl(68, y)[1]).toBeGreaterThan(0.5);
    expect(rtl(752, y)[1]).toBe(0);
  });

  it("puts a hill in front before the one behind it", () => {
    const all = chains([[[4, 20]], [[4, 20]]]);
    const x = 60 + (700 * 9) / 13;
    // where the front one's flank is seen, its own height counts, not the one behind
    const [alone, both] = [draw([all[1]!]), draw(all)];
    const y = all[1]!.y - 6;
    expect(both(x, y)[1]).toBeGreaterThan(0.5);
    expect(both(x, y)[0]).toBeCloseTo(alone(x, y)[0]);
  });

  it("is larger than its field, because a picture fades towards its edges, and lies in the middle of it", () => {
    const { rx, ry, rh } = landAt(field, w, h);
    expect(rx * w).toBeCloseTo(410);
    expect(ry * h).toBeCloseTo(475);
    expect(rh * h).toBeGreaterThan(330 * 1.15);
  });

  it("is known by what it is made of, and lit from before it", () => {
    const sheet = landSheet([], field, "8 projects");
    expect(sheet.key).toBe("land 8 projects");
    expect(sheet.before).toBe(true);
  });
});
