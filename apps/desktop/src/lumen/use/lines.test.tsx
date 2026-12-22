// A table the person sorts by any head, a checklist whose ticks are kept and taken back, and a timeline in
// order with today among its dated steps: what a real model wrote as markdown, drawn from records.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Block, BlockKind, BlockValue, RecordItem } from "../../lib/contract";
import { setLocale } from "../locale/t";
import type { PartScope } from "./context";
import { Scoped } from "./panel";
import { RENDERERS, stateOf } from "./parts";

vi.mock("../../lib/api");

const block = (kind: BlockKind): Block => ({ id: `b-${kind}`, kind, title: `The ${kind}`, span: 6, config: {}, binding: { kind: "item", filter: { list: "L" } } });
const scope: PartScope = { spaceId: "spc_w", on: "reply", view: null, panelId: "p", reload: vi.fn() };
const body = (b: Block, v: BlockValue): ReactNode => <Scoped scope={scope}>{RENDERERS[b.kind].body(b, v)}</Scoped>;

const TABLE: BlockValue = {
  table: {
    columns: ["text", "€"],
    heads: ["Item", "€"],
    rows: [
      { record_id: "r1", cells: ["Venue", 8800], assumed: true },
      { record_id: "r2", cells: ["Rings", 900], assumed: true },
      { record_id: "r3", cells: ["Cake", null] },
    ],
    more: 0,
  },
  assumed: 2,
};

const item = (key: string, done: boolean): RecordItem => ({ id: `rec_${key}`, space_id: "spc_w", kind: "item", key, rev: 2, body: { list: "L", text: key, done }, by: "person", created: "2026-12-22T10:00:00Z" });

beforeEach(() => {
  setLocale("en");
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("a table", () => {
  it("sorts by the head the person picks, figures before words and nothing last, and back", () => {
    render(body(block("table"), TABLE));
    const firsts = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0]!.textContent);
    expect(firsts()).toEqual(["Venue", "Rings", "Cake"]); // the rows' own order first
    fireEvent.click(screen.getByRole("button", { name: "€" }));
    expect(firsts()).toEqual(["Rings", "Venue", "Cake"]);
    expect(screen.getByRole("columnheader", { name: "€" }).getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(screen.getByRole("button", { name: "€" }));
    expect(firsts()).toEqual(["Venue", "Rings", "Cake"]);
    fireEvent.click(screen.getByRole("button", { name: "Item" }));
    expect(firsts()).toEqual(["Cake", "Rings", "Venue"]);
    expect(screen.getByText("8,800")).toBeTruthy(); // a figure in the reader's own grouping
    expect(screen.getAllByTitle("Assumed by Athena")).toHaveLength(2);
  });

  it("names a field by its word when it has no head of its own, and says when it holds nothing", () => {
    render(body(block("table"), { table: { columns: ["title"], heads: ["title"], rows: [{ record_id: "r", cells: ["Flat A"] }], more: 0 } }));
    expect(screen.getByRole("button", { name: "Title" })).toBeTruthy();
    expect(stateOf(block("table"), { table: { columns: ["text"], heads: ["text"], rows: [], more: 0 } }, undefined).state).toBe("empty");
  });
});

describe("a checklist", () => {
  const LIST: BlockValue = {
    checklist: {
      items: [
        { record_id: "rec_a", key: "L/Payslips", text: "Payslips", done: false, when: "by March" },
        { record_id: "rec_b", key: "L/Statements", text: "Statements", done: false },
      ],
      done: 0,
      total: 2,
      more: 0,
    },
  };

  it("keeps a tick as the person makes it, takes it back on a second tick, and reads the ticks kept since", async () => {
    vi.mocked(api.spaceRecords).mockResolvedValue([item("L/Statements", true)]);
    vi.mocked(api.tickRecord).mockResolvedValue(item("L/Payslips", true));
    render(body(block("checklist"), LIST));
    const statements = screen.getByRole("checkbox", { name: "Statements" }) as HTMLInputElement;
    await waitFor(() => expect(statements.checked).toBe(true)); // ticked since the part was drawn
    const payslips = screen.getByRole("checkbox", { name: /Payslips/ }) as HTMLInputElement;
    await act(async () => fireEvent.click(payslips));
    expect(payslips.checked).toBe(true);
    expect(api.tickRecord).toHaveBeenCalledWith("rec_a", true);
    await act(async () => fireEvent.click(payslips));
    expect(payslips.checked).toBe(false);
    expect(api.tickRecord).toHaveBeenLastCalledWith("rec_a", false);
    expect(api.spaceRecords).toHaveBeenCalledWith("spc_w", "item");
  });

  it("takes a tick back and says so when it was not kept", async () => {
    vi.mocked(api.tickRecord).mockRejectedValue(new Error("down"));
    render(body(block("checklist"), LIST));
    const payslips = screen.getByRole("checkbox", { name: /Payslips/ }) as HTMLInputElement;
    await act(async () => fireEvent.click(payslips));
    await waitFor(() => expect(payslips.checked).toBe(false));
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});

describe("a timeline", () => {
  it("marks today among dated steps, and reads words as they were written", () => {
    const steps: BlockValue = {
      timeline: {
        dated: true,
        more: 0,
        steps: [
          { record_id: "s1", text: "Book the venue", when: "2020-01-10", at: "2020-01-10T00:00:00Z" },
          { record_id: "s2", text: "Send invitations", when: "2099-06-01", at: "2099-06-01T00:00:00Z" },
        ],
      },
    };
    render(body(block("timeline"), steps));
    const lines = screen.getAllByRole("listitem").map((l) => l.textContent);
    expect(lines[1]).toBe("Today");
    expect(lines[0]).toContain("Book the venue");
    cleanup();
    render(body(block("timeline"), { timeline: { dated: false, more: 0, steps: [{ record_id: "s", text: "Book flights", when: "Now to January" }] } }));
    expect(screen.getByText("Now to January")).toBeTruthy();
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("keeps no room for a when that no step has", () => {
    // Sonnet's wedding plan (22 Dec 2026): eight steps in order, none dated, each set off by an empty column.
    const { container } = render(body(block("timeline"), { timeline: { dated: false, more: 0, steps: [{ record_id: "a", text: "Shortlist venues" }, { record_id: "b", text: "Book the caterer" }] } }));
    expect(container.querySelectorAll(".lm-l-when")).toHaveLength(0);
    expect(container.querySelector("ol")!.hasAttribute("data-undated")).toBe(true);
  });
});
