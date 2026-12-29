import { expect, test } from "vitest";
import { written } from "./written";
test("words that are laid out nowhere stand nowhere, and nothing is thrown", () => {
  const el = document.createElement("p");
  el.textContent = "Hello";
  expect(written(el)).toBeNull();
});
