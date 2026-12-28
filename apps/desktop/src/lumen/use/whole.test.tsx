// Lines that do not fit step aside whole (whole.tsx): the character walk's panels cut their last line
// mid-line (02 "Plan to the day", 04 "Booking order", 06 the mortgage list, 26 "Tonight"). Here heights
// are given to the lines (jsdom lays nothing out): a box holds what fits, the rest step aside whole and
// are counted, and "N more" opens the panel, where every line stands again.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Block, BlockValue } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { resetShell, useLayers } from "../shell/state";
import type { PartScope } from "./context";
import { Scoped } from "./panel";
import { RENDERERS } from "./parts";
import { stepAside } from "./whole";

vi.mock("../../lib/api");

/** Heights by what an element is: each line 20, a head or a word line 10, the box `room` tall. */
const HEIGHT: [string, number][] = [
  ["li", 20],
  ["tr", 30],
  ["h4", 10],
  ["p", 10],
  ["button", 10],
];
const asideOf = (e: Element) => !!e.closest("[data-aside]");
const drawn = (box: Element) =>
  [...box.querySelectorAll("*")].reduce((sum, e) => {
    if (asideOf(e)) return sum;
    const tag = e.tagName.toLowerCase();
    // a table's row counts once, its cells not; a list's line once, its words not
    if (e.closest("li") && tag !== "li") return sum;
    if (e.closest("tr") && tag !== "tr") return sum;
    return sum + (HEIGHT.find(([t]) => t === tag)?.[1] ?? 0);
  }, 0);

let room = 0;
const BOXES = ".lm-l-checks, .lm-l-steps, .lm-l-table, .lm-l-cards, .lm-test-box";
const was = {
  client: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight"),
  scroll: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight"),
};
beforeEach(() => {
  setLocale("en");
  resetShell();
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.matches(BOXES) ? Math.min(room, drawn(this)) : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.matches(BOXES) ? drawn(this) : 0;
    },
  });
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  if (was.client) Object.defineProperty(HTMLElement.prototype, "clientHeight", was.client);
  if (was.scroll) Object.defineProperty(HTMLElement.prototype, "scrollHeight", was.scroll);
});

const box = (html: string): HTMLElement => {
  const el = document.createElement("div");
  el.className = "lm-test-box";
  el.innerHTML = html;
  document.body.append(el);
  return el;
};
const standing = (el: HTMLElement) => [...el.querySelectorAll("[data-line]")].filter((l) => !asideOf(l)).map((l) => l.textContent);

describe("lines that do not fit", () => {
  it("step aside whole, the last first, with the words after them; a group goes with its last line", () => {
    const el = box(`
      <section data-line-group><h4>Now</h4><ul><li data-line>a</li><li data-line>b</li></ul></section>
      <section data-line-group><h4>Later</h4><ul><li data-line>c</li><li data-line>d</li><li data-line>e</li></ul></section>
      <button data-whole-more>more</button>
      <p data-line-first>4 more not drawn.</p>`);
    room = 85; // 10 + 40 + 10 + 60 + 10 drawn: the more (10) and a and b (Now's 50) fit
    expect(stepAside(el, el.querySelector("button"))).toBe(3);
    expect(standing(el)).toEqual(["a", "b"]);
    expect(el.querySelectorAll("section")[1]!.hasAttribute("data-aside")).toBe(true);
    expect(el.querySelector("p")!.hasAttribute("data-aside")).toBe(true);
    expect(el.querySelector("button")!.hasAttribute("data-aside")).toBe(false);
    // given the room, every line stands again and the count goes
    room = 500;
    expect(stepAside(el, el.querySelector("button"))).toBe(0);
    expect(standing(el)).toEqual(["a", "b", "c", "d", "e"]);
    expect(el.querySelector("[data-aside]")).toBe(el.querySelector("button"));
  });

  it("set today's mark aside when no line stands after it", () => {
    const el = box(`<ol><li data-line>a</li><li data-line-mark>Today</li><li data-line>b</li><li data-line>c</li></ol><button data-whole-more>more</button>`);
    room = 50; // a and the mark (20 each) and the count
    expect(stepAside(el, el.querySelector("button"))).toBe(2);
    expect(el.querySelector("[data-line-mark]")!.hasAttribute("data-aside")).toBe(true);
  });
});

describe("lines with something that sorts them, and with names", () => {
  const html = `<h4 data-line-tool>Sort by</h4><ul><li data-line>Hakone</li><li data-line>Koyasan</li></ul><p data-line-names>Hakone, Koyasan</p><button data-whole-more>more</button>`;
  const now = (el: HTMLElement) => [...el.querySelectorAll("[data-line], [data-line-names], [data-line-tool], button")].filter((e) => !asideOf(e)).map((e) => e.textContent);

  it("are told by their names, in place of the count and of what sorts them", () => {
    const el = box(html);
    room = 15; // a line is 20, the names 10
    expect(stepAside(el, el.querySelector("button"))).toBe(2);
    expect(now(el)).toEqual(["Hakone, Koyasan"]);
  });

  it("are counted where there is no room for their names either", () => {
    const el = box(html);
    room = 5;
    stepAside(el, el.querySelector("button"));
    expect(now(el)).toEqual(["more"]);
  });

  it("are not told twice: the names are gone as soon as one stands", () => {
    const el = box(html);
    room = 40; // both lines, and what sorts them gives way for them
    expect(stepAside(el, el.querySelector("button"))).toBe(0);
    expect(now(el)).toEqual(["Hakone", "Koyasan"]);
    room = 30; // one line and the count
    expect(stepAside(el, el.querySelector("button"))).toBe(1);
    expect(now(el)).toEqual(["Hakone", "more"]);
    room = 500;
    expect(stepAside(el, el.querySelector("button"))).toBe(0);
    expect(now(el)).toEqual(["Sort by", "Hakone", "Koyasan"]);
  });
});

describe("a part's lines at L0 and at L1", () => {
  const block: Block = { id: "b-c", kind: "checklist", title: "Booking order", span: 4, variant: "groups", config: {}, binding: { kind: "item", filter: { list: "L" } } };
  const value: BlockValue = {
    checklist: {
      items: [
        { record_id: "r1", key: "L/1", text: "Flights", done: false, group: "Now" },
        { record_id: "r2", key: "L/2", text: "Family rooms", done: false, group: "Now" },
        { record_id: "r3", key: "L/3", text: "Rail pass", done: false, group: "Soon" },
        { record_id: "r4", key: "L/4", text: "Park tickets", done: false, group: "Soon" },
      ],
      done: 0,
      total: 4,
      more: 0,
    },
  };
  const scope: PartScope = { spaceId: "spc_t", on: "reply", view: null, panelId: "booking", reload: vi.fn() };

  it("shows the lines that fit whole and a quiet count that opens the panel, where every line stands", async () => {
    room = 75; // Now (10 + 40), Soon's head and one line would be 30 more: Now and the count fit
    render(<Scoped scope={scope}>{RENDERERS.checklist.body(block, value)}</Scoped>);
    const more = screen.getByRole("button", { name: "2 more" });
    expect(more.title).toBe("Open the panel to read every line");
    expect(screen.getByText("Family rooms").closest("[data-aside]")).toBeNull();
    expect(screen.getByText("Rail pass").closest("[data-aside]")).not.toBeNull();
    room = 1000; // opened, the stage gives the part its room
    await act(async () => void fireEvent.click(more));
    expect(useLayers.getState().focused).toBe("booking");
    expect(document.querySelector(".lm-l-checks [data-line][data-aside]")).toBeNull();
    expect(more.hasAttribute("data-aside")).toBe(true);
  });

  it("opened, shows every line however short the stage, with no count: the body scrolls (UI night: \"9 more\" in an opened list)", () => {
    room = 75;
    useLayers.setState({ focused: "booking" });
    render(<Scoped scope={scope}>{RENDERERS.checklist.body(block, value)}</Scoped>);
    expect(document.querySelector(".lm-l-checks [data-line][data-aside]")).toBeNull();
    expect(screen.queryByRole("button", { name: /more$/ })?.hasAttribute("data-aside") ?? true).toBe(true);
  });

  it("keeps a ledger's rows before its head in a short slot, and its sum to the last (threads shot 12)", () => {
    const ledger: Block = { ...block, id: "b-t", kind: "table", variant: "ledger" };
    const budget: BlockValue = {
      table: {
        columns: ["text", "€"],
        heads: ["Item", "€"],
        rows: [
          { record_id: "a", cells: ["Venue hire", 3000] },
          { record_id: "b", cells: ["Catering", 8100] },
          { record_id: "c", cells: ["Music", 900] },
        ],
        more: 0,
      },
    };
    const rows = (c: HTMLElement) => [...c.querySelectorAll("tbody tr")].filter((r) => !asideOf(r)).map((r) => r.querySelector("td")!.textContent);
    // the head (30), three rows (90) and the sum (30) in 80: one row and the sum, the head gone first
    room = 80;
    const { container } = render(<Scoped scope={scope}>{RENDERERS.table.body(ledger, budget)}</Scoped>);
    expect(rows(container)).toEqual(["Venue hire"]);
    expect(asideOf(container.querySelector("thead")!)).toBe(true);
    expect(asideOf(container.querySelector("tfoot tr")!)).toBe(false);
    expect(screen.getByRole("button", { name: "2 more" })).toBeTruthy();
    cleanup();
    // in 40, the sum alone, the count beside its label so it takes no row's room
    room = 40;
    const short = render(<Scoped scope={scope}>{RENDERERS.table.body(ledger, budget)}</Scoped>);
    expect(rows(short.container)).toEqual([]);
    expect([...short.container.querySelectorAll("tfoot td")].map((c) => c.textContent)).toEqual(["Sum3 more", "€12,000"]);
    expect(screen.getByRole("button", { name: "3 more" }).closest("tfoot")).toBeTruthy();
    cleanup();
    // a table's cards step aside the same way, what sorts them (20) before any of them: all three (60) stand
    // in 70, and two and the count (10) in 55
    for (const [given, stand] of [
      [70, 3],
      [55, 2],
    ] as const) {
      room = given;
      const cards = render(<Scoped scope={scope}>{RENDERERS.table.body({ ...ledger, variant: "cards" }, budget)}</Scoped>);
      expect([...cards.container.querySelectorAll("li[data-line]")].filter((l) => !asideOf(l))).toHaveLength(stand);
      cleanup();
    }
  });

  it("never stands a wide table's rows without their head, and its last row goes with it (UI night, critic: a practice row of bare numbers)", () => {
    const wide: Block = { ...block, id: "b-w", kind: "table" };
    const practice: BlockValue = {
      table: {
        columns: ["text", "min", "sessions", "length"],
        heads: ["Practice", "Time (min)", "Sessions", "Length (min)"],
        rows: [
          { record_id: "a", cells: ["Tutor", 90, 2, 45] },
          { record_id: "b", cells: ["Alone", 30, 3, 10] },
          { record_id: "c", cells: ["Listening", 100, 5, 20] },
        ],
        more: 0,
      },
    };
    const rows = (c: HTMLElement) => [...c.querySelectorAll("tbody tr")].filter((r) => !asideOf(r)).length;
    room = 50; // the head (30) and one row (30) do not fit: neither stands
    const { container } = render(<Scoped scope={scope}>{RENDERERS.table.body(wide, practice)}</Scoped>);
    expect(rows(container)).toBe(0);
    expect(asideOf(container.querySelector("thead")!)).toBe(true);
    cleanup();
    room = 75; // the head and one row
    const one = render(<Scoped scope={scope}>{RENDERERS.table.body(wide, practice)}</Scoped>);
    expect(rows(one.container)).toBe(1);
    expect(asideOf(one.container.querySelector("thead")!)).toBe(false);
  });

  it("finds how many go in a few looks at the page, the same as going one line at a time would", () => {
    // groups with a head, a mark between lines, words after them, in every height of the box
    const group = (g: number, n: number) => `<section data-line-group><h4>g${g}</h4><ul>${Array.from({ length: n }, (_, i) => `<li data-line>${g}.${i}</li>`).join("")}</ul></section>`;
    const page = `<h4 data-line-mark>today</h4>${[3, 1, 5, 2, 4].map((n, g) => group(g, n)).join("")}<h4 data-line-mark>end</h4><button data-more>more</button>`;
    /** The rule as it is said: the last line goes, with the heads that stand for nothing more, until the rest fits. */
    const slowly = (el: HTMLElement) => {
      const lines = [...el.querySelectorAll("[data-line]")];
      const over = () => el.scrollHeight > el.clientHeight + 1;
      if (!over()) return 0;
      el.querySelector("[data-more]")!.removeAttribute("data-aside");
      let gone = 0;
      while (gone < lines.length && (!gone || over())) {
        lines[lines.length - ++gone]!.setAttribute("data-aside", "");
        const left = lines.slice(0, lines.length - gone);
        for (const m of el.querySelectorAll("[data-line-mark]")) if (!left.some((l) => m.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING)) m.setAttribute("data-aside", "");
        for (const g of el.querySelectorAll("[data-line-group]")) if (!left.some((l) => g.contains(l))) g.setAttribute("data-aside", "");
      }
      return gone;
    };
    for (room = 0; room <= 380; room += 5) {
      const [a, b] = [box(page), box(page)];
      b.querySelector("[data-more]")!.setAttribute("data-aside", "");
      expect(stepAside(a, a.querySelector("[data-more]")), `in ${room}`).toBe(slowly(b));
      expect(a.innerHTML, `in ${room}`).toBe(b.innerHTML);
    }

    room = 1000;
    const long = box(`<ul>${"<li data-line>x</li>".repeat(400)}</ul><button data-more>more</button>`);
    let looks = 0;
    const read = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight")!.get!;
    Object.defineProperty(long, "scrollHeight", { get: () => (looks++, read.call(long)) });
    expect(stepAside(long, long.querySelector("[data-more]"))).toBe(351);
    expect(looks).toBeLessThan(25);
  });

  it("draws every line where nothing measures, and in every timeline variant marks its lines", () => {
    room = 1000;
    for (const variant of ["plain", "route", "schedule", "milestones"] as const) {
      const steps = [
        { record_id: "a", text: "Tokyo", when: "2027-04-01" },
        { record_id: "b", text: "Kyoto", when: "2027-04-05" },
      ];
      const tl: Block = { ...block, id: `b-${variant}`, kind: "timeline", variant };
      const { container } = render(<Scoped scope={scope}>{RENDERERS.timeline.body(tl, { timeline: { dated: false, more: 0, steps } })}</Scoped>);
      expect(container.querySelectorAll("[data-line]")).toHaveLength(2);
      expect(container.querySelector("[data-line][data-aside]")).toBeNull();
      expect(container.querySelector("[data-whole-more]")!.hasAttribute("data-aside")).toBe(true);
      cleanup();
    }
  });
});
