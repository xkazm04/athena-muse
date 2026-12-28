// Picking one of many projects by its words, and a settings list that finds one.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SpaceSummary } from "../../lib/contract";
import { ProjectPick } from "./ProjectPick";

afterEach(cleanup);

const projects = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `spc_${i}`, name: `Plan ${i}`, brief: "" }) as SpaceSummary);
const show = (n: number, value = "") => {
  const onPick = vi.fn();
  render(<ProjectPick className="x" aria-label="Whose" spaces={projects(n)} value={value} onPick={onPick} first={[{ id: "", label: "Core" }]} />);
  return onPick;
};
const box = () => screen.getByRole("combobox", { name: "Whose" }) as HTMLInputElement;
const options = () => screen.getAllByRole("option").map((o) => o.textContent);

it("is the system's own select while there are a few", () => {
  const onPick = show(3);
  expect(box().tagName).toBe("SELECT");
  fireEvent.change(box(), { target: { value: "spc_2" } });
  expect(onPick).toHaveBeenCalledWith("spc_2");
});

it("finds one of hundreds by its words, and draws only the first matches", () => {
  const onPick = show(500, "spc_3");
  expect(box().value).toBe("Plan 3");
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.click(box());
  expect(options()).toHaveLength(9); // Core, and the first eight
  expect(screen.getByText("and 492 more")).toBeTruthy();
  fireEvent.change(box(), { target: { value: "plan 49" } });
  expect(options().slice(0, 2)).toEqual(["Plan 49", "Plan 149"]);
  fireEvent.keyDown(box(), { key: "ArrowDown" });
  expect(document.getElementById(box().getAttribute("aria-activedescendant")!)!.textContent).toBe("Plan 149");
  fireEvent.keyDown(box(), { key: "Enter" });
  expect(onPick).toHaveBeenCalledWith("spc_149");
  expect(screen.queryByRole("listbox")).toBeNull();
});

it("closes on Escape without choosing, and does not close what it stands on", () => {
  const onPick = show(500, "spc_3");
  const outer = vi.fn();
  document.addEventListener("keydown", outer);
  fireEvent.click(box());
  fireEvent.change(box(), { target: { value: "zebra" } });
  expect(screen.getByText("No project matches.")).toBeTruthy();
  fireEvent.keyDown(box(), { key: "Escape" });
  document.removeEventListener("keydown", outer);
  expect(outer).not.toHaveBeenCalled();
  expect(box().value).toBe("Plan 3");
  expect(onPick).not.toHaveBeenCalled();
});
