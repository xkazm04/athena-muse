// A page being filled: what is in and how much of it is a draft, one question at a time, and where a line comes from.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Fill, FillSure, OwnField, OwnSet, PageRecord } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { Filling, type FillingProps } from "./Filling";
import { valueWords } from "./saying";
import { Whence } from "./Whence";

const own: OwnSet = {
  rev: 1,
  language: "en",
  kinds: [
    {
      key: "person",
      name: "person",
      plural: "people",
      title: "name",
      fields: [
        { key: "name", label: "name", type: "words" },
        { key: "paid", label: "paid", type: "yes_no" },
        { key: "cost", label: "cost", type: "money", unit: "EUR" },
        { key: "on", label: "day", type: "day" },
        { key: "state", label: "how it stands", type: "choice", choices: ["to do", "done"], start: "to do" },
      ],
    },
  ],
  values: [{ key: "price", label: "price of a place", type: "money", unit: "EUR" }],
  figures: [],
  lists: [],
};
const paid: FillSure = { record: "person:anna", field: "paid", says: true, origin: "person", at: "t3.2", why: "relied", name: "Anna", label: "paid" };
const moved: FillSure = { record: "person:ben", field: "on", says: "2027-02-27", origin: "file:f1", at: "l2", why: "differs", name: "Ben", label: "day", now: "2027-02-20", file: "hall.txt" };
const fill = (over: Partial<Fill> = {}): Fill => ({
  space_id: "spc_a",
  state: "done",
  parts: [{ kind: "person", state: "filled", lines: 12, assumed: 9, read: 2 }],
  asks: [],
  said: [{ at: "t3.2", words: "Anna has paid.", asked: "Who takes part?" }],
  started: "2027-01-11T10:00:00Z",
  ...over,
});
const show = (f: Fill) => {
  const on = { onValue: vi.fn(async () => undefined), onFile: vi.fn(), onStop: vi.fn(), onGo: vi.fn(), onSure: vi.fn(async () => undefined), onShow: vi.fn() } satisfies Partial<FillingProps>;
  render(<Filling fill={f} own={own} {...on} />);
  return on;
};

afterEach(() => {
  cleanup();
  setLocale("en");
});

describe("what is in", () => {
  it("says how much of it is a draft and how much stood in a file", () => {
    show(fill());
    expect(screen.getByRole("heading", { name: "12 lines are in" })).toBeTruthy();
    expect(screen.getByText(/^9 of them hold a draft/)).toBeTruthy();
    expect(screen.getByText("9 are drafts · 2 from your files")).toBeTruthy();
  });

  it("goes on with the window closed and can be stopped; stopped, it says why and goes on", () => {
    const on = show(fill({ state: "running" }));
    expect(screen.getByText(/close the window/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(on.onStop).toHaveBeenCalled();
    cleanup();
    const again = show(fill({ state: "stopped", reason_code: { code: "fill.stopped.closed", values: {} } }));
    expect(screen.getByText("Athena was closed before this was done. What is in stays.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    expect(again.onGo).toHaveBeenCalled();
  });

  it("says in a sentence that a part is empty", () => {
    show(fill({ parts: [{ kind: "person", state: "ask", lines: 0, assumed: 0, reason_code: { code: "fill.part.none", values: {} } }] }));
    expect(screen.getByText("Nothing was said about this yet.")).toBeTruthy();
  });
});

describe("what only they can say", () => {
  it("asks one thing at a time, with their own sentence beside it", async () => {
    const on = show(fill({ sure: [paid, moved], asks: [{ value: "price", label: "price of a place", by: ["type", "file"] }] }));
    expect(screen.getByText("paid: Yes")).toBeTruthy();
    expect(screen.getByText("Anna has paid.")).toBeTruthy();
    expect(screen.getByText("Who takes part?")).toBeTruthy();
    expect(screen.queryByText("price of a place")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Yes, it is so" }));
    await waitFor(() => expect(on.onSure).toHaveBeenCalledWith(paid, true));
    fireEvent.click(screen.getByRole("button", { name: "The next one first" }));
    expect(screen.getByText("hall.txt says so. Here it says February 20, 2027.", { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See it in the file" }));
    expect(on.onShow).toHaveBeenCalledWith("f1", "l2");
    fireEvent.click(screen.getByRole("button", { name: "Keep February 20, 2027" }));
    await waitFor(() => expect(on.onSure).toHaveBeenLastCalledWith(moved, false));
  });

  it("says why an answer was not kept, and can be asked again", async () => {
    const on = show(fill({ sure: [paid] }));
    on.onSure.mockRejectedValueOnce(new Error("no"));
    fireEvent.click(screen.getByRole("button", { name: "No, leave it out" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Yes, it is so" }).disabled).toBe(false);
  });

  it("takes a value they type as a number, or a file", async () => {
    const on = show(fill({ asks: [{ value: "price", label: "price of a place", by: ["type", "file"] }] }));
    fireEvent.change(screen.getByLabelText("price of a place"), { target: { value: "40.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Put it in" }));
    await waitFor(() => expect(on.onValue).toHaveBeenCalledWith(expect.objectContaining({ value: "price" }), 40.5));
    fireEvent.click(screen.getByRole("button", { name: /It stands in a file/ }));
    expect(on.onFile).toHaveBeenCalled();
  });
});

describe("where a line comes from", () => {
  const record: PageRecord = {
    kind: "person",
    key: "anna",
    fields: { name: "Anna", paid: true, cost: 25, on: "2027-02-20", state: "to do" },
    guessed: ["cost"],
    source: { origin: "person", day: "2027-01-11", at: "t3.2" },
    sources: { on: { origin: "file:f1", day: "2027-01-11", at: "l2" }, state: { origin: "person", day: "2027-01-11" } },
    changed: "2027-01-11",
    turn: 1,
  };
  it("shows their sentence once for all it says, the file, the draft and what nobody said", () => {
    const onShow = vi.fn();
    render(<Whence record={record} own={own} said={fill().said!} files={{ f1: "hall.txt" }} onShow={onShow} />);
    expect(screen.getAllByText("Anna has paid.")).toHaveLength(1);
    expect(screen.getByText("A draft of Athena's. Nobody said it.")).toBeTruthy();
    expect(screen.getByText("Nobody has said otherwise yet.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See it in the file" }));
    expect(onShow).toHaveBeenCalledWith("f1", "l2");
  });

  it("says so when the file is not here any more", () => {
    render(<Whence record={record} own={own} said={[]} files={{}} onShow={() => undefined} />);
    expect(screen.getByText("Read in a file that is not here any more.")).toBeTruthy();
  });
});

it("says how often something comes again in the reader's language", () => {
  const often: OwnField = { key: "often", label: "often", type: "rhythm" };
  expect(["every day", "mon, thu", "every 14 days", "once", "now and then"].map((v) => valueWords(often, v))).toEqual(["every day", "Monday, Thursday", "every 14 days", "once", "now and then"]);
  setLocale("ar");
  expect(valueWords(often, "every 2 weeks")).toBe("كل أسبوعين");
});
