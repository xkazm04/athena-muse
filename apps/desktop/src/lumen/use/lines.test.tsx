// A table the person sorts by any head, a checklist whose ticks are kept and taken back, and a timeline in
// order with today among its dated steps: what a real model wrote as markdown, drawn from records.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { LINES_MAX, type Block, type BlockKind, type BlockValue, type RecordItem } from "../../lib/contract";
import { setLocale } from "../locale/t";
import type { PartScope } from "./context";
import { Scoped } from "./panel";
import { daysTo, figureLike, ledgerOf, timeOf } from "./lines";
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
    expect(screen.getByText("€8,800")).toBeTruthy(); // a figure in the reader's own grouping, as money: its head names "€"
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
    cleanup();
    // a step dated today is still to come: it stands after the mark, not faded above it (UI night: tonight's
    // dinner shown as past)
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const tonight: BlockValue = {
      timeline: {
        dated: true,
        more: 0,
        steps: [
          { record_id: "y", text: "Shop", when: "2020-01-10", at: "2020-01-10T00:00:00Z" },
          { record_id: "t", text: "Tonight's dinner", when: iso, at: `${iso}T00:00:00Z` },
        ],
      },
    };
    render(body(block("timeline"), tonight));
    const marked = screen.getAllByRole("listitem");
    expect(marked.map((l) => l.textContent)[1]).toBe("Today");
    expect(marked[2]!.hasAttribute("data-past")).toBe(false);
  });

  it("keeps no room for a when that no step has", () => {
    // Sonnet's wedding plan (22 Dec 2026): eight steps in order, none dated, each set off by an empty column.
    const { container } = render(body(block("timeline"), { timeline: { dated: false, more: 0, steps: [{ record_id: "a", text: "Shortlist venues" }, { record_id: "b", text: "Book the caterer" }] } }));
    expect(container.querySelectorAll(".lm-l-when")).toHaveLength(0);
    expect(container.querySelector("ol")!.hasAttribute("data-undated")).toBe(true);
  });
});

// ---------- a part drawn for its situation (Block.variant; ADR NEXT-a in docs/features/lumen.md) ----------

const as = (kind: BlockKind, variant: Block["variant"]): Block => ({ ...block(kind), variant });
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ record_id: `r${i}`, cells: [`Line ${i + 1}`, (i + 1) * 10] as (string | number)[] }));

describe("a table as a ledger", () => {
  it("sets figures to the end and works out their sum under them, the rows above still sorted by any head", () => {
    const { container } = render(body(as("table", "ledger"), TABLE));
    expect(container.querySelector(".lm-l-table")!.getAttribute("data-variant")).toBe("ledger");
    const foot = container.querySelector("tfoot tr")!;
    expect(foot.getAttribute("data-sum")).toBe("worked");
    expect([...foot.querySelectorAll("td")].map((c) => c.textContent)).toEqual(["Sum", "€9,700"]); // the cake not priced yet counts as none
    expect(screen.getByRole("columnheader", { name: "€" }).hasAttribute("data-figure")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "€" }));
    const firsts = [...container.querySelectorAll("tbody tr")].map((r) => r.querySelector("td")!.textContent);
    expect(firsts).toEqual(["Rings", "Venue", "Cake"]);
    expect(container.querySelector("tfoot td")!.textContent).toBe("Sum"); // the sum stays under them
  });

  it("keeps a total she wrote as the sum when it is one, and draws it under the rule, out of the sort", () => {
    // Sonnet's wedding budget (22 Dec 2026): a per-guest column only some lines fill, and a "Total" row
    // of 18,000 that leaves it empty and equals the lines above
    const wedding: BlockValue = {
      table: {
        columns: ["text", "Per guest (€)", "Total (€)"],
        heads: ["Item", "Per guest (€)", "Total (€)"],
        rows: [
          { record_id: "a", cells: ["Food", 90, 8100] },
          { record_id: "b", cells: ["Drinks", 35, 3150] },
          { record_id: "c", cells: ["Venue hire", null, 6750] },
          { record_id: "t", cells: ["Total", null, 18000] },
        ],
        more: 0,
      },
    };
    const { container } = render(body(as("table", "ledger"), wedding));
    expect(container.querySelectorAll("tbody tr")).toHaveLength(3);
    const foot = container.querySelector("tfoot tr")!;
    expect(foot.getAttribute("data-sum")).toBe("given");
    expect(foot.textContent).toBe("Total€18,000");
    cleanup();
    // a last row that is not the sum is a line like the others, and the sum is worked out under it
    const off = render(body(as("table", "ledger"), { table: { ...wedding.table!, rows: [...wedding.table!.rows.slice(0, 3), { record_id: "t", cells: ["Cake", null, 400] }] } }));
    expect(off.container.querySelectorAll("tbody tr")).toHaveLength(4);
    expect(off.container.querySelector("tfoot tr")!.getAttribute("data-sum")).toBe("worked");
    expect(off.container.querySelector("tfoot td:last-child")!.textContent).toBe("€18,400");
  });

  it("reads her total wherever it stands: the rows after it are worked from it, drawn under it and never summed", () => {
    // Sonnet's Arabic week of dinners (threads, 23 Dec 2026): five costs, her estimated total of 82, then
    // what is left of the €90 limit. Read as a last-row total only, it was summed with both: 172.
    const dinners: BlockValue = {
      table: {
        columns: ["text", "التكلفة التقديرية (€)"],
        heads: ["الفئة", "التكلفة التقديرية (€)"],
        rows: [
          { record_id: "a", cells: ["اللحوم والدواجن", 28], assumed: true },
          { record_id: "b", cells: ["الخضار والفواكه الطازجة", 20], assumed: true },
          { record_id: "c", cells: ["الألبان والبيض والأجبان", 14], assumed: true },
          { record_id: "d", cells: ["الأرز والمعكرونة والخبز", 10], assumed: true },
          { record_id: "e", cells: ["البقوليات والمعلبات والتوابل", 10], assumed: true },
          { record_id: "t", cells: ["المجموع التقديري", 82], assumed: true },
          { record_id: "l", cells: ["المتبقي من حد 90 يورو", 8], assumed: true },
        ],
        more: 0,
      },
      assumed: 7,
    };
    const ledger = ledgerOf(dinners.table!)!;
    expect(ledger.given?.record_id).toBe("t");
    expect(ledger.after.map((r) => r.record_id)).toEqual(["l"]);
    expect(ledger.body.map((r) => r.record_id)).toEqual(["a", "b", "c", "d", "e"]);
    const { container } = render(body(as("table", "ledger"), dinners));
    expect(container.querySelectorAll("tbody tr")).toHaveLength(5);
    const foot = [...container.querySelectorAll("tfoot tr")];
    expect(foot.map((r) => r.getAttribute("data-sum"))).toEqual(["given", "after"]); // no sum of her own added
    expect(foot.map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent))).toEqual([
      ["المجموع التقديري", "€82"],
      ["المتبقي من حد 90 يورو", "€8"],
    ]);
    expect(container.textContent).not.toContain("172");
    cleanup();
    // in English: a budget with its total and a per-head line after it, sorted by a head, the foot stays
    const budget: BlockValue = {
      table: {
        columns: ["text", "€"],
        heads: ["Item", "€"],
        rows: [
          { record_id: "a", cells: ["Venue", 3000] },
          { record_id: "b", cells: ["Food", 6300] },
          { record_id: "c", cells: ["Music", 900] },
          { record_id: "t", cells: ["Total", 10200] },
          { record_id: "h", cells: ["Per guest, 90 guests", 113] },
        ],
        more: 0,
      },
    };
    const en = render(body(as("table", "ledger"), budget));
    fireEvent.click(screen.getByRole("button", { name: "€" }));
    expect([...en.container.querySelectorAll("tbody tr")].map((r) => r.querySelector("td")!.textContent)).toEqual(["Music", "Venue", "Food"]);
    expect([...en.container.querySelectorAll("tfoot tr")].map((r) => r.textContent)).toEqual(["Total€10,200", "Per guest, 90 guests€113"]);
    cleanup();
    // three small figures where one is the sum of the two above it are lines, not her total
    const small = ledgerOf({ columns: ["text", "days"], heads: ["Item", "Days"], rows: [
      { record_id: "a", cells: ["Coffee", 5] },
      { record_id: "b", cells: ["Milk", 2] },
      { record_id: "c", cells: ["Cups", 7] },
      { record_id: "d", cells: ["Lids", 4] },
    ], more: 0 })!;
    expect(small.given).toBeNull();
    expect(small.sums).toEqual([null, 18]);
  });

  it("draws no sum for a column of figures with none in the lines it sums", () => {
    const table: BlockValue = {
      table: {
        columns: ["text", "Paid (€)", "Due (€)"],
        heads: ["Item", "Paid (€)", "Due (€)"],
        rows: [
          { record_id: "a", cells: ["Venue", null, 3000] },
          { record_id: "b", cells: ["Food", null, 6300] },
          { record_id: "c", cells: ["Music", null, 900] },
        ],
        more: 0,
      },
    };
    expect(ledgerOf(table.table!)!.sums).toEqual([null, null, 10200]);
    const { container } = render(body(as("table", "ledger"), table));
    expect([...container.querySelectorAll("tfoot td")].map((c) => c.textContent)).toEqual(["Sum", "", "€10,200"]);
  });

  it("sums only the rows shown when more were left out, and says so", () => {
    const { container } = render(body(as("table", "ledger"), { table: { columns: ["text", "€"], heads: ["Item", "€"], rows: rows(LINES_MAX), more: 4 } }));
    expect(container.querySelectorAll("tbody tr")).toHaveLength(LINES_MAX);
    expect(container.querySelector("tfoot td")!.textContent).toBe(`Sum of the ${LINES_MAX} shown`);
    expect(container.querySelector("tfoot td + td")!.textContent).toBe("€4,650");
    expect(screen.getByText("4 more not drawn.")).toBeTruthy();
  });

  it("sets figures written with their unit to the end, and sums none of them", () => {
    // Sonnet's café stock (22 Dec 2026): "2.7 kg", "3 days" beside plain numbers; nothing there adds up
    const cafe: BlockValue = {
      table: {
        columns: ["text", "use", "reorder"],
        heads: ["Item", "Daily use", "Reorder at"],
        rows: [
          { record_id: "a", cells: ["Coffee beans", "2.7 kg", "14 kg"] },
          { record_id: "b", cells: ["Takeaway cups", 150, 1200] },
          { record_id: "c", cells: ["Milk", "30 L", "120 L, if use-by and fridge space allow"] },
        ],
        more: 0,
      },
    };
    expect(ledgerOf(cafe.table!)).toMatchObject({ figures: [false, false, false], aligned: [false, true, false] });
    const { container } = render(body(as("table", "ledger"), cafe));
    expect(container.querySelector("tfoot")).toBeNull();
    expect(screen.getByText("2.7 kg").hasAttribute("data-figure")).toBe(true);
    expect(screen.getByText("14 kg").hasAttribute("data-figure")).toBe(false); // a column with words in it stays as written
    expect(screen.getByText("1,200").hasAttribute("data-figure")).toBe(false); // its numbers too
    expect(figureLike("Coffee beans")).toBe(false);
  });

  it("draws as today's table with no variant, and as plain", () => {
    for (const v of [undefined, "plain"] as const) {
      const { container } = render(body(as("table", v), TABLE));
      expect(container.querySelector(".lm-l-table")!.getAttribute("data-variant")).toBe("plain");
      expect(container.querySelector("tfoot")).toBeNull();
      cleanup();
    }
  });
});

describe("a table as cards", () => {
  it("draws each row as a card named by its first cell, sorted by the heads above them", () => {
    const { container } = render(body(as("table", "cards"), TABLE));
    const names = () => [...container.querySelectorAll(".lm-l-card > b")].map((b) => b.textContent);
    expect(names()).toEqual(["Venue", "Rings", "Cake"]);
    expect(container.querySelector(".lm-l-card dt")!.textContent).toBe("€");
    const by = screen.getByRole("group", { name: "Sort by" });
    fireEvent.click(within(by).getByRole("button", { name: "€" }));
    expect(names()).toEqual(["Rings", "Venue", "Cake"]);
    expect(within(by).getByRole("button", { name: "€" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(by).getByRole("button", { name: "Item" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getAllByTitle("Assumed by Athena")).toHaveLength(2);
  });

  it("draws LINES_MAX cards and says how many more there are; holds nothing when the table is empty", () => {
    const { container } = render(body(as("table", "cards"), { table: { columns: ["text", "€"], heads: ["Item", "€"], rows: rows(LINES_MAX), more: 2 } }));
    expect(container.querySelectorAll(".lm-l-card")).toHaveLength(LINES_MAX);
    expect(screen.getByText("2 more not drawn.")).toBeTruthy();
    expect(stateOf(as("table", "cards"), { table: { columns: ["text"], heads: ["Item"], rows: [], more: 0 } }, undefined).state).toBe("empty");
  });
});

describe("a checklist as steps or in groups", () => {
  const LONG: BlockValue = {
    checklist: {
      items: [
        { record_id: "rec_a", key: "L/Flights", text: "Flights", done: true, group: "Now" },
        { record_id: "rec_b", key: "L/Rooms", text: "Rooms", done: false, group: "Now" },
        { record_id: "rec_c", key: "L/Rail", text: "Rail pass", done: false },
        { record_id: "rec_d", key: "L/Tickets", text: "Park tickets", done: false, group: "Later" },
      ],
      done: 1,
      total: 4,
      more: 0,
    },
  };

  it("numbers the steps and says how far along they are, a tick counting at once", async () => {
    vi.mocked(api.tickRecord).mockResolvedValue(item("L/Rooms", true));
    const { container } = render(body(as("checklist", "steps"), LONG));
    expect(container.querySelector(".lm-l-checks")!.getAttribute("data-variant")).toBe("steps");
    expect(screen.getByRole("status", { name: "1 of 4 ticked" })).toBeTruthy();
    expect([...container.querySelectorAll(".lm-l-n")].map((n) => n.textContent)).toEqual(["1", "2", "3", "4"]);
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: /Rooms/ })));
    expect(screen.getByRole("status", { name: "2 of 4 ticked" })).toBeTruthy();
    expect(api.tickRecord).toHaveBeenCalledWith("rec_b", true);
  });

  it("heads each group as she named it, in the order each first comes, the lines without one last", async () => {
    vi.mocked(api.tickRecord).mockResolvedValue(item("L/Tickets", true));
    const { container } = render(body(as("checklist", "groups"), LONG));
    const heads = () => [...container.querySelectorAll(".lm-l-group h4")].map((h) => h.textContent);
    expect(heads()).toEqual(["Now1 of 2", "Later0 of 1", "Other0 of 1"]);
    expect(container.querySelector(".lm-l-group:last-of-type")!.hasAttribute("data-none")).toBe(true);
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: /Park tickets/ })));
    expect(heads()[1]).toBe("Later1 of 1");
  });

  it("draws as today's list when no line has a group, and draws LINES_MAX lines with the rest counted", () => {
    const items = Array.from({ length: LINES_MAX }, (_, i) => ({ record_id: `rec_${i}`, key: `L/${i}`, text: `Line ${i}`, done: false }));
    const { container } = render(body(as("checklist", "groups"), { checklist: { items, done: 0, total: LINES_MAX + 6, more: 6 } }));
    expect(container.querySelector(".lm-l-checks")!.getAttribute("data-variant")).toBe("plain");
    expect(container.querySelectorAll("li")).toHaveLength(LINES_MAX);
    expect(screen.getByText("6 more not drawn.")).toBeTruthy();
    cleanup();
    render(body(as("checklist", "steps"), { checklist: { items, done: 0, total: LINES_MAX + 6, more: 6 } }));
    expect(screen.getByRole("status", { name: `0 of ${LINES_MAX + 6} ticked` })).toBeTruthy();
    expect(stateOf(as("checklist", "steps"), { checklist: { items: [], done: 0, total: 0, more: 0 } }, undefined).state).toBe("empty");
  });
});

describe("a timeline as a route, a schedule or milestones", () => {
  const dayFromNow = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { when: iso, at: `${iso}T00:00:00Z` };
  };

  it("marks a route's first and last stops as its ends, and leaves the last open when more follow", () => {
    const steps = [
      { record_id: "a", text: "Land in Tokyo", when: "Thu 1 Apr" },
      { record_id: "b", text: "Ueno", when: "Fri 2 Apr" },
      { record_id: "c", text: "Fly home from Osaka", when: "Wed 14 Apr" },
    ];
    const { container } = render(body(as("timeline", "route"), { timeline: { dated: false, more: 0, steps } }));
    const ends = () => [...container.querySelectorAll("li")].map((l) => l.getAttribute("data-end"));
    expect(ends()).toEqual(["from", null, "to"]);
    expect(screen.getByText("Thu 1 Apr")).toBeTruthy();
    cleanup();
    const more = render(body(as("timeline", "route"), { timeline: { dated: false, more: 3, steps } }));
    expect([...more.container.querySelectorAll("li")].map((l) => l.getAttribute("data-end"))).toEqual(["from", null, null]);
    expect(screen.getByText("3 more not drawn.")).toBeTruthy();
  });

  it("sets a schedule's times in their own column and names its one day", () => {
    const steps = [
      { record_id: "a", text: "Ceremony", when: "2027-09-12 14:00", at: "2027-09-12T14:00:00Z" },
      { record_id: "b", text: "Dinner", when: "2027-09-12 18:30", at: "2027-09-12T18:30:00Z" },
    ];
    const { container } = render(body(as("timeline", "schedule"), { timeline: { dated: true, more: 0, steps } }));
    expect([...container.querySelectorAll(".lm-l-time")].map((c) => c.textContent)).toEqual(["14:00", "18:30"]);
    expect(container.querySelector(".lm-l-day")!.textContent).toMatch(/^One day: /);
    cleanup();
    // words that name no time stand as written, and steps over several days name no one day
    const words = render(body(as("timeline", "schedule"), { timeline: { dated: false, more: 0, steps: [{ record_id: "a", text: "Lunch", when: "Midday" }] } }));
    expect(words.container.querySelector(".lm-l-time")!.textContent).toBe("Midday");
    expect(words.container.querySelector(".lm-l-day")).toBeNull();
    expect(timeOf({ record_id: "x", text: "", when: "from 9 am" })).toBe("9 am");
    // a day that names no time is written as every other day is, never as the ISO it came in (UI night,
    // zz-dinner: "2026-12-24")
    expect(timeOf({ record_id: "x", text: "", when: "2026-12-24" })).toBe("Dec 24");
  });

  it("tells each milestone's distance from today, lights the next one and marks the ones gone by", () => {
    const steps = [
      { record_id: "a", text: "Offer accepted", ...dayFromNow(-3) },
      { record_id: "b", text: "Valuation", ...dayFromNow(0) },
      { record_id: "c", text: "Sign the mortgage", ...dayFromNow(12) },
      { record_id: "d", text: "Ask the bank", when: "Early January" },
    ];
    const { container } = render(body(as("timeline", "milestones"), { timeline: { dated: true, more: 0, steps } }));
    expect([...container.querySelectorAll(".lm-l-rel")].map((r) => r.textContent)).toEqual(["3 days ago", "Today", "in 12 days"]);
    const li = [...container.querySelectorAll("li")];
    expect(li[0]!.hasAttribute("data-past")).toBe(true);
    expect(li[1]!.hasAttribute("data-next")).toBe(true);
    expect(li[3]!.textContent).toContain("Early January");
    expect(daysTo(dayFromNow(12).at)).toBe(12);
  });

  it("reads a day and a range of days written as ISO as other days are shown, and leaves what it cannot read as written", () => {
    // the threads walk's trip (23 Dec 2026): "2027-04-07–09" drawn raw beside "Apr 6"
    const steps = [
      { record_id: "a", text: "Tokyo", when: "2027-04-06", at: "2027-04-06T00:00:00Z" },
      { record_id: "b", text: "Hakone", when: "2027-04-07–09" },
      { record_id: "c", text: "Kyoto", when: "2027-04-28–05-02" },
      { record_id: "d", text: "Osaka", when: "2027-12-30 – 2028-01-02" },
      { record_id: "e", text: "Nara", when: "2027-04-11/2027-04-13" },
      { record_id: "f", text: "Kobe", when: "2027-04-31–33" },
      { record_id: "g", text: "Nikko", when: "2027-04-09–07" },
      { record_id: "h", text: "Home", when: "Early May" },
    ];
    const whens = (c: HTMLElement) => [...c.querySelectorAll(".lm-l-when")].map((w) => w.textContent!.replace(/\s/g, " "));
    const expected = ["Apr 6", "Apr 7 – 9", "Apr 28 – May 2", "Dec 30, 2027 – Jan 2, 2028", "Apr 11 – 13", "2027-04-31–33", "2027-04-09–07", "Early May"];
    for (const v of ["plain", "route", "milestones"] as const) {
      const { container } = render(body(as("timeline", v), { timeline: { dated: false, more: 0, steps } }));
      expect(whens(container)).toEqual(expected);
      cleanup();
    }
    setLocale("ar");
    const ar = render(body(as("timeline", "route"), { timeline: { dated: false, more: 0, steps: steps.slice(1, 2) } }));
    expect(whens(ar.container)).toEqual(["7–9 أبريل"]);
    cleanup();
    setLocale("en");
    // a range's milestone counts the days to its first day
    const start = dayFromNow(12).when;
    const end = dayFromNow(14).when;
    const ms = render(body(as("timeline", "milestones"), { timeline: { dated: false, more: 0, steps: [{ record_id: "a", text: "Hakone", when: `${start}–${end}` }] } }));
    expect(ms.container.querySelector(".lm-l-rel")!.textContent).toBe("in 12 days");
  });

  it("draws as today's timeline with no variant, and holds nothing when there are no steps", () => {
    const { container } = render(body(as("timeline", undefined), { timeline: { dated: false, more: 0, steps: [{ record_id: "a", text: "Book" }] } }));
    expect(container.querySelector(".lm-l-steps")!.getAttribute("data-variant")).toBe("plain");
    for (const v of ["route", "schedule", "milestones"] as const) expect(stateOf(as("timeline", v), { timeline: { dated: false, more: 0, steps: [] } }, undefined).state).toBe("empty");
  });
});
