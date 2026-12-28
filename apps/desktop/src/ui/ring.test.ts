import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it } from "vitest";
import { watchRing } from "./ring";

const root = document.documentElement;
let end: () => void;
const key = (k: string, on: Element = document.body, more: KeyboardEventInit = {}) =>
  on.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...more }));
const press = () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));

beforeEach(() => {
  end = watchRing();
});
afterEach(() => {
  end();
  document.body.innerHTML = "";
});

it("begins without rings, and whoever goes by the keyboard has them from the first Tab", () => {
  expect(root.dataset.by).toBe("pointer");
  key("Tab");
  expect(root.dataset.by).toBe("keys");
  press();
  expect(root.dataset.by).toBe("pointer");
  key("ArrowDown");
  expect(root.dataset.by).toBe("keys");
});

it("writing is not going by the keyboard, leaving the field with Tab is", () => {
  document.body.innerHTML = "<textarea></textarea>";
  const field = document.querySelector("textarea")!;
  for (const k of ["a", "Enter", "ArrowLeft", "Home", "Escape"]) key(k, field);
  key("End", document.body, { ctrlKey: true });
  expect(root.dataset.by).toBe("pointer");
  key("Tab", field);
  expect(root.dataset.by).toBe("keys");
});

it("the rule takes the colour of every ring, and not the ring itself", () => {
  const sheet = readFileSync("src/ui/ring.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
  expect(sheet.trim()).toBe(':root[data-by="pointer"] :focus-visible { outline-color: transparent !important; }');
});
