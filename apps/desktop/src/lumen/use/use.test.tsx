// The Use workspace's parts: each kind at L0 on real values, its column at L1 reading the records behind
// it, one record at L2 with its revisions, origin, unit and currency, and the fit rules.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Block, BlockKind, BlockValue, RecordItem, ReportView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { useRegistry } from "../shell/registry";
import { resetShell, useLayers } from "../shell/state";
import type { PartScope } from "./context";
import { figure, fieldValue, recordName } from "./format";
import { RENDERERS, stateOf } from "./parts";
import { RecordCard } from "./records";
import { registerUse } from "./register";
import { Scoped } from "./panel";

vi.mock("../../lib/api");

const rec = (id: string, kind: RecordItem["kind"], body: RecordItem["body"], over: Partial<RecordItem> = {}): RecordItem => ({
  id,
  space_id: "spc_a",
  kind,
  key: id,
  rev: 1,
  body,
  by: "athena",
  created: "2026-12-20T09:00:00Z",
  ...over,
});

const block = (kind: BlockKind, over: Partial<Block> = {}): Block => ({ id: `b-${kind}`, kind, title: `The ${kind}`, span: 6, config: {}, ...over });

const VIEW: ReportView = {
  spec: { v: 1, vocab: 1, title: "The channel", blocks: [], callout: "Two tracks are waiting since Monday." },
  default: false,
  rendered_at: "2026-12-21T10:00:00Z",
  dropped: 0,
  reasons: [],
  values: {},
  pinned: [],
};

const scope = (panelId = "b-x"): PartScope => ({ spaceId: "spc_a", on: "report", view: VIEW, panelId, reload: vi.fn() });

function body(b: Block, v: BlockValue | undefined): ReactNode {
  return <Scoped scope={scope(b.id)}>{RENDERERS[b.kind].body(b, v)}</Scoped>;
}

function more(b: Block, v: BlockValue | undefined): ReactNode {
  return <Scoped scope={scope(b.id)}>{RENDERERS[b.kind].more!(b, v)}</Scoped>;
}

beforeEach(() => {
  setLocale("en");
  resetShell();
  vi.mocked(api.reportEvidence).mockResolvedValue({ items: [], total: 0, region_rev: 1 });
  vi.mocked(api.recordHistory).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setLocale("en");
});

describe("the Use workspace's renderers", () => {
  it("registers the Use stage and a renderer for every kind of part, and takes them back", () => {
    const undo = registerUse();
    const kinds: BlockKind[] = ["stat", "trend", "queue", "pipeline", "list", "thread", "cards", "callout", "range", "distribution", "error_cost"];
    for (const k of kinds) expect(useRegistry.getState().blocks[k], k).toBe(RENDERERS[k]);
    expect(useRegistry.getState().stages.use?.blueprint).toBe("panels");
    undo();
  });

  it("draws a figure with its unit, and a count with the part's own word", () => {
    render(<>{body(block("stat", { config: { unit: "creators" } }), { count: 4 })}</>);
    expect(screen.getByText("4 creators")).toBeTruthy();
    const { container } = render(<>{body(block("stat", { id: "b-fee" }), { value: 1250, unit: "AED" })}</>);
    expect(container.querySelector("[data-lm-figure]")!.textContent).toBe(figure(1250, "AED"));
    expect(figure(1250, "AED")).toMatch(/AED.1,250/);
  });

  it("draws a trend's line with its last reading, and its axis left to right under Arabic", () => {
    const series = [
      { t: "2026-12-18", v: 100 },
      { t: "2026-12-19", v: 140 },
      { t: "2026-12-20", v: 180 },
    ];
    const { container } = render(<>{body(block("trend", { config: { unit: "views" } }), { series })}</>);
    expect(screen.getByText("180 views")).toBeTruthy();
    expect(screen.getByText(/^Up 80 views since/)).toBeTruthy();
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("direction")).toBe("ltr");
    expect(container.querySelector("[data-ref^='The trend']")).toBeTruthy();
  });

  it("lists a queue's items, each pointable and opening its record at L2", () => {
    const items = [rec("rec_1", "track", { title: "Night drive", creator_key: "https://youtube.example/@lumen-tide" }), rec("rec_2", "track", { title: "Rain on tin" })];
    render(<>{body(block("queue", { binding: { kind: "track", filter: { verdict: null } } }), { items })}</>);
    const row = screen.getByRole("button", { name: /Night drive/ });
    expect(row.getAttribute("data-ref")).toBe("track: Night drive");
    expect(row.textContent).toContain("@lumen-tide");
    act(() => void fireEvent.click(row));
    expect(useLayers.getState().focused).toBe("b-queue");
    expect(useLayers.getState().record?.title).toBe("Night drive");
  });

  it("draws a pipeline's stages and what being wrong costs, never adding two currencies", () => {
    render(<>{body(block("pipeline"), { stages: [{ label: "Found", count: 12 }, { label: "Followed", count: 5 }, { label: "Agreed", count: 2 }] })}</>);
    expect(screen.getByRole("list", { name: "The pipeline" })).toBeTruthy();
    expect(screen.getByText("Agreed, of 12 at Found")).toBeTruthy();

    const { container } = render(
      <>
        {body(block("error_cost"), {
          sides: [
            { label: "Paid a creator who never delivered", count: 2, cost: 3000, unit: "AED" },
            { label: "Missed a deadline", count: 1, cost: 200, unit: "USD" },
            { label: "Kept a track we should pass", count: 4 },
          ],
        })}
      </>,
    );
    const fig = container.querySelector("[data-lm-figure]")!;
    expect(fig.textContent?.replace(/\u00a0/g, " ")).toBe("AED 3,000 · $200"); // two currencies are never added: both are shown
    expect(screen.getByText("In USD, not compared")).toBeTruthy();
    expect(screen.getByText("No figure")).toBeTruthy();
    expect(screen.getByText("Most at stake: Paid a creator who never delivered")).toBeTruthy();
  });

  it("draws a range's median between its lowest and highest, and a distribution's bins", () => {
    render(<>{body(block("range", { config: { unit: "days" } }), { range: { low: 2, median: 5, high: 11, n: 6, q1: 3, q3: 8 } })}</>);
    expect(screen.getByText("5 days")).toBeTruthy();
    expect(screen.getByText("2 days to 11 days, 6 readings")).toBeTruthy();
    expect(document.querySelector(".lm-u-box")).toBeTruthy();

    render(
      <>
        {body(block("distribution"), {
          bins: [
            { low: 0, high: 10, count: 2 },
            { low: 10, high: 20, count: 7 },
            { low: 20, high: 30, count: 1 },
          ],
        })}
      </>,
    );
    // the answer is where most readings fall, the most of them marked; the count is what it rests on
    expect(screen.getByText("10 to 20")).toBeTruthy();
    expect(screen.getByText("where most of 10 readings fall")).toBeTruthy();
  });

  it("shows the report's note and the cards that wait on the person", () => {
    render(<>{body(block("callout"), undefined)}</>);
    expect(screen.getByText("Two tracks are waiting since Monday.")).toBeTruthy();
    const card = { id: "card_1", space_id: "spc_a", action: "twin_send" as const, label: "Reply to Mara", args: {}, state: "waiting" as const, created: "2026-12-20T09:00:00Z" };
    render(<>{body(block("cards"), { cards: [card] })}</>);
    expect(screen.getByText("Reply to Mara")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Review" })).toBeTruthy();
  });

  it("says a part's state from its value: no value is partial, nothing counted is empty in its own words", () => {
    expect(stateOf(block("stat"), undefined, undefined).state).toBe("partial");
    expect(stateOf(block("queue"), { items: [] }, undefined)).toEqual({ state: "empty", empty: "Nothing waits for your verdict." });
    expect(stateOf(block("stat"), { count: 0 }, undefined).state).toBe("ready");
    expect(stateOf(block("range"), {}, undefined).state).toBe("empty");
    expect(stateOf(block("callout"), undefined, undefined).state).toBe("empty");
    expect(stateOf(block("callout"), undefined, "A note").state).toBe("ready");
  });
});

describe("the layers behind a figure", () => {
  it("reads the records a figure counts at L1, newest first, with each one's figure and unit", async () => {
    vi.mocked(api.reportEvidence).mockResolvedValue({
      items: [
        { record: rec("rec_v2", "stat", { metric: "views", value: 180, measured_at: "2026-12-20T00:00:00Z" }), figure: 180 },
        { record: rec("rec_v1", "stat", { metric: "views", value: 140, measured_at: "2026-12-19T00:00:00Z" }), figure: 140 },
      ],
      total: 75,
      region_rev: 4,
    });
    const b = block("trend", { binding: { kind: "stat", filter: { metric: "views" }, agg: "series", field: "value" }, config: { unit: "views" } });
    render(<>{more(b, { series: [{ t: "2026-12-19", v: 140 }, { t: "2026-12-20", v: 180 }] })}</>);
    const rows = await screen.findAllByRole("button", { name: /views/ });
    expect(api.reportEvidence).toHaveBeenCalledWith("spc_a", b.binding);
    expect(rows[0]!.textContent).toContain("180 views");
    expect(screen.getByText("The newest 2 of 75 records.")).toBeTruthy();
  });

  it("says a refusal with a retry, and reads again on it", async () => {
    vi.mocked(api.reportEvidence).mockRejectedValueOnce(new Error("offline"));
    render(<>{more(block("stat", { binding: { kind: "track" } }), { count: 2 })}</>);
    const alert = await screen.findByRole("alert");
    vi.mocked(api.reportEvidence).mockResolvedValueOnce({ items: [{ record: rec("rec_1", "track", { title: "Night drive" }) }], total: 1, region_rev: 1 });
    await act(async () => void fireEvent.click(within(alert).getByRole("button", { name: "Try again" })));
    expect(await screen.findByRole("button", { name: /Night drive/ })).toBeTruthy();
  });

  it("shows one record at L2: every field, money in its currency, where it came from and each revision", async () => {
    const first = rec("rec_a1", "agreement", { creator_key: "https://youtube.example/@mara", state: "draft", thread_key: "t1" }, { rev: 1, by: "person", origin: { kind: "person", ref: "" } });
    const second = rec(
      "rec_a2",
      "agreement",
      { creator_key: "https://youtube.example/@mara", state: "signed", thread_key: "t1", fee: { amount: 1500, currency: "AED" } },
      { rev: 2, created: "2026-12-21T08:00:00Z", origin: { kind: "site", ref: "https://mail.example/thread/1" } },
    );
    vi.mocked(api.recordHistory).mockResolvedValue([first, second]);
    const { container } = render(<RecordCard record={second} />);
    await waitFor(() => expect(container.querySelector(".lm-u-history")).toBeTruthy());
    expect(container.querySelector(".lm-fields")!.textContent).toContain(figure(1500, "AED"));
    expect(await screen.findByText(/Revision 2 · Athena/)).toBeTruthy();
    expect(screen.getByText(/State: draft → signed/)).toBeTruthy();
    expect(screen.getAllByText(/the site mail\.example\/thread\/1/).length).toBeGreaterThan(0);
    expect(screen.getByText("First kept.")).toBeTruthy();
    expect(recordName(second)).toBe("Agreement with @mara");
  });

  it("says figures with Western digits under Arabic", () => {
    setLocale("ar");
    expect(figure(1250, "AED")).toMatch(/1,?250/);
    expect(fieldValue(rec("r", "stat", { value: 3.5, unit: "percent" }), "value")).toBe("3.5%");
  });
});
