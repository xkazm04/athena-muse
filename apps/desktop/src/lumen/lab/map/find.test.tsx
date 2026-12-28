// Finding a decision by typing.
import { fireEvent, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { reachOf } from "../views/reach";
import { bare, findIn } from "./find";
import { sceneOf } from "./scene";
import { aLab, aPoint } from "./testing/designs";
import { mapOf, onAPage, rest } from "./testing/map";

onAPage();
tidy();

const lab = aLab({
  points: [aPoint("x", "a", { name: "Pay by card", text: "At the café" }), aPoint("y", "a", { name: "Žluťoučký kůň", text: "" }), aPoint("z", "b", { name: "Cafe in the hall", text: "Open late" }), aPoint("o", "b", { name: "Closed", text: "On Sunday" })],
});

describe("what fits", () => {
  const scene = sceneOf(lab, reachOf(lab));
  it("is found without accents and case, names before texts, all of the words in any order", () => {
    expect(findIn(scene, "CAFÉ")).toEqual(["z", "x"]);
    expect(findIn(scene, "kun zlut")).toEqual(["y"]);
    expect(findIn(scene, "card cafe")).toEqual(["x"]);
    expect(findIn(scene, "nowhere")).toEqual([]);
    expect(findIn(scene, "  ")).toEqual([]);
  });
  it("is found in Arabic without its marks", () => {
    expect(bare("أُحِبُّ")).toBe(bare("احب"));
    expect(bare("مدرسة")).toBe(bare("مدرسه"));
    expect(bare("Łódź Straße")).toBe("lodz strasse");
  });
});

const setup = () => {
  const onPicked = vi.fn();
  const m = mapOf(lab, { onPicked });
  m.api().fly({ x: 3, y: 4, z: 0.5 }, { jump: true });
  m.cv.focus();
  const ctrlF = () => fireEvent.keyDown(document.activeElement!, { key: "f", ctrlKey: true });
  const press = (key: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key, ...more });
  const type = (value: string) => fireEvent.change(m.getByRole("textbox"), { target: { value } });
  const hit = () => [...m.container.querySelectorAll<HTMLElement>("[data-hit]")].map((e) => e.dataset.thing).sort();
  const now = () => m.container.querySelector<HTMLElement>("[data-hit=now]")?.dataset.thing;
  const middle = (id: string) => ({ x: m.at(id).x + Number.parseFloat(m.thing(id).style.width) / 2, y: m.at(id).y + Number.parseFloat(m.thing(id).style.height) / 2 });
  return { ...m, onPicked, ctrlF, press, type, hit, now, middle };
};

describe("the field one finds with", () => {
  it("lights what fits and counts it, flies from one to the next with Enter, and Escape gives the view back", async () => {
    const m = setup();
    expect(m.ctrlF()).toBe(false);
    m.type("cafe");
    expect(m.hit()).toEqual(["x", "z"]);
    expect(within(m.getByRole("search")).getByRole("status").textContent).toBe("2 found");
    expect(m.api().camera()).toEqual({ x: 3, y: 4, z: 0.5 });
    m.press("Enter");
    expect(m.now()).toBe("z");
    expect(m.api().camera()).toEqual({ ...m.middle("z"), z: 1 });
    expect(within(m.getByRole("search")).getByRole("status").textContent).toBe("1 of 2");
    m.press("Enter");
    expect(m.now()).toBe("x");
    m.press("Enter");
    expect(m.now()).toBe("z");
    m.press("Enter", { shiftKey: true });
    expect(m.now()).toBe("x");
    await rest();
    m.press("Escape");
    expect(m.api().camera()).toEqual({ x: 3, y: 4, z: 0.5 });
    expect(m.queryByRole("search")).toBeNull();
    expect(m.hit()).toEqual([]);
    expect(document.activeElement).toBe(m.cv);
    expect(m.onPicked).not.toHaveBeenCalled();
  });

  it("lets one stay at what was found: down into the canvas, or a press on it", () => {
    const m = setup();
    m.ctrlF();
    m.type("cafe");
    m.press("Enter");
    m.press("ArrowDown");
    expect((document.activeElement as HTMLElement).dataset.thing).toBe("z");
    expect(m.queryByRole("search")).toBeNull();
    expect(m.api().camera().z).toBe(1);
    m.ctrlF();
    m.type("closed");
    fireEvent.click(m.thing("o"));
    expect(m.queryByRole("search")).toBeNull();
    expect(m.onPicked).toHaveBeenLastCalledWith(["o"]);
  });

  it("gives the view back from the canvas too", () => {
    const m = setup();
    m.ctrlF();
    m.type("cafe");
    m.press("Enter");
    m.cv.focus();
    m.press("Escape");
    expect(m.queryByRole("search")).toBeNull();
    expect(m.api().camera()).toEqual({ x: 3, y: 4, z: 0.5 });
  });

  it("leaves Ctrl+F to a field elsewhere on the page", () => {
    const m = setup();
    const other = document.body.appendChild(document.createElement("input"));
    other.focus();
    expect(m.ctrlF()).toBe(true);
    expect(m.queryByRole("search")).toBeNull();
    other.remove();
  });
});
