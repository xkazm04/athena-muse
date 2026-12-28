// The map for somebody who hears it and does not see it.
import { act, fireEvent, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { marksOf } from "../model";
import { aLab, aPoint } from "./testing/designs";
import { mapOf, onAPage } from "./testing/map";

onAPage();
tidy();

const on = (point: string, to: string) => ({ point, on: to, why: "" });
const lab = aLab({
  points: [aPoint("x", "a"), aPoint("y", "a", { state: "draft" }), aPoint("o", "b"), aPoint("gone", "b", { state: "out" })],
  links: [on("y", "x"), on("o", "x"), on("o", "gone")],
  clashes: [{ id: "c", a: "x", b: "o", why: "" }],
  ideas: [{ id: "i", name: "An odd one", text: "", state: "open", changes: [], touches: [] }],
});

describe("the map, heard", () => {
  it("says its name with what is really on it, not with what is drawn", () => {
    const m = mapOf(lab);
    m.api().fly({ x: 9e5, y: 0, z: 1 }, { jump: true });
    expect(m.getByRole("application").getAttribute("aria-label")).toBe("A design. 2 areas. 3 decisions. 1 idea. 2 ties");
  });

  it("says of a thing its name, its state, what it rests on, what rests on it and what it does not fit", () => {
    const m = mapOf(lab, { again: new Set(["o"]) });
    expect(m.thing("x").getAttribute("aria-label")).toBe("Name of x. Kept. Does not fit with Name of o. What x says. On it rest Name of y and Name of o");
    expect(m.thing("y").getAttribute("aria-label")).toContain("Draft. What y says. Rests on Name of x");
    expect(m.thing("o").getAttribute("aria-label")).toContain("To look at again");
    expect(m.area("a").getAttribute("aria-label")).toBe("Area Money, 2 decisions. 2 wait for you");
  });

  it("says what my question touches, and what an answer to it would do", () => {
    const marks = { ...marksOf(lab, { asking: null, fresh: null }), asked: new Set(["x"]) };
    const m = mapOf(lab, { marks, ghosts: new Map([["o", "out"]]) });
    expect(m.getByRole("application").getAttribute("aria-label")).toMatch(/My question touches Name of x$/);
    expect(m.thing("x").getAttribute("aria-label")).toContain("My question");
    expect(m.thing("o").getAttribute("aria-label")).toContain("I would take this out");
  });

  it("is a list too, all of it in reading order, with the same acts and no stop for Tab", () => {
    const [onPicked, onOpen, onReword, onOut, onAdd] = [vi.fn(), vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const m = mapOf(lab, { onPicked, onOpen, onReword, onOut, onAdd });
    const list = within(m.getByRole("region", { name: "A design as a list" }));
    expect(m.getByRole("application").contains(m.getByRole("region", { name: "A design as a list" }))).toBe(false);
    expect(list.getAllByRole("listitem").map((li) => li.textContent!.split(".")[0])).toEqual(["Name of x", "Name of y", "Name of o", "An odd one"]);
    expect(list.getAllByRole("button").every((b) => b.tabIndex === -1)).toBe(true);
    const y = within(list.getAllByRole("listitem")[1]!);
    fireEvent.click(y.getByRole("button", { name: /^Name of y/ }));
    expect(onPicked).toHaveBeenLastCalledWith(["y"]);
    expect(document.activeElement).toBe(m.thing("y"));
    fireEvent.click(y.getByRole("button", { name: "Read" }));
    expect(onOpen).toHaveBeenCalledWith("y");
    fireEvent.click(y.getByRole("button", { name: "Take out" }));
    expect(onOut).toHaveBeenCalledWith(["y"]);
    fireEvent.click(y.getByRole("button", { name: "Change its words" }));
    expect(m.getByRole("textbox", { name: "Its name" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.click(list.getByRole("button", { name: "Write a new thought in People" }));
    expect(m.getByText("Goes to People")).toBeTruthy();
    // an idea has no words of the person's to change
    expect(within(list.getAllByRole("listitem")[3]!).queryByRole("button", { name: "Change its words" })).toBeNull();
  });

  it("says once what was done", () => {
    const m = mapOf(lab);
    fireEvent.click(m.thing("x"));
    fireEvent.click(m.thing("o"), { shiftKey: true });
    expect(m.getByRole("status").textContent).toBe("2 picked");
    act(() => m.thing("o").focus());
    m.key("ArrowLeft", { shiftKey: true });
    fireEvent.keyUp(m.thing("o"), { key: "Shift" });
    expect(m.getByRole("status").textContent).toBe("3 moved");
  });
});
