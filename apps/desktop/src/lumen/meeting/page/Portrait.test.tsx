// A picture of her on the stage: an empty sheet first, then the picture with its price, and its address is given back.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createView } from "../view";
import { Portrait } from "./Portrait";

beforeEach(() => {
  Object.assign(URL, { createObjectURL: vi.fn(() => "blob:her"), revokeObjectURL: vi.fn() });
});
afterEach(cleanup);

it("stands there while it is drawn, and as long as it is shown", () => {
  const view = createView();
  render(<Portrait view={view} />);
  expect(screen.queryByRole("figure")).toBeNull();
  act(() => view.setState({ picture: { image: null, says: "" } }));
  expect(screen.getByRole("figure").dataset.here).toBeUndefined();
  expect(screen.queryByRole("img")).toBeNull();
  act(() => view.setState({ picture: { image: new Blob(["x"]), says: "Drawn by ChatGPT in 41 s · on my plan" } }));
  expect(screen.getByRole<HTMLImageElement>("img", { name: "Athena, drawn by herself" }).src).toBe("blob:her");
  expect(screen.getByRole("figure").textContent).toBe("Drawn by ChatGPT in 41 s · on my plan");
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  act(() => view.setState({ picture: null }));
  expect(screen.queryByRole("figure")).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:her");
});
