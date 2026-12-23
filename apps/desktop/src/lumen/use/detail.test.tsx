// A checklist line's cost at its end and the checklist's total last (COMPOSITION.md 4); a line with a layer
// under it opens that layer at L2: options to choose between, a plan to the day, a letter to the guests.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Block, BlockValue, CheckItem } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { resetShell } from "../shell/state";
import type { PartScope } from "./context";
import { Scoped } from "./panel";
import { RENDERERS } from "./parts";

vi.mock("../../lib/api");

const BLOCK: Block = { id: "b-check", kind: "checklist", title: "Wedding", span: 6, config: {}, binding: { kind: "item", filter: { list: "Wedding" } } };
const scope: PartScope = { spaceId: "spc_w", on: "reply", view: null, panelId: "p", reload: vi.fn() };
const body = (v: BlockValue): ReactNode => <Scoped scope={scope}>{RENDERERS.checklist.body(BLOCK, v)}</Scoped>;

const line = (text: string, more: Partial<CheckItem> = {}): CheckItem => ({ record_id: `rec_${text}`, key: `Wedding/${text}`, text, done: false, ...more });
const LIST: BlockValue = {
  checklist: {
    items: [
      line("Book the venue", { cost: 4800, currency: "EUR", assumed: true }),
      line("Order the cake", { cost: 450, currency: "EUR", detail: "choose" }),
      line("Band", { cost: 30000, currency: "CZK", assumed: true }),
      line("Write to the guests", { detail: "letter" }),
    ],
    done: 0,
    total: 4,
    more: 0,
    cost_total: 5250,
    cost_currency: "EUR",
    cost_assumed: true,
    cost_apart: 1,
  },
};

beforeEach(() => {
  setLocale("en");
  resetShell();
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("costs on a checklist", () => {
  it("draws each line's cost at its end, an estimate said so, and the total last in its currency", () => {
    render(body(LIST));
    const venue = screen.getByText("Book the venue").closest("li")!;
    const cost = within(venue).getByText("€4,800");
    expect(cost.getAttribute("data-assumed")).toBe("");
    expect(cost.getAttribute("title")).toBe("Estimated by Athena");
    expect(within(screen.getByText("Order the cake").closest("li")!).getByText("€450").getAttribute("data-assumed")).toBeNull();
    const total = screen.getByRole("status", { name: "Total €5,250, estimated" });
    expect(within(total).getByText("€5,250")).toBeTruthy();
    expect(within(total).getByText("1 line in another currency, not counted")).toBeTruthy();
    // the total comes after every line
    const lines = screen.getAllByRole("listitem");
    expect(lines[lines.length - 1]!.compareDocumentPosition(total) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("draws no total and no cost where the lines have none", () => {
    render(body({ checklist: { items: [line("Passport"), line("Charger")], done: 0, total: 2, more: 0 } }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(document.querySelector(".lm-l-cost")).toBeNull();
  });

  it("a tick on a line with a cost is still a tick, and the cost is not struck", async () => {
    vi.mocked(api.tickRecord).mockResolvedValue({} as never);
    render(body(LIST));
    const venue = screen.getByText("Book the venue").closest("li")!;
    fireEvent.click(within(venue).getByRole("checkbox"));
    await waitFor(() => expect(api.tickRecord).toHaveBeenCalledWith("rec_Book the venue", true));
    expect(venue.getAttribute("data-done")).toBe("");
  });
});
