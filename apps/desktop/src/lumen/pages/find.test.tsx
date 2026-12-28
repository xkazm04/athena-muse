// Find on a project's page: what was typed is looked up in the service, and a press or Enter opens the record on the page.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { PageFound } from "../../lib/contract";
import { Find } from "./Find";

const found: PageFound[] = [
  { of: "bill:one", title: "Flour", kind: "Bill", opens: false },
  { of: "recipe:rye", title: "Rye bread", kind: "Recipe", opens: true },
  { of: "recipe:oat", title: "Oat bars", kind: "Recipe", field: "needs", text: "rye flour", opens: true },
];
afterEach(() => (cleanup(), vi.restoreAllMocks()));

it("opens what was found by hand and by keyboard, and never what the page does not have", async () => {
  const ask = vi.spyOn(api, "findOnPage").mockResolvedValue(found), onOpen = vi.fn(), onClose = vi.fn();
  render(<Find space="sp_1" onOpen={onOpen} onClose={onClose} />);
  const box = screen.getByRole("combobox");
  fireEvent.change(box, { target: { value: " rye " } });
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));
  expect(ask).toHaveBeenCalledWith("sp_1", "rye");
  expect(screen.getByText("needs: rye flour")).toBeTruthy();
  fireEvent.click(screen.getByText("Flour"));
  expect(onOpen).not.toHaveBeenCalled();
  fireEvent.keyDown(box, { key: "ArrowUp" });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(onOpen).toHaveBeenLastCalledWith("record:recipe:rye");
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(onOpen).toHaveBeenLastCalledWith("record:recipe:oat");
  expect(onClose).toHaveBeenCalledTimes(2);
});
it("says when there is nothing, and closes on Escape", async () => {
  vi.spyOn(api, "findOnPage").mockResolvedValue([]);
  const onClose = vi.fn();
  render(<Find space="sp_1" onOpen={vi.fn()} onClose={onClose} />);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "xyz" } });
  await screen.findByText("Nothing here holds these words.");
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
  expect(onClose).toHaveBeenCalled();
});
