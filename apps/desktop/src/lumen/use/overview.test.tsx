// The overview of a need's page (docs/features/lumen.md "The overview"): a collage of the lines with their
// price tags and the total, a map of a route's stops with its bookings hung on them, a dashboard of the
// listings read with the person's flat marked and the sites that gave nothing named, a board in groups;
// opened (L1) it stands whole with only its source beside it; a tile opens its checklist line; the overview
// stands first among the parts.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Block, BlockValue, OverviewSpec, RecordItem } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { resetShell, useLayers } from "../shell/state";
import type { PartScope } from "./context";
import { dashboardLine, openLine } from "./overview";
import { Scoped } from "./panel";
import { RENDERERS, stateOf } from "./parts";

vi.mock("../../lib/api");

const block: Block = { id: "overview", kind: "overview", title: "The wedding at a glance", span: 12, config: {} };
const scope: PartScope = { spaceId: "spc_w", on: "reply", view: null, panelId: "need-part-0-overview", reload: vi.fn() };
const at = (node: ReactNode) => render(<Scoped scope={scope}>{node}</Scoped>);
const body = (spec: OverviewSpec | undefined) => at(RENDERERS.overview.body(block, spec ? { overview: spec } : undefined));
const more = (spec: OverviewSpec) => at(RENDERERS.overview.more!(block, { overview: spec }));
/** The text as a reader sees it: a figure's no-break spaces as plain ones. */
const plain = (s: string | null | undefined) => (s ?? "").replace(/[\u00a0\u202f]/g, " ");

const WEDDING: OverviewSpec = {
  kind: "collage",
  title: "The wedding at a glance",
  tiles: [
    { id: "slot-a~1", label: "Venue", item: "Wedding/Venue", price: 120000, currency: "CZK", weight: 3, group: "Day" },
    { id: "slot-a~2", label: "Cake", item: "Wedding/Cake", price: 9000, currency: "CZK", weight: 1, picture: { src: "/spaces/spc_w/pictures/pic_1", alt: "A white cake", origin: "site", site: "https://www.cukrarna.example.cz/dorty" } },
    { id: "slot-a~3", label: "Letter to the guests", item: "Wedding/Letter to the guests", weight: 1 },
  ],
  total: 129000,
  currency: "CZK",
  assumed: true,
};

const VENUE: RecordItem = {
  id: "rec_v",
  space_id: "spc_w",
  kind: "item",
  key: "Wedding/Venue",
  rev: 1,
  body: { list: "Wedding", text: "Castle garden, Lednice" },
  by: "athena",
  created: "2026-12-23T10:00:00Z",
};

const TRIP: OverviewSpec = {
  kind: "map",
  title: "Japan in two weeks",
  tiles: [
    { id: "stop:t", label: "Tokyo", group: "Days 1-4" },
    { id: "stop:k", label: "Kyoto", group: "Days 5-8" },
    { id: "stop:h", label: "Hakone", group: "Days 9-10" },
    { id: "slot-b~1", label: "Ryokan in Hakone", item: "Book first/Ryokan in Hakone", price: 900, currency: "EUR", group: "stop:h", weight: 2 },
    { id: "slot-b~2", label: "Rail passes", item: "Book first/Rail passes", price: 1200, currency: "EUR", weight: 3 },
  ],
  total: 2100,
  currency: "EUR",
  assumed: true,
};

const SALE: OverviewSpec = {
  kind: "dashboard",
  title: "Your flat among similar ones",
  tiles: [
    { id: "estimate", label: "2+kk, 54 m², Praha 7", price: 7570368, currency: "CZK", weight: 3 },
    { id: "slot-c~1", label: "Energy certificate", item: "Steps to sell/Energy certificate", price: 4500, currency: "CZK", weight: 3 },
  ],
  yours: { label: "2+kk, 54 m², Praha 7", area_m2: 54, per_m2: 140192, currency: "CZK" },
  read_at: "2026-12-23T15:00:02Z",
  unread: ["other.example.cz"],
  listings: [
    { label: "2+kk, Letná", area_m2: 56, price: 8150000, currency: "CZK", per_m2: 145536, place: "Praha 7 - Letná", site: "https://reality.example.cz/a" },
    { label: "2+kk, Dukelských hrdinů", area_m2: 52, price: 7290000, currency: "CZK", per_m2: 140192, place: "Praha 7", site: "https://reality.example.cz/a" },
    { label: "2+kk", area_m2: 49, price: 6690000, currency: "CZK", per_m2: 136531, place: "Praha 7", site: "https://www.second.example.cz/b" },
  ],
  assumed: false,
};

beforeEach(() => {
  setLocale("en");
  resetShell();
  vi.mocked(api.spacePicture).mockResolvedValue(new Blob(["x"], { type: "image/jpeg" }));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("a collage", () => {
  it("draws a flat tile per line with a cost, its area its share, the rest as one link, the total, and says what was assumed", () => {
    // the owner (UI night): "Card inside cards just don't work well": a tile is no card, its price no pill
    body(WEDDING);
    const tiles = screen.getAllByRole("listitem");
    expect(tiles.map((x) => plain(within(x).getByRole("button").getAttribute("aria-label") ?? ""))).toEqual(["Venue · CZK 120,000", "Cake · CZK 9,000"]);
    expect(screen.getByRole("button", { name: "1 more to do" })).toBeTruthy();
    expect(plain(tiles[0]!.textContent)).toContain("CZK 120,000");
    expect(plain(screen.getByText(/129,000/).textContent)).toBe("CZK 129,000"); // the total, as the daemon summed it
    expect(screen.getByText("Figures assumed by Athena, to check.")).toBeTruthy();
    expect(screen.getByText("cukrarna.example.cz")).toBeTruthy(); // a picture says where it came from
  });

  it("opens a tile's line: its part's panel takes the stage and the line's record opens over it (L2)", async () => {
    const panel = document.createElement("div");
    panel.dataset.lmPanel = "need-slot-slot-a";
    document.body.append(panel);
    vi.mocked(api.spaceRecords).mockResolvedValue([VENUE]);
    body(WEDDING);
    fireEvent.click(screen.getByRole("button", { name: /Venue/, description: "Open “Venue” in its list" }));
    expect(useLayers.getState().focused).toBe("need-slot-slot-a");
    const record = useLayers.getState().record!;
    expect(record.title).toBe("Venue");
    cleanup();
    vi.mocked(api.recordHistory).mockResolvedValue([VENUE]);
    render(<>{record.body}</>);
    expect(await screen.findByText("Castle garden, Lednice")).toBeTruthy(); // the line's own record
    expect(api.spaceRecords).toHaveBeenCalledWith("spc_w", "item");
    panel.remove();
    expect(openLine({ id: "stop:x", label: "Tokyo" }, "spc_w")).toBe(false); // a stop is no line
  });

  it("holds what has a price: the lines with none are one tile that opens their list at L1", () => {
    const panel = document.createElement("div");
    panel.dataset.lmPanel = "need-slot-slot-a";
    document.body.append(panel);
    const letters = [3, 4].map((n) => ({ id: `slot-a~${n}`, label: `Thing ${n}`, item: `Wedding/Thing ${n}`, weight: 1 }));
    body({ ...WEDDING, tiles: [...WEDDING.tiles, ...letters] });
    expect(screen.queryByText("Letter to the guests")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "3 more to do", description: "Open the list they are in" }));
    expect(useLayers.getState().focused).toBe("need-slot-slot-a");
    expect(useLayers.getState().record).toBeNull(); // the list itself, at L1
    panel.remove();
    cleanup();
    // with no line priced there is nothing to hold: every line is its tile, as on a board
    const bare = WEDDING.tiles.map((x) => ({ ...x, price: undefined, currency: undefined }));
    body({ ...WEDDING, tiles: bare, total: undefined, currency: undefined });
    expect(screen.getAllByRole("listitem").map((x) => within(x).getByRole("button").getAttribute("aria-label"))).toEqual(["Venue", "Cake", "Letter to the guests"]);
  });

  it("opens the layer under a tile's line when it has one, as the line's own door does", async () => {
    const panel = document.createElement("div");
    panel.dataset.lmPanel = "kept-slot-a"; // the project the need was kept as
    document.body.append(panel);
    const cake: RecordItem = { ...VENUE, id: "rec_c2", key: "Wedding/Cake", rev: 2, body: { list: "Wedding", text: "Cake", detail: "choose", cost: 9000, currency: "CZK" } };
    vi.mocked(api.spaceRecords).mockResolvedValue([VENUE, cake]);
    vi.mocked(api.recordHistory).mockResolvedValue([{ ...cake, id: "rec_c1", rev: 1 }, cake]);
    vi.mocked(api.itemDetail).mockReturnValue(new Promise(() => undefined)); // its layer, being read
    expect(openLine(WEDDING.tiles[1]!, "spc_w")).toBe(true);
    expect(useLayers.getState().focused).toBe("kept-slot-a");
    render(<>{useLayers.getState().record!.body}</>);
    await screen.findByRole("status");
    expect(api.recordHistory).toHaveBeenCalledWith("rec_c2");
    expect(api.itemDetail).toHaveBeenCalledWith("spc_w", "rec_c2"); // the layer, not the bare record
    panel.remove();
  });

  it("says so when the line's record is gone", async () => {
    vi.mocked(api.spaceRecords).mockResolvedValue([]);
    const panel = document.createElement("div");
    panel.dataset.lmPanel = "need-slot-slot-a";
    document.body.append(panel);
    expect(openLine(WEDDING.tiles[0]!, "spc_w")).toBe(true);
    render(<>{useLayers.getState().record!.body}</>);
    expect(await screen.findByText("This line is no longer on the page.")).toBeTruthy();
    panel.remove();
  });

  it("opened (L1), says beside it only what it rests on, never its lines again (UI night: the lines copied and cut, Reserve with them)", () => {
    more(WEDDING);
    expect(screen.queryAllByRole("row")).toHaveLength(0);
    expect(screen.getByText("From the page's lines")).toBeTruthy();
  });

  it("has no total in more than one currency, and says so", () => {
    body({ ...WEDDING, total: undefined, currency: undefined, note: undefined });
    expect(screen.getByText("2 costs in more than one currency: no total")).toBeTruthy();
  });
});

describe("a map", () => {
  it("draws the stops in order, and opened, the bookings hung on theirs and the rest beside", () => {
    body(TRIP);
    const stops = screen.getAllByRole("listitem");
    expect(stops.map((s) => within(s).getAllByText(/./)[0]!.textContent)).toEqual(["Tokyo", "Kyoto", "Hakone"]);
    // closed, the bookings are their list's own, and stand there
    expect(screen.queryByText("Ryokan in Hakone")).toBeNull();
    expect(stops[0]!.hasAttribute("data-end") && stops[2]!.hasAttribute("data-end") && !stops[1]!.hasAttribute("data-end")).toBe(true);
    cleanup();
    useLayers.setState({ focused: scope.panelId });
    body(TRIP);
    expect(within(screen.getAllByRole("listitem")[2]!).getByText("Ryokan in Hakone")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Not tied to one stop" })).getByText("Rail passes")).toBeTruthy();
  });

  it("closed, shows the stops that fit its room whole, then how many more, which opens the route (UI night: fourteen stops, their names cut)", () => {
    const long = { ...TRIP, tiles: Array.from({ length: 14 }, (_, n) => ({ id: `stop:${n}`, label: `Stop ${n + 1}`, group: "2027-04-0" + ((n % 9) + 1) })) };
    const route = document.createElement("div");
    route.dataset.lmPanel = "need-slot-route";
    route.innerHTML = '<div class="lm-l-route"></div>';
    document.body.append(route);
    // a room of 200 px, each stop or the count a row of 40 px: five places
    const rows = (el: Element) => [...el.querySelectorAll<HTMLElement>(".lm-ov-stop")].filter((x) => !x.hidden).length * 40;
    const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("lm-ov-map") ? rows(this) : 0;
    });
    const room = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("lm-ov-map") ? 200 : 0;
    });
    body(long);
    const shown = screen.getAllByRole("listitem").filter((x) => !x.hidden);
    expect(shown.slice(0, -1).map((s) => within(s).getAllByText(/./)[0]!.textContent)).toEqual(["Stop 1", "Stop 2", "Stop 3", "Stop 4"]);
    expect(within(shown[0]!).getByText("Apr 1")).toBeTruthy(); // a date in the page's one style
    fireEvent.click(screen.getByRole("button", { name: "10 more stops" }));
    expect(useLayers.getState().focused).toBe("need-slot-route");
    height.mockRestore();
    room.mockRestore();
    route.remove();
  });
});

describe("a board", () => {
  const SHOP: OverviewSpec = {
    kind: "board",
    title: "Shopping",
    tiles: [
      ...Array.from({ length: 6 }, (_, n) => ({ id: `slot-s~m${n}`, label: `Meat ${n + 1}`, item: `Shopping/Meat ${n + 1}`, price: 3, currency: "EUR", group: "Meat" })),
      ...Array.from({ length: 2 }, (_, n) => ({ id: `slot-s~d${n}`, label: `Dairy ${n + 1}`, item: `Shopping/Dairy ${n + 1}`, price: 2, currency: "EUR", group: "Dairy" })),
    ],
    total: 22,
    currency: "EUR",
    assumed: false,
  };

  it("closed, shows the lines that fit, the longest group giving way, then how many more, which opens it (UI night: the dinners' shopping list cut at the panel's foot)", () => {
    // a room of 160 px, each group's head and line a row of 40 px: the tallest group as its rows shown
    const rows = (col: Element) => (1 + [...col.querySelectorAll<HTMLElement>(".lm-ov-tile")].filter((x) => !x.hidden).length) * 40;
    const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("lm-ov-board") ? Math.max(...[...this.querySelectorAll(".lm-ov-col")].map(rows)) : 0;
    });
    const room = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("lm-ov-board") ? 160 : 0;
    });
    const tall = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("lm-ov-col") ? rows(this) : 0;
    });
    useLayers.setState({ focused: null });
    body(SHOP);
    const shown = (name: string) => within(screen.getByRole("region", { name })).queryAllByText(/^(Meat|Dairy) \d$/).filter((x) => !x.closest("[hidden]")).map((x) => x.textContent);
    expect(shown("Meat")).toEqual(["Meat 1", "Meat 2", "Meat 3"]);
    expect(shown("Dairy")).toEqual(["Dairy 1", "Dairy 2"]);
    fireEvent.click(screen.getByRole("button", { name: "3 more lines" }));
    expect(useLayers.getState().focused).toBe(scope.panelId);
    height.mockRestore();
    room.mockRestore();
    tall.mockRestore();
  });

  it("opened, shows every line and no count", () => {
    useLayers.setState({ focused: scope.panelId });
    body(SHOP);
    expect(screen.getByText("Meat 6")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /more lines/ })).toBeNull();
  });
});

describe("a dashboard", () => {
  it("says the median, the range, how many from which sites and when, and the sites with nothing", () => {
    expect(plain(dashboardLine(SALE))).toBe("Nothing readable from other.example.cz.");
    // beside the range, its figures are on it: the line says only what they were read from
    expect(plain(dashboardLine(SALE, true))).toBe("3 listings from reality.example.cz and second.example.cz, read Dec 23. Nothing readable from other.example.cz.");
    body(SALE);
    // the estimate stands as its figure, said to its precision in the page's one money style, the exact one
    // its tooltip (UI night: "CZK 11.1M" beside a table's "CZK 180,000")
    const figure = document.querySelector<HTMLElement>("[data-lm-figure]")!;
    expect(plain(figure.textContent)).toBe("CZK 7,570,000");
    expect(plain(figure.title)).toBe("CZK 7,570,368");
    expect(plain(screen.getByText(/Your flat:/).closest("p")!.textContent)).toBe("Your flat: 2+kk, 54 m², Praha 7");
    // three listings are figures, not a strip of three dots across the panel (UI night: the flat); each
    // named and in one unit, the range's currency and unit once (UI night, critic: "CZK 153,571 to CZK
    // 238,913" beside a "/m²" figure)
    expect(screen.queryByRole("img")).toBeNull();
    const figs = [...document.querySelectorAll(".lm-ov-dash__figs > div")].map((d) => [plain(d.querySelector("dt")!.textContent), plain(d.querySelector("b")!.textContent)]);
    expect(figs).toEqual([
      ["Median asking per m²", "CZK 140,192/m²"],
      ["Range per m²", "CZK 136,531 to 145,536/m²"],
      ["Listings read", "3"],
    ]);
    expect(plain(document.querySelector(".lm-ov-dash__figs small")!.textContent)).toBe("reality.example.cz and second.example.cz, Dec 23");
    expect(screen.getByText("Nothing readable from other.example.cz.")).toBeTruthy();
    // listings are asking prices: the figure says which it is
    expect(document.querySelector("[data-lm-figure]")!.getAttribute("data-ref")).toContain("Estimate from asking prices read");
    expect(screen.queryByText("Energy certificate")).toBeNull(); // the checklist's lines stay in the checklist
  });

  it("names her flat to its mark's end when the mark stands near the range's start, so the name never runs off the panel (UI night, zz-sell-open)", () => {
    const listings = [136531, 150000, 160000, 170000, 185000, 200000].map((per, n) => ({ ...SALE.listings![0]!, label: `2+kk ${n}`, per_m2: per, price: per * 54 }));
    body({ ...SALE, listings, yours: { ...SALE.yours!, per_m2: 138000 } });
    const you = document.querySelector<HTMLElement>(".lm-ov-range__you")!;
    expect(you.hasAttribute("data-start") && !you.hasAttribute("data-end")).toBe(true);
  });

  it("says one listing as one, not as a range from it to itself", () => {
    expect(plain(dashboardLine({ ...SALE, listings: [SALE.listings![0]!], unread: [] }))).toBe("One listing read, asking CZK 145,536/m², from reality.example.cz, read Dec 23.");
  });

  it("counts no line that is the lines' own total, says it left it out, and sets the total against the cap she set (UI night, z- pass: the wedding's €36,000; the dinners' €79.50 never set against €90)", () => {
    const tile = (id: string, label: string, price: number) => ({ id: `slot-b~${id}`, label, item: `Budget/${label}`, price, currency: "EUR", weight: 1 });
    const spec: OverviewSpec = { kind: "board", title: "The week", tiles: [tile("1", "Meat", 30), tile("2", "Vegetables", 29.5), tile("3", "Cupboard", 20), tile("4", "Total", 79.5)], total: 159, currency: "EUR", assumed: false };
    render(
      <Scoped scope={{ ...scope, need: "Plan a week of dinners for the four of us, under €90 and no fish." }}>{RENDERERS.overview.body(block, { overview: spec })}</Scoped>,
    );
    expect(plain(document.querySelector(".lm-ov-head .lm-figure")!.textContent)).toBe("€79.50");
    expect(plain(document.querySelector(".lm-ov-cap")!.textContent)).toBe("Total of 3 priced lines · €10.50 under the €90.00 you set");
    expect(screen.getByText("Not counted: Total (€79.50), the sum of the other lines.")).toBeTruthy();
  });

  it("with fewer than three listings in her district says it is too few to estimate, and what was left out (UI night, z- pass: the flat's estimate on one listing in Praha 8)", () => {
    const few: OverviewSpec = { ...SALE, tiles: [SALE.tiles[1]!], listings: [SALE.listings![0]!], yours: { label: "2+kk, 54 m², Praha 7", area_m2: 54 }, unread: [], outside: 1 };
    body(few);
    expect(screen.getByText("Too few listings in your district to estimate")).toBeTruthy();
    expect(document.querySelector("[data-lm-figure]")).toBeNull();
    expect(plain(dashboardLine(few))).toContain("1 listing read in another district, left out.");
  });

  it("draws six listings or more on a range, each figure as the page writes it", () => {
    const six = [...SALE.listings!, ...SALE.listings!.map((r) => ({ ...r, label: `${r.label} II`, per_m2: r.per_m2 + 1000 }))];
    body({ ...SALE, listings: six });
    const range = screen.getByRole("img", { name: "Listings by price per m², your flat marked" });
    expect(plain(range.textContent)).toContain("CZK 136,531/m²");
    expect(plain(range.textContent)).toContain("CZK 146,536/m²");
  });

  it("with no listing read shows the person's own figures and says none were read", () => {
    const none: OverviewSpec = { ...SALE, listings: undefined, tiles: [SALE.tiles[1]!], yours: { label: "2+kk, 54 m², Praha 7", area_m2: 54 } };
    body(none);
    expect(screen.getByText("No listings were read: these are your own figures. Nothing readable from other.example.cz.")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(plain(screen.getByText(/Your flat:/).closest("p")!.textContent)).toBe("Your flat: 2+kk, 54 m², Praha 7");
  });

  it("with no estimate and no flat of theirs, stands the median read as its figure, named above its tick", () => {
    // played (sale, UI night): no figure stood at all, and the median's name lay over the range's high end
    const six = [...SALE.listings!, ...SALE.listings!.map((r) => ({ ...r, label: `${r.label} II` }))];
    body({ ...SALE, listings: six, tiles: [SALE.tiles[1]!], yours: { label: "flat, Vinohrady" } });
    const figure = document.querySelector<HTMLElement>("[data-lm-figure]")!;
    expect(plain(figure.textContent)).toBe("CZK 140,192/m²");
    expect(figure.getAttribute("data-ref")).toContain("Median asking price per m² read");
    const range = screen.getByRole("img", { name: "Listings by price per m², your flat marked" });
    expect(range.querySelectorAll(".lm-ov-range__m")).toHaveLength(0); // not again under the track
    expect(plain(range.querySelector("[data-mid]")!.textContent)).toBe("median CZK 140,192/m²");
  });

  it("names the person's own asking price when they said one", () => {
    body({ ...SALE, yours: { ...SALE.yours!, price: 7900000, per_m2: 146296 } });
    expect(plain(screen.getByText(/Your flat:/).closest("p")!.textContent)).toBe("Your flat: 2+kk, 54 m², Praha 7 · asking CZK 7,900,000");
  });

  it("opened (L1), lists the listings under it by price per m², in four columns, each with its place and site under its name", () => {
    useLayers.setState({ focused: scope.panelId });
    body(SALE);
    const rows = screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell").map((c) => plain(c.textContent)));
    expect(rows.every((r) => r.length === 4)).toBe(true); // six cut "Site" at a narrow aside's edge
    expect(rows.map((r) => r[3])).toEqual(["CZK 136,531", "CZK 140,192", "CZK 145,536"]);
    expect(rows[0]![0]).toMatch(/second\.example\.cz$/);
    expect(screen.getByRole("columnheader", { name: "Asking price" })).toBeTruthy();
    cleanup();
    more(SALE); // beside them, only what they rest on
    expect(screen.getByText("From pages read")).toBeTruthy();
    expect(screen.queryAllByRole("row")).toHaveLength(0);
  });
});

describe("the overview as a part", () => {
  it("is being drawn until its value comes, then empty or ready by what it holds", () => {
    body(undefined);
    expect(screen.getByText("Being drawn")).toBeTruthy();
    expect(stateOf(block, { overview: { ...WEDDING, tiles: [] } }, undefined)).toEqual({ state: "empty", empty: "Nothing on the overview yet." });
    expect(stateOf(block, { overview: WEDDING } as BlockValue, undefined)).toEqual({ state: "ready" });
  });

  it("draws a board in its groups, the lines with none last", () => {
    body({ ...WEDDING, kind: "board" });
    const heads = screen.getAllByRole("heading").map((h) => h.textContent);
    expect(heads).toEqual(["Day", "Other"]);
  });

  it("says its kind and its count in the panel's head", () => {
    expect(RENDERERS.overview.sub!(block, { overview: WEDDING })).toBe("Collage of 3 lines");
    expect(RENDERERS.overview.sub!(block, { overview: SALE })).toBe("3 listings read");
  });
});
