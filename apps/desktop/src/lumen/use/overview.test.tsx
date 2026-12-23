// The overview of a need's page (docs/features/lumen.md "The overview"): a collage of the lines with their
// price tags and the total, a map of a route's stops with its bookings hung on them, a dashboard of the
// listings read with the person's flat marked and the sites that gave nothing named, a board in groups;
// L1 lists its rows; a tile opens its checklist line; the overview stands first among the parts.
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

  it("lists its rows at L1 with the total, and a line opens from there too", () => {
    more(WEDDING);
    const rows = screen.getAllByRole("row");
    expect(rows.map((r) => plain(r.textContent))).toEqual(["LineGroupCost", "VenueDayCZK 120,000", "CakeCZK 9,000", "Letter to the guests", "TotalCZK 129,000"]);
    const panel = document.createElement("div");
    panel.dataset.lmPanel = "need-slot-slot-a";
    document.body.append(panel);
    fireEvent.click(screen.getByRole("button", { name: "Cake" }));
    expect(useLayers.getState().record?.title).toBe("Cake");
    panel.remove();
  });

  it("has no total in more than one currency, and says so", () => {
    body({ ...WEDDING, total: undefined, currency: undefined, note: undefined });
    expect(screen.getByText("2 costs in more than one currency: no total")).toBeTruthy();
  });
});

describe("a map", () => {
  it("draws the stops in order with the bookings hung on theirs, and the rest beside", () => {
    body(TRIP);
    const stops = screen.getAllByRole("listitem");
    expect(stops.map((s) => within(s).getAllByText(/./)[0]!.textContent)).toEqual(["Tokyo", "Kyoto", "Hakone"]);
    expect(within(stops[2]!).getByText("Ryokan in Hakone")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Not tied to one stop" })).getByText("Rail passes")).toBeTruthy();
    expect(stops[0]!.hasAttribute("data-end") && stops[2]!.hasAttribute("data-end") && !stops[1]!.hasAttribute("data-end")).toBe(true);
  });

  it("names each line's stop at L1", () => {
    more(TRIP);
    expect(screen.getAllByRole("row").map((r) => plain(r.textContent))).toContain("Ryokan in HakoneHakone€900");
  });
});

describe("a dashboard", () => {
  it("says the median, the range, how many from which sites and when, and the sites with nothing", () => {
    expect(plain(dashboardLine(SALE))).toBe(
      "Median asking price CZK 140,192/m², CZK 136,531 to CZK 145,536; 3 listings from reality.example.cz and second.example.cz, read Dec 23. Nothing readable from other.example.cz.",
    );
    // beside the range, its figures are on it: the line says only what they were read from
    expect(plain(dashboardLine(SALE, true))).toBe("3 listings from reality.example.cz and second.example.cz, read Dec 23. Nothing readable from other.example.cz.");
    body(SALE);
    // the estimate stands as its figure, said to its precision, the exact one its tooltip (UI night: flat)
    const figure = document.querySelector<HTMLElement>("[data-lm-figure]")!;
    expect(plain(figure.textContent)).toBe("CZK 7.57M");
    expect(plain(figure.title)).toBe("CZK 7,570,368");
    expect(plain(screen.getByText(/Your flat:/).closest("p")!.textContent)).toBe("Your flat: 2+kk, 54 m², Praha 7");
    // the range names its ends, and the flat at its mark, rounded
    const range = screen.getByRole("img", { name: "Listings by price per m², your flat marked" });
    expect(plain(range.textContent)).toContain("CZK 137K/m²");
    expect(plain(range.textContent)).toContain("CZK 146K/m²");
    // listings are asking prices, and her first words' range is general knowledge: the figure says which it is
    expect(document.querySelector("[data-lm-figure]")!.getAttribute("data-ref")).toContain("Estimate from asking prices read");
    expect(screen.getByRole("img", { name: "Listings by price per m², your flat marked" })).toBeTruthy();
    expect(screen.queryByText("Energy certificate")).toBeNull(); // the checklist's lines stay in the checklist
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
    body({ ...SALE, tiles: [SALE.tiles[1]!], yours: { label: "flat, Vinohrady" } });
    const figure = document.querySelector<HTMLElement>("[data-lm-figure]")!;
    expect(plain(figure.textContent)).toBe("CZK 140K/m²");
    expect(figure.getAttribute("data-ref")).toContain("Median asking price per m² read");
    const range = screen.getByRole("img", { name: "Listings by price per m², your flat marked" });
    expect(range.querySelectorAll(".lm-ov-range__m")).toHaveLength(0); // not again under the track
    expect(plain(range.querySelector("[data-mid]")!.textContent)).toBe("median CZK 140K/m²");
  });

  it("names the person's own asking price when they said one", () => {
    body({ ...SALE, yours: { ...SALE.yours!, price: 7900000, per_m2: 146296 } });
    expect(plain(screen.getByText(/Your flat:/).closest("p")!.textContent)).toBe("Your flat: 2+kk, 54 m², Praha 7 · asking CZK 7,900,000");
  });

  it("lists the listings at L1 by price per m², in four columns, each with its place and site under its name", () => {
    more(SALE);
    const rows = screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell").map((c) => plain(c.textContent)));
    expect(rows.every((r) => r.length === 4)).toBe(true); // six cut "Site" at a narrow aside's edge
    expect(rows.map((r) => r[3])).toEqual(["CZK 136,531", "CZK 140,192", "CZK 145,536"]);
    expect(rows[0]![0]).toMatch(/second\.example\.cz$/);
    expect(screen.getByRole("columnheader", { name: "Asking price" })).toBeTruthy();
    expect(screen.getByText("From pages read")).toBeTruthy();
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
