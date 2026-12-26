// "It's delivered. What next?": the phase moves to delivered, the projects are read again, and the stage
// moves to Develop; a refusal is said and the stage stays.
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useStageHooks } from "../shell/state";
import type { Phase } from "../shell/types";
import { deliver, useUsePrompts } from "./deliver";

vi.mock("../../lib/api");

const project = (phase?: SpaceSummary["phase"], empty?: boolean) => ({ id: "spc_a", name: "Music channel", phase, empty }) as unknown as SpaceSummary;

function Prompts({ of, go, onProblem }: { of: SpaceSummary; go: (p: Phase) => void; onProblem: (r: string) => void }) {
  useUsePrompts(of, go, onProblem);
  return null;
}

beforeEach(() => {
  vi.mocked(api.spaces).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("delivery", () => {
  it("marks the project delivered with no signature, reads the projects again and opens Develop", async () => {
    vi.mocked(api.setPhase).mockResolvedValue({ id: "spc_a", phase: "delivered" } as never);
    const go = vi.fn();
    expect(await deliver("spc_a", go)).toBe("");
    expect(api.setPhase).toHaveBeenCalledWith("spc_a", "delivered");
    expect(api.spaces).toHaveBeenCalled();
    expect(go).toHaveBeenCalledWith("develop");
  });

  it("says a refusal and stays on Use", async () => {
    vi.mocked(api.setPhase).mockRejectedValue(new DaemonError(409, "bad_request", "A closed project cannot be delivered."));
    const go = vi.fn();
    expect(await deliver("spc_a", go)).toBe("A closed project cannot be delivered.");
    expect(go).not.toHaveBeenCalled();
  });

  it("offers delivery on the dock only while the project is active and something is in it", async () => {
    vi.mocked(api.setPhase).mockResolvedValue({ id: "spc_a", phase: "delivered" } as never);
    const go = vi.fn();
    const { rerender } = render(<Prompts of={project()} go={go} onProblem={() => undefined} />);
    const offer = useStageHooks.getState().prompts!.find((p) => p.label === "It's delivered. What next?")!;
    expect(offer.when!()).toBe(true);
    await offer.run!();
    expect(go).toHaveBeenCalledWith("develop");
    const offered = () => useStageHooks.getState().prompts!.find((p) => p.label === "It's delivered. What next?")!.when!();
    rerender(<Prompts of={project("delivered")} go={go} onProblem={() => undefined} />);
    expect(offered()).toBe(false);
    rerender(<Prompts of={project(undefined, true)} go={go} onProblem={() => undefined} />);
    expect(offered()).toBe(false); // nothing is in it that could be delivered (ADR 0106)
  });
});
