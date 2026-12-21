// Her turns on the stage: a reply's parts as panels pinned onto the report, what she recalled with "not
// this one" asking again without it, and the question kept so it can be asked again.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { SpaceSummary } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { PanelGrid } from "../shell/Panel";
import { useRegistry } from "../shell/registry";
import { resetShell } from "../shell/state";
import { resetTurn, runTurn, useTurn } from "../shell/turn";
import { registerUse } from "./register";
import { useTurnPanels } from "./turns";

vi.mock("../../lib/api");
vi.mock("../../lib/daemon", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/daemon")>()), streamRun: vi.fn() }));

const PROJECT = { id: "spc_a", name: "Music channel", kinds: ["track"] } as unknown as SpaceSummary;

function Stage() {
  const renderers = useRegistry((s) => s.blocks);
  const panels = useTurnPanels(PROJECT, null, renderers, () => undefined);
  return <PanelGrid panels={panels} />;
}

let undo: () => void = () => undefined;

beforeEach(() => {
  resetShell();
  resetTurn();
  undo = registerUse();
  vi.mocked(api.reportEvidence).mockResolvedValue({ items: [], total: 0, region_rev: 1 });
  vi.mocked(daemon.streamRun).mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  undo();
  vi.clearAllMocks();
});

describe("her turns on the stage", () => {
  it("keeps the question, and leaves the excluded memories out of the next turn", async () => {
    await runTurn("Which tracks wait?", "spc_a", { exclude: ["mem_1"] });
    expect(vi.mocked(daemon.streamRun).mock.calls[0]![0]).toEqual({ text: "Which tracks wait?", space_id: "spc_a", exclude: ["mem_1"] });
    expect(useTurn.getState()).toMatchObject({ text: "Which tracks wait?", exclude: ["mem_1"] });
    await runTurn("Hello");
    expect(vi.mocked(daemon.streamRun).mock.calls[1]![0]).toEqual({ text: "Hello" });
  });

  it("draws the parts of her reply as panels, and pins one onto the report under the reply's stored id", async () => {
    vi.mocked(api.pinPart).mockResolvedValue(undefined as never);
    // the stream's id is its own; the reply is kept under the conversation's id
    vi.mocked(api.conversation).mockResolvedValue([
      { id: "turn_q", space_id: "spc_a", role: "person", text: "How many tracks wait?", created: "2026-12-21T09:00:00Z" },
      { id: "turn_r", space_id: "spc_a", role: "athena", text: "", created: "2026-12-21T09:00:01Z", parts: [{ kind: "blocks", shown: { blocks: [{ id: "part-1", kind: "stat", title: "Tracks waiting", span: 12, config: {} }], values: {}, dropped: 0, reasons: [] } }] },
    ] as never);
    vi.mocked(api.spaceReport).mockResolvedValue(undefined as never);
    useTurn.setState({
      turnId: "turn_1",
      spaceId: "spc_a",
      text: "How many tracks wait?",
      blocks: [{ blocks: [{ id: "part-1", kind: "stat", title: "Tracks waiting", span: 12, config: {}, binding: { kind: "track", filter: { verdict: null } } }], values: { "part-1": { count: 3 } }, dropped: 0, reasons: [] }],
    });
    render(<Stage />);
    const panel = screen.getByRole("region", { name: "Tracks waiting" });
    expect(within(panel).getByText("In her reply")).toBeTruthy();
    expect(within(panel).getByText("3")).toBeTruthy();
    await act(async () => void fireEvent.click(within(panel).getByRole("button", { name: "Open Tracks waiting" })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Pin to the report" })));
    expect(api.pinPart).toHaveBeenCalledWith("spc_a", { turn_id: "turn_r", part_id: "part-1" });
    expect(await screen.findByRole("button", { name: "Pinned to the report" })).toBeTruthy();
  });

  it("lists what she recalled, and asks the same question again without one of them", async () => {
    useTurn.setState({
      turnId: "turn_1",
      spaceId: "spc_a",
      text: "Who owes me a reply?",
      exclude: [],
      recalled: [
        { id: "mem_1", line: "Mara prefers email", kind: "fact", space_id: "spc_a", how: "kept", by: "person" },
        { id: "mem_2", line: "Sent the brief on Monday", kind: "episode", space_id: "spc_a", how: "found" },
      ],
    });
    render(<Stage />);
    const panel = screen.getByRole("region", { name: "What she recalled" });
    expect(within(panel).getByText(/Kept for every turn · you told her · a fact/)).toBeTruthy();
    const rows = within(panel).getAllByRole("button", { name: "Not this one" });
    await act(async () => void fireEvent.click(rows[1]!));
    await waitFor(() => expect(daemon.streamRun).toHaveBeenCalled());
    expect(vi.mocked(daemon.streamRun).mock.calls[0]![0]).toEqual({ text: "Who owes me a reply?", space_id: "spc_a", exclude: ["mem_2"] });
  });

  it("draws nothing of a turn that ran in another project", () => {
    useTurn.setState({ turnId: "turn_2", spaceId: "spc_b", recalled: [{ id: "m", line: "Elsewhere", kind: "fact", space_id: "spc_b", how: "kept" }] });
    render(<Stage />);
    expect(screen.queryByText("Elsewhere")).toBeNull();
  });
});
