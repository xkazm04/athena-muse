// The report's versions and the person's hand on it: marks, arranging for a question, a rollback on a
// hold, and one part made wider or taken off through the spec's door.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Block, ReportView } from "../../lib/contract";
import { Arrange, Versions } from "./blueprint";

vi.mock("../../lib/api");

const parts: Block[] = [
  { id: "b1", kind: "stat", title: "Creators", span: 4, config: {}, binding: { kind: "creator" } },
  { id: "b2", kind: "queue", title: "Waiting tracks", span: 8, config: {}, binding: { kind: "track", filter: { verdict: null } } },
];

const VIEW: ReportView = {
  spec: { v: 1, vocab: 1, title: "The channel", question: "What waits on me?", blocks: parts },
  default: false,
  rendered_at: "2026-12-21T10:00:00Z",
  dropped: 0,
  reasons: [],
  values: {},
  pinned: [],
  version: 3,
  made: { b1: "reused", b2: "composed" },
};

beforeEach(() => {
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.spaceReport).mockResolvedValue(VIEW);
  vi.mocked(api.reportPatterns).mockResolvedValue({ patterns: [{ question: "Which creators answered?", kinds: ["creator"], vocab: 1, version: 2, spec: { ...VIEW.spec, blocks: [parts[0]!] } }] });
  vi.mocked(api.reportVersions).mockResolvedValue({
    versions: [
      { version: 3, saved_at: "2026-12-21T09:00:00Z", by: "athena", saved: "reused", title: "The channel", blocks: 2, kinds: ["creator", "track"], pinned: false, current: true, question: "What waits on me?" },
      { version: 2, saved_at: "2026-12-20T09:00:00Z", by: "person", saved: "edited", title: "The channel", blocks: 3, kinds: ["creator", "track"], pinned: false, current: false },
    ],
  });
  vi.mocked(api.rollbackReport).mockResolvedValue(VIEW);
  vi.mocked(api.composeReport).mockResolvedValue(VIEW);
  vi.mocked(api.editReport).mockResolvedValue(VIEW);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.documentElement.removeAttribute("data-motion");
});

describe("the report's versions", () => {
  it("lists every version with how it was saved, marks the one shown, and rolls back only on a hold", async () => {
    render(<Versions spaceId="spc_a" view={VIEW} closed={false} />);
    const list = await screen.findByRole("region", { name: "Versions" });
    expect(within(list).getByText(/A saved layout, reused/)).toBeTruthy();
    expect(within(list).getByText("Shown now")).toBeTruthy();
    expect(within(list).getByText(/Your edit/)).toBeTruthy();
    const hold = within(list).getByRole("button", { name: "Hold to roll back" });
    act(() => void fireEvent.click(hold));
    expect(api.rollbackReport).not.toHaveBeenCalled();
    act(() => void fireEvent.pointerDown(hold));
    await waitFor(() => expect(api.rollbackReport).toHaveBeenCalledWith("spc_a", 2));
    await waitFor(() => expect(api.spaceReport).toHaveBeenCalledWith("spc_a"));
  });

  it("arranges for the question asked, or for a question answered before", async () => {
    render(<Versions spaceId="spc_a" view={VIEW} closed={false} />);
    const box = screen.getByLabelText("The question the report answers");
    expect((box as HTMLInputElement).value).toBe("What waits on me?");
    act(() => void fireEvent.change(box, { target: { value: "Who owes me a reply?" } }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Arrange again" })));
    expect(api.composeReport).toHaveBeenCalledWith("spc_a", { question: "Who owes me a reply?" });
    const before = await screen.findByRole("button", { name: /Which creators answered\?/ });
    await act(async () => void fireEvent.click(before));
    expect(api.composeReport).toHaveBeenLastCalledWith("spc_a", { question: "Which creators answered?" });
  });

  it("refuses nothing silently: a closed project offers no arranging", () => {
    render(<Versions spaceId="spc_a" view={VIEW} closed />);
    expect((screen.getByRole("button", { name: "Arrange again" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("one part's place on the report", () => {
  it("says how it came to be, and makes it wider through the spec's door", async () => {
    render(<Arrange spaceId="spc_a" view={VIEW} block={parts[0]!} closed={false} />);
    expect(screen.getByText("Reused from a saved view.")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Wider" })));
    const spec = vi.mocked(api.editReport).mock.calls[0]![1];
    expect(spec.blocks.map((b) => [b.id, b.span])).toEqual([
      ["b1", 6],
      ["b2", 8],
    ]);
  });

  it("takes a part off only on a hold, and keeps the rest", async () => {
    render(<Arrange spaceId="spc_a" view={VIEW} block={parts[1]!} closed={false} />);
    act(() => void fireEvent.pointerDown(screen.getByRole("button", { name: "Hold to take it off" })));
    await waitFor(() => expect(api.editReport).toHaveBeenCalled());
    expect(vi.mocked(api.editReport).mock.calls[0]![1].blocks.map((b) => b.id)).toEqual(["b1"]);
  });
});
