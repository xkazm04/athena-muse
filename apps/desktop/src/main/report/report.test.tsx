// A report's parts (business Phase 1): her window draws them in a reply (ADR 0022) with the same `Block`
// the main window's report once used; Lumen's Use stage draws the project's report (ADR 0099). These hold
// the parts to the daemon's figures and words, on the view the daemon generated (fixture.json).
import { act, cleanup, fireEvent, render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TrackVerdictBody } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import type { ReportState } from "../store";
import { Block, type BlockContext } from "./Block";
import { creatorName, day, rel, youtubeId } from "./format";
import { FIXTURE, FIXTURE_LATER, FIXTURE_NOW, REPORT_STATES, emptyQueueView, playerView } from "./reportStates";
import { tidy } from "../../testing/tidy";

vi.mock("../../lib/api");

interface PartsProps {
  state: ReportState;
  now: Date;
  genres: string[];
  onVerdict: (recordId: string, body: TrackVerdictBody) => Promise<unknown>;
}

const ready = (view: NonNullable<ReportState["view"]>): ReportState => ({ load: "ready", view, problem: "", composing: false, composeProblem: "" });

/** Every part of a view, in its order, as a page of parts draws them (an old view says how old). */
function Parts({ state, now, genres, onVerdict }: PartsProps) {
  const view = state.view!;
  const stale = now.getTime() - new Date(view.rendered_at).getTime() > 30 * 60 * 1000 ? `as of ${rel(view.rendered_at, now)}` : undefined;
  const ctx: BlockContext = { now, genres, onVerdict, onDecide: vi.fn() };
  return (
    <div>
      {view.spec.blocks.map((b) => (
        <Block key={b.id} block={b} value={view.values[b.id]} pinned={view.pinned.includes(b.id)} stale={stale} ctx={ctx} />
      ))}
    </div>
  );
}

function body(over: Partial<PartsProps> = {}) {
  const props: PartsProps = { state: ready(FIXTURE), now: FIXTURE_NOW, genres: ["lo-fi"], onVerdict: vi.fn(async () => undefined), ...over };
  render(<Parts {...props} />);
  return props;
}

const blocks = () => [...document.querySelectorAll<HTMLElement>('[data-role="report-block"]')];
const blockOf = (id: string) => {
  const b = FIXTURE.spec.blocks.find((x) => x.id === id)!;
  return blocks().find((el) => el.getAttribute("aria-labelledby") === `rp-h-${b.id}`)!;
};

tidy();

describe("a report's parts", () => {
  it("renders every part the daemon's view holds, in its order, each as its own sort", () => {
    body();
    expect(blocks().map((b) => b.dataset.kind)).toEqual(FIXTURE.spec.blocks.map((b) => b.kind));
    for (const b of FIXTURE.spec.blocks) expect(blockOf(b.id).style.gridColumn).toBe(`span ${b.span}`);
  });

  it("shows exactly the daemon's figures: no number is worked out on screen", () => {
    body();
    const v = FIXTURE.values;
    const tile = (id: string) => within(blockOf(id)).getByText((_, el) => el?.tagName === "B" && !!el.closest('[data-role="stat-tile"]')).textContent;
    expect(tile("d-creators")).toBe(String(v["d-creators"]!.count));
    expect(tile("d-file")).toBe(String(v["d-file"]!.count));
    const stages = [...blockOf("d-pipeline").querySelectorAll(".rp-funnel__row")].map((r) => [
      r.querySelector(".rp-funnel__label")!.textContent,
      r.querySelector(".rp-funnel__n")!.textContent,
    ]);
    expect(stages).toEqual(v["d-pipeline"]!.stages!.map((s) => [s.label, String(s.count)]));
    const series = v["d-views"]!.series!;
    expect(blockOf("d-views").querySelector(".rp-spark__head b")!.textContent).toBe(String(series[series.length - 1]!.v));
    expect(blockOf("d-queue").querySelectorAll('[data-role="queue-item"]').length).toBe(v["d-queue"]!.items!.length);
    expect(blockOf("d-tracks").querySelectorAll("tbody tr").length).toBe(v["d-tracks"]!.items!.length);
    expect(blockOf("d-threads").querySelectorAll(".rp-thread").length).toBe(v["d-threads"]!.items!.length);
    expect(within(blockOf("d-cards")).getByText("Nothing waits for your signature.")).toBeTruthy();
    // the list's heads and cells are plain words
    expect([...blockOf("d-tracks").querySelectorAll("th")].map((th) => th.textContent)).toEqual(["Title", "Genre", "Verdict"]);
    expect(within(blockOf("d-tracks")).getAllByText("Kept").length).toBeGreaterThan(0);
  });

  it("a verdict sends the track's answer with its genre and note, and takes it out in place", async () => {
    const props = body();
    const items = FIXTURE.values["d-queue"]!.items!;
    const first = items[0]!;
    const row = blockOf("d-queue").querySelector<HTMLElement>(`[data-id="${first.id}"]`)!;
    fireEvent.change(within(row).getByLabelText(/^Genre for/), { target: { value: " lo-fi " } });
    fireEvent.change(within(row).getByLabelText(/^Note on/), { target: { value: "Ask about the stems" } });
    await act(async () => fireEvent.click(row.querySelector('[data-role="verdict"][data-verdict="keep"]')!));
    expect(props.onVerdict).toHaveBeenCalledWith(first.id, { verdict: "keep", genre: "lo-fi", note: "Ask about the stems" });
    expect(document.querySelector(`[data-id="${first.id}"]`)).toBeNull();
    expect(blockOf("d-queue").querySelectorAll('[data-role="queue-item"]').length).toBe(items.length - 1);
    // the other parts are untouched
    expect(blocks().length).toBe(FIXTURE.spec.blocks.length);
  });

  it("a verdict with no genre or note sends the verdict alone; a refusal stays on the track and says why", async () => {
    const onVerdict = vi.fn().mockRejectedValueOnce(new DaemonError(400, "bad_request", "the verdict must be keep, pass or later"));
    body({ onVerdict });
    const first = FIXTURE.values["d-queue"]!.items![0]!;
    const row = () => document.querySelector<HTMLElement>(`[data-id="${first.id}"]`)!;
    await act(async () => fireEvent.click(row().querySelector('[data-verdict="later"]')!));
    expect(onVerdict).toHaveBeenCalledWith(first.id, { verdict: "later" });
    expect(within(row()).getByRole("alert").textContent).toBe("the verdict must be keep, pass or later");
    expect(row()).toBeTruthy();
  });

  it("every part says how old it is when the report is old", () => {
    body({ now: FIXTURE_LATER });
    for (const b of blocks()) expect(within(b).getByText("as of 3 h ago")).toBeTruthy();
  });

  it("a YouTube track loads its player on a click, one at a time; any other address is a link out", () => {
    body({ state: ready(playerView()) });
    const queue = blockOf("d-queue");
    expect(queue.querySelectorAll("iframe").length).toBe(0);
    expect(within(queue).getAllByRole("link", { name: "Open the track" }).length).toBe(FIXTURE.values["d-queue"]!.items!.length - 1);
    fireEvent.click(within(queue).getAllByRole("button", { name: /^Play / })[0]!);
    const frames = queue.querySelectorAll("iframe");
    expect(frames.length).toBe(1);
    expect(frames[0]!.getAttribute("src")).toBe("https://www.youtube-nocookie.com/embed/Sim0000000a?autoplay=1");
  });

  it("never says the words the screen does not use, in any state", () => {
    const banned = /\b(records?|bindings?|specs?|blocks?|kinds?|mcp|fixtures?|models?|prompts?|nodes?|slots?)\b/i;
    for (const s of REPORT_STATES.filter((x) => x.state.view)) {
      body({ state: s.state, now: s.now });
      const text = document.body.textContent ?? "";
      expect(text.match(banned)?.[0], s.name).toBeUndefined();
      cleanup();
    }
  });

  it("an empty queue says so", () => {
    body({ state: ready(emptyQueueView()) });
    expect(within(blockOf("d-queue")).getByText("No tracks waiting for you.")).toBeTruthy();
  });

  it("parses YouTube addresses and names creators by their handle", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=abcdefghijk&t=3")).toBe("abcdefghijk");
    expect(youtubeId("https://youtu.be/abcdefghijk")).toBe("abcdefghijk");
    expect(youtubeId("https://www.youtube.com/shorts/abcdefghijk")).toBe("abcdefghijk");
    expect(youtubeId("https://youtube.example/watch?v=sim0008")).toBeNull();
    expect(youtubeId("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(youtubeId("not a url")).toBeNull();
    expect(creatorName("https://youtube.example/@paper-orbit-sim")).toBe("@paper-orbit-sim");
  });

  it("words a time against now: minutes, hours today, yesterday, then the day; an absent or unreadable one is a dash", () => {
    const now = new Date(2026, 11, 22, 15, 0);
    const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).toISOString();
    expect(rel(at(22, 14, 59), now)).toBe("1 min ago");
    expect(rel(at(22, 15, 0), now)).toBe("just now");
    expect(rel(at(22, 12, 0), now)).toBe("3 h ago");
    expect(rel(at(21, 9, 0), now)).toBe("yesterday");
    expect(rel(at(20, 9, 0), now)).toBe("20 Dec");
    expect(rel(undefined, now)).toBe("-");
    expect(rel("not a time", now)).toBe("-");
    expect(day("not a time")).toBe("not a time");
  });
});
