// What the page gives a place itself, and the counts in the line under the canvas.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { Foot } from "../Foot";
import { marksOf } from "../model";
import type { MapApi } from "./LabMap";
import { aLab, aPoint } from "./testing/designs";
import { mapOf, onAPage } from "./testing/map";

onAPage();
tidy();

describe("a place given by the page", () => {
  it("is taken at once and kept, and is no move of the person's", () => {
    const [onPlace, onPut] = [vi.fn(), vi.fn()];
    let api: MapApi | null = null;
    const m = mapOf(aLab({ points: [aPoint("x", "a")] }), { onPlace, onPut, api: (a) => (api = a) });
    act(() => api!.put(new Map([["x", { x: 70, y: 90 }]])));
    expect(m.at("x")).toEqual({ x: 70, y: 90 });
    expect(onPut).toHaveBeenCalledTimes(1);
    expect(onPlace).not.toHaveBeenCalled();
  });
});

describe("the line under the canvas", () => {
  it("has a button for what waits to be looked at again and for what does not fit", () => {
    const lab = aLab({ points: [aPoint("x", "a"), aPoint("y", "a")], clashes: [{ id: "c", a: "x", b: "y", why: "" }] });
    const onList = vi.fn();
    render(<Foot lab={lab} marks={marksOf(lab, { asking: null, fresh: null })} offered={false} pointed={null} empty={false} quiet={false} onDrafts={vi.fn()} held={false} onHold={vi.fn()} again={2} onList={onList} />);
    fireEvent.click(screen.getByRole("button", { name: "2 to look at again" }));
    fireEvent.click(screen.getByRole("button", { name: "Two points clash" }));
    expect(onList.mock.calls).toEqual([["again"], ["clash"]]);
  });
});
