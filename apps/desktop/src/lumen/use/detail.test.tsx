// A checklist line's cost at its end and the checklist's total last (COMPOSITION.md 4); a line with a layer
// under it opens that layer at L2: options to choose between, a plan to the day, a letter to the guests.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Block, BlockValue, CheckItem, DetailStreamEvent, ItemDetail } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { setLocale } from "../locale/t";
import { resetShell, useLayers } from "../shell/state";
import type { PartScope } from "./context";
import { useChosen } from "./detail";
import { LineAtL2 } from "./lines";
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
  useChosen.setState({ costs: {} });
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
  vi.mocked(api.spacePicture).mockResolvedValue(new Blob(["x"], { type: "image/png" }));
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

const CAKE: ItemDetail = {
  key: "Wedding/Order the cake",
  title: "Order the cake",
  kind: "choose",
  brief: "A cake for 80 turns on tiers, flavour and how it is served.",
  options: [
    { id: "opt-1", label: "Three-tier buttercream", approach: "usual", cost: 520, currency: "EUR", picture: { src: "/spaces/spc_w/pictures/pic_1", alt: "A white cake", origin: "generated", prompt: "A white cake" } },
    { id: "opt-2", label: "Sheet cake", approach: "economic", cost: 260, currency: "EUR" },
    { id: "opt-3", label: "Bakeshop naked cake", note: "From 90 CZK a piece", cost: 7200, currency: "CZK", site: "https://www.bakeshop.example/cakes", picture: { src: "/spaces/spc_w/pictures/pic_2", alt: "Naked cake", origin: "site", site: "https://www.bakeshop.example/cakes", width: 250, height: 250 } },
  ],
  assumed: true,
  composed: "2026-12-23T10:00:00Z",
};
const notComposed = () => new DaemonError(404, "unknown_ref", "Its layer has not been composed yet.");
const open = async (name: string) => {
  await act(async () => fireEvent.click(screen.getByRole("button", { name })));
  render(<>{useLayers.getState().record?.body}</>);
};

describe("a line with a layer under it", () => {
  beforeEach(() => {
    URL.createObjectURL = () => "blob:pic";
  });

  it("opens its layer at L2 in its panel's column, titled by the line", async () => {
    vi.mocked(api.itemDetail).mockReturnValue(new Promise(() => undefined));
    render(body(LIST));
    expect(screen.queryByRole("button", { name: "Open “Book the venue”" })).toBeNull(); // no layer, no door
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open “Order the cake”" })));
    const s = useLayers.getState();
    expect(s.focused).toBe("p");
    expect(s.record?.title).toBe("Order the cake");
    expect(screen.getByRole("button", { name: "Open “Write to the guests”" }).textContent).toContain("Letter");
  });

  it("composes the layer the first time, her words first, and each picture says where it came from", async () => {
    vi.mocked(api.itemDetail).mockRejectedValue(notComposed());
    let send: (e: DetailStreamEvent) => void = () => undefined;
    vi.mocked(api.composeItemDetail).mockImplementation((_s, _r, onEvent) => {
      send = onEvent;
      return new Promise(() => undefined);
    });
    render(body(LIST));
    await open("Open “Order the cake”");
    await waitFor(() => expect(api.composeItemDetail).toHaveBeenCalledWith("spc_w", "rec_Order the cake", expect.any(Function), expect.any(AbortSignal)));
    expect(screen.getByText("Athena is composing this…")).toBeTruthy();
    act(() => send({ type: "text", turn_id: "t", seq: 2, delta: "A cake for 80 " }));
    expect(screen.getByText("A cake for 80")).toBeTruthy();
    act(() => send({ type: "detail", turn_id: "t", seq: 3, detail: CAKE }));
    const options = screen.getByRole("list", { name: "3 options" });
    const [usual, economic, bakery] = within(options).getAllByRole("listitem");
    expect(within(usual!).getByText("Generated")).toBeTruthy();
    expect(within(usual!).getByText("The usual")).toBeTruthy();
    expect(within(usual!).getByText("€520").getAttribute("data-assumed")).toBe("");
    expect(within(economic!).getByText("Economic")).toBeTruthy();
    expect(within(bakery!).getByText("Photo: bakeshop.example")).toBeTruthy();
    expect(within(bakery!).getByText("From bakeshop.example")).toBeTruthy();
    expect(within(bakery!).getByText("CZK 7,200").getAttribute("data-assumed")).toBeNull(); // its page's figure
    expect(screen.getByText("Looking for suppliers near you…")).toBeTruthy();
    act(() => send({ type: "done", turn_id: "t", seq: 4, waiting: false }));
    expect(screen.queryByText("Looking for suppliers near you…")).toBeNull();
    await waitFor(() => expect(within(usual!).getByRole("img", { name: "A white cake" })).toBeTruthy());
  });

  it("an option with no picture draws no box for one; a picture still loading keeps a small box of its own ratio", async () => {
    // pictures of their own, so none is already read by an earlier test
    const fresh = CAKE.options.map((o) => (o.picture ? { ...o, picture: { ...o.picture, src: `${o.picture.src}_box` } } : o));
    vi.mocked(api.itemDetail).mockResolvedValue({ ...CAKE, options: fresh });
    let loaded: (b: Blob) => void = () => undefined;
    vi.mocked(api.spacePicture).mockImplementation((_s, id) => (id === "pic_2_box" ? new Promise((ok) => (loaded = ok)) : Promise.resolve(new Blob())));
    render(body(LIST));
    await open("Open “Order the cake”");
    const [usual, economic, bakery] = within(await screen.findByRole("list", { name: "3 options" })).getAllByRole("listitem");
    expect(economic!.querySelector(".lm-d-pic")).toBeNull(); // its words take the card
    expect(economic!.hasAttribute("data-pictured")).toBe(false);
    const box = bakery!.querySelector<HTMLElement>(".lm-d-pic")!;
    expect(box.hasAttribute("data-loading")).toBe(true);
    expect(box.style.getPropertyValue("--lm-d-ratio")).toBe("250 / 250");
    expect(within(box).queryByRole("img")).toBeNull();
    expect(within(box).getByText("Photo: bakeshop.example")).toBeTruthy(); // where it came from, said while it loads
    const unsized = usual!.querySelector<HTMLElement>(".lm-d-pic")!;
    await waitFor(() => expect(within(unsized).getByRole("img", { name: "A white cake" })).toBeTruthy());
    expect(unsized.hasAttribute("data-loading")).toBe(false);
    expect(unsized.style.getPropertyValue("--lm-d-ratio")).toBe(""); // a size not known: the picture's own, once read
    await act(async () => loaded(new Blob()));
    expect(within(box).getByRole("img", { name: "Naked cake" })).toBeTruthy();
    expect(box.hasAttribute("data-loading")).toBe(false);
  });

  it("reads a kept layer without composing it again, and choosing moves the line's cost and the total", async () => {
    vi.mocked(api.itemDetail).mockResolvedValue(CAKE);
    const chosen: ItemDetail = { ...CAKE, options: CAKE.options.map((o) => (o.id === "opt-2" ? { ...o, chosen: true } : o)) };
    vi.mocked(api.chooseItemOption).mockResolvedValue(chosen);
    render(body(LIST));
    await open("Open “Order the cake”");
    const sheet = (await screen.findByText("Sheet cake")).closest("li")!;
    expect(api.composeItemDetail).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "Choose" })));
    expect(api.chooseItemOption).toHaveBeenCalledWith("spc_w", "rec_Order the cake", "opt-2");
    expect(within(sheet).getByRole("button", { name: "Chosen" }).getAttribute("aria-pressed")).toBe("true");
    // on the page: the line costs what was chosen, an estimate, and the total moved by the difference
    const cake = screen.getByText("Order the cake", { selector: "span" }).closest("li")!;
    expect(within(cake).getByText("€260").getAttribute("data-assumed")).toBe("");
    expect(screen.getByRole("status", { name: "Total €5,060, estimated" })).toBeTruthy();
  });

  it("a supplier chosen in another currency is counted apart, never converted", async () => {
    vi.mocked(api.itemDetail).mockResolvedValue(CAKE);
    vi.mocked(api.chooseItemOption).mockResolvedValue({ ...CAKE, options: CAKE.options.map((o) => (o.id === "opt-3" ? { ...o, chosen: true } : o)) });
    render(body(LIST));
    await open("Open “Order the cake”");
    const bakery = (await screen.findByText("Bakeshop naked cake")).closest("li")!;
    await act(async () => fireEvent.click(within(bakery).getByRole("button", { name: "Choose" })));
    const total = screen.getByRole("status", { name: "Total €4,800, estimated" });
    expect(within(total).getByText("2 lines in other currencies, not counted")).toBeTruthy();
  });

  it("the plan to the day is a timeline, and the line stays to be ticked by the person", async () => {
    const plan: ItemDetail = {
      key: "Wedding/Plan to the day",
      title: "Plan to the day",
      kind: "plan",
      brief: "A relaxed day.",
      options: [],
      assumed: true,
      composed: "2026-12-23T10:00:00Z",
      plan: {
        blocks: [{ id: "plan", kind: "timeline", title: "Plan to the day", span: 12, config: {}, variant: "schedule", binding: { kind: "item", filter: { list: "Plan to the day" } } }],
        values: { plan: { timeline: { steps: [{ record_id: "r1", when: "14:00", text: "Ceremony" }], dated: false, more: 0 } } },
        dropped: 0,
        reasons: [],
      },
    };
    vi.mocked(api.itemDetail).mockResolvedValue(plan);
    render(body({ checklist: { items: [line("Plan to the day", { detail: "plan" })], done: 0, total: 1, more: 0 } }));
    await open("Open “Plan to the day”");
    expect(await screen.findByText("Ceremony")).toBeTruthy();
    expect(screen.getByText("Tick the line once you are happy with the plan.")).toBeTruthy();
    expect(screen.getByText("Times you did not give are Athena's proposals.")).toBeTruthy();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  });

  it("the letter is a draft to copy; nothing is sent", async () => {
    const letter: ItemDetail = {
      key: "Wedding/Write to the guests",
      title: "Write to the guests",
      kind: "letter",
      brief: "An invitation.",
      options: [],
      assumed: false,
      composed: "2026-12-23T10:00:00Z",
      letter: { to: "Our guests", subject: "Our wedding", body: "Dear friends, [date]." },
    };
    vi.mocked(api.itemDetail).mockResolvedValue(letter);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(body(LIST));
    await open("Open “Write to the guests”");
    const draft = await screen.findByRole("article", { name: "Draft letter" });
    expect(within(draft).getByText("Our guests")).toBeTruthy();
    expect(within(draft).getByText(/Athena sends nothing/)).toBeTruthy();
    await act(async () => fireEvent.click(within(draft).getByRole("button", { name: "Copy the letter" })));
    expect(writeText).toHaveBeenCalledWith("Our wedding\n\nDear friends, [date].");
    expect(within(draft).getByRole("button", { name: "Copied" })).toBeTruthy();
    expect(within(draft).queryByRole("button", { name: /send/i })).toBeNull();
  });

  it("says why a layer could not be composed, and tries again", async () => {
    vi.mocked(api.itemDetail).mockRejectedValue(notComposed());
    vi.mocked(api.composeItemDetail).mockImplementation(async (_s, _r, onEvent) => {
      onEvent({ type: "error", turn_id: "t", seq: 2, error: "engine_unavailable", reason: "The model could not compose it: busy" });
    });
    render(body(LIST));
    await open("Open “Order the cake”");
    expect((await screen.findByRole("alert")).textContent).toContain("The model could not compose it: busy");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    await waitFor(() => expect(api.composeItemDetail).toHaveBeenCalledTimes(2));
  });
});

describe("a line opened from outside its part (an overview's tile)", () => {
  const rev = (body: Record<string, unknown>) => ({ id: "rec_2", space_id: "spc_w", kind: "item" as const, key: `Wedding/${String(body.text)}`, rev: 2, body: { list: "Wedding", ...body }, by: "athena" as const, created: "2026-12-23T10:00:00Z" });

  it("opens the layer under it when it has one, by any revision's record id", async () => {
    vi.mocked(api.recordHistory).mockResolvedValue([rev({ text: "Order the cake", cost: 350, currency: "EUR", detail: "choose" })]);
    vi.mocked(api.itemDetail).mockResolvedValue(CAKE);
    render(<LineAtL2 spaceId="spc_w" recordId="rec_1" panelId="p" />);
    expect(await screen.findByRole("list", { name: "3 options" })).toBeTruthy();
    expect(api.itemDetail).toHaveBeenCalledWith("spc_w", "rec_2");
  });

  it("shows the line's record as it stands when it has none", async () => {
    vi.mocked(api.recordHistory).mockResolvedValue([rev({ text: "Ask two witnesses", order: 5 })]);
    render(<LineAtL2 spaceId="spc_w" recordId="rec_1" panelId="p" />);
    expect((await screen.findAllByText(/Ask two witnesses/)).length).toBeGreaterThan(0);
    expect(api.itemDetail).not.toHaveBeenCalled();
  });
});
